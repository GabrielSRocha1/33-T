import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Camera, Check, CreditCard, Landmark, Loader2, Plus, QrCode, ScanLine, Search, Settings, ShieldCheck, Trash2, Unlink, X } from 'lucide-react';
import { post } from '../api/client';
import { useAuth } from '../auth';
import { brl } from '../lib';
import { Btn, Card, cx, Field, Input, Modal, ModeBadge, Notice, PageHead, Row, useAction, useToast } from '../ui';
import { Account, AccountPicker, NeedAccount, ReceiptModal } from './Accounts';
import { ALL_BANKS, BankAvatar, BankPicker, bankByCode } from './BankPicker';
import type { Bank } from '../data/banks';
import { QrScannerModal } from './QrScanner';

// ---- Cartões cadastrados (armazenados localmente no dispositivo) --------------
type SavedCard = { id: string; last4: string; brand: string; holder: string; exp: string };
const storeKey = (uid?: string) => `tree.pixcards.${uid || 'anon'}`;
const readCards = (uid?: string): SavedCard[] => { try { return JSON.parse(localStorage.getItem(storeKey(uid)) || '[]'); } catch { return []; } };
const writeCards = (uid: string | undefined, cards: SavedCard[]) => { try { localStorage.setItem(storeKey(uid), JSON.stringify(cards)); } catch { /* armazenamento indisponível */ } };

// ---- Bancos conectados via Open Finance (demonstração, por dispositivo) --------
type ConnectedBank = { code: string; name: string; connectedAt: string };
const bankStoreKey = (uid?: string) => `tree.connectedbanks.${uid || 'anon'}`;
const readBanks = (uid?: string): ConnectedBank[] => { try { return JSON.parse(localStorage.getItem(bankStoreKey(uid)) || '[]'); } catch { return []; } };
const writeBanks = (uid: string | undefined, banks: ConnectedBank[]) => { try { localStorage.setItem(bankStoreKey(uid), JSON.stringify(banks)); } catch { /* armazenamento indisponível */ } };

// Validação do número do cartão (algoritmo de Luhn).
function luhnOk(num: string) {
  const d = num.replace(/\D/g, ''); if (d.length < 13 || d.length > 19) return false;
  let sum = 0, alt = false;
  for (let i = d.length - 1; i >= 0; i--) { let n = Number(d[i]); if (alt) { n *= 2; if (n > 9) n -= 9; } sum += n; alt = !alt; }
  return sum % 10 === 0;
}
// Bandeira a partir do prefixo (apenas para exibição).
function brandOf(num: string) {
  const d = num.replace(/\D/g, '');
  if (/^4/.test(d)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard';
  if (/^3[47]/.test(d)) return 'Amex';
  if (/^(36|38|30)/.test(d)) return 'Diners';
  if (/^6/.test(d)) return 'Elo';
  return 'Cartão';
}
const maskCardNumber = (v: string) => v.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ').trim();
const maskExp = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 4); return d.length <= 2 ? d : `${d.slice(0, 2)}/${d.slice(2)}`; };
const expValid = (exp: string) => { const m = exp.match(/^(\d{2})\/(\d{2})$/); if (!m) return false; const mm = +m[1], yy = 2000 + +m[2]; if (mm < 1 || mm > 12) return false; const now = new Date(); const end = new Date(yy, mm, 1); return end > now; };

/** Visual compacto de um cartão. */
function MiniCard({ c }: { c: SavedCard }) {
  return (
    <span className="flex h-9 w-14 shrink-0 flex-col justify-between rounded-md bg-gradient-to-br from-tree-700 to-tree-900 px-1.5 py-1 text-white shadow-sm">
      <CreditCard size={12} className="text-gold-300" />
      <span className="text-[8px] font-medium leading-none text-white/80">{c.brand}</span>
    </span>
  );
}

export function PixCardPage() {
  return (<>
    <PageHead title="Fazer Pix com cartão" sub="Pague um Pix usando um cartão de crédito. Adicione seus cartões e leia o QR Code para pagar." />
    <NeedAccount>{(accs) => <PixCard accounts={accs} />}</NeedAccount>
  </>);
}

function PixCard({ accounts }: { accounts: Account[] }) {
  const { user } = useAuth();
  const { run, busy } = useAction(); const toast = useToast();
  const [cards, setCards] = useState<SavedCard[]>(() => readCards(user?.id));
  const [sel, setSel] = useState<string>(() => readCards(user?.id)[0]?.id || '');
  const [acc, setAcc] = useState(accounts[0].id);
  const [addOpen, setAddOpen] = useState(false);
  const [scan, setScan] = useState(false);
  const [confirm, setConfirm] = useState<any>(null); // resultado do lookup do Pix
  const [done, setDone] = useState<any>(null); const [rec, setRec] = useState<string | null>(null);

  const save = (next: SavedCard[]) => { setCards(next); writeCards(user?.id, next); };
  const addCard = (c: SavedCard) => { const next = [...cards, c]; save(next); setSel(c.id); };
  const removeCard = (id: string) => { const next = cards.filter((x) => x.id !== id); save(next); if (sel === id) setSel(next[0]?.id || ''); };

  // Passo 1: abrir o leitor de QR Code (exige um cartão selecionado).
  const startPix = () => {
    if (!cards.length) { toast('err', 'Adicione um cartão antes de fazer o Pix.'); setAddOpen(true); return; }
    if (!sel) { toast('err', 'Selecione um cartão para pagar.'); return; }
    setScan(true);
  };
  // Passo 2: QR lido → consulta os dados do Pix.
  const onScanned = (code: string) => {
    setScan(false);
    run(async () => { const r = await post('/pix/lookup', { brCode: code.trim() }); if (!r.amount) { toast('err', 'Este QR Code não traz valor. Use um QR com valor definido.'); return; } setConfirm({ ...r, brCode: code.trim() }); }, { key: 'lookup' });
  };
  // Passo 3: confirmar e pagar (fluxo de Pix existente).
  const pay = () => run(async () => {
    const tx = await post('/payments/pix', { accountId: acc, amount: confirm.amount, brCode: confirm.brCode, description: confirm.description || undefined });
    setConfirm(null); setDone(tx);
  }, { key: 'pay' });

  const card = cards.find((c) => c.id === sel);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      {/* Seção de cartões */}
      <Card title="Seus cartões" action={<Btn size="sm" variant="outline" icon={<Plus size={15} />} onClick={() => setAddOpen(true)}>Adicionar</Btn>}>
        {cards.length === 0 ? (
          <div className="rounded-xl bg-tree-50 p-5 text-center ring-1 ring-tree-100">
            <CreditCard size={26} className="mx-auto mb-2 text-tree-700" />
            <p className="text-sm text-ink/70">Nenhum cartão adicionado ainda.</p>
            <Btn className="mt-3" icon={<Plus size={16} />} onClick={() => setAddOpen(true)}>Adicionar cartão</Btn>
          </div>
        ) : (
          <ul className="space-y-2">
            {cards.map((c) => {
              const active = c.id === sel;
              return (
                <li key={c.id}>
                  <div className={cx('flex items-center gap-3 rounded-xl border p-3 transition', active ? 'border-tree-600 bg-tree-50' : 'border-black/10')}>
                    <button type="button" onClick={() => setSel(c.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <MiniCard c={c} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{c.brand} •••• {c.last4}</span>
                        <span className="block truncate text-xs text-ink/55">{c.holder} · venc. {c.exp}</span>
                      </span>
                      {active && <Check size={18} className="shrink-0 text-tree-700" />}
                    </button>
                    <button type="button" aria-label="Remover cartão" onClick={() => removeCard(c.id)} className="rounded-lg p-1.5 text-ink/45 hover:bg-black/5 hover:text-red-700"><Trash2 size={16} /></button>
                  </div>
                </li>
              );
            })}
            <li><button type="button" onClick={() => setAddOpen(true)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-tree-300 py-2.5 text-[13px] font-medium text-tree-700 hover:bg-tree-50"><Plus size={16} />Adicionar outro cartão</button></li>
          </ul>
        )}
      </Card>

      {/* Conta de liquidação + ação principal */}
      <Card>
        <div className="space-y-4">
          <AccountPicker accounts={accounts} value={acc} onChange={setAcc} label="Conta 33T Invest (liquidação)" />
          <Btn full size="lg" loading={busy === 'lookup'} icon={<QrCode size={18} />} onClick={startPix}>Fazer Pix com cartão</Btn>
          <p className="flex items-center justify-center gap-1.5 text-center text-[12px] text-ink/50"><Camera size={13} /> Ao tocar, abrimos o leitor de QR Code.</p>
          <Notice kind="sandbox">Em <b>sandbox</b>, o Pix com cartão é processado pelo razão interno da 33T Invest — nenhuma cobrança real é feita no cartão cadastrado.</Notice>
        </div>
      </Card>

      {/* Modal: adicionar cartão */}
      <AddCardModal open={addOpen} onClose={() => setAddOpen(false)} onAdd={addCard} />

      {/* Leitor de QR Code */}
      <QrScannerModal open={scan} onClose={() => setScan(false)} onResult={onScanned} />

      {/* Confirmação do Pix */}
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Confirme o Pix" footer={<><Btn variant="ghost" onClick={() => setConfirm(null)}>Voltar</Btn><Btn variant="gold" loading={busy === 'pay'} onClick={pay}>Pagar com cartão</Btn></>}>
        {confirm && <>
          <p className="tabular mb-3 text-center text-3xl font-semibold">{brl(confirm.amount)}</p>
          <Row k="Destinatário">{confirm.name}</Row>
          <Row k="Instituição">{confirm.institution}</Row>
          {confirm.description && <Row k="Cobrança">{confirm.description}</Row>}
          <Row k="Cartão">{card ? `${card.brand} •••• ${card.last4}` : '—'}</Row>
          <Row k="Natureza"><ModeBadge mode={confirm.mode} /></Row>
        </>}
      </Modal>

      {/* Sucesso */}
      <Modal open={!!done} onClose={() => setDone(null)} title="Pix concluído" footer={<><Btn variant="outline" onClick={() => { setRec(done.id); setDone(null); }}>Ver comprovante</Btn><Btn onClick={() => setDone(null)}>Fechar</Btn></>}>
        {done && <div className="text-center"><div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-tree-100 text-tree-700"><Check size={26} /></div><p className="tabular text-3xl font-semibold">{brl(done.amount)}</p><p className="mt-1 text-sm text-ink/60">Pago com {card ? `${card.brand} •••• ${card.last4}` : 'cartão'}</p><div className="mt-2"><ModeBadge mode={done.mode} /></div></div>}
      </Modal>
      <ReceiptModal id={rec} onClose={() => setRec(null)} />
    </div>
  );
}

// ---- Faixa "Meus cartões pra fazer Pix" (usada na aba Pix) -------------------
export function PixCardsStrip() {
  const { user } = useAuth();
  const [cards, setCards] = useState<SavedCard[]>(() => readCards(user?.id));
  const [addOpen, setAddOpen] = useState(false);
  const add = (c: SavedCard) => { const next = [...cards, c]; setCards(next); writeCards(user?.id, next); };
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold text-ink">Meus cartões pra fazer Pix</h2>
          <p className="mt-1 text-[13px] text-ink/55">Adicione cartões de crédito de qualquer banco.</p>
        </div>
        <Link to="/metodos-pagamento" aria-label="Gerenciar cartões" className="shrink-0 rounded-full bg-tree-50 p-2.5 text-tree-700 transition hover:bg-tree-100"><Settings size={18} /></Link>
      </div>
      <div className="scroll-thin mt-4 flex gap-3 overflow-x-auto pb-1">
        {/* Botão adicionar (tracejado) */}
        <button type="button" onClick={() => setAddOpen(true)} className="flex h-28 w-40 shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-black/15 text-ink/55 transition hover:border-tree-500 hover:text-tree-700">
          <span className="relative"><CreditCard size={26} /><Plus size={13} className="absolute -bottom-1 -right-1.5 rounded-full bg-white" strokeWidth={3} /></span>
          <span className="text-[15px] font-medium">Adicionar</span>
        </button>
        {/* Cartões cadastrados */}
        {cards.map((c) => (
          <Link key={c.id} to="/pix-cartao" className="flex h-28 w-44 shrink-0 flex-col justify-between rounded-2xl bg-tree-50 p-4 ring-1 ring-black/5 transition hover:ring-tree-300">
            <div className="flex items-center justify-between gap-2"><CreditCard size={24} className="text-ink/75" /><span className="truncate text-[11px] font-semibold uppercase tracking-wide text-ink/55">{c.brand}</span></div>
            <span className="tabular text-lg font-medium text-ink">•••• {c.last4}</span>
          </Link>
        ))}
      </div>
      <AddCardModal open={addOpen} onClose={() => setAddOpen(false)} onAdd={add} />
    </Card>
  );
}

// ---- Modal de cadastro de cartão --------------------------------------------
function AddCardModal({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (c: SavedCard) => void }) {
  const [num, setNum] = useState(''); const [holder, setHolder] = useState(''); const [exp, setExp] = useState(''); const [cvv, setCvv] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const reset = () => { setNum(''); setHolder(''); setExp(''); setCvv(''); setErr({}); };
  const submit = () => {
    const e: Record<string, string> = {};
    if (!luhnOk(num)) e.num = 'Número de cartão inválido.';
    if (holder.trim().length < 3) e.holder = 'Informe o nome impresso no cartão.';
    if (!expValid(exp)) e.exp = 'Validade inválida (MM/AA).';
    if (!/^\d{3,4}$/.test(cvv)) e.cvv = 'CVV inválido.';
    setErr(e); if (Object.keys(e).length) return;
    const digits = num.replace(/\D/g, '');
    onAdd({ id: (crypto as any)?.randomUUID?.() || String(Math.random()).slice(2), last4: digits.slice(-4), brand: brandOf(digits), holder: holder.trim().toUpperCase(), exp });
    reset(); onClose();
  };
  return (
    <Modal open={open} onClose={() => { reset(); onClose(); }} title="Adicionar cartão" footer={<><Btn variant="ghost" onClick={() => { reset(); onClose(); }}>Cancelar</Btn><Btn variant="gold" onClick={submit}>Salvar cartão</Btn></>}>
      <div className="space-y-3">
        <Field label="Número do cartão" error={err.num}><Input inputMode="numeric" value={num} onChange={(e) => setNum(maskCardNumber(e.target.value))} invalid={!!err.num} placeholder="0000 0000 0000 0000" className="tabular" /></Field>
        <Field label="Nome impresso no cartão" error={err.holder}><Input value={holder} onChange={(e) => setHolder(e.target.value)} invalid={!!err.holder} placeholder="NOME SOBRENOME" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Validade" error={err.exp}><Input inputMode="numeric" value={exp} onChange={(e) => setExp(maskExp(e.target.value))} invalid={!!err.exp} placeholder="MM/AA" /></Field>
          <Field label="CVV" error={err.cvv}><Input inputMode="numeric" maxLength={4} value={cvv} onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))} invalid={!!err.cvv} placeholder="123" /></Field>
        </div>
        <Notice><ShieldCheck size={14} className="mr-1 inline" />Os dados do cartão ficam apenas neste dispositivo (sandbox). Guardamos somente a bandeira e os 4 últimos dígitos.</Notice>
      </div>
    </Modal>
  );
}

// ---- Marca da bandeira desenhada no cartão (composição original) -------------
function BrandMark({ brand }: { brand: string }) {
  if (brand === 'Mastercard') return <span className="flex items-center" aria-label="Mastercard"><span className="h-6 w-6 rounded-full bg-[#eb001b]" /><span className="-ml-2.5 h-6 w-6 rounded-full bg-[#f79e1b] opacity-90" /></span>;
  if (brand === 'Visa') return <span className="font-display text-[18px] font-bold italic tracking-tight text-white">VISA</span>;
  if (brand === 'Cartão') return null;
  return <span className="text-[12px] font-semibold uppercase tracking-wide text-white/85">{brand}</span>;
}

// ---- Prévia do cartão (frente/verso com giro no CVV) ------------------------
function CardPreview({ num, holder, exp, cvv, flipped }: { num: string; holder: string; exp: string; cvv: string; flipped: boolean }) {
  const brand = brandOf(num.replace(/\D/g, ''));
  return (
    <div className="[perspective:1200px]">
      <div className={cx('relative h-48 w-full transition-transform duration-500 [transform-style:preserve-3d]', flipped && '[transform:rotateY(180deg)]')}>
        {/* Frente */}
        <div className="absolute inset-0 flex flex-col justify-between rounded-2xl bg-gradient-to-br from-tree-800 to-tree-950 p-5 text-white shadow-lg ring-1 ring-black/10 [backface-visibility:hidden]">
          <div className="flex items-start justify-between gap-3">
            <span className="tabular flex items-center gap-2 text-[16px] tracking-wide"><Landmark size={16} className="opacity-80" />{num || '•••• •••• •••• ••••'}</span>
            <span className="h-6 shrink-0">{BrandMark({ brand })}</span>
          </div>
          <div className="flex items-end justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate tracking-wide text-white/90">{holder || 'Nome no cartão'}</span>
            <span className="tabular shrink-0 text-white/90">{exp || 'MM/AA'}</span>
          </div>
        </div>
        {/* Verso */}
        <div className="absolute inset-0 flex flex-col rounded-2xl bg-gradient-to-br from-tree-800 to-tree-950 py-5 text-white shadow-lg ring-1 ring-black/10 [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <div className="mt-1 h-10 w-full bg-black/75" />
          <div className="mt-5 flex items-center px-5">
            <div className="tabular flex h-9 flex-1 items-center justify-end rounded bg-white/90 px-3 text-[15px] font-medium text-ink">{cvv || '•••'}</div>
          </div>
          <span className="mt-auto px-5 text-[11px] text-white/45">CVV — 3 números no verso</span>
        </div>
      </div>
    </div>
  );
}

// ---- Assistente passo a passo para adicionar cartão -------------------------
type WStep = 0 | 1 | 2 | 3;
function AddCardWizard({ open, onClose, onAdd, existing }: { open: boolean; onClose: () => void; onAdd: (c: SavedCard) => void; existing: SavedCard[] }) {
  const [step, setStep] = useState<WStep>(0);
  const [num, setNum] = useState(''); const [holder, setHolder] = useState(''); const [exp, setExp] = useState(''); const [cvv, setCvv] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'ok' | 'dup' | null>(null);
  const timer = useRef<number | null>(null);
  const reset = () => { setStep(0); setNum(''); setHolder(''); setExp(''); setCvv(''); setBusy(false); setResult(null); };

  useEffect(() => { if (open) reset(); return () => { if (timer.current) window.clearTimeout(timer.current); }; }, [open]);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);

  if (!open) return null;

  const digits = num.replace(/\D/g, '');
  // Configuração por etapa.
  const valids: Record<WStep, boolean> = { 0: luhnOk(num), 1: holder.trim().length >= 3, 2: expValid(exp), 3: /^\d{3,4}$/.test(cvv) };
  const liveErr = step === 0 && digits.length >= 13 && !valids[0] ? 'Número do cartão inválido' : step === 2 && exp.length === 5 && !valids[2] ? 'Data inválida' : '';
  const fields: Record<WStep, { heading?: string; placeholder: string; hint?: string; value: string; onChange: (v: string) => void; inputMode: 'numeric' | 'text'; maxLength?: number }> = {
    0: { heading: 'Preencha o número do cartão de crédito que você quer cadastrar', placeholder: 'Número do cartão', value: num, onChange: (v) => setNum(maskCardNumber(v)), inputMode: 'numeric', maxLength: 23 },
    1: { placeholder: 'Nome do dono do cartão', hint: 'Conforme aparece no cartão', value: holder, onChange: (v) => setHolder(v.replace(/[^\p{L}\s]/gu, '').slice(0, 40)), inputMode: 'text' },
    2: { placeholder: 'Data de validade', hint: 'MM/AA', value: exp, onChange: (v) => setExp(maskExp(v)), inputMode: 'numeric', maxLength: 5 },
    3: { placeholder: 'CVV', hint: '3 números no verso do cartão', value: cvv, onChange: (v) => setCvv(v.replace(/\D/g, '').slice(0, 4)), inputMode: 'numeric', maxLength: 4 },
  };
  const f = fields[step];

  const next = () => {
    if (!valids[step]) return;
    if (step < 3) { setStep((step + 1) as WStep); return; }
    // Última etapa: processa o cadastro.
    setBusy(true);
    timer.current = window.setTimeout(() => {
      setBusy(false);
      if (existing.some((c) => c.last4 === digits.slice(-4))) { setResult('dup'); return; }
      onAdd({ id: (crypto as any)?.randomUUID?.() || String(Math.random()).slice(2), last4: digits.slice(-4), brand: brandOf(digits), holder: holder.trim(), exp });
      setResult('ok');
    }, 1300);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Adicionar cartão">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-5">
        {/* Topo: voltar · progresso · fechar */}
        <div className="flex items-center gap-3">
          {step > 0 && !busy
            ? <button type="button" aria-label="Voltar" onClick={() => setStep((step - 1) as WStep)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/5 text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
            : <span className="h-10 w-10 shrink-0" />}
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-tree-700 transition-all duration-500" style={{ width: `${(step + 1) * 25}%` }} /></div>
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/5 text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
        </div>

        {/* Prévia do cartão */}
        <div className="mt-6"><CardPreview num={num} holder={holder} exp={exp} cvv={cvv} flipped={step === 3} /></div>

        {/* Campo da etapa atual */}
        <div className="mt-8 flex-1">
          {f.heading && <h1 className="mb-6 text-[24px] font-semibold leading-tight tracking-tight text-ink">{f.heading}</h1>}
          <div className="relative">
            <input autoFocus key={step} inputMode={f.inputMode} maxLength={f.maxLength} value={f.value} onChange={(e) => f.onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && valids[step]) next(); }}
              placeholder={f.placeholder} className={cx('w-full border-b bg-transparent pb-2 pr-9 text-[22px] text-ink placeholder:text-ink/35 focus:outline-none', liveErr ? 'border-red-500' : 'border-black/15 focus:border-tree-600')} />
            {f.value && <button type="button" aria-label="Limpar" onClick={() => f.onChange('')} className="absolute right-0 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-ink/35 transition hover:text-ink/60"><X size={18} className="rounded-full bg-black/10 p-0.5" /></button>}
          </div>
          {liveErr ? <p className="mt-2 text-[13px] text-red-600">{liveErr}</p> : f.hint ? <p className="mt-2 text-[13px] text-ink/50">{f.hint}</p> : null}
        </div>

        <Btn full size="lg" variant="primary" disabled={!valids[step]} loading={busy} className="rounded-full bg-tree-950 hover:bg-tree-900" onClick={next}>Continuar<ArrowRight size={18} className="ml-1" /></Btn>
      </div>

      {/* Folha de resultado */}
      {result && (
        <div className="absolute inset-0 z-10 flex flex-col justify-end bg-tree-950/50" onClick={result === 'ok' ? undefined : onClose}>
          <div className="anim-pop rounded-t-3xl bg-white px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-7 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {result === 'ok' ? (
              <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-tree-100 text-tree-700"><Check size={34} strokeWidth={2.5} /></span>
            ) : (
              <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600"><X size={34} strokeWidth={2.5} /></span>
            )}
            <h2 className="text-[22px] font-semibold leading-tight tracking-tight text-ink">{result === 'ok' ? 'Cartão adicionado!' : 'Não foi possível adicionar esse cartão'}</h2>
            <p className="mx-auto mt-2 max-w-xs text-[15px] text-ink/60">{result === 'ok' ? `${brandOf(digits)} •••• ${digits.slice(-4)} já está disponível para seus pagamentos.` : 'Este cartão já está cadastrado. Entre em contato com o emissor ou adicione outro.'}</p>
            <div className="mt-6 space-y-2">
              <Btn full size="lg" variant="primary" className="rounded-full bg-tree-700 hover:bg-tree-800" onClick={reset}>Adicionar outro cartão</Btn>
              <button type="button" onClick={onClose} className="w-full rounded-full py-3 text-center text-[15px] font-semibold text-tree-800 transition hover:bg-black/5">{result === 'ok' ? 'Concluir' : 'Agora não'}</button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

// ---- Página "Métodos de pagamento" (gerência de cartões) --------------------
export function PaymentMethodsPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [cards, setCards] = useState<SavedCard[]>(() => readCards(user?.id));
  const [banks, setBanks] = useState<ConnectedBank[]>(() => readBanks(user?.id));
  const [addOpen, setAddOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const save = (next: SavedCard[]) => { setCards(next); writeCards(user?.id, next); };
  const add = (c: SavedCard) => save([...cards, c]);
  const remove = (id: string) => { save(cards.filter((x) => x.id !== id)); toast('ok', 'Cartão removido.'); };
  const saveBanks = (next: ConnectedBank[]) => { setBanks(next); writeBanks(user?.id, next); };
  const connectBank = (b: ConnectedBank) => { if (banks.some((x) => x.code === b.code)) return; saveBanks([...banks, b]); };
  const disconnectBank = (code: string) => { saveBanks(banks.filter((x) => x.code !== code)); toast('ok', 'Banco desconectado.'); };

  return (
    <div className="mx-auto max-w-xl">
      {/* Cabeçalho com voltar */}
      <button type="button" onClick={() => nav(-1)} aria-label="Voltar" className="mb-5 flex h-10 w-10 items-center justify-center rounded-full bg-tree-50 text-ink/80 transition hover:bg-tree-100"><ArrowLeft size={20} /></button>
      <h1 className="text-[26px] font-semibold tracking-tight text-ink">Métodos de pagamento</h1>
      <p className="mt-1.5 text-[15px] text-ink/55">Configure e gerencie os cartões usados para fazer pagamentos</p>

      {/* Carrossel de cartões */}
      <div className="scroll-thin mt-6 flex gap-3 overflow-x-auto pb-2">
        {cards.map((c) => (
          <div key={c.id} className="relative flex h-48 w-[86%] max-w-sm shrink-0 flex-col rounded-2xl bg-tree-50 p-5 ring-1 ring-black/5">
            <div className="flex items-center gap-2.5">
              <CreditCard size={22} className="shrink-0 text-ink/75" />
              <span className="truncate text-[17px] font-medium text-ink">{c.brand} · {c.last4}</span>
            </div>
            <span className="mt-1 text-[13px] text-ink/50">{c.holder}</span>
            <button type="button" aria-label="Remover cartão" onClick={() => remove(c.id)} className="absolute bottom-4 right-4 rounded-lg p-2 text-ink/45 transition hover:bg-black/5 hover:text-red-700"><Trash2 size={18} /></button>
          </div>
        ))}
        {/* Tile tracejado para adicionar */}
        <button type="button" onClick={() => setAddOpen(true)} className="flex h-48 w-[86%] max-w-sm shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-black/15 text-ink/55 transition hover:border-tree-500 hover:text-tree-700">
          <span className="relative"><CreditCard size={30} /><Plus size={15} className="absolute -bottom-1 -right-1.5 rounded-full bg-white" strokeWidth={3} /></span>
          <span className="text-[15px] font-medium">Adicionar cartão</span>
        </button>
      </div>

      {/* Bancos conectados via Open Finance */}
      {banks.length > 0 && (
        <div className="mt-6">
          <h2 className="text-[15px] font-semibold text-ink">Bancos conectados</h2>
          <ul className="mt-3 space-y-2">
            {banks.map((b) => { const bank = bankByCode(b.code); return (
              <li key={b.code} className="flex items-center gap-3 rounded-2xl bg-tree-50 p-3 ring-1 ring-tree-100">
                {bank && <BankAvatar bank={bank} size={40} />}
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{b.name}</span><span className="block text-[12px] text-tree-700">Conectado</span></span>
                <button type="button" aria-label="Desconectar banco" onClick={() => disconnectBank(b.code)} className="shrink-0 rounded-lg p-2 text-ink/45 transition hover:bg-black/5 hover:text-red-700"><Unlink size={16} /></button>
              </li>
            ); })}
          </ul>
        </div>
      )}

      {/* Ações */}
      <div className="mt-8 space-y-3">
        <Btn full size="lg" className="rounded-full" icon={<ScanLine size={18} />} onClick={() => setConnectOpen(true)}>Trazer dados do cartão</Btn>
        <button type="button" onClick={() => setAddOpen(true)} className="w-full rounded-full py-3 text-center text-[15px] font-semibold text-tree-800 transition hover:bg-tree-50">Adicionar cartão de crédito</button>
      </div>
      <div className="mt-6"><Notice><ShieldCheck size={14} className="mr-1 inline" />Em sandbox, os cartões ficam apenas neste dispositivo. Guardamos somente a bandeira e os 4 últimos dígitos.</Notice></div>

      <AddCardWizard open={addOpen} onClose={() => setAddOpen(false)} onAdd={add} existing={cards} />
      <ConnectBanksSheet open={connectOpen} onClose={() => setConnectOpen(false)} connected={banks} onConnected={connectBank} />
    </div>
  );
}

// ---- Fluxo "Conectar meus bancos" (Open Finance, demonstração) ---------------
// Instituições em destaque na escolha (a primeira entra como "Recomendado").
const FEATURED_CODES = ['077', '260', '323', '237'];
type Step = 'intro' | 'choose' | 'connecting' | 'done';

function ConnectBanksSheet({ open, onClose, connected, onConnected }: { open: boolean; onClose: () => void; connected: ConnectedBank[]; onConnected: (b: ConnectedBank) => void }) {
  const [step, setStep] = useState<Step>('intro');
  const [pick, setPick] = useState<Bank | null>(null);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState(false); // modal "usar outra conta"
  const timer = useRef<number | null>(null);

  // Reinicia o fluxo sempre que a folha abre; limpa timers ao fechar.
  useEffect(() => {
    if (open) { setStep('intro'); setPick(null); setQ(''); }
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);

  const featured = useMemo(() => FEATURED_CODES.map((c) => bankByCode(c)).filter(Boolean) as Bank[], []);
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return featured;
    return ALL_BANKS.filter((b) => b.name.toLowerCase().includes(term) || b.code.includes(term.replace(/\D/g, ''))).slice(0, 20);
  }, [q, featured]);

  if (!open) return null;

  const benefits = [
    'Veja saldos, extratos e faturas de cartões em um só lugar.',
    'Faça Pix usando todas as suas contas conectadas.',
    'Aumente suas chances de conseguir limites de crédito.',
  ];
  const back = () => { if (step === 'choose') setStep('intro'); else if (step === 'done') onClose(); };
  const startConnect = () => {
    if (!pick) return;
    setStep('connecting');
    timer.current = window.setTimeout(() => {
      onConnected({ code: pick.code, name: pick.name, connectedAt: new Date().toISOString() });
      setStep('done');
    }, 1700);
  };
  const progress = step === 'intro' ? 0 : step === 'choose' ? 34 : step === 'connecting' ? 68 : 100;
  const alreadyConnected = (code: string) => connected.some((c) => c.code === code);

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-[#f2f3f0]" role="dialog" aria-modal="true" aria-label="Conectar meus bancos">
      <div className="mx-auto flex h-full w-full max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-5">
        {/* Topo: voltar · progresso · fechar */}
        <div className="flex items-center gap-3">
          {step !== 'intro' && step !== 'connecting'
            ? <button type="button" aria-label="Voltar" onClick={back} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/5 text-ink/70 transition hover:bg-black/10"><ArrowLeft size={20} /></button>
            : <span className="h-10 w-10 shrink-0" />}
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-tree-700 transition-all duration-500" style={{ width: `${progress}%` }} /></div>
          <button type="button" aria-label="Fechar" onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/5 text-ink/70 transition hover:bg-black/10"><X size={20} /></button>
        </div>

        {/* ---------- Intro ---------- */}
        {step === 'intro' && <>
          <div className="scroll-thin flex-1 overflow-y-auto pt-6">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-black/5 text-ink/80"><Landmark size={30} /></span>
            <h1 className="mt-5 text-[28px] font-semibold leading-tight tracking-tight text-ink">Mais controle dos seus bancos em um só lugar</h1>
            <section className="mt-7 rounded-3xl bg-white p-6 shadow-card ring-1 ring-black/5">
              <h2 className="text-[18px] font-semibold text-ink">Veja outras vantagens</h2>
              <ul className="mt-5 space-y-5">
                {benefits.map((b) => <li key={b} className="flex items-start gap-4"><Check size={22} className="mt-0.5 shrink-0 text-tree-700" strokeWidth={2.5} /><span className="text-[15px] leading-snug text-ink/80">{b}</span></li>)}
              </ul>
            </section>
          </div>
          <Btn full size="lg" variant="primary" className="mt-4 rounded-full bg-tree-950 hover:bg-tree-900" onClick={() => setStep('choose')}>Conectar meus bancos<ArrowRight size={18} className="ml-1" /></Btn>
        </>}

        {/* ---------- Escolha do banco ---------- */}
        {step === 'choose' && <>
          <h1 className="mt-6 text-[26px] font-semibold tracking-tight text-ink">Escolha uma conta para conectar</h1>
          <div className="relative mt-5">
            <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/40" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Se preferir, busque por aqui" className="h-12 w-full rounded-2xl bg-black/5 pl-11 pr-4 text-[15px] text-ink placeholder:text-ink/45 focus:outline-none focus:ring-2 focus:ring-tree-600/20" />
          </div>
          <div className="scroll-thin mt-4 flex-1 space-y-2.5 overflow-y-auto pb-2">
            {filtered.map((b, i) => { const sel = pick?.code === b.code; const done = alreadyConnected(b.code); return (
              <button key={b.code} type="button" disabled={done} onClick={() => setPick(b)} className={cx('flex w-full items-center gap-3 rounded-2xl p-4 text-left ring-1 transition', done ? 'cursor-default bg-tree-50/60 ring-tree-100' : sel ? 'bg-white ring-2 ring-tree-600' : 'bg-black/[0.04] ring-transparent hover:bg-black/[0.07]')}>
                <BankAvatar bank={b} size={44} />
                <span className="min-w-0 flex-1">
                  {!q && i === 0 && <span className="mb-1 inline-block rounded-full bg-tree-950 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">Recomendado</span>}
                  <span className="block truncate text-[16px] font-medium text-ink">{b.name}</span>
                  {done && <span className="block text-[12px] text-tree-700">Já conectado</span>}
                </span>
                {done
                  ? <Check size={20} className="shrink-0 text-tree-700" />
                  : <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition', sel ? 'border-tree-700 bg-tree-700' : 'border-black/25')}>{sel && <Check size={14} className="text-white" strokeWidth={3} />}</span>}
              </button>
            ); })}
            {/* Usar outra conta */}
            <button type="button" onClick={() => setSearch(true)} className="flex w-full items-center gap-3 rounded-2xl border border-black/12 bg-white p-4 text-left transition hover:border-tree-500">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/5 text-ink/70"><Landmark size={22} /></span>
              <span className="min-w-0 flex-1 text-[16px] font-medium text-ink">Usar outra conta</span>
              <ArrowRight size={20} className="shrink-0 text-ink/50" />
            </button>
          </div>
          <Btn full size="lg" variant="primary" disabled={!pick} className="mt-3 rounded-full bg-tree-950 hover:bg-tree-900" onClick={startConnect}>Continuar</Btn>
          <BankPicker open={search} onClose={() => setSearch(false)} selected={pick?.code} onSelect={(b) => { setPick(b); }} />
        </>}

        {/* ---------- Conectando ---------- */}
        {step === 'connecting' && (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            {pick && <BankAvatar bank={pick} size={64} />}
            <Loader2 size={30} className="mt-6 animate-spin text-tree-700" />
            <p className="mt-4 text-[17px] font-semibold text-ink">Conectando com {pick?.name}…</p>
            <p className="mt-1 max-w-xs text-[13px] text-ink/55">Autorizando o compartilhamento de dados via Open Finance.</p>
          </div>
        )}

        {/* ---------- Concluído ---------- */}
        {step === 'done' && <>
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-tree-100 text-tree-700"><Check size={38} strokeWidth={2.5} /></span>
            <h1 className="mt-6 text-[24px] font-semibold tracking-tight text-ink">Conta conectada!</h1>
            <p className="mt-2 max-w-xs text-[15px] text-ink/60">{pick?.name} foi conectado. Agora você pode ver saldos e pagar usando essa conta.</p>
            <div className="mt-6 flex items-center gap-3 rounded-2xl bg-tree-50 px-4 py-3 ring-1 ring-tree-100">{pick && <BankAvatar bank={pick} size={40} />}<span className="text-sm font-medium text-ink">{pick?.name}</span><span className="rounded-full bg-tree-100 px-2 py-0.5 text-[11px] font-semibold text-tree-700">Conectado</span></div>
          </div>
          <div className="space-y-3">
            <Btn full size="lg" variant="primary" className="rounded-full bg-tree-950 hover:bg-tree-900" onClick={() => setStep('choose')}>Conectar outro banco</Btn>
            <button type="button" onClick={onClose} className="w-full rounded-full py-3 text-center text-[15px] font-semibold text-tree-800 transition hover:bg-black/5">Concluir</button>
          </div>
        </>}
      </div>
    </div>,
    document.body,
  );
}
