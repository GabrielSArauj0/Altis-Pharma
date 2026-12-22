import { obterContexto } from "@/server/auth/sessao";
import { editarCampanhaEmail, type EntradaCampanha } from "@/server/ofertas/campanhas";
import { lerJson, responderErro } from "@/server/http";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto(req); const b = await lerJson(req); const { id } = await params;
    const entrada: EntradaCampanha = { titulo: String(b.titulo ?? ""), assunto: String(b.assunto ?? ""), mensagem: String(b.mensagem ?? ""), agendadaEm: b.agendadaEm ? String(b.agendadaEm) : null, fim: String(b.fim ?? ""),
      produtos: Array.isArray(b.produtos) ? b.produtos.map((p) => ({ produtoId: String((p as Record<string, unknown>).produtoId ?? ""), precoOfertaCentavos: Number((p as Record<string, unknown>).precoOfertaCentavos) })) : [] };
    await editarCampanhaEmail(ctx, id, entrada); return Response.json({ ok: true });
  } catch (e) { return responderErro(e); }
}
