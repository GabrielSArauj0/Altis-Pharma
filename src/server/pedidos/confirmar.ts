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

/** Valor a partir do qual o pedido vai para aprovação interna (padrão R$ 20.000). */
const LIMITE_APROVACAO_CENTAVOS = Number(process.env.LIMITE_APROVACAO_CENTAVOS ?? 2_000_000);

/**
 * Confirma um pedido em rascunho: valida dono, reserva estoque e muda o status.
 *
 * `chaveIdempotencia` vem do cabeçalho Idempotency-Key. Se o navegador reenviar
 * (clique duplo, rede instável), a segunda chamada devolve a mesma resposta em vez
 * de reservar de novo.
 */
export async function confirmarPedido(
  ctx: ContextoRequisicao,
  pedidoId: string,
  chaveIdempotencia: string,
): Promise<ResultadoConfirmacao> {
  exigirPodeComprar(ctx);

  return comContexto(ctx, async (db) => {
    // Trava a chave antes de qualquer trabalho: duas requisições iguais em paralelo se serializam aqui.
    await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${ctx.empresaId}:${chaveIdempotencia}`]);
    const repetida = await db.query<{ resposta: ResultadoConfirmacao }>(
      `SELECT resposta FROM chave_idempotencia
        WHERE empresa_id = $1 AND rota = 'pedido.confirmar' AND chave = $2 AND expira_em > now()`,
      [ctx.empresaId, chaveIdempotencia],
    );
    if (repetida.rows[0]) return repetida.rows[0].resposta;

    // RLS já impede ver pedido de outra empresa; o filtro explícito é a primeira barreira.
    const { rows } = await db.query<{
      id: string; numero: string; status: string; cd_id: string | null; subtotal_centavos: string;
    }>(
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

    const novoStatus =
      Number(pedido.subtotal_centavos) >= LIMITE_APROVACAO_CENTAVOS ? "aguardando_aprovacao" : "aguardando_pagamento";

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

    const resposta: ResultadoConfirmacao = { pedidoId, numero: Number(pedido.numero), status: novoStatus };
    await db.query(
      `INSERT INTO chave_idempotencia (chave, empresa_id, rota, resposta, expira_em)
       VALUES ($1, $2, 'pedido.confirmar', $3, now() + interval '24 hours')`,
      [chaveIdempotencia, ctx.empresaId, JSON.stringify(resposta)],
    );
    return resposta;
  });
}

const CLIENTE_PODE_CANCELAR = new Set(["rascunho", "aguardando_aprovacao", "aguardando_pagamento", "confirmado"]);
const ALTIS_PODE_CANCELAR = new Set([...CLIENTE_PODE_CANCELAR, "em_separacao"]);

/** Cancela o pedido e libera a reserva na mesma transação. */
export async function cancelarPedido(ctx: ContextoRequisicao, pedidoId: string, motivo: string): Promise<void> {
  if (!motivo.trim()) throw new Error("Motivo obrigatório");
  if (ctx.tipo === "interno" && !ctx.permissoes.has("pedido.cancelar")) {
    throw new AcessoNegadoError("Permissão necessária: pedido.cancelar");
  }
  await comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ status: string; empresa_id: string }>(
      `SELECT status, empresa_id FROM pedido WHERE id = $1 FOR UPDATE`,
      [pedidoId],
    );
    const p = rows[0];
    if (!p) throw new AcessoNegadoError("Pedido não encontrado");
    const permitidos = ctx.tipo === "interno" ? ALTIS_PODE_CANCELAR : CLIENTE_PODE_CANCELAR;
    if (!permitidos.has(p.status)) throw new TransicaoInvalidaError(`Não é possível cancelar em ${p.status}`);

    await liberarReservasDoPedido(db, pedidoId, `Cancelamento: ${motivo}`, ctx.usuarioId);
    await db.query(`UPDATE pedido SET status = 'cancelado' WHERE id = $1`, [pedidoId]);
    await db.query(
      `INSERT INTO historico_status_pedido (pedido_id, empresa_id, de, para, usuario_id, motivo)
       VALUES ($1, $2, $3, 'cancelado', $4, $5)`,
      [pedidoId, p.empresa_id, p.status, ctx.usuarioId, motivo],
    );
  });
}
