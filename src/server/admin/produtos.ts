import { randomBytes } from "node:crypto";
import { comContexto, type ContextoRequisicao } from "../db/pool";
import { AcessoNegadoError, exigirPermissaoInterna } from "../auth/permissoes";
import { EntradaInvalidaError } from "../util";

export interface CategoriaProduto { id: string; nome: string }
export interface ProdutoEditavel { id: string; sku: string; descricao: string; imagemUrl: string | null }

function imagemValida(valor: string) {
  return /^https:\/\//i.test(valor) || /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(valor) || /^\/images\/produtos\/[a-z0-9._-]+\.(?:png|jpe?g|webp|gif)$/i.test(valor);
}

export async function listarProdutosEditaveis(ctx: ContextoRequisicao): Promise<ProdutoEditavel[]> {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  return comContexto(ctx, async (db) => (await db.query<ProdutoEditavel>(
    `SELECT id, sku, descricao, imagem_url AS "imagemUrl" FROM produto WHERE ativo ORDER BY descricao`,
  )).rows);
}

export async function editarProdutoCatalogo(
  ctx: ContextoRequisicao,
  produtoId: string,
  entrada: { descricao: string; imagemUrl?: string },
): Promise<void> {
  exigirPermissaoInterna(ctx, "produto.liberar_venda");
  const descricao = (entrada.descricao ?? "").trim();
  const imagemUrl = (entrada.imagemUrl ?? "").trim() || null;
  if (descricao.length < 3 || descricao.length > 200) throw new EntradaInvalidaError("Informe um nome de 3 a 200 caracteres");
  if (imagemUrl && imagemUrl.length > 2_800_000) throw new EntradaInvalidaError("A imagem é muito grande");
  if (imagemUrl && !imagemValida(imagemUrl)) {
    throw new EntradaInvalidaError("Use uma URL HTTPS, uma imagem enviada ou um arquivo da pasta pública de produtos");
  }
  await comContexto(ctx, async (db) => {
    const antes = await db.query<{ descricao: string; imagem_url: string | null }>(
      `SELECT descricao, imagem_url FROM produto WHERE id = $1 AND ativo FOR UPDATE`, [produtoId],
    );
    if (!antes.rows[0]) throw new EntradaInvalidaError("Produto não encontrado");
    await db.query(`UPDATE produto SET descricao = $2, imagem_url = $3 WHERE id = $1`, [produtoId, descricao, imagemUrl]);
    await db.query(
      `INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id, antes, depois)
       VALUES ($1, 'produto.editar', 'produto', $2, $3, $4)`,
      [ctx.usuarioId, produtoId, JSON.stringify({ descricao: antes.rows[0].descricao, imagem: Boolean(antes.rows[0].imagem_url) }), JSON.stringify({ descricao, imagem: Boolean(imagemUrl) })],
    );
  });
}

export async function listarCategoriasProduto(ctx: ContextoRequisicao): Promise<CategoriaProduto[]> {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  return comContexto(ctx, async (db) => (await db.query<CategoriaProduto>(
    "SELECT id, nome FROM categoria ORDER BY nome",
  )).rows);
}

export async function criarProdutoCatalogo(
  ctx: ContextoRequisicao,
  entrada: { descricao: string; apresentacao?: string; categoriaId: string; precoCentavos: number; imagemUrl?: string },
): Promise<{ produtoId: string; sku: string; tabelasAtualizadas: number; clientesComAcesso: number }> {
  exigirPermissaoInterna(ctx, "produto.liberar_venda");
  const descricao = (entrada.descricao ?? "").trim();
  const apresentacao = (entrada.apresentacao ?? "").trim();
  if (descricao.length < 3 || descricao.length > 200) throw new EntradaInvalidaError("Informe uma descrição de 3 a 200 caracteres");
  if (apresentacao.length > 200) throw new EntradaInvalidaError("Apresentação muito longa");
  if (!Number.isSafeInteger(entrada.precoCentavos) || entrada.precoCentavos <= 0) throw new EntradaInvalidaError("Preço inválido");
  const imagemUrl = (entrada.imagemUrl ?? "").trim() || null;
  if (imagemUrl && imagemUrl.length > 2_800_000) throw new EntradaInvalidaError("A imagem é muito grande");
  if (imagemUrl && !imagemValida(imagemUrl)) {
    throw new EntradaInvalidaError("Use uma URL HTTPS, uma imagem enviada ou um arquivo da pasta pública de produtos");
  }

  try {
    return await comContexto(ctx, async (db) => {
      const categoria = await db.query("SELECT 1 FROM categoria WHERE id = $1", [entrada.categoriaId]);
      if (!categoria.rowCount) throw new EntradaInvalidaError("Categoria não encontrada");
      const tabelas = await db.query<{ id: string }>(
        `SELECT id FROM tabela_preco
         WHERE vigencia_inicio <= current_date AND (vigencia_fim IS NULL OR vigencia_fim >= current_date)`,
      );
      if (!tabelas.rowCount) throw new EntradaInvalidaError("Cadastre uma tabela de preço vigente antes de incluir produtos");
      let produto: { id: string; sku: string } | undefined;
      for (let tentativa = 0; tentativa < 10 && !produto; tentativa++) {
        const sku = `ALT-${randomBytes(6).toString("hex").toUpperCase()}`;
        produto = (await db.query<{ id: string; sku: string }>(
          `INSERT INTO produto (sku, descricao, apresentacao, categoria_id, imagem_url, liberado_venda, ativo)
           VALUES ($1,$2,$3,$4,$5,true,true) ON CONFLICT (sku) DO NOTHING RETURNING id, sku`,
          [sku, descricao, apresentacao || null, entrada.categoriaId, imagemUrl],
        )).rows[0];
      }
      if (!produto) throw new Error("Não foi possível gerar um SKU exclusivo. Tente novamente.");
      for (const tabela of tabelas.rows) {
        await db.query("INSERT INTO item_preco (tabela_preco_id, produto_id, preco_centavos) VALUES ($1,$2,$3)",
          [tabela.id, produto.id, entrada.precoCentavos]);
      }
      const acesso = await db.query<{ total: string }>(
        `SELECT count(DISTINCT e.id) AS total
         FROM empresa e JOIN tabela_preco t ON (t.empresa_id = e.id OR t.grupo_preco_id = e.grupo_preco_id)
         WHERE e.tipo = 'cliente' AND e.status = 'aprovado' AND t.id = ANY($1::uuid[])`,
        [tabelas.rows.map((t) => t.id)],
      );
      await db.query(
        `INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id, depois)
         VALUES ($1, 'produto.criar', 'produto', $2, $3)`,
        [ctx.usuarioId, produto.id, JSON.stringify({ sku: produto.sku, descricao, categoria_id: entrada.categoriaId, preco_centavos: entrada.precoCentavos, imagem: Boolean(imagemUrl), tabelas_preco: tabelas.rows.length })],
      );
      return { produtoId: produto.id, sku: produto.sku, tabelasAtualizadas: tabelas.rows.length, clientesComAcesso: Number(acesso.rows[0]?.total ?? 0) };
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new EntradaInvalidaError("Já existe um produto com esse SKU");
    throw e;
  }
}
