import { redirect } from "next/navigation";
import { obterContextoOpcional } from "@/server/auth/sessao";
import { listarCatalogoCliente } from "@/server/catalogo/catalogo";
import { listarPedidosDoCliente, dadosDoCliente } from "@/server/pedidos/carrinho";
import { MenuLateral } from "@/components/MenuLateral";
import { Carrinho } from "@/components/portal/Carrinho";
import { PedidosCliente } from "@/components/portal/PedidosCliente";
import { Sino } from "@/components/portal/Sino";
import { listarNotificacoes } from "@/server/ofertas/ofertas";
import { reais, STATUS_CADASTRO } from "@/lib/rotulos";

export const dynamic = "force-dynamic";

export default async function Portal() {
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

  return (
    <div className="app">
      <MenuLateral
        itens={[
          { rotulo: "Catálogo e pedido", href: "/portal", atual: true },
          { rotulo: "Meus pedidos", href: "/portal#pedidos" },
          { rotulo: "Financeiro" },
          { rotulo: "Documentos fiscais" },
          { rotulo: "Usuários da empresa" },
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
        <div style={{ display: "flex", gap: 16, alignItems: "center", justifyContent: "space-between" }}>
          <div className="aviso-demo" style={{ borderRadius: 8, textAlign: "left", flex: 1 }}>
            Ambiente de demonstração. Frete simulado; pagamento por Pix combinado no WhatsApp.
          </div>
          <Sino itens={avisos.itens} naoLidas={avisos.naoLidas} />
        </div>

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

        <div id="catalogo"><Carrinho produtos={produtos} podeComprar={aprovado} /></div>

        <section id="pedidos" className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 22 }}>Pedidos recentes</h2>
          <PedidosCliente pedidos={pedidos} />
        </section>
      </main>
    </div>
  );
}
