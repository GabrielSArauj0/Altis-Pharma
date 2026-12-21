/**
 * Pedido pelo WhatsApp com Pix manual, e ofertas avisadas só a clientes cadastrados.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { prepararBanco } from "./setup";
import { seed, cnpjCom } from "../scripts/seed";
import type { ContextoRequisicao } from "@/server/db/pool";
import { contextoDoUsuario } from "@/server/auth/sessao";
import { criarPedidoDoCarrinho } from "@/server/pedidos/carrinho";
import { listarCatalogoCliente } from "@/server/catalogo/catalogo";
import { montarMensagemPedido, linkWhatsApp, linkDoPedido } from "@/server/pedidos/whatsapp";
import { publicarOferta, encerrarOferta, listarNotificacoes, marcarNotificacoesLidas } from "@/server/ofertas/ofertas";
import { confirmarPagamentoPix, aprovarPedido, listarPedidosEmAberto } from "@/server/admin/pedidos";
import { AcessoNegadoError } from "@/server/auth/permissoes";
import { cancelarPedido } from "@/server/pedidos/confirmar";

process.env.SESSION_SECRET = "segredo-de-teste-com-mais-de-32-caracteres!!";
process.env.ALTIS_WHATSAPP = "55 (85) 99827-9694";

let admin: Pool;
let app: Pool;
let ana: ContextoRequisicao;
let carla: ContextoRequisicao;
let outro: ContextoRequisicao; // segunda empresa aprovada
const prod: Record<string, string> = {};
const q = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await admin.query(sql, p)).rows[0] as T;

beforeAll(async () => {
  ({ admin, app } = await prepararBanco());
  await seed(process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://rebecasales@localhost:5432/altis_teste");
  for (const r of (await admin.query(`SELECT id, sku FROM produto`)).rows) prod[r.sku] = r.id;
  ana = (await contextoDoUsuario((await q<{ id: string }>(`SELECT id FROM usuario WHERE email = 'ana@farmaciaexemplo.com.br'`)).id))!;
  carla = (await contextoDoUsuario((await q<{ id: string }>(`SELECT id FROM usuario WHERE email = 'carla@altispharma.com.br'`)).id))!;
  const grupo = (await q<{ id: string }>(`SELECT id FROM grupo_preco LIMIT 1`)).id;
  const emp = (await q<{ id: string }>(`INSERT INTO empresa (tipo, cnpj, razao_social, status, grupo_preco_id) VALUES ('cliente',$1,'Drogaria Dois','aprovado',$2) RETURNING id`, [cnpjCom("777888990001"), grupo])).id;
  const u = (await q<{ id: string }>(`INSERT INTO usuario (email, hash_senha) VALUES ('bia@dois.com.br','!') RETURNING id`)).id;
  await admin.query(`INSERT INTO vinculo_usuario_empresa (usuario_id, empresa_id, perfil) VALUES ($1,$2,'cliente_comprador')`, [u, emp]);
  outro = (await contextoDoUsuario(u))!;
});
afterAll(async () => {
  await app?.end();
  await admin?.end();
});

const comprar = (ctx: ContextoRequisicao, sku: string, n: number, chave: string) =>
  criarPedidoDoCarrinho(ctx, { itens: [{ produtoId: prod[sku], quantidade: n }], cep: "60110-000", servico: "rodoviario" }, chave);

describe("pedido pelo WhatsApp", () => {
  it("mensagem traz cliente, itens, frete e total", () => {
    const m = montarMensagemPedido({
      numero: 42, razaoSocial: "Farmácia X", cnpj: "11222333000181", comprador: "ana@x.br",
      itens: [{ descricao: "Analgésico", sku: "1", quantidade: 3, precoUnitarioCentavos: 890 }],
      subtotalCentavos: 2670, freteCentavos: 2680, servicoFrete: "Rodoviário", prazoDias: 3, cep: "60110000", cd: "CD Fortaleza",
      aguardandoAprovacao: false,
    });
    expect(m).toContain("#42");
    expect(m).toContain("11.222.333/0001-81");
    expect(m).toContain("3 × Analgésico");
    expect(m).toMatch(/Total: R\$\s53,50/);
    expect(m).toContain("chave Pix");
  });

  it("link wa.me codifica o texto", () => {
    const url = linkWhatsApp("5585998279694", "Olá & total: R$ 10\nlinha 2");
    expect(url).toBe("https://wa.me/5585998279694?text=Ol%C3%A1%20%26%20total%3A%20R%24%2010%0Alinha%202");
  });

  it("criar pedido devolve o link com o número da Altis e os dados do pedido", async () => {
    const r = await comprar(ana, "100231", 3, "w1");
    expect(r.whatsappUrl).toMatch(/^https:\/\/wa\.me\/5585998279694\?text=/);
    const texto = decodeURIComponent(r.whatsappUrl!.split("text=")[1]!);
    expect(texto).toContain(`#${r.numero}`);
    expect(texto).toContain("Farmácia Exemplo Ltda");
  });

  it("sem número configurado, o pedido é gravado e o link vem vazio", async () => {
    const antes = process.env.ALTIS_WHATSAPP;
    process.env.ALTIS_WHATSAPP = "";
    const r = await comprar(ana, "100231", 1, "w2");
    process.env.ALTIS_WHATSAPP = antes;
    expect(r.whatsappUrl).toBeNull();
    expect((await q<{ status: string }>(`SELECT status FROM pedido WHERE id = $1`, [r.pedidoId])).status).toBe("aguardando_pagamento");
  });

  it("outra empresa não consegue gerar o link de um pedido que não é dela", async () => {
    const r = await comprar(ana, "100231", 1, "w3");
    await expect(linkDoPedido(outro, r.pedidoId)).rejects.toBeInstanceOf(AcessoNegadoError);
    expect(await linkDoPedido(ana, r.pedidoId)).toContain("wa.me");
  });
});

describe("Pix confirmado no painel", () => {
  it("só funcionário com permissão confirma; o cliente é avisado no sino", async () => {
    const r = await comprar(ana, "100377", 2, "p1");
    await expect(confirmarPagamentoPix(ana, r.pedidoId)).rejects.toBeInstanceOf(AcessoNegadoError);
    const semPermissao: ContextoRequisicao = { tipo: "interno", usuarioId: (carla as { usuarioId: string }).usuarioId, permissoes: new Set(["auditoria.ler"]) };
    await expect(confirmarPagamentoPix(semPermissao, r.pedidoId)).rejects.toBeInstanceOf(AcessoNegadoError);

    await confirmarPagamentoPix(carla, r.pedidoId);
    const p = await q<{ status: string; pagamento_confirmado_em: Date | null }>(`SELECT status, pagamento_confirmado_em FROM pedido WHERE id = $1`, [r.pedidoId]);
    expect(p.status).toBe("confirmado");
    expect(p.pagamento_confirmado_em).not.toBeNull();
    const { itens } = await listarNotificacoes(ana);
    expect(itens.some((n) => n.titulo === `Pedido #${r.numero}: pagamento confirmado`)).toBe(true);
    await expect(confirmarPagamentoPix(carla, r.pedidoId)).rejects.toThrow(/confirmado/);
    // pedido pago: o cliente não cancela mais (estorno é com a Altis)
    await expect(cancelarPedido(ana, r.pedidoId, "desisti")).rejects.toThrow(/confirmado/);
  });

  it("pedido grande: aprovar e depois confirmar o Pix", async () => {
    const r = await comprar(ana, "300512", 40, "p2"); // 40 × R$ 57 = R$ 2.280 < limite → ajustar limite
    expect(r.status).toBe("aguardando_pagamento");
    process.env.LIMITE_APROVACAO_CENTAVOS = "100000";
    const g = await comprar(ana, "300512", 30, "p3");
    delete process.env.LIMITE_APROVACAO_CENTAVOS;
    expect(g.status).toBe("aguardando_aprovacao");
    await expect(confirmarPagamentoPix(carla, g.pedidoId)).rejects.toThrow(/aguardando_aprovacao/);
    await aprovarPedido(carla, g.pedidoId);
    await confirmarPagamentoPix(carla, g.pedidoId);
    expect((await listarPedidosEmAberto(carla)).some((p) => p.id === g.pedidoId)).toBe(false);
  });
});

describe("ofertas e sino", () => {
  it("oferta do seed já vale no catálogo e no carrinho", async () => {
    const protetor = (await listarCatalogoCliente(ana)).find((p) => p.sku === "200118")!;
    expect(protetor.precoTabelaCentavos).toBe(4250);
    expect(protetor.precoCentavos).toBe(3690);
    expect(protetor.oferta?.titulo).toMatch(/13% off/);
    const r = await comprar(ana, "200118", 2, "o1");
    const item = await q<{ preco_unitario_centavos: string }>(`SELECT preco_unitario_centavos FROM pedido_item WHERE pedido_id = $1`, [r.pedidoId]);
    expect(Number(item.preco_unitario_centavos)).toBe(3690);
  });

  it("cliente não publica oferta", async () => {
    await expect(publicarOferta(ana, { titulo: "Hack", dias: 1 })).rejects.toBeInstanceOf(AcessoNegadoError);
  });

  it("avisa só empresas aprovadas; pendentes e reprovadas ficam de fora", async () => {
    const aprovadas = Number((await q<{ n: string }>(`SELECT count(*) AS n FROM empresa WHERE tipo='cliente' AND status='aprovado'`)).n);
    const r = await publicarOferta(carla, { titulo: "Antiácido em promoção", produtoId: prod["100377"], precoOfertaCentavos: 990, dias: 3 });
    expect(r.notificados).toBe(aprovadas);
    const pendentes = await q<{ n: string }>(
      `SELECT count(*) AS n FROM notificacao n JOIN empresa e ON e.id = n.empresa_id WHERE n.oferta_id = $1 AND e.status <> 'aprovado'`, [r.ofertaId]);
    expect(Number(pendentes.n)).toBe(0);
    expect((await listarNotificacoes(outro)).itens.some((n) => n.titulo === "Antiácido em promoção")).toBe(true);
  });

  it("uma empresa não vê os avisos da outra", async () => {
    await comprar(ana, "100231", 1, "o2");
    const g = await q<{ numero: string; id: string }>(`SELECT id, numero FROM pedido WHERE empresa_id = $1 AND status='aguardando_pagamento' ORDER BY criado_em DESC LIMIT 1`, [(ana as { empresaId: string }).empresaId]);
    await confirmarPagamentoPix(carla, g.id);
    const deOutro = await listarNotificacoes(outro);
    expect(deOutro.itens.some((n) => n.titulo.startsWith(`Pedido #${g.numero}`))).toBe(false);
  });

  it("marcar como lidas zera o contador do sino", async () => {
    expect((await listarNotificacoes(ana)).naoLidas).toBeGreaterThan(0);
    await marcarNotificacoesLidas(ana);
    expect((await listarNotificacoes(ana)).naoLidas).toBe(0);
  });

  it("encerrar oferta volta o preço de tabela e tira o aviso do sino", async () => {
    const r = await publicarOferta(carla, { titulo: "Seringa barata", produtoId: prod["300512"], precoOfertaCentavos: 4000, dias: 2 });
    expect((await listarCatalogoCliente(ana)).find((p) => p.sku === "300512")!.precoCentavos).toBe(4000);
    await encerrarOferta(carla, r.ofertaId);
    expect((await listarCatalogoCliente(ana)).find((p) => p.sku === "300512")!.precoCentavos).toBe(5700);
    expect((await listarNotificacoes(ana)).itens.some((n) => n.titulo === "Seringa barata")).toBe(false);
  });

  it("validações da oferta", async () => {
    await expect(publicarOferta(carla, { titulo: "x", dias: 1 })).rejects.toThrow(/Título/);
    await expect(publicarOferta(carla, { titulo: "Sem produto", precoOfertaCentavos: 100, dias: 1 })).rejects.toThrow(/produto/);
    await expect(publicarOferta(carla, { titulo: "Bloqueado", produtoId: prod["400092"], precoOfertaCentavos: 100, dias: 1 })).rejects.toThrow(/liberado/);
    await expect(publicarOferta(carla, { titulo: "Validade", dias: 0 })).rejects.toThrow(/Validade/);
  });
});
