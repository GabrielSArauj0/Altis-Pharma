import { comSistema } from "../db/pool";
import { EntradaInvalidaError, cnpjValido, soDigitos } from "../util";

export class CadastroDuplicadoError extends Error {
  readonly status = 409;
  constructor() {
    super("Já existe uma solicitação para este CNPJ. Fale com a Altis se precisar atualizar os dados.");
  }
}

export interface SolicitacaoCadastro {
  cnpj: string;
  razaoSocial: string;
  email: string;
  telefone?: string;
}

/**
 * Solicitação de cadastro feita pelo site público (sem login).
 * Entra como "recebido" e só compra depois de aprovada no painel.
 *
 * PONTO DE INTEGRAÇÃO: upload dos documentos para armazenamento privado
 * (S3/GCS com URL assinada) e e-mail de confirmação ficam para a Fase 2.
 */
export async function solicitarCadastro(entrada: SolicitacaoCadastro): Promise<{ protocolo: string }> {
  const cnpj = soDigitos(entrada.cnpj);
  const razao = (entrada.razaoSocial ?? "").trim();
  const email = (entrada.email ?? "").trim().toLowerCase();
  if (!cnpjValido(cnpj)) throw new EntradaInvalidaError("CNPJ inválido");
  if (razao.length < 3 || razao.length > 200) throw new EntradaInvalidaError("Informe a razão social");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new EntradaInvalidaError("E-mail inválido");

  return comSistema(async (db) => {
    const existe = await db.query(`SELECT 1 FROM empresa WHERE cnpj = $1`, [cnpj]);
    if (existe.rowCount) throw new CadastroDuplicadoError();
    const { rows } = await db.query<{ id: string; criado_em: Date }>(
      `INSERT INTO empresa (tipo, cnpj, razao_social, status, email_contato, telefone)
       VALUES ('cliente', $1, $2, 'recebido', $3, $4) RETURNING id, criado_em`,
      [cnpj, razao, email, entrada.telefone?.slice(0, 30) || null],
    );
    const e = rows[0]!;
    await db.query(
      `INSERT INTO log_auditoria (empresa_id, acao, entidade, entidade_id, depois)
       VALUES ($1::uuid, 'cadastro.solicitar', 'empresa', $1::text, $2)`,
      [e.id, JSON.stringify({ cnpj, razao_social: razao })],
    );
    return { protocolo: `ALT-${e.criado_em.getFullYear()}-${e.id.slice(0, 8).toUpperCase()}` };
  });
}
