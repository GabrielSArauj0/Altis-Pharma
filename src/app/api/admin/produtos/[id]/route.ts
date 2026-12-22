import { obterContexto } from "@/server/auth/sessao";
import { editarProdutoCatalogo } from "@/server/admin/produtos";
import { lerJson, responderErro } from "@/server/http";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto(req);
    const { id } = await params;
    const b = await lerJson(req);
    await editarProdutoCatalogo(ctx, id, { descricao: String(b.descricao ?? ""), imagemUrl: String(b.imagemUrl ?? "") });
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}
