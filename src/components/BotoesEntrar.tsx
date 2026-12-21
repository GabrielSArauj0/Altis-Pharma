"use client";

import { useState } from "react";
import { enviar } from "@/lib/rotulos";

export function BotoesEntrar() {
  const [erro, setErro] = useState<string | null>(null);
  const entrar = async (perfil: "cliente" | "altis") => {
    setErro(null);
    try {
      const r = await enviar<{ destino: string }>("/api/dev/entrar", { perfil });
      window.location.href = r.destino;
    } catch (e) {
      setErro((e as Error).message);
    }
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <button type="button" className="btn btn-verde" onClick={() => entrar("cliente")}>
        Cliente — Ana, Farmácia Exemplo
      </button>
      <button type="button" className="btn btn-escuro" onClick={() => entrar("altis")}>
        Equipe Altis — Carla, gestora
      </button>
      {erro && <div role="alert" className="erro">{erro}</div>}
    </div>
  );
}
