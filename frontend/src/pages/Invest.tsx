import React, { useState } from 'react';
import { ChartPie, Compass, TrendingUp } from 'lucide-react';
import { get, post } from '../api/client';
import { useAuth } from '../auth';
import { brl, fmtDate, INV_TYPE, pct } from '../lib';
import { AreaLine, Badge, Btn, Card, cx, Donut, Empty, Field, Input, Loadable, Modal, ModeBadge, MoneyInput, Notice, PageHead, Row, Stat, StatusBadge, Table, Tabs, useAction, useDialog, useLoad } from '../ui';
import { Account, AccountPicker, NeedAccount } from './Accounts';

const RISK = ['', 'Muito baixo', 'Baixo', 'Médio', 'Alto', 'Muito alto'];
const RiskDots = ({ n }: { n: number }) => <span className="inline-flex items-center gap-1" title={`Risco ${RISK[n]}`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={cx('h-1.5 w-3.5 rounded-full', i <= n ? (n >= 4 ? 'bg-red-500' : n === 3 ? 'bg-gold-500' : 'bg-tree-600') : 'bg-black/10')} />)}<span className="ml-1 text-[11px] text-ink/55">{RISK[n]}</span></span>;

export function InvestPage() {
  const [tab, setTab] = useState<'cat' | 'cart' | 'perfil'>('cat');
  return (<>
    <PageHead title="Investimentos" sub="Renda fixa e variável: catálogo, simulações, perfil do investidor e carteira." />
    <NeedAccount>{(accs, reload) => (<>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'cat', label: 'Catálogo' }, { id: 'cart', label: 'Minha carteira' }, { id: 'perfil', label: 'Perfil do investidor' }]} />
      {tab === 'cat' && <Catalog accounts={accs} reload={reload} goProfile={() => setTab('perfil')} goPortfolio={() => setTab('cart')} />}
      {tab === 'cart' && <Portfolio reload={reload} />}
      {tab === 'perfil' && <Suitability />}
    </>)}</NeedAccount>
  </>);
}

function Catalog({ accounts, reload, goProfile, goPortfolio }: { accounts: Account[]; reload: () => void; goProfile: () => void; goPortfolio: () => void }) {
  const q = useLoad<any[]>(() => get('/investments/products')); const [type, setType] = useState(''); const [cls, setCls] = useState(''); const [open, setOpen] = useState<any>(null);
  return (
    <Loadable q={q}>{(all) => {
      const list = all.filter((p) => (!type || p.type === type) && (!cls || p.assetClass === cls));
      return (<>
        <div className="mb-3 flex flex-wrap gap-1.5">{[['', 'Todas as classes'], ['RENDA_FIXA', 'Renda fixa'], ['RENDA_VARIAVEL', 'Renda variável']].map(([v, l]) => <button key={v} onClick={() => setCls(v)} className={cx('rounded-full px-3 py-1.5 text-[12.5px] font-medium ring-1', cls === v ? 'bg-gold-400 text-tree-950 ring-gold-500' : 'bg-white text-ink/70 ring-black/10')}>{l}</button>)}</div>
        <div className="scroll-thin -mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">{[['', 'Todos'], ...Object.entries(INV_TYPE)].map(([v, l]) => <button key={v} onClick={() => setType(v)} className={cx('whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] font-medium ring-1', type === v ? 'bg-tree-800 text-white ring-tree-800' : 'bg-white text-ink/70 ring-black/10')}>{l}</button>)}</div>
        {!list.length ? <Card><Empty title="Nenhum produto para este filtro." /></Card> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((p) => (
          <button key={p.id} onClick={() => setOpen(p)} className="rounded-2xl bg-white p-4 text-left shadow-card ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:ring-gold-400">
            <div className="flex items-start justify-between gap-2"><Badge color="green">{INV_TYPE[p.type]}</Badge>{p.taxExempt && <Badge color="gold">Isento de IR</Badge>}</div>
            <h3 className="mt-2 text-[15px] font-semibold leading-snug">{p.name}{p.ticker && <span className="ml-1.5 text-xs font-normal text-ink/50">{p.ticker}</span>}</h3>
            <p className="text-xs text-ink/55">{p.issuer}</p>
            <p className="tabular mt-3 text-lg font-semibold text-tree-700">{p.rateLabel}</p>
            <div className="mt-2 space-y-1 text-[12.5px] text-ink/65"><p>Mínimo: <b className="text-ink">{brl(p.minAmount)}</b></p><p>Liquidez: {p.liquidity}</p></div>
            <div className="mt-3"><RiskDots n={p.risk} /></div>
          </button>))}</div>}
        <ProductModal p={open} onClose={() => setOpen(null)} accounts={accounts} onInvested={() => { reload(); setOpen(null); goPortfolio(); }} goProfile={() => { setOpen(null); goProfile(); }} />
      </>);
    }}</Loadable>
  );
}

function ProductModal({ p, onClose, accounts, onInvested, goProfile }: { p: any; onClose: () => void; accounts: Account[]; onInvested: () => void; goProfile: () => void }) {
  const { user, reload: reloadMe } = useAuth(); const { run, busy } = useAction();
  const [amount, setAmount] = useState(100000); const [months, setMonths] = useState(12); const [monthly, setMonthly] = useState(0); const [qty, setQty] = useState(1);
  const [sim, setSim] = useState<any>(null); const [acc, setAcc] = useState(accounts[0].id); const [ack, setAck] = useState(false); const [err, setErr] = useState('');
  React.useEffect(() => { setSim(null); setErr(''); setAck(false); if (p) { setAmount(Math.max(100000, p.minAmount)); setQty(1); } }, [p]);
  if (!p) return null;
  const maxRisk = ({ CONSERVADOR: 2, MODERADO: 4, ARROJADO: 5 } as any)[user?.investorProfile || ''] ?? 0;
  const above = !!user?.investorProfile && p.risk > maxRisk;
  const value = p.unitPrice ? qty * p.unitPrice : amount;
  const simulate = () => { if (value <= 0) { setErr('Informe o valor.'); return; } setErr(''); run(async () => setSim(await post('/investments/simulate', { productId: p.id, amount: value, days: months * 30, monthly: monthly || undefined })), { key: 'sim' }); };
  const invest = () => {
    if (value < p.minAmount) { setErr(`O mínimo é ${brl(p.minAmount)}.`); return; }
    if (above && !ack) { setErr('Confirme a ciência de risco para prosseguir.'); return; }
    setErr(''); run(async () => { await post('/investments/orders', { productId: p.id, accountId: acc, ...(p.unitPrice ? { quantity: qty } : { amount }), acknowledgeRisk: ack }); await reloadMe(); onInvested(); }, { key: 'inv', ok: 'Aplicação realizada (sandbox).' });
  };
  return (
    <Modal open onClose={onClose} wide title={p.name}>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <div className="mb-2 flex flex-wrap gap-1.5"><Badge color="green">{INV_TYPE[p.type]}</Badge><Badge>{p.assetClass === 'RENDA_FIXA' ? 'Renda fixa' : 'Renda variável'}</Badge>{p.taxExempt && <Badge color="gold">Isento de IR</Badge>}</div>
          <p className="text-sm text-ink/70">{p.description}</p>
          <div className="mt-3"><Row k="Rentabilidade">{p.rateLabel}</Row><Row k="Emissor">{p.issuer}</Row><Row k="Investimento mínimo">{brl(p.minAmount)}</Row><Row k="Liquidez">{p.liquidity}</Row><Row k="Prazo de referência">{Math.round(p.maturityDays / 30)} meses</Row><Row k="Risco"><RiskDots n={p.risk} /></Row></div>
          <div className="mt-3"><Notice kind="sandbox">Catálogo demonstrativo: emissores, taxas e cotações são fictícios. Não constitui oferta nem recomendação de investimento.</Notice></div>
        </div>
        <div className="space-y-3.5">
          {p.unitPrice ? <Field label={`Quantidade (${brl(p.unitPrice)} cada)`} hint={`Total: ${brl(value)}`}><Input type="number" min={1} max={100000} value={qty} onChange={(e) => setQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))} /></Field>
            : <Field label="Valor inicial"><MoneyInput value={amount} onChange={setAmount} /></Field>}
          <div className="grid grid-cols-2 gap-3"><Field label="Prazo (meses)"><Input type="number" min={1} max={120} value={months} onChange={(e) => setMonths(Math.min(120, Math.max(1, Math.floor(Number(e.target.value) || 1))))} /></Field><Field label="Aporte mensal"><MoneyInput value={monthly} onChange={setMonthly} /></Field></div>
          <Btn full variant="outline" loading={busy === 'sim'} icon={<TrendingUp size={16} />} onClick={simulate}>Simular</Btn>
          {sim && <div className="rounded-2xl bg-tree-50 p-3.5 ring-1 ring-tree-100"><AreaLine labels={['Valor bruto', 'Total aplicado']} series={sim.series.map((s: any) => ({ x: s.month, a: s.gross, b: s.invested }))} /><div className="mt-2"><Row k="Total aplicado">{brl(sim.invested)}</Row><Row k="Valor bruto">{brl(sim.gross)}</Row><Row k={`Imposto de renda (${pct(sim.taxPct, 1)})`}>− {brl(sim.tax)}</Row><Row k="Valor líquido"><b className="text-tree-700">{brl(sim.net)}</b></Row></div><p className="mt-2 text-[11.5px] text-ink/55">{sim.disclaimer}</p></div>}
          <div className="gold-line" />
          {!user?.investorProfile ? <Notice kind="warn">Antes de investir, responda o questionário de perfil. <button onClick={goProfile} className="font-semibold underline">Responder agora</button></Notice> : (<>
            <AccountPicker accounts={accounts} value={acc} onChange={setAcc} label="Debitar da conta" />
            {above && <label className="flex items-start gap-2.5 rounded-xl bg-gold-200/50 p-3 text-[13px] ring-1 ring-gold-300"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 h-4 w-4 accent-tree-800" /><span>Este produto tem risco <b>acima do meu perfil ({user.investorProfile})</b>. Declaro ciência dos riscos e desejo prosseguir.</span></label>}
            {err && <p role="alert" className="text-xs text-red-700">{err}</p>}
            <Btn full size="lg" variant="gold" loading={busy === 'inv'} onClick={invest}>Investir {brl(value)}</Btn>
          </>)}
        </div>
      </div>
    </Modal>
  );
}

function Portfolio({ reload }: { reload: () => void }) {
  const q = useLoad(() => get('/investments/portfolio')); const { run, busy } = useAction(); const dlg = useDialog(); const [res, setRes] = useState<any>(null);
  return (
    <Loadable q={q}>{(d: any) => !d.positions.length ? <Card><Empty icon={<ChartPie size={32} />} title="Sua carteira está vazia">Escolha um produto no catálogo e faça sua primeira aplicação.</Empty></Card> : (
      <div className="space-y-4">
        <Notice kind="sandbox">{d.notice}</Notice>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><Stat label="Aplicado" value={brl(d.invested)} /><Stat label="Valor atual" value={brl(d.current)} /><Stat label="Resultado" value={<span className={d.profit >= 0 ? 'text-tree-700' : 'text-red-700'}>{d.profit >= 0 ? '+' : ''}{brl(d.profit)}</span>} sub={d.invested ? pct((d.profit / d.invested) * 100) : undefined} /></div>
        {d.allocation.length > 0 && <Card title="Alocação por classe"><Donut data={d.allocation.map((a: any) => ({ label: INV_TYPE[a.type] || a.type, value: a.value }))} center={<><span className="text-[10px] uppercase tracking-wide text-ink/50">Total</span><span className="tabular text-sm font-semibold">{brl(d.current)}</span></>} /></Card>}
        <Card title="Posições" pad={false}><div className="px-2 pb-3"><Table rows={d.positions} cols={[
          { h: 'Produto', r: (p) => <><b className="font-medium">{p.product.name}</b><br /><span className="text-xs text-ink/55">{INV_TYPE[p.product.type]} · {p.product.rateLabel}{p.quantity ? ` · ${p.quantity} un.` : ''}</span></> }, { h: 'Aplicado em', r: (p) => fmtDate(p.createdAt) }, { h: 'Aplicado', right: true, r: (p) => brl(p.amount) }, { h: 'Atual / resgatado', right: true, r: (p) => brl(p.currentValue) }, { h: 'Status', r: (p) => <StatusBadge s={p.status} /> },
          { h: '', right: true, r: (p) => p.status === 'ACTIVE' ? <Btn size="sm" variant="outline" loading={busy === p.id} onClick={async () => { if (await dlg.confirm(`Resgatar ${p.product.name}? O valor líquido de IR será creditado na conta.`)) run(async () => { setRes(await post(`/investments/positions/${p.id}/redeem`)); q.reload(); reload(); }, { key: p.id }); }}>Resgatar</Btn> : null },
        ]} /></div></Card>
        <Modal open={!!res} onClose={() => setRes(null)} title="Resgate realizado" footer={<Btn onClick={() => setRes(null)}>Fechar</Btn>}>{res && <><Row k="Valor bruto">{brl(res.gross)}</Row><Row k={`Imposto de renda (${pct(res.taxPct, 1)})`}>− {brl(res.tax)}</Row><Row k="Creditado na conta"><b className="text-tree-700">{brl(res.net)}</b></Row><Row k="Natureza"><ModeBadge mode={res.mode} /></Row></>}</Modal>
      </div>
    )}</Loadable>
  );
}

function Suitability() {
  const { reload } = useAuth(); const q = useLoad(() => get('/investments/suitability')); const { run, loading } = useAction();
  const [ans, setAns] = useState<Record<string, number>>({}); const [err, setErr] = useState('');
  return (
    <Loadable q={q}>{(d: any) => (
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <Card title="Questionário de perfil (suitability)">
          <div className="space-y-5">{d.questions.map((qu: any, i: number) => (
            <fieldset key={qu.id}><legend className="mb-2 text-sm font-medium">{i + 1}. {qu.q}</legend><div className="grid gap-2 sm:grid-cols-2">{qu.o.map((o: string, j: number) => <label key={o} className={cx('flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm ring-1 transition', ans[qu.id] === j ? 'bg-tree-800 text-white ring-tree-800' : 'bg-white ring-black/10 hover:bg-tree-50')}><input type="radio" name={qu.id} className="sr-only" checked={ans[qu.id] === j} onChange={() => setAns({ ...ans, [qu.id]: j })} />{o}</label>)}</div></fieldset>))}
            {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
            <Btn size="lg" loading={loading} onClick={() => { if (d.questions.some((x: any) => ans[x.id] === undefined)) { setErr('Responda todas as perguntas.'); return; } setErr(''); run(async () => { await post('/investments/suitability', { answers: d.questions.map((x: any) => ans[x.id]) }); await reload(); q.reload(); }, { ok: 'Perfil de investidor atualizado.' }); }}>Definir meu perfil</Btn>
          </div>
        </Card>
        <Card title="Seu perfil atual"><div className="flex flex-col items-center gap-2 py-4 text-center"><Compass size={38} className="text-gold-600" /><p className="font-display text-2xl font-semibold tracking-wide text-tree-800">{d.profile || 'Não definido'}</p><p className="text-[13px] text-ink/60">{d.profile ? `Produtos com risco até “${RISK[d.maxRisk]}” são adequados. Acima disso, exigimos ciência de risco.` : 'Responda o questionário para liberar as aplicações.'}</p></div></Card>
      </div>
    )}</Loadable>
  );
}
