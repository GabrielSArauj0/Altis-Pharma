import { obterContexto } from "@/server/auth/sessao";
import { confirmarPagamentoPix } from "@/server/admin/pedidos";
import { responderErro } from "@/server/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto(req);
    await confirmarPagamentoPix(ctx, (await params).id);
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}
