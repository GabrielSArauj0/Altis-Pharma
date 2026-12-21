import Link from "next/link";
import { redirect } from "next/navigation";
import { obterContextoOpcional } from "@/server/auth/sessao";
import { resumoPainel, listarEstoque, listarCds, listarCadastrosPendentes } from "@/server/admin/painel";
import { MenuLateral } from "@/components/MenuLateral";
import { BotaoLiberacao } from "@/components/admin/BotaoLiberacao";
import { DecisaoCadastro } from "@/components/admin/DecisaoCadastro";
import { STATUS_CADASTRO, STATUS_PEDIDO, formatarCnpj, dataCurta, reais } from "@/lib/rotulos";
import { listarProdutosLiberados } from "@/server/admin/painel";
import { listarPedidosEmAberto } from "@/server/admin/pedidos";
import { listarOfertasAtivasAdmin } from "@/server/ofertas/ofertas";
import { numeroWhatsAppAltis } from "@/server/pedidos/whatsapp";
import { AcoesPedido } from "@/components/admin/AcoesPedido";
import { NovaOferta } from "@/components/admin/NovaOferta";
import { EncerrarOferta } from "@/components/admin/EncerrarOferta";

export const dynamic = "force-dynamic";

export default async function Admin({ searchParams }: { searchParams: Promise<{ cd?: string }> }) {
  const ctx = await obterContextoOpcional();
  if (!ctx) redirect("/entrar");
  if (ctx.tipo !== "interno") redirect("/portal");

  const { cd } = await searchParams;
  const [resumo, cds, estoque, cadastros, emAberto, ofertas, produtosLiberados] = await Promise.all([
    resumoPainel(ctx), listarCds(ctx), listarEstoque(ctx, cd), listarCadastrosPendentes(ctx),
    listarPedidosEmAberto(ctx), listarOfertasAtivasAdmin(ctx), listarProdutosLiberados(ctx),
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
          { rotulo: "Estoque e lotes", href: "/admin#estoque" },
          { rotulo: "Cadastros de clientes", href: "/admin#cadastros" },
          { rotulo: "Produtos e preços" },
          { rotulo: "Transferências entre CDs" },
          { rotulo: "Financeiro e fiscal" },
          { rotulo: "Usuários e auditoria" },
        ]}
        rodape={<><div style={{ color: "#fff", fontWeight: 600 }}>Carla Lima</div><div>Gestora · superadmin</div></>}
      />
      <main className="conteudo">
        <div className="aviso-demo" style={{ borderRadius: 8, textAlign: "left" }}>Ambiente de demonstração — CDs, lotes e empresas são fictícios.</div>

        <section className="kpis" aria-label="Resumo">
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Pedidos hoje</div><div className="valor">{resumo.pedidosHoje}</div></div>
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Aguardando Pix ou aprovação</div><div className="valor">{emAberto.length}</div></div>
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Lotes vencendo em 90 dias</div><div className="valor" style={{ color: "var(--alerta)" }}>{resumo.lotesVencendo90}</div></div>
          <div className="kpi"><div className="muted" style={{ fontSize: 13 }}>Cadastros para analisar</div><div className="valor">{resumo.cadastrosPendentes}</div></div>
        </section>

        {!whatsappConfigurado && (
          <div role="alert" className="alerta-box">
            O número de WhatsApp da Altis não está configurado (variável ALTIS_WHATSAPP). Os pedidos chegam aqui no painel, mas o botão do cliente não abre o WhatsApp.
          </div>
        )}

        <section id="pedidos" className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 22 }}>Pedidos aguardando Pix ou aprovação</h2>
            <div className="muted" style={{ fontSize: 14 }}>
              O cliente envia o pedido para o WhatsApp da Altis e recebe a chave Pix por lá. Quando o Pix cair na conta, marque aqui.
            </div>
          </div>
          {emAberto.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Nenhum pedido esperando ação.</p>
          ) : (
            <div className="tabela-box">
              <table className="tabela" style={{ minWidth: 820 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "10%" }}>Pedido</th>
                    <th scope="col" style={{ width: "24%" }}>Cliente</th>
                    <th scope="col" style={{ width: "18%" }}>Status</th>
                    <th scope="col" className="num" style={{ width: "13%" }}>Total</th>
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
        </section>

        <section id="estoque" className="card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 26 }}>Estoque por CD e lote</h1>
              <div className="muted" style={{ fontSize: 14 }}>Disponível = físico − reservado − bloqueado. Lotes com menos de 30 dias não são vendidos.</div>
            </div>
            <nav aria-label="Filtrar por CD" className="filtros">
              <Link className="filtro" href="/admin#estoque" aria-current={!cd ? "true" : undefined} scroll={false}>Todos os CDs</Link>
              {cds.map((c) => (
                <Link key={c.codigo} className="filtro" href={`/admin?cd=${c.codigo}#estoque`} aria-current={cd === c.codigo ? "true" : undefined} scroll={false}>
                  {c.nome.replace(/^CD /, "")}
                </Link>
              ))}
            </nav>
          </div>
          <div className="tabela-box">
            <table className="tabela" style={{ minWidth: 960 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "22%" }}>Produto</th>
                  <th scope="col" style={{ width: "10%" }}>CD</th>
                  <th scope="col" style={{ width: "9%" }}>Lote</th>
                  <th scope="col" style={{ width: "13%" }}>Validade</th>
                  <th scope="col" className="num" style={{ width: "8%" }}>Físico</th>
                  <th scope="col" className="num" style={{ width: "9%" }}>Reservado</th>
                  <th scope="col" className="num" style={{ width: "9%" }}>Disponível</th>
                  <th scope="col" style={{ width: "20%" }}>Venda do SKU</th>
                </tr>
              </thead>
              <tbody>
                {estoque.map((l) => {
                  const vencendo = l.diasValidade < 90;
                  const bloqueadoValidade = l.diasValidade < 30;
                  return (
                    <tr key={l.saldoId}>
                      <th scope="row" style={{ fontWeight: 600 }}>
                        {l.produto}
                        <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>SKU {l.sku}</div>
                      </th>
                      <td>{l.cdNome.replace(/^CD /, "")}</td>
                      <td>{l.lote}</td>
                      <td>
                        <span style={{ color: bloqueadoValidade ? "var(--erro)" : vencendo ? "var(--alerta)" : undefined, fontWeight: vencendo ? 600 : 400 }}>{l.validade}</span>
                        {bloqueadoValidade && <div style={{ fontSize: 12, color: "var(--erro)" }}>fora de venda</div>}
                        {!bloqueadoValidade && vencendo && <div style={{ fontSize: 12, color: "var(--alerta)" }}>{l.diasValidade} dias</div>}
                      </td>
                      <td className="num">{l.fisico}</td>
                      <td className="num">{l.reservado}</td>
                      <td className="num" style={{ fontWeight: 600 }}>{l.liberadoVenda && !bloqueadoValidade ? l.disponivel : 0}</td>
                      <td>
                        <BotaoLiberacao produtoId={l.produtoId} produto={l.produto} liberado={l.liberadoVenda} podeAlterar={podeLiberar} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="muted" style={{ fontSize: 13 }}>A chave de venda vale para o SKU em todos os CDs. Toda mudança exige justificativa e fica registrada na auditoria.</div>
        </section>

        <section id="cadastros" className="card" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h2 style={{ margin: "0 0 8px", fontSize: 22 }}>Cadastros para analisar</h2>
          {cadastros.length === 0 && <p className="muted" style={{ margin: 0 }}>Nenhum cadastro pendente.</p>}
          {cadastros.map((k) => {
            const s = STATUS_CADASTRO[k.status];
            return (
              <div key={k.id} className="linha-produto" style={{ alignItems: "flex-start" }}>
                <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{k.razaoSocial}</div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    CNPJ {formatarCnpj(k.cnpj)} · {k.email ?? "sem e-mail"} · recebido em {dataCurta(k.recebidoEm)}
                  </div>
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
