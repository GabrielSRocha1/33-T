import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { addDays, audit, bad, conflict, credit, notFound, notify, ownedAccount, requireKyc, sandboxOnly, today, unprocessable, v, zId, zMoney } from '../common/core';
import { randomDigits } from '../common/crypto';
import { db, merchants, posRequests, posSales, posTerminals, receivables, Tx, transactions } from '../db/db';
import { integrations } from '../integrations/adapters';
import { ANTICIPATION_RATE_MONTH } from '../shared/finance';
import { POS_MODELS } from '../shared/catalog';

async function myMerchant(userId: string, required = true) {
  const [m] = await db.select().from(merchants).where(eq(merchants.userId, userId));
  if (!m && required) throw unprocessable('Cadastre seu estabelecimento antes de usar as maquininhas.', 'MERCHANT_REQUIRED');
  return m;
}

export async function deliverTerminals(tx: Tx | typeof db, request: typeof posRequests.$inferSelect) {
  const rows = Array.from({ length: request.quantity }, () => ({ merchantId: request.merchantId, requestId: request.id, model: request.model, serial: 'TR' + randomDigits(10) }));
  await tx.insert(posTerminals).values(rows);
  await tx.update(posRequests).set({ status: 'DELIVERED' }).where(eq(posRequests.id, request.id));
}

@Controller('pos')
export class PosController {
  @Get('overview')
  async overview(@Req() req: any) {
    const m = await myMerchant(req.user.id, false);
    if (!m) return { merchant: null, terminals: [], requests: [], models: POS_MODELS, totals: null };
    const [terminals, requests, [tot], [pend]] = await Promise.all([
      db.select().from(posTerminals).where(eq(posTerminals.merchantId, m.id)).orderBy(posTerminals.createdAt),
      db.select().from(posRequests).where(eq(posRequests.merchantId, m.id)).orderBy(desc(posRequests.createdAt)),
      db.select({ gross: sql<number>`coalesce(sum(${posSales.amount}),0)::bigint`, fees: sql<number>`coalesce(sum(${posSales.fee}),0)::bigint`, count: sql<number>`count(*)::int` }).from(posSales).where(eq(posSales.merchantId, m.id)),
      db.select({ pending: sql<number>`coalesce(sum(${receivables.amount}),0)::bigint` }).from(receivables).where(and(eq(receivables.merchantId, m.id), eq(receivables.status, 'PENDING'))),
    ]);
    return { merchant: m, terminals, requests, models: POS_MODELS, totals: { gross: Number(tot.gross), fees: Number(tot.fees), sales: tot.count, pendingReceivables: Number(pend.pending) }, anticipationRateMonth: ANTICIPATION_RATE_MONTH };
  }

  @Post('merchant')
  async createMerchant(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ accountId: zId, tradeName: z.string({ error: 'Informe o nome do estabelecimento.' }).trim().min(2, 'Informe o nome do estabelecimento.').max(80), mcc: z.string({ error: 'Selecione o ramo de atividade.' }).regex(/^\d{4}$/, 'Ramo de atividade (MCC) inválido.') }), body);
    await requireKyc(req.user.id);
    const acc = await ownedAccount(req.user.id, d.accountId);
    if (acc.type !== 'PJ' || !acc.companyId) throw unprocessable('O cadastro de comerciante exige uma conta Pessoa Jurídica.', 'PJ_REQUIRED');
    if (await myMerchant(req.user.id, false)) throw conflict('Você já possui um estabelecimento cadastrado.');
    const [m] = await db.insert(merchants).values({ userId: req.user.id, companyId: acc.companyId, accountId: acc.id, tradeName: d.tradeName, mcc: d.mcc }).returning();
    await audit(req, 'MERCHANT_CREATED', 'merchant', m.id);
    return m;
  }

  @Post('requests')
  async request(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ model: z.string({ error: 'Selecione o modelo.' }).refine((x) => POS_MODELS.some((p) => p.code === x), 'Modelo de maquininha inválido.'), quantity: z.number({ error: 'Informe a quantidade.' }).int().min(1, 'Quantidade mínima: 1.').max(20, 'Quantidade máxima por pedido: 20.'), address: z.string({ error: 'Informe o endereço de entrega.' }).trim().min(10, 'Informe o endereço de entrega completo.').max(200) }), body);
    const m = await myMerchant(req.user.id);
    const [r] = await db.insert(posRequests).values({ merchantId: m.id, ...d }).returning();
    await audit(req, 'POS_REQUESTED', 'pos_request', r.id, { model: d.model, quantity: d.quantity });
    await notify(req.user.id, 'Pedido de maquininha recebido', `Seu pedido de ${d.quantity}x ${d.model} está em análise.`);
    return r;
  }

  @Post('requests/:id/sandbox-deliver')
  async sandboxDeliver(@Param('id') id: string, @Req() req: any) {
    sandboxOnly();
    const m = await myMerchant(req.user.id);
    const [r] = await db.select().from(posRequests).where(and(eq(posRequests.id, v(zId, id)), eq(posRequests.merchantId, m.id)));
    if (!r) throw notFound('Pedido não encontrado.');
    if (!['REQUESTED', 'APPROVED'].includes(r.status)) throw unprocessable('Este pedido já foi concluído ou recusado.');
    await db.transaction((tx) => deliverTerminals(tx, r));
    await audit(req, 'POS_SANDBOX_DELIVERED', 'pos_request', r.id);
    return { ok: true };
  }

  // Sandbox: simula uma venda autorizada pela adquirente na maquininha.
  @Post('sales/sandbox')
  async sale(@Body() body: unknown, @Req() req: any) {
    sandboxOnly();
    const d = v(z.object({ terminalId: zId, amount: zMoney(), method: z.enum(['DEBIT', 'CREDIT'], { error: 'Selecione débito ou crédito.' }), installments: z.number().int().min(1).max(12).default(1), nfc: z.boolean().default(false) }), body);
    const m = await myMerchant(req.user.id);
    const [t] = await db.select().from(posTerminals).where(and(eq(posTerminals.id, d.terminalId), eq(posTerminals.merchantId, m.id), eq(posTerminals.status, 'ACTIVE')));
    if (!t) throw notFound('Maquininha não encontrada ou inativa.');
    const n = d.method === 'DEBIT' ? 1 : d.installments;
    if (d.method === 'CREDIT' && n > 1 && d.amount / n < 500) throw bad('A parcela mínima é de R$ 5,00.');
    const a = await integrations.acquirer.authorize({ amount: d.amount, method: d.method, installments: n, nfc: d.nfc });
    if (!a.approved) throw unprocessable('Venda negada pela adquirente.');
    const fee = Math.round((d.amount * a.feePct) / 100), net = d.amount - fee;
    const s = await db.transaction(async (tx) => {
      const [row] = await tx.insert(posSales).values({ merchantId: m.id, terminalId: t.id, amount: d.amount, method: d.method, nfc: d.nfc, installments: n, feePct: a.feePct, fee, net, nsu: a.nsu, mode: a.mode }).returning();
      const part = Math.floor(net / n);
      await tx.insert(receivables).values(Array.from({ length: n }, (_, i) => ({ merchantId: m.id, saleId: row.id, installmentNo: i + 1, amount: i === n - 1 ? net - part * (n - 1) : part, dueDate: addDays(today(), d.method === 'DEBIT' ? 1 : 30 * (i + 1)) })));
      return row;
    });
    await audit(req, 'POS_SANDBOX_SALE', 'pos_sale', s.id, { amount: d.amount, method: d.method, installments: n });
    return s;
  }

  @Get('sales')
  async sales(@Req() req: any) {
    const m = await myMerchant(req.user.id);
    const rows = await db.select({ s: posSales, serial: posTerminals.serial }).from(posSales).innerJoin(posTerminals, eq(posTerminals.id, posSales.terminalId)).where(eq(posSales.merchantId, m.id)).orderBy(desc(posSales.createdAt)).limit(300);
    const items = rows.map((r) => ({ ...r.s, terminalSerial: r.serial }));
    const byMethod: Record<string, { count: number; gross: number }> = {};
    for (const s of items) { const k = s.method + (s.nfc ? '_NFC' : '') + (s.installments > 1 ? '_PARCELADO' : ''); byMethod[k] = byMethod[k] || { count: 0, gross: 0 }; byMethod[k].count++; byMethod[k].gross += s.amount; }
    return { items, summary: { count: items.length, gross: items.reduce((x, s) => x + s.amount, 0), fees: items.reduce((x, s) => x + s.fee, 0), net: items.reduce((x, s) => x + s.net, 0), byMethod } };
  }

  @Get('receivables')
  async listReceivables(@Req() req: any) {
    const m = await myMerchant(req.user.id);
    const items = await db.select().from(receivables).where(eq(receivables.merchantId, m.id)).orderBy(receivables.dueDate).limit(500);
    const pending = items.filter((r) => r.status === 'PENDING');
    return { items, pendingTotal: pending.reduce((s, r) => s + r.amount, 0), anticipationRateMonth: ANTICIPATION_RATE_MONTH, anticipationQuote: quote(pending) };
  }

  @Post('receivables/anticipate')
  async anticipate(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ ids: z.array(zId).max(500).optional() }), body);
    const m = await myMerchant(req.user.id);
    const conds = [eq(receivables.merchantId, m.id), eq(receivables.status, 'PENDING'), gte(receivables.dueDate, addDays(today(), 2))];
    if (d.ids?.length) conds.push(inArray(receivables.id, d.ids));
    const rows = await db.select().from(receivables).where(and(...conds));
    if (!rows.length) throw unprocessable('Não há recebíveis elegíveis para antecipação.');
    const q = quote(rows);
    const t = await db.transaction(async (tx) => {
      const upd = await tx.update(receivables).set({ status: 'ANTICIPATED', settledAt: new Date() }).where(and(inArray(receivables.id, rows.map((r) => r.id)), eq(receivables.status, 'PENDING'))).returning();
      if (upd.length !== rows.length) throw unprocessable('Os recebíveis foram alterados. Tente novamente.');
      return credit(tx, m.accountId, q.net, { type: 'POS_SETTLEMENT', description: `Antecipação de ${rows.length} recebível(is)`, counterparty: { name: '33T Invest Adquirência' }, provider: integrations.acquirer.name, payload: q });
    });
    await audit(req, 'RECEIVABLES_ANTICIPATED', 'merchant', m.id, q);
    return { ...q, transactionId: t.id };
  }

  // Sandbox: liquida recebíveis vencidos (ou todos, com all=true) na conta PJ.
  @Post('receivables/sandbox-settle')
  async settle(@Body() body: unknown, @Req() req: any) {
    sandboxOnly();
    const d = v(z.object({ all: z.boolean().default(false) }), body);
    const m = await myMerchant(req.user.id);
    const conds = [eq(receivables.merchantId, m.id), eq(receivables.status, 'PENDING')];
    if (!d.all) conds.push(lte(receivables.dueDate, addDays(today(), 1)));
    const rows = await db.select().from(receivables).where(and(...conds));
    if (!rows.length) throw unprocessable('Não há recebíveis a liquidar neste momento.');
    const total = rows.reduce((s, r) => s + r.amount, 0);
    await db.transaction(async (tx) => {
      await tx.update(receivables).set({ status: 'SETTLED', settledAt: new Date(), settledAmount: sql`${receivables.amount}` }).where(inArray(receivables.id, rows.map((r) => r.id)));
      await credit(tx, m.accountId, total, { type: 'POS_SETTLEMENT', description: `Liquidação de ${rows.length} recebível(is) de vendas`, counterparty: { name: '33T Invest Adquirência' }, provider: integrations.acquirer.name });
    });
    await audit(req, 'RECEIVABLES_SANDBOX_SETTLED', 'merchant', m.id, { count: rows.length, total });
    return { settled: rows.length, total };
  }

  // Conciliação: confronta vendas, taxas, recebíveis e créditos efetivos na conta PJ.
  @Get('reconciliation')
  async reconciliation(@Req() req: any) {
    const m = await myMerchant(req.user.id);
    const [sales, recv, [cred]] = await Promise.all([
      db.select({ day: sql<string>`to_char(${posSales.createdAt}, 'YYYY-MM-DD')`, count: sql<number>`count(*)::int`, gross: sql<number>`sum(${posSales.amount})::bigint`, fees: sql<number>`sum(${posSales.fee})::bigint`, net: sql<number>`sum(${posSales.net})::bigint` }).from(posSales).where(eq(posSales.merchantId, m.id)).groupBy(sql`1`).orderBy(sql`1 desc`).limit(60),
      db.select({ status: receivables.status, total: sql<number>`sum(${receivables.amount})::bigint`, count: sql<number>`count(*)::int` }).from(receivables).where(eq(receivables.merchantId, m.id)).groupBy(receivables.status),
      db.select({ total: sql<number>`coalesce(sum(${transactions.amount}),0)::bigint` }).from(transactions).where(and(eq(transactions.accountId, m.accountId), eq(transactions.type, 'POS_SETTLEMENT'), eq(transactions.status, 'COMPLETED'), eq(transactions.provider, integrations.acquirer.name))),
    ]);
    const by = (s: string) => Number(recv.find((r) => r.status === s)?.total || 0);
    const netSales = sales.reduce((s, r) => s + Number(r.net), 0);
    const anticipationCost = by('SETTLED') + by('ANTICIPATED') - Number(cred.total);
    return {
      days: sales.map((r) => ({ day: r.day, count: r.count, gross: Number(r.gross), fees: Number(r.fees), net: Number(r.net) })),
      receivables: { pending: by('PENDING'), settled: by('SETTLED'), anticipated: by('ANTICIPATED') },
      creditedToAccount: Number(cred.total), anticipationCost,
      // Diferença esperada = 0: líquido das vendas = pendente + liquidado + antecipado
      difference: netSales - (by('PENDING') + by('SETTLED') + by('ANTICIPATED')), reconciled: netSales === by('PENDING') + by('SETTLED') + by('ANTICIPATED'),
    };
  }
}

function quote(rows: { amount: number; dueDate: string }[]) {
  const gross = rows.reduce((s, r) => s + r.amount, 0);
  const cost = rows.reduce((s, r) => { const days = Math.max(0, (new Date(r.dueDate).getTime() - Date.now()) / 86400000); return s + r.amount * (ANTICIPATION_RATE_MONTH / 100) * (days / 30); }, 0);
  return { count: rows.length, gross, cost: Math.round(cost), net: gross - Math.round(cost), rateMonth: ANTICIPATION_RATE_MONTH };
}
