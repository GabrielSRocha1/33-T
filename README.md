# TREE — plataforma financeira digital

Aplicação full stack: **frontend React**, **backend NestJS (REST)** e **PostgreSQL**, com painel administrativo, KYC, contas PF/PJ, Pix e pagamentos, cartões, investimentos, crédito, seguros e maquininhas.

> **Estado atual: pronto para homologação, não para produção.** Todas as integrações com instituições externas rodam em **sandbox** (adaptadores internos). Nenhuma integração real está homologada. Veja [o que funciona e o que depende de terceiros](#o-que-funciona-e-o-que-depende-de-terceiros).

---

## 1. Três formas de usar

| Forma | Para quê | Como |
|---|---|---|
| **Pré-visualização** | Navegar e testar todos os fluxos sem instalar nada | Abra `preview/TREE-preview.html` em qualquer navegador |
| **Docker Compose** | Stack real completa (PostgreSQL + API + Web) | `docker compose up -d --build` → http://localhost:8080 |
| **Local sem Docker** | Desenvolvimento | Seção 3 → http://localhost:5173 |

A pré-visualização é o **mesmo frontend**, compilado em um único HTML, falando com um **motor demonstrativo** que roda no navegador e implementa o mesmo contrato REST do backend (`frontend/src/demo/engine.ts`). Ela abre em **Modo Criador**: entra direto, sem login, com uma faixa no topo para alternar entre aplicativo do cliente e painel, e um **mapa de telas** (botão da bússola) que leva a qualquer tela trocando de perfil automaticamente. Os dados ficam no `localStorage` do navegador. Ela não substitui o backend: serve para avaliar telas e fluxos.

### Credenciais de demonstração (dados fictícios)

| Perfil | Login | Senha |
|---|---|---|
| Cliente com conta completa (PF + PJ, cartões, carteira, apólice, maquininhas) | `ana@demo.tree` | `Tree@Demo2026` |
| Cliente com KYC em análise | `bruno@demo.tree` | `Tree@Demo2026` |
| Administrador (painel em `/#/admin/entrar`) | `admin@tree.local` | `Admin@Tree2026` na pré-visualização; no backend, o valor de `ADMIN_PASSWORD` |

---

## 2. Subir com Docker Compose

```bash
cp .env.example .env
# edite .env: POSTGRES_PASSWORD, ADMIN_PASSWORD e gere os três segredos:
#   openssl rand -hex 48   → JWT_SECRET, DATA_ENCRYPTION_KEY, HMAC_KEY
docker compose up -d --build
docker compose logs -f api      # migrações, seed e bootstrap do administrador
```

- Aplicação: http://localhost:8080 · Painel: http://localhost:8080/#/admin/entrar · API: http://localhost:8080/api/health
- O contêiner da API aplica as migrações na inicialização e, com `SEED_DEMO=true`, carrega os dados demonstrativos.
- O administrador inicial é criado **somente** a partir de `ADMIN_EMAIL`/`ADMIN_PASSWORD`, e só se ainda não existir um ADMIN. Não há rota pública para criar administradores.

## 3. Rodar localmente sem Docker

Requisitos: Node.js 20+ e um PostgreSQL 14+ (ou o PostgreSQL embarcado abaixo).

```bash
# 1) Banco — opção A: seu PostgreSQL (crie o banco "tree")
#          opção B: PostgreSQL embarcado, sem instalação (usuário comum, não root):
cd backend && npm install && cd ..
./scripts/dev-db.sh start                 # postgres://tree@localhost:5432/tree

# 2) Backend
cd backend
cp ../.env.example .env                   # ajuste DATABASE_URL=postgres://tree@localhost:5432/tree, NODE_ENV=development,
                                          # ADMIN_PASSWORD e CORS_ORIGINS=http://localhost:5173
npm run db:setup                          # compila, aplica migrações e executa o seed
npm start                                 # API em http://localhost:3333/api

# 3) Frontend (outro terminal)
cd frontend && npm install
npm run dev                               # http://localhost:5173 (proxy /api → :3333)
```

Alternativa de um processo só: `cd frontend && npm run build`; o backend passa a servir `frontend/dist` em http://localhost:3333/.

Gerar novamente a pré-visualização: `cd frontend && npm run build:preview` → `frontend/dist-preview/index.html`.

---

## 4. Estrutura

```
backend/
  src/db/schema.ts          32 tabelas (Drizzle ORM) · drizzle/ = migrações SQL versionadas
  src/db/{migrate,seed,bootstrap}.ts
  src/common/               configuração, criptografia, guard de autenticação/RBAC, ledger, auditoria
  src/modules/              auth, kyc, banking, cards, products (investimentos/crédito/seguros), pos, misc, admin
  src/integrations/         portas e adaptadores (sandbox + Asaas)
  src/shared/               validações e cálculos usados também pelo frontend
  test/e2e.mjs              suíte E2E da API (258 verificações)
frontend/
  src/pages/ · src/admin/   telas do cliente e do painel administrativo
  src/api/client.ts         cliente REST (refresh de token, erros)
  src/demo/engine.ts        motor da pré-visualização (mesmo contrato REST)
tests/ui.mjs                teste de interface com Chrome headless (47 verificações)
docs/                       relatório de testes, integrações, segurança
preview/TREE-preview.html   pré-visualização navegável (arquivo único)
```

**Stack:** React 18 + TypeScript + Vite + Tailwind CSS 4 · Node.js + TypeScript + NestJS 11 · PostgreSQL + Drizzle ORM · Docker Compose + Nginx.

> **Por que Drizzle e não Prisma:** o Prisma precisa baixar binários de `binaries.prisma.sh`, bloqueado no ambiente em que o projeto foi construído. O Drizzle é o "ORM equivalente" previsto na especificação: schema tipado, migrações SQL versionadas, transações e índices.

---

## 5. Testes

```bash
# API contra servidor + PostgreSQL reais (servidor com SANDBOX_HELPERS=true; para repetir a suíte use RATE_LIMIT_AUTH=40)
cd backend && ADMIN_EMAIL=admin@tree.local ADMIN_PASSWORD=... npm run test:e2e

# Mesma suíte contra o motor da pré-visualização
cd frontend && npx esbuild src/demo/engine.ts --bundle --format=esm --alias:@shared=../backend/src/shared --outfile=/tmp/engine.mjs
DEMO_ENGINE=/tmp/engine.mjs node ../backend/test/e2e.mjs

# Interface (requer Chrome e `npm i puppeteer-core` em uma pasta à parte)
APP_URL=http://localhost:3333/ node tests/ui.mjs
```

Resultados da última execução: [docs/RELATORIO_DE_TESTES.md](docs/RELATORIO_DE_TESTES.md).

---

## O que funciona e o que depende de terceiros

**Funciona hoje, de ponta a ponta (testado):**

- Cadastro com validação (CPF, idade, e-mail, telefone com DDD, senha forte), confirmação de e-mail e telefone por código, login por e-mail ou CPF, recuperação de senha, sessões com refresh rotativo, MFA por TOTP, bloqueio por tentativas.
- KYC: envio de documentos, selfie pela câmera, prova de vida guiada, envio para análise, acompanhamento, aprovação, reprovação e pedido de correção pelo painel.
- Contas PF e PJ com razão interno (ledger) transacional, extrato com filtros, comprovantes, chaves Pix.
- Pix e transferências **entre contas TREE** (operação local real no razão), cobranças com QR Code no padrão BR Code (EMV + CRC), agendamentos.
- Cartões (físico, virtual, débito, crédito, empresarial), limites, bloqueio, faturas.
- Investimentos (catálogo com as 9 classes, suitability, simulação com IR, carteira, resgate), crédito (7 linhas, Tabela Price, CET, proposta, contrato), seguros (11 produtos, cotação comparativa, proposta, apólice), maquininhas (comerciante, pedidos, vendas, recebíveis, antecipação, conciliação).
- Painel administrativo com RBAC (ADMIN, COMPLIANCE, SUPPORT), gestão e logs de auditoria.

**Simulado em sandbox (não movimenta nada fora da TREE):** Pix/TED/boletos para outras instituições, verificação biométrica e score de KYC, emissão e autorização de cartões, ordens de investimento e cotações, análise e formalização de crédito, cotações e emissão de seguros, autorização de vendas POS, envio de e-mail e SMS. A interface marca cada operação como **Operação local** ou **Sandbox**.

**Depende de terceiros para ir a produção:** credenciais e homologação com cada parceiro (Asaas, Baasic, KYC, processadora, corretora, crédito, seguradoras, adquirente, e-mail/SMS) e o enquadramento regulatório da operação. Detalhes em [docs/INTEGRACOES.md](docs/INTEGRACOES.md).

**Limitações conhecidas** (lista completa no relatório de testes): cobrança automática de parcelas de crédito, fechamento automático de fatura e liquidação automática de recebíveis no vencimento ainda não existem — hoje são acionados manualmente; os arquivos Docker e os scripts de backup foram escritos mas **não executados** no ambiente de construção.
