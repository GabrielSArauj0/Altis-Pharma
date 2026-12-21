-- Pagamento por Pix combinado no WhatsApp + ofertas com notificação para clientes cadastrados

-- Quando o dono confirmou o Pix (pedido passa de aguardando_pagamento para confirmado)
ALTER TABLE pedido ADD COLUMN pagamento_confirmado_em timestamptz;
ALTER TABLE pedido ADD COLUMN pagamento_confirmado_por uuid REFERENCES usuario(id);

-- Consentimento para receber ofertas por canais externos (WhatsApp/e-mail), exigido pela LGPD.
-- O sino dentro do portal não depende disso: é parte do serviço para clientes aprovados.
ALTER TABLE empresa ADD COLUMN aceita_ofertas_externas boolean NOT NULL DEFAULT false;
ALTER TABLE empresa ADD COLUMN aceite_ofertas_em timestamptz;

CREATE TABLE oferta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL CHECK (length(trim(titulo)) BETWEEN 3 AND 120),
  descricao text CHECK (descricao IS NULL OR length(descricao) <= 600),
  produto_id uuid REFERENCES produto(id),
  preco_oferta_centavos bigint CHECK (preco_oferta_centavos IS NULL OR preco_oferta_centavos > 0),
  inicio timestamptz NOT NULL DEFAULT now(),
  fim timestamptz NOT NULL,
  ativa boolean NOT NULL DEFAULT true,
  criada_por uuid NOT NULL REFERENCES usuario(id),
  criada_em timestamptz NOT NULL DEFAULT now(),
  CHECK (fim > inicio),
  -- preço de oferta só faz sentido ligado a um produto
  CHECK (preco_oferta_centavos IS NULL OR produto_id IS NOT NULL)
);
CREATE INDEX ON oferta (ativa, fim);

CREATE TABLE notificacao (
  id bigserial PRIMARY KEY,
  empresa_id uuid NOT NULL REFERENCES empresa(id),
  tipo text NOT NULL CHECK (tipo IN ('oferta','pedido','cadastro')),
  titulo text NOT NULL,
  corpo text,
  link text,
  oferta_id uuid REFERENCES oferta(id),
  lida_em timestamptz,
  criada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON notificacao (empresa_id, criada_em DESC);

GRANT SELECT, INSERT, UPDATE ON oferta, notificacao TO altis_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO altis_app;

ALTER TABLE notificacao ENABLE ROW LEVEL SECURITY;
ALTER TABLE notificacao FORCE ROW LEVEL SECURITY;
CREATE POLICY isolamento_empresa ON notificacao
  USING (app_interno() OR empresa_id = app_empresa_id())
  WITH CHECK (app_interno() OR empresa_id = app_empresa_id());
