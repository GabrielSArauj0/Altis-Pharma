"use client";

import { useEffect, useRef, useState } from "react";

interface Notificacao {
  id: number;
  tipo: string;
  titulo: string;
  corpo: string | null;
  link: string | null;
  lida: boolean;
  criadaEm: string;
}

const quando = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.round(min / 60)} h`;
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" });
};

/** Sino de avisos do portal: ofertas para clientes cadastrados e mudanças nos pedidos. */
export function Sino({ itens, naoLidas }: { itens: Notificacao[]; naoLidas: number }) {
  const [aberto, setAberto] = useState(false);
  const [pendentes, setPendentes] = useState(naoLidas);
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => setPendentes(naoLidas), [naoLidas]);
  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener("mousedown", fechar);
    document.addEventListener("keydown", fechar);
    return () => {
      document.removeEventListener("mousedown", fechar);
      document.removeEventListener("keydown", fechar);
    };
  }, [aberto]);

  const abrir = async () => {
    const vai = !aberto;
    setAberto(vai);
    if (vai && pendentes > 0) {
      setPendentes(0);
      await fetch("/api/notificacoes/lidas", { method: "POST" }).catch(() => {});
    }
  };

  return (
    <div ref={caixa} style={{ position: "relative" }}>
      <button
        type="button"
        onClick={abrir}
        aria-expanded={aberto}
        aria-label={pendentes > 0 ? `Avisos: ${pendentes} novo${pendentes > 1 ? "s" : ""}` : "Avisos"}
        className="btn btn-contorno"
        style={{ width: 48, padding: 0, position: "relative", borderRadius: 999 }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {pendentes > 0 && (
          <span style={{ position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, padding: "0 5px", borderRadius: 999, background: "#d92d20", color: "#fff", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {pendentes > 9 ? "9+" : pendentes}
          </span>
        )}
      </button>
      {aberto && (
        <div role="dialog" aria-label="Avisos" className="card" style={{ position: "absolute", right: 0, top: 56, width: "min(380px, calc(100vw - 32px))", padding: 0, zIndex: 20, boxShadow: "0 12px 32px rgba(9,20,38,0.16)", maxHeight: 460, overflowY: "auto" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid #eef2f8", fontWeight: 600 }}>Avisos</div>
          {itens.length === 0 && <p className="muted" style={{ padding: 16, margin: 0 }}>Nenhum aviso por enquanto. As ofertas para clientes cadastrados aparecem aqui.</p>}
          {itens.map((n) => (
            <a
              key={n.id}
              href={n.link ?? "#"}
              onClick={() => setAberto(false)}
              style={{ display: "flex", gap: 12, padding: "12px 16px", borderBottom: "1px solid #eef2f8", textDecoration: "none", color: "inherit", background: n.lida ? "#fff" : "#f5f9ff" }}
            >
              <span aria-hidden="true" style={{ flex: "0 0 32px", height: 32, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center", background: n.tipo === "oferta" ? "#f3ffd1" : "#e8edff", color: n.tipo === "oferta" ? "#3a4a00" : "#2a3fb0", fontSize: 12, fontWeight: 700 }}>
                {n.tipo === "oferta" ? "%" : "#"}
              </span>
              <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                <span style={{ fontWeight: 600, fontSize: 14 }}>{n.titulo}</span>
                {n.corpo && <span className="muted" style={{ fontSize: 13 }}>{n.corpo}</span>}
                <span className="muted" style={{ fontSize: 12 }}>{quando(n.criadaEm)}</span>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
