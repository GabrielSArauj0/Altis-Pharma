import { redirect } from "next/navigation";
import { obterContextoOpcional } from "@/server/auth/sessao";
import { resumoPainel, listarCadastrosPendentes, listarCds } from "@/server/admin/painel";
import { MenuLateral } from "@/components/MenuLateral";
import { DecisaoCadastro } from "@/components/admin/DecisaoCadastro";
import { STATUS_CADASTRO, STATUS_PEDIDO, formatarCnpj, formatarCpf, dataCurta, reais } from "@/lib/rotulos";
import { listarProdutosLiberados } from "@/server/admin/painel";
import { listarPedidosEmAberto } from "@/server/admin/pedidos";
import { listarOfertasAtivasAdmin } from "@/server/ofertas/ofertas";
import { numeroWhatsAppAltis } from "@/server/pedidos/whatsapp";
import { AcoesPedido } from "@/components/admin/AcoesPedido";
import { NovaOferta } from "@/components/admin/NovaOferta";
import { EncerrarOferta } from "@/components/admin/EncerrarOferta";
import { NovoProduto } from "@/components/admin/NovoProduto";
import { listarCategoriasProduto, listarProdutosEditaveis } from "@/server/admin/produtos";
import { EditarProdutos } from "@/components/admin/EditarProdutos";
import { EntradaEstoque } from "@/components/admin/EntradaEstoque";
import { NovoCentro } from "@/components/admin/NovoCentro";
import { CampanhasEmail } from "@/components/admin/CampanhasEmail";
import { contarClientesElegiveis, listarCampanhasAdmin } from "@/server/ofertas/campanhas";

export const dynamic = "force-dynamic";

export default async function Admin() {
  const ctx = await obterContextoOpcional();
  if (!ctx) redirect("/entrar");
  if (ctx.tipo !== "interno") redirect("/portal");

  const [resumo, cadastros, emAberto, ofertas, produtosLiberados, categorias, produtosEditaveis, cds, campanhas, elegiveis] = await Promise.all([
    resumoPainel(ctx), listarCadastrosPendentes(ctx),
    listarPedidosEmAberto(ctx), listarOfertasAtivasAdmin(ctx), listarProdutosLiberados(ctx), listarCategoriasProduto(ctx), listarProdutosEditaveis(ctx),
    listarCds(ctx), listarCampanhasAdmin(ctx), contarClientesElegiveis(ctx),
  ]);
  const whatsappConfigurado = !!numeroWhatsAppAltis();
  const podeLiberar = ctx.permissoes.has("produto.liberar_venda");
  const podeAprovar = ctx.permissoes.has("cliente.aprovar");

  return (
    <div className="app">
      <MenuLateral
        subtitulo="PAINEL INTERNO"
        itens={[
          { rotulo: "Visão geral", href: "/admin", atual: true },
          { rotulo: "Pedidos e Pix", href: "/admin#pedidos" },
          { rotulo: "Ofertas", href: "/admin#ofertas" },
          { rotulo: "Cadastros de clientes", href: "/admin#cadastros" },
          { rotulo: "Clientes aprovados", href: "/admin/clientes" },
          ...(ctx.permissoes.has("usuario.administrar") ? [{ rotulo: "Usuários e acessos", href: "/admin/usuarios" }] : []),
          { rotulo: "Produtos e preços", href: "/admin#produtos" },
          { rotulo: "Entrada de estoque", href: "/admin#entrada-estoque" },
        ]}
        rodape={<div style={{ color: "#fff", fontWeight: 600 }}>Equipe Altis</div>}
      />
      <main className="conteudo">
        <header className="page-cabecalho">
          <div><span className="page-eyebrow">OPERAÇÃO ALTIS PHARMA</span><h1>Painel administrativo</h1><p>Acompanhe pedidos, clientes, produtos e campanhas em um só lugar.</p></div>
          <span className="chip admin-selo">Acesso administrativo</span>
        </header>
        <section className="kpis" aria-label="Resumo">
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Pedidos hoje</div><div className="valor">{resumo.pedidosHoje}</div></div>
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Aguardando Pix ou aprovação</div><div className="valor">{emAberto.length}</div></div>
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Lotes vencendo em 90 dias</div><div className="valor" style={{ color: "var(--alerta)" }}>{resumo.lotesVencendo90}</div></div>
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Cadastros para analisar</div><div className="valor">{resumo.cadastrosPendentes}</div></div>
        </section>

        {!whatsappConfigurado && (
          <div role="alert" className="alerta-box">
            Configure ALTIS_WHATSAPP para habilitar as consultas de frete no WhatsApp após finalizar o pedido.
          </div>
        )}

        <section id="pedidos" className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="admin-section-title">
            <h2 style={{ margin: 0, fontSize: 22 }}>Pedidos aguardando Pix ou aprovação</h2>
            <div className="muted" style={{ fontSize: 14 }}>
              Revise pedidos pendentes, registre o Pix recebido e acompanhe as aprovações. O cliente combina o frete pelo WhatsApp.
            </div>
          </div>
          {emAberto.length === 0 ? (
            <div className="empty-state"><span className="empty-state-icon">✓</span><span>Nenhum pedido aguardando ação.</span></div>
          ) : (
            <div className="tabela-box">
              <table className="tabela" style={{ minWidth: 820 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "10%" }}>Pedido</th>
                    <th scope="col" style={{ width: "24%" }}>Cliente</th>
                    <th scope="col" style={{ width: "18%" }}>Status</th>
                    <th scope="col" className="num" style={{ width: "13%" }}>Subtotal</th>
                    <th scope="col" style={{ width: "13%" }}>Reserva até</th>
                    <th scope="col" style={{ width: "22%" }}><span className="muted">Ação</span></th>
                  </tr>
                </thead>
                <tbody>
                  {emAberto.map((p) => {
                    const s = STATUS_PEDIDO[p.status];
                    return (
                      <tr key={p.id}>
                        <th scope="row">#{p.numero}</th>
                        <td>{p.empresa}<div className="muted" style={{ fontSize: 12 }}>feito em {dataCurta(p.criadoEm)}</div></td>
                        <td><span className="chip" style={{ background: s?.fundo, color: s?.cor }}>{s?.rotulo}</span></td>
                        <td className="num" style={{ fontWeight: 600 }}>{reais(p.totalCentavos)}</td>
                        <td>{p.reservaExpiraEm ? dataCurta(p.reservaExpiraEm) : "—"}</td>
                        <td>
                          <AcoesPedido pedidoId={p.id} numero={p.numero} status={p.status} podePix={ctx.permissoes.has("pagamento.confirmar")} podeAprovar={ctx.permissoes.has("pedido.aprovar")} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section id="ofertas" className="card" style={{ display: "flex", flexWrap: "wrap", gap: 32 }}>
          <div style={{ flex: "999 1 420px", minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 22 }}>Nova oferta</h2>
              <div className="muted" style={{ fontSize: 14 }}>Aparece no sino de avisos de todos os clientes com cadastro aprovado.</div>
            </div>
            {ctx.permissoes.has("oferta.publicar") ? <NovaOferta produtos={produtosLiberados} /> : <p className="muted">Sem permissão para publicar ofertas.</p>}
          </div>
          <div style={{ flex: "1 1 300px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 18 }}>Ofertas ativas</h3>
            {ofertas.length === 0 && <p className="muted" style={{ margin: 0 }}>Nenhuma oferta ativa.</p>}
            {ofertas.map((o) => (
              <div key={o.id} style={{ borderTop: "1px solid #eef2f8", paddingTop: 10, display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ fontWeight: 600 }}>{o.titulo}</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  {o.produto ? `${o.produto}${o.precoOfertaCentavos ? ` por ${reais(o.precoOfertaCentavos)}` : ""} · ` : ""}até {dataCurta(o.fim)}
                </div>
                <div style={{ fontSize: 13 }}>Avisados: {o.notificados} · viram: {o.lidas}</div>
                <div><EncerrarOferta ofertaId={o.id} titulo={o.titulo} /></div>
              </div>
            ))}
          </div>
          <div style={{ borderTop: "1px solid #e8edf3", paddingTop: 18, marginTop: 8, width: "100%" }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 18 }}>Campanhas promocionais por e-mail</h3>
            {ctx.permissoes.has("oferta.publicar") ? <CampanhasEmail produtos={produtosLiberados} campanhas={campanhas} elegiveis={elegiveis} /> : <p className="muted">Sem permissão para publicar campanhas.</p>}
          </div>
        </section>

        <section id="produtos" className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="admin-section-title">
            <h2 style={{ margin: 0, fontSize: 22 }}>Adicionar produto à vitrine</h2>
            <div className="muted" style={{ fontSize: 14 }}>O novo produto fica visível no catálogo dos clientes aprovados que têm uma tabela de preço vigente.</div>
          </div>
          {podeLiberar ? <NovoProduto categorias={categorias} /> : <p className="muted" style={{ margin: 0 }}>Sem permissão para adicionar produtos ao catálogo.</p>}
          {podeLiberar && <div style={{ marginTop: 12 }}>
            <h3 style={{ margin: "0 0 8px", fontSize: 18 }}>Editar produtos existentes</h3>
            <EditarProdutos produtos={produtosEditaveis} />
          </div>}
        </section>

        {ctx.permissoes.has("estoque.ajustar") && <section id="entrada-estoque" className="card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 22 }}>Entrada de estoque</h2>
            <p className="muted" style={{ margin: "5px 0 0", fontSize: 14 }}>Informe quantidade, lote e validade. O saldo disponível é atualizado automaticamente conforme os clientes confirmam pedidos.</p>
          </div>
          {cds.length === 0 && <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14, background: "#f7f9fc", borderRadius: 12 }}>
            <strong style={{ fontSize: 14 }}>Cadastre o primeiro centro de distribuição</strong>
            <NovoCentro />
          </div>}
          <EntradaEstoque produtos={produtosLiberados} cds={cds} />
        </section>}

        <section id="cadastros" className="card" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h2 style={{ margin: "0 0 8px", fontSize: 22 }}>Cadastros para analisar</h2>
          {cadastros.length === 0 && <div className="empty-state"><span className="empty-state-icon">✓</span><span>Nenhum cadastro pendente de análise.</span></div>}
          {cadastros.map((k) => {
            const s = STATUS_CADASTRO[k.status];
            return (
              <div key={k.id} className="linha-produto" style={{ alignItems: "flex-start" }}>
                <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{k.nomeContato ?? k.razaoSocial}</div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {k.cnpj ? `CNPJ ${formatarCnpj(k.cnpj)}` : `CPF ${formatarCpf(k.cpf ?? "")}`} · {k.email ?? "sem e-mail"} · recebido em {dataCurta(k.recebidoEm)}
                  </div>
                  <div className="muted" style={{ fontSize: 13 }}>{k.telefone}{k.estadoAtuacao ? ` · atuação: ${k.estadoAtuacao}` : ""}{k.instagram ? ` · @${k.instagram.replace(/^@/, "")}` : ""}</div>
                  <details style={{ marginTop: 8, fontSize: 13 }}>
                    <summary style={{ cursor: "pointer", color: "var(--azul)", fontWeight: 600 }}>Documentos enviados ({k.documentos.length})</summary>
                    {k.documentos.length ? <ul style={{ margin: "8px 0 0", paddingLeft: 20, display: "grid", gap: 6 }}>
                      {k.documentos.map((d) => <li key={d.id}>
                        <span>{d.tipo === "identificacao" ? "Identificação" : "Complementar"}: {d.nome ?? "Documento legado"}</span>
                        {d.disponivel && <a href={`/api/admin/documentos/${d.id}`} target="_blank" rel="noopener noreferrer" style={{ marginLeft: 8 }}>Visualizar</a>}
                        {!d.disponivel && <span className="muted"> · arquivo não disponível para visualização</span>}
                      </li>)}
                    </ul> : <p className="muted" style={{ margin: "8px 0 0" }}>Nenhum documento anexado.</p>}
                  </details>
                </div>
                <span className="chip" style={{ background: s?.fundo, color: s?.cor }}>{s?.rotulo ?? k.status}</span>
                {podeAprovar && <DecisaoCadastro empresaId={k.id} statusAtual={k.status} />}
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
