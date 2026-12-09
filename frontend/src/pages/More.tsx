import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, KeyRound, LifeBuoy, LogOut, MessageSquarePlus, MonitorSmartphone, Plug, RotateCcw, Send, ShieldCheck, UserRound } from 'lucide-react';
import { del, get, IS_DEMO, patch, post, resetDemo } from '../api/client';
import { useAuth } from '../auth';
import { fmtDate, fmtDateTime, STATUS_LABEL } from '../lib';
import { Badge, Btn, Card, cx, Empty, Field, Input, Loadable, maskPhone, Modal, Notice, PageHead, Row, Select, StatusBadge, Table, TextArea, useAction, useDialog, useLoad, useToast } from '../ui';
import { QrSvg } from './Pay';
import { isFullName, isValidPhoneBR, passwordProblems } from '@shared/validators';

// ---------------- Atendimento ----------------
const CATS = [['CONTA', 'Conta'], ['PIX', 'Pix e pagamentos'], ['CARTAO', 'Cartões'], ['INVESTIMENTOS', 'Investimentos'], ['CREDITO', 'Crédito'], ['SEGUROS', 'Seguros'], ['MAQUININHA', 'Maquininhas'], ['OUTROS', 'Outros']];
const FAQ = [['Como faço um Pix?', 'Em “Pagar e transferir”, escolha Pix, informe a chave ou cole o código Copia e Cola, confira os dados e confirme.'], ['Como bloqueio meu cartão?', 'Em “Cartões”, selecione o cartão e toque em “Bloquear”. O desbloqueio é imediato pelo mesmo caminho.'], ['Quando recebo as vendas da maquininha?', 'Débito em D+1 e crédito em D+30 por parcela. Você pode antecipar em “Maquininhas › Recebíveis”.'], ['Meu cadastro foi para correção. O que fazer?', 'Abra “Verificação de identidade”, veja o motivo informado e reenvie o item indicado.']];
export function SupportPage() {
  const q = useLoad<any[]>(() => get('/support/tickets')); const { run, busy } = useAction();
  const [neo, setNeo] = useState(false); const [f, setF] = useState({ subject: '', category: 'CONTA', message: '' }); const [err, setErr] = useState<Record<string, string>>({}); const [open, setOpen] = useState<string | null>(null); const [msg, setMsg] = useState('');
  const create = () => { const er: Record<string, string> = {}; if (f.subject.trim().length < 4) er.subject = 'Descreva o assunto.'; if (f.message.trim().length < 10) er.message = 'Escreva ao menos 10 caracteres.'; setErr(er); if (Object.keys(er).length) return; run(async () => { const t = await post('/support/tickets', f); setNeo(false); setF({ subject: '', category: 'CONTA', message: '' }); await q.reload(); setOpen(t.id); }, { key: 'new', ok: 'Chamado aberto.' }); };
  const ticket = q.data?.find((t) => t.id === open);
  return (<>
    <PageHead title="Atendimento" sub="Central de ajuda e chamados com a equipe 33T Invest." action={<Btn icon={<MessageSquarePlus size={16} />} onClick={() => setNeo(true)}>Novo chamado</Btn>} />
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <Card title="Meus chamados" pad={false}><div className="px-2 pb-3"><Loadable q={q}>{(rows) => rows.length ? <Table rows={rows} onRow={(t) => { setOpen(t.id); setMsg(''); }} cols={[{ h: 'Assunto', r: (t) => <><b className="font-medium">{t.subject}</b><br /><span className="text-xs text-ink/55">{CATS.find((c) => c[0] === t.category)?.[1]} · {t.messages.length} mensagem(ns)</span></> }, { h: 'Atualizado', r: (t) => fmtDateTime(t.updatedAt) }, { h: 'Status', r: (t) => <StatusBadge s={t.status} /> }]} /> : <Empty icon={<LifeBuoy size={32} />} title="Nenhum chamado aberto">Precisa de ajuda? Abra um chamado e acompanhe por aqui.</Empty>}</Loadable></div></Card>
      <Card title="Perguntas frequentes"><div className="space-y-2">{FAQ.map(([qq, a]) => <details key={qq} className="rounded-xl bg-tree-50 px-3.5 py-2.5 ring-1 ring-tree-100"><summary className="text-[13.5px] font-medium text-tree-800">{qq}</summary><p className="mt-2 text-[13px] text-ink/70">{a}</p></details>)}</div></Card>
    </div>
    <Modal open={neo} onClose={() => setNeo(false)} title="Novo chamado" footer={<><Btn variant="ghost" onClick={() => setNeo(false)}>Cancelar</Btn><Btn loading={busy === 'new'} onClick={create}>Abrir chamado</Btn></>}>
      <div className="space-y-3.5"><Field label="Categoria"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field><Field label="Assunto" error={err.subject}><Input value={f.subject} maxLength={120} onChange={(e) => setF({ ...f, subject: e.target.value })} invalid={!!err.subject} /></Field><Field label="Mensagem" error={err.message}><TextArea value={f.message} maxLength={2000} onChange={(e) => setF({ ...f, message: e.target.value })} invalid={!!err.message} /></Field></div>
    </Modal>
    <Modal open={!!ticket} onClose={() => setOpen(null)} wide title={ticket?.subject || ''}>
      {ticket && <div><div className="mb-3 flex items-center gap-2"><StatusBadge s={ticket.status} /><span className="text-xs text-ink/55">Aberto em {fmtDateTime(ticket.createdAt)}</span></div>
        <div className="space-y-2.5">{ticket.messages.map((m: any) => <div key={m.id} className={cx('max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm', m.fromStaff ? 'bg-tree-50 text-ink ring-1 ring-tree-100' : 'ml-auto bg-tree-800 text-white')}><p className={cx('mb-0.5 text-[11px] font-semibold', m.fromStaff ? 'text-tree-700' : 'text-gold-300')}>{m.fromStaff ? 'Equipe 33T Invest' : 'Você'} · {fmtDateTime(m.createdAt)}</p><p className="whitespace-pre-wrap">{m.body}</p></div>)}</div>
        {ticket.status === 'CLOSED' ? <div className="mt-4"><Notice>Este chamado foi encerrado. Abra um novo chamado se precisar.</Notice></div> : <div className="mt-4 flex gap-2"><Input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Escreva uma mensagem" maxLength={2000} onKeyDown={(e) => e.key === 'Enter' && msg.trim() && run(async () => { await post(`/support/tickets/${ticket.id}/messages`, { message: msg }); setMsg(''); q.reload(); }, { key: 'msg' })} /><Btn loading={busy === 'msg'} disabled={!msg.trim()} icon={<Send size={15} />} onClick={() => run(async () => { await post(`/support/tickets/${ticket.id}/messages`, { message: msg }); setMsg(''); q.reload(); }, { key: 'msg' })}>Enviar</Btn></div>}
      </div>}
    </Modal>
  </>);
}

// ---------------- Notificações ----------------
export function NotificationsPage() {
  const q = useLoad<any[]>(() => get('/notifications')); const { run, loading } = useAction();
  return (<>
    <PageHead title="Notificações" action={<Btn variant="outline" loading={loading} disabled={!q.data?.some((n) => !n.readAt)} icon={<CheckCheck size={16} />} onClick={() => run(async () => { await post('/notifications/read-all'); q.reload(); }, { ok: 'Notificações marcadas como lidas.' })}>Marcar todas como lidas</Btn>} />
    <Card><Loadable q={q}>{(rows) => rows.length ? <ul className="divide-y divide-black/5">{rows.map((n) => <li key={n.id} className="flex gap-3 py-3"><span className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', n.readAt ? 'bg-black/15' : 'bg-gold-500')} /><div><p className="text-sm font-semibold">{n.title}</p><p className="text-[13px] text-ink/65">{n.body}</p><p className="mt-0.5 text-[11.5px] text-ink/45">{fmtDateTime(n.createdAt)}</p></div></li>)}</ul> : <Empty icon={<Bell size={32} />} title="Nenhuma notificação" />}</Loadable></Card>
  </>);
}

// ---------------- Perfil e segurança ----------------
export function ProfilePage() {
  const { user, reload, signOut } = useAuth(); const nav = useNavigate(); const toast = useToast(); const { run, busy } = useAction(); const dlg = useDialog();
  const [name, setName] = useState(user!.fullName); const [phone, setPhone] = useState(maskPhone(user!.phone)); const [perr, setPerr] = useState<Record<string, string>>({});
  const [pw, setPw] = useState({ current: '', next: '' }); const [pwErr, setPwErr] = useState<Record<string, string>>({});
  const [mfa, setMfa] = useState<any>(null); const [code, setCode] = useState(''); const [off, setOff] = useState(false);
  const sessions = useLoad<any[]>(() => get('/auth/sessions')); const integ = useLoad(() => get('/integrations/status'));
  const saveProfile = () => { const er: Record<string, string> = {}; if (!isFullName(name)) er.name = 'Informe nome e sobrenome.'; if (!isValidPhoneBR(phone)) er.phone = 'Informe DDD + número.'; setPerr(er); if (Object.keys(er).length) return; run(async () => { await patch('/me', { fullName: name, phone }); await reload(); }, { key: 'prof', ok: 'Dados atualizados.' }); };
  const savePw = () => { const er: Record<string, string> = {}; if (!pw.current) er.current = 'Informe a senha atual.'; const p = passwordProblems(pw.next); if (p) er.next = p; setPwErr(er); if (Object.keys(er).length) return; run(async () => { await post('/me/password', { currentPassword: pw.current, newPassword: pw.next }); setPw({ current: '', next: '' }); }, { key: 'pw', ok: 'Senha alterada.' }); };
  const codeOk = () => { if (code.length !== 6) { toast('err', 'O código tem 6 dígitos.'); return false; } return true; };
  return (<>
    <PageHead title="Perfil e segurança" sub="Seus dados, senha, verificação em duas etapas e sessões ativas." />
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={<span className="flex items-center gap-2"><UserRound size={16} className="text-gold-600" />Dados pessoais</span>}>
        <div className="space-y-3.5"><Field label="Nome completo" error={perr.name}><Input value={name} onChange={(e) => setName(e.target.value)} invalid={!!perr.name} /></Field><Field label="Telefone com DDD" error={perr.phone}><Input value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} invalid={!!perr.phone} /></Field>
          <div><Row k="CPF">{user!.cpfMasked}</Row><Row k="E-mail">{user!.email}</Row><Row k="Nascimento">{fmtDate(user!.birthDate)}</Row><Row k="KYC">{STATUS_LABEL[user!.kycStatus || ''] || '—'}</Row><Row k="Perfil de investidor">{user!.investorProfile || 'Não definido'}</Row></div>
          <Btn loading={busy === 'prof'} onClick={saveProfile}>Salvar alterações</Btn></div>
      </Card>
      <div className="space-y-4">
        <Card title={<span className="flex items-center gap-2"><KeyRound size={16} className="text-gold-600" />Alterar senha</span>}>
          <div className="space-y-3.5"><Field label="Senha atual" error={pwErr.current}><Input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} invalid={!!pwErr.current} /></Field><Field label="Nova senha" error={pwErr.next} hint="Mínimo de 8 caracteres, com maiúscula, minúscula, número e símbolo."><Input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} invalid={!!pwErr.next} /></Field><Btn variant="outline" loading={busy === 'pw'} onClick={savePw}>Alterar senha</Btn></div>
        </Card>
        <Card title={<span className="flex items-center gap-2"><ShieldCheck size={16} className="text-gold-600" />Verificação em duas etapas (MFA)</span>} action={<Badge color={user!.mfaEnabled ? 'green' : 'gray'}>{user!.mfaEnabled ? 'Ativa' : 'Inativa'}</Badge>}>
          <p className="mb-3 text-sm text-ink/65">Proteja seu acesso com um código temporário (TOTP) gerado por aplicativos como Google Authenticator ou Authy.</p>
          {user!.mfaEnabled ? <Btn variant="outline" onClick={() => { setOff(true); setCode(''); }}>Desativar</Btn> : <Btn loading={busy === 'setup'} onClick={() => run(async () => { setMfa(await post('/auth/mfa/setup')); setCode(''); }, { key: 'setup' })}>Ativar verificação em duas etapas</Btn>}
        </Card>
      </div>
      <Card title={<span className="flex items-center gap-2"><MonitorSmartphone size={16} className="text-gold-600" />Sessões ativas</span>} pad={false}><div className="px-2 pb-3"><Loadable q={sessions}>{(rows) => <Table rows={rows} cols={[{ h: 'Dispositivo', r: (s) => <span className="block max-w-56 truncate" title={s.userAgent}>{s.userAgent || 'Desconhecido'}</span> }, { h: 'Último acesso', r: (s) => fmtDateTime(s.lastSeenAt) }, { h: '', right: true, r: (s) => s.current ? <Badge color="green">Esta sessão</Badge> : <Btn size="sm" variant="ghost" loading={busy === s.id} onClick={() => run(async () => { await del(`/auth/sessions/${s.id}`); sessions.reload(); }, { key: s.id, ok: 'Sessão encerrada.' })}>Encerrar</Btn> }]} />}</Loadable></div></Card>
      <Card title={<span className="flex items-center gap-2"><Plug size={16} className="text-gold-600" />Integrações e ambiente</span>}>
        <Loadable q={integ}>{(d: any) => <div className="space-y-3"><div className="space-y-1.5 text-[12.5px] text-ink/70">{Object.entries(d.legend).map(([k, v]: any) => <p key={k}><Badge color={k === 'LOCAL' ? 'green' : k === 'SANDBOX' ? 'blue' : k === 'HOMOLOGADA' ? 'gray' : 'gold'}>{k.replace(/_/g, ' ')}</Badge> <span className="ml-1">{v}</span></p>)}</div>
          <div className="scroll-thin max-h-56 overflow-y-auto rounded-xl ring-1 ring-black/8"><table className="w-full text-left text-[12.5px]"><tbody>{d.integrations.map((i: any) => <tr key={i.area} className="border-b border-black/5 last:border-0"><td className="px-3 py-2"><b className="font-medium">{i.area}</b><br /><span className="text-ink/55">{i.provider} · {i.note}</span></td><td className="px-3 py-2 text-right"><Badge color={i.activeMode === 'SANDBOX' ? 'blue' : 'gold'}>{i.activeMode}</Badge></td></tr>)}</tbody></table></div></div>}</Loadable>
      </Card>
    </div>
    <div className="mt-5 flex flex-wrap gap-2"><Btn variant="outline" icon={<LogOut size={16} />} onClick={async () => { await signOut(); nav('/entrar', { replace: true }); }}>Sair da conta</Btn>{IS_DEMO && <Btn variant="ghost" icon={<RotateCcw size={16} />} onClick={async () => { if (await dlg.confirm('Restaurar os dados iniciais da pré-visualização? Tudo o que você criou será apagado.', { danger: true })) { await resetDemo(); await signOut(); nav('/entrar', { replace: true }); toast('ok', 'Dados da demonstração restaurados.'); } }}>Restaurar dados da demonstração</Btn>}</div>

    <Modal open={!!mfa} onClose={() => setMfa(null)} title="Ativar verificação em duas etapas" footer={<><Btn variant="ghost" onClick={() => setMfa(null)}>Cancelar</Btn><Btn loading={busy === 'en'} onClick={() => codeOk() && run(async () => { await post('/auth/mfa/enable', { code }); setMfa(null); await reload(); }, { key: 'en', ok: 'Verificação em duas etapas ativada.' })}>Ativar</Btn></>}>
      {mfa && <div className="space-y-3 text-center"><p className="text-sm text-ink/65">1. Leia o QR Code no aplicativo autenticador ou digite a chave manualmente.</p><QrSvg value={mfa.otpauthUrl} size={190} /><p className="break-all rounded-xl bg-tree-50 p-2.5 font-mono text-xs">{mfa.secret}</p>{mfa.sandbox && <Notice kind="sandbox">Sandbox: código atual para testes <b className="tabular tracking-widest">{mfa.sandbox.currentCode}</b> (muda a cada 30 s).</Notice>}<p className="text-sm text-ink/65">2. Informe o código de 6 dígitos gerado.</p><Input inputMode="numeric" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="tabular text-center text-lg tracking-[0.5em]" /></div>}
    </Modal>
    <Modal open={off} onClose={() => setOff(false)} title="Desativar verificação em duas etapas" footer={<><Btn variant="ghost" onClick={() => setOff(false)}>Cancelar</Btn><Btn variant="danger" loading={busy === 'off'} onClick={() => codeOk() && run(async () => { await post('/auth/mfa/disable', { code }); setOff(false); await reload(); }, { key: 'off', ok: 'Verificação em duas etapas desativada.' })}>Desativar</Btn></>}>
      <div className="space-y-3"><p className="text-sm text-ink/65">Informe o código atual do aplicativo autenticador para confirmar.</p><Input inputMode="numeric" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="tabular text-center text-lg tracking-[0.5em]" /><button className="text-[12.5px] text-sky-800 underline" onClick={() => run(async () => { const r = await get('/auth/mfa/sandbox-code'); if (r.currentCode) setCode(r.currentCode); }, { key: 'sb' })}>Sandbox: preencher com o código atual</button></div>
    </Modal>
  </>);
}
