"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enviar } from "@/lib/rotulos";

interface Produto { id: string; sku: string; descricao: string; imagemUrl: string | null }

function LinhaProduto({ produto }: { produto: Produto }) {
  const router = useRouter();
  const [nome, setNome] = useState(produto.descricao);
  const [url, setUrl] = useState(produto.imagemUrl ?? "");
  const [upload, setUpload] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  return <form style={{ borderTop: "1px solid #eef2f8", paddingTop: 12, display: "grid", gridTemplateColumns: "minmax(180px, 1fr) minmax(180px, 1fr) auto", gap: 10, alignItems: "end" }} onSubmit={async (e) => {
    e.preventDefault(); setErro(null); setSalvo(false); setOcupado(true);
    try {
      await enviar(`/api/admin/produtos/${produto.id}`, { descricao: nome, imagemUrl: upload ?? url }, {}, "PATCH");
      setSalvo(true); setUrl(upload ?? url); setUpload(null); router.refresh();
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }}>
    <label className="campo">Nome <span className="muted" style={{ fontWeight: 400 }}>· SKU {produto.sku}</span><input value={nome} onChange={(e) => setNome(e.target.value)} required minLength={3} maxLength={200} /></label>
    <label className="campo">URL ou arquivo local da imagem<input type="text" value={upload ? "Imagem enviada (substitui URL)" : url} disabled={!!upload} onChange={(e) => { setUrl(e.target.value); setUpload(null); }} placeholder="https://… ou /images/produtos/arquivo.webp" /><input aria-label={`Enviar imagem para ${produto.descricao}`} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => {
      const arquivo = e.target.files?.[0]; if (!arquivo) { setUpload(null); return; }
      if (arquivo.size > 2 * 1024 * 1024) { setErro("A imagem deve ter no máximo 2 MB."); e.target.value = ""; return; }
      setErro(null); const leitor = new FileReader();
      leitor.onload = () => setUpload(typeof leitor.result === "string" ? leitor.result : null);
      leitor.onerror = () => setErro("Não foi possível ler a imagem."); leitor.readAsDataURL(arquivo);
    }} /></label>
    <button type="submit" className="btn btn-verde" disabled={ocupado}>{ocupado ? "Salvando…" : "Salvar"}</button>
    {(erro || salvo) && <div role={erro ? "alert" : "status"} className={erro ? "erro" : "sucesso"} style={{ gridColumn: "1 / -1" }}>{erro ?? "Produto atualizado."}</div>}
  </form>;
}

export function EditarProdutos({ produtos }: { produtos: Produto[] }) {
  if (produtos.length === 0) return <p className="muted" style={{ margin: 0 }}>Nenhum produto cadastrado.</p>;
  return <div>{produtos.map((p) => <LinhaProduto key={p.id} produto={p} />)}</div>;
}
