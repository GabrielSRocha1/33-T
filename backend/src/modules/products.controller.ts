import { Body, Controller, Delete, Get, Param, Post, Query, Req } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { addDays, audit, bad, clientIp, credit, debit, notFound, notify, ownedAccount, requireKyc, sandboxOnly, today, unprocessable, v, zId, zMoney } from '../common/core';
import { randomDigits } from '../common/crypto';
import { creditContracts, creditProducts, creditProposals, db, investmentPositions, investmentProducts, users } from '../db/db';
import { integrations } from '../integrations/adapters';
import { creditSimulation, investmentSimulation, SUITABILITY_QUESTIONS, suitabilityProfile } from '../shared/finance';

const MAX_RISK: Record<string, number> = { CONSERVADOR: 2, MODERADO: 4, ARROJADO: 5 };
export const positionValue = (amount: number, annualRate: number, createdAt: Date) => Math.round(amount * Math.pow(1 + annualRate / 100, Math.max(0, (Date.now() - createdAt.getTime()) / 86400000) / 365));

// =============== INVESTIMENTOS ===============
@Controller('investments')
export class InvestmentsController {
  @Get('products')
  async products(@Query() q: any) {
    const f = v(z.object({ type: z.string().max(20).optional(), assetClass: z.string().max(20).optional() }), q);
    const conds = [eq(investmentProducts.active, true)];
    if (f.type) conds.push(eq(investmentProducts.type, f.type));
    if (f.assetClass) conds.push(eq(investmentProducts.assetClass, f.assetClass));
    return db.select().from(investmentProducts).where(and(...conds)).orderBy(investmentProducts.risk, investmentProducts.name);
  }

  @Get('suitability')
  async suitability(@Req() req: any) {
    const [u] = await db.select({ p: users.investorProfile }).from(users).where(eq(users.id, req.user.id));
    return { questions: SUITABILITY_QUESTIONS, profile: u.p, maxRisk: u.p ? MAX_RISK[u.p] : null };
  }

  @Post('suitability')
  async setSuitability(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ answers: z.array(z.number().int().min(0).max(3), { error: 'Responda todas as perguntas.' }).length(SUITABILITY_QUESTIONS.length, 'Responda todas as perguntas.') }), body);
    const r = suitabilityProfile(d.answers);
    await db.update(users).set({ investorProfile: r.profile }).where(eq(users.id, req.user.id));
    await audit(req, 'SUITABILITY_SET', 'user', req.user.id, r);
    return r;
  }

  @Post('simulate')
  async simulate(@Body() body: unknown) {
    const d = v(z.object({ productId: zId, amount: zMoney(), days: z.number().int().min(30, 'Prazo mínimo de 30 dias.').max(3650, 'Prazo máximo de 10 anos.').optional(), monthly: z.number().int().nonnegative().max(1_000_000_00).optional() }), body);
    const [p] = await db.select().from(investmentProducts).where(eq(investmentProducts.id, d.productId));
    if (!p) throw notFound('Produto não encontrado.');
    return { product: { id: p.id, name: p.name, rateLabel: p.rateLabel, risk: p.risk }, ...investmentSimulation({ amount: d.amount, annualRate: p.annualRate, days: d.days ?? p.maturityDays, taxExempt: p.taxExempt, assetClass: p.assetClass, monthly: d.monthly }) };
  }

  @Post('orders')
  async order(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ productId: zId, accountId: zId, amount: zMoney().optional(), quantity: z.number().int().positive('Quantidade inválida.').max(1_000_000).optional(), acknowledgeRisk: z.boolean().default(false) }), body);
    await requireKyc(req.user.id);
    const acc = await ownedAccount(req.user.id, d.accountId);
    const [p] = await db.select().from(investmentProducts).where(and(eq(investmentProducts.id, d.productId), eq(investmentProducts.active, true)));
    if (!p) throw notFound('Produto indisponível.');
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    if (!u.investorProfile) throw unprocessable('Responda o questionário de perfil de investidor antes de investir.', 'SUITABILITY_REQUIRED');
    if (p.risk > MAX_RISK[u.investorProfile] && !d.acknowledgeRisk) throw unprocessable(`Este produto tem risco acima do seu perfil (${u.investorProfile}). Confirme a ciência de risco para prosseguir.`, 'RISK_ACK_REQUIRED');
    let amount: number, quantity: number | null = null;
    if (p.unitPrice) { quantity = d.quantity ?? Math.floor((d.amount ?? 0) / p.unitPrice); if (quantity < 1) throw bad(`Informe ao menos 1 cota/ação (R$ ${(p.unitPrice / 100).toFixed(2)} cada).`); amount = quantity * p.unitPrice; }
    else { if (!d.amount) throw bad('Informe o valor a investir.'); amount = d.amount; }
    if (amount < p.minAmount) throw bad(`O investimento mínimo neste produto é R$ ${(p.minAmount / 100).toFixed(2)}.`);
    const r = await integrations.broker.placeOrder({ productCode: p.code, amount });
    const pos = await db.transaction(async (tx) => {
      await debit(tx, acc.id, amount, { type: 'INVESTMENT', description: `Aplicação — ${p.name}`, counterparty: { name: p.issuer }, mode: r.mode, provider: r.provider, payload: { providerRef: r.ref } });
      const [row] = await tx.insert(investmentPositions).values({ userId: u.id, accountId: acc.id, productId: p.id, amount, quantity, mode: r.mode }).returning();
      return row;
    });
    await audit(req, 'INVESTMENT_ORDER', 'position', pos.id, { product: p.code, amount, mode: r.mode });
    return { ...pos, product: p };
  }

  @Get('portfolio')
  async portfolio(@Req() req: any) {
    const rows = await db.select({ pos: investmentPositions, p: investmentProducts }).from(investmentPositions).innerJoin(investmentProducts, eq(investmentProducts.id, investmentPositions.productId)).where(eq(investmentPositions.userId, req.user.id)).orderBy(desc(investmentPositions.createdAt));
    const positions = rows.map(({ pos, p }) => ({ ...pos, currentValue: pos.status === 'ACTIVE' ? positionValue(pos.amount, p.annualRate, pos.createdAt) : pos.redeemedAmount, product: { id: p.id, name: p.name, type: p.type, assetClass: p.assetClass, ticker: p.ticker, rateLabel: p.rateLabel, risk: p.risk, liquidity: p.liquidity } }));
    const active = positions.filter((x) => x.status === 'ACTIVE');
    const invested = active.reduce((s, x) => s + x.amount, 0), current = active.reduce((s, x) => s + (x.currentValue || 0), 0);
    const allocation: Record<string, number> = {};
    for (const x of active) allocation[x.product.type] = (allocation[x.product.type] || 0) + (x.currentValue || 0);
    return { invested, current, profit: current - invested, allocation: Object.entries(allocation).map(([type, value]) => ({ type, value })), positions, notice: 'Posições em SANDBOX: valorização calculada por taxa constante demonstrativa, sem cotação real de mercado.' };
  }

  @Post('positions/:id/redeem')
  async redeem(@Param('id') id: string, @Req() req: any) {
    const [r] = await db.select({ pos: investmentPositions, p: investmentProducts }).from(investmentPositions).innerJoin(investmentProducts, eq(investmentProducts.id, investmentPositions.productId)).where(and(eq(investmentPositions.id, v(zId, id)), eq(investmentPositions.userId, req.user.id)));
    if (!r) throw notFound('Posição não encontrada.');
    if (r.pos.status !== 'ACTIVE') throw unprocessable('Esta posição já foi resgatada.');
    const gross = positionValue(r.pos.amount, r.p.annualRate, r.pos.createdAt);
    const days = Math.floor((Date.now() - r.pos.createdAt.getTime()) / 86400000);
    const profit = Math.max(0, gross - r.pos.amount);
    const taxPct = r.p.taxExempt ? 0 : r.p.assetClass === 'RENDA_VARIAVEL' ? 15 : days <= 180 ? 22.5 : days <= 360 ? 20 : days <= 720 ? 17.5 : 15;
    const tax = Math.round((profit * taxPct) / 100), net = gross - tax;
    const pr = await integrations.broker.redeem({ positionId: r.pos.id });
    await db.transaction(async (tx) => {
      const upd = await tx.update(investmentPositions).set({ status: 'REDEEMED', redeemedAmount: net, redeemedAt: new Date() }).where(and(eq(investmentPositions.id, r.pos.id), eq(investmentPositions.status, 'ACTIVE'))).returning();
      if (!upd.length) throw unprocessable('Esta posição já foi resgatada.');
      await credit(tx, r.pos.accountId, net, { type: 'REDEMPTION', description: `Resgate — ${r.p.name}`, counterparty: { name: r.p.issuer }, mode: pr.mode, provider: pr.provider, payload: { gross, tax, taxPct } });
    });
    await audit(req, 'INVESTMENT_REDEEMED', 'position', r.pos.id, { gross, tax, net });
    return { gross, tax, taxPct, net, mode: pr.mode };
  }
}

// =============== CRÉDITO ===============
async function creditProduct(id: string) {
  const [p] = await db.select().from(creditProducts).where(and(eq(creditProducts.id, id), eq(creditProducts.active, true)));
  if (!p) throw notFound('Produto de crédito indisponível.');
  return p;
}
function checkBounds(p: typeof creditProducts.$inferSelect, amount: number, term: number) {
  if (amount < p.minAmount || amount > p.maxAmount) throw bad(`O valor deve estar entre R$ ${(p.minAmount / 100).toLocaleString('pt-BR')} e R$ ${(p.maxAmount / 100).toLocaleString('pt-BR')}.`);
  if (term < p.minTerm || term > p.maxTerm) throw bad(`O prazo deve estar entre ${p.minTerm} e ${p.maxTerm} meses.`);
}
const zCredit = z.object({ productId: zId, amount: zMoney(), term: z.number({ error: 'Informe o prazo.' }).int('Prazo inválido.').min(1).max(240) });

@Controller('credit')
export class CreditController {
  @Get('products')
  products() { return db.select().from(creditProducts).where(eq(creditProducts.active, true)).orderBy(creditProducts.monthlyRate); }

  @Post('simulate')
  async simulate(@Body() body: unknown) {
    const d = v(zCredit, body);
    const p = await creditProduct(d.productId);
    checkBounds(p, d.amount, d.term);
    return { product: { id: p.id, name: p.name, type: p.type }, ...creditSimulation(d.amount, p.monthlyRate, d.term), notice: 'Simulação sujeita à análise de crédito. Taxas demonstrativas (sandbox).' };
  }

  @Post('proposals')
  async propose(@Body() body: unknown, @Req() req: any) {
    const d = v(zCredit.extend({ accountId: zId, purpose: z.string().trim().max(200).optional(), monthlyIncome: z.number().int().nonnegative().optional(), collateral: z.string().trim().max(200).optional() }), body);
    await requireKyc(req.user.id);
    const acc = await ownedAccount(req.user.id, d.accountId);
    const p = await creditProduct(d.productId);
    checkBounds(p, d.amount, d.term);
    if (p.audience === 'PJ' && acc.type !== 'PJ') throw unprocessable('Este produto é exclusivo para contas Pessoa Jurídica.');
    if (p.audience === 'PF' && acc.type !== 'PF') throw unprocessable('Este produto é exclusivo para contas Pessoa Física.');
    if (p.requiresCollateral && !d.collateral) throw bad('Descreva a garantia oferecida (imóvel, veículo ou bem).');
    const sim = creditSimulation(d.amount, p.monthlyRate, d.term);
    const an = await integrations.credit.analyze({ amount: d.amount, term: d.term, productType: p.type });
    const [row] = await db.insert(creditProposals).values({ userId: req.user.id, accountId: acc.id, productId: p.id, amount: d.amount, term: d.term, monthlyRate: p.monthlyRate, installment: sim.installment, totalAmount: sim.total, cetAnnual: sim.cetAnnual, mode: an.mode, details: { purpose: d.purpose, monthlyIncome: d.monthlyIncome, collateral: d.collateral, iof: sim.iof, sandboxScore: an.score, recommendation: an.recommendation, providerRef: an.ref } }).returning();
    await audit(req, 'CREDIT_PROPOSAL_CREATED', 'credit_proposal', row.id, { amount: d.amount, term: d.term });
    await notify(req.user.id, 'Proposta de crédito recebida', `Sua proposta de ${p.name} está em análise.`);
    return { ...row, product: p };
  }

  @Get('proposals')
  async proposals(@Req() req: any) {
    const rows = await db.select({ pr: creditProposals, p: creditProducts }).from(creditProposals).innerJoin(creditProducts, eq(creditProducts.id, creditProposals.productId)).where(eq(creditProposals.userId, req.user.id)).orderBy(desc(creditProposals.createdAt));
    return rows.map((r) => ({ ...r.pr, product: { id: r.p.id, name: r.p.name, type: r.p.type } }));
  }

  @Get('contracts')
  contracts(@Req() req: any) { return db.select().from(creditContracts).where(eq(creditContracts.userId, req.user.id)).orderBy(desc(creditContracts.signedAt)); }

  @Post('proposals/:id/sandbox-decision')
  async sandboxDecision(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    sandboxOnly();
    const d = v(z.object({ approve: z.boolean({ error: 'Informe a decisão.' }) }), body);
    const r = await db.update(creditProposals).set({ status: d.approve ? 'APPROVED' : 'REJECTED', decisionNote: 'Decisão simulada em sandbox.' }).where(and(eq(creditProposals.id, v(zId, id)), eq(creditProposals.userId, req.user.id), eq(creditProposals.status, 'IN_ANALYSIS'))).returning();
    if (!r.length) throw unprocessable('A proposta não está em análise.');
    await audit(req, 'CREDIT_SANDBOX_DECISION', 'credit_proposal', id, d);
    return r[0];
  }

  @Post('proposals/:id/accept')
  async accept(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ acceptTerms: z.literal(true, { error: 'É necessário aceitar os termos do contrato.' }) }), body);
    const [pr] = await db.select().from(creditProposals).where(and(eq(creditProposals.id, v(zId, id)), eq(creditProposals.userId, req.user.id)));
    if (!pr) throw notFound('Proposta não encontrada.');
    if (pr.status !== 'APPROVED') throw unprocessable('Somente propostas aprovadas podem ser contratadas.');
    const sim = creditSimulation(pr.amount, pr.monthlyRate, pr.term);
    const f = await integrations.credit.formalize({ proposalId: pr.id });
    const contract = await db.transaction(async (tx) => {
      const upd = await tx.update(creditProposals).set({ status: 'CONTRACTED' }).where(and(eq(creditProposals.id, pr.id), eq(creditProposals.status, 'APPROVED'))).returning();
      if (!upd.length) throw unprocessable('Proposta já contratada.');
      const schedule = sim.schedule.map((s, i) => ({ ...s, dueDate: addDays(today(), 30 * (i + 1)), status: 'PENDING' }));
      const [c] = await tx.insert(creditContracts).values({ proposalId: pr.id, userId: pr.userId, number: 'CCB' + new Date().getFullYear() + randomDigits(8), amount: pr.amount, term: pr.term, installment: pr.installment, outstanding: sim.total, schedule, signatureIp: clientIp(req) }).returning();
      await credit(tx, pr.accountId, pr.amount, { type: 'CREDIT_DISBURSEMENT', description: `Liberação de crédito — contrato ${c.number}`, counterparty: { name: '33T Invest Crédito' }, mode: f.mode, provider: f.provider, payload: { providerRef: f.ref } });
      return c;
    });
    await audit(req, 'CREDIT_CONTRACT_SIGNED', 'credit_contract', contract.id, { acceptTerms: d.acceptTerms, mode: f.mode });
    await notify(pr.userId, 'Crédito liberado', `O valor do contrato ${contract.number} foi creditado na sua conta (sandbox).`);
    return contract;
  }

  @Delete('proposals/:id')
  async cancel(@Param('id') id: string, @Req() req: any) {
    const r = await db.update(creditProposals).set({ status: 'CANCELED' }).where(and(eq(creditProposals.id, v(zId, id)), eq(creditProposals.userId, req.user.id), eq(creditProposals.status, 'IN_ANALYSIS'))).returning();
    if (!r.length) throw unprocessable('Somente propostas em análise podem ser canceladas.');
    return { ok: true };
  }
}
