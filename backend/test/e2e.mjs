// Testes E2E da API TREE — executados contra o servidor real + PostgreSQL real.
// Uso: API_URL=http://localhost:3333/api ADMIN_EMAIL=... ADMIN_PASSWORD=... node test/e2e.mjs
import { createHmac } from 'node:crypto';

const API = process.env.API_URL || 'http://localhost:3333/api';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@tree.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@Tree2026';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Tree@Demo2026';

let pass = 0, fail = 0; const failures = []; const sections = [];
let current = null;
const section = (name) => { current = { name, pass: 0, fail: 0 }; sections.push(current); console.log(`\n▶ ${name}`); };
const ok = (cond, label, extra) => {
  if (cond) { pass++; current.pass++; console.log(`  ✓ ${label}`); }
  else { fail++; current.fail++; failures.push(`${current.name} › ${label}`); console.log(`  ✗ ${label}${extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 300) : ''}`); }
};
// Com DEMO_ENGINE definido, a mesma suíte roda contra o motor demonstrativo da pré-visualização (sem servidor).
const DEMO = process.env.DEMO_ENGINE ? await import(process.env.DEMO_ENGINE) : null;
async function call(method, path, body, token) {
  if (DEMO) return DEMO.handle(method, path, body, token);
  const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = await res.json(); } catch { /* sem corpo */ }
  return { status: res.status, body: json };
}
const expect = async (label, method, path, body, token, status, check) => {
  const r = await call(method, path, body, token);
  ok(r.status === status && (!check || check(r.body)), `${label} [${r.status}]`, r.body);
  return r.body;
};

// ---- utilidades ----
const rnd = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10));
function cpf() { const d = rnd(9); for (const len of [9, 10]) { let s = 0; for (let i = 0; i < len; i++) s += d[i] * (len + 1 - i); const r = (s * 10) % 11; d.push(r === 10 ? 0 : r); } return d.join(''); }
function cnpj() { const d = [...rnd(8), 0, 0, 0, 1]; for (const w of [[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]]) { const s = w.reduce((a, x, i) => a + x * d[i], 0); const r = s % 11; d.push(r < 2 ? 0 : 11 - r); } return d.join(''); }
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function totp(secret) { let bits = 0, v = 0; const out = []; for (const ch of secret) { v = (v << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = createHmac('sha1', Buffer.from(out)).update(buf).digest(); const o = h[h.length - 1] & 0xf; return String((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0'); }
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const file = (extra = {}) => ({ fileName: 'doc.png', mimeType: 'image/png', dataBase64: PNG, ...extra });
const tag = Date.now().toString(36);
const person = (i) => ({ fullName: `Cliente Teste ${tag}`, cpf: cpf(), birthDate: '1992-03-10', email: `teste.${tag}.${i}@exemplo.com`, phone: '11912345678', password: 'Senha@Forte1' });

async function registerVerified(i) {
  const p = person(i);
  const r = await call('POST', '/auth/register', p);
  await call('POST', '/auth/verify', { userId: r.body.userId, channel: 'EMAIL', code: r.body.sandbox.emailCode });
  const v = await call('POST', '/auth/verify', { userId: r.body.userId, channel: 'PHONE', code: r.body.sandbox.phoneCode });
  return { ...p, userId: r.body.userId, token: v.body.session.accessToken, refreshToken: v.body.session.refreshToken };
}
async function fullKyc(u, admin) {
  for (const type of ['ID_FRONT', 'ID_BACK']) await call('POST', '/kyc/documents', file({ type }), u.token);
  await call('POST', '/kyc/selfie', file(), u.token);
  await call('POST', '/kyc/liveness', file({ challenges: ['PISCAR', 'VIRAR_ROSTO'] }), u.token);
  const k = await call('POST', '/kyc/submit', {}, u.token);
  await call('POST', `/admin/kyc/${k.body.id}/decision`, { decision: 'APPROVED' }, admin);
}

// =====================================================================
section('1. Infraestrutura');
await expect('health check com banco', 'GET', '/health', undefined, null, 200, (b) => b.status === 'ok');
await expect('status das integrações classifica sandbox/pendente', 'GET', '/integrations/status', undefined, null, 200, (b) => b.integrations.length >= 8 && b.homologated.length === 0 && b.integrations.every((i) => i.activeMode === 'SANDBOX'));
await expect('rota inexistente retorna 404 tratado', 'GET', '/nao-existe', undefined, null, 404, (b) => b.message === 'Rota não encontrada.');

section('2. Cadastro e validações');
const p1 = person(1);
await expect('CPF inválido é rejeitado', 'POST', '/auth/register', { ...p1, cpf: '12345678900' }, null, 400, (b) => /CPF/.test(b.message));
await expect('CPF com dígitos repetidos é rejeitado', 'POST', '/auth/register', { ...p1, cpf: '11111111111' }, null, 400);
await expect('menor de 18 anos é rejeitado', 'POST', '/auth/register', { ...p1, birthDate: '2015-01-01' }, null, 400, (b) => /18 anos/.test(b.message));
await expect('e-mail inválido é rejeitado', 'POST', '/auth/register', { ...p1, email: 'sem-arroba' }, null, 400);
await expect('telefone sem DDD válido é rejeitado', 'POST', '/auth/register', { ...p1, phone: '912345678' }, null, 400);
await expect('senha fraca é rejeitada', 'POST', '/auth/register', { ...p1, password: '12345678' }, null, 400);
await expect('nome sem sobrenome é rejeitado', 'POST', '/auth/register', { ...p1, fullName: 'Fulano' }, null, 400);
const reg = await expect('cadastro válido cria usuário e códigos sandbox', 'POST', '/auth/register', p1, null, 201, (b) => b.userId && /^\d{6}$/.test(b.sandbox.emailCode) && /^\d{6}$/.test(b.sandbox.phoneCode));
await expect('e-mail duplicado → 409', 'POST', '/auth/register', { ...p1, cpf: cpf() }, null, 409);
await expect('CPF duplicado → 409', 'POST', '/auth/register', { ...p1, email: `outro.${tag}@exemplo.com` }, null, 409);

section('3. Confirmação de e-mail e telefone');
await expect('login antes de confirmar contatos → 403', 'POST', '/auth/login', { login: p1.email, password: p1.password }, null, 403, (b) => b.code === 'VERIFICATION_REQUIRED');
await expect('código de e-mail incorreto → 400', 'POST', '/auth/verify', { userId: reg.userId, channel: 'EMAIL', code: '000000' === reg.sandbox.emailCode ? '111111' : '000000' }, null, 400, (b) => b.code === 'CODE_INVALID');
await expect('confirmação de e-mail', 'POST', '/auth/verify', { userId: reg.userId, channel: 'EMAIL', code: reg.sandbox.emailCode }, null, 201, (b) => b.emailVerified && !b.phoneVerified);
await expect('código já utilizado não é aceito', 'POST', '/auth/verify', { userId: reg.userId, channel: 'EMAIL', code: reg.sandbox.emailCode }, null, 400);
const rs = await expect('reenvio de código de telefone', 'POST', '/auth/resend', { userId: reg.userId, channel: 'PHONE' }, null, 201, (b) => /^\d{6}$/.test(b.sandbox.code));
await expect('código antigo de telefone é invalidado', 'POST', '/auth/verify', { userId: reg.userId, channel: 'PHONE', code: reg.sandbox.phoneCode === rs.sandbox.code ? '999999' : reg.sandbox.phoneCode }, null, 400);
const ver = await expect('confirmação de telefone ativa a conta e direciona ao KYC', 'POST', '/auth/verify', { userId: reg.userId, channel: 'PHONE', code: rs.sandbox.code }, null, 201, (b) => b.status === 'ACTIVE' && b.next === 'KYC' && b.session.accessToken);
let u1 = { ...p1, userId: reg.userId, token: ver.session.accessToken, refreshToken: ver.session.refreshToken };

section('4. Login, sessões e recuperação de senha');
await expect('senha incorreta → 401', 'POST', '/auth/login', { login: p1.email, password: 'Errada@123' }, null, 401);
await expect('tentativa de injeção no login → 401', 'POST', '/auth/login', { login: "' OR 1=1 --@x.com", password: 'x' }, null, 401);
const lg = await expect('login por e-mail', 'POST', '/auth/login', { login: p1.email, password: p1.password }, null, 201, (b) => b.accessToken && b.user.email === p1.email);
await expect('login por CPF', 'POST', '/auth/login', { login: p1.cpf, password: p1.password }, null, 201, (b) => !!b.accessToken);
await expect('/me sem token → 401', 'GET', '/me', undefined, null, 401);
await expect('/me com token adulterado → 401', 'GET', '/me', undefined, lg.accessToken.slice(0, -3) + 'abc', 401);
await expect('/me autenticado (CPF mascarado)', 'GET', '/me', undefined, lg.accessToken, 200, (b) => b.cpfMasked.includes('***') && b.kycStatus === 'PENDING_DOCUMENTS' && !('passwordHash' in b));
await expect('lista de sessões ativas', 'GET', '/auth/sessions', undefined, lg.accessToken, 200, (b) => b.length >= 3 && b.some((s) => s.current));
const rf = await expect('refresh token rotaciona', 'POST', '/auth/refresh', { refreshToken: lg.refreshToken }, null, 201, (b) => b.refreshToken !== lg.refreshToken);
await expect('reuso de refresh antigo revoga a sessão', 'POST', '/auth/refresh', { refreshToken: lg.refreshToken }, null, 401);
await expect('sessão revogada não acessa mais', 'GET', '/me', undefined, rf.accessToken, 401);
const fg = await expect('solicitar recuperação de senha', 'POST', '/auth/forgot', { email: p1.email }, null, 201, (b) => /^\d{6}$/.test(b.sandbox.code));
await expect('recuperação para e-mail inexistente responde igual', 'POST', '/auth/forgot', { email: 'ninguem@exemplo.com' }, null, 201, (b) => b.sent && !b.sandbox);
await expect('redefinir com código errado → 400', 'POST', '/auth/reset', { email: p1.email, code: fg.sandbox.code === '123456' ? '654321' : '123456', newPassword: 'Nova@Senha2' }, null, 400);
await expect('redefinir senha', 'POST', '/auth/reset', { email: p1.email, code: fg.sandbox.code, newPassword: 'Nova@Senha2' }, null, 201);
await expect('sessões anteriores encerradas após redefinição', 'GET', '/me', undefined, u1.token, 401);
await expect('senha antiga não funciona', 'POST', '/auth/login', { login: p1.email, password: p1.password }, null, 401);
const lg2 = await expect('login com a nova senha', 'POST', '/auth/login', { login: p1.email, password: 'Nova@Senha2' }, null, 201);
u1.token = lg2.accessToken; u1.password = 'Nova@Senha2';
await expect('atualizar perfil (telefone inválido) → 400', 'PATCH', '/me', { phone: '123' }, u1.token, 400);
await expect('atualizar perfil', 'PATCH', '/me', { phone: '21987651234' }, u1.token, 200, (b) => b.phone === '21987651234');

section('5. Autenticação multifatorial (TOTP)');
const ms = await expect('iniciar configuração de MFA', 'POST', '/auth/mfa/setup', {}, u1.token, 201, (b) => b.secret.length >= 16 && b.otpauthUrl.startsWith('otpauth://'));
await expect('ativar MFA com código errado → 400', 'POST', '/auth/mfa/enable', { code: '000000' === totp(ms.secret) ? '111111' : '000000' }, u1.token, 400);
await expect('ativar MFA com TOTP válido', 'POST', '/auth/mfa/enable', { code: totp(ms.secret) }, u1.token, 201, (b) => b.mfaEnabled);
const ml = await expect('login passa a exigir segundo fator', 'POST', '/auth/login', { login: p1.email, password: u1.password }, null, 201, (b) => b.mfaRequired && b.mfaToken && !b.accessToken);
await expect('segundo fator incorreto → 401', 'POST', '/auth/mfa/login', { mfaToken: ml.mfaToken, code: '000000' === totp(ms.secret) ? '111111' : '000000' }, null, 401);
const ml2 = await expect('login concluído com TOTP', 'POST', '/auth/mfa/login', { mfaToken: ml.mfaToken, code: totp(ms.secret) }, null, 201, (b) => !!b.accessToken);
u1.token = ml2.accessToken;
await expect('desativar MFA', 'POST', '/auth/mfa/disable', { code: totp(ms.secret) }, u1.token, 201, (b) => b.mfaEnabled === false);

section('6. Painel administrativo — acesso e RBAC');
await expect('usuário comum não acessa /admin → 403', 'GET', '/admin/dashboard', undefined, u1.token, 403);
await expect('usuário comum não lista usuários → 403', 'GET', '/admin/users', undefined, u1.token, 403);
await expect('/admin sem token → 401', 'GET', '/admin/dashboard', undefined, null, 401);
const adm = await expect('login do administrador (criado via ambiente)', 'POST', '/auth/login', { login: ADMIN_EMAIL, password: ADMIN_PASSWORD }, null, 201, (b) => b.user.role === 'ADMIN');
const admin = adm.accessToken;
await expect('dashboard administrativo', 'GET', '/admin/dashboard', undefined, admin, 200, (b) => b.users.total >= 1 && 'kyc' in b && 'pending' in b);
await expect('não existe rota pública para criar admin (role ignorado no cadastro)', 'POST', '/auth/register', { ...person(99), role: 'ADMIN' }, null, 201);
await expect('…e o usuário criado é USER', 'GET', `/admin/users?q=teste.${tag}.99`, undefined, admin, 200, (b) => b.length === 1 && b[0].role === 'USER');

section('7. Fluxo KYC');
await expect('abrir conta antes do KYC → 422', 'POST', '/accounts/pf', {}, u1.token, 422, (b) => b.code === 'KYC_REQUIRED');
await expect('status inicial do KYC', 'GET', '/kyc', undefined, u1.token, 200, (b) => b.status === 'PENDING_DOCUMENTS' && b.missing.length === 4 && b.mode === 'SANDBOX');
await expect('enviar para análise sem documentos → 422', 'POST', '/kyc/submit', {}, u1.token, 422, (b) => b.code === 'KYC_INCOMPLETE');
await expect('documento com formato não aceito → 400', 'POST', '/kyc/documents', file({ type: 'ID_FRONT', mimeType: 'application/x-msdownload' }), u1.token, 400);
await expect('tipo de documento inválido → 400', 'POST', '/kyc/documents', file({ type: 'QUALQUER' }), u1.token, 400);
await expect('envio do documento (frente)', 'POST', '/kyc/documents', file({ type: 'ID_FRONT' }), u1.token, 201, (b) => b.type === 'ID_FRONT');
await expect('envio do documento (verso)', 'POST', '/kyc/documents', file({ type: 'ID_BACK' }), u1.token, 201);
await expect('captura de imagem facial (selfie)', 'POST', '/kyc/selfie', file(), u1.token, 201, (b) => b.type === 'SELFIE');
await expect('prova de vida sem desafios → 400', 'POST', '/kyc/liveness', file({ challenges: [] }), u1.token, 400);
await expect('prova de vida', 'POST', '/kyc/liveness', file({ challenges: ['PISCAR', 'VIRAR_ROSTO', 'SORRIR'] }), u1.token, 201, (b) => b.mode === 'SANDBOX');
const ks = await expect('envio para análise → IN_REVIEW com score sandbox', 'POST', '/kyc/submit', {}, u1.token, 201, (b) => b.status === 'IN_REVIEW' && b.score > 0 && /SANDBOX/.test(b.sandboxNotice));
await expect('não é possível alterar documentos em análise → 422', 'POST', '/kyc/documents', file({ type: 'ID_FRONT' }), u1.token, 422);
await expect('fila de KYC no painel administrativo', 'GET', '/admin/kyc?status=IN_REVIEW', undefined, admin, 200, (b) => b.some((k) => k.id === ks.id));
const kd = await expect('detalhe do KYC com documentos', 'GET', `/admin/kyc/${ks.id}`, undefined, admin, 200, (b) => b.documents.length === 4);
await expect('administrador visualiza documento decifrado', 'GET', `/admin/documents/${kd.documents[0].id}`, undefined, admin, 200, (b) => b.dataBase64 === PNG);
await expect('usuário comum não acessa documento via admin → 403', 'GET', `/admin/documents/${kd.documents[0].id}`, undefined, u1.token, 403);
await expect('solicitar correção sem motivo → 400', 'POST', `/admin/kyc/${ks.id}/decision`, { decision: 'CORRECTION_REQUESTED' }, admin, 400);
await expect('solicitação de correção pelo analista', 'POST', `/admin/kyc/${ks.id}/decision`, { decision: 'CORRECTION_REQUESTED', reason: 'Documento ilegível. Reenvie a frente.' }, admin, 201);
await expect('cliente vê o motivo da correção', 'GET', '/kyc', undefined, u1.token, 200, (b) => b.status === 'CORRECTION_REQUESTED' && /ilegível/.test(b.reason) && b.canEdit);
await expect('reenvio do documento corrigido', 'POST', '/kyc/documents', file({ type: 'ID_FRONT', fileName: 'frente-nova.png' }), u1.token, 201);
await expect('reenvio para análise', 'POST', '/kyc/submit', {}, u1.token, 201, (b) => b.status === 'IN_REVIEW');
await expect('aprovação pelo analista', 'POST', `/admin/kyc/${ks.id}/decision`, { decision: 'APPROVED' }, admin, 201);
await expect('decisão duplicada → 422', 'POST', `/admin/kyc/${ks.id}/decision`, { decision: 'APPROVED' }, admin, 422);
await expect('KYC aprovado com histórico', 'GET', '/kyc', undefined, u1.token, 200, (b) => b.status === 'APPROVED' && b.history.length >= 4);
const u2 = await registerVerified(2);
for (const type of ['ID_FRONT', 'ID_BACK']) await call('POST', '/kyc/documents', file({ type }), u2.token);
await call('POST', '/kyc/selfie', file(), u2.token); await call('POST', '/kyc/liveness', file({ challenges: ['A', 'B'] }), u2.token); await call('POST', '/kyc/submit', {}, u2.token);
await expect('reprovação simulada em sandbox', 'POST', '/kyc/sandbox/decision', { decision: 'REJECTED', reason: 'Divergência de dados' }, u2.token, 201, (b) => b.status === 'REJECTED');
await expect('usuário reprovado não abre conta → 422', 'POST', '/accounts/pf', {}, u2.token, 422);

section('8. Abertura de conta PF e PJ');
const pf = await expect('abertura de conta PF', 'POST', '/accounts/pf', {}, u1.token, 201, (b) => b.type === 'PF' && /^\d{7}-\d$/.test(b.number) && b.balance === 0);
await expect('segunda conta PF → 409', 'POST', '/accounts/pf', {}, u1.token, 409);
await expect('conta PJ com CNPJ inválido → 400', 'POST', '/accounts/pj', { cnpj: '11111111000100', legalName: 'Empresa X LTDA', tradeName: 'X' }, u1.token, 400);
const myCnpj = cnpj();
const pj = await expect('abertura de conta PJ', 'POST', '/accounts/pj', { cnpj: myCnpj, legalName: `Empresa Teste ${tag} LTDA`, tradeName: 'Loja Teste', activity: 'Comércio', monthlyRevenue: 5000000 }, u1.token, 201, (b) => b.type === 'PJ' && b.companyId);
await expect('CNPJ duplicado → 409', 'POST', '/accounts/pj', { cnpj: myCnpj, legalName: 'Outra LTDA', tradeName: 'Outra' }, u1.token, 409);
await expect('listagem de contas com empresa vinculada', 'GET', '/accounts', undefined, u1.token, 200, (b) => b.length === 2 && b[1].company.cnpj === myCnpj);

section('9. Pagamentos, Pix, transferências e recebimentos (sandbox)');
await expect('Pix sem saldo → 422', 'POST', '/payments/pix', { accountId: pf.id, amount: 1000, key: 'loja@exemplo.com' }, u1.token, 422, (b) => b.code === 'INSUFFICIENT_FUNDS');
await expect('depósito de teste (sandbox)', 'POST', '/sandbox/deposit', { accountId: pf.id, amount: 5000000 }, u1.token, 201, (b) => b.mode === 'SANDBOX' && b.balanceAfter === 5000000);
await expect('depósito acima do limite de teste → 400', 'POST', '/sandbox/deposit', { accountId: pf.id, amount: 999999999 }, u1.token, 400);
await call('POST', '/sandbox/deposit', { accountId: pj.id, amount: 3000000 }, u1.token);
await expect('chave Pix inválida → 400', 'POST', '/payments/pix', { accountId: pf.id, amount: 1000, key: 'isso nao e chave' }, u1.token, 400);
await expect('valor zero/negativo → 400', 'POST', '/payments/pix', { accountId: pf.id, amount: -5, key: 'loja@exemplo.com' }, u1.token, 400);
await expect('consulta de chave externa (sandbox)', 'POST', '/pix/lookup', { key: 'loja@exemplo.com' }, u1.token, 201, (b) => b.mode === 'SANDBOX');
await expect('consulta de chave interna TREE (local)', 'POST', '/pix/lookup', { key: 'ana@demo.tree' }, u1.token, 201, (b) => b.mode === 'LOCAL' && b.institution === 'TREE');
const px = await expect('Pix para chave externa é marcado SANDBOX', 'POST', '/payments/pix', { accountId: pf.id, amount: 12345, key: 'loja@exemplo.com', description: 'Teste externo' }, u1.token, 201, (b) => b.mode === 'SANDBOX' && b.status === 'COMPLETED' && b.balanceAfter === 5000000 - 12345);
await expect('Pix para conta TREE é operação LOCAL', 'POST', '/payments/pix', { accountId: pf.id, amount: 10000, key: 'ana@demo.tree' }, u1.token, 201, (b) => b.mode === 'LOCAL' && b.provider === 'tree-ledger');
const rc = await expect('comprovante do Pix com aviso de sandbox', 'GET', `/transactions/${px.id}`, undefined, u1.token, 200, (b) => /SANDBOX/.test(b.notice) && b.authCode && b.account.number === pf.number);
await expect('comprovante de outro usuário → 404 (IDOR)', 'GET', `/transactions/${px.id}`, undefined, u2.token, 404);
await expect('extrato de conta de outro usuário → 404 (IDOR)', 'GET', `/accounts/${pf.id}/statement`, undefined, u2.token, 404);
await expect('usuário sem KYC não movimenta conta alheia → 422', 'POST', '/payments/pix', { accountId: pf.id, amount: 100, key: 'loja@exemplo.com' }, u2.token, 422);
await expect('cadastro de chave Pix (e-mail)', 'POST', '/pix/keys', { accountId: pf.id, type: 'EMAIL' }, u1.token, 201, (b) => b.key === p1.email);
await expect('chave Pix duplicada → 409', 'POST', '/pix/keys', { accountId: pj.id, type: 'EMAIL' }, u1.token, 409);
await expect('chave CNPJ em conta PF → 400', 'POST', '/pix/keys', { accountId: pf.id, type: 'CNPJ' }, u1.token, 400);
const evp = await expect('chave aleatória na conta PJ', 'POST', '/pix/keys', { accountId: pj.id, type: 'EVP' }, u1.token, 201, (b) => b.type === 'EVP');
await expect('Pix entre as próprias contas TREE (PF → PJ)', 'POST', '/payments/pix', { accountId: pf.id, amount: 50000, key: evp.key }, u1.token, 201, (b) => b.mode === 'LOCAL');
await expect('TED com conta inválida → 400', 'POST', '/payments/transfer', { accountId: pf.id, amount: 1000, bankCode: '341', branch: '12', number: '1', holderName: 'Fulano de Tal', document: cpf() }, u1.token, 400);
await expect('TED para outro banco (sandbox)', 'POST', '/payments/transfer', { accountId: pf.id, amount: 25000, bankCode: '341', branch: '1234', number: '56789-0', holderName: 'Fulano de Tal', document: cpf() }, u1.token, 201, (b) => b.type === 'TED' && b.mode === 'SANDBOX');
await expect('transferência entre contas TREE por número', 'POST', '/payments/transfer', { accountId: pj.id, amount: 30000, bankCode: '000', branch: '0001', number: pf.number, holderName: p1.fullName, document: p1.cpf }, u1.token, 201, (b) => b.type === 'TRANSFER' && b.mode === 'LOCAL');
await expect('transferência para conta TREE inexistente → 404', 'POST', '/payments/transfer', { accountId: pj.id, amount: 30000, bankCode: '000', branch: '0001', number: '0000000-0', holderName: 'Ninguém da Silva', document: cpf() }, u1.token, 404);
const boletoLine = '34191790010104351004791020150008291070026000';
await expect('linha digitável incompleta → 400', 'POST', '/payments/boleto/consult', { line: boletoLine }, u1.token, 400);
const bl = '3419179001010435100479102015000829107' + '0000026000';
await expect('consulta de boleto (47 dígitos)', 'POST', '/payments/boleto/consult', { line: bl }, u1.token, 201, (b) => b.kind === 'BOLETO' && b.amount === 26000 && b.bank === '341');
await expect('pagamento de boleto (sandbox)', 'POST', '/payments/boleto', { accountId: pf.id, line: bl }, u1.token, 201, (b) => b.type === 'BOLETO' && b.amount === 26000 && b.mode === 'SANDBOX');
const util = '846700000011899008208999901234567890123456789012';
await expect('pagamento de conta de consumo (48 dígitos)', 'POST', '/payments/boleto', { accountId: pf.id, line: util }, u1.token, 201, (b) => b.type === 'UTILITY' && b.amount === 18990);
const future = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
await expect('agendamento com data passada → 400', 'POST', '/payments/pix', { accountId: pf.id, amount: 1000, key: 'loja@exemplo.com', scheduledFor: '2020-01-01' }, u1.token, 400);
const sc1 = await expect('agendamento de Pix não debita na hora', 'POST', '/payments/pix', { accountId: pf.id, amount: 7700, key: 'loja@exemplo.com', scheduledFor: future }, u1.token, 201, (b) => b.status === 'SCHEDULED' && b.balanceAfter === null);
const sc2 = await expect('agendamento de boleto', 'POST', '/payments/boleto', { accountId: pf.id, line: bl, scheduledFor: future }, u1.token, 201, (b) => b.status === 'SCHEDULED');
await expect('lista de agendamentos', 'GET', '/payments/scheduled', undefined, u1.token, 200, (b) => b.length === 2);
await expect('execução do agendamento', 'POST', `/payments/scheduled/${sc1.id}/execute`, {}, u1.token, 201, (b) => b.status === 'COMPLETED' && b.id === sc1.id && b.balanceAfter > 0);
await expect('cancelamento de agendamento', 'DELETE', `/payments/scheduled/${sc2.id}`, undefined, u1.token, 200);
await expect('agendamento cancelado não executa → 404', 'POST', `/payments/scheduled/${sc2.id}/execute`, {}, u1.token, 404);
const ch = await expect('cobrança Pix com QR Code (BR Code EMV)', 'POST', '/charges', { accountId: pj.id, amount: 15000, description: 'Pedido 123' }, u1.token, 201, (b) => b.brCode.startsWith('000201') && b.brCode.includes('br.gov.bcb.pix') && /6304[0-9A-F]{4}$/.test(b.brCode));
await expect('leitura do QR Code identifica a cobrança', 'POST', '/pix/lookup', { brCode: ch.brCode }, u1.token, 201, (b) => b.amount === 15000 && b.institution === 'TREE');
await expect('QR Code adulterado é rejeitado (CRC)', 'POST', '/pix/lookup', { brCode: ch.brCode.slice(0, -1) + (ch.brCode.endsWith('0') ? '1' : '0') }, u1.token, 400);
const ana = (await call('POST', '/auth/login', { login: 'ana@demo.tree', password: DEMO_PASSWORD })).body;
const anaAcc = (await call('GET', '/accounts', undefined, ana.accessToken)).body;
await expect('outro cliente TREE paga a cobrança pelo QR Code', 'POST', '/payments/pix', { accountId: anaAcc[0].id, amount: 15000, brCode: ch.brCode }, ana.accessToken, 201, (b) => b.mode === 'LOCAL');
await expect('cobrança passa a constar como paga', 'GET', '/charges', undefined, u1.token, 200, (b) => b.find((c) => c.id === ch.id).status === 'PAID');
await expect('cobrança já paga não pode ser paga de novo → 422', 'POST', '/payments/pix', { accountId: anaAcc[0].id, amount: 15000, brCode: ch.brCode }, ana.accessToken, 422);
const ch2 = await call('POST', '/charges', { accountId: pj.id, amount: 9900 }, u1.token);
await expect('recebimento simulado de cobrança (sandbox)', 'POST', `/charges/${ch2.body.id}/sandbox-pay`, {}, u1.token, 201, (b) => b.direction === 'IN' && b.mode === 'SANDBOX');
const st = await expect('extrato com totais', 'GET', `/accounts/${pf.id}/statement`, undefined, u1.token, 200, (b) => b.items.length >= 8 && b.totals.out > 0 && b.totals.in > 0);
await expect('filtro de extrato por tipo', 'GET', `/accounts/${pf.id}/statement?type=PIX&direction=OUT`, undefined, u1.token, 200, (b) => b.items.length >= 3 && b.items.every((t) => t.type === 'PIX' && t.direction === 'OUT'));
const expected = 5000000 - 12345 - 10000 - 50000 - 25000 + 30000 - 26000 - 18990 - 7700;
await expect('saldo confere com a soma das operações (integridade)', 'GET', '/accounts', undefined, u1.token, 200, (b) => b[0].balance === expected && st.account.balance === expected);
const race = await Promise.all(Array.from({ length: 8 }, () => call('POST', '/payments/pix', { accountId: pf.id, amount: Math.floor(expected / 3), key: 'loja@exemplo.com' }, u1.token)));
const okCount = race.filter((r) => r.status === 201).length;
const after = (await call('GET', '/accounts', undefined, u1.token)).body[0].balance;
ok(okCount === 3 && after === expected - 3 * Math.floor(expected / 3) && after >= 0, `8 débitos concorrentes: apenas 3 aprovados, saldo nunca negativo (aprovados=${okCount}, saldo=${after})`);
await call('POST', '/sandbox/deposit', { accountId: pf.id, amount: 8000000 }, u1.token);

section('10. Cartões (sandbox)');
await expect('cartão físico sem endereço → 400', 'POST', '/cards', { accountId: pf.id, kind: 'PHYSICAL', func: 'DEBIT' }, u1.token, 400);
const cv = await expect('emissão de cartão virtual múltiplo', 'POST', '/cards', { accountId: pf.id, kind: 'VIRTUAL', func: 'MULTIPLE' }, u1.token, 201, (b) => b.status === 'ACTIVE' && b.creditLimit > 0 && !('panEnc' in b) && b.mode === 'SANDBOX');
await expect('dados do cartão virtual', 'GET', `/cards/${cv.id}/details`, undefined, u1.token, 200, (b) => b.pan.replace(/\s/g, '').length === 16 && /^\d{3}$/.test(b.cvv));
await expect('dados do cartão de outro usuário → 404', 'GET', `/cards/${cv.id}/details`, undefined, u2.token, 404);
const cp = await expect('solicitação de cartão físico de débito', 'POST', '/cards', { accountId: pf.id, kind: 'PHYSICAL', func: 'DEBIT', address: 'Rua Exemplo, 123 — São Paulo/SP' }, u1.token, 201, (b) => b.status === 'IN_TRANSIT');
await expect('compra com cartão não ativado é negada', 'POST', `/cards/${cp.id}/sandbox-purchase`, { merchant: 'Loja', amount: 1000, method: 'DEBIT' }, u1.token, 422);
await expect('ativação com dígitos errados → 400', 'POST', `/cards/${cp.id}/activate`, { last4: cp.last4 === '0000' ? '1111' : '0000' }, u1.token, 400);
await expect('ativação do cartão físico', 'POST', `/cards/${cp.id}/activate`, { last4: cp.last4 }, u1.token, 201, (b) => b.status === 'ACTIVE');
await expect('cartão de débito não aceita crédito', 'POST', `/cards/${cp.id}/sandbox-purchase`, { merchant: 'Loja', amount: 1000, method: 'CREDIT' }, u1.token, 422);
const cb = await expect('cartão empresarial na conta PJ', 'POST', '/cards', { accountId: pj.id, kind: 'VIRTUAL', func: 'CREDIT' }, u1.token, 201, (b) => b.business === true && b.brand === 'TREE Business');
await expect('compra no débito debita a conta', 'POST', `/cards/${cv.id}/sandbox-purchase`, { merchant: 'Mercado Teste', amount: 15990, method: 'DEBIT' }, u1.token, 201, (b) => b.method === 'DEBIT');
await expect('compra no crédito parcelada', 'POST', `/cards/${cv.id}/sandbox-purchase`, { merchant: 'Loja Online', amount: 120000, method: 'CREDIT', installments: 6, online: true }, u1.token, 201, (b) => b.installments === 6 && b.invoiceId);
await expect('compra no cartão empresarial', 'POST', `/cards/${cb.id}/sandbox-purchase`, { merchant: 'Atacado', amount: 400000, method: 'CREDIT' }, u1.token, 201);
await expect('ajuste de limite diário', 'PATCH', `/cards/${cv.id}`, { dailyLimit: 140000 }, u1.token, 200, (b) => b.dailyLimit === 140000);
await expect('compra acima do limite diário é negada', 'POST', `/cards/${cv.id}/sandbox-purchase`, { merchant: 'Loja', amount: 10000, method: 'CREDIT' }, u1.token, 422, (b) => b.code === 'DAILY_LIMIT');
await call('PATCH', `/cards/${cv.id}`, { dailyLimit: 5000000 }, u1.token);
await expect('limite de crédito insuficiente', 'POST', `/cards/${cv.id}/sandbox-purchase`, { merchant: 'Loja', amount: 450000, method: 'CREDIT' }, u1.token, 422, (b) => b.code === 'CREDIT_LIMIT');
await expect('bloqueio do cartão', 'PATCH', `/cards/${cv.id}`, { status: 'BLOCKED' }, u1.token, 200, (b) => b.status === 'BLOCKED');
await expect('compra com cartão bloqueado é negada', 'POST', `/cards/${cv.id}/sandbox-purchase`, { merchant: 'Loja', amount: 1000, method: 'DEBIT' }, u1.token, 422, (b) => b.code === 'CARD_NOT_ACTIVE');
await expect('desbloqueio do cartão', 'PATCH', `/cards/${cv.id}`, { status: 'ACTIVE' }, u1.token, 200, (b) => b.status === 'ACTIVE');
await expect('desativar compras online e negar compra online', 'PATCH', `/cards/${cv.id}`, { online: false }, u1.token, 200);
await expect('compra online negada', 'POST', `/cards/${cv.id}/sandbox-purchase`, { merchant: 'E-commerce', amount: 1000, method: 'CREDIT', online: true }, u1.token, 422);
await expect('histórico de compras', 'GET', `/cards/${cv.id}/purchases`, undefined, u1.token, 200, (b) => b.length === 2);
const inv = await expect('fatura aberta com o total das compras', 'GET', `/cards/${cv.id}/invoices`, undefined, u1.token, 200, (b) => b.length === 1 && b[0].total === 120000 && b[0].status === 'OPEN');
await expect('pagamento da fatura libera o limite', 'POST', `/cards/invoices/${inv[0].id}/pay`, {}, u1.token, 201, (b) => b.type === 'INVOICE_PAYMENT' && b.amount === 120000);
await expect('limite restaurado e fatura paga', 'GET', '/cards', undefined, u1.token, 200, (b) => b.find((c) => c.id === cv.id).usedLimit === 0 && b.length === 3);
await expect('fatura quitada não aceita novo pagamento', 'POST', `/cards/invoices/${inv[0].id}/pay`, {}, u1.token, 422);

section('11. Investimentos (sandbox)');
const ip = await expect('catálogo com todas as classes exigidas', 'GET', '/investments/products', undefined, u1.token, 200, (b) => ['CDB', 'LCI', 'LCA', 'TESOURO', 'FUNDO', 'FII', 'ACAO_BR', 'ACAO_INT', 'ETF'].every((t) => b.some((p) => p.type === t)) && b.some((p) => p.assetClass === 'RENDA_FIXA') && b.some((p) => p.assetClass === 'RENDA_VARIAVEL'));
const cdb = ip.find((p) => p.code === 'cdb-liq'), lci = ip.find((p) => p.code === 'lci-12'), etf = ip.find((p) => p.code === 'etf-ibov');
await expect('filtro por tipo', 'GET', '/investments/products?type=FII', undefined, u1.token, 200, (b) => b.length >= 2 && b.every((p) => p.type === 'FII'));
await expect('simulação com IR regressivo', 'POST', '/investments/simulate', { productId: cdb.id, amount: 1000000, days: 365 }, u1.token, 201, (b) => b.gross > 1000000 && b.taxPct === 17.5 && b.net === b.gross - b.tax && b.series.length === 12);
await expect('simulação de LCI é isenta de IR', 'POST', '/investments/simulate', { productId: lci.id, amount: 1000000, days: 365 }, u1.token, 201, (b) => b.tax === 0 && b.net === b.gross);
await expect('investir sem perfil de investidor → 422', 'POST', '/investments/orders', { productId: cdb.id, accountId: pf.id, amount: 100000 }, u1.token, 422, (b) => b.code === 'SUITABILITY_REQUIRED');
await expect('questionário incompleto → 400', 'POST', '/investments/suitability', { answers: [0, 1] }, u1.token, 400);
await expect('perfil de investidor definido (conservador)', 'POST', '/investments/suitability', { answers: [0, 0, 1, 0, 0] }, u1.token, 201, (b) => b.profile === 'CONSERVADOR');
await expect('abaixo do mínimo → 400', 'POST', '/investments/orders', { productId: cdb.id, accountId: pf.id, amount: 500 }, u1.token, 400);
const po = await expect('aplicação em CDB', 'POST', '/investments/orders', { productId: cdb.id, accountId: pf.id, amount: 250000 }, u1.token, 201, (b) => b.status === 'ACTIVE' && b.mode === 'SANDBOX');
await expect('produto acima do perfil exige ciência de risco', 'POST', '/investments/orders', { productId: etf.id, accountId: pf.id, quantity: 2 }, u1.token, 422, (b) => b.code === 'RISK_ACK_REQUIRED');
await expect('compra de ETF por quantidade com ciência de risco', 'POST', '/investments/orders', { productId: etf.id, accountId: pf.id, quantity: 2, acknowledgeRisk: true }, u1.token, 201, (b) => b.quantity === 2 && b.amount === 2 * etf.unitPrice);
await expect('carteira consolidada com alocação', 'GET', '/investments/portfolio', undefined, u1.token, 200, (b) => b.positions.length === 2 && b.invested === 250000 + 2 * etf.unitPrice && b.allocation.length === 2 && /SANDBOX/.test(b.notice));
await expect('resgate credita a conta', 'POST', `/investments/positions/${po.id}/redeem`, {}, u1.token, 201, (b) => b.net >= 250000 && b.mode === 'SANDBOX');
await expect('resgate duplicado → 422', 'POST', `/investments/positions/${po.id}/redeem`, {}, u1.token, 422);

section('12. Crédito (sandbox)');
const cps = await expect('catálogo com as 7 linhas de crédito', 'GET', '/credit/products', undefined, u1.token, 200, (b) => ['PESSOAL', 'CONSIGNADO', 'GARANTIA', 'CAPITAL_GIRO', 'EMPRESARIAL', 'ANTECIPACAO', 'FINANCIAMENTO'].every((t) => b.some((p) => p.type === t)));
const pessoal = cps.find((p) => p.type === 'PESSOAL'), giro = cps.find((p) => p.type === 'CAPITAL_GIRO'), garantia = cps.find((p) => p.type === 'GARANTIA');
await expect('simulação Price com CET e cronograma', 'POST', '/credit/simulate', { productId: pessoal.id, amount: 1000000, term: 12 }, u1.token, 201, (b) => b.schedule.length === 12 && b.schedule[11].balance === 0 && b.cetAnnual > 0 && b.total > 1000000 && Math.abs(b.schedule.reduce((s, x) => s + x.principal, 0) - b.financed) <= 1);
await expect('valor fora da faixa → 400', 'POST', '/credit/simulate', { productId: pessoal.id, amount: 100, term: 12 }, u1.token, 400);
await expect('prazo fora da faixa → 400', 'POST', '/credit/simulate', { productId: pessoal.id, amount: 1000000, term: 200 }, u1.token, 400);
await expect('produto PJ com conta PF → 422', 'POST', '/credit/proposals', { productId: giro.id, accountId: pf.id, amount: 1000000, term: 12 }, u1.token, 422);
await expect('crédito com garantia sem descrever a garantia → 400', 'POST', '/credit/proposals', { productId: garantia.id, accountId: pf.id, amount: 5000000, term: 60 }, u1.token, 400);
const pr = await expect('proposta de empréstimo pessoal', 'POST', '/credit/proposals', { productId: pessoal.id, accountId: pf.id, amount: 1000000, term: 12, purpose: 'Reforma' }, u1.token, 201, (b) => b.status === 'IN_ANALYSIS' && b.mode === 'SANDBOX');
await expect('contratar proposta não aprovada → 422', 'POST', `/credit/proposals/${pr.id}/accept`, { acceptTerms: true }, u1.token, 422);
await expect('proposta aparece no painel administrativo', 'GET', '/admin/credit/proposals?status=IN_ANALYSIS', undefined, admin, 200, (b) => b.some((x) => x.id === pr.id));
await expect('aprovação pelo administrador', 'POST', `/admin/credit/proposals/${pr.id}/decision`, { approve: true, note: 'Aprovado em sandbox' }, admin, 201, (b) => b.status === 'APPROVED');
await expect('contratar sem aceitar os termos → 400', 'POST', `/credit/proposals/${pr.id}/accept`, { acceptTerms: false }, u1.token, 400);
const before = (await call('GET', '/accounts', undefined, u1.token)).body[0].balance;
await expect('contratação gera contrato e libera o valor', 'POST', `/credit/proposals/${pr.id}/accept`, { acceptTerms: true }, u1.token, 201, (b) => b.number.startsWith('CCB') && b.schedule.length === 12);
await expect('valor creditado na conta', 'GET', '/accounts', undefined, u1.token, 200, (b) => b[0].balance === before + 1000000);
await expect('contratação duplicada → 422', 'POST', `/credit/proposals/${pr.id}/accept`, { acceptTerms: true }, u1.token, 422);
const pr2 = await call('POST', '/credit/proposals', { productId: giro.id, accountId: pj.id, amount: 2000000, term: 12 }, u1.token);
await expect('reprovação sem motivo → 400', 'POST', `/admin/credit/proposals/${pr2.body.id}/decision`, { approve: false }, admin, 400);
await expect('reprovação com motivo', 'POST', `/admin/credit/proposals/${pr2.body.id}/decision`, { approve: false, note: 'Faturamento insuficiente' }, admin, 201, (b) => b.status === 'REJECTED');
await expect('histórico de propostas e contratos', 'GET', '/credit/proposals', undefined, u1.token, 200, (b) => b.length === 2 && b.some((x) => x.status === 'CONTRACTED') && b.some((x) => x.status === 'REJECTED'));
await expect('contratos do cliente', 'GET', '/credit/contracts', undefined, u1.token, 200, (b) => b.length === 1);

section('13. Seguros (sandbox)');
const ins = await expect('catálogo com os 11 seguros exigidos', 'GET', '/insurance/products', undefined, u1.token, 200, (b) => ['SAUDE', 'VIDA', 'AUTO', 'RESIDENCIAL', 'EMPRESARIAL', 'PREDIAL', 'GALPOES', 'CARGAS', 'CARTA_VERDE', 'OPERACOES_FINANCEIRAS', 'EQUIPAMENTOS'].every((t) => b.some((p) => p.type === t)));
const auto = ins.find((p) => p.type === 'AUTO');
await expect('cotação com idade inválida → 400', 'POST', '/insurance/quotes', { productId: auto.id, age: 10 }, u1.token, 400);
const q = await expect('cotação compara 3 seguradoras', 'POST', '/insurance/quotes', { productId: auto.id, insuredValue: 9000000, age: 34, plan: 'PREMIUM' }, u1.token, 201, (b) => b.offers.length === 3 && b.offers[0].monthlyPremium <= b.offers[2].monthlyPremium && b.offers.every((o) => o.mode === 'SANDBOX'));
await expect('proposta com seguradora inexistente → 400', 'POST', '/insurance/proposals', { quoteId: q.id, insurer: 'nenhuma' }, u1.token, 400);
const ipr = await expect('proposta de seguro', 'POST', '/insurance/proposals', { quoteId: q.id, insurer: q.offers[0].insurer }, u1.token, 201, (b) => b.status === 'SUBMITTED' && b.premium === q.offers[0].monthlyPremium);
await expect('cotação de outro usuário não pode ser usada → 404', 'POST', '/insurance/proposals', { quoteId: q.id, insurer: q.offers[0].insurer }, ana.accessToken, 404);
const pol = await expect('contratação emite apólice e debita o prêmio', 'POST', `/insurance/proposals/${ipr.id}/contract`, { accountId: pf.id }, u1.token, 201, (b) => b.number.startsWith('AP') && b.status === 'ACTIVE' && b.mode === 'SANDBOX');
await expect('contratação duplicada → 422', 'POST', `/insurance/proposals/${ipr.id}/contract`, { accountId: pf.id }, u1.token, 422);
await expect('acompanhamento de apólices', 'GET', '/insurance/policies', undefined, u1.token, 200, (b) => b.length === 1 && b[0].product.type === 'AUTO');
await expect('cancelamento de apólice', 'DELETE', `/insurance/policies/${pol.id}`, undefined, u1.token, 200);

section('14. Maquininhas e soluções empresariais (sandbox)');
await expect('visão geral sem comerciante', 'GET', '/pos/overview', undefined, u1.token, 200, (b) => b.merchant === null && b.models.length === 3);
await expect('cadastro de comerciante com conta PF → 422', 'POST', '/pos/merchant', { accountId: pf.id, tradeName: 'Loja', mcc: '5411' }, u1.token, 422, (b) => b.code === 'PJ_REQUIRED');
await expect('pedido de maquininha sem comerciante → 422', 'POST', '/pos/requests', { model: 'TREE-PRO', quantity: 1, address: 'Rua Exemplo, 123 — SP' }, u1.token, 422);
await expect('cadastro de comerciante vinculado à conta PJ', 'POST', '/pos/merchant', { accountId: pj.id, tradeName: 'Loja Teste', mcc: '5411' }, u1.token, 201, (b) => b.accountId === pj.id);
await expect('modelo inválido → 400', 'POST', '/pos/requests', { model: 'OUTRA', quantity: 1, address: 'Rua Exemplo, 123 — SP' }, u1.token, 400);
const rq = await expect('solicitação de máquinas POS', 'POST', '/pos/requests', { model: 'TREE-PRO', quantity: 2, address: 'Rua Exemplo, 123 — São Paulo/SP' }, u1.token, 201, (b) => b.status === 'REQUESTED');
await expect('solicitação aparece no painel administrativo', 'GET', '/admin/requests', undefined, admin, 200, (b) => b.pos.some((x) => x.id === rq.id));
await expect('aprovação do pedido pelo administrador', 'POST', `/admin/pos/requests/${rq.id}/decision`, { approve: true }, admin, 201);
const ov = await expect('terminais vinculados ao comerciante', 'GET', '/pos/overview', undefined, u1.token, 200, (b) => b.terminals.length === 2 && b.requests[0].status === 'DELIVERED');
const term = ov.terminals[0].id;
const pjBefore = (await call('GET', '/accounts', undefined, u1.token)).body[1].balance;
const s1 = await expect('venda no débito por aproximação (NFC)', 'POST', '/pos/sales/sandbox', { terminalId: term, amount: 10000, method: 'DEBIT', nfc: true }, u1.token, 201, (b) => b.nfc && b.feePct === 1.39 && b.net === 10000 - 139 && b.mode === 'SANDBOX');
const s2 = await expect('venda no crédito à vista', 'POST', '/pos/sales/sandbox', { terminalId: term, amount: 20000, method: 'CREDIT' }, u1.token, 201, (b) => b.feePct === 2.99);
const s3 = await expect('venda no crédito parcelada em 3x', 'POST', '/pos/sales/sandbox', { terminalId: term, amount: 30000, method: 'CREDIT', installments: 3 }, u1.token, 201, (b) => b.installments === 3 && b.feePct > 2.99);
await expect('parcela abaixo do mínimo → 400', 'POST', '/pos/sales/sandbox', { terminalId: term, amount: 1200, method: 'CREDIT', installments: 12 }, u1.token, 400);
await expect('terminal de outro comerciante → 404', 'POST', '/pos/sales/sandbox', { terminalId: term, amount: 1000, method: 'DEBIT' }, ana.accessToken, 404);
await expect('relatório de vendas', 'GET', '/pos/sales', undefined, u1.token, 200, (b) => b.summary.count === 3 && b.summary.gross === 60000 && b.summary.net === s1.net + s2.net + s3.net && Object.keys(b.summary.byMethod).length === 3);
const rv = await expect('gestão de recebíveis (1 + 1 + 3 parcelas)', 'GET', '/pos/receivables', undefined, u1.token, 200, (b) => b.items.length === 5 && b.pendingTotal === s1.net + s2.net + s3.net && b.anticipationQuote.cost > 0);
await expect('liquidação do débito (D+1) na conta PJ', 'POST', '/pos/receivables/sandbox-settle', {}, u1.token, 201, (b) => b.settled === 1 && b.total === s1.net);
const ant = await expect('antecipação de recebíveis com deságio', 'POST', '/pos/receivables/anticipate', {}, u1.token, 201, (b) => b.count === 4 && b.net === b.gross - b.cost && b.gross === s2.net + s3.net);
await expect('sem recebíveis elegíveis → 422', 'POST', '/pos/receivables/anticipate', {}, u1.token, 422);
await expect('conta PJ creditada corretamente', 'GET', '/accounts', undefined, u1.token, 200, (b) => b[1].balance === pjBefore + s1.net + ant.net);
await expect('conciliação financeira fecha sem diferença', 'GET', '/pos/reconciliation', undefined, u1.token, 200, (b) => b.reconciled === true && b.difference === 0 && b.creditedToAccount === s1.net + ant.net && b.anticipationCost === ant.cost && b.receivables.pending === 0);

section('15. Atendimento e notificações');
await expect('chamado com mensagem curta → 400', 'POST', '/support/tickets', { subject: 'Ajuda', category: 'PIX', message: 'oi' }, u1.token, 400);
const tk = await expect('abertura de chamado', 'POST', '/support/tickets', { subject: 'Dúvida sobre Pix agendado', category: 'PIX', message: 'Como altero a data de um Pix agendado?' }, u1.token, 201, (b) => b.status === 'OPEN');
await expect('resposta do atendimento pelo painel', 'POST', `/admin/tickets/${tk.id}/reply`, { message: 'Cancele o agendamento e crie um novo com a data desejada.' }, admin, 201);
await expect('cliente vê a resposta', 'GET', '/support/tickets', undefined, u1.token, 200, (b) => b[0].status === 'ANSWERED' && b[0].messages.length === 2 && b[0].messages[1].fromStaff);
await expect('cliente responde ao chamado', 'POST', `/support/tickets/${tk.id}/messages`, { message: 'Obrigado!' }, u1.token, 201);
await expect('notificações geradas pelos eventos', 'GET', '/notifications', undefined, u1.token, 200, (b) => b.length >= 8 && b.some((n) => /Crédito liberado/.test(n.title)) && b.some((n) => /Identidade verificada/.test(n.title)));
await expect('marcar notificações como lidas', 'POST', '/notifications/read-all', {}, u1.token, 201);
await expect('dashboard do cliente consolidado', 'GET', '/dashboard', undefined, u1.token, 200, (b) => b.accounts.length === 2 && b.cashflow.length === 6 && b.recent.length === 8 && b.unreadNotifications === 0 && b.cards === 3 && b.creditOutstanding > 0);

section('16. Painel administrativo — gestão');
await expect('consulta de usuários com busca', 'GET', `/admin/users?q=teste.${tag}.1@`, undefined, admin, 200, (b) => b.length === 1 && b[0].kycStatus === 'APPROVED' && !('passwordHash' in b[0]) && !('cpfEnc' in b[0]));
await expect('detalhe do usuário com contas PF e PJ', 'GET', `/admin/users/${u1.userId}`, undefined, admin, 200, (b) => b.accounts.length === 2 && b.companies.length === 1);
await expect('consulta de contas PJ', 'GET', '/admin/accounts?type=PJ', undefined, admin, 200, (b) => b.length >= 2 && b.every((a) => a.type === 'PJ'));
await expect('consulta de operações', 'GET', '/admin/transactions?type=PIX&limit=20', undefined, admin, 200, (b) => b.length > 0 && b.every((t) => t.type === 'PIX'));
const pt = await expect('cadastro de parceiro', 'POST', '/admin/partners', { name: `Parceiro ${tag}`, category: 'INSURER', notes: 'Teste' }, admin, 201, (b) => b.status === 'PENDING_CREDENTIALS');
await expect('parceiro com categoria inválida → 400', 'POST', '/admin/partners', { name: 'X', category: 'NADA' }, admin, 400);
await expect('atualização de parceiro', 'PATCH', `/admin/partners/${pt.id}`, { status: 'SANDBOX' }, admin, 200, (b) => b.status === 'SANDBOX');
await expect('exclusão de parceiro', 'DELETE', `/admin/partners/${pt.id}`, undefined, admin, 200);
const np = await expect('cadastro de produto de investimento', 'POST', '/admin/products/investments', { code: `cdb-${tag}`, type: 'CDB', assetClass: 'RENDA_FIXA', name: `CDB Teste ${tag}`, issuer: 'Banco Teste', rateLabel: '110% do CDI', annualRate: 14.5, risk: 2, minAmount: 100000, liquidity: 'No vencimento', maturityDays: 365 }, admin, 201);
await expect('novo produto visível ao cliente', 'GET', '/investments/products?type=CDB', undefined, u1.token, 200, (b) => b.some((p) => p.id === np.id));
await expect('desativação do produto', 'PATCH', `/admin/products/investments/${np.id}`, { active: false }, admin, 200, (b) => b.active === false);
await expect('produto desativado some do catálogo', 'GET', '/investments/products?type=CDB', undefined, u1.token, 200, (b) => !b.some((p) => p.id === np.id));
const nsp = await expect('cadastro de produto de seguro', 'POST', '/admin/products/insurance', { code: `seg-${tag}`, type: 'PET', name: `Seguro Pet ${tag}`, audience: 'PF', basePremium: 3990, baseCoverage: 1000000, coverages: ['Consultas', 'Cirurgias'] }, admin, 201);
await expect('atualização de produto de seguro', 'PATCH', `/admin/products/insurance/${nsp.id}`, { basePremium: 4590, active: false }, admin, 200, (b) => b.basePremium === 4590);
await expect('relatórios operacionais', 'GET', '/admin/reports', undefined, admin, 200, (b) => b.daily.length > 0 && b.byMode.some((m) => m.mode === 'SANDBOX') && b.byMode.some((m) => m.mode === 'LOCAL'));
await expect('logs de auditoria registram as ações', 'GET', '/admin/audit?limit=500', undefined, admin, 200, (b) => ['USER_REGISTERED', 'LOGIN', 'KYC_SUBMITTED', 'ADMIN_KYC_DECISION', 'PAYMENT_EXECUTED', 'CARD_ISSUED', 'ADMIN_DOCUMENT_VIEWED', 'ACCESS_DENIED'].every((a) => b.some((l) => l.action === a)));
await expect('filtro de auditoria por ação', 'GET', '/admin/audit?action=LOGIN_FAILED', undefined, admin, 200, (b) => b.length > 0 && b.every((l) => l.action.includes('LOGIN_FAILED')));
const u3 = await registerVerified(3);
await expect('promoção de usuário a COMPLIANCE', 'PATCH', `/admin/users/${u3.userId}`, { role: 'COMPLIANCE' }, admin, 200, (b) => b.role === 'COMPLIANCE');
await expect('COMPLIANCE acessa a fila de KYC', 'GET', '/admin/kyc', undefined, u3.token, 200);
await expect('COMPLIANCE não altera usuários → 403', 'PATCH', `/admin/users/${u2.userId}`, { status: 'BLOCKED' }, u3.token, 403);
await expect('COMPLIANCE não gerencia parceiros → 403', 'POST', '/admin/partners', { name: 'Parceiro', category: 'BANK' }, u3.token, 403);
await expect('administrador não altera o próprio acesso → 422', 'PATCH', `/admin/users/${adm.user.id}`, { role: 'USER' }, admin, 422);
await expect('bloqueio de usuário', 'PATCH', `/admin/users/${u2.userId}`, { status: 'BLOCKED' }, admin, 200, (b) => b.status === 'BLOCKED');
await expect('usuário bloqueado perde o acesso imediatamente', 'GET', '/me', undefined, u2.token, 401);
await expect('usuário bloqueado não consegue login', 'POST', '/auth/login', { login: u2.email, password: u2.password }, null, 403, (b) => b.code === 'BLOCKED');
await expect('bloqueio de conta pelo administrador', 'PATCH', `/admin/accounts/${pj.id}`, { status: 'BLOCKED' }, admin, 200);
await expect('conta bloqueada não movimenta', 'POST', '/payments/pix', { accountId: pj.id, amount: 100, key: 'loja@exemplo.com' }, u1.token, 422);
await call('PATCH', `/admin/accounts/${pj.id}`, { status: 'ACTIVE' }, admin);

section('17. Sessão e proteção contra abuso');
await expect('logout encerra a sessão', 'POST', '/auth/logout', {}, u1.token, 201);
await expect('token após logout → 401', 'GET', '/me', undefined, u1.token, 401);
const p5 = person(5); await call('POST', '/auth/register', p5);
let locked = false;
for (let i = 0; i < 6; i++) { const r = await call('POST', '/auth/login', { login: p5.email, password: 'Errada@999' }); if (r.status === 423) locked = true; }
ok(locked, 'bloqueio temporário após 5 senhas incorretas [423]');
if (!DEMO) { // rate limiting é responsabilidade do servidor (não se aplica ao motor no navegador)
  let limited = false;
  for (let i = 0; i < 60 && !limited; i++) { const r = await call('POST', '/auth/login', { login: 'x@x.com', password: 'x' }); if (r.status === 429) limited = true; }
  ok(limited, 'rate limiting nas rotas de autenticação [429]');
}

// =====================================================================
console.log('\n' + '='.repeat(64));
for (const s of sections) console.log(`${s.fail ? '✗' : '✓'} ${s.name.padEnd(58)} ${s.pass}/${s.pass + s.fail}`);
console.log('='.repeat(64));
console.log(`TOTAL: ${pass} aprovados, ${fail} reprovados (${pass + fail} verificações)`);
if (fail) { console.log('\nFalhas:\n - ' + failures.join('\n - ')); process.exit(1); }
