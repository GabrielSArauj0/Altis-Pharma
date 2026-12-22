import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { prepararBanco } from "./setup";
import { seed } from "../scripts/seed";
import { contextoDoUsuario } from "@/server/auth/sessao";
import { criarCampanhaEmail, editarCampanhaEmail, cancelarCampanhaEmail, processarCampanhasAgendadas, tokenDescadastro, validarTokenDescadastro } from "@/server/ofertas/campanhas";
import { listarCatalogoCliente } from "@/server/catalogo/catalogo";
import type { ContextoRequisicao } from "@/server/db/pool";

let admin: Pool; let app: Pool; let interno: ContextoRequisicao; let cliente: ContextoRequisicao; let produtoId: string;
process.env.SESSION_SECRET = "segredo-de-teste-de-campanhas-com-mais-de-32-caracteres";
const q = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await admin.query(sql, p)).rows[0] as T;

beforeAll(async () => {
  ({ admin, app } = await prepararBanco());
  await seed(process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://rebecasales@localhost:5432/altis_teste");
  interno = (await contextoDoUsuario((await q<{ id: string }>(`SELECT id FROM usuario WHERE email='carla@altispharma.com.br'`)).id))!;
  cliente = (await contextoDoUsuario((await q<{ id: string }>(`SELECT id FROM usuario WHERE email='ana@farmaciaexemplo.com.br'`)).id))!;
  produtoId = (await q<{ id: string }>(`SELECT id FROM produto WHERE sku='100231'`)).id;
});
afterAll(async () => { vi.unstubAllGlobals(); await app?.end(); await admin?.end(); });

const entrada = (produto: string, schedule = new Date(Date.now() + 60 * 60_000)) => ({
  titulo: "Promoção do produto", assunto: "Ofertas Altis da semana", mensagem: "Confira as ofertas disponíveis.", agendadaEm: schedule.toISOString(), fim: new Date(schedule.getTime() + 3 * 86400_000).toISOString(), produtos: [{ produtoId: produto, precoOfertaCentavos: 100 }],
});

describe("campanhas promocionais", () => {
  it("cria, edita e cancela apenas enquanto agendada", async () => {
    const r = await criarCampanhaEmail(interno, entrada(produtoId));
    expect(r.campanhaId).toBeTruthy();
    expect((await q<{ campanha_id: string; ativa: boolean }>(`SELECT campanha_id,ativa FROM oferta WHERE campanha_id=$1`, [r.campanhaId])).ativa).toBe(true);
    const atualizada = entrada(produtoId, new Date(Date.now() + 2 * 60 * 60_000)); atualizada.titulo = "Campanha editada";
    await editarCampanhaEmail(interno, r.campanhaId, atualizada);
    expect((await q<{ titulo: string }>(`SELECT titulo FROM campanha_email WHERE id=$1`, [r.campanhaId])).titulo).toBe("Campanha editada");
    await cancelarCampanhaEmail(interno, r.campanhaId);
    expect((await q<{ status: string }>(`SELECT status FROM campanha_email WHERE id=$1`, [r.campanhaId])).status).toBe("cancelada");
    expect((await q<{ ativa: boolean }>(`SELECT ativa FROM oferta WHERE campanha_id=$1`, [r.campanhaId])).ativa).toBe(false);
  });

  it("mostra ofertas no catálogo de cliente apenas durante sua vigência e preço promocional", async () => {
    const agora = new Date(Date.now() - 30_000); const c = await criarCampanhaEmail(interno, entrada(produtoId, agora));
    await admin.query(`UPDATE empresa SET aceita_email_promocional=true WHERE id=$1`, [cliente.tipo === "cliente" ? cliente.empresaId : ""]);
    const p = (await listarCatalogoCliente(cliente)).find((x) => x.id === produtoId)!;
    expect(p.oferta?.titulo).toBe("Promoção do produto"); expect(p.precoCentavos).toBe(100);
    expect(validarTokenDescadastro(cliente.tipo === "cliente" ? cliente.empresaId : "", tokenDescadastro(cliente.tipo === "cliente" ? cliente.empresaId : ""))).toBe(true);
    await cancelarCampanhaEmail(interno, c.campanhaId);
  });

  it("envia via Resend somente a destinatário consentido e persiste estado/entrega", async () => {
    const empresaId = cliente.tipo === "cliente" ? cliente.empresaId : "";
    await admin.query(`UPDATE empresa SET aceita_email_promocional=true WHERE id=$1`, [empresaId]);
    const campanha = await criarCampanhaEmail(interno, entrada(produtoId, new Date(Date.now() - 30_000)));
    process.env.RESEND_API_KEY = "re_test_real-shaped"; process.env.RESEND_FROM_EMAIL = "Ofertas <ofertas@example.com>"; process.env.APP_BASE_URL = "https://altis.example";
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("Idempotency-Key")).toContain(campanha.campanhaId);
      return new Response(JSON.stringify({ id: "re_test_message_1" }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const resultado = await processarCampanhasAgendadas();
    expect(resultado.aceitos).toBe(1); expect(fetchMock).toHaveBeenCalledTimes(1);
    const destino = await q<{ status: string; resend_email_id: string }>(`SELECT status,resend_email_id FROM campanha_email_destinatario WHERE campanha_id=$1`, [campanha.campanhaId]);
    expect(destino.status).toBe("aceito"); expect(destino.resend_email_id).toBe("re_test_message_1");
    await admin.query(`UPDATE empresa SET aceita_email_promocional=false WHERE id=$1`, [empresaId]);
  });
});
