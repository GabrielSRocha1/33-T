# TREE — segurança

## O que está implementado

| Controle | Implementação |
|---|---|
| Hash de senhas | scrypt (N=16384) com salt aleatório por senha; comparação em tempo constante |
| Criptografia de dados sensíveis | AES-256-GCM para CPF, segredo de MFA, número de cartão e conteúdo de documentos; chave em `DATA_ENCRYPTION_KEY` |
| CPF | Armazenado cifrado + HMAC para busca e unicidade; exibido sempre mascarado |
| Autenticação | JWT de acesso (15 min) + refresh token opaco, rotativo, guardado como hash; reuso de refresh antigo revoga a sessão |
| MFA | TOTP (RFC 6238), compatível com Google Authenticator e Authy |
| Sessões | Listagem e encerramento pelo usuário; toda requisição valida a sessão no banco, então logout, bloqueio e troca de senha têm efeito imediato |
| RBAC | Papéis USER, SUPPORT, COMPLIANCE, ADMIN; permissão verificada no backend em toda rota, com o papel relido do banco |
| Administrador inicial | Criado apenas por variável de ambiente na inicialização; sem rota pública |
| Rate limiting | Global por IP e mais restrito nas rotas de autenticação |
| Força bruta | Bloqueio de 15 minutos após 5 senhas incorretas; 5 tentativas por código de verificação |
| Enumeração de usuários | Mesma resposta para e-mail existente ou não em login e recuperação |
| Injeção de SQL | Consultas parametrizadas pelo ORM; entradas validadas com Zod |
| Cabeçalhos | Helmet na API; CSP, `X-Frame-Options` e `nosniff` no Nginx |
| Documentos | Tipos e tamanho validados (5 MB); conteúdo cifrado; leitura pelo painel restrita a ADMIN/COMPLIANCE e auditada |
| Integridade financeira | Débito por atualização condicional atômica dentro de transação; saldo não fica negativo sob concorrência |
| Auditoria | Tabela `audit_logs` com autor, papel, ação, entidade, IP e metadados |
| Segredos | Somente em variáveis de ambiente; em produção a API não sobe sem `JWT_SECRET`, `DATA_ENCRYPTION_KEY` e `HMAC_KEY` |

## Antes de produção

- **`SANDBOX_HELPERS=false`.** Com `true`, a API devolve códigos de verificação na resposta e expõe endpoints `/sandbox` (depósito de teste, simulação de decisões). Em `NODE_ENV=production` o padrão já é `false`.
- `SEED_DEMO=false` e `VITE_SHOW_DEMO=false`; troque a senha do administrador e ative o MFA dele.
- HTTPS obrigatório (terminação TLS em proxy ou balanceador) e `CORS_ORIGINS` com o domínio real.
- Rate limiting usa memória do processo: com mais de uma instância da API, mova para Redis.
- Os tokens ficam no `sessionStorage` do navegador. É uma escolha simples e imune a CSRF, mas exposta a XSS; a CSP reduz esse risco. Para produção, avalie cookies `HttpOnly` com proteção CSRF.
- Guarde a `DATA_ENCRYPTION_KEY` em cofre de segredos. Sem ela os dados cifrados não podem ser lidos, e não há rotação de chave implementada.
- Contrate teste de penetração e revisão independente. Nada disso foi feito.

## Backup e recuperação

```bash
./scripts/backup.sh                       # gera backups/tree-AAAAMMDD-HHMMSS.dump (pg_dump, formato custom)
./scripts/restore.sh backups/arquivo.dump # pede confirmação; substitui os dados atuais
```

Agende o backup (cron), copie os arquivos cifrados para fora do servidor e teste a restauração periodicamente. Os scripts não foram executados no ambiente de construção — valide-os na primeira instalação. Para recuperação a um ponto no tempo, configure arquivamento de WAL no PostgreSQL ou use um serviço gerenciado.
