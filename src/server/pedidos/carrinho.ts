import type { PoolClient } from "pg";
import { comContexto, type ContextoRequisicao } from "../db/pool";
import { exigirPodeComprar } from "../auth/permissoes";
import { precosVigentes, DIAS_MINIMOS_VALIDADE } from "../catalogo/catalogo";
import { linkDoPedidoNaTransacao } from "./whatsapp";
import { EntradaInvalidaError, soDigitos } from "../util";
import {
  confirmarNaTransacao,
  buscarRespostaIdempotente,
  salvarRespostaIdempotente,
  type ResultadoConfirmacao,
} from "./confirmar";

export interface ItemCarrinho {
  produtoId: string;
  quantidade: number;
}

export class SemCdCompletoError extends Error {
  readonly status = 409;
  constructor(readonly faltas: { produtoId: string; disponivelMelhorCd: number }[]) {
    super("Nenhum CD tem todos os itens nessa quantidade");
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validarItens(itens: unknown): ItemCarrinho[] {
  if (!Array.isArray(itens) || itens.length === 0 || itens.length > 50) throw new EntradaInvalidaError("Carrinho vazio ou grande demais");
  const vistos = new Set<string>();
  return itens.map((i) => {
    const produtoId = String((i as ItemCarrinho)?.produtoId ?? "");
    const quantidade = Number((i as ItemCarrinho)?.quantidade);
    if (!UUID.test(produtoId) || vistos.has(produtoId)) throw new EntradaInvalidaError("Produto inválido ou repetido");
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 100_000) throw new EntradaInvalidaError("Quantidade inválida");
    vistos.add(produtoId);
    return { produtoId, quantidade };
  });
}

export function validarCep(cep: unknown): string {
  const c = soDigitos(String(cep ?? ""));
  if (c.length !== 8) throw new EntradaInvalidaError("CEP inválido");
  return c;
}

export interface EnderecoEntregaPedido {
  cep: string;
  logradouro: string;
  numero: string;
  complemento?: string;
  cidade: string;
  uf: string;
}

function validarEnderecoEntrega(valor: unknown): EnderecoEntregaPedido {
  if (!valor || typeof valor !== "object") throw new EntradaInvalidaError("Informe o endereço completo de entrega");
  const e = valor as Record<string, unknown>;
  const logradouro = String(e.logradouro ?? "").trim();
  const numero = String(e.numero ?? "").trim();
  const complemento = String(e.complemento ?? "").trim();
  const cidade = String(e.cidade ?? "").trim();
  const uf = String(e.uf ?? "").trim().toUpperCase();
  if (!logradouro || logradouro.length > 200) throw new EntradaInvalidaError("Informe o logradouro");
  if (!numero || numero.length > 30) throw new EntradaInvalidaError("Informe o número");
  if (complemento.length > 100) throw new EntradaInvalidaError("Complemento muito longo");
  if (!cidade || cidade.length > 100) throw new EntradaInvalidaError("Informe a cidade");
  if (!/^[A-Z]{2}$/.test(uf)) throw new EntradaInvalidaError("Informe a UF com duas letras");
  return { cep: validarCep(e.cep), logradouro, numero, complemento, cidade, uf };
}

/**
 * Regra de alocação do MVP (seção 4 da especificação): o pedido sai de um único CD,
 * o primeiro (por código) que tem saldo vendável para TODOS os itens.
 * Atendimento por região e divisão entre CDs entram na versão 1.1.
 */
export async function escolherCd(db: PoolClient, itens: ItemCarrinho[]): Promise<{ id: string; codigo: string; nome: string; cep: string }> {
  const { rows } = await db.query<{ cd_id: string; codigo: string; nome: string; cep: string; produto_id: string; disponivel: string }>(
    `SELECT cd.id AS cd_id, cd.codigo, cd.nome, cd.cep, l.produto_id,
            sum(s.fisico - s.reservado - s.bloqueado - s.avariado) AS disponivel
       FROM centro_distribuicao cd
       JOIN saldo s ON s.cd_id = cd.id
       JOIN lote l ON l.id = s.lote_id
       JOIN produto p ON p.id = l.produto_id
      WHERE cd.ativo AND p.liberado_venda AND l.status = 'liberado'
        AND l.validade >= current_date + $2::int
        AND l.produto_id = ANY($1)
      GROUP BY cd.id, l.produto_id
      ORDER BY cd.codigo`,
    [itens.map((i) => i.produtoId), DIAS_MINIMOS_VALIDADE],
  );
  const porCd = new Map<string, { cd: { id: string; codigo: string; nome: string; cep: string }; disp: Map<string, number> }>();
  for (const r of rows) {
    const e = porCd.get(r.cd_id) ?? { cd: { id: r.cd_id, codigo: r.codigo, nome: r.nome, cep: r.cep }, disp: new Map() };
    e.disp.set(r.produto_id, Number(r.disponivel));
    porCd.set(r.cd_id, e);
  }
  const candidatos = [...porCd.values()].sort((a, b) => a.cd.codigo.localeCompare(b.cd.codigo));
  const completo = candidatos.find((c) => itens.every((i) => (c.disp.get(i.produtoId) ?? 0) >= i.quantidade));
  if (completo) return completo.cd;
  throw new SemCdCompletoError(
    itens.map((i) => ({
      produtoId: i.produtoId,
      disponivelMelhorCd: Math.max(0, ...candidatos.map((c) => c.disp.get(i.produtoId) ?? 0)),
    })),
  );
}

export interface ResultadoCarrinho extends ResultadoConfirmacao {
  totalCentavos: number;
  cd: string;
  /** Link para consultar o frete pelo WhatsApp (null se o número não estiver configurado). */
  whatsappUrl: string | null;
}

/**
 * Transforma o carrinho em pedido confirmado numa única transação:
 * preço da tabela da empresa (nunca o enviado pelo navegador), escolha do CD e
 * reserva de estoque. O frete é combinado manualmente pelo WhatsApp.
 */
export async function criarPedidoDoCarrinho(
  ctx: ContextoRequisicao,
  entrada: { itens: unknown; cep?: unknown; endereco?: unknown },
  chave: string,
): Promise<ResultadoCarrinho> {
  exigirPodeComprar(ctx);
  const itens = validarItens(entrada.itens);
  const endereco = entrada.endereco === undefined ? null : validarEnderecoEntrega(entrada.endereco);
  const cep = endereco?.cep ?? (entrada.cep ? validarCep(entrada.cep) : null);

  return comContexto(ctx, async (db) => {
    const repetida = await buscarRespostaIdempotente<ResultadoCarrinho>(db, ctx.empresaId, "pedido.criar", chave);
    if (repetida) return repetida;

    const precos = await precosVigentes(db, ctx.empresaId, itens.map((i) => i.produtoId));
    for (const i of itens) {
      if (!precos.has(i.produtoId)) throw new EntradaInvalidaError("Produto indisponível para sua empresa");
    }
    const cd = await escolherCd(db, itens);
    const subtotal = itens.reduce((acc, i) => acc + precos.get(i.produtoId)! * i.quantidade, 0);
    const enderecoId = endereco ? (await db.query<{ id: string }>(
      `INSERT INTO endereco (empresa_id, tipo, cep, logradouro, numero, complemento, cidade, uf)
       VALUES ($1, 'entrega', $2, $3, $4, $5, $6, $7) RETURNING id`,
      [ctx.empresaId, endereco.cep, endereco.logradouro, endereco.numero, endereco.complemento || null, endereco.cidade, endereco.uf],
    )).rows[0]!.id : null;
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO pedido (empresa_id, usuario_id, cd_id, endereco_entrega_id, subtotal_centavos, frete_centavos, cep_entrega)
       VALUES ($1,$2,$3,$4,$5,0,$6) RETURNING id`,
      [ctx.empresaId, ctx.usuarioId, cd.id, enderecoId, subtotal, cep],
    );
    const pedidoId = rows[0]!.id;
    for (const i of itens) {
      await db.query(
        `INSERT INTO pedido_item (pedido_id, empresa_id, produto_id, quantidade, preco_unitario_centavos) VALUES ($1,$2,$3,$4,$5)`,
        [pedidoId, ctx.empresaId, i.produtoId, i.quantidade, precos.get(i.produtoId)],
      );
    }
    const confirmado = await confirmarNaTransacao(db, ctx, pedidoId);
    const resposta: ResultadoCarrinho = {
      ...confirmado,
      totalCentavos: subtotal,
      cd: cd.nome,
      whatsappUrl: await linkDoPedidoNaTransacao(db, pedidoId, ctx.empresaId),
    };
    await salvarRespostaIdempotente(db, ctx.empresaId, "pedido.criar", chave, resposta);
    return resposta;
  });
}

export interface PedidoResumo {
  id: string;
  numero: number;
  criadoEm: string;
  status: string;
  totalCentavos: number;
  itens: number;
  cd: string | null;
}

export async function listarPedidosDoCliente(ctx: ContextoRequisicao): Promise<PedidoResumo[]> {
  if (ctx.tipo !== "cliente") return [];
  return comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ id: string; numero: string; criado_em: Date; status: string; total: string; itens: string; cd: string | null }>(
      `SELECT p.id, p.numero, p.criado_em, p.status::text,
              p.subtotal_centavos + p.frete_centavos - p.desconto_centavos AS total,
              (SELECT count(*) FROM pedido_item pi WHERE pi.pedido_id = p.id) AS itens,
              cd.nome AS cd
         FROM pedido p LEFT JOIN centro_distribuicao cd ON cd.id = p.cd_id
        WHERE p.empresa_id = $1 AND p.status <> 'rascunho'
        ORDER BY p.criado_em DESC`,
      [ctx.empresaId],
    );
    return rows.map((r) => ({
      id: r.id, numero: Number(r.numero), criadoEm: r.criado_em.toISOString(), status: r.status,
      totalCentavos: Number(r.total), itens: Number(r.itens), cd: r.cd,
    }));
  });
}

export async function dadosDoCliente(ctx: ContextoRequisicao): Promise<{ razaoSocial: string; status: string; grupo: string | null; aceitaEmailPromocional: boolean } | null> {
  if (ctx.tipo !== "cliente") return null;
  return comContexto(ctx, async (db) => {
    const { rows } = await db.query<{ razao_social: string; status: string; grupo: string | null; aceita_email_promocional: boolean }>(
      `SELECT e.razao_social, e.status::text, g.nome AS grupo, e.aceita_email_promocional
         FROM empresa e LEFT JOIN grupo_preco g ON g.id = e.grupo_preco_id WHERE e.id = $1`,
      [ctx.empresaId],
    );
    const r = rows[0];
    return r ? { razaoSocial: r.razao_social, status: r.status, grupo: r.grupo, aceitaEmailPromocional: r.aceita_email_promocional } : null;
  });
}
