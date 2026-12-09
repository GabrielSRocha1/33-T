import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { and, desc, eq, gte, ilike, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { audit, bad, notFound, notify, Roles, STAFF, unprocessable, v, zId } from '../common/core';
import { decryptBuf } from '../common/crypto';
import { accounts, auditLogs, companies, creditProducts, creditProposals, db, documents, insuranceProducts, investmentProducts, kycCases, merchants, partners, posRequests, sessions, supportMessages, supportTickets, transactions, users } from '../db/db';
import { publicUser } from './auth.controller';
import { decideKyc } from './kyc.controller';
import { deliverTerminals } from './pos.controller';

const zLimit = z.coerce.number().int().min(1).max(500).default(100);
const cnt = sql<number>`count(*)::int`;

@Roles(...STAFF)
@Controller('admin')
export class AdminController {
  @Get('dashboard')
  async dashboard() {
    const day = new Date(Date.now() - 86400000 * 30);
    const [[u], [k], [a], [t], [cp], [pr], [tk], byType] = await Promise.all([
      db.select({ total: cnt, active: sql<number>`count(*) filter (where ${users.status}='ACTIVE')::int`, blocked: sql<number>`count(*) filter (where ${users.status}='BLOCKED')::int` }).from(users).where(eq(users.role, 'USER')),
      db.select({ review: sql<number>`count(*) filter (where ${kycCases.status}='IN_REVIEW')::int`, approved: sql<number>`count(*) filter (where ${kycCases.status}='APPROVED')::int`, rejected: sql<number>`count(*) filter (where ${kycCases.status}='REJECTED')::int` }).from(kycCases),
      db.select({ pf: sql<number>`count(*) filter (where ${accounts.type}='PF')::int`, pj: sql<number>`count(*) filter (where ${accounts.type}='PJ')::int`, balance: sql<number>`coalesce(sum(${accounts.balance}),0)::bigint` }).from(accounts),
      db.select({ count: cnt, volume: sql<number>`coalesce(sum(${transactions.amount}),0)::bigint` }).from(transactions).where(and(eq(transactions.status, 'COMPLETED'), gte(transactions.createdAt, day))),
      db.select({ n: cnt }).from(creditProposals).where(eq(creditProposals.status, 'IN_ANALYSIS')),
      db.select({ n: cnt }).from(posRequests).where(eq(posRequests.status, 'REQUESTED')),
      db.select({ n: cnt }).from(supportTickets).where(eq(supportTickets.status, 'OPEN')),
      db.select({ type: transactions.type, count: cnt, volume: sql<number>`sum(${transactions.amount})::bigint` }).from(transactions).where(and(eq(transactions.status, 'COMPLETED'), gte(transactions.createdAt, day))).groupBy(transactions.type),
    ]);
    return { users: u, kyc: k, accounts: { ...a, balance: Number(a.balance) }, transactions30d: { count: t.count, volume: Number(t.volume) }, pending: { kyc: k.review, credit: cp.n, pos: pr.n, tickets: tk.n }, byType: byType.map((b) => ({ ...b, volume: Number(b.volume) })) };
  }

  // ---------- Usuários ----------
  @Get('users')
  async users(@Query() q: any) {
    const f = v(z.object({ q: z.string().trim().max(80).optional(), status: z.string().max(30).optional(), limit: zLimit }), q);
    const conds = [];
    if (f.q) conds.push(or(ilike(users.fullName, `%${f.q}%`), ilike(users.email, `%${f.q}%`)));
    if (f.status) conds.push(eq(users.status, f.status));
    const rows = await db.select({ u: users, kyc: kycCases.status }).from(users).leftJoin(kycCases, eq(kycCases.userId, users.id)).where(conds.length ? and(...conds) : undefined).orderBy(desc(users.createdAt)).limit(f.limit);
    return rows.map((r) => ({ ...publicUser(r.u), kycStatus: r.kyc }));
  }

  @Get('users/:id')
  async user(@Param('id') id: string, @Req() req: any) {
    const [u] = await db.select().from(users).where(eq(users.id, v(zId, id)));
    if (!u) throw notFound('Usuário não encontrado.');
    const [[k], accs, comps, sess] = await Promise.all([
      db.select().from(kycCases).where(eq(kycCases.userId, u.id)),
      db.select().from(accounts).where(eq(accounts.userId, u.id)),
      db.select().from(companies).where(eq(companies.ownerId, u.id)),
      db.select({ n: cnt }).from(sessions).where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt))),
    ]);
    await audit(req, 'ADMIN_USER_VIEWED', 'user', u.id);
    return { ...publicUser(u), kyc: k ? { id: k.id, status: k.status, score: k.score, reason: k.reason, mode: k.mode } : null, accounts: accs, companies: comps, activeSessions: sess[0].n };
  }

  @Roles('ADMIN') @Patch('users/:id')
  async updateUser(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ status: z.enum(['ACTIVE', 'BLOCKED']).optional(), role: z.enum(['USER', 'ADMIN', 'COMPLIANCE', 'SUPPORT']).optional() }), body);
    if (!d.status && !d.role) throw bad('Nenhuma alteração informada.');
    if (id === req.user.id) throw unprocessable('Você não pode alterar o próprio acesso.');
    const [u] = await db.update(users).set(d).where(eq(users.id, v(zId, id))).returning();
    if (!u) throw notFound('Usuário não encontrado.');
    if (d.status === 'BLOCKED') await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt)));
    await audit(req, 'ADMIN_USER_UPDATED', 'user', u.id, d);
    return publicUser(u);
  }

  // ---------- KYC ----------
  @Roles('ADMIN', 'COMPLIANCE') @Get('kyc')
  async kycList(@Query() q: any) {
    const f = v(z.object({ status: z.string().max(30).optional(), limit: zLimit }), q);
    const rows = await db.select({ k: kycCases, name: users.fullName, email: users.email, cpf: users.cpfMasked }).from(kycCases).innerJoin(users, eq(users.id, kycCases.userId)).where(f.status ? eq(kycCases.status, f.status) : undefined).orderBy(desc(kycCases.submittedAt)).limit(f.limit);
    return rows.map((r) => ({ id: r.k.id, userId: r.k.userId, status: r.k.status, mode: r.k.mode, score: r.k.score, faceMatch: r.k.faceMatch, livenessPassed: r.k.livenessPassed, submittedAt: r.k.submittedAt, decidedAt: r.k.decidedAt, reason: r.k.reason, fullName: r.name, email: r.email, cpfMasked: r.cpf }));
  }

  @Roles('ADMIN', 'COMPLIANCE') @Get('kyc/:id')
  async kycDetail(@Param('id') id: string, @Req() req: any) {
    const [r] = await db.select({ k: kycCases, u: users }).from(kycCases).innerJoin(users, eq(users.id, kycCases.userId)).where(eq(kycCases.id, v(zId, id)));
    if (!r) throw notFound('Processo de KYC não encontrado.');
    const docs = await db.select({ id: documents.id, type: documents.type, fileName: documents.fileName, mimeType: documents.mimeType, size: documents.size, sha256: documents.sha256, createdAt: documents.createdAt }).from(documents).where(eq(documents.userId, r.u.id));
    await audit(req, 'ADMIN_KYC_VIEWED', 'kyc', r.k.id);
    return { ...r.k, user: publicUser(r.u), documents: docs };
  }

  // Conteúdo do documento é decifrado sob demanda e todo acesso é auditado.
  @Roles('ADMIN', 'COMPLIANCE') @Get('documents/:id')
  async document(@Param('id') id: string, @Req() req: any) {
    const [d] = await db.select().from(documents).where(eq(documents.id, v(zId, id)));
    if (!d) throw notFound('Documento não encontrado.');
    await audit(req, 'ADMIN_DOCUMENT_VIEWED', 'document', d.id, { type: d.type, owner: d.userId });
    return { id: d.id, type: d.type, fileName: d.fileName, mimeType: d.mimeType, dataBase64: decryptBuf(d.contentEnc).toString('base64') };
  }

  @Roles('ADMIN', 'COMPLIANCE') @Post('kyc/:id/decision')
  async kycDecision(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ decision: z.enum(['APPROVED', 'REJECTED', 'CORRECTION_REQUESTED'], { error: 'Decisão inválida.' }), reason: z.string().trim().max(300).optional() }), body);
    if (d.decision !== 'APPROVED' && !d.reason) throw bad('Informe o motivo da reprovação ou da correção solicitada.');
    const [k] = await db.select().from(kycCases).where(eq(kycCases.id, v(zId, id)));
    if (!k) throw notFound('Processo de KYC não encontrado.');
    if (k.status !== 'IN_REVIEW') throw unprocessable('Somente cadastros em análise podem receber decisão.');
    await decideKyc(k.userId, d.decision, d.reason || null, req.user.id, 'admin');
    await audit(req, 'ADMIN_KYC_DECISION', 'kyc', k.id, d);
    return { ok: true, status: d.decision };
  }

  // ---------- Contas e operações ----------
  @Get('accounts')
  async accounts(@Query() q: any) {
    const f = v(z.object({ type: z.enum(['PF', 'PJ']).optional(), limit: zLimit }), q);
    const rows = await db.select({ a: accounts, email: users.email, cnpj: companies.cnpj }).from(accounts).innerJoin(users, eq(users.id, accounts.userId)).leftJoin(companies, eq(companies.id, accounts.companyId)).where(f.type ? eq(accounts.type, f.type) : undefined).orderBy(desc(accounts.createdAt)).limit(f.limit);
    return rows.map((r) => ({ ...r.a, ownerEmail: r.email, cnpj: r.cnpj }));
  }

  @Roles('ADMIN') @Patch('accounts/:id')
  async updateAccount(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ status: z.enum(['ACTIVE', 'BLOCKED'], { error: 'Status inválido.' }) }), body);
    const [a] = await db.update(accounts).set(d).where(eq(accounts.id, v(zId, id))).returning();
    if (!a) throw notFound('Conta não encontrada.');
    await audit(req, 'ADMIN_ACCOUNT_UPDATED', 'account', a.id, d);
    return a;
  }

  @Get('transactions')
  async transactions(@Query() q: any) {
    const f = v(z.object({ type: z.string().max(30).optional(), status: z.string().max(20).optional(), limit: zLimit }), q);
    const conds = [];
    if (f.type) conds.push(eq(transactions.type, f.type));
    if (f.status) conds.push(eq(transactions.status, f.status));
    const rows = await db.select({ t: transactions, number: accounts.number, holder: accounts.holderName }).from(transactions).innerJoin(accounts, eq(accounts.id, transactions.accountId)).where(conds.length ? and(...conds) : undefined).orderBy(desc(transactions.createdAt)).limit(f.limit);
    return rows.map((r) => ({ ...r.t, payload: undefined, accountNumber: r.number, holderName: r.holder }));
  }

  // ---------- Parceiros ----------
  @Get('partners')
  partners() { return db.select().from(partners).orderBy(partners.category, partners.name); }

  @Roles('ADMIN') @Post('partners')
  async createPartner(@Body() body: unknown, @Req() req: any) {
    const d = v(zPartner, body);
    const [p] = await db.insert(partners).values(d).returning();
    await audit(req, 'ADMIN_PARTNER_CREATED', 'partner', p.id);
    return p;
  }

  @Roles('ADMIN') @Patch('partners/:id')
  async updatePartner(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(zPartner.partial(), body);
    if (d.status === 'HOMOLOGATED') await audit(req, 'ADMIN_PARTNER_MARKED_HOMOLOGATED', 'partner', id);
    const [p] = await db.update(partners).set(d).where(eq(partners.id, v(zId, id))).returning();
    if (!p) throw notFound('Parceiro não encontrado.');
    await audit(req, 'ADMIN_PARTNER_UPDATED', 'partner', p.id, d);
    return p;
  }

  @Roles('ADMIN') @Delete('partners/:id')
  async deletePartner(@Param('id') id: string, @Req() req: any) {
    const r = await db.delete(partners).where(eq(partners.id, v(zId, id))).returning();
    if (!r.length) throw notFound('Parceiro não encontrado.');
    await audit(req, 'ADMIN_PARTNER_DELETED', 'partner', id);
    return { ok: true };
  }

  // ---------- Crédito ----------
  @Get('credit/proposals')
  async creditProposals(@Query() q: any) {
    const f = v(z.object({ status: z.string().max(20).optional(), limit: zLimit }), q);
    const rows = await db.select({ pr: creditProposals, product: creditProducts.name, name: users.fullName, email: users.email }).from(creditProposals).innerJoin(creditProducts, eq(creditProducts.id, creditProposals.productId)).innerJoin(users, eq(users.id, creditProposals.userId)).where(f.status ? eq(creditProposals.status, f.status) : undefined).orderBy(desc(creditProposals.createdAt)).limit(f.limit);
    return rows.map((r) => ({ ...r.pr, productName: r.product, userName: r.name, userEmail: r.email }));
  }

  @Roles('ADMIN') @Post('credit/proposals/:id/decision')
  async creditDecision(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ approve: z.boolean({ error: 'Informe a decisão.' }), note: z.string().trim().max(300).optional() }), body);
    if (!d.approve && !d.note) throw bad('Informe o motivo da reprovação.');
    const r = await db.update(creditProposals).set({ status: d.approve ? 'APPROVED' : 'REJECTED', decisionNote: d.note, decidedBy: req.user.id }).where(and(eq(creditProposals.id, v(zId, id)), eq(creditProposals.status, 'IN_ANALYSIS'))).returning();
    if (!r.length) throw unprocessable('A proposta não está em análise.');
    await notify(r[0].userId, d.approve ? 'Crédito aprovado' : 'Crédito não aprovado', d.approve ? 'Sua proposta foi aprovada. Revise e aceite o contrato para receber o valor.' : d.note || 'Sua proposta não foi aprovada.');
    await audit(req, 'ADMIN_CREDIT_DECISION', 'credit_proposal', id, d);
    return r[0];
  }

  // ---------- Produtos ----------
  @Get('products/:kind')
  products(@Param('kind') kind: string) {
    if (kind === 'investments') return db.select().from(investmentProducts).orderBy(investmentProducts.type, investmentProducts.name);
    if (kind === 'insurance') return db.select().from(insuranceProducts).orderBy(insuranceProducts.name);
    if (kind === 'credit') return db.select().from(creditProducts).orderBy(creditProducts.name);
    throw notFound('Catálogo não encontrado.');
  }

  @Roles('ADMIN') @Post('products/investments')
  async createInvestment(@Body() body: unknown, @Req() req: any) {
    const d = v(zInvestment, body);
    const [dup] = await db.select().from(investmentProducts).where(eq(investmentProducts.code, d.code));
    if (dup) throw bad('Já existe um produto com este código.');
    const [p] = await db.insert(investmentProducts).values(d).returning();
    await audit(req, 'ADMIN_INVESTMENT_PRODUCT_CREATED', 'investment_product', p.id);
    return p;
  }

  @Roles('ADMIN') @Patch('products/investments/:id')
  async updateInvestment(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(zInvestment.omit({ code: true }).partial(), body);
    const [p] = await db.update(investmentProducts).set(d).where(eq(investmentProducts.id, v(zId, id))).returning();
    if (!p) throw notFound('Produto não encontrado.');
    await audit(req, 'ADMIN_INVESTMENT_PRODUCT_UPDATED', 'investment_product', p.id, d);
    return p;
  }

  @Roles('ADMIN') @Post('products/insurance')
  async createInsurance(@Body() body: unknown, @Req() req: any) {
    const d = v(zInsurance, body);
    const [dup] = await db.select().from(insuranceProducts).where(eq(insuranceProducts.code, d.code));
    if (dup) throw bad('Já existe um produto com este código.');
    const [p] = await db.insert(insuranceProducts).values(d).returning();
    await audit(req, 'ADMIN_INSURANCE_PRODUCT_CREATED', 'insurance_product', p.id);
    return p;
  }

  @Roles('ADMIN') @Patch('products/insurance/:id')
  async updateInsurance(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(zInsurance.omit({ code: true }).partial(), body);
    const [p] = await db.update(insuranceProducts).set(d).where(eq(insuranceProducts.id, v(zId, id))).returning();
    if (!p) throw notFound('Produto não encontrado.');
    await audit(req, 'ADMIN_INSURANCE_PRODUCT_UPDATED', 'insurance_product', p.id, d);
    return p;
  }

  @Roles('ADMIN') @Patch('products/credit/:id')
  async updateCredit(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ monthlyRate: z.number().positive('Taxa inválida.').max(20).optional(), active: z.boolean().optional() }), body);
    const [p] = await db.update(creditProducts).set(d).where(eq(creditProducts.id, v(zId, id))).returning();
    if (!p) throw notFound('Produto não encontrado.');
    await audit(req, 'ADMIN_CREDIT_PRODUCT_UPDATED', 'credit_product', p.id, d);
    return p;
  }

  // ---------- Solicitações ----------
  @Get('requests')
  async requests() {
    const [pos, tickets] = await Promise.all([
      db.select({ r: posRequests, merchant: merchants.tradeName }).from(posRequests).innerJoin(merchants, eq(merchants.id, posRequests.merchantId)).orderBy(desc(posRequests.createdAt)).limit(200),
      db.select({ t: supportTickets, name: users.fullName, email: users.email }).from(supportTickets).innerJoin(users, eq(users.id, supportTickets.userId)).orderBy(desc(supportTickets.updatedAt)).limit(200),
    ]);
    const msgs = await db.select().from(supportMessages).orderBy(supportMessages.createdAt).limit(2000);
    return { pos: pos.map((p) => ({ ...p.r, merchantName: p.merchant })), tickets: tickets.map((t) => ({ ...t.t, userName: t.name, userEmail: t.email, messages: msgs.filter((m) => m.ticketId === t.t.id).map((m) => ({ fromStaff: m.fromStaff, body: m.body, createdAt: m.createdAt })) })) };
  }

  @Roles('ADMIN') @Post('pos/requests/:id/decision')
  async posDecision(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ approve: z.boolean({ error: 'Informe a decisão.' }), note: z.string().trim().max(300).optional() }), body);
    const [r] = await db.select({ r: posRequests, userId: merchants.userId }).from(posRequests).innerJoin(merchants, eq(merchants.id, posRequests.merchantId)).where(eq(posRequests.id, v(zId, id)));
    if (!r) throw notFound('Pedido não encontrado.');
    if (r.r.status !== 'REQUESTED') throw unprocessable('Este pedido já foi tratado.');
    if (d.approve) await db.transaction((tx) => deliverTerminals(tx, r.r));
    else await db.update(posRequests).set({ status: 'REJECTED', note: d.note }).where(eq(posRequests.id, r.r.id));
    await notify(r.userId, d.approve ? 'Maquininhas liberadas' : 'Pedido de maquininha recusado', d.approve ? 'Seu pedido foi aprovado e as maquininhas foram vinculadas à sua conta PJ.' : d.note || 'Seu pedido não foi aprovado.');
    await audit(req, 'ADMIN_POS_DECISION', 'pos_request', id, d);
    return { ok: true };
  }

  @Post('tickets/:id/reply')
  async ticketReply(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ message: z.string({ error: 'Escreva a resposta.' }).trim().min(1, 'Escreva a resposta.').max(2000), close: z.boolean().default(false) }), body);
    const [t] = await db.select().from(supportTickets).where(eq(supportTickets.id, v(zId, id)));
    if (!t) throw notFound('Chamado não encontrado.');
    await db.insert(supportMessages).values({ ticketId: t.id, authorId: req.user.id, fromStaff: true, body: d.message });
    await db.update(supportTickets).set({ status: d.close ? 'CLOSED' : 'ANSWERED', updatedAt: new Date() }).where(eq(supportTickets.id, t.id));
    await notify(t.userId, 'Resposta do atendimento', `Seu chamado "${t.subject}" recebeu uma resposta.`);
    await audit(req, 'ADMIN_TICKET_REPLIED', 'ticket', t.id, { close: d.close });
    return { ok: true };
  }

  // ---------- Relatórios e auditoria ----------
  @Get('reports')
  async reports() {
    const since = new Date(Date.now() - 86400000 * 30);
    const [daily, signups, modes] = await Promise.all([
      db.select({ day: sql<string>`to_char(${transactions.createdAt}, 'YYYY-MM-DD')`, count: cnt, volume: sql<number>`sum(${transactions.amount})::bigint` }).from(transactions).where(and(eq(transactions.status, 'COMPLETED'), gte(transactions.createdAt, since))).groupBy(sql`1`).orderBy(sql`1`),
      db.select({ day: sql<string>`to_char(${users.createdAt}, 'YYYY-MM-DD')`, count: cnt }).from(users).where(gte(users.createdAt, since)).groupBy(sql`1`).orderBy(sql`1`),
      db.select({ mode: transactions.mode, count: cnt, volume: sql<number>`sum(${transactions.amount})::bigint` }).from(transactions).where(eq(transactions.status, 'COMPLETED')).groupBy(transactions.mode),
    ]);
    return { daily: daily.map((d) => ({ ...d, volume: Number(d.volume) })), signups, byMode: modes.map((m) => ({ ...m, volume: Number(m.volume) })) };
  }

  @Roles('ADMIN', 'COMPLIANCE') @Get('audit')
  async audit(@Query() q: any) {
    const f = v(z.object({ action: z.string().trim().max(60).optional(), limit: zLimit }), q);
    const rows = await db.select({ l: auditLogs, email: users.email }).from(auditLogs).leftJoin(users, eq(users.id, auditLogs.actorId)).where(f.action ? ilike(auditLogs.action, `%${f.action}%`) : undefined).orderBy(desc(auditLogs.createdAt)).limit(f.limit);
    return rows.map((r) => ({ ...r.l, actorEmail: r.email }));
  }
}

const zPartner = z.object({
  name: z.string({ error: 'Informe o nome do parceiro.' }).trim().min(2, 'Informe o nome do parceiro.').max(80),
  category: z.enum(['BANK', 'KYC', 'CARD_PROCESSOR', 'PAYMENTS', 'INVESTMENTS', 'CREDIT', 'INSURER', 'ACQUIRER'], { error: 'Categoria inválida.' }),
  status: z.enum(['PENDING_CREDENTIALS', 'SANDBOX', 'HOMOLOGATED', 'DISABLED'], { error: 'Status inválido.' }).default('PENDING_CREDENTIALS'),
  contact: z.string().trim().max(120).optional(), notes: z.string().trim().max(400).optional(),
});
const zInvestment = z.object({
  code: z.string({ error: 'Informe o código.' }).trim().regex(/^[a-z0-9-]{2,30}$/, 'Código: use letras minúsculas, números e hífen.'),
  type: z.enum(['CDB', 'LCI', 'LCA', 'TESOURO', 'FUNDO', 'FII', 'ACAO_BR', 'ACAO_INT', 'ETF'], { error: 'Tipo inválido.' }),
  assetClass: z.enum(['RENDA_FIXA', 'RENDA_VARIAVEL'], { error: 'Classe inválida.' }),
  name: z.string({ error: 'Informe o nome.' }).trim().min(3, 'Informe o nome do produto.').max(80), issuer: z.string({ error: 'Informe o emissor.' }).trim().min(2, 'Informe o emissor.').max(80),
  ticker: z.string().trim().max(10).nullable().optional(), rateLabel: z.string({ error: 'Informe a rentabilidade.' }).trim().min(2).max(40),
  annualRate: z.number({ error: 'Informe a taxa anual.' }).min(0).max(100), risk: z.number().int().min(1).max(5),
  minAmount: z.number().int().positive('Valor mínimo inválido.'), liquidity: z.string().trim().min(2).max(60), maturityDays: z.number().int().min(1).max(11000),
  taxExempt: z.boolean().default(false), unitPrice: z.number().int().positive().nullable().optional(), description: z.string().trim().max(400).optional(), active: z.boolean().default(true),
});
const zInsurance = z.object({
  code: z.string({ error: 'Informe o código.' }).trim().regex(/^[a-z0-9-]{2,30}$/, 'Código: use letras minúsculas, números e hífen.'),
  type: z.string({ error: 'Informe o tipo.' }).trim().min(2).max(30), name: z.string({ error: 'Informe o nome.' }).trim().min(3, 'Informe o nome do seguro.').max(80),
  audience: z.enum(['PF', 'PJ', 'BOTH'], { error: 'Público inválido.' }), basePremium: z.number().int().positive('Prêmio inválido.'), baseCoverage: z.number().int().positive('Cobertura inválida.'),
  coverages: z.array(z.string().trim().min(2).max(80)).min(1, 'Informe ao menos uma cobertura.').max(12), description: z.string().trim().max(400).optional(), active: z.boolean().default(true),
});
