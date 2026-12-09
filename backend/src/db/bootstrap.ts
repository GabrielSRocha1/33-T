import { eq } from 'drizzle-orm';
import { config } from '../common/config';
import { encrypt, hashPassword, hmac } from '../common/crypto';
import { passwordProblems } from '../shared/validators';
import { db, users } from './db';

// Cria o administrador inicial exclusivamente a partir de variáveis de ambiente (ADMIN_EMAIL / ADMIN_PASSWORD).
// Não existe rota pública para criar administradores. Se já houver um ADMIN, nada é feito.
export async function bootstrapAdmin() {
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.role, 'ADMIN')).limit(1);
  if (existing) return;
  const { email, password, name } = config.admin;
  if (!email || !password) { console.warn('[bootstrap] Nenhum administrador existe. Defina ADMIN_EMAIL e ADMIN_PASSWORD para criar o primeiro.'); return; }
  const problem = passwordProblems(password);
  if (problem) throw new Error(`[bootstrap] ADMIN_PASSWORD fraca: ${problem}`);
  const marker = 'admin:' + email.toLowerCase(); // administradores não possuem CPF de cliente
  await db.insert(users).values({ fullName: name, cpfHash: hmac(marker), cpfEnc: encrypt(marker), cpfMasked: '—', birthDate: '1990-01-01', email: email.toLowerCase(), phone: '0000000000', passwordHash: hashPassword(password), role: 'ADMIN', status: 'ACTIVE', emailVerifiedAt: new Date(), phoneVerifiedAt: new Date() });
  console.log(`[bootstrap] Administrador inicial criado: ${email}`);
}
