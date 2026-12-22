export interface EmailCampanha {
  para: string;
  assunto: string;
  html: string;
  texto: string;
  chaveIdempotencia: string;
}

export function configuracaoResend() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const de = process.env.RESEND_FROM_EMAIL?.trim();
  const baseUrl = process.env.APP_BASE_URL?.trim().replace(/\/$/, "");
  if (!apiKey || !de || !baseUrl) throw new Error("Configure RESEND_API_KEY, RESEND_FROM_EMAIL e APP_BASE_URL para enviar campanhas.");
  return { apiKey, de, baseUrl };
}

export async function enviarEmailCampanha(email: EmailCampanha): Promise<string> {
  const { apiKey, de } = configuracaoResend();
  const resposta = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": email.chaveIdempotencia,
    },
    body: JSON.stringify({ from: de, to: [email.para], subject: email.assunto, html: email.html, text: email.texto }),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const body = await resposta.json().catch(() => ({})) as { id?: string; message?: string; name?: string };
  if (!resposta.ok || !body.id) {
    const detalhe = (body.message || body.name || `HTTP ${resposta.status}`).slice(0, 500);
    throw new Error(`Resend recusou o envio: ${detalhe}`);
  }
  return body.id;
}
