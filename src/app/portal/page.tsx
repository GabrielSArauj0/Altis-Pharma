import { redirect } from "next/navigation";
import { obterContextoOpcional } from "@/server/auth/sessao";
import { listarCatalogoCliente } from "@/server/catalogo/catalogo";
import { listarPedidosDoCliente, dadosDoCliente } from "@/server/pedidos/carrinho";
import { MenuLateral } from "@/components/MenuLateral";
import { Carrinho } from "@/components/portal/Carrinho";
import { Sino } from "@/components/portal/Sino";
import { listarNotificacoes } from "@/server/ofertas/ofertas";
import { reais, STATUS_CADASTRO } from "@/lib/rotulos";
import { OfertasDoDia } from "@/components/portal/OfertasDoDia";
import { PreferenciaEmail } from "@/components/portal/PreferenciaEmail";
import { AtalhoCarrinho } from "@/components/portal/AtalhoCarrinho";
import { linkWhatsApp, numeroWhatsAppAltis } from "@/server/pedidos/whatsapp";

export const dynamic = "force-dynamic";

export default async function Portal({ searchParams }: { searchParams: Promise<{ adicionar?: string }> }) {
  const { adicionar } = await searchParams;
  const ctx = await obterContextoOpcional();
  if (!ctx) redirect("/entrar");
  if (ctx.tipo !== "cliente") redirect("/admin");

  const [empresa, produtos, pedidos, avisos] = await Promise.all([
    dadosDoCliente(ctx), listarCatalogoCliente(ctx), listarPedidosDoCliente(ctx), listarNotificacoes(ctx),
  ]);
  const emOferta = produtos.filter((p) => p.oferta).length;
  const aprovado = empresa?.status === "aprovado";
  const emAndamento = pedidos.filter((p) => !["entregue", "cancelado", "devolvido"].includes(p.status));
  const aPagar = pedidos.filter((p) => p.status === "aguardando_pagamento").reduce((a, p) => a + p.totalCentavos, 0);
  const suporteHref = linkWhatsApp(numeroWhatsAppAltis() ?? "5585998279694", "Olá! Preciso de suporte com a Altis Pharma.");

  return (
    <div className="app">
      <MenuLateral
        itens={[
          { rotulo: "Produtos", href: "/portal#catalogo", atual: true },
          { rotulo: "Catálogo em PDF", href: "/catalogo.pdf" },
          { rotulo: "Suporte via WhatsApp", href: suporteHref },
          { rotulo: "Carrinho", href: "/portal/carrinho" },
          { rotulo: "Ofertas do dia", href: "/portal#ofertas" },
          { rotulo: "Meus pedidos", href: "/portal/pedidos" },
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
          <div><span className="page-eyebrow">ÁREA DO CLIENTE</span><h1>Catálogo e compras</h1><p>Encontre produtos, acompanhe ofertas e faça pedidos para sua empresa.</p></div>
          <div className="portal-cabecalho-acoes">
            <AtalhoCarrinho />
            <Sino itens={avisos.itens} naoLidas={avisos.naoLidas} />
          </div>
        </header>
        <div className="aviso-info portal-aviso">Preços da sua tabela e estoque disponível por centro de distribuição. O frete é consultado pelo WhatsApp após o pedido.</div>

        {!aprovado && (
          <div role="alert" className="alerta-box">
            Cadastro {STATUS_CADASTRO[empresa?.status ?? ""]?.rotulo.toLowerCase() ?? "não aprovado"}: você pode consultar, mas ainda não pode fazer pedidos.
          </div>
        )}

        <div className="kpis">
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Pedidos em andamento</div><div className="valor">{emAndamento.length}</div></div>
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Aguardando pagamento</div><div className="valor">{reais(aPagar)}</div></div>
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Produtos em oferta</div><div className="valor" style={{ color: emOferta ? "#2f6b00" : undefined }}>{emOferta}</div></div>
        </div>

        <div id="ofertas"><OfertasDoDia produtos={produtos} /></div>
        <div id="catalogo"><Carrinho produtos={produtos} podeComprar={aprovado} produtoInicial={adicionar} /></div>

        <section className="card" style={{ margin: "18px 0", display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Comunicações promocionais</h2>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Escolha se sua empresa quer receber campanhas e ofertas por e-mail.</p>
          <PreferenciaEmail aceita={empresa?.aceitaEmailPromocional ?? false} />
        </section>

      </main>
    </div>
  );
}
