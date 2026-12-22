"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BotaoSair } from "./BotaoSair";

interface Item {
  rotulo: string;
  href?: string;
  atual?: boolean;
}

const icones: Record<string, string> = {
  "Visão geral": "M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z",
  "Pedidos e Pix": "M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h5",
  Ofertas: "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9z",
  "Cadastros de clientes": "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 8v6 M17 11h6",
  "Produtos e preços": "M4 5h16v14H4z M8 9h8 M8 13h5 M8 16h3",
  "Entrada de estoque": "M12 3v12 M7 10l5 5 5-5 M4 19h16",
  "Catálogo e pedido": "M3 4h2l2.2 11h10.9l2-8H6 M9 20h.01 M17 20h.01",
  Produtos: "M4 5h16v14H4z M8 9h8 M8 13h5 M8 16h3",
  "Catálogo em PDF": "M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 16h7",
  "Suporte via WhatsApp": "M20 11.5a7.5 7.5 0 0 1-11.1 6.6L4 19l.9-4.6A7.5 7.5 0 1 1 20 11.5z M9 9c.7 2 2 3.3 4 4l1-1 2 1-.5 2c-4 1-8-3-8-7l2-1 1 2z",
  Carrinho: "M3 4h2l2.2 11h10.9l2-8H6 M9 20h.01 M17 20h.01",
  "Ofertas do dia": "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9z",
  Entrar: "M10 17l5-5-5-5 M15 12H3 M21 3v18",
  "Criar conta": "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 8v6 M17 11h6",
  "Meus pedidos": "M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h4",
};

function Icone({ nome }: { nome: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icones[nome] ?? "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 8v8 M8 12h8"} /></svg>;
}

/** Menu da área logada; mantém links e estado de navegação existentes. */
export function MenuLateral({ subtitulo, itens, rodape, mostrarSair = true }: { subtitulo?: string; itens: Item[]; rodape?: React.ReactNode; mostrarSair?: boolean }) {
  const [recolhida, setRecolhida] = useState(false);

  useEffect(() => {
    setRecolhida(window.localStorage.getItem("altis-menu-recolhido") === "true");
  }, []);

  function alternar() {
    setRecolhida((valor) => {
      window.localStorage.setItem("altis-menu-recolhido", String(!valor));
      return !valor;
    });
  }

  return (
    <aside className={`lateral${recolhida ? " lateral--recolhida" : ""}`}>
      <div className="lateral-topo">
        <Link href="/" className="logo lateral-logo" aria-label="Altis Pharma, página inicial">
          <span className="lateral-logo-marca">ALTIS<span> PHARMA</span></span>
          {subtitulo && <span className="lateral-subtitulo">{subtitulo}</span>}
        </Link>
        <button type="button" className="lateral-toggle" onClick={alternar} aria-label={recolhida ? "Expandir menu" : "Recolher menu"} aria-expanded={!recolhida} title={recolhida ? "Expandir menu" : "Recolher menu"}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={recolhida ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} /></svg>
        </button>
      </div>
      <nav aria-label="Menu">
        {itens.map((i) => {
          const conteudo = <><span className="lateral-icone"><Icone nome={i.rotulo} /></span><span className="lateral-rotulo">{i.rotulo}</span></>;
          return i.href ? (
            <Link key={i.rotulo} href={i.href} aria-current={i.atual ? "page" : undefined} title={recolhida ? i.rotulo : undefined}>
              {conteudo}
            </Link>
          ) : (
            <a key={i.rotulo} className="em-breve" aria-disabled="true" title={i.rotulo}>{conteudo}</a>
          );
        })}
      </nav>
      {(rodape || mostrarSair) && <div className="lateral-rodape">
        {rodape && <div className="lateral-rodape-conteudo">{rodape}</div>}
        {mostrarSair && <BotaoSair />}
      </div>}
    </aside>
  );
}
