// Seed de dados demonstrativos (idempotente). Todos os dados são FICTÍCIOS.
import { eq } from 'drizzle-orm';
import { authCode, encrypt, generatePan, hashPassword, hmac, randomDigits } from '../common/crypto';
import { CREDIT_PRODUCTS, INSURANCE_PRODUCTS, INVESTMENT_PRODUCTS, PARTNERS } from '../shared/catalog';
import { creditSimulation, insuranceOffers, pixBrCode, posFeePct } from '../shared/finance';
import { maskCPF } from '../shared/validators';
import { bootstrapAdmin } from './bootstrap';
import * as s from './db';

const { db } = s;
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Tree@Demo2026';
const daysAgo = (n: number, h = 12) => { const d = new Date(Date.now() - n * 86400000); d.setUTCHours(h, 15, 0, 0); return d; };
const iso = (d: Date) => d.toISOString().slice(0, 10);
// PNG 1x1 usado como documento demonstrativo
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function demoUser(fullName: string, cpf: string, email: string, phone: string, birthDate: string) {
  const [u] = await db.insert(s.users).values({ fullName, cpfHash: hmac(cpf), cpfEnc: encrypt(cpf), cpfMasked: maskCPF(cpf), birthDate, email, phone, passwordHash: hashPassword(DEMO_PASSWORD), status: 'ACTIVE', emailVerifiedAt: new Date(), phoneVerifiedAt: new Date() }).returning();
  return u;
}
async function docs(userId: string, caseId: string) {
  await db.insert(s.documents).values(['ID_FRONT', 'ID_BACK', 'SELFIE', 'LIVENESS'].map((type) => ({ userId, kycCaseId: caseId, type, fileName: `${type.toLowerCase()}-demo.png`, mimeType: 'image/png', size: PNG.length, sha256: 'demo', contentEnc: encrypt(PNG) })));
}

async function main() {
  await bootstrapAdmin();

  // ---- Catálogos ----
  await db.insert(s.investmentProducts).values(INVESTMENT_PRODUCTS as any).onConflictDoNothing();
  await db.insert(s.creditProducts).values(CREDIT_PRODUCTS).onConflictDoNothing();
  await db.insert(s.insuranceProducts).values(INSURANCE_PRODUCTS).onConflictDoNothing();
  if (!(await db.$count(s.partners))) await db.insert(s.partners).values(PARTNERS);

  const [exists] = await db.select().from(s.users).where(eq(s.users.email, 'ana@demo.tree'));
  if (exists) { console.log('[seed] dados demonstrativos já existem — nada a fazer'); return; }

  // ---- Cliente demonstrativa completa ----
  const ana = await demoUser('Ana Beatriz Demonstração', '52998224725', 'ana@demo.tree', '11987654321', '1990-05-14');
  await db.update(s.users).set({ investorProfile: 'MODERADO' }).where(eq(s.users.id, ana.id));
  const [kyc] = await db.insert(s.kycCases).values({ userId: ana.id, status: 'APPROVED', score: 91, faceMatch: 96, livenessPassed: true, submittedAt: daysAgo(160), decidedAt: daysAgo(159), history: [{ at: daysAgo(160).toISOString(), status: 'IN_REVIEW', origin: 'seed' }, { at: daysAgo(159).toISOString(), status: 'APPROVED', origin: 'seed' }] }).returning();
  await docs(ana.id, kyc.id);

  const [pf] = await db.insert(s.accounts).values({ userId: ana.id, type: 'PF', number: '1002003-4', holderName: ana.fullName, createdAt: daysAgo(158) }).returning();
  const [co] = await db.insert(s.companies).values({ ownerId: ana.id, cnpj: '11222333000181', legalName: 'Padaria Aurora Demonstração LTDA', tradeName: 'Padaria Aurora', activity: 'Padaria e confeitaria', monthlyRevenue: 9500000 }).returning();
  const [pj] = await db.insert(s.accounts).values({ userId: ana.id, companyId: co.id, type: 'PJ', number: '2005006-7', holderName: co.legalName, createdAt: daysAgo(150) }).returning();
  await db.insert(s.pixKeys).values([{ accountId: pf.id, type: 'EMAIL', key: 'ana@demo.tree' }, { accountId: pj.id, type: 'CNPJ', key: co.cnpj }]);

  // Histórico de movimentações (com saldo progressivo)
  const bal: Record<string, number> = { [pf.id]: 0, [pj.id]: 0 };
  const mv = async (acc: string, dir: 'IN' | 'OUT', type: string, amount: number, description: string, name: string, ago: number, mode = 'SANDBOX') => {
    bal[acc] += dir === 'IN' ? amount : -amount;
    await db.insert(s.transactions).values({ accountId: acc, direction: dir, type, amount, balanceAfter: bal[acc], description, counterparty: { name }, mode, provider: mode === 'LOCAL' ? 'tree-ledger' : 'sandbox-banking', authCode: authCode(), executedAt: daysAgo(ago), createdAt: daysAgo(ago) });
  };
  for (let m = 5; m >= 0; m--) {
    const b = m * 30;
    await mv(pf.id, 'IN', 'PIX', 850000 + m * 7500, 'Salário', 'Empresa Exemplo S.A.', b + 25);
    await mv(pf.id, 'OUT', 'BOLETO', 185000, 'Aluguel', 'Imobiliária Modelo', b + 22);
    await mv(pf.id, 'OUT', 'UTILITY', 21840 + m * 310, 'Conta de energia', 'Concessionária de Energia', b + 20);
    await mv(pf.id, 'OUT', 'PIX', 32000 + m * 1500, 'Mercado', 'Supermercado Bom Preço', b + 14);
    await mv(pf.id, 'OUT', 'CARD', 8990, 'Compra no débito — Farmácia Vida', 'Farmácia Vida', b + 9);
    await mv(pj.id, 'IN', 'POS_SETTLEMENT', 2350000 + m * 42000, 'Liquidação de vendas', '33T Invest Adquirência', b + 18);
    await mv(pj.id, 'IN', 'PIX', 640000, 'Recebimento de cliente', 'Cliente Corporativo Demo', b + 12);
    await mv(pj.id, 'OUT', 'TED', 1280000, 'Fornecedor de insumos', 'Moinho Central LTDA', b + 10);
    await mv(pj.id, 'OUT', 'PIX', 720000, 'Folha de pagamento', 'Colaboradores', b + 5);
  }
  await mv(pj.id, 'OUT', 'TRANSFER', 300000, 'Pró-labore', ana.fullName, 3, 'LOCAL');
  await mv(pf.id, 'IN', 'TRANSFER', 300000, 'Pró-labore', co.legalName, 3, 'LOCAL');

  // Investimentos
  const prods = await db.select().from(s.investmentProducts);
  const P = (code: string) => prods.find((p) => p.code === code)!;
  for (const [code, amount, ago, qty] of [['cdb-liq', 500000, 120, null], ['td-ipca', 300000, 90, null], ['fii-log', 196800, 60, 20], ['etf-ibov', 237400, 30, 20]] as [string, number, number, number | null][]) {
    await mv(pf.id, 'OUT', 'INVESTMENT', amount, `Aplicação — ${P(code).name}`, P(code).issuer, ago);
    await db.insert(s.investmentPositions).values({ userId: ana.id, accountId: pf.id, productId: P(code).id, amount, quantity: qty, createdAt: daysAgo(ago) });
  }

  // Cartões, compras e fatura
  const mkCard = async (accountId: string, kind: string, func: string, business: boolean, limit: number, holder: string) => {
    const pan = generatePan();
    const [c] = await db.insert(s.cards).values({ accountId, userId: ana.id, kind, func, business, brand: business ? '33T Invest Business' : '33T Invest Card', holderName: holder.toUpperCase().slice(0, 26), last4: pan.slice(-4), panEnc: encrypt(pan), expMonth: 11, expYear: new Date().getFullYear() + 5, creditLimit: limit, createdAt: daysAgo(140) }).returning();
    return c;
  };
  const cardV = await mkCard(pf.id, 'VIRTUAL', 'MULTIPLE', false, 800000, ana.fullName);
  await mkCard(pf.id, 'PHYSICAL', 'MULTIPLE', false, 800000, ana.fullName);
  await mkCard(pj.id, 'PHYSICAL', 'CREDIT', true, 2500000, 'Padaria Aurora');
  const now = new Date();
  const [inv] = await db.insert(s.cardInvoices).values({ cardId: cardV.id, refMonth: now.toISOString().slice(0, 7), dueDate: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 10))) }).returning();
  let used = 0;
  for (const [merchant, category, amount, inst, ago] of [['Streaming Play', 'Assinaturas', 3990, 1, 8], ['Livraria Página', 'Educação', 12980, 1, 6], ['Loja de Eletrônicos Volt', 'Eletrônicos', 149900, 5, 4], ['Restaurante Sabor', 'Alimentação', 18750, 1, 2]] as [string, string, number, number, number][]) {
    await db.insert(s.cardPurchases).values({ cardId: cardV.id, invoiceId: inv.id, merchant, category, amount, installments: inst, method: 'CREDIT', createdAt: daysAgo(Math.min(ago, now.getUTCDate() - 1)) });
    used += amount;
  }
  await db.update(s.cardInvoices).set({ total: used }).where(eq(s.cardInvoices.id, inv.id));
  await db.update(s.cards).set({ usedLimit: used }).where(eq(s.cards.id, cardV.id));

  // Crédito: uma proposta em análise e um contrato ativo
  const cps = await db.select().from(s.creditProducts);
  const giro = cps.find((c) => c.code === 'giro')!, pessoal = cps.find((c) => c.code === 'pessoal')!;
  const s1 = creditSimulation(8000000, giro.monthlyRate, 24);
  await db.insert(s.creditProposals).values({ userId: ana.id, accountId: pj.id, productId: giro.id, amount: 8000000, term: 24, monthlyRate: giro.monthlyRate, installment: s1.installment, totalAmount: s1.total, cetAnnual: s1.cetAnnual, details: { purpose: 'Reforma da loja e novo forno', sandboxScore: 720, recommendation: 'APPROVE' } });
  const s2 = creditSimulation(1000000, pessoal.monthlyRate, 12);
  const [prop] = await db.insert(s.creditProposals).values({ userId: ana.id, accountId: pf.id, productId: pessoal.id, amount: 1000000, term: 12, monthlyRate: pessoal.monthlyRate, installment: s2.installment, totalAmount: s2.total, cetAnnual: s2.cetAnnual, status: 'CONTRACTED', createdAt: daysAgo(45) }).returning();
  await db.insert(s.creditContracts).values({ proposalId: prop.id, userId: ana.id, number: 'CCB' + now.getFullYear() + randomDigits(8), amount: 1000000, term: 12, installment: s2.installment, outstanding: s2.total - s2.installment, signedAt: daysAgo(44), schedule: s2.schedule.map((x, i) => ({ ...x, dueDate: iso(daysAgo(44 - 30 * (i + 1))), status: i === 0 ? 'PAID' : 'PENDING' })) });
  await mv(pf.id, 'IN', 'CREDIT_DISBURSEMENT', 1000000, 'Liberação de crédito', '33T Invest Crédito', 44);
  await mv(pf.id, 'OUT', 'CREDIT_PAYMENT', s2.installment, 'Parcela 1/12 — empréstimo pessoal', '33T Invest Crédito', 14, 'LOCAL');

  // Seguros: apólice ativa
  const ips = await db.select().from(s.insuranceProducts);
  const resid = ips.find((p) => p.code === 'residencial')!;
  const offers = insuranceOffers(resid, { insuredValue: 30000000, plan: 'PADRAO' });
  const [q] = await db.insert(s.insuranceQuotes).values({ userId: ana.id, productId: resid.id, params: { insuredValue: 30000000, plan: 'PADRAO' }, offers }).returning();
  const [ipr] = await db.insert(s.insuranceProposals).values({ userId: ana.id, quoteId: q.id, productId: resid.id, insurer: offers[0].insurer, offer: offers[0], premium: offers[0].monthlyPremium, status: 'CONTRACTED' }).returning();
  await db.insert(s.insurancePolicies).values({ userId: ana.id, proposalId: ipr.id, productId: resid.id, number: 'AP' + randomDigits(12), insurer: offers[0].insurerName, premium: offers[0].monthlyPremium, coverage: offers[0].coverage, startsAt: iso(daysAgo(70)), endsAt: iso(daysAgo(70 - 365)) });
  await mv(pf.id, 'OUT', 'INSURANCE', offers[0].monthlyPremium, `Seguro — 1ª parcela (${offers[0].insurerName})`, offers[0].insurerName, 70);

  // Maquininhas: comerciante, terminais, vendas e recebíveis
  const [merch] = await db.insert(s.merchants).values({ userId: ana.id, companyId: co.id, accountId: pj.id, tradeName: 'Padaria Aurora', mcc: '5462' }).returning();
  const [rq] = await db.insert(s.posRequests).values({ merchantId: merch.id, model: '33T Invest-PRO', quantity: 2, address: 'Rua das Flores, 100 — Centro, São Paulo/SP', status: 'DELIVERED', createdAt: daysAgo(145) }).returning();
  const terms = await db.insert(s.posTerminals).values([0, 1].map(() => ({ merchantId: merch.id, requestId: rq.id, model: '33T Invest-PRO', serial: 'TR' + randomDigits(10) }))).returning();
  await db.insert(s.posRequests).values({ merchantId: merch.id, model: '33T Invest-SMART', quantity: 1, address: 'Rua das Flores, 100 — Centro, São Paulo/SP' });
  let i = 0;
  for (const [amount, method, inst, nfc, ago] of [[4590, 'DEBIT', 1, true, 6], [12800, 'CREDIT', 1, false, 6], [36000, 'CREDIT', 3, false, 5], [2350, 'DEBIT', 1, true, 4], [89900, 'CREDIT', 6, false, 3], [7420, 'DEBIT', 1, false, 2], [15600, 'CREDIT', 1, true, 1], [5480, 'DEBIT', 1, true, 0]] as [number, 'DEBIT' | 'CREDIT', number, boolean, number][]) {
    const feePct = posFeePct(method, inst), fee = Math.round((amount * feePct) / 100), net = amount - fee;
    const [sale] = await db.insert(s.posSales).values({ merchantId: merch.id, terminalId: terms[i++ % 2].id, amount, method, nfc, installments: inst, feePct, fee, net, nsu: randomDigits(12), createdAt: daysAgo(ago) }).returning();
    const part = Math.floor(net / inst);
    await db.insert(s.receivables).values(Array.from({ length: inst }, (_, k) => ({ merchantId: merch.id, saleId: sale.id, installmentNo: k + 1, amount: k === inst - 1 ? net - part * (inst - 1) : part, dueDate: iso(daysAgo(ago - (method === 'DEBIT' ? 1 : 30 * (k + 1)))) })));
  }

  // Cobrança Pix pendente, agendamento, chamado e notificações
  const txid = 'TREEDEMO' + randomDigits(12);
  await db.insert(s.charges).values({ accountId: pj.id, amount: 45000, description: 'Encomenda de bolo', txid, brCode: pixBrCode({ key: co.cnpj, name: co.legalName, amount: 45000, txid, description: 'Encomenda de bolo' }) });
  await db.insert(s.transactions).values({ accountId: pf.id, direction: 'OUT', type: 'BOLETO', amount: 18990, status: 'SCHEDULED', description: 'Internet residencial', counterparty: { line: '84670000001189900820899990123456789012345678901' + '2' }, scheduledFor: iso(daysAgo(-7)), authCode: authCode(), mode: 'LOCAL', payload: { spec: { kind: 'BOLETO', accountId: pf.id, amount: 18990, line: '846700000011899008208999901234567890123456789012', description: 'Internet residencial' } } });
  const [tk] = await db.insert(s.supportTickets).values({ userId: ana.id, subject: 'Dúvida sobre limite do cartão', category: 'CARTAO', status: 'ANSWERED' }).returning();
  const [admin] = await db.select().from(s.users).where(eq(s.users.role, 'ADMIN')).limit(1);
  await db.insert(s.supportMessages).values([{ ticketId: tk.id, authorId: ana.id, body: 'Como solicito aumento do limite do cartão de crédito?' }, ...(admin ? [{ ticketId: tk.id, authorId: admin.id, fromStaff: true, body: 'Olá, Ana! O limite é reavaliado mensalmente. Você também pode pedir uma nova análise por aqui.' }] : [])]);
  await db.insert(s.notifications).values([{ userId: ana.id, title: 'Bem-vinda à 33T Invest', body: 'Sua conta está ativa. Explore pagamentos, cartões, investimentos, crédito e seguros.' }, { userId: ana.id, title: 'Fatura aberta', body: 'A fatura do seu cartão virtual está disponível.' }]);
  await db.insert(s.vaults).values([{ userId: ana.id, accountId: pf.id, name: 'Reserva de emergência', emoji: '🛡️', goal: 1000000, balance: 450000, createdAt: daysAgo(40) }, { userId: ana.id, accountId: pf.id, name: 'Viagem', emoji: '✈️', goal: 600000, balance: 180000, createdAt: daysAgo(18) }]);

  await db.update(s.accounts).set({ balance: bal[pf.id] }).where(eq(s.accounts.id, pf.id));
  await db.update(s.accounts).set({ balance: bal[pj.id] }).where(eq(s.accounts.id, pj.id));

  // ---- Cliente com KYC em análise (para a fila do painel administrativo) ----
  const bruno = await demoUser('Bruno Carvalho Demonstração', '11144477735', 'bruno@demo.tree', '21998765432', '1988-09-02');
  const [k2] = await db.insert(s.kycCases).values({ userId: bruno.id, status: 'IN_REVIEW', score: 78, faceMatch: 88, livenessPassed: true, submittedAt: daysAgo(1), history: [{ at: daysAgo(1).toISOString(), status: 'IN_REVIEW', origin: 'seed' }] }).returning();
  await docs(bruno.id, k2.id);

  // ---- Social: perfis @, amigos demonstrativos, feed e divisão ----
  await db.update(s.users).set({ handle: 'ana' }).where(eq(s.users.id, ana.id));
  await db.update(s.users).set({ handle: 'bruno' }).where(eq(s.users.id, bruno.id));
  const cid = () => 'c' + randomDigits(12);
  const mkFriend = async (fullName: string, handle: string, cpf: string, number: string, balance: number) => {
    const u = await demoUser(fullName, cpf, `${handle}@amigos.tree`, '1199' + randomDigits(7), '1992-03-10');
    await db.update(s.users).set({ handle }).where(eq(s.users.id, u.id));
    await db.insert(s.accounts).values({ userId: u.id, type: 'PF', number, holderName: fullName, balance, createdAt: daysAgo(130) });
    await db.insert(s.kycCases).values({ userId: u.id, status: 'APPROVED', score: 90, faceMatch: 94, livenessPassed: true, submittedAt: daysAgo(129), decidedAt: daysAgo(129) });
    await db.insert(s.pixKeys).values({ accountId: (await db.select().from(s.accounts).where(eq(s.accounts.number, number)))[0].id, type: 'EMAIL', key: `${handle}@amigos.tree` });
    return u;
  };
  const carla = await mkFriend('Carla Mendes', 'carla', '39053344705', '3001001-1', 820000);
  const diego = await mkFriend('Diego Figueiredo', 'diego', '48255245860', '3002002-2', 540000);
  const marina = await mkFriend('Marina Prado', 'marina', '15350946056', '3003003-3', 610000);
  const act = (fromId: string, toId: string, amount: number, message: string, visibility: string, ago: number, likes: string[] = [], comments: any[] = []) => ({ type: 'PAYMENT', fromUserId: fromId, toUserId: toId, amount, message, visibility, likes, comments, createdAt: daysAgo(ago) });
  await db.insert(s.socialActivities).values([
    act(ana.id, carla.id, 4500, 'Rachando o almoço 🍝', 'PUBLIC', 2, [carla.id, diego.id], [{ id: cid(), userId: carla.id, body: 'Valeu! 🙌', createdAt: daysAgo(2).toISOString() }]),
    act(diego.id, ana.id, 3200, 'Uber de ontem 🚗', 'PUBLIC', 3, [ana.id]),
    act(marina.id, diego.id, 8000, 'Presente da Carla 🎁', 'PUBLIC', 4, [ana.id, carla.id]),
    act(carla.id, marina.id, 2500, 'Café ☕', 'PUBLIC', 5),
    act(ana.id, diego.id, 15000, 'Ingresso do show 🎶', 'PRIVATE', 6),
  ]);
  const split = (creatorId: string, title: string, total: number, parts: { id: string; status: string }[], ago: number) => ({ creatorId, title, total, participants: parts.map((p) => ({ userId: p.id, share: Math.round(total / parts.length), status: p.status })), createdAt: daysAgo(ago) });
  await db.insert(s.splits).values([
    split(carla.id, 'Jantar de sexta 🍕', 24000, [{ id: carla.id, status: 'PAID' }, { id: ana.id, status: 'PENDING' }, { id: diego.id, status: 'PAID' }, { id: marina.id, status: 'PENDING' }], 1),
    split(ana.id, 'Churrasco do fim de semana 🔥', 18000, [{ id: ana.id, status: 'PAID' }, { id: carla.id, status: 'PENDING' }, { id: diego.id, status: 'PAID' }], 3),
  ]);

  // ---- Cripto e cashback demonstrativos ----
  await db.insert(s.cryptoHoldings).values([{ userId: ana.id, symbol: 'BTC', units: 0.015, invested: 500000, createdAt: daysAgo(30) }, { userId: ana.id, symbol: 'ETH', units: 0.8, invested: 140000, createdAt: daysAgo(15) }]);
  await db.insert(s.cashbackEntries).values([{ userId: ana.id, type: 'EARN', amount: 2400, source: '33T Invest Play (streaming)', pct: 10, createdAt: daysAgo(10) }, { userId: ana.id, type: 'EARN', amount: 1850, source: 'Delivery Já', pct: 5, createdAt: daysAgo(6) }, { userId: ana.id, type: 'EARN', amount: 960, source: 'SuperMercado Online', pct: 3, createdAt: daysAgo(2) }]);
  // ---- Vaquinha e indicações demonstrativas ----
  await db.insert(s.vaquinhas).values({ creatorId: carla.id, title: 'Presente de casamento da Marina 💍', description: 'Vamos juntar para o presente da Marina! Qualquer valor ajuda.', goal: 120000, raised: 45000, status: 'OPEN', contributions: [{ userId: diego.id, amount: 25000, message: 'Felicidades! 🎉', createdAt: daysAgo(3).toISOString() }, { userId: ana.id, amount: 20000, message: '', createdAt: daysAgo(2).toISOString() }] });
  await db.insert(s.referrals).values([{ referrerId: ana.id, friendName: 'Pedro Henrique', bonus: 1000, createdAt: daysAgo(12) }, { referrerId: ana.id, friendName: 'Juliana Alves', bonus: 1000, createdAt: daysAgo(5) }]);
  // ---- Link de pagamento e rendimento automático ----
  await db.insert(s.paymentLinks).values([{ userId: ana.id, accountId: pf.id, title: 'Bolo de aniversário', description: 'Encomenda 2 kg', amount: 12000, status: 'PAID', payerName: 'Pagador Sandbox', paidAt: daysAgo(2), slug: randomDigits(8), createdAt: daysAgo(3) }, { userId: ana.id, accountId: pf.id, title: 'Consultoria (valor aberto)', description: 'Pague o quanto combinamos', amount: null, status: 'ACTIVE', slug: randomDigits(8), createdAt: daysAgo(1) }]);
  await db.insert(s.yieldConfigs).values({ userId: ana.id, enabled: true, since: daysAgo(20), lastCreditedAt: daysAgo(6), totalEarned: 3200 });
  // ---- Pontos e cupons demonstrativos ----
  await db.insert(s.pointsEntries).values([{ userId: ana.id, type: 'EARN', amount: 500, source: 'Boas-vindas', createdAt: daysAgo(30) }, { userId: ana.id, type: 'EARN', amount: 300, source: 'Primeiro Pix', createdAt: daysAgo(20) }, { userId: ana.id, type: 'EARN', amount: 450, source: 'Compras na Loja', createdAt: daysAgo(8) }]);
  await db.insert(s.coupons).values({ userId: ana.id, rewardId: 'frete', title: 'Frete grátis', benefit: 'Frete grátis', code: '33T Invest-' + randomDigits(4) + '-' + randomDigits(4), status: 'ACTIVE', createdAt: daysAgo(5) });
  // ---- Serviços (vale) e cobrança por @ demonstrativos ----
  await db.insert(s.vouchers).values({ userId: ana.id, kind: 'giftcard', brand: 'Vale Streaming', amount: 3000, code: 'A1B2-C3D4-E5F6', createdAt: daysAgo(7) });
  await db.insert(s.moneyRequests).values({ fromUserId: carla.id, toUserId: ana.id, amount: 5000, message: 'Cinema de sábado', status: 'PENDING', createdAt: daysAgo(1) });

  console.log(`[seed] concluído. Saldos demo — PF: R$ ${(bal[pf.id] / 100).toFixed(2)} | PJ: R$ ${(bal[pj.id] / 100).toFixed(2)}`);
  console.log(`[seed] clientes demo: ana@demo.tree e bruno@demo.tree (senha: ${DEMO_PASSWORD})`);
}

main().then(() => s.pool.end()).catch((e) => { console.error('[seed] falha:', e); process.exit(1); });
