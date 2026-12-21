import { obterContexto } from "@/server/auth/sessao";
import { publicarOferta } from "@/server/ofertas/ofertas";
import { lerJson, responderErro } from "@/server/http";

export async function POST(req: Request) {
  try {
    const ctx = await obterContexto(req);
    const b = await lerJson(req);
    const preco = b.precoOferta === undefined || b.precoOferta === null || b.precoOferta === "" ? null : Math.round(Number(String(b.precoOferta).replace(",", ".")) * 100);
    const r = await publicarOferta(ctx, {
      titulo: String(b.titulo ?? ""),
      descricao: b.descricao ? String(b.descricao) : undefined,
      produtoId: b.produtoId ? String(b.produtoId) : null,
      precoOfertaCentavos: preco !== null && Number.isFinite(preco) ? preco : preco === null ? null : -1,
      dias: Number(b.dias),
    });
    return Response.json(r, { status: 201 });
  } catch (e) {
    return responderErro(e);
  }
}
