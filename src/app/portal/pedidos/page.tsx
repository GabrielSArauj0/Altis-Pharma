import { redirect } from "next/navigation";
import { MenuLateral } from "@/components/MenuLateral";
import { PedidosCliente } from "@/components/portal/PedidosCliente";
import { obterContextoOpcional } from "@/server/auth/sessao";
import { dadosDoCliente, listarPedidosDoCliente } from "@/server/pedidos/carrinho";
import { linkWhatsApp, numeroWhatsAppAltis } from "@/server/pedidos/whatsapp";

export const dynamic = "force-dynamic";

export default async function MeusPedidos() {
  const ctx = await obterContextoOpcional();
  if (!ctx) redirect("/entrar");
  if (ctx.tipo !== "cliente") redirect("/admin");

  const [empresa, pedidos] = await Promise.all([
    dadosDoCliente(ctx),
    listarPedidosDoCliente(ctx),
  ]);
  const suporteHref = linkWhatsApp(numeroWhatsAppAltis() ?? "5585998279694", "Olá! Preciso de suporte com a Altis Pharma.");

  return (
    <div className="app">
      <MenuLateral
        itens={[
          { rotulo: "Produtos", href: "/portal#catalogo" },
          { rotulo: "Catálogo em PDF", href: "/catalogo.pdf" },
          { rotulo: "Suporte via WhatsApp", href: suporteHref },
          { rotulo: "Carrinho", href: "/portal/carrinho" },
          { rotulo: "Ofertas do dia", href: "/portal#ofertas" },
          { rotulo: "Meus pedidos", href: "/portal/pedidos", atual: true },
        ]}
        rodape={
          <>
            <div style={{ color: "#fff", fontWeight: 600 }}>{empresa?.razaoSocial}</div>
            <div>Compradora</div>
            {empresa?.grupo && <div style={{ color: "#7d8ea8" }}>Tabela: {empresa.grupo}</div>}
          </>
        }
      />
      <main className="conteudo">
        <header className="page-cabecalho">
          <div><span className="page-eyebrow">HISTÓRICO DA EMPRESA</span><h1>Meus pedidos</h1>
          <p>Histórico completo dos pedidos da sua empresa na Altis.</p></div>
        </header>
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <PedidosCliente pedidos={pedidos} />
        </section>
      </main>
    </div>
  );
}
