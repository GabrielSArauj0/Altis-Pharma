"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { reais } from "@/lib/rotulos";
import { lerCarrinhoCliente, salvarCarrinhoCliente, type ItensCarrinhoCliente } from "@/lib/carrinho-cliente";

const FOTO_POR_SKU: Record<string, string> = {
  "100231": "/images/produtos/100231.webp",
  "100377": "/images/produtos/100377.jpg",
  "200118": "/images/produtos/200118.webp",
  "300457": "/images/produtos/300457.webp",
  "400092": "/images/produtos/400092.png",
};

interface Produto {
  id: string;
  sku: string;
  descricao: string;
  apresentacao: string | null;
  imagemUrl: string | null;
  precoCentavos: number;
  precoTabelaCentavos: number;
  oferta: { titulo: string; fim: string } | null;
  disponivel: number;
}

export function Carrinho({ produtos, podeComprar, produtoInicial }: { produtos: Produto[]; podeComprar: boolean; produtoInicial?: string }) {
  const router = useRouter();
  const [qtd, setQtd] = useState<ItensCarrinhoCliente>({});
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    const itens = lerCarrinhoCliente();
    if (produtoInicial) {
      const produto = produtos.find((p) => p.id === produtoInicial);
      if (produto?.disponivel) itens[produto.id] = Math.max(1, itens[produto.id] ?? 0);
    }
    setQtd(itens);
    setCarregado(true);
    if (produtoInicial) router.replace("/portal#catalogo", { scroll: false });
  }, [produtoInicial, produtos, router]);

  useEffect(() => {
    if (carregado) salvarCarrinhoCliente(qtd);
  }, [carregado, qtd]);

  const mudarQtd = (id: string, n: number) => setQtd((atual) => {
    const proximo = { ...atual };
    if (n > 0) proximo[id] = Math.min(99999, Math.floor(n));
    else delete proximo[id];
    return proximo;
  });

  const itens = useMemo(() => produtos.filter((p) => (qtd[p.id] ?? 0) > 0).map((p) => ({ p, n: qtd[p.id]! })), [produtos, qtd]);
  const subtotal = itens.reduce((a, { p, n }) => a + p.precoCentavos * n, 0);
  const acima = itens.find(({ p, n }) => n > p.disponivel);

  return (
    <section className="card" aria-label="Catálogo de produtos">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "end", justifyContent: "space-between", marginBottom: 20 }}>
        <div>
          <div className="muted" style={{ fontSize: 12, letterSpacing: "0.12em", fontWeight: 600 }}>VITRINE ALTIS PHARMA</div>
          <h1 style={{ margin: "5px 0 4px", fontSize: 28 }}>Produtos para sua empresa</h1>
          <div className="muted" style={{ fontSize: 13 }}>Estoque disponível somado entre CDs · preços da sua tabela</div>
        </div>
        <span className="chip" style={{ background: "#effbd0", color: "#3a4a00" }}>{produtos.length} {produtos.length === 1 ? "produto" : "produtos"}</span>
      </div>
      <div className="vitrine-grade">
        {produtos.map((p) => {
          const n = qtd[p.id] ?? 0;
          const semEstoque = p.disponivel === 0;
          const excede = n > p.disponivel;
          const cor = semEstoque || excede ? "var(--erro)" : p.disponivel < 20 ? "var(--alerta)" : "var(--ok)";
          const foto = p.imagemUrl || FOTO_POR_SKU[p.sku];
          return (
            <article key={p.id} className="vitrine-produto">
              <div className="vitrine-imagem">
                {p.oferta && <span className="chip vitrine-oferta">Oferta</span>}
                {foto ? <Image src={foto} alt={`${p.descricao} — ${p.apresentacao ?? ""}`} fill unoptimized sizes="(max-width: 720px) 100vw, 280px" style={{ objectFit: "cover", objectPosition: "center" }} /> : <><span className="vitrine-sku">{p.sku.slice(-3)}</span><span className="vitrine-legenda">ALTIS PHARMA</span></>}
              </div>
              <div className="vitrine-dados">
                <div className="muted" style={{ fontSize: 12 }}>SKU {p.sku}</div>
                <h2 style={{ margin: 0, fontSize: 17, lineHeight: 1.3 }}>{p.descricao}</h2>
                <div className="muted" style={{ fontSize: 13, minHeight: 34 }}>{p.apresentacao}</div>
                <div style={{ fontSize: 13, color: cor }}>{semEstoque ? "Sem estoque no momento" : excede ? `Só ${p.disponivel} disponíveis — reduza a quantidade` : `${p.disponivel} disponíveis`}</div>
                {p.oferta && <s className="muted" style={{ fontSize: 13 }}>{reais(p.precoTabelaCentavos)}</s>}
                <div className="vitrine-compra">
                  <strong style={{ fontSize: 20, color: p.oferta ? "#2f6b00" : "var(--navy)" }}>{reais(p.precoCentavos)}</strong>
                  <div className="qtd">
                    <button type="button" aria-label={`Remover uma unidade de ${p.descricao}`} disabled={n === 0} onClick={() => mudarQtd(p.id, n - 1)}>−</button>
                    <input aria-label={`Quantidade de ${p.descricao} no carrinho`} inputMode="numeric" value={n} onChange={(e) => mudarQtd(p.id, Number(e.target.value.replace(/\D/g, "")))} disabled={!podeComprar || semEstoque} />
                    <button type="button" aria-label={`Adicionar ${p.descricao} ao carrinho`} disabled={!podeComprar || semEstoque} onClick={() => mudarQtd(p.id, n + 1)}>+</button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {produtos.length === 0 && <p className="muted">Nenhum produto com preço para sua empresa ainda.</p>}
      {itens.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 22, paddingTop: 18, borderTop: "1px solid var(--borda)" }}>
        <div><strong>{itens.reduce((soma, item) => soma + item.n, 0)} itens no carrinho</strong><span className="muted"> · subtotal {reais(subtotal)}</span>{acima && <div role="alert" className="erro">{acima.p.descricao}: quantidade acima do disponível.</div>}</div>
        <a className="btn btn-verde" href="/portal/carrinho">Revisar carrinho</a>
      </div>}
    </section>
  );
}
