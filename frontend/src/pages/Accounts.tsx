import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Building2, Copy, KeyRound, Plus, Printer, Trash2, UserRound, Wallet } from 'lucide-react';
import { del, get, post } from '../api/client';
import { useAuth } from '../auth';
import { brl, copyText, EMBED, exportCsv, fmtDate, fmtDateTime, TX_LABEL } from '../lib';
import { Brand, Btn, Card, cx, Empty, Field, Input, Loadable, maskCnpj, Modal, ModeBadge, MoneyInput, Notice, PageHead, Row, Select, StatusBadge, useAction, useLoad, useToast } from '../ui';
import { detectPixKey, formatCNPJ, isValidCNPJ } from '@shared/validators';

export type Account = { id: string; type: 'PF' | 'PJ'; branch: string; number: string; balance: number; holderName: string; status: string; company: any; pixKeys: any[] };
export const useAccounts = () => useLoad<Account[]>(() => get('/accounts'));
export const accLabel = (a: Account) => `${a.type === 'PJ' ? 'PJ' : 'PF'} · ${a.number} · ${brl(a.balance)}`;

// Seletor de conta de origem, com seleção automática da primeira conta.
export function AccountPicker({ accounts, value, onChange, only, label = 'Conta' }: { accounts: Account[]; value: string; onChange: (id: string) => void; only?: 'PF' | 'PJ'; label?: string }) {
  const list = only ? accounts.filter((a) => a.type === only) : accounts;
  useEffect(() => { if (list.length && !list.some((a) => a.id === value)) onChange(list[0].id); }, [list, value, onChange]);
  return <Field label={label}><Select value={value} onChange={(e) => onChange(e.target.value)}>{list.map((a) => <option key={a.id} value={a.id}>{accLabel(a)}</option>)}</Select></Field>;
}

// Bloqueia telas transacionais até o KYC ser aprovado e existir conta aberta.
export function NeedAccount({ children, pj }: { children: (accounts: Account[], reload: () => void) => React.ReactNode; pj?: boolean }) {
  const { user } = useAuth(); const q = useAccounts();
  if (user?.kycStatus !== 'APPROVED') return <Card><Empty icon={<UserRound size={34} />} title="Conclua a verificação de identidade">Para usar este serviço, finalize o KYC. Leva poucos minutos.<div className="mt-4"><Link to="/kyc"><Btn>Ir para a verificação</Btn></Link></div></Empty></Card>;
  return <Loadable q={q}>{(accs) => !accs.length || (pj && !accs.some((a) => a.type === 'PJ'))
    ? <Card><Empty icon={<Wallet size={34} />} title={pj ? 'Este serviço exige uma conta Pessoa Jurídica' : 'Abra sua conta para começar'}>{pj ? 'Abra uma conta PJ informando os dados da empresa.' : 'Seu cadastro foi aprovado. Abra sua conta 33T Invest gratuitamente.'}<div className="mt-4"><Link to="/contas"><Btn>Abrir conta</Btn></Link></div></Empty></Card>
    : <>{children(accs, q.reload)}</>}</Loadable>;
}

export function ReceiptModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useLoad(() => (id ? get(`/transactions/${id}`) : Promise.resolve(null)), [id]);
  const toast = useToast(); const t: any = q.data;
  const cp = t?.counterparty || {};
  return (
    <Modal open={!!id} onClose={onClose} title="Comprovante" footer={t && <><Btn variant="outline" icon={<Copy size={15} />} onClick={async () => toast((await copyText(`33T Invest — Comprovante\n${TX_LABEL[t.type] || t.type}: ${brl(t.amount)}\nData: ${fmtDateTime(t.executedAt)}\nAutenticação: ${t.authCode}`)) ? 'ok' : 'err', 'Comprovante copiado.')}>Copiar</Btn>{!EMBED && <Btn icon={<Printer size={15} />} onClick={() => window.print()}>Imprimir / PDF</Btn>}</>}>
      {!t ? <div className="py-8 text-center text-sm text-ink/55">{q.error || 'Carregando…'}</div> : (
        <div className="print-area rounded-2xl bg-white p-1">
          <div className="mb-4 flex items-center justify-between"><Brand size={30} light={false} /><ModeBadge mode={t.mode} /></div>
          <p className="text-[13px] text-ink/55">{TX_LABEL[t.type] || t.type} {t.direction === 'IN' ? 'recebido' : 'enviado'}</p>
          <p className="tabular mb-4 text-3xl font-semibold text-ink">{brl(t.amount)}</p>
          <Row k="Situação"><StatusBadge s={t.status} /></Row>
          <Row k="Data e hora">{fmtDateTime(t.executedAt || t.createdAt)}</Row>
          {t.description && <Row k="Descrição">{t.description}</Row>}
          <Row k={t.direction === 'IN' ? 'Destino' : 'Origem'}>{t.account.holderName}<br /><span className="text-xs font-normal text-ink/55">Ag. {t.account.branch} · Conta {t.account.number}</span></Row>
          {(cp.name || cp.key || cp.line) && <Row k={t.direction === 'IN' ? 'Origem' : 'Destino'}>{cp.name || '—'}{cp.key && <><br /><span className="text-xs font-normal text-ink/55">Chave: {cp.key}</span></>}{cp.bank && <><br /><span className="text-xs font-normal text-ink/55">Banco {cp.bank}{cp.number ? ` · Conta ${cp.number}` : ''}</span></>}{cp.line && <><br /><span className="break-all text-xs font-normal text-ink/55">{cp.line}</span></>}</Row>}
          <Row k="Autenticação"><span className="break-all text-xs">{t.authCode}</span></Row>
          <div className="mt-4"><Notice kind={t.mode === 'SANDBOX' ? 'sandbox' : 'info'}>{t.notice}</Notice></div>
        </div>
      )}
    </Modal>
  );
}

export function TxList({ items, onOpen }: { items: any[]; onOpen: (id: string) => void }) {
  if (!items.length) return <Empty title="Nenhuma movimentação no período." />;
  return (
    <ul className="divide-y divide-black/5">
      {items.map((t) => (
        <li key={t.id}>
          <button onClick={() => onOpen(t.id)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-tree-50/60">
            <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', t.direction === 'IN' ? 'bg-tree-100 text-tree-700' : 'bg-gold-200/70 text-gold-700')}>{t.direction === 'IN' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{t.description || TX_LABEL[t.type] || t.type}</span><span className="block truncate text-xs text-ink/55">{TX_LABEL[t.type] || t.type} · {fmtDateTime(t.executedAt)}{t.counterparty?.name ? ` · ${t.counterparty.name}` : ''}</span></span>
            <span className="text-right"><span className={cx('tabular block text-sm font-semibold', t.direction === 'IN' ? 'text-tree-700' : 'text-ink')}>{t.direction === 'IN' ? '+' : '−'} {brl(t.amount)}</span><span className="mt-0.5 block"><ModeBadge mode={t.mode} /></span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function StatementPage() {
  return <><PageHead title="Extrato" sub="Movimentações, filtros e comprovantes." /><NeedAccount>{(accs) => <Statement accounts={accs} />}</NeedAccount></>;
}
function Statement({ accounts }: { accounts: Account[] }) {
  const toast = useToast();
  const [acc, setAcc] = useState(accounts[0].id);
  const [f, setF] = useState({ from: '', to: '', direction: '', type: '' });
  const [open, setOpen] = useState<string | null>(null);
  const qs = Object.entries(f).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const q = useLoad(() => get(`/accounts/${acc}/statement${qs ? '?' + qs : ''}`), [acc, qs]);
  const doExport = () => {
    const rows = [['Data', 'Tipo', 'Descrição', 'Sentido', 'Valor (R$)', 'Modo', 'Autenticação'], ...(q.data?.items || []).map((t: any) => [fmtDateTime(t.executedAt), TX_LABEL[t.type] || t.type, t.description || '', t.direction === 'IN' ? 'Entrada' : 'Saída', (t.amount / 100).toFixed(2).replace('.', ','), t.mode, t.authCode])];
    exportCsv('extrato-tree.csv', rows, toast);
  };
  return (
    <div className="space-y-4">
      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <AccountPicker accounts={accounts} value={acc} onChange={setAcc} />
          <Field label="De"><Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
          <Field label="Até"><Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
          <Field label="Sentido"><Select value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })}><option value="">Todos</option><option value="IN">Entradas</option><option value="OUT">Saídas</option></Select></Field>
          <Field label="Tipo"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">Todos</option>{Object.entries(TX_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        </div>
      </Card>
      <Loadable q={q}>{(d: any) => (<>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="col-span-2 rounded-2xl bg-white p-4 shadow-card ring-1 ring-black/5 sm:col-span-1"><p className="text-[11px] uppercase tracking-wide text-ink/50">Saldo</p><p className="tabular mt-1 text-lg font-semibold">{brl(d.account.balance)}</p></div>
          <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-black/5"><p className="text-[11px] uppercase tracking-wide text-ink/50">Entradas</p><p className="tabular mt-1 text-lg font-semibold text-tree-700">{brl(d.totals.in)}</p></div>
          <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-black/5"><p className="text-[11px] uppercase tracking-wide text-ink/50">Saídas</p><p className="tabular mt-1 text-lg font-semibold">{brl(d.totals.out)}</p></div>
        </div>
        <Card title={`${d.items.length} movimentação(ões)`} action={<Btn size="sm" variant="outline" disabled={!d.items.length} onClick={doExport}>{EMBED ? 'Copiar CSV' : 'Exportar CSV'}</Btn>}><TxList items={d.items} onOpen={setOpen} /></Card>
      </>)}</Loadable>
      <ReceiptModal id={open} onClose={() => setOpen(null)} />
    </div>
  );
}

export function AccountsPage() {
  const { user } = useAuth(); const q = useAccounts(); const toast = useToast();
  const { run, busy } = useAction();
  const [pj, setPj] = useState(false); const [dep, setDep] = useState<Account | null>(null); const [amount, setAmount] = useState(100000);
  const approved = user?.kycStatus === 'APPROVED';
  const copy = async (a: Account) => toast((await copyText(`33T Invest (000) · Agência ${a.branch} · Conta ${a.number} · ${a.holderName}`)) ? 'ok' : 'err', 'Dados bancários copiados.');
  return (
    <>
      <PageHead title="Contas" sub="Conta Pessoa Física, Pessoa Jurídica, dados bancários e chaves Pix." />
      {!approved && <div className="mb-4"><Notice kind="warn">A abertura de contas é liberada após a aprovação do KYC. <Link to="/kyc" className="font-semibold underline">Concluir verificação</Link></Notice></div>}
      <Loadable q={q}>{(accs) => {
        const hasPf = accs.some((a) => a.type === 'PF');
        return (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              {accs.map((a) => (
                <div key={a.id} className="hero-bg relative overflow-hidden rounded-3xl p-5 text-white shadow-card">
                  <div className="flex items-start justify-between"><div><p className="flex items-center gap-2 text-[12px] uppercase tracking-[0.18em] text-gold-300">{a.type === 'PJ' ? <Building2 size={14} /> : <UserRound size={14} />}Conta {a.type === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física'}</p><p className="mt-1 text-sm text-white/75">{a.holderName}</p>{a.company && <p className="text-xs text-white/50">CNPJ {formatCNPJ(a.company.cnpj)}</p>}</div><StatusBadge s={a.status} /></div>
                  <p className="tabular mt-5 text-3xl font-semibold">{brl(a.balance)}</p>
                  <div className="gold-line my-4 opacity-50" />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-white/80"><span>Banco <b>000 · 33T Invest</b> &nbsp; Ag. <b>{a.branch}</b> &nbsp; Conta <b>{a.number}</b></span><button onClick={() => copy(a)} className="flex items-center gap-1.5 text-gold-300 hover:text-gold-200"><Copy size={14} />Copiar dados</button></div>
                  <div className="mt-4 flex flex-wrap gap-2"><Link to="/extrato"><Btn size="sm" variant="gold">Extrato</Btn></Link><Link to="/pagar"><Btn size="sm" variant="outline" className="!border-white/25 !bg-white/10 !text-white hover:!bg-white/20">Pagar</Btn></Link><Btn size="sm" variant="outline" className="!border-white/25 !bg-white/10 !text-white hover:!bg-white/20" onClick={() => setDep(a)}>Depósito de teste</Btn></div>
                </div>
              ))}
              {!hasPf && <Card><Empty icon={<UserRound size={32} />} title="Conta Pessoa Física">Conta digital gratuita com Pix, cartões, investimentos e crédito.<div className="mt-4"><Btn disabled={!approved} loading={busy === 'pf'} icon={<Plus size={16} />} onClick={() => run(async () => { await post('/accounts/pf'); q.reload(); }, { key: 'pf', ok: 'Conta PF aberta com sucesso.' })}>Abrir conta PF</Btn></div></Empty></Card>}
              <Card><Empty icon={<Building2 size={32} />} title="Nova conta Pessoa Jurídica">Conta para sua empresa, com cartão empresarial, maquininhas e crédito PJ.<div className="mt-4"><Btn variant="outline" disabled={!approved} icon={<Plus size={16} />} onClick={() => setPj(true)}>Abrir conta PJ</Btn></div></Empty></Card>
            </div>
            {accs.map((a) => <PixKeys key={a.id} account={a} reload={q.reload} />)}
          </div>
        );
      }}</Loadable>
      <OpenPj open={pj} onClose={() => setPj(false)} onDone={q.reload} />
      <Modal open={!!dep} onClose={() => setDep(null)} title="Depósito de teste" footer={<><Btn variant="ghost" onClick={() => setDep(null)}>Cancelar</Btn><Btn loading={busy === 'dep'} onClick={() => { if (amount <= 0) { toast('err', 'Informe um valor maior que zero.'); return; } run(async () => { await post('/sandbox/deposit', { accountId: dep!.id, amount }); setDep(null); q.reload(); }, { key: 'dep', ok: 'Saldo de teste creditado.' }); }}>Creditar</Btn></>}>
        <div className="space-y-3"><Notice kind="sandbox">Recurso de <b>sandbox</b>: adiciona saldo fictício para testar os fluxos. Limite de R$ 100.000,00 por depósito.</Notice><Field label="Valor"><MoneyInput value={amount} onChange={setAmount} /></Field></div>
      </Modal>
    </>
  );
}

function PixKeys({ account, reload }: { account: Account; reload: () => void }) {
  const { run, busy } = useAction(); const toast = useToast();
  const [type, setType] = useState('EVP'); const [port, setPort] = useState(false); const [portKey, setPortKey] = useState(''); const [portErr, setPortErr] = useState('');
  const types = account.type === 'PF' ? [['EVP', 'Chave aleatória'], ['CPF', 'CPF'], ['EMAIL', 'E-mail'], ['PHONE', 'Celular']] : [['EVP', 'Chave aleatória'], ['CNPJ', 'CNPJ'], ['EMAIL', 'E-mail'], ['PHONE', 'Celular']];
  const doPort = () => { if (!detectPixKey(portKey) || detectPixKey(portKey) === 'EVP') { setPortErr('Informe uma chave CPF, CNPJ, e-mail ou celular.'); return; } setPortErr(''); run(async () => { await post('/pix/keys/portability', { accountId: account.id, key: portKey.trim() }); setPort(false); setPortKey(''); reload(); }, { key: 'port', ok: 'Portabilidade concluída. Chave trazida para a 33T Invest.' }); };
  return (
    <Card title={<span className="flex items-center gap-2"><KeyRound size={16} className="text-gold-600" />Chaves Pix — conta {account.type} {account.number}</span>}>
      {account.pixKeys.length ? <ul className="mb-4 divide-y divide-black/5">{account.pixKeys.map((k) => (
        <li key={k.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="min-w-0"><span className="mr-2 rounded bg-tree-50 px-1.5 py-0.5 text-[11px] font-semibold text-tree-700">{k.type}</span><span className="break-all">{k.key}</span>{(k as any).ported && <span className="ml-2 rounded bg-gold-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-gold-700">Portada</span>}</span>
          <span className="flex shrink-0 gap-1"><button aria-label="Copiar chave" onClick={async () => toast((await copyText(k.key)) ? 'ok' : 'err', 'Chave copiada.')} className="rounded-lg p-2 text-tree-700 hover:bg-tree-50"><Copy size={16} /></button><button aria-label="Excluir chave" disabled={busy === k.id} onClick={() => run(async () => { await del(`/pix/keys/${k.id}`); reload(); }, { key: k.id, ok: 'Chave removida.' })} className="rounded-lg p-2 text-red-700 hover:bg-red-50"><Trash2 size={16} /></button></span></li>))}</ul>
        : <p className="mb-4 text-sm text-ink/55">Nenhuma chave cadastrada nesta conta.</p>}
      <div className="flex flex-wrap items-end gap-2"><Field label="Nova chave" className="min-w-44 flex-1"><Select value={type} onChange={(e) => setType(e.target.value)}>{types.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field><Btn loading={busy === 'add'} icon={<Plus size={16} />} onClick={() => run(async () => { await post('/pix/keys', { accountId: account.id, type }); reload(); }, { key: 'add', ok: 'Chave Pix cadastrada.' })}>Cadastrar</Btn></div>
      <button type="button" onClick={() => { setPort(true); setPortKey(''); setPortErr(''); }} className="mt-3 text-[13px] font-medium text-tree-700 hover:underline">Trazer chave de outro banco (portabilidade)</button>
      <Modal open={port} onClose={() => setPort(false)} title="Portabilidade de chave Pix" footer={<><Btn variant="ghost" onClick={() => setPort(false)}>Cancelar</Btn><Btn variant="gold" loading={busy === 'port'} onClick={doPort}>Trazer chave</Btn></>}>
        <div className="space-y-3"><Field label="Chave que você possui em outro banco" error={portErr} hint="CPF, CNPJ, e-mail ou celular (chave aleatória não é portável)."><Input value={portKey} onChange={(e) => setPortKey(e.target.value)} invalid={!!portErr} placeholder="CPF, CNPJ, e-mail ou celular" /></Field><Notice kind="sandbox">Em produção, a portabilidade passa por confirmação na instituição de origem. Em sandbox, a chave é trazida na hora.</Notice></div>
      </Modal>
    </Card>
  );
}

function OpenPj({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { run, loading } = useAction();
  const [f, setF] = useState({ cnpj: '', legalName: '', tradeName: '', activity: '', monthlyRevenue: 0 });
  const [err, setErr] = useState<Record<string, string>>({});
  const submit = () => {
    const er: Record<string, string> = {};
    if (!isValidCNPJ(f.cnpj)) er.cnpj = 'CNPJ inválido.';
    if (f.legalName.trim().length < 3) er.legalName = 'Informe a razão social.';
    if (f.tradeName.trim().length < 2) er.tradeName = 'Informe o nome fantasia.';
    setErr(er); if (Object.keys(er).length) return;
    run(async () => { await post('/accounts/pj', { ...f, activity: f.activity || undefined, monthlyRevenue: f.monthlyRevenue || undefined }); onClose(); onDone(); setF({ cnpj: '', legalName: '', tradeName: '', activity: '', monthlyRevenue: 0 }); }, { ok: 'Conta PJ aberta com sucesso.' });
  };
  return (
    <Modal open={open} onClose={onClose} title="Abrir conta Pessoa Jurídica" footer={<><Btn variant="ghost" onClick={onClose}>Cancelar</Btn><Btn loading={loading} onClick={submit}>Abrir conta PJ</Btn></>}>
      <div className="space-y-3.5">
        <Field label="CNPJ" error={err.cnpj}><Input inputMode="numeric" value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: maskCnpj(e.target.value) })} invalid={!!err.cnpj} placeholder="00.000.000/0000-00" /></Field>
        <Field label="Razão social" error={err.legalName}><Input value={f.legalName} onChange={(e) => setF({ ...f, legalName: e.target.value })} invalid={!!err.legalName} /></Field>
        <Field label="Nome fantasia" error={err.tradeName}><Input value={f.tradeName} onChange={(e) => setF({ ...f, tradeName: e.target.value })} invalid={!!err.tradeName} /></Field>
        <Field label="Atividade principal (opcional)"><Input value={f.activity} onChange={(e) => setF({ ...f, activity: e.target.value })} /></Field>
        <Field label="Faturamento mensal estimado (opcional)"><MoneyInput value={f.monthlyRevenue} onChange={(v) => setF({ ...f, monthlyRevenue: v })} /></Field>
        <Notice>O titular da conta PJ é o sócio com KYC aprovado. Em produção, o contrato social é validado junto ao provedor de KYC.</Notice>
      </div>
    </Modal>
  );
}
export { fmtDate };
