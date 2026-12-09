// Cálculos financeiros compartilhados (valores monetários sempre em centavos, inteiros).
import { onlyDigits } from './validators';

export const round = (n: number) => Math.round(n);

// ---------- Crédito (Tabela Price) ----------
export function priceInstallment(amount: number, monthlyRatePct: number, term: number): number {
  const i = monthlyRatePct / 100;
  if (i === 0) return round(amount / term);
  return round((amount * i) / (1 - Math.pow(1 + i, -term)));
}

export function creditSimulation(amount: number, monthlyRatePct: number, term: number) {
  const iofPct = Math.min(0.38 + 0.0082 * Math.min(term * 30, 365), 3.38); // IOF aproximado (demonstrativo)
  const iof = round((amount * iofPct) / 100);
  const financed = amount + iof;
  const installment = priceInstallment(financed, monthlyRatePct, term);
  const total = installment * term;
  // CET mensal: taxa que iguala o valor líquido recebido ao fluxo de parcelas (bisseção)
  let lo = 0, hi = 1;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    const pv = mid === 0 ? installment * term : (installment * (1 - Math.pow(1 + mid, -term))) / mid;
    if (pv > amount) lo = mid; else hi = mid;
  }
  const cetMonthly = ((lo + hi) / 2) * 100;
  const cetAnnual = (Math.pow(1 + cetMonthly / 100, 12) - 1) * 100;
  const schedule: { n: number; installment: number; interest: number; principal: number; balance: number }[] = [];
  let balance = financed;
  for (let n = 1; n <= term; n++) {
    const interest = round((balance * monthlyRatePct) / 100);
    let principal = installment - interest;
    if (n === term) principal = balance;
    balance = Math.max(0, balance - principal);
    schedule.push({ n, installment: n === term ? principal + interest : installment, interest, principal, balance });
  }
  return {
    amount, term, monthlyRate: monthlyRatePct, iof, financed, installment, total,
    totalInterest: total - financed,
    cetMonthly: Number(cetMonthly.toFixed(2)), cetAnnual: Number(cetAnnual.toFixed(2)), schedule,
  };
}

// ---------- Investimentos ----------
export function irRate(days: number): number {
  if (days <= 180) return 22.5;
  if (days <= 360) return 20;
  if (days <= 720) return 17.5;
  return 15;
}

export function investmentSimulation(p: { amount: number; annualRate: number; days: number; taxExempt: boolean; assetClass: string; monthly?: number }) {
  const daily = Math.pow(1 + p.annualRate / 100, 1 / 365) - 1;
  const months = Math.max(1, Math.round(p.days / 30));
  const series: { month: number; invested: number; gross: number }[] = [];
  let gross = p.amount, invested = p.amount;
  for (let m = 1; m <= months; m++) {
    gross = gross * Math.pow(1 + daily, 30) + (p.monthly || 0);
    invested += p.monthly || 0;
    series.push({ month: m, invested: round(invested), gross: round(gross) });
  }
  const grossFinal = round(gross);
  const profit = Math.max(0, grossFinal - invested);
  const taxPct = p.taxExempt ? 0 : p.assetClass === 'RENDA_VARIAVEL' ? 15 : irRate(p.days);
  const tax = round((profit * taxPct) / 100);
  return {
    invested: round(invested), gross: grossFinal, profit, taxPct, tax, net: grossFinal - tax,
    netProfit: profit - tax, months, series,
    disclaimer: p.assetClass === 'RENDA_VARIAVEL'
      ? 'Projeção ilustrativa. Renda variável não possui garantia de rentabilidade e pode gerar perdas.'
      : 'Simulação com taxa constante. Rentabilidade passada ou projetada não é garantia de resultado.',
  };
}

export const SUITABILITY_QUESTIONS = [
  { id: 'horizon', q: 'Por quanto tempo pretende manter seus investimentos?', o: ['Menos de 1 ano', 'De 1 a 3 anos', 'De 3 a 5 anos', 'Mais de 5 anos'] },
  { id: 'loss', q: 'Como reagiria a uma queda de 15% na carteira?', o: ['Resgataria tudo', 'Resgataria parte', 'Manteria', 'Investiria mais'] },
  { id: 'knowledge', q: 'Qual seu conhecimento sobre o mercado financeiro?', o: ['Nenhum', 'Básico', 'Intermediário', 'Avançado'] },
  { id: 'goal', q: 'Qual seu principal objetivo?', o: ['Preservar capital', 'Renda regular', 'Crescimento moderado', 'Máximo crescimento'] },
  { id: 'share', q: 'Qual parcela do patrimônio pretende investir em ativos de risco?', o: ['Nada', 'Até 10%', 'De 10% a 30%', 'Mais de 30%'] },
];
export function suitabilityProfile(answers: number[]): { profile: 'CONSERVADOR' | 'MODERADO' | 'ARROJADO'; score: number; maxRisk: number } {
  const score = answers.reduce((s, a) => s + (Number(a) || 0), 0);
  if (score <= 5) return { profile: 'CONSERVADOR', score, maxRisk: 2 };
  if (score <= 10) return { profile: 'MODERADO', score, maxRisk: 4 };
  return { profile: 'ARROJADO', score, maxRisk: 5 };
}

// ---------- Seguros ----------
export const INSURERS = [
  { code: 'aurora', name: 'Seguradora Aurora (sandbox)', factor: 1.0, coverageFactor: 1.0, assist: 'Assistência 24h' },
  { code: 'atlas', name: 'Atlas Seguros (sandbox)', factor: 0.92, coverageFactor: 0.85, assist: 'Assistência em horário comercial' },
  { code: 'prisma', name: 'Prisma Seguradora (sandbox)', factor: 1.18, coverageFactor: 1.3, assist: 'Assistência 24h + cobertura estendida' },
];
export function insuranceOffers(product: { type: string; basePremium: number; baseCoverage: number }, params: { insuredValue?: number; age?: number; plan?: string }) {
  const insured = Math.max(0, Number(params.insuredValue) || 0);
  const age = Number(params.age) || 35;
  const planF = params.plan === 'PREMIUM' ? 1.45 : params.plan === 'ESSENCIAL' ? 0.8 : 1;
  const ageF = ['VIDA', 'SAUDE'].includes(product.type) ? 1 + Math.max(0, age - 30) * 0.018 : 1;
  const valueF = insured > 0 ? 0.6 + insured / Math.max(product.baseCoverage, 1) * 0.4 : 1;
  return INSURERS.map((ins) => {
    const monthly = round(product.basePremium * ins.factor * planF * ageF * valueF);
    return {
      insurer: ins.code, insurerName: ins.name, monthlyPremium: monthly, annualPremium: round(monthly * 12 * 0.95),
      coverage: round((insured || product.baseCoverage) * ins.coverageFactor * (planF > 1 ? 1.2 : 1)),
      deductible: round(monthly * 6 * (2 - ins.coverageFactor)), assistance: ins.assist, mode: 'SANDBOX',
    };
  }).sort((a, b) => a.monthlyPremium - b.monthlyPremium);
}

// ---------- Maquininhas (MDR demonstrativo) ----------
export function posFeePct(method: 'DEBIT' | 'CREDIT', installments: number): number {
  if (method === 'DEBIT') return 1.39;
  if (installments <= 1) return 2.99;
  if (installments <= 6) return 3.49 + (installments - 2) * 0.25;
  return 4.49 + (installments - 7) * 0.3;
}
export const ANTICIPATION_RATE_MONTH = 1.89; // % a.m. demonstrativo

// ---------- Boletos ----------
// Aceita linha digitável de 47 dígitos (boleto bancário) ou 48 (arrecadação/contas de consumo).
export function parseBoleto(line: string): { ok: boolean; kind?: 'BOLETO' | 'UTILITY'; amount?: number; dueDate?: string | null; bank?: string; error?: string } {
  const d = onlyDigits(line);
  if (d.length === 47) {
    const amount = Number(d.slice(37, 47));
    const factor = Number(d.slice(33, 37));
    let dueDate: string | null = null;
    if (factor >= 1000) {
      // Fator de vencimento: dias desde 07/10/1997; reiniciado para 1000 em 22/02/2025 (ciclo de 9000 dias).
      let dt = new Date(Date.UTC(1997, 9, 7) + factor * 86400000);
      if (dt.getTime() < Date.UTC(2025, 1, 22)) dt = new Date(dt.getTime() + 9000 * 86400000);
      dueDate = dt.toISOString().slice(0, 10);
    }
    return { ok: true, kind: 'BOLETO', amount, dueDate, bank: d.slice(0, 3) };
  }
  if (d.length === 48) {
    if (d[0] !== '8') return { ok: false, error: 'Código de arrecadação inválido (deve iniciar com 8).' };
    const barcode = d.slice(0, 11) + d.slice(12, 23) + d.slice(24, 35) + d.slice(36, 47);
    return { ok: true, kind: 'UTILITY', amount: Number(barcode.slice(4, 15)), dueDate: null, bank: 'ARRECADACAO' };
  }
  return { ok: false, error: 'A linha digitável deve ter 47 ou 48 dígitos.' };
}

// ---------- Pix BR Code (EMV) ----------
function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
const tlv = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v;
const ascii = (s: string, max: number) => s.normalize('NFD').replace(/[^\x20-\x7E]/g, '').slice(0, max).trim() || '33T Invest';
export function pixBrCode(p: { key: string; name: string; city?: string; amount?: number; txid: string; description?: string }): string {
  const mai = tlv('00', 'br.gov.bcb.pix') + tlv('01', p.key) + (p.description ? tlv('02', ascii(p.description, 40)) : '');
  let s = tlv('00', '01') + tlv('26', mai) + tlv('52', '0000') + tlv('53', '986');
  if (p.amount && p.amount > 0) s += tlv('54', (p.amount / 100).toFixed(2));
  s += tlv('58', 'BR') + tlv('59', ascii(p.name, 25)) + tlv('60', ascii(p.city || 'SAO PAULO', 15)) + tlv('62', tlv('05', p.txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***'));
  s += '6304';
  return s + crc16(s);
}
export function parseBrCode(code: string): { ok: boolean; key?: string; amount?: number; name?: string; txid?: string } {
  try {
    const c = code.trim();
    if (c.length < 20 || crc16(c.slice(0, -4)) !== c.slice(-4).toUpperCase()) return { ok: false };
    const read = (s: string) => { const out: Record<string, string> = {}; let i = 0; while (i + 4 <= s.length) { const id = s.slice(i, i + 2); const len = Number(s.slice(i + 2, i + 4)); out[id] = s.slice(i + 4, i + 4 + len); i += 4 + len; } return out; };
    const top = read(c);
    const mai = read(top['26'] || '');
    return { ok: !!mai['01'], key: mai['01'], amount: top['54'] ? Math.round(Number(top['54']) * 100) : undefined, name: top['59'], txid: read(top['62'] || '')['05'] };
  } catch { return { ok: false }; }
}

export const BANKS = [
  { code: '001', name: 'Banco do Brasil' }, { code: '033', name: 'Santander' }, { code: '104', name: 'Caixa Econômica Federal' },
  { code: '237', name: 'Bradesco' }, { code: '341', name: 'Itaú Unibanco' }, { code: '260', name: 'Nu Pagamentos' },
  { code: '077', name: 'Banco Inter' }, { code: '336', name: 'C6 Bank' }, { code: '461', name: 'Asaas IP' },
];
