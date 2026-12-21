# Altis Pharma — plataforma (Fase 1 + telas funcionais)

Base técnica da plataforma B2B descrita na *Especificação técnica e funcional v2.0*.
Tem as três telas do protótipo funcionando sobre um banco PostgreSQL real, com as regras
críticas de estoque e isolamento entre clientes testadas. Ainda **não é o sistema pronto para produção**:
veja "O que ainda falta".

## Telas

| Endereço | Quem usa | O que funciona |
| --- | --- | --- |
| `/` | Público | Catálogo sem preço, filtro por categoria, solicitação de cadastro com validação de CNPJ |
| `/entrar` | Todos | Login de teste com dois usuários de demonstração (cliente e equipe Altis) |
| `/portal` | Cliente | Catálogo com preço da tabela (ou de oferta) e estoque real, carrinho, frete pelo CEP, pedido com reserva de estoque, **botão que envia o pedido ao WhatsApp da Altis**, **sino de avisos** (ofertas e mudanças de pedido), lista de pedidos e cancelamento |
| `/admin` | Equipe Altis | Indicadores, **pedidos aguardando Pix com o botão "Pix recebido"**, aprovação de pedidos grandes, **publicação de ofertas que avisam só clientes aprovados**, estoque por CD e lote, liberação/bloqueio de SKU, aprovação de cadastros |

## Pagamento pelo WhatsApp e ofertas

1. O cliente fecha o carrinho: o pedido é gravado e o estoque reservado na hora.
2. Aparece o botão **Enviar no WhatsApp**, que abre o WhatsApp do cliente com a mensagem pronta
   (cliente, CNPJ, itens, frete, total, CEP) para o número em `ALTIS_WHATSAPP`.
3. A Altis responde com a chave Pix. Quando o dinheiro cai, alguém marca **Pix recebido** no painel;
   o pedido vira "Confirmado" e o cliente é avisado no sino.
4. Ofertas publicadas no painel aparecem no sino de **todos os clientes com cadastro aprovado** (e só deles).
   Com produto e preço, o preço de oferta já vale no carrinho até o fim da validade.

O link do WhatsApp (wa.me) é gratuito e não exige conta na Meta. Para a Altis receber pedidos ou mandar
ofertas pelo WhatsApp automaticamente, o próximo passo é a WhatsApp Business API (tem custo por conversa e,
para ofertas, exige consentimento do cliente pela LGPD; a coluna `empresa.aceita_ofertas_externas` já existe).

## Regras garantidas por testes (49 testes, PostgreSQL real)

- 50 compras simultâneas disputando 10 unidades: exatamente 10 confirmam.
- Pedido sai de um único CD que tenha todos os itens; se nenhum tiver, nada é gravado.
- Preço vem sempre da tabela da empresa no servidor; o navegador não manda preço.
- FEFO: sai primeiro o lote que vence antes; lote com menos de 30 dias não é vendido.
- SKU bloqueado não aparece no site nem entra em pedido.
- Empresa B não vê nem confirma pedido da empresa A, mesmo com consulta sem filtro (RLS).
- Reenvio com a mesma chave (clique duplo) não cria pedido duplicado.
- Cancelamento devolve a reserva ao estoque.
- Cliente não acessa ações do painel; funcionário sem a permissão específica também não.
- Liberação de SKU e decisão de cadastro exigem justificativa e ficam na auditoria.
- Cookie de sessão adulterado é recusado; usuário desativado perde acesso na hora.
- A mensagem do WhatsApp traz cliente, itens e total corretos; outra empresa não gera o link de um pedido que não é dela.
- Só funcionário com permissão marca "Pix recebido"; pedido grande precisa ser aprovado antes.
- Oferta avisa apenas empresas aprovadas; uma empresa não vê os avisos da outra; encerrar a oferta volta o preço de tabela.
- Movimentações e auditoria não podem ser alteradas nem apagadas.

## Como rodar

Requisitos: Node.js 22+ e PostgreSQL 16+.

```bash
npm install
cp .env.example .env              # ajuste as URLs e o SESSION_SECRET
createdb altis
npm run db:migrar                 # usa DATABASE_ADMIN_URL
npm run db:seed                   # dados fictícios de demonstração
npm test                          # recria o banco altis_teste e roda os 49 testes
npm run build && npm start        # http://localhost:3000
```

Entre em `/entrar` e escolha **Cliente — Ana** ou **Equipe Altis — Carla**.

## O que ainda falta (para o fornecedor)

- **Login real** (e-mail, senha Argon2id, verificação em duas etapas, recuperação de senha).
  O login de teste (`/api/dev/entrar`) só existe com `ALLOW_DEV_LOGIN=true` e deve ser **removido** antes de produção.
  `src/server/auth/sessao.ts` já lê o perfil do banco a cada requisição; só o jeito de criar o cookie muda.
- **Frete real**: `src/server/logistica/frete.ts` é uma simulação com valores fictícios. Trocar pela API do agregador (ex.: Frenet).
- **Nota fiscal** (integração com ERP), **upload de documentos** do cadastro, **e-mails**.
- Opcional: Pix com QR Code e baixa automática; WhatsApp Business API para receber pedidos e enviar ofertas sem depender do toque do cliente.
- Módulos marcados como "em breve" no menu: financeiro, documentos fiscais, usuários da empresa,
  produtos e preços, pedidos (lado Altis), transferências entre CDs, auditoria.
- Job que libera reservas não pagas em 3 dias (`liberarReservasDoPedido` já existe).
- Limite de tentativas e captcha no cadastro público, CI/CD, monitoramento, backups.

## Estrutura

```
db/migrations/        esquema, RLS, regras append-only
scripts/              migrar.ts, seed.ts (dados de demonstração)
src/server/           regras de negócio (independem das telas)
  auth/               sessão e permissões
  estoque/            reserva FEFO com trava de linha
  pedidos/            carrinho → pedido, confirmação, cancelamento, mensagem do WhatsApp
  ofertas/            ofertas e sino de avisos
  catalogo/  admin/  cadastro/  logistica/
src/app/              telas (Next.js) e rotas da API
src/components/       partes das telas
tests/                testes contra PostgreSQL real
```

## Decisões técnicas

- **SQL puro + `pg`** em vez de ORM: concorrência e RLS ficam explícitas e auditáveis.
- **Dinheiro em centavos** (`bigint`). **Saldo nunca muda sem movimentação** registrada.
- **Três barreiras contra venda acima do estoque**: trava de linha, ordem fixa de travamento e restrição `CHECK` no banco.
- A aplicação conecta com o papel `altis_app` (não é superusuário), por isso o RLS vale. **Troque a senha padrão.**
