"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enviar } from "@/lib/rotulos";

type Decisao = "aprovado" | "pendente_documentos" | "reprovado";
const ROTULO: Record<Decisao, string> = { aprovado: "Aprovar", pendente_documentos: "Pedir documento", reprovado: "Reprovar" };

export function DecisaoCadastro({ empresaId, statusAtual }: { empresaId: string; statusAtual: string }) {
  const router = useRouter();
  const [decisao, setDecisao] = useState<Decisao | null>(null);
  const [justificativa, setJustificativa] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  if (!decisao) {
    return (
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn btn-pequeno btn-verde" onClick={() => setDecisao("aprovado")}>Aprovar</button>
        {statusAtual !== "pendente_documentos" && (
          <button type="button" className="btn btn-pequeno btn-contorno" onClick={() => setDecisao("pendente_documentos")}>Pedir documento</button>
        )}
        <button type="button" className="btn btn-pequeno btn-contorno" onClick={() => setDecisao("reprovado")}>Reprovar</button>
      </div>
    );
  }

  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 260 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setErro(null);
        setOcupado(true);
        try {
          await enviar(`/api/admin/cadastros/${empresaId}/decisao`, { decisao, justificativa });
          setDecisao(null);
          router.refresh();
        } catch (err) {
          setErro((err as Error).message);
        } finally {
          setOcupado(false);
        }
      }}
    >
      <input
        aria-label="Justificativa da decisão"
        required
        autoFocus
        value={justificativa}
        onChange={(e) => setJustificativa(e.target.value)}
        placeholder={decisao === "aprovado" ? "Ex.: documentos conferidos" : decisao === "reprovado" ? "Motivo da reprovação" : "Qual documento falta"}
        style={{ padding: 8, border: "1px solid #c9d2e0", borderRadius: 8 }}
      />
      <div style={{ display: "flex", gap: 6 }}>
        <button type="submit" disabled={ocupado} className={`btn btn-pequeno ${decisao === "aprovado" ? "btn-verde" : "btn-escuro"}`}>{ROTULO[decisao]}</button>
        <button type="button" className="btn btn-pequeno btn-contorno" onClick={() => setDecisao(null)}>Voltar</button>
      </div>
      {erro && <div role="alert" className="erro" style={{ fontSize: 13 }}>{erro}</div>}
    </form>
  );
}
