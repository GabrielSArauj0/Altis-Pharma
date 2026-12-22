import { obterContexto } from "@/server/auth/sessao";
import { criarProdutoCatalogo } from "@/server/admin/produtos";
import { EntradaInvalidaError } from "@/server/util";
import { lerJson, responderErro } from "@/server/http";

export async function POST(req: Request) {
  try {
    const ctx = await obterContexto(req);
    const b = await lerJson(req);
    const rawPreco = String(b.preco ?? "").trim();
    if (!/^\d{1,9}([,.]\d{1,2})?$/.test(rawPreco)) throw new EntradaInvalidaError("Informe o preço em reais, por exemplo 12,90");
    const precoCentavos = Math.round(Number(rawPreco.replace(",", ".")) * 100);
    const r = await criarProdutoCatalogo(ctx, {
      descricao: String(b.descricao ?? ""),
      apresentacao: String(b.apresentacao ?? ""),
      categoriaId: String(b.categoriaId ?? ""),
      precoCentavos,
      imagemUrl: String(b.imagemUrl ?? ""),
    });
    return Response.json(r, { status: 201 });
  } catch (e) {
    return responderErro(e);
  }
}
