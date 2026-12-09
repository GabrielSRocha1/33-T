import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { and, desc, eq, gte, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { config } from '../common/config';
import { AppError, audit, bad, clientIp, conflict, forbidden, notify, Public, signAccess, signShort, v, verifyJwt } from '../common/core';
import { decrypt, encrypt, hashPassword, hmac, newTotpSecret, randomCode, randomToken, sha256, totp, verifyPassword, verifyTotp } from '../common/crypto';
import { db, kycCases, sessions, users, verificationCodes } from '../db/db';
import { integrations } from '../integrations/adapters';
import { ageFrom, isFullName, isValidCPF, isValidEmail, isValidPhoneBR, maskCPF, onlyDigits, passwordProblems } from '../shared/validators';

const AUTH_LIMIT = { default: { limit: Number(process.env.RATE_LIMIT_AUTH || 10), ttl: 60000 } };
const zPassword = z.string({ error: 'Informe a senha.' }).superRefine((pw, ctx) => { const p = passwordProblems(pw); if (p) ctx.addIssue({ code: 'custom', message: p }); });

const registerSchema = z.object({
  fullName: z.string({ error: 'Informe o nome completo.' }).trim().max(120).refine(isFullName, 'Informe nome e sobrenome.'),
  cpf: z.string({ error: 'Informe o CPF.' }).refine(isValidCPF, 'CPF inválido.'),
  birthDate: z.string({ error: 'Informe a data de nascimento.' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Data de nascimento inválida.'),
  email: z.string({ error: 'Informe o e-mail.' }).trim().toLowerCase().refine(isValidEmail, 'E-mail inválido.'),
  phone: z.string({ error: 'Informe o telefone com DDD.' }).refine(isValidPhoneBR, 'Telefone inválido. Informe DDD + número.'),
  password: zPassword,
});

export function publicUser(u: typeof users.$inferSelect) {
  return { id: u.id, fullName: u.fullName, cpfMasked: u.cpfMasked, birthDate: u.birthDate, email: u.email, phone: u.phone, handle: u.handle ?? null, role: u.role, status: u.status, emailVerified: !!u.emailVerifiedAt, phoneVerified: !!u.phoneVerifiedAt, mfaEnabled: u.mfaEnabled, investorProfile: u.investorProfile, createdAt: u.createdAt };
}

async function issueCode(userId: string, channel: 'EMAIL' | 'PHONE' | 'PASSWORD_RESET', to: string) {
  const code = randomCode();
  await db.update(verificationCodes).set({ usedAt: new Date() }).where(and(eq(verificationCodes.userId, userId), eq(verificationCodes.channel, channel), isNull(verificationCodes.usedAt)));
  await db.insert(verificationCodes).values({ userId, channel, codeHash: sha256(userId + code), expiresAt: new Date(Date.now() + 15 * 60000) });
  await integrations.notifier.send(channel === 'PHONE' ? 'PHONE' : 'EMAIL', to, `Seu código 33T Invest é ${code}. Válido por 15 minutos.`);
  return code;
}

async function consumeCode(userId: string, channel: string, code: string) {
  const [row] = await db.select().from(verificationCodes)
    .where(and(eq(verificationCodes.userId, userId), eq(verificationCodes.channel, channel), isNull(verificationCodes.usedAt), gte(verificationCodes.expiresAt, new Date())))
    .orderBy(desc(verificationCodes.createdAt)).limit(1);
  if (!row) throw bad('Código expirado ou inexistente. Solicite um novo código.', 'CODE_EXPIRED');
  if (row.attempts >= 5) throw new AppError(429, 'Muitas tentativas incorretas. Solicite um novo código.', 'CODE_LOCKED');
  if (row.codeHash !== sha256(userId + String(code).trim())) {
    await db.update(verificationCodes).set({ attempts: row.attempts + 1 }).where(eq(verificationCodes.id, row.id));
    throw bad('Código incorreto. Verifique e tente novamente.', 'CODE_INVALID');
  }
  await db.update(verificationCodes).set({ usedAt: new Date() }).where(eq(verificationCodes.id, row.id));
}

async function createSession(u: typeof users.$inferSelect, req: any) {
  const refresh = randomToken();
  const [s] = await db.insert(sessions).values({ userId: u.id, refreshHash: sha256(refresh), userAgent: String(req.headers['user-agent'] || '').slice(0, 200), ip: clientIp(req), expiresAt: new Date(Date.now() + config.refreshTtlDays * 86400000) }).returning();
  return { accessToken: signAccess(u, s.id), refreshToken: `${s.id}.${refresh}`, expiresIn: config.accessTtlSec, user: publicUser(u) };
}

@Controller('auth')
export class AuthController {
  @Public() @Throttle(AUTH_LIMIT) @Post('register')
  async register(@Body() body: unknown, @Req() req: any) {
    const d = v(registerSchema, body);
    const age = ageFrom(d.birthDate);
    if (age < 0 || age > 120) throw bad('Data de nascimento inválida.');
    if (age < 18) throw bad('É necessário ter 18 anos ou mais para abrir uma conta 33T Invest.');
    const cpf = onlyDigits(d.cpf), cpfHash = hmac(cpf);
    const [dup] = await db.select({ email: users.email, cpfHash: users.cpfHash }).from(users).where(or(eq(users.email, d.email), eq(users.cpfHash, cpfHash)));
    if (dup) throw conflict(dup.email === d.email ? 'Este e-mail já está cadastrado.' : 'Este CPF já está cadastrado.');
    const user = await db.transaction(async (tx) => {
      const [u] = await tx.insert(users).values({ fullName: d.fullName, cpfHash, cpfEnc: encrypt(cpf), cpfMasked: maskCPF(cpf), birthDate: d.birthDate, email: d.email, phone: onlyDigits(d.phone), passwordHash: hashPassword(d.password) }).returning();
      await tx.insert(kycCases).values({ userId: u.id, provider: integrations.kyc.name, mode: integrations.kyc.mode });
      return u;
    });
    const emailCode = await issueCode(user.id, 'EMAIL', user.email);
    const phoneCode = await issueCode(user.id, 'PHONE', user.phone);
    await audit(req, 'USER_REGISTERED', 'user', user.id, { userId: user.id });
    return { userId: user.id, next: 'VERIFY_CONTACTS', ...(config.sandboxHelpers ? { sandbox: { emailCode, phoneCode, notice: 'Códigos exibidos apenas em ambiente sandbox (sem provedor de e-mail/SMS).' } } : {}) };
  }

  @Public() @Throttle(AUTH_LIMIT) @Post('verify')
  async verify(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ userId: z.string().uuid('Usuário inválido.'), channel: z.enum(['EMAIL', 'PHONE'], { error: 'Canal inválido.' }), code: z.string({ error: 'Informe o código.' }).regex(/^\d{6}$/, 'O código tem 6 dígitos.') }), body);
    const [u] = await db.select().from(users).where(eq(users.id, d.userId));
    if (!u) throw bad('Usuário não encontrado.');
    await consumeCode(u.id, d.channel, d.code);
    const patch: any = d.channel === 'EMAIL' ? { emailVerifiedAt: new Date() } : { phoneVerifiedAt: new Date() };
    const emailOk = d.channel === 'EMAIL' || !!u.emailVerifiedAt, phoneOk = d.channel === 'PHONE' || !!u.phoneVerifiedAt;
    if (emailOk && phoneOk && u.status === 'PENDING_VERIFICATION') patch.status = 'ACTIVE';
    const [nu] = await db.update(users).set(patch).where(eq(users.id, u.id)).returning();
    await audit(req, `CONTACT_VERIFIED_${d.channel}`, 'user', u.id, { userId: u.id });
    // Ao concluir as duas confirmações, o usuário já entra autenticado para seguir ao KYC.
    if (patch.status === 'ACTIVE') return { emailVerified: true, phoneVerified: true, status: 'ACTIVE', next: 'KYC', session: await createSession(nu, req) };
    return { emailVerified: emailOk, phoneVerified: phoneOk, status: nu.status };
  }

  @Public() @Throttle(AUTH_LIMIT) @Post('resend')
  async resend(@Body() body: unknown) {
    const d = v(z.object({ userId: z.string().uuid('Usuário inválido.'), channel: z.enum(['EMAIL', 'PHONE'], { error: 'Canal inválido.' }) }), body);
    const [u] = await db.select().from(users).where(eq(users.id, d.userId));
    if (!u) throw bad('Usuário não encontrado.');
    if ((d.channel === 'EMAIL' && u.emailVerifiedAt) || (d.channel === 'PHONE' && u.phoneVerifiedAt)) throw bad('Este contato já foi confirmado.');
    const code = await issueCode(u.id, d.channel, d.channel === 'EMAIL' ? u.email : u.phone);
    return { sent: true, ...(config.sandboxHelpers ? { sandbox: { code } } : {}) };
  }

  @Public() @Throttle(AUTH_LIMIT) @Post('login')
  async login(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ login: z.string({ error: 'Informe e-mail ou CPF.' }).trim().min(3, 'Informe e-mail ou CPF.'), password: z.string({ error: 'Informe a senha.' }).min(1, 'Informe a senha.') }), body);
    const where = d.login.includes('@') ? eq(users.email, d.login.toLowerCase()) : eq(users.cpfHash, hmac(onlyDigits(d.login)));
    const [u] = await db.select().from(users).where(where);
    const invalid = new AppError(401, 'E-mail/CPF ou senha incorretos.', 'INVALID_CREDENTIALS');
    if (!u) { hashPassword(d.password); throw invalid; } // custo constante contra enumeração de usuários
    if (u.lockedUntil && u.lockedUntil > new Date()) throw new AppError(423, 'Acesso temporariamente bloqueado por tentativas incorretas. Tente novamente em 15 minutos.', 'LOCKED');
    if (!verifyPassword(d.password, u.passwordHash)) {
      const fails = u.failedLogins + 1;
      await db.update(users).set({ failedLogins: fails >= 5 ? 0 : fails, lockedUntil: fails >= 5 ? new Date(Date.now() + 15 * 60000) : null }).where(eq(users.id, u.id));
      await audit(req, 'LOGIN_FAILED', 'user', u.id, { userId: u.id });
      throw invalid;
    }
    if (u.status === 'CLOSED') throw forbidden('Esta conta foi encerrada. Fale com o atendimento para reabrir.', 'CLOSED');
    if (u.status === 'BLOCKED') throw forbidden('Sua conta está bloqueada. Fale com o atendimento.', 'BLOCKED');
    if (u.status === 'PENDING_VERIFICATION') throw new AppError(403, 'Confirme seu e-mail e telefone para continuar.', 'VERIFICATION_REQUIRED', { userId: u.id, emailVerified: !!u.emailVerifiedAt, phoneVerified: !!u.phoneVerifiedAt });
    await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, u.id));
    if (u.mfaEnabled) return { mfaRequired: true, mfaToken: signShort({ sub: u.id, typ: 'mfa' }, 300) };
    await audit(req, 'LOGIN', 'user', u.id, { userId: u.id });
    return createSession(u, req);
  }

  @Public() @Throttle(AUTH_LIMIT) @Post('mfa/login')
  async mfaLogin(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ mfaToken: z.string({ error: 'Token ausente.' }), code: z.string({ error: 'Informe o código.' }).regex(/^\d{6}$/, 'O código tem 6 dígitos.') }), body);
    const p = verifyJwt(d.mfaToken);
    if (!p || p.typ !== 'mfa') throw new AppError(401, 'Verificação expirada. Faça login novamente.');
    const [u] = await db.select().from(users).where(eq(users.id, p.sub));
    if (!u?.mfaSecretEnc || !verifyTotp(decrypt(u.mfaSecretEnc), d.code)) { await audit(req, 'MFA_FAILED', 'user', p.sub, { userId: p.sub }); throw new AppError(401, 'Código de verificação incorreto.', 'MFA_INVALID'); }
    await audit(req, 'LOGIN_MFA', 'user', u.id, { userId: u.id });
    return createSession(u, req);
  }

  @Public() @Throttle(AUTH_LIMIT) @Post('refresh')
  async refresh(@Body() body: unknown) {
    const d = v(z.object({ refreshToken: z.string({ error: 'Token ausente.' }) }), body);
    const [sid, token] = d.refreshToken.split('.');
    const expired = new AppError(401, 'Sessão expirada. Faça login novamente.', 'UNAUTHENTICATED');
    if (!sid || !token || !/^[0-9a-f-]{36}$/.test(sid)) throw expired;
    const [s] = await db.select().from(sessions).where(and(eq(sessions.id, sid), isNull(sessions.revokedAt), gte(sessions.expiresAt, new Date())));
    if (!s) throw expired;
    if (s.refreshHash !== sha256(token)) { // reutilização de token rotacionado: revoga a sessão
      await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, sid));
      throw expired;
    }
    const [u] = await db.select().from(users).where(eq(users.id, s.userId));
    if (!u || u.status === 'BLOCKED') throw expired;
    const next = randomToken();
    await db.update(sessions).set({ refreshHash: sha256(next), lastSeenAt: new Date() }).where(eq(sessions.id, sid));
    return { accessToken: signAccess(u, sid), refreshToken: `${sid}.${next}`, expiresIn: config.accessTtlSec, user: publicUser(u) };
  }

  @Post('logout')
  async logout(@Req() req: any) {
    await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, req.user.sid));
    await audit(req, 'LOGOUT', 'session', req.user.sid);
    return { ok: true };
  }

  @Public() @Throttle(AUTH_LIMIT) @Post('forgot')
  async forgot(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ email: z.string({ error: 'Informe o e-mail.' }).trim().toLowerCase().refine(isValidEmail, 'E-mail inválido.') }), body);
    const [u] = await db.select().from(users).where(eq(users.email, d.email));
    let code: string | undefined;
    if (u) { code = await issueCode(u.id, 'PASSWORD_RESET', u.email); await audit(req, 'PASSWORD_RESET_REQUESTED', 'user', u.id, { userId: u.id }); }
    // Resposta idêntica exista ou não o e-mail (evita enumeração).
    return { sent: true, message: 'Se o e-mail estiver cadastrado, enviaremos um código de recuperação.', ...(config.sandboxHelpers && code ? { sandbox: { code } } : {}) };
  }

  @Public() @Throttle(AUTH_LIMIT) @Post('reset')
  async reset(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ email: z.string().trim().toLowerCase().refine(isValidEmail, 'E-mail inválido.'), code: z.string({ error: 'Informe o código.' }).regex(/^\d{6}$/, 'O código tem 6 dígitos.'), newPassword: zPassword }), body);
    const [u] = await db.select().from(users).where(eq(users.email, d.email));
    if (!u) throw bad('Código expirado ou inexistente. Solicite um novo código.', 'CODE_EXPIRED');
    await consumeCode(u.id, 'PASSWORD_RESET', d.code);
    await db.update(users).set({ passwordHash: hashPassword(d.newPassword), failedLogins: 0, lockedUntil: null }).where(eq(users.id, u.id));
    await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt)));
    await audit(req, 'PASSWORD_RESET', 'user', u.id, { userId: u.id });
    await notify(u.id, 'Senha alterada', 'Sua senha foi redefinida e as demais sessões foram encerradas.');
    return { ok: true };
  }

  @Get('sessions')
  async listSessions(@Req() req: any) {
    const rows = await db.select().from(sessions).where(and(eq(sessions.userId, req.user.id), isNull(sessions.revokedAt), gte(sessions.expiresAt, new Date()))).orderBy(desc(sessions.lastSeenAt));
    return rows.map((s) => ({ id: s.id, userAgent: s.userAgent, ip: s.ip, createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, current: s.id === req.user.sid }));
  }

  @Delete('sessions/:id')
  async revokeSession(@Param('id') id: string, @Req() req: any) {
    const r = await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.id, v(z.string().uuid('Sessão inválida.'), id)), eq(sessions.userId, req.user.id))).returning();
    if (!r.length) throw bad('Sessão não encontrada.');
    await audit(req, 'SESSION_REVOKED', 'session', id);
    return { ok: true };
  }

  // ---- MFA (TOTP) ----
  @Post('mfa/setup')
  async mfaSetup(@Req() req: any) {
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    if (u.mfaEnabled) throw bad('A verificação em duas etapas já está ativa.');
    const secret = newTotpSecret();
    await db.update(users).set({ mfaSecretEnc: encrypt(secret) }).where(eq(users.id, u.id));
    return { secret, otpauthUrl: `otpauth://totp/33T Invest:${encodeURIComponent(u.email)}?secret=${secret}&issuer=33T Invest&digits=6&period=30`, ...(config.sandboxHelpers ? { sandbox: { currentCode: totp(secret) } } : {}) };
  }

  @Get('mfa/sandbox-code')
  async mfaSandboxCode(@Req() req: any) {
    if (!config.sandboxHelpers) throw forbidden('Recurso disponível apenas em ambiente sandbox.');
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    return { currentCode: u.mfaSecretEnc ? totp(decrypt(u.mfaSecretEnc)) : null };
  }

  @Post('mfa/enable')
  async mfaEnable(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ code: z.string({ error: 'Informe o código.' }).regex(/^\d{6}$/, 'O código tem 6 dígitos.') }), body);
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    if (!u.mfaSecretEnc) throw bad('Inicie a configuração antes de ativar.');
    if (!verifyTotp(decrypt(u.mfaSecretEnc), d.code)) throw bad('Código incorreto. Confira o aplicativo autenticador.', 'MFA_INVALID');
    await db.update(users).set({ mfaEnabled: true }).where(eq(users.id, u.id));
    await audit(req, 'MFA_ENABLED', 'user', u.id);
    return { mfaEnabled: true };
  }

  @Post('mfa/disable')
  async mfaDisable(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ code: z.string({ error: 'Informe o código.' }).regex(/^\d{6}$/, 'O código tem 6 dígitos.') }), body);
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    if (!u.mfaEnabled || !u.mfaSecretEnc) throw bad('A verificação em duas etapas não está ativa.');
    if (!verifyTotp(decrypt(u.mfaSecretEnc), d.code)) throw bad('Código incorreto.', 'MFA_INVALID');
    await db.update(users).set({ mfaEnabled: false, mfaSecretEnc: null }).where(eq(users.id, u.id));
    await audit(req, 'MFA_DISABLED', 'user', u.id);
    return { mfaEnabled: false };
  }
}

@Controller('me')
export class MeController {
  @Get()
  async me(@Req() req: any) {
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    const [k] = await db.select({ status: kycCases.status }).from(kycCases).where(eq(kycCases.userId, u.id));
    return { ...publicUser(u), kycStatus: k?.status ?? null };
  }

  @Patch()
  async update(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({
      fullName: z.string().trim().max(120).refine(isFullName, 'Informe nome e sobrenome.').optional(),
      phone: z.string().refine(isValidPhoneBR, 'Telefone inválido. Informe DDD + número.').optional(),
    }), body);
    const patch: any = {};
    if (d.fullName) patch.fullName = d.fullName;
    if (d.phone) patch.phone = onlyDigits(d.phone);
    if (!Object.keys(patch).length) throw bad('Nenhuma alteração informada.');
    const [u] = await db.update(users).set(patch).where(eq(users.id, req.user.id)).returning();
    await audit(req, 'PROFILE_UPDATED', 'user', u.id, { fields: Object.keys(patch) });
    return publicUser(u);
  }

  @Post('password')
  async changePassword(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ currentPassword: z.string({ error: 'Informe a senha atual.' }), newPassword: zPassword }), body);
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    if (!verifyPassword(d.currentPassword, u.passwordHash)) throw bad('Senha atual incorreta.');
    await db.update(users).set({ passwordHash: hashPassword(d.newPassword) }).where(eq(users.id, u.id));
    await audit(req, 'PASSWORD_CHANGED', 'user', u.id);
    return { ok: true };
  }

  @Post('close')
  async close(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ password: z.string({ error: 'Informe sua senha.' }) }), body);
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    if (!verifyPassword(d.password, u.passwordHash)) throw bad('Senha incorreta. Confirme sua senha para encerrar a conta.');
    await db.update(users).set({ status: 'CLOSED' }).where(eq(users.id, u.id));
    await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt)));
    await audit(req, 'ACCOUNT_CLOSED', 'user', u.id);
    return { ok: true };
  }
}
