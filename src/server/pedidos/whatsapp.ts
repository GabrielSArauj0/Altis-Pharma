import type { PoolClient } from "pg";
import { comContexto, type ContextoRequisicao } from "../db/pool";
import { AcessoNegadoError } from "../auth/permissoes";
import { soDigitos } from "../util";

/**
 * Consulta manual de frete pelo WhatsApp da Altis.
 *
 * Como funciona hoje (sem custo, sem cadastro na Meta): o portal monta a
 * mensagem e abre um link wa.me já preenchido. O cliente toca em "enviar" para
 * iniciar a conversa; o cliente e a Altis combinam o valor e o prazo do frete.
 *
 * PONTO DE INTEGRAÇÃO: este módulo centraliza a montagem da mensagem e do link.
 * Um chatbot futuro poderá substituir o destino sem alterar os componentes do portal.
 */

/** Número da Altis em formato internacional só com dígitos, ex.: 5585998279694. */
export function numeroWhatsAppAltis(): string | null {
  const n = soDigitos(process.env.ALTIS_WHATSAPP ?? "");
  return n.length >= 12 && n.length <= 13 ? n : null;
}

const cepFmt = (c: string) => c.replace(/^(\d{5})(\d{3})$/, "$1-$2");
const cnpjFmt = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const cpfFmt = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

export interface DadosMensagem {
  numero: number;
  razaoSocial: string;
  cnpj: string;
  comprador: string;
  cpf?: string;
  itens: { descricao: string; sku: string; quantidade: number }[];
  cep: string | null;
  endereco?: string | null;
}

export function montarMensagemConsultaFrete(d: DadosMensagem): string {
  const linhas = [
    `Olá! Gostaria de consultar o frete com a Altis Pharma.`,
    `Pedido: #${d.numero}`,
    ``,
    `*Cliente:* ${d.razaoSocial}`,
    ...(d.cnpj ? [`*CNPJ:* ${cnpjFmt(d.cnpj)}`] : d.cpf ? [`*CPF:* ${cpfFmt(d.cpf)}`] : []),
    `*Comprador:* ${d.comprador}`,
    ``,
    `*Produtos para cotação*`,
    ...d.itens.map((i) => `• ${i.quantidade} × ${i.descricao} (SKU ${i.sku})`),
    ``,
    ...(d.endereco ? [`*Endereço de entrega:* ${d.endereco}`] : d.cep ? [`CEP para consulta: ${cepFmt(d.cep)}`] : []),
  ];
  return linhas.join("\n");
}

export function linkWhatsApp(numero: string, texto: string): string {
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

async function carregarDados(db: PoolClient, pedidoId: string, empresaId?: string): Promise<DadosMensagem | null> {
  const { rows } = await db.query<{
    numero: string; razao_social: string; cnpj: string | null; cpf: string | null; email: string; cep_entrega: string | null;
    logradouro: string | null; endereco_numero: string | null; complemento: string | null; cidade: string | null; uf: string | null;
  }>(
    `SELECT p.numero, e.razao_social, e.cnpj, e.cpf, u.email, p.cep_entrega,
            en.logradouro, en.numero AS endereco_numero, en.complemento, en.cidade, en.uf
       FROM pedido p
       JOIN empresa e ON e.id = p.empresa_id
       JOIN usuario u ON u.id = p.usuario_id
       LEFT JOIN endereco en ON en.id = p.endereco_entrega_id AND en.empresa_id = p.empresa_id
      WHERE p.id = $1 AND ($2::uuid IS NULL OR p.empresa_id = $2)`,
    [pedidoId, empresaId ?? null],
  );
  const p = rows[0];
  if (!p) return null;
  const itens = await db.query<{ descricao: string; sku: string; quantidade: number }>(
    `SELECT pr.descricao, pr.sku, pi.quantidade
       FROM pedido_item pi JOIN produto pr ON pr.id = pi.produto_id
      WHERE pi.pedido_id = $1 ORDER BY pr.descricao`,
    [pedidoId],
  );
  return {
    numero: Number(p.numero), razaoSocial: p.razao_social, cnpj: p.cnpj ?? "", cpf: p.cpf ?? undefined, comprador: p.email,
    itens: itens.rows.map((i) => ({ descricao: i.descricao, sku: i.sku, quantidade: i.quantidade })),
    cep: p.cep_entrega,
    endereco: p.logradouro ? [p.logradouro, p.endereco_numero, p.complemento, p.cidade, p.uf, p.cep_entrega ? cepFmt(p.cep_entrega) : null].filter(Boolean).join(", ") : null,
  };
}

/** Link do WhatsApp para um pedido, dentro de uma transação já aberta (usado logo após criar o pedido). */
export async function linkDoPedidoNaTransacao(db: PoolClient, pedidoId: string, empresaId: string): Promise<string | null> {
  const numero = numeroWhatsAppAltis();
  if (!numero) return null;
  const dados = await carregarDados(db, pedidoId, empresaId);
  return dados ? linkWhatsApp(numero, montarMensagemConsultaFrete(dados)) : null;
}

/** Link para reenviar um pedido existente (botão na lista de pedidos). Só o dono do pedido. */
export async function linkDoPedido(ctx: ContextoRequisicao, pedidoId: string): Promise<string | null> {
  if (ctx.tipo !== "cliente") throw new AcessoNegadoError();
  return comContexto(ctx, async (db) => {
    const numero = numeroWhatsAppAltis();
    const dados = await carregarDados(db, pedidoId, ctx.empresaId);
    if (!dados) throw new AcessoNegadoError("Pedido não encontrado");
    return numero ? linkWhatsApp(numero, montarMensagemConsultaFrete(dados)) : null;
  });
}
