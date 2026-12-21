/**
 * Testes dos serviços usados pelas telas, sobre os dados de demonstração do seed.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { prepararBanco } from "./setup";
import { seed, cnpjCom } from "../scripts/seed";
import type { ContextoRequisicao } from "@/server/db/pool";
import { listarCatalogoPublico, listarCatalogoCliente } from "@/server/catalogo/catalogo";
import { criarPedidoDoCarrinho, cotarCarrinho, SemCdCompletoError, listarPedidosDoCliente } from "@/server/pedidos/carrinho";
import { solicitarCadastro, CadastroDuplicadoError } from "@/server/cadastro/solicitar";
import { decidirCadastro, alterarLiberacaoVenda, listarCadastrosPendentes, resumoPainel } from "@/server/admin/painel";
import { AcessoNegadoError } from "@/server/auth/permissoes";
import { assinarSessao, verificarSessao, contextoDoUsuario } from "@/server/auth/sessao";
import { cnpjValido } from "@/server/util";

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
});

describe("catálogo", () => {
  it("público não expõe preço, estoque nem SKU bloqueado", async () => {
    const { produtos } = await listarCatalogoPublico();
    expect(produtos.length).toBe(5);
    expect(produtos.map((p) => p.sku)).not.toContain("400092");
    for (const p of produtos) {
      expect(Object.keys(p).sort()).toEqual(["apresentacao", "categoria", "descricao", "id", "sku"]);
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
  it("cria e confirma o pedido no CD que tem tudo, com preço da tabela e frete do servidor", async () => {
    const r = await criarPedidoDoCarrinho(ana, {
      itens: [{ produtoId: prod["100231"], quantidade: 10 }, { produtoId: prod["100377"], quantidade: 5 }],
      cep: "60110-000", servico: "rodoviario",
    }, "k-1");
    expect(r.status).toBe("aguardando_pagamento");
    expect(r.cd).toBe("CD Fortaleza");
    const p = await umValor<{ subtotal_centavos: string; frete_centavos: string; cep_entrega: string }>(`SELECT * FROM pedido WHERE id = $1`, [r.pedidoId]);
    expect(Number(p.subtotal_centavos)).toBe(10 * 890 + 5 * 1290);
    expect(r.totalCentavos).toBe(Number(p.subtotal_centavos) + Number(p.frete_centavos));
    expect(p.cep_entrega).toBe("60110000");
    expect(await reservadoNoCd("100231", "FOR")).toBe(60 + 10);
  });

  it("escolhe outro CD quando o primeiro não tem a quantidade", async () => {
    const r = await criarPedidoDoCarrinho(ana, {
      itens: [{ produtoId: prod["300512"], quantidade: 150 }, { produtoId: prod["100377"], quantidade: 50 }],
      cep: "40000-000", servico: "expresso",
    }, "k-2");
    expect(r.cd).toBe("CD Salvador");
  });

  it("recusa quando nenhum CD tem todos os itens, sem gravar nada", async () => {
    const antes = Number((await umValor<{ n: string }>(`SELECT count(*) AS n FROM pedido`)).n);
    await expect(criarPedidoDoCarrinho(ana, {
      itens: [{ produtoId: prod["300457"], quantidade: 5 }], cep: "60000000", servico: "rodoviario",
    }, "k-3")).rejects.toBeInstanceOf(SemCdCompletoError);
    expect(Number((await umValor<{ n: string }>(`SELECT count(*) AS n FROM pedido`)).n)).toBe(antes);
  });

  it("SKU bloqueado para venda não entra no pedido", async () => {
    await expect(criarPedidoDoCarrinho(ana, {
      itens: [{ produtoId: prod["400092"], quantidade: 1 }], cep: "60000000", servico: "rodoviario",
    }, "k-4")).rejects.toBeInstanceOf(SemCdCompletoError);
  });

  it("mesmo Idempotency-Key não cria pedido duplicado", async () => {
    const entrada = { itens: [{ produtoId: prod["100231"], quantidade: 1 }], cep: "60000000", servico: "rodoviario" };
    const [a, b] = await Promise.all([criarPedidoDoCarrinho(ana, entrada, "dup"), criarPedidoDoCarrinho(ana, entrada, "dup")]);
    expect(a.numero).toBe(b.numero);
  });

  it("entrada inválida é recusada antes do banco", async () => {
    await expect(criarPedidoDoCarrinho(ana, { itens: [], cep: "60000000", servico: "rodoviario" }, "x")).rejects.toThrow(/vazio/);
    await expect(criarPedidoDoCarrinho(ana, { itens: [{ produtoId: prod["100231"], quantidade: -1 }], cep: "60000000", servico: "rodoviario" }, "x")).rejects.toThrow(/Quantidade/);
    await expect(criarPedidoDoCarrinho(ana, { itens: [{ produtoId: prod["100231"], quantidade: 1 }], cep: "123", servico: "rodoviario" }, "x")).rejects.toThrow(/CEP/);
  });

  it("cotação mostra o CD de origem e duas opções", async () => {
    const c = await cotarCarrinho(ana, [{ produtoId: prod["100231"], quantidade: 2 }], "60000-000");
    expect(c.cd.codigo).toBe("FOR");
    expect(c.opcoes).toHaveLength(2);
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
    const r = await solicitarCadastro({ cnpj, razaoSocial: "Nova Farmácia", email: "Compras@Nova.com.br" });
    expect(r.protocolo).toMatch(/^ALT-\d{4}-[0-9A-F]{8}$/);
    const e = await umValor<{ status: string; email_contato: string }>(`SELECT status, email_contato FROM empresa WHERE cnpj = $1`, [cnpj]);
    expect(e).toEqual({ status: "recebido", email_contato: "compras@nova.com.br" });
    await expect(solicitarCadastro({ cnpj, razaoSocial: "Outra", email: "a@b.com" })).rejects.toBeInstanceOf(CadastroDuplicadoError);
  });

  it("recusa CNPJ inválido", async () => {
    await expect(solicitarCadastro({ cnpj: "12345678000100", razaoSocial: "X Ltda", email: "a@b.com" })).rejects.toThrow(/CNPJ/);
  });
});

describe("painel", () => {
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
