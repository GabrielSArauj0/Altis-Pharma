# Altis Pharma — plataforma (Fase 1 + telas funcionais)

Base técnica da plataforma B2B descrita na *Especificação técnica e funcional v2.0*.
Tem as três telas do protótipo funcionando sobre um banco PostgreSQL real, com as regras
críticas de estoque e isolamento entre clientes testadas. Ainda **não é o sistema pronto para produção**:
veja "O que ainda falta".

## Telas

| Endereço | Quem usa | O que funciona |
| --- | --- | --- |
| `/` | Público | Catálogo sem preço, filtro por categoria, solicitação de cadastro com validação de CNPJ |
| `/entrar` | Todos | Login com Google/Firebase |
| `/portal` | Cliente | Catálogo com preço da tabela (ou de oferta) e estoque real, carrinho, pedido com reserva de estoque, **consulta de frete pelo WhatsApp**, **sino de avisos** (ofertas e mudanças de pedido), lista de pedidos e cancelamento |
| `/admin` | Equipe Altis | Indicadores, **pedidos aguardando Pix com o botão "Pix recebido"**, aprovação de pedidos grandes, **publicação de ofertas que avisam só clientes aprovados**, cadastro/edição de produtos e aprovação de cadastros |

## Consulta de frete, pedidos pelo WhatsApp e ofertas

1. O cliente fecha o carrinho: o pedido é gravado e o estoque reservado na hora.
2. O frete não é calculado na plataforma. Depois de registrar o pedido, o cliente pode abrir a consulta pelo WhatsApp no resumo da confirmação ou na lista de pedidos. A mensagem inclui número do pedido, produto, SKU, quantidade e CEP quando informado.
3. O cliente e a Altis combinam o frete e o prazo no WhatsApp. A Altis responde com a chave Pix. Quando o dinheiro cai, alguém marca **Pix recebido** no painel;
   o pedido vira "Confirmado" e o cliente é avisado no sino.
4. Ofertas publicadas no painel aparecem no sino de **todos os clientes com cadastro aprovado** (e só deles).
   Com produto e preço, o preço de oferta já vale no carrinho até o fim da validade.

O link `wa.me` abre uma conversa preenchida e não envia mensagens automaticamente. O número é configurado em `ALTIS_WHATSAPP`; basta preencher a variável e reiniciar a aplicação. A montagem da mensagem e do link está centralizada em `src/server/pedidos/whatsapp.ts`, como ponto de troca futuro para um chatbot externo. O chatbot e qualquer automação ficam fora desta entrega.

## Regras garantidas por testes (50 testes, PostgreSQL real)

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
npm test                          # recria o banco altis_teste e roda os testes
npm run build && npm start        # http://localhost:3000
```

Configure o Firebase Authentication e entre por Google em `/entrar`. A conta de cliente precisa solicitar cadastro e ser aprovada pela equipe Altis antes de comprar.

## Ofertas e campanhas por e-mail

O painel interno permite criar campanhas com vários produtos e preços promocionais, programar a publicação, editar ou cancelar campanhas ainda agendadas e consultar os totais de envio. A publicação cria ofertas que entram automaticamente na seção **Ofertas do Dia** do portal. A lista de destinatários é formada no momento em que a campanha começa, usando empresas aprovadas com consentimento promocional ativo; a remoção do consentimento antes do envio cancela o destinatário.

O envio usa a API real do Resend e exige configuração no ambiente de produção:

1. Verifique no Resend o domínio/endereço remetente e configure `RESEND_API_KEY` e `RESEND_FROM_EMAIL`.
2. Defina `APP_BASE_URL` para a URL pública HTTPS do portal.
3. Defina um valor aleatório forte em `CRON_SECRET` e configure um scheduler externo para chamar `POST /api/cron/campanhas` com `Authorization: Bearer <CRON_SECRET>` a cada minuto. O processo envia até 50 destinatários por campanha a cada execução.
4. Cadastre no Resend o webhook `https://<dominio>/api/webhooks/resend`, habilite eventos `email.delivered`, `email.bounced` e `email.complained`, e configure o segredo em `RESEND_WEBHOOK_SECRET`.
5. Aplique as migrações com `npm run db:migrar` antes de iniciar a aplicação.

O consentimento começa desmarcado no cadastro e pode ser alterado no portal. O link assinado no e-mail permite cancelar a inscrição sem login. Envios são registrados por destinatário e usam chave de idempotência estável por campanha/destinatário; falhas e eventos do Resend ficam no histórico. A plataforma não envia nada até as credenciais, remetente verificado, webhook e scheduler estarem configurados.

O Resend aceita envio individual pela API e disponibiliza eventos via webhook. A fila desta aplicação faz o processamento em lotes e preserva a idempotência por destinatário; a chave do provedor é uma proteção adicional com janela temporal limitada. Verifique a política atual do provedor antes de alterar o intervalo de reprocessamento.

## O que ainda falta (para produção)

- Configuração externa Resend (chave, domínio remetente, webhook), scheduler e URL pública HTTPS.
- Testes com credenciais reais de envio e validação do domínio de produção.
- Nota fiscal (integração com ERP), upload de documentos do cadastro, Pix com baixa automática e WhatsApp Business API.
- Job de liberação de reservas não pagas em 3 dias (`liberarReservasDoPedido` já existe), CI/CD, monitoramento e backups.

## Estrutura

```
db/migrations/        esquema, RLS, regras append-only
scripts/              migrar.ts; fixtures de teste ficam restritas ao banco *_teste
src/server/           regras de negócio (independem das telas)
  auth/               sessão e permissões
  estoque/            reserva FEFO com trava de linha
  pedidos/            carrinho → pedido, confirmação, cancelamento, mensagem do WhatsApp
  ofertas/            ofertas, campanhas e sino de avisos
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
# altis-pharma-platform
