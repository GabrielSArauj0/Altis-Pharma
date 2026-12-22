import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterContextoOpcional } from "@/server/auth/sessao";
import { listarCatalogoDaEmpresa } from "@/server/admin/catalogo-cliente";
import { MenuLateral } from "@/components/MenuLateral";
import { reais } from "@/lib/rotulos";

export const dynamic = "force-dynamic";

export default async function PreviaCatalogoCliente({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await obterContextoOpcional();
  if (!ctx) redirect("/entrar");
  if (ctx.tipo !== "interno") redirect("/portal");
  const { id } = await params;
  let resultado;
  try { resultado = await listarCatalogoDaEmpresa(ctx, id); } catch { notFound(); }
  return <div className="app">
    <MenuLateral subtitulo="PAINEL INTERNO" itens={[
      { rotulo: "Visão geral", href: "/admin" }, { rotulo: "Clientes aprovados", href: "/admin/clientes", atual: true },
      ...(ctx.permissoes.has("usuario.administrar") ? [{ rotulo: "Usuários e acessos", href: "/admin/usuarios" }] : []),
    ]} rodape={<div style={{ color: "#fff", fontWeight: 600 }}>Equipe Altis</div>} />
    <main className="conteudo">
      <header className="page-cabecalho"><div><span className="page-eyebrow">PRÉVIA DO CLIENTE</span><h1>{resultado.empresa.razaoSocial}</h1><p>Visualização administrativa do catálogo, com preços e disponibilidade aplicáveis a esta empresa.</p></div><Link className="btn btn-secundario" href="/admin/clientes">Trocar cliente</Link></header>
      <div className="aviso-info portal-aviso">Modo de consulta: esta tela não adiciona itens ao carrinho nem cria pedidos.</div>
      {resultado.produtos.length === 0 ? <section className="card"><div className="empty-state"><span className="empty-state-icon">i</span><span>Este cliente não tem produtos com preço vigente no momento.</span></div></section> : <section className="home-produto-grade" aria-label={`Catálogo de ${resultado.empresa.razaoSocial}`}>
        {resultado.produtos.map((p) => <article key={p.id} className="home-produto">
          <div className="home-produto-foto">{p.imagemUrl ? <img src={p.imagemUrl} alt={p.descricao} style={{ width: "100%", height: "100%", objectFit: "contain", padding: 16 }} /> : <div className="home-imagem-vazia">{p.categoria}</div>}{p.oferta && <span className="home-selo-oferta">Oferta</span>}</div>
          <div className="home-produto-info"><span className="home-produto-categoria">{p.categoria} · SKU {p.sku}</span><h3>{p.descricao}</h3>{p.apresentacao && <p>{p.apresentacao}</p>}<div className="home-preco"><strong>{reais(p.precoCentavos)}</strong></div><div className="muted" style={{ fontSize: 13 }}>Disponível: {p.disponivel}</div></div>
        </article>)}
      </section>}
    </main>
  </div>;
}
