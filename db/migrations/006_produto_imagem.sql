ALTER TABLE produto ADD COLUMN imagem_url text;

ALTER TABLE produto ADD CONSTRAINT produto_imagem_url_valida
  CHECK (imagem_url IS NULL OR length(imagem_url) <= 2800000);
