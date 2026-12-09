import { ArgumentsHost, CanActivate, Catch, ExceptionFilter, ExecutionContext, HttpException, Injectable, SetMetadata } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { z, ZodError } from 'zod';
import { config } from './config';
import { authCode } from './crypto';
import { accounts, auditLogs, db, kycCases, notifications, sessions, transactions, Tx, users } from '../db/db';

// ---------- Erros ----------
export class AppError extends HttpException {
  constructor(status: number, message: string, public code?: string, public extra?: Record<string, unknown>) {
    super({ statusCode: status, message, code, ...extra }, status);
  }
}
export const bad = (m: string, code?: string) => new AppError(400, m, code);
export const forbidden = (m = 'Você não tem permissão para esta operação.', code?: string) => new AppError(403, m, code);
export const notFound = (m = 'Registro não encontrado.') => new AppError(404, m);
export const conflict = (m: string) => new AppError(409, m);
export const unprocessable = (m: string, code?: string) => new AppError(422, m, code);

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(e: any, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    if (e instanceof ZodError) {
      const first = e.issues[0];
      return res.status(400).json({ statusCode: 400, code: 'VALIDATION', message: first?.message || 'Dados inválidos.', fields: e.issues.map((i) => ({ field: i.path.join('.'), message: i.message })) });
    }
    if (e instanceof HttpException) {
      const r: any = e.getResponse();
      const status = e.getStatus();
      const body = typeof r === 'string' ? { statusCode: status, message: r } : { statusCode: status, ...r };
      if (status === 429) body.message = 'Muitas tentativas. Aguarde um instante e tente novamente.';
      if (status === 404 && /^Cannot /.test(String(body.message))) body.message = 'Rota não encontrada.';
      if (Array.isArray(body.message)) body.message = body.message.join(' ');
      return res.status(status).json(body);
    }
    if (e?.type === 'entity.too.large') return res.status(413).json({ statusCode: 413, message: 'Arquivo muito grande. O limite é de 5 MB.' });
    if (e?.type === 'entity.parse.failed') return res.status(400).json({ statusCode: 400, message: 'Corpo da requisição inválido.' });
    console.error('[erro interno]', e);
    return res.status(500).json({ statusCode: 500, message: 'Erro interno. Tente novamente em instantes.' });
  }
}

// ---------- Validação ----------
export function v<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  return schema.parse(data ?? {});
}
export const zMoney = (label = 'valor') => z.number({ error: `Informe o ${label}.` }).int(`O ${label} deve ser informado em centavos.`).positive(`O ${label} deve ser maior que zero.`).max(100_000_000_00, `O ${label} excede o limite por operação.`);
export const zId = z.string({ error: 'Identificador obrigatório.' }).uuid('Identificador inválido.');
export const zDateFuture = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida (use AAAA-MM-DD).');
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (d: string | Date, n: number) => new Date(new Date(d).getTime() + n * 86400000).toISOString().slice(0, 10);

// ---------- Autenticação / RBAC ----------
export type AuthUser = { id: string; role: string; sid: string };
export const Public = () => SetMetadata('public', true);
export const Roles = (...roles: string[]) => SetMetadata('roles', roles);
export const STAFF = ['ADMIN', 'COMPLIANCE', 'SUPPORT'];

export function signAccess(u: { id: string; role: string }, sid: string) {
  return jwt.sign({ sub: u.id, role: u.role, sid, typ: 'access' }, config.jwtSecret, { expiresIn: config.accessTtlSec });
}
export function signShort(payload: Record<string, unknown>, ttlSec: number) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: ttlSec });
}
export function verifyJwt(token: string): any {
  try { return jwt.verify(token, config.jwtSecret); } catch { return null; }
}
export const clientIp = (req: any) => String(req.ip || req.socket?.remoteAddress || '').replace('::ffff:', '');

@Injectable()
export class AuthGuard implements CanActivate {
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = Reflect.getMetadata('public', ctx.getHandler()) || Reflect.getMetadata('public', ctx.getClass());
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest();
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const p = token ? verifyJwt(token) : null;
    if (!p || p.typ !== 'access') throw new AppError(401, 'Sessão expirada. Faça login novamente.', 'UNAUTHENTICATED');
    // Sessão precisa existir e não estar revogada; o papel é sempre relido do banco.
    const [row] = await db.select({ role: users.role, status: users.status, sid: sessions.id })
      .from(sessions).innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, p.sid), eq(sessions.userId, p.sub), isNull(sessions.revokedAt), gte(sessions.expiresAt, new Date())));
    if (!row) throw new AppError(401, 'Sessão encerrada. Faça login novamente.', 'UNAUTHENTICATED');
    if (row.status === 'CLOSED') throw forbidden('Esta conta foi encerrada.', 'CLOSED');
    if (row.status === 'BLOCKED') throw forbidden('Sua conta está bloqueada. Fale com o atendimento.', 'BLOCKED');
    req.user = { id: p.sub, role: row.role, sid: p.sid } as AuthUser;
    const roles: string[] = Reflect.getMetadata('roles', ctx.getHandler()) || Reflect.getMetadata('roles', ctx.getClass());
    if (roles?.length && !roles.includes(row.role)) {
      await audit(req, 'ACCESS_DENIED', 'route', req.originalUrl);
      throw forbidden('Acesso restrito à equipe autorizada.');
    }
    return true;
  }
}

// ---------- Auditoria e notificações ----------
export async function audit(req: any, action: string, entity?: string, entityId?: string, metadata?: Record<string, unknown>, tx: Tx | typeof db = db) {
  await tx.insert(auditLogs).values({ actorId: req?.user?.id ?? (metadata?.userId as string) ?? null, actorRole: req?.user?.role ?? null, action, entity, entityId, ip: req ? clientIp(req) : null, metadata });
}
export async function notify(userId: string, title: string, body: string, tx: Tx | typeof db = db) {
  await tx.insert(notifications).values({ userId, title, body });
}

// ---------- Regras de conta e razão (ledger) ----------
export async function requireKyc(userId: string) {
  const [k] = await db.select().from(kycCases).where(eq(kycCases.userId, userId));
  if (!k || k.status !== 'APPROVED') throw unprocessable('Conclua a verificação de identidade (KYC) para usar este recurso.', 'KYC_REQUIRED');
}
export async function ownedAccount(userId: string, accountId: string) {
  const [a] = await db.select().from(accounts).where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
  if (!a) throw notFound('Conta não encontrada.');
  if (a.status !== 'ACTIVE') throw unprocessable('Esta conta não está ativa.');
  return a;
}

type TxData = { type: string; description?: string; counterparty?: any; mode?: string; provider?: string; payload?: any; scheduledId?: string };

export async function debit(tx: Tx, accountId: string, amount: number, d: TxData) {
  // Atualização condicional atômica: só debita se houver saldo suficiente.
  const r = await tx.update(accounts).set({ balance: sql`${accounts.balance} - ${amount}` })
    .where(and(eq(accounts.id, accountId), gte(accounts.balance, amount), eq(accounts.status, 'ACTIVE'))).returning({ balance: accounts.balance });
  if (!r.length) throw unprocessable('Saldo insuficiente para concluir a operação.', 'INSUFFICIENT_FUNDS');
  const { scheduledId, ...rest } = d;
  if (scheduledId) {
    const [t] = await tx.update(transactions).set({ status: 'COMPLETED', balanceAfter: r[0].balance, executedAt: new Date(), mode: rest.mode ?? 'SANDBOX', provider: rest.provider })
      .where(and(eq(transactions.id, scheduledId), eq(transactions.status, 'SCHEDULED'))).returning();
    if (!t) throw unprocessable('Agendamento não está mais disponível.');
    return t;
  }
  const [t] = await tx.insert(transactions).values({ accountId, direction: 'OUT', amount, balanceAfter: r[0].balance, authCode: authCode(), executedAt: new Date(), status: 'COMPLETED', mode: 'SANDBOX', ...rest }).returning();
  return t;
}

export async function credit(tx: Tx, accountId: string, amount: number, d: TxData) {
  const r = await tx.update(accounts).set({ balance: sql`${accounts.balance} + ${amount}` }).where(eq(accounts.id, accountId)).returning({ balance: accounts.balance });
  if (!r.length) throw notFound('Conta de destino não encontrada.');
  const [t] = await tx.insert(transactions).values({ accountId, direction: 'IN', amount, balanceAfter: r[0].balance, authCode: authCode(), executedAt: new Date(), status: 'COMPLETED', mode: 'SANDBOX', ...d }).returning();
  return t;
}

export const sandboxOnly = () => { if (!config.sandboxHelpers) throw forbidden('Recurso disponível apenas em ambiente sandbox.'); };

// Serializa operações concorrentes do mesmo (usuário, escopo) — ex.: resgate de saldo somado de um ledger —
// com advisory lock transacional, liberado automaticamente no commit/rollback. Use dentro de db.transaction.
export async function lockUser(tx: Tx, userId: string, scope: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId + ':' + scope}))`);
}
