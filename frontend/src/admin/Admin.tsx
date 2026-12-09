import React, { useState } from 'react';
import { Check, Eye, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { del, get, patch, post } from '../api/client';
import { useAuth } from '../auth';
import { brl, EMBED, exportCsv, fmtDate, fmtDateTime, INV_TYPE, pct, STATUS_LABEL, TX_LABEL } from '../lib';
import { Link } from 'react-router-dom';
import { Badge, BarPairs, Btn, Card, cx, Field, Input, Loadable, Modal, ModeBadge, MoneyInput, Notice, PageHead, Row, Select, Stat, StatusBadge, Table, Tabs, TextArea, Toggle, useAction, useDialog, useLoad, useToast } from '../ui';
import { formatCNPJ } from '@shared/validators';

const isAdmin = (r?: string) => r === 'ADMIN';
const ReadOnly = () => <Notice kind="warn">Seu perfil tem acesso somente de consulta nesta área. Alterações exigem o papel ADMIN.</Notice>;

// ---------------- Visão geral ----------------
export function Overview() {
  const q = useLoad(() => get('/admin/dashboard'));
  return (<>
    <PageHead title="Visão geral" sub="Indicadores operacionais da plataforma 33T Invest." />
    <Loadable q={q}>{(d: any) => (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Clientes" value={d.users.total} sub={`${d.users.active} ativos · ${d.users.blocked} bloqueados`} /><Stat label="Contas" value={d.accounts.pf + d.accounts.pj} sub={`${d.accounts.pf} PF · ${d.accounts.pj} PJ`} /><Stat label="Saldo sob custódia" value={brl(d.accounts.balance)} sub="Razão interno" /><Stat label="Volume 30 dias" value={brl(d.transactions30d.volume)} sub={`${d.transactions30d.count} operações`} /></div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Pendências"><div className="grid grid-cols-2 gap-2.5">{[['KYC em análise', d.pending.kyc, '/admin/kyc'], ['Propostas de crédito', d.pending.credit, '/admin/credito'], ['Pedidos de maquininha', d.pending.pos, '/admin/solicitacoes'], ['Chamados abertos', d.pending.tickets, '/admin/solicitacoes']].map(([l, n, h]: any) => <Link key={l} to={h} className={cx('rounded-xl p-3.5 ring-1 transition hover:ring-gold-500', n ? 'bg-gold-200/50 ring-gold-300' : 'bg-tree-50 ring-tree-100')}><p className="tabular text-2xl font-semibold">{n}</p><p className="text-[12.5px] text-ink/65">{l}</p></Link>)}</div><div className="mt-3"><Row k="KYC aprovados">{d.kyc.approved}</Row><Row k="KYC reprovados">{d.kyc.rejected}</Row></div></Card>
          <Card title="Operações por tipo — 30 dias"><Table empty="Sem operações no período." rows={[...d.byType].sort((a: any, b: any) => b.volume - a.volume)} cols={[{ h: 'Tipo', r: (r) => TX_LABEL[r.type] || r.type }, { h: 'Qtd.', right: true, r: (r) => r.count }, { h: 'Volume', right: true, r: (r) => brl(r.volume) }]} /></Card>
        </div>
      </div>
    )}</Loadable>
  </>);
}

// ---------------- Usuários ----------------
export function UsersPage() {
  const { user: me } = useAuth(); const [qv, setQv] = useState(''); const [search, setSearch] = useState(''); const [status, setStatus] = useState(''); const [sel, setSel] = useState<string | null>(null);
  const q = useLoad<any[]>(() => get(`/admin/users?limit=200${search ? `&q=${encodeURIComponent(search)}` : ''}${status ? `&status=${status}` : ''}`), [search, status]);
  const detail = useLoad(() => (sel ? get(`/admin/users/${sel}`) : Promise.resolve(null)), [sel]); const { run, busy } = useAction(); const dlg = useDialog();
  const upd = (body: any, ok: string) => run(async () => { await patch(`/admin/users/${sel}`, body); detail.reload(); q.reload(); }, { key: 'u', ok });
  const d: any = detail.data;
  return (<>
    <PageHead title="Usuários" sub="Consulta e gestão de cadastros." />
    <Card pad={false}>
      <form className="flex flex-wrap gap-2 p-4" onSubmit={(e) => { e.preventDefault(); setSearch(qv.trim()); }}><Input className="max-w-xs" placeholder="Buscar por nome ou e-mail" value={qv} onChange={(e) => setQv(e.target.value)} /><Select className="max-w-52" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos os status</option><option value="ACTIVE">Ativos</option><option value="BLOCKED">Bloqueados</option><option value="PENDING_VERIFICATION">Aguardando confirmação</option></Select><Btn type="submit" icon={<Search size={15} />}>Buscar</Btn></form>
      <div className="px-2 pb-3"><Loadable q={q}>{(rows) => <Table rows={rows} onRow={(u) => setSel(u.id)} empty="Nenhum usuário encontrado." cols={[{ h: 'Nome', r: (u) => <><b className="font-medium">{u.fullName}</b><br /><span className="text-xs text-ink/55">{u.email}</span></> }, { h: 'CPF', r: (u) => u.cpfMasked }, { h: 'Papel', r: (u) => <Badge color={u.role === 'USER' ? 'gray' : 'gold'}>{u.role}</Badge> }, { h: 'Status', r: (u) => <StatusBadge s={u.status} /> }, { h: 'KYC', r: (u) => (u.kycStatus ? <StatusBadge s={u.kycStatus} /> : '—') }, { h: 'Cadastro', r: (u) => fmtDate(u.createdAt) }]} />}</Loadable></div>
    </Card>
    <Modal open={!!sel} onClose={() => setSel(null)} wide title="Cadastro do usuário">
      {!d ? <p className="py-6 text-center text-sm text-ink/55">{detail.error || 'Carregando…'}</p> : <div className="space-y-4">
        <div className="grid gap-x-6 sm:grid-cols-2"><Row k="Nome">{d.fullName}</Row><Row k="E-mail">{d.email}</Row><Row k="CPF">{d.cpfMasked}</Row><Row k="Telefone">{d.phone}</Row><Row k="Status"><StatusBadge s={d.status} /></Row><Row k="Papel">{d.role}</Row><Row k="MFA">{d.mfaEnabled ? 'Ativa' : 'Inativa'}</Row><Row k="Sessões ativas">{d.activeSessions}</Row><Row k="KYC">{d.kyc ? <StatusBadge s={d.kyc.status} /> : '—'}</Row><Row k="Perfil investidor">{d.investorProfile || '—'}</Row></div>
        <div><p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-ink/50">Contas</p>{d.accounts.length ? d.accounts.map((a: any) => <div key={a.id} className="mb-1.5 flex items-center justify-between rounded-xl bg-tree-50 px-3.5 py-2 text-sm"><span>{a.type} · Ag. {a.branch} · {a.number}{a.type === 'PJ' && d.companies[0] ? ` · ${d.companies.find((c: any) => c.id === a.companyId)?.tradeName || ''}` : ''}</span><b className="tabular">{brl(a.balance)}</b></div>) : <p className="text-sm text-ink/55">Nenhuma conta aberta.</p>}</div>
        {isAdmin(me?.role) ? (d.id !== me?.id && <div className="flex flex-wrap items-end gap-2 border-t border-black/6 pt-3">
          {d.status === 'BLOCKED' ? <Btn loading={busy === 'u'} onClick={() => upd({ status: 'ACTIVE' }, 'Usuário desbloqueado.')}>Desbloquear usuário</Btn> : <Btn variant="danger" loading={busy === 'u'} onClick={async () => { if (await dlg.confirm('Bloquear este usuário e encerrar todas as sessões?', { danger: true })) upd({ status: 'BLOCKED' }, 'Usuário bloqueado e sessões encerradas.'); }}>Bloquear usuário</Btn>}
          <Field label="Papel de acesso" className="ml-auto w-48"><Select value={d.role} onChange={async (e) => { const role = e.target.value; if (await dlg.confirm(`Alterar o papel de acesso para ${role}?`)) upd({ role }, 'Papel atualizado.'); }}>{['USER', 'SUPPORT', 'COMPLIANCE', 'ADMIN'].map((r) => <option key={r}>{r}</option>)}</Select></Field>
        </div>) : <ReadOnly />}
      </div>}
    </Modal>
  </>);
}

// ---------------- KYC ----------------
const DOC: Record<string, string> = { ID_FRONT: 'Documento — frente', ID_BACK: 'Documento — verso', SELFIE: 'Selfie', LIVENESS: 'Prova de vida', PROOF_ADDRESS: 'Comprovante de endereço', COMPANY_DOC: 'Documento da empresa' };
export function KycAdmin() {
  const [status, setStatus] = useState('IN_REVIEW'); const q = useLoad<any[]>(() => get(`/admin/kyc?limit=200${status ? `&status=${status}` : ''}`), [status]);
  const [sel, setSel] = useState<string | null>(null); const detail = useLoad(() => (sel ? get(`/admin/kyc/${sel}`) : Promise.resolve(null)), [sel]);
  const { run, busy } = useAction(); const [reason, setReason] = useState(''); const [doc, setDoc] = useState<any>(null); const [err, setErr] = useState('');
  const d: any = detail.data;
  const decide = (decision: string) => { if (decision !== 'APPROVED' && reason.trim().length < 5) { setErr('Informe o motivo (mínimo de 5 caracteres).'); return; } setErr(''); run(async () => { await post(`/admin/kyc/${sel}/decision`, { decision, reason: reason || undefined }); setSel(null); setReason(''); q.reload(); }, { key: decision, ok: 'Decisão registrada e cliente notificado.' }); };
  return (<>
    <PageHead title="Análise de KYC" sub="Validação de identidade e análise cadastral." />
    <Tabs value={status} onChange={setStatus} tabs={[{ id: 'IN_REVIEW', label: 'Em análise' }, { id: 'CORRECTION_REQUESTED', label: 'Em correção' }, { id: 'APPROVED', label: 'Aprovados' }, { id: 'REJECTED', label: 'Reprovados' }, { id: '', label: 'Todos' }]} />
    <Card pad={false}><div className="px-2 py-3"><Loadable q={q}>{(rows) => <Table rows={rows} onRow={(k) => { setSel(k.id); setReason(''); setErr(''); }} empty="Nenhum processo nesta fila." cols={[{ h: 'Cliente', r: (k) => <><b className="font-medium">{k.fullName}</b><br /><span className="text-xs text-ink/55">{k.email} · {k.cpfMasked}</span></> }, { h: 'Enviado em', r: (k) => fmtDateTime(k.submittedAt) }, { h: 'Score', right: true, r: (k) => k.score ?? '—' }, { h: 'Biometria', right: true, r: (k) => (k.faceMatch != null ? `${k.faceMatch}%` : '—') }, { h: 'Origem', r: (k) => <ModeBadge mode={k.mode} /> }, { h: 'Status', r: (k) => <StatusBadge s={k.status} /> }]} />}</Loadable></div></Card>
    <Modal open={!!sel} onClose={() => setSel(null)} wide title="Processo de KYC" footer={d?.status === 'IN_REVIEW' && <><Btn variant="danger" loading={busy === 'REJECTED'} onClick={() => decide('REJECTED')}>Reprovar</Btn><Btn variant="outline" loading={busy === 'CORRECTION_REQUESTED'} onClick={() => decide('CORRECTION_REQUESTED')}>Solicitar correção</Btn><Btn loading={busy === 'APPROVED'} icon={<Check size={15} />} onClick={() => decide('APPROVED')}>Aprovar</Btn></>}>
      {!d ? <p className="py-6 text-center text-sm text-ink/55">{detail.error || 'Carregando…'}</p> : <div className="space-y-4">
        {d.mode === 'SANDBOX' && <Notice kind="sandbox">Score, biometria e prova de vida vêm do provedor de <b>sandbox</b> — valores demonstrativos, sem consulta a bureaus.</Notice>}
        <div className="grid gap-x-6 sm:grid-cols-2"><Row k="Cliente">{d.user.fullName}</Row><Row k="CPF">{d.user.cpfMasked}</Row><Row k="Nascimento">{fmtDate(d.user.birthDate)}</Row><Row k="Status"><StatusBadge s={d.status} /></Row><Row k="Score">{d.score ?? '—'}/100</Row><Row k="Biometria facial">{d.faceMatch ?? '—'}%</Row><Row k="Prova de vida">{d.livenessPassed ? 'Aprovada' : '—'}</Row><Row k="Provedor">{d.provider}</Row></div>
        <div><p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-ink/50">Documentos (acesso auditado)</p><div className="grid gap-2 sm:grid-cols-2">{d.documents.map((x: any) => <button key={x.id} onClick={() => run(async () => setDoc(await get(`/admin/documents/${x.id}`)), { key: x.id })} className="flex items-center justify-between rounded-xl bg-tree-50 px-3.5 py-2.5 text-left text-sm ring-1 ring-tree-100 hover:ring-gold-500"><span><b className="font-medium">{DOC[x.type] || x.type}</b><br /><span className="text-xs text-ink/55">{x.fileName} · {x.size < 1024 ? `${x.size} B` : `${(x.size / 1024).toFixed(0)} KB`}</span></span><Eye size={17} className={busy === x.id ? 'animate-pulse text-gold-600' : 'text-tree-700'} /></button>)}</div></div>
        {d.history?.length > 0 && <div><p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-ink/50">Histórico</p><ol className="space-y-1.5 text-[13px]">{d.history.map((h: any, i: number) => <li key={i} className="flex flex-wrap items-center gap-2"><span className="text-ink/50">{fmtDateTime(h.at)}</span><StatusBadge s={h.status} /><span className="text-ink/60">{h.origin}{h.reason ? ` — ${h.reason}` : ''}</span></li>)}</ol></div>}
        {d.status === 'IN_REVIEW' && <Field label="Motivo / parecer (obrigatório para reprovar ou pedir correção)" error={err}><TextArea value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} invalid={!!err} placeholder="Ex.: documento ilegível, reenviar a frente do RG." /></Field>}
      </div>}
    </Modal>
    <Modal open={!!doc} onClose={() => setDoc(null)} wide title={doc ? DOC[doc.type] || doc.type : ''}>{doc && (doc.mimeType.startsWith('image/') ? <img src={`data:${doc.mimeType};base64,${doc.dataBase64}`} alt={doc.fileName} className="mx-auto max-h-[65dvh] min-h-24 min-w-24 rounded-xl object-contain ring-1 ring-black/10" style={{ imageRendering: 'auto' }} /> : EMBED ? <Notice>Documento em PDF ({doc.fileName}). O download não está disponível nesta pré-visualização embutida; na aplicação instalada o arquivo pode ser baixado.</Notice> : <a className="font-medium text-tree-700 underline" href={`data:${doc.mimeType};base64,${doc.dataBase64}`} download={doc.fileName}>Baixar {doc.fileName}</a>)}</Modal>
  </>);
}

// ---------------- Contas ----------------
export function AccountsAdmin() {
  const { user: me } = useAuth(); const [type, setType] = useState(''); const q = useLoad<any[]>(() => get(`/admin/accounts?limit=300${type ? `&type=${type}` : ''}`), [type]); const { run, busy } = useAction();
  return (<>
    <PageHead title="Contas PF e PJ" sub="Consulta de contas e saldos no razão interno." />
    <Tabs value={type} onChange={setType} tabs={[{ id: '', label: 'Todas' }, { id: 'PF', label: 'Pessoa Física' }, { id: 'PJ', label: 'Pessoa Jurídica' }]} />
    <Card pad={false}><div className="px-2 py-3"><Loadable q={q}>{(rows) => <Table rows={rows} empty="Nenhuma conta." cols={[{ h: 'Titular', r: (a) => <><b className="font-medium">{a.holderName}</b><br /><span className="text-xs text-ink/55">{a.ownerEmail}{a.cnpj ? ` · CNPJ ${formatCNPJ(a.cnpj)}` : ''}</span></> }, { h: 'Tipo', r: (a) => <Badge color={a.type === 'PJ' ? 'gold' : 'green'}>{a.type}</Badge> }, { h: 'Agência / conta', r: (a) => `${a.branch} / ${a.number}` }, { h: 'Saldo', right: true, r: (a) => brl(a.balance) }, { h: 'Status', r: (a) => <StatusBadge s={a.status} /> }, { h: 'Abertura', r: (a) => fmtDate(a.createdAt) },
      ...(isAdmin(me?.role) ? [{ h: '', right: true, r: (a: any) => <Btn size="sm" variant={a.status === 'ACTIVE' ? 'ghost' : 'outline'} loading={busy === a.id} onClick={() => run(async () => { await patch(`/admin/accounts/${a.id}`, { status: a.status === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE' }); q.reload(); }, { key: a.id, ok: a.status === 'ACTIVE' ? 'Conta bloqueada.' : 'Conta reativada.' })}>{a.status === 'ACTIVE' ? 'Bloquear' : 'Reativar'}</Btn> }] : [])]} />}</Loadable></div></Card>
  </>);
}

// ---------------- Operações ----------------
export function Operations() {
  const [type, setType] = useState(''); const [status, setStatus] = useState(''); const q = useLoad<any[]>(() => get(`/admin/transactions?limit=300${type ? `&type=${type}` : ''}${status ? `&status=${status}` : ''}`), [type, status]);
  return (<>
    <PageHead title="Operações" sub="Movimentações financeiras com identificação de origem (local, sandbox ou integração)." />
    <Card pad={false}>
      <div className="flex flex-wrap gap-2 p-4"><Select className="max-w-56" value={type} onChange={(e) => setType(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TX_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select><Select className="max-w-48" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos os status</option>{['COMPLETED', 'SCHEDULED', 'CANCELED', 'FAILED'].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</Select></div>
      <div className="px-2 pb-3"><Loadable q={q}>{(rows) => <Table rows={rows} empty="Nenhuma operação." cols={[{ h: 'Data', r: (t) => fmtDateTime(t.executedAt || t.createdAt) }, { h: 'Conta', r: (t) => <><b className="font-medium">{t.holderName}</b><br /><span className="text-xs text-ink/55">{t.accountNumber}</span></> }, { h: 'Tipo', r: (t) => <>{TX_LABEL[t.type] || t.type}<br /><span className="text-xs text-ink/55">{t.description}</span></> }, { h: 'Sentido', r: (t) => <Badge color={t.direction === 'IN' ? 'green' : 'gray'}>{t.direction === 'IN' ? 'Entrada' : 'Saída'}</Badge> }, { h: 'Valor', right: true, r: (t) => brl(t.amount) }, { h: 'Origem', r: (t) => <ModeBadge mode={t.mode} /> }, { h: 'Status', r: (t) => <StatusBadge s={t.status} /> }]} />}</Loadable></div>
    </Card>
  </>);
}

// ---------------- Crédito ----------------
export function CreditAdmin() {
  const { user: me } = useAuth(); const [status, setStatus] = useState('IN_ANALYSIS'); const q = useLoad<any[]>(() => get(`/admin/credit/proposals?limit=200${status ? `&status=${status}` : ''}`), [status]);
  const [sel, setSel] = useState<any>(null); const [note, setNote] = useState(''); const [err, setErr] = useState(''); const { run, busy } = useAction();
  const decide = (approve: boolean) => { if (!approve && note.trim().length < 5) { setErr('Informe o motivo da reprovação.'); return; } setErr(''); run(async () => { await post(`/admin/credit/proposals/${sel.id}/decision`, { approve, note: note || undefined }); setSel(null); q.reload(); }, { key: approve ? 'a' : 'r', ok: 'Decisão registrada e cliente notificado.' }); };
  return (<>
    <PageHead title="Propostas de crédito" sub="Análise e decisão de crédito." />
    <Tabs value={status} onChange={setStatus} tabs={[{ id: 'IN_ANALYSIS', label: 'Em análise' }, { id: 'APPROVED', label: 'Aprovadas' }, { id: 'CONTRACTED', label: 'Contratadas' }, { id: 'REJECTED', label: 'Reprovadas' }, { id: '', label: 'Todas' }]} />
    <Card pad={false}><div className="px-2 py-3"><Loadable q={q}>{(rows) => <Table rows={rows} onRow={(p) => { setSel(p); setNote(''); setErr(''); }} empty="Nenhuma proposta nesta fila." cols={[{ h: 'Cliente', r: (p) => <><b className="font-medium">{p.userName}</b><br /><span className="text-xs text-ink/55">{p.userEmail}</span></> }, { h: 'Produto', r: (p) => p.productName }, { h: 'Valor', right: true, r: (p) => brl(p.amount) }, { h: 'Prazo', r: (p) => `${p.term}x ${brl(p.installment)}` }, { h: 'Data', r: (p) => fmtDate(p.createdAt) }, { h: 'Status', r: (p) => <StatusBadge s={p.status} /> }]} />}</Loadable></div></Card>
    <Modal open={!!sel} onClose={() => setSel(null)} wide title="Proposta de crédito" footer={sel?.status === 'IN_ANALYSIS' && isAdmin(me?.role) && <><Btn variant="danger" loading={busy === 'r'} icon={<X size={15} />} onClick={() => decide(false)}>Reprovar</Btn><Btn loading={busy === 'a'} icon={<Check size={15} />} onClick={() => decide(true)}>Aprovar</Btn></>}>
      {sel && <div className="space-y-3"><div className="grid gap-x-6 sm:grid-cols-2"><Row k="Cliente">{sel.userName}</Row><Row k="Produto">{sel.productName}</Row><Row k="Valor">{brl(sel.amount)}</Row><Row k="Parcelas">{sel.term}x {brl(sel.installment)}</Row><Row k="Taxa">{pct(sel.monthlyRate)} a.m.</Row><Row k="CET">{pct(sel.cetAnnual)} a.a.</Row><Row k="Total">{brl(sel.totalAmount)}</Row><Row k="Status"><StatusBadge s={sel.status} /></Row></div>
        {sel.details && <div className="rounded-xl bg-tree-50 p-3.5 text-sm"><Row k="Finalidade">{sel.details.purpose || '—'}</Row><Row k="Renda/faturamento">{sel.details.monthlyIncome ? brl(sel.details.monthlyIncome) : '—'}</Row><Row k="Garantia">{sel.details.collateral || '—'}</Row><Row k="Score (sandbox)">{sel.details.sandboxScore ?? '—'}</Row></div>}
        {sel.decisionNote && <p className="text-sm"><b>Parecer:</b> {sel.decisionNote}</p>}
        {sel.status === 'IN_ANALYSIS' && (isAdmin(me?.role) ? <Field label="Parecer (obrigatório para reprovar)" error={err}><TextArea value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} invalid={!!err} /></Field> : <ReadOnly />)}
      </div>}
    </Modal>
  </>);
}

// ---------------- Produtos ----------------
export function Products() {
  const { user: me } = useAuth(); const [kind, setKind] = useState<'investments' | 'insurance' | 'credit'>('investments'); const q = useLoad<any[]>(() => get(`/admin/products/${kind}`), [kind]);
  const { run, busy } = useAction(); const [edit, setEdit] = useState<any>(null); const admin = isAdmin(me?.role);
  const toggle = (p: any) => run(async () => { await patch(`/admin/products/${kind}/${p.id}`, { active: !p.active }); q.reload(); }, { key: p.id, ok: p.active ? 'Produto desativado.' : 'Produto ativado.' });
  const act = (p: any) => admin ? <span className="inline-flex gap-1"><Btn size="sm" variant="ghost" icon={<Pencil size={13} />} onClick={() => setEdit(p)}>Editar</Btn><Btn size="sm" variant="ghost" loading={busy === p.id} onClick={() => toggle(p)}>{p.active ? 'Desativar' : 'Ativar'}</Btn></span> : null;
  const st = (p: any) => <Badge color={p.active ? 'green' : 'gray'}>{p.active ? 'Ativo' : 'Inativo'}</Badge>;
  return (<>
    <PageHead title="Produtos" sub="Catálogos de investimentos, seguros e crédito." action={admin && kind !== 'credit' && <Btn icon={<Plus size={16} />} onClick={() => setEdit({})}>Novo produto</Btn>} />
    <Tabs value={kind} onChange={setKind} tabs={[{ id: 'investments', label: 'Investimentos' }, { id: 'insurance', label: 'Seguros' }, { id: 'credit', label: 'Crédito' }]} />
    {!admin && <div className="mb-3"><ReadOnly /></div>}
    <Card pad={false}><div className="px-2 py-3"><Loadable q={q}>{(rows) => kind === 'investments' ? <Table rows={rows} cols={[{ h: 'Produto', r: (p) => <><b className="font-medium">{p.name}</b><br /><span className="text-xs text-ink/55">{p.code} · {p.issuer}</span></> }, { h: 'Tipo', r: (p) => INV_TYPE[p.type] || p.type }, { h: 'Rentabilidade', r: (p) => p.rateLabel }, { h: 'Taxa a.a.', right: true, r: (p) => pct(p.annualRate) }, { h: 'Risco', right: true, r: (p) => p.risk }, { h: 'Mínimo', right: true, r: (p) => brl(p.minAmount) }, { h: 'Status', r: st }, { h: '', right: true, r: act }]} />
      : kind === 'insurance' ? <Table rows={rows} cols={[{ h: 'Seguro', r: (p) => <><b className="font-medium">{p.name}</b><br /><span className="text-xs text-ink/55">{p.code} · {p.type}</span></> }, { h: 'Público', r: (p) => p.audience }, { h: 'Prêmio base', right: true, r: (p) => brl(p.basePremium) }, { h: 'Cobertura base', right: true, r: (p) => brl(p.baseCoverage) }, { h: 'Status', r: st }, { h: '', right: true, r: act }]} />
      : <Table rows={rows} cols={[{ h: 'Linha', r: (p) => <><b className="font-medium">{p.name}</b><br /><span className="text-xs text-ink/55">{p.type} · {p.audience}</span></> }, { h: 'Taxa a.m.', right: true, r: (p) => pct(p.monthlyRate) }, { h: 'Faixa', r: (p) => `${brl(p.minAmount)} – ${brl(p.maxAmount)}` }, { h: 'Prazo', r: (p) => `${p.minTerm}–${p.maxTerm} meses` }, { h: 'Status', r: st }, { h: '', right: true, r: act }]} />}</Loadable></div></Card>
    {edit && <ProductForm kind={kind} p={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); q.reload(); }} />}
  </>);
}
function ProductForm({ kind, p, onClose, onDone }: { kind: string; p: any; onClose: () => void; onDone: () => void }) {
  const isNew = !p.id; const { run, loading } = useAction(); const [err, setErr] = useState('');
  const [f, setF] = useState<any>(kind === 'investments' ? { code: '', type: 'CDB', assetClass: 'RENDA_FIXA', name: '', issuer: '', rateLabel: '', annualRate: 12, risk: 2, minAmount: 100000, liquidity: 'No vencimento', maturityDays: 365, taxExempt: false, description: '', ...p }
    : kind === 'insurance' ? { code: '', type: '', name: '', audience: 'BOTH', basePremium: 5000, baseCoverage: 10000000, coveragesText: (p.coverages || []).join('\n'), description: '', ...p } : { monthlyRate: p.monthlyRate });
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const save = () => {
    let body: any;
    if (kind === 'credit') { if (!(f.monthlyRate > 0 && f.monthlyRate <= 20)) { setErr('Taxa entre 0,01% e 20% a.m.'); return; } body = { monthlyRate: Number(f.monthlyRate) }; }
    else if (kind === 'investments') { if (isNew && !/^[a-z0-9-]{2,30}$/.test(f.code)) { setErr('Código: letras minúsculas, números e hífen.'); return; } if (f.name.trim().length < 3 || f.issuer.trim().length < 2 || f.rateLabel.trim().length < 2) { setErr('Preencha nome, emissor e rentabilidade.'); return; } body = { type: f.type, assetClass: f.assetClass, name: f.name, issuer: f.issuer, rateLabel: f.rateLabel, annualRate: Number(f.annualRate), risk: Number(f.risk), minAmount: f.minAmount, liquidity: f.liquidity, maturityDays: Number(f.maturityDays), taxExempt: !!f.taxExempt, description: f.description || undefined, ...(isNew ? { code: f.code } : {}) }; }
    else { const coverages = String(f.coveragesText || '').split('\n').map((s: string) => s.trim()).filter(Boolean); if (isNew && !/^[a-z0-9-]{2,30}$/.test(f.code)) { setErr('Código: letras minúsculas, números e hífen.'); return; } if (f.name.trim().length < 3 || String(f.type).trim().length < 2 || !coverages.length) { setErr('Preencha nome, tipo e ao menos uma cobertura.'); return; } body = { type: String(f.type).toUpperCase(), name: f.name, audience: f.audience, basePremium: f.basePremium, baseCoverage: f.baseCoverage, coverages, description: f.description || undefined, ...(isNew ? { code: f.code } : {}) }; }
    setErr(''); run(async () => { if (isNew) await post(`/admin/products/${kind}`, body); else await patch(`/admin/products/${kind}/${p.id}`, body); onDone(); }, { ok: isNew ? 'Produto cadastrado.' : 'Produto atualizado.' });
  };
  return (
    <Modal open onClose={onClose} wide title={isNew ? 'Novo produto' : `Editar — ${p.name}`} footer={<><Btn variant="ghost" onClick={onClose}>Cancelar</Btn><Btn loading={loading} onClick={save}>Salvar</Btn></>}>
      <div className="grid gap-3.5 sm:grid-cols-2">
        {kind === 'credit' ? <Field label="Taxa de juros (% a.m.)"><Input type="number" step="0.01" min={0.01} max={20} value={f.monthlyRate} onChange={(e) => set('monthlyRate', e.target.value)} /></Field> : <>
          <Field label="Código"><Input value={f.code} disabled={!isNew} onChange={(e) => set('code', e.target.value.toLowerCase())} placeholder="ex.: cdb-novo" /></Field>
          <Field label="Nome"><Input value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
          {kind === 'investments' ? <>
            <Field label="Tipo"><Select value={f.type} onChange={(e) => set('type', e.target.value)}>{Object.entries(INV_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Classe"><Select value={f.assetClass} onChange={(e) => set('assetClass', e.target.value)}><option value="RENDA_FIXA">Renda fixa</option><option value="RENDA_VARIAVEL">Renda variável</option></Select></Field>
            <Field label="Emissor"><Input value={f.issuer} onChange={(e) => set('issuer', e.target.value)} /></Field>
            <Field label="Rentabilidade (texto)"><Input value={f.rateLabel} onChange={(e) => set('rateLabel', e.target.value)} placeholder="ex.: 110% do CDI" /></Field>
            <Field label="Taxa esperada (% a.a.)"><Input type="number" step="0.1" min={0} max={100} value={f.annualRate} onChange={(e) => set('annualRate', e.target.value)} /></Field>
            <Field label="Risco (1 a 5)"><Select value={f.risk} onChange={(e) => set('risk', e.target.value)}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</Select></Field>
            <Field label="Investimento mínimo"><MoneyInput value={f.minAmount} onChange={(v) => set('minAmount', v)} /></Field>
            <Field label="Prazo (dias)"><Input type="number" min={1} value={f.maturityDays} onChange={(e) => set('maturityDays', e.target.value)} /></Field>
            <Field label="Liquidez" className="sm:col-span-2"><Input value={f.liquidity} onChange={(e) => set('liquidity', e.target.value)} /></Field>
            <div className="sm:col-span-2"><Toggle label="Isento de IR para pessoa física" checked={!!f.taxExempt} onChange={(v) => set('taxExempt', v)} /></div>
          </> : <>
            <Field label="Tipo"><Input value={f.type} onChange={(e) => set('type', e.target.value)} placeholder="ex.: PET" /></Field>
            <Field label="Público"><Select value={f.audience} onChange={(e) => set('audience', e.target.value)}><option value="PF">PF</option><option value="PJ">PJ</option><option value="BOTH">PF e PJ</option></Select></Field>
            <Field label="Prêmio base mensal"><MoneyInput value={f.basePremium} onChange={(v) => set('basePremium', v)} /></Field>
            <Field label="Cobertura base"><MoneyInput value={f.baseCoverage} onChange={(v) => set('baseCoverage', v)} /></Field>
            <Field label="Coberturas (uma por linha)" className="sm:col-span-2"><TextArea value={f.coveragesText} onChange={(e) => set('coveragesText', e.target.value)} /></Field>
          </>}
          <Field label="Descrição" className="sm:col-span-2"><TextArea value={f.description || ''} maxLength={400} onChange={(e) => set('description', e.target.value)} /></Field>
        </>}
        {err && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{err}</p>}
      </div>
    </Modal>
  );
}

// ---------------- Parceiros ----------------
const PCAT: Record<string, string> = { BANK: 'Instituição bancária / BaaS', KYC: 'Provedor de KYC', CARD_PROCESSOR: 'Processadora de cartões', PAYMENTS: 'Provedor de pagamentos', INVESTMENTS: 'Instituição de investimentos', CREDIT: 'Instituição de crédito', INSURER: 'Seguradora', ACQUIRER: 'Adquirente' };
export function Partners() {
  const { user: me } = useAuth(); const q = useLoad<any[]>(() => get('/admin/partners')); const integ = useLoad(() => get('/integrations/status')); const { run, busy } = useAction(); const admin = isAdmin(me?.role); const dlg = useDialog();
  const [edit, setEdit] = useState<any>(null); const [err, setErr] = useState('');
  const save = async () => { if (edit.name.trim().length < 2) { setErr('Informe o nome do parceiro.'); return; } if (edit.status === 'HOMOLOGATED' && !(await dlg.confirm('Marcar como HOMOLOGADO declara que a integração real foi testada e aprovada com o parceiro. Confirmar?'))) return; setErr(''); const body = { name: edit.name, category: edit.category, status: edit.status, contact: edit.contact || undefined, notes: edit.notes || undefined }; run(async () => { if (edit.id) await patch(`/admin/partners/${edit.id}`, body); else await post('/admin/partners', body); setEdit(null); q.reload(); }, { key: 'save', ok: 'Parceiro salvo.' }); };
  return (<>
    <PageHead title="Parceiros e integrações" sub="Gestão de parceiros e situação real de cada integração." action={admin && <Btn icon={<Plus size={16} />} onClick={() => { setEdit({ name: '', category: 'BANK', status: 'PENDING_CREDENTIALS', contact: '', notes: '' }); setErr(''); }}>Novo parceiro</Btn>} />
    <div className="space-y-4">
      <Card pad={false} title="Parceiros cadastrados"><div className="px-2 pb-3"><Loadable q={q}>{(rows) => <Table rows={rows} empty="Nenhum parceiro." cols={[{ h: 'Parceiro', r: (p) => <><b className="font-medium">{p.name}</b>{p.contact && <><br /><span className="text-xs text-ink/55">{p.contact}</span></>}</> }, { h: 'Categoria', r: (p) => PCAT[p.category] || p.category }, { h: 'Situação', r: (p) => <StatusBadge s={p.status} /> }, { h: 'Observações', r: (p) => <span className="block max-w-xs text-xs text-ink/65">{p.notes || '—'}</span> },
        ...(admin ? [{ h: '', right: true, r: (p: any) => <span className="inline-flex gap-1"><Btn size="sm" variant="ghost" icon={<Pencil size={13} />} onClick={() => { setEdit({ ...p, contact: p.contact || '', notes: p.notes || '' }); setErr(''); }}>Editar</Btn><Btn size="sm" variant="ghost" loading={busy === p.id} icon={<Trash2 size={13} />} onClick={async () => { if (await dlg.confirm(`Excluir o parceiro ${p.name}?`, { danger: true })) run(async () => { await del(`/admin/partners/${p.id}`); q.reload(); }, { key: p.id, ok: 'Parceiro excluído.' }); }}>Excluir</Btn></span> }] : [])]} />}</Loadable></div></Card>
      <Card title="Situação técnica das integrações (lida do ambiente do servidor)"><Loadable q={integ}>{(d: any) => <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">{Object.entries(d.legend).map(([k, v]: any) => <p key={k} className="rounded-xl bg-tree-50 p-3 text-[12.5px] text-ink/75"><Badge color={k === 'LOCAL' ? 'green' : k === 'SANDBOX' ? 'blue' : k === 'HOMOLOGADA' ? 'gray' : 'gold'}>{k.replace(/_/g, ' ')}</Badge><span className="mt-1 block">{v}</span></p>)}</div>
        <Table rows={d.integrations} cols={[{ h: 'Área', r: (i) => <b className="font-medium">{i.area}</b> }, { h: 'Provedor', r: (i) => i.provider }, { h: 'Variável de ambiente', r: (i) => <code className="text-[11.5px]">{i.envVar}</code> }, { h: 'Situação', r: (i) => <Badge color="gold">{i.status.replace(/_/g, ' ')}</Badge> }, { h: 'Modo ativo', r: (i) => <Badge color={i.activeMode === 'SANDBOX' ? 'blue' : 'gold'}>{i.activeMode}</Badge> }, { h: 'Observação', r: (i) => <span className="block max-w-xs text-xs text-ink/65">{i.note}</span> }]} />
        <Notice>Integrações homologadas: <b>{d.homologated.length ? d.homologated.join(', ') : 'nenhuma até o momento'}</b>. Operações locais: {d.local.join(' · ')}.</Notice>
      </div>}</Loadable></Card>
    </div>
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Editar parceiro' : 'Novo parceiro'} footer={<><Btn variant="ghost" onClick={() => setEdit(null)}>Cancelar</Btn><Btn loading={busy === 'save'} onClick={save}>Salvar</Btn></>}>
      {edit && <div className="space-y-3.5"><Field label="Nome" error={err}><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} invalid={!!err} /></Field><Field label="Categoria"><Select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>{Object.entries(PCAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field label="Situação"><Select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>{['PENDING_CREDENTIALS', 'SANDBOX', 'HOMOLOGATED', 'DISABLED'].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</Select></Field><Field label="Contato (opcional)"><Input value={edit.contact} onChange={(e) => setEdit({ ...edit, contact: e.target.value })} /></Field><Field label="Observações (opcional)"><TextArea value={edit.notes} maxLength={400} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field></div>}
    </Modal>
  </>);
}

// ---------------- Solicitações ----------------
export function Requests() {
  const { user: me } = useAuth(); const q = useLoad(() => get('/admin/requests')); const { run, busy } = useAction(); const dlg = useDialog(); const [tab, setTab] = useState<'pos' | 'tickets'>('pos'); const [open, setOpen] = useState<string | null>(null); const [msg, setMsg] = useState('');
  const d: any = q.data; const ticket = d?.tickets.find((t: any) => t.id === open); const admin = isAdmin(me?.role);
  const reply = (close: boolean) => { if (!msg.trim()) return; run(async () => { await post(`/admin/tickets/${ticket.id}/reply`, { message: msg, close }); setMsg(''); q.reload(); if (close) setOpen(null); }, { key: close ? 'c' : 'm', ok: close ? 'Chamado respondido e encerrado.' : 'Resposta enviada.' }); };
  return (<>
    <PageHead title="Solicitações" sub="Pedidos de maquininhas e chamados de atendimento." />
    <Loadable q={q}>{(x: any) => (<>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'pos', label: 'Maquininhas', count: x.pos.filter((p: any) => p.status === 'REQUESTED').length }, { id: 'tickets', label: 'Chamados', count: x.tickets.filter((t: any) => t.status === 'OPEN').length }]} />
      {tab === 'pos' ? <Card pad={false}><div className="px-2 py-3"><Table rows={x.pos} empty="Nenhum pedido." cols={[{ h: 'Data', r: (r) => fmtDateTime(r.createdAt) }, { h: 'Comerciante', r: (r) => <b className="font-medium">{r.merchantName}</b> }, { h: 'Pedido', r: (r) => `${r.quantity}x ${r.model}` }, { h: 'Entrega', r: (r) => <span className="block max-w-xs text-xs">{r.address}</span> }, { h: 'Status', r: (r) => <StatusBadge s={r.status} /> },
        { h: '', right: true, r: (r) => r.status === 'REQUESTED' && admin ? <span className="inline-flex gap-1"><Btn size="sm" loading={busy === 'a' + r.id} onClick={() => run(async () => { await post(`/admin/pos/requests/${r.id}/decision`, { approve: true }); q.reload(); }, { key: 'a' + r.id, ok: 'Pedido aprovado; terminais vinculados.' })}>Aprovar</Btn><Btn size="sm" variant="ghost" loading={busy === 'r' + r.id} onClick={async () => { const note = await dlg.prompt('Informe o motivo da recusa do pedido.'); if (note) run(async () => { await post(`/admin/pos/requests/${r.id}/decision`, { approve: false, note }); q.reload(); }, { key: 'r' + r.id, ok: 'Pedido recusado.' }); }}>Recusar</Btn></span> : null }]} /></div></Card>
        : <Card pad={false}><div className="px-2 py-3"><Table rows={x.tickets} onRow={(t) => { setOpen(t.id); setMsg(''); }} empty="Nenhum chamado." cols={[{ h: 'Cliente', r: (t) => <><b className="font-medium">{t.userName}</b><br /><span className="text-xs text-ink/55">{t.userEmail}</span></> }, { h: 'Assunto', r: (t) => <>{t.subject}<br /><span className="text-xs text-ink/55">{t.category}</span></> }, { h: 'Atualizado', r: (t) => fmtDateTime(t.updatedAt) }, { h: 'Status', r: (t) => <StatusBadge s={t.status} /> }]} /></div></Card>}
    </>)}</Loadable>
    <Modal open={!!ticket} onClose={() => setOpen(null)} wide title={ticket?.subject || ''} footer={ticket && ticket.status !== 'CLOSED' && <><Btn variant="outline" loading={busy === 'c'} disabled={!msg.trim()} onClick={() => reply(true)}>Responder e encerrar</Btn><Btn loading={busy === 'm'} disabled={!msg.trim()} onClick={() => reply(false)}>Responder</Btn></>}>
      {ticket && <div className="space-y-3"><div className="space-y-2.5">{ticket.messages.map((m: any, i: number) => <div key={i} className={cx('max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm', m.fromStaff ? 'ml-auto bg-tree-800 text-white' : 'bg-tree-50 ring-1 ring-tree-100')}><p className={cx('mb-0.5 text-[11px] font-semibold', m.fromStaff ? 'text-gold-300' : 'text-tree-700')}>{m.fromStaff ? 'Equipe 33T Invest' : ticket.userName} · {fmtDateTime(m.createdAt)}</p><p className="whitespace-pre-wrap">{m.body}</p></div>)}</div>{ticket.status !== 'CLOSED' ? <TextArea value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={2000} placeholder="Escreva a resposta ao cliente" /> : <Notice>Chamado encerrado.</Notice>}</div>}
    </Modal>
  </>);
}

// ---------------- Relatórios ----------------
export function Reports() {
  const q = useLoad(() => get('/admin/reports'));
  const toast = useToast();
  const csv = (d: any) => exportCsv('relatorio-operacoes-tree.csv', [['Dia', 'Operações', 'Volume (R$)'], ...d.daily.map((r: any) => [r.day, r.count, (r.volume / 100).toFixed(2).replace('.', ',')])], toast);
  return (<>
    <PageHead title="Relatórios" sub="Volume diário, novos cadastros e origem das operações." action={q.data && <Btn variant="outline" onClick={() => csv(q.data)}>{EMBED ? 'Copiar CSV' : 'Exportar CSV'}</Btn>} />
    <Loadable q={q}>{(d: any) => { const last = d.daily.slice(-10); return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">{d.byMode.map((m: any) => <Stat key={m.mode} label={m.mode === 'LOCAL' ? 'Operações locais' : m.mode === 'SANDBOX' ? 'Operações em sandbox' : 'Integração não homologada'} value={brl(m.volume)} sub={`${m.count} operações`} icon={<ModeBadge mode={m.mode} />} />)}</div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Volume e quantidade — últimos dias com movimento">{last.length ? <><BarPairs labels={['Volume', 'Qtd. (escala relativa)']} data={(() => { const mv = Math.max(...last.map((r: any) => r.volume)), mc = Math.max(...last.map((r: any) => r.count)); return last.map((r: any) => ({ label: r.day.slice(8) + '/' + r.day.slice(5, 7), a: r.volume, b: Math.round((r.count / mc) * mv) })); })()} /></> : <p className="py-6 text-center text-sm text-ink/55">Sem movimento nos últimos 30 dias.</p>}</Card>
          <Card title="Novos cadastros — 30 dias" pad={false}><div className="px-2 pb-3"><Table rows={[...d.signups].reverse()} empty="Sem novos cadastros." cols={[{ h: 'Dia', r: (r) => fmtDate(r.day) }, { h: 'Cadastros', right: true, r: (r) => r.count }]} /></div></Card>
        </div>
        <Card title="Operações por dia — 30 dias" pad={false}><div className="px-2 pb-3"><Table rows={[...d.daily].reverse()} empty="Sem operações." cols={[{ h: 'Dia', r: (r) => fmtDate(r.day) }, { h: 'Operações', right: true, r: (r) => r.count }, { h: 'Volume', right: true, r: (r) => brl(r.volume) }]} /></div></Card>
      </div>); }}</Loadable>
  </>);
}

// ---------------- Auditoria ----------------
export function Audit() {
  const [qv, setQv] = useState(''); const [action, setAction] = useState(''); const q = useLoad<any[]>(() => get(`/admin/audit?limit=300${action ? `&action=${encodeURIComponent(action)}` : ''}`), [action]);
  return (<>
    <PageHead title="Logs de auditoria" sub="Trilha de ações de usuários e da equipe." />
    <Card pad={false}>
      <form className="flex flex-wrap gap-2 p-4" onSubmit={(e) => { e.preventDefault(); setAction(qv.trim()); }}><Input className="max-w-xs" placeholder="Filtrar por ação (ex.: LOGIN, KYC, ADMIN)" value={qv} onChange={(e) => setQv(e.target.value)} /><Btn type="submit" icon={<Search size={15} />}>Filtrar</Btn>{action && <Btn variant="ghost" onClick={() => { setQv(''); setAction(''); }}>Limpar</Btn>}</form>
      <div className="px-2 pb-3"><Loadable q={q}>{(rows) => <Table rows={rows} empty="Nenhum registro." cols={[{ h: 'Data', r: (l) => fmtDateTime(l.createdAt) }, { h: 'Ação', r: (l) => <code className="text-[11.5px] font-semibold">{l.action}</code> }, { h: 'Autor', r: (l) => <>{l.actorEmail || '—'}{l.actorRole && <span className="ml-1.5"><Badge color={l.actorRole === 'USER' ? 'gray' : 'gold'}>{l.actorRole}</Badge></span>}</> }, { h: 'Entidade', r: (l) => <span className="text-xs">{l.entity || '—'}{l.entityId ? ` · ${String(l.entityId).slice(0, 8)}` : ''}</span> }, { h: 'IP', r: (l) => <span className="text-xs">{l.ip || '—'}</span> }, { h: 'Detalhes', r: (l) => <span className="block max-w-xs truncate text-xs text-ink/60" title={l.metadata ? JSON.stringify(l.metadata) : ''}>{l.metadata ? JSON.stringify(l.metadata) : '—'}</span> }]} />}</Loadable></div>
    </Card>
  </>);
}
