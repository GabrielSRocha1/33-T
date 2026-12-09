import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { ApiError } from './api/client';
import { brl, STATUS_LABEL, tone } from './lib';
import logoUrl from './assets/logo.png';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------- Marca ----------
// Logotipo 33T Invest (PNG com fundo removido). `size` controla a altura em px.
export function TreeMark({ size = 40 }: { size?: number }) {
  return <img src={logoUrl} alt="33T Invest" draggable={false} className="select-none object-contain" style={{ height: size, width: 'auto' }} />;
}
export function Brand({ size = 36, light = true, sub }: { size?: number; light?: boolean; sub?: string }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <img src={logoUrl} alt="33T Invest" draggable={false} className="object-contain" style={{ height: size * 1.45, width: 'auto' }} />
      {sub && <div className={cx('self-center text-[10px] uppercase tracking-[0.2em]', light ? 'text-gold-300/80' : 'text-tree-600')}>{sub}</div>}
    </div>
  );
}

// ---------- Toasts ----------
type Toast = { id: number; kind: 'ok' | 'err' | 'info'; text: string };
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-3), { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'err' ? 6500 : 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="no-print fixed inset-x-0 top-3 z-[70] flex flex-col items-center gap-2 px-3 pointer-events-none" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} role={t.kind === 'err' ? 'alert' : 'status'} className={cx('anim-pop pointer-events-auto flex max-w-md items-start gap-2.5 rounded-xl px-4 py-3 text-sm shadow-lg ring-1', t.kind === 'ok' && 'bg-tree-800 text-white ring-tree-700', t.kind === 'err' && 'bg-red-700 text-white ring-red-800', t.kind === 'info' && 'bg-white text-ink ring-black/10')}>
            {t.kind === 'ok' ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-gold-300" /> : t.kind === 'err' ? <AlertTriangle size={18} className="mt-0.5 shrink-0" /> : <Info size={18} className="mt-0.5 shrink-0 text-tree-600" />}
            <span>{t.text}</span>
            <button aria-label="Fechar aviso" onClick={() => setItems((x) => x.filter((i) => i.id !== t.id))} className="ml-1 opacity-70 hover:opacity-100"><X size={16} /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- Hooks de dados ----------
export function useLoad<T = any>(fn: () => Promise<T>, deps: any[] = []) {
  const [state, set] = useState<{ data: T | null; loading: boolean; error: string | null }>({ data: null, loading: true, error: null });
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const my = ++seq.current;
    set((s) => ({ ...s, loading: true, error: null }));
    try { const data = await fn(); if (my === seq.current) set({ data, loading: false, error: null }); }
    catch (e: any) { if (my === seq.current) set((s) => ({ data: s.data, loading: false, error: e?.message || 'Falha ao carregar.' })); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}
// Executa uma ação assíncrona com estado de carregamento, erros por campo e aviso ao usuário.
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const run = useCallback(async <T,>(fn: () => Promise<T>, opts: { ok?: string | ((r: T) => string); key?: string; silent?: boolean } = {}): Promise<T | undefined> => {
    setBusy(opts.key || 'default'); setErrors({});
    try { const r = await fn(); if (opts.ok) toast('ok', typeof opts.ok === 'function' ? opts.ok(r) : opts.ok); return r; }
    catch (e: any) {
      const fields: Record<string, string> = {};
      if (e instanceof ApiError && Array.isArray(e.data?.fields)) for (const f of e.data.fields) if (f.field && !fields[f.field]) fields[f.field] = f.message;
      setErrors(fields);
      if (!opts.silent) toast('err', e?.message || 'Não foi possível concluir a operação.');
      return undefined;
    } finally { setBusy(null); }
  }, [toast]);
  return { run, busy, loading: busy !== null, errors, setErrors };
}

// ---------- Elementos ----------
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'gold' | 'outline' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: React.ReactNode; full?: boolean };
export function Btn({ variant = 'primary', size = 'md', loading, icon, full, className, children, disabled, type = 'button', ...p }: BtnProps) {
  return (
    <button type={type} disabled={disabled || loading} {...p}
      className={cx('inline-flex items-center justify-center gap-2 rounded-xl font-medium transition active:scale-[0.98] disabled:opacity-55 disabled:active:scale-100',
        size === 'sm' && 'h-9 px-3 text-[13px]', size === 'md' && 'h-11 px-4 text-sm', size === 'lg' && 'h-12 px-5 text-[15px]', full && 'w-full',
        variant === 'primary' && 'bg-tree-800 text-white hover:bg-tree-700', variant === 'gold' && 'bg-gradient-to-b from-gold-300 to-gold-500 text-tree-950 hover:from-gold-200 hover:to-gold-400 shadow-sm',
        variant === 'outline' && 'border border-tree-800/25 bg-white text-tree-800 hover:bg-tree-50', variant === 'ghost' && 'text-tree-800 hover:bg-tree-800/8', variant === 'danger' && 'bg-red-700 text-white hover:bg-red-800', className)}>
      {loading ? <Loader2 size={16} className="animate-spin" /> : icon}{children}
    </button>
  );
}
export function Field({ label, error, hint, children, className }: { label?: string; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1.5 block text-[13px] font-medium text-ink/80">{label}</span>}
      {children}
      {error ? <span role="alert" className="mt-1 block text-xs text-red-700">{error}</span> : hint ? <span className="mt-1 block text-xs text-ink/55">{hint}</span> : null}
    </label>
  );
}
const inputCls = (err?: boolean) => cx('h-11 w-full rounded-xl border bg-white px-3.5 text-[15px] text-ink placeholder:text-ink/35 transition focus:outline-none focus:ring-2', err ? 'border-red-500 focus:ring-red-200' : 'border-black/12 focus:border-tree-600 focus:ring-tree-600/20');
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(({ invalid, className, ...p }, ref) => <input ref={ref} {...p} aria-invalid={invalid || undefined} className={cx(inputCls(invalid), className)} />);
export const Select = ({ invalid, className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) => <select {...p} className={cx(inputCls(invalid), 'pr-8', className)}>{children}</select>;
export const TextArea = ({ invalid, className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) => <textarea {...p} className={cx(inputCls(invalid), 'h-auto min-h-24 py-2.5', className)} />;
// Campo monetário: o usuário digita apenas números; o valor é mantido em centavos.
export function MoneyInput({ value, onChange, invalid, ...p }: { value: number; onChange: (cents: number) => void; invalid?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <Input {...p} invalid={invalid} inputMode="numeric" value={value ? brl(value) : ''} placeholder="R$ 0,00" onChange={(e) => onChange(Math.min(Number(e.target.value.replace(/\D/g, '') || 0), 99_999_999_999))} className="tabular" />;
}
export const maskCpf = (v: string) => v.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
export const maskCnpj = (v: string) => v.replace(/\D/g, '').slice(0, 14).replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
export const maskPhone = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 11); return d.length <= 2 ? d : d.length <= 6 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d.length <= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; };

export function Card({ children, className, title, action, pad = true }: { children: React.ReactNode; className?: string; title?: React.ReactNode; action?: React.ReactNode; pad?: boolean }) {
  return (
    <section className={cx('rounded-2xl bg-white shadow-card ring-1 ring-black/5', pad && 'p-5', className)}>
      {(title || action) && <div className={cx('mb-4 flex items-center justify-between gap-3', !pad && 'px-5 pt-5')}><h2 className="text-[15px] font-semibold text-ink">{title}</h2>{action}</div>}
      {children}
    </section>
  );
}
const TONES = { green: 'bg-tree-100 text-tree-800', gold: 'bg-gold-200 text-gold-700', red: 'bg-red-100 text-red-800', gray: 'bg-black/6 text-ink/70', blue: 'bg-sky-100 text-sky-800' };
export const Badge = ({ children, color = 'gray' }: { children: React.ReactNode; color?: keyof typeof TONES }) => <span className={cx('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold', TONES[color])}>{children}</span>;
export const StatusBadge = ({ s }: { s: string }) => <Badge color={tone(s)}>{STATUS_LABEL[s] || s}</Badge>;
// Identifica claramente a natureza da operação: LOCAL, SANDBOX ou integração real.
export function ModeBadge({ mode }: { mode?: string | null }) {
  if (!mode) return null;
  const m: any = { LOCAL: ['Operação local', 'green', 'Executada no razão interno da 33T Invest'], SANDBOX: ['Sandbox', 'blue', 'Simulada — nenhuma instituição real foi acionada'], LIVE: ['Integração não homologada', 'gold', 'Enviada ao provedor; integração ainda não homologada'] }[mode] || [mode, 'gray', ''];
  return <span title={m[2]}><Badge color={m[1]}>{m[0]}</Badge></span>;
}
export const Spinner = ({ label = 'Carregando…' }: { label?: string }) => <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink/55" role="status"><Loader2 size={18} className="animate-spin text-tree-600" />{label}</div>;
export const Empty = ({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-4 py-10 text-center"><div className="text-tree-600/50">{icon}</div><p className="text-sm font-medium text-ink/80">{title}</p>{children && <div className="max-w-sm text-[13px] text-ink/55">{children}</div>}</div>
);
export const ErrorBox = ({ error, retry }: { error: string; retry?: () => void }) => (
  <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200"><span>{error}</span>{retry && <Btn size="sm" variant="outline" onClick={retry}>Tentar de novo</Btn>}</div>
);
export const Notice = ({ children, kind = 'info' }: { children: React.ReactNode; kind?: 'info' | 'sandbox' | 'warn' }) => (
  <div className={cx('flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[13px] leading-snug ring-1', kind === 'info' && 'bg-tree-50 text-tree-800 ring-tree-200', kind === 'sandbox' && 'bg-sky-50 text-sky-900 ring-sky-200', kind === 'warn' && 'bg-gold-200/50 text-gold-700 ring-gold-300')}>
    {kind === 'warn' ? <AlertTriangle size={16} className="mt-0.5 shrink-0" /> : <Info size={16} className="mt-0.5 shrink-0" />}<div>{children}</div>
  </div>
);
// Carrega dados e trata estados de carregamento/erro de forma padronizada.
export function Loadable<T>({ q, children }: { q: { data: T | null; loading: boolean; error: string | null; reload: () => void }; children: (d: T) => React.ReactNode }) {
  if (q.error && !q.data) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Spinner />;
  return <>{children(q.data)}</>;
}

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean; footer?: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  // Portal no <body>: evita que ancestrais com transform/animação limitem o posicionamento fixo.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="no-print absolute inset-0 bg-tree-950/60 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cx('anim-pop relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <div className="no-print flex items-center justify-between gap-3 border-b border-black/6 px-5 py-4">
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          <button aria-label="Fechar" onClick={onClose} className="rounded-lg p-1.5 text-ink/60 hover:bg-black/5"><X size={18} /></button>
        </div>
        <div className="scroll-thin overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="no-print flex flex-wrap justify-end gap-2 border-t border-black/6 px-5 py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
// ---------- Diálogos de confirmação na própria página (substituem confirm/prompt nativos) ----------
type Ask = { kind: 'confirm' | 'prompt'; message: string; danger?: boolean; resolve: (v: any) => void };
const DialogCtx = createContext<{ confirm: (message: string, o?: { danger?: boolean }) => Promise<boolean>; prompt: (message: string) => Promise<string | null> }>(null as any);
export const useDialog = () => useContext(DialogCtx);
export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null); const [val, setVal] = useState('');
  const confirm = useCallback((message: string, o: { danger?: boolean } = {}) => new Promise<boolean>((resolve) => setAsk({ kind: 'confirm', message, ...o, resolve })), []);
  const prompt = useCallback((message: string) => new Promise<string | null>((resolve) => { setVal(''); setAsk({ kind: 'prompt', message, resolve }); }), []);
  const close = (v: any) => { ask?.resolve(v); setAsk(null); };
  return (
    <DialogCtx.Provider value={{ confirm, prompt }}>
      {children}
      <Modal open={!!ask} onClose={() => close(ask?.kind === 'confirm' ? false : null)} title={ask?.kind === 'prompt' ? 'Informe' : 'Confirmar'} footer={<><Btn variant="ghost" onClick={() => close(ask?.kind === 'confirm' ? false : null)}>Cancelar</Btn><Btn variant={ask?.danger ? 'danger' : 'primary'} disabled={ask?.kind === 'prompt' && !val.trim()} onClick={() => close(ask?.kind === 'confirm' ? true : val.trim())}>Confirmar</Btn></>}>
        <p className="text-sm text-ink/80">{ask?.message}</p>
        {ask?.kind === 'prompt' && <TextArea autoFocus className="mt-3" value={val} maxLength={300} onChange={(e) => setVal(e.target.value)} />}
      </Modal>
    </DialogCtx.Provider>
  );
}
export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: string; count?: number }[]; value: string; onChange: (t: any) => void }) {
  return (
    <div role="tablist" className="scroll-thin -mx-1 mb-4 flex gap-1 overflow-x-auto px-1 pb-1">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)} className={cx('whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-medium transition', value === t.id ? 'bg-tree-800 text-white shadow-sm' : 'bg-white text-ink/70 ring-1 ring-black/8 hover:bg-tree-50')}>
          {t.label}{t.count ? <span className={cx('ml-1.5 rounded-full px-1.5 text-[11px]', value === t.id ? 'bg-gold-400 text-tree-950' : 'bg-gold-200 text-gold-700')}>{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
export const PageHead = ({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[22px] font-semibold tracking-tight text-ink">{title}</h1>{sub && <p className="mt-0.5 text-sm text-ink/60">{sub}</p>}</div>{action}</div>
);
export const Stat = ({ label, value, sub, icon }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ReactNode }) => (
  <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-black/5"><div className="flex items-center justify-between text-[12px] font-medium uppercase tracking-wide text-ink/50"><span>{label}</span><span className="text-gold-600">{icon}</span></div><div className="tabular mt-1.5 text-xl font-semibold text-ink">{value}</div>{sub && <div className="mt-0.5 text-xs text-ink/55">{sub}</div>}</div>
);
export const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="flex items-start justify-between gap-4 border-b border-black/5 py-2 text-sm last:border-0"><span className="text-ink/55">{k}</span><span className="tabular text-right font-medium text-ink">{children}</span></div>;
// Tabela responsiva: rolagem horizontal contida em telas pequenas.
export function Table({ cols, rows, empty = 'Nenhum registro.', onRow }: { cols: { h: string; r: (row: any) => React.ReactNode; right?: boolean }[]; rows: any[]; empty?: string; onRow?: (row: any) => void }) {
  if (!rows.length) return <Empty title={empty} />;
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-[13px]">
        <thead><tr className="border-b border-black/8 text-[11px] uppercase tracking-wide text-ink/50">{cols.map((c) => <th key={c.h} className={cx('px-3 py-2.5 font-semibold', c.right && 'text-right')}>{c.h}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => (
          <tr key={row.id || i} onClick={onRow ? () => onRow(row) : undefined} className={cx('border-b border-black/5 last:border-0', onRow && 'cursor-pointer hover:bg-tree-50/70')}>
            {cols.map((c) => <td key={c.h} className={cx('px-3 py-2.5 align-middle', c.right && 'tabular text-right')}>{c.r(row)}</td>)}
          </tr>))}
        </tbody>
      </table>
    </div>
  );
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-3 py-2 text-left text-sm disabled:opacity-50">
      <span>{label}</span>
      <span className={cx('relative h-6 w-11 shrink-0 rounded-full transition', checked ? 'bg-tree-700' : 'bg-black/20')}><span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} /></span>
    </button>
  );
}

// ---------- Gráficos (SVG, sem dependências) ----------
export function BarPairs({ data, labels }: { data: { label: string; a: number; b: number }[]; labels: [string, string] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  const W = 320, H = 150, bw = 14, gap = W / data.length;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="w-full" role="img" aria-label={`Gráfico de ${labels[0]} e ${labels[1]} por mês`}>
        {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={W} y1={H - H * f} y2={H - H * f} stroke="#14211c" strokeOpacity="0.07" />)}
        {data.map((d, i) => { const x = gap * i + gap / 2; const ha = (d.a / max) * (H - 6), hb = (d.b / max) * (H - 6); return (
          <g key={d.label}>
            <rect x={x - bw - 1.500} y={H - ha} width={bw} height={ha} rx="3" fill="#125240"><title>{`${labels[0]} em ${d.label}: ${brl(d.a)}`}</title></rect>
            <rect x={x + 1.500} y={H - hb} width={bw} height={hb} rx="3" fill="#C9A24B"><title>{`${labels[1]} em ${d.label}: ${brl(d.b)}`}</title></rect>
            <text x={x} y={H + 15} textAnchor="middle" fontSize="10" fill="#14211c" fillOpacity="0.55">{d.label}</text>
          </g>); })}
      </svg>
      <figcaption className="mt-1 flex justify-center gap-4 text-[11px] text-ink/60"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-tree-700" />{labels[0]}</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-gold-500" />{labels[1]}</span></figcaption>
    </figure>
  );
}
const PALETTE = ['#125240', '#C9A24B', '#238A69', '#7D5F25', '#6FB79A', '#EBD79B', '#0B3D2E', '#A9833A', '#9CC9B6'];
export function Donut({ data, center }: { data: { label: string; value: number }[]; center?: React.ReactNode }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1; const r = 42, C = 2 * Math.PI * r; let acc = 0;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label="Alocação da carteira">
          {data.map((d, i) => { const len = (d.value / total) * C; const el = <circle key={d.label} cx="50" cy="50" r={r} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="13" strokeDasharray={`${Math.max(0, len - 1.200)} ${C}`} strokeDashoffset={-acc}><title>{`${d.label}: ${brl(d.value)}`}</title></circle>; acc += len; return el; })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{center}</div>
      </div>
      <ul className="min-w-40 flex-1 space-y-1.5 text-[13px]">{data.map((d, i) => <li key={d.label} className="flex items-center justify-between gap-3"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />{d.label}</span><span className="tabular text-ink/65">{((d.value / total) * 100).toFixed(1).replace('.', ',')}%</span></li>)}</ul>
    </div>
  );
}
export function AreaLine({ series, labels }: { series: { x: number; a: number; b: number }[]; labels: [string, string] }) {
  if (series.length < 2) return null;
  const W = 320, H = 130, max = Math.max(...series.map((s) => Math.max(s.a, s.b))), min = Math.min(...series.map((s) => Math.min(s.a, s.b))) * 0.98;
  const px = (i: number) => (i / (series.length - 1)) * W, py = (v: number) => H - ((v - min) / (max - min || 1)) * (H - 10) - 2;
  const path = (k: 'a' | 'b') => series.map((s, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(s[k]).toFixed(1)}`).join(' ');
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Evolução: ${labels[0]} e ${labels[1]}`}>
        <path d={`${path('a')} L${W},${H} L0,${H} Z`} fill="#125240" fillOpacity="0.10" />
        <path d={path('b')} fill="none" stroke="#C9A24B" strokeWidth="2" strokeDasharray="4 4" />
        <path d={path('a')} fill="none" stroke="#125240" strokeWidth="2.200" />
      </svg>
      <figcaption className="mt-1 flex justify-center gap-4 text-[11px] text-ink/60"><span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-tree-700" />{labels[0]}</span><span className="flex items-center gap-1.5"><i className="h-0.5 w-4 border-t-2 border-dashed border-gold-500" />{labels[1]}</span></figcaption>
    </figure>
  );
}
