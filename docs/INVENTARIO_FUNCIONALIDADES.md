# Inventário de funcionalidades e páginas — TREE × PicPay

> Documento de referência para planejar a cobertura funcional do app. Descreve **todas as telas (rotas) e funcionalidades do frontend do TREE** existentes hoje, com descrição detalhada de cada página, e em seguida faz o **comparativo com as categorias de funcionalidades de um app como o PicPay**, marcando o que já existe, o que falta e o que está fora de escopo.
>
> Gerado em 18/11/2026. Baseado na leitura direta do código em `frontend/src/`.

---

## Como ler este documento

- **Parte 1 — Rotas e páginas do TREE:** inventário completo das telas que existem hoje, agrupadas por área. Cada página tem rota, arquivo, propósito, estados e lista de funcionalidades/subtelas (modais, bottom sheets e fluxos de tela cheia).
- **Parte 2 — Painel administrativo:** as 11 telas internas da equipe.
- **Parte 3 — Componentes e fluxos transversais:** peças reutilizadas em várias telas.
- **Parte 4 — Comparativo com o PicPay:** inventário por categoria, com status `✅ Tem`, `🟡 Parcial`, `❌ Falta`, `⚪ Fora de escopo`.

**Convenção de "modos" usada no app inteiro:**
- **Operação local (`LOCAL`)** — movimenta de verdade o razão interno da TREE (ex.: Pix entre contas TREE).
- **Sandbox (`SANDBOX`)** — simulado por adaptador interno; nenhuma instituição externa é acionada.
- **Homologada (`HOMOLOGADA`)** — integração real testada com o parceiro (nenhuma hoje).

---

# Parte 1 — Rotas e páginas do aplicativo do cliente

Roteamento em `frontend/src/App.tsx` (HashRouter). Rotas do cliente ficam dentro de um `Guard` que exige sessão; as transacionais ainda exigem **KYC aprovado + conta aberta** (componente `NeedAccount`).

### Mapa de rotas

| Rota | Arquivo | Página | Acesso |
|---|---|---|---|
| `/` | `pages/Auth.tsx` | Abertura / redirecionamento | Público |
| `/entrar` | `pages/Auth.tsx` | Login do cliente | Público |
| `/cadastro` | `pages/Auth.tsx` | Cadastro (abrir conta) | Público |
| `/recuperar` | `pages/Auth.tsx` | Recuperação de senha | Público |
| `/admin/entrar` | `pages/Auth.tsx` | Login da equipe | Público |
| `/inicio` | `pages/Home.tsx` | Início (dashboard) | Sessão |
| `/kyc` | `pages/Kyc.tsx` | Verificação de identidade | Sessão |
| `/contas` | `pages/Accounts.tsx` | Contas PF/PJ e chaves Pix | Sessão |
| `/extrato` | `pages/Accounts.tsx` | Extrato e comprovantes | KYC + conta |
| `/pagar` | `pages/Pay.tsx` | Pagar e transferir (Pix/TED/boleto/agendados) | KYC + conta |
| `/pix-cartao` | `pages/PixCard.tsx` | Fazer Pix com cartão de crédito | KYC + conta |
| `/metodos-pagamento` | `pages/PixCard.tsx` | Métodos de pagamento (cartões + Open Finance) | Sessão |
| `/receber` | `pages/Pay.tsx` | Receber (cobranças Pix com QR) | KYC + conta |
| `/recarga` | `pages/Recharge.tsx` | Recarga de celular | KYC + conta |
| `/social` | `pages/Social.tsx` | Social (perfil @, pagar por @, feed, dividir conta, vaquinha) | KYC + conta |
| `/indicar` | `pages/Referral.tsx` | Indique e ganhe (indicação com bônus) | KYC + conta |
| `/cobrar-link` | `pages/PaymentLinks.tsx` | Link de pagamento (cobrança por link) | KYC + conta |
| `/rendimento` | `pages/Yield.tsx` | TREE Rende (rendimento automático do saldo) | KYC + conta |
| `/loja` | `pages/Store.tsx` | Loja e Cashback | KYC + conta |
| `/cripto` | `pages/Crypto.tsx` | Cripto (compra/venda e carteira) | KYC + conta |
| `/pontos` | `pages/Points.tsx` | TREE Pontos (programa de pontos e cupons) | KYC + conta |
| `/novidades` | `pages/News.tsx` | Central de novidades | Sessão |
| `/cofrinhos` | `pages/Vaults.tsx` | Cofrinhos (reserva com rendimento) | KYC + conta |
| `/cartoes` | `pages/Cards.tsx` | Cartões (físico/virtual/empresarial) | KYC + conta |
| `/investimentos` | `pages/Invest.tsx` | Investimentos | KYC + conta |
| `/credito` | `pages/Credit.tsx` | Crédito | KYC + conta |
| `/seguros` | `pages/Insurance.tsx` | Seguros | KYC + conta |
| `/maquininhas` | `pages/Pos.tsx` | Maquininhas (POS) | KYC + conta PJ |
| `/atendimento` | `pages/More.tsx` | Atendimento (chamados + FAQ) | Sessão |
| `/notificacoes` | `pages/More.tsx` | Notificações | Sessão |
| `/perfil` | `pages/More.tsx` | Perfil e segurança | Sessão |
| `/admin/*` | `admin/Admin.tsx` | Painel administrativo (11 telas) | Equipe |

---

## 1. Autenticação e entrada (`/`, `/entrar`, `/cadastro`, `/recuperar`, `/admin/entrar`)

Arquivo: `pages/Auth.tsx`. Todas usam um layout comum (`Frame`) com a marca TREE, fundo em degradê e o selo "ambiente de homologação".

### 1.1 Abertura (`/`)
Rota índice. Redireciona conforme o estado da sessão: visitante → login; cliente sem KYC → `/kyc`; cliente aprovado → `/inicio`; equipe → `/admin`. Rota coringa `*` cai aqui.

### 1.2 Login do cliente (`/entrar`)
- Entrada por **e-mail ou CPF** + senha, com botão de mostrar/ocultar senha.
- **Fluxo MFA:** se a conta tiver verificação em duas etapas, pede o código TOTP de 6 dígitos (tela `mfa/login`).
- **Confirmação de contatos pendente:** se o login retornar `VERIFICATION_REQUIRED`, abre o passo de confirmação de e-mail/telefone (ver 1.3).
- **Credenciais de demonstração:** em ambiente demo, botões que preenchem os logins fictícios (Ana / Bruno), e botão "Restaurar dados iniciais da demonstração".
- Links: "Esqueci minha senha", "Abrir conta" e "Acesso da equipe".

### 1.3 Cadastro / abrir conta (`/cadastro`)
Assistente em 3 etapas:
1. **Dados** — nome completo, CPF (com máscara e validação), data de nascimento (exige 18+), e-mail, telefone com DDD, senha forte + confirmação, e aceite dos Termos/LGPD. Validação campo a campo.
2. **Confirmar contatos** — códigos de 6 dígitos para e-mail e telefone, com reenvio. Em sandbox, o código é exibido na própria tela.
3. Encaminha automaticamente para **KYC**.

### 1.4 Recuperação de senha (`/recuperar`)
Dois passos: informar e-mail → receber código (exibido em sandbox) → digitar código + nova senha forte. Redireciona ao login.

### 1.5 Login da equipe (`/admin/entrar`)
Mesma base do login, porém só com e-mail corporativo; bloqueia o acesso se a conta não for de staff e redireciona para `/admin`.

---

## 2. Início / dashboard (`/inicio`)
Arquivo: `pages/Home.tsx`. Carrega de `GET /dashboard`.

- **Cabeçalho personalizado:** avatar com iniciais, saudação por horário, sino de **notificações** com contador de não lidas.
- **Faixa de KYC:** se o KYC não estiver aprovado, mostra o status e um botão "Continuar" para `/kyc`.
- **Cartão de saldo:** saldo total com botão de **ocultar/mostrar valores**, lista de contas (PF/PJ) com saldo individual, e 4 **ações primárias** (Pix, Transferir, Pagar, Receber).
- **Atalhos secundários:** Pix com cartão, Cartões, Investir, Crédito, Seguros, Maquininha, Extrato, Contas.
- **Indicadores (stats):** investido, cartões ativos, crédito em aberto, apólices — cada um linka para a área.
- **Gráficos:** entradas e saídas dos últimos 6 meses (barras) e lista das últimas movimentações (abre comprovante).

---

## 3. Verificação de identidade — KYC (`/kyc`)
Arquivo: `pages/Kyc.tsx`. Carrega de `GET /kyc`.

- **Estados da tela:** aprovado (libera abrir conta), reprovado (com motivo + link ao atendimento), em análise, e editável (assistente).
- **Assistente (wizard) em 5 passos:**
  1. Documento — frente (upload de foto/PDF, redução automática de imagem).
  2. Documento — verso.
  3. Selfie (câmera do dispositivo ou upload; imagem de teste em sandbox).
  4. **Prova de vida** com 3 desafios guiados (olhar, virar o rosto, sorrir), por câmera ou "modo de teste".
  5. Revisar e enviar para análise.
- **Captura por câmera** real via `getUserMedia`, com oval-guia e fallback para upload/imagem sintética.
- **Painel lateral:** situação (status, provedor, score demonstrativo, biometria facial, datas), checklist dos itens, e histórico/acompanhamento.
- **Correção solicitada:** mostra o motivo e permite reenviar o item.
- **Simular resultado (sandbox):** quando em análise, botões para aprovar/reprovar/pedir correção sem usar o painel admin.

---

## 4. Contas (`/contas`) e Extrato (`/extrato`)
Arquivo: `pages/Accounts.tsx`.

### 4.1 Contas (`/contas`)
- **Cartões de conta** PF e PJ: titular, CNPJ (se PJ), saldo, banco/agência/conta, botão **copiar dados bancários**, atalhos (extrato, pagar) e **depósito de teste** (sandbox, até R$ 100 mil).
- **Abrir conta PF** (após KYC aprovado) e **abrir conta PJ** (modal com CNPJ validado, razão social, nome fantasia, atividade e faturamento).
- **Chaves Pix por conta:** listar, copiar, excluir e **cadastrar** nova chave (EVP/CPF/CNPJ/e-mail/celular, conforme PF/PJ).

### 4.2 Extrato (`/extrato`)
- **Filtros:** conta, período (de/até), sentido (entradas/saídas) e tipo de operação.
- **Resumo:** saldo, total de entradas e de saídas.
- **Lista de movimentações** com ícone de sentido, descrição, badge de modo e valor.
- **Comprovante** (modal) com situação, data, origem/destino, contraparte, autenticação e aviso de modo — com **copiar** e **imprimir/PDF**.
- **Exportar CSV** do extrato filtrado.

---

## 5. Pagar e transferir (`/pagar`) e Receber (`/receber`)
Arquivo: `pages/Pay.tsx`. Abas controladas por querystring `?aba=`.

### 5.1 Aba Pix
- **Faixa "Meus cartões pra fazer Pix"** (atalho para `/pix-cartao` e `/metodos-pagamento`).
- **Favoritos do Pix** (salvos no dispositivo por usuário): avatares com estrela, gerenciar/remover.
- **Meus contatos:** destinatários recentes derivados do histórico de transações.
- **Minhas chaves:** chaves Pix do próprio usuário, com copiar.
- **Formulário:** conta de origem; modo **Chave Pix** ou **Pix Copia e Cola / QR**; valor; descrição; **agendamento** (data futura).
- **Leitor de QR Code** (câmera) integrado.
- **Confirmação** com dados do destinatário (lookup via `/pix/lookup`), natureza (local/sandbox) e opção de salvar como favorito.
- **Pix Automático** e **Outras ações** embutidos ao final (ver seção 6).

### 5.2 Aba Transferência (TED/entre bancos)
- Destinatário "para mim" ou "para outra pessoa".
- **Seletor de instituição financeira** (modal de busca por nome/código — SPB completo, com TREE 000 para operação local).
- Agência + conta + dígito verificador, tipo de conta (corrente/poupança), nome do favorecido, chave/documento.
- Validação em tempo real, confirmação e **agendamento**.

### 5.3 Aba Boletos e contas
- Linha digitável de **boleto bancário (47 dígitos)** ou **conta de consumo/arrecadação (48 dígitos)**.
- Exemplos clicáveis para teste.
- **Consulta** (beneficiário, vencimento, valor) e pagamento, com valor editável quando o código não traz valor, e **agendamento**.

### 5.4 Aba Agendados
- Tabela de pagamentos agendados com status.
- Ações: **executar agora** (sandbox) e **cancelar**.

### 5.5 Receber (`/receber`)
- **Nova cobrança Pix:** conta, valor, descrição → gera **QR Code (BR Code EMV com CRC válido)**.
- Lista de cobranças com status e pagador.
- Modal da cobrança com QR, código **copia e cola**, cancelar e **simular pagamento** (sandbox).

---

## 6. Pix Automático, Limites e Contatos de confiança
Arquivo: `pages/PixAuto.tsx`. Renderizado dentro da aba Pix (`PixAutomaticos` + `PixExtraActions`). Dados ficam no dispositivo (sandbox).

- **Meus Pix Automáticos:** vitrine de novidade quando vazio; lista com categoria (luz/água/internet/assinaturas/outros), periodicidade (mensal/semanal), valor (fixo ou variável) e próxima data. Cadastro por leitura de QR/código ou manual, com remoção.
- **Página explicativa** do Pix Automático (tela cheia com benefícios).
- **Meus Limites (tela cheia):** limites por categoria — para pessoas (dia/noite), para empresas, Pix Automático, Pix Agendado, Pix Saque e Troco (dia/noite) — com editor de valores e aviso de análise de até 24h.
- **Contatos de confiança / autorizados:** cadastro por **chave Pix** (CPF/CNPJ, celular, e-mail, aleatória, com recentes) ou por **dados bancários**; confirmação com dados mascarados; **autenticação biométrica** simulada; definição de **valor máximo**; edição, alteração/redução de limite e remoção; estado "cadastro em andamento (24h)".
- **Gestão de horários** (modo noturno) — modal.
- **Outras ações:** "Meus limites Pix" e **Contestar Pix** (hub de contestação/disputa com registro e listagem).

---

## 7. Fazer Pix com cartão (`/pix-cartao`) e Métodos de pagamento (`/metodos-pagamento`)
Arquivo: `pages/PixCard.tsx`.

### 7.1 Fazer Pix com cartão (`/pix-cartao`)
- **Seus cartões** (salvos no dispositivo): adicionar, selecionar, remover.
- Conta TREE de **liquidação**.
- Fluxo: selecionar cartão → **ler QR Code** → confirmar dados do Pix → **pagar com cartão** (processado pelo razão interno em sandbox).
- Comprovante ao final.

### 7.2 Métodos de pagamento (`/metodos-pagamento`)
- **Carrossel de cartões** cadastrados (bandeira detectada por BIN, validação de Luhn, validade e CVV), com remoção.
- **Assistente passo a passo** de adição de cartão (número → nome → validade → CVV) com prévia 3D (frente/verso) e detecção de duplicados.
- **Conectar meus bancos (Open Finance, demonstração):** intro com vantagens → escolha do banco (destaques + busca em todo o SPB) → animação de conexão → conclusão. Lista de **bancos conectados** com desconectar.

---

## 8. Cartões (`/cartoes`)
Arquivo: `pages/Cards.tsx`. Carrega de `GET /cards`.

- **Estado vazio:** pedir **cartão físico** ou **digital**; estado "esperando a análise do pedido".
- **Pedido de cartão virtual (telas cheias):** intro → **criar PIN (4 dígitos)** → **confirmar PIN** → cartão criado (tela de dados/gestão).
- **Pedido de cartão físico (gate "Solicite seu cartão físico"):** tela com cartão em destaque e a regra _"coloque R$ 50 no Cofrinho do Cartão ou R$ 200 na sua Conta"_ (esse valor não é taxa; no Cofrinho já vira limite). Três ações: **Colocar dinheiro no Cofrinho do Cartão** → abre direto a tela **"Guarde no Cofrinho do cartão e ganhe Limite Extra"** (coleta o valor, bônus 1.1x teto R$ 500, com desvio para Pix do cofrinho se faltar saldo) → segue para o **fluxo normal** de pedido (renda → endereço → vencimento → confirmação → biometria → validação facial → "Analisando seu pedido"); **Colocar dinheiro na Conta** → página **"Trazer saldo pro TREE"** (`/adicionar-dinheiro`: copiar chave Pix, **adicionar com cartão de crédito** — fluxo valor → forma de pagamento → parcelas 1–12x com juros → "Limite insuficiente" se o limite não cobrir, rota `POST /cards/:id/cash-in` —, trazer de outro banco, portabilidade de salário, boleto e TED); **Usar cartão virtual** → fluxo **"Adicionar à Carteira do celular"** (lista o cartão virtual _"Final XXXX · Crédito e débito"_ com botão **Adicionar à Carteira** → autenticação por digital `CardAuthSheet` → diálogo escuro estilo carteira do sistema com _Cancelar_ / _Adicionar à Carteira_; marca o cartão como adicionado, persistido por usuário; se não houver cartão virtual, oferece **Criar cartão virtual**). O **cartão só é criado na aprovação** (~1 min, `CardRequestWatcher`), que então aplica o valor escolhido no Cofrinho (vira limite). O cartão físico é emitido com limite **R$ 0** e o limite é construído pelo Cofrinho.
- **Carrossel de cartões** com face do cartão (físico/virtual/empresarial, débito/crédito/múltiplo, contactless).
- **Painel do cartão:**
  - Situação, modo de emissão, **limite de crédito/disponível** (com barra de uso), limite diário.
  - **Ver dados** do cartão virtual (PAN/CVV), **bloquear/desbloquear**, **cancelar**.
  - **Ativar cartão físico** pelos 4 últimos dígitos.
  - Aba **Limites e controles:** limite diário, toggles de **aproximação (NFC)** e **compras online**, e **simular compra** (sandbox).
  - **Aumentar o Limite do meu Cartão Virtual** (cartão virtual com crédito, ativo) — abre o hub **"Quero mais limite"**: _"Seu limite atual R$ X"_, barra de progresso até a **meta** (toque leva a _"Qual limite você quer alcançar?"_) e a lista **"O que pode aumentar seu limite agora"**: **Confirme sua renda** → tela _"Escolha como deseja comprovar sua renda"_ (Conectar seus principais bancos, Imposto de Renda, Carteira de Trabalho, Portabilidade de salário); **Conecte suas contas** → tela _"Escolha uma conta para conectar"_ (busca + Banco Inter PF _recomendado_, Nubank, Mercado Pago, Bradesco, Usar outra conta) → **Continuar com [Banco]** → tela de **consentimento** (motivo, dados conectados, prazo "conectado até que você altere", termos, _Ir para [Banco]_ / _Detalhes da conexão_) → tela de **redirecionamento** _"Estamos te levando pro [Banco]"_ (Open Finance, simulado); **Aumento automático** (toggle simulado); e **Cofrinho do Cartão** → abre direto a tela de guardar. Dois caminhos para o Cofrinho: pela **meta** → **"Qual limite você quer alcançar?"** (input + chips +R$200/+R$400/+R$600, meta persistida por cartão) → **"Meta atualizada!"** (tela verde de confirmação) → intro **"Aumente seu limite guardando no Cofrinho do Cartão"** (Pular / Ativar agora) → guardar; ou pela ação **Cofrinho do Cartão** → direto em guardar. Tela **"Guarde no Cofrinho do cartão e ganhe Limite Extra"** — valor a guardar, saldo disponível (fica vermelho se exceder), resumo _Limite atual_ / _Valor a ser guardado_ / _1.1x de Limite Extra_ (bônus de 10%, teto R$ 500 com selo **Máximo**) / _Seu novo limite_; (4) se faltar saldo, sheet "Você precisa adicionar dinheiro" → (5) intro **"Receba Pix direto no cofrinho"** + (6) **"Chave Pix do seu cofrinho"** com QR Code (compartilhar/copiar/salvar). Guardar debita a conta e aumenta `creditLimit` (valor + bônus); o saldo rende 102% do CDI após 30 dias. Rota `POST /cards/:id/secure-limit`.
  - Aba **Histórico de compras.**
  - Aba/botão **Faturas** (crédito) → abre a página em tela cheia **"Minhas faturas"**: chip do mês, **"Fatura aberta R$ X"** com "Fecha em …" e ocultar valor (olho), **Pagar fatura**/**Parcelar** (se houver saldo em aberto) ou **Conhecer benefícios do cartão** (→ página **"Benefícios do cartão"**: _Troque pontos por ofertas_ (Programa Surpreenda → /pontos), banner **Pula compra**, grade **Experiências TREE** (Reserva de Restaurante, Cashback na Loja TREE, TREE Viagens, Ingressos), **Benefícios para compras** (**Cartão adicional** → fluxo _"Meus cartões adicionais"_ (0 de 2) → _"Pedir novo cartão adicional"_ → formulário _"Dados do cartão adicional"_ (nome/nascimento/CPF/apelido), persistido por usuário; Compra protegida…), **Assistências do cartão** (Central de ajuda, Central de Segurança) e **Promoções** com cashback por loja); seção **Lançamentos** (compras da fatura ou estado vazio "Nenhuma compra nessa fatura ainda" → _Aproveitar ofertas da Loja TREE_); e **Opções de fatura** (Próximas faturas, **Histórico de faturas** → lista todas com pagar/parcelar/antecipar, Data de vencimento "Todo dia 10", Central de ajuda).
- **Solicitar novo cartão** (modal): conta vinculada (PJ vira empresarial), tipo, função e endereço.

---

## 9. Investimentos (`/investimentos`)
Arquivo: `pages/Invest.tsx`. Abas: Catálogo, Minha carteira, Perfil do investidor.

- **Catálogo:** filtros por classe (renda fixa/variável) e por tipo; cards com tipo, isenção de IR, rentabilidade, mínimo, liquidez e **risco (1–5)**.
- **Detalhe do produto (modal):** coberturas/descrição, dados (rentabilidade, emissor, mínimo, liquidez, prazo, risco); **simulação** com aporte mensal e prazo (gráfico + IR + valor líquido); controle de **adequação ao perfil** (exige ciência de risco para produtos acima do perfil); conta de débito; **investir**.
- **Minha carteira:** aplicado, valor atual, resultado; **alocação por classe** (donut); posições com **resgate** (líquido de IR creditado na conta).
- **Perfil do investidor (suitability):** questionário com cálculo de perfil (Conservador/Moderado/Arrojado) e risco máximo adequado.

---

## 10. Crédito (`/credito`)
Arquivo: `pages/Credit.tsx`. Abas: Simular e solicitar, Propostas, Contratos.

- **Simular e solicitar:** lista de linhas de crédito (taxa a.m., público PF/PJ, limite, prazo, se exige garantia); **simulação** com valor e prazo (parcela, total, **CET**, IOF estimado) e **cronograma Tabela Price**; envio de **proposta** (conta de recebimento, finalidade, renda, garantia quando exigida).
- **Propostas:** lista com status, parecer; em análise, simular aprovação/reprovação (sandbox) ou cancelar; aprovada → **revisar e assinar contrato** (minuta de CCB demonstrativa + aceite) → valor creditado.
- **Contratos:** tabela de contratos com saldo devedor; detalhe com **cronograma de parcelas** (pagas/a vencer).

---

## 11. Seguros (`/seguros`)
Arquivo: `pages/Insurance.tsx`. Abas: Catálogo e cotação, Propostas, Minhas apólices.

- **Catálogo:** cards por tipo (saúde, vida, auto, residencial, empresarial, predial, galpões, cargas, carta verde, operações financeiras, equipamentos) com público e preço "a partir de".
- **Cotação (modal):** coberturas; capital segurado/valor do bem, idade, plano (essencial/padrão/premium), informações adicionais → **comparação entre seguradoras** (3 ofertas, destaque "menor preço", prêmio mensal/anual, cobertura, franquia, assistência) → escolher oferta vira proposta.
- **Propostas:** tabela; contratar (debitar 1ª parcela da conta) → emite apólice.
- **Minhas apólices:** cards com seguradora, número, vigência, cobertura, prêmio, coberturas e **cancelar**.

---

## 12. Maquininhas / POS (`/maquininhas`)
Arquivo: `pages/Pos.tsx`. Exige **conta PJ**. Abas: Visão geral, Vender, Relatório de vendas, Recebíveis, Conciliação.

- **Cadastro de comerciante:** conta PJ de recebimento, nome do estabelecimento, ramo (MCC).
- **Visão geral:** indicadores (vendas, volume bruto, taxas MDR, a receber); minhas maquininhas; **solicitar máquinas POS** (modelo, quantidade, endereço) e lista de pedidos com "simular entrega" (sandbox).
- **Vender (sandbox):** maquininha, valor, débito/crédito, **parcelamento** com taxa por parcela, **NFC**; mostra MDR, líquido e prazo (D+1 / D+30 / parcelas); recibo da última venda (NSU, taxa, líquido).
- **Relatório de vendas:** resumo (qtd, bruto, taxas, líquido), por forma de pagamento, e lista de vendas.
- **Recebíveis:** **antecipação** (cota de custo e líquido hoje), **liquidação** (sandbox: vencidos / todos) e agenda de recebíveis.
- **Conciliação:** confronto vendas × taxas × agenda × créditos na conta, com indicador de fechamento e vendas por dia.

---

## 13. Atendimento, Notificações e Perfil (`/atendimento`, `/notificacoes`, `/perfil`)
Arquivo: `pages/More.tsx`.

### 13.1 Atendimento (`/atendimento`)
- **Meus chamados:** lista com assunto, categoria, status.
- **Novo chamado:** categoria, assunto, mensagem.
- **Conversa do chamado** (modal) estilo chat com a equipe; envio de mensagens; estado encerrado.
- **FAQ** com perguntas frequentes.

### 13.2 Notificações (`/notificacoes`)
- Lista de notificações (lida/não lida) e **marcar todas como lidas**.

### 13.3 Perfil e segurança (`/perfil`)
- **Dados pessoais:** editar nome e telefone; exibe CPF mascarado, e-mail, nascimento, KYC e perfil de investidor.
- **Alterar senha** (senha atual + nova forte).
- **MFA (verificação em duas etapas):** ativar (QR/segredo TOTP + código; em sandbox mostra o código atual) e desativar (com código).
- **Sessões ativas:** dispositivo, último acesso, encerrar sessão (e identificação da sessão atual).
- **Integrações e ambiente:** legenda de modos e tabela de áreas com provedor e modo ativo.
- **Sair da conta** e, em demo, **restaurar dados da demonstração**.

---

# Parte 2 — Painel administrativo (`/admin/*`)
Arquivo: `admin/Admin.tsx`. Acesso por RBAC (ADMIN, COMPLIANCE, SUPPORT); áreas com `ReadOnly` quando o papel não é ADMIN.

| Rota | Tela | O que faz |
|---|---|---|
| `/admin` | **Visão geral** | Indicadores (clientes, contas, saldo sob custódia, volume 30d), pendências (KYC, crédito, POS, chamados) e operações por tipo. |
| `/admin/usuarios` | **Usuários** | Busca/filtro por status; detalhe do cadastro (dados, contas, sessões, MFA); **bloquear/desbloquear** e **alterar papel** (ADMIN). |
| `/admin/kyc` | **Análise de KYC** | Filas por status; processo com score/biometria/prova de vida; **visualização auditada de documentos**; aprovar/reprovar/pedir correção com parecer. |
| `/admin/contas` | **Contas PF/PJ** | Consulta de contas e saldos; **bloquear/reativar** conta (ADMIN). |
| `/admin/operacoes` | **Operações** | Movimentações com filtro por tipo/status e identificação de origem (local/sandbox/integração). |
| `/admin/credito` | **Propostas de crédito** | Filas por status; detalhe (valor, parcelas, taxa, CET, finalidade, garantia, score sandbox); **aprovar/reprovar** com parecer. |
| `/admin/produtos` | **Produtos** | Catálogos de investimentos/seguros/crédito; **criar/editar/ativar/desativar** (ADMIN); formulário por tipo. |
| `/admin/parceiros` | **Parceiros e integrações** | CRUD de parceiros; situação técnica real de cada integração (lida do ambiente), com homologação. |
| `/admin/solicitacoes` | **Solicitações** | Pedidos de maquininha (aprovar/recusar, vincula terminais) e chamados de atendimento (responder/encerrar). |
| `/admin/relatorios` | **Relatórios** | Volume diário, novos cadastros, operações por origem; **exportar CSV**. |
| `/admin/auditoria` | **Logs de auditoria** | Trilha de ações (autor, papel, entidade, IP, detalhes) com filtro por ação. |

---

# Parte 3 — Componentes e fluxos transversais

Peças reutilizadas em várias telas (não são rotas, mas fazem parte do inventário funcional):

- **`NeedAccount`** (`pages/Accounts.tsx`) — porteiro que exige KYC aprovado e conta aberta (ou conta PJ) antes de liberar telas transacionais.
- **`ReceiptModal` / `TxList`** — comprovante padronizado e lista de transações, usados em Início, Extrato, Pagar e Pix com cartão.
- **`AccountPicker`** — seletor de conta de origem reutilizado em todos os fluxos financeiros.
- **`BankPicker` / `BankAvatar`** (`pages/BankPicker.tsx`) — busca de instituições do SPB (com logos oficiais e fallback de monograma); pseudo-banco TREE 000 para operação local.
- **`QrScannerModal` / `QrScanFullScreen`** (`pages/QrScanner.tsx`) — leitura de QR Pix por câmera, com lanterna, leitura de imagem da galeria e entrada manual "Copia e Cola".
- **`QrSvg`** — geração de QR Code (cobranças e setup de MFA).
- **`CardRequestWatcher`** — observador global que aprova o pedido de cartão e notifica.
- **Barra do Modo Criador / mapa de telas** (`src/Creator.tsx`) — apenas na pré-visualização, para navegar entre perfis e telas.

---

# Parte 4 — Comparativo com o PicPay (o que falta)

> **Importante:** não existe lista pública oficial de "todas as rotas do PicPay" — o app é proprietário, server-driven e muda com frequência. A tabela abaixo cobre as **categorias de funcionalidades** que um app no estilo PicPay oferece, para que nenhuma área fique de fora por esquecimento. Status: `✅ Tem` · `🟡 Parcial` · `❌ Falta` · `⚪ Fora de escopo`.

## 4.1 Conta, acesso e segurança

| Funcionalidade | Status | Observação |
|---|---|---|
| Cadastro com validação + confirmação de e-mail/telefone | ✅ Tem | `/cadastro` |
| Login por e-mail/CPF, recuperação de senha | ✅ Tem | `/entrar`, `/recuperar` |
| MFA (TOTP), sessões ativas | ✅ Tem | `/perfil` |
| KYC completo (docs, selfie, prova de vida) | ✅ Tem | `/kyc` |
| Conta PF e PJ, chaves Pix | ✅ Tem | `/contas` |
| Extrato, comprovantes, exportação | ✅ Tem | `/extrato` |
| Login por biometria do aparelho / PIN de app | ❌ Falta | Hoje só senha + MFA TOTP |
| Portabilidade de salário | ❌ Falta | — |

## 4.2 Pix e transferências

| Funcionalidade | Status | Observação |
|---|---|---|
| Pix por chave e Copia e Cola / QR | ✅ Tem | `/pagar` |
| TED/transferência para qualquer banco | ✅ Tem | `/pagar` aba Transferência |
| Agendamento de Pix/pagamentos | ✅ Tem | `/pagar` aba Agendados |
| Cobrança Pix (QR BR Code) | ✅ Tem | `/receber` |
| Pix Automático | ✅ Tem | `pages/PixAuto.tsx` |
| Limites de Pix (dia/noite) e contatos de confiança | ✅ Tem | `pages/PixAuto.tsx` |
| Fazer Pix com cartão de crédito | ✅ Tem | `/pix-cartao` |
| Contestar Pix / disputa | ✅ Tem | `PixExtraActions` |
| Pix por aproximação (NFC entre celulares) | ❌ Falta | — |
| Pix Saque e Pix Troco (fluxo de saque em terceiros) | ✅ Tem | `Pix › Outras ações` — Onda 7 (fluxo com código para o agente) |
| Pix parcelado | ❌ Falta | Financiamento: coberto via crédito (Crediário) por ora |
| Portabilidade de chave Pix | ✅ Tem | `Contas › Trazer chave de outro banco` — Onda 7 |

## 4.3 Social e P2P

| Funcionalidade | Status | Observação |
|---|---|---|
| Contatos derivados do histórico + favoritos | ✅ Tem | `/pagar` |
| Pagar por `@usuario` (perfil social) | ✅ Tem | `/social` — Onda 2 |
| Feed social de pagamentos (timeline, curtir/comentar) | ✅ Tem | `/social` — Onda 2 |
| Dividir conta / "vaquinha" / cobrar amigo | ✅ Tem | Dividir conta e vaquinha em `/social` — Ondas 2 e 4 |
| Agenda/contatos do telefone integrada | ❌ Falta | Navegador não acessa a agenda do aparelho de forma confiável |

## 4.4 Pagamentos do dia a dia e recargas

| Funcionalidade | Status | Observação |
|---|---|---|
| Pagar boleto e conta de consumo (linha digitável) | ✅ Tem | `/pagar` aba Boletos |
| Pagar boleto lendo código de barras pela câmera | ✅ Tem | `/pagar › Boletos` — leitor ITF (ZXing) |
| Recarga de celular (pré-pago) | ✅ Tem | `/recarga` — Onda 1 (motor demo + frontend) |
| Recarga de transporte (Bilhete Único etc.) | ✅ Tem | `/servicos › Transporte` — Onda 7 (frontend) |
| Gift cards / recarga de jogos e streaming | ✅ Tem | `/servicos › Gift cards / Jogos` — Onda 7 (frontend) |
| Doações a instituições | ✅ Tem | `/servicos › Doações` — Onda 7 (frontend) |

## 4.5 Cartões e carteira

| Funcionalidade | Status | Observação |
|---|---|---|
| Cartão físico, virtual, débito, crédito, empresarial | ✅ Tem | `/cartoes` |
| Limites, bloqueio, NFC, compras online, faturas | ✅ Tem | `/cartoes` |
| Guardar cartões de terceiros (métodos de pagamento) | ✅ Tem | `/metodos-pagamento` |
| Open Finance (conectar bancos) | 🟡 Parcial | Fluxo demonstrativo no dispositivo |
| Carteira / wallet (Apple Pay, Google Pay, tokenização) | ❌ Falta | — |
| Cofrinhos / caixinhas / metas de poupança | ✅ Tem | `/cofrinhos` — Onda 1 (motor demo + frontend) |

## 4.6 Investimentos, crédito e seguros

| Funcionalidade | Status | Observação |
|---|---|---|
| Investimentos (catálogo, suitability, carteira, resgate) | ✅ Tem | `/investimentos` |
| Crédito (simulação, CET, proposta, contrato) | ✅ Tem | `/credito` |
| Seguros (cotação comparativa, proposta, apólice) | ✅ Tem | `/seguros` |
| Compra/venda de cripto | ✅ Tem | `/cripto` — Onda 3 |
| Rendimento automático do saldo em conta (CDI) | ✅ Tem | `/rendimento` (TREE Rende) — Onda 5 |

## 4.7 Negócios (PJ)

| Funcionalidade | Status | Observação |
|---|---|---|
| Maquininhas, vendas, recebíveis, antecipação, conciliação | ✅ Tem | `/maquininhas` |
| Conta PJ e cartão empresarial | ✅ Tem | `/contas`, `/cartoes` |
| Link de pagamento / cobrança por link | ✅ Tem | `/cobrar-link` — Onda 5 |

## 4.8 Loja, cashback e benefícios

| Funcionalidade | Status | Observação |
|---|---|---|
| Loja / marketplace PicPay | ✅ Tem | `/loja` — Onda 3 (ofertas de parceiros) |
| Cashback / cupons / programa de pontos | ✅ Tem | Cashback em `/loja`; pontos e cupons em `/pontos` — Ondas 3 e 6 |
| Compra de ingressos / delivery | ⚪ Fora de escopo | Específico do PicPay |

## 4.9 Suporte, conta e geral

| Funcionalidade | Status | Observação |
|---|---|---|
| Atendimento (chamados + FAQ) | ✅ Tem | `/atendimento` |
| Notificações | ✅ Tem | `/notificacoes` |
| Perfil, segurança, integrações | ✅ Tem | `/perfil` |
| Central de novidades / banners promocionais | ✅ Tem | `/novidades` — Onda 6 |
| Indique e ganhe (referral) | ✅ Tem | `/indicar` — Onda 4 |

---

## Resumo executivo

- **Já implementado (21 rotas do cliente + 11 do admin):** toda a base de uma fintech — conta PF/PJ, KYC, Pix completo (inclusive Pix Automático, limites, contatos de confiança, Pix com cartão), TED, boletos, cartões, investimentos, crédito, seguros, maquininhas, atendimento e um painel administrativo com RBAC e auditoria. Nesse núcleo, o TREE já cobre o essencial do PicPay.
- **Principais lacunas para "cara de PicPay":** camada **social/P2P** (pagar por @, feed, dividir conta), **recargas** (celular/transporte/gift cards), **leitura de código de barras de boleto pela câmera**, **cofrinhos/metas**, **cashback/loja** e **cripto**.
- **Recomendação de priorização (ondas):**
  1. Recarga de celular + cofrinhos + leitura de código de barras de boleto (alto valor percebido, baixo acoplamento externo).
  2. Camada social (pagar por @, dividir conta, feed).
  3. Cashback/loja e cripto (dependem mais de parceiros e regulação).

> Cada item marcado `❌ Falta` que entrar em escopo deve ganhar: rota em `App.tsx`, página em `pages/`, contrato no `demo/engine.ts` e endpoints no backend — mantendo o padrão de marcar operações como **Local** ou **Sandbox**.

---

## Onda 1 — status de implementação

**Entregue (motor de demonstração + frontend, verificado com `tsc` e `vite build`):**

- **Recarga de celular (`/recarga`, `pages/Recharge.tsx`):** grade de operadoras (Vivo, Claro, TIM, Oi, Algar, Sercomtel), campo de celular com máscara, valores rápidos + valor livre, conta de origem, confirmação e comprovante. Debita o saldo de verdade no razão (transação `RECARGA`, modo Sandbox) e lista as últimas recargas.
- **Cofrinhos (`/cofrinhos`, `pages/Vaults.tsx`):** criação de cofrinho (nome, ícone/emoji, objetivo), guardar/resgatar movendo dinheiro entre conta e cofrinho (operação local no razão: `VAULT_IN`/`VAULT_OUT`), barra de progresso da meta, rendimento estimado (~100% do CDI, demonstrativo) e encerramento com devolução do saldo. Dois cofrinhos já vêm semeados na conta da Ana.

Ambas foram adicionadas à navegação (sidebar, menu "Mais") e aos atalhos da tela de Início, e os novos tipos de transação aparecem no extrato e nos comprovantes.

**Backend (NestJS + Drizzle) — conectado:**

- Tabela `vaults` adicionada em `db/schema.ts`; migração versionada gerada via `drizzle-kit` (`drizzle/0001_amusing_energizer.sql`, com snapshot e journal atualizados).
- `modules/wallet.controller.ts` com `RechargeController` (`GET /recharge/operators`, `POST /recharge`) e `VaultsController` (`GET /vaults`, `POST /vaults`, `POST /vaults/:id/deposit`, `POST /vaults/:id/withdraw`, `DELETE /vaults/:id`), registrados em `main.ts`. Débito/crédito passam pelo razão transacional (`debit`/`credit` em `db.transaction`), com KYC exigido e auditoria/notificações.
- Seed (`db/seed.ts`) semeia os dois cofrinhos da Ana, em paridade com a pré-visualização.
- Verificado: `tsc` do backend compila limpo e a migração gera sem divergência. O teste de runtime contra o PostgreSQL não foi executado neste ambiente (o binário nativo do `embedded-postgres` para Windows não está instalado); rode `cd backend && npm run db:setup` num ambiente com PostgreSQL para aplicar migração + seed.

**Pendente nesta onda:**

- **Leitura de código de barras de boleto pela câmera:** ✅ **Resolvida** — ver a seção "Leitura de código de barras de boleto" ao final.

---

## Onda 2 — status de implementação (camada social)

**Entregue (motor de demonstração + frontend + backend), verificado com `tsc`, `vite build` e geração de migração:**

- **Perfil `@` (nome de usuário):** campo `handle` único por usuário; criação/edição na própria tela social. Exposto em `/me` (frontend `Me.handle`).
- **Pagar por `@` (`/social` › Pagar):** busca de pessoas por @ ou nome, seleção, valor, mensagem e visibilidade (público/privado). Transfere entre contas TREE (operação local no razão) e registra a atividade no feed.
- **Feed social (`/social` › Feed):** timeline dos pagamentos públicos e dos que envolvem você; **curtir** e **comentar**; o valor só aparece para as partes envolvidas (privacidade, como no PicPay).
- **Dividir conta (`/social` › Dividir conta):** criação de divisão com título, total e participantes por @; divisão em partes iguais (a sua parte já entra como paga); cada participante paga a própria parte (transfere ao criador) e o progresso é acompanhado.

**Onde está cada peça:**
- Frontend: `pages/Social.tsx` (rota `/social`), tipo `Me.handle` em `auth.tsx`, navegação e atalho de Início.
- Motor demo: estados `social`/`splits` + handles, rotas `GET /social/me`, `PATCH /social/handle`, `GET /social/find`, `POST /social/pay`, `GET /social/feed`, `POST /social/feed/:id/{like,comment}`, `GET/POST /social/splits`, `POST /social/splits/:id/pay`; amigos demonstrativos semeados (@carla, @diego, @marina) com feed e divisões.
- Backend: coluna `users.handle` + tabelas `social_activities` e `splits` (`db/schema.ts`); migração `drizzle/0002_magical_tarot.sql`; `modules/social.controller.ts` (registrado em `main.ts`); seed com os mesmos amigos/feed/divisões.

**Observação de verificação:** como na Onda 1, o backend foi validado por compilação (`tsc`) e geração de migração; o teste de runtime contra PostgreSQL não roda neste ambiente (binário nativo do `embedded-postgres` para Windows ausente). Rode `cd backend && npm run db:setup` num ambiente com PostgreSQL para aplicar as migrações `0001` + `0002` e o seed.

---

## Onda 3 — status de implementação (loja/cashback e cripto)

**Entregue (motor de demonstração + frontend + backend), verificado com `tsc`, `vite build` e geração de migração:**

- **Loja e Cashback (`/loja`, `pages/Store.tsx`):** vitrine de ofertas de parceiros com cashback por categoria; **compra simulada** (debita a conta e credita cashback na carteira de cashback); saldo de cashback, histórico e **resgate** para a conta (operação local no razão). Motor: `GET /store/offers`, `POST /store/buy`, `GET /cashback`, `POST /cashback/redeem`.
- **Cripto (`/cripto`, `pages/Crypto.tsx`):** mercado com cotações (BTC, ETH, SOL, BNB, USDT) e variação; **comprar** (debita a conta, converte em unidades) e **vender** (credita a conta); carteira com valor atual, investido e resultado por ativo. Motor: `GET /crypto/market`, `GET /crypto/portfolio`, `POST /crypto/buy`, `POST /crypto/sell`.

Ambas entraram na navegação e nos atalhos da Início; os tipos `STORE_PURCHASE`, `CASHBACK`, `CRYPTO_BUY` e `CRYPTO_SELL` aparecem no extrato.

**Backend (NestJS + Drizzle) — conectado:**
- Tabelas `crypto_holdings` e `cashback_entries` (`db/schema.ts`); migração `drizzle/0003_gigantic_cargill.sql`.
- `modules/commerce.controller.ts` com `CryptoController` e `StoreController`, registrados em `main.ts`; movimentos via `debit`/`credit` em `db.transaction`, com KYC e auditoria.
- Seed semeia holdings de cripto e entradas de cashback da Ana.
- Verificação por `tsc` + geração de migração (runtime contra PostgreSQL não roda neste ambiente — `embedded-postgres` Windows ausente). Aplicar com `cd backend && npm run db:setup` (migrações `0001`→`0003` + seed).

---

## Leitura de código de barras de boleto (ITF) — implementada

**Entregue (frontend), verificado com `tsc`, `vite build` e teste de conversão:**

- Biblioteca **ZXing** (`@zxing/browser` + `@zxing/library`) adicionada ao frontend; leitor restrito ao formato **ITF (Interleaved 2 of 5)**, usado pelos boletos.
- Componente em tela cheia `pages/BarcodeScanner.tsx` (câmera traseira, moldura horizontal, entrada manual da linha digitável como alternativa).
- Conversor `barcodeToLinha()` em `lib.ts`: transforma o **código de barras de 44 dígitos** na **linha digitável** (47 para boleto bancário com DV módulo 10; 48 para arrecadação com DV módulo 10/11 conforme o identificador). Validado por round-trip (barcode → linha → `parseBoleto` lê o valor correto).
- Integrado em `/pagar › Boletos e contas`: botão "Escanear código de barras" → leitura → preenche a linha digitável → consulta automática. O fluxo de pagamento/agendamento segue inalterado (backend `parseBoleto` não precisou mudar, pois recebe a linha digitável).

Observação: o leitor 1D depende de condições de câmera/iluminação; a entrada manual continua disponível como alternativa. A adição do ZXing aumentou o bundle da pré-visualização em ~460 KB.

**Todas as pendências das Ondas 1–3 foram concluídas.**

---

## Onda 4 — status de implementação (vaquinha e indicação)

**Entregue (motor de demonstração + frontend + backend), verificado com `tsc`, `vite build` e geração de migração:**

- **Vaquinha (`/social › Vaquinha`, em `pages/Social.tsx`):** arrecadação coletiva — criação (título, descrição, meta), lista/descoberta de vaquinhas abertas, **contribuir** com valor + mensagem (transfere ao organizador entre contas TREE), barra de progresso da meta, lista de contribuintes e **encerrar** (organizador). Motor: `GET /social/vaquinhas`, `POST /social/vaquinhas`, `POST /social/vaquinhas/:id/contribute`, `POST /social/vaquinhas/:id/close`.
- **Indique e ganhe (`/indicar`, `pages/Referral.tsx`):** código e link de convite, bônus por indicação, total ganho, lista de amigos indicados e **simular indicação** (sandbox) que credita o bônus na conta. Motor: `GET /referral`, `POST /referral/simulate`.

**Backend (NestJS + Drizzle) — conectado:**
- Tabelas `vaquinhas` e `referrals` (`db/schema.ts`); migração `drizzle/0004_happy_sir_ram.sql`.
- Endpoints de vaquinha no `SocialController` e novo `ReferralController` (`modules/social.controller.ts`), registrados em `main.ts`; movimentos via `debit`/`credit` em `db.transaction`, com KYC e auditoria.
- Seed semeia uma vaquinha (organizada pela Carla, com contribuições) e duas indicações da Ana.
- Verificação por `tsc` + geração de migração (runtime contra PostgreSQL não roda neste ambiente). Aplicar com `cd backend && npm run db:setup` (migrações `0001`→`0004` + seed).

---

## Onda 5 — status de implementação (link de pagamento e rendimento)

**Entregue (motor de demonstração + frontend + backend), verificado com `tsc`, `vite build` e geração de migração:**

- **Link de pagamento (`/cobrar-link`, `pages/PaymentLinks.tsx`):** cria uma cobrança com valor fixo ou **valor aberto**, gera link compartilhável (copiar/compartilhar via Web Share), lista com status; **simular pagamento** (sandbox) credita a conta do criador e marca como pago; cancelar. Motor: `GET/POST /payment-links`, `POST /payment-links/:id/sandbox-pay`, `DELETE /payment-links/:id`.
- **TREE Rende (`/rendimento`, `pages/Yield.tsx`):** liga/desliga o rendimento automático do saldo (~100% do CDI), mostra saldo rendendo, **rendimento acumulado** com botão de creditar na conta, projeção dia/mês/ano e total já rendido. Motor: `GET /yield`, `POST /yield/toggle`, `POST /yield/credit`.

**Backend (NestJS + Drizzle) — conectado:**
- Tabelas `payment_links` e `yield_configs` (`db/schema.ts`); migração `drizzle/0005_clumsy_nico_minoru.sql`.
- `modules/finance.controller.ts` com `PaymentLinksController` e `YieldController`, registrados em `main.ts`; crédito via `credit` em `db.transaction`, com KYC e auditoria.
- Seed semeia dois links (um pago, um de valor aberto) e o rendimento ativo da Ana.
- Verificado por `tsc` + geração de migração (runtime contra PostgreSQL não roda neste ambiente). Aplicar com `cd backend && npm run db:setup` (migrações `0001`→`0005` + seed).

---

## Onda 6 — status de implementação (pontos e novidades)

**Entregue (motor de demonstração + frontend + backend), verificado com `tsc`, `vite build` e geração de migração:**

- **TREE Pontos (`/pontos`, `pages/Points.tsx`):** saldo de pontos, **check-in diário** (ganha pontos uma vez por dia), catálogo de **recompensas** trocáveis por pontos (gera **cupom** com código), lista de cupons e extrato de pontos. Motor: `GET /points`, `POST /points/checkin`, `POST /points/redeem`.
- **Central de novidades (`/novidades`, `pages/News.tsx`):** feed de anúncios/banners com categoria, data e marcação de não lidas; **marcar como lidas**. Motor: `GET /news`, `POST /news/read`.

**Backend (NestJS + Drizzle) — conectado:**
- Tabelas `points_entries`, `coupons` e `news_reads` (`db/schema.ts`); migração `drizzle/0006_nappy_mentor.sql`.
- `modules/engagement.controller.ts` com `PointsController` e `NewsController`, registrados em `main.ts`; pontos/cupons em `db.transaction`, com auditoria e notificações.
- Seed semeia 1.250 pontos e um cupom da Ana.
- Verificado por `tsc` + geração de migração (runtime contra PostgreSQL não roda neste ambiente). Aplicar com `cd backend && npm run db:setup` (migrações `0001`→`0006` + seed).

**Itens ainda em aberto no comparativo** (dependem de SO/loja ou integração externa, fora do escopo demonstrável): carteira/wallet com Apple/Google Pay (tokenização), portabilidade de salário e login por biometria do aparelho.

---

## Onda 7 — frontend (fechamento de lacunas da auditoria minuciosa)

Foco: **apenas frontend** (páginas + motor de demonstração), sem backend NestJS e sem itens nativos (PIN/biometria/wallet).

**Entregue — hub de Serviços (`/servicos`, `pages/Servicos.tsx`):** fecha 4 lacunas da auditoria numa página só, com abas e fluxo de compra compartilhado (debita o saldo no razão, modo Sandbox):
- **Recarga de transporte** — operadora, número do cartão, valor.
- **Gift cards** — compra gera **código de vale** guardado em "Meus vales".
- **Recarga de jogos** — idem, com código de vale.
- **Doações** — doar para instituições (nomes genéricos/originais).
Motor: `GET /services/catalog`, `GET /services/vouchers`, `POST /services/{transport,giftcard,game,donation}`. Semeado um vale de exemplo para a Ana. Verificado com `tsc` + `vite build`; preview atualizada.

### Onda 7 — continuação (grupos 1–5, frontend)

**Entregue (páginas + motor de demonstração), verificado com `tsc` + `vite build`; preview atualizada:**
- **Cobrar por `@`** (`Social › Cobrar`): cria cobrança endereçada a um `@`; o cobrado recebe notificação e paga/recusa; o solicitante cancela. Motor: `/social/charge`, `/social/charges*`.
- **Portabilidade de chave Pix** (`Contas › Trazer chave de outro banco`): traz CPF/CNPJ/e-mail/celular para a conta TREE. Motor: `/pix/keys/portability`.
- **Parcelar e antecipar fatura** (`Cartões › Faturas`): parcela o saldo em 2–12x (1ª parcela debitada agora; plano registrado) e antecipa as parcelas restantes com desconto. Motor: `/cards/invoices/:id/{installments,anticipate}`.
- **Crédito — FGTS / restituição IR / crediário**: três novos produtos no catálogo, já disponíveis no simulador de `/credito` (sem UI nova).
- **Pix Saque e Pix Troco** (`Pix › Outras ações`): debita a conta e gera um código para retirar em espécie com um agente. Motor: `/pix/withdraw`.
- **Conta/UX** (`/configuracoes`, `pages/Settings.tsx`): **foto de perfil** (guardada no dispositivo, exibida na Início), preferência **ocultar saldos por padrão**, e **encerrar conta** (confirma com senha → encerra sessões; status `CLOSED` bloqueia novo login). Motor: `/me/close`.

**Tema claro/escuro — ✅ entregue (v1):** implementado no CSS global (`index.css`) sobrescrevendo os tokens `--color-*` sob `html.dark`, sem `dark:` em cada componente — as utilitárias já apontam para `var(--color-*)`, então as telas invertem automaticamente. Regras pontuais tratam superfícies literais (`bg-white`), leitores de câmera (`bg-black`) e fundos literais do admin. Toggle Claro/Escuro em `/configuracoes` (persistido e aplicado no boot em `main.tsx`); o QR passou a usar fundo branco fixo para continuar legível. Ressalva v1: callouts coloridos (sky/red) permanecem claros de propósito e a paleta pode receber ajuste fino visual.

**Ainda abertas (frontend):**
- **Pix parcelado** e **parcelar boleto** — são financiamentos; por ora cobertos pelo crédito (Crediário). Dá para fazer fluxos dedicados reutilizando a simulação de crédito.

### Onda 7 — backend (NestJS + Drizzle) conectado

Tudo que havia sido feito só no motor de demonstração ganhou paridade no backend real (verificado com `tsc` + geração de migração; runtime contra PostgreSQL não roda neste ambiente):
- **Tabelas/colunas** (migração `drizzle/0008_classy_hulk.sql`): `vouchers`, `money_requests`, `card_invoices.plan` (jsonb), `pix_keys.ported` (bool).
- **`modules/services.controller.ts`** (`ServicesController`, registrado em `main.ts`): `GET /services/catalog`, `GET /services/vouchers`, `POST /services/{transport,giftcard,game,donation}`.
- **Banking** (`banking.controller.ts`): `POST /pix/keys/portability` e `POST /pix/withdraw`.
- **Cartões** (`cards.controller.ts`): `POST /cards/invoices/:id/installments` e `.../anticipate` (com `SELECT … FOR UPDATE` na fatura).
- **Social** (`social.controller.ts`): `GET /social/charges`, `POST /social/charge`, `POST /social/charges/:id/{pay,decline}`, `DELETE /social/charges/:id` (pagamento sob lock de linha).
- **Conta** (`auth.controller.ts` + `common/core.ts`): `POST /me/close` (encerrar conta com senha → revoga sessões; status `CLOSED` barrado no login e no AuthGuard).
- **Crédito FGTS/IR/crediário**: já vêm do catálogo compartilhado (seed).
- **Seed** com paridade: um vale e uma cobrança pendente para a Ana.
- **Concorrência**: operações que movem saldo usam `db.transaction` e, quando há leitura-e-escrita da mesma linha, `FOR UPDATE` (mesmo padrão do endurecimento anterior).

Puramente frontend (sem backend, por natureza): tema claro/escuro, foto de perfil, preferência de ocultar saldos — persistem em `localStorage`.
