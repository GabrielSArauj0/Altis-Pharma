-- A equipe Altis tem um cadastro de acesso próprio, sem exigir empresa/CNPJ fictícios.
CREATE TABLE usuario_acesso_interno (
  usuario_id uuid PRIMARY KEY REFERENCES usuario(id),
  perfil text NOT NULL CHECK (perfil IN ('superadmin','interno','tecnico')),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid REFERENCES usuario(id),
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Preserva acessos internos já cadastrados no modelo legado de vínculo com empresa.
INSERT INTO usuario_acesso_interno (usuario_id, perfil, ativo)
SELECT v.usuario_id, v.perfil::text, v.ativo
  FROM vinculo_usuario_empresa v JOIN empresa e ON e.id = v.empresa_id
 WHERE e.tipo = 'altis'
ON CONFLICT (usuario_id) DO UPDATE SET
  perfil = EXCLUDED.perfil,
  ativo = EXCLUDED.ativo;
