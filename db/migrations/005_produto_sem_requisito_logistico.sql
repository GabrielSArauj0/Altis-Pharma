-- Frete deixou de ser calculado pela plataforma; dimensões não bloqueiam mais a vitrine.
-- Mantemos as colunas de peso e medidas para dados existentes e uso futuro.
ALTER TABLE produto DROP CONSTRAINT liberado_exige_dimensoes;
