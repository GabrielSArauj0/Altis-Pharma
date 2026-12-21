-- Campos usados pelas telas da Fase 1
ALTER TABLE empresa ADD COLUMN email_contato text CHECK (email_contato IS NULL OR email_contato = lower(email_contato));
ALTER TABLE empresa ADD COLUMN telefone text;
ALTER TABLE pedido ADD COLUMN cep_entrega char(8) CHECK (cep_entrega IS NULL OR cep_entrega ~ '^[0-9]{8}$');
ALTER TABLE pedido ADD COLUMN servico_frete text;
ALTER TABLE pedido ADD COLUMN prazo_frete_dias int;
