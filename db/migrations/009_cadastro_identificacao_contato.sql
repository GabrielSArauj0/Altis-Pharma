ALTER TABLE empresa
  ALTER COLUMN cnpj DROP NOT NULL,
  ADD COLUMN cpf char(11),
  ADD COLUMN nome_contato text,
  ADD COLUMN instagram text,
  ADD COLUMN estado_atuacao char(2);

ALTER TABLE empresa
  ADD CONSTRAINT empresa_cpf_formato CHECK (cpf IS NULL OR cpf ~ '^[0-9]{11}$'),
  ADD CONSTRAINT empresa_documento_cliente CHECK (
    tipo <> 'cliente' OR ((cnpj IS NULL) <> (cpf IS NULL))
  ),
  ADD CONSTRAINT empresa_estado_atuacao_formato CHECK (
    estado_atuacao IS NULL OR estado_atuacao ~ '^[A-Z]{2}$'
  );

CREATE UNIQUE INDEX empresa_cpf_unico ON empresa (cpf) WHERE cpf IS NOT NULL;
