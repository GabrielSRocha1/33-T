// Validações compartilhadas entre backend e frontend (TypeScript puro, sem dependências).
export const onlyDigits = (s: string) => String(s ?? '').replace(/\D/g, '');

export function isValidCPF(input: string): boolean {
  const c = onlyDigits(input);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(c[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

export function isValidCNPJ(input: string): boolean {
  const c = onlyDigits(input);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(c[i]) * w[i];
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
}

export const maskCPF = (cpf: string) => {
  const c = onlyDigits(cpf);
  return `***.${c.slice(3, 6)}.${c.slice(6, 9)}-**`;
};
export const formatCPF = (cpf: string) => onlyDigits(cpf).replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
export const formatCNPJ = (v: string) => onlyDigits(v).replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');

// Telefone brasileiro com DDD: 10 (fixo) ou 11 dígitos (celular iniciando em 9). DDD entre 11 e 99.
export function isValidPhoneBR(input: string): boolean {
  const p = onlyDigits(input);
  if (p.length !== 10 && p.length !== 11) return false;
  const ddd = Number(p.slice(0, 2));
  if (ddd < 11 || ddd > 99 || p[1] === '0') return false;
  if (p.length === 11 && p[2] !== '9') return false;
  return true;
}

export const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e ?? '').trim());

export function ageFrom(birthDate: string, now = new Date()): number {
  const b = new Date(birthDate + 'T00:00:00');
  if (isNaN(b.getTime())) return -1;
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  return age;
}

export function passwordProblems(pw: string): string | null {
  if (!pw || pw.length < 8) return 'A senha deve ter pelo menos 8 caracteres.';
  if (!/[A-Z]/.test(pw) || !/[a-z]/.test(pw)) return 'A senha deve ter letras maiúsculas e minúsculas.';
  if (!/\d/.test(pw)) return 'A senha deve ter ao menos um número.';
  if (!/[^A-Za-z0-9]/.test(pw)) return 'A senha deve ter ao menos um caractere especial.';
  return null;
}

export const isFullName = (n: string) => String(n ?? '').trim().split(/\s+/).filter((p) => p.length >= 2).length >= 2;

export type PixKeyType = 'CPF' | 'CNPJ' | 'EMAIL' | 'PHONE' | 'EVP';
export function detectPixKey(key: string): PixKeyType | null {
  const k = String(key ?? '').trim();
  if (isValidEmail(k)) return 'EMAIL';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return 'EVP';
  const d = onlyDigits(k);
  if (/^[\d.\-\/\s()+]+$/.test(k)) {
    if (d.length === 11 && isValidCPF(d)) return 'CPF';
    if (d.length === 14 && isValidCNPJ(d)) return 'CNPJ';
    if (isValidPhoneBR(d.replace(/^55(?=\d{10,11}$)/, ''))) return 'PHONE';
  }
  return null;
}
