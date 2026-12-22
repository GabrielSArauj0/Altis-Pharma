ALTER TABLE empresa
  ADD COLUMN aceita_email_promocional boolean NOT NULL DEFAULT false,
  ADD COLUMN aceite_email_promocional_em timestamptz;

CREATE TABLE campanha_email (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL CHECK (length(trim(titulo)) BETWEEN 3 AND 120),
  assunto text NOT NULL CHECK (length(trim(assunto)) BETWEEN 3 AND 180),
  mensagem text NOT NULL CHECK (length(trim(mensagem)) BETWEEN 1 AND 5000),
  agendada_em timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'agendada'
    CHECK (status IN ('agendada','processando','enviada','falhou','cancelada')),
  criada_por uuid NOT NULL REFERENCES usuario(id),
  criada_em timestamptz NOT NULL DEFAULT now(),
  iniciada_em timestamptz,
  concluida_em timestamptz,
  cancelada_em timestamptz
);
CREATE INDEX campanha_email_agendada_idx ON campanha_email (status, agendada_em);

ALTER TABLE oferta ADD COLUMN campanha_id uuid REFERENCES campanha_email(id);
ALTER TABLE notificacao ADD COLUMN campanha_id uuid REFERENCES campanha_email(id);
CREATE UNIQUE INDEX notificacao_campanha_empresa_unica ON notificacao (empresa_id, campanha_id) WHERE campanha_id IS NOT NULL;

CREATE TABLE campanha_email_destinatario (
  id bigserial PRIMARY KEY,
  campanha_id uuid NOT NULL REFERENCES campanha_email(id),
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  email text NOT NULL CHECK (email = lower(email)),
  status text NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente','enviando','aceito','entregue','falhou','cancelado')),
  tentativas int NOT NULL DEFAULT 0 CHECK (tentativas >= 0),
  resend_email_id text,
  erro text,
  reivindicado_em timestamptz,
  enviado_em timestamptz,
  entregue_em timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX campanha_email_destinatario_unico ON campanha_email_destinatario (campanha_id, email);
CREATE UNIQUE INDEX campanha_email_resend_id_unico ON campanha_email_destinatario (resend_email_id) WHERE resend_email_id IS NOT NULL;
CREATE INDEX campanha_email_destinatario_fila_idx ON campanha_email_destinatario (campanha_id, status, id);

CREATE TABLE campanha_email_evento (
  id bigserial PRIMARY KEY,
  resend_event_id text NOT NULL UNIQUE,
  destinatario_id bigint REFERENCES campanha_email_destinatario(id),
  tipo text NOT NULL,
  dados jsonb NOT NULL,
  recebido_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE campanha_email ENABLE ROW LEVEL SECURITY;
ALTER TABLE campanha_email FORCE ROW LEVEL SECURITY;
CREATE POLICY campanha_email_interna ON campanha_email
  USING (app_interno()) WITH CHECK (app_interno());

ALTER TABLE campanha_email_destinatario ENABLE ROW LEVEL SECURITY;
ALTER TABLE campanha_email_destinatario FORCE ROW LEVEL SECURITY;
CREATE POLICY campanha_destinatario_interno ON campanha_email_destinatario
  USING (app_interno()) WITH CHECK (app_interno());

ALTER TABLE campanha_email_evento ENABLE ROW LEVEL SECURITY;
ALTER TABLE campanha_email_evento FORCE ROW LEVEL SECURITY;
CREATE POLICY campanha_evento_interno ON campanha_email_evento
  USING (app_interno()) WITH CHECK (app_interno());

GRANT SELECT, INSERT, UPDATE ON campanha_email, campanha_email_destinatario, campanha_email_evento TO altis_app;
GRANT USAGE, SELECT ON SEQUENCE campanha_email_destinatario_id_seq, campanha_email_evento_id_seq TO altis_app;
