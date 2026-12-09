import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'crypto';
import { config } from './config';

const key = () => createHash('sha256').update(config.dataKey).digest(); // 32 bytes

// ---- Senhas: scrypt com salt aleatório ----
export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const h = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${h.toString('hex')}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const h = scryptSync(pw, Buffer.from(saltHex, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(hashHex, 'hex');
  return h.length === expected.length && timingSafeEqual(h, expected);
}

// ---- Dados sensíveis: AES-256-GCM ----
export function encrypt(plain: string | Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain), c.final()]);
  return `v1.${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${enc.toString('base64')}`;
}
export function decryptBuf(payload: string): Buffer {
  const [, iv, tag, data] = payload.split('.');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]);
}
export const decrypt = (payload: string) => decryptBuf(payload).toString('utf8');

export const hmac = (v: string) => createHmac('sha256', config.hmacKey).update(v).digest('hex');
export const sha256 = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
export const randomToken = (bytes = 48) => randomBytes(bytes).toString('base64url');
export const randomCode = () => String(randomInt(0, 1000000)).padStart(6, '0');
export const randomDigits = (n: number) => Array.from({ length: n }, () => randomInt(0, 10)).join('');
export const authCode = () => 'TREE' + Date.now().toString(36).toUpperCase() + randomBytes(5).toString('hex').toUpperCase();

// ---- TOTP (RFC 6238, SHA-1, 30s, 6 dígitos) ----
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = '';
  for (const b of buf) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Buffer {
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of s.replace(/=+$/, '').toUpperCase()) { const i = B32.indexOf(ch); if (i < 0) continue; value = (value << 5) | i; bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
export function totp(secretB32: string, at = Date.now(), stepOffset = 0): string {
  const counter = Math.floor(at / 30000) + stepOffset;
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', base32Decode(secretB32)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  const code = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 1000000).padStart(6, '0');
}
export const verifyTotp = (secretB32: string, code: string) => [-1, 0, 1].some((w) => totp(secretB32, Date.now(), w) === String(code).trim());
export const newTotpSecret = () => base32Encode(randomBytes(20));

// Geração de PAN fictício com dígito de Luhn (BIN de testes, não roteável).
export function generatePan(): string {
  const base = '506799' + randomDigits(9);
  let sum = 0;
  for (let i = 0; i < base.length; i++) { let d = Number(base[base.length - 1 - i]); if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; } sum += d; }
  return base + String((10 - (sum % 10)) % 10);
}
