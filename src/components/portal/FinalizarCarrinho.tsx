"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { enviar, reais } from "@/lib/rotulos";
import { CHAVE_CARRINHO_CLIENTE, lerCarrinhoCliente, salvarCarrinhoCliente, type ItensCarrinhoCliente } from "@/lib/carrinho-cliente";

interface Produto {
  id: string;
  sku: string;
  descricao: string;
  apresentacao: string | null;
  imagemUrl: string | null;
  precoCentavos: number;
  disponivel: number;
}
interface EnderecoEntrega { cep: string; logradouro: string; numero: string; complemento: string; cidade: string; uf: string }
interface Resultado { numero: number; status: string; totalCentavos: number; cd: string; whatsappUrl: string | null }

const enderecoVazio: EnderecoEntrega = { cep: "", logradouro: "", numero: "", complemento: "", cidade: "", uf: "" };

export function FinalizarCarrinho({ produtos, podeComprar }: { produtos: Produto[]; podeComprar: boolean }) {
  const router = useRouter();
  const [quantidades, setQuantidades] = useState<ItensCarrinhoCliente>({});
  const [endereco, setEndereco] = useState(enderecoVazio);
  const [carregado, setCarregado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const itens = useMemo(() => produtos.filter((p) => (quantidades[p.id] ?? 0) > 0).map((p) => ({ p, n: quantidades[p.id]! })), [produtos, quantidades]);
  const subtotal = itens.reduce((soma, { p, n }) => soma + p.precoCentavos * n, 0);
  const acima = itens.find(({ p, n }) => n > p.disponivel);

  useEffect(() => {
    setQuantidades(lerCarrinhoCliente());
    setCarregado(true);
  }, []);

  const mudarQtd = (id: string, n: number) => setQuantidades((atual) => {
    const proximo = { ...atual };
    if (n > 0) proximo[id] = Math.min(99999, Math.floor(n)); else delete proximo[id];
    salvarCarrinhoCliente(proximo);
    return proximo;
  });

  const confirmar = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErro(null);
    setOcupado(true);
    try {
      const resposta = await enviar<Resultado>("/api/pedidos", {
        itens: itens.map(({ p, n }) => ({ produtoId: p.id, quantidade: n })),
        endereco: { ...endereco, cep: endereco.cep.replace(/\D/g, "") },
      }, { "idempotency-key": crypto.randomUUID() });
      setResultado(resposta);
      setQuantidades({});
      localStorage.removeItem(CHAVE_CARRINHO_CLIENTE);
      salvarCarrinhoCliente({});
      router.refresh();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  if (!carregado) return <section className="card" aria-live="polite">Carregando carrinho…</section>;
  if (resultado) return <section className="card sucesso" role="status" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
    <h1 style={{ margin: 0 }}>Pedido #{resultado.numero} registrado</h1>
    <p style={{ margin: 0 }}>Total {reais(resultado.totalCentavos)} · separado no {resultado.cd}.</p>
    <p style={{ margin: 0 }}>Consulte o valor e o prazo do frete pelo WhatsApp. O estoque fica reservado por 3 dias úteis.</p>
    {resultado.whatsappUrl && <a href={resultado.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn" style={{ background: "#25d366", color: "#0b3d1f", alignSelf: "flex-start" }}>Consultar frete no WhatsApp</a>}
    {!resultado.whatsappUrl && <div className="alerta-box">O WhatsApp da Altis não está configurado. O pedido já foi recebido no painel.</div>}
    <a href="/portal/pedidos" className="btn btn-contorno" style={{ alignSelf: "flex-start" }}>Ver meus pedidos</a>
  </section>;

  return <form onSubmit={confirmar} className="carrinho-finalizar">
    <section className="card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div><h2 style={{ margin: 0, fontSize: 22 }}>Itens do pedido</h2><p className="muted" style={{ margin: "5px 0 0", fontSize: 14 }}>Revise os produtos e quantidades antes de continuar.</p></div>
      {itens.length === 0 && <div className="carrinho-vazio"><p className="muted">Seu carrinho está vazio.</p><a href="/portal#catalogo" className="btn btn-verde">Voltar ao catálogo</a></div>}
      {itens.map(({ p, n }) => <div key={p.id} className="carrinho-linha">
        {p.imagemUrl ? <div className="carrinho-thumb"><Image src={p.imagemUrl} alt="" fill unoptimized sizes="64px" style={{ objectFit: "contain" }} /></div> : <div className="carrinho-thumb carrinho-thumb-vazio">{p.sku.slice(-3)}</div>}
        <div className="carrinho-produto-info"><strong>{p.descricao}</strong><span className="muted">{p.apresentacao} · {reais(p.precoCentavos)} cada</span>{n > p.disponivel && <span className="erro">Estoque disponível: {p.disponivel}</span>}</div>
        <div className="qtd"><button type="button" aria-label={`Diminuir ${p.descricao}`} onClick={() => mudarQtd(p.id, n - 1)}>−</button><input aria-label={`Quantidade de ${p.descricao}`} inputMode="numeric" value={n} onChange={(e) => mudarQtd(p.id, Number(e.target.value.replace(/\D/g, "")))} /><button type="button" aria-label={`Aumentar ${p.descricao}`} disabled={n >= p.disponivel} onClick={() => mudarQtd(p.id, n + 1)}>+</button></div>
        <strong className="carrinho-linha-total">{reais(n * p.precoCentavos)}</strong>
      </div>)}
      {acima && <div role="alert" className="alerta-box">Reduza a quantidade de {acima.p.descricao} para continuar.</div>}
      <a href="/portal#catalogo" className="carrinho-voltar">← Continuar comprando</a>
    </section>

    <div className="carrinho-checkout-coluna">
      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 21 }}>Endereço de entrega</h2>
        <p className="muted" style={{ margin: "-8px 0 0", fontSize: 13 }}>Informe o endereço completo para a Altis consultar o frete.</p>
        <label className="campo">CEP<input required inputMode="numeric" autoComplete="postal-code" value={endereco.cep} onChange={(e) => setEndereco({ ...endereco, cep: e.target.value })} placeholder="00000-000" maxLength={9} /></label>
        <label className="campo">Rua ou avenida<input required autoComplete="street-address" value={endereco.logradouro} onChange={(e) => setEndereco({ ...endereco, logradouro: e.target.value })} maxLength={200} /></label>
        <div className="carrinho-endereco-parte"><label className="campo">Número<input required value={endereco.numero} onChange={(e) => setEndereco({ ...endereco, numero: e.target.value })} maxLength={30} /></label><label className="campo">Complemento<input value={endereco.complemento} onChange={(e) => setEndereco({ ...endereco, complemento: e.target.value })} maxLength={100} /></label></div>
        <div className="carrinho-endereco-parte"><label className="campo">Cidade<input required autoComplete="address-level2" value={endereco.cidade} onChange={(e) => setEndereco({ ...endereco, cidade: e.target.value })} maxLength={100} /></label><label className="campo">UF<input required autoComplete="address-level1" value={endereco.uf} onChange={(e) => setEndereco({ ...endereco, uf: e.target.value.toUpperCase().slice(0, 2) })} maxLength={2} /></label></div>
      </section>
      <section className="card carrinho-resumo">
        <h2 style={{ margin: 0, fontSize: 21 }}>Resumo</h2><div className="carrinho-resumo-linha"><span>Produtos ({itens.reduce((soma, item) => soma + item.n, 0)} un.)</span><strong>{reais(subtotal)}</strong></div><div className="carrinho-resumo-linha muted"><span>Frete</span><span>Consulte pelo WhatsApp</span></div><div className="carrinho-resumo-linha carrinho-total"><span>Subtotal</span><strong>{reais(subtotal)}</strong></div>
        {erro && <div role="alert" className="alerta-box">{erro}</div>}
        <button type="submit" className="btn btn-verde" disabled={!podeComprar || itens.length === 0 || !!acima || ocupado} style={{ minHeight: 50 }}>{ocupado ? "Processando…" : "Confirmar pedido"}</button>
        {!podeComprar && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Pedidos liberados após a aprovação do cadastro.</p>}
      </section>
    </div>
  </form>;
}
