"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enviar } from "@/lib/rotulos";

export function BotaoLiberacao({ produtoId, produto, liberado, podeAlterar }: { produtoId: string; produto: string; liberado: boolean; podeAlterar: boolean }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [justificativa, setJustificativa] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const chip = (
    <span className="chip" style={{ background: liberado ? "#effbd0" : "#fde8e6", color: liberado ? "#2f4a00" : "#9a1d12" }}>
      {liberado ? "Liberado" : "Bloqueado"}
    </span>
  );
  if (!podeAlterar) return chip;

  if (!aberto) {
    return (
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {chip}
        <button type="button" className="btn btn-pequeno btn-contorno" onClick={() => setAberto(true)} aria-label={`${liberado ? "Bloquear" : "Liberar"} venda de ${produto}`}>
          {liberado ? "Bloquear" : "Liberar"}
        </button>
      </div>
    );
  }

  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 6 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setErro(null);
        setOcupado(true);
        try {
          await enviar(`/api/admin/produtos/${produtoId}/liberacao`, { liberado: !liberado, justificativa });
          setAberto(false);
          setJustificativa("");
          router.refresh();
        } catch (err) {
          setErro((err as Error).message);
        } finally {
          setOcupado(false);
        }
      }}
    >
      <input
        aria-label="Justificativa"
        required
        autoFocus
        value={justificativa}
        onChange={(e) => setJustificativa(e.target.value)}
        placeholder={liberado ? "Motivo do bloqueio" : "Base da liberação"}
        style={{ padding: 8, border: "1px solid #c9d2e0", borderRadius: 8 }}
      />
      <div style={{ display: "flex", gap: 6 }}>
        <button type="submit" disabled={ocupado} className="btn btn-pequeno btn-escuro">{liberado ? "Bloquear venda" : "Liberar venda"}</button>
        <button type="button" className="btn btn-pequeno btn-contorno" onClick={() => setAberto(false)}>Voltar</button>
      </div>
      {erro && <div role="alert" className="erro" style={{ fontSize: 13 }}>{erro}</div>}
    </form>
  );
}
