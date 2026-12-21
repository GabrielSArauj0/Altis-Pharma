import type { PoolClient } from "pg";
import { comContexto, type ContextoRequisicao } from "../db/pool";
import { AcessoNegadoError, exigirPermissaoInterna } from "../auth/permissoes";
import { EntradaInvalidaError } from "../util";

/**
 * Ofertas e o "sino" de notificações.
 *
 * Quem recebe: SÓ empresas cliente com cadastro APROVADO. Quem só pediu cadastro,
 * está pendente ou foi reprovado não recebe. É isso que dá valor ao cadastro.
 *
 * Canal hoje: o sino dentro do portal (sem custo).
 * PONTO DE INTEGRAÇÃO (opcional): repetir o aviso por WhatsApp (Business API, modelo
 * de marketing aprovado, custo por mensagem) ou e-mail, apenas para quem marcou
 * `empresa.aceita_ofertas_externas` (consentimento exigido pela LGPD).
 */

export interface NovaOferta {
  titulo: string;
  descricao?: string;
  produtoId?: string | null;
  precoOfertaCentavos?: number | null;
  dias: number;
}

/** Grava um aviso para todas as empresas aprovadas, na mesma transação. */
export async function notificarClientesAprovados(
  db: PoolClient,
  aviso: { tipo: "oferta"; titulo: string; corpo?: string | null; link?: string; ofertaId?: string },
): Promise<number> {
  const r = await db.query(
    `INSERT INTO notificacao (empresa_id, tipo, titulo, corpo, link, oferta_id)
     SELECT id, $1, $2, $3, $4, $5 FROM empresa WHERE tipo = 'cliente' AND status = 'aprovado'`,
    [aviso.tipo, aviso.titulo, aviso.corpo ?? null, aviso.link ?? null, aviso.ofertaId ?? null],
  );
  return r.rowCount ?? 0;
}

export async function notificarEmpresa(db: PoolClient, empresaId: string, tipo: "pedido" | "cadastro", titulo: string, corpo?: string, link?: string) {
  await db.query(`INSERT INTO notificacao (empresa_id, tipo, titulo, corpo, link) VALUES ($1,$2,$3,$4,$5)`, [empresaId, tipo, titulo, corpo ?? null, link ?? null]);
}

export async function publicarOferta(ctx: ContextoRequisicao, o: NovaOferta): Promise<{ ofertaId: string; notificados: number }> {
  exigirPermissaoInterna(ctx, "oferta.publicar");
  const titulo = (o.titulo ?? "").trim();
  const descricao = (o.descricao ?? "").trim() || null;
  if (titulo.length < 3 || titulo.length > 120) throw new EntradaInvalidaError("Título com 3 a 120 caracteres");
  if (descricao && descricao.length > 600) throw new EntradaInvalidaError("Descrição com até 600 caracteres");
  if (!Number.isInteger(o.dias) || o.dias < 1 || o.dias > 90) throw new EntradaInvalidaError("Validade entre 1 e 90 dias");
  const preco = o.precoOfertaCentavos ?? null;
  if (preco !== null && (!Number.isInteger(preco) || preco <= 0)) throw new EntradaInvalidaError("Preço de oferta inválido");
  if (preco !== null && !o.produtoId) throw new EntradaInvalidaError("Escolha o produto da oferta");

  return comContexto(ctx, async (db) => {
    let nomeProduto: string | null = null;
    if (o.produtoId) {
      const p = await db.query<{ descricao: string; liberado_venda: boolean }>(`SELECT descricao, liberado_venda FROM produto WHERE id = $1`, [o.produtoId]);
      if (!p.rows[0]) throw new EntradaInvalidaError("Produto não encontrado");
      if (!p.rows[0].liberado_venda) throw new EntradaInvalidaError("Produto não está liberado para venda");
      nomeProduto = p.rows[0].descricao;
    }
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO oferta (titulo, descricao, produto_id, preco_oferta_centavos, fim, criada_por)
       VALUES ($1,$2,$3,$4, now() + make_interval(days => $5), $6) RETURNING id`,
      [titulo, descricao, o.produtoId || null, preco, o.dias, ctx.usuarioId],
    );
    const ofertaId = rows[0]!.id;
    const precoTxt = preco !== null ? ` por ${(preco / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : "";
    const notificados = await notificarClientesAprovados(db, {
      tipo: "oferta",
      titulo,
      corpo: [nomeProduto ? `${nomeProduto}${precoTxt}` : null, descricao].filter(Boolean).join(" · ") || null,
      link: "/portal#catalogo",
      ofertaId,
    });
    await db.query(
      `INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id, depois) VALUES ($1,'oferta.publicar','oferta',$2::text,$3)`,
      [ctx.usuarioId, ofertaId, JSON.stringify({ titulo, produto_id: o.produtoId ?? null, preco, dias: o.dias, notificados })],
    );
    return { ofertaId, notificados };
  });
}

export async function encerrarOferta(ctx: ContextoRequisicao, ofertaId: string): Promise<void> {
  exigirPermissaoInterna(ctx, "oferta.publicar");
  await comContexto(ctx, async (db) => {
    const r = await db.query(`UPDATE oferta SET ativa = false WHERE id = $1 AND ativa`, [ofertaId]);
    if (!r.rowCount) throw new EntradaInvalidaError("Oferta não encontrada ou já encerrada");
    await db.query(`INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id) VALUES ($1,'oferta.encerrar','oferta',$2::text)`, [ctx.usuarioId, ofertaId]);
  });
}

export interface OfertaAdmin {
  id: string;
  titulo: string;
  produto: string | null;
  precoOfertaCentavos: number | null;
  fim: string;
  notificados: number;
  lidas: number;
}

export async function listarOfertasAtivasAdmin(ctx: ContextoRequisicao): Promise<OfertaAdmin[]> {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  return comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ id: string; titulo: string; produto: string | null; preco: string | null; fim: Date; notificados: string; lidas: string }>(
      `SELECT o.id, o.titulo, p.descricao AS produto, o.preco_oferta_centavos AS preco, o.fim,
              count(n.id) AS notificados, count(n.lida_em) AS lidas
         FROM oferta o
         LEFT JOIN produto p ON p.id = o.produto_id
         LEFT JOIN notificacao n ON n.oferta_id = o.id
        WHERE o.ativa AND o.fim > now()
        GROUP BY o.id, p.descricao
        ORDER BY o.criada_em DESC`,
    );
    return rows.map((r) => ({
      id: r.id, titulo: r.titulo, produto: r.produto, precoOfertaCentavos: r.preco === null ? null : Number(r.preco),
      fim: r.fim.toISOString(), notificados: Number(r.notificados), lidas: Number(r.lidas),
    }));
  });
}

export interface Notificacao {
  id: number;
  tipo: string;
  titulo: string;
  corpo: string | null;
  link: string | null;
  lida: boolean;
  criadaEm: string;
}

export async function listarNotificacoes(ctx: ContextoRequisicao, limite = 20): Promise<{ itens: Notificacao[]; naoLidas: number }> {
  if (ctx.tipo !== "cliente") throw new AcessoNegadoError();
  return comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ id: string; tipo: string; titulo: string; corpo: string | null; link: string | null; lida_em: Date | null; criada_em: Date }>(
      `SELECT n.id, n.tipo, n.titulo, n.corpo, n.link, n.lida_em, n.criada_em
         FROM notificacao n
         LEFT JOIN oferta o ON o.id = n.oferta_id
        WHERE n.empresa_id = $1 AND (o.id IS NULL OR (o.ativa AND o.fim > now()))
        ORDER BY n.criada_em DESC LIMIT $2`,
      [ctx.empresaId, limite],
    );
    const nl = await db.query<{ n: string }>(
      `SELECT count(*) AS n FROM notificacao n LEFT JOIN oferta o ON o.id = n.oferta_id
        WHERE n.empresa_id = $1 AND n.lida_em IS NULL AND (o.id IS NULL OR (o.ativa AND o.fim > now()))`,
      [ctx.empresaId],
    );
    return {
      itens: rows.map((r) => ({ id: Number(r.id), tipo: r.tipo, titulo: r.titulo, corpo: r.corpo, link: r.link, lida: !!r.lida_em, criadaEm: r.criada_em.toISOString() })),
      naoLidas: Number(nl.rows[0]!.n),
    };
  });
}

export async function marcarNotificacoesLidas(ctx: ContextoRequisicao): Promise<void> {
  if (ctx.tipo !== "cliente") throw new AcessoNegadoError();
  await comContexto(ctx, (db) =>
    db.query(`UPDATE notificacao SET lida_em = now() WHERE empresa_id = $1 AND lida_em IS NULL`, [ctx.empresaId]),
  );
}
