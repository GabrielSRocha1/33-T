import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import qrcode from 'qrcode-generator';
import { ArrowRightLeft, Building2, CalendarClock, Camera, ChevronRight, Copy, CreditCard, KeyRound, Landmark, Mail, Play, QrCode, Search, Send, Smartphone, Star, Trash2, User, Users } from 'lucide-react';
import { del, get, post } from '../api/client';
import { useAuth } from '../auth';
import { barcodeToLinha, brl, copyText, fmtDate, fmtDateTime, todayIso, TX_LABEL } from '../lib';
import { Btn, Card, cx, Empty, Field, Input, Loadable, maskCnpj, maskCpf, Modal, ModeBadge, MoneyInput, Notice, PageHead, Row, Select, StatusBadge, Table, Tabs, TextArea, useAction, useLoad, useToast } from '../ui';
import { Account, AccountPicker, NeedAccount, ReceiptModal } from './Accounts';
import { detectPixKey, isValidCNPJ, isValidCPF } from '@shared/validators';
import { BankAvatar, BankPicker, bankByCode } from './BankPicker';
import { PixCardsStrip } from './PixCard';
import { PixAutomaticos, PixExtraActions } from './PixAuto';
import { QrScannerModal } from './QrScanner';
import { BarcodeScannerFullScreen } from './BarcodeScanner';

// Controle segmentado reutilizável (ex.: tipo de conta, destinatário).
function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="grid gap-2 rounded-xl bg-tree-50 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)} className={cx('rounded-lg py-2 text-[13px] font-medium transition', value === o.id ? 'bg-white text-tree-800 shadow-sm' : 'text-ink/60')}>{o.label}</button>
      ))}
    </div>
  );
}

type Tab = 'pix' | 'ted' | 'boleto' | 'agendados';
export function PayPage() {
  const [sp, setSp] = useSearchParams();
  const tab = (['pix', 'ted', 'boleto', 'agendados'].includes(sp.get('aba') || '') ? sp.get('aba') : 'pix') as Tab;
  return (<>
    <PageHead title="Pagar e transferir" sub="Pix, transferências, boletos, contas de consumo e agendamentos." />
    <NeedAccount>{(accs, reload) => (<>
      {/* Atalhos em destaque: transferência por agência/conta e Pix com cartão. */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        {tab !== 'ted' && (
          <button type="button" onClick={() => setSp({ aba: 'ted' })} className="group flex w-full items-center gap-4 rounded-2xl bg-tree-800 p-4 text-left text-white shadow-card ring-1 ring-black/5 transition hover:bg-tree-700">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15"><Landmark size={22} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">Transferência para agência e conta</span>
              <span className="block text-sm text-white/70">Envie para qualquer banco: instituição, agência, conta e dígito.</span>
            </span>
            <ArrowRightLeft size={20} className="shrink-0 text-white/80 transition group-hover:translate-x-0.5" />
          </button>
        )}
        <Link to="/pix-cartao" className="group flex w-full items-center gap-4 rounded-2xl bg-tree-700 p-4 text-left text-white shadow-card ring-1 ring-black/5 transition hover:bg-tree-600">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15"><CreditCard size={22} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">Fazer Pix com cartão</span>
            <span className="block text-sm text-white/70">Pague um Pix com cartão de crédito lendo o QR Code.</span>
          </span>
          <QrCode size={20} className="shrink-0 text-white/80 transition group-hover:translate-x-0.5" />
        </Link>
      </div>
      <Tabs value={tab} onChange={(t) => setSp({ aba: t })} tabs={[{ id: 'pix', label: 'Pix' }, { id: 'ted', label: 'Transferência' }, { id: 'boleto', label: 'Boletos e contas' }, { id: 'agendados', label: 'Agendados' }]} />
      {tab === 'pix' && <PixForm accounts={accs} reload={reload} />}
      {tab === 'ted' && <TedForm accounts={accs} reload={reload} />}
      {tab === 'boleto' && <BoletoForm accounts={accs} reload={reload} />}
      {tab === 'agendados' && <Scheduled reload={reload} />}
    </>)}</NeedAccount>
  </>);
}

const SchedField = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <Field label="Agendar para (opcional)" hint="Deixe em branco para pagar agora."><Input type="date" min={todayIso()} value={value} onChange={(e) => onChange(e.target.value)} /></Field>;
function Done({ tx, onClose, onReceipt }: { tx: any; onClose: () => void; onReceipt: () => void }) {
  if (!tx) return null;
  const scheduled = tx.status === 'SCHEDULED';
  return (
    <Modal open onClose={onClose} title={scheduled ? 'Agendamento criado' : 'Operação concluída'} footer={<>{!scheduled && <Btn variant="outline" onClick={onReceipt}>Ver comprovante</Btn>}<Btn onClick={onClose}>Fechar</Btn></>}>
      <div className="text-center"><div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-tree-100 text-tree-700">{scheduled ? <CalendarClock size={26} /> : <Send size={24} />}</div><p className="tabular text-3xl font-semibold">{brl(tx.amount)}</p><p className="mt-1 text-sm text-ink/60">{scheduled ? `Agendado para ${fmtDate(tx.scheduledFor)}` : TX_LABEL[tx.type]}</p><div className="mt-2">{!scheduled && <ModeBadge mode={tx.mode} />}</div></div>
      {!scheduled && tx.mode === 'SANDBOX' && <div className="mt-4"><Notice kind="sandbox">Operação executada em <b>sandbox</b>: o saldo 33T Invest foi movimentado, mas nenhuma instituição real recebeu valores.</Notice></div>}
      {scheduled && <div className="mt-4"><Notice>O valor será debitado na data agendada, se houver saldo. Você pode cancelar em “Agendados”.</Notice></div>}
    </Modal>
  );
}

// Iniciais para o avatar do contato.
const contactInitials = (n = '') => n.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
// Instituição do contato: usa a string de Pix ou resolve o código do banco (TED).
const contactInst = (cp: any) => cp?.institution || (cp?.bank ? (bankByCode(String(cp.bank))?.name || String(cp.bank)) : '');

// "Meus contatos": destinatários reais das movimentações (Pix/transferências).
function PixContacts({ onPick }: { onPick: (key: string, name: string) => void }) {
  const q = useLoad<any[]>(() => get('/transactions'));
  const toast = useToast();
  const [all, setAll] = useState(false);
  const contacts = useMemo(() => {
    const seen = new Set<string>(); const out: { name: string; key: string | null; inst: string }[] = [];
    for (const t of q.data || []) {
      const cp = t.counterparty;
      if (t.direction !== 'OUT' || !cp?.name || !['PIX', 'TRANSFER', 'TED'].includes(t.type)) continue;
      const id = `${cp.name}|${cp.key || cp.number || ''}`.toLowerCase();
      if (seen.has(id)) continue; seen.add(id);
      out.push({ name: cp.name, key: cp.key || null, inst: contactInst(cp) });
    }
    return out;
  }, [q.data]);
  const pick = (c: { name: string; key: string | null }) => { if (c.key) { onPick(c.key, c.name); setAll(false); } else { toast('err', 'Este contato não tem chave Pix cadastrada.'); } };
  if (!contacts.length) return (
    <Card>
      <h2 className="text-[17px] font-semibold text-ink">Meus contatos</h2>
      <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl bg-tree-50 py-7 text-center ring-1 ring-tree-100">
        <Users size={26} className="text-tree-700" />
        <p className="text-sm font-medium text-ink/70">Nenhum contato ainda</p>
        <p className="max-w-[260px] text-[12px] text-ink/50">Seus contatos aparecem aqui após o primeiro Pix ou transferência.</p>
      </div>
    </Card>
  );
  return (
    <Card>
      <h2 className="text-[17px] font-semibold text-ink">Meus contatos</h2>
      <div className="scroll-thin mt-4 flex gap-4 overflow-x-auto pb-1">
        {contacts.slice(0, 12).map((c, i) => (
          <button key={i} type="button" onClick={() => pick(c)} className="flex w-[72px] shrink-0 flex-col items-center gap-2 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-tree-50 text-[15px] font-semibold text-tree-800 ring-1 ring-black/5 transition group-hover:ring-tree-300">{contactInitials(c.name)}</span>
            <span className="w-full leading-tight"><span className="block truncate text-[12px] font-medium text-ink">{c.name}</span><span className="block truncate text-[11px] text-ink/50">{c.inst || '—'}</span></span>
          </button>
        ))}
      </div>
      <button type="button" onClick={() => setAll(true)} className="mt-4 w-full rounded-full bg-tree-900 py-3 text-[14px] font-semibold text-white transition hover:bg-tree-800">Ver todos os contatos</button>
      <Modal open={all} onClose={() => setAll(false)} title="Meus contatos">
        <ul className="space-y-1">
          {contacts.map((c, i) => (
            <li key={i}>
              <button type="button" onClick={() => pick(c)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-tree-50">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-tree-50 text-sm font-semibold text-tree-800 ring-1 ring-black/5">{contactInitials(c.name)}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{c.name}</span><span className="block truncate text-xs text-ink/50">{c.inst || '—'}{c.key ? ` · ${c.key}` : ' · sem chave Pix'}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    </Card>
  );
}

// ---------------- Favoritos do Pix (salvos no dispositivo, por usuário) ----------------
type Fav = { id: string; name: string; key: string; institution?: string };
const favStoreKey = (uid?: string) => `tree.pixfav.${uid || 'anon'}`;
const readFavs = (uid?: string): Fav[] => { try { return JSON.parse(localStorage.getItem(favStoreKey(uid)) || '[]'); } catch { return []; } };
const writeFavs = (uid: string | undefined, f: Fav[]) => { try { localStorage.setItem(favStoreKey(uid), JSON.stringify(f)); } catch { /* armazenamento indisponível */ } };
const normKey = (k: string) => k.trim().toLowerCase();

function useFavorites() {
  const { user } = useAuth();
  const [favs, setFavs] = useState<Fav[]>(() => readFavs(user?.id));
  const save = (n: Fav[]) => { setFavs(n); writeFavs(user?.id, n); };
  const has = (k?: string) => !!k && favs.some((f) => normKey(f.key) === normKey(k));
  const add = (f: Omit<Fav, 'id'>) => { if (has(f.key)) return; save([...favs, { ...f, id: (crypto as any)?.randomUUID?.() || String(Math.random()).slice(2) }]); };
  const remove = (id: string) => save(favs.filter((f) => f.id !== id));
  return { favs, add, remove, has };
}

// Faixa de favoritos: avatares com estrela; clique prefixa a chave no formulário.
function PixFavorites({ favs, onPick, onRemove }: { favs: Fav[]; onPick: (key: string, name: string) => void; onRemove: (id: string) => void }) {
  const [manage, setManage] = useState(false);
  if (!favs.length) return null;
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-ink">Favoritos</h2>
        <button type="button" onClick={() => setManage(true)} className="text-[13px] font-medium text-tree-700 transition hover:text-tree-800">Gerenciar</button>
      </div>
      <div className="scroll-thin mt-4 flex gap-4 overflow-x-auto pb-1">
        {favs.map((f) => (
          <button key={f.id} type="button" onClick={() => onPick(f.key, f.name)} className="flex w-[72px] shrink-0 flex-col items-center gap-2 text-center">
            <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-gold-200 text-[15px] font-semibold text-gold-700 ring-1 ring-black/5">{contactInitials(f.name)}<span className="absolute -right-0.5 -top-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-white ring-1 ring-black/5"><Star size={12} className="fill-gold-400 text-gold-500" /></span></span>
            <span className="w-full leading-tight"><span className="block truncate text-[12px] font-medium text-ink">{f.name}</span><span className="block truncate text-[11px] text-ink/50">{f.institution || '—'}</span></span>
          </button>
        ))}
      </div>
      <Modal open={manage} onClose={() => setManage(false)} title="Favoritos">
        <ul className="space-y-1">
          {favs.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-xl px-2.5 py-2">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold-200 text-sm font-semibold text-gold-700 ring-1 ring-black/5">{contactInitials(f.name)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{f.name}</span><span className="block truncate text-xs text-ink/50">{f.institution ? `${f.institution} · ` : ''}{f.key}</span></span>
              <button type="button" aria-label="Remover favorito" onClick={() => onRemove(f.id)} className="shrink-0 rounded-lg p-2 text-ink/45 transition hover:bg-black/5 hover:text-red-700"><Trash2 size={16} /></button>
            </li>
          ))}
        </ul>
      </Modal>
    </Card>
  );
}

// Metadados de exibição por tipo de chave Pix.
const KEY_META: Record<string, { label: string; icon: any }> = {
  EMAIL: { label: 'E-mail', icon: Mail }, PHONE: { label: 'Celular', icon: Smartphone },
  CPF: { label: 'CPF', icon: User }, CNPJ: { label: 'CNPJ', icon: Building2 }, EVP: { label: 'Chave aleatória', icon: KeyRound },
};

// "Minhas chaves": chaves Pix do usuário (dados reais de /accounts).
function PixKeys({ accounts }: { accounts: Account[] }) {
  const toast = useToast();
  const keys = accounts.flatMap((a) => (a.pixKeys || []).map((k: any) => ({ ...k, accType: a.type })));
  const copy = async (v: string) => toast((await copyText(v)) ? 'ok' : 'err', 'Chave copiada.');
  return (
    <Card>
      <h2 className="text-[17px] font-semibold text-ink">Minhas chaves</h2>
      {keys.length ? (
        <ul className="mt-4 space-y-1">
          {keys.map((k) => { const m = KEY_META[k.type] || { label: k.type, icon: KeyRound }; const Icon = m.icon; return (
            <li key={k.id} className="flex items-center gap-3 py-2">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tree-50 text-tree-700"><Icon size={20} /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-ink">{m.label}</span><span className="block truncate text-[13px] text-ink/55">{k.key}</span></span>
              <button type="button" aria-label="Copiar chave" onClick={() => copy(k.key)} className="shrink-0 rounded-lg p-2 text-tree-700 transition hover:bg-tree-50"><Copy size={18} /></button>
            </li>
          ); })}
        </ul>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl bg-tree-50 py-7 text-center ring-1 ring-tree-100">
          <KeyRound size={26} className="text-tree-700" />
          <p className="text-sm font-medium text-ink/70">Nenhuma chave cadastrada</p>
          <p className="max-w-[260px] text-[12px] text-ink/50">Cadastre uma chave Pix para receber com mais facilidade.</p>
        </div>
      )}
      <Link to="/contas" className="mt-4 block w-full rounded-full py-3 text-center text-[14px] font-semibold text-tree-800 transition hover:bg-tree-50">Gerenciar chaves</Link>
    </Card>
  );
}

function PixForm({ accounts, reload }: { accounts: Account[]; reload: () => void }) {
  const { run, busy } = useAction();
  const fav = useFavorites();
  const [acc, setAcc] = useState(accounts[0].id); const [mode, setMode] = useState<'key' | 'code'>('key');
  const [key, setKey] = useState(''); const [brCode, setBrCode] = useState(''); const [amount, setAmount] = useState(0); const [desc, setDesc] = useState(''); const [when, setWhen] = useState('');
  const [err, setErr] = useState<Record<string, string>>({}); const [confirm, setConfirm] = useState<any>(null); const [done, setDone] = useState<any>(null); const [rec, setRec] = useState<string | null>(null); const [scan, setScan] = useState(false); const [saveFav, setSaveFav] = useState(false);
  const closeConfirm = () => { setConfirm(null); setSaveFav(false); };
  const pickKey = (k: string) => { setMode('key'); setKey(k); setErr((x) => ({ ...x, key: '' })); };
  const check = () => {
    const er: Record<string, string> = {};
    if (mode === 'key' && !detectPixKey(key)) er.key = 'Chave inválida. Use CPF, CNPJ, e-mail, celular ou chave aleatória.';
    if (mode === 'code' && brCode.trim().length < 30) er.brCode = 'Cole o código Pix Copia e Cola completo.';
    if (mode === 'key' && amount <= 0) er.amount = 'Informe o valor.';
    setErr(er); if (Object.keys(er).length) return;
    run(async () => { const r = await post('/pix/lookup', mode === 'key' ? { key } : { brCode: brCode.trim() }); if (mode === 'code' && !r.amount && amount <= 0) { setErr({ amount: 'Este código não traz valor. Informe o valor.' }); return; } setConfirm({ ...r, amount: r.amount || amount }); }, { key: 'lookup' });
  };
  const pay = () => run(async () => { const tx = await post('/payments/pix', { accountId: acc, amount: confirm.amount, ...(mode === 'key' ? { key } : { brCode: brCode.trim() }), description: desc || undefined, scheduledFor: when || undefined }); if (saveFav && confirm?.name && confirm?.key) fav.add({ name: confirm.name, key: confirm.key, institution: confirm.institution }); closeConfirm(); setDone(tx); setKey(''); setBrCode(''); setAmount(0); setDesc(''); setWhen(''); reload(); }, { key: 'pay' });
  return (
    <div className="max-w-xl space-y-4">
    <PixCardsStrip />
    <PixFavorites favs={fav.favs} onPick={pickKey} onRemove={fav.remove} />
    <PixContacts onPick={pickKey} />
    <PixKeys accounts={accounts} />
    <Card>
      <div className="space-y-4">
        <AccountPicker accounts={accounts} value={acc} onChange={setAcc} label="Conta de origem" />
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-tree-50 p-1">{(['key', 'code'] as const).map((m) => <button key={m} onClick={() => { setMode(m); setErr({}); }} className={`rounded-lg py-2 text-[13px] font-medium ${mode === m ? 'bg-white text-tree-800 shadow-sm' : 'text-ink/60'}`}>{m === 'key' ? 'Chave Pix' : 'Pix Copia e Cola / QR'}</button>)}</div>
        {mode === 'key' ? <Field label="Chave Pix do destinatário" error={err.key} hint="Teste interno: ana@demo.tree é uma conta 33T Invest (operação local)."><Input value={key} onChange={(e) => setKey(e.target.value)} invalid={!!err.key} placeholder="CPF, CNPJ, e-mail, celular ou chave aleatória" /></Field>
          : <Field label="Código Pix Copia e Cola" error={err.brCode} hint="Cole o código ou escaneie o QR Code."><div className="space-y-2"><Btn variant="outline" full icon={<Camera size={17} />} onClick={() => setScan(true)}>Escanear QR Code</Btn><TextArea value={brCode} onChange={(e) => setBrCode(e.target.value)} invalid={!!err.brCode} placeholder="00020126…" className="font-mono text-xs" /></div></Field>}
        <Field label={mode === 'code' ? 'Valor (se o código não trouxer)' : 'Valor'} error={err.amount}><MoneyInput value={amount} onChange={setAmount} invalid={!!err.amount} /></Field>
        <Field label="Descrição (opcional)"><Input value={desc} maxLength={140} onChange={(e) => setDesc(e.target.value)} /></Field>
        <SchedField value={when} onChange={setWhen} />
        <Btn full size="lg" loading={busy === 'lookup'} icon={<Search size={17} />} onClick={check}>Continuar</Btn>
      </div>
      <Modal open={!!confirm} onClose={closeConfirm} title="Confirme os dados" footer={<><Btn variant="ghost" onClick={closeConfirm}>Voltar</Btn><Btn variant="gold" loading={busy === 'pay'} onClick={pay}>{when && when > todayIso() ? 'Agendar Pix' : 'Enviar Pix'}</Btn></>}>
        {confirm && <><p className="tabular mb-3 text-center text-3xl font-semibold">{brl(confirm.amount)}</p><Row k="Destinatário">{confirm.name}</Row><Row k="Instituição">{confirm.institution}</Row><Row k="Chave">{confirm.key}</Row>{confirm.description && <Row k="Cobrança">{confirm.description}</Row>}<Row k="Natureza"><ModeBadge mode={confirm.mode} /></Row>{when && when > todayIso() && <Row k="Data">{fmtDate(when)}</Row>}
          {confirm.name && confirm.key && (fav.has(confirm.key)
            ? <div className="mt-4 flex items-center gap-2 rounded-xl bg-gold-200/40 px-3.5 py-3 text-[13px] font-medium text-gold-700 ring-1 ring-gold-300"><Star size={15} className="shrink-0 fill-gold-400 text-gold-500" />Este contato já está nos seus favoritos.</div>
            : <label className="mt-4 flex cursor-pointer items-center gap-2.5 rounded-xl bg-tree-50 px-3.5 py-3 text-[14px] text-ink/80 ring-1 ring-tree-100"><input type="checkbox" checked={saveFav} onChange={(e) => setSaveFav(e.target.checked)} className="h-4 w-4 accent-tree-700" /><Star size={15} className="shrink-0 text-gold-500" />Salvar este contato como favorito</label>)}
        </>}
      </Modal>
      <QrScannerModal open={scan} onClose={() => setScan(false)} onResult={(code) => { setBrCode(code); setErr((x) => ({ ...x, brCode: '' })); setScan(false); }} />
      <Done tx={done} onClose={() => setDone(null)} onReceipt={() => { setRec(done.id); setDone(null); }} />
      <ReceiptModal id={rec} onClose={() => setRec(null)} />
    </Card>
    <PixAutomaticos />
    <PixExtraActions />
    </div>
  );
}

function TedForm({ accounts, reload }: { accounts: Account[]; reload: () => void }) {
  const { run, loading } = useAction();
  const [acc, setAcc] = useState(accounts[0].id);
  // Conta e dígito verificador (DV) são campos separados; a API recebe "numero-dv".
  const [f, setF] = useState({ bankCode: '', branch: '', accNumber: '', accDv: '', accountType: 'CONTA_CORRENTE', holderName: '', document: '', description: '' });
  const [forSelf, setForSelf] = useState(false); // destinatário: para mim x para outra pessoa
  const [pickBank, setPickBank] = useState(false); // abre o modal de busca de instituições
  const [amount, setAmount] = useState(0); const [when, setWhen] = useState('');
  const [err, setErr] = useState<Record<string, string>>({}); const [confirm, setConfirm] = useState(false); const [done, setDone] = useState<any>(null); const [rec, setRec] = useState<string | null>(null);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const bank = bankByCode(f.bankCode);
  const number = f.accNumber && f.accDv ? `${f.accNumber}-${f.accDv}` : ''; // número completo enviado à API
  const srcName = accounts.find((a) => a.id === acc)?.holderName || '';

  // "Para mim": preenche o favorecido com o titular da conta de origem (somente leitura).
  const pickSelf = (self: boolean) => { setForSelf(self); if (self) set('holderName', srcName); };

  // Validação em tempo real — controla o estado do botão "Continuar".
  const valid = {
    bank: !!f.bankCode,
    branch: /^\d{4}$/.test(f.branch),
    accNumber: /^\d{4,12}$/.test(f.accNumber),
    accDv: /^\d$/.test(f.accDv),
    holderName: f.holderName.trim().length >= 3,
    document: !!detectPixKey(f.document),
    amount: amount > 0,
  };
  const allValid = Object.values(valid).every(Boolean);

  const check = () => {
    const er: Record<string, string> = {};
    if (!valid.bank) er.bank = 'Selecione a instituição.';
    if (!valid.branch) er.branch = '4 dígitos.';
    if (!valid.accNumber) er.accNumber = 'Informe o número da conta.';
    if (!valid.accDv) er.accDv = 'DV.';
    if (!valid.holderName) er.holderName = 'Informe o favorecido.';
    if (!valid.document) er.document = 'Chave PIX inválida. Use CPF, CNPJ, e-mail, celular ou chave aleatória.';
    if (!valid.amount) er.amount = 'Informe o valor.';
    setErr(er); if (!Object.keys(er).length) setConfirm(true);
  };
  const pay = () => run(async () => {
    const tx = await post('/payments/transfer', { accountId: acc, amount, bankCode: f.bankCode, branch: f.branch, number, accountType: f.accountType, holderName: f.holderName, document: f.document, description: f.description || undefined, scheduledFor: when || undefined });
    setConfirm(false); setDone(tx);
    setF({ ...f, accNumber: '', accDv: '', holderName: '', document: '', description: '' }); setForSelf(false); setAmount(0); setWhen(''); reload();
  });
  const internal = f.bankCode === '000';
  return (
    <Card className="max-w-xl">
      <div className="space-y-4">
        <AccountPicker accounts={accounts} value={acc} onChange={setAcc} label="Conta de origem" />

        {/* Quem vai receber */}
        <div className="border-t border-black/6 pt-4">
          <p className="mb-3 text-[13px] font-semibold text-ink/70">Quem vai receber</p>
          <div className="space-y-4">
            <Seg value={forSelf ? 'self' : 'other'} onChange={(v) => pickSelf(v === 'self')} options={[{ id: 'other', label: 'Para outra pessoa' }, { id: 'self', label: 'Para mim' }]} />

            {/* Seletor de instituição financeira (abre modal de busca) */}
            <Field label="Instituição financeira" error={err.bank}>
              <button type="button" onClick={() => setPickBank(true)} className={cx('flex h-auto min-h-11 w-full items-center gap-3 rounded-xl border bg-white px-3 py-2 text-left transition focus:outline-none focus:ring-2 focus:ring-tree-600/20', err.bank ? 'border-red-500' : 'border-black/12 hover:border-tree-600')}>
                {bank ? <><BankAvatar bank={bank} size={32} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{bank.name}</span><span className="tabular block text-xs text-ink/50">{bank.code}</span></span></> : <span className="flex-1 text-sm text-ink/40">Selecionar instituição</span>}
                <ChevronRight size={18} className="shrink-0 text-ink/40" />
              </button>
            </Field>

            {/* Agência + Conta + DV: entrada numérica (teclado numérico no mobile) */}
            <div className="grid grid-cols-[110px_1fr_90px] gap-3">
              <Field label="Agência" error={err.branch}><Input inputMode="numeric" maxLength={4} value={f.branch} onChange={(e) => set('branch', e.target.value.replace(/\D/g, '').slice(0, 4))} invalid={!!err.branch} placeholder="0001" /></Field>
              <Field label="Conta" error={err.accNumber}><Input inputMode="numeric" value={f.accNumber} onChange={(e) => set('accNumber', e.target.value.replace(/\D/g, '').slice(0, 12))} invalid={!!err.accNumber} placeholder="1234567" /></Field>
              <Field label="Dígito" error={err.accDv}><Input inputMode="numeric" maxLength={1} value={f.accDv} onChange={(e) => set('accDv', e.target.value.replace(/\D/g, '').slice(0, 1))} invalid={!!err.accDv} placeholder="0" /></Field>
            </div>

            {/* Tipo de conta */}
            <Field label="Tipo de conta"><Seg value={f.accountType} onChange={(v) => set('accountType', v)} options={[{ id: 'CONTA_CORRENTE', label: 'Corrente' }, { id: 'CONTA_POUPANCA', label: 'Poupança' }]} /></Field>

            <Field label="Nome do favorecido" error={err.holderName}><Input value={f.holderName} onChange={(e) => set('holderName', e.target.value)} invalid={!!err.holderName} disabled={forSelf} placeholder="Nome completo de quem recebe" /></Field>
            <Field label="Chave PIX" error={err.document}><Input value={f.document} onChange={(e) => set('document', e.target.value)} invalid={!!err.document} placeholder="CPF, CNPJ, e-mail, celular ou chave aleatória" /></Field>
          </div>
        </div>

        <Field label="Valor" error={err.amount}><MoneyInput value={amount} onChange={setAmount} invalid={!!err.amount} /></Field>
        <Field label="Descrição (opcional)"><Input value={f.description} maxLength={140} onChange={(e) => set('description', e.target.value)} /></Field>
        <SchedField value={when} onChange={setWhen} />
        <Btn full size="lg" disabled={!allValid} onClick={check}>Continuar</Btn>
      </div>

      <BankPicker open={pickBank} onClose={() => setPickBank(false)} selected={f.bankCode} onSelect={(b) => set('bankCode', b.code)} />
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirme a transferência" footer={<><Btn variant="ghost" onClick={() => setConfirm(false)}>Voltar</Btn><Btn variant="gold" loading={loading} onClick={pay}>{when && when > todayIso() ? 'Agendar' : 'Transferir'}</Btn></>}>
        <p className="tabular mb-3 text-center text-3xl font-semibold">{brl(amount)}</p><Row k="Favorecido">{f.holderName}</Row><Row k="Chave PIX">{f.document}</Row><Row k="Instituição">{bank ? `${bank.code} — ${bank.name}` : '—'}</Row><Row k="Agência / conta">{f.branch} / {number}</Row><Row k="Tipo">{f.accountType === 'CONTA_POUPANCA' ? 'Conta poupança' : 'Conta corrente'}</Row><Row k="Natureza"><ModeBadge mode={internal ? 'LOCAL' : 'SANDBOX'} /></Row>{when && when > todayIso() && <Row k="Data">{fmtDate(when)}</Row>}
      </Modal>
      <Done tx={done} onClose={() => setDone(null)} onReceipt={() => { setRec(done.id); setDone(null); }} />
      <ReceiptModal id={rec} onClose={() => setRec(null)} />
    </Card>
  );
}

const SAMPLE_BOLETO = '34191790010104351004791020150008291070000026000', SAMPLE_UTIL = '846700000011899008208999901234567890123456789012';
function BoletoForm({ accounts, reload }: { accounts: Account[]; reload: () => void }) {
  const { run, busy } = useAction(); const toast = useToast();
  const [acc, setAcc] = useState(accounts[0].id); const [line, setLine] = useState(''); const [info, setInfo] = useState<any>(null); const [amount, setAmount] = useState(0); const [when, setWhen] = useState('');
  const [err, setErr] = useState(''); const [done, setDone] = useState<any>(null); const [rec, setRec] = useState<string | null>(null); const [scan, setScan] = useState(false);
  const digits = line.replace(/\D/g, '');
  const consultLine = (d: string) => { if (d.length !== 47 && d.length !== 48) { setErr('A linha digitável deve ter 47 (boleto) ou 48 dígitos (conta de consumo).'); return; } setErr(''); run(async () => { const r = await post('/payments/boleto/consult', { line: d }); setInfo(r); setAmount(r.amount || 0); }, { key: 'c' }); };
  const consult = () => consultLine(digits);
  // Resultado do leitor: 44 dígitos = código de barras (converte para a linha digitável); 47/48 = linha já pronta.
  const onScan = (code: string) => {
    setScan(false);
    const d = code.replace(/\D/g, '');
    const l = d.length === 44 ? barcodeToLinha(d) : d;
    if (!l || (l.length !== 47 && l.length !== 48)) { toast('err', 'Não foi possível ler o código de barras. Tente novamente ou digite a linha digitável.'); return; }
    setLine(l); setErr(''); consultLine(l);
  };
  const pay = () => { if (!info.amount && amount <= 0) { setErr('Informe o valor a pagar.'); return; } run(async () => { const tx = await post('/payments/boleto', { accountId: acc, line: digits, amount: info.amount ? undefined : amount, scheduledFor: when || undefined }); setDone(tx); setInfo(null); setLine(''); setWhen(''); reload(); }, { key: 'p' }); };
  return (
    <Card className="max-w-xl">
      <div className="space-y-4">
        <AccountPicker accounts={accounts} value={acc} onChange={setAcc} label="Conta de origem" />
        <Btn variant="outline" full icon={<Camera size={17} />} onClick={() => setScan(true)}>Escanear código de barras</Btn>
        <Field label="Linha digitável" error={err} hint={`${digits.length} dígitos informados.`}><TextArea value={line} onChange={(e) => { setLine(e.target.value); setInfo(null); }} invalid={!!err} placeholder="Escaneie o código de barras ou digite/cole os números do boleto" className="tabular !min-h-20 text-sm" /></Field>
        <div className="flex flex-wrap gap-2 text-[12px]"><span className="text-ink/50">Exemplos para teste:</span><button className="font-medium text-tree-700 underline" onClick={() => { setLine(SAMPLE_BOLETO); setInfo(null); setErr(''); }}>boleto bancário</button><button className="font-medium text-tree-700 underline" onClick={() => { setLine(SAMPLE_UTIL); setInfo(null); setErr(''); }}>conta de consumo</button></div>
        <BarcodeScannerFullScreen open={scan} onClose={() => setScan(false)} onResult={onScan} />
        {!info ? <Btn full size="lg" loading={busy === 'c'} icon={<Search size={17} />} onClick={consult}>Consultar</Btn> : (
          <div className="rounded-2xl bg-tree-50 p-4 ring-1 ring-tree-100">
            <Row k="Tipo">{info.kind === 'UTILITY' ? 'Conta de consumo / arrecadação' : 'Boleto bancário'}</Row><Row k="Beneficiário">{info.beneficiary}</Row>{info.dueDate && <Row k="Vencimento">{fmtDate(info.dueDate)}</Row>}<Row k="Valor">{info.amount ? brl(info.amount) : 'Não informado no código'}</Row><Row k="Natureza"><ModeBadge mode={info.mode} /></Row>
            {!info.amount && <div className="mt-3"><Field label="Valor a pagar"><MoneyInput value={amount} onChange={setAmount} /></Field></div>}
            <div className="mt-3"><SchedField value={when} onChange={setWhen} /></div>
            <Btn className="mt-4" full variant="gold" size="lg" loading={busy === 'p'} onClick={pay}>{when && when > todayIso() ? 'Agendar pagamento' : `Pagar ${brl(info.amount || amount)}`}</Btn>
          </div>
        )}
      </div>
      <Done tx={done} onClose={() => setDone(null)} onReceipt={() => { setRec(done.id); setDone(null); }} />
      <ReceiptModal id={rec} onClose={() => setRec(null)} />
    </Card>
  );
}

function Scheduled({ reload }: { reload: () => void }) {
  const q = useLoad<any[]>(() => get('/payments/scheduled')); const { run, busy } = useAction();
  return (
    <Card title="Pagamentos agendados" pad={false}><div className="px-2 pb-3">
      <Loadable q={q}>{(rows) => <Table empty="Nenhum agendamento." rows={rows} cols={[
        { h: 'Data', r: (t) => fmtDate(t.scheduledFor) }, { h: 'Operação', r: (t) => <><b className="font-medium">{t.description}</b><br /><span className="text-xs text-ink/55">{TX_LABEL[t.type]} · conta {t.accountNumber}</span></> }, { h: 'Valor', right: true, r: (t) => brl(t.amount) }, { h: 'Status', r: (t) => <StatusBadge s={t.status} /> },
        { h: 'Ações', right: true, r: (t) => t.status === 'SCHEDULED' ? <span className="inline-flex gap-1.5"><Btn size="sm" variant="outline" loading={busy === 'x' + t.id} icon={<Play size={13} />} title="Sandbox: antecipa a execução para testar" onClick={() => run(async () => { await post(`/payments/scheduled/${t.id}/execute`); q.reload(); reload(); }, { key: 'x' + t.id, ok: 'Pagamento executado.' })}>Executar agora</Btn><Btn size="sm" variant="ghost" loading={busy === 'd' + t.id} icon={<Trash2 size={13} />} onClick={() => run(async () => { await del(`/payments/scheduled/${t.id}`); q.reload(); }, { key: 'd' + t.id, ok: 'Agendamento cancelado.' })}>Cancelar</Btn></span> : '—' },
      ]} />}</Loadable>
    </div></Card>
  );
}

// ---------------- Receber (cobranças Pix com QR Code) ----------------
export function QrSvg({ value, size = 220 }: { value: string; size?: number }) {
  const svg = useMemo(() => { try { const qr = qrcode(0, 'M'); qr.addData(value); qr.make(); return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch { return ''; } }, [value]);
  if (!svg) return <p className="text-sm text-red-700">Não foi possível gerar o QR Code.</p>;
  return <div role="img" aria-label="QR Code Pix" style={{ width: size, height: size, background: '#fff' }} className="mx-auto overflow-hidden rounded-xl p-2 ring-1 ring-black/10 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}
export function ReceivePage() {
  return <><PageHead title="Receber" sub="Cobranças Pix com QR Code e acompanhamento de recebimentos." /><NeedAccount>{(accs, reload) => <Receive accounts={accs} reload={reload} />}</NeedAccount></>;
}
function Receive({ accounts, reload }: { accounts: Account[]; reload: () => void }) {
  const q = useLoad<any[]>(() => get('/charges')); const { run, busy } = useAction(); const toast = useToast();
  const [acc, setAcc] = useState(accounts[0].id); const [amount, setAmount] = useState(0); const [desc, setDesc] = useState(''); const [err, setErr] = useState(''); const [show, setShow] = useState<any>(null);
  const create = () => { if (amount <= 0) { setErr('Informe o valor da cobrança.'); return; } setErr(''); run(async () => { const c = await post('/charges', { accountId: acc, amount, description: desc || undefined }); setShow(c); setAmount(0); setDesc(''); q.reload(); }, { key: 'new', ok: 'Cobrança criada.' }); };
  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
      <Card title="Nova cobrança Pix">
        <div className="space-y-4"><AccountPicker accounts={accounts} value={acc} onChange={setAcc} label="Receber na conta" /><Field label="Valor" error={err}><MoneyInput value={amount} onChange={setAmount} invalid={!!err} /></Field><Field label="Descrição (opcional)"><Input value={desc} maxLength={60} onChange={(e) => setDesc(e.target.value)} placeholder="Ex.: Pedido 123" /></Field><Btn full size="lg" loading={busy === 'new'} icon={<QrCode size={17} />} onClick={create}>Gerar QR Code</Btn></div>
      </Card>
      <Card title="Cobranças" pad={false}><div className="px-2 pb-3"><Loadable q={q}>{(rows) => <Table empty="Nenhuma cobrança emitida." rows={rows} onRow={setShow} cols={[{ h: 'Criada em', r: (c) => fmtDateTime(c.createdAt) }, { h: 'Descrição', r: (c) => c.description || '—' }, { h: 'Valor', right: true, r: (c) => brl(c.amount) }, { h: 'Status', r: (c) => <StatusBadge s={c.status} /> }, { h: 'Pagador', r: (c) => c.payerName || '—' }]} />}</Loadable></div></Card>
      <Modal open={!!show} onClose={() => setShow(null)} title="Cobrança Pix" footer={show?.status === 'PENDING' && <><Btn variant="ghost" loading={busy === 'cancel'} onClick={() => run(async () => { await del(`/charges/${show.id}`); setShow(null); q.reload(); }, { key: 'cancel', ok: 'Cobrança cancelada.' })}>Cancelar cobrança</Btn><Btn variant="outline" loading={busy === 'pay'} title="Sandbox: simula o pagamento por um pagador externo" onClick={() => run(async () => { await post(`/charges/${show.id}/sandbox-pay`); setShow(null); q.reload(); reload(); }, { key: 'pay', ok: 'Recebimento simulado creditado na conta.' })}>Simular pagamento (sandbox)</Btn></>}>
        {show && <div className="space-y-3 text-center"><p className="tabular text-3xl font-semibold">{brl(show.amount)}</p><StatusBadge s={show.status} />{show.status === 'PENDING' && <><QrSvg value={show.brCode} /><p className="break-all rounded-xl bg-tree-50 p-3 text-left font-mono text-[11px] text-ink/75">{show.brCode}</p><Btn full variant="gold" icon={<Copy size={16} />} onClick={async () => toast((await copyText(show.brCode)) ? 'ok' : 'err', 'Código Pix copiado.')}>Copiar Pix Copia e Cola</Btn><Notice>BR Code no padrão EMV do Banco Central, com CRC válido. Outro cliente 33T Invest pode pagá-lo em “Pagar › Pix Copia e Cola”.</Notice></>}{show.paidAt && <p className="text-sm text-ink/60">Paga em {fmtDateTime(show.paidAt)} por {show.payerName}</p>}</div>}
      </Modal>
    </div>
  );
}
