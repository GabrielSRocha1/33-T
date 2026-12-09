import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, ChevronRight, Copy, DollarSign, Download, FileText, HelpCircle, Landmark, PiggyBank, QrCode, Search, Share2, TrendingUp, Wallet, X, Zap } from 'lucide-react';
import { get, post } from '../api/client';
import { brl, copyText } from '../lib';
import { Btn, cx, TreeMark, useToast } from '../ui';
import { QrSvg } from './Pay';

const CAP = 50000; // Teto do Limite Extra: R$ 500,00 (em centavos)
const money = (cents: number) => brl(cents);
export const metaKey = (id: string) => `tree.cardmeta.${id}`;
export const readMeta = (id: string) => { try { const v = Number(localStorage.getItem(metaKey(id))); return v > 0 ? v : 0; } catch { return 0; } };

function BigMoney({ value, onChange, danger }: { value: number; onChange: (v: number) => void; danger?: boolean }) {
  return (
    <input
      autoFocus
      inputMode="numeric"
      value={money(value)}
      onChange={(e) => onChange(Math.min(Number(e.target.value.replace(/\D/g, '') || 0), 100_000_000_00))}
      className={cx('w-full bg-transparent text-[34px] font-bold leading-none tracking-tight outline-none', danger ? 'text-red-600' : 'text-ink')}
      aria-label="Valor"
    />
  );
}

function Frame({ onBack, onClose, progress, children, footer, bg = 'bg-white' }: { onBack?: () => void; onClose: () => void; progress?: number; children: React.ReactNode; footer?: React.ReactNode; bg?: string }) {
  return createPortal(
    <div className={cx('fixed inset-0 z-[82] flex flex-col', bg)} role="dialog" aria-modal="true">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="flex items-center gap-3 pt-[max(env(safe-area-inset-top),1.75rem)]">
          <button type="button" onClick={onBack ?? onClose} aria-label="Voltar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10">{onBack ? <ArrowLeft size={20} /> : <X size={20} />}</button>
          {progress !== undefined && <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-tree-600 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} /></div>}
          {progress !== undefined && <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><X size={20} /></button>}
        </div>
        <div className="flex-1 overflow-y-auto pt-7">{children}</div>
        {footer && <div className="pt-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// Hub "Quero mais limite" — resumo do limite/meta e as ações que aumentam o limite (o Cofrinho é uma delas).
export function QueroMaisLimite({ card, open, onClose, onTarget, onCofrinho }: { card: any; open: boolean; onClose: () => void; onTarget: () => void; onCofrinho: () => void }) {
  const toast = useToast();
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    setIncomeOpen(false); setConnectOpen(false);
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const currentLimit = card.creditLimit ?? 0;
  const meta = readMeta(card.id) || Math.max(currentLimit + 500000, 1000000);
  const falta = Math.max(0, meta - currentLimit);
  const pct = meta > 0 ? Math.min(100, (currentLimit / meta) * 100) : 0;
  const actions = [
    { icon: Wallet, title: 'Confirme sua renda atual', desc: 'Sua renda ainda é de R$ 2.800,00?', onClick: () => setIncomeOpen(true) },
    { icon: Landmark, title: 'Conecte suas contas', desc: 'Conecte outros bancos quando quiser para ter uma análise mais abrangente.', onClick: () => setConnectOpen(true) },
    { icon: DollarSign, title: 'Seu limite não está no máximo', desc: 'Ative o aumento automático para ter o máximo de limite.', onClick: () => toast('ok', 'Aumento automático ativado. Avaliaremos seu limite periodicamente.') },
    { icon: PiggyBank, title: 'Cofrinho do Cartão', desc: 'O valor guardado vira limite e ainda cresce 10% com o Limite Extra.', onClick: onCofrinho },
  ];
  return (
    <>
      <IncomeProofSheet open={incomeOpen} onClose={() => setIncomeOpen(false)} onConnectBanks={() => { setIncomeOpen(false); setConnectOpen(true); }} />
      <ConnectBankSheet open={connectOpen} onClose={() => setConnectOpen(false)} />
      {createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#f4f4f5]" role="dialog" aria-modal="true" aria-label="Quero mais limite">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),1.5rem)]">
          <button type="button" onClick={onClose} aria-label="Voltar" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
          <span className="text-[16px] font-semibold text-ink">Quero mais limite</span>
          <button type="button" onClick={() => toast('ok', 'Aqui você acompanha seu limite e as ações que podem aumentá-lo.')} aria-label="Ajuda" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><HelpCircle size={19} /></button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 pt-4">
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-[22px] font-bold leading-tight tracking-tight text-ink">Seu limite atual<br />{money(currentLimit)}</p>
            <button type="button" onClick={onTarget} className="mt-4 flex w-full items-center gap-1 text-left text-[15px] text-ink/60">Sua meta é alcançar <b className="text-ink">{money(meta)}</b> de limite <ChevronRight size={16} className="ml-auto text-ink/40" /></button>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-tree-500" style={{ width: `${pct}%` }} /></div>
            <div className="mt-2 flex items-center justify-between text-[13.5px]"><span className="text-ink/50">Faltam {money(falta)}</span><span className="font-semibold text-tree-600">{money(meta)}</span></div>
          </div>
          <h2 className="mt-7 text-[20px] font-bold tracking-tight text-ink">O que pode aumentar seu limite agora</h2>
          <p className="mt-1 text-[14px] text-ink/55">Veja quanto cada ação pode ajudar no seu limite.</p>
          <div className="mt-4 space-y-3">
            {actions.map((a, i) => (
              <button key={i} type="button" onClick={a.onClick} className="flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-sm transition hover:bg-black/[0.02]">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/[0.05] text-ink/60"><a.icon size={20} /></span>
                <span className="min-w-0 flex-1"><span className="block text-[15.5px] font-semibold text-ink">{a.title}</span><span className="block text-[13px] leading-snug text-ink/55">{a.desc}</span></span>
                <ChevronRight size={20} className="shrink-0 text-ink/35" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )}
    </>
  );
}

// Tela "Escolha como deseja comprovar sua renda"
function IncomeProofSheet({ open, onClose, onConnectBanks }: { open: boolean; onClose: () => void; onConnectBanks: () => void }) {
  const toast = useToast();
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const opts = [
    { t: 'Conectar seus principais bancos', onClick: onConnectBanks },
    { t: 'Imposto de Renda', onClick: () => toast('ok', 'Envio da Declaração de Imposto de Renda (simulado).') },
    { t: 'Carteira de Trabalho', onClick: () => toast('ok', 'Comprovação pela Carteira de Trabalho Digital (simulado).') },
    { t: 'Portabilidade de salário', onClick: () => toast('ok', 'Portabilidade de salário (simulado).') },
  ];
  return createPortal(
    <div className="fixed inset-0 z-[82] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Comprovar renda">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="flex justify-end pt-[max(env(safe-area-inset-top),1.5rem)]"><button type="button" onClick={onClose} aria-label="Fechar" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><X size={20} /></button></div>
        <h1 className="mt-4 text-[28px] font-bold leading-tight tracking-tight text-ink">Escolha como deseja comprovar sua renda</h1>
        <div className="mt-auto space-y-3 pt-8">
          {opts.map((o, i) => (
            <button key={i} type="button" onClick={o.onClick} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] p-4 text-left transition hover:bg-black/[0.07]">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/[0.05] text-ink/60"><FileText size={20} /></span>
              <span className="flex-1 text-[16px] font-medium text-ink">{o.t}</span>
              <ChevronRight size={20} className="shrink-0 text-ink/40" />
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Tela "Escolha uma conta para conectar" (Open Finance, simulado)
const CONNECT_BANKS = [
  { name: 'Banco Inter PF', tag: 'RECOMENDADO', logo: 'inter', color: '#ff7a00' },
  { name: 'Nubank', logo: 'nu', color: '#820ad1' },
  { name: 'Mercado Pago', logo: 'mp', color: '#00b1ea' },
  { name: 'Bradesco', logo: 'B', color: '#cc092f' },
];
function ConnectBankSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [step, setStep] = useState<'list' | 'consent' | 'redirect'>('list');
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!open) return;
    setStep('list'); setSel(null); setQ('');
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  useEffect(() => {
    if (step !== 'redirect') return;
    const t = setTimeout(() => { toast('ok', `Conta do ${sel} conectada via Open Finance (simulado). Isso ajuda na análise do seu limite.`); onClose(); }, 2000);
    return () => clearTimeout(t);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const list = CONNECT_BANKS.filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase()));
  const bank = CONNECT_BANKS.find((b) => b.name === sel);

  // Tela de redirecionamento (Open Finance)
  if (step === 'redirect') return createPortal(
    <div className="fixed inset-0 z-[86] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Redirecionando">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="flex flex-1 flex-col justify-end">
          <div className="flex items-center gap-2">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-tree-600 text-white"><TreeMark size={26} /></span>
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-black/[0.06] text-ink/70"><Landmark size={24} /></span>
          </div>
          <h1 className="mt-6 text-[28px] font-bold leading-tight tracking-tight text-ink">Estamos te levando pro {sel}</h1>
          <div className="mt-8 h-1 w-40 overflow-hidden rounded-full bg-black/10"><div className="h-full w-1/2 animate-pulse rounded-full bg-ink" /></div>
        </div>
        <div className="border-t border-black/10 pt-5 text-center text-[12px] font-medium uppercase tracking-wide text-ink/40">Redirecionamento seguro via <b className="text-ink/70">open</b><span className="text-ink/55">finance</span></div>
      </div>
    </div>,
    document.body,
  );

  // Tela de consentimento
  if (step === 'consent') return createPortal(
    <div className="fixed inset-0 z-[86] flex flex-col text-white" style={{ background: bank?.color || '#6d6d6d' }} role="dialog" aria-modal="true" aria-label="Confirmar conexão">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="flex items-center gap-3 pt-[max(env(safe-area-inset-top),1.5rem)]">
          <button type="button" onClick={() => setStep('list')} aria-label="Voltar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"><ArrowLeft size={20} /></button>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20"><div className="h-full w-full rounded-full bg-white" /></div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"><X size={20} /></button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto pt-6">
          <h1 className="text-[27px] font-bold leading-tight tracking-tight">Vamos te direcionar para confirmar a conexão no {sel}</h1>
          <div className="mt-6"><p className="text-[16px] font-semibold">Motivo da conexão</p><p className="mt-0.5 text-[15px] leading-snug text-white/75">Ajudar na gestão financeira e oferecer produtos personalizados</p></div>
          <div className="my-5 h-px bg-white/20" />
          <div><p className="text-[16px] font-semibold">Dados conectados</p><p className="mt-0.5 text-[15px] leading-snug text-white/75">Dados cadastrais, contas, cartões de crédito, operações de crédito, investimentos e câmbio</p></div>
          <div className="mt-8 flex items-center justify-between rounded-2xl bg-white/10 p-4"><span><span className="block text-[13px] text-white/70">Prazo de conexão</span><span className="block text-[17px] font-semibold">Conectado até que você altere</span></span><span className="text-white/70">📅</span></div>
        </div>
        <div className="pt-4">
          <p className="mb-4 text-[14px] text-white/80">Ao continuar você aceita os <span className="underline">Termos e Condições</span>.</p>
          <button type="button" onClick={() => setStep('redirect')} className="w-full rounded-full bg-white py-3.5 text-center text-[16px] font-semibold text-ink transition hover:bg-white/90">Ir para {sel}</button>
          <button type="button" onClick={() => toast('ok', 'Detalhes da conexão (simulado): dados, finalidade e prazo.')} className="mt-2 w-full py-3 text-center text-[16px] font-semibold text-white">Detalhes da conexão</button>
        </div>
      </div>
    </div>,
    document.body,
  );

  // Lista de bancos
  return createPortal(
    <div className="fixed inset-0 z-[84] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Conectar conta">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="flex items-center gap-3 pt-[max(env(safe-area-inset-top),1.5rem)]">
          <button type="button" onClick={onClose} aria-label="Voltar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10"><div className="h-full w-1/3 rounded-full bg-tree-600" /></div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto pt-6">
          <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink">Escolha uma conta para conectar</h1>
          <div className="mt-5 flex items-center gap-2 rounded-xl bg-black/[0.05] px-4 py-3"><Search size={18} className="text-ink/45" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Se preferir, busque por aqui" className="w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-ink/45" /></div>
          <div className="mt-4 space-y-3">
            {list.map((b) => (
              <button key={b.name} type="button" onClick={() => setSel(b.name)} className={cx('flex w-full items-center gap-3 rounded-2xl p-4 text-left ring-1 transition', sel === b.name ? 'bg-white ring-tree-500' : 'bg-black/[0.04] ring-transparent hover:bg-black/[0.07]')}>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold text-white" style={{ background: b.color }}>{b.logo}</span>
                <span className="flex-1">{b.tag && <span className="mb-1 inline-block rounded-full bg-ink px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">{b.tag}</span>}<span className="block text-[16px] font-medium text-ink">{b.name}</span></span>
                <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full ring-2', sel === b.name ? 'bg-tree-600 ring-tree-600' : 'ring-black/20')}>{sel === b.name && <span className="h-2 w-2 rounded-full bg-white" />}</span>
              </button>
            ))}
            <button type="button" onClick={() => toast('ok', 'Conecte qualquer instituição participante do Open Finance (simulado).')} className="flex w-full items-center gap-3 rounded-2xl p-4 text-left ring-1 ring-black/10 transition hover:bg-black/[0.03]">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-black/[0.05] text-ink/60"><Landmark size={20} /></span>
              <span className="flex-1 text-[16px] font-medium text-ink">Usar outra conta</span>
              <ArrowRight size={20} className="shrink-0 text-ink/45" />
            </button>
          </div>
        </div>
        <div className="pt-4"><Btn full size="lg" disabled={!sel} onClick={() => setStep('consent')}>{sel ? `Continuar com ${sel}` : 'Continuar'}</Btn></div>
      </div>
    </div>,
    document.body,
  );
}

export default function CardLimitFlow({ card, open, onClose, onDone, startStep = 'intro', onGuardSubmit }: { card: any; open: boolean; onClose: () => void; onDone: () => void; startStep?: 'intro' | 'target' | 'guard'; onGuardSubmit?: (amount: number) => void }) {
  const toast = useToast(); const nav = useNavigate();
  const [step, setStep] = useState<'intro' | 'target' | 'metaDone' | 'guard' | 'pixInfo' | 'pixQr'>(startStep);
  const [target, setTarget] = useState(0);
  const [guard, setGuard] = useState(0);
  const [addMoney, setAddMoney] = useState(false);
  const [charge, setCharge] = useState<any>(null);
  const [balance, setBalance] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep(startStep); setTarget(0); setGuard(0); setAddMoney(false); setCharge(null); setBusy(false);
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onEsc);
    document.body.style.overflow = 'hidden';
    get('/accounts').then((rows: any[]) => { const a = rows.find((x) => x.id === card.accountId) || rows[0]; setBalance(a?.balance ?? 0); }).catch(() => {});
    return () => { document.removeEventListener('keydown', onEsc); document.body.style.overflow = ''; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;
  const currentLimit = card.creditLimit ?? 0;
  const bonus = Math.min(Math.round(guard * 0.1), CAP);
  const newLimit = currentLimit + guard + bonus;
  const capped = guard > 0 && Math.round(guard * 0.1) >= CAP;
  const overBalance = guard > balance;

  const secure = async () => {
    setBusy(true);
    try {
      const r = await post(`/cards/${card.id}/secure-limit`, { amount: guard });
      toast('ok', `Pronto! Novo limite de ${money(r.creditLimit)}.`);
      onDone(); onClose();
    } catch (e: any) {
      if (e?.code === 'INSUFFICIENT_FUNDS') setAddMoney(true);
      else toast('err', e?.message || 'Não foi possível concluir.');
    } finally { setBusy(false); }
  };

  const openPix = async () => {
    setBusy(true);
    try {
      const c = charge || (await post('/charges', { accountId: card.accountId, amount: Math.max(guard, target, 10000), description: 'Cofrinho do Cartão' }));
      setCharge(c); setStep('pixQr');
    } catch (e: any) { toast('err', e?.message || 'Não foi possível gerar a chave Pix.'); }
    finally { setBusy(false); }
  };

  // ---- Tela: intro do Cofrinho (após definir a meta) ----
  if (step === 'intro') return (
    <Frame onBack={() => setStep('metaDone')} onClose={onClose} progress={0.2} footer={
      <div className="flex gap-3">
        <Btn full size="lg" variant="ghost" className="rounded-full bg-black/[0.05] hover:bg-black/10" onClick={onClose}>Pular</Btn>
        <Btn full size="lg" className="rounded-full bg-tree-950 hover:bg-tree-900" onClick={() => { setGuard(0); setStep('guard'); }}>Ativar agora</Btn>
      </div>
    }>
      <div className="relative -mx-5 -mt-7 overflow-hidden rounded-b-3xl bg-gradient-to-b from-tree-300 to-tree-600 px-5 pb-8 pt-16">
        <div className="mx-auto flex h-40 w-40 items-center justify-center rounded-full bg-white/15"><PiggyBank size={92} className="text-white" strokeWidth={1.4} /></div>
        <h1 className="mt-6 text-[28px] font-bold leading-tight tracking-tight text-white"><span className="text-tree-100">Aumente seu limite</span><br />guardando no Cofrinho do Cartão</h1>
        <p className="mt-3 text-[16px] leading-snug text-white/85">Quanto mais saldo você colocar no Cofrinho do Cartão, maior pode ser o seu limite de crédito.</p>
        <button type="button" className="mt-4 rounded-full bg-white/15 px-4 py-2 text-[14px] font-semibold text-white" onClick={() => toast('ok', 'O valor guardado vira limite e rende 102% do CDI após 30 dias.')}>Saiba mais</button>
      </div>
    </Frame>
  );

  // ---- Tela: meta atualizada! ----
  if (step === 'metaDone') return (
    <Frame onBack={() => setStep('target')} onClose={onClose} footer={<Btn full size="lg" className="rounded-full bg-tree-950 hover:bg-tree-900" onClick={() => setStep('intro')}>Continuar</Btn>}>
      <div className="relative -mx-5 -mt-7 flex min-h-[58vh] flex-col justify-end overflow-hidden rounded-b-3xl bg-gradient-to-br from-tree-400 via-tree-600 to-tree-800 p-6">
        <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-white text-tree-600"><Check size={26} strokeWidth={3} /></span>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-white">Meta atualizada!</h1>
        <p className="mt-2 text-[16px] leading-snug text-white/85">Sua nova meta de limite é de {money(target)}.</p>
      </div>
    </Frame>
  );

  // ---- Tela: qual limite você quer alcançar ----
  if (step === 'target') return (
    <Frame onBack={startStep === 'target' ? onClose : () => setStep('intro')} onClose={onClose} progress={0.4} footer={
      <Btn full size="lg" disabled={target <= 0} onClick={() => { try { localStorage.setItem(metaKey(card.id), String(target)); } catch { /* ignora */ } setGuard(0); setStep('metaDone'); }}>Ver como chegar lá</Btn>
    }>
      <h1 className="text-[28px] font-bold leading-tight tracking-tight text-ink">Qual limite você quer alcançar?</h1>
      <p className="mt-2 text-[16px] leading-snug text-ink/55">A gente te mostra o caminho pra chegar lá.</p>
      <div className="mt-8 border-b border-black/10 pb-2"><BigMoney value={target} onChange={setTarget} /></div>
      <p className="mt-3 text-[14px] text-ink/50">Seu limite atual é <b className="text-ink/70">{money(currentLimit)}</b></p>
      <div className="mt-5 flex flex-wrap gap-2">
        {[20000, 40000, 60000].map((v) => (
          <button key={v} type="button" onClick={() => setTarget((t) => Math.min(t + v, 100_000_000_00))} className="rounded-full bg-black/[0.05] px-4 py-2 text-[14px] font-semibold text-ink/80 transition hover:bg-black/10">+{money(v)}</button>
        ))}
      </div>
    </Frame>
  );

  // ---- Tela 3: guardar no cofrinho e ganhar limite extra ----
  if (step === 'guard') return (
    <>
      <Frame onBack={startStep === 'guard' ? onClose : () => setStep('intro')} onClose={onClose} progress={0.75} footer={
        <Btn full size="lg" loading={busy} disabled={guard <= 0} onClick={() => (overBalance ? setAddMoney(true) : onGuardSubmit ? onGuardSubmit(guard) : secure())}>Continuar</Btn>
      }>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-ink">Guarde no Cofrinho do cartão e ganhe Limite Extra</h1>
        <p className="mt-2 text-[16px] leading-snug text-ink/55">O valor guardado também rende 102% do CDI todos os dias úteis após 30 dias.</p>
        <div className="mt-7 flex items-end gap-2 border-b border-black/10 pb-2">
          <BigMoney value={guard} onChange={setGuard} danger={overBalance} />
          {guard > 0 && <button type="button" onClick={() => setGuard(0)} aria-label="Limpar" className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/10 text-ink/55"><X size={15} /></button>}
        </div>
        <p className={cx('mt-3 text-[14px]', overBalance ? 'font-semibold text-red-600' : 'text-ink/50')}>Saldo Disponível <b className={overBalance ? '' : 'text-ink/70'}>{money(balance)}</b></p>

        <div className="mt-8 space-y-3 rounded-2xl bg-black/[0.03] p-4">
          <div className="flex items-center justify-between text-[15px]"><span className="text-ink/60">Limite atual</span><span className="font-semibold text-ink">{money(currentLimit)}</span></div>
          <div className="flex items-center justify-between text-[15px]"><span className="text-ink/60">Valor a ser guardado</span><span className="font-semibold text-ink">+ {money(guard)}</span></div>
          <div className="flex items-center justify-between text-[15px]">
            <span className="flex items-center gap-2 text-ink/60"><Zap size={15} className="text-gold-600" />1.1x de Limite Extra {capped && <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Máximo</span>}</span>
            <span className="font-semibold text-ink">+ {money(bonus)}</span>
          </div>
          <div className="flex items-center justify-between border-t border-black/10 pt-3 text-[15px]"><span className="font-semibold text-ink">Seu novo limite</span><span className="text-[18px] font-bold text-tree-600">{money(newLimit)}</span></div>
        </div>
      </Frame>
      {addMoney && (
        <div className="fixed inset-0 z-[84] flex flex-col justify-end bg-black/45" onClick={() => setAddMoney(false)}>
          <div className="mx-auto w-full max-w-xl rounded-t-3xl bg-white px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-3" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-black/10" />
            <div className="flex justify-end"><button type="button" onClick={() => setAddMoney(false)} aria-label="Fechar" className="flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.06] text-ink/70"><X size={18} /></button></div>
            <h2 className="mt-1 text-[24px] font-bold leading-tight tracking-tight text-ink">Você precisa adicionar dinheiro na sua conta</h2>
            <p className="mt-2 text-[15px] leading-snug text-ink/55">Faça um Pix pra adicionar dinheiro na conta e depois volte pra guardar no seu cofrinho.</p>
            <div className="mt-6 space-y-1">
              <Btn full size="lg" loading={busy} onClick={() => { setAddMoney(false); setStep('pixInfo'); }}>Receber Pix direto no cofrinho</Btn>
              <Btn full size="lg" variant="ghost" onClick={() => { setAddMoney(false); onClose(); nav('/adicionar-dinheiro'); }}>Adicionar dinheiro de outra forma</Btn>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // ---- Tela 4: receba Pix direto no cofrinho (intro) ----
  if (step === 'pixInfo') return (
    <Frame onBack={() => setStep('guard')} onClose={onClose} bg="bg-[#f4f4f5]" footer={
      <Btn full size="lg" loading={busy} onClick={openPix}>Continuar</Btn>
    }>
      <div className="mx-auto mb-7 flex h-20 w-20 items-center justify-center rounded-2xl bg-tree-600 text-white"><QrCode size={40} /></div>
      <h1 className="text-[28px] font-bold leading-tight tracking-tight text-ink">Receba Pix direto no cofrinho</h1>
      <p className="mt-2 text-[16px] leading-snug text-ink/55">Tenha uma chave Pix única para você usar no seu cofrinho.</p>
      <div className="mt-7 rounded-2xl bg-white p-5 shadow-sm">
        <p className="mb-4 text-[13px] font-bold uppercase tracking-wide text-ink/45">Como funciona</p>
        {[
          { i: QrCode, t: 'Criamos uma chave Pix única', d: 'Exclusiva para o seu Cofrinho do Cartão.' },
          { i: Share2, t: 'Você pode compartilhar', d: 'Mostre o QR Code ou envie o código para quem for pagar.' },
          { i: PiggyBank, t: 'Cai automaticamente no cofrinho', d: 'Os valores recebidos viram limite e passam a render.' },
        ].map((r, k) => (
          <div key={k} className={cx('flex gap-3 py-3', k > 0 && 'border-t border-black/5')}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-tree-50 text-tree-600"><r.i size={19} /></span>
            <div><p className="text-[15px] font-semibold text-ink">{r.t}</p><p className="text-[13.5px] leading-snug text-ink/55">{r.d}</p></div>
          </div>
        ))}
      </div>
    </Frame>
  );

  // ---- Tela 5: chave Pix do seu cofrinho (QR) ----
  const share = async () => { const ok = charge && (await copyText(charge.brCode)); toast(ok ? 'ok' : 'err', ok ? 'Código Pix copiado para compartilhar.' : 'Não foi possível copiar.'); };
  return (
    <Frame onBack={() => setStep('pixInfo')} onClose={onClose} bg="bg-[#f4f4f5]">
      <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink">Chave Pix do seu cofrinho</h1>
      <p className="mt-2 text-[15px] leading-snug text-ink/55">Mostre o QR Code na sua tela ou compartilhe o código para receber o pagamento direto no cofrinho.</p>
      <button type="button" className="mt-3 text-[15px] font-semibold text-tree-700 hover:underline" onClick={() => toast('ok', 'Os valores recebidos por esta chave caem no Cofrinho do Cartão.')}>Saiba mais</button>
      <div className="mx-auto mt-7 w-fit rounded-3xl bg-white p-6 shadow-sm">{charge ? <QrSvg value={charge.brCode} size={210} /> : <div className="h-[210px] w-[210px] animate-pulse rounded-xl bg-black/5" />}</div>
      <div className="mt-7 overflow-hidden rounded-2xl bg-white shadow-sm">
        {[
          { i: Share2, t: 'Compartilhar QR Code e código', f: share },
          { i: Copy, t: 'Copiar código', f: share },
          { i: Download, t: 'Salvar QR Code', f: () => toast('ok', 'QR Code salvo na galeria (simulado).') },
        ].map((r, k) => (
          <button key={k} type="button" onClick={r.f} className={cx('flex w-full items-center gap-3 px-4 py-4 text-left transition hover:bg-black/[0.03]', k > 0 && 'border-t border-black/5')}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-tree-50 text-tree-600"><r.i size={18} /></span>
            <span className="flex-1 text-[15px] font-medium text-ink">{r.t}</span>
          </button>
        ))}
      </div>
      <div className="mt-6 flex items-center justify-center gap-2 text-[13px] text-ink/45"><TrendingUp size={15} /> O saldo do cofrinho rende 102% do CDI após 30 dias.</div>
    </Frame>
  );
}
