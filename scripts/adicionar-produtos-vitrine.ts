/**
 * Itens demonstrativos solicitados para compor a vitrine local.
 * Preços são provisórios, gerados para apresentação; nenhum estoque é criado.
 * Execute com `node --env-file=.env ./node_modules/tsx/dist/cli.mjs scripts/adicionar-produtos-vitrine.ts email@altis.com`.
 */
import { comContexto, comSistema } from "../src/server/db/pool";
import { contextoDoUsuario } from "../src/server/auth/sessao";
import { criarProdutoCatalogo, editarProdutoCatalogo, listarCategoriasProduto } from "../src/server/admin/produtos";

const itens = [
  { descricao: "Maalox Antiácido", apresentacao: "30 comprimidos mastigáveis · sabor menta", categoria: "Isentos de prescrição", precoCentavos: 1590, imagem: "/images/produtos/100377.jpg" },
  { descricao: "Sundown Protetor Solar FPS 50", apresentacao: "Frasco 120 ml · corpo e rosto", categoria: "Dermocosméticos", precoCentavos: 3490, imagem: "/images/produtos/200118.webp" },
  { descricao: "Cremer Luva de Procedimento M", apresentacao: "Caixa com 100 unidades · não estéril", categoria: "Material hospitalar", precoCentavos: 2290, imagem: "/images/produtos/300457.webp" },
  { descricao: "ApisBrasil Vitamina D 2.000 UI", apresentacao: "Frasco com 60 cápsulas", categoria: "Suplementos", precoCentavos: 1890, imagem: "/images/produtos/400092.png" },
  { descricao: "Redoxon Vitamina C 1 g", apresentacao: "Caixa com 10 comprimidos efervescentes · sabor laranja", categoria: "Suplementos", precoCentavos: 1990, imagem: "https://product-data.raiadrogasil.io/images/19087244.webp" },
  { descricao: "Soro Fisiológico Needs 0,9%", apresentacao: "Frasco com 500 ml", categoria: "Material hospitalar", precoCentavos: 790, imagem: "https://img.drogaraia.com.br/catalog/product/s/o/soro-fisiologico-cloreto-de-sodio-0_9_-needs-500ml-3.jpg?height=450&quality=85&type=resize&width=450" },
  { descricao: "Fita Micropore Cremer", apresentacao: "Fita branca · 25 mm x 10 m · 1 unidade", categoria: "Material hospitalar", precoCentavos: 690, imagem: "https://images.tcdn.com.br/img/img_prod/847973/fita_micropore_25mmx10mt_branca_cremer_17133_1_51aca9b3908c42173ad47a24bee60a82.jpg" },
  { descricao: "Compressa de Gaze Estéril Farmax", apresentacao: "Pacote com 10 unidades · 7,5 x 7,5 cm · 8 camadas", categoria: "Material hospitalar", precoCentavos: 590, imagem: "https://static.catalogohospitalar.com.br/upload/produtos/50177/imagem-de-compressa-gaze-farmax-esteril-7-5cm-x-7-5cm-8-camadas_g.jpg" },
  { descricao: "Máscara Cirúrgica Tripla Descarpack", apresentacao: "Caixa com 50 unidades · com elástico", categoria: "Material hospitalar", precoCentavos: 1290, imagem: "https://cdn.awsli.com.br/800x800/2593/2593485/produto/226617052/m-scara-cir-rgica-tripla-descarpack-2462ghmwug.png" },
  { descricao: "Atadura Crepe Cremer", apresentacao: "1 unidade · 10 cm x 1,8 m", categoria: "Material hospitalar", precoCentavos: 490, imagem: "https://cdn1.staticpanvel.com.br/produtos/15/108201-15.jpg" },
  { descricao: "Termômetro Digital G-Tech TH1027", apresentacao: "Termômetro clínico digital · visor LCD", categoria: "Material hospitalar", precoCentavos: 2490, imagem: "https://product-data.raiadrogasil.io/images/7170069.webp" },
  { descricao: "Curativo Nexcare Tradicional", apresentacao: "Caixa com 35 curativos adesivos", categoria: "Material hospitalar", precoCentavos: 990, imagem: "https://drogariasp.vteximg.com.br/arquivos/ids/699444-500-500/376655---curativo-nexcare-3m-tradicional-35-unidades.jpg?v=637931412430000000" },
  { descricao: "Algodão Hidrófilo Farol", apresentacao: "Caixa com 100 g · puro algodão", categoria: "Material hospitalar", precoCentavos: 890, imagem: "https://cdn.awsli.com.br/2500x2500/998/998959/produto/177232700/marketplaceml_caixa100g_4-rzguw8xec7.png" },
  { descricao: "Seringa Descartável Descarpack 3 ml", apresentacao: "Caixa com 100 unidades · agulha 25 x 7 mm", categoria: "Material hospitalar", precoCentavos: 1890, imagem: "https://images.tcdn.com.br/img/img_prod/746795/seringa_3ml_luer_slip_c_agulha_25x0_70mm_caixa_c_100_un_descarpack_3332_1_b257d2b11dc51113685aee18273b2ef2_20240715150524.jpg" },
];

async function principal() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("Informe o e-mail do usuário interno como argumento.");
  const usuarioId = await comSistema(async (db) => (await db.query<{ id: string }>(`SELECT id FROM usuario WHERE lower(email)=$1 AND ativo LIMIT 1`, [email])).rows[0]?.id);
  if (!usuarioId) throw new Error("Conta administrativa não encontrada no banco local");
  const ctx = await contextoDoUsuario(usuarioId);
  if (!ctx || ctx.tipo !== "interno" || !ctx.permissoes.has("produto.liberar_venda")) throw new Error("A conta configurada não tem permissão para cadastrar produtos");
  const categorias = await listarCategoriasProduto(ctx);

  for (const item of itens) {
    const jaExiste = await comContexto(ctx, async (db) => (await db.query(`SELECT 1 FROM produto WHERE lower(descricao)=lower($1) AND ativo`, [item.descricao])).rowCount);
    if (jaExiste) {
      const produto = await comContexto(ctx, async (db) => (await db.query<{ id: string }>(`SELECT id FROM produto WHERE lower(descricao)=lower($1) AND ativo LIMIT 1`, [item.descricao])).rows[0]);
      await editarProdutoCatalogo(ctx, produto!.id, { descricao: item.descricao, imagemUrl: item.imagem });
      console.log(`Imagem local atualizada: ${item.descricao}`); continue;
    }
    const categoria = categorias.find((c) => c.nome === item.categoria);
    if (!categoria) throw new Error(`Categoria ausente: ${item.categoria}`);
    const criado = await criarProdutoCatalogo(ctx, { descricao: item.descricao, apresentacao: item.apresentacao, categoriaId: categoria.id, precoCentavos: item.precoCentavos, imagemUrl: item.imagem });
    console.log(`Criado: ${criado.sku} · ${item.descricao} · preço demonstrativo · estoque inicial 0`);
  }
}

principal().catch((e) => { console.error(e); process.exitCode = 1; });
