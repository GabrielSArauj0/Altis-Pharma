import type { PoolClient } from "pg";
import { comContexto, type ContextoRequisicao } from "../db/pool";
import { AcessoNegadoError } from "../auth/permissoes";
import { soDigitos } from "../util";

/**
 * Envio do pedido para o WhatsApp da Altis.
 *
 * Como funciona hoje (sem custo, sem cadastro na Meta): o portal monta a
 * mensagem e abre um link wa.me já preenchido. O cliente toca em "enviar" e a
 * conversa começa no WhatsApp da Altis, que responde com a chave Pix.
 * O pedido já está gravado e com estoque reservado ANTES do envio: se o cliente
 * não enviar, ele aparece do mesmo jeito no painel.
 *
 * PONTO DE INTEGRAÇÃO (opcional): para a Altis receber o pedido automaticamente,
 * sem depender do toque do cliente, usar a WhatsApp Business Cloud API
 * (exige conta Business verificada, modelo de mensagem aprovado e tem custo por conversa).
 */

/** Número da Altis em formato internacional só com dígitos, ex.: 5585998279694. */
export function numeroWhatsAppAltis(): string | null {
  const n = soDigitos(process.env.ALTIS_WHATSAPP ?? "");
  return n.length >= 12 && n.length <= 13 ? n : null;
}

const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const cepFmt = (c: string) => c.replace(/^(\d{5})(\d{3})$/, "$1-$2");
const cnpjFmt = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

export interface DadosMensagem {
  numero: number;
  razaoSocial: string;
  cnpj: string;
  comprador: string;
  itens: { descricao: string; sku: string; quantidade: number; precoUnitarioCentavos: number }[];
  subtotalCentavos: number;
  freteCentavos: number;
  servicoFrete: string | null;
  prazoDias: number | null;
  cep: string | null;
  cd: string | null;
  aguardandoAprovacao: boolean;
}

export function montarMensagemPedido(d: DadosMensagem): string {
  const linhas = [
    `*Novo pedido #${d.numero} — Altis Pharma*`,
    ``,
    `*Cliente:* ${d.razaoSocial}`,
    `*CNPJ:* ${cnpjFmt(d.cnpj)}`,
    `*Comprador:* ${d.comprador}`,
    ``,
    `*Itens*`,
    ...d.itens.map((i) => `• ${i.quantidade} × ${i.descricao} (SKU ${i.sku}) — ${reais(i.quantidade * i.precoUnitarioCentavos)}`),
    ``,
    `Subtotal: ${reais(d.subtotalCentavos)}`,
    `Frete: ${reais(d.freteCentavos)}${d.servicoFrete ? ` (${d.servicoFrete}${d.prazoDias ? `, ${d.prazoDias} ${d.prazoDias === 1 ? "dia útil" : "dias úteis"}` : ""})` : ""}`,
    `*Total: ${reais(d.subtotalCentavos + d.freteCentavos)}*`,
    ``,
    `Entrega: CEP ${d.cep ? cepFmt(d.cep) : "—"}${d.cd ? ` · sai do ${d.cd}` : ""}`,
    ``,
    d.aguardandoAprovacao
      ? `Pedido acima do limite: aguardo a aprovação e a chave Pix.`
      : `Aguardo a chave Pix para pagamento. O estoque fica reservado por 3 dias úteis.`,
  ];
  return linhas.join("\n");
}

export function linkWhatsApp(numero: string, texto: string): string {
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

async function carregarDados(db: PoolClient, pedidoId: string, empresaId?: string): Promise<DadosMensagem | null> {
  const { rows } = await db.query<{
    numero: string; razao_social: string; cnpj: string; email: string; subtotal_centavos: string; frete_centavos: string;
    servico_frete: string | null; prazo_frete_dias: number | null; cep_entrega: string | null; cd: string | null; status: string;
  }>(
    `SELECT p.numero, e.razao_social, e.cnpj, u.email, p.subtotal_centavos, p.frete_centavos, p.servico_frete,
            p.prazo_frete_dias, p.cep_entrega, cd.nome AS cd, p.status::text
       FROM pedido p
       JOIN empresa e ON e.id = p.empresa_id
       JOIN usuario u ON u.id = p.usuario_id
       LEFT JOIN centro_distribuicao cd ON cd.id = p.cd_id
      WHERE p.id = $1 AND ($2::uuid IS NULL OR p.empresa_id = $2)`,
    [pedidoId, empresaId ?? null],
  );
  const p = rows[0];
  if (!p) return null;
  const itens = await db.query<{ descricao: string; sku: string; quantidade: number; preco_unitario_centavos: string }>(
    `SELECT pr.descricao, pr.sku, pi.quantidade, pi.preco_unitario_centavos
       FROM pedido_item pi JOIN produto pr ON pr.id = pi.produto_id
      WHERE pi.pedido_id = $1 ORDER BY pr.descricao`,
    [pedidoId],
  );
  return {
    numero: Number(p.numero), razaoSocial: p.razao_social, cnpj: p.cnpj, comprador: p.email,
    itens: itens.rows.map((i) => ({ descricao: i.descricao, sku: i.sku, quantidade: i.quantidade, precoUnitarioCentavos: Number(i.preco_unitario_centavos) })),
    subtotalCentavos: Number(p.subtotal_centavos), freteCentavos: Number(p.frete_centavos),
    servicoFrete: p.servico_frete, prazoDias: p.prazo_frete_dias, cep: p.cep_entrega, cd: p.cd,
    aguardandoAprovacao: p.status === "aguardando_aprovacao",
  };
}

/** Link do WhatsApp para um pedido, dentro de uma transação já aberta (usado logo após criar o pedido). */
export async function linkDoPedidoNaTransacao(db: PoolClient, pedidoId: string, empresaId: string): Promise<string | null> {
  const numero = numeroWhatsAppAltis();
  if (!numero) return null;
  const dados = await carregarDados(db, pedidoId, empresaId);
  return dados ? linkWhatsApp(numero, montarMensagemPedido(dados)) : null;
}

/** Link para reenviar um pedido existente (botão na lista de pedidos). Só o dono do pedido. */
export async function linkDoPedido(ctx: ContextoRequisicao, pedidoId: string): Promise<string | null> {
  if (ctx.tipo !== "cliente") throw new AcessoNegadoError();
  return comContexto(ctx, async (db) => {
    const numero = numeroWhatsAppAltis();
    const dados = await carregarDados(db, pedidoId, ctx.empresaId);
    if (!dados) throw new AcessoNegadoError("Pedido não encontrado");
    return numero ? linkWhatsApp(numero, montarMensagemPedido(dados)) : null;
  });
}
