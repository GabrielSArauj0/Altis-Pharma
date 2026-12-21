"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enviar } from "@/lib/rotulos";

export function NovaOferta({ produtos }: { produtos: { id: string; descricao: string; sku: string }[] }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = Object.fromEntries(new FormData(form));
        setErro(null);
        setOk(null);
        setOcupado(true);
        try {
          const r = await enviar<{ notificados: number }>("/api/admin/ofertas", f);
          setOk(`Oferta publicada. ${r.notificados} cliente${r.notificados === 1 ? "" : "s"} cadastrado${r.notificados === 1 ? "" : "s"} avisado${r.notificados === 1 ? "" : "s"} no sino.`);
          form.reset();
          router.refresh();
        } catch (err) {
          setErro((err as Error).message);
        } finally {
          setOcupado(false);
        }
      }}
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
        <label className="campo" style={{ gridColumn: "1 / -1" }}>Título do aviso<input name="titulo" required minLength={3} maxLength={120} placeholder="Ex.: Protetor solar com 15% off esta semana" /></label>
        <label className="campo">
          Produto (opcional)
          <select name="produtoId" defaultValue="" style={{ padding: 12, border: "1px solid #c9d2e0", borderRadius: 10, fontWeight: 400, background: "#fff", color: "var(--navy)" }}>
            <option value="">Aviso geral, sem produto</option>
            {produtos.map((p) => <option key={p.id} value={p.id}>{p.descricao} · {p.sku}</option>)}
          </select>
        </label>
        <label className="campo">Preço de oferta (R$)<input name="precoOferta" inputMode="decimal" placeholder="Ex.: 36,90" /></label>
        <label className="campo">Vale por (dias)<input name="dias" type="number" min={1} max={90} defaultValue={7} required /></label>
        <label className="campo" style={{ gridColumn: "1 / -1" }}>Detalhes (opcional)<textarea name="descricao" maxLength={600} rows={2} placeholder="Condição, quantidade mínima, até acabar o estoque…" /></label>
      </div>
      <div className="muted" style={{ fontSize: 13 }}>
        Só clientes com cadastro aprovado recebem. Com produto e preço, o preço de oferta já vale no carrinho até o fim da validade.
      </div>
      {erro && <div role="alert" className="erro">{erro}</div>}
      {ok && <div role="status" className="sucesso" style={{ fontSize: 14 }}>{ok}</div>}
      <button type="submit" disabled={ocupado} className="btn btn-verde" style={{ alignSelf: "start" }}>
        {ocupado ? "Publicando…" : "Publicar e avisar clientes"}
      </button>
    </form>
  );
}
