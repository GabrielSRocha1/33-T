# TREE — integrações

## Como a TREE classifica cada operação

| Classe | Significado | Onde aparece |
|---|---|---|
| **LOCAL** | Executada integralmente pela TREE: cadastro, autenticação, razão de contas, Pix e transferências entre contas TREE, painel, auditoria | Selo "Operação local" |
| **SANDBOX** | Resposta simulada por adaptador interno; nenhuma instituição real é acionada | Selo "Sandbox" e avisos nas telas e comprovantes |
| **Integração real homologada** | Testada e aprovada com o parceiro | **Nenhuma até o momento** |
| **Pendente de credenciais** | Porta definida, aguardando chave e homologação | `GET /api/integrations/status` e painel › Parceiros |

O campo `mode` é gravado em cada transação, cartão, posição, proposta e apólice. O backend nunca grava `LOCAL` ou `LIVE` em algo que foi simulado.

## Portas e adaptadores

Arquivo: `backend/src/integrations/adapters.ts`. Cada área tem uma interface (porta) e um adaptador sandbox. Para integrar um parceiro, implemente a interface e registre a classe em `integrations`.

| Porta | Métodos | Adaptador ativo | Variável | Situação |
|---|---|---|---|---|
| `BankingPort` | `pixOut`, `tedOut`, `payBill`, `lookupPixKey` | Sandbox; **Asaas** se houver chave | `ASAAS_API_KEY` | Asaas implementado (`/transfers`, `/bill`), **não homologado nem executado** |
| — | contas e cartões BaaS | — | `BAASIC_API_KEY` | Baasic: aguardando documentação e credenciais; sem adaptador |
| `KycPort` | `createCheck` | Sandbox | `KYC_PROVIDER_API_KEY` | Provedor a definir |
| `CardProcessorPort` | `issue`, `authorize` | Sandbox | `CARD_PROCESSOR_API_KEY` | A definir |
| `BrokerPort` | `placeOrder`, `redeem` | Sandbox | `INVESTMENT_BROKER_API_KEY` | A definir |
| `CreditPort` | `analyze`, `formalize` | Sandbox | `CREDIT_PROVIDER_API_KEY` | A definir |
| `InsurerPort` | `quote`, `issuePolicy` | Sandbox | `INSURER_GATEWAY_API_KEY` | A definir |
| `AcquirerPort` | `authorize` | Sandbox | `ACQUIRER_API_KEY` | A definir |
| `NotifierPort` | `send` (e-mail, SMS) | Sandbox | `SMTP_URL`, `SMS_PROVIDER_API_KEY` | A definir |

## O que falta para cada integração virar real

1. Contrato e credenciais de sandbox do parceiro.
2. Adaptador implementando a porta (o do Asaas já existe e precisa ser validado).
3. **Webhooks de confirmação.** Hoje as chamadas são síncronas. Pix recebido, liquidação de boleto, resultado de KYC e status de cartão chegam por webhook nos provedores reais; será preciso criar os endpoints, validar assinatura e tratar idempotência.
4. Conciliação entre o razão TREE e o saldo no provedor.
5. Roteiro de homologação do parceiro e, só então, marcar o parceiro como `HOMOLOGATED` no painel (a ação é auditada).

## Atenção ao ligar o Asaas

Com `ASAAS_API_KEY` definida, Pix e TED para chaves externas e pagamento de boletos passam a chamar a API do Asaas e a transação é gravada como `LIVE` (rotulada na interface como "Integração não homologada"). Use apenas a chave de **sandbox do Asaas** (`ASAAS_BASE_URL=https://api-sandbox.asaas.com/v3`) até concluir a homologação. A chamada ocorre dentro da transação do banco: se o provedor recusar, o débito é desfeito.

## Regulatório

Este software não confere autorização para operar. A oferta de conta de pagamento, crédito, investimentos e seguros no Brasil depende de parceiros autorizados (BaaS, correspondente bancário, distribuidora, corretora de seguros) ou de autorização própria, além de políticas de PLD/FT, LGPD e atendimento. Essa definição precisa ser feita com assessoria jurídica e com os parceiros antes de abrir para clientes reais.
