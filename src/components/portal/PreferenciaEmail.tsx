"use client";

import { useState } from "react";
import { enviar } from "@/lib/rotulos";

export function PreferenciaEmail({ aceita }: { aceita: boolean }) {
  const [marcado, setMarcado] = useState(aceita);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  return <form onSubmit={async (e) => {
    e.preventDefault(); setErro(null); setOk(false); setOcupado(true);
    try { await enviar("/api/portal/preferencias/promocoes", { aceitaEmailPromocional: marcado }); setOk(true); }
    catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
    <label style={{ display: "flex", alignItems: "flex-start", gap: 9, fontSize: 13, lineHeight: 1.45 }}>
      <input type="checkbox" checked={marcado} onChange={(e) => { setMarcado(e.target.checked); setOk(false); }} style={{ marginTop: 2 }} />
      <span>Receber campanhas e ofertas da Altis por e-mail</span>
    </label>
    <button className="btn btn-pequeno btn-contorno" type="submit" disabled={ocupado}>{ocupado ? "Salvando…" : "Salvar preferência"}</button>
    {ok && <span role="status" className="muted" style={{ fontSize: 12 }}>Preferência atualizada.</span>}
    {erro && <span role="alert" className="erro">{erro}</span>}
  </form>;
}
