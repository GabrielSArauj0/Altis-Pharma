import { obterContexto } from "@/server/auth/sessao";
import { criarPedidoDoCarrinho } from "@/server/pedidos/carrinho";
import { lerJson, responderErro } from "@/server/http";

/** Cria e confirma o pedido a partir do carrinho. Exige cabeçalho Idempotency-Key. */
export async function POST(req: Request) {
  try {
    const ctx = await obterContexto(req);
    const chave = req.headers.get("idempotency-key") ?? "";
    if (!chave || chave.length > 100) return Response.json({ erro: "Cabeçalho Idempotency-Key obrigatório" }, { status: 400 });
    const b = await lerJson(req);
    const r = await criarPedidoDoCarrinho(ctx, { itens: b.itens, cep: b.cep, endereco: b.endereco }, chave);
    return Response.json(r, { status: 201 });
  } catch (e) {
    return responderErro(e);
  }
}
