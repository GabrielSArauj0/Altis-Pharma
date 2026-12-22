import type { PoolClient } from "pg";
import type { ContextoRequisicao } from "../db/pool";
import { comContexto } from "../db/pool";
import { exigirPodeComprar, AcessoNegadoError } from "../auth/permissoes";
import { reservarItens, liberarReservasDoPedido } from "../estoque/reserva";

export class TransicaoInvalidaError extends Error {
  readonly status = 409;
}

export interface ResultadoConfirmacao {
  pedidoId: string;
  numero: number;
  status: "aguardando_pagamento" | "aguardando_aprovacao";
}

type CtxCliente = Extract<ContextoRequisicao, { tipo: "cliente" }>;

/** Valor a partir do qual o pedido vai para aprovação interna (padrão R$ 20.000). */
const limiteAprovacao = () => Number(process.env.LIMITE_APROVACAO_CENTAVOS ?? 2_000_000);

/**
 * Trava a chave de idempotência e devolve a resposta anterior, se houver.
 * Duas requisições iguais em paralelo se serializam aqui.
 */
export async function buscarRespostaIdempotente<T>(db: PoolClient, empresaId: string, rota: string, chave: string): Promise<T | null> {
  if (!chave || chave.length > 100) throw new TransicaoInvalidaError("Chave de idempotência inválida");
  await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${empresaId}:${rota}:${chave}`]);
  const { rows } = await db.query<{ resposta: T }>(
    `SELECT resposta FROM chave_idempotencia
      WHERE empresa_id = $1 AND rota = $2 AND chave = $3 AND expira_em > now()`,
    [empresaId, rota, chave],
  );
  return rows[0]?.resposta ?? null;
}

export async function salvarRespostaIdempotente(db: PoolClient, empresaId: string, rota: string, chave: string, resposta: unknown) {
  await db.query(
    `INSERT INTO chave_idempotencia (chave, empresa_id, rota, resposta, expira_em)
     VALUES ($1, $2, $3, $4, now() + interval '24 hours')`,
    [chave, empresaId, rota, JSON.stringify(resposta)],
  );
}

/**
 * Confirma um pedido em rascunho dentro de uma transação já aberta:
 * valida dono e cadastro, reserva estoque e muda o status.
 */
export async function confirmarNaTransacao(db: PoolClient, ctx: CtxCliente, pedidoId: string): Promise<ResultadoConfirmacao> {
  // RLS já impede ver pedido de outra empresa; o filtro explícito é a primeira barreira.
  const { rows } = await db.query<{ id: string; numero: string; status: string; cd_id: string | null; subtotal_centavos: string }>(
    `SELECT id, numero, status, cd_id, subtotal_centavos FROM pedido
      WHERE id = $1 AND empresa_id = $2 FOR UPDATE`,
    [pedidoId, ctx.empresaId],
  );
  const pedido = rows[0];
  if (!pedido) throw new AcessoNegadoError("Pedido não encontrado"); // mesma resposta para "não existe" e "não é seu"
  if (pedido.status !== "rascunho") throw new TransicaoInvalidaError(`Pedido está em ${pedido.status}`);
  if (!pedido.cd_id) throw new TransicaoInvalidaError("Pedido sem CD de origem definido");

  const empresa = await db.query<{ status: string }>(`SELECT status FROM empresa WHERE id = $1`, [ctx.empresaId]);
  if (empresa.rows[0]?.status !== "aprovado") throw new AcessoNegadoError("Cadastro da empresa não está aprovado");

  const itens = await db.query<{ id: string; produto_id: string; quantidade: number }>(
    `SELECT id, produto_id, quantidade FROM pedido_item WHERE pedido_id = $1`,
    [pedidoId],
  );
  if (itens.rows.length === 0) throw new TransicaoInvalidaError("Pedido sem itens");

  await reservarItens(
    db,
    pedido.cd_id,
    itens.rows.map((i) => ({ pedidoItemId: i.id, produtoId: i.produto_id, quantidade: i.quantidade })),
    { usuarioId: ctx.usuarioId },
  );

  const novoStatus = Number(pedido.subtotal_centavos) >= limiteAprovacao() ? "aguardando_aprovacao" : "aguardando_pagamento";

  await db.query(`UPDATE pedido SET status = $2 WHERE id = $1`, [pedidoId, novoStatus]);
  await db.query(
    `INSERT INTO historico_status_pedido (pedido_id, empresa_id, de, para, usuario_id)
     VALUES ($1, $2, 'rascunho', $3, $4)`,
    [pedidoId, ctx.empresaId, novoStatus, ctx.usuarioId],
  );
  await db.query(
    `INSERT INTO log_auditoria (ator_id, empresa_id, acao, entidade, entidade_id, depois)
     VALUES ($1, $2, 'pedido.confirmar', 'pedido', $3, $4)`,
    [ctx.usuarioId, ctx.empresaId, pedidoId, JSON.stringify({ status: novoStatus })],
  );
  return { pedidoId, numero: Number(pedido.numero), status: novoStatus };
}

/**
 * Confirma um pedido em rascunho já existente.
 * `chaveIdempotencia` vem do cabeçalho Idempotency-Key: um reenvio devolve a
 * mesma resposta em vez de reservar de novo.
 */
export async function confirmarPedido(ctx: ContextoRequisicao, pedidoId: string, chaveIdempotencia: string): Promise<ResultadoConfirmacao> {
  exigirPodeComprar(ctx);
  return comContexto(ctx, async (db) => {
    const repetida = await buscarRespostaIdempotente<ResultadoConfirmacao>(db, ctx.empresaId, "pedido.confirmar", chaveIdempotencia);
    if (repetida) return repetida;
    const resposta = await confirmarNaTransacao(db, ctx, pedidoId);
    await salvarRespostaIdempotente(db, ctx.empresaId, "pedido.confirmar", chaveIdempotencia, resposta);
    return resposta;
  });
}

// Depois do Pix confirmado, só a Altis cancela, porque envolve devolver o dinheiro.
const CLIENTE_PODE_CANCELAR = new Set(["rascunho", "aguardando_aprovacao", "aguardando_pagamento"]);
const ALTIS_PODE_CANCELAR = new Set([...CLIENTE_PODE_CANCELAR, "confirmado", "em_separacao"]);

/** Cancela o pedido e libera a reserva na mesma transação. */
export async function cancelarPedido(ctx: ContextoRequisicao, pedidoId: string, motivo: string): Promise<void> {
  if (!motivo.trim()) throw new TransicaoInvalidaError("Motivo obrigatório");
  if (ctx.tipo === "interno" && !ctx.permissoes.has("pedido.cancelar")) {
    throw new AcessoNegadoError("Permissão necessária: pedido.cancelar");
  }
  if (ctx.tipo === "cliente") exigirPodeComprar(ctx);
  await comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ status: string; empresa_id: string }>(
      `SELECT status, empresa_id FROM pedido WHERE id = $1 FOR UPDATE`,
      [pedidoId],
    );
    const p = rows[0];
    if (!p) throw new AcessoNegadoError("Pedido não encontrado");
    // Cancelamento repetido (por clique duplo ou tela desatualizada) já atingiu o estado desejado.
    if (p.status === "cancelado") return;
    const permitidos = ctx.tipo === "interno" ? ALTIS_PODE_CANCELAR : CLIENTE_PODE_CANCELAR;
    if (!permitidos.has(p.status)) throw new TransicaoInvalidaError(`Não é possível cancelar em ${p.status}`);

    await liberarReservasDoPedido(db, pedidoId, `Cancelamento: ${motivo}`, ctx.usuarioId);
    await db.query(`UPDATE pedido SET status = 'cancelado' WHERE id = $1`, [pedidoId]);
    await db.query(
      `INSERT INTO historico_status_pedido (pedido_id, empresa_id, de, para, usuario_id, motivo)
       VALUES ($1, $2, $3, 'cancelado', $4, $5)`,
      [pedidoId, p.empresa_id, p.status, ctx.usuarioId, motivo],
    );
    await db.query(
      `INSERT INTO log_auditoria (ator_id, empresa_id, acao, entidade, entidade_id, antes, depois)
       VALUES ($1, $2, 'pedido.cancelar', 'pedido', $3, $4, $5)`,
      [ctx.usuarioId, p.empresa_id, pedidoId, JSON.stringify({ status: p.status }), JSON.stringify({ status: "cancelado", motivo })],
    );
  });
}
