import { existsSync } from 'fs';
import { join } from 'path';

// Carrega .env (backend/.env ou raiz do projeto) sem dependências externas.
for (const p of [join(process.cwd(), '.env'), join(process.cwd(), '..', '.env')]) {
  if (existsSync(p)) { try { (process as any).loadEnvFile(p); } catch { /* ignora */ } }
}

const env = process.env;
const isProd = env.NODE_ENV === 'production';
function secret(name: string, bytes: number): string {
  const v = env[name];
  if (v && v.length >= 32) return v;
  if (isProd) throw new Error(`Variável de ambiente obrigatória ausente ou fraca: ${name}`);
  // Em desenvolvimento, usa um segredo FIXO e inseguro (estável entre seed e servidor). Nunca use em produção.
  console.warn(`[config] ${name} não definido — usando segredo de desenvolvimento INSEGURO.`);
  return `tree-dev-only-${name}-nao-usar-em-producao-${'0'.repeat(bytes)}`;
}

export const config = {
  isProd,
  port: Number(env.PORT || 3333),
  databaseUrl: env.DATABASE_URL || 'postgres://tree:tree@localhost:5432/tree',
  jwtSecret: secret('JWT_SECRET', 48),
  dataKey: secret('DATA_ENCRYPTION_KEY', 32), // 64 hex = 32 bytes (AES-256)
  hmacKey: secret('HMAC_KEY', 32),
  accessTtlSec: Number(env.ACCESS_TOKEN_TTL || 900),
  refreshTtlDays: Number(env.REFRESH_TOKEN_TTL_DAYS || 30),
  corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:8080').split(',').map((s) => s.trim()),
  // Ajudas de sandbox: devolvem códigos de verificação na resposta e habilitam endpoints /sandbox.
  sandboxHelpers: (env.SANDBOX_HELPERS ?? (isProd ? 'false' : 'true')) === 'true',
  admin: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD, name: env.ADMIN_NAME || 'Administrador 33T Invest' },
  providers: {
    asaasKey: env.ASAAS_API_KEY || '',
    asaasUrl: env.ASAAS_BASE_URL || 'https://api-sandbox.asaas.com/v3',
    baasicKey: env.BAASIC_API_KEY || '',
    baasicUrl: env.BAASIC_BASE_URL || '',
    kycKey: env.KYC_PROVIDER_API_KEY || '',
    cardKey: env.CARD_PROCESSOR_API_KEY || '',
    brokerKey: env.INVESTMENT_BROKER_API_KEY || '',
    creditKey: env.CREDIT_PROVIDER_API_KEY || '',
    insurerKey: env.INSURER_GATEWAY_API_KEY || '',
    acquirerKey: env.ACQUIRER_API_KEY || '',
    smtpUrl: env.SMTP_URL || '',
    smsKey: env.SMS_PROVIDER_API_KEY || '',
  },
};
