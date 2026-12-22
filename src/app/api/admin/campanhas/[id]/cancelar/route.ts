import { obterContexto } from "@/server/auth/sessao";
import { cancelarCampanhaEmail } from "@/server/ofertas/campanhas";
import { responderErro } from "@/server/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { const ctx = await obterContexto(req); await cancelarCampanhaEmail(ctx, (await params).id); return Response.json({ ok: true }); }
  catch (e) { return responderErro(e); }
}
