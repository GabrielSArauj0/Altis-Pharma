"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enviar, reais, dataCurta, STATUS_PEDIDO, PODE_CANCELAR_CLIENTE } from "@/lib/rotulos";

interface Pedido {
  id: string;
  numero: number;
  criadoEm: string;
  status: string;
  totalCentavos: number;
  itens: number;
  cd: string | null;
}

export function PedidosCliente({ pedidos }: { pedidos: Pedido[] }) {
  const router = useRouter();
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  if (pedidos.length === 0) return <div className="empty-state"><span className="empty-state-icon">↗</span><span>Você ainda não fez pedidos. Os pedidos confirmados aparecerão aqui.</span></div>;

  return (
    <div className="tabela-box">
      <table className="tabela" style={{ minWidth: 680 }}>
        <thead>
          <tr>
            <th scope="col" style={{ width: "11%" }}>Pedido</th>
            <th scope="col" style={{ width: "12%" }}>Data</th>
            <th scope="col" style={{ width: "21%" }}>Status</th>
            <th scope="col" style={{ width: "16%" }}>CD</th>
            <th scope="col" className="num" style={{ width: "13%" }}>Total</th>
            <th scope="col" style={{ width: "27%" }}><span className="muted">Ações</span></th>
          </tr>
        </thead>
        <tbody>
          {pedidos.map((p) => {
            const s = STATUS_PEDIDO[p.status];
            return (
              <tr key={p.id}>
                <th scope="row">#{p.numero}</th>
                <td>{dataCurta(p.criadoEm)}</td>
                <td><span className="chip" style={{ background: s?.fundo, color: s?.cor }}>{s?.rotulo ?? p.status}</span></td>
                <td>{p.cd}</td>
                <td className="num">{reais(p.totalCentavos)}</td>
                <td>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "flex-start" }}>
                  {(p.status === "aguardando_pagamento" || p.status === "aguardando_aprovacao") && cancelando !== p.id && (
                    <button
                      type="button"
                      className="btn btn-pequeno"
                      style={{ background: "#25d366", color: "#0b3d1f" }}
                      onClick={async () => {
                        setErro(null);
                        // abre a aba antes do fetch para o navegador não bloquear como pop-up
                        const aba = window.open("", "_blank");
                        try {
                          const r = await fetch(`/api/pedidos/${p.id}/whatsapp`);
                          const j = await r.json();
                          if (!r.ok) throw new Error(j.erro ?? "Não foi possível abrir o WhatsApp");
                          if (aba) aba.location.href = j.url;
                          else window.location.href = j.url;
                        } catch (err) {
                          aba?.close();
                          setErro((err as Error).message);
                        }
                      }}
                    >
                      Consultar frete no WhatsApp
                    </button>
                  )}
                  {PODE_CANCELAR_CLIENTE.has(p.status) &&
                    (cancelando === p.id ? (
                      <form
                        style={{ display: "flex", flexDirection: "column", gap: 6 }}
                        onSubmit={async (e) => {
                          e.preventDefault();
                          setErro(null);
                          try {
                            await enviar(`/api/pedidos/${p.id}/cancelar`, { motivo });
                            setCancelando(null);
                            setMotivo("");
                            router.refresh();
                          } catch (err) {
                            setErro((err as Error).message);
                          }
                        }}
                      >
                        <input aria-label="Motivo do cancelamento" required value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo" style={{ padding: 8, border: "1px solid #c9d2e0", borderRadius: 8 }} />
                        <div style={{ display: "flex", gap: 6 }}>
                          <button type="submit" className="btn btn-pequeno btn-escuro">Cancelar pedido</button>
                          <button type="button" className="btn btn-pequeno btn-contorno" onClick={() => setCancelando(null)}>Voltar</button>
                        </div>
                      </form>
                    ) : (
                      <button type="button" className="btn btn-pequeno btn-contorno" onClick={() => { setCancelando(p.id); setErro(null); }}>
                        Cancelar
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {erro && <div role="alert" className="erro" style={{ marginTop: 8 }}>{erro}</div>}
    </div>
  );
}
