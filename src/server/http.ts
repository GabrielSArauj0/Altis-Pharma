import { EstoqueInsuficienteError } from "./estoque/reserva";
import { SemCdCompletoError } from "./pedidos/carrinho";

/** Converte erros conhecidos em respostas HTTP; o resto vira 500 sem vazar detalhes. */
export function responderErro(err: unknown): Response {
  if (err instanceof EstoqueInsuficienteError) {
    return Response.json({ erro: "Estoque acabou enquanto você comprava. Atualize a página e ajuste as quantidades.", produtoId: err.produtoId, disponivel: err.disponivel }, { status: 409 });
  }
  if (err instanceof SemCdCompletoError) {
    return Response.json({ erro: "Nenhum CD tem todos os itens nessa quantidade.", faltas: err.faltas }, { status: 409 });
  }
  const status = (err as { status?: number })?.status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    return Response.json({ erro: (err as Error).message }, { status });
  }
  console.error(err); // em produção: logger estruturado + alerta
  return Response.json({ erro: "Erro interno. Tente de novo em instantes." }, { status: 500 });
}

export async function lerJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const corpo = await req.json();
    return corpo && typeof corpo === "object" ? (corpo as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
