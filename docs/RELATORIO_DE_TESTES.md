# TREE — relatório de testes

Execução em 16/11/2026, ambiente de desenvolvimento Linux, Node.js 22, **PostgreSQL 18.6** real (cluster local), Chrome headless.

## Resumo

| Suíte | Alvo | Resultado |
|---|---|---|
| E2E da API (`backend/test/e2e.mjs`) | Servidor NestJS + PostgreSQL reais | **258 / 258** |
| E2E da API, mesma suíte | Motor da pré-visualização (`frontend/src/demo/engine.ts`) | **257 / 257** (o teste de rate limiting não se aplica ao navegador) |
| Interface (`tests/ui.mjs`) | Frontend + backend reais, banco recém-semeado | **47 / 47** |
| Modo Criador (`tests/creator.mjs`) | Pré-visualização: abertura sem login e as 35 telas do mapa, em arquivo e em quadro restrito | **40 / 40** em cada modo |
| Pré-visualização embutida (`tests/embed.mjs`) | HTML único dentro de quadro `sandbox` sem `same-origin` (condição de uma página publicada) | **8 / 8** |
| Compilação | `tsc` backend, `tsc` + `vite build` frontend | sem erros |
| `npm audit --omit=dev` | backend e frontend | 0 vulnerabilidades |

## E2E da API — por área

| Área | Verificações |
|---|---|
| 1. Infraestrutura (health, status de integrações, 404) | 3 |
| 2. Cadastro e validações (CPF, idade, e-mail, telefone, senha, duplicidade) | 10 |
| 3. Confirmação de e-mail e telefone | 7 |
| 4. Login, sessões e recuperação de senha | 20 |
| 5. Autenticação multifatorial (TOTP) | 7 |
| 6. Painel administrativo — acesso e RBAC | 7 |
| 7. Fluxo KYC (envio, análise, correção, aprovação, reprovação) | 26 |
| 8. Abertura de conta PF e PJ | 6 |
| 9. Pagamentos, Pix, transferências, boletos, agendamentos, cobranças | 44 |
| 10. Cartões | 26 |
| 11. Investimentos | 14 |
| 12. Crédito | 18 |
| 13. Seguros | 10 |
| 14. Maquininhas | 21 |
| 15. Atendimento e notificações | 8 |
| 16. Painel administrativo — gestão | 27 |
| 17. Sessão e proteção contra abuso | 4 |

Verificações que merecem destaque:

- **Integridade do razão:** o saldo final confere com a soma das operações; em 8 débitos concorrentes de um terço do saldo, exatamente 3 são aprovados e o saldo nunca fica negativo.
- **Isolamento entre usuários (IDOR):** extrato, comprovante, cartão, cotação e terminal de outro usuário retornam 404.
- **RBAC:** usuário comum recebe 403 em toda rota `/admin`; COMPLIANCE acessa KYC mas não altera usuários nem parceiros; o administrador não altera o próprio acesso.
- **Sessões:** reuso de refresh token rotacionado revoga a sessão; redefinição de senha e bloqueio encerram as sessões imediatamente.
- **Abuso:** bloqueio temporário após 5 senhas incorretas (423) e rate limiting nas rotas de autenticação (429).
- **Conciliação POS:** vendas líquidas = pendente + liquidado + antecipado, com diferença zero após liquidação e antecipação.
- **Rotulagem:** Pix para chave externa é gravado como `SANDBOX`; Pix entre contas TREE, como `LOCAL`.

## Interface — o que é exercitado

Login e navegação por todas as 16 rotas do cliente em viewport de celular (390 px), verificando ausência de rolagem horizontal; Pix completo com confirmação e comprovante; simulação de crédito; cotação de seguro; **cadastro → confirmação de e-mail e telefone → KYC com câmera → aprovação → abertura de conta PF e PJ**, tudo pela interface; login administrativo, as 11 rotas do painel, aprovação de KYC; bloqueio de cliente comum no acesso administrativo; ausência de erros de JavaScript no console.

## Pré-visualização embutida

Quando o HTML roda dentro de um quadro restrito (caso da página publicada), o navegador bloqueia armazenamento, `confirm`/`prompt`, impressão, downloads, câmera e alteração da URL. O teste confirma que, nessa condição: o login funciona com estado em memória; a navegação usa roteamento em memória; confirmações aparecem em diálogo da própria página; "Exportar CSV" vira "Copiar CSV"; o comprovante não oferece impressão; o Pix é concluído. A câmera fica indisponível e o KYC oferece envio de foto ou imagem de teste. Nessa condição os dados **não persistem** entre recarregamentos.

## Defeitos encontrados e corrigidos durante os testes

| Defeito | Correção |
|---|---|
| Rolagem horizontal em celular nas telas com tabelas (extrato, receber, cartões, atendimento, perfil) | Itens de grid/flex passaram a poder encolher; tabelas rolam dentro do cartão |
| Conteúdo do cartão centralizado verticalmente, sobrepondo logo e chip | Face do cartão reestruturada com posicionamento explícito |
| Modais posicionados em relação à área animada, não à janela | Modais renderizados via portal no `<body>` |
| Conciliação POS somava liquidações históricas do seed ao crédito efetivo | Filtro pelo provedor da adquirente |
| `confirm`/`prompt` nativos, impressão e downloads não funcionam em página embutida | Diálogos próprios; impressão oculta e CSV copiado quando embutido |
| 3 vulnerabilidades altas no `react-router` 6 | Atualização para a linha 7 (0 vulnerabilidades) |

## O que NÃO foi testado ou não existe

Declarado para que a homologação comece sabendo onde olhar.

**Escrito, mas não executado neste ambiente**
- `docker-compose.yml`, os dois `Dockerfile` e o `nginx.conf`: não havia daemon Docker disponível. A stack foi validada rodando os mesmos processos diretamente (PostgreSQL, API servindo o frontend compilado).
- `scripts/backup.sh` e `scripts/restore.sh`: o `pg_dump` instalado (16) é mais antigo que o servidor usado nos testes (18.6). No Compose o dump roda dentro do contêiner do banco, com versão compatível.
- O Compose usa `postgres:16-alpine`; os testes rodaram em 18.6. O SQL das migrações é padrão, mas a combinação exata não foi exercitada.

**Integrações**
- Nenhuma integração real foi chamada. O adaptador do Asaas foi escrito a partir da API pública v3 e **nunca foi executado contra o Asaas**.
- Não há envio real de e-mail nem de SMS: em sandbox, os códigos aparecem na tela.
- A prova de vida captura imagens e conduz os desafios, mas **não faz detecção de fraude**; score e biometria são valores fixos do sandbox.

**Regras de negócio ainda não automatizadas**
- Cobrança mensal das parcelas de crédito (o cronograma é gravado; o débito não é disparado).
- Fechamento de fatura, juros de rotativo e parcelamento na fatura.
- Liquidação de recebíveis na data de vencimento (há acionamento manual em sandbox).
- Valorização de investimentos usa taxa constante; não há cotação de mercado.
- Validação documental da empresa na conta PJ (vale o KYC do sócio titular).

**Fora do escopo entregue**
- Instalação como PWA, modo offline e notificações push.
- Testes de carga, testes de penetração e revisão de segurança independente.
- Testes em navegadores além do Chrome e em dispositivos físicos.
