import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Mail, RotateCcw, ShieldCheck, Smartphone } from 'lucide-react';
import { ApiError, IS_DEMO, post, resetDemo } from '../api/client';
import { isStaff, useAuth } from '../auth';
import { Brand, Btn, Field, Input, maskCpf, maskPhone, Notice, useAction, useToast } from '../ui';
import { ageFrom, isFullName, isValidCPF, isValidEmail, isValidPhoneBR, passwordProblems } from '@shared/validators';

const SHOW_DEMO = IS_DEMO || (import.meta as any).env?.DEV || (import.meta as any).env?.VITE_SHOW_DEMO === 'true';

function Frame({ title, sub, children, back }: { title: string; sub?: string; children: React.ReactNode; back?: string }) {
  return (
    <div className="hero-bg flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-8">
        <div className="mb-7 flex flex-col items-center text-center">
          <Brand size={64} />
          <div className="gold-line mt-4 w-40" />
          <p className="mt-3 text-[11px] uppercase tracking-[0.28em] text-gold-300/80">Cultivando valor, colhendo resultados</p>
        </div>
        <div className="anim-in rounded-3xl bg-white p-6 shadow-2xl">
          {back && <Link to={back} className="mb-3 inline-flex items-center gap-1 text-[13px] text-tree-700 hover:underline"><ArrowLeft size={14} />Voltar</Link>}
          <h1 className="text-xl font-semibold text-ink">{title}</h1>
          {sub && <p className="mt-1 text-sm text-ink/60">{sub}</p>}
          <div className="mt-5">{children}</div>
        </div>
        <p className="mt-6 text-center text-[11px] text-white/45">33T Invest · plataforma financeira digital · ambiente de homologação</p>
      </div>
    </div>
  );
}

function PasswordInput(p: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...p} type={show ? 'text' : 'password'} className="pr-11" />
      <button type="button" aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink/50 hover:bg-black/5">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
    </div>
  );
}
const CodeInput = (p: { value: string; onChange: (v: string) => void; invalid?: boolean; id?: string }) => <Input id={p.id} invalid={p.invalid} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={p.value} onChange={(e) => p.onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} className="tabular text-center text-lg tracking-[0.5em]" />;

function LoginForm({ staff }: { staff?: boolean }) {
  const { signIn, signOut } = useAuth(); const nav = useNavigate(); const toast = useToast();
  const { run, loading } = useAction();
  const [login, setLogin] = useState(''); const [password, setPassword] = useState('');
  const [mfa, setMfa] = useState<string | null>(null); const [code, setCode] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<any>(null);

  const finish = async (session: any) => {
    const me = await signIn(session);
    if (staff && !isStaff(me)) { await signOut(); toast('err', 'Este acesso é restrito à equipe 33T Invest.'); return; }
    nav(isStaff(me) ? '/admin' : me.kycStatus === 'APPROVED' ? '/inicio' : '/kyc', { replace: true });
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (login.trim().length < 3) er.login = staff ? 'Informe o e-mail.' : 'Informe seu e-mail ou CPF.';
    if (!password) er.password = 'Informe a senha.';
    setErr(er); if (Object.keys(er).length) return;
    try {
      const r = await post('/auth/login', { login: login.trim(), password });
      if (r.mfaRequired) { setMfa(r.mfaToken); return; }
      await finish(r);
    } catch (e: any) {
      if (e instanceof ApiError && e.code === 'VERIFICATION_REQUIRED') { setPending(e.data); return; }
      toast('err', e?.message || 'Não foi possível entrar.');
    }
  };
  if (pending) return <VerifyContacts userId={pending.userId} emailDone={pending.emailVerified} phoneDone={pending.phoneVerified} onDone={finish} />;
  if (mfa) return (
    <form onSubmit={(e) => { e.preventDefault(); if (code.length !== 6) { setErr({ code: 'O código tem 6 dígitos.' }); return; } run(async () => finish(await post('/auth/mfa/login', { mfaToken: mfa, code }))); }} className="space-y-4">
      <Notice><b>Verificação em duas etapas.</b> Informe o código de 6 dígitos do seu aplicativo autenticador.</Notice>
      <Field label="Código de verificação" error={err.code}><CodeInput value={code} onChange={setCode} invalid={!!err.code} /></Field>
      <Btn type="submit" full size="lg" loading={loading} icon={<ShieldCheck size={18} />}>Confirmar</Btn>
      <Btn full variant="ghost" onClick={() => { setMfa(null); setCode(''); }}>Voltar ao login</Btn>
    </form>
  );
  const fill = (l: string, p: string) => { setLogin(l); setPassword(p); setErr({}); };
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label={staff ? 'E-mail corporativo' : 'E-mail ou CPF'} error={err.login}><Input autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} invalid={!!err.login} placeholder={staff ? 'voce@empresa.com' : 'seu@email.com ou 000.000.000-00'} /></Field>
      <Field label="Senha" error={err.password}><PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} invalid={!!err.password} /></Field>
      <Btn type="submit" full size="lg">Entrar</Btn>
      {!staff && <div className="flex items-center justify-between text-[13px]"><Link to="/recuperar" className="text-tree-700 hover:underline">Esqueci minha senha</Link><Link to="/cadastro" className="font-semibold text-tree-800 hover:underline">Abrir conta</Link></div>}
      {SHOW_DEMO && (
        <div className="rounded-xl bg-tree-50 p-3 ring-1 ring-tree-100">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-tree-700">Credenciais de demonstração (dados fictícios)</p>
          <div className="flex flex-wrap gap-2">
            {staff ? <Btn size="sm" variant="outline" onClick={() => fill('admin@tree.local', 'Admin@Tree2026')}>Administrador</Btn>
              : <><Btn size="sm" variant="outline" onClick={() => fill('ana@demo.tree', 'Tree@Demo2026')}>Cliente Ana (conta completa)</Btn><Btn size="sm" variant="outline" onClick={() => fill('bruno@demo.tree', 'Tree@Demo2026')}>Cliente Bruno (KYC em análise)</Btn></>}
          </div>
          {IS_DEMO && <button type="button" onClick={async () => { await resetDemo(); toast('ok', 'Dados da pré-visualização restaurados.'); }} className="mt-2.5 flex items-center gap-1.5 text-[12px] text-tree-700 hover:underline"><RotateCcw size={12} />Restaurar dados iniciais da demonstração</button>}
        </div>
      )}
      <div className="text-center text-[12px] text-ink/50">{staff ? <Link to="/entrar" className="hover:underline">Acesso de clientes</Link> : <Link to="/admin/entrar" className="hover:underline">Acesso da equipe (painel administrativo)</Link>}</div>
    </form>
  );
}
export const Login = () => <Frame title="Acesse sua conta" sub="Sua vida financeira em um só lugar."><LoginForm /></Frame>;
export const AdminLogin = () => <Frame title="Painel administrativo" sub="Acesso restrito à equipe autorizada."><LoginForm staff /></Frame>;

// Confirmação de e-mail e telefone (códigos de 6 dígitos).
function VerifyContacts({ userId, emailDone, phoneDone, sandbox, onDone }: { userId: string; emailDone?: boolean; phoneDone?: boolean; sandbox?: { emailCode?: string; phoneCode?: string }; onDone: (session: any) => Promise<void> }) {
  const { run, busy } = useAction();
  const [done, setDone] = useState({ EMAIL: !!emailDone, PHONE: !!phoneDone });
  const [codes, setCodes] = useState({ EMAIL: '', PHONE: '' });
  const [hint, setHint] = useState<{ EMAIL?: string; PHONE?: string }>({ EMAIL: sandbox?.emailCode, PHONE: sandbox?.phoneCode });
  const [err, setErr] = useState<Record<string, string>>({});
  const verify = (channel: 'EMAIL' | 'PHONE') => {
    if (codes[channel].length !== 6) { setErr({ [channel]: 'O código tem 6 dígitos.' }); return; }
    setErr({});
    run(async () => { const r = await post('/auth/verify', { userId, channel, code: codes[channel] }); setDone((d) => ({ ...d, [channel]: true })); if (r.session) await onDone(r.session); }, { key: channel, ok: channel === 'EMAIL' ? 'E-mail confirmado.' : 'Telefone confirmado.' });
  };
  const resend = (channel: 'EMAIL' | 'PHONE') => run(async () => { const r = await post('/auth/resend', { userId, channel }); setHint((h) => ({ ...h, [channel]: r.sandbox?.code })); }, { key: 'r' + channel, ok: 'Novo código enviado.' });
  const block = (channel: 'EMAIL' | 'PHONE', label: string, Icon: any) => (
    <div className="rounded-2xl p-4 ring-1 ring-black/8">
      <div className="mb-3 flex items-center justify-between"><span className="flex items-center gap-2 text-sm font-semibold"><Icon size={17} className="text-tree-700" />{label}</span>{done[channel] && <span className="flex items-center gap-1 text-[13px] font-medium text-tree-700"><CheckCircle2 size={16} />Confirmado</span>}</div>
      {!done[channel] && (<>
        {hint[channel] && <div className="mb-3"><Notice kind="sandbox">Sandbox: sem provedor de {channel === 'EMAIL' ? 'e-mail' : 'SMS'} configurado. Seu código é <b className="tabular tracking-widest">{hint[channel]}</b>.</Notice></div>}
        <Field error={err[channel]}><CodeInput value={codes[channel]} onChange={(v) => setCodes((c) => ({ ...c, [channel]: v }))} invalid={!!err[channel]} /></Field>
        <div className="mt-3 flex gap-2"><Btn full loading={busy === channel} onClick={() => verify(channel)}>Confirmar</Btn><Btn variant="outline" loading={busy === 'r' + channel} onClick={() => resend(channel)}>Reenviar</Btn></div>
      </>)}
    </div>
  );
  return <div className="space-y-3"><p className="text-sm text-ink/65">Enviamos códigos de 6 dígitos para confirmar seus contatos. Ao concluir, você seguirá para a verificação de identidade.</p>{block('EMAIL', 'Confirmar e-mail', Mail)}{block('PHONE', 'Confirmar telefone', Smartphone)}</div>;
}

export function Register() {
  const { signIn } = useAuth(); const nav = useNavigate();
  const { run, loading, errors: apiErr } = useAction();
  const [f, setF] = useState({ fullName: '', cpf: '', birthDate: '', email: '', phone: '', password: '', confirm: '', terms: false });
  const [err, setErr] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<any>(null);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const e = { ...apiErr, ...err };
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const er: Record<string, string> = {};
    if (!isFullName(f.fullName)) er.fullName = 'Informe nome e sobrenome.';
    if (!isValidCPF(f.cpf)) er.cpf = 'CPF inválido.';
    const age = ageFrom(f.birthDate); if (!f.birthDate || age < 0 || age > 120) er.birthDate = 'Informe uma data válida.'; else if (age < 18) er.birthDate = 'É necessário ter 18 anos ou mais.';
    if (!isValidEmail(f.email)) er.email = 'E-mail inválido.';
    if (!isValidPhoneBR(f.phone)) er.phone = 'Informe DDD + número.';
    const pp = passwordProblems(f.password); if (pp) er.password = pp;
    if (f.confirm !== f.password) er.confirm = 'As senhas não conferem.';
    if (!f.terms) er.terms = 'É necessário aceitar os termos para continuar.';
    setErr(er); if (Object.keys(er).length) return;
    run(async () => setCreated(await post('/auth/register', { fullName: f.fullName, cpf: f.cpf, birthDate: f.birthDate, email: f.email, phone: f.phone, password: f.password })));
  };
  if (created) return <Frame title="Confirme seus contatos" sub="Etapa 2 de 3 — depois, verificação de identidade."><VerifyContacts userId={created.userId} sandbox={created.sandbox} onDone={async (s) => { await signIn(s); nav('/kyc', { replace: true }); }} /></Frame>;
  return (
    <Frame title="Abra sua conta 33T Invest" sub="Etapa 1 de 3 — seus dados." back="/entrar">
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <Field label="Nome completo" error={e.fullName}><Input autoComplete="name" value={f.fullName} onChange={(x) => set('fullName', x.target.value)} invalid={!!e.fullName} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="CPF" error={e.cpf}><Input inputMode="numeric" value={f.cpf} onChange={(x) => set('cpf', maskCpf(x.target.value))} invalid={!!e.cpf} placeholder="000.000.000-00" /></Field>
          <Field label="Nascimento" error={e.birthDate}><Input type="date" value={f.birthDate} max={new Date().toISOString().slice(0, 10)} onChange={(x) => set('birthDate', x.target.value)} invalid={!!e.birthDate} /></Field>
        </div>
        <Field label="E-mail" error={e.email}><Input type="email" autoComplete="email" value={f.email} onChange={(x) => set('email', x.target.value)} invalid={!!e.email} /></Field>
        <Field label="Telefone com DDD" error={e.phone}><Input inputMode="tel" autoComplete="tel" value={f.phone} onChange={(x) => set('phone', maskPhone(x.target.value))} invalid={!!e.phone} placeholder="(11) 91234-5678" /></Field>
        <Field label="Senha" error={e.password} hint="Mínimo de 8 caracteres, com maiúscula, minúscula, número e símbolo."><PasswordInput autoComplete="new-password" value={f.password} onChange={(x) => set('password', x.target.value)} invalid={!!e.password} /></Field>
        <Field label="Confirmar senha" error={e.confirm}><PasswordInput autoComplete="new-password" value={f.confirm} onChange={(x) => set('confirm', x.target.value)} invalid={!!e.confirm} /></Field>
        <label className="flex items-start gap-2.5 text-[13px] text-ink/75"><input type="checkbox" checked={f.terms} onChange={(x) => set('terms', x.target.checked)} className="mt-0.5 h-4 w-4 accent-tree-800" /><span>Li e aceito os Termos de Uso e a Política de Privacidade (LGPD) da 33T Invest.{e.terms && <span role="alert" className="block text-xs text-red-700">{e.terms}</span>}</span></label>
        <Btn type="submit" full size="lg" loading={loading}>Continuar</Btn>
        <p className="text-center text-[13px] text-ink/60">Já tem conta? <Link to="/entrar" className="font-semibold text-tree-800 hover:underline">Entrar</Link></p>
      </form>
    </Frame>
  );
}

export function Recover() {
  const nav = useNavigate(); const { run, loading } = useAction();
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState(''); const [code, setCode] = useState(''); const [pw, setPw] = useState('');
  const [hint, setHint] = useState<string | undefined>(); const [err, setErr] = useState<Record<string, string>>({});
  const ask = (e: React.FormEvent) => { e.preventDefault(); if (!isValidEmail(email)) { setErr({ email: 'E-mail inválido.' }); return; } setErr({}); run(async () => { const r = await post('/auth/forgot', { email }); setHint(r.sandbox?.code); setStep(2); }); };
  const reset = (e: React.FormEvent) => { e.preventDefault(); const er: Record<string, string> = {}; if (code.length !== 6) er.code = 'O código tem 6 dígitos.'; const pp = passwordProblems(pw); if (pp) er.pw = pp; setErr(er); if (Object.keys(er).length) return; run(async () => { await post('/auth/reset', { email, code, newPassword: pw }); nav('/entrar', { replace: true }); }, { ok: 'Senha redefinida. Entre com a nova senha.' }); };
  return (
    <Frame title="Recuperar senha" sub={step === 1 ? 'Informe o e-mail cadastrado.' : 'Digite o código recebido e crie uma nova senha.'} back="/entrar">
      {step === 1 ? (
        <form onSubmit={ask} className="space-y-4" noValidate>
          <Field label="E-mail" error={err.email}><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!err.email} /></Field>
          <Btn type="submit" full size="lg" loading={loading} icon={<KeyRound size={17} />}>Enviar código</Btn>
        </form>
      ) : (
        <form onSubmit={reset} className="space-y-4" noValidate>
          {hint ? <Notice kind="sandbox">Sandbox: sem provedor de e-mail configurado. Seu código é <b className="tabular tracking-widest">{hint}</b>.</Notice> : <Notice>Se o e-mail estiver cadastrado, o código foi enviado.</Notice>}
          <Field label="Código" error={err.code}><CodeInput value={code} onChange={setCode} invalid={!!err.code} /></Field>
          <Field label="Nova senha" error={err.pw} hint="Mínimo de 8 caracteres, com maiúscula, minúscula, número e símbolo."><PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} invalid={!!err.pw} autoComplete="new-password" /></Field>
          <Btn type="submit" full size="lg" loading={loading}>Redefinir senha</Btn>
        </form>
      )}
    </Frame>
  );
}
