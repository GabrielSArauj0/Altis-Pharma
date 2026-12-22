import { obterContexto } from "@/server/auth/sessao";
import { criarCentroDistribuicao } from "@/server/admin/painel";
import { lerJson, responderErro } from "@/server/http";

export async function POST(req: Request) {
  try {
    const ctx = await obterContexto(req);
    const b = await lerJson(req);
    await criarCentroDistribuicao(ctx, {
      codigo: String(b.codigo ?? ""),
      nome: String(b.nome ?? ""),
      cep: String(b.cep ?? ""),
      endereco: String(b.endereco ?? ""),
    });
    return Response.json({ ok: true }, { status: 201 });
  } catch (e) {
    return responderErro(e);
  }
}
