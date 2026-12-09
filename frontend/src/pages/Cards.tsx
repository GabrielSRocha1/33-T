import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Calendar, Camera, Check, ChevronRight, ChevronUp, Clock, Copy, CreditCard as CreditCardIcon, Eye, EyeOff, Fingerprint, Headphones, HelpCircle, Hourglass, Info, List, Lock, Menu, Plane, Plus, Search, ShieldCheck, ShoppingBag, ShoppingCart, SkipForward, Smartphone, ThumbsDown, ThumbsUp, Ticket, Trash2, TrendingUp, Undo2, Unlock, Utensils, Wallet, Wifi, X } from 'lucide-react';
import { del, get, patch, post } from '../api/client';
import { useAuth } from '../auth';
import { brl, copyText, fmtDate, fmtDateTime } from '../lib';
import { Btn, Card, cx, Empty, Field, Input, Loadable, Modal, ModeBadge, MoneyInput, Notice, PageHead, Row, Select, StatusBadge, Table, Tabs, Toggle, TreeMark, useAction, useDialog, useLoad, useToast } from '../ui';
import { Account, AccountPicker, NeedAccount } from './Accounts';
import CardLimitFlow, { QueroMaisLimite } from './CardLimit';
import { priceInstallment } from '@shared/finance';

const FUNC: Record<string, string> = { DEBIT: 'Débito', CREDIT: 'Crédito', MULTIPLE: 'Débito e crédito' };

function CardFace({ c, selected, onClick, details, full }: { c: any; selected?: boolean; onClick?: () => void; details?: any; full?: boolean }) {
  return (
    <button onClick={onClick} className={cx('hero-bg relative mx-auto block aspect-[1.586] w-full overflow-hidden rounded-2xl text-white shadow-card transition', !full && 'max-w-sm', selected ? 'ring-2 ring-gold-400' : 'ring-1 ring-white/10 hover:ring-gold-400/60', c.status === 'BLOCKED' && 'opacity-70 grayscale-[0.4]')}>
      <span className="absolute inset-0 flex flex-col justify-between p-5 text-left">
        <span className="flex items-start justify-between"><span className="flex items-center gap-2"><TreeMark size={30} /></span><span className="text-right text-[10px] uppercase leading-relaxed tracking-[0.18em] text-gold-300">{c.business ? 'Empresarial' : c.kind === 'VIRTUAL' ? 'Virtual' : 'Físico'}<br /><span className="text-white/60">{FUNC[c.func]}</span></span></span>
        <span className="block">
          <span className="mb-2 flex items-center gap-2"><span className="h-7 w-10 rounded-md bg-gradient-to-br from-gold-300 to-gold-600" />{c.contactless && <Wifi size={18} className="rotate-90 text-gold-300" />}{c.status !== 'ACTIVE' && <span className="ml-auto"><StatusBadge s={c.status} /></span>}</span>
          <span className="tabular block text-[17px] tracking-[0.14em]">{details?.pan || c.maskedPan}</span>
          <span className="mt-1.5 flex items-end justify-between gap-2 text-[11px] text-white/75"><span className="truncate uppercase">{c.holderName}</span><span className="tabular whitespace-nowrap">{details ? `CVV ${details.cvv} · ` : ''}{String(c.expMonth).padStart(2, '0')}/{String(c.expYear).slice(-2)}</span></span>
        </span>
      </span>
    </button>
  );
}

export function CardsPage() {
  return <><PageHead title="Cartões" sub="Físico, virtual, débito, crédito e empresarial — limites, faturas e bloqueio." /><NeedAccount>{(accs, reload) => <Cards accounts={accs} reloadAcc={reload} />}</NeedAccount></>;
}
function Cards({ accounts, reloadAcc }: { accounts: Account[]; reloadAcc: () => void }) {
  const q = useLoad<any[]>(() => get('/cards')); const [sel, setSel] = useState<string | null>(null); const [neo, setNeo] = useState(false);
  const [virtualIntro, setVirtualIntro] = useState(false); const [pinOpen, setPinOpen] = useState(false); const [pinConfirmOpen, setPinConfirmOpen] = useState(false); const [pin, setPin] = useState(''); const [doneCard, setDoneCard] = useState<any>(null); const vToast = useToast();
  const [income, setIncome] = useState(false); const [addrOpen, setAddrOpen] = useState(false); const [dueOpen, setDueOpen] = useState(false); const [confirmOpen, setConfirmOpen] = useState(false); const [authOpen, setAuthOpen] = useState(false); const [faceOpen, setFaceOpen] = useState(false); const [cameraOpen, setCameraOpen] = useState(false); const [analyzing, setAnalyzing] = useState(false);
  const [reqKind, setReqKind] = useState<'PHYSICAL' | 'VIRTUAL'>('VIRTUAL'); const [pendingAddress, setPendingAddress] = useState<string | undefined>(undefined); const [dueDay, setDueDay] = useState(10);
  const [physIntro, setPhysIntro] = useState(false); const [physCofrinho, setPhysCofrinho] = useState(false); const [pendingGuard, setPendingGuard] = useState(0); const [walletOpen, setWalletOpen] = useState(false);
  const nav = useNavigate(); const { user } = useAuth();
  // Pedido de cartão em análise fica registrado (persistido) até a conclusão.
  const REQ_KEY = `tree.cardrequest.${user?.id || 'anon'}`;
  const [pendingReq, setPendingReq] = useState<boolean>(() => { try { return !!localStorage.getItem(REQ_KEY); } catch { return false; } });
  useEffect(() => { if (q.data?.length && !q.data.some((c) => c.id === sel)) setSel(q.data[0].id); }, [q.data, sel]);
  const card = q.data?.find((c) => c.id === sel);
  const pf = accounts.find((a) => a.type === 'PF') || accounts[0];
  let pendingKind: 'PHYSICAL' | 'VIRTUAL' | null = null; try { const r = localStorage.getItem(REQ_KEY); if (r) pendingKind = JSON.parse(r).kind; } catch { /* ignora */ }
  // A aprovação (após 1 min) é feita globalmente pelo CardRequestWatcher; aqui só reagimos.
  useEffect(() => {
    const onApproved = () => { setPendingReq(false); q.reload(); reloadAcc(); };
    const onStorage = (e: StorageEvent) => { if (e.key === REQ_KEY) setPendingReq(!!e.newValue); };
    window.addEventListener('tree:card-approved', onApproved);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener('tree:card-approved', onApproved); window.removeEventListener('storage', onStorage); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const startRequest = (kind: 'PHYSICAL' | 'VIRTUAL') => { setReqKind(kind); setPendingAddress(undefined); setIncome(true); };
  // Cartão físico: gate "Solicite seu cartão físico" → Cofrinho (coleta o valor) → fluxo normal → cartão criado só na aprovação.
  const afterCofrinho = (amount: number) => { setPendingGuard(amount); setPhysCofrinho(false); startRequest('PHYSICAL'); };
  // Virtual: renda → vencimento → confirmação. Físico: renda → endereço → vencimento → confirmação.
  const proceedFromIncome = () => { setIncome(false); if (reqKind === 'VIRTUAL') setDueOpen(true); else setAddrOpen(true); };
  const confirmAddress = (addr: string) => { setPendingAddress(addr); setAddrOpen(false); setDueOpen(true); };
  const pickDue = (day: number) => { setDueDay(day); setDueOpen(false); setConfirmOpen(true); };
  // Após a selfie → registra o pedido (em análise) e mostra "Analisando seu pedido".
  const submitRequest = () => {
    try { localStorage.setItem(REQ_KEY, JSON.stringify({ kind: reqKind, address: pendingAddress, dueDay, guard: reqKind === 'PHYSICAL' ? pendingGuard : 0, at: Date.now() })); } catch { /* ignora */ }
    window.dispatchEvent(new CustomEvent('tree:card-requested'));
    setPendingReq(true);
    setIncome(false); setAddrOpen(false); setDueOpen(false); setConfirmOpen(false); setAuthOpen(false); setFaceOpen(false); setCameraOpen(false);
    setAnalyzing(true);
  };
  // Encerra todo o fluxo de pedido (ao sair da tela de análise).
  const closeFlow = () => { setIncome(false); setAddrOpen(false); setDueOpen(false); setConfirmOpen(false); setAuthOpen(false); setFaceOpen(false); setCameraOpen(false); setAnalyzing(false); setPendingGuard(0); };
  return (
    <Loadable q={q}>{(cards) => (
      <div className="space-y-5">
        {cards.length === 0 ? (
          pendingReq ? (
            <Card>
              <div className="flex flex-col items-center py-8 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-tree-50 text-tree-600 ring-1 ring-tree-100"><Hourglass size={28} /></span>
                <h3 className="mt-4 text-[18px] font-semibold text-ink">Esperando a análise do seu pedido</h3>
                <p className="mt-1.5 max-w-sm text-[14px] leading-snug text-ink/55">Recebemos o seu pedido de cartão. Avisaremos por notificação quando a análise for concluída.</p>
              </div>
            </Card>
          ) : (
            <Card>
              <div className="flex flex-col items-center py-8 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-tree-50 text-tree-700 ring-1 ring-tree-100"><CreditCardIcon size={30} /></span>
                <h3 className="mt-4 text-[18px] font-semibold text-ink">Você ainda não tem cartões</h3>
                <p className="mt-1.5 max-w-sm text-[14px] leading-snug text-ink/55">Peça seu cartão 33T Invest para usar no crédito, débito e por aproximação.</p>
                <div className="mt-6 w-full max-w-sm space-y-3">
                  <Btn full size="lg" icon={<CreditCardIcon size={18} />} onClick={() => setPhysIntro(true)}>Pedir cartão físico</Btn>
                  <Btn full size="lg" variant="outline" icon={<Smartphone size={18} />} onClick={() => setVirtualIntro(true)}>Pedir cartão virtual</Btn>
                </div>
              </div>
            </Card>
          )
        ) : (
          <>
            <div className="scroll-thin -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:px-0">
              {cards.map((c) => <div key={c.id} className="w-72 shrink-0 sm:w-80"><CardFace c={c} selected={c.id === sel} onClick={() => setSel(c.id)} /></div>)}
              {pendingReq && (
                <div className="w-72 shrink-0 sm:w-80" aria-label="Cartão em análise">
                  <div className="hero-bg relative flex aspect-[1.586] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl text-white opacity-90 ring-1 ring-white/10 grayscale">
                    <span className="absolute inset-0 bg-black/45" />
                    <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-white/15"><Hourglass size={22} /></span>
                    <span className="relative text-[14px] font-semibold">Esperando aprovação</span>
                    <span className="relative text-[11.5px] text-white/70">{pendingKind === 'VIRTUAL' ? 'Cartão virtual' : 'Cartão físico'} em análise</span>
                  </div>
                </div>
              )}
              <button onClick={() => setNeo(true)} className="flex aspect-[1.586] w-72 shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-tree-800/25 text-sm font-medium text-tree-800 hover:bg-tree-50 sm:w-80"><Plus size={24} />Solicitar novo cartão</button>
            </div>
            {card && <Panel key={card.id} card={card} reload={() => { q.reload(); reloadAcc(); }} />}
          </>
        )}
        <NewCard open={neo} onClose={() => setNeo(false)} accounts={accounts} onVirtual={() => { setNeo(false); setVirtualIntro(true); }} onPhysical={() => { setNeo(false); setPhysIntro(true); }} onDone={(c) => { q.reload(); setSel(c.id); }} />
        <PhysicalCardIntroSheet open={physIntro} onClose={() => setPhysIntro(false)} onCofrinho={() => { setPhysIntro(false); setPhysCofrinho(true); }} onConta={() => { setPhysIntro(false); nav('/adicionar-dinheiro'); }} onVirtual={() => { setPhysIntro(false); setWalletOpen(true); }} />
        <WalletAddFlow open={walletOpen} onClose={() => setWalletOpen(false)} onCreateVirtual={() => setVirtualIntro(true)} />
        <CardLimitFlow card={{ accountId: pf?.id, creditLimit: 0 }} open={physCofrinho} startStep="guard" onGuardSubmit={afterCofrinho} onClose={() => setPhysCofrinho(false)} onDone={() => {}} />
        <VirtualCardIntroSheet open={virtualIntro} onClose={() => setVirtualIntro(false)} onContinue={() => { setVirtualIntro(false); setPin(''); setPinOpen(true); }} />
        <PinCreateSheet open={pinOpen} onClose={() => setPinOpen(false)} onContinue={(p) => { setPin(p); setPinOpen(false); setPinConfirmOpen(true); }} />
        <PinConfirmSheet open={pinConfirmOpen} first={pin} onBack={() => { setPinConfirmOpen(false); setPinOpen(true); }} onClose={() => { setPinConfirmOpen(false); setPin(''); }} onConfirm={async () => { try { const c = await post('/cards', { accountId: pf.id, kind: 'VIRTUAL', func: 'MULTIPLE' }); setPinConfirmOpen(false); setPin(''); setDoneCard(c); q.reload(); reloadAcc(); } catch (e: any) { vToast('err', e?.message || 'Não foi possível criar o cartão.'); } }} />
        <VirtualCardDoneSheet card={doneCard} onClose={() => setDoneCard(null)} reload={() => { q.reload(); reloadAcc(); }} />
        <IncomeSheet open={income} kind={reqKind} onClose={() => setIncome(false)} onContinue={proceedFromIncome} />
        <AddressSheet open={addrOpen} myAddress={MY_ADDRESS} onClose={() => setAddrOpen(false)} onBack={() => { setAddrOpen(false); setIncome(true); }} onConfirm={confirmAddress} />
        <DueDateSheet open={dueOpen} onClose={() => setDueOpen(false)} onBack={() => { setDueOpen(false); reqKind === 'PHYSICAL' ? setAddrOpen(true) : setIncome(true); }} onPick={pickDue} />
        <ConfirmSheet open={confirmOpen} kind={reqKind} account={pf} address={pendingAddress} dueDay={dueDay} onClose={() => setConfirmOpen(false)} onBack={() => { setConfirmOpen(false); setDueOpen(true); }} onEditAddress={() => { setConfirmOpen(false); setAddrOpen(true); }} onEditDue={() => { setConfirmOpen(false); setDueOpen(true); }} onSubmit={() => setAuthOpen(true)} />
        <CardAuthSheet open={authOpen} onClose={() => setAuthOpen(false)} onConfirm={() => { setAuthOpen(false); setFaceOpen(true); }} />
        <FaceSheet open={faceOpen} onClose={() => setFaceOpen(false)} onStart={() => { setFaceOpen(false); setCameraOpen(true); }} />
        <CameraSheet open={cameraOpen} onClose={() => setCameraOpen(false)} onCapture={submitRequest} />
        <AnalyzingSheet open={analyzing} onClose={closeFlow} onHome={() => { closeFlow(); nav('/inicio'); }} />
      </div>
    )}</Loadable>
  );
}

// Ilustração original (SVG) da tela de introdução do cartão virtual — celular com o cartão, no clima da marca.
const VirtualCardHero = () => (
  <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden>
    <defs><linearGradient id="vch" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#bd9142" /><stop offset="0.5" stopColor="#3fa877" /><stop offset="1" stopColor="#14533c" /></linearGradient></defs>
    <rect width="400" height="240" fill="url(#vch)" />
    <circle cx="70" cy="40" r="80" fill="#ffffff" opacity="0.07" />
    <circle cx="340" cy="210" r="96" fill="#000000" opacity="0.08" />
    <g transform="rotate(-8 200 120)">
      <rect x="150" y="40" width="110" height="172" rx="18" fill="#0a5737" />
      <rect x="158" y="52" width="94" height="148" rx="11" fill="#083f29" />
      <rect x="138" y="98" width="132" height="84" rx="12" fill="#06281e" />
      <rect x="138" y="98" width="132" height="84" rx="12" fill="url(#vch)" opacity="0.22" />
      <rect x="150" y="114" width="26" height="18" rx="4" fill="#ddbf6c" />
      <rect x="150" y="152" width="78" height="7" rx="3.5" fill="#ebd79b" opacity="0.8" />
      <circle cx="248" cy="168" r="9" fill="#C9A24B" /><circle cx="238" cy="168" r="9" fill="#ebd79b" opacity="0.85" />
    </g>
  </svg>
);

// Tela cheia de introdução ao cartão virtual (antes de iniciar a criação).
function VirtualCardIntroSheet({ open, onClose, onContinue }: { open: boolean; onClose: () => void; onContinue: () => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const benefits: { icon: any; text: string; nfc?: boolean }[] = [
    { icon: CreditCardIcon, text: 'Adicione seu cartão virtual na carteira digital do seu celular e comece a fazer suas compras' },
    { icon: Wifi, nfc: true, text: 'Faça compras online ou pague por aproximação com a carteira digital' },
  ];
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Criar cartão virtual">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="flex items-center justify-between pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><ArrowLeft size={22} /></button>
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto">
          <div className="mt-2 h-60 overflow-hidden rounded-3xl"><VirtualCardHero /></div>
          <h1 className="mt-6 text-[26px] font-semibold leading-tight tracking-tight text-ink">Crie seu cartão virtual e comece a usar agora mesmo</h1>
          <ul className="mt-5 divide-y divide-black/8">
            {benefits.map((b, i) => { const Icon = b.icon; return (
              <li key={i} className="flex items-start gap-4 py-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tree-50 text-tree-700 ring-1 ring-tree-100"><Icon size={20} className={b.nfc ? 'rotate-90' : ''} /></span>
                <span className="text-[15px] leading-snug text-ink/70">{b.text}</span>
              </li>
            ); })}
          </ul>
        </div>
        <Btn full size="lg" variant="primary" className="mt-3 rounded-full bg-tree-950 hover:bg-tree-900" onClick={onContinue}>Criar cartão virtual</Btn>
      </div>
    </div>,
    document.body,
  );
}

// Tela cheia "Solicite seu cartão físico" — gate de funding (R$50 no Cofrinho ou R$200 na Conta).
function PhysicalCardIntroSheet({ open, onClose, onCofrinho, onConta, onVirtual }: { open: boolean; onClose: () => void; onCofrinho: () => Promise<void> | void; onConta: () => void; onVirtual: () => void }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setBusy(false);
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Solicite seu cartão físico">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="relative h-[42vh] min-h-[300px] shrink-0 overflow-hidden bg-gradient-to-br from-tree-500 via-tree-600 to-tree-800">
          <button type="button" aria-label="Fechar" onClick={onClose} className="absolute left-5 top-[max(env(safe-area-inset-top),1.25rem)] z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur transition hover:bg-black/35"><X size={20} /></button>
          <div className="absolute -right-6 top-16 opacity-90"><div className="w-64 rotate-[12deg]"><CardFace c={{ brand: '33T Invest Card', holderName: '', last4: '', func: 'MULTIPLE', kind: 'PHYSICAL', contactless: true, status: 'ACTIVE', business: false }} full /></div></div>
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/35 to-transparent px-5 pb-6 pt-16 text-white">
            <h1 className="text-[28px] font-bold leading-tight tracking-tight">Solicite seu cartão físico</h1>
            <p className="mt-2 text-[15.5px] leading-snug text-white/85">Para receber seu cartão físico, coloque R$ 50 no Cofrinho do Cartão ou R$ 200 na sua Conta.</p>
          </div>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 pt-5">
          <div className="flex items-start gap-3 py-4"><span className="mt-0.5 shrink-0 text-ink/45"><Info size={22} /></span><p className="text-[14.5px] leading-snug text-ink/70">Esse valor não é uma taxa: depois disso, enviamos seu cartão e você pode usar esse dinheiro como quiser.</p></div>
          <div className="flex items-start gap-3 border-t border-black/8 py-4"><span className="mt-0.5 shrink-0 text-ink/45"><CreditCardIcon size={22} /></span><p className="text-[14.5px] leading-snug text-ink/70">Colocando no Cofrinho do Cartão, esse valor já vira limite para você usar no seu 33T Invest Card.</p></div>
        </div>
        <div className="space-y-2 px-5 pt-3">
          <Btn full size="lg" loading={busy} className="rounded-full bg-tree-950 hover:bg-tree-900" onClick={async () => { setBusy(true); try { await onCofrinho(); } finally { setBusy(false); } }}>Colocar dinheiro no Cofrinho do Cartão</Btn>
          <Btn full size="lg" variant="ghost" className="rounded-full bg-black/[0.05] hover:bg-black/10" onClick={onConta}>Colocar dinheiro na Conta</Btn>
          <Btn full size="lg" variant="ghost" onClick={onVirtual}>Usar cartão virtual</Btn>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Fluxo "Usar cartão virtual" → adicionar o cartão na carteira do celular (tokenização).
function WalletAddFlow({ open, onClose, onCreateVirtual }: { open: boolean; onClose: () => void; onCreateVirtual: () => void }) {
  const { user } = useAuth(); const toast = useToast();
  const WKEY = `tree.wallet.${user?.id || 'anon'}`;
  const readWallet = () => { try { return new Set<string>(JSON.parse(localStorage.getItem(WKEY) || '[]')); } catch { return new Set<string>(); } };
  const [cards, setCards] = useState<any[]>([]);
  const [added, setAdded] = useState<Set<string>>(() => new Set());
  const [authCard, setAuthCard] = useState<any>(null);
  const [walletCard, setWalletCard] = useState<any>(null);
  useEffect(() => {
    if (!open) return;
    setAdded(readWallet()); setAuthCard(null); setWalletCard(null);
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    get('/cards').then((r: any[]) => setCards((r || []).filter((c) => c.kind === 'VIRTUAL' && c.status !== 'CANCELED'))).catch(() => {});
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const addToWallet = (c: any) => { const s = readWallet(); s.add(c.id); localStorage.setItem(WKEY, JSON.stringify([...s])); setAdded(new Set(s)); setWalletCard(null); toast('ok', 'Cartão adicionado à Carteira do seu celular.'); };
  return (
    <>
      {createPortal(
        <div className="fixed inset-0 z-[80] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Adicionar cartão à carteira">
          <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
            <div className="flex items-center justify-between pt-[max(env(safe-area-inset-top),1.5rem)]">
              <button type="button" onClick={onClose} aria-label="Voltar" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
              <button type="button" onClick={() => toast('ok', 'Adicione seus cartões à Carteira do celular para pagar por aproximação.')} aria-label="Informações" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><Info size={19} /></button>
            </div>
            <div className="scroll-thin flex-1 overflow-y-auto pt-6">
              <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink">Adicione seus cartões físico e virtual na Carteira do celular</h1>
              <p className="mt-2 text-[15px] leading-snug text-ink/55">A exclusão dos cartões já adicionados deve ser feita pela Carteira do seu celular.</p>
              {cards.length === 0 ? (
                <div className="mt-10 rounded-2xl bg-black/[0.03] p-6 text-center">
                  <p className="text-[15px] text-ink/60">Você ainda não tem um cartão virtual.</p>
                  <Btn className="mt-4" onClick={() => { onClose(); onCreateVirtual(); }}>Criar cartão virtual</Btn>
                </div>
              ) : cards.map((c) => (
                <div key={c.id} className="mt-8">
                  <h2 className="text-[22px] font-bold tracking-tight text-ink">{c.holderName ? `Cartão ${c.holderName.split(' ')[0]} Virtual` : 'Cartão Virtual'}</h2>
                  <p className="mt-1 text-[15px] text-ink/55">Final {c.last4} · {FUNC[c.func]}</p>
                  <div className="mt-3 flex items-center gap-3 rounded-2xl bg-black/[0.04] p-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-ink/70 ring-1 ring-black/5"><Smartphone size={20} /></span>
                    <span className="flex-1 text-[15px] font-medium text-ink">Celular</span>
                    {added.has(c.id)
                      ? <span className="inline-flex items-center gap-1.5 rounded-full bg-tree-50 px-3 py-2 text-[13px] font-semibold text-tree-700"><Check size={15} /> Adicionado</span>
                      : <Btn size="sm" className="rounded-full bg-ink hover:bg-ink/90" icon={<Wallet size={15} />} onClick={() => setAuthCard(c)}>Adicionar à Carteira</Btn>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      )}

      <CardAuthSheet open={!!authCard} onClose={() => setAuthCard(null)} onConfirm={() => { setWalletCard(authCard); setAuthCard(null); }} />

      {walletCard && createPortal(
        <div className="fixed inset-0 z-[84] flex flex-col bg-[#1f2023] text-white" role="dialog" aria-modal="true" aria-label="Adicionar cartão de pagamento">
          <div className="mx-auto flex h-full w-full max-w-xl flex-col px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
            <div className="pt-[max(env(safe-area-inset-top),1.5rem)]"><button type="button" onClick={() => setWalletCard(null)} aria-label="Fechar" className="flex h-10 w-10 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10"><X size={22} /></button></div>
            <div className="flex-1 overflow-y-auto pt-4">
              <h1 className="text-[30px] font-semibold leading-tight tracking-tight">Adicionar cartão de pagamento</h1>
              <p className="mt-4 text-[16px] leading-relaxed text-white/70">Criptografe seu cartão neste dispositivo na Carteira para pagar com segurança em todos os lugares em que o pagamento por aproximação é aceito on-line, em apps e em lojas.</p>
              <p className="mt-5 text-[15px] uppercase tracking-wide text-white/55">{walletCard.holderName || user?.fullName}</p>
              <div className="mt-10 flex justify-center"><div className="w-52"><CardFace c={walletCard} full /></div></div>
            </div>
            <div className="flex items-center gap-3 pt-4">
              <button type="button" onClick={() => setWalletCard(null)} className="flex-1 rounded-full border border-white/25 py-3.5 text-center text-[16px] font-medium text-white/90 transition hover:bg-white/10">Cancelar</button>
              <button type="button" onClick={() => addToWallet(walletCard)} className="flex-1 rounded-full bg-[#c7d2fe] py-3.5 text-center text-[16px] font-semibold text-[#1f2023] transition hover:bg-[#b9c5fd]">Adicionar à Carteira</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

// ---- Senha do cartão (4 dígitos) ----
const isSeqPin = (p: string) => { for (let i = 0; i + 2 < p.length; i++) { const a = +p[i], b = +p[i + 1], c = +p[i + 2]; if ((b - a === 1 && c - b === 1) || (a - b === 1 && b - c === 1)) return true; } return false; };
const isRepPin = (p: string) => /(\d)\1\1/.test(p);

function PinField({ value, onChange, show, onToggle }: { value: string; onChange: (v: string) => void; show: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <label className="relative block py-2">
        <span className="flex items-center gap-5">
          {[0, 1, 2, 3].map((i) => (show && value[i]
            ? <span key={i} className="tabular w-3 text-center text-2xl font-semibold leading-none text-ink">{value[i]}</span>
            : <span key={i} className={cx('h-3 w-3 rounded-full transition', value.length > i ? 'bg-ink' : 'bg-ink/25')} />))}
        </span>
        <input value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" autoFocus maxLength={4} aria-label="Senha de 4 dígitos" className="absolute inset-0 h-full w-full cursor-pointer text-transparent opacity-0 outline-none" />
      </label>
      <button type="button" onClick={onToggle} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} className="rounded-lg p-1.5 text-ink/55 transition hover:bg-black/5">{show ? <EyeOff size={22} /> : <Eye size={22} />}</button>
    </div>
  );
}
const PinRule = ({ ok, text }: { ok: boolean; text: string }) => (
  <li className={cx('flex items-center gap-2.5 text-[14px] transition', ok ? 'text-tree-600' : 'text-ink/45')}>
    <span className={cx('flex h-5 w-5 shrink-0 items-center justify-center rounded-full', ok ? 'bg-tree-600 text-white' : 'bg-black/10 text-transparent')}><Check size={13} strokeWidth={3} /></span>{text}
  </li>
);

function PinSheetFrame({ onBack, onClose, title, subtitle, children, footer }: { onBack?: () => void; onClose: () => void; title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }) {
  return createPortal(
    <div className="fixed inset-0 z-[64] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label={title}>
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="flex items-center justify-between pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onBack || onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><ArrowLeft size={22} /></button>
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
        </div>
        <h1 className="mt-4 text-[27px] font-bold leading-tight tracking-tight text-ink">{title}</h1>
        <p className="mt-3 text-[16px] leading-snug text-ink/50">{subtitle}</p>
        <div className="flex-1" />
        {children}
        <div className="mt-5">{footer}</div>
      </div>
    </div>,
    document.body,
  );
}

function PinCreateSheet({ open, onClose, onContinue }: { open: boolean; onClose: () => void; onContinue: (pin: string) => void }) {
  const [pin, setPin] = useState(''); const [show, setShow] = useState(false);
  useEffect(() => { if (!open) return; setPin(''); setShow(false); const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; }; }, [open, onClose]);
  if (!open) return null;
  const full = pin.length === 4;
  const rules = [{ ok: full, text: 'A senha deve ter 4 números' }, { ok: full && !isSeqPin(pin), text: 'Não pode ter números sequenciais, como 123' }, { ok: full && !isRepPin(pin), text: 'Não pode ter números repetidos, como 111' }];
  const valid = rules.every((r) => r.ok);
  return (
    <PinSheetFrame onClose={onClose} title="Crie uma senha para o seu cartão" subtitle="Você vai usar essa senha nas maquininhas quando fizer compras. Ela será válida para seu cartão físico e virtual, nas funções débito e crédito."
      footer={<Btn full size="lg" variant="primary" disabled={!valid} className="rounded-full bg-tree-950 hover:bg-tree-900" onClick={() => onContinue(pin)}>Continuar<ArrowRight size={18} className="ml-1" /></Btn>}>
      <PinField value={pin} onChange={setPin} show={show} onToggle={() => setShow((s) => !s)} />
      <ul className="mt-5 space-y-3">{rules.map((r, i) => <PinRule key={i} ok={r.ok} text={r.text} />)}</ul>
    </PinSheetFrame>
  );
}

function PinConfirmSheet({ open, first, onClose, onBack, onConfirm }: { open: boolean; first: string; onClose: () => void; onBack: () => void; onConfirm: () => Promise<void> }) {
  const [pin, setPin] = useState(''); const [show, setShow] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) return; setPin(''); setShow(false); setBusy(false); const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; }; }, [open, onClose]);
  if (!open) return null;
  const match = pin.length === 4 && pin === first;
  const go = async () => { if (!match || busy) return; setBusy(true); try { await onConfirm(); } finally { setBusy(false); } };
  return (
    <PinSheetFrame onBack={onBack} onClose={onClose} title="Confirme sua senha de 4 dígitos" subtitle="Digite novamente a senha que você acabou de criar para seu cartão."
      footer={<Btn full size="lg" variant="primary" loading={busy} disabled={!match} className="rounded-full bg-tree-950 hover:bg-tree-900" onClick={go}>Continuar<ArrowRight size={18} className="ml-1" /></Btn>}>
      <PinField value={pin} onChange={setPin} show={show} onToggle={() => setShow((s) => !s)} />
      <ul className="mt-5 space-y-3"><PinRule ok={match} text="A senha deve ser igual a anterior" /></ul>
    </PinSheetFrame>
  );
}

// ---- Tela final do cartão virtual recém-criado ----
const FUNC_TITLE: Record<string, string> = { DEBIT: 'débito', CREDIT: 'crédito', MULTIPLE: 'crédito e débito' };
function VirtualCardDoneSheet({ card, onClose, reload }: { card: any; onClose: () => void; reload: () => void }) {
  const nav = useNavigate(); const toast = useToast(); const dlg = useDialog();
  const [override, setOverride] = useState<any>(null); const [details, setDetails] = useState<any>(null); const [busy, setBusy] = useState('');
  useEffect(() => {
    if (!card) return;
    setOverride(null); setDetails(null);
    let alive = true;
    (async () => { try { const d = await get(`/cards/${card.id}/details`); if (alive) setDetails(d); } catch { /* mantém mascarado */ } })();
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { alive = false; document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card]);
  if (!card) return null;
  const c = override ?? card;
  const blocked = c.status === 'BLOCKED';
  const toggleBlock = () => { if (busy) return; setBusy('block'); patch(`/cards/${c.id}`, { status: blocked ? 'ACTIVE' : 'BLOCKED' }).then((u) => { setOverride(u); toast('ok', blocked ? 'Cartão desbloqueado.' : 'Cartão bloqueado temporariamente.'); reload(); }).catch((e) => toast('err', e?.message || 'Não foi possível atualizar.')).finally(() => setBusy('')); };
  const copyNum = async () => toast((await copyText((details?.pan || '').replace(/\s/g, ''))) ? 'ok' : 'err', 'Número do cartão copiado.');
  const cancel = async () => { if (!(await dlg.confirm('Cancelar este cartão virtual definitivamente?', { danger: true }))) return; setBusy('cancel'); try { await del(`/cards/${c.id}`); reload(); onClose(); toast('ok', 'Cartão cancelado.'); } catch (e: any) { toast('err', e?.message || 'Não foi possível cancelar.'); } finally { setBusy(''); } };
  return createPortal(
    <div className="fixed inset-0 z-[64] overflow-y-auto bg-white" role="dialog" aria-modal="true" aria-label="Seu cartão virtual">
      <div className="mx-auto flex min-h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="flex items-center gap-3 pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="-ml-1.5 flex h-10 w-10 items-center justify-center rounded-full text-ink/80 transition hover:bg-black/5"><ArrowLeft size={22} /></button>
          <h1 className="flex-1 text-[20px] font-semibold tracking-tight text-ink">Cartão virtual {FUNC_TITLE[c.func] || ''}</h1>
        </div>
        <div className="mt-4"><CardFace c={c} details={details} full /></div>
        <Btn full size="lg" variant="primary" className="mt-5 rounded-full" icon={<Copy size={17} />} disabled={!details} onClick={copyNum}>Copiar número do cartão</Btn>
        <ul className="mt-5 divide-y divide-black/8">
          <li>
            <button type="button" onClick={() => { onClose(); nav('/metodos-pagamento'); }} className="flex w-full items-center gap-3 py-4 text-left transition hover:bg-tree-50/60">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tree-50 text-tree-700 ring-1 ring-tree-100"><Wallet size={20} /></span>
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-ink">Carteiras digitais</span><span className="block text-[13px] text-ink/55">Adicionar agora</span></span>
              <ChevronRight size={20} className="shrink-0 text-ink/40" />
            </button>
          </li>
          <li>
            <div className="flex items-center gap-3 py-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tree-50 text-tree-700 ring-1 ring-tree-100"><Lock size={19} /></span>
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-ink">Bloqueio temporário</span><span className="block text-[13px] text-ink/55">Cartão virtual {blocked ? 'bloqueado' : 'desbloqueado'}</span></span>
              <Switch on={blocked} onChange={toggleBlock} />
            </div>
          </li>
        </ul>
        <div className="flex-1" />
        <button type="button" onClick={cancel} disabled={busy === 'cancel'} className="mx-auto mt-6 text-[15px] font-semibold text-ink underline underline-offset-4 transition hover:text-red-700 disabled:opacity-60">Cancelar cartão virtual</button>
      </div>
    </div>,
    document.body,
  );
}

// Prévia do cartão 33T Invest no rodapé do pedido, com a marcação do tipo escolhido (Virtual / Físico).
function RequestCardPreview({ kind }: { kind: 'PHYSICAL' | 'VIRTUAL' }) {
  const digital = kind === 'VIRTUAL';
  return (
    <div className="mx-auto w-full max-w-sm">
      <div className="hero-bg relative aspect-[1.586] overflow-hidden rounded-2xl text-white shadow-card ring-1 ring-white/10">
        <div className="absolute inset-0 flex flex-col justify-between p-5">
          <div className="flex items-start justify-between">
            <span className="flex items-center gap-2.5"><TreeMark size={34} /></span>
            <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-gold-300 ring-1 ring-white/20">{digital ? 'Virtual' : 'Físico'}</span>
          </div>
          <div>
            <span className="mb-3 flex items-center gap-2.5"><span className="h-8 w-11 rounded-md bg-gradient-to-br from-gold-300 to-gold-600" />{!digital && <Wifi size={20} className="rotate-90 text-gold-300" />}</span>
            <span className="tabular block text-[19px] tracking-[0.16em] text-white/90">•••• •••• •••• ••••</span>
            <span className="mt-1.5 block text-[11px] uppercase tracking-[0.16em] text-white/60">{digital ? '33T Invest Card · Virtual' : '33T Invest Card'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// Tela cheia "Informe sua renda mensal" (primeiro passo do pedido de cartão).
function IncomeSheet({ open, kind, busy, onClose, onContinue }: { open: boolean; kind: 'PHYSICAL' | 'VIRTUAL'; busy?: boolean; onClose: () => void; onContinue: () => void }) {
  const [value, setValue] = useState(0); const [why, setWhy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setValue(0); setWhy(false);
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Informe sua renda mensal">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        {/* Topo: voltar + fechar */}
        <div className="flex items-center justify-between pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><ArrowLeft size={22} /></button>
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
        </div>

        <h1 className="mt-4 text-[30px] font-bold leading-tight tracking-tight text-ink">Informe sua renda mensal</h1>
        <p className="mt-3 text-[16px] leading-snug text-ink/45">Some os valores que você recebe por mês (salário bruto, pensão, etc).</p>
        <button type="button" onClick={() => setWhy((v) => !v)} className="mt-5 self-start rounded-full bg-black/5 px-5 py-2.5 text-[15px] font-semibold text-ink transition hover:bg-black/10">Saiba o motivo</button>
        {why && <p className="mt-3 rounded-2xl bg-tree-50 p-4 text-[14px] leading-snug text-ink/70 ring-1 ring-tree-100">Usamos sua renda declarada para definir o limite inicial do cartão e manter os limites adequados ao seu perfil. Em sandbox, nenhum dado é enviado a terceiros.</p>}

        <div className="mt-8">
          <input
            inputMode="numeric" autoFocus value={value ? brl(value) : ''} placeholder="R$ 0,00"
            onChange={(e) => setValue(Math.min(Number(e.target.value.replace(/\D/g, '') || 0), 9_999_999_999))}
            className="tabular w-full border-0 bg-transparent text-[30px] font-light text-ink/70 outline-none placeholder:text-ink/30"
          />
        </div>

        <div className="pt-10"><RequestCardPreview kind={kind} /></div>

        <div className="flex-1" />
        <Btn full size="lg" variant="primary" loading={busy} disabled={value <= 0} className="rounded-full bg-tree-700 hover:bg-tree-800" onClick={onContinue}>Continuar</Btn>
      </div>
    </div>,
    document.body,
  );
}

// Endereço cadastrado (demonstração) usado como "No meu endereço".
const MY_ADDRESS = { line1: 'Rua das Flores, 100', line2: 'Apto 52 — Centro', city: 'São Paulo - SP' };
const addrStr = (a: { line1: string; line2: string; city: string }) => `${a.line1}, ${a.line2}, ${a.city}`;

// Tela cheia de endereço de entrega do cartão físico.
function AddressSheet({ open, myAddress, busy, onClose, onBack, onConfirm }: { open: boolean; myAddress: { line1: string; line2: string; city: string }; busy?: boolean; onClose: () => void; onBack: () => void; onConfirm: (address: string) => void }) {
  const [other, setOther] = useState(false); const [text, setText] = useState('');
  useEffect(() => {
    if (!open) return;
    setOther(false); setText('');
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[61] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Endereço de entrega">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="flex items-center justify-between pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={() => (other ? setOther(false) : onBack())} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><ArrowLeft size={22} /></button>
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
        </div>

        {!other ? (
          <>
            <h1 className="mt-4 text-[30px] font-bold leading-tight tracking-tight text-ink">Onde você quer receber seu 33T Invest Card?</h1>
            <p className="mt-3 text-[16px] leading-snug text-ink/45">Seu cartão pode ser entregue na caixa de correio ou na portaria do seu prédio. Fique tranquilo, o cartão só funciona após o desbloqueio pelo titular.</p>

            <div className="flex-1" />

            <div className="space-y-3">
              <button type="button" disabled={busy} onClick={() => onConfirm(addrStr(myAddress))} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-5 py-5 text-left transition hover:bg-black/[0.07] disabled:opacity-60">
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold text-ink">No meu endereço</span>
                  <span className="mt-1 block text-[15px] leading-snug text-ink/55">{myAddress.line1}<br />{myAddress.line2}<br />{myAddress.city}</span>
                </span>
                <ArrowRight size={22} className="shrink-0 text-ink/55" />
              </button>
              <button type="button" onClick={() => setOther(true)} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-5 py-5 text-left transition hover:bg-black/[0.07]">
                <span className="min-w-0 flex-1 text-[17px] font-semibold text-ink">Em outro endereço</span>
                <ArrowRight size={22} className="shrink-0 text-ink/55" />
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 className="mt-4 text-[30px] font-bold leading-tight tracking-tight text-ink">Informe o endereço de entrega</h1>
            <p className="mt-3 text-[16px] leading-snug text-ink/45">Digite o endereço completo (rua, número, complemento, bairro, cidade/UF e CEP).</p>
            <textarea
              value={text} onChange={(e) => setText(e.target.value)} autoFocus placeholder="Rua, número, complemento, bairro, cidade/UF, CEP"
              className="scroll-thin mt-6 min-h-[120px] resize-none rounded-2xl border border-ink/20 bg-transparent px-4 py-3 text-[16px] leading-snug text-ink outline-none transition placeholder:text-ink/40 focus:border-tree-600"
            />
            <div className="flex-1" />
            <Btn full size="lg" variant="primary" disabled={text.trim().length < 10} className="rounded-full bg-tree-700 hover:bg-tree-800" onClick={() => onConfirm(text.trim())}>Continuar</Btn>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

// Tela cheia "Escolha o dia de vencimento da sua fatura" (passo final → emite o cartão).
const DUE_DAYS = [5, 10, 15, 20, 25];
function DueDateSheet({ open, busy, onClose, onBack, onPick }: { open: boolean; busy?: boolean; onClose: () => void; onBack: () => void; onPick: (day: number) => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[62] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Dia de vencimento da fatura">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="flex items-center justify-between pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onBack} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><ArrowLeft size={22} /></button>
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
        </div>
        <h1 className="mt-4 text-[30px] font-bold leading-tight tracking-tight text-ink">Escolha o dia de vencimento da sua fatura</h1>
        <p className="mt-3 text-[16px] leading-snug text-ink/45">Você só pode alterar a data de vencimento da fatura novamente após 90 dias.</p>

        <div className="scroll-thin mt-6 flex-1 space-y-4 overflow-y-auto pb-2">
          {DUE_DAYS.map((d) => (
            <button key={d} type="button" disabled={busy} onClick={() => onPick(d)} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-5 py-6 text-left transition hover:bg-black/[0.07] disabled:opacity-60">
              <span className="min-w-0 flex-1 text-[17px] text-ink">Todo dia {d}</span>
              <ChevronRight size={22} className="shrink-0 text-ink/55" />
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Interruptor simples (verde quando ligado).
function Switch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={cx('relative h-7 w-12 shrink-0 rounded-full transition', on ? 'bg-tree-600' : 'bg-black/20')}>
      <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all', on ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

// Tela cheia "Confirme seus dados" (resumo editável + benefícios) → emite o cartão.
function ConfirmSheet({ open, kind, account, address, dueDay, busy, onClose, onBack, onEditAddress, onEditDue, onSubmit }: { open: boolean; kind: 'PHYSICAL' | 'VIRTUAL'; account: any; address?: string; dueDay: number; busy?: boolean; onClose: () => void; onBack: () => void; onEditAddress: () => void; onEditDue: () => void; onSubmit: () => void }) {
  const [seguro, setSeguro] = useState(true); const [autoTransfer, setAutoTransfer] = useState(true); const [more, setMore] = useState(false);
  useEffect(() => {
    if (!open) return;
    setSeguro(true); setAutoTransfer(true); setMore(false);
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[63] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Confirme seus dados">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="flex items-center justify-between pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Voltar" onClick={onBack} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><ArrowLeft size={22} /></button>
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
        </div>
        <h1 className="mt-4 text-[30px] font-bold leading-tight tracking-tight text-ink">Confirme seus dados</h1>

        <div className="scroll-thin mt-6 flex-1 space-y-4 overflow-y-auto pb-2">
          {kind === 'PHYSICAL' && address && (
            <button type="button" onClick={onEditAddress} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-5 py-4 text-left transition hover:bg-black/[0.07]">
              <span className="min-w-0 flex-1"><span className="block text-[14px] text-ink/50">Endereço de entrega</span><span className="mt-0.5 block text-[16px] font-semibold text-ink">{address}</span></span>
              <ChevronRight size={22} className="shrink-0 text-ink/45" />
            </button>
          )}
          <button type="button" onClick={onEditDue} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-5 py-4 text-left transition hover:bg-black/[0.07]">
            <span className="min-w-0 flex-1"><span className="block text-[14px] text-ink/50">Vencimento da fatura</span><span className="mt-0.5 block text-[16px] font-semibold text-ink">Todo dia {dueDay}</span></span>
            <ChevronRight size={22} className="shrink-0 text-ink/45" />
          </button>

          {/* Benefícios opcionais */}
          <div className="rounded-2xl p-5 ring-2 ring-tree-500">
            <span className="inline-block rounded-full bg-tree-950 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">1 mês grátis</span>
            <div className="mt-3 flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="text-[19px] font-bold text-ink">Seguro Carteira Digital</p><p className="mt-1 text-[14px] leading-snug text-ink/50">Proteja seu novo cartão e as contas conectadas à sua carteira. Apenas R$9,50/mês</p></div>
              <Switch on={seguro} onChange={setSeguro} />
            </div>
          </div>
          <div className="rounded-2xl p-5 ring-2 ring-tree-500">
            <span className="inline-block rounded-full bg-tree-950 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">Mais compras aprovadas</span>
            <div className="mt-3 flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="text-[19px] font-bold text-ink">Transferência Automática</p><p className="mt-1 text-[14px] leading-snug text-ink/50">Se faltar limite, seu saldo em conta pode ser usado pra aprovar compras no crédito.</p></div>
              <Switch on={autoTransfer} onChange={setAutoTransfer} />
            </div>
          </div>

          {/* Saber mais detalhes */}
          <button type="button" onClick={() => setMore((v) => !v)} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-5 py-4 text-left transition hover:bg-black/[0.07]">
            <span className="min-w-0 flex-1 text-[16px] text-ink">Saber mais detalhes</span>
            <ChevronRight size={22} className={cx('shrink-0 text-ink/55 transition', more && 'rotate-90')} />
          </button>
          {more && <p className="rounded-2xl bg-tree-50 p-4 text-[13px] leading-snug text-ink/70 ring-1 ring-tree-100">O <b>Seguro Carteira Digital</b> protege seu novo cartão e as contas conectadas (1º mês grátis, depois R$ 9,50/mês). A <b>Transferência Automática</b> usa seu saldo em conta para aprovar compras no crédito quando o limite disponível não é suficiente. Você pode desativar as duas quando quiser nos canais de atendimento 33T Invest.</p>}

          {/* Termo de contratação */}
          <p className="text-[13px] leading-relaxed text-ink/60">
            Ao continuar, declaro que li e concordo com o <b className="text-ink/80">Contrato de Cartão de Crédito do 33T Invest</b> e autorizo na Ag {account?.branch || '—'} / CC {account?.number || '—'}, por prazo indeterminado: o débito automático do valor total ou parcial da fatura na data do vencimento e eventuais débitos por atraso, após o vencimento, até a liquidação integral e a Transferência Automática, que permite transferir valores do meu saldo em conta para o Cofrinho do Cartão sempre que o limite disponível não for suficiente para concluir uma compra. Sei que posso desativar essas funções a qualquer momento nos canais de atendimento 33T Invest. Sujeito à análise e aprovação de crédito.
          </p>
        </div>

        <Btn full size="lg" variant="primary" className="mt-3 rounded-full bg-tree-950 hover:bg-tree-900" onClick={onSubmit}>Solicitar 33T Invest Card</Btn>
      </div>
    </div>,
    document.body,
  );
}

// Autenticação biométrica (simulada em sandbox) antes de emitir o cartão.
function CardAuthSheet({ open, busy, onClose, onConfirm }: { open: boolean; busy?: boolean; onClose: () => void; onConfirm: () => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 px-6" role="dialog" aria-modal="true" aria-label="Autentique com sua digital" onClick={onClose}>
      <div className="anim-pop w-full max-w-sm rounded-3xl bg-white px-6 pb-6 pt-8 text-center" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onConfirm} disabled={busy} aria-label="Simular leitura da digital" className="mx-auto flex h-16 w-16 items-center justify-center rounded-full text-ink/55 transition hover:bg-tree-50 hover:text-tree-700 disabled:opacity-60">
          <Fingerprint size={44} strokeWidth={1.5} />
        </button>
        <h2 className="mt-3 text-[22px] font-bold tracking-tight text-ink">Autentique com sua digital</h2>
        <p className="mt-3 text-[16px] leading-snug text-ink/55">Para autenticar, coloque seu dedo no sensor de impressão digital</p>
        <Btn full size="lg" variant="primary" loading={busy} className="mt-7 rounded-full bg-tree-700 hover:bg-tree-800" onClick={onConfirm}>Autentique com sua senha</Btn>
        <button type="button" onClick={onClose} disabled={busy} className="mt-2 w-full rounded-full bg-tree-50 py-3 text-center text-[16px] font-bold text-tree-700 transition hover:bg-tree-100 disabled:opacity-60">Cancelar</button>
      </div>
    </div>,
    document.body,
  );
}

// Ilustração (SVG original) para a validação por reconhecimento facial.
const FaceArt = () => (
  <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden>
    <defs>
      <linearGradient id="face-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#eef2ea" /><stop offset="1" stopColor="#d9e4d4" /></linearGradient>
    </defs>
    <rect width="400" height="260" fill="url(#face-bg)" />
    <circle cx="316" cy="48" r="70" fill="#ffffff" opacity="0.35" />
    <circle cx="64" cy="232" r="84" fill="#14533c" opacity="0.06" />
    {/* Celular */}
    <g transform="rotate(-6 206 134)">
      <rect x="150" y="44" width="112" height="196" rx="20" fill="#0f3b2b" />
      <rect x="158" y="56" width="96" height="172" rx="13" fill="#ffffff" />
      <text x="206" y="86" textAnchor="middle" fontFamily="inherit" fontWeight="700" fontSize="12" fill="#1a1a1a">Vamos tirar</text>
      <text x="206" y="102" textAnchor="middle" fontFamily="inherit" fontWeight="700" fontSize="12" fill="#1a1a1a">sua foto?</text>
      {/* Rosto no oval */}
      <ellipse cx="206" cy="150" rx="34" ry="42" fill="#e8d5c4" />
      <path d="M176 150 a30 40 0 0 1 60 0 v18 a30 34 0 0 1 -60 0 Z" fill="#3a2e28" opacity="0.18" />
      <circle cx="194" cy="146" r="3.4" fill="#2a2320" /><circle cx="218" cy="146" r="3.4" fill="#2a2320" />
      <path d="M198 162 q8 6 16 0" stroke="#2a2320" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {/* Moldura de leitura facial */}
      <g stroke="#14533c" strokeWidth="3" fill="none" strokeLinecap="round">
        <path d="M172 118 v-10 h10" /><path d="M240 118 v-10 h-10" /><path d="M172 182 v10 h10" /><path d="M240 182 v10 h-10" />
      </g>
      <rect x="184" y="204" width="44" height="12" rx="6" fill="#101010" />
    </g>
  </svg>
);

// Tela cheia de validação por reconhecimento facial.
function FaceSheet({ open, busy, onClose, onStart }: { open: boolean; busy?: boolean; onClose: () => void; onStart: () => void }) {
  const [tips, setTips] = useState(false);
  useEffect(() => {
    if (!open) return;
    setTips(false);
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[72] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Confirme que é você">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="flex justify-end pt-[max(env(safe-area-inset-top),1.25rem)]">
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/80 transition hover:bg-black/10"><X size={20} /></button>
        </div>
        <div className="mt-2 h-56 overflow-hidden rounded-3xl"><FaceArt /></div>
        <h1 className="mt-7 text-[30px] font-bold leading-tight tracking-tight text-ink">Confirme que é você</h1>
        <p className="mt-3 text-[16px] leading-snug text-ink/45">Por segurança, vamos validar sua identidade usando uma ferramenta de reconhecimento facial.</p>
        <div className="flex-1" />
        <Btn full size="lg" variant="primary" className="rounded-full bg-tree-950 hover:bg-tree-900" onClick={() => setTips(true)}>Vamos começar<ArrowRight size={18} className="ml-1" /></Btn>
      </div>

      {/* Dicas para a foto */}
      {tips && (
        <div className="fixed inset-0 z-[74] flex flex-col justify-end bg-black/45" role="dialog" aria-modal="true" aria-label="Dicas para tirar sua foto" onClick={() => setTips(false)}>
          <div className="anim-pop mx-auto w-full max-w-xl rounded-t-3xl bg-white px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-3" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto h-1.5 w-12 rounded-full bg-black/15" />
            <div className="mt-2 flex justify-end">
              <button type="button" aria-label="Fechar" onClick={() => setTips(false)} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/5 text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
            </div>
            <h2 className="mt-1 text-[26px] font-bold tracking-tight text-ink">Siga essas dicas pra tirar sua foto</h2>
            <ul className="mt-5 space-y-3 text-[16px] text-ink/70">
              <li className="flex gap-2.5"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink/40" />Não use óculos de sol, boné ou máscara</li>
              <li className="flex gap-2.5"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink/40" />Mantenha uma expressão neutra</li>
              <li className="flex gap-2.5"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink/40" />Escolha um lugar iluminado</li>
            </ul>
            <Btn full size="lg" variant="primary" className="mt-7 rounded-full bg-tree-950 hover:bg-tree-900" onClick={onStart}>Ok, tirar foto<ArrowRight size={18} className="ml-1" /></Btn>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

// Câmera frontal para a selfie de reconhecimento facial (usa a câmera real do dispositivo).
function CameraSheet({ open, busy, onClose, onCapture }: { open: boolean; busy?: boolean; onClose: () => void; onCapture: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErr(false);
    let stream: MediaStream | null = null; let cancelled = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch { setErr(true); }
    })();
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { cancelled = true; stream?.getTracks().forEach((t) => t.stop()); document.body.style.overflow = prev; };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[76] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Tirar selfie">
      <div className="flex justify-end px-5 pt-[max(env(safe-area-inset-top),1.25rem)]">
        <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"><X size={20} /></button>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        {err ? (
          <div className="max-w-xs px-8 text-center text-white/80"><Camera size={40} className="mx-auto mb-3 text-white/60" /><p className="text-[15px] leading-snug">Não foi possível acessar a câmera. Você pode continuar mesmo assim (sandbox).</p></div>
        ) : (
          <>
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover [transform:scaleX(-1)]" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><div className="h-72 w-60 rounded-[50%] border-[3px] border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" /></div>
          </>
        )}
      </div>
      <div className="px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-5 text-center">
        <p className="mb-5 text-[15px] text-white/80">Posicione seu rosto no contorno e tire a selfie</p>
        <button type="button" onClick={onCapture} disabled={busy} aria-label="Tirar foto" className="mx-auto flex h-18 w-18 items-center justify-center rounded-full bg-white ring-4 ring-white/40 transition active:scale-95 disabled:opacity-60" style={{ height: 72, width: 72 }}>
          {busy ? <span className="h-6 w-6 animate-spin rounded-full border-[3px] border-black/20 border-t-black/70" /> : <Camera size={26} className="text-black/80" />}
        </button>
      </div>
    </div>,
    document.body,
  );
}

// Tela cheia "Analisando seu pedido" (após enviar a selfie).
function AnalyzingSheet({ open, onClose, onHome }: { open: boolean; onClose: () => void; onHome: () => void }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[78] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Analisando seu pedido">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="flex-1 pt-[max(env(safe-area-inset-top),3rem)]">
          <Hourglass size={40} className="text-tree-600" strokeWidth={1.75} />
          <h1 className="mt-5 text-[30px] font-bold leading-tight tracking-tight text-ink">Analisando seu pedido</h1>
          <p className="mt-3 text-[17px] leading-snug text-ink/55">Isso pode levar um tempo. Você receberá uma notificação quando a análise for concluída.</p>
        </div>
        <div>
          <h2 className="mb-3 text-[20px] font-bold tracking-tight text-ink">O que fazer agora?</h2>
          <button type="button" onClick={onHome} className="flex w-full items-center gap-3 rounded-2xl bg-black/[0.04] px-4 py-4 text-left transition hover:bg-black/[0.07]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/[0.06] text-ink/70"><Undo2 size={20} /></span>
            <span className="min-w-0 flex-1 text-[16px] text-ink">Ir pro início</span>
            <ChevronRight size={20} className="shrink-0 text-ink/45" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Panel({ card, reload }: { card: any; reload: () => void }) {
  const { run, busy } = useAction(); const dlg = useDialog();
  const [tab, setTab] = useState<'ctrl' | 'compras'>('ctrl');
  const [details, setDetails] = useState<any>(null); const [limit, setLimit] = useState(card.dailyLimit); const [last4, setLast4] = useState(''); const [buy, setBuy] = useState(false); const [fatOpen, setFatOpen] = useState(false); const [queroOpen, setQueroOpen] = useState(false); const [limitStep, setLimitStep] = useState<null | 'target' | 'guard'>(null);
  const purchases = useLoad<any[]>(() => get(`/cards/${card.id}/purchases`), [card.id]); const invoices = useLoad<any[]>(() => get(`/cards/${card.id}/invoices`), [card.id]);
  const upd = (body: any, ok: string, key: string) => run(async () => { await patch(`/cards/${card.id}`, body); reload(); }, { key, ok });
  const hasCredit = card.func !== 'DEBIT';
  return (
    <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
      <div className="space-y-4">
        <CardFace c={card} details={details} />
        <Card>
          <Row k="Situação"><StatusBadge s={card.status} /></Row><Row k="Emissão"><ModeBadge mode={card.mode} /></Row>
          {hasCredit && <><Row k="Limite de crédito">{brl(card.creditLimit)}</Row><Row k="Limite disponível">{brl(card.availableLimit)}</Row><div className="my-2 h-2 overflow-hidden rounded-full bg-black/8"><div className="h-full rounded-full bg-gradient-to-r from-gold-400 to-gold-600" style={{ width: `${card.creditLimit ? Math.min(100, (card.usedLimit / card.creditLimit) * 100) : 0}%` }} /></div></>}
          <Row k="Limite diário">{brl(card.dailyLimit)}</Row>
          <div className="mt-3 flex flex-wrap gap-2">
            {card.kind === 'VIRTUAL' && <Btn size="sm" variant="outline" loading={busy === 'det'} icon={<Eye size={14} />} onClick={() => (details ? setDetails(null) : run(async () => setDetails(await get(`/cards/${card.id}/details`)), { key: 'det' }))}>{details ? 'Ocultar dados' : 'Ver dados do cartão'}</Btn>}
            {card.status === 'ACTIVE' && <Btn size="sm" variant="danger" loading={busy === 'blk'} icon={<Lock size={14} />} onClick={() => upd({ status: 'BLOCKED' }, 'Cartão bloqueado.', 'blk')}>Bloquear</Btn>}
            {card.status === 'BLOCKED' && <Btn size="sm" loading={busy === 'blk'} icon={<Unlock size={14} />} onClick={() => upd({ status: 'ACTIVE' }, 'Cartão desbloqueado.', 'blk')}>Desbloquear</Btn>}
            <Btn size="sm" variant="ghost" loading={busy === 'del'} icon={<Trash2 size={14} />} onClick={async () => { if (await dlg.confirm('Cancelar este cartão definitivamente?', { danger: true })) run(async () => { await del(`/cards/${card.id}`); reload(); }, { key: 'del', ok: 'Cartão cancelado.' }); }}>Cancelar cartão</Btn>
          </div>
          {details && <div className="mt-3"><Notice kind="sandbox">{details.notice}</Notice></div>}
        </Card>
        {card.status === 'IN_TRANSIT' && <Card title="Ativar cartão físico"><p className="mb-3 text-sm text-ink/60">Ao receber o cartão, informe os 4 últimos dígitos impressos. <span className="text-sky-800">(Sandbox: final <b>{card.last4}</b>.)</span></p><div className="flex gap-2"><Input inputMode="numeric" maxLength={4} placeholder="0000" value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))} className="tabular text-center tracking-[0.4em]" /><Btn loading={busy === 'act'} onClick={() => run(async () => { await post(`/cards/${card.id}/activate`, { last4 }); reload(); }, { key: 'act', ok: 'Cartão ativado.' })}>Ativar</Btn></div></Card>}
      </div>
      <div>
        <Tabs value={tab} onChange={(t) => (t === 'faturas' ? setFatOpen(true) : setTab(t as 'ctrl' | 'compras'))} tabs={[{ id: 'ctrl', label: 'Limites e controles' }, { id: 'compras', label: 'Histórico de compras' }, ...(hasCredit ? [{ id: 'faturas' as const, label: 'Faturas' }] : [])]} />
        {tab === 'ctrl' && <Card>
          <Field label="Limite diário de compras" hint="Vale para débito e crédito."><div className="flex gap-2"><MoneyInput value={limit} onChange={setLimit} /><Btn variant="outline" loading={busy === 'lim'} disabled={limit === card.dailyLimit || limit <= 0} onClick={() => upd({ dailyLimit: limit }, 'Limite diário atualizado.', 'lim')}>Salvar</Btn></div></Field>
          <div className="mt-4 divide-y divide-black/5"><Toggle label="Pagamento por aproximação (NFC)" checked={card.contactless} disabled={busy === 'nfc'} onChange={(v) => upd({ contactless: v }, v ? 'Aproximação ativada.' : 'Aproximação desativada.', 'nfc')} /><Toggle label="Compras online" checked={card.online} disabled={busy === 'onl'} onChange={(v) => upd({ online: v }, v ? 'Compras online ativadas.' : 'Compras online desativadas.', 'onl')} /></div>
          {card.kind === 'VIRTUAL' && hasCredit && card.status === 'ACTIVE' && <button type="button" onClick={() => setQueroOpen(true)} className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-tree-600 px-4 py-4 text-left text-white transition hover:bg-tree-700"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15"><TrendingUp size={20} /></span><span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">Aumentar o Limite do meu Cartão Virtual</span><span className="block text-[12.5px] text-white/70">Guarde no Cofrinho do Cartão e ganhe Limite Extra.</span></span><ChevronRight size={20} className="shrink-0 text-white/70" /></button>}
          <div className="mt-4 rounded-2xl bg-sky-50 p-4 ring-1 ring-sky-200"><p className="text-[13px] font-semibold text-sky-900">Simular compra (sandbox)</p><p className="mb-3 mt-1 text-[12.5px] text-sky-900/80">Gera uma autorização simulada para testar limites, bloqueio e fatura.</p><Btn size="sm" icon={<ShoppingBag size={14} />} onClick={() => setBuy(true)}>Simular compra</Btn></div>
        </Card>}
        {tab === 'compras' && <Card pad={false}><div className="px-2 py-3"><Loadable q={purchases}>{(rows) => <Table empty="Nenhuma compra neste cartão." rows={rows} cols={[{ h: 'Data', r: (p) => fmtDateTime(p.createdAt) }, { h: 'Estabelecimento', r: (p) => <><b className="font-medium">{p.merchant}</b>{p.category && <span className="text-xs text-ink/55"> · {p.category}</span>}</> }, { h: 'Forma', r: (p) => (p.method === 'DEBIT' ? 'Débito' : p.installments > 1 ? `Crédito ${p.installments}x` : 'Crédito à vista') }, { h: 'Valor', right: true, r: (p) => brl(p.amount) }]} />}</Loadable></div></Card>}
      </div>
      <SimPurchase open={buy} onClose={() => setBuy(false)} card={card} onDone={() => { purchases.reload(); invoices.reload(); reload(); }} />
      <MinhasFaturas card={card} open={fatOpen} onClose={() => setFatOpen(false)} reload={() => { invoices.reload(); purchases.reload(); reload(); }} />
      <QueroMaisLimite card={card} open={queroOpen} onClose={() => setQueroOpen(false)} onTarget={() => setLimitStep('target')} onCofrinho={() => setLimitStep('guard')} />
      <CardLimitFlow card={card} open={!!limitStep} startStep={limitStep || 'guard'} onClose={() => setLimitStep(null)} onDone={() => { setLimitStep(null); setQueroOpen(false); reload(); }} />
    </div>
  );
}

// Página "Central de ajuda" (tela cheia): busca + perguntas frequentes por seção.
const AJUDA_VIAGENS = (
  <>
    <p>Se você possui um <b>33T Invest Card Black</b>, você tem diversos <b>serviços e benefícios*</b> para deixar suas <b>viagens</b> ainda mais <b>completas e seguras</b> – tudo através da <b>Mastercard</b>. Veja abaixo os detalhes:</p>
    <p className="pt-4"><b>Seguro Viagem (MasterAssist Plus)</b><br />O MasterAssist Plus oferece <b>cobertura de seguro viagem gratuita</b> para titulares do cartão Black, cobrindo despesas médicas, hospitalares e outros imprevistos em <b>viagens internacionais e nacionais</b>.<br />O seguro é <b>ativado automaticamente</b> ao <b>comprar passagens com o cartão</b>. Assim, você e sua família viajam tranquilos para qualquer parte do mundo sabendo que ao comprar suas passagens com o cartão Black podem contar com <b>assistência médica</b>.</p>
    <p className="pt-4"><b className="text-[15px]">Condições de Cobertura:</b><br />Passagens compradas com o 33T Invest Card Black;<br />Emissão do Bilhete de Seguro antes da viagem é necessária;<br />Cobertura de despesas médicas até USD 175.000;<br />A cobertura inclui diversos outros benefícios, como traslado médico e despesas de hospedagem de pets.</p>
    <p className="pt-6"><b>Seguro de Bagagem</b><br />O Seguro de Bagagem cobre <b>perda ou extravio de bagagens</b> durante viagens pagas com o cartão Black, oferecendo <b>reembolso</b> para <b>itens perdidos</b>. A <b>ativação</b> do seguro é feita <b>automaticamente</b> ao <b>comprar passagens com o cartão</b>.</p>
    <p className="pt-4"><b className="text-[15px]">Condições de Cobertura:</b><br />Cobertura de até USD 3.000 por perda de bagagem;<br />Para atrasos superiores a 4 horas, até USD 600 de reembolso para itens essenciais.</p>
    <p className="pt-6"><b>Cancelamento de Viagem</b><br />Esse benefício cobre os <b>custos de cancelamento de viagens</b> devido a <b>emergências</b>, como doenças ou problemas familiares. A <b>ativação</b> do serviço é feita <b>automaticamente</b> ao <b>comprar passagens com o cartão</b>.</p>
    <p className="pt-4"><b className="text-[15px]">Condições de Cobertura:</b><br />Cobertura de até USD 3.000 para despesas de viagem e acomodações pré-pagas;<br />Cobertura aplicável para emergências familiares ou problemas médicos graves.</p>
    <p className="pt-6"><b>Acesso a Salas VIP de aeroportos</b><br />O cartão Black oferece <b>acesso gratuito**</b> às <b>Salas VIP de aeroportos</b>, como o <b>Aeroporto Internacional de Guarulhos</b>. As salas VIP oferecem conforto, internet, área de descanso, snacks e muito mais. Para <b>acessar</b>, é só <b>apresentar seu cartão Black na entrada da sala VIP</b>.</p>
    <p className="pt-4"><b className="text-[15px]">Termos e Condições da Sala VIP Lounge by Mastercard Black:</b><br /><b>Localização</b>: Terminal 3 do Aeroporto Internacional de Guarulhos, São Paulo;<br /><b>Acesso gratuito para titulares do cartão</b>; acompanhantes pagam R$ 200 por pessoa;<br />Dependentes com até 12 anos entram gratuitamente;<br /><b>Horário de funcionamento</b>: 10h00 às 23h30.</p>
    <p className="pt-6 italic">**Desde 01/09/2025 a Mastercard implantou uma nova política de acesso à Sala VIP Lounge e ao Lounge Mastercard Black, localizados no Terminal 3 do Aeroporto de Guarulhos: Com essa política, os portadores dos cartões Mastercard Black seguem com acesso ilimitado a ambos, porém, para acessar gratuitamente, devem ter um gasto acumulado de R$15.000 nas 3 últimas faturas anteriores ao mês da visita. Caso o valor mínimo não seja atingido, o acesso será permitido somente mediante a pagamento de R$ 200,00.</p>
    <p className="pt-2 italic"><b>Sabendo da importância da sala VIP para os nossos clientes, os cartões 33T Invest Card Black e cartão Epic continuam oferecendo acessos gratuitos e ilimitados nas salas acima citadas, sem exigência de gasto mínimo.</b></p>
    <p className="pt-6">Para mais informações sobre os benefícios da Mastercard, acesse o Menu de benefícios do seu cartão através de Cartões &gt; Benefícios do cartão.</p>
    <p className="pt-6 italic">*As informações contidas sobre os benefícios da Mastercard Surpreenda são meramente informativas e podem não representar a descrição completa dos termos, condições e benefícios. Material com informações reduzidas. Condições sujeitas a alteração ou encerramento sem aviso prévio e de responsabilidade única e exclusiva da Mastercard e seus fornecedores. Antes de finalizar sua compra, consulte condições e regras no site oficial da bandeira.</p>
  </>
);
const AJUDA_FAQ: { q: string; a: string; rich?: React.ReactNode }[] = [
  { q: 'Tenho um 33T Invest Card Black, quais são os benefícios para viagens que tenho?', a: '', rich: AJUDA_VIAGENS },
  { q: 'Quais as vantagens e benefícios do 33T Invest Card?', a: 'O 33T Invest Card oferece cashback em compras, parcelamento de fatura, cartão virtual para compras online, programa de pontos e controle total pelo app: limites, bloqueio e aproximação (NFC).' },
  { q: 'Preciso pagar anuidade no 33T Invest Card?', a: 'Não. O 33T Invest Card é isento de anuidade. Nas modalidades Black e Platinum, a isenção segue as regras da campanha vigente de gastos mínimos mensais.' },
  { q: 'Como eu acesso as salas VIP do programa LoungeKey?', a: 'Baixe o app LoungeKey, cadastre seu 33T Invest Card Black e apresente o QR Code gerado na entrada da sala VIP. O acesso é confirmado na hora, sem precisar de convite impresso.' },
  { q: 'Como funciona a campanha de isenção de anuidade para 33T Invest Card Black e Platinum?', a: 'Gastando o valor mínimo mensal da campanha (R$ 5.000 no Black e R$ 3.000 no Platinum) na fatura, a anuidade do mês seguinte é isentada automaticamente. O acompanhamento fica disponível no app.' },
  { q: 'Como funciona o Cashback no cartão 33T Invest Black e Platinum?', a: 'Uma parte de cada compra volta para você: até 1% no Black e 0,5% no Platinum. O cashback cai direto na sua conta 33T Invest em até 2 dias úteis após o pagamento da fatura.' },
  { q: 'Quais são os benefícios do meu cartão 33T Invest Black?', a: 'Salas VIP LoungeKey, cashback de até 1%, seguro viagem, compra protegida, garantia estendida, concierge 24h e Mastercard Surpreenda. Tudo sem anuidade dentro da campanha de isenção.' },
  { q: 'Quais são os benefícios do meu cartão 33T Invest Platinum?', a: 'Cashback de 0,5%, compra protegida, garantia estendida, seguro viagem e acesso ao programa Mastercard Surpreenda. A anuidade pode ser isentada pela campanha de gastos mensais.' },
];
export function CentralAjuda({ open, onClose, onNav }: { open: boolean; onClose: () => void; onNav?: (path: string) => void }) {
  const nav = useNavigate(); const toast = useToast();
  const [query, setQuery] = useState('');
  const [secOpen, setSecOpen] = useState(true);
  const [sel, setSel] = useState<(typeof AJUDA_FAQ)[number] | null>(null);
  const go = (path: string) => (onNav ? onNav(path) : (onClose(), nav(path)));
  useEffect(() => {
    if (!open) return;
    setQuery(''); setSecOpen(true); setSel(null);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') (sel ? setSel(null) : onClose()); };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, sel, onClose]);
  if (!open) return null;
  const items = AJUDA_FAQ.filter((f) => f.q.toLowerCase().includes(query.trim().toLowerCase()));
  return createPortal(
    <div className="fixed inset-0 z-[86] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Central de ajuda">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="relative flex items-center px-5 pt-[max(env(safe-area-inset-top),1.5rem)]">
          <button type="button" onClick={onClose} aria-label="Voltar" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
          <span className="absolute left-1/2 -translate-x-1/2 text-[16px] font-semibold text-ink">Central de ajuda</span>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 pt-5">
          <label className="flex items-center gap-3 rounded-full bg-black/[0.05] px-4 py-3">
            <Search size={19} className="shrink-0 text-ink/45" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar" className="w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-ink/40" />
          </label>
          <button type="button" onClick={() => setSecOpen((v) => !v)} className="mt-8 flex w-full items-center justify-between py-2 text-left">
            <span className="text-[16px] font-medium text-ink">Vantagens e Promoções</span>
            <ChevronUp size={20} className={cx('text-ink transition-transform', !secOpen && 'rotate-180')} />
          </button>
          {secOpen && (
            <div className="divide-y divide-black/10 border-t border-black/10">
              {items.length === 0 && <p className="py-6 text-[14px] text-ink/50">Nenhum resultado para "{query}".</p>}
              {items.map((f) => (
                <button key={f.q} type="button" onClick={() => setSel(f)} className="flex w-full items-center gap-4 py-5 pl-3 text-left transition hover:bg-black/[0.02]">
                  <span className="min-w-0 flex-1 text-[15px] leading-relaxed text-ink">{f.q}</span>
                  <ChevronRight size={20} className="shrink-0 text-ink/60" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {sel && (
        <div className="absolute inset-0 z-10 flex flex-col bg-white">
          <div className="relative mx-auto flex h-full w-full max-w-xl flex-col">
            <div className="relative flex items-center px-5 pt-[max(env(safe-area-inset-top),1.5rem)]">
              <button type="button" onClick={() => setSel(null)} aria-label="Voltar" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
              <span className="absolute left-1/2 -translate-x-1/2 text-[16px] font-semibold text-ink">Central de ajuda</span>
            </div>
            <div className={cx('scroll-thin flex-1 overflow-y-auto px-5 pt-6', sel.rich && 'pb-44')}>
              {sel.rich ? (
                <>
                  <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink">{sel.q}</h1>
                  <div className="mt-8 text-[16.5px] leading-relaxed text-ink/85">{sel.rich}</div>
                  <div className="mt-10 rounded-3xl border border-black/15 p-6 text-center">
                    <p className="text-[18px] font-bold tracking-tight text-ink">Essa informação foi útil?</p>
                    <div className="mt-4 flex justify-center gap-3">
                      <button type="button" aria-label="Sim, foi útil" onClick={() => toast('ok', 'Obrigado pelo seu feedback!')} className="flex h-12 w-12 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ThumbsUp size={20} /></button>
                      <button type="button" aria-label="Não foi útil" onClick={() => toast('ok', 'Obrigado pelo seu feedback!')} className="flex h-12 w-12 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ThumbsDown size={20} /></button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[19px] font-bold leading-snug tracking-tight text-ink">{sel.q}</p>
                  <p className="mt-4 text-[15px] leading-relaxed text-ink/75">{sel.a}</p>
                </>
              )}
            </div>
            {sel.rich && (
              <div className="absolute inset-x-0 bottom-0 space-y-3 px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
                <button type="button" onClick={() => go('/cartoes')} className="w-full rounded-full bg-ink py-4 text-[15px] font-bold text-white transition hover:bg-ink/90">Acessar meu 33T Invest Card</button>
                <button type="button" onClick={() => go('/atendimento')} className="w-full rounded-full bg-[#f2f2f2]/95 py-4 text-[15px] font-semibold text-ink backdrop-blur-sm transition hover:bg-black/10">Converse com o 33T Invest</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

// Página "Minhas faturas" (tela cheia aberta pela aba Faturas).
function MinhasFaturas({ card, open, onClose, reload }: { card: any; open: boolean; onClose: () => void; reload: () => void }) {
  const nav = useNavigate(); const toast = useToast(); const { run, busy } = useAction();
  const [hide, setHide] = useState(false); const [histOpen, setHistOpen] = useState(false); const [installInv, setInstallInv] = useState<any>(null); const [benOpen, setBenOpen] = useState(false); const [ajudaOpen, setAjudaOpen] = useState(false);
  const invoices = useLoad<any[]>(() => (open ? get(`/cards/${card.id}/invoices`) : Promise.resolve([])), [open, card.id]);
  const purchases = useLoad<any[]>(() => (open ? get(`/cards/${card.id}/purchases`) : Promise.resolve([])), [open, card.id]);
  useEffect(() => {
    if (!open) return;
    setHide(false); setHistOpen(false); setInstallInv(null);
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const rows = invoices.data || [];
  const openInv = rows.find((i) => i.status === 'OPEN') || rows[0] || null;
  const balance = openInv ? openInv.total - openInv.paid : 0;
  const lanc = (purchases.data || []).filter((p) => openInv && p.invoiceId === openInv.id);
  const monthName = (ref?: string) => { const [y, m] = (ref || '').split('-'); const d = y ? new Date(Number(y), Number(m) - 1, 1) : new Date(); const s = d.toLocaleDateString('pt-BR', { month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); };
  const closeDate = openInv ? fmtDate(new Date(new Date(openInv.dueDate).getTime() - 7 * 86400000).toISOString().slice(0, 10)) : '—';
  const show = (c: number) => (hide ? '•••••' : brl(c));
  const options = [
    { icon: Clock, label: 'Próximas faturas', onClick: () => toast('ok', 'Em breve você verá a projeção das próximas faturas.') },
    { icon: List, label: 'Histórico de faturas', onClick: () => setHistOpen(true) },
    { icon: Calendar, label: 'Data de vencimento', sub: `Todo dia ${new Date(openInv?.dueDate || Date.now()).getUTCDate() || 10}`, onClick: () => toast('ok', 'A fatura do seu cartão vence todo dia 10.') },
    { icon: Headphones, label: 'Central de ajuda', onClick: () => setAjudaOpen(true) },
  ];
  return (
    <>
      {createPortal(
        <div className="fixed inset-0 z-[80] flex flex-col bg-[#f4f4f5]" role="dialog" aria-modal="true" aria-label="Minhas faturas">
          <div className="mx-auto flex h-full w-full max-w-xl flex-col pb-[max(env(safe-area-inset-bottom),1.25rem)]">
            <div className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),1.5rem)]">
              <button type="button" onClick={onClose} aria-label="Voltar" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
              <span className="text-[16px] font-semibold text-ink">Minhas faturas</span>
              <button type="button" onClick={() => toast('ok', 'Opções da fatura logo abaixo.')} aria-label="Menu" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><Menu size={20} /></button>
            </div>
            <div className="scroll-thin flex-1 overflow-y-auto px-4 pt-4">
              <div className="rounded-2xl bg-white p-5 shadow-sm">
                <span className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-[14px] font-semibold text-white"><span className="h-2 w-2 rounded-full bg-sky-400" />{monthName(openInv?.refMonth)}</span>
                <div className="mt-4 flex items-start justify-between">
                  <div><p className="text-[22px] font-bold leading-tight tracking-tight text-ink">Fatura aberta<br />{show(openInv?.total ?? 0)}</p><p className="mt-1 text-[14px] text-ink/55">Fecha em {closeDate}</p></div>
                  <button type="button" onClick={() => setHide((v) => !v)} aria-label={hide ? 'Mostrar valor' : 'Ocultar valor'} className="mt-1 text-ink/45">{hide ? <Eye size={22} /> : <EyeOff size={22} />}</button>
                </div>
                {balance > 0
                  ? <div className="mt-4 flex gap-2"><Btn className="rounded-full bg-ink hover:bg-ink/90" loading={busy === 'pay'} onClick={() => run(async () => { await post(`/cards/invoices/${openInv.id}/pay`); invoices.reload(); reload(); }, { key: 'pay', ok: 'Fatura paga com saldo da conta.' })}>Pagar fatura {brl(balance)}</Btn><Btn variant="outline" className="rounded-full" onClick={() => setInstallInv(openInv)}>Parcelar</Btn></div>
                  : <button type="button" onClick={() => setBenOpen(true)} className="mt-4 rounded-full bg-ink px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-ink/90">Conhecer benefícios do cartão</button>}
              </div>

              <div className="mt-4 rounded-2xl bg-white p-5 shadow-sm">
                <p className="text-[18px] font-bold tracking-tight text-ink">Lançamentos</p>
                {lanc.length === 0 ? (
                  <div className="flex flex-col items-center py-6 text-center">
                    <span className="flex h-20 w-20 items-center justify-center rounded-full bg-black/[0.04] text-ink/45"><ShoppingBag size={28} /></span>
                    <p className="mt-4 text-[17px] font-semibold text-ink">Nenhuma compra nessa fatura ainda</p>
                    <p className="mt-1 max-w-xs text-[14px] leading-snug text-ink/55">Suas compras vão aparecer aqui quando você usar o cartão.</p>
                    <Btn className="mt-5 rounded-full bg-ink hover:bg-ink/90" onClick={() => { onClose(); nav('/loja'); }}>Aproveitar ofertas da Loja 33T Invest</Btn>
                  </div>
                ) : (
                  <div className="mt-2 divide-y divide-black/5">
                    {lanc.map((p) => (
                      <div key={p.id} className="flex items-center gap-3 py-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/[0.05] text-ink/60"><ShoppingBag size={18} /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium text-ink">{p.merchant}</span><span className="block text-[12.5px] text-ink/55">{fmtDate(p.createdAt)}{p.installments > 1 ? ` · ${p.installments}x` : ''}</span></span>
                        <span className="shrink-0 text-[15px] font-semibold text-ink">{show(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4 overflow-hidden rounded-2xl bg-white shadow-sm">
                <p className="px-5 pt-5 text-[18px] font-bold tracking-tight text-ink">Opções de fatura</p>
                <div className="mt-2 divide-y divide-black/5">
                  {options.map((o, i) => (
                    <button key={i} type="button" onClick={o.onClick} className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-black/[0.02]">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink/70"><o.icon size={22} /></span>
                      <span className="min-w-0 flex-1"><span className="block text-[16px] font-medium text-ink">{o.label}</span>{o.sub && <span className="block text-[13px] text-ink/50">{o.sub}</span>}</span>
                      <ChevronRight size={20} className="shrink-0 text-ink/35" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {histOpen && createPortal(
        <div className="fixed inset-0 z-[82] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Histórico de faturas">
          <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
            <div className="flex items-center gap-3 pt-[max(env(safe-area-inset-top),1.5rem)]"><button type="button" onClick={() => setHistOpen(false)} aria-label="Voltar" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button><span className="text-[16px] font-semibold text-ink">Histórico de faturas</span></div>
            <div className="scroll-thin flex-1 overflow-y-auto pt-4">
              <Loadable q={invoices}>{(all) => <Table empty="Nenhuma fatura." rows={all} cols={[{ h: 'Referência', r: (i) => i.refMonth.split('-').reverse().join('/') }, { h: 'Vencimento', r: (i) => fmtDate(i.dueDate) }, { h: 'Total', right: true, r: (i) => brl(i.total) }, { h: 'Pago', right: true, r: (i) => brl(i.paid) }, { h: 'Status', r: (i) => <StatusBadge s={i.status} /> },
                { h: '', right: true, r: (i) => {
                  if (i.status === 'PARCELADA') return i.plan?.remaining > 0
                    ? <span className="inline-flex items-center gap-2"><span className="text-xs text-ink/55">Parcelada {i.plan.installments}x · restam {i.plan.remaining}</span><Btn size="sm" variant="outline" loading={busy === 'ant' + i.id} onClick={() => run(async () => { await post(`/cards/invoices/${i.id}/anticipate`); invoices.reload(); reload(); }, { key: 'ant' + i.id, ok: 'Parcelas antecipadas com desconto.' })}>Antecipar</Btn></span>
                    : <span className="text-xs text-ink/55">Parcelada {i.plan?.installments}x</span>;
                  return i.total - i.paid > 0 ? <span className="inline-flex gap-1.5"><Btn size="sm" variant="gold" loading={busy === i.id} onClick={() => run(async () => { await post(`/cards/invoices/${i.id}/pay`); invoices.reload(); reload(); }, { key: i.id, ok: 'Fatura paga com saldo da conta.' })}>Pagar {brl(i.total - i.paid)}</Btn><Btn size="sm" variant="outline" onClick={() => setInstallInv(i)}>Parcelar</Btn></span> : null;
                } }]} />}</Loadable>
            </div>
          </div>
        </div>,
        document.body,
      )}

      <InstallmentModal inv={installInv} onClose={() => setInstallInv(null)} onDone={() => { invoices.reload(); reload(); }} />
      <BeneficiosCartao open={benOpen} onClose={() => setBenOpen(false)} />
      <CentralAjuda open={ajudaOpen} onClose={() => setAjudaOpen(false)} onNav={(p) => { setAjudaOpen(false); onClose(); nav(p); }} />
    </>
  );
}

// Página "Benefícios do cartão" (tela cheia).
function BeneficiosCartao({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate(); const toast = useToast();
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
  const [addOpen, setAddOpen] = useState(false); const [ajudaOpen, setAjudaOpen] = useState(false);
  useEffect(() => { if (!open) { setAddOpen(false); setAjudaOpen(false); } }, [open]);
  if (!open) return null;
  const go = (path: string) => { onClose(); nav(path); };
  const exp = [
    { icon: Utensils, label: 'Reserva de Restaurante', onClick: () => go('/servicos') },
    { icon: ShoppingCart, label: 'Cashback na Loja 33T Invest', onClick: () => go('/loja') },
    { icon: Plane, label: '33T Invest Viagens', onClick: () => toast('ok', '33T Invest Viagens: passagens e hotéis com cashback (em breve).') },
    { icon: Ticket, label: 'Ingressos', onClick: () => toast('ok', 'Ingressos para shows e eventos (em breve).') },
  ];
  const promos = [
    { name: 'AliExpress', color: '#e62e04', cb: '15%' },
    { name: 'Amazon', color: '#ff9900', cb: '5%' },
    { name: 'Magalu', color: '#0086ff', cb: '2%' },
    { name: 'Samsung', color: '#1428a0', cb: '3%' },
    { name: 'Shopee', color: '#ee4d2d', cb: '4%' },
  ];
  return (
    <>
    <CartaoAdicional open={addOpen} onClose={() => setAddOpen(false)} />
    <CentralAjuda open={ajudaOpen} onClose={() => setAjudaOpen(false)} onNav={(p) => { setAjudaOpen(false); go(p); }} />
    {createPortal(
    <div className="fixed inset-0 z-[84] flex flex-col bg-[#f4f4f5]" role="dialog" aria-modal="true" aria-label="Benefícios do cartão">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),1.5rem)]">
          <button type="button" onClick={onClose} aria-label="Voltar" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
          <span className="text-[16px] font-semibold text-ink">Benefícios do cartão</span>
          <button type="button" onClick={() => toast('ok', 'Aproveite os benefícios do seu cartão 33T Invest.')} aria-label="Ajuda" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><HelpCircle size={19} /></button>
        </div>
        <div className="scroll-thin flex-1 space-y-3 overflow-y-auto px-4 pt-4">
          {/* Troque pontos por ofertas */}
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-[18px] font-bold tracking-tight text-ink">Troque pontos por ofertas</p>
            <div className="relative mt-4 overflow-hidden rounded-2xl bg-gradient-to-br from-tree-500 to-tree-700 p-5 text-white">
              <span className="absolute right-4 top-4 flex h-9 w-11 items-center justify-center rounded-lg bg-white/15"><span className="flex"><span className="h-5 w-5 rounded-full bg-[#eb001b]" /><span className="-ml-2 h-5 w-5 rounded-full bg-[#f79e1b]/90" /></span></span>
              <p className="text-[13px] text-white/80">Programa Surpreenda</p>
              <p className="mt-1 max-w-[80%] text-[18px] font-bold leading-snug">Troque pontos por ofertas em lojas e restaurantes</p>
              <button type="button" onClick={() => go('/pontos')} className="mt-4 rounded-full bg-white px-5 py-2.5 text-[14px] font-bold text-tree-800 transition hover:bg-white/90">Acessar agora</button>
            </div>
          </div>
          {/* Pula compra */}
          <button type="button" onClick={() => toast('ok', 'Pula compra: adie uma compra para a próxima fatura (simulado).')} className="flex w-full items-center gap-3 rounded-2xl bg-gradient-to-br from-tree-500 to-tree-700 p-5 text-left text-white transition hover:brightness-105">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15"><SkipForward size={22} /></span>
            <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold">Pula compra</span><span className="block text-[13.5px] leading-snug text-white/80">Ganhe mais tempo pagando sua compra na próxima fatura.</span></span>
            <ArrowRight size={20} className="shrink-0 text-white/80" />
          </button>
          {/* Experiências 33T Invest */}
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-[18px] font-bold tracking-tight text-ink">Experiências 33T Invest</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {exp.map((e, i) => (
                <button key={i} type="button" onClick={e.onClick} className="flex flex-col items-start gap-6 rounded-2xl bg-black/[0.04] p-4 text-left transition hover:bg-black/[0.07]">
                  <e.icon size={24} className="text-ink/75" />
                  <span className="text-[15px] font-medium leading-snug text-ink">{e.label}</span>
                </button>
              ))}
            </div>
          </div>
          {/* Benefícios para compras */}
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-[18px] font-bold tracking-tight text-ink">Benefícios para compras</p>
            <div className="scroll-thin -mx-1 mt-4 flex gap-3 overflow-x-auto px-1 pb-1">
              <button type="button" onClick={() => setAddOpen(true)} className="relative flex h-40 w-44 shrink-0 flex-col justify-end rounded-2xl bg-gradient-to-br from-tree-500 to-tree-700 p-4 text-left text-white transition hover:brightness-105">
                <span className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"><CreditCardIcon size={20} /></span>
                <span className="text-[15px] font-semibold">Cartão adicional</span>
              </button>
              {[{ icon: ShieldCheck, label: 'Compra protegida' }, { icon: Plane, label: 'Seguro viagem' }].map((b, i) => (
                <button key={i} type="button" onClick={() => toast('ok', `${b.label}: benefício do seu cartão 33T Invest (em breve).`)} className="relative flex h-40 w-44 shrink-0 flex-col justify-end rounded-2xl bg-black/[0.04] p-4 text-left transition hover:bg-black/[0.07]">
                  <span className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-xl bg-black/[0.06] text-ink/60"><b.icon size={20} /></span>
                  <span className="text-[15px] font-semibold text-ink">{b.label}</span>
                </button>
              ))}
            </div>
          </div>
          {/* Assistências do cartão */}
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
            <p className="px-5 pt-5 text-[18px] font-bold tracking-tight text-ink">Assistências do cartão</p>
            <div className="mt-3 divide-y divide-black/5">
              <button type="button" onClick={() => setAjudaOpen(true)} className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-black/[0.02]"><span className="flex-1 text-[16px] font-medium text-ink">Central de ajuda</span><Headphones size={20} className="text-ink/60" /></button>
              <button type="button" onClick={() => go('/configuracoes')} className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-black/[0.02]"><span className="flex-1 text-[16px] font-medium text-ink">Central de Segurança</span><ShieldCheck size={20} className="text-ink/60" /></button>
            </div>
          </div>
          {/* Promoções */}
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-[18px] font-bold tracking-tight text-ink">Promoções</p>
            <div className="scroll-thin -mx-1 mt-4 flex gap-4 overflow-x-auto px-1 pb-1">
              {promos.map((p) => (
                <button key={p.name} type="button" onClick={() => go('/loja')} className="flex w-20 shrink-0 flex-col items-center gap-2 text-center">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full text-[13px] font-bold text-white" style={{ background: p.color }}>{p.name.slice(0, 4)}</span>
                  <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold text-white">{p.cb} CASHBACK</span>
                  <span className="text-[12.5px] leading-tight text-ink/70">{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )}
    </>
  );
}

// Fluxo "Cartão adicional" (lista → formulário de dados do dependente).
function AddCardField({ label, value, onChange, counter, help, inputMode, maxLength }: { label: string; value: string; onChange: (v: string) => void; counter?: number; help?: () => void; inputMode?: any; maxLength?: number }) {
  return (
    <div className="rounded-xl bg-black/[0.04] px-4 pt-3">
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1">
          {value && <span className="block text-[12px] font-medium text-ink/55">{label}</span>}
          <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={value ? '' : label} inputMode={inputMode} maxLength={maxLength} className="w-full bg-transparent pb-2 pt-1 text-[16px] text-ink outline-none placeholder:text-ink/55" />
        </label>
        {help && <button type="button" onClick={help} aria-label="Ajuda" className="mb-2 shrink-0 text-ink/50"><HelpCircle size={20} /></button>}
      </div>
      <div className="h-px bg-ink/15" />
      {counter != null && <div className="py-1 text-right text-[12px] text-ink/45">{value.length}/{counter}</div>}
    </div>
  );
}

function CartaoAdicional({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth(); const toast = useToast();
  const KEY = `tree.addcards.${user?.id || 'anon'}`;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') as any[]; } catch { return []; } };
  const [step, setStep] = useState<'list' | 'form'>('list');
  const [cards, setCards] = useState<any[]>([]);
  const [name, setName] = useState(''); const [birth, setBirth] = useState(''); const [cpf, setCpf] = useState(''); const [nick, setNick] = useState('');
  useEffect(() => {
    if (!open) return;
    setStep('list'); setCards(read()); setName(''); setBirth(''); setCpf(''); setNick('');
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const onlyDigits = (s: string) => s.replace(/\D/g, '');
  const maskCpf = (s: string) => { const d = onlyDigits(s).slice(0, 11); return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'); };
  const maskDate = (s: string) => { const d = onlyDigits(s).slice(0, 8); if (d.length > 4) return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`; if (d.length > 2) return `${d.slice(0, 2)}/${d.slice(2)}`; return d; };
  const canSubmit = name.trim().length >= 3 && onlyDigits(cpf).length === 11 && nick.trim().length >= 1 && onlyDigits(birth).length === 8;
  const submit = () => {
    const last4 = String(1000 + Math.floor(Math.random() * 9000));
    const next = [...cards, { id: `a_${Date.now()}_${Math.floor(Math.random() * 1e6)}`, name: name.trim(), cpf: maskCpf(cpf), birth, nick: nick.trim(), last4, createdAt: new Date().toISOString() }];
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignora */ }
    setCards(next); setStep('list'); setName(''); setBirth(''); setCpf(''); setNick('');
    toast('ok', `Cartão adicional de ${next[next.length - 1].name.split(' ')[0]} solicitado.`);
  };

  if (step === 'form') return createPortal(
    <div className="fixed inset-0 z-[88] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Dados do cartão adicional">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="flex items-center justify-between pt-[max(env(safe-area-inset-top),1.5rem)]">
          <button type="button" onClick={() => setStep('list')} className="flex items-center gap-1 text-[17px] font-semibold text-ink"><ArrowLeft size={22} /> Voltar</button>
          <button type="button" onClick={() => toast('ok', 'Preencha os dados de quem vai usar o cartão adicional.')} aria-label="Ajuda" className="text-ink/70"><HelpCircle size={22} /></button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto pt-5">
          <h1 className="text-[30px] font-bold leading-tight tracking-tight text-ink">Dados do cartão adicional</h1>
          <p className="mt-2 text-[16px] text-ink/60">Preencha os dados de quem vai usar o cartão.</p>
          <div className="mt-6 space-y-5">
            <AddCardField label="Nome completo (pode ser o nome social)" value={name} onChange={(v) => setName(v.slice(0, 100))} counter={100} />
            <AddCardField label="Data de nascimento" value={birth} onChange={(v) => setBirth(maskDate(v))} inputMode="numeric" />
            <AddCardField label="CPF" value={cpf} onChange={(v) => setCpf(maskCpf(v))} inputMode="numeric" />
            <AddCardField label="Apelido" value={nick} onChange={(v) => setNick(v.slice(0, 16))} counter={16} help={() => toast('ok', 'O apelido ajuda a identificar o cartão adicional no app.')} />
          </div>
          <div className="mt-5"><Notice>Você poderá escolher o limite de uso do adicional diretamente no aplicativo.</Notice></div>
        </div>
        <Btn full size="lg" disabled={!canSubmit} onClick={submit}>Continuar</Btn>
      </div>
    </div>,
    document.body,
  );

  return createPortal(
    <div className="fixed inset-0 z-[88] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Meus cartões adicionais">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="flex items-center justify-between pt-[max(env(safe-area-inset-top),1.5rem)]">
          <button type="button" onClick={onClose} aria-label="Voltar" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
          <button type="button" onClick={() => toast('ok', 'Cartões adicionais para pessoas da sua confiança, com limite que você controla.')} aria-label="Ajuda" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-ink/70 transition hover:bg-black/10"><HelpCircle size={19} /></button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto pt-5">
          <h1 className="text-[30px] font-bold leading-tight tracking-tight text-ink">Meus cartões adicionais</h1>
          <p className="mt-2 text-[16px] text-ink/55">{cards.length} de 2 cartões disponíveis</p>
          <div className="mt-6 space-y-3">
            {cards.map((c) => (
              <div key={c.id} className="flex items-center gap-3 rounded-2xl bg-black/[0.04] p-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tree-600 text-white"><CreditCardIcon size={20} /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold text-ink">{c.nick || c.name}</span><span className="block text-[12.5px] text-ink/55">{c.name} · final {c.last4}</span></span>
              </div>
            ))}
          </div>
          <Btn full size="lg" className="mt-6 rounded-full bg-ink hover:bg-ink/90" disabled={cards.length >= 2} onClick={() => setStep('form')}>Pedir novo cartão adicional</Btn>
          {cards.length >= 2 && <p className="mt-2 text-center text-[13px] text-ink/50">Você atingiu o limite de 2 cartões adicionais.</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function InstallmentModal({ inv, onClose, onDone }: { inv: any; onClose: () => void; onDone: () => void }) {
  const { run, loading } = useAction();
  const [n, setN] = useState(3);
  useEffect(() => { if (inv) setN(3); }, [inv]);
  if (!inv) return null;
  const open = inv.total - inv.paid;
  const installment = priceInstallment(open, 7.99, n);
  return (
    <Modal open onClose={onClose} title="Parcelar fatura" footer={<><Btn variant="ghost" onClick={onClose}>Cancelar</Btn><Btn variant="gold" loading={loading} onClick={() => run(async () => { await post(`/cards/invoices/${inv.id}/installments`, { installments: n }); onClose(); onDone(); }, { ok: 'Fatura parcelada. 1ª parcela debitada.' })}>Parcelar em {n}x</Btn></>}>
      <div className="space-y-3.5">
        <Row k="Saldo da fatura">{brl(open)}</Row>
        <Field label="Parcelas"><Select value={n} onChange={(e) => setN(Number(e.target.value))}>{Array.from({ length: 11 }, (_, i) => i + 2).map((x) => <option key={x} value={x}>{x}x de {brl(priceInstallment(open, 7.99, x))}</option>)}</Select></Field>
        <div className="rounded-xl bg-tree-50 p-3.5 ring-1 ring-tree-100"><Row k="Parcela">{brl(installment)}</Row><Row k="Total parcelado">{brl(installment * n)}</Row><Row k="Taxa">7,99% a.m.</Row></div>
        <Notice kind="sandbox">A 1ª parcela é debitada agora; as demais ficam no plano (você pode antecipar depois). Operação em sandbox.</Notice>
      </div>
    </Modal>
  );
}

function SimPurchase({ open, onClose, card, onDone }: { open: boolean; onClose: () => void; card: any; onDone: () => void }) {
  const { run, loading } = useAction();
  const [f, setF] = useState({ merchant: 'Loja Exemplo', category: 'Compras', method: card.func === 'DEBIT' ? 'DEBIT' : 'CREDIT', installments: 1, online: false }); const [amount, setAmount] = useState(15000); const [err, setErr] = useState<Record<string, string>>({});
  const go = () => { const er: Record<string, string> = {}; if (f.merchant.trim().length < 2) er.merchant = 'Informe o estabelecimento.'; if (amount <= 0) er.amount = 'Informe o valor.'; setErr(er); if (Object.keys(er).length) return; run(async () => { await post(`/cards/${card.id}/sandbox-purchase`, { ...f, amount, installments: f.method === 'CREDIT' ? f.installments : 1 }); onClose(); onDone(); }, { ok: 'Compra simulada aprovada.' }); };
  return (
    <Modal open={open} onClose={onClose} title="Simular compra (sandbox)" footer={<><Btn variant="ghost" onClick={onClose}>Cancelar</Btn><Btn loading={loading} onClick={go}>Autorizar compra</Btn></>}>
      <div className="space-y-3.5">
        <Field label="Estabelecimento" error={err.merchant}><Input value={f.merchant} onChange={(e) => setF({ ...f, merchant: e.target.value })} invalid={!!err.merchant} /></Field>
        <Field label="Valor" error={err.amount}><MoneyInput value={amount} onChange={setAmount} invalid={!!err.amount} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Forma"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{card.func !== 'CREDIT' && <option value="DEBIT">Débito</option>}{card.func !== 'DEBIT' && <option value="CREDIT">Crédito</option>}</Select></Field><Field label="Parcelas"><Select disabled={f.method !== 'CREDIT'} value={f.installments} onChange={(e) => setF({ ...f, installments: Number(e.target.value) })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}x</option>)}</Select></Field></div>
        <Toggle label="Compra online (e-commerce)" checked={f.online} onChange={(v) => setF({ ...f, online: v })} />
      </div>
    </Modal>
  );
}

function NewCard({ open, onClose, accounts, onDone, onVirtual, onPhysical }: { open: boolean; onClose: () => void; accounts: Account[]; onDone: (c: any) => void; onVirtual?: () => void; onPhysical?: () => void }) {
  const { run, loading } = useAction();
  const [acc, setAcc] = useState(accounts[0].id); const [kind, setKind] = useState('VIRTUAL'); const [func, setFunc] = useState('MULTIPLE'); const [address, setAddress] = useState(''); const [err, setErr] = useState('');
  const isPj = accounts.find((a) => a.id === acc)?.type === 'PJ';
  const go = () => { if (kind === 'VIRTUAL' && onVirtual) { onVirtual(); return; } if (kind === 'PHYSICAL' && onPhysical) { onPhysical(); return; } if (kind === 'PHYSICAL' && address.trim().length < 10) { setErr('Informe o endereço de entrega completo.'); return; } setErr(''); run(async () => { const c = await post('/cards', { accountId: acc, kind, func, address: address || undefined }); onClose(); onDone(c); setAddress(''); }, { ok: kind === 'VIRTUAL' ? 'Cartão virtual criado.' : 'Cartão físico solicitado.' }); };
  return (
    <Modal open={open} onClose={onClose} title="Solicitar cartão" footer={<><Btn variant="ghost" onClick={onClose}>Cancelar</Btn><Btn loading={loading} onClick={go}>Solicitar</Btn></>}>
      <div className="space-y-3.5">
        <AccountPicker accounts={accounts} value={acc} onChange={setAcc} label="Conta vinculada" />
        {isPj && <Notice>Cartões vinculados à conta PJ são emitidos como <b>cartão empresarial</b> (33T Invest Business).</Notice>}
        <div className="grid grid-cols-2 gap-3"><Field label="Tipo"><Select value={kind} onChange={(e) => setKind(e.target.value)}><option value="VIRTUAL">Virtual</option><option value="PHYSICAL">Físico</option></Select></Field><Field label="Função"><Select value={func} onChange={(e) => setFunc(e.target.value)}><option value="MULTIPLE">Débito e crédito</option><option value="DEBIT">Somente débito</option><option value="CREDIT">Somente crédito</option></Select></Field></div>
        {kind === 'PHYSICAL' && <Field label="Endereço de entrega" error={err}><Input value={address} onChange={(e) => setAddress(e.target.value)} invalid={!!err} placeholder="Rua, número, bairro, cidade/UF, CEP" /></Field>}
        <Notice kind="sandbox">Emissão em sandbox: o limite de crédito é atribuído por regra demonstrativa da processadora simulada.</Notice>
      </div>
    </Modal>
  );
}

// Observador global: aprova o pedido de cartão 1 min após o envio, em qualquer tela.
// Montado no Shell autenticado para funcionar mesmo fora da página de Cartões.
export function CardRequestWatcher() {
  const { user } = useAuth(); const toast = useToast();
  useEffect(() => {
    if (!user) return;
    const KEY = `tree.cardrequest.${user.id}`;
    const APPROVE_MS = 60_000;
    const read = () => { try { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null; } catch { return null; } };
    let timer: any; let cancelled = false;
    const approve = async () => {
      const req = read(); if (!req || cancelled) return;
      try {
        const accs: any[] = await get('/accounts');
        const pf = (accs || []).find((a) => a.type === 'PF') || accs?.[0];
        if (!pf) return;
        const card = await post('/cards', { accountId: pf.id, kind: req.kind, func: 'MULTIPLE', address: req.address, dueDay: req.dueDay });
        // Físico: aplica o valor escolhido no Cofrinho do Cartão (vira limite). Não bloqueia a aprovação se falhar.
        if (req.guard > 0 && card?.id) { try { await post(`/cards/${card.id}/secure-limit`, { amount: req.guard }); } catch { /* saldo pode ter mudado; segue sem o Cofrinho */ } }
        localStorage.removeItem(KEY);
        window.dispatchEvent(new CustomEvent('tree:card-approved'));
        toast('ok', req.kind === 'VIRTUAL' ? 'Cartão aprovado! Seu cartão virtual já está disponível.' : 'Cartão aprovado! Seu cartão físico está a caminho.');
      } catch { /* tenta de novo no próximo agendamento */ }
    };
    const schedule = () => { clearTimeout(timer); const req = read(); if (!req) return; timer = setTimeout(approve, Math.max(0, (req.at || 0) + APPROVE_MS - Date.now())); };
    schedule();
    const onReq = () => schedule();
    window.addEventListener('tree:card-requested', onReq);
    return () => { cancelled = true; clearTimeout(timer); window.removeEventListener('tree:card-requested', onReq); };
  }, [user?.id]);
  return null;
}
