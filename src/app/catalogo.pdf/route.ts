import { obterContextoOpcional } from "@/server/auth/sessao";
import { listarVitrinePublica, listarCatalogoCliente } from "@/server/catalogo/catalogo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function textoAscii(valor: string) {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7E]/g, " ").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function gerarPdf(linhas: string[]) {
  const porPagina: string[][] = [];
  for (let i = 0; i < linhas.length; i += 47) porPagina.push(linhas.slice(i, i + 47));
  if (!porPagina.length) porPagina.push(["Nenhum produto publicado no momento."]);

  const objetos: string[] = [];
  const fonteId = 3 + porPagina.length * 2;
  const paginas = porPagina.map((_, i) => 3 + i * 2);
  objetos[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objetos[2] = `<< /Type /Pages /Kids [${paginas.map((id) => `${id} 0 R`).join(" ")}] /Count ${paginas.length} >>`;
  porPagina.forEach((pagina, i) => {
    const paginaId = 3 + i * 2;
    const conteudoId = paginaId + 1;
    const texto = `BT /F1 10 Tf 48 790 Td ${pagina.map((linha, indice) => `${indice ? "0 -15 Td " : ""}(${textoAscii(linha)}) Tj`).join(" ")} ET`;
    objetos[paginaId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 ${fonteId} 0 R >> >> /Contents ${conteudoId} 0 R >>`;
    objetos[conteudoId] = `<< /Length ${texto.length} >>\nstream\n${texto}\nendstream`;
  });
  objetos[fonteId] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id < objetos.length; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objetos[id]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objetos.length; id++) pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, "ascii");
}

export async function GET() {
  const [catalogo, ctx] = await Promise.all([listarVitrinePublica(), obterContextoOpcional()]);
  const precos = ctx?.tipo === "cliente" ? await listarCatalogoCliente(ctx) : [];
  const precosPorId = new Map(precos.map((p) => [p.id, p]));
  const linhas = ["ALTIS PHARMA | CATALOGO DE PRODUTOS", `Atualizado em ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" })}`, ""];
  for (const produto of catalogo.produtos) {
    const comercial = precosPorId.get(produto.id);
    linhas.push(produto.descricao, `SKU ${produto.sku} | ${produto.categoria}`);
    if (produto.apresentacao) linhas.push(produto.apresentacao);
    if (comercial) linhas.push(`Preco: R$ ${(comercial.precoCentavos / 100).toFixed(2).replace(".", ",")}`);
    linhas.push("");
  }
  const pdf = gerarPdf(linhas);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="catalogo-altis-pharma.pdf"', "Cache-Control": "private, no-store" } });
}
