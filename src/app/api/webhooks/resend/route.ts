import { createHmac, timingSafeEqual } from "node:crypto";
import { receberEventoResend } from "@/server/ofertas/campanhas";

function verificar(raw: string, req: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const id = req.headers.get("svix-id"); const timestamp = req.headers.get("svix-timestamp"); const signatures = req.headers.get("svix-signature");
  if (!secret || !id || !timestamp || !signatures || !Number.isFinite(Number(timestamp)) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${raw}`).digest("base64");
  return signatures.split(" ").some((part) => {
    const value = part.split(","); if (value[0] !== "v1" || !value[1]) return false;
    const a = Buffer.from(value[1]); const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verificar(raw, req)) return Response.json({ erro: "Assinatura inválida" }, { status: 401 });
  try {
    const body = JSON.parse(raw) as { type?: string; data?: { email_id?: string } };
    if (!body.type || !body.data?.email_id) return Response.json({ erro: "Evento inválido" }, { status: 400 });
    await receberEventoResend(req.headers.get("svix-id")!, body.type, body.data.email_id, body);
    return Response.json({ ok: true });
  } catch { return Response.json({ erro: "Evento inválido" }, { status: 400 }); }
}
