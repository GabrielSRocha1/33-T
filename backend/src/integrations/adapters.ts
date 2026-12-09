// Contratos (portas) de integração e adaptadores. Sem credenciais, cada porta usa o adaptador SANDBOX,
// e todo resultado é marcado com mode = 'SANDBOX'. Nenhuma operação sandbox toca uma instituição real.
import { randomUUID } from 'crypto';
import { config } from '../common/config';
import { insuranceOffers, posFeePct } from '../shared/finance';

export type Mode = 'LOCAL' | 'SANDBOX' | 'LIVE';
export type ProviderResult = { mode: Mode; provider: string; ref: string };

// ---------- Portas ----------
export interface BankingPort {
  readonly name: string; readonly mode: Mode;
  pixOut(p: { amount: number; key: string; description?: string }): Promise<ProviderResult & { recipientName: string }>;
  tedOut(p: { amount: number; bankCode: string; branch: string; number: string; holderName: string; document: string }): Promise<ProviderResult>;
  payBill(p: { line: string; amount: number }): Promise<ProviderResult>;
  lookupPixKey(key: string): Promise<{ name: string; institution: string; mode: Mode }>;
}
export interface KycPort {
  readonly name: string; readonly mode: Mode;
  createCheck(p: { userId: string; fullName: string; documentTypes: string[] }): Promise<ProviderResult & { score: number; faceMatch: number; livenessPassed: boolean }>;
}
export interface CardProcessorPort {
  readonly name: string; readonly mode: Mode;
  issue(p: { holderName: string; kind: string; func: string; business: boolean }): Promise<ProviderResult & { creditLimit: number }>;
  authorize(p: { amount: number; merchant: string }): Promise<ProviderResult & { approved: boolean }>;
}
export interface BrokerPort { readonly name: string; readonly mode: Mode; placeOrder(p: { productCode: string; amount: number }): Promise<ProviderResult>; redeem(p: { positionId: string }): Promise<ProviderResult>; }
export interface CreditPort { readonly name: string; readonly mode: Mode; analyze(p: { amount: number; term: number; productType: string }): Promise<ProviderResult & { score: number; recommendation: 'APPROVE' | 'REVIEW' }>; formalize(p: { proposalId: string }): Promise<ProviderResult>; }
export interface InsurerPort { readonly name: string; readonly mode: Mode; quote(product: any, params: any): Promise<any[]>; issuePolicy(p: { proposalId: string; insurer: string }): Promise<ProviderResult>; }
export interface AcquirerPort { readonly name: string; readonly mode: Mode; authorize(p: { amount: number; method: 'DEBIT' | 'CREDIT'; installments: number; nfc: boolean }): Promise<ProviderResult & { approved: boolean; feePct: number; nsu: string }>; }
export interface NotifierPort { readonly name: string; readonly mode: Mode; send(channel: 'EMAIL' | 'PHONE', to: string, message: string): Promise<void>; }

const ref = (p: string) => `${p}_${randomUUID().slice(0, 13)}`;
const sb = (provider: string, prefix: string): ProviderResult => ({ mode: 'SANDBOX', provider, ref: ref(prefix) });

// ---------- Adaptadores SANDBOX ----------
class SandboxBanking implements BankingPort {
  name = 'sandbox-banking'; mode: Mode = 'SANDBOX';
  async pixOut() { return { ...sb(this.name, 'pix'), recipientName: 'Destinatário Sandbox' }; }
  async tedOut() { return sb(this.name, 'ted'); }
  async payBill() { return sb(this.name, 'bill'); }
  async lookupPixKey(_key: string) { return { name: 'Destinatário Sandbox', institution: 'Instituição externa (simulada)', mode: this.mode }; }
}
class SandboxKyc implements KycPort {
  name = 'sandbox-kyc'; mode: Mode = 'SANDBOX';
  async createCheck() { return { ...sb(this.name, 'kyc'), score: 87, faceMatch: 94, livenessPassed: true }; }
}
class SandboxCards implements CardProcessorPort {
  name = 'sandbox-cards'; mode: Mode = 'SANDBOX';
  async issue(p: { func: string; business: boolean }) { return { ...sb(this.name, 'card'), creditLimit: p.func === 'DEBIT' ? 0 : p.business ? 2000000 : 500000 }; }
  async authorize() { return { ...sb(this.name, 'auth'), approved: true }; }
}
class SandboxBroker implements BrokerPort { name = 'sandbox-broker'; mode: Mode = 'SANDBOX'; async placeOrder() { return sb(this.name, 'ord'); } async redeem() { return sb(this.name, 'rdm'); } }
class SandboxCredit implements CreditPort {
  name = 'sandbox-credit'; mode: Mode = 'SANDBOX';
  async analyze(p: { amount: number }) { const score = p.amount > 500000_00 ? 540 : 720; return { ...sb(this.name, 'crd'), score, recommendation: (score >= 600 ? 'APPROVE' : 'REVIEW') as 'APPROVE' | 'REVIEW' }; }
  async formalize() { return sb(this.name, 'ccb'); }
}
class SandboxInsurer implements InsurerPort {
  name = 'sandbox-insurers'; mode: Mode = 'SANDBOX';
  async quote(product: any, params: any) { return insuranceOffers(product, params); }
  async issuePolicy() { return sb(this.name, 'pol'); }
}
class SandboxAcquirer implements AcquirerPort {
  name = 'sandbox-acquirer'; mode: Mode = 'SANDBOX';
  async authorize(p: { method: 'DEBIT' | 'CREDIT'; installments: number }) { return { ...sb(this.name, 'nsu'), approved: true, feePct: posFeePct(p.method, p.installments), nsu: String(Date.now()).slice(-9) + Math.floor(Math.random() * 900 + 100) }; }
}
class SandboxNotifier implements NotifierPort {
  name = 'sandbox-notifier'; mode: Mode = 'SANDBOX';
  async send(channel: string, to: string, message: string) { if (!config.isProd) console.log(`[sandbox-notifier] ${channel} -> ${to}: ${message}`); }
}

// ---------- Adaptador Asaas (BaaS) ----------
// Implementado conforme a API pública v3 do Asaas; ativa-se apenas com ASAAS_API_KEY.
// STATUS: NÃO HOMOLOGADO — requer credenciais, testes no sandbox do provedor e validação contratual.
class AsaasBanking implements BankingPort {
  name = 'asaas'; mode: Mode = 'LIVE';
  private async call(path: string, body?: unknown, method = 'POST') {
    const res = await fetch(config.providers.asaasUrl + path, { method, headers: { 'Content-Type': 'application/json', access_token: config.providers.asaasKey, 'User-Agent': 'TREE' }, body: body ? JSON.stringify(body) : undefined });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Asaas ${res.status}: ${json?.errors?.[0]?.description || 'falha na integração'}`);
    return json;
  }
  async pixOut(p: { amount: number; key: string; description?: string }) {
    const r = await this.call('/transfers', { value: p.amount / 100, pixAddressKey: p.key, description: p.description });
    return { mode: this.mode, provider: this.name, ref: String(r.id), recipientName: r?.bankAccount?.ownerName || 'Destinatário' };
  }
  async tedOut(p: { amount: number; bankCode: string; branch: string; number: string; holderName: string; document: string }) {
    const r = await this.call('/transfers', { value: p.amount / 100, operationType: 'TED', bankAccount: { bank: { code: p.bankCode }, ownerName: p.holderName, cpfCnpj: p.document, agency: p.branch, account: p.number.slice(0, -1), accountDigit: p.number.slice(-1), bankAccountType: 'CONTA_CORRENTE' } });
    return { mode: this.mode, provider: this.name, ref: String(r.id) };
  }
  async payBill(p: { line: string; amount: number }) {
    const r = await this.call('/bill', { identificationField: p.line, value: p.amount / 100 });
    return { mode: this.mode, provider: this.name, ref: String(r.id) };
  }
  async lookupPixKey(_key: string) { return { name: 'Destinatário (confirmado na liquidação)', institution: 'SPI via Asaas', mode: this.mode }; }
}

// ---------- Registro ----------
const P = config.providers;
export const integrations = {
  banking: (P.asaasKey ? new AsaasBanking() : new SandboxBanking()) as BankingPort,
  kyc: new SandboxKyc() as KycPort,
  cards: new SandboxCards() as CardProcessorPort,
  broker: new SandboxBroker() as BrokerPort,
  credit: new SandboxCredit() as CreditPort,
  insurer: new SandboxInsurer() as InsurerPort,
  acquirer: new SandboxAcquirer() as AcquirerPort,
  notifier: new SandboxNotifier() as NotifierPort,
};

// Classificação exigida: LOCAL | SANDBOX | HOMOLOGADA | PENDENTE DE CREDENCIAIS
export function integrationStatus() {
  const row = (area: string, provider: string, key: string, envVar: string, note: string, implemented = false) => ({
    area, provider, envVar,
    status: key ? (implemented ? 'CREDENCIAL_CONFIGURADA_NAO_HOMOLOGADA' : 'PENDENTE_DE_ADAPTADOR_REAL') : 'PENDENTE_DE_CREDENCIAIS',
    activeMode: key && implemented ? 'LIVE' : 'SANDBOX', note,
  });
  return {
    legend: {
      LOCAL: 'Funcionalidade operacional local: executada integralmente pela 33T Invest (cadastro, autenticação, razão interno, transferências entre contas 33T Invest, painel).',
      SANDBOX: 'Funcionalidade em sandbox: resposta simulada por adaptador interno, sem tocar instituição real.',
      HOMOLOGADA: 'Integração real homologada: nenhuma até o momento.',
      PENDENTE_DE_CREDENCIAIS: 'Contrato e adaptador prontos; aguardam credenciais e homologação com o parceiro.',
    },
    local: ['Cadastro e autenticação', 'Sessões e MFA (TOTP)', 'Razão de contas (ledger) e extrato', 'Transferências e Pix entre contas 33T Invest', 'Painel administrativo e auditoria'],
    homologated: [],
    integrations: [
      row('Banking / Pix / boletos', 'Asaas', P.asaasKey, 'ASAAS_API_KEY', 'Adaptador HTTP implementado (transfers, bill). Requer homologação.', true),
      row('Contas e cartões BaaS', 'Baasic', P.baasicKey, 'BAASIC_API_KEY', 'Porta definida; adaptador real depende da documentação e credenciais do provedor.'),
      row('KYC', 'A definir', P.kycKey, 'KYC_PROVIDER_API_KEY', 'Porta KycPort definida; sandbox devolve score demonstrativo.'),
      row('Processadora de cartões', 'A definir', P.cardKey, 'CARD_PROCESSOR_API_KEY', 'Emissão e autorização simuladas.'),
      row('Investimentos', 'A definir', P.brokerKey, 'INVESTMENT_BROKER_API_KEY', 'Ordens e resgates simulados; cotações fictícias.'),
      row('Crédito', 'A definir', P.creditKey, 'CREDIT_PROVIDER_API_KEY', 'Análise e formalização simuladas.'),
      row('Seguradoras', 'A definir', P.insurerKey, 'INSURER_GATEWAY_API_KEY', 'Cotações multi-seguradora simuladas.'),
      row('Adquirente (POS)', 'A definir', P.acquirerKey, 'ACQUIRER_API_KEY', 'Autorização de vendas simulada.'),
      row('E-mail transacional', 'SMTP', P.smtpUrl, 'SMTP_URL', 'Códigos exibidos na tela apenas em sandbox.'),
      row('SMS', 'A definir', P.smsKey, 'SMS_PROVIDER_API_KEY', 'Códigos exibidos na tela apenas em sandbox.'),
    ],
  };
}
