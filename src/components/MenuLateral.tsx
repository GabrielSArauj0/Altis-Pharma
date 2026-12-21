import Link from "next/link";
import { BotaoSair } from "./BotaoSair";

interface Item {
  rotulo: string;
  href?: string;
  atual?: boolean;
}

/** Menu da área logada. Itens sem href são módulos das próximas fases. */
export function MenuLateral({ subtitulo, itens, rodape }: { subtitulo?: string; itens: Item[]; rodape: React.ReactNode }) {
  return (
    <aside className="lateral">
      <Link href="/" className="logo" style={{ padding: "0 8px" }}>
        ALTIS <span>PHARMA</span>
        {subtitulo && (
          <div style={{ fontFamily: "Inter, sans-serif", fontSize: 11, letterSpacing: "0.16em", color: "var(--turquesa)", fontWeight: 600, marginTop: 4 }}>
            {subtitulo}
          </div>
        )}
      </Link>
      <nav aria-label="Menu">
        {itens.map((i) =>
          i.href ? (
            <Link key={i.rotulo} href={i.href} aria-current={i.atual ? "page" : undefined}>
              {i.rotulo}
            </Link>
          ) : (
            <a key={i.rotulo} className="em-breve" aria-disabled="true" title="Próxima fase">
              {i.rotulo}
            </a>
          ),
        )}
      </nav>
      <div style={{ marginTop: "auto", fontSize: 13, lineHeight: 1.5, padding: "0 8px", display: "flex", flexDirection: "column", gap: 12 }}>
        <div>{rodape}</div>
        <BotaoSair />
      </div>
    </aside>
  );
}
