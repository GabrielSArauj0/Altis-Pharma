import { comContexto, type ContextoRequisicao } from "../db/pool";
import { AcessoNegadoError, exigirPermissaoInterna } from "../auth/permissoes";
import { EntradaInvalidaError } from "../util";
import { TransicaoInvalidaError } from "../pedidos/confirmar";

function exigirInterno(ctx: ContextoRequisicao) {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
}

export interface ResumoPainel {
  pedidosHoje: number;
  aguardandoAprovacao: number;
  lotesVencendo90: number;
  cadastrosPendentes: number;
}

export async function resumoPainel(ctx: ContextoRequisicao): Promise<ResumoPainel> {
  exigirInterno(ctx);
  return comContexto(ctx, async (db) => {
    const { rows } = await db.query<Record<keyof ResumoPainel, string>>(
      `SELECT
         (SELECT count(*) FROM pedido WHERE criado_em >= date_trunc('day', now()) AND status <> 'rascunho') AS "pedidosHoje",
         (SELECT count(*) FROM pedido WHERE status = 'aguardando_aprovacao') AS "aguardandoAprovacao",
         (SELECT count(DISTINCT l.id) FROM lote l JOIN saldo s ON s.lote_id = l.id
            WHERE s.fisico > 0 AND l.validade < current_date + 90) AS "lotesVencendo90",
         (SELECT count(*) FROM empresa WHERE tipo = 'cliente' AND status IN ('recebido','em_analise','pendente_documentos')) AS "cadastrosPendentes"`,
    );
    const r = rows[0]!;
    return {
      pedidosHoje: Number(r.pedidosHoje),
      aguardandoAprovacao: Number(r.aguardandoAprovacao),
      lotesVencendo90: Number(r.lotesVencendo90),
      cadastrosPendentes: Number(r.cadastrosPendentes),
    };
  });
}

export interface LinhaEstoque {
  saldoId: string;
  produtoId: string;
  sku: string;
  produto: string;
  liberadoVenda: boolean;
  cdCodigo: string;
  cdNome: string;
  lote: string;
  validade: string;
  diasValidade: number;
  statusLote: string;
  fisico: number;
  reservado: number;
  bloqueado: number;
  disponivel: number;
}

export async function listarCds(ctx: ContextoRequisicao): Promise<{ codigo: string; nome: string }[]> {
  exigirInterno(ctx);
  return comContexto(ctx, async (db) =>
    (await db.query<{ codigo: string; nome: string }>(`SELECT codigo, nome FROM centro_distribuicao WHERE ativo ORDER BY codigo`)).rows,
  );
}

export async function listarEstoque(ctx: ContextoRequisicao, cdCodigo?: string): Promise<LinhaEstoque[]> {
  exigirInterno(ctx);
  return comContexto(ctx, async (db) => {
    const { rows } = await db.query(
      `SELECT s.id AS "saldoId", p.id AS "produtoId", p.sku, p.descricao AS produto, p.liberado_venda AS "liberadoVenda",
              cd.codigo AS "cdCodigo", cd.nome AS "cdNome", l.numero AS lote,
              to_char(l.validade, 'MM/YYYY') AS validade, (l.validade - current_date) AS "diasValidade",
              l.status AS "statusLote", s.fisico, s.reservado, s.bloqueado,
              (s.fisico - s.reservado - s.bloqueado - s.avariado) AS disponivel
         FROM saldo s
         JOIN lote l ON l.id = s.lote_id
         JOIN produto p ON p.id = l.produto_id
         JOIN centro_distribuicao cd ON cd.id = s.cd_id
        WHERE ($1::text IS NULL OR cd.codigo = $1)
        ORDER BY p.descricao, cd.codigo, l.validade`,
      [cdCodigo || null],
    );
    return rows as LinhaEstoque[];
  });
}

/** Liga/desliga a chave regulatória do SKU. Exige permissão e justificativa; fica na auditoria. */
export async function alterarLiberacaoVenda(ctx: ContextoRequisicao, produtoId: string, liberado: boolean, justificativa: string): Promise<void> {
  exigirPermissaoInterna(ctx, "produto.liberar_venda");
  if (!justificativa?.trim() || justificativa.length > 500) throw new EntradaInvalidaError("Justificativa obrigatória");
  await comContexto(ctx, async (db) => {
    const antes = await db.query<{ liberado_venda: boolean }>(`SELECT liberado_venda FROM produto WHERE id = $1 FOR UPDATE`, [produtoId]);
    if (!antes.rows[0]) throw new EntradaInvalidaError("Produto não encontrado");
    try {
      await db.query(`UPDATE produto SET liberado_venda = $2 WHERE id = $1`, [produtoId, liberado]);
    } catch (e) {
      if (String((e as Error).message).includes("liberado_exige_dimensoes")) {
        throw new EntradaInvalidaError("Cadastre peso e dimensões antes de liberar o produto");
      }
      throw e;
    }
    await db.query(
      `INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id, antes, depois)
       VALUES ($1, 'produto.liberacao_venda', 'produto', $2, $3, $4)`,
      [ctx.usuarioId, produtoId, JSON.stringify({ liberado_venda: antes.rows[0].liberado_venda }), JSON.stringify({ liberado_venda: liberado, justificativa })],
    );
  });
}

export interface CadastroPendente {
  id: string;
  cnpj: string;
  razaoSocial: string;
  email: string | null;
  status: string;
  documentos: number;
  recebidoEm: string;
}

export async function listarCadastrosPendentes(ctx: ContextoRequisicao): Promise<CadastroPendente[]> {
  exigirInterno(ctx);
  return comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ id: string; cnpj: string; razao_social: string; email_contato: string | null; status: string; docs: string; criado_em: Date }>(
      `SELECT e.id, e.cnpj, e.razao_social, e.email_contato, e.status::text,
              (SELECT count(*) FROM documento d WHERE d.empresa_id = e.id) AS docs, e.criado_em
         FROM empresa e
        WHERE e.tipo = 'cliente' AND e.status IN ('recebido','em_analise','pendente_documentos')
        ORDER BY e.criado_em`,
    );
    return rows.map((r) => ({
      id: r.id, cnpj: r.cnpj, razaoSocial: r.razao_social, email: r.email_contato, status: r.status,
      documentos: Number(r.docs), recebidoEm: r.criado_em.toISOString(),
    }));
  });
}

const DECISOES = new Set(["aprovado", "reprovado", "pendente_documentos"]);
const ABERTOS = new Set(["recebido", "em_analise", "pendente_documentos"]);

/** Decisão sobre um cadastro: registra analista, justificativa e status anterior (histórico imutável). */
export async function decidirCadastro(ctx: ContextoRequisicao, empresaId: string, decisao: string, justificativa: string): Promise<void> {
  exigirPermissaoInterna(ctx, "cliente.aprovar");
  if (!DECISOES.has(decisao)) throw new EntradaInvalidaError("Decisão inválida");
  if (!justificativa?.trim() || justificativa.length > 1000) throw new EntradaInvalidaError("Justificativa obrigatória");
  await comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ status: string; tipo: string }>(`SELECT status::text, tipo FROM empresa WHERE id = $1 FOR UPDATE`, [empresaId]);
    const e = rows[0];
    if (!e || e.tipo !== "cliente") throw new EntradaInvalidaError("Cadastro não encontrado");
    if (!ABERTOS.has(e.status)) throw new TransicaoInvalidaError(`Cadastro já está ${e.status}`);
    if (e.status === decisao) throw new TransicaoInvalidaError(`Cadastro já está ${e.status}`);
    await db.query(`UPDATE empresa SET status = $2::status_empresa WHERE id = $1`, [empresaId, decisao]);
    await db.query(
      `INSERT INTO analise_cadastral (empresa_id, de, para, justificativa, analista_id) VALUES ($1, $2::status_empresa, $3::status_empresa, $4, $5)`,
      [empresaId, e.status, decisao, justificativa.trim(), ctx.usuarioId],
    );
    await db.query(
      `INSERT INTO log_auditoria (ator_id, empresa_id, acao, entidade, entidade_id, antes, depois)
       VALUES ($1, $2::uuid, 'cadastro.decidir', 'empresa', $2::text, $3, $4)`,
      [ctx.usuarioId, empresaId, JSON.stringify({ status: e.status }), JSON.stringify({ status: decisao, justificativa })],
    );
  });
}

/** Produtos liberados para venda, para o formulário de oferta. */
export async function listarProdutosLiberados(ctx: ContextoRequisicao): Promise<{ id: string; descricao: string; sku: string }[]> {
  exigirInterno(ctx);
  return comContexto(ctx, async (db) =>
    (await db.query<{ id: string; descricao: string; sku: string }>(
      `SELECT id, descricao, sku FROM produto WHERE liberado_venda AND ativo ORDER BY descricao`,
    )).rows,
  );
}
