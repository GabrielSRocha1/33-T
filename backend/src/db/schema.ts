import { pgTable, uuid, text, timestamp, bigint, integer, boolean, jsonb, date, doublePrecision, index, uniqueIndex } from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const ts = (n: string) => timestamp(n, { withTimezone: true });
const money = (n: string) => bigint(n, { mode: 'number' }); // centavos

// ---------- Identidade e acesso ----------
export const users = pgTable('users', {
  id: id(),
  fullName: text('full_name').notNull(),
  cpfHash: text('cpf_hash').notNull(),          // HMAC-SHA256 (busca/unicidade)
  cpfEnc: text('cpf_enc').notNull(),            // AES-256-GCM
  cpfMasked: text('cpf_masked').notNull(),
  birthDate: date('birth_date').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('USER'),                    // USER | ADMIN | COMPLIANCE | SUPPORT
  status: text('status').notNull().default('PENDING_VERIFICATION'), // PENDING_VERIFICATION | ACTIVE | BLOCKED
  emailVerifiedAt: ts('email_verified_at'),
  phoneVerifiedAt: ts('phone_verified_at'),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  mfaSecretEnc: text('mfa_secret_enc'),
  investorProfile: text('investor_profile'),
  handle: text('handle'), // nome de usuário social (@) — opcional e único
  failedLogins: integer('failed_logins').notNull().default(0),
  lockedUntil: ts('locked_until'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('users_email_uq').on(t.email), uniqueIndex('users_cpf_uq').on(t.cpfHash), uniqueIndex('users_handle_uq').on(t.handle), index('users_role_idx').on(t.role)]);

export const verificationCodes = pgTable('verification_codes', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  channel: text('channel').notNull(), // EMAIL | PHONE | PASSWORD_RESET
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
  createdAt: createdAt(),
}, (t) => [index('vc_user_idx').on(t.userId, t.channel)]);

export const sessions = pgTable('sessions', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  refreshHash: text('refresh_hash').notNull(),
  userAgent: text('user_agent'),
  ip: text('ip'),
  createdAt: createdAt(),
  lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
  expiresAt: ts('expires_at').notNull(),
  revokedAt: ts('revoked_at'),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

// ---------- KYC ----------
export const kycCases = pgTable('kyc_cases', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('PENDING_DOCUMENTS'), // PENDING_DOCUMENTS | IN_REVIEW | APPROVED | REJECTED | CORRECTION_REQUESTED
  provider: text('provider').notNull().default('sandbox'),
  providerRef: text('provider_ref'),
  mode: text('mode').notNull().default('SANDBOX'),
  score: integer('score'),
  livenessPassed: boolean('liveness_passed'),
  faceMatch: integer('face_match'),
  reason: text('reason'),
  reviewedBy: uuid('reviewed_by'),
  submittedAt: ts('submitted_at'),
  decidedAt: ts('decided_at'),
  history: jsonb('history').notNull().default([]),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('kyc_user_uq').on(t.userId), index('kyc_status_idx').on(t.status)]);

export const documents = pgTable('documents', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kycCaseId: uuid('kyc_case_id').references(() => kycCases.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // ID_FRONT | ID_BACK | PROOF_ADDRESS | SELFIE | LIVENESS | COMPANY_DOC
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  size: integer('size').notNull(),
  sha256: text('sha256').notNull(),
  contentEnc: text('content_enc').notNull(), // conteúdo cifrado AES-256-GCM
  createdAt: createdAt(),
}, (t) => [index('docs_user_idx').on(t.userId)]);

// ---------- Contas ----------
export const companies = pgTable('companies', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  cnpj: text('cnpj').notNull(),
  legalName: text('legal_name').notNull(),
  tradeName: text('trade_name').notNull(),
  activity: text('activity'),
  monthlyRevenue: money('monthly_revenue'),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('companies_cnpj_uq').on(t.cnpj), index('companies_owner_idx').on(t.ownerId)]);

export const accounts = pgTable('accounts', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  companyId: uuid('company_id').references(() => companies.id),
  type: text('type').notNull(), // PF | PJ
  bankCode: text('bank_code').notNull().default('000'),
  branch: text('branch').notNull().default('0001'),
  number: text('number').notNull(),
  holderName: text('holder_name').notNull(),
  balance: money('balance').notNull().default(0),
  status: text('status').notNull().default('ACTIVE'),
  mode: text('mode').notNull().default('LOCAL'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('accounts_number_uq').on(t.number), index('accounts_user_idx').on(t.userId)]);

export const pixKeys = pgTable('pix_keys', {
  id: id(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  key: text('key').notNull(),
  ported: boolean('ported').notNull().default(false), // trazida de outra instituição por portabilidade
  createdAt: createdAt(),
}, (t) => [uniqueIndex('pix_keys_key_uq').on(t.key), index('pix_keys_acc_idx').on(t.accountId)]);

export const transactions = pgTable('transactions', {
  id: id(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  direction: text('direction').notNull(), // IN | OUT
  type: text('type').notNull(),
  amount: money('amount').notNull(),
  balanceAfter: money('balance_after'),
  status: text('status').notNull().default('COMPLETED'), // COMPLETED | SCHEDULED | CANCELED | FAILED
  description: text('description'),
  counterparty: jsonb('counterparty'),
  mode: text('mode').notNull().default('SANDBOX'), // LOCAL | SANDBOX | LIVE
  provider: text('provider'),
  authCode: text('auth_code').notNull(),
  scheduledFor: date('scheduled_for'),
  executedAt: ts('executed_at'),
  payload: jsonb('payload'),
  createdAt: createdAt(),
}, (t) => [index('tx_acc_idx').on(t.accountId, t.createdAt), index('tx_status_idx').on(t.status), uniqueIndex('tx_auth_uq').on(t.authCode)]);

export const charges = pgTable('charges', {
  id: id(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  amount: money('amount').notNull(),
  description: text('description'),
  txid: text('txid').notNull(),
  brCode: text('br_code').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING | PAID | CANCELED
  paidAt: ts('paid_at'),
  payerName: text('payer_name'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('charges_txid_uq').on(t.txid), index('charges_acc_idx').on(t.accountId)]);

// ---------- Cartões ----------
export const cards = pgTable('cards', {
  id: id(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  userId: uuid('user_id').notNull().references(() => users.id),
  kind: text('kind').notNull(),   // PHYSICAL | VIRTUAL
  func: text('func').notNull(),   // DEBIT | CREDIT | MULTIPLE
  business: boolean('business').notNull().default(false),
  brand: text('brand').notNull().default('33T Invest Card'),
  holderName: text('holder_name').notNull(),
  last4: text('last4').notNull(),
  panEnc: text('pan_enc').notNull(),
  expMonth: integer('exp_month').notNull(),
  expYear: integer('exp_year').notNull(),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | BLOCKED | IN_TRANSIT | CANCELED
  creditLimit: money('credit_limit').notNull().default(0),
  usedLimit: money('used_limit').notNull().default(0),
  dailyLimit: money('daily_limit').notNull().default(500000),
  contactless: boolean('contactless').notNull().default(true),
  online: boolean('online').notNull().default(true),
  mode: text('mode').notNull().default('SANDBOX'),
  createdAt: createdAt(),
}, (t) => [index('cards_user_idx').on(t.userId)]);

export const cardInvoices = pgTable('card_invoices', {
  id: id(),
  cardId: uuid('card_id').notNull().references(() => cards.id, { onDelete: 'cascade' }),
  refMonth: text('ref_month').notNull(),
  dueDate: date('due_date').notNull(),
  total: money('total').notNull().default(0),
  paid: money('paid').notNull().default(0),
  status: text('status').notNull().default('OPEN'), // OPEN | CLOSED | PAID | PARCELADA
  plan: jsonb('plan'), // parcelamento da fatura: { installments, installment, remaining, monthlyRate, total, cetAnnual }
  createdAt: createdAt(),
}, (t) => [uniqueIndex('inv_card_month_uq').on(t.cardId, t.refMonth)]);

export const cardPurchases = pgTable('card_purchases', {
  id: id(),
  cardId: uuid('card_id').notNull().references(() => cards.id, { onDelete: 'cascade' }),
  invoiceId: uuid('invoice_id').references(() => cardInvoices.id),
  merchant: text('merchant').notNull(),
  category: text('category'),
  amount: money('amount').notNull(),
  installments: integer('installments').notNull().default(1),
  method: text('method').notNull(), // DEBIT | CREDIT
  status: text('status').notNull().default('APPROVED'),
  createdAt: createdAt(),
}, (t) => [index('purch_card_idx').on(t.cardId, t.createdAt)]);

// ---------- Investimentos ----------
export const investmentProducts = pgTable('investment_products', {
  id: id(),
  code: text('code').notNull(),
  type: text('type').notNull(),
  assetClass: text('asset_class').notNull(),
  name: text('name').notNull(),
  issuer: text('issuer').notNull(),
  ticker: text('ticker'),
  rateLabel: text('rate_label').notNull(),
  annualRate: doublePrecision('annual_rate').notNull(),
  risk: integer('risk').notNull(),
  minAmount: money('min_amount').notNull(),
  liquidity: text('liquidity').notNull(),
  maturityDays: integer('maturity_days').notNull(),
  taxExempt: boolean('tax_exempt').notNull().default(false),
  unitPrice: money('unit_price'),
  description: text('description'),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('invp_code_uq').on(t.code), index('invp_type_idx').on(t.type)]);

export const investmentPositions = pgTable('investment_positions', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  productId: uuid('product_id').notNull().references(() => investmentProducts.id),
  amount: money('amount').notNull(),
  quantity: doublePrecision('quantity'),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | REDEEMED
  mode: text('mode').notNull().default('SANDBOX'),
  redeemedAmount: money('redeemed_amount'),
  redeemedAt: ts('redeemed_at'),
  createdAt: createdAt(),
}, (t) => [index('invpos_user_idx').on(t.userId)]);

// ---------- Crédito ----------
export const creditProducts = pgTable('credit_products', {
  id: id(),
  code: text('code').notNull(),
  type: text('type').notNull(),
  name: text('name').notNull(),
  audience: text('audience').notNull(),
  minAmount: money('min_amount').notNull(),
  maxAmount: money('max_amount').notNull(),
  minTerm: integer('min_term').notNull(),
  maxTerm: integer('max_term').notNull(),
  monthlyRate: doublePrecision('monthly_rate').notNull(),
  requiresCollateral: boolean('requires_collateral').notNull().default(false),
  description: text('description'),
  active: boolean('active').notNull().default(true),
}, (t) => [uniqueIndex('credp_code_uq').on(t.code)]);

export const creditProposals = pgTable('credit_proposals', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  productId: uuid('product_id').notNull().references(() => creditProducts.id),
  amount: money('amount').notNull(),
  term: integer('term').notNull(),
  monthlyRate: doublePrecision('monthly_rate').notNull(),
  installment: money('installment').notNull(),
  totalAmount: money('total_amount').notNull(),
  cetAnnual: doublePrecision('cet_annual').notNull(),
  status: text('status').notNull().default('IN_ANALYSIS'), // IN_ANALYSIS | APPROVED | REJECTED | CONTRACTED | CANCELED
  details: jsonb('details'),
  decisionNote: text('decision_note'),
  decidedBy: uuid('decided_by'),
  mode: text('mode').notNull().default('SANDBOX'),
  createdAt: createdAt(),
}, (t) => [index('credprop_user_idx').on(t.userId), index('credprop_status_idx').on(t.status)]);

export const creditContracts = pgTable('credit_contracts', {
  id: id(),
  proposalId: uuid('proposal_id').notNull().references(() => creditProposals.id),
  userId: uuid('user_id').notNull().references(() => users.id),
  number: text('number').notNull(),
  amount: money('amount').notNull(),
  term: integer('term').notNull(),
  installment: money('installment').notNull(),
  outstanding: money('outstanding').notNull(),
  schedule: jsonb('schedule').notNull(),
  status: text('status').notNull().default('ACTIVE'),
  signedAt: ts('signed_at').notNull().defaultNow(),
  signatureIp: text('signature_ip'),
}, (t) => [uniqueIndex('credc_number_uq').on(t.number), uniqueIndex('credc_proposal_uq').on(t.proposalId), index('credc_user_idx').on(t.userId)]);

// ---------- Seguros ----------
export const insuranceProducts = pgTable('insurance_products', {
  id: id(),
  code: text('code').notNull(),
  type: text('type').notNull(),
  name: text('name').notNull(),
  audience: text('audience').notNull(),
  basePremium: money('base_premium').notNull(),
  baseCoverage: money('base_coverage').notNull(),
  coverages: jsonb('coverages').notNull(),
  description: text('description'),
  active: boolean('active').notNull().default(true),
}, (t) => [uniqueIndex('insp_code_uq').on(t.code)]);

export const insuranceQuotes = pgTable('insurance_quotes', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  productId: uuid('product_id').notNull().references(() => insuranceProducts.id),
  params: jsonb('params').notNull(),
  offers: jsonb('offers').notNull(),
  createdAt: createdAt(),
}, (t) => [index('insq_user_idx').on(t.userId)]);

export const insuranceProposals = pgTable('insurance_proposals', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  quoteId: uuid('quote_id').notNull().references(() => insuranceQuotes.id),
  productId: uuid('product_id').notNull().references(() => insuranceProducts.id),
  insurer: text('insurer').notNull(),
  offer: jsonb('offer').notNull(),
  premium: money('premium').notNull(),
  status: text('status').notNull().default('SUBMITTED'), // SUBMITTED | CONTRACTED | CANCELED
  createdAt: createdAt(),
}, (t) => [index('inspr_user_idx').on(t.userId)]);

export const insurancePolicies = pgTable('insurance_policies', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  proposalId: uuid('proposal_id').notNull().references(() => insuranceProposals.id),
  productId: uuid('product_id').notNull().references(() => insuranceProducts.id),
  number: text('number').notNull(),
  insurer: text('insurer').notNull(),
  premium: money('premium').notNull(),
  coverage: money('coverage').notNull(),
  startsAt: date('starts_at').notNull(),
  endsAt: date('ends_at').notNull(),
  status: text('status').notNull().default('ACTIVE'),
  mode: text('mode').notNull().default('SANDBOX'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('pol_number_uq').on(t.number), uniqueIndex('pol_proposal_uq').on(t.proposalId), index('pol_user_idx').on(t.userId)]);

// ---------- Maquininhas ----------
export const merchants = pgTable('merchants', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  tradeName: text('trade_name').notNull(),
  mcc: text('mcc').notNull(),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('merch_company_uq').on(t.companyId), index('merch_user_idx').on(t.userId)]);

export const posRequests = pgTable('pos_requests', {
  id: id(),
  merchantId: uuid('merchant_id').notNull().references(() => merchants.id),
  model: text('model').notNull(),
  quantity: integer('quantity').notNull(),
  address: text('address').notNull(),
  status: text('status').notNull().default('REQUESTED'), // REQUESTED | APPROVED | REJECTED | DELIVERED
  note: text('note'),
  createdAt: createdAt(),
}, (t) => [index('posreq_merch_idx').on(t.merchantId), index('posreq_status_idx').on(t.status)]);

export const posTerminals = pgTable('pos_terminals', {
  id: id(),
  merchantId: uuid('merchant_id').notNull().references(() => merchants.id),
  requestId: uuid('request_id').references(() => posRequests.id),
  serial: text('serial').notNull(),
  model: text('model').notNull(),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('term_serial_uq').on(t.serial), index('term_merch_idx').on(t.merchantId)]);

export const posSales = pgTable('pos_sales', {
  id: id(),
  merchantId: uuid('merchant_id').notNull().references(() => merchants.id),
  terminalId: uuid('terminal_id').notNull().references(() => posTerminals.id),
  amount: money('amount').notNull(),
  method: text('method').notNull(), // DEBIT | CREDIT
  nfc: boolean('nfc').notNull().default(false),
  installments: integer('installments').notNull().default(1),
  feePct: doublePrecision('fee_pct').notNull(),
  fee: money('fee').notNull(),
  net: money('net').notNull(),
  nsu: text('nsu').notNull(),
  status: text('status').notNull().default('APPROVED'),
  mode: text('mode').notNull().default('SANDBOX'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('sales_nsu_uq').on(t.nsu), index('sales_merch_idx').on(t.merchantId, t.createdAt)]);

export const receivables = pgTable('receivables', {
  id: id(),
  merchantId: uuid('merchant_id').notNull().references(() => merchants.id),
  saleId: uuid('sale_id').notNull().references(() => posSales.id),
  installmentNo: integer('installment_no').notNull(),
  amount: money('amount').notNull(),
  dueDate: date('due_date').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING | SETTLED | ANTICIPATED
  settledAt: ts('settled_at'),
  settledAmount: money('settled_amount'),
}, (t) => [index('recv_merch_idx').on(t.merchantId, t.status)]);

// ---------- Cofrinhos ----------
export const vaults = pgTable('vaults', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  name: text('name').notNull(),
  emoji: text('emoji').notNull().default('🐷'),
  goal: money('goal'),
  balance: money('balance').notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index('vaults_user_idx').on(t.userId)]);

// ---------- Social (perfil @, feed, divisão) ----------
export const socialActivities = pgTable('social_activities', {
  id: id(),
  type: text('type').notNull().default('PAYMENT'), // PAYMENT | SPLIT
  fromUserId: uuid('from_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  toUserId: uuid('to_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  amount: money('amount').notNull(),
  message: text('message'),
  visibility: text('visibility').notNull().default('PUBLIC'), // PUBLIC | PRIVATE
  likes: jsonb('likes').notNull().default([]),     // [userId]
  comments: jsonb('comments').notNull().default([]), // [{ id, userId, body, createdAt }]
  createdAt: createdAt(),
}, (t) => [index('social_from_idx').on(t.fromUserId), index('social_to_idx').on(t.toUserId), index('social_created_idx').on(t.createdAt)]);

export const splits = pgTable('splits', {
  id: id(),
  creatorId: uuid('creator_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  total: money('total').notNull(),
  participants: jsonb('participants').notNull(), // [{ userId, share, status }]
  createdAt: createdAt(),
}, (t) => [index('splits_creator_idx').on(t.creatorId)]);

export const vaquinhas = pgTable('vaquinhas', {
  id: id(),
  creatorId: uuid('creator_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  goal: money('goal'),
  raised: money('raised').notNull().default(0),
  contributions: jsonb('contributions').notNull().default([]), // [{ userId, amount, message, createdAt }]
  status: text('status').notNull().default('OPEN'), // OPEN | CLOSED
  createdAt: createdAt(),
}, (t) => [index('vaquinhas_creator_idx').on(t.creatorId), index('vaquinhas_status_idx').on(t.status)]);

export const referrals = pgTable('referrals', {
  id: id(),
  referrerId: uuid('referrer_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  friendName: text('friend_name').notNull(),
  bonus: money('bonus').notNull(),
  createdAt: createdAt(),
}, (t) => [index('referrals_referrer_idx').on(t.referrerId)]);

export const paymentLinks = pgTable('payment_links', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  title: text('title').notNull(),
  description: text('description'),
  amount: money('amount'), // null = valor aberto
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | PAID | CANCELED
  payerName: text('payer_name'),
  paidAt: ts('paid_at'),
  slug: text('slug').notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('plink_slug_uq').on(t.slug), index('plink_user_idx').on(t.userId)]);

export const yieldConfigs = pgTable('yield_configs', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
  since: ts('since'),
  lastCreditedAt: ts('last_credited_at'),
  totalEarned: money('total_earned').notNull().default(0),
}, (t) => [uniqueIndex('yield_user_uq').on(t.userId)]);

// ---------- Pontos, cupons e novidades ----------
export const pointsEntries = pgTable('points_entries', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // EARN | REDEEM
  amount: integer('amount').notNull(),
  source: text('source').notNull(),
  createdAt: createdAt(),
}, (t) => [index('points_user_idx').on(t.userId)]);

export const coupons = pgTable('coupons', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  rewardId: text('reward_id').notNull(),
  title: text('title').notNull(),
  benefit: text('benefit').notNull(),
  code: text('code').notNull(),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | USED
  createdAt: createdAt(),
}, (t) => [index('coupons_user_idx').on(t.userId)]);

export const vouchers = pgTable('vouchers', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(), // giftcard | game
  brand: text('brand').notNull(),
  amount: money('amount').notNull(),
  code: text('code').notNull(),
  createdAt: createdAt(),
}, (t) => [index('vouchers_user_idx').on(t.userId)]);

export const moneyRequests = pgTable('money_requests', {
  id: id(),
  fromUserId: uuid('from_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  toUserId: uuid('to_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  amount: money('amount').notNull(),
  message: text('message'),
  status: text('status').notNull().default('PENDING'), // PENDING | PAID | DECLINED | CANCELED
  paidAt: ts('paid_at'),
  createdAt: createdAt(),
}, (t) => [index('mreq_from_idx').on(t.fromUserId), index('mreq_to_idx').on(t.toUserId)]);

export const newsReads = pgTable('news_reads', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  lastReadAt: ts('last_read_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('news_user_uq').on(t.userId)]);

// ---------- Cripto e cashback ----------
export const cryptoHoldings = pgTable('crypto_holdings', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  symbol: text('symbol').notNull(),
  units: doublePrecision('units').notNull().default(0),
  invested: money('invested').notNull().default(0), // custo em centavos
  createdAt: createdAt(),
}, (t) => [uniqueIndex('crypto_user_symbol_uq').on(t.userId, t.symbol)]);

export const cashbackEntries = pgTable('cashback_entries', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // EARN | REDEEM
  amount: money('amount').notNull(),
  source: text('source').notNull(),
  pct: integer('pct'),
  createdAt: createdAt(),
}, (t) => [index('cashback_user_idx').on(t.userId)]);

// ---------- Operação ----------
export const partners = pgTable('partners', {
  id: id(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  status: text('status').notNull().default('PENDING_CREDENTIALS'), // PENDING_CREDENTIALS | SANDBOX | HOMOLOGATED | DISABLED
  contact: text('contact'),
  notes: text('notes'),
  createdAt: createdAt(),
});

export const notifications = pgTable('notifications', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  readAt: ts('read_at'),
  createdAt: createdAt(),
}, (t) => [index('notif_user_idx').on(t.userId, t.createdAt)]);

export const supportTickets = pgTable('support_tickets', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  subject: text('subject').notNull(),
  category: text('category').notNull(),
  status: text('status').notNull().default('OPEN'), // OPEN | ANSWERED | CLOSED
  createdAt: createdAt(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [index('tickets_user_idx').on(t.userId), index('tickets_status_idx').on(t.status)]);

export const supportMessages = pgTable('support_messages', {
  id: id(),
  ticketId: uuid('ticket_id').notNull().references(() => supportTickets.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id').notNull().references(() => users.id),
  fromStaff: boolean('from_staff').notNull().default(false),
  body: text('body').notNull(),
  createdAt: createdAt(),
}, (t) => [index('msgs_ticket_idx').on(t.ticketId)]);

export const auditLogs = pgTable('audit_logs', {
  id: id(),
  actorId: uuid('actor_id'),
  actorRole: text('actor_role'),
  action: text('action').notNull(),
  entity: text('entity'),
  entityId: text('entity_id'),
  ip: text('ip'),
  metadata: jsonb('metadata'),
  createdAt: createdAt(),
}, (t) => [index('audit_actor_idx').on(t.actorId), index('audit_action_idx').on(t.action), index('audit_created_idx').on(t.createdAt)]);
