import { comSistema } from "../db/pool";
import { EntradaInvalidaError, cnpjValido, cpfValido, soDigitos } from "../util";
import { randomBytes, randomUUID } from "node:crypto";

export class CadastroDuplicadoError extends Error {
  readonly status = 409;
  constructor() {
    super("Já existe uma solicitação para este CPF ou CNPJ. Fale com a Altis se precisar atualizar os dados.");
  }
}

export interface SolicitacaoCadastro {
  documento?: string;
  cpf?: string;
  cnpj?: string;
  nome?: string;
  razaoSocial?: string;
  email: string;
  firebaseEmail?: string;
  telefone?: string;
  instagram?: string;
  estadoAtuacao?: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento?: string;
  cidade: string;
  uf: string;
  firebaseUid?: string;
  aceitaEmailPromocional?: boolean;
  documentos?: { tipo: "identificacao" | "complementar"; nome: string; mimeType: string; conteudo: Uint8Array }[];
}

const MAX_DOCUMENTO_BYTES = 10 * 1024 * 1024;
const MAX_DOCUMENTOS_BYTES = 25 * 1024 * 1024;

function validarDocumentos(documentos: SolicitacaoCadastro["documentos"]) {
  if (!documentos?.some((d) => d.tipo === "identificacao")) throw new EntradaInvalidaError("Anexe um documento de identificação para análise");
  if (documentos.length > 10) throw new EntradaInvalidaError("Envie no máximo 10 documentos");
  let total = 0;
  for (const d of documentos) {
    const nome = d.nome.trim().replace(/[\\/\u0000-\u001f]/g, "_");
    const bytes = Buffer.from(d.conteudo);
    total += bytes.byteLength;
    if (!nome || nome.length > 180) throw new EntradaInvalidaError("Nome de arquivo inválido");
    if (bytes.length === 0 || bytes.length > MAX_DOCUMENTO_BYTES) throw new EntradaInvalidaError("Cada documento deve ter até 10 MB");
    const pdf = d.mimeType === "application/pdf" && bytes.subarray(0, 5).toString("ascii") === "%PDF-";
    const png = d.mimeType === "image/png" && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const jpeg = d.mimeType === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (!pdf && !png && !jpeg) throw new EntradaInvalidaError("Envie somente PDF, JPG ou PNG válido");
    d.nome = nome;
  }
  if (total > MAX_DOCUMENTOS_BYTES) throw new EntradaInvalidaError("O total dos documentos deve ser de até 25 MB");
  return documentos;
}

/**
 * Solicitação de cadastro feita pelo site público (sem login).
 * Entra como "recebido" e só compra depois de aprovada no painel.
 *
 * Os anexos são guardados em colunas privadas da tabela documento e só são
 * entregues pelo endpoint administrativo autenticado.
 */
export async function solicitarCadastro(entrada: SolicitacaoCadastro): Promise<{ protocolo: string }> {
  const documentos = validarDocumentos(entrada.documentos);
  const documento = soDigitos(entrada.documento ?? entrada.cnpj ?? entrada.cpf ?? "");
  const cnpj = documento.length === 14 ? documento : null;
  const cpf = documento.length === 11 ? documento : null;
  const nome = (entrada.nome ?? entrada.razaoSocial ?? "").trim();
  const razao = (entrada.razaoSocial ?? nome).trim();
  const email = (entrada.email ?? "").trim().toLowerCase();
  const emailLogin = (entrada.firebaseEmail ?? email).trim().toLowerCase();
  if (cnpj && !cnpjValido(cnpj)) throw new EntradaInvalidaError("CNPJ inválido");
  if (cpf && !cpfValido(cpf)) throw new EntradaInvalidaError("CPF inválido");
  if (!cpf && !cnpj) throw new EntradaInvalidaError("Informe um CPF ou CNPJ válido");
  if (nome.length < 3 || nome.length > 200) throw new EntradaInvalidaError("Informe seu nome completo");
  if (razao.length < 3 || razao.length > 200) throw new EntradaInvalidaError("Informe o nome da empresa");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new EntradaInvalidaError("E-mail inválido");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLogin) || emailLogin.length > 200) throw new EntradaInvalidaError("E-mail da conta Google inválido");
  const telefone = (entrada.telefone ?? "").trim();
  if (soDigitos(telefone).length < 10 || telefone.length > 30) throw new EntradaInvalidaError("Informe um telefone ou WhatsApp válido");
  const instagram = (entrada.instagram ?? "").trim().replace(/^@/, "");
  if (instagram.length > 100) throw new EntradaInvalidaError("Instagram muito longo");
  const estadoAtuacao = (entrada.estadoAtuacao ?? entrada.uf ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(estadoAtuacao)) throw new EntradaInvalidaError("Informe o estado de atuação");
  const cep = soDigitos(entrada.cep);
  const logradouro = (entrada.logradouro ?? "").trim();
  const numero = (entrada.numero ?? "").trim();
  const complemento = (entrada.complemento ?? "").trim();
  const cidade = (entrada.cidade ?? "").trim();
  const uf = (entrada.uf ?? "").trim().toUpperCase();
  if (!/^\d{8}$/.test(cep)) throw new EntradaInvalidaError("CEP inválido");
  if (!logradouro || logradouro.length > 200) throw new EntradaInvalidaError("Informe o logradouro");
  if (!numero || numero.length > 30) throw new EntradaInvalidaError("Informe o número");
  if (complemento.length > 100) throw new EntradaInvalidaError("Complemento muito longo");
  if (!cidade || cidade.length > 100) throw new EntradaInvalidaError("Informe a cidade");
  if (!/^[A-Z]{2}$/.test(uf)) throw new EntradaInvalidaError("Informe uma UF válida");

  return comSistema(async (db) => {
    const existe = await db.query(`SELECT 1 FROM empresa WHERE ($1::char(14) IS NOT NULL AND cnpj = $1) OR ($2::char(11) IS NOT NULL AND cpf = $2)`, [cnpj, cpf]);
    if (existe.rowCount) throw new CadastroDuplicadoError();
    const { rows } = await db.query<{ id: string; criado_em: Date }>(
      `INSERT INTO empresa (tipo, cnpj, cpf, razao_social, nome_contato, instagram, estado_atuacao,
                            status, email_contato, telefone, grupo_preco_id,
                            aceita_email_promocional, aceite_email_promocional_em)
       VALUES ('cliente', $1, $2, $3, $4, $5, $6, 'recebido', $7, $8,
         (SELECT id FROM grupo_preco WHERE nome = 'Clientes padrão'), $9, CASE WHEN $9 THEN now() ELSE null END)
       RETURNING id, criado_em`,
      [cnpj, cpf, razao, nome, instagram || null, estadoAtuacao, email, telefone.slice(0, 30), entrada.aceitaEmailPromocional === true],
    );
    const e = rows[0]!;
    if (entrada.firebaseUid) {
      const uid = entrada.firebaseUid.trim();
      if (!uid || uid.length > 128) throw new EntradaInvalidaError("Identidade Google inválida");
      let usuario = (await db.query<{ id: string; firebase_uid: string | null }>(`SELECT id, firebase_uid FROM usuario WHERE firebase_uid = $1 OR email = $2 LIMIT 1`, [uid, emailLogin])).rows[0];
      if (usuario) {
        if (usuario.firebase_uid && usuario.firebase_uid !== uid) throw new EntradaInvalidaError("Este e-mail já está vinculado a outra conta Google");
        await db.query(`UPDATE usuario SET firebase_uid = $2 WHERE id = $1 AND (firebase_uid IS NULL OR firebase_uid = $2)`, [usuario.id, uid]);
        const vinculo = await db.query(`SELECT 1 FROM vinculo_usuario_empresa WHERE usuario_id = $1 AND empresa_id = $2`, [usuario.id, e.id]);
        if (vinculo.rowCount) throw new CadastroDuplicadoError();
      } else {
        usuario = (await db.query<{ id: string; firebase_uid: string | null }>(
          `INSERT INTO usuario (email, hash_senha, firebase_uid) VALUES ($1, $2, $3) RETURNING id, firebase_uid`,
          [emailLogin, `firebase:${randomBytes(32).toString("hex")}`, uid],
        )).rows[0];
      }
      await db.query(
        `INSERT INTO vinculo_usuario_empresa (usuario_id, empresa_id, perfil) VALUES ($1, $2, 'cliente_admin')`,
        [usuario!.id, e.id],
      );
    }
    await db.query(
      `INSERT INTO endereco (empresa_id, tipo, cep, logradouro, numero, complemento, cidade, uf)
       VALUES ($1::uuid, 'entrega', $2, $3, $4, $5, $6, $7)`,
      [e.id, cep, logradouro, numero, complemento || null, cidade, uf],
    );
    for (const documento of documentos) {
      const id = randomUUID();
      await db.query(
        `INSERT INTO documento (id, empresa_id, tipo, arquivo_chave, arquivo_nome, mime_type, conteudo)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, e.id, documento.tipo, `db:${id}`, documento.nome, documento.mimeType, Buffer.from(documento.conteudo)],
      );
    }
    await db.query(
      `INSERT INTO log_auditoria (empresa_id, acao, entidade, entidade_id, depois)
       VALUES ($1::uuid, 'cadastro.solicitar', 'empresa', $1::text, $2)`,
      [e.id, JSON.stringify({ cnpj, cpf, nome_contato: nome, razao_social: razao, email_contato: email, telefone, instagram: instagram || null, estado_atuacao: estadoAtuacao, documentos: documentos.map((d) => ({ tipo: d.tipo, nome: d.nome })) })],
    );
    return { protocolo: `ALT-${e.criado_em.getFullYear()}-${e.id.slice(0, 8).toUpperCase()}` };
  });
}
