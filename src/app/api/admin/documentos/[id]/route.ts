import { obterContexto } from "@/server/auth/sessao";
import { AcessoNegadoError } from "@/server/auth/permissoes";
import { comContexto } from "@/server/db/pool";
import { EntradaInvalidaError } from "@/server/util";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto(req);
    if (ctx.tipo !== "interno" || !ctx.permissoes.has("cliente.aprovar")) throw new AcessoNegadoError();
    const { id } = await params;
    const arquivo = await comContexto(ctx, async (db) => {
      const resultado = await db.query<{ empresa_id: string; nome_contato: string | null; arquivo_nome: string | null; mime_type: string | null; conteudo: Buffer | null }>(
        `SELECT d.empresa_id, e.nome_contato, d.arquivo_nome, d.mime_type, d.conteudo
           FROM documento d JOIN empresa e ON e.id = d.empresa_id
          WHERE d.id = $1 AND e.tipo = 'cliente'`,
        [id],
      );
      const d = resultado.rows[0];
      if (!d) throw new EntradaInvalidaError("Documento não encontrado");
      if (!d.conteudo || !d.mime_type || !d.arquivo_nome) throw new EntradaInvalidaError("O arquivo deste documento não está disponível");
      await db.query(
        `INSERT INTO log_auditoria (ator_id, empresa_id, acao, entidade, entidade_id, depois)
         VALUES ($1, $2, 'cadastro.documento_visualizar', 'documento', $3, $4)`,
        [ctx.usuarioId, d.empresa_id, id, JSON.stringify({ nome: d.arquivo_nome, mime: d.mime_type })],
      );
      return d;
    });

    const nome = (arquivo.arquivo_nome ?? "documento").replace(/[\\/\r\n\u0000-\u001f]/g, "_");
    return new Response(new Uint8Array(arquivo.conteudo!), { headers: {
      "Content-Type": arquivo.mime_type!,
      "Content-Disposition": `inline; filename="documento"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    } });
  } catch (error) {
    if ((error as { status?: number }).status === 401) return Response.json({ erro: "Não autenticado" }, { status: 401 });
    if (error instanceof AcessoNegadoError) return Response.json({ erro: "Sem permissão para visualizar documentos" }, { status: 403 });
    if (error instanceof EntradaInvalidaError) return Response.json({ erro: error.message }, { status: 404 });
    return Response.json({ erro: "Não foi possível abrir o documento" }, { status: 500 });
  }
}
