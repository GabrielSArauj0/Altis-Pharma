"use client";

import { useState } from "react";
import { enviar, reais, dataCurta } from "@/lib/rotulos";
import type { CampanhaAdmin } from "@/server/ofertas/campanhas";

interface Produto { id: string; sku: string; descricao: string }
type Item = { produtoId: string; preco: string };
type FormData = { titulo: string; assunto: string; mensagem: string; agendadaEm: string; fim: string; produtos: Item[] };
const local = (d: Date) => { const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return x.toISOString().slice(0, 16); };
const inicial = (): FormData => ({ titulo: "", assunto: "", mensagem: "", agendadaEm: "", fim: local(new Date(Date.now() + 7 * 86400000)), produtos: [{ produtoId: "", preco: "" }] });

export function CampanhasEmail({ produtos, campanhas, elegiveis }: { produtos: Produto[]; campanhas: CampanhaAdmin[]; elegiveis: number }) {
  const [form, setForm] = useState<FormData>(inicial()); const [editar, setEditar] = useState<string | null>(null); const [erro, setErro] = useState(""); const [busy, setBusy] = useState(false);
  const item = (i: number, k: keyof Item, v: string) => setForm((f) => ({ ...f, produtos: f.produtos.map((x, j) => j === i ? { ...x, [k]: v } : x) }));
  const iniciarEdicao = (c: CampanhaAdmin) => { setEditar(c.id); setForm({ titulo: c.titulo, assunto: c.assunto, mensagem: c.mensagem, agendadaEm: local(new Date(c.agendadaEm)), fim: local(new Date(c.fim)), produtos: c.itens.map((x) => ({ produtoId: x.produtoId, preco: (x.precoOfertaCentavos / 100).toFixed(2) })) }); setErro(""); };
  const salvar = async (e: React.FormEvent) => { e.preventDefault(); setErro(""); setBusy(true); try {
    const payload = { titulo: form.titulo, assunto: form.assunto, mensagem: form.mensagem, agendadaEm: form.agendadaEm ? new Date(form.agendadaEm).toISOString() : null, fim: new Date(form.fim).toISOString(), produtos: form.produtos.map((p) => ({ produtoId: p.produtoId, precoOfertaCentavos: Math.round(Number(p.preco.replace(",", ".")) * 100) })) };
    if (editar) await enviar(`/api/admin/campanhas/${editar}`, payload, {}, "PATCH"); else await enviar("/api/admin/campanhas", payload);
    window.location.reload();
  } catch (e) { setErro((e as Error).message); } finally { setBusy(false); } };
  const cancelar = async (id: string) => { if (!window.confirm("Cancelar esta campanha agendada?")) return; try { await enviar(`/api/admin/campanhas/${id}/cancelar`, {}); window.location.reload(); } catch (e) { setErro((e as Error).message); } };
  return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 20 }}>
    <form onSubmit={salvar} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p className="muted" style={{ margin: 0 }}>Publicação no catálogo e e-mail para {elegiveis} clientes com consentimento vigente.</p>
      <label>Título<input required minLength={3} maxLength={120} value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} /></label>
      <label>Assunto do e-mail<input required minLength={3} maxLength={180} value={form.assunto} onChange={(e) => setForm({ ...form, assunto: e.target.value })} /></label>
      <label>Mensagem<textarea required maxLength={5000} rows={4} value={form.mensagem} onChange={(e) => setForm({ ...form, mensagem: e.target.value })} /></label>
      <label>Publicar e enviar em<input type="datetime-local" value={form.agendadaEm} onChange={(e) => setForm({ ...form, agendadaEm: e.target.value })} /><small>Vazio significa agora.</small></label>
      <label>Fim das ofertas<input type="datetime-local" required value={form.fim} onChange={(e) => setForm({ ...form, fim: e.target.value })} /></label>
      <strong>Produtos</strong>{form.produtos.map((p, i) => <div key={i} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <select required value={p.produtoId} onChange={(e) => item(i, "produtoId", e.target.value)} style={{ flex: "2 1 180px" }}><option value="">Selecione</option>{produtos.map((x) => <option key={x.id} value={x.id}>{x.descricao} · {x.sku}</option>)}</select>
        <input required aria-label="Preço promocional" placeholder="Preço (R$)" inputMode="decimal" value={p.preco} onChange={(e) => item(i, "preco", e.target.value)} style={{ flex: "1 1 110px" }} />
        {form.produtos.length > 1 && <button type="button" className="btn btn-pequeno btn-contorno" onClick={() => setForm({ ...form, produtos: form.produtos.filter((_, j) => j !== i) })}>Remover</button>}
      </div>)}
      {form.produtos.length < 30 && <button type="button" className="btn btn-pequeno btn-contorno" onClick={() => setForm({ ...form, produtos: [...form.produtos, { produtoId: "", preco: "" }] })}>Adicionar produto</button>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      <div style={{ display: "flex", gap: 8 }}><button className="btn btn-primario" type="submit" disabled={busy}>{busy ? "Salvando…" : editar ? "Salvar edição" : "Agendar campanha"}</button>{editar && <button type="button" className="btn btn-contorno" onClick={() => { setEditar(null); setForm(inicial()); }}>Cancelar edição</button>}</div>
    </form>
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}><h3 style={{ margin: 0 }}>Histórico e envios</h3>{!campanhas.length && <p className="muted">Nenhuma campanha cadastrada.</p>}
      {campanhas.map((c) => <article key={c.id} style={{ border: "1px solid #e8edf3", borderRadius: 10, padding: 12 }}><strong>{c.titulo}</strong><div className="muted" style={{ fontSize: 13 }}>{c.assunto} · {c.status} · {dataCurta(c.agendadaEm)}</div><div style={{ fontSize: 13, marginTop: 5 }}>Aceitos: {c.aceitos} · Entregues: {c.entregues} · Falhas: {c.falhas} · Pendentes: {c.pendentes}</div><div className="muted" style={{ fontSize: 12 }}>{c.itens.map((x) => `${x.produto} ${reais(x.precoOfertaCentavos)}`).join(" · ")}</div>{c.status === "agendada" && <div style={{ display: "flex", gap: 8, marginTop: 8 }}><button className="btn btn-pequeno btn-contorno" type="button" onClick={() => iniciarEdicao(c)}>Editar</button><button className="btn btn-pequeno btn-contorno" type="button" onClick={() => cancelar(c.id)}>Cancelar campanha</button></div>}</article>)}
    </div>
  </div>;
}
