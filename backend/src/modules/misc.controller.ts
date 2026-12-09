import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { audit, notFound, Public, unprocessable, v, zId } from '../common/core';
import { accounts, cards, creditContracts, db, insurancePolicies, investmentPositions, investmentProducts, kycCases, notifications, supportMessages, supportTickets, transactions } from '../db/db';
import { integrationStatus } from '../integrations/adapters';
import { positionValue } from './products.controller';

@Controller()
export class MiscController {
  @Public() @Get('health')
  async health() { await db.execute(sql`select 1`); return { status: 'ok', service: '33T Invest API', time: new Date().toISOString() }; }

  @Public() @Get('integrations/status')
  integrations() { return integrationStatus(); }

  @Get('dashboard')
  async dashboard(@Req() req: any) {
    const uid = req.user.id;
    const accs = await db.select().from(accounts).where(eq(accounts.userId, uid)).orderBy(accounts.createdAt);
    const ids = accs.map((a) => a.id);
    const since = new Date(); since.setUTCMonth(since.getUTCMonth() - 5); since.setUTCDate(1); since.setUTCHours(0, 0, 0, 0);
    const [recent, flow, pos, [cardCount], [debt], [pol], [unread], [kyc]] = await Promise.all([
      ids.length ? db.select().from(transactions).where(and(inArray(transactions.accountId, ids), eq(transactions.status, 'COMPLETED'))).orderBy(desc(transactions.executedAt)).limit(8) : [],
      ids.length ? db.select({ month: sql<string>`to_char(${transactions.executedAt}, 'YYYY-MM')`, direction: transactions.direction, total: sql<number>`sum(${transactions.amount})::bigint` }).from(transactions).where(and(inArray(transactions.accountId, ids), eq(transactions.status, 'COMPLETED'), gte(transactions.executedAt, since))).groupBy(sql`1`, transactions.direction) : [],
      db.select({ pos: investmentPositions, rate: investmentProducts.annualRate }).from(investmentPositions).innerJoin(investmentProducts, eq(investmentProducts.id, investmentPositions.productId)).where(and(eq(investmentPositions.userId, uid), eq(investmentPositions.status, 'ACTIVE'))),
      db.select({ n: sql<number>`count(*)::int` }).from(cards).where(and(eq(cards.userId, uid), sql`${cards.status} <> 'CANCELED'`)),
      db.select({ n: sql<number>`coalesce(sum(${creditContracts.outstanding}),0)::bigint` }).from(creditContracts).where(and(eq(creditContracts.userId, uid), eq(creditContracts.status, 'ACTIVE'))),
      db.select({ n: sql<number>`count(*)::int` }).from(insurancePolicies).where(and(eq(insurancePolicies.userId, uid), eq(insurancePolicies.status, 'ACTIVE'))),
      db.select({ n: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.userId, uid), isNull(notifications.readAt))),
      db.select({ status: kycCases.status }).from(kycCases).where(eq(kycCases.userId, uid)),
    ]);
    const months: { month: string; in: number; out: number }[] = [];
    for (let i = 5; i >= 0; i--) { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); const m = d.toISOString().slice(0, 7); months.push({ month: m, in: Number(flow.find((f) => f.month === m && f.direction === 'IN')?.total || 0), out: Number(flow.find((f) => f.month === m && f.direction === 'OUT')?.total || 0) }); }
    return {
      kycStatus: kyc?.status ?? null,
      accounts: accs.map((a) => ({ id: a.id, type: a.type, branch: a.branch, number: a.number, balance: a.balance, holderName: a.holderName })),
      totalBalance: accs.reduce((s, a) => s + a.balance, 0),
      invested: pos.reduce((s, p) => s + positionValue(p.pos.amount, p.rate, p.pos.createdAt), 0),
      cards: cardCount.n, creditOutstanding: Number(debt.n), policies: pol.n, unreadNotifications: unread.n,
      recent: recent.map((t) => ({ ...t, payload: undefined })), cashflow: months,
    };
  }

  // ---------- Notificações ----------
  @Get('notifications')
  notifications(@Req() req: any) { return db.select().from(notifications).where(eq(notifications.userId, req.user.id)).orderBy(desc(notifications.createdAt)).limit(50); }

  @Post('notifications/read-all')
  async readAll(@Req() req: any) { await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, req.user.id), isNull(notifications.readAt))); return { ok: true }; }

  // ---------- Atendimento ----------
  @Get('support/tickets')
  async tickets(@Req() req: any) {
    const ts = await db.select().from(supportTickets).where(eq(supportTickets.userId, req.user.id)).orderBy(desc(supportTickets.updatedAt));
    const msgs = ts.length ? await db.select().from(supportMessages).where(inArray(supportMessages.ticketId, ts.map((t) => t.id))).orderBy(supportMessages.createdAt) : [];
    return ts.map((t) => ({ ...t, messages: msgs.filter((m) => m.ticketId === t.id).map((m) => ({ id: m.id, fromStaff: m.fromStaff, body: m.body, createdAt: m.createdAt })) }));
  }

  @Post('support/tickets')
  async openTicket(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ subject: z.string({ error: 'Informe o assunto.' }).trim().min(4, 'Descreva o assunto em ao menos 4 caracteres.').max(120), category: z.enum(['CONTA', 'PIX', 'CARTAO', 'INVESTIMENTOS', 'CREDITO', 'SEGUROS', 'MAQUININHA', 'OUTROS'], { error: 'Selecione uma categoria.' }), message: z.string({ error: 'Escreva sua mensagem.' }).trim().min(10, 'Descreva sua solicitação em ao menos 10 caracteres.').max(2000) }), body);
    const t = await db.transaction(async (tx) => {
      const [row] = await tx.insert(supportTickets).values({ userId: req.user.id, subject: d.subject, category: d.category }).returning();
      await tx.insert(supportMessages).values({ ticketId: row.id, authorId: req.user.id, body: d.message });
      return row;
    });
    await audit(req, 'TICKET_OPENED', 'ticket', t.id);
    return t;
  }

  @Post('support/tickets/:id/messages')
  async reply(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ message: z.string({ error: 'Escreva sua mensagem.' }).trim().min(1, 'Escreva sua mensagem.').max(2000) }), body);
    const [t] = await db.select().from(supportTickets).where(and(eq(supportTickets.id, v(zId, id)), eq(supportTickets.userId, req.user.id)));
    if (!t) throw notFound('Chamado não encontrado.');
    if (t.status === 'CLOSED') throw unprocessable('Este chamado está encerrado. Abra um novo chamado.');
    await db.insert(supportMessages).values({ ticketId: t.id, authorId: req.user.id, body: d.message });
    await db.update(supportTickets).set({ status: 'OPEN', updatedAt: new Date() }).where(eq(supportTickets.id, t.id));
    return { ok: true };
  }
}
