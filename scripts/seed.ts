/**
 * Fixtures usados exclusivamente pelos testes automatizados.
 * Requer banco com nome terminado em _teste; nunca usar num banco de trabalho.
 */
import { Client } from "pg";

/** Completa 12 dígitos com os 2 verificadores, para os CNPJs fictícios passarem na validação. */
export function cnpjCom(base12: string): string {
  const dv = (b: string) => {
    const pesos = b.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = b.split("").reduce((a, d, i) => a + Number(d) * pesos[i]!, 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(base12);
  return base12 + d1 + dv(base12 + d1);
}

export async function seed(connectionString: string) {
  const database = new URL(connectionString).pathname.slice(1);
  if (!database.endsWith("_teste")) throw new Error("As fixtures só podem ser criadas em um banco cujo nome termina em _teste");
  const db = new Client({ connectionString });
  await db.connect();
  const one = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows[0];
  try {
    await db.query("BEGIN");
    const ja = await one(`SELECT 1 AS x FROM usuario WHERE email = 'ana@farmaciaexemplo.com.br'`);
    if (ja) {
      console.log("Seed já aplicado, nada a fazer.");
      await db.query("ROLLBACK");
      return;
    }

    const grupo = (await one(`INSERT INTO grupo_preco (nome) VALUES ('Varejo CE') RETURNING id`)).id;
    const altis = (await one(`INSERT INTO empresa (tipo, cnpj, razao_social, status) VALUES ('altis',$1,'Altis Pharma','aprovado') RETURNING id`, [cnpjCom("100000000001")])).id;
    const cliente = (await one(
      `INSERT INTO empresa (tipo, cnpj, razao_social, status, grupo_preco_id, email_contato) VALUES ('cliente',$1,'Farmácia Exemplo Ltda','aprovado',$2,'compras@farmaciaexemplo.com.br') RETURNING id`,
      [cnpjCom("234567890001"), grupo])).id;

    // hash fictício: o login de teste não usa senha. O login real deve gravar Argon2id aqui.
    const carla = (await one(`INSERT INTO usuario (email, hash_senha) VALUES ('carla@altispharma.com.br','!demo') RETURNING id`)).id;
    const ana = (await one(`INSERT INTO usuario (email, hash_senha) VALUES ('ana@farmaciaexemplo.com.br','!demo') RETURNING id`)).id;
    await db.query(`INSERT INTO vinculo_usuario_empresa (usuario_id, empresa_id, perfil) VALUES ($1,$2,'superadmin'),($3,$4,'cliente_comprador')`, [carla, altis, ana, cliente]);

    const cds: Record<string, string> = {};
    for (const [codigo, nome, cep, ufs] of [
      ["FOR", "CD Fortaleza", "60000000", "{CE,PI,RN}"],
      ["REC", "CD Recife", "50000000", "{PE,PB,AL}"],
      ["SSA", "CD Salvador", "40000000", "{BA,SE}"],
    ] as const) {
      cds[codigo] = (await one(`INSERT INTO centro_distribuicao (codigo, nome, cep, endereco, ufs_atendidas) VALUES ($1,$2,$3,'Endereço ilustrativo',$4) RETURNING id`, [codigo, nome, cep, ufs])).id;
    }

    const cats: Record<string, string> = {};
    for (const n of ["Isentos de prescrição", "Dermocosméticos", "Material hospitalar", "Suplementos"]) {
      const inserida = await one(`INSERT INTO categoria (nome) VALUES ($1) ON CONFLICT (nome) DO NOTHING RETURNING id`, [n]);
      cats[n] = inserida?.id ?? (await one(`SELECT id FROM categoria WHERE nome = $1`, [n])).id;
    }

    const tabela = (await one(`INSERT INTO tabela_preco (nome, grupo_preco_id, vigencia_inicio) VALUES ('Varejo CE 2027',$1, current_date - 1) RETURNING id`, [grupo])).id;

    type Lote = [cd: string, numero: string, diasValidade: number, fisico: number, reservado?: number];
    const produtos: [sku: string, desc: string, apres: string, cat: string, pesoG: number, precoCent: number, liberado: boolean, lotes: Lote[]][] = [
      ["100231", "Analgésico 500 mg", "Caixa com 20 comprimidos", "Isentos de prescrição", 40, 890, true,
        [["FOR", "L2407", 600, 400, 60], ["REC", "L2412", 55, 160, 20]]],
      ["100377", "Antiácido 200 mg", "Caixa com 30 pastilhas", "Isentos de prescrição", 60, 1290, true,
        [["FOR", "AT551", 420, 120], ["SSA", "AT560", 500, 80]]],
      ["200118", "Protetor solar FPS 50", "Frasco 120 ml", "Dermocosméticos", 160, 4250, true,
        [["FOR", "PS081", 300, 36], ["REC", "PS077", 25, 48]]],
      ["300457", "Luva de procedimento M", "Caixa com 100 unidades", "Material hospitalar", 550, 3100, true,
        [["FOR", "LV903", 880, 12, 11]]],
      ["300512", "Seringa 5 ml", "Caixa com 100 unidades", "Material hospitalar", 700, 5700, true,
        [["SSA", "SR221", 80, 260, 50], ["FOR", "SR230", 700, 90]]],
      ["400092", "Vitamina D 2.000 UI", "Frasco com 60 cápsulas", "Suplementos", 90, 2490, false,
        [["FOR", "VD118", 330, 90]]],
    ];

    for (const [sku, desc, apres, cat, peso, preco, liberado, lotes] of produtos) {
      const p = (await one(
        `INSERT INTO produto (sku, descricao, apresentacao, categoria_id, peso_g, altura_cm, largura_cm, comprimento_cm, liberado_venda)
         VALUES ($1,$2,$3,$4,$5,12,8,6,$6) RETURNING id`, [sku, desc, apres, cats[cat], peso, liberado])).id;
      await db.query(`INSERT INTO item_preco (tabela_preco_id, produto_id, preco_centavos) VALUES ($1,$2,$3)`, [tabela, p, preco]);
      for (const [cd, numero, dias, fisico, reservado = 0] of lotes) {
        const l = (await one(`INSERT INTO lote (produto_id, numero, validade, fabricante) VALUES ($1,$2,current_date + $3::int,'Fabricante ilustrativo') RETURNING id`, [p, numero, dias])).id;
        const s = (await one(`INSERT INTO saldo (cd_id, lote_id, fisico, reservado) VALUES ($1,$2,$3,$4) RETURNING id`, [cds[cd], l, fisico, reservado])).id;
        await db.query(`INSERT INTO movimentacao (saldo_id, tipo, quantidade, motivo, referencia, usuario_id) VALUES ($1,'entrada',$2,'Carga inicial de demonstração','seed',$3)`, [s, fisico, carla]);
        if (reservado > 0) {
          await db.query(`INSERT INTO movimentacao (saldo_id, tipo, quantidade, motivo, referencia, usuario_id) VALUES ($1,'reserva',$2,'Reserva de demonstração','seed',$3)`, [s, reservado, carla]);
        }
      }
    }

    for (const [base, nome, email, status] of [
      ["123456780001", "Drogaria Boa Saúde Ltda", "contato@boasaude.com.br", "em_analise"],
      ["987654320001", "Clínica Vida Integral", "adm@vidaintegral.com.br", "pendente_documentos"],
      ["112223330001", "Farmácia Central do Bairro", "compras@centralbairro.com.br", "recebido"],
    ] as const) {
      await db.query(`INSERT INTO empresa (tipo, cnpj, razao_social, status, email_contato) VALUES ('cliente',$1,$2,$3,$4)`, [cnpjCom(base), nome, status, email]);
    }

    // Oferta de demonstração + aviso no sino para os clientes aprovados
    const protetor = (await one(`SELECT id FROM produto WHERE sku = '200118'`)).id;
    const oferta = (await one(
      `INSERT INTO oferta (titulo, descricao, produto_id, preco_oferta_centavos, fim, criada_por)
       VALUES ('Protetor solar FPS 50 com 13% off', 'Válido enquanto durar o estoque.', $1, 3690, now() + interval '7 days', $2) RETURNING id`,
      [protetor, carla])).id;
    await db.query(
      `INSERT INTO notificacao (empresa_id, tipo, titulo, corpo, link, oferta_id)
       SELECT id, 'oferta', 'Protetor solar FPS 50 com 13% off', 'Protetor solar FPS 50 por R$ 36,90 · Válido enquanto durar o estoque.', '/portal#catalogo', $1
         FROM empresa WHERE tipo = 'cliente' AND status = 'aprovado'`, [oferta]);

    await db.query("COMMIT");
    console.log("✔ Dados de demonstração criados (3 CDs, 6 produtos, 1 cliente aprovado, 3 cadastros pendentes).");
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    await db.end();
  }
}

if (process.argv[1]?.endsWith("seed.ts")) {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) {
    console.error("Defina DATABASE_ADMIN_URL");
    process.exit(1);
  }
  seed(url).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
