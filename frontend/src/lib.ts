export const brl = (cents: number | null | undefined) => ((cents ?? 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const pct = (n: number, d = 2) => `${n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
export const fmtDate = (d?: string | null) => (d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('pt-BR') : '—');
export const fmtDateTime = (d?: string | null) => (d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const monthLabel = (ym: string) => new Date(ym + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
export const todayIso = () => new Date().toISOString().slice(0, 10);
export const fileToBase64 = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(new Error('Falha ao ler o arquivo.')); r.readAsDataURL(f); });
export async function copyText(t: string) { try { await navigator.clipboard.writeText(t); return true; } catch { try { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok; } catch { return false; } } }

// Página embutida em um quadro (ex.: pré-visualização publicada): impressão, downloads e diálogos nativos são bloqueados.
export const EMBED: boolean = (() => { try { return window.self !== window.top; } catch { return true; } })();

// Foto de perfil (guardada no dispositivo, por usuário) e preferências locais.
export const avatarKey = (uid?: string) => `tree.avatar.${uid || 'anon'}`;
export const getAvatar = (uid?: string): string | null => { try { return localStorage.getItem(avatarKey(uid)); } catch { return null; } };
export const setAvatar = (uid: string | undefined, dataUrl: string | null) => { try { if (dataUrl) localStorage.setItem(avatarKey(uid), dataUrl); else localStorage.removeItem(avatarKey(uid)); } catch { /* armazenamento indisponível */ } };
export const hideBalancesPref = (): boolean => { try { return localStorage.getItem('tree.hidebalances') === '1'; } catch { return false; } };
export const setHideBalancesPref = (v: boolean) => { try { if (v) localStorage.setItem('tree.hidebalances', '1'); else localStorage.removeItem('tree.hidebalances'); } catch { /* ignora */ } };

// Tema claro/escuro (aplicado via classe `dark` no <html>; tokens de cor invertem no index.css).
export type Theme = 'light' | 'dark';
export const getTheme = (): Theme => { try { return localStorage.getItem('tree.theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } };
export const applyTheme = (t: Theme) => { try { document.documentElement.classList.toggle('dark', t === 'dark'); } catch { /* sem DOM */ } };
export const setTheme = (t: Theme) => { try { localStorage.setItem('tree.theme', t); } catch { /* ignora */ } applyTheme(t); };
// Exporta CSV: baixa o arquivo; quando embutido (download bloqueado), copia o conteúdo.
export async function exportCsv(fileName: string, rows: (string | number)[][], toast: (k: 'ok' | 'err' | 'info', t: string) => void) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
  if (EMBED) { toast((await copyText(csv)) ? 'ok' : 'err', 'CSV copiado para a área de transferência (download indisponível nesta visualização).'); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); a.download = fileName; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---- Conversão de código de barras de boleto (44 dígitos) → linha digitável (47/48) ----
// DV módulo 10 de um bloco (pesos 2,1,2,1… da direita para a esquerda).
function mod10(block: string): number {
  let sum = 0, weight = 2;
  for (let i = block.length - 1; i >= 0; i--) { let n = Number(block[i]) * weight; if (n > 9) n = Math.floor(n / 10) + (n % 10); sum += n; weight = weight === 2 ? 1 : 2; }
  return (10 - (sum % 10)) % 10;
}
// DV módulo 11 para arrecadação (pesos 2..9 ciclando).
function mod11Arr(block: string): number {
  let sum = 0, weight = 2;
  for (let i = block.length - 1; i >= 0; i--) { sum += Number(block[i]) * weight; weight = weight === 9 ? 2 : weight + 1; }
  const dv = 11 - (sum % 11);
  return dv >= 10 ? 0 : dv;
}
/** Converte o código de barras (44 dígitos) de um boleto em sua linha digitável (47 bancário, 48 arrecadação). Retorna null se inválido. */
export function barcodeToLinha(barcode: string): string | null {
  const b = (barcode || '').replace(/\D/g, '');
  if (b.length !== 44) return null;
  if (b[0] === '8') { // Conta de consumo / arrecadação: 4 blocos de 11 dígitos + DV
    const useMod10 = b[2] === '6' || b[2] === '7';
    let out = '';
    for (let i = 0; i < 4; i++) { const block = b.slice(i * 11, i * 11 + 11); out += block + (useMod10 ? mod10(block) : mod11Arr(block)); }
    return out; // 48 dígitos
  }
  // Boleto bancário: campos 1 a 5 com DV módulo 10 nos três primeiros.
  const c1 = b.slice(0, 4) + b.slice(19, 24), c2 = b.slice(24, 34), c3 = b.slice(34, 44), c4 = b[4], c5 = b.slice(5, 19);
  return `${c1}${mod10(c1)}${c2}${mod10(c2)}${c3}${mod10(c3)}${c4}${c5}`; // 47 dígitos
}

export const TX_LABEL: Record<string, string> = { PIX: 'Pix', TED: 'TED', TRANSFER: 'Transferência 33T Invest', BOLETO: 'Boleto', UTILITY: 'Conta de consumo', CARD: 'Cartão de débito', INVESTMENT: 'Aplicação', REDEMPTION: 'Resgate', CREDIT_DISBURSEMENT: 'Crédito liberado', CREDIT_PAYMENT: 'Parcela de crédito', INSURANCE: 'Seguro', POS_SETTLEMENT: 'Vendas (maquininha)', DEPOSIT: 'Depósito', INVOICE_PAYMENT: 'Fatura do cartão', RECARGA: 'Recarga de celular', VAULT_IN: 'Guardado em cofrinho', VAULT_OUT: 'Resgate de cofrinho', CARD_SECURE: 'Cofrinho do Cartão', CRYPTO_BUY: 'Compra de cripto', CRYPTO_SELL: 'Venda de cripto', STORE_PURCHASE: 'Compra na loja', CASHBACK: 'Cashback', VAQUINHA: 'Vaquinha', REFERRAL: 'Bônus de indicação', LINK: 'Pagamento por link', YIELD: 'Rendimento', RECARGA_TRANSPORTE: 'Recarga de transporte', GIFTCARD: 'Gift card', RECARGA_JOGOS: 'Recarga de jogos', DOACAO: 'Doação' };
export const STATUS_LABEL: Record<string, string> = {
  COMPLETED: 'Concluída', SCHEDULED: 'Agendada', CANCELED: 'Cancelada', FAILED: 'Falhou', PENDING: 'Pendente', PAID: 'Paga', ACTIVE: 'Ativo', BLOCKED: 'Bloqueado', IN_TRANSIT: 'A caminho',
  PENDING_DOCUMENTS: 'Documentos pendentes', IN_REVIEW: 'Em análise', APPROVED: 'Aprovado', REJECTED: 'Reprovado', CORRECTION_REQUESTED: 'Correção solicitada', PENDING_VERIFICATION: 'Aguardando confirmação',
  IN_ANALYSIS: 'Em análise', CONTRACTED: 'Contratada', SUBMITTED: 'Enviada', OPEN: 'Aberto', CLOSED: 'Encerrado', ANSWERED: 'Respondido', REDEEMED: 'Resgatada', REQUESTED: 'Solicitado', DELIVERED: 'Entregue',
  SETTLED: 'Liquidado', ANTICIPATED: 'Antecipado', PENDING_CREDENTIALS: 'Pendente de credenciais', SANDBOX: 'Sandbox', HOMOLOGATED: 'Homologado', DISABLED: 'Desativado', PARCELADA: 'Parcelada', DECLINED: 'Recusada',
};
export const INV_TYPE: Record<string, string> = { CDB: 'CDB', LCI: 'LCI', LCA: 'LCA', TESOURO: 'Tesouro Direto', FUNDO: 'Fundos', FII: 'Fundos imobiliários', ACAO_BR: 'Ações nacionais', ACAO_INT: 'Ações internacionais', ETF: 'ETFs' };
export const tone = (s: string): 'green' | 'gold' | 'red' | 'gray' | 'blue' =>
  ['COMPLETED', 'PAID', 'ACTIVE', 'APPROVED', 'CONTRACTED', 'DELIVERED', 'SETTLED', 'ANSWERED', 'HOMOLOGATED'].includes(s) ? 'green'
    : ['SCHEDULED', 'PENDING', 'IN_REVIEW', 'IN_ANALYSIS', 'SUBMITTED', 'OPEN', 'REQUESTED', 'IN_TRANSIT', 'PENDING_DOCUMENTS', 'CORRECTION_REQUESTED', 'PENDING_CREDENTIALS', 'PENDING_VERIFICATION', 'ANTICIPATED'].includes(s) ? 'gold'
    : ['FAILED', 'BLOCKED', 'REJECTED'].includes(s) ? 'red' : s === 'SANDBOX' ? 'blue' : 'gray';
