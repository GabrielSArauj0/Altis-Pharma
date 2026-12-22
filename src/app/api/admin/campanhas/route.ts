import { obterContexto } from "@/server/auth/sessao";
import { criarCampanhaEmail, type EntradaCampanha } from "@/server/ofertas/campanhas";
import { lerJson, responderErro } from "@/server/http";

function entrada(b: Record<string, unknown>): EntradaCampanha {
  return { titulo: String(b.titulo ?? ""), assunto: String(b.assunto ?? ""), mensagem: String(b.mensagem ?? ""), agendadaEm: b.agendadaEm ? String(b.agendadaEm) : null,
    fim: String(b.fim ?? ""), produtos: Array.isArray(b.produtos) ? b.produtos.map((p) => ({ produtoId: String((p as Record<string, unknown>).produtoId ?? ""), precoOfertaCentavos: Number((p as Record<string, unknown>).precoOfertaCentavos) })) : [] };
}

export async function POST(req: Request) {
  try { const ctx = await obterContexto(req); const b = await lerJson(req); return Response.json(await criarCampanhaEmail(ctx, entrada(b)), { status: 201 }); }
  catch (e) { return responderErro(e); }
}
