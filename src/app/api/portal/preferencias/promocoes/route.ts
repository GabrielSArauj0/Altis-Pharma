import { obterContexto } from "@/server/auth/sessao";
import { definirConsentimentoEmail } from "@/server/ofertas/campanhas";
import { lerJson, responderErro } from "@/server/http";

export async function POST(req: Request) {
  try {
    const ctx = await obterContexto(req);
    const body = await lerJson(req);
    if (typeof body.aceitaEmailPromocional !== "boolean") return Response.json({ erro: "Informe uma opção válida." }, { status: 400 });
    await definirConsentimentoEmail(ctx, body.aceitaEmailPromocional);
    return Response.json({ ok: true });
  } catch (e) { return responderErro(e); }
}
