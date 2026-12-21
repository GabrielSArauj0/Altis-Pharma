import { obterContexto } from "@/server/auth/sessao";
import { confirmarPedido } from "@/server/pedidos/confirmar";
import { responderErro } from "@/server/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto(req);
    const { id } = await params;
    const chave = req.headers.get("idempotency-key");
    if (!chave || chave.length > 100) {
      return Response.json({ erro: "Cabeçalho Idempotency-Key obrigatório" }, { status: 400 });
    }
    return Response.json(await confirmarPedido(ctx, id, chave));
  } catch (e) {
    return responderErro(e);
  }
}
