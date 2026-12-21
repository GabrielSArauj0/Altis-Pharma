import { solicitarCadastro } from "@/server/cadastro/solicitar";
import { lerJson, responderErro } from "@/server/http";

// Rota pública. Em produção: limitar taxa por IP e adicionar captcha (ver especificação, seção 11).
export async function POST(req: Request) {
  try {
    const b = await lerJson(req);
    const r = await solicitarCadastro({
      cnpj: String(b.cnpj ?? ""),
      razaoSocial: String(b.razaoSocial ?? ""),
      email: String(b.email ?? ""),
      telefone: b.telefone ? String(b.telefone) : undefined,
    });
    return Response.json(r, { status: 201 });
  } catch (e) {
    return responderErro(e);
  }
}
