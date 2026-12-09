import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarClock, Check, ChevronDown, ChevronRight, Clock, CreditCard, Droplets, FileText, Fingerprint, HandCoins, HelpCircle, Image as ImageIcon, KeyRound, Landmark, Lightbulb, Mail, Megaphone, MessageSquareWarning, Moon, Plus, Receipt, Repeat, Search, ShieldCheck, ShoppingBag, SlidersHorizontal, Smartphone, Sparkles, Store, Trash2, Upload, User, Users, Wifi, X, XCircle } from 'lucide-react';
import { get, post } from '../api/client';
import { useAuth } from '../auth';
import { brl, fmtDate, todayIso, TX_LABEL } from '../lib';
import { detectPixKey } from '@shared/validators';
import { Badge, Btn, Card, cx, Field, Input, Loadable, Modal, MoneyInput, Notice, Row, Select, useLoad, useToast } from '../ui';
import { QrScanFullScreen } from './QrScanner';
import { BankAvatar } from './BankPicker';
import { BANK_LIST, BANK_BY_CODE, type Bank } from '../data/banks';

type Prefill = { biller?: string; key?: string; amount?: number };

// ===================== Persistência local (sandbox, por usuário) =====================
const uid = () => (crypto as any)?.randomUUID?.() || String(Math.random()).slice(2);
function useLocalState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [val, setVal] = useState<T>(() => { try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : initial; } catch { return initial; } });
  const set = (v: T) => { setVal(v); try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* armazenamento indisponível */ } };
  return [val, set];
}

// ===================== Meus Pix Automáticos =====================
type Freq = 'MONTHLY' | 'WEEKLY';
type AutoPix = { id: string; biller: string; key: string; category: string; amount: number; freq: Freq; nextDate: string; createdAt: string };

const FREQ_LABEL: Record<Freq, string> = { MONTHLY: 'Mensal', WEEKLY: 'Semanal' };
const CATEGORIES: { id: string; label: string; icon: any }[] = [
  { id: 'luz', label: 'Luz', icon: Lightbulb },
  { id: 'agua', label: 'Água', icon: Droplets },
  { id: 'internet', label: 'Internet', icon: Wifi },
  { id: 'assinatura', label: 'Assinaturas', icon: ShoppingBag },
  { id: 'outros', label: 'Outros', icon: FileText },
];
const catOf = (id: string) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
// Próxima data a partir de hoje conforme a periodicidade.
const nextFrom = (start: string, freq: Freq) => {
  const base = new Date((start || todayIso()) + 'T12:00:00');
  if (base.getTime() <= Date.now()) { if (freq === 'WEEKLY') base.setDate(base.getDate() + 7); else base.setMonth(base.getMonth() + 1); }
  return base.toISOString().slice(0, 10);
};

export function PixAutomaticos() {
  const { user } = useAuth();
  const [items, setItems] = useLocalState<AutoPix[]>(`tree.pixauto.${user?.id || 'anon'}`, []);
  const [open, setOpen] = useState(false);
  const [scan, setScan] = useState(false);
  const [info, setInfo] = useState(false);
  const [limitPromo, setLimitPromo] = useState(false);
  const [limits, setLimits] = useState(false);
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const toast = useToast();
  const remove = (id: string) => { setItems(items.filter((x) => x.id !== id)); toast('ok', 'Pix Automático removido.'); };
  const add = (a: AutoPix) => { setItems([...items, a]); toast('ok', 'Pix Automático cadastrado.'); };

  // QR lido (ou código colado): consulta os dados do Pix e abre o cadastro preenchido.
  const onScan = async (code: string) => {
    setScan(false);
    try {
      const r = await post('/pix/lookup', detectPixKey(code) ? { key: code } : { brCode: code.trim() });
      setPrefill({ biller: r.name || '', key: r.key || (detectPixKey(code) ? code : ''), amount: r.amount || 0 });
    } catch {
      setPrefill({ key: detectPixKey(code) ? code : '', amount: 0 });
      toast('info', 'Não foi possível ler todos os dados. Complete o cadastro abaixo.');
    }
    setOpen(true);
  };

  return (
    <Card>
      <h2 className="text-[17px] font-semibold text-ink">Meus Pix Automáticos</h2>

      {items.length === 0 ? (
        // Vitrine (novidade) — igual ao destaque do app.
        <div className="relative mt-4 overflow-hidden rounded-2xl bg-tree-50 p-5 ring-1 ring-tree-100">
          <span className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-xl bg-white text-tree-700 ring-1 ring-black/5"><Repeat size={20} /></span>
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-gold-600"><Sparkles size={14} />Novidade</p>
          <p className="mt-2 max-w-[22rem] text-[22px] font-semibold leading-tight tracking-tight text-ink">Pague contas de luz, água, internet e assinaturas no automático com Pix</p>
          <Btn className="mt-5 rounded-full" onClick={() => setScan(true)} icon={<Plus size={16} />}>Cadastrar Pix Automático</Btn>
        </div>
      ) : (
        <>
          <ul className="mt-4 space-y-2">
            {items.map((a) => { const c = catOf(a.category); const Icon = c.icon; return (
              <li key={a.id} className="flex items-center gap-3 rounded-xl bg-tree-50 p-3 ring-1 ring-tree-100">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-tree-700 ring-1 ring-black/5"><Icon size={20} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{a.biller}</span>
                  <span className="block truncate text-[12px] text-ink/55">{FREQ_LABEL[a.freq]} · {a.amount > 0 ? brl(a.amount) : 'valor variável'} · próx. {fmtDate(a.nextDate)}</span>
                </span>
                <button type="button" aria-label="Remover Pix Automático" onClick={() => remove(a.id)} className="shrink-0 rounded-lg p-1.5 text-ink/45 transition hover:bg-black/5 hover:text-red-700"><Trash2 size={16} /></button>
              </li>
            ); })}
          </ul>
          <button type="button" onClick={() => setScan(true)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-tree-300 py-2.5 text-[13px] font-medium text-tree-700 transition hover:bg-tree-50"><Plus size={16} />Cadastrar Pix Automático</button>
        </>
      )}

      <button type="button" onClick={() => setInfo(true)} className="mt-3 w-full rounded-full py-3 text-center text-[14px] font-semibold text-tree-800 transition hover:bg-tree-50">Saiba mais sobre o Pix Automático</button>

      <InfoAutoSheet open={info} onClose={() => setInfo(false)} onConfirm={() => { setInfo(false); setLimitPromo(true); }} count={items.length} />
      <LimitPromoSheet open={limitPromo} onClose={() => setLimitPromo(false)} onGo={() => { setLimitPromo(false); setLimits(true); }} />
      <MeusLimitesSheet open={limits} onClose={() => setLimits(false)} />
      <QrScanFullScreen open={scan} onClose={() => setScan(false)} onResult={onScan} />
      <AddAutoModal open={open} onClose={() => { setOpen(false); setPrefill(null); }} onAdd={add} prefill={prefill} />
    </Card>
  );
}

// Ilustração do hero (composição original em SVG, no clima da arte oficial).
const InfoHero = () => (
  <svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
    <defs>
      <linearGradient id="pixauto-hero" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#bd9142" /><stop offset="0.55" stopColor="#5f7a4a" /><stop offset="1" stopColor="#14533c" /></linearGradient>
    </defs>
    <rect width="400" height="220" fill="url(#pixauto-hero)" />
    <circle cx="64" cy="36" r="80" fill="#ffffff" opacity="0.06" />
    <circle cx="340" cy="196" r="96" fill="#000000" opacity="0.08" />
    {/* Conta/boleto com QR */}
    <g transform="rotate(-9 300 120)">
      <rect x="252" y="64" width="92" height="124" rx="7" fill="#ffffff" opacity="0.94" />
      <rect x="265" y="80" width="52" height="7" rx="3.5" fill="#cbd5c0" />
      <rect x="265" y="95" width="66" height="5" rx="2.5" fill="#e3e8df" />
      <rect x="265" y="107" width="42" height="5" rx="2.5" fill="#e3e8df" />
      <rect x="298" y="146" width="34" height="34" rx="3" fill="#14533c" />
    </g>
    {/* Celular */}
    <g transform="rotate(-9 150 160)">
      <rect x="118" y="118" width="72" height="128" rx="13" fill="#0f7a4d" />
      <rect x="126" y="130" width="56" height="104" rx="7" fill="#0a5737" />
      <circle cx="154" cy="182" r="15" fill="#3fa877" opacity="0.6" />
    </g>
  </svg>
);

// Página explicativa do Pix Automático (tela cheia).
function InfoAutoSheet({ open, onClose, onConfirm, count }: { open: boolean; onClose: () => void; onConfirm: () => void; count: number }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const benefits = [
    'Suas contas sempre pagas no dia do vencimento, independentemente do dia da semana, sem atrasos.',
    'Você autoriza uma única vez e pode cancelar quando quiser.',
    'Não tem custo para colocar suas contas em Pix Automático, é gratuito.',
    'Você pode definir um valor máximo para os pagamentos das contas.',
    'Caso não haja saldo, você será avisado e uma nova tentativa de pagamento será feita no mesmo dia.',
  ];
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Sobre o Pix Automático">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col">
        {/* Fechar */}
        <div className="flex justify-end px-5 pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
        </div>

        <div className="scroll-thin flex-1 overflow-y-auto px-5 pb-4">
          {/* Hero com selo */}
          <div className="relative mt-2 h-56 overflow-hidden rounded-3xl">
            <InfoHero />
            <div className="absolute right-3 top-6 flex max-w-[62%] items-center gap-2.5 rounded-2xl bg-white/15 px-3 py-2.5 ring-1 ring-white/25 backdrop-blur-md">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-tree-500 text-white"><Receipt size={18} /></span>
              <span className="text-[13px] font-medium leading-tight text-white">{count || 3} contas pagas com o Pix Automático</span>
            </div>
          </div>

          <h1 className="mt-6 text-[26px] font-semibold leading-tight tracking-tight text-ink">Se você paga contas com Pix, agora vai poder fazer isso de forma automática</h1>
          <p className="mt-3 text-[16px] leading-snug text-ink/50">Confira as vantagens de pagar suas contas de luz, água, assinaturas, internet e outras com Pix Automático:</p>

          <ul className="mt-6 space-y-6">
            {benefits.map((b) => (
              <li key={b} className="flex items-start gap-5"><Check size={22} className="mt-0.5 shrink-0 text-ink" strokeWidth={2.25} /><span className="text-[15px] leading-snug text-ink/80">{b}</span></li>
            ))}
          </ul>
        </div>

        <div className="px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-2">
          <Btn full size="lg" variant="primary" className="rounded-full bg-tree-950 hover:bg-tree-900" onClick={onConfirm}>Ok, entendi</Btn>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Folha inferior que convida a ajustar o limite do Pix (após "Ok, entendi").
function LimitPromoSheet({ open, onClose, onGo }: { open: boolean; onClose: () => void; onGo: () => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-tree-950/50" role="dialog" aria-modal="true" aria-label="Aumente seu limite Pix" onClick={onClose}>
      <div className="anim-pop mx-auto w-full max-w-xl rounded-t-3xl bg-white px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-3" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto h-1.5 w-12 rounded-full bg-black/15" />
        <div className="mt-2 flex justify-end">
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
        </div>
        <h2 className="mt-1 text-[26px] font-semibold tracking-tight text-ink">Aumente seu limite Pix</h2>
        <p className="mt-3 text-[16px] leading-snug text-ink/55">Ajuste seu limite diário de Pix com antecedência. Por segurança, a confirmação do novo limite pode levar até 24 horas.</p>
        <div className="mt-7 space-y-2">
          <Btn full size="lg" variant="primary" className="rounded-full bg-tree-950 hover:bg-tree-900" onClick={onGo}>Ir para Meus Limites<ArrowRight size={18} className="ml-1" /></Btn>
          <button type="button" onClick={onClose} className="w-full rounded-full py-3 text-center text-[15px] font-semibold text-tree-800 transition hover:bg-black/5">Agora não</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function AddAutoModal({ open, onClose, onAdd, prefill }: { open: boolean; onClose: () => void; onAdd: (a: AutoPix) => void; prefill?: Prefill | null }) {
  const [biller, setBiller] = useState(''); const [key, setKey] = useState(''); const [category, setCategory] = useState('luz');
  const [freq, setFreq] = useState<Freq>('MONTHLY'); const [variable, setVariable] = useState(false); const [amount, setAmount] = useState(0); const [start, setStart] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const reset = () => { setBiller(''); setKey(''); setCategory('luz'); setFreq('MONTHLY'); setVariable(false); setAmount(0); setStart(''); setErr({}); };
  // Semeia os campos com os dados lidos no QR/código ao abrir.
  useEffect(() => {
    if (!open) return;
    setErr({}); setCategory('luz'); setFreq('MONTHLY'); setStart('');
    setBiller(prefill?.biller || ''); setKey(prefill?.key || ''); setAmount(prefill?.amount || 0); setVariable(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const close = () => { reset(); onClose(); };
  const submit = () => {
    const e: Record<string, string> = {};
    if (biller.trim().length < 2) e.biller = 'Informe o nome do recebedor.';
    if (!detectPixKey(key)) e.key = 'Chave inválida. Use CPF, CNPJ, e-mail, celular ou chave aleatória.';
    if (!variable && amount <= 0) e.amount = 'Informe o valor ou marque “valor variável”.';
    setErr(e); if (Object.keys(e).length) return;
    onAdd({ id: uid(), biller: biller.trim(), key: key.trim(), category, freq, amount: variable ? 0 : amount, nextDate: nextFrom(start, freq), createdAt: new Date().toISOString() });
    close();
  };
  return (
    <Modal open={open} onClose={close} title="Cadastrar Pix Automático" footer={<><Btn variant="ghost" onClick={close}>Cancelar</Btn><Btn variant="gold" onClick={submit}>Cadastrar</Btn></>}>
      <div className="space-y-3">
        <Field label="Recebedor" error={err.biller}><Input value={biller} onChange={(e) => setBiller(e.target.value)} invalid={!!err.biller} placeholder="Ex.: Companhia de Energia" /></Field>
        <Field label="Chave Pix do recebedor" error={err.key}><Input value={key} onChange={(e) => setKey(e.target.value)} invalid={!!err.key} placeholder="CPF, CNPJ, e-mail, celular ou chave aleatória" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Categoria"><Select value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>
          <Field label="Periodicidade"><Select value={freq} onChange={(e) => setFreq(e.target.value as Freq)}><option value="MONTHLY">Mensal</option><option value="WEEKLY">Semanal</option></Select></Field>
        </div>
        <Field label="Valor" error={err.amount}>
          <MoneyInput value={amount} onChange={setAmount} invalid={!!err.amount} disabled={variable} />
          <label className="mt-2 flex items-center gap-2 text-[13px] text-ink/70"><input type="checkbox" checked={variable} onChange={(e) => setVariable(e.target.checked)} className="h-4 w-4 accent-tree-700" />Valor variável (confirmar a cada cobrança)</label>
        </Field>
        <Field label="Primeira cobrança (opcional)" hint="Em branco começa na próxima competência."><Input type="date" min={todayIso()} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Notice kind="sandbox">Em <b>sandbox</b>, o Pix Automático fica registrado neste dispositivo. Nenhuma cobrança real é autorizada.</Notice>
      </div>
    </Modal>
  );
}

// ===================== Outras ações (limites + contestação) =====================
export function PixExtraActions() {
  const [limits, setLimits] = useState(false);
  const [dispute, setDispute] = useState(false);
  const [withdraw, setWithdraw] = useState(false);
  const rows: { icon: any; label: string; onClick: () => void }[] = [
    { icon: HandCoins, label: 'Pix Saque e Pix Troco', onClick: () => setWithdraw(true) },
    { icon: SlidersHorizontal, label: 'Meus limites Pix', onClick: () => setLimits(true) },
    { icon: MessageSquareWarning, label: 'Contestar Pix', onClick: () => setDispute(true) },
  ];
  return (
    <Card>
      <h2 className="text-[17px] font-semibold text-ink">Outras ações</h2>
      <ul className="mt-4 space-y-2">
        {rows.map((r) => { const Icon = r.icon; return (
          <li key={r.label}>
            <button type="button" onClick={r.onClick} className="flex w-full items-center gap-3 rounded-2xl bg-tree-50 px-4 py-4 text-left ring-1 ring-tree-100 transition hover:bg-tree-100">
              <span className="min-w-0 flex-1 text-[15px] font-medium text-ink">{r.label}</span>
              <Icon size={22} className="shrink-0 text-ink/70" />
              <ChevronRight size={18} className="shrink-0 text-ink/35" />
            </button>
          </li>
        ); })}
      </ul>
      <MeusLimitesSheet open={limits} onClose={() => setLimits(false)} />
      <DisputeHubSheet open={dispute} onClose={() => setDispute(false)} />
      <PixWithdrawModal open={withdraw} onClose={() => setWithdraw(false)} />
    </Card>
  );
}

// Pix Saque / Pix Troco: retirar dinheiro em espécie com um agente ou estabelecimento.
function PixWithdrawModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const accounts = useLoad<any[]>(() => (open ? get('/accounts') : Promise.resolve([])), [open]);
  const toast = useToast();
  const [kind, setKind] = useState<'SAQUE' | 'TROCO'>('SAQUE');
  const [acc, setAcc] = useState(''); const [amount, setAmount] = useState(0); const [done, setDone] = useState<any>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setKind('SAQUE'); setAmount(0); setDone(null); setBusy(false); } }, [open]);
  useEffect(() => { const list = accounts.data || []; if (list.length && !list.some((a) => a.id === acc)) setAcc(list[0].id); }, [accounts.data, acc]);
  if (!open) return null;
  const go = async () => {
    if (!acc) { toast('err', 'Selecione a conta.'); return; }
    if (amount <= 0) { toast('err', 'Informe o valor.'); return; }
    setBusy(true);
    try { const r = await post('/pix/withdraw', { accountId: acc, amount, kind }); setDone(r); toast('ok', `${r.kind} autorizado.`); }
    catch (e: any) { toast('err', e?.message || 'Não foi possível concluir.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Pix Saque e Pix Troco" footer={done ? <Btn onClick={onClose}>Fechar</Btn> : <><Btn variant="ghost" onClick={onClose}>Cancelar</Btn><Btn variant="gold" loading={busy} onClick={go}>Gerar código</Btn></>}>
      {done ? (
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-tree-100 text-tree-700"><HandCoins size={26} /></div>
          <p className="tabular text-3xl font-semibold">{brl(done.amount)}</p>
          <p className="mt-1 text-sm text-ink/60">{done.kind}</p>
          <div className="mt-3 rounded-xl bg-tree-50 p-3 ring-1 ring-tree-100"><p className="text-[11px] uppercase tracking-wide text-ink/50">Código para o agente</p><p className="tabular mt-0.5 text-lg font-semibold tracking-wider text-ink">{done.code}</p></div>
          <p className="mt-2 text-[12px] text-ink/55">Apresente este código ao agente/estabelecimento para retirar o valor em espécie.</p>
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-tree-50 p-1">{(['SAQUE', 'TROCO'] as const).map((k) => <button key={k} type="button" onClick={() => setKind(k)} className={cx('rounded-lg py-2 text-[13px] font-medium transition', kind === k ? 'bg-white text-tree-800 shadow-sm' : 'text-ink/60')}>{k === 'SAQUE' ? 'Pix Saque' : 'Pix Troco'}</button>)}</div>
          <Field label="Conta"><Select value={acc} onChange={(e) => setAcc(e.target.value)}>{(accounts.data || []).map((a) => <option key={a.id} value={a.id}>{a.type} · {a.number}</option>)}</Select></Field>
          <Field label="Valor em espécie"><MoneyInput value={amount} onChange={setAmount} /></Field>
          <Notice kind="sandbox">O valor é debitado da conta e você recebe um código para retirar em dinheiro com um agente. Em sandbox.</Notice>
        </div>
      )}
    </Modal>
  );
}

// ===================== Página "Meus Limites" =====================
type Lim = { day?: number; night?: number; total?: number };
type LimitCat = { id: string; label: string; icon: any; kind: 'dayNight' | 'total'; def: Lim };
const LIMIT_CATS: LimitCat[] = [
  { id: 'pessoas', label: 'Para pessoas', icon: Users, kind: 'dayNight', def: { day: 900_000, night: 500_000 } },
  { id: 'empresas', label: 'Para empresas', icon: Store, kind: 'total', def: { total: 900_000 } },
  { id: 'auto', label: 'Pix Automático', icon: Repeat, kind: 'total', def: { total: 900_000 } },
  { id: 'agendado', label: 'Pix Agendado', icon: CalendarClock, kind: 'total', def: { total: 900_000 } },
  { id: 'saque', label: 'Pix Saque e Pix Troco', icon: HandCoins, kind: 'dayNight', def: { day: 300_000, night: 100_000 } },
];
type TrustedMethod = 'pix' | 'bank';
type Trusted = { id: string; name: string; method?: TrustedMethod; keyType?: string; pixKey?: string; document?: string; bank?: string; agency?: string; account?: string; maxValue?: number; pending?: boolean };
const DEFAULT_TRUSTED_MAX = 3_000_000; // R$ 30.000,00 (em centavos)

function MeusLimitesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const [limits, setLimits] = useLocalState<Record<string, Lim>>(`tree.pixlimits2.${user?.id || 'anon'}`, {});
  const [trusted, setTrusted] = useLocalState<Trusted[]>(`tree.pixtrusted.${user?.id || 'anon'}`, []);
  const [edit, setEdit] = useState<LimitCat | null>(null);
  const [contatos, setContatos] = useState(false);
  const [contatosNew, setContatosNew] = useState(false);
  const [horarios, setHorarios] = useState(false);
  const [help, setHelp] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;

  const eff = (c: LimitCat): Lim => ({ ...c.def, ...(limits[c.id] || {}) });
  const saveLimit = (id: string, v: Lim) => { setLimits({ ...limits, [id]: v }); toast('ok', 'Limite atualizado.'); setEdit(null); };
  const addTrusted = (t: Omit<Trusted, 'id'>) => { setTrusted([...trusted, { ...t, id: uid() }]); toast('ok', t.pending ? 'O contato será liberado em 24 horas.' : 'Contato autorizado cadastrado.'); };
  const updateTrusted = (t: Trusted) => { setTrusted(trusted.map((x) => (x.id === t.id ? t : x))); toast('ok', 'Contato atualizado.'); };
  const removeTrusted = (id: string) => { setTrusted(trusted.filter((t) => t.id !== id)); toast('ok', 'Contato removido.'); };

  return createPortal(
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#f2f3f0]" role="dialog" aria-modal="true" aria-label="Meus Limites">
      <div className="mx-auto w-full max-w-xl pb-[max(env(safe-area-inset-bottom),2rem)]">
        {/* Topo */}
        <div className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
          <button type="button" aria-label="Ajuda" onClick={() => setHelp(true)} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><HelpCircle size={20} /></button>
        </div>

        {/* Cabeçalho */}
        <div className="px-5 pt-3">
          <h1 className="text-[26px] font-semibold tracking-tight text-ink">Meus Limites</h1>
          <p className="mt-1.5 text-[16px] leading-snug text-ink/50">Defina limites máximos para seus pagamentos do dia a dia.</p>
        </div>

        {/* Seção Pix */}
        <section className="mt-4 bg-white px-5 py-5">
          <h2 className="text-[17px] font-semibold text-ink">Pix</h2>
          <p className="mt-1 text-[13px] text-ink/50">Limites de Pix e pagamentos entre contas 33T Invest.</p>
          <ul className="mt-4 space-y-2.5">
            {LIMIT_CATS.map((c) => { const e = eff(c); const Icon = c.icon; return (
              <li key={c.id}>
                <button type="button" onClick={() => setEdit(c)} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-4 py-3.5 text-left transition hover:bg-black/[0.07]">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/[0.06] text-ink/70"><Icon size={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-medium text-ink">{c.label}</span>
                    {c.kind === 'dayNight'
                      ? <span className="block text-[13px] leading-tight text-ink/50">Dia: {brl(e.day)}<br />Noite: {brl(e.night)}</span>
                      : <span className="block text-[13px] text-ink/50">Limite total: {brl(e.total)}</span>}
                  </span>
                  <ChevronRight size={20} className="shrink-0 text-ink/40" />
                </button>
              </li>
            ); })}
          </ul>
        </section>

        {/* Contatos de confiança */}
        <section className="mt-3 bg-white px-5 py-6">
          <h2 className="text-[17px] font-semibold text-ink">Contatos de confiança</h2>
          <p className="mt-1.5 text-[14px] leading-snug text-ink/50">Faça transferências acima do limite padrão para contas cadastradas.</p>
          <Btn full size="lg" variant="primary" className="mt-5 rounded-full bg-tree-950 hover:bg-tree-900" onClick={() => { setContatosNew(true); setContatos(true); }}>Cadastrar contato de confiança</Btn>
          <button type="button" onClick={() => { setContatosNew(false); setContatos(true); }} className="mt-2 w-full rounded-full py-3 text-center text-[15px] font-semibold text-ink transition hover:bg-black/5">Ver todos os contatos{trusted.length ? ` (${trusted.length})` : ''}</button>
        </section>

        {/* Outras ações */}
        <section className="mt-3 bg-white px-5 py-6">
          <h2 className="text-[17px] font-semibold text-ink">Outras ações</h2>
          <button type="button" onClick={() => setHorarios(true)} className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-4 py-4 text-left transition hover:bg-black/[0.07]">
            <span className="min-w-0 flex-1 text-[15px] font-medium text-ink">Gestão de horários</span>
            <Moon size={20} className="shrink-0 text-ink/70" />
          </button>
        </section>
      </div>

      {edit && <LimitEditorModal cat={edit} current={eff(edit)} onClose={() => setEdit(null)} onSave={(v) => saveLimit(edit.id, v)} />}
      <ContatosAutorizadosSheet open={contatos} startNew={contatosNew} onClose={() => setContatos(false)} list={trusted} onAdd={addTrusted} onUpdate={updateTrusted} onRemove={removeTrusted} />
      <HorariosModal open={horarios} onClose={() => setHorarios(false)} />
      <Modal open={help} onClose={() => setHelp(false)} title="Sobre os limites" footer={<Btn onClick={() => setHelp(false)}>Entendi</Btn>}>
        <div className="space-y-3 text-[14px] leading-snug text-ink/70">
          <p>Os limites protegem sua conta definindo o valor máximo que pode ser movimentado por Pix em cada situação.</p>
          <p>O período <b>noturno</b> vai das 20h às 6h e costuma ter um limite menor por segurança. Aumentos podem passar por análise de até 24 horas.</p>
          <p>Com <b>contatos de confiança</b>, você transfere valores acima do limite padrão para pessoas e contas que já conhece.</p>
        </div>
      </Modal>
    </div>,
    document.body,
  );
}

function LimitEditorModal({ cat, current, onClose, onSave }: { cat: LimitCat; current: Lim; onClose: () => void; onSave: (v: Lim) => void }) {
  const [day, setDay] = useState(current.day || 0); const [night, setNight] = useState(current.night || 0); const [total, setTotal] = useState(current.total || 0);
  return (
    <Modal open onClose={onClose} title={cat.label} footer={<><Btn variant="ghost" onClick={onClose}>Cancelar</Btn><Btn variant="gold" onClick={() => onSave(cat.kind === 'dayNight' ? { day, night } : { total })}>Salvar limite</Btn></>}>
      <div className="space-y-3">
        {cat.kind === 'dayNight' ? <>
          <Field label="Limite diurno (6h–20h)"><MoneyInput value={day} onChange={setDay} /></Field>
          <Field label="Limite noturno (20h–6h)"><MoneyInput value={night} onChange={setNight} /></Field>
        </> : (
          <Field label="Limite total"><MoneyInput value={total} onChange={setTotal} /></Field>
        )}
        <Notice>Aumentar um limite pode passar por período de análise de segurança (até 24h). Em sandbox, é aplicado na hora.</Notice>
      </div>
    </Modal>
  );
}

// Página "Contatos autorizados" (lista + cadastro/edição).
function ContatosAutorizadosSheet({ open, startNew, onClose, list, onAdd, onUpdate, onRemove }: { open: boolean; startNew?: boolean; onClose: () => void; list: Trusted[]; onAdd: (t: Omit<Trusted, 'id'>) => void; onUpdate: (t: Trusted) => void; onRemove: (id: string) => void }) {
  const [choose, setChoose] = useState(false);
  const [selKey, setSelKey] = useState(false);
  const [bankData, setBankData] = useState(false);
  const [confirm, setConfirm] = useState<{ name: string; keyType: string; pixKey: string } | null>(null);
  const [auth, setAuth] = useState(false);
  const [editSheet, setEditSheet] = useState<Trusted | null>(null);
  const [limitEdit, setLimitEdit] = useState<Trusted | null>(null);
  const [help, setHelp] = useState(false);
  // Ao abrir pelo botão "Cadastrar contato de confiança", já abre a escolha do novo contato.
  useEffect(() => { if (open && startNew) setChoose(true); }, [open, startNew]);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const openNew = () => setChoose(true);
  const pickMethod = (m: TrustedMethod) => {
    setConfirm(null); setChoose(false);
    if (m === 'pix') setSelKey(true); else setBankData(true);
  };
  // Cadastro bancário concluído (após biometria) → registra o contato. O fechamento
  // da tela acontece no "Ok, entendi" do diálogo de sucesso.
  const saveBank = (d: { name: string; bank: string; agency: string; account: string }) => {
    onAdd({ name: d.name, method: 'bank', bank: d.bank, agency: d.agency, account: d.account, maxValue: DEFAULT_TRUSTED_MAX, pending: true });
  };
  // "Avançar" na tela de chave → resolve o titular e abre a confirmação.
  const continueKey = async (pixKey: string, name?: string) => {
    setSelKey(false);
    let resolvedName = name; let keyType = (detectPixKey(pixKey) || 'EVP') as string;
    try { const r = await post('/pix/lookup', { key: pixKey }); resolvedName = resolvedName || r.name; keyType = r.keyType || keyType; } catch { /* mantém o que já temos */ }
    setConfirm({ name: resolvedName || 'Titular da chave', keyType, pixKey });
  };
  // "Confirmar" no sheet → pede autenticação biométrica.
  const confirmProceed = () => { if (confirm) setAuth(true); };
  // Biometria validada → cadastra o contato de confiança.
  const authConfirm = () => {
    if (!confirm) return;
    const isDoc = confirm.keyType === 'CPF' || confirm.keyType === 'CNPJ';
    const rawKey = isDoc ? confirm.pixKey.replace(/\D/g, '') : confirm.pixKey;
    onAdd({ name: confirm.name, method: 'pix', keyType: confirm.keyType, pixKey: rawKey, maxValue: DEFAULT_TRUSTED_MAX, pending: true });
    setAuth(false); setConfirm(null);
  };
  // "Editar" → abre o sheet com as ações (alterar limite / remover).
  const openEdit = (t: Trusted) => setEditSheet(t);
  const changeLimit = () => { setLimitEdit(editSheet); setEditSheet(null); };
  const removeFromSheet = () => { if (editSheet) onRemove(editSheet.id); setEditSheet(null); };
  const saveLimit = (max: number) => { if (limitEdit) onUpdate({ ...limitEdit, maxValue: max }); setLimitEdit(null); };

  return createPortal(
    <div className="fixed inset-0 z-[55] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Contatos autorizados">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col">
        {/* Topo */}
        <div className="flex items-center gap-3 px-5 pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="-ml-1.5 flex h-10 w-10 items-center justify-center rounded-full text-ink/80 transition hover:bg-black/5"><ArrowLeft size={22} /></button>
          <h1 className="flex-1 text-[20px] font-semibold tracking-tight text-ink">Contatos autorizados</h1>
          <button type="button" aria-label="Ajuda" onClick={() => setHelp(true)} className="flex h-10 w-10 items-center justify-center rounded-full text-ink/80 transition hover:bg-black/5"><HelpCircle size={21} /></button>
        </div>

        <div className="scroll-thin flex-1 overflow-y-auto px-5 pb-4 pt-3">
          <p className="text-[16px] leading-snug text-ink/70">Cadastre contatos para autorizar e defina limites com mais segurança.</p>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[15px] text-ink/80">
            <span>Transações:</span>
            <span className="rounded-md bg-sky-100 px-2.5 py-1 text-[13px] font-semibold text-sky-800">Pix</span>
            <span className="rounded-md bg-tree-100 px-2.5 py-1 text-[13px] font-semibold text-tree-800">Entre contas 33T Invest</span>
          </div>

          {list.length ? (
            <ul className="mt-6">
              {list.map((t) => (
                <li key={t.id} className="border-b border-black/8 py-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] font-bold text-ink">{t.name}</p>
                      {t.method === 'pix' ? (
                        <>
                          {(t.keyType === 'CPF' || t.keyType === 'CNPJ') && <p className="text-[15px] leading-relaxed text-ink/80">{maskPixKey(t.keyType, t.pixKey || '')}</p>}
                          {t.pixKey && <p className="text-[15px] leading-relaxed text-ink/80">Chave {KEY_TYPE_LABEL[t.keyType || ''] || 'Pix'}: {t.pixKey}</p>}
                        </>
                      ) : (
                        <>
                          {t.document && <p className="text-[15px] leading-relaxed text-ink/80">{t.document}</p>}
                          {t.bank && <p className="text-[15px] leading-relaxed text-ink/80">{t.bank}</p>}
                          {(t.agency || t.account) && <p className="text-[15px] leading-relaxed text-ink/80">Ag: {t.agency || '—'} | CC: {t.account || '—'}</p>}
                        </>
                      )}
                      {!!t.maxValue && <p className="mt-1 text-[15px] font-bold text-ink">Valor máximo: {brl(t.maxValue)}</p>}
                      {t.pending && <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-3 py-1.5 text-[14px] font-medium text-amber-800"><AlertTriangle size={15} />Cadastro em andamento</p>}
                    </div>
                    <button type="button" onClick={() => openEdit(t)} className="shrink-0 rounded-lg bg-tree-100 px-4 py-2 text-[14px] font-semibold text-tree-700 transition hover:bg-tree-200">Editar</button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-10 flex flex-col items-center gap-2 text-center"><ShieldCheck size={30} className="text-tree-700" /><p className="text-[15px] font-medium text-ink/75">Nenhum contato autorizado</p><p className="max-w-[280px] text-[13px] text-ink/50">Cadastre contas conhecidas para transferir acima do limite padrão com mais segurança.</p></div>
          )}
        </div>

        <div className="px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-2">
          <Btn full size="lg" variant="primary" className="rounded-full bg-tree-700 hover:bg-tree-800" onClick={openNew}>Cadastrar novo contato</Btn>
        </div>
      </div>

      <NewContactMethodSheet open={choose} onClose={() => setChoose(false)} onPick={pickMethod} />
      <SelectKeySheet open={selKey} onClose={() => setSelKey(false)} onContinue={continueKey} />
      <ConfirmContactSheet open={!!confirm} data={confirm} onClose={() => setConfirm(null)} onConfirm={confirmProceed} />
      <BiometricAuthSheet open={auth} onClose={() => setAuth(false)} onConfirm={authConfirm} />
      <EditContactSheet contact={editSheet} onClose={() => setEditSheet(null)} onChangeLimit={changeLimit} onRemove={removeFromSheet} />
      {limitEdit && <AlterLimitSheet contact={limitEdit} onClose={() => setLimitEdit(null)} onSave={saveLimit} />}
      <BankDataSheet open={bankData} onClose={() => setBankData(false)} onDone={saveBank} />
      <Modal open={help} onClose={() => setHelp(false)} title="Contatos autorizados" footer={<Btn onClick={() => setHelp(false)}>Entendi</Btn>}>
        <div className="space-y-3 text-[14px] leading-snug text-ink/70">
          <p>Contatos autorizados são contas conhecidas que você libera para receber valores <b>acima do seu limite padrão</b> de Pix e transferências entre contas 33T Invest.</p>
          <p>Para cada contato, defina um <b>valor máximo</b> permitido. Alterações podem passar por análise de segurança. Em sandbox, o cadastro fica neste dispositivo.</p>
        </div>
      </Modal>
    </div>,
    document.body,
  );
}

// Tela "Selecione uma chave": tipo de chave Pix + chave do contato + recentes.
type KeyKind = 'cpf' | 'celular' | 'email' | 'aleatoria';
const KEY_KINDS: { id: KeyKind; label: string; icon: any; inputMode: 'numeric' | 'tel' | 'email' | 'text'; placeholder: string }[] = [
  { id: 'cpf', label: 'CPF/CNPJ', icon: CreditCard, inputMode: 'numeric', placeholder: '000.000.000-00' },
  { id: 'celular', label: 'Celular', icon: Smartphone, inputMode: 'tel', placeholder: '(00) 00000-0000' },
  { id: 'email', label: 'E-mail', icon: Mail, inputMode: 'email', placeholder: 'email@exemplo.com' },
  { id: 'aleatoria', label: 'Chave aleatória', icon: KeyRound, inputMode: 'text', placeholder: '00000000-0000-0000-0000-000000000000' },
];
const RECENTS: { name: string; bank: string; key: string }[] = [
  { name: 'Danielle Soares da Silva', bank: 'Nu Pagamentos - Ip', key: 'danielle.silva@nubank.com.br' },
  { name: 'DANIELLE SOARES DA SILVA', bank: 'Bco C6 S.A.', key: 'danielle.soares@c6bank.com' },
  { name: 'OKX SERVICOS DIGITAIS LTDA', bank: 'Banco Btg Pactual S.A.', key: '50.459.025/0001-26' },
  { name: 'EDSON DA SILVA', bank: 'Caixa Economica Federal', key: 'edson.silva@caixa.gov.br' },
  { name: 'Daniel Soares Rocha', bank: 'Nu Pagamentos - Ip', key: 'daniel.rocha@nubank.com.br' },
  { name: 'LUC MARKETING LTDA', bank: 'Magen Ip', key: 'contato@lucmarketing.com.br' },
  { name: 'Adilson Pereira Da Rocha', bank: 'Banco Inter', key: 'adilson.rocha@bancointer.com.br' },
];

function SelectKeySheet({ open, onClose, onContinue }: { open: boolean; onClose: () => void; onContinue: (pixKey: string, name?: string) => void }) {
  const [kind, setKind] = useState<KeyKind>('cpf');
  const [value, setValue] = useState('');
  useEffect(() => {
    if (!open) return;
    setKind('cpf'); setValue('');
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const active = KEY_KINDS.find((k) => k.id === kind)!;
  const canGo = value.trim().length > 0;
  return createPortal(
    <div className="fixed inset-0 z-[58] overflow-y-auto bg-white" role="dialog" aria-modal="true" aria-label="Selecione uma chave">
      <div className="mx-auto flex min-h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        {/* Topo */}
        <div className="pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="-ml-1.5 flex h-10 w-10 items-center justify-center rounded-full text-tree-700 transition hover:bg-black/5"><ArrowLeft size={24} /></button>
        </div>

        <h1 className="mt-4 text-[34px] font-bold leading-tight tracking-tight text-ink">Selecione uma chave</h1>
        <p className="mt-2 text-[17px] leading-snug text-ink/45">Insira a chave Pix do contato para cadastro.</p>

        {/* Tipos de chave */}
        <div className="mt-6 grid grid-cols-4 gap-2.5">
          {KEY_KINDS.map((k) => { const Icon = k.icon; const on = k.id === kind; return (
            <button key={k.id} type="button" onClick={() => { setKind(k.id); setValue(''); }} className={cx('flex min-h-[86px] flex-col items-center justify-center gap-2 rounded-2xl px-1.5 py-3 text-center text-[13px] font-medium ring-1 transition', on ? 'bg-tree-700 text-white ring-tree-700' : 'bg-white text-ink/70 ring-black/10 hover:bg-tree-50')}>
              <Icon size={22} className={on ? 'text-white' : 'text-tree-700'} />
              <span className="leading-tight">{k.label}</span>
            </button>
          ); })}
        </div>

        {/* Campo da chave */}
        <div className="mt-7">
          <label className="block text-[14px] font-medium text-tree-700">{active.label}</label>
          <input
            value={value} onChange={(e) => setValue(e.target.value)} inputMode={active.inputMode} placeholder={active.placeholder} autoFocus
            className="mt-1 w-full border-0 border-b-2 border-tree-600 bg-transparent px-0 py-2 text-[18px] text-ink caret-tree-700 outline-none placeholder:text-ink/30 focus:border-tree-700"
          />
        </div>

        <Btn full size="lg" variant="primary" disabled={!canGo} className="mt-8 rounded-full bg-tree-700 hover:bg-tree-800" onClick={() => canGo && onContinue(value.trim())}>Avançar</Btn>

        {/* Recentes */}
        <div className="mt-8">
          <h2 className="inline-block border-b-2 border-tree-600 pb-2 text-[18px] font-semibold text-ink">Recentes</h2>
          <ul className="mt-2">
            {RECENTS.map((r) => (
              <li key={r.name + r.bank} className="border-b border-black/8">
                <button type="button" onClick={() => onContinue(r.key, r.name)} className="flex w-full items-center gap-3 py-3.5 text-left transition hover:bg-tree-50">
                  <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-tree-100 text-tree-700">
                    <User size={22} />
                    <span className="absolute -bottom-0.5 -left-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-tree-600 text-white ring-2 ring-white"><Clock size={11} /></span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-ink">{r.name}</span>
                    <span className="block truncate text-[14px] text-ink/55">{r.bank}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Rótulo e máscara da chave para a tela de confirmação.
const KEY_TYPE_LABEL: Record<string, string> = { CPF: 'CPF', CNPJ: 'CNPJ', EMAIL: 'E-mail', PHONE: 'Celular', EVP: 'aleatória' };
function maskPixKey(keyType: string, key: string): string {
  const d = key.replace(/\D/g, '');
  if (keyType === 'CPF' && d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (keyType === 'CNPJ' && d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  if (keyType === 'EMAIL') { const [u, dom] = key.split('@'); return u ? `${u.slice(0, 2)}***@${dom || ''}` : key; }
  return key;
}

// Bottom sheet: confirmação dos dados antes de cadastrar o contato.
function ConfirmContactSheet({ open, data, onClose, onConfirm }: { open: boolean; data: { name: string; keyType: string; pixKey: string } | null; onClose: () => void; onConfirm: () => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open || !data) return null;
  const isDoc = data.keyType === 'CPF' || data.keyType === 'CNPJ';
  const masked = maskPixKey(data.keyType, data.pixKey);
  return createPortal(
    <div className="fixed inset-0 z-[62] flex flex-col justify-end bg-black/45" role="dialog" aria-modal="true" aria-label="Confirme os dados do novo contato" onClick={onClose}>
      <div className="anim-pop mx-auto w-full max-w-xl rounded-t-3xl bg-white px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-3" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto h-1.5 w-12 rounded-full bg-black/15" />
        <h2 className="mt-5 text-[28px] font-bold leading-tight tracking-tight text-ink">Confirme os dados para cadastrar o novo contato</h2>
        <p className="mt-3 text-[16px] leading-snug text-ink/55">Pra sua segurança, você poderá transferir acima do limite para esse contato em 24 horas.</p>
        <div className="my-5 h-px bg-black/10" />
        <dl className="space-y-5">
          <div><dt className="text-[14px] font-bold text-ink">Nome</dt><dd className="mt-0.5 text-[17px] text-ink/85">{data.name}</dd></div>
          {isDoc && <div><dt className="text-[14px] font-bold text-ink">{KEY_TYPE_LABEL[data.keyType]}</dt><dd className="mt-0.5 text-[17px] text-ink/85">{masked}</dd></div>}
          <div><dt className="text-[14px] font-bold text-ink">Chave {KEY_TYPE_LABEL[data.keyType] || 'Pix'}</dt><dd className="mt-0.5 text-[17px] text-ink/85">{masked}</dd></div>
        </dl>
        <Btn full size="lg" variant="primary" className="mt-7 rounded-full bg-tree-700 hover:bg-tree-800" onClick={onConfirm}>Confirmar</Btn>
      </div>
    </div>,
    document.body,
  );
}

// Autenticação biométrica (simulada em sandbox) antes de concluir uma ação.
function BiometricAuthSheet({ open, onClose, onConfirm, title = 'Insira sua digital', subtitle = 'Para continuar, coloque seu dedo no sensor de impressão digital', confirmLabel = 'Continue com senha' }: { open: boolean; onClose: () => void; onConfirm: () => void; title?: string; subtitle?: string; confirmLabel?: string }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[66] flex items-center justify-center bg-black/45 px-6" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="anim-pop w-full max-w-sm rounded-3xl bg-white px-6 pb-6 pt-8 text-center" onClick={(e) => e.stopPropagation()}>
        {/* Toque no ícone simula a leitura da digital no sandbox. */}
        <button type="button" onClick={onConfirm} aria-label="Simular leitura da digital" className="mx-auto flex h-16 w-16 items-center justify-center rounded-full text-ink/55 transition hover:bg-tree-50 hover:text-tree-700">
          <Fingerprint size={44} strokeWidth={1.5} />
        </button>
        <h2 className="mt-3 text-[22px] font-bold tracking-tight text-ink">{title}</h2>
        <p className="mt-3 text-[16px] leading-snug text-ink/55">{subtitle}</p>
        <Btn full size="lg" variant="primary" className="mt-7 rounded-full bg-tree-700 hover:bg-tree-800" onClick={onConfirm}>{confirmLabel}</Btn>
        <button type="button" onClick={onClose} className="mt-2 w-full rounded-full bg-tree-50 py-3 text-center text-[16px] font-bold text-tree-700 transition hover:bg-tree-100">Cancelar</button>
      </div>
    </div>,
    document.body,
  );
}

// Bottom sheet: escolha de como cadastrar o novo contato (chave Pix ou dados bancários).
function NewContactMethodSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (m: TrustedMethod) => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  const options: { method: TrustedMethod; icon: any; title: string; desc: string }[] = [
    { method: 'pix', icon: KeyRound, title: 'Chave Pix', desc: 'Faça o cadastro por chave CPF/CNPJ, Celular, E-mail ou Chave aleatória.' },
    { method: 'bank', icon: Landmark, title: 'Dados bancários', desc: 'Faça o cadastro do seu contato por dados bancários.' },
  ];
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/45" role="dialog" aria-modal="true" aria-label="Escolha uma opção para cadastrar o novo contato" onClick={onClose}>
      <div className="anim-pop mx-auto w-full max-w-xl rounded-t-3xl bg-white px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-3" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto h-1.5 w-12 rounded-full bg-black/15" />
        <h2 className="mt-5 text-[28px] font-bold leading-tight tracking-tight text-ink">Escolha uma opção para cadastrar o novo contato</h2>
        <div className="mt-6 space-y-4">
          {options.map((o) => { const Icon = o.icon; return (
            <button key={o.method} type="button" onClick={() => onPick(o.method)} className="block w-full rounded-2xl bg-white p-5 text-left ring-1 ring-black/10 shadow-sm transition hover:bg-tree-50 hover:ring-tree-200">
              <span className="flex items-center gap-3"><Icon size={24} className="shrink-0 text-tree-700" /><span className="text-[19px] font-bold text-ink">{o.title}</span></span>
              <span className="mt-2 block text-[15px] leading-snug text-ink/55">{o.desc}</span>
            </button>
          ); })}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Bottom sheet de ações ao editar um contato: alterar limite ou remover.
function EditContactSheet({ contact, onClose, onChangeLimit, onRemove }: { contact: Trusted | null; onClose: () => void; onChangeLimit: () => void; onRemove: () => void }) {
  useEffect(() => {
    if (!contact) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [contact, onClose]);
  if (!contact) return null;
  return createPortal(
    <div className="fixed inset-0 z-[62] flex flex-col justify-end bg-black/45" role="dialog" aria-modal="true" aria-label="Editar contato" onClick={onClose}>
      <div className="anim-pop mx-auto w-full max-w-xl rounded-t-3xl bg-white px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-3" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto h-1.5 w-12 rounded-full bg-black/15" />
        <h2 className="mt-5 text-center text-[26px] font-bold tracking-tight text-ink">Editar contato</h2>
        <div className="mt-6 space-y-3">
          <Btn full size="lg" variant="primary" className="rounded-full bg-tree-700 hover:bg-tree-800" onClick={onChangeLimit}>Alterar limite</Btn>
          <button type="button" onClick={onRemove} className="w-full rounded-full bg-tree-50 py-3.5 text-center text-[16px] font-bold text-tree-700 transition hover:bg-tree-100">Remover</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Folha de confirmação ao reduzir o limite de um contato.
function ReduceLimitSheet({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: () => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[64] flex flex-col justify-end bg-black/45" role="dialog" aria-modal="true" aria-label="Reduzir limite do contato" onClick={onClose}>
      <div className="anim-pop mx-auto w-full max-w-xl rounded-t-3xl bg-white px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-3 text-center" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto h-1.5 w-12 rounded-full bg-black/15" />
        <div className="mx-auto mt-5 flex h-12 w-12 rotate-[-6deg] items-center justify-center rounded-lg bg-amber-200 text-[26px] font-black text-amber-900">!</div>
        <h2 className="mt-4 text-[26px] font-bold leading-tight tracking-tight text-ink">Você quer mesmo reduzir o limite desse contato?</h2>
        <p className="mt-3 text-[16px] leading-snug text-ink/55">Se precisar aumentar de novo, a análise de um limite maior pode levar 24 horas.</p>
        <Btn full size="lg" variant="primary" className="mt-6 rounded-full bg-tree-700 hover:bg-tree-800" onClick={onConfirm}>Sim, quero reduzir</Btn>
        <button type="button" onClick={onClose} className="mt-2 w-full rounded-full py-3 text-center text-[16px] font-bold text-tree-700 transition hover:bg-black/5">Agora não</button>
      </div>
    </div>,
    document.body,
  );
}

// Tela cheia "Alterar limite": bloqueia se o cadastro ainda estiver em andamento;
// caso contrário permite definir o novo valor (com confirmação ao reduzir e biometria).
function AlterLimitSheet({ contact, onClose, onSave }: { contact: Trusted; onClose: () => void; onSave: (max: number) => void }) {
  const [value, setValue] = useState(contact.maxValue || 0);
  const [reduce, setReduce] = useState(false);
  const [bio, setBio] = useState(false);
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [onClose]);

  // Cadastro em andamento: ainda não é possível alterar o limite.
  if (contact.pending) {
    return createPortal(
      <div className="fixed inset-0 z-[60] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Cadastro em andamento">
        <div className="mx-auto flex h-full w-full max-w-xl flex-col px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <div className="flex h-40 w-40 items-center justify-center rounded-full bg-tree-50">
              <Megaphone size={72} className="-rotate-12 text-tree-600" />
            </div>
            <h1 className="mt-8 text-[30px] font-bold leading-tight tracking-tight text-ink">Cadastro em andamento</h1>
            <p className="mt-4 max-w-sm text-[16px] leading-snug text-ink/55">O limite desse contato ainda não pode ser alterado, porque o cadastro está em andamento. A gente te avisa assim que for concluído, beleza?</p>
            <div className="mt-8 w-full max-w-sm">
              <div className="h-px bg-black/10" />
              <div className="flex items-center justify-between py-4"><span className="text-[15px] text-ink/70">Previsão de conclusão</span><span className="text-[15px] font-semibold text-ink">24 horas</span></div>
              <div className="h-px bg-black/10" />
            </div>
          </div>
          <Btn full size="lg" variant="primary" className="rounded-full bg-tree-700 hover:bg-tree-800" onClick={onClose}>Ok, entendi</Btn>
        </div>
      </div>,
      document.body,
    );
  }

  const current = contact.maxValue || 0;
  const request = () => { if (value <= 0) return; if (value < current) setReduce(true); else setBio(true); };
  const apply = () => { setBio(false); onSave(value); };

  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Alterar limite">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        {/* Topo */}
        <div className="flex items-center gap-3 pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="-ml-1.5 flex h-10 w-10 items-center justify-center rounded-full text-ink/80 transition hover:bg-black/5"><ArrowLeft size={22} /></button>
          <h1 className="text-[22px] font-bold tracking-tight text-ink">Alterar limite</h1>
        </div>

        <p className="mt-5 text-[19px] leading-snug text-ink">Qual o valor total você quer colocar para <b>{contact.name}</b>?</p>

        {/* Campo de valor */}
        <div className="mt-5 rounded-xl border-b-2 border-tree-600 bg-tree-50 px-4 pb-2.5 pt-2">
          <label className="block text-[13px] font-bold text-ink/70">Valor</label>
          <div className="flex items-center gap-2">
            <input
              inputMode="numeric" value={value ? brl(value) : ''} placeholder="R$ 0,00" autoFocus
              onChange={(e) => setValue(Math.min(Number(e.target.value.replace(/\D/g, '') || 0), 99_999_999_999))}
              className="tabular min-w-0 flex-1 border-0 bg-transparent px-0 py-1 text-[20px] text-ink outline-none placeholder:text-ink/35"
            />
            {value > 0 && <button type="button" aria-label="Limpar valor" onClick={() => setValue(0)} className="shrink-0 text-ink/50 transition hover:text-ink"><XCircle size={24} /></button>}
          </div>
        </div>
        <p className="mt-2 text-[14px] text-ink/50">É a soma de todas as transações no dia</p>

        <div className="flex-1" />
        <Btn full size="lg" variant="primary" disabled={value <= 0} className="rounded-full bg-tree-700 hover:bg-tree-800" onClick={request}>Solicitar novo valor</Btn>
      </div>

      <ReduceLimitSheet open={reduce} onClose={() => setReduce(false)} onConfirm={() => { setReduce(false); setBio(true); }} />
      <BiometricAuthSheet open={bio} title="Validar com digital" subtitle="Para validar, coloque seu dedo no sensor de impressão digital" confirmLabel="Alterar para senha" onClose={() => setBio(false)} onConfirm={apply} />
    </div>,
    document.body,
  );
}

// Seletor de instituição em tela cheia ("Escolha o seu banco"), com busca e logos.
const bankNorm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const POPULAR_BANK_CODES = ['380', '001', '021', '033', '041', '077', '104', '212', '237', '260', '341', '745'];
function BankSelectSheet({ open, onClose, onSelect }: { open: boolean; onClose: () => void; onSelect: (b: Bank) => void }) {
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!open) return;
    setQ('');
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  const term = bankNorm(q.trim());
  const digits = term.replace(/\D/g, '');
  const popular = POPULAR_BANK_CODES.map((c) => BANK_BY_CODE[c]).filter(Boolean) as Bank[];
  const results = term ? BANK_LIST.filter((b) => bankNorm(b.name).includes(term) || (digits && b.code.includes(digits))).slice(0, 120) : popular;
  return createPortal(
    <div className="fixed inset-0 z-[64] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Escolha o seu banco">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col">
        {/* Busca */}
        <div className="flex items-center gap-2 px-4 pt-[max(env(safe-area-inset-top),1rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-tree-700 transition hover:bg-black/5"><ArrowLeft size={22} /></button>
          <div className="relative flex-1">
            <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Escolha o seu banco" autoFocus className="w-full rounded-xl bg-black/[0.05] py-3 pl-10 pr-3 text-[16px] text-ink outline-none placeholder:text-ink/45" />
          </div>
        </div>

        <div className="scroll-thin flex-1 overflow-y-auto px-5 pb-[max(env(safe-area-inset-bottom),1rem)] pt-4">
          <p className="text-[14px] font-medium text-ink/45">{term ? 'Resultados' : 'Bancos Mais Procurados'}</p>
          {results.length === 0 ? (
            <p className="py-10 text-center text-[14px] text-ink/55">Nenhuma instituição encontrada para “{q}”.</p>
          ) : (
            <ul className="mt-2">
              {results.map((b) => (
                <li key={b.code}>
                  <button type="button" onClick={() => { onSelect(b); onClose(); }} className="flex w-full items-center gap-3 border-b border-black/8 py-3.5 text-left transition hover:bg-tree-50">
                    <BankAvatar bank={b} size={34} />
                    <span className="min-w-0 flex-1 truncate text-[16px] text-ink">{b.code} - {b.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Action sheet genérico "Selecione uma opção" (lista de opções + Cancelar).
function OptionSheet({ open, options, onPick, onClose }: { open: boolean; options: string[]; onPick: (o: string) => void; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[64] flex flex-col justify-end bg-black/45" role="dialog" aria-modal="true" aria-label="Selecione uma opção" onClick={onClose}>
      <div className="anim-pop mx-auto w-full max-w-xl bg-white pb-[max(env(safe-area-inset-bottom),0.5rem)]" onClick={(e) => e.stopPropagation()}>
        <p className="border-b border-black/8 py-4 text-center text-[16px] text-ink/45">Selecione uma opção</p>
        {options.map((o) => (
          <button key={o} type="button" onClick={() => { onPick(o); onClose(); }} className="block w-full border-b border-black/8 py-4 text-center text-[16px] font-medium text-tree-700 transition hover:bg-tree-50">{o}</button>
        ))}
        <button type="button" onClick={onClose} className="block w-full py-4 text-center text-[16px] font-semibold text-ink/70 underline transition hover:bg-black/5">Cancelar</button>
      </div>
    </div>,
    document.body,
  );
}

// Diálogo central de sucesso após uma ação concluída.
function SuccessDialog({ open, title, message, onClose }: { open: boolean; title: string; message: string; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[68] flex items-center justify-center bg-black/45 px-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="anim-pop w-full max-w-sm rounded-3xl bg-white px-6 pb-6 pt-7 text-center">
        <h2 className="text-[22px] font-bold tracking-tight text-ink">{title}</h2>
        <p className="mt-2 text-[16px] leading-snug text-ink/55">{message}</p>
        <Btn full size="lg" variant="primary" className="mt-6 rounded-full bg-tree-700 hover:bg-tree-800" onClick={onClose}>Ok, entendi</Btn>
      </div>
    </div>,
    document.body,
  );
}

// Confirmação dos dados bancários antes de cadastrar.
function BankConfirmSheet({ open, data, onClose, onConfirm }: { open: boolean; data: { name: string; bank: string; agency: string; account: string; accountType: string } | null; onClose: () => void; onConfirm: () => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open || !data) return null;
  return createPortal(
    <div className="fixed inset-0 z-[62] flex flex-col justify-end bg-black/45" role="dialog" aria-modal="true" aria-label="Confirme os dados do novo contato" onClick={onClose}>
      <div className="anim-pop mx-auto w-full max-w-xl rounded-t-3xl bg-white px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-3" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto h-1.5 w-12 rounded-full bg-black/15" />
        <h2 className="mt-5 text-center text-[28px] font-bold leading-tight tracking-tight text-ink">Confirme os dados para cadastrar o novo contato</h2>
        <p className="mt-3 text-center text-[16px] leading-snug text-ink/55">Pra sua segurança, você poderá transferir acima do limite noturno para esse contato em 24 horas.</p>
        <div className="my-5 h-px bg-black/10" />
        <dl className="space-y-5">
          <div><dt className="text-[14px] font-bold text-ink">Nome</dt><dd className="mt-0.5 text-[17px] text-ink/85">{data.name}</dd></div>
          <div><dt className="text-[14px] font-bold text-ink">Instituição financeira</dt><dd className="mt-0.5 text-[17px] text-ink/85">{data.bank}</dd></div>
          <div><dt className="text-[14px] font-bold text-ink">Agência | {data.accountType}</dt><dd className="mt-0.5 text-[17px] text-ink/85">{data.agency} | {data.account}</dd></div>
        </dl>
        <Btn full size="lg" variant="primary" className="mt-7 rounded-full bg-tree-700 hover:bg-tree-800" onClick={onConfirm}>Confirmar</Btn>
      </div>
    </div>,
    document.body,
  );
}

// Tela cheia "Dados bancários": instituição, tipo de conta, agência, conta e titularidade.
const ACCOUNT_TYPES = ['Conta poupança', 'Conta pagamento', 'Conta corrente'];
const OWNERSHIP_TYPES = ['Mesma pessoa', 'Outra pessoa'];
const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
function BankDataSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (d: { name: string; bank: string; agency: string; account: string }) => void }) {
  const [bank, setBank] = useState<Bank | null>(null);
  const [accountType, setAccountType] = useState('');
  const [agency, setAgency] = useState('');
  const [account, setAccount] = useState('');
  const [ownership, setOwnership] = useState('');
  const [picker, setPicker] = useState(false);
  const [typeSheet, setTypeSheet] = useState(false);
  const [ownerSheet, setOwnerSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [bio, setBio] = useState(false);
  const [success, setSuccess] = useState(false);
  useEffect(() => {
    if (!open) return;
    setBank(null); setAccountType(''); setAgency(''); setAccount(''); setOwnership('');
    setPicker(false); setTypeSheet(false); setOwnerSheet(false); setConfirm(false); setBio(false); setSuccess(false);
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const canGo = !!bank && !!accountType && agency.trim().length > 0 && account.trim().length > 0 && !!ownership;
  const contactName = ownership === 'Mesma pessoa' ? 'Mesma titularidade' : 'Outra titularidade';
  // Biometria validada → cadastra e mostra o sucesso.
  const authed = () => { setBio(false); if (bank) onDone({ name: contactName, bank: bank.name, agency: agency.trim(), account: account.trim() }); setSuccess(true); };
  const rowCx = 'rounded-t-lg border-b-2 border-black/15 bg-black/[0.04] transition focus-within:border-tree-600 focus-within:bg-tree-50';

  // Campo "select" (abre action sheet) com rótulo flutuante quando preenchido.
  const SelectRow = ({ label, value, onOpen }: { label: string; value: string; onOpen: () => void }) => (
    <button type="button" onClick={onOpen} className={cx(rowCx, 'flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left')}>
      <span className="min-w-0">
        {value && <span className="block text-[13px] font-bold text-ink/70">{label}</span>}
        <span className={cx('block truncate text-[16px]', value ? 'text-ink' : 'text-ink/55')}>{value || label}</span>
      </span>
      {label === 'Instituição financeira' ? <Search size={20} className="shrink-0 text-ink/55" /> : <ChevronDown size={20} className="shrink-0 text-ink/55" />}
    </button>
  );

  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Dados bancários">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="-ml-1.5 flex h-10 w-10 items-center justify-center rounded-full text-tree-700 transition hover:bg-black/5"><ArrowLeft size={24} /></button>
        </div>
        <h1 className="mt-4 text-[34px] font-bold leading-tight tracking-tight text-ink">Dados bancários</h1>
        <p className="mt-2 text-[17px] leading-snug text-ink/50">Preencha os campos abaixo para cadastrar um novo contato.</p>

        <div className="scroll-thin mt-7 flex-1 space-y-5 overflow-y-auto">
          <SelectRow label="Instituição financeira" value={bank?.name || ''} onOpen={() => setPicker(true)} />
          <SelectRow label="Tipo de conta" value={accountType} onOpen={() => setTypeSheet(true)} />

          {/* Agência */}
          <div className={cx(rowCx, 'px-4 py-2')}>
            {agency && <label className="block text-[13px] font-bold text-ink/70">Agência</label>}
            <input inputMode="numeric" value={agency} onChange={(e) => setAgency(e.target.value.replace(/\D/g, ''))} placeholder={agency ? '' : 'Agência'} className="w-full bg-transparent py-1.5 text-[16px] text-ink outline-none placeholder:text-ink/55" />
          </div>

          {/* Conta com dígito */}
          <div className={cx(rowCx, 'px-4 py-2')}>
            {account && <label className="block text-[13px] font-bold text-ink/70">Conta com dígito</label>}
            <input inputMode="text" value={account} onChange={(e) => setAccount(e.target.value.replace(/[^\dxX-]/g, ''))} placeholder={account ? '' : 'Conta com dígito'} className="w-full bg-transparent py-1.5 text-[16px] text-ink outline-none placeholder:text-ink/55" />
          </div>

          <SelectRow label="Titularidade" value={ownership} onOpen={() => setOwnerSheet(true)} />
        </div>

        <Btn full size="lg" variant="primary" disabled={!canGo} className="mt-4 rounded-full bg-tree-700 hover:bg-tree-800" onClick={() => setConfirm(true)}>Avançar</Btn>
      </div>

      <BankSelectSheet open={picker} onClose={() => setPicker(false)} onSelect={(b) => { setBank(b); setPicker(false); }} />
      <OptionSheet open={typeSheet} options={ACCOUNT_TYPES} onPick={setAccountType} onClose={() => setTypeSheet(false)} />
      <OptionSheet open={ownerSheet} options={OWNERSHIP_TYPES} onPick={setOwnership} onClose={() => setOwnerSheet(false)} />
      <BankConfirmSheet open={confirm} data={bank ? { name: contactName, bank: bank.name, agency: agency.trim(), account: account.trim(), accountType: titleCase(accountType) } : null} onClose={() => setConfirm(false)} onConfirm={() => { setConfirm(false); setBio(true); }} />
      <BiometricAuthSheet open={bio} onClose={() => setBio(false)} onConfirm={authed} />
      <SuccessDialog open={success} title="Contato cadastrado" message="O contato será liberado em 24 horas" onClose={() => { setSuccess(false); onClose(); }} />
    </div>,
    document.body,
  );
}

function HorariosModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const [nightStart, setNightStart] = useLocalState<string>(`tree.pixnight.${user?.id || 'anon'}`, '20');
  const toast = useToast();
  return (
    <Modal open={open} onClose={onClose} title="Gestão de horários" footer={<Btn onClick={() => { toast('ok', 'Preferência de horário salva.'); onClose(); }}>Salvar</Btn>}>
      <div className="space-y-3">
        <p className="text-[14px] leading-snug text-ink/70">Durante a <b>madrugada</b>, um limite reduzido protege sua conta. Escolha a partir de que horário o limite noturno passa a valer.</p>
        <Field label="Início do período noturno"><Select value={nightStart} onChange={(e) => setNightStart(e.target.value)}><option value="20">20h (padrão)</option><option value="22">22h</option><option value="00">00h</option></Select></Field>
        <Notice><Moon size={14} className="mr-1 inline" />O período noturno vai do horário escolhido até as 6h. Em sandbox, a preferência fica neste dispositivo.</Notice>
      </div>
    </Modal>
  );
}

const DISPUTE_REASONS = [
  'Fui enganado por um golpista',
  'Alguém fez esse Pix, sem a minha senha ou conhecimento',
  'Fui ameaçado ou tive a liberdade restringida para fazer o Pix',
  'Um fraudador usou minha senha para fazer esse Pix',
  'Outro tipo de golpe',
];
type Dispute = { id: string; protocol: string; name: string; amount: number; reason: string; note?: string; attachments?: string[]; status: string; createdAt: string };
const MAX_PDF = 2, MAX_IMG = 2;
// Diamante (marca Pix) usado nos itens de movimentação.
const PixDiamond = () => (
  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/[0.06]">
    <span className="h-4 w-4 rotate-45 rounded-[3px] border-2 border-ink/55" />
  </span>
);
const hhmm = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`; };
const ddmm = (day: string) => { const [, m, d] = day.split('-'); return `${d}/${m}`; };
const DISPUTE_FILTERS: { id: 'all' | 'pix' | 'auto'; label: string }[] = [
  { id: 'all', label: 'Todas' }, { id: 'pix', label: 'Pix' }, { id: 'auto', label: 'Pix Automático' },
];

// Tela cheia "Movimentações Pix": histórico de Pix enviados para selecionar e contestar.
const txDate = (t: any) => t.executedAt || t.createdAt;
function DisputeModal({ open, onClose, onRegister }: { open: boolean; onClose: () => void; onRegister?: (d: Omit<Dispute, 'id'>) => void }) {
  // Transações do usuário: lista as contas e junta os Pix enviados de cada extrato.
  const q = useLoad<any[]>(async () => {
    const accts: any[] = await get('/accounts');
    const lists = await Promise.all((accts || []).map((a) => get(`/accounts/${a.id}/statement?direction=OUT&type=PIX`)));
    return lists.flatMap((r: any) => r?.items || []);
  });
  const toast = useToast();
  const [sel, setSel] = useState<any>(null); const [reason, setReason] = useState('');
  const [step, setStep] = useState<'reason' | 'report'>('reason');
  const [report, setReport] = useState(''); const [pdfs, setPdfs] = useState<File[]>([]); const [imgs, setImgs] = useState<File[]>([]);
  const pdfRef = useRef<HTMLInputElement>(null); const imgRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<'all' | 'pix' | 'auto'>('all');
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  const pixOut = useMemo(() => {
    const all = q.data || [];
    const byFilter = filter === 'auto' ? all.filter((t) => t.auto || t.recurring || /autom/i.test(t.description || '')) : all;
    return [...byFilter].sort((a, b) => (txDate(a) < txDate(b) ? 1 : -1)).slice(0, 60);
  }, [q.data, filter]);
  const groups = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const t of pixOut) { const day = String(txDate(t)).slice(0, 10); (map.get(day) || map.set(day, []).get(day)!).push(t); }
    return [...map.entries()];
  }, [pixOut]);
  const close = () => { setSel(null); setReason(''); setStep('reason'); setReport(''); setPdfs([]); setImgs([]); setFilter('all'); onClose(); };
  const addFiles = (cur: File[], set: (f: File[]) => void, list: FileList | null, max: number) => {
    const next = [...cur];
    for (const f of Array.from(list || [])) { if (next.length >= max) break; next.push(f); }
    set(next);
  };
  const submit = () => {
    if (!reason || !report.trim()) return;
    const protocolo = `MED-${todayIso().replace(/-/g, '')}-${String(Math.abs(hashCode(sel.id))).slice(0, 6)}`;
    onRegister?.({ protocol: protocolo, name: sel.counterparty?.name || 'Pix enviado', amount: sel.amount, reason, note: report.trim(), attachments: [...pdfs, ...imgs].map((f) => f.name), status: 'Em análise', createdAt: new Date().toISOString() });
    toast('ok', `Contestação registrada. Protocolo ${protocolo}.`);
    close();
  };
  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[52] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Movimentações Pix">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        {!sel ? (
          <>
            <div className="pt-[max(env(safe-area-inset-top),1.25rem)]">
              <button type="button" aria-label="Voltar" onClick={close} className="-ml-1.5 flex h-10 w-10 items-center justify-center rounded-full text-ink/80 transition hover:bg-black/5"><ArrowLeft size={24} /></button>
            </div>
            <h1 className="mt-4 text-[30px] font-bold leading-tight tracking-tight text-ink">Movimentações Pix</h1>
            <p className="mt-2 text-[17px] leading-snug text-ink/50">Selecione a transação que deseja contestar</p>

            {/* Filtros */}
            <div className="mt-5 flex flex-wrap gap-2">
              {DISPUTE_FILTERS.map((f) => (
                <button key={f.id} type="button" onClick={() => setFilter(f.id)} className={cx('rounded-full px-4 py-2 text-[15px] font-medium transition', filter === f.id ? 'bg-tree-950 text-white' : 'bg-black/[0.05] text-ink/70 hover:bg-black/10')}>{f.label}</button>
              ))}
            </div>

            <div className="scroll-thin mt-4 flex-1 overflow-y-auto">
              <Loadable q={q}>{() => groups.length ? (
                <div className="space-y-4 pb-4">
                  {groups.map(([day, items]) => (
                    <section key={day}>
                      <p className="py-2 text-[15px] font-semibold text-ink">{ddmm(day)}</p>
                      <ul>
                        {items.map((t) => (
                          <li key={t.id} className="border-b border-black/8">
                            <button type="button" onClick={() => setSel(t)} className="flex w-full items-center gap-3 py-3.5 text-left transition hover:bg-tree-50">
                              <PixDiamond />
                              <span className="min-w-0 flex-1">
                                <span className="block text-[15px] font-medium text-ink">Pix enviado</span>
                                <span className="block truncate text-[15px] text-ink/70">{t.counterparty?.name || '—'}</span>
                                <span className="block text-[13px] text-ink/40">{hhmm(txDate(t))}</span>
                              </span>
                              <span className="tabular shrink-0 text-[15px] font-semibold text-ink">-{brl(t.amount)}</span>
                              <ChevronRight size={18} className="shrink-0 text-ink/35" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              ) : <div className="py-16 text-center text-[14px] text-ink/55">{filter === 'auto' ? 'Nenhum Pix Automático para contestar.' : 'Nenhum Pix enviado para contestar.'}</div>}</Loadable>
            </div>
          </>
        ) : step === 'reason' ? (
          <>
            <div className="pt-[max(env(safe-area-inset-top),1.25rem)]">
              <button type="button" aria-label="Voltar" onClick={() => setSel(null)} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><ArrowLeft size={22} /></button>
            </div>
            <h1 className="mt-4 text-[30px] font-bold leading-tight tracking-tight text-ink">Selecione o motivo da contestação deste Pix</h1>
            <p className="mt-3 text-[16px] leading-snug text-ink/45">O motivo não pode ser relacionado a desacordos comerciais, Pix errados ou arrependimentos</p>

            <div className="scroll-thin mt-6 flex-1 space-y-3 overflow-y-auto pb-2">
              {DISPUTE_REASONS.map((r) => { const on = reason === r; return (
                <button key={r} type="button" onClick={() => setReason(r)} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-5 py-5 text-left transition hover:bg-black/[0.06]">
                  <span className="min-w-0 flex-1 text-[16px] text-ink">{r}</span>
                  <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition', on ? 'border-tree-700' : 'border-ink/30')}>{on && <span className="h-3 w-3 rounded-full bg-tree-700" />}</span>
                </button>
              ); })}
            </div>

            <Btn full size="lg" variant="primary" disabled={!reason} className="mt-3 rounded-full bg-tree-700 hover:bg-tree-800" onClick={() => setStep('report')}>Continuar</Btn>
            <button type="button" onClick={close} className="mt-2 w-full rounded-full py-3 text-center text-[16px] font-bold text-ink/80 transition hover:bg-black/5">Cancelar</button>
          </>
        ) : (
          <>
            <div className="pt-[max(env(safe-area-inset-top),1.25rem)]">
              <button type="button" aria-label="Voltar" onClick={() => setStep('reason')} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><ArrowLeft size={22} /></button>
            </div>
            <h1 className="mt-4 text-[30px] font-bold leading-tight tracking-tight text-ink">Envie um breve relato sobre a fraude</h1>

            <textarea
              value={report} maxLength={2000} onChange={(e) => setReport(e.target.value)} placeholder="Escreva um breve relato da fraude" autoFocus
              className="scroll-thin mt-5 min-h-[140px] flex-1 resize-none rounded-2xl border border-ink/20 bg-transparent px-4 py-3 text-[16px] leading-snug text-ink outline-none transition placeholder:text-ink/40 focus:border-tree-600"
            />
            <p className="tabular pt-1 text-right text-[13px] text-ink/45">{report.length} / 2000</p>

            {/* Anexos: até 2 PDFs e 2 imagens */}
            <div className="mt-3 space-y-3">
              <AttachRow label="Documentos (PDF)" icon={FileText} files={pdfs} max={MAX_PDF} onAdd={() => pdfRef.current?.click()} onRemove={(i) => setPdfs(pdfs.filter((_, k) => k !== i))} />
              <AttachRow label="Imagens" icon={ImageIcon} files={imgs} max={MAX_IMG} onAdd={() => imgRef.current?.click()} onRemove={(i) => setImgs(imgs.filter((_, k) => k !== i))} />
              <input ref={pdfRef} type="file" accept="application/pdf" multiple hidden onChange={(e) => { addFiles(pdfs, setPdfs, e.target.files, MAX_PDF); e.currentTarget.value = ''; }} />
              <input ref={imgRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(imgs, setImgs, e.target.files, MAX_IMG); e.currentTarget.value = ''; }} />
            </div>

            <Btn full size="lg" variant="primary" disabled={!report.trim()} className="mt-4 rounded-full bg-tree-700 hover:bg-tree-800" onClick={submit}>Enviar contestação</Btn>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

// Linha de anexos: botão de adicionar (até `max`) + chips dos arquivos escolhidos.
function AttachRow({ label, icon: Icon, files, max, onAdd, onRemove }: { label: string; icon: any; files: File[]; max: number; onAdd: () => void; onRemove: (i: number) => void }) {
  return (
    <div>
      <button type="button" onClick={onAdd} disabled={files.length >= max} className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-tree-300 bg-tree-50/50 px-4 py-3.5 text-left transition hover:bg-tree-50 disabled:opacity-50">
        <Icon size={20} className="shrink-0 text-tree-700" />
        <span className="min-w-0 flex-1 text-[15px] font-medium text-ink">{label}</span>
        <span className="shrink-0 text-[13px] text-ink/50">{files.length}/{max}</span>
        <Upload size={18} className="shrink-0 text-tree-700" />
      </button>
      {files.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {files.map((f, i) => (
            <li key={f.name + i} className="flex items-center gap-2 rounded-xl bg-black/[0.04] px-3 py-2">
              <Icon size={16} className="shrink-0 text-ink/55" />
              <span className="min-w-0 flex-1 truncate text-[13px] text-ink/80">{f.name}</span>
              <button type="button" aria-label="Remover anexo" onClick={() => onRemove(i)} className="shrink-0 rounded-md p-1 text-ink/45 transition hover:bg-black/5 hover:text-red-700"><X size={15} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Tela cheia de entrada da contestação: abre o fluxo ou consulta as já abertas.
function DisputeHubSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const [disputes, setDisputes] = useLocalState<Dispute[]>(`tree.pixdisputes.${user?.id || 'anon'}`, []);
  const [contest, setContest] = useState(false);
  const [consult, setConsult] = useState(false);
  const [info, setInfo] = useState(false);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const addDispute = (d: Omit<Dispute, 'id'>) => setDisputes([{ ...d, id: uid() }, ...disputes]);
  return createPortal(
    <div className="fixed inset-0 z-[48] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Contestar Pix">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><ArrowLeft size={22} /></button>
        </div>
        <h1 className="mt-4 text-[30px] font-bold leading-tight tracking-tight text-ink">Conteste um Pix em casos de crimes ou cobranças indevidas</h1>
        <p className="mt-3 text-[17px] leading-snug text-ink/45">Abra sua solicitação em até 80 dias após o Pix ter sido feito</p>
        <button type="button" onClick={() => setInfo(true)} className="mt-5 self-start rounded-full bg-black/5 px-5 py-2.5 text-[15px] font-semibold text-ink transition hover:bg-black/10">Saiba mais</button>

        <div className="flex-1" />

        <div className="space-y-3">
          <button type="button" onClick={() => setContest(true)} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-5 py-5 text-left transition hover:bg-black/[0.07]">
            <span className="min-w-0 flex-1 text-[16px] text-ink">Contestar um Pix</span>
            <ChevronRight size={20} className="shrink-0 text-ink/45" />
          </button>
          <button type="button" onClick={() => setConsult(true)} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-5 py-5 text-left transition hover:bg-black/[0.07]">
            <span className="min-w-0 flex-1 text-[16px] text-ink">Consultar contestações{disputes.length ? ` (${disputes.length})` : ''}</span>
            <ChevronRight size={20} className="shrink-0 text-ink/45" />
          </button>
        </div>
      </div>

      <DisputeModal open={contest} onClose={() => setContest(false)} onRegister={addDispute} />
      <DisputeListSheet open={consult} list={disputes} onClose={() => setConsult(false)} />
      <Modal open={info} onClose={() => setInfo(false)} title="Sobre a contestação de Pix" footer={<Btn onClick={() => setInfo(false)}>Entendi</Btn>}>
        <div className="space-y-3 text-[14px] leading-snug text-ink/70">
          <p>A contestação abre uma solicitação pelo <b>MED</b> (Mecanismo Especial de Devolução) do Banco Central, usado em casos de fraude, golpe, coação ou cobrança indevida.</p>
          <p>Você pode abrir a solicitação em até <b>80 dias</b> após o Pix ter sido feito. A instituição tem prazo para analisar e, se cabível, devolver os valores.</p>
          <p>Em <b>sandbox</b>, a contestação gera apenas um protocolo de demonstração e fica registrada neste dispositivo.</p>
        </div>
      </Modal>
    </div>,
    document.body,
  );
}

// Consulta das contestações já abertas.
function DisputeListSheet({ open, list, onClose }: { open: boolean; list: Dispute[]; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Consultar contestações" footer={<Btn onClick={onClose}>Fechar</Btn>}>
      {list.length ? (
        <ul className="space-y-2">
          {list.map((d) => (
            <li key={d.id} className="rounded-2xl bg-tree-50 p-4 ring-1 ring-tree-100">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-ink">{d.name}</p>
                  <p className="mt-0.5 text-[13px] text-ink/55">{d.reason}</p>
                  <p className="mt-1 text-[12px] text-ink/45">Protocolo {d.protocol} · {fmtDate(d.createdAt)}{d.attachments?.length ? ` · ${d.attachments.length} anexo${d.attachments.length > 1 ? 's' : ''}` : ''}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="tabular text-[15px] font-semibold text-ink">{brl(d.amount)}</p>
                  <div className="mt-1"><Badge color="gold">{d.status}</Badge></div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-2 py-10 text-center"><MessageSquareWarning size={28} className="text-tree-700" /><p className="text-[14px] font-medium text-ink/75">Nenhuma contestação aberta</p><p className="max-w-[280px] text-[13px] text-ink/50">Quando você contestar um Pix, o acompanhamento aparece aqui.</p></div>
      )}
    </Modal>
  );
}

// Hash estável para compor o número de protocolo (demonstração).
function hashCode(s: string) { let h = 0; for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; } return h; }
