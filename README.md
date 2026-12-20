# Altis Pharma — base da plataforma (Fase 1)

Ponto de partida técnico para a plataforma B2B descrita na *Especificação técnica e funcional v2.0*.
Não é o sistema pronto: é o **núcleo que mais costuma dar errado** em projetos assim, já implementado e testado,
para servir de referência ao fornecedor contratado e de régua na avaliação das propostas.

## O que já está aqui

| Parte | Arquivo | O que faz |
| --- | --- | --- |
| Modelo de dados | `db/migrations/001_init.sql` | ~25 tabelas: empresas, usuários, cadastro, catálogo, CDs, lotes, saldo por CD + lote, movimentações, pedidos, reservas, títulos, NF-e, frete, auditoria |
| Isolamento entre clientes | mesmo arquivo, seção RLS | Políticas de Row Level Security no PostgreSQL: mesmo com um bug na aplicação, a empresa B não lê nem grava dados da empresa A |
| Reserva de estoque | `src/server/estoque/reserva.ts` | Reserva transacional com trava de linha, FEFO, bloqueio de lotes perto do vencimento e de SKUs sem liberação regulatória |
| Confirmação e cancelamento de pedido | `src/server/pedidos/confirmar.ts` | Validação de dono, idempotência (clique duplo não gera pedido duplo), aprovação por valor, histórico e auditoria |
| Permissões | `src/server/auth/permissoes.ts` | Checagem no servidor por perfil de cliente e por permissão interna |
| API | `src/app/api/pedidos/[id]/confirmar/route.ts` | Endpoint Next.js que usa os serviços acima |
| Testes | `tests/regras-criticas.test.ts` | 14 testes contra PostgreSQL real cobrindo os critérios de aceite da seção 15 |

## Garantias que os testes comprovam

- 50 compras simultâneas disputando 10 unidades: exatamente 10 confirmam, 40 recebem "estoque insuficiente".
- Pedido que não cabe não deixa nada meio reservado.
- FEFO: sai primeiro o lote que vence antes; lote com menos de 30 dias de validade não é vendido.
- SKU sem liberação regulatória não é reservado.
- Empresa B não confirma nem enxerga pedido da empresa A, mesmo sabendo o id e mesmo com consulta sem filtro.
- Perfil "consulta" não cria pedido.
- Reenvio com a mesma chave de idempotência não reserva em dobro.
- Cancelamento libera a reserva.
- Movimentações e auditoria não podem ser alteradas nem apagadas.
- O banco recusa reservado > físico e produto liberado sem peso/dimensões.

## O que ainda falta (para o fornecedor)

- **Autenticação**: `src/server/auth/sessao.ts` é um ponto de integração vazio. Ligar ao provedor escolhido com Argon2id, MFA e cookies seguros.
- Telas do site, portal e painel, seguindo o protótipo.
- Cadastro e análise de clientes, upload privado de documentos.
- Transferências entre CDs, ajustes e inventário (o modelo já suporta).
- Integrações: frete (Frenet ou outro), pagamento, ERP/fiscal, e-mail.
- Job que libera reservas expiradas (`liberarReservasDoPedido` já existe; falta o agendador).
- CI/CD, ambientes, monitoramento, backups.

## Como rodar

Requisitos: Node.js 22+ e PostgreSQL 16+.

```bash
npm install
cp .env.example .env              # ajuste as URLs
createdb altis
npm run db:migrar                 # usa DATABASE_ADMIN_URL
npm test                          # recria o banco altis_teste e roda os testes
npm run dev                       # http://localhost:3000
```

A aplicação conecta com o papel `altis_app`, criado pela migração. **Troque a senha padrão** antes de qualquer
ambiente compartilhado. Esse papel não é superusuário — é isso que faz o RLS valer.

## Decisões técnicas

- **SQL puro + `pg`** em vez de ORM: as regras de concorrência e RLS ficam explícitas e auditáveis.
  Trocar por Prisma ou Drizzle depois é possível sem mudar o modelo.
- **Dinheiro em centavos** (`bigint`), nunca `float`.
- **Saldo nunca é alterado sem movimentação** correspondente.
- **Três barreiras contra venda acima do estoque**: trava de linha, ordem fixa de travamento (evita deadlock)
  e restrição `CHECK` no banco.
