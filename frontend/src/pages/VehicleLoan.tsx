import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, BadgeCheck, Car, CarFront, ChevronRight, FileText, HelpCircle, Megaphone, ScanSearch, Users } from 'lucide-react';
import { get, post } from '../api/client';
import { brl, pct } from '../lib';
import { Btn, Card, cx, Field, Loadable, Modal, MoneyInput, Notice, Row, useAction, useLoad } from '../ui';
import { Account, AccountPicker } from './Accounts';

// Fluxo "Empréstimo com Garantia de Veículo" (inspirado em apps de mercado).
// A avaliação do veículo é simulada no cliente (sandbox); a proposta final usa a API real de crédito.

type Step = 'intro' | 'owner' | 'plate' | 'rejected' | 'accepted';

const OWNERS = [
  { id: 'me', label: 'No meu nome', icon: BadgeCheck },
  { id: 'family', label: 'No nome de um familiar', icon: Users },
  { id: 'known', label: 'No nome de outra pessoa conhecida', icon: Users },
] as const;

const FAQ = [
  { icon: HelpCircle, q: 'Quais veículos são aceitos como garantia?', a: 'Carros de passeio com até 15 anos de uso, quitados ou com poucas parcelas restantes, em nome do solicitante ou de pessoa próxima. Motos e caminhões não são aceitos.' },
  { icon: ScanSearch, q: 'Como é feita a vistoria do carro?', a: 'Após a aprovação da proposta, agendamos uma vistoria em um ponto credenciado (ou vistoria digital guiada pelo app) para confirmar o estado do veículo e validar a documentação.' },
  { icon: FileText, q: 'Quais documentos preciso enviar?', a: 'CRLV digital, documento com foto do proprietário e comprovante de residência. Se o carro estiver no nome de outra pessoa, ela também assina o contrato como garantidora.' },
];

// Placa nos formatos antigo (ABC1234) e Mercosul (ABC1D23).
const maskPlate = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
const validPlate = (v: string) => /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(v);

// Avaliação determinística em sandbox: a placa define o veículo "encontrado" e se ele é aceito.
const MODELS = ['Fiat Argo 1.3', 'VW Polo TSI', 'Chevrolet Onix LT', 'Hyundai HB20 Vision', 'Toyota Corolla XEi', 'Jeep Renegade Sport', 'Honda Civic EXL', 'Renault Duster Zen'];
function appraise(plate: string) {
  const h = [...plate].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) >>> 0;
  const accepted = h % 4 !== 0; // ~25% das placas caem na tela de recusa
  const value = 4_500_000 + (h % 14) * 1_050_000; // R$ 45 mil a ~R$ 182 mil (centavos)
  return { accepted, model: MODELS[h % MODELS.length], year: 2016 + (h % 9), value, maxLoan: Math.floor(value * 0.9) };
}

export function VehicleLoanFlow({ accounts, onExit, onSent }: { accounts: Account[]; onExit: () => void; onSent: () => void }) {
  const [step, setStep] = useState<Step>('intro');
  const [owner, setOwner] = useState<(typeof OWNERS)[number] | null>(null);
  const [plate, setPlate] = useState('');
  const [plateErr, setPlateErr] = useState('');
  const [faq, setFaq] = useState<(typeof FAQ)[number] | null>(null);
  const car = useMemo(() => (validPlate(plate) ? appraise(plate) : null), [plate]);

  const back = () => setStep(step === 'owner' ? 'intro' : step === 'plate' ? 'owner' : 'intro');
  const checkPlate = () => {
    if (!validPlate(plate)) { setPlateErr('Informe uma placa válida, como ABC1234 ou ABC1D23.'); return; }
    setPlateErr(''); setStep(appraise(plate).accepted ? 'accepted' : 'rejected');
  };

  return (
    <div className="mx-auto max-w-xl">
      {step !== 'intro' && step !== 'rejected' && (
        <button onClick={back} className="mb-3 flex items-center gap-1.5 text-sm font-medium text-tree-800 hover:text-tree-600"><ArrowLeft size={16} />Voltar</button>
      )}

      {step === 'intro' && (
        <Card pad={false} className="overflow-hidden">
          <div className="hero-bg px-6 pb-8 pt-6 text-white">
            <button onClick={onExit} className="mb-4 flex items-center gap-1.5 text-sm text-white/80 hover:text-white"><ArrowLeft size={16} />Crédito</button>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="font-display text-[26px] font-semibold leading-tight">Empréstimo com Garantia de Veículo</h1>
                <p className="mt-2 max-w-xs text-sm text-white/75">Peça um empréstimo e use seu carro como garantia.</p>
              </div>
              <span className="mt-1 rounded-2xl bg-white/10 p-3 text-gold-300"><CarFront size={40} /></span>
            </div>
          </div>
          <div className="space-y-4 p-6">
            {[
              [Car, <>Peça um empréstimo de até <b>90% do valor</b> do seu carro.</>],
              [BadgeCheck, <>Receba o valor aqui na 33T Invest e pague em <b>até 60×</b>.</>],
              [CarFront, <>Continue usando <b>seu carro no dia a dia</b>.</>],
            ].map(([I, text]: any, i) => (
              <div key={i} className="flex items-center gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-tree-50 text-tree-700 ring-1 ring-tree-100"><I size={20} /></span>
                <p className="text-sm text-ink/80">{text}</p>
              </div>
            ))}
            <div className="scroll-thin -mx-1 flex gap-2.5 overflow-x-auto px-1 pt-1">
              {FAQ.map((f) => (
                <button key={f.q} onClick={() => setFaq(f)} className="w-40 shrink-0 rounded-2xl p-3.5 text-left ring-1 ring-black/8 transition hover:ring-gold-400">
                  <f.icon size={20} className="text-tree-700" />
                  <p className="mt-2 text-[13px] font-medium leading-snug text-ink/85">{f.q}</p>
                </button>
              ))}
            </div>
            <p className="text-[12.5px] leading-relaxed text-ink/55">Ao tocar em <b>pedir empréstimo</b>, aceito receber comunicações da 33T Invest e dos parceiros de crédito com detalhes da minha proposta.</p>
            <Btn full size="lg" onClick={() => setStep('owner')}>Pedir empréstimo</Btn>
          </div>
        </Card>
      )}

      {step === 'owner' && (
        <Card>
          <h1 className="text-xl font-semibold tracking-tight text-ink">O carro pra garantia está no nome de quem?</h1>
          <p className="mt-1 text-sm text-ink/60">As informações serão validadas na etapa de vistoria.</p>
          <div className="mt-3 inline-flex items-center gap-2 rounded-lg bg-gold-200/50 px-3 py-2 text-[13px] text-gold-700 ring-1 ring-gold-300"><AlertTriangle size={15} className="shrink-0" />Não aceitamos motos ou caminhões, ok?</div>
          <div className="mt-2 divide-y divide-black/6">
            {OWNERS.map((o) => (
              <button key={o.id} onClick={() => { setOwner(o); setStep('plate'); }} className="flex w-full items-center justify-between gap-3 py-4 text-left text-[15px] text-ink transition hover:text-tree-700">
                {o.label}<ChevronRight size={18} className="text-tree-700" />
              </button>
            ))}
          </div>
        </Card>
      )}

      {step === 'plate' && (
        <Card>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Qual a placa do carro?</h1>
          <div className="mt-3 inline-flex items-center gap-2 rounded-lg bg-gold-200/50 px-3 py-2 text-[13px] text-gold-700 ring-1 ring-gold-300"><AlertTriangle size={15} className="shrink-0" />Não aceitamos motos ou caminhões, ok?</div>
          <div className="mt-5">
            <Field label="Placa do carro" error={plateErr} hint={plateErr ? undefined : 'Exemplo: ABC1234'}>
              <input
                value={plate} autoFocus
                onChange={(e) => { setPlate(maskPlate(e.target.value)); setPlateErr(''); }}
                onKeyDown={(e) => e.key === 'Enter' && checkPlate()}
                className={cx('h-12 w-full border-b-2 bg-black/4 px-3.5 pt-1 font-mono text-lg uppercase tracking-[0.2em] text-ink outline-none transition placeholder:font-sans placeholder:text-base placeholder:normal-case placeholder:tracking-normal placeholder:text-ink/35', plateErr ? 'border-red-500' : 'border-ink/30 focus:border-tree-700')}
                placeholder="Placa do carro" aria-label="Placa do carro" />
            </Field>
            <div className="mt-4"><Notice kind="sandbox">Consulta simulada em sandbox: a placa informada define o veículo e o resultado da avaliação — nenhuma base externa é acessada.</Notice></div>
            <Btn full size="lg" className="mt-5" onClick={checkPlate}>Continuar</Btn>
          </div>
        </Card>
      )}

      {step === 'rejected' && (
        <Card className="text-center">
          <div className="mx-auto mt-4 flex h-24 w-24 items-center justify-center rounded-full bg-gold-200/60 text-tree-800"><Megaphone size={44} /></div>
          <h1 className="mx-auto mt-6 max-w-sm text-[22px] font-semibold leading-snug tracking-tight text-ink">Esse carro não pode ser aceito como garantia</h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-ink/60">Faça uma nova simulação usando outro carro ou busque por mais ofertas de empréstimo aqui na 33T Invest.</p>
          <div className="mx-auto mt-8 max-w-sm space-y-2.5 pb-2">
            <Btn full size="lg" onClick={() => { setPlate(''); setStep('plate'); }}>Fazer outra simulação</Btn>
            <Btn full size="lg" variant="ghost" className="bg-tree-50" onClick={onExit}>Ir pra outras ofertas</Btn>
          </div>
        </Card>
      )}

      {step === 'accepted' && car && <AcceptedStep car={car} plate={plate} owner={owner?.label || 'No meu nome'} accounts={accounts} onSent={onSent} />}

      <Modal open={!!faq} onClose={() => setFaq(null)} title={faq?.q || ''}>
        <p className="text-sm leading-relaxed text-ink/75">{faq?.a}</p>
      </Modal>
    </div>
  );
}

function AcceptedStep({ car, plate, owner, accounts, onSent }: { car: ReturnType<typeof appraise>; plate: string; owner: string; accounts: Account[]; onSent: () => void }) {
  const q = useLoad<any[]>(() => get('/credit/products'));
  const { run, busy } = useAction();
  const [amount, setAmount] = useState(Math.min(car.maxLoan, 3_000_000));
  const [term, setTerm] = useState(36);
  const [sim, setSim] = useState<any>(null);
  const [err, setErr] = useState('');
  const [acc, setAcc] = useState(accounts[0]?.id || '');

  return (
    <Loadable q={q}>{(products) => {
      const p = products.find((x) => x.type === 'GARANTIA') || products.find((x) => x.requiresCollateral);
      if (!p) return <Notice kind="warn">Nenhum produto de crédito com garantia está disponível no momento.</Notice>;
      const minA = p.minAmount, maxA = Math.min(car.maxLoan, p.maxAmount), maxT = Math.min(60, p.maxTerm);
      const simulate = () => {
        if (amount < minA || amount > maxA) { setErr(`Valor entre ${brl(minA)} e ${brl(maxA)}.`); return; }
        setErr('');
        run(async () => setSim(await post('/credit/simulate', { productId: p.id, amount, term })), { key: 'sim' });
      };
      const send = () => run(async () => {
        await post('/credit/proposals', { productId: p.id, accountId: acc, amount, term, purpose: 'Empréstimo com garantia de veículo', collateral: `Veículo ${car.model} ${car.year}, placa ${plate} (${owner.toLowerCase()}) — alienação fiduciária` });
        onSent();
      }, { key: 'send', ok: 'Proposta enviada para análise. Acompanhe em Propostas.' });
      return (
        <div className="space-y-4">
          <Card>
            <div className="flex items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-tree-50 text-tree-700 ring-1 ring-tree-100"><BadgeCheck size={24} /></span>
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-ink">Boa notícia: seu carro pode ser usado como garantia!</h1>
                <p className="mt-0.5 text-sm text-ink/60">Encontramos o veículo da placa <b className="font-mono">{plate}</b>.</p>
              </div>
            </div>
            <div className="mt-4 rounded-xl bg-tree-50 p-3.5">
              <Row k="Veículo">{car.model} · {car.year}</Row>
              <Row k="Valor avaliado (tabela de referência)">{brl(car.value)}</Row>
              <Row k="Crédito disponível (até 90%)">{brl(car.maxLoan)}</Row>
            </div>
          </Card>
          <Card title="Simule seu empréstimo">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Valor desejado" hint={`${brl(minA)} a ${brl(maxA)}`}><MoneyInput value={amount} onChange={(v) => { setAmount(v); setSim(null); }} /></Field>
              <Field label={`Prazo: ${term} meses`} hint={`${p.minTerm} a ${maxT} meses`}><input type="range" min={p.minTerm} max={maxT} value={term} onChange={(e) => { setTerm(Number(e.target.value)); setSim(null); }} className="mt-3 w-full accent-tree-800" aria-label="Prazo em meses" /></Field>
            </div>
            {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
            {!sim && <Btn className="mt-4" loading={busy === 'sim'} onClick={simulate}>Simular</Btn>}
            {sim && (
              <div className="anim-in mt-5 space-y-3.5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[['Parcela', brl(sim.installment)], ['Total a pagar', brl(sim.total)], ['Taxa', `${pct(p.monthlyRate)} a.m.`], ['CET', `${pct(sim.cetAnnual)} a.a.`]].map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-tree-50 p-3 ring-1 ring-tree-100"><p className="text-[11px] uppercase tracking-wide text-ink/50">{k}</p><p className="tabular mt-0.5 text-[15px] font-semibold">{v}</p></div>
                  ))}
                </div>
                <AccountPicker accounts={accounts} value={acc} onChange={setAcc} label="Conta para recebimento" />
                <Notice kind="sandbox">{sim.notice} A contratação exige vistoria do veículo e registro da garantia.</Notice>
                <Btn full size="lg" variant="gold" loading={busy === 'send'} onClick={send}>Continuar com este valor</Btn>
              </div>
            )}
          </Card>
        </div>
      );
    }}</Loadable>
  );
}
