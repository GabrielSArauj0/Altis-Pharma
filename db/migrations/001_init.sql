-- Altis Pharma — esquema inicial (Fase 1)
-- Regras-chave:
--   * estoque sempre por CD + lote (nunca um campo de quantidade no produto)
--   * dinheiro em centavos (bigint), nunca ponto flutuante
--   * movimentacao e log_auditoria são append-only
--   * isolamento por empresa com RLS como segunda camada (a primeira é a aplicação)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Papel usado pela aplicação. NÃO é superusuário, então respeita RLS.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'altis_app') THEN
    CREATE ROLE altis_app LOGIN PASSWORD 'troque-esta-senha';
  END IF;
END $$;

-- Contexto da requisição, definido pela aplicação dentro de cada transação.
CREATE OR REPLACE FUNCTION app_empresa_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.empresa_id', true), '')::uuid $$;
CREATE OR REPLACE FUNCTION app_interno() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(nullif(current_setting('app.interno', true), '')::boolean, false) $$;
CREATE OR REPLACE FUNCTION app_usuario_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.usuario_id', true), '')::uuid $$;

-- ───────────── Identidade ─────────────
CREATE TYPE status_empresa AS ENUM ('recebido','em_analise','pendente_documentos','aprovado','reprovado','suspenso','revisao');
CREATE TYPE perfil_usuario AS ENUM ('superadmin','interno','tecnico','cliente_admin','cliente_comprador','cliente_financeiro','cliente_consulta');

CREATE TABLE grupo_preco (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE
);

CREATE TABLE empresa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('cliente','altis')),
  cnpj char(14) NOT NULL UNIQUE CHECK (cnpj ~ '^[0-9]{14}$'),
  razao_social text NOT NULL,
  status status_empresa NOT NULL DEFAULT 'recebido',
  grupo_preco_id uuid REFERENCES grupo_preco(id),
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usuario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(email)),
  hash_senha text NOT NULL,            -- Argon2id
  mfa_secret text,
  ativo boolean NOT NULL DEFAULT true,
  tentativas_falhas int NOT NULL DEFAULT 0,
  bloqueado_ate timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX usuario_email_unico ON usuario (email);

CREATE TABLE vinculo_usuario_empresa (
  usuario_id uuid NOT NULL REFERENCES usuario(id),
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  perfil perfil_usuario NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  PRIMARY KEY (usuario_id, empresa_id)
);

CREATE TABLE endereco (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  tipo text NOT NULL CHECK (tipo IN ('entrega','cobranca')),
  cep char(8) NOT NULL CHECK (cep ~ '^[0-9]{8}$'),
  logradouro text NOT NULL, numero text NOT NULL, complemento text,
  cidade text NOT NULL, uf char(2) NOT NULL
);

-- ───────────── Cadastro ─────────────
CREATE TABLE documento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  tipo text NOT NULL,
  arquivo_chave text NOT NULL,         -- chave no bucket privado, nunca URL pública
  validade date,
  status text NOT NULL DEFAULT 'enviado' CHECK (status IN ('enviado','aceito','recusado','vencido')),
  enviado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE analise_cadastral (
  id bigserial PRIMARY KEY,
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  de status_empresa NOT NULL,
  para status_empresa NOT NULL,
  justificativa text NOT NULL CHECK (length(trim(justificativa)) > 0),
  analista_id uuid NOT NULL REFERENCES usuario(id),
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- ───────────── Catálogo ─────────────
CREATE TABLE categoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  licencas_exigidas text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE licenca_categoria (
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  categoria_id uuid NOT NULL REFERENCES categoria(id),
  documento_id uuid NOT NULL REFERENCES documento(id),
  validade date NOT NULL,
  PRIMARY KEY (empresa_id, categoria_id)
);

CREATE TABLE produto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku text NOT NULL UNIQUE,
  descricao text NOT NULL,
  apresentacao text,
  categoria_id uuid NOT NULL REFERENCES categoria(id),
  peso_g int CHECK (peso_g > 0),
  altura_cm numeric(6,1), largura_cm numeric(6,1), comprimento_cm numeric(6,1),
  liberado_venda boolean NOT NULL DEFAULT false,  -- chave regulatória: desligada por padrão
  ativo boolean NOT NULL DEFAULT true,
  -- sem peso/dimensões, não pode ser liberado (não dá para cotar frete)
  CONSTRAINT liberado_exige_dimensoes CHECK (
    NOT liberado_venda OR (peso_g IS NOT NULL AND altura_cm IS NOT NULL AND largura_cm IS NOT NULL AND comprimento_cm IS NOT NULL)
  )
);

CREATE TABLE tabela_preco (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  grupo_preco_id uuid REFERENCES grupo_preco(id),
  empresa_id uuid REFERENCES empresa(id),
  vigencia_inicio date NOT NULL,
  vigencia_fim date,
  CHECK ((grupo_preco_id IS NULL) <> (empresa_id IS NULL))
);

CREATE TABLE item_preco (
  tabela_preco_id uuid NOT NULL REFERENCES tabela_preco(id),
  produto_id uuid NOT NULL REFERENCES produto(id),
  preco_centavos bigint NOT NULL CHECK (preco_centavos > 0),
  PRIMARY KEY (tabela_preco_id, produto_id)
);

-- ───────────── Estoque ─────────────
CREATE TABLE centro_distribuicao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome text NOT NULL,
  cep char(8) NOT NULL CHECK (cep ~ '^[0-9]{8}$'),
  endereco text NOT NULL,
  ufs_atendidas char(2)[] NOT NULL DEFAULT '{}',
  ativo boolean NOT NULL DEFAULT true
);

CREATE TABLE lote (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id uuid NOT NULL REFERENCES produto(id),
  numero text NOT NULL,
  validade date NOT NULL,
  fabricante text,
  status text NOT NULL DEFAULT 'liberado' CHECK (status IN ('liberado','quarentena','bloqueado','recall')),
  UNIQUE (produto_id, numero)
);

-- Uma linha por CD + lote. Disponível = fisico - reservado - bloqueado - avariado.
CREATE TABLE saldo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cd_id uuid NOT NULL REFERENCES centro_distribuicao(id),
  lote_id uuid NOT NULL REFERENCES lote(id),
  fisico int NOT NULL DEFAULT 0 CHECK (fisico >= 0),
  reservado int NOT NULL DEFAULT 0 CHECK (reservado >= 0),
  bloqueado int NOT NULL DEFAULT 0 CHECK (bloqueado >= 0),
  avariado int NOT NULL DEFAULT 0 CHECK (avariado >= 0),
  em_transito_entrada int NOT NULL DEFAULT 0 CHECK (em_transito_entrada >= 0),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cd_id, lote_id),
  -- impossível reservar/bloquear mais do que existe fisicamente
  CONSTRAINT saldo_consistente CHECK (reservado + bloqueado + avariado <= fisico)
);

CREATE TYPE tipo_movimentacao AS ENUM (
  'entrada','saida','reserva','liberacao_reserva','ajuste_positivo','ajuste_negativo',
  'bloqueio','desbloqueio','avaria','transferencia_saida','transferencia_entrada'
);

CREATE TABLE movimentacao (
  id bigserial PRIMARY KEY,
  saldo_id uuid NOT NULL REFERENCES saldo(id),
  tipo tipo_movimentacao NOT NULL,
  quantidade int NOT NULL CHECK (quantidade > 0),
  motivo text NOT NULL,
  referencia text,                     -- ex.: pedido:<id>, transferencia:<id>, nf:<chave>
  usuario_id uuid REFERENCES usuario(id),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON movimentacao (saldo_id, criado_em);

-- ───────────── Pedidos ─────────────
CREATE TYPE status_pedido AS ENUM (
  'rascunho','aguardando_aprovacao','aguardando_pagamento','confirmado','em_separacao',
  'faturado','despachado','entregue','cancelado','devolvido'
);

CREATE TABLE pedido (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero bigserial UNIQUE,
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  usuario_id uuid NOT NULL REFERENCES usuario(id),
  cd_id uuid REFERENCES centro_distribuicao(id),
  endereco_entrega_id uuid REFERENCES endereco(id),
  status status_pedido NOT NULL DEFAULT 'rascunho',
  subtotal_centavos bigint NOT NULL DEFAULT 0 CHECK (subtotal_centavos >= 0),
  frete_centavos bigint NOT NULL DEFAULT 0 CHECK (frete_centavos >= 0),
  desconto_centavos bigint NOT NULL DEFAULT 0 CHECK (desconto_centavos >= 0),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON pedido (empresa_id, criado_em DESC);

CREATE TABLE pedido_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES pedido(id),
  empresa_id uuid NOT NULL REFERENCES empresa(id),   -- redundante de propósito, para RLS simples
  produto_id uuid NOT NULL REFERENCES produto(id),
  quantidade int NOT NULL CHECK (quantidade > 0),
  preco_unitario_centavos bigint NOT NULL CHECK (preco_unitario_centavos > 0)  -- gravado no momento da compra
);

CREATE TABLE reserva (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_item_id uuid NOT NULL REFERENCES pedido_item(id),
  saldo_id uuid NOT NULL REFERENCES saldo(id),
  quantidade int NOT NULL CHECK (quantidade > 0),
  status text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa','consumida','liberada')),
  expira_em timestamptz NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON reserva (status, expira_em);

CREATE TABLE historico_status_pedido (
  id bigserial PRIMARY KEY,
  pedido_id uuid NOT NULL REFERENCES pedido(id),
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  de status_pedido, para status_pedido NOT NULL,
  usuario_id uuid REFERENCES usuario(id),
  motivo text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE titulo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES pedido(id),
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  valor_centavos bigint NOT NULL CHECK (valor_centavos > 0),
  vencimento date NOT NULL,
  status text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','pago','cancelado','vencido')),
  id_externo text UNIQUE
);

CREATE TABLE nota_fiscal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES pedido(id),
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  chave char(44) UNIQUE,
  xml_chave text, pdf_chave text,
  status text NOT NULL DEFAULT 'autorizada'
);

-- ───────────── Logística ─────────────
CREATE TABLE cotacao_frete (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid REFERENCES pedido(id),
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  cd_origem_id uuid NOT NULL REFERENCES centro_distribuicao(id),
  cep_destino char(8) NOT NULL,
  servico text NOT NULL,
  preco_centavos bigint NOT NULL CHECK (preco_centavos >= 0),
  prazo_dias int NOT NULL,
  resposta_bruta jsonb,
  expira_em timestamptz NOT NULL
);

-- ───────────── Sistema ─────────────
CREATE TABLE log_auditoria (
  id bigserial PRIMARY KEY,
  ator_id uuid,
  empresa_id uuid,
  acao text NOT NULL,
  entidade text NOT NULL,
  entidade_id text,
  antes jsonb, depois jsonb,
  ip inet,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE chave_idempotencia (
  chave text NOT NULL,
  empresa_id uuid NOT NULL,
  rota text NOT NULL,
  resposta jsonb NOT NULL,
  expira_em timestamptz NOT NULL,
  PRIMARY KEY (empresa_id, rota, chave)
);

-- ───────────── Append-only ─────────────
CREATE OR REPLACE FUNCTION proibir_alteracao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'tabela % é append-only: % não permitido', TG_TABLE_NAME, TG_OP;
END $$;
CREATE TRIGGER movimentacao_append_only BEFORE UPDATE OR DELETE ON movimentacao
  FOR EACH ROW EXECUTE FUNCTION proibir_alteracao();
CREATE TRIGGER auditoria_append_only BEFORE UPDATE OR DELETE ON log_auditoria
  FOR EACH ROW EXECUTE FUNCTION proibir_alteracao();
CREATE TRIGGER analise_append_only BEFORE UPDATE OR DELETE ON analise_cadastral
  FOR EACH ROW EXECUTE FUNCTION proibir_alteracao();

-- ───────────── Permissões do papel da aplicação ─────────────
GRANT USAGE ON SCHEMA public TO altis_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO altis_app;
GRANT DELETE ON chave_idempotencia TO altis_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO altis_app;
REVOKE UPDATE ON movimentacao, log_auditoria, analise_cadastral FROM altis_app;

-- ───────────── RLS: dados por empresa ─────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['endereco','documento','licenca_categoria','pedido','pedido_item',
                           'historico_status_pedido','titulo','nota_fiscal','cotacao_frete','chave_idempotencia']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY isolamento_empresa ON %I
                    USING (app_interno() OR empresa_id = app_empresa_id())
                    WITH CHECK (app_interno() OR empresa_id = app_empresa_id())$p$, t);
  END LOOP;
END $$;

-- Empresa: cliente só enxerga a si mesmo.
ALTER TABLE empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE empresa FORCE ROW LEVEL SECURITY;
CREATE POLICY empresa_propria ON empresa
  USING (app_interno() OR id = app_empresa_id())
  WITH CHECK (app_interno());

-- Reserva não tem empresa_id direto: herda pelo item do pedido.
ALTER TABLE reserva ENABLE ROW LEVEL SECURITY;
ALTER TABLE reserva FORCE ROW LEVEL SECURITY;
CREATE POLICY reserva_por_item ON reserva
  USING (app_interno() OR EXISTS (SELECT 1 FROM pedido_item pi WHERE pi.id = pedido_item_id))
  WITH CHECK (app_interno() OR EXISTS (SELECT 1 FROM pedido_item pi WHERE pi.id = pedido_item_id));
