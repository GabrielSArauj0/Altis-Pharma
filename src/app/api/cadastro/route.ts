import { solicitarCadastro } from "@/server/cadastro/solicitar";
import { responderErro } from "@/server/http";

// Rota pública. Em produção: limitar taxa por IP e adicionar captcha (ver especificação, seção 11).
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const valor = (nome: string) => String(form.get(nome) ?? "");
    const firebaseToken = valor("firebaseToken");
    const apiKey = process.env.FIREBASE_WEB_API_KEY;
    if (!firebaseToken || !apiKey) return Response.json({ erro: "Entre com Google para solicitar o cadastro." }, { status: 401 });
    const validacao = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: firebaseToken }),
      cache: "no-store",
    });
    if (!validacao.ok) return Response.json({ erro: "Sessão Google inválida ou expirada. Entre novamente." }, { status: 401 });
    const identidade = await validacao.json() as { users?: Array<{ localId: string; email?: string; emailVerified?: boolean }> };
    const googleUser = identidade.users?.[0];
    if (!googleUser?.localId || !googleUser.email || !googleUser.emailVerified) {
      return Response.json({ erro: "Use uma conta Google com e-mail verificado." }, { status: 401 });
    }
    const identificacao = form.get("documentoIdentificacao");
    const complementares = form.getAll("documentosComplementares");
    const uploads = [
      ...(identificacao && typeof identificacao !== "string" && identificacao.size > 0 ? [{ tipo: "identificacao" as const, file: identificacao }] : []),
      ...complementares.filter((arquivo) => typeof arquivo !== "string" && arquivo.size > 0).map((arquivo) => ({ tipo: "complementar" as const, file: arquivo as File })),
    ];
    if (uploads.length > 10) return Response.json({ erro: "Envie no máximo 10 documentos" }, { status: 400 });
    if (uploads.some(({ file }) => file.size > 10 * 1024 * 1024)) return Response.json({ erro: "Cada documento deve ter até 10 MB" }, { status: 400 });
    if (uploads.reduce((total, { file }) => total + file.size, 0) > 25 * 1024 * 1024) return Response.json({ erro: "O total dos documentos deve ser de até 25 MB" }, { status: 400 });
    const documentos = await Promise.all(uploads.map(async ({ tipo, file }) => ({
      tipo,
      nome: file.name,
      mimeType: file.type,
      conteudo: new Uint8Array(await file.arrayBuffer()),
    })));
    const r = await solicitarCadastro({
      documento: valor("documento"),
      nome: valor("nome"),
      razaoSocial: valor("razaoSocial") || undefined,
      email: valor("email"),
      firebaseEmail: googleUser.email,
      telefone: valor("telefone"),
      instagram: valor("instagram") || undefined,
      estadoAtuacao: valor("estadoAtuacao"),
      cep: valor("cep"),
      logradouro: valor("logradouro"),
      numero: valor("numero"),
      complemento: valor("complemento") || undefined,
      cidade: valor("cidade"),
      uf: valor("estadoAtuacao"),
      firebaseUid: googleUser.localId,
      documentos,
      aceitaEmailPromocional: ["true", "on"].includes(valor("aceitaEmailPromocional")),
    });
    return Response.json({ protocolo: r.protocolo }, { status: 201 });
  } catch (e) {
    return responderErro(e);
  }
}
