ALTER TABLE documento
  ADD COLUMN arquivo_nome text,
  ADD COLUMN mime_type text,
  ADD COLUMN conteudo bytea;

ALTER TABLE documento
  ADD CONSTRAINT documento_mime_permitido CHECK (
    mime_type IS NULL OR mime_type IN ('application/pdf', 'image/jpeg', 'image/png')
  );

CREATE INDEX documento_empresa_enviado_idx ON documento (empresa_id, enviado_em DESC);
