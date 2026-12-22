"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enviar } from "@/lib/rotulos";

interface Produto { id: string; descricao: string; sku: string }
interface Cd { codigo: string; nome: string }

export function EntradaEstoque({ produtos, cds }: { produtos: Produto[]; cds: Cd[] }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  return <form style={{ display: "flex", flexDirection: "column", gap: 12 }} onSubmit={async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    setErro(null); setOk(false); setOcupado(true);
    const dados = Object.fromEntries(new FormData(form));
    try {
      await enviar("/api/admin/estoque", { ...dados, quantidade: Number(dados.quantidade) });
      setOk(true); form.reset(); router.refresh();
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }}>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 12 }}>
      <label className="campo">Produto<select name="produtoId" required defaultValue="" style={{ padding: 12, border: "1px solid #c9d2e0", borderRadius: 10, background: "#fff", color: "var(--navy)" }}><option value="" disabled>Selecione</option>{produtos.map((p) => <option key={p.id} value={p.id}>{p.descricao} · {p.sku}</option>)}</select></label>
      <label className="campo">Centro de distribuição<select name="cdCodigo" required defaultValue="" style={{ padding: 12, border: "1px solid #c9d2e0", borderRadius: 10, background: "#fff", color: "var(--navy)" }}><option value="" disabled>Selecione</option>{cds.map((c) => <option key={c.codigo} value={c.codigo}>{c.nome}</option>)}</select></label>
      <label className="campo">Lote<input name="lote" required maxLength={100} /></label>
      <label className="campo">Validade<input name="validade" type="date" required /></label>
      <label className="campo">Quantidade recebida<input name="quantidade" type="number" min={1} max={1000000} step={1} required /></label>
    </div>
    <p className="muted" style={{ margin: 0, fontSize: 13 }}>Ao confirmar uma compra, o sistema reserva a quantidade automaticamente e reduz o saldo disponível. A entrada ficará registrada no histórico de estoque.</p>
    {erro && <div role="alert" className="erro">{erro}</div>}
    {ok && <div role="status" className="sucesso">Estoque atualizado.</div>}
    {cds.length === 0 && <p className="muted" style={{ margin: 0 }}>Cadastre um centro de distribuição antes de registrar o estoque.</p>}
    <button className="btn btn-verde" type="submit" disabled={ocupado || !produtos.length || !cds.length} style={{ alignSelf: "start" }}>{ocupado ? "Registrando…" : "Registrar entrada"}</button>
  </form>;
}
