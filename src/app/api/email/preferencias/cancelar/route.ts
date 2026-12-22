import { cancelarConsentimentoPorLink } from "@/server/ofertas/campanhas";
import { responderErro } from "@/server/http";

export async function POST(req: Request) {
  try { const b = await req.json() as { empresa?: unknown; token?: unknown }; if (typeof b.empresa !== "string" || typeof b.token !== "string") return Response.json({ erro: "Link inválido" }, { status: 400 });
    await cancelarConsentimentoPorLink(b.empresa, b.token); return Response.json({ ok: true }); }
  catch (e) { return responderErro(e); }
}
