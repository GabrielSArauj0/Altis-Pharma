"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { enviar, reais, STATUS_PEDIDO } from "@/lib/rotulos";

interface Produto {
  id: string;
  sku: string;
  descricao: string;
  apresentacao: string | null;
  precoCentavos: number;
  precoTabelaCentavos: number;
  oferta: { titulo: string; fim: string } | null;
  disponivel: number;
}
interface OpcaoFrete {
  servico: string;
  nome: string;
  precoCentavos: number;
  prazoDias: number;
}
interface Cotacao {
  cd: { codigo: string; nome: string };
  opcoes: OpcaoFrete[];
}
interface Resultado {
  numero: number;
  status: string;
  totalCentavos: number;
  cd: string;
  whatsappUrl: string | null;
}

export function Carrinho({ produtos, podeComprar }: { produtos: Produto[]; podeComprar: boolean }) {
  const router = useRouter();
  const [qtd, setQtd] = useState<Record<string, number>>({});
  const [cep, setCep] = useState("");
  const [cotacao, setCotacao] = useState<Cotacao | null>(null);
  const [servico, setServico] = useState<string>("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  // Mesma chave enquanto o carrinho não muda: um clique duplo ou reenvio não gera dois pedidos.
  const chave = useRef<string>(crypto.randomUUID());

  const mudarQtd = (id: string, n: number) => {
    setQtd((q) => ({ ...q, [id]: Math.max(0, Math.min(99999, Math.floor(n) || 0)) }));
    setCotacao(null);
    setServico("");
    setResultado(null);
    chave.current = crypto.randomUUID();
  };

  const itens = useMemo(() => produtos.filter((p) => (qtd[p.id] ?? 0) > 0).map((p) => ({ p, n: qtd[p.id]! })), [produtos, qtd]);
  const subtotal = itens.reduce((a, { p, n }) => a + p.precoCentavos * n, 0);
  const acima = itens.find(({ p, n }) => n > p.disponivel);
  const frete = cotacao?.opcoes.find((o) => o.servico === servico);
  const corpoItens = itens.map(({ p, n }) => ({ produtoId: p.id, quantidade: n }));
  const pronto = podeComprar && itens.length > 0 && !acima && !!frete && !ocupado;

  const cotar = async () => {
    setErro(null);
    setOcupado(true);
    try {
      const c = await enviar<Cotacao>("/api/carrinho/frete", { itens: corpoItens, cep });
      setCotacao(c);
      setServico(c.opcoes[0]?.servico ?? "");
    } catch (e) {
      setErro((e as Error).message);
      setCotacao(null);
    } finally {
      setOcupado(false);
    }
  };

  const confirmar = async () => {
    setErro(null);
    setOcupado(true);
    try {
      const r = await enviar<Resultado>("/api/pedidos", { itens: corpoItens, cep, servico }, { "idempotency-key": chave.current });
      setResultado(r);
      setQtd({});
      setCotacao(null);
      setServico("");
      chave.current = crypto.randomUUID();
      router.refresh(); // atualiza disponível e lista de pedidos com os dados do banco
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
      <section className="card" style={{ flex: "999 1 460px", minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        <h1 style={{ margin: "0 0 4px", fontSize: 26 }}>Catálogo liberado para sua empresa</h1>
        <div className="muted" style={{ fontSize: 14, marginBottom: 8 }}>
          Disponível = saldo vendável somado nos CDs (lotes com mais de 30 dias de validade).
        </div>
        {produtos.map((p) => {
          const n = qtd[p.id] ?? 0;
          const semEstoque = p.disponivel === 0;
          const excede = n > p.disponivel;
          const cor = semEstoque || excede ? "var(--erro)" : p.disponivel < 20 ? "var(--alerta)" : "var(--ok)";
          return (
            <div key={p.id} className="linha-produto">
              <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{p.descricao}</div>
                <div className="muted" style={{ fontSize: 13 }}>SKU {p.sku} · {p.apresentacao}</div>
                <div style={{ fontSize: 13, color: cor }}>
                  {semEstoque ? "Sem estoque no momento" : excede ? `Só ${p.disponivel} disponíveis — reduza a quantidade` : `${p.disponivel} disponíveis`}
                </div>
              </div>
              <div style={{ width: 130, textAlign: "right" }}>
                {p.oferta && (
                  <div>
                    <span className="chip" style={{ background: "#f3ffd1", color: "#3a4a00", fontWeight: 600, fontSize: 12 }}>Oferta</span>{" "}
                    <s className="muted" style={{ fontSize: 13 }}>{reais(p.precoTabelaCentavos)}</s>
                  </div>
                )}
                <div style={{ fontWeight: 600, color: p.oferta ? "#2f6b00" : undefined }}>{reais(p.precoCentavos)}</div>
              </div>
              <div className="qtd">
                <button type="button" aria-label={`Diminuir ${p.descricao}`} disabled={n === 0} onClick={() => mudarQtd(p.id, n - 1)}>−</button>
                <input aria-label={`Quantidade de ${p.descricao}`} inputMode="numeric" value={n} onChange={(e) => mudarQtd(p.id, Number(e.target.value.replace(/\D/g, "")))} />
                <button type="button" aria-label={`Aumentar ${p.descricao}`} disabled={semEstoque} onClick={() => mudarQtd(p.id, n + 1)}>+</button>
              </div>
            </div>
          );
        })}
        {produtos.length === 0 && <p className="muted">Nenhum produto com preço para sua empresa ainda.</p>}
      </section>

      <section aria-label="Seu pedido" className="card" style={{ flex: "1 1 320px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
        <h2 style={{ margin: 0, fontSize: 22 }}>Seu pedido</h2>
        {itens.length === 0 && !resultado && <div className="muted" style={{ fontSize: 14 }}>Adicione itens do catálogo.</div>}
        {itens.map(({ p, n }) => (
          <div key={p.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}>
            <span>{n} × {p.descricao}</span>
            <span>{reais(n * p.precoCentavos)}</span>
          </div>
        ))}
        {acima && <div role="alert" className="alerta-box">{acima.p.descricao}: quantidade acima do disponível.</div>}
        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, borderTop: "1px solid #eef2f8", paddingTop: 12 }}>
          <span>Subtotal</span><span>{reais(subtotal)}</span>
        </div>

        <div className="campo">
          <label htmlFor="cep">CEP de entrega</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input id="cep" value={cep} onChange={(e) => { setCep(e.target.value); setCotacao(null); setServico(""); }} inputMode="numeric" placeholder="00000-000" style={{ flex: 1, minWidth: 0 }} />
            <button type="button" className="btn btn-contorno" disabled={itens.length === 0 || !!acima || ocupado || cep.replace(/\D/g, "").length !== 8} onClick={cotar}>
              Calcular
            </button>
          </div>
        </div>

        {cotacao && (
          <fieldset style={{ border: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            <legend className="muted" style={{ fontSize: 13, marginBottom: 8 }}>Sai do {cotacao.cd.nome} · frete simulado</legend>
            {cotacao.opcoes.map((o) => (
              <label key={o.servico} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: 12, borderRadius: 10, cursor: "pointer", border: `2px solid ${servico === o.servico ? "var(--azul)" : "var(--borda)"}` }}>
                <span style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <input type="radio" name="servico" checked={servico === o.servico} onChange={() => setServico(o.servico)} />
                  <span>{o.nome}<br /><span className="muted" style={{ fontSize: 13 }}>{o.prazoDias} {o.prazoDias === 1 ? "dia útil" : "dias úteis"}</span></span>
                </span>
                <span style={{ fontWeight: 600 }}>{reais(o.precoCentavos)}</span>
              </label>
            ))}
          </fieldset>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 18, fontWeight: 700 }}>
          <span>Total</span><span>{reais(subtotal + (frete?.precoCentavos ?? 0))}</span>
        </div>
        {erro && <div role="alert" className="alerta-box">{erro}</div>}
        <button type="button" className="btn btn-verde" disabled={!pronto} onClick={confirmar} style={{ minHeight: 52 }}>
          {ocupado ? "Processando…" : "Confirmar pedido"}
        </button>
        {!podeComprar && <div className="muted" style={{ fontSize: 13 }}>Pedidos liberados após a aprovação do cadastro.</div>}
        {resultado && (
          <div role="status" className="sucesso" style={{ fontSize: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div>
              <strong>Pedido #{resultado.numero} registrado.</strong> Estoque reservado no {resultado.cd}. Total {reais(resultado.totalCentavos)}.
            </div>
            <div>
              {resultado.status === "aguardando_aprovacao"
                ? "Pedido acima do limite: a Altis aprova e manda a chave Pix pelo WhatsApp."
                : "Agora envie o pedido para o WhatsApp da Altis. Você recebe a chave Pix por lá; o estoque fica reservado por 3 dias úteis."}
            </div>
            {resultado.whatsappUrl ? (
              <a href={resultado.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn" style={{ background: "#25d366", color: "#0b3d1f", alignSelf: "stretch" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>
                Enviar no WhatsApp
              </a>
            ) : (
              <div className="alerta-box">O WhatsApp da Altis não está configurado. O pedido já foi recebido no painel.</div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
