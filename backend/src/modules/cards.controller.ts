import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { addDays, audit, bad, debit, notFound, notify, ownedAccount, requireKyc, sandboxOnly, unprocessable, v, zId, zMoney } from '../common/core';
import { decrypt, encrypt, generatePan, hmac } from '../common/crypto';
import { accounts, cardInvoices, cardPurchases, cards, db, Tx } from '../db/db';
import { integrations } from '../integrations/adapters';
import { creditSimulation } from '../shared/finance';

const view = (c: typeof cards.$inferSelect) => { const { panEnc, ...rest } = c; return { ...rest, maskedPan: `•••• •••• •••• ${c.last4}`, availableLimit: Math.max(0, c.creditLimit - c.usedLimit) }; };

async function ownedCard(userId: string, id: string) {
  const [c] = await db.select().from(cards).where(and(eq(cards.id, v(zId, id)), eq(cards.userId, userId)));
  if (!c || c.status === 'CANCELED') throw notFound('Cartão não encontrado.');
  return c;
}

async function openInvoice(tx: Tx, cardId: string) {
  const now = new Date();
  const refMonth = now.toISOString().slice(0, 7);
  const [inv] = await tx.select().from(cardInvoices).where(and(eq(cardInvoices.cardId, cardId), eq(cardInvoices.refMonth, refMonth)));
  if (inv) return inv;
  const due = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 10)).toISOString().slice(0, 10);
  const [created] = await tx.insert(cardInvoices).values({ cardId, refMonth, dueDate: due }).returning();
  return created;
}

@Controller('cards')
export class CardsController {
  @Get()
  async list(@Req() req: any) {
    const rows = await db.select().from(cards).where(and(eq(cards.userId, req.user.id), sql`${cards.status} <> 'CANCELED'`)).orderBy(desc(cards.createdAt));
    return rows.map(view);
  }

  @Post()
  async issue(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ accountId: zId, kind: z.enum(['PHYSICAL', 'VIRTUAL'], { error: 'Selecione cartão físico ou virtual.' }), func: z.enum(['DEBIT', 'CREDIT', 'MULTIPLE'], { error: 'Selecione a função do cartão.' }), address: z.string().trim().max(200).optional() }), body);
    await requireKyc(req.user.id);
    const acc = await ownedAccount(req.user.id, d.accountId);
    if (d.kind === 'PHYSICAL' && (!d.address || d.address.length < 10)) throw bad('Informe o endereço de entrega do cartão físico.');
    const active = await db.$count(cards, and(eq(cards.userId, req.user.id), sql`${cards.status} <> 'CANCELED'`));
    if (active >= 10) throw unprocessable('Limite de 10 cartões ativos atingido.');
    const business = acc.type === 'PJ';
    const r = await integrations.cards.issue({ holderName: acc.holderName, kind: d.kind, func: d.func, business });
    const pan = generatePan();
    const exp = new Date(); exp.setFullYear(exp.getFullYear() + 5);
    const [c] = await db.insert(cards).values({ accountId: acc.id, userId: req.user.id, kind: d.kind, func: d.func, business, brand: business ? '33T Invest Business' : '33T Invest Card', holderName: acc.holderName.toUpperCase().slice(0, 26), last4: pan.slice(-4), panEnc: encrypt(pan), expMonth: exp.getMonth() + 1, expYear: exp.getFullYear(), status: d.kind === 'PHYSICAL' ? 'IN_TRANSIT' : 'ACTIVE', creditLimit: r.creditLimit, mode: r.mode }).returning();
    await audit(req, 'CARD_ISSUED', 'card', c.id, { kind: d.kind, func: d.func, business, mode: r.mode });
    await notify(req.user.id, 'Cartão solicitado', d.kind === 'PHYSICAL' ? 'Seu cartão físico está a caminho. Ative-o ao receber.' : 'Seu cartão virtual já está disponível.');
    return view(c);
  }

  // Dados completos apenas do cartão virtual (PAN/CVV fictícios em sandbox). Acesso auditado.
  @Get(':id/details')
  async details(@Param('id') id: string, @Req() req: any) {
    const c = await ownedCard(req.user.id, id);
    if (c.kind !== 'VIRTUAL') throw unprocessable('Os dados completos só são exibidos para cartões virtuais.');
    const pan = decrypt(c.panEnc);
    await audit(req, 'CARD_DETAILS_VIEWED', 'card', c.id);
    return { pan: pan.replace(/(\d{4})(?=\d)/g, '$1 '), cvv: String(parseInt(hmac(pan + c.id).slice(0, 6), 16) % 1000).padStart(3, '0'), expiry: `${String(c.expMonth).padStart(2, '0')}/${String(c.expYear).slice(-2)}`, holderName: c.holderName, notice: 'Cartão emitido em SANDBOX: número fictício, não aceito em compras reais.' };
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ status: z.enum(['ACTIVE', 'BLOCKED']).optional(), dailyLimit: zMoney('limite').optional(), contactless: z.boolean().optional(), online: z.boolean().optional() }), body);
    const c = await ownedCard(req.user.id, id);
    if (d.status && c.status === 'IN_TRANSIT') throw unprocessable('Ative o cartão físico antes de bloquear ou desbloquear.');
    if (!Object.keys(d).length) throw bad('Nenhuma alteração informada.');
    const [u] = await db.update(cards).set(d).where(eq(cards.id, c.id)).returning();
    await audit(req, d.status === 'BLOCKED' ? 'CARD_BLOCKED' : d.status === 'ACTIVE' ? 'CARD_UNBLOCKED' : 'CARD_UPDATED', 'card', c.id, d);
    return view(u);
  }

  @Post(':id/activate')
  async activate(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ last4: z.string({ error: 'Informe os 4 últimos dígitos.' }).regex(/^\d{4}$/, 'Informe os 4 últimos dígitos do cartão.') }), body);
    const c = await ownedCard(req.user.id, id);
    if (c.status !== 'IN_TRANSIT') throw unprocessable('Este cartão já está ativo.');
    if (c.last4 !== d.last4) throw bad('Os dígitos não conferem com o cartão.');
    const [u] = await db.update(cards).set({ status: 'ACTIVE' }).where(eq(cards.id, c.id)).returning();
    await audit(req, 'CARD_ACTIVATED', 'card', c.id);
    return view(u);
  }

  @Delete(':id')
  async cancel(@Param('id') id: string, @Req() req: any) {
    const c = await ownedCard(req.user.id, id);
    if (c.usedLimit > 0) throw unprocessable('Quite a fatura em aberto antes de cancelar o cartão.');
    await db.update(cards).set({ status: 'CANCELED' }).where(eq(cards.id, c.id));
    await audit(req, 'CARD_CANCELED', 'card', c.id);
    return { ok: true };
  }

  @Get(':id/purchases')
  async purchases(@Param('id') id: string, @Req() req: any) {
    const c = await ownedCard(req.user.id, id);
    return db.select().from(cardPurchases).where(eq(cardPurchases.cardId, c.id)).orderBy(desc(cardPurchases.createdAt)).limit(200);
  }

  @Get(':id/invoices')
  async invoices(@Param('id') id: string, @Req() req: any) {
    const c = await ownedCard(req.user.id, id);
    return db.select().from(cardInvoices).where(eq(cardInvoices.cardId, c.id)).orderBy(desc(cardInvoices.refMonth));
  }

  // Sandbox: simula uma compra autorizada pela processadora.
  @Post(':id/sandbox-purchase')
  async purchase(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    sandboxOnly();
    const d = v(z.object({ merchant: z.string({ error: 'Informe o estabelecimento.' }).trim().min(2, 'Informe o estabelecimento.').max(60), category: z.string().trim().max(40).optional(), amount: zMoney(), method: z.enum(['DEBIT', 'CREDIT'], { error: 'Selecione débito ou crédito.' }), installments: z.number().int().min(1).max(12).default(1), online: z.boolean().default(false) }), body);
    const c = await ownedCard(req.user.id, id);
    if (c.status !== 'ACTIVE') throw unprocessable(c.status === 'BLOCKED' ? 'Compra negada: cartão bloqueado.' : 'Compra negada: cartão ainda não ativado.', 'CARD_NOT_ACTIVE');
    if (d.online && !c.online) throw unprocessable('Compra negada: compras online estão desativadas neste cartão.');
    if (d.method === 'DEBIT' && c.func === 'CREDIT') throw unprocessable('Este cartão não possui função débito.');
    if (d.method === 'CREDIT' && c.func === 'DEBIT') throw unprocessable('Este cartão não possui função crédito.');
    const [{ spent }] = await db.select({ spent: sql<number>`coalesce(sum(${cardPurchases.amount}),0)::bigint` }).from(cardPurchases).where(and(eq(cardPurchases.cardId, c.id), gte(cardPurchases.createdAt, new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z'))));
    if (Number(spent) + d.amount > c.dailyLimit) throw unprocessable('Compra negada: limite diário do cartão excedido.', 'DAILY_LIMIT');
    const auth = await integrations.cards.authorize({ amount: d.amount, merchant: d.merchant });
    if (!auth.approved) throw unprocessable('Compra negada pela processadora.');
    const p = await db.transaction(async (tx) => {
      let invoiceId: string | null = null;
      if (d.method === 'DEBIT') {
        await debit(tx, c.accountId, d.amount, { type: 'CARD', description: `Compra no débito — ${d.merchant}`, counterparty: { name: d.merchant }, mode: auth.mode, provider: auth.provider, payload: { cardId: c.id } });
      } else {
        const r = await tx.update(cards).set({ usedLimit: sql`${cards.usedLimit} + ${d.amount}` }).where(and(eq(cards.id, c.id), sql`${cards.creditLimit} - ${cards.usedLimit} >= ${d.amount}`)).returning();
        if (!r.length) throw unprocessable('Compra negada: limite de crédito insuficiente.', 'CREDIT_LIMIT');
        const inv = await openInvoice(tx, c.id);
        await tx.update(cardInvoices).set({ total: sql`${cardInvoices.total} + ${d.amount}` }).where(eq(cardInvoices.id, inv.id));
        invoiceId = inv.id;
      }
      const [row] = await tx.insert(cardPurchases).values({ cardId: c.id, invoiceId, merchant: d.merchant, category: d.category, amount: d.amount, installments: d.method === 'CREDIT' ? d.installments : 1, method: d.method }).returning();
      return row;
    });
    await audit(req, 'CARD_SANDBOX_PURCHASE', 'card', c.id, { amount: d.amount, method: d.method });
    return { ...p, mode: auth.mode };
  }

  @Post('invoices/:invoiceId/pay')
  async payInvoice(@Param('invoiceId') invoiceId: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ amount: zMoney().optional() }), body);
    const [r] = await db.select({ inv: cardInvoices, c: cards }).from(cardInvoices).innerJoin(cards, eq(cards.id, cardInvoices.cardId)).where(and(eq(cardInvoices.id, v(zId, invoiceId)), eq(cards.userId, req.user.id)));
    if (!r) throw notFound('Fatura não encontrada.');
    const open = r.inv.total - r.inv.paid;
    if (open <= 0) throw unprocessable('Esta fatura já está quitada.');
    const amount = Math.min(d.amount ?? open, open);
    await requireKyc(req.user.id);
    const t = await db.transaction(async (tx) => {
      const out = await debit(tx, r.c.accountId, amount, { type: 'INVOICE_PAYMENT', description: `Pagamento de fatura ${r.inv.refMonth} — final ${r.c.last4}`, counterparty: { name: '33T Invest Cartões' }, mode: 'LOCAL', provider: 'tree-ledger' });
      await tx.update(cardInvoices).set({ paid: sql`${cardInvoices.paid} + ${amount}`, status: amount >= open ? 'PAID' : r.inv.status }).where(eq(cardInvoices.id, r.inv.id));
      await tx.update(cards).set({ usedLimit: sql`greatest(0, ${cards.usedLimit} - ${amount})` }).where(eq(cards.id, r.c.id));
      return out;
    });
    await audit(req, 'INVOICE_PAID', 'invoice', r.inv.id, { amount });
    return t;
  }

  @Post('invoices/:invoiceId/installments')
  async installInvoice(@Param('invoiceId') invoiceId: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ installments: z.number({ error: 'Escolha o número de parcelas.' }).int().min(2, 'Escolha de 2 a 12 parcelas.').max(12, 'Escolha de 2 a 12 parcelas.') }), body);
    await requireKyc(req.user.id);
    const result = await db.transaction(async (tx) => {
      const [r] = await tx.select({ inv: cardInvoices, c: cards }).from(cardInvoices).innerJoin(cards, eq(cards.id, cardInvoices.cardId)).where(and(eq(cardInvoices.id, v(zId, invoiceId)), eq(cards.userId, req.user.id))).for('update');
      if (!r) throw notFound('Fatura não encontrada.');
      if (r.inv.status === 'PARCELADA') throw unprocessable('Esta fatura já foi parcelada.');
      const open = r.inv.total - r.inv.paid;
      if (open <= 0) throw unprocessable('Esta fatura já está quitada.');
      const sim = creditSimulation(open, 7.99, d.installments);
      const out = await debit(tx, r.c.accountId, sim.installment, { type: 'INVOICE_PAYMENT', description: `Parcelamento da fatura ${r.inv.refMonth} (1/${d.installments}) — final ${r.c.last4}`, counterparty: { name: '33T Invest Cartões' }, mode: 'LOCAL', provider: 'tree-ledger' });
      const plan = { installments: d.installments, installment: sim.installment, remaining: d.installments - 1, monthlyRate: 7.99, total: sim.total, cetAnnual: sim.cetAnnual };
      await tx.update(cardInvoices).set({ paid: r.inv.total, status: 'PARCELADA', plan }).where(eq(cardInvoices.id, r.inv.id));
      await tx.update(cards).set({ usedLimit: sql`greatest(0, ${cards.usedLimit} - ${open})` }).where(eq(cards.id, r.c.id));
      return { out, plan };
    });
    await audit(req, 'INVOICE_INSTALLED', 'invoice', invoiceId, { installments: d.installments });
    return { ...result.out, payload: undefined, plan: result.plan };
  }

  @Post('invoices/:invoiceId/anticipate')
  async anticipateInvoice(@Param('invoiceId') invoiceId: string, @Req() req: any) {
    await requireKyc(req.user.id);
    const result = await db.transaction(async (tx) => {
      const [r] = await tx.select({ inv: cardInvoices, c: cards }).from(cardInvoices).innerJoin(cards, eq(cards.id, cardInvoices.cardId)).where(and(eq(cardInvoices.id, v(zId, invoiceId)), eq(cards.userId, req.user.id))).for('update');
      if (!r) throw notFound('Fatura não encontrada.');
      const plan = r.inv.plan as any;
      if (r.inv.status !== 'PARCELADA' || !plan || plan.remaining <= 0) throw unprocessable('Não há parcelas a antecipar nesta fatura.');
      const amount = Math.round(plan.remaining * plan.installment * 0.97);
      const out = await debit(tx, r.c.accountId, amount, { type: 'INVOICE_PAYMENT', description: `Antecipação de ${plan.remaining} parcela(s) — fatura ${r.inv.refMonth}`, counterparty: { name: '33T Invest Cartões' }, mode: 'LOCAL', provider: 'tree-ledger' });
      await tx.update(cardInvoices).set({ status: 'PAID', plan: { ...plan, remaining: 0 } }).where(eq(cardInvoices.id, r.inv.id));
      return { out, amount };
    });
    await audit(req, 'INVOICE_ANTICIPATED', 'invoice', invoiceId, { amount: result.amount });
    return { ...result.out, payload: undefined, paidOff: result.amount };
  }
}
