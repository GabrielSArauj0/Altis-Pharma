import type { PoolClient } from "pg";
import { getPool, comContexto, type ContextoRequisicao } from "../db/pool";
import { AcessoNegadoError, exigirPermissaoInterna } from "../auth/permissoes";

/** Validade mínima para um lote contar como vendável (mesma regra da reserva). */
export const DIAS_MINIMOS_VALIDADE = 30;

export interface ProdutoPublico {
  id: string;
  sku: string;
  descricao: string;
  apresentacao: string | null;
  categoria: string;
  imagemUrl: string | null;
}

/** Catálogo do site público: nunca traz preço, estoque ou condição comercial. */
export async function listarCatalogoPublico(categoria?: string): Promise<{ produtos: ProdutoPublico[]; categorias: string[] }> {
  const pool = getPool();
  const cats = await pool.query<{ nome: string }>(
    `SELECT DISTINCT c.nome FROM categoria c JOIN produto p ON p.categoria_id = c.id
      WHERE p.liberado_venda AND p.ativo ORDER BY c.nome`,
  );
  const { rows } = await pool.query<ProdutoPublico>(
    `SELECT p.id, p.sku, p.descricao, p.apresentacao, p.imagem_url AS "imagemUrl", c.nome AS categoria
       FROM produto p JOIN categoria c ON c.id = p.categoria_id
      WHERE p.liberado_venda AND p.ativo AND ($1::text IS NULL OR c.nome = $1)
      ORDER BY c.nome, p.descricao`,
    [categoria ?? null],
  );
  return { produtos: rows, categorias: cats.rows.map((c) => c.nome) };
}

export interface ProdutoVitrine extends ProdutoPublico {
  vendas: number;
  oferta: { titulo: string; fim: string } | null;
}

/** Metadados comerciais públicos não sensíveis para ordenar a vitrine; preços continuam privados. */
export async function listarVitrinePublica(): Promise<{ produtos: ProdutoVitrine[]; categorias: string[] }> {
  const catalogo = await listarCatalogoPublico();
  if (!catalogo.produtos.length) return { produtos: [], categorias: catalogo.categorias };
  const ids = catalogo.produtos.map((p) => p.id);
  const { rows } = await getPool().query<{ id: string; vendas: string; titulo: string | null; fim: Date | null }>(
    `SELECT p.id,
            (SELECT count(*) FROM pedido_item pi JOIN pedido pe ON pe.id=pi.pedido_id WHERE pi.produto_id=p.id AND pe.status='entregue') AS vendas,
            o.titulo, o.fim
       FROM produto p
       LEFT JOIN LATERAL (SELECT titulo,fim FROM oferta WHERE produto_id=p.id AND ativa AND inicio<=now() AND fim>now() ORDER BY preco_oferta_centavos NULLS LAST LIMIT 1) o ON true
      WHERE p.id=ANY($1::uuid[])`, [ids],
  );
  const detalhes = new Map(rows.map((r) => [r.id, r]));
  return { categorias: catalogo.categorias, produtos: catalogo.produtos.map((p) => { const d = detalhes.get(p.id); return { ...p, vendas: Number(d?.vendas ?? 0), oferta: d?.titulo && d.fim ? { titulo: d.titulo, fim: d.fim.toISOString() } : null }; }) };
}

export interface ProdutoCliente extends ProdutoPublico {
  /** Preço que será cobrado (já com oferta, se houver). */
  precoCentavos: number;
  /** Preço da tabela, para mostrar riscado quando há oferta. */
  precoTabelaCentavos: number;
  oferta: { titulo: string; fim: string } | null;
  disponivel: number;
}

/** Ofertas ativas com preço, por produto (vale a de menor preço). */
export async function ofertasAtivasPorProduto(db: PoolClient, produtoIds: string[]): Promise<Map<string, { precoCentavos: number; titulo: string; fim: string }>> {
  if (produtoIds.length === 0) return new Map();
  const { rows } = await db.query<{ produto_id: string; preco: string; titulo: string; fim: Date }>(
    `SELECT DISTINCT ON (produto_id) produto_id, preco_oferta_centavos AS preco, titulo, fim
       FROM oferta
      WHERE ativa AND preco_oferta_centavos IS NOT NULL AND produto_id = ANY($1)
        AND inicio <= now() AND fim > now()
      ORDER BY produto_id, preco_oferta_centavos`,
    [produtoIds],
  );
  return new Map(rows.map((r) => [r.produto_id, { precoCentavos: Number(r.preco), titulo: r.titulo, fim: r.fim.toISOString() }]));
}

/**
 * Preço vigente de cada produto para a empresa: a tabela da própria empresa tem
 * prioridade sobre a do grupo. Produto sem preço não aparece para o cliente.
 */
export async function precosDeTabela(db: PoolClient, empresaId: string, produtoIds?: string[]): Promise<Map<string, number>> {
  const { rows } = await db.query<{ produto_id: string; preco_centavos: string }>(
    `SELECT DISTINCT ON (ip.produto_id) ip.produto_id, ip.preco_centavos
       FROM item_preco ip
       JOIN tabela_preco t ON t.id = ip.tabela_preco_id
       JOIN empresa e ON e.id = $1
      WHERE (t.empresa_id = e.id OR t.grupo_preco_id = e.grupo_preco_id)
        AND t.vigencia_inicio <= current_date
        AND (t.vigencia_fim IS NULL OR t.vigencia_fim >= current_date)
        AND ($2::uuid[] IS NULL OR ip.produto_id = ANY($2))
      ORDER BY ip.produto_id, (t.empresa_id IS NOT NULL) DESC, t.vigencia_inicio DESC`,
    [empresaId, produtoIds ?? null],
  );
  return new Map(rows.map((r) => [r.produto_id, Number(r.preco_centavos)]));
}

/**
 * Preço que o cliente paga: o da tabela, ou o da oferta ativa se for menor.
 * Oferta só vale para produto que já tem preço de tabela para a empresa.
 */
export async function precosVigentes(db: PoolClient, empresaId: string, produtoIds?: string[]): Promise<Map<string, number>> {
  const tabela = await precosDeTabela(db, empresaId, produtoIds);
  const ofertas = await ofertasAtivasPorProduto(db, [...tabela.keys()]);
  for (const [id, o] of ofertas) {
    if (o.precoCentavos < tabela.get(id)!) tabela.set(id, o.precoCentavos);
  }
  return tabela;
}

/** Regra única de preço, oferta e estoque usada pelo cliente e pela prévia administrativa. */
async function listarProdutosPorEmpresa(db: PoolClient, empresaId: string): Promise<ProdutoCliente[]> {
  const precos = await precosDeTabela(db, empresaId);
  if (precos.size === 0) return [];
  const ofertas = await ofertasAtivasPorProduto(db, [...precos.keys()]);
  const { rows } = await db.query<Omit<ProdutoPublico, "oferta" | "vendas"> & { disponivel: string }>(
    `SELECT p.id, p.sku, p.descricao, p.apresentacao, p.imagem_url AS "imagemUrl", c.nome AS categoria,
              coalesce(sum(s.fisico - s.reservado - s.bloqueado - s.avariado)
                       FILTER (WHERE l.status = 'liberado' AND l.validade >= current_date + $2::int AND cd.ativo), 0) AS disponivel
         FROM produto p
         JOIN categoria c ON c.id = p.categoria_id
         LEFT JOIN lote l ON l.produto_id = p.id
         LEFT JOIN saldo s ON s.lote_id = l.id
         LEFT JOIN centro_distribuicao cd ON cd.id = s.cd_id
        WHERE p.liberado_venda AND p.ativo AND p.id = ANY($1)
        GROUP BY p.id, c.nome
        ORDER BY c.nome, p.descricao`,
    [[...precos.keys()], DIAS_MINIMOS_VALIDADE],
  );
  return rows.map((r) => {
    const tabela = precos.get(r.id)!;
    const o = ofertas.get(r.id);
    const comOferta = o && o.precoCentavos < tabela ? o : null;
    return { ...r, disponivel: Number(r.disponivel), precoTabelaCentavos: tabela,
      precoCentavos: comOferta ? comOferta.precoCentavos : tabela,
      oferta: comOferta ? { titulo: comOferta.titulo, fim: comOferta.fim } : null };
  });
}

/** Catálogo do portal: só produtos liberados, com preço da empresa e disponível somado nos CDs ativos. */
export async function listarCatalogoCliente(ctx: ContextoRequisicao): Promise<ProdutoCliente[]> {
  if (ctx.tipo !== "cliente") throw new AcessoNegadoError();
  return comContexto(ctx, (db) => listarProdutosPorEmpresa(db, ctx.empresaId));
}

/** Prévia interna do catálogo de um cliente, com verificação da permissão de análise cadastral. */
export async function listarCatalogoClienteComoAdmin(ctx: ContextoRequisicao, empresaId: string): Promise<ProdutoCliente[]> {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  exigirPermissaoInterna(ctx, "cliente.aprovar");
  return comContexto(ctx, async (db) => {
    const empresa = await db.query(`SELECT 1 FROM empresa WHERE id=$1 AND tipo='cliente'`, [empresaId]);
    if (!empresa.rowCount) throw new AcessoNegadoError("Cliente não encontrado");
    return listarProdutosPorEmpresa(db, empresaId);
  });
}
