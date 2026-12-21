import Link from "next/link";
import { listarCatalogoPublico } from "@/server/catalogo/catalogo";
import { FormCadastro } from "@/components/FormCadastro";

export const dynamic = "force-dynamic";

const Icone = ({ d }: { d: string }) => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#4263ff" strokeWidth="1.8" aria-hidden="true">
    <path d={d} />
  </svg>
);

export default async function Home({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const { cat } = await searchParams;
  const { produtos, categorias } = await listarCatalogoPublico(cat || undefined);

  return (
    <>
      <div className="aviso-demo">Ambiente de demonstração — produtos, empresas e estoques são fictícios.</div>
      <header style={{ background: "var(--navy)", color: "#fff" }}>
        <div className="wrap" style={{ padding: "20px 24px", display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <Link href="/" className="logo" style={{ fontSize: 22 }}>ALTIS <span>PHARMA</span></Link>
            <div style={{ fontSize: 11, letterSpacing: "0.2em", color: "#9fb0c8" }}>DISTRIBUIÇÃO INTELIGENTE</div>
          </div>
          <nav aria-label="Principal" style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center", fontSize: 15 }}>
            <a href="#empresa" style={{ color: "#dbe4f0", textDecoration: "none" }}>Empresa</a>
            <a href="#catalogo" style={{ color: "#dbe4f0", textDecoration: "none" }}>Catálogo</a>
            <a href="#cadastro" style={{ color: "#dbe4f0", textDecoration: "none" }}>Cadastro</a>
            <Link href="/entrar" className="btn btn-verde">Área do cliente</Link>
          </nav>
        </div>
      </header>

      <section style={{ background: "var(--navy)", color: "#fff", padding: "72px 0 96px" }}>
        <div className="wrap" style={{ display: "flex", flexWrap: "wrap", gap: 48, alignItems: "center" }}>
          <div style={{ flex: "999 1 520px", minWidth: 0, display: "flex", flexDirection: "column", gap: 24 }}>
            <div style={{ fontSize: 13, letterSpacing: "0.16em", color: "var(--turquesa)", fontWeight: 600 }}>DISTRIBUIDORA B2B</div>
            <h1 style={{ margin: 0, fontSize: "clamp(36px, 5vw, 56px)", lineHeight: 1.05 }}>Abastecimento farmacêutico com estoque rastreado lote a lote.</h1>
            <p style={{ margin: 0, fontSize: 19, lineHeight: 1.55, color: "#c3cfdf", maxWidth: 600 }}>
              Empresas aprovadas compram pelo portal, acompanham pedidos e baixam documentos fiscais, com atendimento a partir de vários centros de distribuição.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              <a href="#cadastro" className="btn btn-verde">Solicitar cadastro</a>
              <a href="#catalogo" className="btn btn-contorno-claro">Ver catálogo</a>
            </div>
          </div>
        </div>
      </section>

      <section id="empresa" style={{ padding: "80px 0" }}>
        <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 40 }}>
          <h2 style={{ margin: 0, fontSize: 36, maxWidth: 720 }}>Uma operação feita para quem compra com responsabilidade.</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 24 }}>
            {[
              ["M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6", "Vários centros de distribuição", "O pedido sai do CD que tem todos os itens para atender você."],
              ["M4 6h16M4 12h16M4 18h10", "Rastreabilidade por lote e validade", "Cada item enviado é ligado ao lote, à validade e ao CD de origem."],
              ["M6 10V7a6 6 0 0 1 12 0v3M4 10h16v11H4z", "Portal privado por empresa", "Preços, pedidos e documentos visíveis só para a sua empresa."],
            ].map(([d, t, p]) => (
              <div key={t} className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <Icone d={d!} />
                <h3 style={{ margin: 0, fontSize: 19, fontFamily: "Inter, sans-serif" }}>{t}</h3>
                <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>{p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="catalogo" style={{ padding: "80px 0", background: "var(--fundo)" }}>
        <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "end", justifyContent: "space-between" }}>
            <div>
              <h2 style={{ margin: "0 0 8px", fontSize: 36 }}>Catálogo</h2>
              <p className="muted" style={{ margin: 0 }}>Preços e condições aparecem depois da aprovação do cadastro.</p>
            </div>
            <nav aria-label="Categorias" className="filtros">
              <Link className="filtro" href="/#catalogo" aria-current={!cat ? "true" : undefined} scroll={false}>Todos</Link>
              {categorias.map((c) => (
                <Link key={c} className="filtro" href={`/?cat=${encodeURIComponent(c)}#catalogo`} aria-current={cat === c ? "true" : undefined} scroll={false}>
                  {c}
                </Link>
              ))}
            </nav>
          </div>
          <div className="grade-auto">
            {produtos.map((p) => (
              <div key={p.id} className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ height: 110, borderRadius: 12, background: "#eaf0fb", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#4263ff" strokeWidth="1.5" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M7 8h10" /></svg>
                </div>
                <div className="muted" style={{ fontSize: 12 }}>{p.categoria} · SKU {p.sku}</div>
                <div style={{ fontWeight: 600 }}>{p.descricao}</div>
                <div className="muted" style={{ fontSize: 14 }}>{p.apresentacao}</div>
                <div style={{ fontSize: 13, color: "#3a3f00", background: "#f3ffd1", borderRadius: 8, padding: "8px 10px" }}>Preço após aprovação do cadastro</div>
              </div>
            ))}
            {produtos.length === 0 && <p className="muted">Nenhum produto nesta categoria.</p>}
          </div>
        </div>
      </section>

      <section id="cadastro" style={{ padding: "80px 0" }}>
        <div className="wrap" style={{ display: "flex", flexWrap: "wrap", gap: 48 }}>
          <div style={{ flex: "1 1 340px", minWidth: 0 }}>
            <h2 style={{ margin: "0 0 20px", fontSize: 36 }}>Como comprar da Altis</h2>
            <ol style={{ margin: 0, paddingLeft: 22, display: "flex", flexDirection: "column", gap: 14, lineHeight: 1.5 }}>
              <li><strong>Solicite o cadastro</strong> com o CNPJ da empresa.</li>
              <li><strong>Análise documental</strong> pela equipe Altis, com retorno por e-mail.</li>
              <li><strong>Compre pelo portal</strong> com preços da sua tabela e frete calculado pelo CEP.</li>
              <li><strong>Envie o pedido pelo WhatsApp</strong> e receba a chave Pix para pagamento.</li>
            </ol>
            <div style={{ marginTop: 24, display: "flex", gap: 12, alignItems: "flex-start", background: "#f3ffd1", borderRadius: 14, padding: 16 }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#3a4a00" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "0 0 24px" }}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
              <div style={{ lineHeight: 1.5 }}><strong>Ofertas só para clientes cadastrados.</strong> Com o cadastro aprovado, você recebe no portal o aviso de cada oferta assim que ela é lançada.</div>
            </div>
          </div>
          <div className="card" style={{ flex: "999 1 520px", minWidth: 0, padding: 32 }}>
            <FormCadastro />
          </div>
        </div>
      </section>

      <footer style={{ background: "var(--navy)", color: "#9fb0c8", padding: "40px 0", fontSize: 14 }}>
        <div className="wrap" style={{ display: "flex", flexWrap: "wrap", gap: 24, justifyContent: "space-between" }}>
          <div>ALTIS PHARMA · [CNPJ] · [ENDEREÇO]</div>
          <div style={{ display: "flex", gap: 20 }}>
            <span>Política de privacidade (em redação)</span>
            <span>Termos de uso (em redação)</span>
          </div>
        </div>
      </footer>
    </>
  );
}
