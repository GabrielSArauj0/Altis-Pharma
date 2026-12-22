import { comSistema } from "@/server/db/pool";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const value = await comSistema(async (db) => (await db.query<{ imagem_url: string | null }>(`SELECT imagem_url FROM produto WHERE id=$1 AND ativo AND liberado_venda`, [id])).rows[0]?.imagem_url);
    if (!value) return new Response(null, { status: 404 });
    if (/^https:\/\//i.test(value)) return Response.redirect(value, 302);
    const match = value.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([a-z0-9+/=]+)$/i);
    if (!match) return new Response(null, { status: 404 });
    return new Response(Buffer.from(match[2]!, "base64"), { headers: { "Content-Type": match[1]!, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  } catch { return new Response(null, { status: 404 }); }
}
