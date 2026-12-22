import { comContexto, type ContextoRequisicao } from "../db/pool";
import { AcessoNegadoError, exigirPermissaoInterna } from "../auth/permissoes";
import { EntradaInvalidaError } from "../util";
import { TransicaoInvalidaError } from "../pedidos/confirmar";

function exigirInterno(ctx: ContextoRequisicao) {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
}

export async function criarCentroDistribuicao(
  ctx: ContextoRequisicao,
  entrada: { codigo: string; nome: string; cep: string; endereco: string },
): Promise<void> {
  exigirPermissaoInterna(ctx, "estoque.ajustar");
  const codigo = (entrada.codigo ?? "").trim().toUpperCase();
  const nome = (entrada.nome ?? "").trim();
  const cep = (entrada.cep ?? "").replace(/\D/g, "");
  const endereco = (entrada.endereco ?? "").trim();
  if (!/^[A-Z0-9-]{2,12}$/.test(codigo)) throw new EntradaInvalidaError("Use um código de 2 a 12 letras, números ou hífen");
  if (nome.length < 3 || nome.length > 120) throw new EntradaInvalidaError("Informe o nome do CD");
  if (!/^\d{8}$/.test(cep)) throw new EntradaInvalidaError("Informe um CEP válido");
  if (endereco.length < 5 || endereco.length > 300) throw new EntradaInvalidaError("Informe o endereço do CD");
  try {
    await comContexto(ctx, async (db) => {
      await db.query(
        `INSERT INTO centro_distribuicao (codigo, nome, cep, endereco) VALUES ($1,$2,$3,$4)`,
        [codigo, nome, cep, endereco],
      );
      await db.query(
        `INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id, depois)
         VALUES ($1, 'estoque.cd_criar', 'centro_distribuicao', $2, $3)`,
        [ctx.usuarioId, codigo, JSON.stringify({ nome, cep, endereco })],
      );
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new EntradaInvalidaError("Já existe um CD com esse código");
    throw e;
  }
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

/** Recebe unidades em um CD e lote; pedidos confirmados reservam o saldo automaticamente. */
export async function registrarEntradaEstoque(
  ctx: ContextoRequisicao,
  entrada: { produtoId: string; cdCodigo: string; lote: string; validade: string; quantidade: number },
): Promise<void> {
  exigirPermissaoInterna(ctx, "estoque.ajustar");
  const lote = entrada.lote?.trim();
  if (!entrada.produtoId || !entrada.cdCodigo || !lote || lote.length > 100) throw new EntradaInvalidaError("Informe produto, CD e número do lote");
  if (!Number.isInteger(entrada.quantidade) || entrada.quantidade < 1 || entrada.quantidade > 1_000_000) throw new EntradaInvalidaError("Quantidade inválida");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entrada.validade) || !Number.isFinite(Date.parse(`${entrada.validade}T00:00:00Z`))) throw new EntradaInvalidaError("Validade inválida");

  await comContexto(ctx, async (db) => {
    const produto = await db.query<{ descricao: string }>(`SELECT descricao FROM produto WHERE id = $1 AND ativo`, [entrada.produtoId]);
    const cd = await db.query<{ id: string }>(`SELECT id FROM centro_distribuicao WHERE codigo = $1 AND ativo`, [entrada.cdCodigo]);
    if (!produto.rows[0] || !cd.rows[0]) throw new EntradaInvalidaError("Produto ou CD não encontrado");
    const loteRow = await db.query<{ id: string; validade: string }>(
      `INSERT INTO lote (produto_id, numero, validade) VALUES ($1,$2,$3)
       ON CONFLICT (produto_id, numero) DO UPDATE SET numero = EXCLUDED.numero
       RETURNING id, validade::text`, [entrada.produtoId, lote, entrada.validade],
    );
    const loteAtual = loteRow.rows[0];
    if (!loteAtual) throw new Error("Não foi possível registrar o lote");
    if (String(loteAtual.validade).slice(0, 10) !== entrada.validade) throw new EntradaInvalidaError("Esse lote já existe com outra validade");
    const saldo = await db.query<{ id: string }>(
      `INSERT INTO saldo (cd_id, lote_id, fisico) VALUES ($1,$2,$3)
       ON CONFLICT (cd_id, lote_id) DO UPDATE SET fisico = saldo.fisico + EXCLUDED.fisico, atualizado_em = now()
       RETURNING id`, [cd.rows[0]!.id, loteAtual.id, entrada.quantidade],
    );
    const saldoAtual = saldo.rows[0];
    if (!saldoAtual) throw new Error("Não foi possível atualizar o saldo");
    await db.query(
      `INSERT INTO movimentacao (saldo_id, tipo, quantidade, motivo, referencia, usuario_id)
       VALUES ($1, 'entrada', $2, 'Entrada de estoque pelo painel', $3, $4)`,
      [saldoAtual.id, entrada.quantidade, `lote:${lote}`, ctx.usuarioId],
    );
    await db.query(
      `INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id, depois)
       VALUES ($1, 'estoque.entrada', 'saldo', $2, $3)`,
      [ctx.usuarioId, saldoAtual.id, JSON.stringify({ produto_id: entrada.produtoId, cd: entrada.cdCodigo, lote, validade: entrada.validade, quantidade: entrada.quantidade })],
    );
  });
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
    await db.query(`UPDATE produto SET liberado_venda = $2 WHERE id = $1`, [produtoId, liberado]);
    await db.query(
      `INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id, antes, depois)
       VALUES ($1, 'produto.liberacao_venda', 'produto', $2, $3, $4)`,
      [ctx.usuarioId, produtoId, JSON.stringify({ liberado_venda: antes.rows[0].liberado_venda }), JSON.stringify({ liberado_venda: liberado, justificativa })],
    );
  });
}

export interface CadastroPendente {
  id: string;
  cnpj: string | null;
  cpf: string | null;
  nomeContato: string | null;
  telefone: string | null;
  instagram: string | null;
  estadoAtuacao: string | null;
  razaoSocial: string;
  email: string | null;
  status: string;
  documentos: { id: string; tipo: string; nome: string | null; mimeType: string | null; enviadoEm: string; disponivel: boolean }[];
  recebidoEm: string;
}

export async function listarCadastrosPendentes(ctx: ContextoRequisicao): Promise<CadastroPendente[]> {
  exigirInterno(ctx);
  return comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ id: string; cnpj: string | null; cpf: string | null; nome_contato: string | null; razao_social: string; email_contato: string | null; telefone: string | null; instagram: string | null; estado_atuacao: string | null; status: string; criado_em: Date }>(
      `SELECT e.id, e.cnpj, e.cpf, e.nome_contato, e.razao_social, e.email_contato, e.telefone, e.instagram, e.estado_atuacao, e.status::text,
              e.criado_em
         FROM empresa e
        WHERE e.tipo = 'cliente' AND e.status IN ('recebido','em_analise','pendente_documentos')
        ORDER BY e.criado_em`,
    );
    const documentos = rows.length ? await db.query<{ id: string; empresa_id: string; tipo: string; arquivo_nome: string | null; mime_type: string | null; enviado_em: Date; disponivel: boolean }>(
      `SELECT id, empresa_id, tipo, arquivo_nome, mime_type, enviado_em, conteudo IS NOT NULL AS disponivel
         FROM documento WHERE empresa_id = ANY($1::uuid[]) ORDER BY enviado_em`,
      [rows.map((r) => r.id)],
    ) : { rows: [] };
    const documentosPorEmpresa = new Map<string, CadastroPendente["documentos"]>();
    for (const d of documentos.rows) {
      const lista = documentosPorEmpresa.get(d.empresa_id) ?? [];
      lista.push({ id: d.id, tipo: d.tipo, nome: d.arquivo_nome, mimeType: d.mime_type, enviadoEm: d.enviado_em.toISOString(), disponivel: d.disponivel && !!d.mime_type && !!d.arquivo_nome });
      documentosPorEmpresa.set(d.empresa_id, lista);
    }
    return rows.map((r) => ({
      id: r.id, cnpj: r.cnpj, cpf: r.cpf, nomeContato: r.nome_contato, razaoSocial: r.razao_social, email: r.email_contato,
      telefone: r.telefone, instagram: r.instagram, estadoAtuacao: r.estado_atuacao, status: r.status,
      documentos: documentosPorEmpresa.get(r.id) ?? [], recebidoEm: r.criado_em.toISOString(),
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
