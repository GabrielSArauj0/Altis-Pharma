import { obterContexto } from "@/server/auth/sessao";
import { cancelarPedido } from "@/server/pedidos/confirmar";
import { lerJson, responderErro } from "@/server/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto(req);
    const { id } = await params;
    const { motivo } = await lerJson(req);
    await cancelarPedido(ctx, id, String(motivo ?? ""));
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}
