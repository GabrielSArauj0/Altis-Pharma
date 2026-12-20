import type { PoolClient } from "pg";

export class EstoqueInsuficienteError extends Error {
  readonly status = 409;
  constructor(
    readonly produtoId: string,
    readonly solicitado: number,
    readonly disponivel: number,
  ) {
    super(`Estoque insuficiente: solicitado ${solicitado}, disponível ${disponivel}`);
  }
}

export interface ItemParaReservar {
  pedidoItemId: string;
  produtoId: string;
  quantidade: number;
}

export interface OpcoesReserva {
  /** Lotes com menos dias de validade que isso não são vendidos (padrão: 30). */
  diasMinimosValidade?: number;
  /** Validade da reserva antes de liberação automática (padrão: 3 dias). */
  horasValidadeReserva?: number;
  usuarioId?: string;
}

/**
 * Reserva estoque para os itens de um pedido num único CD, seguindo FEFO
 * (vence primeiro, sai primeiro). Deve ser chamada DENTRO de uma transação.
 *
 * Proteção contra venda acima do saldo:
 *   1. `SELECT … FOR UPDATE` trava as linhas de saldo do produto no CD; outra
 *      compra simultânea do mesmo produto espera esta transação terminar.
 *   2. Os produtos são travados sempre na mesma ordem (por id) para evitar deadlock.
 *   3. A restrição `saldo_consistente` no banco é a última barreira: mesmo com bug
 *      na aplicação, reservado nunca passa do físico.
 *
 * Se qualquer item não couber, lança EstoqueInsuficienteError e o chamador
 * desfaz a transação inteira — nada fica meio reservado.
 */
export async function reservarItens(
  db: PoolClient,
  cdId: string,
  itens: ItemParaReservar[],
  opcoes: OpcoesReserva = {},
): Promise<void> {
  const diasMin = opcoes.diasMinimosValidade ?? 30;
  const horas = opcoes.horasValidadeReserva ?? 72;

  const ordenados = [...itens].sort((a, b) => a.produtoId.localeCompare(b.produtoId));

  for (const item of ordenados) {
    if (!Number.isInteger(item.quantidade) || item.quantidade <= 0) {
      throw new Error("Quantidade inválida");
    }

    const { rows: saldos } = await db.query<{ id: string; disponivel: number }>(
      `SELECT s.id, (s.fisico - s.reservado - s.bloqueado - s.avariado) AS disponivel
         FROM saldo s
         JOIN lote l ON l.id = s.lote_id
         JOIN produto p ON p.id = l.produto_id
        WHERE s.cd_id = $1
          AND l.produto_id = $2
          AND l.status = 'liberado'
          AND p.liberado_venda
          AND l.validade >= current_date + $3::int
        ORDER BY l.validade, s.id
        FOR UPDATE OF s`,
      [cdId, item.produtoId, diasMin],
    );

    const total = saldos.reduce((acc, s) => acc + Number(s.disponivel), 0);
    if (total < item.quantidade) {
      throw new EstoqueInsuficienteError(item.produtoId, item.quantidade, total);
    }

    let restante = item.quantidade;
    for (const s of saldos) {
      if (restante === 0) break;
      const usar = Math.min(restante, Number(s.disponivel));
      if (usar <= 0) continue;

      await db.query(
        `UPDATE saldo SET reservado = reservado + $2, atualizado_em = now() WHERE id = $1`,
        [s.id, usar],
      );
      await db.query(
        `INSERT INTO reserva (pedido_item_id, saldo_id, quantidade, expira_em)
         VALUES ($1, $2, $3, now() + make_interval(hours => $4))`,
        [item.pedidoItemId, s.id, usar, horas],
      );
      await db.query(
        `INSERT INTO movimentacao (saldo_id, tipo, quantidade, motivo, referencia, usuario_id)
         VALUES ($1, 'reserva', $2, 'Reserva de pedido', $3, $4)`,
        [s.id, usar, `pedido_item:${item.pedidoItemId}`, opcoes.usuarioId ?? null],
      );
      restante -= usar;
    }
  }
}

/**
 * Libera todas as reservas ativas de um pedido (cancelamento ou expiração).
 * Idempotente: chamar duas vezes não libera em dobro.
 */
export async function liberarReservasDoPedido(
  db: PoolClient,
  pedidoId: string,
  motivo: string,
  usuarioId?: string,
): Promise<number> {
  const { rows } = await db.query<{ id: string; saldo_id: string; quantidade: number }>(
    `SELECT r.id, r.saldo_id, r.quantidade
       FROM reserva r JOIN pedido_item pi ON pi.id = r.pedido_item_id
      WHERE pi.pedido_id = $1 AND r.status = 'ativa'
      ORDER BY r.saldo_id
      FOR UPDATE OF r`,
    [pedidoId],
  );
  for (const r of rows) {
    await db.query(`UPDATE saldo SET reservado = reservado - $2, atualizado_em = now() WHERE id = $1`, [
      r.saldo_id,
      r.quantidade,
    ]);
    await db.query(`UPDATE reserva SET status = 'liberada' WHERE id = $1`, [r.id]);
    await db.query(
      `INSERT INTO movimentacao (saldo_id, tipo, quantidade, motivo, referencia, usuario_id)
       VALUES ($1, 'liberacao_reserva', $2, $3, $4, $5)`,
      [r.saldo_id, r.quantidade, motivo, `pedido:${pedidoId}`, usuarioId ?? null],
    );
  }
  return rows.length;
}
