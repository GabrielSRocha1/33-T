// Cliente da API 33T Invest. Em build normal fala com o backend (REST); no build de pré-visualização (__DEMO__)
// usa o motor demonstrativo local, que implementa o mesmo contrato.
declare const __DEMO__: boolean;
export const IS_DEMO: boolean = typeof __DEMO__ !== 'undefined' && __DEMO__;
const BASE = (import.meta as any).env?.VITE_API_URL || '/api';
const STORE = 'tree-auth';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public data?: any) { super(message); }
}
type Tokens = { accessToken: string; refreshToken: string } | null;
let tokens: Tokens = null;
try { tokens = JSON.parse(sessionStorage.getItem(STORE) || 'null'); } catch { tokens = null; }
export const getTokens = () => tokens;
export function setTokens(t: Tokens) { tokens = t; try { t ? sessionStorage.setItem(STORE, JSON.stringify(t)) : sessionStorage.removeItem(STORE); } catch { /* armazenamento indisponível: mantém em memória */ } }
let onExpired: () => void = () => {};
export const onSessionExpired = (fn: () => void) => { onExpired = fn; };

let engine: any = null;
async function raw(method: string, path: string, body?: unknown, token?: string | null): Promise<{ status: number; body: any }> {
  if (IS_DEMO) {
    engine = engine || (await import('../demo/engine'));
    await new Promise((r) => setTimeout(r, 90)); // latência simulada
    return engine.handle(method, path, body, token);
  }
  let res: Response;
  try { res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new ApiError(0, 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.', 'NETWORK'); }
  let json: any = null; try { json = await res.json(); } catch { /* resposta sem corpo */ }
  return { status: res.status, body: json };
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  if (!tokens?.refreshToken) return false;
  refreshing = refreshing || (async () => {
    const r = await raw('POST', '/auth/refresh', { refreshToken: tokens!.refreshToken }).catch(() => ({ status: 0, body: null }));
    if (r.status === 201 && r.body?.accessToken) { setTokens({ accessToken: r.body.accessToken, refreshToken: r.body.refreshToken }); return true; }
    return false;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T = any>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let r = await raw(method, path, body, tokens?.accessToken);
  if (r.status === 401 && tokens && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    if (await refresh()) r = await raw(method, path, body, tokens?.accessToken);
    else { setTokens(null); onExpired(); throw new ApiError(401, 'Sua sessão expirou. Faça login novamente.', 'UNAUTHENTICATED'); }
  }
  if (r.status >= 200 && r.status < 300) return r.body as T;
  throw new ApiError(r.status, r.body?.message || 'Não foi possível concluir a operação.', r.body?.code, r.body);
}
export const get = <T = any>(p: string) => api<T>('GET', p);
export const post = <T = any>(p: string, b: unknown = {}) => api<T>('POST', p, b);
export const patch = <T = any>(p: string, b: unknown = {}) => api<T>('PATCH', p, b);
export const del = <T = any>(p: string) => api<T>('DELETE', p);
export async function resetDemo() { if (IS_DEMO) { engine = engine || (await import('../demo/engine')); engine.resetDemo(); setTokens(null); } }
