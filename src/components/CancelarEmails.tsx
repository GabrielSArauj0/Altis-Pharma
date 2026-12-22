"use client";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

export function CancelarEmails() {
  const q = useSearchParams(); const [estado, setEstado] = useState(""); const [busy, setBusy] = useState(false);
  const cancelar = async () => { setBusy(true); try { const r = await fetch("/api/email/preferencias/cancelar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa: q.get("empresa"), token: q.get("token") }) }); const b = await r.json(); if (!r.ok) throw new Error(b.erro); setEstado("O recebimento de ofertas promocionais foi cancelado."); } catch (e) { setEstado((e as Error).message || "Não foi possível atualizar as preferências."); } finally { setBusy(false); } };
  return <div>{estado ? <p role="status">{estado}</p> : <button className="botao primario" disabled={busy || !q.get("empresa") || !q.get("token")} onClick={cancelar}>{busy ? "Atualizando…" : "Cancelar recebimento"}</button>}</div>;
}
