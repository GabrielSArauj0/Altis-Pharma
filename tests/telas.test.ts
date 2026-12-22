/**
 * Testes dos serviços usados pelas telas, sobre os dados de demonstração do seed.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { prepararBanco } from "./setup";
import { seed, cnpjCom } from "../scripts/seed";
import type { ContextoRequisicao } from "@/server/db/pool";
import { listarCatalogoPublico, listarCatalogoCliente, listarVitrinePublica } from "@/server/catalogo/catalogo";
import { criarPedidoDoCarrinho, SemCdCompletoError, listarPedidosDoCliente } from "@/server/pedidos/carrinho";
import { solicitarCadastro, CadastroDuplicadoError } from "@/server/cadastro/solicitar";
import { criarProdutoCatalogo, editarProdutoCatalogo } from "@/server/admin/produtos";
import { decidirCadastro, alterarLiberacaoVenda, listarCadastrosPendentes, resumoPainel, registrarEntradaEstoque } from "@/server/admin/painel";
import { AcessoNegadoError } from "@/server/auth/permissoes";
import { assinarSessao, verificarSessao, contextoDoUsuario } from "@/server/auth/sessao";
import { cnpjValido } from "@/server/util";
import { POST as autenticarGoogle } from "@/app/api/auth/google/route";

process.env.SESSION_SECRET = "segredo-de-teste-com-mais-de-32-caracteres!!";

let admin: Pool;
let app: Pool;
let ana: ContextoRequisicao;
let carla: ContextoRequisicao;
const prod: Record<string, string> = {};

const umValor = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await admin.query(sql, p)).rows[0] as T;

beforeAll(async () => {
  ({ admin, app } = await prepararBanco());
  await seed(process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://rebecasales@localhost:5432/altis_teste");
  for (const r of (await admin.query(`SELECT id, sku FROM produto`)).rows) prod[r.sku] = r.id;
  const idAna = (await umValor<{ id: string }>(`SELECT id FROM usuario WHERE email = 'ana@farmaciaexemplo.com.br'`)).id;
  const idCarla = (await umValor<{ id: string }>(`SELECT id FROM usuario WHERE email = 'carla@altispharma.com.br'`)).id;
  ana = (await contextoDoUsuario(idAna))!;
  carla = (await contextoDoUsuario(idCarla))!;
});
afterAll(async () => {
  await app?.end();
  await admin?.end();
});

const reservadoNoCd = async (sku: string, cd: string) =>
  Number((await umValor<{ r: string }>(
    `SELECT sum(s.reservado) AS r FROM saldo s JOIN lote l ON l.id = s.lote_id JOIN produto p ON p.id = l.produto_id
       JOIN centro_distribuicao c ON c.id = s.cd_id WHERE p.sku = $1 AND c.codigo = $2`, [sku, cd])).r);

describe("sessão", () => {
  it("cookie adulterado é recusado", () => {
    const v = assinarSessao("abc");
    expect(verificarSessao(v)).toBe("abc");
    expect(verificarSessao(v.replace("abc", "xyz"))).toBeNull();
    expect(verificarSessao("abc.assinaturafalsa")).toBeNull();
  });

  it("perfil vem do banco: Ana é cliente, Carla é interna com permissões", () => {
    expect(ana.tipo).toBe("cliente");
    expect(carla.tipo).toBe("interno");
    expect(carla.tipo === "interno" && carla.permissoes.has("cliente.aprovar")).toBe(true);
  });

  it("usuário desativado perde o acesso na próxima requisição", async () => {
    const u = await umValor<{ id: string }>(`INSERT INTO usuario (email, hash_senha, ativo) VALUES ('inativo@x.br','!',false) RETURNING id`);
    expect(await contextoDoUsuario(u.id)).toBeNull();
  });

  it("primeiro login Google do e-mail configurado cria o único acesso superadmin", async () => {
    const fetchAnterior = globalThis.fetch;
    const adminAnterior = process.env.ALTIS_ADMIN_EMAIL;
    const apiAnterior = process.env.FIREBASE_WEB_API_KEY;
    process.env.ALTIS_ADMIN_EMAIL = "elenrebeca280@gmail.com";
    process.env.FIREBASE_WEB_API_KEY = "firebase-test-key";
    globalThis.fetch = async () => new Response(JSON.stringify({
      users: [{ localId: "firebase-admin-test", email: "elenrebeca280@gmail.com", emailVerified: true }],
    }), { status: 200, headers: { "content-type": "application/json" } });
    try {
      const resposta = await autenticarGoogle(new Request("http://localhost/api/auth/google", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ firebaseToken: "token-de-teste" }),
      }));
      expect(resposta.status).toBe(200);
      const usuario = await umValor<{ id: string }>(`SELECT id FROM usuario WHERE email = 'elenrebeca280@gmail.com'`);
      const ctx = await contextoDoUsuario(usuario.id);
      expect(ctx?.tipo).toBe("interno");
      expect(ctx?.tipo === "interno" && ctx.permissoes.has("cliente.aprovar")).toBe(true);
    } finally {
      globalThis.fetch = fetchAnterior;
      if (adminAnterior === undefined) delete process.env.ALTIS_ADMIN_EMAIL;
      else process.env.ALTIS_ADMIN_EMAIL = adminAnterior;
      if (apiAnterior === undefined) delete process.env.FIREBASE_WEB_API_KEY;
      else process.env.FIREBASE_WEB_API_KEY = apiAnterior;
    }
  });
});

describe("catálogo", () => {
  it("vitrine pública mostra categorias, ofertas e popularidade sem expor preços", async () => {
    const { produtos, categorias } = await listarVitrinePublica();
    expect(categorias.length).toBeGreaterThan(0);
    expect(produtos.length).toBeGreaterThan(0);
    expect(produtos.every((p) => Number.isFinite(p.vendas) && (p.oferta === null || Boolean(p.oferta.titulo)))).toBe(true);
    expect(produtos.every((p) => !("precoCentavos" in p) && !("disponivel" in p))).toBe(true);
  });

  it("público não expõe preço, estoque nem SKU bloqueado", async () => {
    const { produtos } = await listarCatalogoPublico();
    expect(produtos.length).toBe(5);
    expect(produtos.map((p) => p.sku)).not.toContain("400092");
    for (const p of produtos) {
      expect(Object.keys(p).sort()).toEqual(["apresentacao", "categoria", "descricao", "id", "imagemUrl", "sku"]);
    }
  });

  it("cliente vê preço da sua tabela e disponível somado nos CDs", async () => {
    const itens = await listarCatalogoCliente(ana);
    const analgesico = itens.find((i) => i.sku === "100231")!;
    expect(analgesico.precoCentavos).toBe(890);
    expect(analgesico.disponivel).toBe(340 + 140);
    // protetor solar: lote de Recife vence em 25 dias e não conta
    expect(itens.find((i) => i.sku === "200118")!.disponivel).toBe(36);
  });

  it("interno não usa o catálogo de cliente", async () => {
    await expect(listarCatalogoCliente(carla)).rejects.toBeInstanceOf(AcessoNegadoError);
  });
});

describe("carrinho → pedido", () => {
  it("cria e confirma o pedido no CD que tem tudo sem calcular frete", async () => {
    const r = await criarPedidoDoCarrinho(ana, {
      itens: [{ produtoId: prod["100231"], quantidade: 10 }, { produtoId: prod["100377"], quantidade: 5 }],
      cep: "60110-000",
    }, "k-1");
    expect(r.status).toBe("aguardando_pagamento");
    expect(r.cd).toBe("CD Fortaleza");
    const p = await umValor<{ subtotal_centavos: string; frete_centavos: string; cep_entrega: string; servico_frete: string | null }>(`SELECT * FROM pedido WHERE id = $1`, [r.pedidoId]);
    expect(Number(p.subtotal_centavos)).toBe(10 * 890 + 5 * 1290);
    expect(Number(p.frete_centavos)).toBe(0);
    expect(p.servico_frete).toBeNull();
    expect(r.totalCentavos).toBe(Number(p.subtotal_centavos));
    expect(p.cep_entrega).toBe("60110000");
    expect(await reservadoNoCd("100231", "FOR")).toBe(60 + 10);
  });

  it("escolhe outro CD quando o primeiro não tem a quantidade", async () => {
    const r = await criarPedidoDoCarrinho(ana, {
      itens: [{ produtoId: prod["300512"], quantidade: 150 }, { produtoId: prod["100377"], quantidade: 50 }],
      cep: "40000-000",
    }, "k-2");
    expect(r.cd).toBe("CD Salvador");
  });

  it("recusa quando nenhum CD tem todos os itens, sem gravar nada", async () => {
    const antes = Number((await umValor<{ n: string }>(`SELECT count(*) AS n FROM pedido`)).n);
    await expect(criarPedidoDoCarrinho(ana, {
      itens: [{ produtoId: prod["300457"], quantidade: 5 }], cep: "60000000",
    }, "k-3")).rejects.toBeInstanceOf(SemCdCompletoError);
    expect(Number((await umValor<{ n: string }>(`SELECT count(*) AS n FROM pedido`)).n)).toBe(antes);
  });

  it("SKU bloqueado para venda não entra no pedido", async () => {
    await expect(criarPedidoDoCarrinho(ana, {
      itens: [{ produtoId: prod["400092"], quantidade: 1 }], cep: "60000000",
    }, "k-4")).rejects.toBeInstanceOf(SemCdCompletoError);
  });

  it("mesmo Idempotency-Key não cria pedido duplicado", async () => {
    const entrada = { itens: [{ produtoId: prod["100231"], quantidade: 1 }], cep: "60000000" };
    const [a, b] = await Promise.all([criarPedidoDoCarrinho(ana, entrada, "dup"), criarPedidoDoCarrinho(ana, entrada, "dup")]);
    expect(a.numero).toBe(b.numero);
  });

  it("entrada inválida é recusada antes do banco", async () => {
    await expect(criarPedidoDoCarrinho(ana, { itens: [] }, "x")).rejects.toThrow(/vazio/);
    await expect(criarPedidoDoCarrinho(ana, { itens: [{ produtoId: prod["100231"], quantidade: -1 }] }, "x")).rejects.toThrow(/Quantidade/);
    await expect(criarPedidoDoCarrinho(ana, { itens: [{ produtoId: prod["100231"], quantidade: 1 }], cep: "123" }, "x")).rejects.toThrow(/CEP/);
  });

  it("lista de pedidos do cliente traz os pedidos criados", async () => {
    const lista = await listarPedidosDoCliente(ana);
    expect(lista.length).toBeGreaterThanOrEqual(3);
  });
});

describe("cadastro público", () => {
  it("valida CNPJ pelos dígitos verificadores", () => {
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-82")).toBe(false);
    expect(cnpjValido("00000000000000")).toBe(false);
  });

  it("aceita solicitação válida e recusa CNPJ repetido", async () => {
    const cnpj = cnpjCom("555666770001");
    const endereco = { cep: "60110-000", logradouro: "Rua Exemplo", numero: "123", cidade: "Fortaleza", uf: "CE" };
    const r = await solicitarCadastro({ cnpj, razaoSocial: "Nova Farmácia", email: "Compras@Nova.com.br", ...endereco });
    expect(r.protocolo).toMatch(/^ALT-\d{4}-[0-9A-F]{8}$/);
    const e = await umValor<{ status: string; email_contato: string }>(`SELECT status, email_contato FROM empresa WHERE cnpj = $1`, [cnpj]);
    expect(e).toEqual({ status: "recebido", email_contato: "compras@nova.com.br" });
    await expect(solicitarCadastro({ cnpj, razaoSocial: "Outra", email: "a@b.com", ...endereco })).rejects.toBeInstanceOf(CadastroDuplicadoError);
  });

  it("recusa CNPJ inválido", async () => {
    await expect(solicitarCadastro({ cnpj: "12345678000100", razaoSocial: "X Ltda", email: "a@b.com", cep: "60110-000", logradouro: "Rua X", numero: "1", cidade: "Fortaleza", uf: "CE" })).rejects.toThrow(/CNPJ/);
  });
});

describe("painel", () => {
  it("admin cria produto liberado com preço nas tabelas vigentes e ele aparece para clientes com acesso", async () => {
    const categoriaId = (await umValor<{ id: string }>(`SELECT id FROM categoria LIMIT 1`)).id;
    const criado = await criarProdutoCatalogo(carla, {
      descricao: "Produto de demonstração", apresentacao: "Caixa com 10 unidades", categoriaId, precoCentavos: 1290,
      imagemUrl: "https://altis.example/produto.webp",
    });
    expect(criado.sku).toMatch(/^ALT-[A-F0-9]{12}$/);
    const catalogo = await listarCatalogoCliente(ana);
    expect(catalogo.find((p) => p.sku === criado.sku)?.precoCentavos).toBe(1290);
    expect(catalogo.find((p) => p.sku === criado.sku)?.imagemUrl).toBe("https://altis.example/produto.webp");
    await registrarEntradaEstoque(carla, { produtoId: criado.produtoId, cdCodigo: "FOR", lote: "NOVO-TESTE-1", validade: "2035-12-31", quantidade: 12 });
    expect((await listarCatalogoCliente(ana)).find((p) => p.id === criado.produtoId)?.disponivel).toBe(12);
    await criarPedidoDoCarrinho(ana, { itens: [{ produtoId: criado.produtoId, quantidade: 3 }], cep: "60110000" }, "entrada-estoque-produto");
    expect((await listarCatalogoCliente(ana)).find((p) => p.id === criado.produtoId)?.disponivel).toBe(9);
    await editarProdutoCatalogo(carla, criado.produtoId, { descricao: "Produto renomeado", imagemUrl: "https://altis.example/novo.webp" });
    const editado = (await listarCatalogoCliente(ana)).find((p) => p.id === criado.produtoId);
    expect(editado?.descricao).toBe("Produto renomeado");
    expect(editado?.imagemUrl).toBe("https://altis.example/novo.webp");
    const outro = await criarProdutoCatalogo(carla, { descricao: "Outro produto", categoriaId, precoCentavos: 990 });
    expect(outro.sku).not.toBe(criado.sku);
  });

  it("cliente não pode cadastrar produto", async () => {
    await expect(criarProdutoCatalogo(ana, { descricao: "Produto", categoriaId: "00000000-0000-0000-0000-000000000000", precoCentavos: 100 })).rejects.toBeInstanceOf(AcessoNegadoError);
  });

  it("cliente não acessa ações do painel", async () => {
    await expect(resumoPainel(ana)).rejects.toBeInstanceOf(AcessoNegadoError);
    await expect(alterarLiberacaoVenda(ana, prod["400092"]!, true, "x")).rejects.toBeInstanceOf(AcessoNegadoError);
  });

  it("interno sem a permissão específica é barrado", async () => {
    const semPermissao: ContextoRequisicao = { tipo: "interno", usuarioId: (carla as { usuarioId: string }).usuarioId, permissoes: new Set(["auditoria.ler"]) };
    const pend = await listarCadastrosPendentes(carla);
    await expect(decidirCadastro(semPermissao, pend[0]!.id, "aprovado", "ok")).rejects.toBeInstanceOf(AcessoNegadoError);
  });

  it("aprovar cadastro grava histórico com analista e não pode ser repetido", async () => {
    const alvo = (await listarCadastrosPendentes(carla)).find((k) => k.razaoSocial === "Drogaria Boa Saúde Ltda")!;
    await decidirCadastro(carla, alvo.id, "aprovado", "Documentos conferidos");
    const h = await umValor<{ de: string; para: string; justificativa: string }>(`SELECT de, para, justificativa FROM analise_cadastral WHERE empresa_id = $1`, [alvo.id]);
    expect(h).toEqual({ de: "em_analise", para: "aprovado", justificativa: "Documentos conferidos" });
    await expect(decidirCadastro(carla, alvo.id, "reprovado", "mudei de ideia")).rejects.toThrow(/já está aprovado/);
  });

  it("liberar SKU exige justificativa e fica na auditoria", async () => {
    await expect(alterarLiberacaoVenda(carla, prod["400092"]!, true, " ")).rejects.toThrow(/Justificativa/);
    await alterarLiberacaoVenda(carla, prod["400092"]!, true, "Registro conferido");
    const a = await umValor<{ depois: { liberado_venda: boolean } }>(
      `SELECT depois FROM log_auditoria WHERE acao = 'produto.liberacao_venda' AND entidade_id = $1`, [prod["400092"]]);
    expect(a.depois.liberado_venda).toBe(true);
    const { produtos } = await listarCatalogoPublico();
    expect(produtos.map((p) => p.sku)).toContain("400092");
  });
});
