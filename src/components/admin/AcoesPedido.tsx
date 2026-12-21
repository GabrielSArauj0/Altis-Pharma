"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enviar } from "@/lib/rotulos";

/** "Pix recebido" ou "Aprovar", com confirmação em dois toques para evitar clique por engano. */
export function AcoesPedido({ pedidoId, numero, status, podePix, podeAprovar }: { pedidoId: string; numero: number; status: string; podePix: boolean; podeAprovar: boolean }) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const acao =
    status === "aguardando_pagamento" && podePix
      ? { rota: "pix-recebido", rotulo: "Pix recebido", pergunta: `Confirmar que o Pix do pedido #${numero} caiu na conta?` }
      : status === "aguardando_aprovacao" && podeAprovar
        ? { rota: "aprovar", rotulo: "Aprovar pedido", pergunta: `Aprovar o pedido #${numero}? O cliente passa a aguardar a chave Pix.` }
        : null;
  if (!acao) return null;

  if (!confirmando) {
    return (
      <button type="button" className="btn btn-pequeno btn-verde" onClick={() => { setConfirmando(true); setErro(null); }}>
        {acao.rotulo}
      </button>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 13 }}>{acao.pergunta}</span>
      <div style={{ display: "flex", gap: 6 }}>
        <button
          type="button"
          disabled={ocupado}
          className="btn btn-pequeno btn-escuro"
          onClick={async () => {
            setOcupado(true);
            try {
              await enviar(`/api/admin/pedidos/${pedidoId}/${acao.rota}`, {});
              setConfirmando(false);
              router.refresh();
            } catch (e) {
              setErro((e as Error).message);
            } finally {
              setOcupado(false);
            }
          }}
        >
          Sim, confirmar
        </button>
        <button type="button" className="btn btn-pequeno btn-contorno" onClick={() => setConfirmando(false)}>Voltar</button>
      </div>
      {erro && <div role="alert" className="erro" style={{ fontSize: 13 }}>{erro}</div>}
    </div>
  );
}
