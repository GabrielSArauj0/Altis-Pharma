import { obterContexto } from "@/server/auth/sessao";
import { encerrarOferta } from "@/server/ofertas/ofertas";
import { responderErro } from "@/server/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto(req);
    await encerrarOferta(ctx, (await params).id);
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}
