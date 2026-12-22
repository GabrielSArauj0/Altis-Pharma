import { obterContexto } from "@/server/auth/sessao";
import { linkDoPedido } from "@/server/pedidos/whatsapp";
import { responderErro } from "@/server/http";

/** Link wa.me para consultar manualmente o frete dos itens de um pedido. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto(req);
    const { id } = await params;
    const url = await linkDoPedido(ctx, id);
    if (!url) return Response.json({ erro: "WhatsApp da Altis não configurado" }, { status: 503 });
    return Response.json({ url });
  } catch (e) {
    return responderErro(e);
  }
}
