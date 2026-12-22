"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enviar } from "@/lib/rotulos";

export function NovoCentro() {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  return <form style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, alignItems: "end" }} onSubmit={async (e) => {
    e.preventDefault(); const form = e.currentTarget; setErro(null); setOcupado(true);
    try { await enviar("/api/admin/cds", Object.fromEntries(new FormData(form))); form.reset(); router.refresh(); }
    catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }}>
    <label className="campo">Código<input name="codigo" required minLength={2} maxLength={12} placeholder="Ex.: FOR" /></label>
    <label className="campo">Nome do CD<input name="nome" required minLength={3} maxLength={120} placeholder="Centro de distribuição Fortaleza" /></label>
    <label className="campo">CEP<input name="cep" required inputMode="numeric" pattern="[0-9]{5}-?[0-9]{3}" placeholder="60000-000" /></label>
    <label className="campo">Endereço<input name="endereco" required minLength={5} maxLength={300} /></label>
    {erro && <div role="alert" className="erro" style={{ gridColumn: "1 / -1" }}>{erro}</div>}
    <button type="submit" className="btn btn-contorno" disabled={ocupado} style={{ justifySelf: "start" }}>{ocupado ? "Salvando…" : "Cadastrar CD"}</button>
  </form>;
}
