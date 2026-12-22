import { createHmac, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { comContexto, comSistema, type ContextoRequisicao } from "../db/pool";
import { exigirPermissaoInterna, AcessoNegadoError } from "../auth/permissoes";
import { EntradaInvalidaError } from "../util";
import { enviarEmailCampanha, configuracaoResend } from "../email/resend";

export interface ItemCampanha { produtoId: string; precoOfertaCentavos: number }
export interface EntradaCampanha {
  titulo: string;
  assunto: string;
  mensagem: string;
  agendadaEm?: string | null;
  fim: string;
  produtos: ItemCampanha[];
}

function validar(entrada: EntradaCampanha) {
  const titulo = (entrada.titulo ?? "").trim();
  const assunto = (entrada.assunto ?? "").trim();
  const mensagem = (entrada.mensagem ?? "").trim();
  if (titulo.length < 3 || titulo.length > 120) throw new EntradaInvalidaError("Título entre 3 e 120 caracteres");
  if (assunto.length < 3 || assunto.length > 180) throw new EntradaInvalidaError("Assunto entre 3 e 180 caracteres");
  if (!mensagem || mensagem.length > 5000) throw new EntradaInvalidaError("Informe a mensagem da campanha (até 5.000 caracteres)");
  if (!Array.isArray(entrada.produtos) || entrada.produtos.length < 1 || entrada.produtos.length > 30) throw new EntradaInvalidaError("Selecione de 1 a 30 produtos");
  const ids = entrada.produtos.map((p) => p.produtoId);
  if (new Set(ids).size !== ids.length || ids.some((id) => !id)) throw new EntradaInvalidaError("Cada produto deve aparecer uma única vez");
  const agora = Date.now();
  const agendadaEm = entrada.agendadaEm ? new Date(entrada.agendadaEm) : new Date();
  const fim = new Date(entrada.fim);
  if (!Number.isFinite(agendadaEm.getTime()) || agendadaEm.getTime() < agora - 60_000) throw new EntradaInvalidaError("A data de envio não pode estar no passado");
  if (!Number.isFinite(fim.getTime()) || fim <= agendadaEm) throw new EntradaInvalidaError("O fim da oferta deve ser posterior ao envio");
  if (entrada.produtos.some((p) => !Number.isSafeInteger(p.precoOfertaCentavos) || p.precoOfertaCentavos < 1)) throw new EntradaInvalidaError("Informe preço promocional válido para cada produto");
  return { titulo, assunto, mensagem, agendadaEm, fim };
}

async function validarProdutos(db: PoolClient, produtos: ItemCampanha[]) {
  const r = await db.query<{ id: string; sku: string; descricao: string; imagem_url: string | null; preco_minimo: string | null }>(
    `SELECT p.id, p.sku, p.descricao, p.imagem_url,
            min(ip.preco_centavos) FILTER (WHERE t.vigencia_inicio <= current_date AND (t.vigencia_fim IS NULL OR t.vigencia_fim >= current_date)) AS preco_minimo
       FROM produto p
       LEFT JOIN item_preco ip ON ip.produto_id = p.id
       LEFT JOIN tabela_preco t ON t.id = ip.tabela_preco_id
      WHERE p.id = ANY($1::uuid[]) AND p.ativo AND p.liberado_venda
      GROUP BY p.id`, [produtos.map((p) => p.produtoId)],
  );
  if (r.rows.length !== produtos.length) throw new EntradaInvalidaError("Há produto inexistente ou bloqueado na campanha");
  const porId = new Map(r.rows.map((p) => [p.id, p]));
  for (const item of produtos) {
    const p = porId.get(item.produtoId)!;
    if (!p.preco_minimo) throw new EntradaInvalidaError(`${p.descricao} não tem preço vigente`);
    if (item.precoOfertaCentavos >= Number(p.preco_minimo)) throw new EntradaInvalidaError(`O preço promocional de ${p.descricao} precisa ser menor que o menor preço vigente (${p.sku})`);
  }
}

async function inserirOfertas(db: PoolClient, campanhaId: string, entrada: Omit<EntradaCampanha, "agendadaEm" | "fim"> & { agendadaEm: Date; fim: Date }, usuarioId: string) {
  for (const item of entrada.produtos) {
    await db.query(
      `INSERT INTO oferta (titulo, descricao, produto_id, preco_oferta_centavos, inicio, fim, criada_por, campanha_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [entrada.titulo, entrada.mensagem.slice(0, 600), item.produtoId, item.precoOfertaCentavos, entrada.agendadaEm || new Date().toISOString(), entrada.fim, usuarioId, campanhaId],
    );
  }
}

async function elegiveis(db: PoolClient): Promise<number> {
  const r = await db.query<{ n: string }>(
    `SELECT count(DISTINCT lower(u.email)) AS n
       FROM empresa e JOIN vinculo_usuario_empresa v ON v.empresa_id = e.id AND v.ativo
       JOIN usuario u ON u.id = v.usuario_id AND u.ativo
      WHERE e.tipo = 'cliente' AND e.status = 'aprovado' AND e.aceita_email_promocional`,
  );
  return Number(r.rows[0]?.n ?? 0);
}

export async function contarClientesElegiveis(ctx: ContextoRequisicao): Promise<number> {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  return comContexto(ctx, elegiveis);
}

export async function criarCampanhaEmail(ctx: ContextoRequisicao, entrada: EntradaCampanha) {
  exigirPermissaoInterna(ctx, "oferta.publicar");
  const validada = validar(entrada);
  const completa = { ...entrada, ...validada };
  return comContexto(ctx, async (db) => {
    await validarProdutos(db, entrada.produtos);
    const criada = await db.query<{ id: string }>(
      `INSERT INTO campanha_email (titulo, assunto, mensagem, agendada_em, criada_por)
       VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [validada.titulo, validada.assunto, validada.mensagem, validada.agendadaEm, ctx.usuarioId],
    );
    const campanhaId = criada.rows[0]!.id;
    await inserirOfertas(db, campanhaId, completa, ctx.usuarioId);
    await db.query(
      `INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id, depois)
       VALUES ($1,'campanha.criar','campanha_email',$2,$3)`,
      [ctx.usuarioId, campanhaId, JSON.stringify({ titulo: validada.titulo, assunto: validada.assunto, agendada_em: validada.agendadaEm, produtos: entrada.produtos.length })],
    );
    return { campanhaId, destinatariosElegiveis: await elegiveis(db) };
  });
}

export async function editarCampanhaEmail(ctx: ContextoRequisicao, campanhaId: string, entrada: EntradaCampanha) {
  exigirPermissaoInterna(ctx, "oferta.publicar");
  const validada = validar(entrada);
  const completa = { ...entrada, ...validada };
  await comContexto(ctx, async (db) => {
    const atual = await db.query<{ status: string }>(`SELECT status FROM campanha_email WHERE id = $1 FOR UPDATE`, [campanhaId]);
    if (!atual.rows[0] || atual.rows[0].status !== "agendada") throw new EntradaInvalidaError("Só campanhas agendadas podem ser editadas");
    await validarProdutos(db, entrada.produtos);
    await db.query(`UPDATE campanha_email SET titulo=$2, assunto=$3, mensagem=$4, agendada_em=$5 WHERE id=$1`,
      [campanhaId, validada.titulo, validada.assunto, validada.mensagem, validada.agendadaEm]);
    await db.query(`UPDATE oferta SET ativa=false WHERE campanha_id = $1 AND ativa`, [campanhaId]);
    await inserirOfertas(db, campanhaId, completa, ctx.usuarioId);
    await db.query(`INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id) VALUES ($1,'campanha.editar','campanha_email',$2)`, [ctx.usuarioId, campanhaId]);
  });
}

export async function cancelarCampanhaEmail(ctx: ContextoRequisicao, campanhaId: string) {
  exigirPermissaoInterna(ctx, "oferta.publicar");
  await comContexto(ctx, async (db) => {
    const r = await db.query(
      `UPDATE campanha_email SET status='cancelada', cancelada_em=now()
        WHERE id=$1 AND status='agendada'`, [campanhaId],
    );
    if (!r.rowCount) throw new EntradaInvalidaError("Só campanhas agendadas podem ser canceladas");
    await db.query(`UPDATE oferta SET ativa=false WHERE campanha_id=$1 AND ativa`, [campanhaId]);
    await db.query(`INSERT INTO log_auditoria (ator_id, acao, entidade, entidade_id) VALUES ($1,'campanha.cancelar','campanha_email',$2)`, [ctx.usuarioId, campanhaId]);
  });
}

export interface CampanhaAdmin {
  id: string; titulo: string; assunto: string; mensagem: string; agendadaEm: string; fim: string; status: string;
  criadaEm: string; itens: { produtoId: string; sku: string; produto: string; precoOfertaCentavos: number }[];
  pendentes: number; aceitos: number; entregues: number; falhas: number; elegiveis: number;
}

export async function listarCampanhasAdmin(ctx: ContextoRequisicao): Promise<CampanhaAdmin[]> {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  return comContexto(ctx, async (db) => {
    const { rows } = await db.query<{
      id: string; titulo: string; assunto: string; mensagem: string; agendada_em: Date; fim: Date | null; status: string; criada_em: Date;
      itens: { produtoId: string; sku: string; produto: string; precoOfertaCentavos: number }[] | null;
      pendentes: string; aceitos: string; entregues: string; falhas: string; elegiveis: string;
    }>(
      `SELECT c.id, c.titulo, c.assunto, c.mensagem, c.agendada_em, max(o.fim) AS fim, c.status, c.criada_em,
              json_agg(DISTINCT jsonb_build_object('produtoId',p.id,'sku',p.sku,'produto',p.descricao,'precoOfertaCentavos',o.preco_oferta_centavos)) FILTER (WHERE p.id IS NOT NULL) AS itens,
              count(DISTINCT d.id) FILTER (WHERE d.status IN ('pendente','enviando')) AS pendentes,
              count(DISTINCT d.id) FILTER (WHERE d.status='aceito') AS aceitos,
              count(DISTINCT d.id) FILTER (WHERE d.status='entregue') AS entregues,
              count(DISTINCT d.id) FILTER (WHERE d.status='falhou') AS falhas,
              (SELECT count(DISTINCT lower(u.email)) FROM empresa e
                JOIN vinculo_usuario_empresa v ON v.empresa_id=e.id AND v.ativo
                JOIN usuario u ON u.id=v.usuario_id AND u.ativo
               WHERE e.tipo='cliente' AND e.status='aprovado' AND e.aceita_email_promocional) AS elegiveis
         FROM campanha_email c LEFT JOIN oferta o ON o.campanha_id=c.id
         LEFT JOIN produto p ON p.id=o.produto_id LEFT JOIN campanha_email_destinatario d ON d.campanha_id=c.id
        GROUP BY c.id ORDER BY c.criada_em DESC LIMIT 100`,
    );
    return rows.map((r) => ({
      id: r.id, titulo: r.titulo, assunto: r.assunto, mensagem: r.mensagem, agendadaEm: r.agendada_em.toISOString(), fim: r.fim?.toISOString() ?? r.agendada_em.toISOString(),
      status: r.status, criadaEm: r.criada_em.toISOString(), itens: r.itens ?? [], pendentes: Number(r.pendentes),
      aceitos: Number(r.aceitos), entregues: Number(r.entregues), falhas: Number(r.falhas), elegiveis: Number(r.elegiveis),
    }));
  });
}

export async function definirConsentimentoEmail(ctx: ContextoRequisicao, aceita: boolean): Promise<void> {
  if (ctx.tipo !== "cliente") throw new AcessoNegadoError();
  if (typeof aceita !== "boolean") throw new EntradaInvalidaError("Escolha se quer receber ofertas por e-mail");
  await comContexto(ctx, (db) => db.query(
    `UPDATE empresa SET aceita_email_promocional=$2,
       aceite_email_promocional_em=CASE WHEN $2 THEN coalesce(aceite_email_promocional_em,now()) ELSE null END
      WHERE id=$1`, [ctx.empresaId, aceita],
  ));
}

function segredoUnsubscribe() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET ausente ou curto");
  return s;
}

export function tokenDescadastro(empresaId: string) {
  return createHmac("sha256", segredoUnsubscribe()).update(`email-promocoes:${empresaId}`).digest("base64url");
}

export function validarTokenDescadastro(empresaId: string, token: string) {
  const esperado = Buffer.from(tokenDescadastro(empresaId));
  const recebido = Buffer.from(token);
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}

export async function cancelarConsentimentoPorLink(empresaId: string, token: string) {
  if (!validarTokenDescadastro(empresaId, token)) throw new EntradaInvalidaError("Link de cancelamento inválido");
  await comSistema((db) => db.query(
    `UPDATE empresa SET aceita_email_promocional=false, aceite_email_promocional_em=null WHERE id=$1 AND tipo='cliente'`, [empresaId],
  ));
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

async function corpoEmail(campanhaId: string, empresaId: string) {
  return comSistema(async (db) => {
    const c = (await db.query<{ titulo: string; mensagem: string }>(`SELECT titulo,mensagem FROM campanha_email WHERE id=$1`, [campanhaId])).rows[0];
    const items = await db.query<{ produto_id: string; descricao: string; sku: string; imagem_url: string | null; promocional: string; original: string | null }>(
      `SELECT p.id AS produto_id,p.descricao,p.sku,p.imagem_url,o.preco_oferta_centavos AS promocional,
              (SELECT ip.preco_centavos FROM item_preco ip JOIN tabela_preco t ON t.id=ip.tabela_preco_id
                JOIN empresa e ON e.id=$2
               WHERE ip.produto_id=p.id AND (t.empresa_id=e.id OR t.grupo_preco_id=e.grupo_preco_id)
                 AND t.vigencia_inicio<=current_date AND (t.vigencia_fim IS NULL OR t.vigencia_fim>=current_date)
               ORDER BY (t.empresa_id IS NOT NULL) DESC,t.vigencia_inicio DESC LIMIT 1) AS original
         FROM oferta o JOIN produto p ON p.id=o.produto_id WHERE o.campanha_id=$1 ORDER BY p.descricao`,
      [campanhaId, empresaId],
    );
    if (!c) throw new Error("Campanha não encontrada");
    return { ...c, items: items.rows };
  });
}

function urlImagem(image: string | null, productId: string, baseUrl: string) {
  if (!image) return null;
  if (/^https:\/\//i.test(image)) return image;
  return `${baseUrl}/api/publico/produtos/${productId}/imagem`;
}

async function enviarDestinatario(row: { id: number; campanha_id: string; empresa_id: string; email: string }) {
  const permitido = await comSistema(async (db) => (await db.query(`SELECT 1 FROM empresa WHERE id=$1 AND tipo='cliente' AND status='aprovado' AND aceita_email_promocional`, [row.empresa_id])).rowCount);
  if (!permitido) {
    await comSistema((db) => db.query(`UPDATE campanha_email_destinatario SET status='cancelado',erro='Consentimento removido',atualizado_em=now() WHERE id=$1`, [row.id]));
    return;
  }
  const cfg = configuracaoResend();
  const content = await corpoEmail(row.campanha_id, row.empresa_id);
  const unsub = `${cfg.baseUrl}/email/preferencias?empresa=${encodeURIComponent(row.empresa_id)}&token=${encodeURIComponent(tokenDescadastro(row.empresa_id))}`;
  const produtosHtml = content.items.map((p) => {
    const img = urlImagem(p.imagem_url, p.produto_id, cfg.baseUrl);
    const preco = (Number(p.promocional) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const original = p.original && Number(p.original) > Number(p.promocional)
      ? `<s style="color:#667085">${(Number(p.original) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</s> ` : "";
    return `<tr><td style="padding:16px 0;border-bottom:1px solid #e5e7eb">${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(p.descricao)}" width="120" style="display:block;width:120px;height:auto;border-radius:8px;margin-bottom:10px" />` : ""}<strong>${escapeHtml(p.descricao)}</strong><br/><span style="font-size:12px;color:#667085">SKU ${escapeHtml(p.sku)}</span><p style="margin:8px 0 0">${original}<strong style="color:#27723d;font-size:18px">${preco}</strong></p></td></tr>`;
  }).join("");
  const mensagemHtml = escapeHtml(content.mensagem).replace(/\n/g, "<br/>");
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f4f6f9;font-family:Arial,sans-serif;color:#16233b"><main style="max-width:600px;margin:24px auto;padding:28px;background:#fff;border-radius:12px"><p style="font-size:12px;letter-spacing:2px;color:#3150c8;font-weight:bold">ALTIS PHARMA</p><h1 style="font-size:26px">${escapeHtml(content.titulo)}</h1><p style="line-height:1.6">${mensagemHtml}</p><table role="presentation" style="width:100%;border-collapse:collapse">${produtosHtml}</table><p style="margin:24px 0"><a href="${escapeHtml(cfg.baseUrl)}/entrar" style="display:inline-block;background:#c6ff36;color:#091426;padding:13px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Ver ofertas na plataforma</a></p><hr style="border:0;border-top:1px solid #e5e7eb"/><p style="font-size:12px;color:#667085">Você recebe este e-mail porque sua empresa autorizou o envio de ofertas. <a href="${escapeHtml(unsub)}">Cancelar recebimento de ofertas</a></p></main></body></html>`;
  const texto = `${content.titulo}\n\n${content.mensagem}\n\n${content.items.map((p) => `${p.descricao} (SKU ${p.sku}): ${(Number(p.promocional) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`).join("\n")}\n\nVer ofertas: ${cfg.baseUrl}/entrar\nCancelar recebimento: ${unsub}`;
  const camp = await comSistema(async (db) => (await db.query<{ assunto: string }>(`SELECT assunto FROM campanha_email WHERE id=$1`, [row.campanha_id])).rows[0]);
  if (!camp) throw new Error("Assunto da campanha indisponível");
  const resendId = await enviarEmailCampanha({ para: row.email, assunto: camp.assunto, html, texto, chaveIdempotencia: `altis-campanha/${row.campanha_id}/${row.id}` });
  await comSistema((db) => db.query(
    `UPDATE campanha_email_destinatario SET status='aceito', resend_email_id=$2, enviado_em=now(), atualizado_em=now(), erro=null WHERE id=$1`, [row.id, resendId],
  ));
}

export async function processarCampanhasAgendadas(): Promise<{ campanhas: number; aceitos: number; falhas: number; restantes: number }> {
  configuracaoResend();
  const inicio = await comSistema(async (db) => {
    const r = await db.query<{ id: string }>(
      `WITH vencidas AS (
         SELECT id FROM campanha_email WHERE status='agendada' AND agendada_em<=now()
         ORDER BY agendada_em FOR UPDATE SKIP LOCKED LIMIT 5
       )
       UPDATE campanha_email c SET status='processando', iniciada_em=now()
        FROM vencidas v WHERE c.id=v.id RETURNING c.id`,
    );
    for (const c of r.rows) {
      await db.query(
        `INSERT INTO campanha_email_destinatario (campanha_id,empresa_id,email)
         SELECT DISTINCT ON (lower(u.email)) $1,e.id,lower(u.email)
           FROM empresa e JOIN vinculo_usuario_empresa v ON v.empresa_id=e.id AND v.ativo
           JOIN usuario u ON u.id=v.usuario_id AND u.ativo
          WHERE e.tipo='cliente' AND e.status='aprovado' AND e.aceita_email_promocional
          ORDER BY lower(u.email),e.id ON CONFLICT (campanha_id,email) DO NOTHING`, [c.id],
      );
      await db.query(
        `INSERT INTO notificacao (empresa_id,tipo,titulo,corpo,link,campanha_id)
         SELECT e.id,'oferta',c.titulo,c.mensagem,'/portal#ofertas',c.id
           FROM campanha_email c CROSS JOIN empresa e
          WHERE c.id=$1 AND e.tipo='cliente' AND e.status='aprovado'
          ON CONFLICT (empresa_id,campanha_id) WHERE campanha_id IS NOT NULL DO NOTHING`, [c.id],
      );
    }
    const ativas = await db.query<{ id: string }>(`SELECT id FROM campanha_email WHERE status='processando' ORDER BY iniciada_em LIMIT 5`);
    return { novas: r.rows.length, ids: ativas.rows.map((x) => x.id) };
  });
  let aceitos = 0;
  let falhas = 0;
  for (const campanhaId of inicio.ids) {
    const lote = await comSistema(async (db) => {
      await db.query(
        `UPDATE campanha_email_destinatario d SET status='cancelado',erro='Consentimento removido',atualizado_em=now()
          FROM empresa e WHERE d.empresa_id=e.id AND d.campanha_id=$1 AND d.status='pendente'
            AND (e.status<>'aprovado' OR NOT e.aceita_email_promocional)`, [campanhaId],
      );
      const r = await db.query<{ id: number; campanha_id: string; empresa_id: string; email: string }>(
        `WITH lote AS (
           SELECT d.id FROM campanha_email_destinatario d JOIN empresa e ON e.id=d.empresa_id
            WHERE d.campanha_id=$1 AND d.status='pendente' AND e.status='aprovado' AND e.aceita_email_promocional
            ORDER BY d.id FOR UPDATE OF d SKIP LOCKED LIMIT 50
         )
         UPDATE campanha_email_destinatario d SET status='enviando',tentativas=tentativas+1, reivindicado_em=now(),atualizado_em=now()
          FROM lote WHERE d.id=lote.id RETURNING d.id,d.campanha_id,d.empresa_id,d.email`, [campanhaId],
      );
      return r.rows;
    });
    for (const destinatario of lote) {
      try { await enviarDestinatario(destinatario); aceitos++; }
      catch (e) {
        const erro = (e as Error).message.slice(0, 1000);
        await comSistema((db) => db.query(
          `UPDATE campanha_email_destinatario SET status='falhou',erro=$2,atualizado_em=now() WHERE id=$1`, [destinatario.id, erro],
        ));
        falhas++;
      }
    }
    await comSistema(async (db) => {
      const pendentes = await db.query<{ n: string }>(`SELECT count(*) n FROM campanha_email_destinatario WHERE campanha_id=$1 AND status IN ('pendente','enviando')`, [campanhaId]);
      if (Number(pendentes.rows[0]?.n ?? 0) === 0) {
        await db.query(`UPDATE campanha_email SET status=CASE WHEN EXISTS (SELECT 1 FROM campanha_email_destinatario WHERE campanha_id=$1 AND status IN ('aceito','entregue')) THEN 'enviada' ELSE 'falhou' END, concluida_em=now() WHERE id=$1 AND status='processando'`, [campanhaId]);
      }
    });
  }
  const restantes = await comSistema(async (db) => Number((await db.query<{ n: string }>(`SELECT count(*) n FROM campanha_email WHERE status='processando'`)).rows[0]?.n ?? 0));
  return { campanhas: inicio.novas, aceitos, falhas, restantes };
}

export async function receberEventoResend(eventoId: string, tipo: string, emailId: string, dados: unknown) {
  return comSistema(async (db) => {
    const destinatario = await db.query<{ id: number }>(`SELECT id FROM campanha_email_destinatario WHERE resend_email_id=$1`, [emailId]);
    await db.query(
      `INSERT INTO campanha_email_evento (resend_event_id,destinatario_id,tipo,dados)
       VALUES ($1,$2,$3,$4) ON CONFLICT (resend_event_id) DO NOTHING`,
      [eventoId, destinatario.rows[0]?.id ?? null, tipo, JSON.stringify(dados)],
    );
    if (!destinatario.rows[0]) return;
    if (tipo === "email.complained") {
      await db.query(`UPDATE empresa SET aceita_email_promocional=false, aceite_email_promocional_em=null WHERE id=(SELECT empresa_id FROM campanha_email_destinatario WHERE id=$1)`, [destinatario.rows[0].id]);
    }
    const status = tipo === "email.delivered" ? "entregue" : ["email.bounced", "email.complained"].includes(tipo) ? "falhou" : null;
    if (!status) return;
    await db.query(
      `UPDATE campanha_email_destinatario SET status=$2,entregue_em=CASE WHEN $2='entregue' THEN now() ELSE entregue_em END,
         erro=CASE WHEN $2='falhou' THEN $3 ELSE erro END,atualizado_em=now() WHERE id=$1`,
      [destinatario.rows[0].id, status, tipo],
    );
  });
}
