import { obterContexto } from "@/server/auth/sessao";
import { registrarEntradaEstoque } from "@/server/admin/painel";
import { lerJson, responderErro } from "@/server/http";

export async function POST(req: Request) {
  try {
    const ctx = await obterContexto(req);
    const b = await lerJson(req);
    await registrarEntradaEstoque(ctx, {
      produtoId: String(b.produtoId ?? ""),
      cdCodigo: String(b.cdCodigo ?? ""),
      lote: String(b.lote ?? ""),
      validade: String(b.validade ?? ""),
      quantidade: Number(b.quantidade),
    });
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}
