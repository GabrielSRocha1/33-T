import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ArrowRight, Ban, Calendar, Check, ChevronLeft, ChevronRight, Copy, CreditCard, DollarSign, Fingerprint, HelpCircle, Home, Info, Lock, Mail, Pencil, Plane, Repeat, Smartphone, Undo2, Unlock, UserRound, Wallet, Wifi, X } from 'lucide-react';
import { del, get, patch } from '../api/client';
import { useAuth } from '../auth';
import { copyText } from '../lib';
import { Btn, cx, Field, Input, TreeMark, useDialog, useToast } from '../ui';

// Item da lista: card branco com ícone em círculo, título, subtítulo opcional, badge "Novo" e chevron ou toggle.
type Item = { icon: typeof UserRound; label: string; sub?: string; badge?: string; toggle?: boolean; onClick?: () => void };

type Address = { street: string; number: string; district: string; city: string; uf: string; cep: string };
const ADDR_KEY = 'tree.address';
const DEFAULT_ADDR: Address = { street: 'R Ivens L Pacheco', number: '479', district: 'Cass', city: 'Maringa', uf: 'PR', cep: '87075050' };
const loadAddr = (): Address => { try { return { ...DEFAULT_ADDR, ...JSON.parse(localStorage.getItem(ADDR_KEY) || '{}') }; } catch { return DEFAULT_ADDR; } };

// Ilustração "pessoa com celular" (círculo verde-claro), usada na tela Meus dados.
const PersonArt = () => (
  <svg viewBox="0 0 200 200" className="h-52 w-52" aria-hidden>
    <circle cx="100" cy="100" r="90" fill="#e7f3ea" />
    <path d="M120 38c18-8 38 4 36 22-1 12 6 16 4 26-3 13-20 15-30 8-12-9-28-7-30-22-2-16 7-28 20-34z" fill="#111" />
    <circle cx="124" cy="78" r="14" fill="#5b7bf7" />
    <path d="M58 170c-4-34 10-62 44-66 26-3 44 10 50 34 3 12 2 22-2 32H58z" fill="#ffb703" />
    <path d="M70 128c10-6 24-8 34-4m-38 16c12-8 30-10 42-4m-46 18c14-8 34-10 46-4" stroke="#f472b6" strokeWidth="5" fill="none" strokeLinecap="round" />
    <rect x="62" y="56" width="26" height="46" rx="6" fill="#16a34a" />
    <rect x="66" y="62" width="18" height="30" rx="3" fill="#111" opacity="0.2" />
    <path d="M86 100c-8 14-16 22-12 34 3 10 16 14 24 6 7-7 8-20 4-30z" fill="#5b7bf7" />
    <path d="M92 142l16-14 10 12-18 14z" fill="#5b7bf7" />
  </svg>
);

// Ilustração "casa" (círculo verde-claro), usada na tela Meu endereço.
const HouseArt = () => (
  <svg viewBox="0 0 200 200" className="h-52 w-52" aria-hidden>
    <circle cx="100" cy="100" r="90" fill="#e7f3ea" />
    <rect x="128" y="52" width="14" height="28" rx="2" fill="#94a3b8" />
    <rect x="125" y="48" width="20" height="8" rx="2" fill="#64748b" />
    <path d="M100 42l56 46H44z" fill="#ef4444" />
    <rect x="52" y="88" width="96" height="8" fill="#cbd5e1" />
    <rect x="56" y="96" width="88" height="56" fill="#f8fafc" />
    <rect x="68" y="108" width="24" height="44" rx="2" fill="#a16207" />
    <circle cx="88" cy="132" r="2" fill="#fff" />
    <rect x="108" y="108" width="28" height="24" rx="2" fill="#f59e0b" />
    <rect x="111" y="111" width="22" height="18" fill="#bfdbfe" />
    <path d="M122 111v18M111 120h22" stroke="#f59e0b" strokeWidth="3" />
    <rect x="52" y="152" width="96" height="8" rx="4" fill="#84cc16" />
  </svg>
);

export function SettingsPage() {
  const nav = useNavigate(); const toast = useToast(); const dlg = useDialog(); const { user } = useAuth();
  const [travel, setTravel] = useState(false);
  const [view, setView] = useState<'menu' | 'dados' | 'endereco' | 'cv-card' | 'cv-wallet' | 'vencimento' | 'bloqueado' | 'debit-confirm' | 'debit-done' | 'atraso' | 'dolar' | 'tarifas' | 'ctp-card' | 'ctp-confirm' | 'mc-card' | 'mc-confirm'>('menu');
  // Chave de Acesso de Pagamento Mastercard: apresentação → cartão → dados → passkey do Google → criação.
  const [mcIntro, setMcIntro] = useState(false);
  const [mcSel, setMcSel] = useState(false);
  const [mcTerms, setMcTerms] = useState(false);
  const [mcPass, setMcPass] = useState(false);
  const [mcCreating, setMcCreating] = useState(false);
  // Click to Pay: apresentação (sheet) → escolha do cartão → confirmação de e-mail/telefone.
  const [ctpIntro, setCtpIntro] = useState(false);
  const [ctpSel, setCtpSel] = useState(false);
  const [ctpTerms, setCtpTerms] = useState(false);
  const [dolarAll, setDolarAll] = useState(false);
  // Débito por atraso: autorização local (ativa por padrão) + folha "Entenda mais".
  const [atrasoOn, setAtrasoOn] = useState(() => localStorage.getItem('tree.latedebit') !== 'off');
  const [atrasoInfo, setAtrasoInfo] = useState(false);
  // Débito automático: preferência local (ativo por padrão); desativação exige autenticação.
  const [autoDebit, setAutoDebit] = useState(() => localStorage.getItem('tree.autodebit') !== 'off');
  const [authFor, setAuthFor] = useState<'cv' | 'debit'>('cv');
  // Fluxo "Alterar data de vencimento": dia escolhido → sheet de confirmação → aviso de bloqueio de 90 dias.
  const [vDay, setVDay] = useState<number | null>(null);
  const [vSheet, setVSheet] = useState(false);
  const [vError, setVError] = useState(false);
  const [addr, setAddr] = useState<Address>(loadAddr);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Address>(addr);
  // Fluxo do cartão virtual: autenticação → dados do cartão → carteiras digitais.
  const [authOpen, setAuthOpen] = useState(false);
  const [authPw, setAuthPw] = useState<string | null>(null);
  const [cvCard, setCvCard] = useState<any>(null);
  const [walletFrom, setWalletFrom] = useState<'menu' | 'cv-card'>('cv-card');
  const [cvDetails, setCvDetails] = useState<any>(null);
  const [cvBusy, setCvBusy] = useState('');

  const authDone = () => {
    if (authFor === 'cv') { openVirtual(); return; }
    setAuthOpen(false); setAuthPw(null);
    localStorage.setItem('tree.autodebit', 'off'); setAutoDebit(false);
    setView('debit-done');
  };
  const openVirtual = async () => {
    setAuthOpen(false); setAuthPw(null);
    try {
      const cards: any[] = await get('/cards');
      const vc = (cards || []).find((c) => c.kind === 'VIRTUAL' && c.status !== 'CANCELED');
      if (!vc) { toast('err', 'Você ainda não tem um cartão virtual. Crie um na tela de Cartões.'); nav('/cartoes'); return; }
      setCvCard(vc); setCvDetails(null); setView('cv-card');
      get(`/cards/${vc.id}/details`).then(setCvDetails).catch(() => {});
    } catch (e: any) { toast('err', e?.message || 'Não foi possível carregar o cartão.'); }
  };
  const cvToggleBlock = () => {
    if (!cvCard || cvBusy) return;
    const blocked = cvCard.status === 'BLOCKED'; setCvBusy('block');
    patch(`/cards/${cvCard.id}`, { status: blocked ? 'ACTIVE' : 'BLOCKED' })
      .then((u) => { setCvCard(u); toast('ok', blocked ? 'Cartão virtual desbloqueado.' : 'Cartão virtual bloqueado temporariamente.'); })
      .catch((e: any) => toast('err', e?.message || 'Não foi possível atualizar.'))
      .finally(() => setCvBusy(''));
  };
  const cvCancel = async () => {
    if (!cvCard || !(await dlg.confirm('Cancelar este cartão virtual definitivamente?', { danger: true }))) return;
    setCvBusy('cancel');
    try { await del(`/cards/${cvCard.id}`); toast('ok', 'Cartão virtual cancelado.'); setCvCard(null); setView('menu'); }
    catch (e: any) { toast('err', e?.message || 'Não foi possível cancelar.'); }
    finally { setCvBusy(''); }
  };

  const saveAddr = () => {
    if (!form.street.trim() || !form.number.trim() || !form.city.trim()) { toast('err', 'Preencha rua, número e cidade.'); return; }
    const next = { ...form, uf: form.uf.toUpperCase().slice(0, 2), cep: form.cep.replace(/\D/g, '').slice(0, 8) };
    localStorage.setItem(ADDR_KEY, JSON.stringify(next)); setAddr(next); setEditing(false);
    toast('ok', 'Endereço atualizado.');
  };

  const authModal = authOpen ? (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 px-5" role="dialog" aria-modal="true" aria-label="Autenticação">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 pt-10 text-center shadow-xl">
        <button type="button" onClick={authDone} aria-label="Usar digital" className="mx-auto flex h-16 w-16 items-center justify-center rounded-full text-ink/35 transition hover:bg-black/[0.04] hover:text-ink/60"><Fingerprint size={52} strokeWidth={1.2} /></button>
        <p className="mt-5 text-[22px] font-bold tracking-tight text-ink">Autentique com sua digital</p>
        <p className="mx-auto mt-3 max-w-xs text-[15px] leading-snug text-ink/60">Para autenticar, coloque seu dedo no sensor de impressão digital</p>
        {authPw === null ? (
          <button type="button" onClick={() => setAuthPw('')} className="mt-7 w-full rounded-2xl bg-tree-600 py-4 text-[16px] font-bold text-white transition hover:bg-tree-700">Autentique com sua senha</button>
        ) : (
          <div className="mt-7 text-left">
            <Input type="password" autoFocus autoComplete="current-password" placeholder="Digite sua senha" value={authPw} onChange={(e) => setAuthPw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && authPw.trim()) authDone(); }} />
            <button type="button" disabled={!authPw.trim()} onClick={authDone} className="mt-3 w-full rounded-2xl bg-tree-600 py-4 text-[16px] font-bold text-white transition hover:bg-tree-700 disabled:opacity-50">Confirmar</button>
          </div>
        )}
        <button type="button" onClick={() => { setAuthOpen(false); setAuthPw(null); }} className="mt-3 w-full rounded-2xl bg-tree-50 py-4 text-[16px] font-semibold text-tree-700 transition hover:opacity-80">Cancelar</button>
      </div>
    </div>
  ) : null;

  const Head = ({ title, onBack }: { title: string; onBack: () => void }) => (
    <div className="flex items-center gap-3 pb-4">
      <button type="button" onClick={onBack} aria-label="Voltar" className="flex h-9 w-9 items-center justify-center rounded-full text-ink/80 transition hover:bg-black/[0.06]"><ArrowLeft size={22} /></button>
      <h1 className="text-[22px] font-bold tracking-tight text-ink">{title}</h1>
    </div>
  );

  if (view === 'dados') return (
    <div className="mx-auto max-w-xl">
      <Head title="Meus dados" onBack={() => setView('menu')} />
      <div className="flex flex-col items-center pt-8 text-center">
        <PersonArt />
        <h2 className="mt-8 text-[28px] font-bold tracking-tight text-ink">Meus dados</h2>
        <p className="mt-3 max-w-sm text-[16px] leading-snug text-ink/55">Para alterar seu cadastro, preencha os campos com suas informações pessoais.</p>
      </div>
      <button type="button" onClick={() => { setEditing(false); setForm(addr); setView('endereco'); }} className="mt-8 flex w-full items-center gap-4 rounded-2xl bg-white px-5 py-5 text-left shadow-sm ring-1 ring-black/[0.05] transition hover:bg-black/[0.01]">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-tree-600 text-tree-700"><Home size={20} /></span>
        <span className="flex-1 text-[17px] font-bold text-ink">Endereço</span>
        <ChevronRight size={20} className="shrink-0 text-tree-600" />
      </button>
    </div>
  );

  if (view === 'endereco') return (
    <div className="mx-auto max-w-xl">
      <Head title="Meu endereço" onBack={() => setView('dados')} />
      <div className="flex flex-col items-center pt-8 text-center">
        <HouseArt />
        <h2 className="mt-8 text-[28px] font-bold tracking-tight text-ink">Meu endereço</h2>
        <p className="mt-3 max-w-sm text-[16px] leading-snug text-ink/55">Atualize o endereço de entrega do seu cartão</p>
      </div>
      <div className="mt-8 flex w-full items-center gap-4 rounded-2xl bg-white px-5 py-5 text-left shadow-sm ring-1 ring-black/[0.05]">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-tree-600 text-tree-700"><Home size={20} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[17px] font-bold text-ink">{addr.street}, {addr.number}, {addr.district}</span>
          <span className="block text-[15px] text-ink/55">{addr.city}/{addr.uf} - {addr.cep}</span>
        </span>
      </div>
      {!editing && (
        <div className="mt-5 flex justify-end">
          <button type="button" onClick={() => { setForm(addr); setEditing(true); }} className="flex items-center gap-2 text-[16px] font-bold text-ink underline underline-offset-4"><Pencil size={18} />Alterar</button>
        </div>
      )}
      {editing && (
        <div className="mt-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/[0.05]">
          <p className="mb-3 text-[16px] font-bold text-ink">Alterar endereço</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Rua" className="sm:col-span-2"><Input value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} placeholder="Rua" /></Field>
            <Field label="Número"><Input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} placeholder="Número" /></Field>
            <Field label="Bairro"><Input value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} placeholder="Bairro" /></Field>
            <Field label="Cidade"><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Cidade" /></Field>
            <Field label="UF"><Input value={form.uf} onChange={(e) => setForm({ ...form, uf: e.target.value })} placeholder="UF" maxLength={2} /></Field>
            <Field label="CEP" className="sm:col-span-2"><Input value={form.cep} onChange={(e) => setForm({ ...form, cep: e.target.value })} placeholder="CEP (somente números)" inputMode="numeric" /></Field>
          </div>
          <div className="mt-4 flex gap-2">
            <Btn onClick={saveAddr}>Salvar endereço</Btn>
            <Btn variant="ghost" onClick={() => setEditing(false)}>Cancelar</Btn>
          </div>
        </div>
      )}
    </div>
  );

  if (view === 'cv-card' && cvCard) {
    const blocked = cvCard.status === 'BLOCKED';
    return (
      <div className="mx-auto max-w-xl">
        <div className="flex items-center justify-between pb-2">
          <button type="button" onClick={() => setView('menu')} aria-label="Voltar" className="flex h-9 w-9 items-center justify-center rounded-full text-ink/80 transition hover:bg-black/[0.06]"><ChevronLeft size={24} /></button>
          <button type="button" onClick={() => toast('ok', 'Use o cartão virtual para compras online com mais segurança.')} aria-label="Ajuda" className="flex h-9 w-9 items-center justify-center rounded-full border border-black/15 text-ink/60 transition hover:bg-black/[0.06]"><HelpCircle size={18} /></button>
        </div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink">Cartão virtual crédito e débito</h1>
        <div className="mt-5 rounded-2xl bg-[#111] p-6 text-white shadow-card">
          <div className="flex items-start justify-between">
            <span className="flex items-center gap-2"><TreeMark size={26} /></span>
            <span className="flex flex-col items-end"><span className="flex"><span className="h-8 w-8 rounded-full bg-[#eb001b]" /><span className="-ml-3 h-8 w-8 rounded-full bg-[#f79e1b]/90" /></span><span className="mt-1 text-[12px] text-white/80">Gold</span></span>
          </div>
          <p className="mt-5 text-[13px] text-white/65">Nome do titular</p>
          <p className="text-[18px] font-bold uppercase tracking-wide">{cvCard.holderName}</p>
          <p className="mt-4 text-[13px] text-white/65">Número do cartão</p>
          <p className="tabular text-[20px] font-bold tracking-[0.08em]">{cvDetails?.pan || cvCard.maskedPan}</p>
          <div className="mt-4 flex gap-14">
            <span><span className="block text-[13px] text-white/65">Validade</span><span className="tabular text-[18px] font-bold">{String(cvCard.expMonth).padStart(2, '0')}/{String(cvCard.expYear).slice(-2)}</span></span>
            <span><span className="block text-[13px] text-white/65">CVV</span><span className="tabular text-[18px] font-bold">{cvDetails?.cvv || '•••'}</span></span>
          </div>
        </div>
        <button type="button" disabled={!cvDetails} onClick={async () => toast((await copyText((cvDetails?.pan || '').replace(/\s/g, ''))) ? 'ok' : 'err', 'Número do cartão copiado.')} className="mt-5 w-full rounded-2xl bg-tree-600 py-4 text-[16px] font-bold text-white transition hover:bg-tree-700 disabled:opacity-60">Copiar número do cartão</button>
        <div className="mt-5 divide-y divide-black/10">
          <button type="button" onClick={() => { setWalletFrom('cv-card'); setView('cv-wallet'); }} className="flex w-full items-center gap-4 py-5 text-left transition hover:bg-black/[0.01]">
            <Wallet size={26} className="shrink-0 text-ink/70" />
            <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold text-ink">Carteiras digitais</span><span className="block text-[14px] text-ink/55">Adicionar agora</span></span>
            <ChevronRight size={22} className="shrink-0 text-tree-600" />
          </button>
          <button type="button" role="switch" aria-checked={blocked} onClick={cvToggleBlock} className="flex w-full items-center gap-4 py-5 text-left transition hover:bg-black/[0.01]">
            {blocked ? <Lock size={26} className="shrink-0 text-ink/70" /> : <Unlock size={26} className="shrink-0 text-ink/70" />}
            <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold text-ink">Bloqueio temporário</span><span className="block text-[14px] text-ink/55">{blocked ? 'Cartão virtual bloqueado' : 'Cartão virtual desbloqueado'}</span></span>
            <span className={cx('relative h-6 w-11 shrink-0 rounded-full transition', blocked ? 'bg-tree-600' : 'bg-black/15', cvBusy === 'block' && 'opacity-50')}><span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', blocked ? 'left-[22px]' : 'left-0.5')} /></span>
          </button>
        </div>
        <div className="mt-6 flex justify-center pb-6">
          <button type="button" onClick={cvCancel} className={cx('text-[16px] font-bold text-ink underline underline-offset-4', cvBusy === 'cancel' && 'opacity-50')}>Cancelar cartão virtual</button>
        </div>
      </div>
    );
  }

  if (view === 'cv-wallet' && cvCard) return (
    <div className="mx-auto max-w-xl">
      <div className="flex items-center justify-between pb-6">
        <button type="button" onClick={() => setView(walletFrom)} aria-label="Voltar" className="flex h-9 w-9 items-center justify-center rounded-full text-ink/80 transition hover:bg-black/[0.06]"><ChevronLeft size={24} /></button>
        <button type="button" onClick={() => toast('ok', 'Adicione seu cartão 33T Invest ao Google Pay para pagar por aproximação.')} aria-label="Informações" className="flex h-9 w-9 items-center justify-center rounded-full border border-black/15 text-ink/60 transition hover:bg-black/[0.06]"><Info size={18} /></button>
      </div>
      <h1 className="text-[24px] font-semibold leading-snug tracking-tight text-ink">Adicione seus cartões físico e virtual no Google Pay</h1>
      <p className="mt-3 text-[15px] leading-snug text-ink/55">A exclusão dos cartões já adicionados deve ser feito via Google Pay</p>
      <h2 className="mt-10 text-[24px] font-semibold tracking-tight text-ink">Cartão Titular Virtual</h2>
      <p className="mt-2 text-[15px] text-ink/55">Final {(cvCard.maskedPan || '').slice(-4)} - Crédito e Débito</p>
      <div className="mt-5 flex items-center gap-4 rounded-2xl bg-black/[0.04] px-5 py-5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-ink/70 shadow-sm"><Smartphone size={22} /></span>
        <span className="flex-1 text-[16px] text-ink">Celular</span>
        <button type="button" onClick={() => toast('ok', 'Cartão adicionado ao Google Pay (simulado).')} className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#1f1f1f] px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-black">
          Adicionar ao
          <span className="font-bold"><span className="text-[#4285F4]">G</span></span> Pay
        </button>
      </div>
    </div>
  );

  if (view === 'debit-confirm') {
    const now = new Date();
    const due = new Date(now.getFullYear(), now.getMonth() + (now.getDate() >= 10 ? 1 : 0), 10);
    const dueTxt = due.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
    return (
      <div className="mx-auto flex min-h-[78vh] max-w-xl flex-col">
        <div className="flex items-center justify-between pb-2">
          <button type="button" onClick={() => setView('menu')} aria-label="Voltar" className="flex h-9 w-9 items-center justify-center rounded-full text-ink/80 transition hover:bg-black/[0.06]"><ChevronLeft size={24} /></button>
          <button type="button" onClick={() => toast('ok', 'Com o débito automático, a fatura é paga com o saldo da sua conta 33T Invest na data do vencimento.')} aria-label="Ajuda" className="flex h-9 w-9 items-center justify-center rounded-full border border-black/15 text-ink/60 transition hover:bg-black/[0.06]"><HelpCircle size={18} /></button>
        </div>
        <div className="pt-8 text-center">
          <h1 className="mx-auto max-w-sm text-[26px] font-extrabold leading-tight tracking-tight text-ink">Você quer desativar o débito automático?</h1>
          <p className="mx-auto mt-6 max-w-md text-[16px] leading-snug text-ink/60">A partir da próxima fatura, o pagamento não vai ser mais automático.</p>
          <p className="mx-auto mt-6 max-w-md text-[16px] leading-snug text-ink/60">Isso significa que a fatura que vence no dia <b className="text-ink/80">{dueTxt}</b> deverá ser paga por você com o saldo da Carteira 33T Invest ou Pix.</p>
          <p className="mx-auto mt-6 max-w-md text-[16px] leading-snug"><b className="text-ink/80">O débito automático é feito na sua conta 33T Invest:</b><br /><span className="text-ink/60">Agência: 0001<br />Conta corrente: 77388484-0</span></p>
        </div>
        <div className="mt-auto pb-4 pt-10">
          <button type="button" onClick={() => { setAuthFor('debit'); setAuthPw(null); setAuthOpen(true); }} className="w-full rounded-2xl bg-tree-600 py-4 text-[17px] font-bold text-white transition hover:bg-tree-700">Sim, quero desativar</button>
          <button type="button" onClick={() => setView('menu')} className="mx-auto mt-4 block text-[16px] font-semibold text-ink underline underline-offset-4 transition hover:opacity-70">Agora não</button>
        </div>
        {authModal}
      </div>
    );
  }

  if (view === 'atraso') return (
    <div className="mx-auto flex min-h-[78vh] max-w-xl flex-col">
      <button type="button" onClick={() => setView('menu')} aria-label="Voltar" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
      <h1 className="mt-8 text-[26px] font-bold leading-tight tracking-tight text-ink">Evite o bloqueio do cartão com o Débito por atraso</h1>
      <p className="mt-4 text-[17px] leading-snug text-ink/55">Se não pagar a fatura em dia, podemos debitar o valor mínimo, o total ou a entrada do parcelamento.</p>
      <button type="button" onClick={() => setAtrasoInfo(true)} className="mt-6 self-start rounded-full bg-black/[0.05] px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-black/10">Entenda mais</button>
      <div className="mt-auto pb-4 pt-16">
        <h2 className="text-[20px] font-semibold leading-snug tracking-tight text-ink">Conta autorizada por prazo indeterminado</h2>
        <p className="mt-2 text-[14px] leading-snug text-ink/55">A ordem do débito inicia pelo saldo da Conta 33T Invest e depois da Conta Salário, se houver</p>
        <div className={cx('mt-4 flex items-center gap-4 rounded-2xl border-2 px-5 py-4 transition', atrasoOn ? 'border-tree-600' : 'border-black/15')}>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] text-ink">Ag 0001</span>
            <span className="block text-[19px] font-semibold text-ink">Cc. 77388484-0</span>
            <span className="block text-[14px] text-ink/55">{atrasoOn ? 'Ativado' : 'Desativado'}</span>
          </span>
          <button type="button" role="switch" aria-checked={atrasoOn} onClick={() => { const n = !atrasoOn; setAtrasoOn(n); n ? localStorage.removeItem('tree.latedebit') : localStorage.setItem('tree.latedebit', 'off'); toast('ok', n ? 'Débito por atraso ativado.' : 'Débito por atraso desativado.'); }} className={cx('relative h-7 w-[52px] shrink-0 rounded-full transition', atrasoOn ? 'bg-tree-600' : 'bg-black/15')}><span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all', atrasoOn ? 'left-[26px]' : 'left-1')} /></button>
        </div>
      </div>
      {atrasoInfo && (
        <div className="fixed inset-0 z-[90] flex items-end bg-black/55" role="dialog" aria-modal="true" aria-label="Débito por atraso: o que é">
          <div className="mx-auto max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white px-6 pb-8 pt-4">
            <div className="mx-auto h-1 w-16 rounded-full bg-black/10" />
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => setAtrasoInfo(false)} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
            </div>
            <h2 className="mt-2 text-[24px] font-bold leading-tight tracking-tight text-ink">Débito por atraso: o que é e por que pode ser bom pra você</h2>
            <div className="mt-8 space-y-8">
              {[
                { icon: CreditCard, t: 'Evita mais juros e restrições', d: 'Se não pagar a fatura em dia, o Débito por atraso evita maiores encargos por atraso e restrições no seu nome.' },
                { icon: DollarSign, t: 'A cobrança é automática', d: 'Para manter a fatura em dia, tentamos debitar até o valor mínimo, a entrada do parcelamento, se elegível, ou até o valor total da fatura.' },
                { icon: Repeat, t: 'A cobrança é feita no saldo', d: 'Fazemos cobranças parciais ou totais até atingir o valor necessário. Juros por atraso continuam incidindo sobre o valor em aberto, se houver.' },
              ].map((b) => (
                <div key={b.t} className="flex gap-4">
                  <b.icon size={26} className="mt-1 shrink-0 text-ink/75" />
                  <span><span className="block text-[17px] font-semibold text-ink">{b.t}</span><span className="mt-1 block text-[15px] leading-snug text-ink/55">{b.d}</span></span>
                </div>
              ))}
            </div>
            <div className="mt-10 flex gap-4 rounded-2xl bg-black/[0.04] p-5">
              <AlertTriangle size={24} className="mt-0.5 shrink-0 text-ink/75" />
              <p className="text-[15px] leading-snug text-ink/80">O Débito por atraso <b>não substitui</b> o Débito Automático. Se ativo, sua fatura será paga no vencimento, se houver saldo.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (view === 'dolar') {
    const fx = (v: number) => `R$ ${v.toFixed(4).replace('.', ',')}`;
    const day = (back: number) => new Date(Date.now() - back * 86400000);
    const dm = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    const dmy = (d: Date) => d.toLocaleDateString('pt-BR');
    const base = [6.1298, 6.1033, 6.0477, 5.9626, 5.9626, 5.9626, 5.9231];
    const hist = Array.from({ length: 30 }, (_, i) => base[i] ?? 5.92 + 0.12 * Math.sin((i - 5) * 0.6) + 0.015 * (i % 3));
    const rows = hist.slice(1, dolarAll ? hist.length : 7);
    return (
      <div className="mx-auto max-w-xl">
        <div className="flex items-center justify-between pb-4">
          <button type="button" onClick={() => setView('menu')} aria-label="Voltar" className="flex h-9 w-9 items-center justify-center rounded-full text-ink/80 transition hover:bg-black/[0.06]"><ChevronLeft size={24} /></button>
          <button type="button" onClick={() => toast('ok', 'Cotação comercial do dólar, atualizada diariamente (simulado).')} aria-label="Ajuda" className="flex h-9 w-9 items-center justify-center rounded-full border border-black/15 text-ink/60 transition hover:bg-black/[0.06]"><HelpCircle size={18} /></button>
        </div>
        <h1 className="text-[30px] font-bold tracking-tight text-ink">Cotação do dólar</h1>
        <p className="mt-2 text-[16px] text-ink/60">Confira a atualização diária da cotação do dólar.</p>
        <div className="mt-6 rounded-2xl bg-tree-600 px-5 py-6 text-center text-white">
          <p className="text-[16px] font-semibold">Dólar</p>
          <p className="mt-2 text-[34px] font-bold tracking-tight">{fx(hist[0])}</p>
          <p className="mt-2 text-[14px] text-white/85">Última atualização em {dm(day(1))}</p>
        </div>
        <div className="mt-8 flex items-end justify-between">
          <p className="text-[18px] font-bold tracking-tight text-ink">Recentes</p>
          {!dolarAll && <button type="button" onClick={() => setDolarAll(true)} className="text-[16px] font-medium text-ink/80 underline underline-offset-4 transition hover:opacity-70">Ver todo histórico</button>}
        </div>
        <div className="mt-2 divide-y divide-black/10 pb-6">
          {rows.map((v, i) => (
            <div key={i} className="flex items-center justify-between py-4">
              <span className="text-[16px] text-ink/60">{dmy(day(i + 2))}</span>
              <span className="text-[16px] font-semibold text-ink/80">{fx(v)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view === 'tarifas') return (
    <div className="mx-auto min-h-[78vh] max-w-xl">
      <button type="button" onClick={() => setView('menu')} aria-label="Voltar" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
      <h1 className="mt-8 text-[28px] font-bold tracking-tight text-ink">Extrato Anual de Tarifas</h1>
      <p className="mt-4 text-[17px] text-ink/55">Você não teve extrato neste ano.</p>
    </div>
  );

  if (view === 'ctp-card') {
    const last4 = (cvCard?.maskedPan || '').slice(-4);
    return (
      <div className="mx-auto flex min-h-[78vh] max-w-xl flex-col">
        <div className="flex items-center gap-4 pb-2">
          <button type="button" onClick={() => { setView('menu'); setCtpIntro(true); }} aria-label="Voltar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.08]"><div className="h-full w-2/5 rounded-full bg-tree-600" /></div>
          <button type="button" onClick={() => setView('menu')} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
        </div>
        <h1 className="mt-6 text-[26px] font-bold leading-tight tracking-tight text-ink">Escolha o cartão que deseja cadastrar no Click to Pay</h1>
        <div className="mt-auto pt-10">
          <button type="button" onClick={() => setCtpSel((v) => !v)} className={cx('flex w-full items-center gap-4 rounded-2xl px-5 py-6 text-left transition', ctpSel ? 'border-2 border-tree-600 bg-white' : 'bg-black/[0.04]')}>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm"><span className="flex"><span className="h-5 w-5 rounded-full bg-[#eb001b]" /><span className="-ml-2 h-5 w-5 rounded-full bg-[#f79e1b]/90" /></span></span>
            <span className="min-w-0 flex-1">
              <span className="inline-block rounded-full bg-ink px-3 py-1 text-[11px] font-bold tracking-wide text-white">RECOMENDADO</span>
              <span className="mt-1 block text-[17px] font-medium text-ink">Virtual</span>
              <span className="block text-[15px] text-ink/55">Cartão com final {last4}</span>
            </span>
            <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition', ctpSel ? 'bg-tree-600' : 'bg-white shadow')}>{ctpSel && <span className="h-2.5 w-2.5 rounded-full bg-white" />}</span>
          </button>
          <button type="button" disabled={!ctpSel} onClick={() => setView('ctp-confirm')} className={cx('relative mt-6 flex w-full items-center justify-center rounded-full py-4 text-[17px] font-semibold transition', ctpSel ? 'bg-ink text-white hover:bg-ink/90' : 'bg-black/[0.05] text-ink/40')}>Continuar<ArrowRight size={20} className="absolute right-8" /></button>
        </div>
      </div>
    );
  }

  if (view === 'ctp-confirm') return (
    <div className="mx-auto flex min-h-[78vh] max-w-xl flex-col">
      <div className="flex items-center gap-4 pb-2">
        <button type="button" onClick={() => setView('ctp-card')} aria-label="Voltar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.08]"><div className="h-full w-3/4 rounded-full bg-tree-600" /></div>
        <button type="button" onClick={() => setView('menu')} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
      </div>
      <h1 className="mt-6 text-[26px] font-bold leading-tight tracking-tight text-ink">Confirme seus dados de e-mail e telefone</h1>
      <p className="mt-4 text-[17px] leading-snug text-ink/55">Os dados cadastrados serão usados no Click to Pay com segurança biométrica</p>
      <div className="mt-12 border-b border-black/10 pb-4"><p className="text-[15px] text-ink/50">E-mail</p><p className="mt-1 text-[16px] text-ink">{user?.email || 'rossbrasilsc@gmail.com'}</p></div>
      <div className="mt-5 border-b border-black/10 pb-4"><p className="text-[15px] text-ink/50">Telefone</p><p className="mt-1 text-[16px] text-ink">{user?.phone || '+55 47 99942-8657'}</p></div>
      <div className="mt-auto pb-4 pt-12">
        <label className="flex cursor-pointer items-start gap-3">
          <button type="button" role="checkbox" aria-checked={ctpTerms} onClick={() => setCtpTerms((v) => !v)} className={cx('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition', ctpTerms ? 'border-tree-600 bg-tree-600 text-white' : 'border-black/20 bg-white')}>{ctpTerms && <Check size={16} />}</button>
          <span className="text-[15px] leading-snug text-ink/70">Aceito os <b className="text-ink underline underline-offset-2">Termos e condições</b> do Click to Pay e a <b className="text-ink underline underline-offset-2">Política de privacidade</b>.</span>
        </label>
        <button type="button" disabled={!ctpTerms} onClick={() => { toast('ok', 'Cartão cadastrado no Click to Pay (simulado).'); setView('menu'); }} className={cx('relative mt-6 flex w-full items-center justify-center rounded-full py-4 text-[17px] font-semibold transition', ctpTerms ? 'bg-ink text-white hover:bg-ink/90' : 'bg-black/[0.05] text-ink/40')}>Confirmar<ArrowRight size={20} className="absolute right-8" /></button>
      </div>
    </div>
  );

  if (view === 'mc-card') {
    const last4 = (cvCard?.maskedPan || '').slice(-4);
    return (
      <div className="mx-auto flex min-h-[78vh] max-w-xl flex-col">
        <div className="flex items-center gap-4 pb-2">
          <button type="button" onClick={() => { setView('menu'); setMcIntro(true); }} aria-label="Voltar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.08]"><div className="h-full w-2/5 rounded-full bg-tree-600" /></div>
          <button type="button" onClick={() => setView('menu')} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
        </div>
        <h1 className="mt-6 text-[26px] font-bold leading-tight tracking-tight text-ink">Escolha o cartão que deseja cadastrar uma chave de acesso</h1>
        <div className="mt-auto pt-10">
          <button type="button" onClick={() => setMcSel((v) => !v)} className={cx('flex w-full items-center gap-4 rounded-2xl px-5 py-6 text-left transition', mcSel ? 'border-2 border-tree-600 bg-white' : 'bg-black/[0.04]')}>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm"><span className="flex"><span className="h-5 w-5 rounded-full bg-[#eb001b]" /><span className="-ml-2 h-5 w-5 rounded-full bg-[#f79e1b]/90" /></span></span>
            <span className="min-w-0 flex-1">
              <span className="inline-block rounded-full bg-ink px-3 py-1 text-[11px] font-bold tracking-wide text-white">RECOMENDADO</span>
              <span className="mt-1 block text-[17px] font-medium text-ink">Virtual</span>
              <span className="block text-[15px] text-ink/55">Cartão com final {last4}</span>
            </span>
            <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition', mcSel ? 'bg-tree-600' : 'bg-white shadow')}>{mcSel && <span className="h-2.5 w-2.5 rounded-full bg-white" />}</span>
          </button>
          <button type="button" disabled={!mcSel} onClick={() => setView('mc-confirm')} className={cx('relative mt-6 flex w-full items-center justify-center rounded-full py-4 text-[17px] font-semibold transition', mcSel ? 'bg-ink text-white hover:bg-ink/90' : 'bg-black/[0.05] text-ink/40')}>Continuar<ArrowRight size={20} className="absolute right-8" /></button>
        </div>
      </div>
    );
  }

  if (view === 'mc-confirm') {
    const email = user?.email || 'rossbrasilsc@gmail.com';
    const phone = user?.phone || '+55 47 99942-8657';
    const [u, dom] = email.split('@');
    const masked = u.length > 2 ? `${u[0]}*****${u[u.length - 1]}@${dom}` : email;
    return (
      <div className="mx-auto flex min-h-[78vh] max-w-xl flex-col">
        <div className="flex items-center gap-4 pb-2">
          <button type="button" onClick={() => setView('mc-card')} aria-label="Voltar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.08]"><div className="h-full w-3/4 rounded-full bg-tree-600" /></div>
          <button type="button" onClick={() => setView('menu')} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
        </div>
        <h1 className="mt-6 text-[26px] font-bold leading-tight tracking-tight text-ink">Confirme seu e-mail e telefone</h1>
        <p className="mt-4 text-[17px] leading-snug text-ink/55">Esses dados serão usados na criação da sua chave de acesso (biometria ou PIN do dispositivo)</p>
        <div className="mt-12 border-b border-black/10 pb-4"><p className="text-[15px] text-ink/50">E-mail</p><p className="mt-1 text-[16px] text-ink">{email}</p></div>
        <div className="mt-5 border-b border-black/10 pb-4"><p className="text-[15px] text-ink/50">Telefone</p><p className="mt-1 text-[16px] text-ink">{phone}</p></div>
        <div className="mt-auto pb-4 pt-12">
          <label className="flex cursor-pointer items-start gap-3">
            <button type="button" role="checkbox" aria-checked={mcTerms} onClick={() => setMcTerms((v) => !v)} className={cx('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition', mcTerms ? 'border-tree-600 bg-tree-600 text-white' : 'border-black/20 bg-white')}>{mcTerms && <Check size={16} />}</button>
            <span className="text-[15px] leading-snug text-ink/70">Aceito os <b className="text-ink underline underline-offset-2">Termos e Condições</b> e <b className="text-ink underline underline-offset-2">Política de Privacidade</b> para o uso da Chave de Acesso de Pagamento Mastercard</span>
          </label>
          <button type="button" disabled={!mcTerms} onClick={() => setMcPass(true)} className={cx('relative mt-6 flex w-full items-center justify-center rounded-full py-4 text-[17px] font-semibold transition', mcTerms ? 'bg-ink text-white hover:bg-ink/90' : 'bg-black/[0.05] text-ink/40')}>Confirmar<ArrowRight size={20} className="absolute right-8" /></button>
        </div>

        {mcPass && !mcCreating && (
          <div className="fixed inset-0 z-[90] flex flex-col bg-black/60" role="dialog" aria-modal="true" aria-label="Criar uma chave de acesso">
            <div className="flex items-center gap-4 px-5 pt-5 text-white/90"><X size={20} /><span className="text-[15px]">verify.mastercard.com</span></div>
            <div className="flex flex-1 items-center justify-center"><span className="flex"><span className="h-24 w-24 rounded-full bg-[#eb001b]/70" /><span className="-ml-10 h-24 w-24 rounded-full bg-[#f79e1b]/60" /></span></div>
            <div className="mx-auto w-full max-w-xl rounded-t-3xl bg-[#eef0fa] px-6 pb-8 pt-7">
              <svg viewBox="0 0 48 24" className="mx-auto h-6 w-12" aria-hidden><circle cx="14" cy="12" r="8" fill="none" stroke="#4285F4" strokeWidth="5" /><rect x="22" y="9" width="16" height="6" rx="1" fill="#34a853" /><rect x="30" y="9" width="4" height="10" fill="#ea4335" /></svg>
              <p className="mt-4 text-center text-[24px] font-semibold text-[#1f1f1f]">Criar uma chave de acesso</p>
              <p className="mt-3 text-center text-[15px] text-[#444746]">Essa chave de acesso será usada para <b>mastercard.com</b></p>
              <div className="mt-6 flex items-center gap-3 rounded-2xl bg-[#e1e3f2] px-5 py-4"><UserRound size={22} className="shrink-0 text-[#444746]" /><span className="truncate text-[16px] text-[#1f1f1f]">{masked}</span></div>
              <div className="mt-6 flex items-center justify-between">
                <button type="button" onClick={() => setMcPass(false)} className="text-[15px] font-semibold text-[#3b5bd0] transition hover:opacity-70">Cancelar</button>
                <button type="button" onClick={() => { setMcCreating(true); setTimeout(() => { setMcCreating(false); setMcPass(false); setView('menu'); toast('ok', 'Chave de Acesso de Pagamento Mastercard criada (simulado).'); }, 2200); }} className="rounded-full bg-[#3b5bd0] px-7 py-3 text-[15px] font-semibold text-white transition hover:bg-[#30489f]">Continuar</button>
              </div>
              <div className="mt-6 flex items-center gap-3 border-t border-black/10 pt-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-gold-300">{(email[0] || 'u').toUpperCase()}</span>
                <span className="min-w-0 flex-1 text-[13px] leading-snug text-[#444746]"><span className="block truncate">{email}</span>O bloqueio de tela será usado para criptografar seus dados</span>
                <ChevronRight size={18} className="shrink-0 rotate-90 text-[#444746]" />
              </div>
            </div>
          </div>
        )}

        {mcCreating && (
          <div className="fixed inset-0 z-[92] flex flex-col bg-[#f6f7f9]" role="dialog" aria-modal="true" aria-label="Criando chave-passe">
            <div className="flex items-center gap-4 px-5 pt-5 text-ink/80"><X size={20} /><span className="text-[15px]">verify.mastercard.com</span></div>
            <div className="flex flex-1 flex-col items-center justify-center pb-24">
              <span className="flex"><span className="h-24 w-24 rounded-full bg-[#f79e1b]" /><span className="-ml-10 h-24 w-24 rounded-full bg-[#eb001b] mix-blend-multiply" /></span>
              <p className="mt-10 text-[22px] text-ink/90">Criando chave-passe...</p>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (view === 'debit-done') return (
    <div className="mx-auto flex min-h-[78vh] max-w-xl flex-col">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <h1 className="max-w-sm text-[27px] font-extrabold leading-tight tracking-tight text-ink">Débito automático desativado</h1>
        <p className="mt-6 max-w-sm text-[16px] leading-snug text-ink/60">A partir de agora, o pagamento da sua fatura terá que ser realizado por você, utilizando o saldo da carteira ou pix.</p>
        <p className="mt-5 max-w-sm text-[16px] leading-snug text-ink/60">Você pode ativar o débito automático novamente quando quiser.</p>
      </div>
      <button type="button" onClick={() => setView('menu')} className="mb-4 w-full rounded-2xl bg-tree-600 py-4 text-[17px] font-bold text-white transition hover:bg-tree-700">Ok, entendi</button>
    </div>
  );

  if (view === 'bloqueado') return (
    <div className="mx-auto flex min-h-[78vh] max-w-xl flex-col">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <svg viewBox="0 0 220 160" className="h-44 w-60" aria-hidden>
          <g transform="rotate(-12 95 85)">
            <rect x="45" y="40" width="100" height="120" rx="14" fill="#1e7a52" />
            <rect x="60" y="56" width="22" height="22" rx="6" fill="#f1f5f9" />
            <path d="M96 58a14 14 0 0 1 0 18M103 54a21 21 0 0 1 0 26" stroke="#eaf5ef" strokeWidth="3.5" fill="none" strokeLinecap="round" />
          </g>
          <path d="M196 38c8 2 7 12 0 14 6 4 4 13-3 14 4 5-1 12-8 11l-42 8c-14 3-26-2-33-12-5-7-4-15 2-20l34-26c6-4 13-3 16 2 3 4 1 9-3 13l-8 7z" fill="#fcd1b0" />
          <path d="M118 86c-8 7-7 18 1 25 7 6 18 7 27 2l20-10c6-3 8-9 5-14-3-6-10-7-16-4z" fill="#fcd1b0" />
          <ellipse cx="121" cy="105" rx="9" ry="7" fill="#e58a4e" transform="rotate(-20 121 105)" />
          <path d="M152 118c-6 6-2 15 6 15 6 0 10-5 9-11" fill="#fcd1b0" />
        </svg>
        <h1 className="mt-10 max-w-md text-[27px] font-extrabold leading-tight tracking-tight text-ink">Opa! Você não pode seguir com essa solicitação</h1>
        <p className="mt-4 max-w-sm text-[16px] leading-snug text-ink/60">Seu cartão está bloqueado, e por isso, não pode realizar essa ação.</p>
      </div>
      <button type="button" onClick={() => setView('menu')} className="mb-4 w-full rounded-2xl bg-tree-600 py-4 text-[17px] font-bold text-white transition hover:bg-tree-700">Ok, entendi</button>
    </div>
  );

  if (view === 'vencimento') {
    const nextChange = new Date(Date.now() + 90 * 86400000).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
    return (
      <div className="mx-auto flex min-h-[72vh] max-w-xl flex-col">
        <button type="button" onClick={() => setView('menu')} aria-label="Voltar" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/[0.06] text-ink/80 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
        <h1 className="mt-8 text-[26px] font-bold leading-tight tracking-tight text-ink">Escolha o dia para o vencimento da fatura</h1>
        <p className="mt-4 text-[17px] leading-snug text-ink/55">O vencimento da fatura deste cartão e seus adicionais está programado para todo dia 10.</p>
        <div className="mt-8 flex flex-wrap gap-4">
          {[1, 5, 10, 15, 20, 25].map((d) => (
            <button key={d} type="button" onClick={() => setVDay(d)} className={cx('flex h-16 w-16 items-center justify-center rounded-full text-[18px] transition', vDay === d ? 'bg-ink font-semibold text-white' : 'bg-black/[0.05] text-ink hover:bg-black/10')}>{d}</button>
          ))}
        </div>
        <div className="mt-auto pt-10">
          <button type="button" disabled={!vDay} onClick={() => setVSheet(true)} className={cx('relative flex w-full items-center justify-center rounded-full py-4 text-[17px] font-semibold transition', vDay ? 'bg-ink text-white hover:bg-ink/90' : 'bg-black/[0.05] text-ink/40')}>Confirmar datas<ArrowRight size={20} className="absolute right-8" /></button>
        </div>

        {vSheet && (
          <div className="fixed inset-0 z-[90] flex items-end bg-black/55" role="dialog" aria-modal="true" aria-label="Informação importante">
            <div className="mx-auto w-full max-w-xl rounded-t-3xl bg-white px-6 pb-8 pt-4">
              <div className="mx-auto h-1 w-16 rounded-full bg-black/10" />
              <div className="mt-4 flex justify-end">
                <button type="button" onClick={() => setVSheet(false)} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
              </div>
              <h2 className="mt-2 text-[24px] font-bold tracking-tight text-ink">Informação importante</h2>
              <p className="mt-3 text-[17px] leading-snug text-ink/55">Ao confirmar, a nova data passa a valer na próxima fatura e só pode ser alterada novamente daqui 90 dias.</p>
              <div className="mt-7 flex items-center gap-4">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-black/[0.05] text-ink"><Calendar size={24} /></span>
                <span><span className="block text-[15px] text-ink/55">Nova data de vencimento</span><span className="block text-[16px] text-ink">todo dia {vDay}</span></span>
              </div>
              <button type="button" onClick={() => { setVSheet(false); setVError(true); }} className="mt-8 w-full rounded-full bg-ink py-4 text-[16px] font-bold text-white transition hover:bg-ink/90">Confirmar</button>
              <button type="button" onClick={() => setVSheet(false)} className="mt-2 w-full py-3 text-[16px] font-semibold text-ink transition hover:opacity-70">Cancelar</button>
            </div>
          </div>
        )}

        {vError && (
          <div className="fixed inset-0 z-[90] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Não é possível alterar a data">
            <div className="flex-1 overflow-y-auto">
              <div className="bg-[#fdeeee] pb-16">
                <div className="mx-auto w-full max-w-xl px-6 pt-6">
                  <div className="flex justify-end">
                    <button type="button" onClick={() => { setVError(false); setView('menu'); setVDay(null); }} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
                  </div>
                  <AlertTriangle size={30} className="mt-6 text-orange-500" />
                  <h2 className="mt-4 text-[26px] font-bold leading-tight tracking-tight text-ink">Não é possível alterar a data neste momento</h2>
                  <p className="mt-4 text-[17px] leading-snug text-ink/55">Você vai poder alterar a data de vencimento da sua fatura novamente a partir do dia {nextChange}.</p>
                </div>
              </div>
              <div className="mx-auto w-full max-w-xl px-6 pt-8">
                <p className="text-[20px] font-bold tracking-tight text-ink">O que fazer agora?</p>
                <button type="button" onClick={() => { setVError(false); setView('menu'); setVDay(null); }} className="mt-5 flex w-full items-center gap-4 rounded-2xl bg-black/[0.04] px-4 py-4 text-left transition hover:bg-black/[0.07]">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/[0.06] text-ink"><Undo2 size={20} /></span>
                  <span className="flex-1 text-[16px] text-ink">Voltar para o início</span>
                  <ChevronRight size={20} className="shrink-0 text-ink/60" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const items: Item[] = [
    { icon: UserRound, label: 'Meus dados', onClick: () => setView('dados') },
    { icon: CreditCard, label: 'Cartão virtual', sub: 'Função crédito', onClick: () => { setAuthPw(null); setAuthOpen(true); } },
    { icon: Calendar, label: 'Alterar data de vencimento da fatura', onClick: () => { setVDay(null); setVSheet(false); setVError(false); setView('vencimento'); } },
    { icon: Ban, label: 'Bloqueio por perda ou roubo', onClick: async () => {
      try {
        const cards: any[] = await get('/cards');
        const active = (cards || []).filter((c) => c.status !== 'CANCELED');
        if (active.length && active.every((c) => c.status === 'BLOCKED')) { setView('bloqueado'); return; }
      } catch { /* segue para a tela de cartões */ }
      nav('/cartoes');
    } },
    { icon: Copy, label: 'Solicitar 2ª via do cartão', onClick: async () => {
      try {
        const cards: any[] = await get('/cards');
        const active = (cards || []).filter((c) => c.status !== 'CANCELED');
        if (active.length && active.every((c) => c.status === 'BLOCKED')) { setView('bloqueado'); return; }
      } catch { /* mantém o aviso padrão */ }
      toast('ok', 'Solicite a 2ª via do cartão pela tela de Cartões.');
    } },
    { icon: Wallet, label: 'Carteiras digitais', onClick: async () => {
      try {
        const cards: any[] = await get('/cards');
        const vc = (cards || []).find((c) => c.kind === 'VIRTUAL' && c.status !== 'CANCELED');
        if (!vc) { toast('err', 'Você ainda não tem um cartão virtual. Crie um na tela de Cartões.'); nav('/cartoes'); return; }
        setCvCard(vc); setWalletFrom('menu'); setView('cv-wallet');
      } catch (e: any) { toast('err', e?.message || 'Não foi possível carregar o cartão.'); }
    } },
    { icon: CreditCard, label: 'Débito automático', onClick: () => { if (!autoDebit) { localStorage.removeItem('tree.autodebit'); setAutoDebit(true); toast('ok', 'Débito automático ativado novamente.'); return; } setView('debit-confirm'); } },
    { icon: Repeat, label: 'Débito por Atraso', onClick: () => { setAtrasoInfo(false); setView('atraso'); } },
    { icon: DollarSign, label: 'Cotação do dólar', onClick: () => { setDolarAll(false); setView('dolar'); } },
    { icon: Plane, label: 'Aviso viagem', sub: 'Transação no Exterior', toggle: true },
    { icon: Mail, label: 'Extrato Anual de Tarifas', sub: 'Tarifas, juros e encargos', badge: 'Novo', onClick: () => setView('tarifas') },
    { icon: Wifi, label: 'Click to Pay', badge: 'Novo', onClick: async () => {
      try {
        const cards: any[] = await get('/cards');
        const vc = (cards || []).find((c) => c.kind === 'VIRTUAL' && c.status !== 'CANCELED');
        if (!vc) { toast('err', 'Você ainda não tem um cartão virtual. Crie um na tela de Cartões.'); nav('/cartoes'); return; }
        setCvCard(vc); setCtpSel(false); setCtpTerms(false); setCtpIntro(true);
      } catch (e: any) { toast('err', e?.message || 'Não foi possível carregar o cartão.'); }
    } },
    { icon: Fingerprint, label: 'Chave de Acesso de Pagamento Mastercard', badge: 'Novo', onClick: async () => {
      try {
        const cards: any[] = await get('/cards');
        const vc = (cards || []).find((c) => c.kind === 'VIRTUAL' && c.status !== 'CANCELED');
        if (!vc) { toast('err', 'Você ainda não tem um cartão virtual. Crie um na tela de Cartões.'); nav('/cartoes'); return; }
        setCvCard(vc); setMcSel(false); setMcTerms(false); setMcPass(false); setMcCreating(false); setMcIntro(true);
      } catch (e: any) { toast('err', e?.message || 'Não foi possível carregar o cartão.'); }
    } },
  ];

  return (
    <div className="mx-auto max-w-xl">
      <Head title="Configurar" onBack={() => nav(-1)} />
      <div className="space-y-3">
        {items.map((it) => {
          const inner = (
            <>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-black/15 text-ink/70"><it.icon size={21} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] leading-snug text-ink">{it.label}</span>
                {it.sub && <span className="block text-[13px] text-ink/50">{it.sub}</span>}
              </span>
              {it.badge && <span className="shrink-0 rounded-md bg-sky-500 px-3 py-1 text-[12px] font-semibold text-white">{it.badge}</span>}
              {it.toggle
                ? <span className={cx('relative h-6 w-11 shrink-0 rounded-full transition', travel ? 'bg-tree-600' : 'bg-black/15')}><span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', travel ? 'left-[22px]' : 'left-0.5')} /></span>
                : <ChevronRight size={20} className="shrink-0 text-tree-600" />}
            </>
          );
          const cls = 'flex w-full items-center gap-4 rounded-2xl bg-white px-4 py-4 text-left shadow-sm ring-1 ring-black/[0.03] transition hover:bg-black/[0.01]';
          return it.toggle
            ? <button key={it.label} type="button" role="switch" aria-checked={travel} onClick={() => { setTravel((v) => { const n = !v; toast('ok', n ? 'Aviso viagem ativado: transações no exterior liberadas.' : 'Aviso viagem desativado.'); return n; }); }} className={cls}>{inner}</button>
            : <button key={it.label} type="button" onClick={it.onClick} className={cls}>{inner}</button>;
        })}
      </div>
      {authModal}
      {mcIntro && (
        <div className="fixed inset-0 z-[90] flex items-end bg-black/55" role="dialog" aria-modal="true" aria-label="Chave de Acesso de Pagamento Mastercard">
          <div className="mx-auto max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-[#ededee] px-5 pb-5 pt-4">
            <div className="flex justify-end">
              <button type="button" onClick={() => setMcIntro(false)} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
            </div>
            <span className="mt-4 flex h-20 w-20 items-center justify-center rounded-2xl bg-black/[0.07] text-ink"><Fingerprint size={36} strokeWidth={1.5} /></span>
            <h2 className="mt-5 text-[26px] font-bold leading-tight tracking-tight text-ink">Chave de Acesso de Pagamento Mastercard</h2>
            <p className="mt-3 text-[17px] leading-snug text-ink/55">Cadastre uma chave de acesso e finalize suas compras online com mais rapidez e segurança</p>
            <div className="mt-5 rounded-3xl bg-white p-6">
              <p className="text-[20px] font-bold tracking-tight text-ink">Como funciona</p>
              <div className="mt-6 space-y-7">
                {[
                  'Você cadastra uma chave de acesso (biometria ou PIN do dispositivo) para finalizar compras online com seu 33T Invest Card',
                  'Assim, você não precisa usar senhas ou outros dados pessoais.',
                  'Com isso, você tem mais segurança na hora de usar seus cartões.',
                  'Esse serviço é uma parceria 33T Invest com a Mastercard, a bandeira do nosso cartão',
                ].map((t) => (
                  <div key={t} className="flex gap-4"><Check size={24} className="mt-0.5 shrink-0 text-ink" /><p className="text-[15.5px] leading-snug text-ink/80">{t}</p></div>
                ))}
              </div>
            </div>
            <button type="button" onClick={() => { setMcIntro(false); setView('mc-card'); }} className="relative mt-4 flex w-full items-center justify-center rounded-full bg-ink py-4 text-[17px] font-semibold text-white transition hover:bg-ink/90">Cadastrar chave de acesso<ArrowRight size={20} className="absolute right-8" /></button>
          </div>
        </div>
      )}
      {ctpIntro && (
        <div className="fixed inset-0 z-[90] flex items-end bg-black/55" role="dialog" aria-modal="true" aria-label="Click to Pay">
          <div className="mx-auto max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-[#ededee] px-4 pb-5 pt-4">
            <div className="flex justify-end">
              <button type="button" onClick={() => setCtpIntro(false)} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
            </div>
            <div className="relative mt-3 flex h-[420px] flex-col justify-end overflow-hidden rounded-3xl bg-gradient-to-br from-tree-500 via-tree-700 to-[#11291c] p-6">
              <span className="absolute left-10 top-16 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
              <span className="absolute right-6 top-28 h-28 w-28 rounded-full bg-gold-400/20 blur-xl" />
              <h2 className="text-[26px] font-bold leading-tight text-white">Cadastre seu cartão no Click to Pay</h2>
              <p className="mt-3 text-[18px] leading-snug text-white/90">Faça compras online com mais rapidez e segurança</p>
            </div>
            <div className="mt-3 rounded-3xl bg-white p-6">
              <p className="text-[20px] font-bold tracking-tight text-ink">Como funciona:</p>
              <div className="mt-5 space-y-6">
                <div className="flex gap-4"><CreditCard size={26} className="mt-1 shrink-0 text-ink/75" /><p className="text-[15.5px] leading-snug text-ink/80">Cadastre seu cartão de crédito ou débito no Click to Pay e pague suas compras com um único clique</p></div>
                <div className="flex gap-4"><Lock size={26} className="mt-1 shrink-0 text-ink/75" /><p className="text-[15.5px] leading-snug text-ink/80">Assim você não precisa digitar os dados do cartão a cada compra, com a segurança da Mastercard</p></div>
              </div>
            </div>
            <button type="button" onClick={() => { setCtpIntro(false); setView('ctp-card'); }} className="relative mt-4 flex w-full items-center justify-center rounded-full bg-ink py-4 text-[17px] font-semibold text-white transition hover:bg-ink/90">Cadastrar no Click to Pay<ArrowRight size={20} className="absolute right-8" /></button>
          </div>
        </div>
      )}
    </div>
  );
}
