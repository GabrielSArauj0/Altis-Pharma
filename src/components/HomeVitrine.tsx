"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { reais } from "@/lib/rotulos";
import { FormCadastro } from "@/components/FormCadastro";
import { MenuLateral } from "@/components/MenuLateral";
import { AtalhoCarrinho } from "@/components/portal/AtalhoCarrinho";

export interface ItemVitrine {
  id: string; sku: string; descricao: string; apresentacao: string | null; imagemUrl: string | null; categoria: string; vendas: number;
  oferta: { titulo: string; fim: string } | null; precoCentavos?: number; precoTabelaCentavos?: number;
}

function Imagem({ produto, grande = false }: { produto: ItemVitrine; grande?: boolean }) {
  return <div className={grande ? "home-hero-imagem" : "home-produto-imagem"}>
    {produto.imagemUrl ? <Image src={produto.imagemUrl} alt={`${produto.descricao}${produto.apresentacao ? `, ${produto.apresentacao}` : ""}`} fill unoptimized sizes={grande ? "(max-width: 760px) 90vw, 45vw" : "(max-width: 620px) 50vw, 260px"} style={{ objectFit: "contain" }} /> : <div className="home-imagem-vazia" aria-hidden="true">{produto.categoria}</div>}
  </div>;
}

export function HomeVitrine({ produtos, categorias, contaHref = "/entrar", suporteHref, mostrarCarrinho = false }: { produtos: ItemVitrine[]; categorias: string[]; contaHref?: string; suporteHref: string; mostrarCarrinho?: boolean }) {
  const [busca, setBusca] = useState(""); const [categoria, setCategoria] = useState("Todas");
  const filtrados = useMemo(() => produtos.filter((p) => (categoria === "Todas" || p.categoria === categoria) && `${p.descricao} ${p.sku} ${p.categoria} ${p.apresentacao ?? ""}`.toLocaleLowerCase("pt-BR").includes(busca.trim().toLocaleLowerCase("pt-BR"))), [produtos, categoria, busca]);
  const ofertas = filtrados.filter((p) => p.oferta);
  const vendidos = [...filtrados].filter((p) => p.vendas > 0).sort((a, b) => b.vendas - a.vendas).slice(0, 8);
  const hero = ofertas[0] ?? [...filtrados].sort((a, b) => b.vendas - a.vendas)[0];
  const href = (p: ItemVitrine) => `/portal?adicionar=${encodeURIComponent(p.id)}#catalogo`;
  const secoes = categoria === "Todas" && !busca ? categorias : [];
  const card = (p: ItemVitrine) => <article className="home-produto" key={p.id}>
    <Link href={href(p)} className="home-produto-link" aria-label={`Ver ${p.descricao} no catálogo de compras`}><div className="home-produto-foto">{p.oferta && <span className="home-selo-oferta">Oferta</span>}<Imagem produto={p} /></div></Link>
    <div className="home-produto-info"><span className="home-produto-categoria">{p.categoria}</span><h3>{p.descricao}</h3>{p.apresentacao && <p>{p.apresentacao}</p>}
      {p.precoCentavos !== undefined ? <div className="home-preco">{p.oferta && p.precoTabelaCentavos !== undefined && <del>{reais(p.precoTabelaCentavos)}</del>}<strong>{reais(p.precoCentavos)}</strong></div> : <div className="home-preco home-preco-restrito">Entre para consultar seu preço</div>}
      <Link className="home-adicionar" href={href(p)} aria-label={`Adicionar ${p.descricao} no catálogo`}><span aria-hidden="true">+</span> Comprar no portal</Link>
    </div>
  </article>;

  return <div className="app home-app">
    <MenuLateral subtitulo="LOJA ONLINE" mostrarSair={false} itens={[
      { rotulo: "Produtos", href: "/#home-produtos" },
      { rotulo: "Catálogo em PDF", href: "/catalogo.pdf" },
      { rotulo: "Entrar", href: contaHref },
      { rotulo: "Criar conta", href: "/#cadastro" },
      { rotulo: "Suporte via WhatsApp", href: suporteHref },
      ...(mostrarCarrinho ? [{ rotulo: "Carrinho", href: "/portal/carrinho" }] : []),
      { rotulo: "Ofertas do dia", href: "/#home-ofertas" },
    ]} />
    <div className="home-loja">
    <header className="home-header"><div className="home-header-principal wrap">
      <Link href="/" className="home-logo" aria-label="Altis Pharma, página inicial"><span>ALTIS</span><b>PHARMA</b></Link>
      <label className="home-pesquisa"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg><input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produtos, categorias ou SKU" aria-label="Buscar no catálogo" /></label>
      <div className="home-acoes"><Link href={contaHref} className="home-conta"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg><span>Minha conta</span></Link>{mostrarCarrinho && <AtalhoCarrinho />}</div>
    </div><nav className="home-categorias wrap" aria-label="Categorias"><button className={categoria === "Todas" ? "selecionada" : ""} onClick={() => setCategoria("Todas")}>Todas</button>{categorias.map((c) => <button key={c} className={categoria === c ? "selecionada" : ""} onClick={() => setCategoria(c)}>{c}</button>)}</nav></header>

    <main className="wrap home-conteudo">
      {hero ? <section className="home-hero"><div className="home-hero-texto"><span className="home-hero-selo">{hero.oferta ? "Oferta especial" : "Destaque Altis"}</span><span className="home-hero-categoria">{hero.categoria} · {hero.vendas ? "Mais vendido" : "Conheça a linha"}</span><h1>{hero.oferta?.titulo ?? hero.descricao}</h1><p>{hero.oferta ? `${hero.descricao}${hero.apresentacao ? ` · ${hero.apresentacao}` : ""}` : "Produtos selecionados para o abastecimento da sua empresa."}</p><div className="home-hero-valor">{hero.precoCentavos !== undefined ? <><span>A partir de</span><strong>{reais(hero.precoCentavos)}</strong></> : <span>Consulte seus preços exclusivos no portal</span>}</div><Link href={href(hero)} className="home-hero-cta">Ver ofertas <span aria-hidden="true">→</span></Link></div><Imagem produto={hero} grande /></section> : <section className="home-sem-produtos"><h1>Estamos preparando a vitrine</h1><p>Os produtos publicados pela equipe Altis vão aparecer aqui.</p></section>}

      <section className="home-categorias-destaque"><div className="home-titulo-linha"><div><span>EXPLORE A VITRINE</span><h2>Categorias em destaque</h2></div><small>{categorias.length} categorias</small></div><div className="home-categoria-grade">{categorias.map((c) => { const p = produtos.find((x) => x.categoria === c); if (!p) return null; return <button type="button" key={c} className={`home-categoria-card${categoria === c ? " ativa" : ""}`} onClick={() => { setCategoria(c); document.getElementById("home-produtos")?.scrollIntoView({ behavior: "smooth" }); }}><div className="home-categoria-thumb"><Imagem produto={p} /></div><div><strong>{c}</strong><span>{p.precoCentavos !== undefined ? `A partir de ${reais(p.precoCentavos)}` : `${produtos.filter((x) => x.categoria === c).length} produtos`}</span></div><b aria-hidden="true">→</b></button>; })}</div></section>

      <section className="home-secao" id="home-ofertas"><div className="home-titulo-linha"><div><span>OPORTUNIDADES DA SEMANA</span><h2>Ofertas do dia</h2></div><a href="#home-produtos" onClick={() => setCategoria("Todas")}>Ver todas <span aria-hidden="true">→</span></a></div>{ofertas.length ? <div className="home-produto-grade">{ofertas.slice(0, 4).map(card)}</div> : <p className="home-vazio">Não há ofertas publicadas no momento.</p>}</section>

      {vendidos.length > 0 && <section className="home-secao"><div className="home-titulo-linha"><div><span>ESCOLHAS DOS CLIENTES</span><h2>Mais vendidos</h2></div><span className="home-ranking-info">Baseado em pedidos entregues</span></div><div className="home-produto-grade">{vendidos.map(card)}</div></section>}

      {secoes.map((c) => { const lista = filtrados.filter((p) => p.categoria === c); if (!lista.length) return null; return <section className="home-secao" id={c === categorias[0] ? "home-produtos" : undefined} key={c}><div className="home-titulo-linha"><div><span>LINHA ALTIS</span><h2>{c}</h2></div><button type="button" onClick={() => setCategoria(c)}>Ver categoria <span aria-hidden="true">→</span></button></div><div className="home-produto-grade">{lista.slice(0, 4).map(card)}</div></section>; })}
      {(busca || categoria !== "Todas") && <section className="home-secao" id="home-produtos"><div className="home-titulo-linha"><div><span>CATÁLOGO</span><h2>{busca ? `Resultados para “${busca}”` : categoria}</h2></div><span className="home-ranking-info">{filtrados.length} produtos</span></div>{filtrados.length ? <div className="home-produto-grade">{filtrados.map(card)}</div> : <p className="home-vazio">Nenhum produto encontrado. Tente outro termo ou categoria.</p>}</section>}
      <section id="cadastro" className="home-cadastro"><div><span className="home-cadastro-eyebrow">ACESSO EMPRESARIAL</span><h2>Compre com as condições da sua empresa.</h2><p>Solicite seu cadastro para consultar preços personalizados, disponibilidade e fazer pedidos pelo portal Altis.</p><ol><li>Envie os dados da empresa.</li><li>A equipe Altis analisa e aprova o cadastro.</li><li>Acesse o catálogo completo e acompanhe seus pedidos.</li></ol></div><div className="home-cadastro-form"><FormCadastro /></div></section>
    </main>
    <footer className="home-footer"><div className="wrap"><strong>ALTIS PHARMA</strong><span>Distribuição farmacêutica para sua empresa.</span><Link href="/entrar">Acessar área do cliente →</Link></div></footer>
    </div>
  </div>;
}
