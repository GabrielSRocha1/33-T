import React, { useEffect, useState } from 'react';
import { Calculator, CarFront, ChevronRight, FileSignature, Landmark } from 'lucide-react';
import { del, get, post } from '../api/client';
import { brl, fmtDate, fmtDateTime, pct } from '../lib';
import { Badge, Btn, Card, cx, Empty, Field, Input, Loadable, Modal, ModeBadge, MoneyInput, Notice, PageHead, Row, StatusBadge, Table, Tabs, TextArea, useAction, useLoad } from '../ui';
import { Account, AccountPicker, NeedAccount } from './Accounts';
import { VehicleLoanFlow } from './VehicleLoan';

const AUD: Record<string, string> = { PF: 'Pessoa Física', PJ: 'Pessoa Jurídica', BOTH: 'PF e PJ' };

export function CreditPage() {
  const [tab, setTab] = useState<'sim' | 'prop' | 'cont'>('sim');
  const [vehicle, setVehicle] = useState(false);
  return (<>
    <PageHead title="Crédito" sub="Empréstimos, consignado, capital de giro, antecipação e financiamentos." />
    <NeedAccount>{(accs, reload) => vehicle ? (
      <VehicleLoanFlow accounts={accs} onExit={() => setVehicle(false)} onSent={() => { setVehicle(false); setTab('prop'); }} />
    ) : (<>
      <button onClick={() => setVehicle(true)} className="hero-bg mb-4 flex w-full items-center gap-4 rounded-2xl p-4 text-left text-white shadow-card transition hover:brightness-110">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 text-gold-300"><CarFront size={24} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">Empréstimo com Garantia de Veículo</span>
          <span className="block text-[12.5px] text-white/70">Use seu carro como garantia e pague menos juros, em até 60×.</span>
        </span>
        <ChevronRight size={20} className="shrink-0 text-gold-300" />
      </button>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'sim', label: 'Simular e solicitar' }, { id: 'prop', label: 'Propostas' }, { id: 'cont', label: 'Contratos' }]} />
      {tab === 'sim' && <Simulator accounts={accs} onSent={() => setTab('prop')} />}
      {tab === 'prop' && <Proposals reload={reload} onContract={() => setTab('cont')} />}
      {tab === 'cont' && <Contracts />}
    </>)}</NeedAccount>
  </>);
}

function Simulator({ accounts, onSent }: { accounts: Account[]; onSent: () => void }) {
  const q = useLoad<any[]>(() => get('/credit/products')); const { run, busy } = useAction();
  const [p, setP] = useState<any>(null); const [amount, setAmount] = useState(0); const [term, setTerm] = useState(12); const [sim, setSim] = useState<any>(null); const [err, setErr] = useState('');
  const [acc, setAcc] = useState(accounts[0].id); const [purpose, setPurpose] = useState(''); const [collateral, setCollateral] = useState(''); const [income, setIncome] = useState(0); const [apply, setApply] = useState(false);
  useEffect(() => { if (q.data && !p) pick(q.data[0]); /* eslint-disable-next-line */ }, [q.data]);
  const pick = (x: any) => { setP(x); setAmount(Math.max(x.minAmount, Math.min(x.maxAmount, 1000000))); setTerm(Math.min(x.maxTerm, Math.max(x.minTerm, 12))); setSim(null); setErr(''); };
  const simulate = () => { if (amount < p.minAmount || amount > p.maxAmount) { setErr(`Valor entre ${brl(p.minAmount)} e ${brl(p.maxAmount)}.`); return; } if (term < p.minTerm || term > p.maxTerm) { setErr(`Prazo entre ${p.minTerm} e ${p.maxTerm} meses.`); return; } setErr(''); run(async () => setSim(await post('/credit/simulate', { productId: p.id, amount, term })), { key: 'sim' }); };
  const eligible = accounts.filter((a) => p?.audience === 'BOTH' || a.type === p?.audience);
  const send = () => { if (p.requiresCollateral && collateral.trim().length < 5) { setErr('Descreva a garantia oferecida.'); return; } setErr(''); run(async () => { await post('/credit/proposals', { productId: p.id, accountId: acc, amount, term, purpose: purpose || undefined, collateral: collateral || undefined, monthlyIncome: income || undefined }); setApply(false); onSent(); }, { key: 'send', ok: 'Proposta enviada para análise.' }); };
  return (
    <Loadable q={q}>{(products) => (
      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        <div className="space-y-2">{products.map((x) => (
          <button key={x.id} onClick={() => pick(x)} className={cx('w-full rounded-2xl p-3.5 text-left ring-1 transition', p?.id === x.id ? 'bg-tree-800 text-white ring-tree-800' : 'bg-white ring-black/8 hover:ring-gold-400')}>
            <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">{x.name}</span><span className={cx('tabular text-[13px] font-semibold', p?.id === x.id ? 'text-gold-300' : 'text-tree-700')}>{pct(x.monthlyRate)} a.m.</span></div>
            <p className={cx('mt-1 text-[12px]', p?.id === x.id ? 'text-white/70' : 'text-ink/55')}>{AUD[x.audience]} · até {brl(x.maxAmount)} · {x.maxTerm} meses{x.requiresCollateral ? ' · com garantia' : ''}</p>
          </button>))}</div>
        {p && <Card title={<span className="flex items-center gap-2"><Calculator size={17} className="text-gold-600" />{p.name}</span>}>
          <p className="mb-4 text-sm text-ink/65">{p.description}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Valor desejado" hint={`${brl(p.minAmount)} a ${brl(p.maxAmount)}`}><MoneyInput value={amount} onChange={(v) => { setAmount(v); setSim(null); }} /></Field>
            <Field label={`Prazo: ${term} meses`} hint={`${p.minTerm} a ${p.maxTerm} meses`}><input type="range" min={p.minTerm} max={p.maxTerm} value={term} onChange={(e) => { setTerm(Number(e.target.value)); setSim(null); }} className="mt-3 w-full accent-tree-800" aria-label="Prazo em meses" /></Field>
          </div>
          {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
          <Btn className="mt-4" loading={busy === 'sim'} onClick={simulate}>Simular</Btn>
          {sim && (<div className="mt-5 anim-in">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Parcela', brl(sim.installment)], ['Total a pagar', brl(sim.total)], ['CET', `${pct(sim.cetAnnual)} a.a.`], ['IOF (estimado)', brl(sim.iof)]].map(([k, v]) => <div key={k} className="rounded-xl bg-tree-50 p-3 ring-1 ring-tree-100"><p className="text-[11px] uppercase tracking-wide text-ink/50">{k}</p><p className="tabular mt-0.5 text-[15px] font-semibold">{v}</p></div>)}</div>
            <details className="mt-3 rounded-xl ring-1 ring-black/8"><summary className="px-3.5 py-2.5 text-[13px] font-medium text-tree-800">Ver cronograma de parcelas (Tabela Price)</summary><div className="scroll-thin max-h-64 overflow-auto px-1 pb-2"><Table rows={sim.schedule} cols={[{ h: 'Nº', r: (s) => s.n }, { h: 'Parcela', right: true, r: (s) => brl(s.installment) }, { h: 'Juros', right: true, r: (s) => brl(s.interest) }, { h: 'Amortização', right: true, r: (s) => brl(s.principal) }, { h: 'Saldo devedor', right: true, r: (s) => brl(s.balance) }]} /></div></details>
            <div className="mt-3"><Notice kind="sandbox">{sim.notice}</Notice></div>
            {eligible.length ? <Btn className="mt-4" size="lg" variant="gold" icon={<FileSignature size={17} />} onClick={() => { setAcc(eligible[0].id); setApply(true); }}>Solicitar este crédito</Btn> : <div className="mt-4"><Notice kind="warn">Este produto exige uma conta {AUD[p.audience]}. Abra a conta correspondente em “Contas”.</Notice></div>}
          </div>)}
        </Card>}
        <Modal open={apply} onClose={() => setApply(false)} title="Enviar proposta de crédito" footer={<><Btn variant="ghost" onClick={() => setApply(false)}>Cancelar</Btn><Btn loading={busy === 'send'} onClick={send}>Enviar para análise</Btn></>}>
          {p && sim && <div className="space-y-3.5"><div className="rounded-xl bg-tree-50 p-3"><Row k="Produto">{p.name}</Row><Row k="Valor">{brl(amount)}</Row><Row k="Parcelas">{term}x de {brl(sim.installment)}</Row></div>
            <AccountPicker accounts={eligible} value={acc} onChange={setAcc} label="Conta para recebimento" />
            <Field label="Finalidade (opcional)"><Input value={purpose} maxLength={200} onChange={(e) => setPurpose(e.target.value)} /></Field>
            <Field label="Renda / faturamento mensal (opcional)"><MoneyInput value={income} onChange={setIncome} /></Field>
            {p.requiresCollateral && <Field label="Garantia oferecida" error={err}><TextArea value={collateral} onChange={(e) => setCollateral(e.target.value)} placeholder="Ex.: imóvel residencial quitado em São Paulo/SP, avaliado em R$ 600 mil" /></Field>}
          </div>}
        </Modal>
      </div>
    )}</Loadable>
  );
}

function Proposals({ reload, onContract }: { reload: () => void; onContract: () => void }) {
  const q = useLoad<any[]>(() => get('/credit/proposals')); const { run, busy } = useAction(); const [sign, setSign] = useState<any>(null); const [terms, setTerms] = useState(false);
  return (<>
    <Loadable q={q}>{(rows) => !rows.length ? <Card><Empty icon={<Landmark size={32} />} title="Nenhuma proposta ainda">Simule um crédito e envie sua primeira proposta.</Empty></Card> : (
      <div className="space-y-3">{rows.map((p) => (
        <Card key={p.id}>
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{p.product.name}</h3><p className="text-xs text-ink/55">Enviada em {fmtDateTime(p.createdAt)}</p></div><div className="flex items-center gap-2"><ModeBadge mode={p.mode} /><StatusBadge s={p.status} /></div></div>
          <div className="mt-3 grid grid-cols-2 gap-x-6 sm:grid-cols-4"><Row k="Valor">{brl(p.amount)}</Row><Row k="Parcelas">{p.term}x {brl(p.installment)}</Row><Row k="Taxa">{pct(p.monthlyRate)} a.m.</Row><Row k="CET">{pct(p.cetAnnual)} a.a.</Row></div>
          {p.decisionNote && <p className="mt-2 text-[13px] text-ink/65"><b>Parecer:</b> {p.decisionNote}</p>}
          {p.status === 'IN_ANALYSIS' && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-sky-50 p-3 ring-1 ring-sky-200"><span className="mr-auto text-[12.5px] text-sky-900">A decisão é do painel administrativo. Para testar agora (sandbox):</span><Btn size="sm" loading={busy === 'a' + p.id} onClick={() => run(async () => { await post(`/credit/proposals/${p.id}/sandbox-decision`, { approve: true }); q.reload(); }, { key: 'a' + p.id, ok: 'Proposta aprovada (simulação).' })}>Simular aprovação</Btn><Btn size="sm" variant="outline" loading={busy === 'r' + p.id} onClick={() => run(async () => { await post(`/credit/proposals/${p.id}/sandbox-decision`, { approve: false }); q.reload(); }, { key: 'r' + p.id, ok: 'Proposta reprovada (simulação).' })}>Simular reprovação</Btn><Btn size="sm" variant="ghost" loading={busy === 'c' + p.id} onClick={() => run(async () => { await del(`/credit/proposals/${p.id}`); q.reload(); }, { key: 'c' + p.id, ok: 'Proposta cancelada.' })}>Cancelar proposta</Btn></div>}
          {p.status === 'APPROVED' && <div className="mt-3"><Btn variant="gold" icon={<FileSignature size={16} />} onClick={() => { setSign(p); setTerms(false); }}>Revisar e assinar contrato</Btn></div>}
        </Card>))}</div>
    )}</Loadable>
    <Modal open={!!sign} onClose={() => setSign(null)} wide title="Contrato de crédito" footer={<><Btn variant="ghost" onClick={() => setSign(null)}>Fechar</Btn><Btn variant="gold" disabled={!terms} loading={busy === 'sign'} onClick={() => run(async () => { await post(`/credit/proposals/${sign.id}/accept`, { acceptTerms: true }); setSign(null); q.reload(); reload(); onContract(); }, { key: 'sign', ok: 'Contrato assinado. Valor creditado na conta (sandbox).' })}>Assinar e receber</Btn></>}>
      {sign && <div className="space-y-3 text-sm">
        <div className="rounded-xl bg-tree-50 p-3.5"><Row k="Produto">{sign.product.name}</Row><Row k="Valor liberado">{brl(sign.amount)}</Row><Row k="Parcelas">{sign.term}x de {brl(sign.installment)}</Row><Row k="Taxa de juros">{pct(sign.monthlyRate)} a.m.</Row><Row k="Custo Efetivo Total">{pct(sign.cetAnnual)} a.a.</Row><Row k="Total a pagar">{brl(sign.totalAmount)}</Row></div>
        <div className="scroll-thin max-h-44 space-y-2 overflow-y-auto rounded-xl p-3.5 text-[12.5px] leading-relaxed text-ink/70 ring-1 ring-black/8"><p><b>Cédula de Crédito Bancário — minuta demonstrativa.</b></p><p>1. O emitente declara ter recebido as informações sobre taxa de juros, CET, IOF, valor e quantidade de parcelas antes da contratação.</p><p>2. As parcelas vencem mensalmente a partir de 30 dias da assinatura e serão debitadas da conta indicada.</p><p>3. O atraso sujeita o emitente a juros de mora de 1% a.m., multa de 2% e atualização do saldo devedor.</p><p>4. É assegurada a liquidação antecipada, total ou parcial, com redução proporcional dos juros.</p><p>5. A assinatura eletrônica é registrada com data, hora e endereço IP em trilha de auditoria.</p></div>
        <Notice kind="sandbox">Formalização em sandbox: o contrato não possui validade jurídica e o valor creditado é fictício.</Notice>
        <label className="flex items-start gap-2.5"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5 h-4 w-4 accent-tree-800" /><span>Li e aceito os termos do contrato e as condições acima.</span></label>
      </div>}
    </Modal>
  </>);
}

function Contracts() {
  const q = useLoad<any[]>(() => get('/credit/contracts')); const [open, setOpen] = useState<any>(null);
  return (<>
    <Card title="Contratos" pad={false}><div className="px-2 pb-3"><Loadable q={q}>{(rows) => <Table empty="Nenhum contrato ativo." rows={rows} onRow={setOpen} cols={[{ h: 'Contrato', r: (c) => <b className="font-medium">{c.number}</b> }, { h: 'Assinado em', r: (c) => fmtDate(c.signedAt) }, { h: 'Valor', right: true, r: (c) => brl(c.amount) }, { h: 'Parcelas', r: (c) => `${c.term}x ${brl(c.installment)}` }, { h: 'Saldo devedor', right: true, r: (c) => brl(c.outstanding) }, { h: 'Status', r: (c) => <StatusBadge s={c.status} /> }]} />}</Loadable></div></Card>
    <Modal open={!!open} onClose={() => setOpen(null)} wide title={`Contrato ${open?.number || ''}`} footer={<Btn onClick={() => setOpen(null)}>Fechar</Btn>}>{open && <Table rows={open.schedule} cols={[{ h: 'Nº', r: (s) => s.n }, { h: 'Vencimento', r: (s) => fmtDate(s.dueDate) }, { h: 'Parcela', right: true, r: (s) => brl(s.installment) }, { h: 'Saldo após', right: true, r: (s) => brl(s.balance) }, { h: 'Situação', r: (s) => <Badge color={s.status === 'PAID' ? 'green' : 'gold'}>{s.status === 'PAID' ? 'Paga' : 'A vencer'}</Badge> }]} />}</Modal>
  </>);
}
