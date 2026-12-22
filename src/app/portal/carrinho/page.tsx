import { redirect } from "next/navigation";
import { MenuLateral } from "@/components/MenuLateral";
import { AtalhoCarrinho } from "@/components/portal/AtalhoCarrinho";
import { FinalizarCarrinho } from "@/components/portal/FinalizarCarrinho";
import { Sino } from "@/components/portal/Sino";
import { listarNotificacoes } from "@/server/ofertas/ofertas";
import { listarCatalogoCliente } from "@/server/catalogo/catalogo";
import { obterContextoOpcional } from "@/server/auth/sessao";
import { dadosDoCliente } from "@/server/pedidos/carrinho";
import { linkWhatsApp, numeroWhatsAppAltis } from "@/server/pedidos/whatsapp";

export const dynamic = "force-dynamic";

export default async function CarrinhoPage() {
  const ctx = await obterContextoOpcional();
  if (!ctx) redirect("/entrar");
  if (ctx.tipo !== "cliente") redirect("/admin");

  const [empresa, produtos, avisos] = await Promise.all([
    dadosDoCliente(ctx), listarCatalogoCliente(ctx), listarNotificacoes(ctx),
  ]);
  const suporteHref = linkWhatsApp(numeroWhatsAppAltis() ?? "5585998279694", "Olá! Preciso de suporte com a Altis Pharma.");

  return (
    <div className="app">
      <MenuLateral
        itens={[
          { rotulo: "Produtos", href: "/portal#catalogo" },
          { rotulo: "Catálogo em PDF", href: "/catalogo.pdf" },
          { rotulo: "Suporte via WhatsApp", href: suporteHref },
          { rotulo: "Carrinho", href: "/portal/carrinho", atual: true },
          { rotulo: "Ofertas do dia", href: "/portal#ofertas" },
          { rotulo: "Meus pedidos", href: "/portal/pedidos" },
        ]}
        rodape={<><div style={{ color: "#fff", fontWeight: 600 }}>{empresa?.razaoSocial}</div><div>Compradora</div>{empresa?.grupo && <div style={{ color: "#7d8ea8" }}>Tabela: {empresa.grupo}</div>}</>}
      />
      <main className="conteudo">
        <header className="page-cabecalho"><div><span className="page-eyebrow">REVISÃO DO PEDIDO</span><h1>Carrinho</h1><p>Confira os produtos e informe o endereço de entrega antes de confirmar.</p></div><div className="portal-cabecalho-acoes"><AtalhoCarrinho /><Sino itens={avisos.itens} naoLidas={avisos.naoLidas} /></div></header>
        <FinalizarCarrinho produtos={produtos} podeComprar={empresa?.status === "aprovado"} />
      </main>
    </div>
  );
}
