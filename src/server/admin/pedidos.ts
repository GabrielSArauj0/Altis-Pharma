import { comContexto, type ContextoRequisicao } from "../db/pool";
import { AcessoNegadoError, exigirPermissaoInterna } from "../auth/permissoes";
import { TransicaoInvalidaError } from "../pedidos/confirmar";
import { notificarEmpresa } from "../ofertas/ofertas";
import { EntradaInvalidaError } from "../util";

export interface PedidoEmAberto {
  id: string;
  numero: number;
  empresa: string;
  status: string;
  totalCentavos: number;
  criadoEm: string;
  reservaExpiraEm: string | null;
}

/** Pedidos que dependem de ação da Altis: aprovar ou confirmar o Pix. */
export async function listarPedidosEmAberto(ctx: ContextoRequisicao): Promise<PedidoEmAberto[]> {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  return comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ id: string; numero: string; empresa: string; status: string; total: string; criado_em: Date; expira: Date | null }>(
      `SELECT p.id, p.numero, e.razao_social AS empresa, p.status::text,
              p.subtotal_centavos + p.frete_centavos - p.desconto_centavos AS total, p.criado_em,
              (SELECT min(r.expira_em) FROM reserva r JOIN pedido_item pi ON pi.id = r.pedido_item_id
                WHERE pi.pedido_id = p.id AND r.status = 'ativa') AS expira
         FROM pedido p JOIN empresa e ON e.id = p.empresa_id
        WHERE p.status IN ('aguardando_aprovacao','aguardando_pagamento')
        ORDER BY p.criado_em`,
    );
    return rows.map((r) => ({
      id: r.id, numero: Number(r.numero), empresa: r.empresa, status: r.status, totalCentavos: Number(r.total),
      criadoEm: r.criado_em.toISOString(), reservaExpiraEm: r.expira?.toISOString() ?? null,
    }));
  });
}

async function mudarStatus(
  ctx: ContextoRequisicao,
  pedidoId: string,
  de: string,
  para: string,
  acao: string,
  aviso: string,
  extraSql?: string,
) {
  await comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ status: string; empresa_id: string; numero: string }>(
      `SELECT status::text, empresa_id, numero FROM pedido WHERE id = $1 FOR UPDATE`,
      [pedidoId],
    );
    const p = rows[0];
    if (!p) throw new EntradaInvalidaError("Pedido não encontrado");
    if (p.status !== de) throw new TransicaoInvalidaError(`Pedido está em ${p.status}`);
    await db.query(`UPDATE pedido SET status = $2::status_pedido${extraSql ?? ""} WHERE id = $1`, extraSql ? [pedidoId, para, ctx.usuarioId] : [pedidoId, para]);
    await db.query(
      `INSERT INTO historico_status_pedido (pedido_id, empresa_id, de, para, usuario_id) VALUES ($1,$2,$3::status_pedido,$4::status_pedido,$5)`,
      [pedidoId, p.empresa_id, de, para, ctx.usuarioId],
    );
    await db.query(
      `INSERT INTO log_auditoria (ator_id, empresa_id, acao, entidade, entidade_id, antes, depois) VALUES ($1,$2,$3,'pedido',$4::text,$5,$6)`,
      [ctx.usuarioId, p.empresa_id, acao, pedidoId, JSON.stringify({ status: de }), JSON.stringify({ status: para })],
    );
    await notificarEmpresa(db, p.empresa_id, "pedido", `Pedido #${p.numero}: ${aviso}`, undefined, "/portal#pedidos");
  });
}

/** O dono conferiu o Pix na conta: pedido passa para confirmado e segue para separação. */
export async function confirmarPagamentoPix(ctx: ContextoRequisicao, pedidoId: string): Promise<void> {
  exigirPermissaoInterna(ctx, "pagamento.confirmar");
  await mudarStatus(
    ctx, pedidoId, "aguardando_pagamento", "confirmado", "pedido.pagamento_confirmado", "pagamento confirmado",
    ", pagamento_confirmado_em = now(), pagamento_confirmado_por = $3",
  );
}

/** Pedido acima do limite: a Altis aprova e ele passa a aguardar o Pix. */
export async function aprovarPedido(ctx: ContextoRequisicao, pedidoId: string): Promise<void> {
  exigirPermissaoInterna(ctx, "pedido.aprovar");
  await mudarStatus(ctx, pedidoId, "aguardando_aprovacao", "aguardando_pagamento", "pedido.aprovar", "aprovado, aguardando pagamento por Pix");
}
