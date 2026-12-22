/**
 * Testes dos critérios mínimos de aceite (seção 15 da especificação).
 * Rodam contra um PostgreSQL real, porque concorrência e RLS não podem ser
 * simulados de forma confiável com mocks.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { prepararBanco, criarCenario, criarLote, criarPedidoRascunho, ctxCliente, type Cenario } from "./setup";
import { confirmarPedido, cancelarPedido } from "@/server/pedidos/confirmar";
import { EstoqueInsuficienteError } from "@/server/estoque/reserva";
import { AcessoNegadoError } from "@/server/auth/permissoes";
import { comContexto } from "@/server/db/pool";

let admin: Pool;
let app: Pool;

beforeAll(async () => {
  ({ admin, app } = await prepararBanco());
});
afterAll(async () => {
  await app?.end();
  await admin?.end();
});

const saldo = async (id: string) =>
  (await admin.query(`SELECT fisico, reservado FROM saldo WHERE id = $1`, [id])).rows[0] as { fisico: number; reservado: number };

describe("estoque sob concorrência", () => {
  it("50 compras simultâneas disputando 10 unidades: exatamente 10 confirmam", async () => {
    const c = await criarCenario(admin);
    const s = await criarLote(admin, c, 365, 10);
    const pedidos = await Promise.all(Array.from({ length: 50 }, () => criarPedidoRascunho(admin, c, "A", 1)));

    const resultados = await Promise.allSettled(
      pedidos.map((p, i) => confirmarPedido(ctxCliente(c, "A"), p, `chave-${i}`)),
    );

    const ok = resultados.filter((r) => r.status === "fulfilled");
    const falhas = resultados.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(ok).toHaveLength(10);
    expect(falhas).toHaveLength(40);
    expect(falhas.every((f) => f.reason instanceof EstoqueInsuficienteError)).toBe(true);
    expect(await saldo(s)).toEqual({ fisico: 10, reservado: 10 });
  });

  it("um pedido que não cabe não deixa nada reservado (tudo ou nada)", async () => {
    const c = await criarCenario(admin);
    const s = await criarLote(admin, c, 365, 3);
    const p = await criarPedidoRascunho(admin, c, "A", 4);
    await expect(confirmarPedido(ctxCliente(c, "A"), p, "k")).rejects.toBeInstanceOf(EstoqueInsuficienteError);
    expect((await saldo(s)).reservado).toBe(0);
    const st = await admin.query(`SELECT status FROM pedido WHERE id = $1`, [p]);
    expect(st.rows[0].status).toBe("rascunho");
  });
});

describe("FEFO e validade", () => {
  it("reserva primeiro o lote que vence antes e ignora lote com menos de 30 dias", async () => {
    const c = await criarCenario(admin);
    const quaseVencido = await criarLote(admin, c, 10, 100);
    const vence60 = await criarLote(admin, c, 60, 5);
    const vence400 = await criarLote(admin, c, 400, 5);
    const p = await criarPedidoRascunho(admin, c, "A", 7);

    await confirmarPedido(ctxCliente(c, "A"), p, "fefo");

    expect((await saldo(quaseVencido)).reservado).toBe(0);
    expect((await saldo(vence60)).reservado).toBe(5);
    expect((await saldo(vence400)).reservado).toBe(2);
  });

  it("SKU sem liberação regulatória não pode ser reservado", async () => {
    const c = await criarCenario(admin);
    await criarLote(admin, c, 365, 50);
    await admin.query(`UPDATE produto SET liberado_venda = false WHERE id = $1`, [c.produto]);
    const p = await criarPedidoRascunho(admin, c, "A", 1);
    await expect(confirmarPedido(ctxCliente(c, "A"), p, "bloq")).rejects.toBeInstanceOf(EstoqueInsuficienteError);
  });
});

describe("isolamento entre empresas", () => {
  let c: Cenario;
  let pedidoA: string;
  beforeAll(async () => {
    c = await criarCenario(admin);
    await criarLote(admin, c, 365, 100);
    pedidoA = await criarPedidoRascunho(admin, c, "A", 1);
  });

  it("empresa B não consegue confirmar pedido da empresa A, mesmo sabendo o id", async () => {
    await expect(confirmarPedido(ctxCliente(c, "B"), pedidoA, "invasao")).rejects.toBeInstanceOf(AcessoNegadoError);
  });

  it("RLS: consulta sem filtro, no contexto de B, não devolve pedidos de A", async () => {
    const linhas = await comContexto(ctxCliente(c, "B"), async (db) =>
      (await db.query(`SELECT id FROM pedido WHERE id = $1`, [pedidoA])).rows,
    );
    expect(linhas).toHaveLength(0);
    const itens = await comContexto(ctxCliente(c, "B"), async (db) =>
      (await db.query(`SELECT count(*)::int AS n FROM pedido_item WHERE pedido_id = $1`, [pedidoA])).rows[0].n,
    );
    expect(itens).toBe(0);
  });

  it("RLS: B não consegue inserir registro em nome de A", async () => {
    await expect(
      comContexto(ctxCliente(c, "B"), (db) =>
        db.query(`INSERT INTO endereco (empresa_id, tipo, cep, logradouro, numero, cidade, uf)
                  VALUES ($1,'entrega','60000000','Rua','1','Fortaleza','CE')`, [c.empresaA]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("perfil de consulta não pode confirmar pedido", async () => {
    const ctx = { ...ctxCliente(c, "A"), perfil: "cliente_consulta" as const };
    await expect(confirmarPedido(ctx, pedidoA, "consulta")).rejects.toBeInstanceOf(AcessoNegadoError);
  });
});

describe("idempotência e cancelamento", () => {
  it("reenvio com a mesma chave devolve a mesma resposta e não reserva em dobro", async () => {
    const c = await criarCenario(admin);
    const s = await criarLote(admin, c, 365, 10);
    const p = await criarPedidoRascunho(admin, c, "A", 3);
    const [r1, r2] = await Promise.all([
      confirmarPedido(ctxCliente(c, "A"), p, "mesma"),
      confirmarPedido(ctxCliente(c, "A"), p, "mesma"),
    ]);
    expect(r1).toEqual(r2);
    expect((await saldo(s)).reservado).toBe(3);
  });

  it("cancelar libera a reserva, e repetir o cancelamento é seguro", async () => {
    const c = await criarCenario(admin);
    const s = await criarLote(admin, c, 365, 10);
    const p = await criarPedidoRascunho(admin, c, "A", 4);
    await confirmarPedido(ctxCliente(c, "A"), p, "c1");
    expect((await saldo(s)).reservado).toBe(4);
    await cancelarPedido(ctxCliente(c, "A"), p, "Cliente desistiu");
    expect((await saldo(s)).reservado).toBe(0);
    await expect(cancelarPedido(ctxCliente(c, "A"), p, "de novo")).resolves.toBeUndefined();
  });

  it("pedido acima do limite vai para aprovação interna", async () => {
    const c = await criarCenario(admin);
    await criarLote(admin, c, 365, 10);
    const p = await criarPedidoRascunho(admin, c, "A", 1, 2_500_000);
    const r = await confirmarPedido(ctxCliente(c, "A"), p, "grande");
    expect(r.status).toBe("aguardando_aprovacao");
  });
});

describe("integridade no banco", () => {
  it("movimentação e auditoria não podem ser alteradas nem apagadas", async () => {
    const r = await admin.query(`SELECT id FROM movimentacao LIMIT 1`);
    await expect(admin.query(`UPDATE movimentacao SET quantidade = 999 WHERE id = $1`, [r.rows[0].id])).rejects.toThrow(/append-only/);
    await expect(admin.query(`DELETE FROM log_auditoria`)).rejects.toThrow(/append-only/);
  });

  it("banco recusa reservar mais do que o estoque físico, mesmo sem passar pela aplicação", async () => {
    const c = await criarCenario(admin);
    const s = await criarLote(admin, c, 365, 5);
    await expect(admin.query(`UPDATE saldo SET reservado = 6 WHERE id = $1`, [s])).rejects.toThrow(/saldo_consistente/);
  });

  it("produto pode ser liberado sem dimensões logísticas", async () => {
    const cat = (await admin.query(`INSERT INTO categoria (nome) VALUES ('Sem dim') RETURNING id`)).rows[0].id;
    const r = await admin.query(`INSERT INTO produto (sku, descricao, categoria_id, liberado_venda) VALUES ('X1','x',$1,true) RETURNING liberado_venda`, [cat]);
    expect(r.rows[0].liberado_venda).toBe(true);
  });
});
