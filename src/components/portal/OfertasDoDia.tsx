import Image from "next/image";
import { reais } from "@/lib/rotulos";

interface ProdutoOferta { id: string; sku: string; descricao: string; imagemUrl: string | null; precoCentavos: number; precoTabelaCentavos: number; disponivel: number; oferta: { titulo: string; fim: string } | null }
export function OfertasDoDia({ produtos }: { produtos: ProdutoOferta[] }) {
  const ofertas = produtos.filter((p) => p.oferta);
  return <section className="card" style={{ marginBottom: 18 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}><div><div className="muted" style={{ fontSize: 12, letterSpacing: ".1em", fontWeight: 700 }}>SELEÇÃO ALTIS</div><h2 style={{ margin: "4px 0 12px" }}>Ofertas do Dia</h2></div><span className="muted" style={{ fontSize: 13 }}>{ofertas.length} {ofertas.length === 1 ? "oferta disponível" : "ofertas disponíveis"}</span></div>
    {ofertas.length ? <div className="vitrine-grade">{ofertas.map((p) => { const o = p.oferta!; const desconto = Math.max(0, Math.round((1 - p.precoCentavos / p.precoTabelaCentavos) * 100)); return <a key={p.id} href="#catalogo" className="vitrine-produto" style={{ color: "inherit", textDecoration: "none" }}>
      <div className="vitrine-imagem">{p.imagemUrl ? <Image src={p.imagemUrl} alt={p.descricao} fill unoptimized sizes="(max-width: 720px) 100vw, 280px" style={{ objectFit: "cover" }} /> : <span className="vitrine-legenda">{p.descricao}</span>}<span className="chip vitrine-oferta">{desconto > 0 ? `-${desconto}%` : "Oferta"}</span></div>
      <div className="vitrine-dados"><h3 style={{ margin: 0, fontSize: 16 }}>{p.descricao}</h3><s className="muted">{reais(p.precoTabelaCentavos)}</s><strong style={{ color: "#2f6b00", fontSize: 20 }}>{reais(p.precoCentavos)}</strong><small className="muted">{p.disponivel ? `${p.disponivel} disponíveis` : "Sem estoque no momento"} · até {new Date(o.fim).toLocaleDateString("pt-BR")}</small></div>
    </a>; })}</div> : <p className="muted" style={{ margin: 0 }}>Não há ofertas ativas neste momento.</p>}
  </section>;
}
