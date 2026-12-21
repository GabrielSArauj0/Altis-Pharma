import { obterContexto } from "@/server/auth/sessao";
import { alterarLiberacaoVenda } from "@/server/admin/painel";
import { lerJson, responderErro } from "@/server/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto(req);
    const { id } = await params;
    const b = await lerJson(req);
    await alterarLiberacaoVenda(ctx, id, b.liberado === true, String(b.justificativa ?? ""));
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}
