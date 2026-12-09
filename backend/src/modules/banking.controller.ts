import { Body, Controller, Delete, Get, Param, Post, Query, Req } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { addDays, audit, bad, conflict, credit, debit, notFound, notify, ownedAccount, requireKyc, sandboxOnly, today, unprocessable, v, zDateFuture, zId, zMoney } from '../common/core';
import { authCode, decrypt, randomDigits } from '../common/crypto';
import { accounts, charges, companies, db, pixKeys, transactions, users } from '../db/db';
import { integrations } from '../integrations/adapters';
import { BANKS, parseBoleto, parseBrCode, pixBrCode } from '../shared/finance';
import { detectPixKey, isValidCNPJ, isValidCPF, onlyDigits } from '../shared/validators';

const normKey = (k: string) => { const t = detectPixKey(k); return t === 'CPF' || t === 'CNPJ' ? onlyDigits(k) : t === 'PHONE' ? '+55' + onlyDigits(k).replace(/^55(?=\d{10,11}$)/, '') : k.trim().toLowerCase(); };

async function newAccountNumber() {
  for (let i = 0; i < 10; i++) {
    const base = randomDigits(7);
    const dv = base.split('').reduce((s, d, idx) => s + Number(d) * (8 - idx), 0) % 11 % 10;
    const number = `${base}-${dv}`;
    const [e] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.number, number));
    if (!e) return number;
  }
  throw new Error('Falha ao gerar número de conta');
}

export type OutSpec =
  | { kind: 'PIX'; accountId: string; amount: number; key?: string; brCode?: string; description?: string }
  | { kind: 'TED'; accountId: string; amount: number; bankCode: string; branch: string; number: string; holderName: string; document: string; description?: string }
  | { kind: 'BOLETO'; accountId: string; amount: number; line: string; description?: string };

// Executa uma saída (imediata ou agendada). Operações entre contas 33T Invest são LOCAIS; as demais passam pelo adaptador bancário.
export async function executeOutgoing(userId: string, spec: OutSpec, scheduledId?: string) {
  const src = await ownedAccount(userId, spec.accountId);
  return db.transaction(async (tx) => {
    if (spec.kind === 'PIX') {
      let key = spec.key ? normKey(spec.key) : '';
      let charge: typeof charges.$inferSelect | undefined;
      if (spec.brCode) {
        const p = parseBrCode(spec.brCode);
        if (!p.ok) throw bad('QR Code / Pix Copia e Cola inválido.');
        key = normKey(p.key!);
        if (p.amount && p.amount !== spec.amount) throw bad('O valor informado difere do valor da cobrança.');
        if (p.txid) [charge] = await tx.select().from(charges).where(eq(charges.txid, p.txid));
        if (charge && charge.status !== 'PENDING') throw unprocessable('Esta cobrança já foi paga ou cancelada.');
      }
      const [internal] = await tx.select({ accountId: pixKeys.accountId, holder: accounts.holderName }).from(pixKeys).innerJoin(accounts, eq(accounts.id, pixKeys.accountId)).where(eq(pixKeys.key, key));
      if (internal) {
        if (internal.accountId === src.id) throw bad('A conta de destino é a mesma de origem.');
        const out = await debit(tx, src.id, spec.amount, { type: 'PIX', description: spec.description || 'Pix enviado', counterparty: { name: internal.holder, key, institution: '33T Invest' }, mode: 'LOCAL', provider: 'tree-ledger', scheduledId });
        await credit(tx, internal.accountId, spec.amount, { type: 'PIX', description: spec.description || 'Pix recebido', counterparty: { name: src.holderName, institution: '33T Invest' }, mode: 'LOCAL', provider: 'tree-ledger' });
        if (charge) await tx.update(charges).set({ status: 'PAID', paidAt: new Date(), payerName: src.holderName }).where(eq(charges.id, charge.id));
        return out;
      }
      const out = await debit(tx, src.id, spec.amount, { type: 'PIX', description: spec.description || 'Pix enviado', counterparty: { key }, scheduledId });
      const r = await integrations.banking.pixOut({ amount: spec.amount, key, description: spec.description });
      const [upd] = await tx.update(transactions).set({ mode: r.mode, provider: r.provider, counterparty: { key, name: r.recipientName, institution: 'Externa' }, payload: { providerRef: r.ref } }).where(eq(transactions.id, out.id)).returning();
      return upd;
    }
    if (spec.kind === 'TED') {
      if (spec.bankCode === '000') {
        const [dest] = await tx.select().from(accounts).where(eq(accounts.number, spec.number));
        if (!dest) throw notFound('Conta 33T Invest de destino não encontrada.');
        if (dest.id === src.id) throw bad('A conta de destino é a mesma de origem.');
        const out = await debit(tx, src.id, spec.amount, { type: 'TRANSFER', description: spec.description || 'Transferência entre contas 33T Invest', counterparty: { name: dest.holderName, bank: '33T Invest', branch: dest.branch, number: dest.number }, mode: 'LOCAL', provider: 'tree-ledger', scheduledId });
        await credit(tx, dest.id, spec.amount, { type: 'TRANSFER', description: 'Transferência recebida', counterparty: { name: src.holderName, bank: '33T Invest', number: src.number }, mode: 'LOCAL', provider: 'tree-ledger' });
        return out;
      }
      const out = await debit(tx, src.id, spec.amount, { type: 'TED', description: spec.description || 'TED enviada', counterparty: { name: spec.holderName, bank: spec.bankCode, branch: spec.branch, number: spec.number, document: spec.document }, scheduledId });
      const r = await integrations.banking.tedOut(spec);
      const [upd] = await tx.update(transactions).set({ mode: r.mode, provider: r.provider, payload: { providerRef: r.ref } }).where(eq(transactions.id, out.id)).returning();
      return upd;
    }
    const b = parseBoleto(spec.line);
    if (!b.ok) throw bad(b.error!);
    const out = await debit(tx, src.id, spec.amount, { type: b.kind === 'UTILITY' ? 'UTILITY' : 'BOLETO', description: spec.description || (b.kind === 'UTILITY' ? 'Pagamento de conta de consumo' : 'Pagamento de boleto'), counterparty: { line: onlyDigits(spec.line), bank: b.bank }, scheduledId });
    const r = await integrations.banking.payBill({ line: onlyDigits(spec.line), amount: spec.amount });
    const [upd] = await tx.update(transactions).set({ mode: r.mode, provider: r.provider, payload: { providerRef: r.ref, dueDate: b.dueDate } }).where(eq(transactions.id, out.id)).returning();
    return upd;
  });
}

async function scheduleOrRun(req: any, spec: OutSpec, scheduledFor: string | undefined, type: string, description: string, counterparty: any) {
  await requireKyc(req.user.id);
  const acc = await ownedAccount(req.user.id, spec.accountId);
  if (scheduledFor && scheduledFor > today()) {
    if (scheduledFor > addDays(today(), 365)) throw bad('O agendamento pode ser feito para até 12 meses.');
    const [t] = await db.insert(transactions).values({ accountId: acc.id, direction: 'OUT', type, amount: spec.amount, status: 'SCHEDULED', description, counterparty, scheduledFor, authCode: authCode(), mode: 'LOCAL', payload: { spec } }).returning();
    await audit(req, 'PAYMENT_SCHEDULED', 'transaction', t.id, { type, amount: spec.amount, scheduledFor });
    return t;
  }
  if (scheduledFor && scheduledFor < today()) throw bad('A data de agendamento não pode estar no passado.');
  const t = await executeOutgoing(req.user.id, spec);
  await audit(req, 'PAYMENT_EXECUTED', 'transaction', t.id, { type: t.type, amount: t.amount, mode: t.mode });
  return t;
}

// Processa agendamentos vencidos (chamado periodicamente pelo servidor).
export async function runDueSchedules() {
  const due = await db.select({ t: transactions, userId: accounts.userId }).from(transactions).innerJoin(accounts, eq(accounts.id, transactions.accountId)).where(and(eq(transactions.status, 'SCHEDULED'), lte(transactions.scheduledFor, today())));
  for (const { t, userId } of due) {
    try { await executeOutgoing(userId, (t.payload as any).spec, t.id); await notify(userId, 'Pagamento agendado realizado', `${t.description} — R$ ${(t.amount / 100).toFixed(2)}`); }
    catch (e: any) { await db.update(transactions).set({ status: 'FAILED', payload: { ...(t.payload as any), error: e?.message } }).where(eq(transactions.id, t.id)); await notify(userId, 'Pagamento agendado não realizado', `${t.description}: ${e?.message || 'falha na execução'}`); }
  }
  return due.length;
}

@Controller()
export class BankingController {
  // ---------- Contas ----------
  @Get('accounts')
  async list(@Req() req: any) {
    const rows = await db.select({ a: accounts, c: companies }).from(accounts).leftJoin(companies, eq(companies.id, accounts.companyId)).where(eq(accounts.userId, req.user.id)).orderBy(accounts.createdAt);
    const keys = rows.length ? await db.select().from(pixKeys).where(inArray(pixKeys.accountId, rows.map((r) => r.a.id))) : [];
    return rows.map(({ a, c }) => ({ ...a, bankName: '33T Invest', company: c ? { id: c.id, cnpj: c.cnpj, legalName: c.legalName, tradeName: c.tradeName } : null, pixKeys: keys.filter((k) => k.accountId === a.id) }));
  }

  @Post('accounts/pf')
  async openPf(@Req() req: any) {
    await requireKyc(req.user.id);
    const [exists] = await db.select().from(accounts).where(and(eq(accounts.userId, req.user.id), eq(accounts.type, 'PF')));
    if (exists) throw conflict('Você já possui uma conta Pessoa Física.');
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    const [a] = await db.insert(accounts).values({ userId: u.id, type: 'PF', number: await newAccountNumber(), holderName: u.fullName }).returning();
    await audit(req, 'ACCOUNT_OPENED_PF', 'account', a.id);
    await notify(u.id, 'Conta aberta', `Sua conta PF 33T Invest ${a.branch} / ${a.number} está ativa.`);
    return a;
  }

  @Post('accounts/pj')
  async openPj(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({
      cnpj: z.string({ error: 'Informe o CNPJ.' }).refine(isValidCNPJ, 'CNPJ inválido.'),
      legalName: z.string({ error: 'Informe a razão social.' }).trim().min(3, 'Informe a razão social.').max(160),
      tradeName: z.string({ error: 'Informe o nome fantasia.' }).trim().min(2, 'Informe o nome fantasia.').max(120),
      activity: z.string().trim().max(120).optional(),
      monthlyRevenue: z.number().int().nonnegative('Faturamento inválido.').optional(),
    }), body);
    await requireKyc(req.user.id);
    const cnpj = onlyDigits(d.cnpj);
    const [dup] = await db.select().from(companies).where(eq(companies.cnpj, cnpj));
    if (dup) throw conflict('Já existe uma conta PJ para este CNPJ.');
    const a = await db.transaction(async (tx) => {
      const [c] = await tx.insert(companies).values({ ownerId: req.user.id, cnpj, legalName: d.legalName, tradeName: d.tradeName, activity: d.activity, monthlyRevenue: d.monthlyRevenue }).returning();
      const [acc] = await tx.insert(accounts).values({ userId: req.user.id, companyId: c.id, type: 'PJ', number: await newAccountNumber(), holderName: d.legalName }).returning();
      return acc;
    });
    await audit(req, 'ACCOUNT_OPENED_PJ', 'account', a.id, { cnpj });
    await notify(req.user.id, 'Conta PJ aberta', `A conta PJ de ${d.tradeName} (${a.branch} / ${a.number}) está ativa.`);
    return a;
  }

  @Get('accounts/:id/statement')
  async statement(@Param('id') id: string, @Query() q: any, @Req() req: any) {
    const acc = await ownedAccount(req.user.id, v(zId, id));
    const f = v(z.object({ from: zDateFuture.optional(), to: zDateFuture.optional(), direction: z.enum(['IN', 'OUT']).optional(), type: z.string().max(30).optional(), limit: z.coerce.number().int().min(1).max(500).default(200) }), q);
    const conds = [eq(transactions.accountId, acc.id), eq(transactions.status, 'COMPLETED')];
    if (f.from) conds.push(gte(transactions.executedAt, new Date(f.from + 'T00:00:00Z')));
    if (f.to) conds.push(lte(transactions.executedAt, new Date(f.to + 'T23:59:59Z')));
    if (f.direction) conds.push(eq(transactions.direction, f.direction));
    if (f.type) conds.push(eq(transactions.type, f.type));
    const items = await db.select().from(transactions).where(and(...conds)).orderBy(desc(transactions.executedAt)).limit(f.limit);
    const totalIn = items.filter((t) => t.direction === 'IN').reduce((s, t) => s + t.amount, 0);
    const totalOut = items.filter((t) => t.direction === 'OUT').reduce((s, t) => s + t.amount, 0);
    return { account: { id: acc.id, type: acc.type, branch: acc.branch, number: acc.number, balance: acc.balance, holderName: acc.holderName }, items, totals: { in: totalIn, out: totalOut } };
  }

  @Get('transactions/:id')
  async receipt(@Param('id') id: string, @Req() req: any) {
    const [r] = await db.select({ t: transactions, a: accounts }).from(transactions).innerJoin(accounts, eq(accounts.id, transactions.accountId)).where(and(eq(transactions.id, v(zId, id)), eq(accounts.userId, req.user.id)));
    if (!r) throw notFound('Comprovante não encontrado.');
    const notice = { LOCAL: 'Operação executada no razão interno da 33T Invest.', SANDBOX: 'Operação executada em SANDBOX — nenhuma instituição real foi movimentada. Comprovante sem valor fiscal ou bancário.', LIVE: 'Operação enviada ao provedor em integração ainda não homologada.' }[r.t.mode];
    return { ...r.t, payload: undefined, providerRef: (r.t.payload as any)?.providerRef ?? null, account: { holderName: r.a.holderName, branch: r.a.branch, number: r.a.number, type: r.a.type }, notice };
  }

  // ---------- Chaves Pix ----------
  @Post('pix/keys')
  async addKey(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ accountId: zId, type: z.enum(['CPF', 'CNPJ', 'EMAIL', 'PHONE', 'EVP'], { error: 'Tipo de chave inválido.' }) }), body);
    const acc = await ownedAccount(req.user.id, d.accountId);
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    let key: string;
    if (d.type === 'EVP') key = randomUUID();
    else if (d.type === 'EMAIL') key = u.email;
    else if (d.type === 'PHONE') key = '+55' + u.phone;
    else if (d.type === 'CPF') { if (acc.type !== 'PF') throw bad('Chave CPF só pode ser vinculada à conta PF.'); key = decrypt(u.cpfEnc); }
    else { if (!acc.companyId) throw bad('Chave CNPJ só pode ser vinculada à conta PJ.'); const [c] = await db.select().from(companies).where(eq(companies.id, acc.companyId)); key = c.cnpj; }
    const count = await db.$count(pixKeys, eq(pixKeys.accountId, acc.id));
    if (count >= 5) throw unprocessable('Limite de 5 chaves por conta atingido.');
    const [dup] = await db.select().from(pixKeys).where(eq(pixKeys.key, key));
    if (dup) throw conflict('Esta chave já está cadastrada em uma conta 33T Invest.');
    const [k] = await db.insert(pixKeys).values({ accountId: acc.id, type: d.type, key }).returning();
    await audit(req, 'PIX_KEY_CREATED', 'pix_key', k.id, { type: d.type });
    return k;
  }

  @Delete('pix/keys/:id')
  async delKey(@Param('id') id: string, @Req() req: any) {
    const [k] = await db.select({ k: pixKeys }).from(pixKeys).innerJoin(accounts, eq(accounts.id, pixKeys.accountId)).where(and(eq(pixKeys.id, v(zId, id)), eq(accounts.userId, req.user.id)));
    if (!k) throw notFound('Chave não encontrada.');
    await db.delete(pixKeys).where(eq(pixKeys.id, k.k.id));
    await audit(req, 'PIX_KEY_DELETED', 'pix_key', id);
    return { ok: true };
  }

  // Portabilidade: traz para a 33T Invest uma chave que o usuário já possui em outra instituição.
  @Post('pix/keys/portability')
  async portKey(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ accountId: zId, key: z.string({ error: 'Informe a chave.' }) }), body);
    const acc = await ownedAccount(req.user.id, d.accountId);
    const type = detectPixKey(d.key);
    if (!type || type === 'EVP') throw bad('Para portabilidade informe uma chave CPF, CNPJ, e-mail ou celular (chave aleatória não é portável).');
    const key = normKey(d.key);
    if ((await db.$count(pixKeys, eq(pixKeys.accountId, acc.id))) >= 5) throw unprocessable('Limite de 5 chaves por conta atingido.');
    const [dup] = await db.select().from(pixKeys).where(eq(pixKeys.key, key));
    if (dup) throw conflict('Esta chave já está vinculada a uma conta 33T Invest.');
    const [k] = await db.insert(pixKeys).values({ accountId: acc.id, type, key, ported: true }).returning();
    await audit(req, 'PIX_KEY_PORTED', 'pix_key', k.id, { type });
    await notify(req.user.id, 'Portabilidade concluída', `A chave ${d.key} foi trazida para sua conta 33T Invest.`);
    return k;
  }

  // Pix Saque / Pix Troco: debita a conta e gera um código para apresentar ao agente/estabelecimento.
  @Post('pix/withdraw')
  async withdraw(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ accountId: zId, amount: zMoney(), kind: z.enum(['SAQUE', 'TROCO']).optional() }), body);
    if (d.amount > 100000) throw bad('O valor máximo por operação é R$ 1.000,00.');
    await requireKyc(req.user.id);
    const acc = await ownedAccount(req.user.id, d.accountId);
    const kind = d.kind === 'TROCO' ? 'TROCO' : 'SAQUE';
    const label = kind === 'TROCO' ? 'Pix Troco' : 'Pix Saque';
    const tx = await db.transaction(async (t) => debit(t, acc.id, d.amount, { type: 'PIX', description: label, counterparty: { name: kind === 'TROCO' ? 'Estabelecimento (troco)' : 'Agente Pix Saque' }, mode: 'SANDBOX', provider: 'sandbox-pix-cash' }));
    const code = 'SAQUE-' + randomDigits(6);
    await audit(req, 'PIX_WITHDRAW', 'transaction', tx.id, { kind, amount: d.amount });
    await notify(req.user.id, label, `${label} de ${(d.amount / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} autorizado. Apresente o código ${code} ao agente.`);
    return { ...tx, payload: undefined, code, kind: label };
  }

  @Post('pix/lookup')
  async lookup(@Body() body: unknown) {
    const d = v(z.object({ key: z.string().trim().max(120).optional(), brCode: z.string().trim().max(600).optional() }), body);
    let key = d.key || '', amount: number | undefined, description: string | undefined;
    if (d.brCode) {
      const p = parseBrCode(d.brCode);
      if (!p.ok) throw bad('QR Code / Pix Copia e Cola inválido.');
      key = p.key!; amount = p.amount;
      if (p.txid) { const [c] = await db.select().from(charges).where(eq(charges.txid, p.txid)); if (c) { if (c.status !== 'PENDING') throw unprocessable('Esta cobrança já foi paga ou cancelada.'); description = c.description || undefined; amount = c.amount; } }
    }
    if (!detectPixKey(key)) throw bad('Chave Pix inválida. Use CPF, CNPJ, e-mail, telefone ou chave aleatória.');
    const nk = normKey(key);
    const [internal] = await db.select({ holder: accounts.holderName }).from(pixKeys).innerJoin(accounts, eq(accounts.id, pixKeys.accountId)).where(eq(pixKeys.key, nk));
    if (internal) return { key: nk, keyType: detectPixKey(key), name: internal.holder, institution: '33T Invest', mode: 'LOCAL', amount, description };
    const ext = await integrations.banking.lookupPixKey(nk);
    return { key: nk, keyType: detectPixKey(key), ...ext, amount, description };
  }

  // ---------- Pagamentos ----------
  @Post('payments/pix')
  async pix(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ accountId: zId, amount: zMoney(), key: z.string().trim().max(120).optional(), brCode: z.string().trim().max(600).optional(), description: z.string().trim().max(140).optional(), scheduledFor: zDateFuture.optional() }), body);
    if (!d.key && !d.brCode) throw bad('Informe a chave Pix ou o código Copia e Cola.');
    if (d.key && !detectPixKey(d.key)) throw bad('Chave Pix inválida. Use CPF, CNPJ, e-mail, telefone ou chave aleatória.');
    return scheduleOrRun(req, { kind: 'PIX', accountId: d.accountId, amount: d.amount, key: d.key, brCode: d.brCode, description: d.description }, d.scheduledFor, 'PIX', d.description || 'Pix agendado', { key: d.key });
  }

  @Post('payments/transfer')
  async transfer(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({
      accountId: zId, amount: zMoney(),
      bankCode: z.string({ error: 'Selecione o banco.' }).regex(/^\d{3,8}$/, 'Banco inválido.'),
      branch: z.string({ error: 'Informe a agência.' }).regex(/^\d{4}$/, 'A agência deve ter 4 dígitos.'),
      number: z.string({ error: 'Informe a conta.' }).regex(/^\d{4,12}-?\d$/, 'Conta inválida. Informe número e dígito.'),
      holderName: z.string({ error: 'Informe o favorecido.' }).trim().min(3, 'Informe o nome do favorecido.').max(120),
      document: z.string({ error: 'Informe a chave PIX do favorecido.' }).refine((x) => !!detectPixKey(x), 'Chave PIX do favorecido inválida.'),
      description: z.string().trim().max(140).optional(), scheduledFor: zDateFuture.optional(),
    }), body);
    const { scheduledFor, ...rest } = d;
    const internal = d.bankCode === '000';
    return scheduleOrRun(req, { kind: 'TED', ...rest, document: d.document.trim() } as OutSpec, scheduledFor, internal ? 'TRANSFER' : 'TED', d.description || 'Transferência agendada', { name: d.holderName, bank: d.bankCode, branch: d.branch, number: d.number });
  }

  @Post('payments/boleto/consult')
  consult(@Body() body: unknown) {
    const d = v(z.object({ line: z.string({ error: 'Informe a linha digitável.' }).min(40, 'Linha digitável incompleta.') }), body);
    const b = parseBoleto(d.line);
    if (!b.ok) throw bad(b.error!);
    return { ...b, line: onlyDigits(d.line), beneficiary: b.kind === 'UTILITY' ? 'Concessionária / órgão arrecadador (sandbox)' : 'Beneficiário do boleto (sandbox)', mode: integrations.banking.mode };
  }

  @Post('payments/boleto')
  async boleto(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ accountId: zId, line: z.string({ error: 'Informe a linha digitável.' }).min(40, 'Linha digitável incompleta.'), amount: zMoney().optional(), description: z.string().trim().max(140).optional(), scheduledFor: zDateFuture.optional() }), body);
    const b = parseBoleto(d.line);
    if (!b.ok) throw bad(b.error!);
    const amount = b.amount || d.amount;
    if (!amount) throw bad('Este boleto não traz valor. Informe o valor a pagar.');
    return scheduleOrRun(req, { kind: 'BOLETO', accountId: d.accountId, amount, line: onlyDigits(d.line), description: d.description }, d.scheduledFor, b.kind === 'UTILITY' ? 'UTILITY' : 'BOLETO', d.description || (b.kind === 'UTILITY' ? 'Conta de consumo agendada' : 'Boleto agendado'), { line: onlyDigits(d.line) });
  }

  @Get('payments/scheduled')
  async scheduled(@Req() req: any) {
    const rows = await db.select({ t: transactions, number: accounts.number }).from(transactions).innerJoin(accounts, eq(accounts.id, transactions.accountId)).where(and(eq(accounts.userId, req.user.id), inArray(transactions.status, ['SCHEDULED', 'FAILED', 'CANCELED']), sql`${transactions.scheduledFor} is not null`)).orderBy(transactions.scheduledFor);
    return rows.map((r) => ({ ...r.t, payload: undefined, accountNumber: r.number }));
  }

  @Delete('payments/scheduled/:id')
  async cancelScheduled(@Param('id') id: string, @Req() req: any) {
    const [r] = await db.select({ t: transactions }).from(transactions).innerJoin(accounts, eq(accounts.id, transactions.accountId)).where(and(eq(transactions.id, v(zId, id)), eq(accounts.userId, req.user.id), eq(transactions.status, 'SCHEDULED')));
    if (!r) throw notFound('Agendamento não encontrado.');
    await db.update(transactions).set({ status: 'CANCELED' }).where(eq(transactions.id, r.t.id));
    await audit(req, 'PAYMENT_SCHEDULE_CANCELED', 'transaction', id);
    return { ok: true };
  }

  @Post('payments/scheduled/:id/execute')
  async executeNow(@Param('id') id: string, @Req() req: any) {
    const [r] = await db.select({ t: transactions }).from(transactions).innerJoin(accounts, eq(accounts.id, transactions.accountId)).where(and(eq(transactions.id, v(zId, id)), eq(accounts.userId, req.user.id), eq(transactions.status, 'SCHEDULED')));
    if (!r) throw notFound('Agendamento não encontrado.');
    const t = await executeOutgoing(req.user.id, (r.t.payload as any).spec, r.t.id);
    await audit(req, 'PAYMENT_SCHEDULE_EXECUTED', 'transaction', id);
    return t;
  }

  // ---------- Recebimentos (cobranças Pix com QR Code) ----------
  @Post('charges')
  async createCharge(@Body() body: unknown, @Req() req: any) {
    const d = v(z.object({ accountId: zId, amount: zMoney(), description: z.string().trim().max(60).optional() }), body);
    await requireKyc(req.user.id);
    const acc = await ownedAccount(req.user.id, d.accountId);
    let [k] = await db.select().from(pixKeys).where(eq(pixKeys.accountId, acc.id));
    if (!k) [k] = await db.insert(pixKeys).values({ accountId: acc.id, type: 'EVP', key: randomUUID() }).returning();
    const txid = 'TREE' + randomUUID().replace(/-/g, '').slice(0, 21).toUpperCase();
    const brCode = pixBrCode({ key: k.key, name: acc.holderName, amount: d.amount, txid, description: d.description });
    const [c] = await db.insert(charges).values({ accountId: acc.id, amount: d.amount, description: d.description, txid, brCode }).returning();
    await audit(req, 'CHARGE_CREATED', 'charge', c.id, { amount: d.amount });
    return c;
  }

  @Get('charges')
  async listCharges(@Req() req: any) {
    const rows = await db.select({ c: charges }).from(charges).innerJoin(accounts, eq(accounts.id, charges.accountId)).where(eq(accounts.userId, req.user.id)).orderBy(desc(charges.createdAt)).limit(100);
    return rows.map((r) => r.c);
  }

  @Delete('charges/:id')
  async cancelCharge(@Param('id') id: string, @Req() req: any) {
    const [r] = await db.select({ c: charges }).from(charges).innerJoin(accounts, eq(accounts.id, charges.accountId)).where(and(eq(charges.id, v(zId, id)), eq(accounts.userId, req.user.id), eq(charges.status, 'PENDING')));
    if (!r) throw notFound('Cobrança pendente não encontrada.');
    await db.update(charges).set({ status: 'CANCELED' }).where(eq(charges.id, r.c.id));
    return { ok: true };
  }

  // Sandbox: simula o pagamento da cobrança por um pagador externo.
  @Post('charges/:id/sandbox-pay')
  async sandboxPay(@Param('id') id: string, @Req() req: any) {
    sandboxOnly();
    const [r] = await db.select({ c: charges }).from(charges).innerJoin(accounts, eq(accounts.id, charges.accountId)).where(and(eq(charges.id, v(zId, id)), eq(accounts.userId, req.user.id)));
    if (!r) throw notFound('Cobrança não encontrada.');
    if (r.c.status !== 'PENDING') throw unprocessable('Esta cobrança já foi paga ou cancelada.');
    const t = await db.transaction(async (tx) => {
      await tx.update(charges).set({ status: 'PAID', paidAt: new Date(), payerName: 'Pagador Sandbox' }).where(eq(charges.id, r.c.id));
      return credit(tx, r.c.accountId, r.c.amount, { type: 'PIX', description: r.c.description || 'Cobrança Pix recebida', counterparty: { name: 'Pagador Sandbox', institution: 'Externa (simulada)' }, provider: 'sandbox-banking', payload: { chargeId: r.c.id } });
    });
    await audit(req, 'CHARGE_SANDBOX_PAID', 'charge', id);
    return t;
  }

  // Sandbox: crédito de saldo para testes.
  @Post('sandbox/deposit')
  async sandboxDeposit(@Body() body: unknown, @Req() req: any) {
    sandboxOnly();
    const d = v(z.object({ accountId: zId, amount: zMoney().max(100_000_00, 'O depósito de teste é limitado a R$ 100.000,00.') }), body);
    const acc = await ownedAccount(req.user.id, d.accountId);
    const t = await db.transaction((tx) => credit(tx, acc.id, d.amount, { type: 'DEPOSIT', description: 'Depósito de teste (sandbox)', counterparty: { name: 'Ambiente de testes' }, provider: 'sandbox-banking' }));
    await audit(req, 'SANDBOX_DEPOSIT', 'account', acc.id, { amount: d.amount });
    return t;
  }

  @Get('banks')
  banks() { return [{ code: '000', name: '33T Invest (entre contas 33T Invest)' }, ...BANKS]; }
}
