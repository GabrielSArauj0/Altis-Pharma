"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enviar } from "@/lib/rotulos";

interface Categoria { id: string; nome: string }

export function NovoProduto({ categorias }: { categorias: Categoria[] }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [imagemUrl, setImagemUrl] = useState("");
  const [imagemUpload, setImagemUpload] = useState<string | null>(null);

  return <form
    style={{ display: "flex", flexDirection: "column", gap: 14 }}
    onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      setErro(null);
      setOk(null);
      setOcupado(true);
      try {
        const dados = Object.fromEntries(new FormData(form));
        delete dados.imagem;
        const r = await enviar<{ sku: string; tabelasAtualizadas: number; clientesComAcesso: number }>("/api/admin/produtos", { ...dados, imagemUrl: imagemUpload ?? imagemUrl });
        setOk(`Produto adicionado com SKU ${r.sku}. Preço aplicado a ${r.tabelasAtualizadas} tabela(s); visível para ${r.clientesComAcesso} cliente(s) aprovado(s) com acesso. O catálogo mostra o estoque disponível quando houver lote cadastrado.`);
        form.reset();
        setImagemUrl("");
        setImagemUpload(null);
        router.refresh();
      } catch (e) {
        setErro((e as Error).message);
      } finally {
        setOcupado(false);
      }
    }}
  >
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
      <label className="campo">Categoria
        <select name="categoriaId" required defaultValue="" style={{ padding: 12, border: "1px solid #c9d2e0", borderRadius: 10, background: "#fff", color: "var(--navy)" }}>
          <option value="" disabled>Selecione</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </label>
      <label className="campo" style={{ gridColumn: "1 / -1" }}>Nome do produto<input name="descricao" required minLength={3} maxLength={200} placeholder="Ex.: Protetor solar FPS 50" /></label>
      <label className="campo" style={{ gridColumn: "1 / -1" }}>Apresentação<input name="apresentacao" maxLength={200} placeholder="Ex.: Frasco 120 ml" /></label>
      <label className="campo">Preço padrão (R$)<input name="preco" required inputMode="decimal" pattern="[0-9]+([,.][0-9]{1,2})?" placeholder="Ex.: 36,90" /></label>
      <label className="campo">Imagem por URL (opcional)<input name="imagemUrl" type="url" value={imagemUrl} onChange={(e) => { setImagemUrl(e.target.value); setImagemUpload(null); }} placeholder="https://…" /></label>
      <label className="campo">Ou envie uma imagem<input name="imagem" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => {
        const arquivo = e.target.files?.[0];
        if (!arquivo) { setImagemUpload(null); return; }
        if (arquivo.size > 2 * 1024 * 1024) { setErro("A imagem deve ter no máximo 2 MB."); e.target.value = ""; return; }
        setErro(null); setImagemUrl("");
        const leitor = new FileReader();
        leitor.onload = () => setImagemUpload(typeof leitor.result === "string" ? leitor.result : null);
        leitor.onerror = () => setErro("Não foi possível ler a imagem.");
        leitor.readAsDataURL(arquivo);
      }} /></label>
    </div>
    <p className="muted" style={{ margin: 0, fontSize: 13 }}>O SKU é gerado automaticamente e verificado como exclusivo. A imagem enviada (até 2 MB) ou a URL HTTPS aparece no catálogo dos clientes. O produto será liberado para venda e o preço padrão será aplicado às tabelas vigentes.</p>
    {erro && <div role="alert" className="erro">{erro}</div>}
    {ok && <div role="status" className="sucesso" style={{ fontSize: 14 }}>{ok}</div>}
    <button type="submit" className="btn btn-verde" disabled={ocupado || categorias.length === 0} style={{ alignSelf: "start" }}>
      {ocupado ? "Adicionando…" : "Adicionar produto ao catálogo"}
    </button>
    {categorias.length === 0 && <div className="muted" style={{ fontSize: 13 }}>Cadastre uma categoria antes de adicionar produtos.</div>}
  </form>;
}
