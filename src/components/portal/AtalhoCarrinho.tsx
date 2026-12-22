"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EVENTO_CARRINHO_CLIENTE, lerCarrinhoCliente } from "@/lib/carrinho-cliente";

export function AtalhoCarrinho() {
  const [quantidade, setQuantidade] = useState(0);

  useEffect(() => {
    const atualizar = () => setQuantidade(Object.values(lerCarrinhoCliente()).reduce((soma, n) => soma + n, 0));
    atualizar();
    window.addEventListener(EVENTO_CARRINHO_CLIENTE, atualizar);
    window.addEventListener("storage", atualizar);
    return () => {
      window.removeEventListener(EVENTO_CARRINHO_CLIENTE, atualizar);
      window.removeEventListener("storage", atualizar);
    };
  }, []);

  return (
    <Link href="/portal/carrinho" className="btn btn-contorno" aria-label={`Carrinho${quantidade ? `: ${quantidade} ${quantidade === 1 ? "item" : "itens"}` : " vazio"}`} title="Carrinho" style={{ width: 48, height: 48, padding: 0, position: "relative", borderRadius: 999 }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 4h2l2.2 11h10.9l2-8H6" />
        <circle cx="9" cy="20" r="1" /><circle cx="17" cy="20" r="1" />
      </svg>
      {quantidade > 0 && <span style={{ position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, padding: "0 5px", borderRadius: 999, background: "var(--verde)", color: "var(--navy)", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{quantidade > 99 ? "99+" : quantidade}</span>}
    </Link>
  );
}
