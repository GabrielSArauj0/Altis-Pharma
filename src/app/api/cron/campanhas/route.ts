import { processarCampanhasAgendadas } from "@/server/ofertas/campanhas";

export async function POST(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.get("authorization") !== `Bearer ${segredo}`) return Response.json({ erro: "Não autorizado" }, { status: 401 });
  try { return Response.json(await processarCampanhasAgendadas()); }
  catch (e) { console.error("Falha ao processar campanhas", e); return Response.json({ erro: "Falha ao processar campanhas" }, { status: 500 }); }
}
