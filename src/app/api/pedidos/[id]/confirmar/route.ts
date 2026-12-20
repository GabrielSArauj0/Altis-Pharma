import { obterContexto } from "@/server/auth/sessao";
import { confirmarPedido } from "@/server/pedidos/confirmar";
import { EstoqueInsuficienteError } from "@/server/estoque/reserva";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto(req);
    const { id } = await params;
    const chave = req.headers.get("idempotency-key");
    if (!chave || chave.length > 100) {
      return Response.json({ erro: "Cabeçalho Idempotency-Key obrigatório" }, { status: 400 });
    }
    const resultado = await confirmarPedido(ctx, id, chave);
    return Response.json(resultado);
  } catch (err) {
    if (err instanceof EstoqueInsuficienteError) {
      return Response.json(
        { erro: "estoque_insuficiente", produtoId: err.produtoId, disponivel: err.disponivel },
        { status: 409 },
      );
    }
    const status = (err as { status?: number }).status;
    if (status && status >= 400 && status < 500) {
      return Response.json({ erro: (err as Error).message }, { status });
    }
    console.error(err); // em produção: logger estruturado + alerta
    return Response.json({ erro: "Erro interno" }, { status: 500 });
  }
}
