INSERT INTO categoria (nome) VALUES
  ('Isentos de prescrição'),
  ('Dermocosméticos'),
  ('Material hospitalar'),
  ('Suplementos')
ON CONFLICT (nome) DO NOTHING;

INSERT INTO grupo_preco (nome) VALUES ('Clientes padrão')
ON CONFLICT (nome) DO NOTHING;

INSERT INTO tabela_preco (nome, grupo_preco_id, vigencia_inicio)
SELECT 'Tabela padrão', id, current_date
  FROM grupo_preco
 WHERE nome = 'Clientes padrão'
   AND NOT EXISTS (SELECT 1 FROM tabela_preco WHERE nome = 'Tabela padrão');
