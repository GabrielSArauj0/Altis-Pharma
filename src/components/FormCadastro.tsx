"use client";

import { useState } from "react";
import { enviar } from "@/lib/rotulos";

export function FormCadastro() {
  const [protocolo, setProtocolo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (protocolo) {
    return (
      <div role="status" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 26 }}>Solicitação recebida</h3>
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          Protocolo <strong style={{ color: "var(--navy)" }}>{protocolo}</strong>. A equipe Altis vai analisar e responder por e-mail.
        </p>
        <button type="button" className="btn btn-contorno" style={{ alignSelf: "start" }} onClick={() => setProtocolo(null)}>
          Nova solicitação
        </button>
      </div>
    );
  }

  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 18 }}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setErro(null);
        setEnviando(true);
        try {
          const r = await enviar<{ protocolo: string }>("/api/cadastro", Object.fromEntries(f));
          setProtocolo(r.protocolo);
        } catch (err) {
          setErro((err as Error).message);
        } finally {
          setEnviando(false);
        }
      }}
    >
      <h3 style={{ margin: 0, fontSize: 22 }}>Solicitar cadastro</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
        <label className="campo">CNPJ<input name="cnpj" required inputMode="numeric" placeholder="00.000.000/0000-00" /></label>
        <label className="campo">Razão social<input name="razaoSocial" required minLength={3} placeholder="Nome da empresa" /></label>
        <label className="campo">E-mail<input name="email" type="email" required placeholder="compras@empresa.com.br" /></label>
        <label className="campo">Telefone<input name="telefone" type="tel" placeholder="(85) 90000-0000" /></label>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        O envio de documentos (contrato social, licenças) entra na próxima fase; por enquanto a Altis solicita por e-mail.
      </p>
      {erro && <div role="alert" className="erro">{erro}</div>}
      <button type="submit" className="btn btn-verde" disabled={enviando} style={{ alignSelf: "start", minWidth: 220 }}>
        {enviando ? "Enviando…" : "Enviar solicitação"}
      </button>
    </form>
  );
}
