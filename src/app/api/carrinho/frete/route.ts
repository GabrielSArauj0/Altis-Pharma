import { obterContexto } from "@/server/auth/sessao";
import { cotarCarrinho } from "@/server/pedidos/carrinho";
import { lerJson, responderErro } from "@/server/http";

export async function POST(req: Request) {
  try {
    const ctx = await obterContexto(req);
    const b = await lerJson(req);
    return Response.json(await cotarCarrinho(ctx, b.itens, b.cep));
  } catch (e) {
    return responderErro(e);
  }
}
