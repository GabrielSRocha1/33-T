import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Barcode, Bell, CreditCard, Eye, EyeOff, Landmark, QrCode, Receipt, ScanFace, ScanLine, Send, TrendingUp, Wallet, Zap } from 'lucide-react';
import { get } from '../api/client';
import { useAuth } from '../auth';
import { brl, getAvatar, hideBalancesPref, monthLabel, STATUS_LABEL } from '../lib';
import { BarPairs, Btn, Card, cx, Empty, Loadable, Stat, useLoad } from '../ui';
import { ReceiptModal, TxList } from './Accounts';

// Ações primárias (destaque junto ao saldo) — todas apontam para fluxos JÁ existentes.
const PRIMARY = [
  { to: '/pagar?aba=pix', label: 'Pix', icon: Zap },
  { to: '/pagar?aba=ted', label: 'Transferir', icon: Send },
  { to: '/pagar?aba=boleto', label: 'Pagar', icon: Barcode },
  { to: '/receber', label: 'Receber', icon: QrCode },
];
// Atalhos secundários — reaproveitam rotas existentes, sem inventar funcionalidades.
const SHORTCUTS = [
  { to: '/pix-cartao', label: 'Pix c/ cartão', icon: ScanLine },
  { to: '/cartoes', label: 'Cartões', icon: CreditCard }, { to: '/investimentos', label: 'Investir', icon: TrendingUp },
  { to: '/credito', label: 'Crédito', icon: Landmark },
  { to: '/extrato', label: 'Extrato', icon: Receipt }, { to: '/contas', label: 'Contas', icon: Wallet },
];

// Iniciais do usuário para o avatar do cabeçalho.
const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';

export function HomePage() {
  const { user } = useAuth();
  const q = useLoad(() => get('/dashboard'));
  const [hide, setHide] = useState(hideBalancesPref()); const [open, setOpen] = useState<string | null>(null);
  const avatar = getAvatar(user?.id);
  const hour = new Date().getHours(); const hi = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const val = (c: number) => (hide ? 'R$ ••••••' : brl(c));
  return (
    <Loadable q={q}>{(d: any) => (
      <div className="space-y-5">
        {/* Cabeçalho personalizado: avatar + saudação + notificações */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {avatar ? <img src={avatar} alt="Sua foto de perfil" className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-gold-400/40" /> : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-tree-800 text-sm font-semibold text-gold-300 ring-2 ring-gold-400/40">{initials(user?.fullName)}</span>}
            <div><p className="text-sm text-ink/55">{hi},</p><h1 className="text-[20px] font-semibold leading-tight tracking-tight">{user?.fullName.split(' ')[0]}</h1></div>
          </div>
          <Link to="/notificacoes" className="relative rounded-xl bg-white p-2.5 text-tree-800 shadow-card ring-1 ring-black/5" aria-label={`Notificações (${d.unreadNotifications} não lidas)`}><Bell size={20} />{d.unreadNotifications > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-gold-500 px-1 text-[11px] font-bold text-tree-950">{d.unreadNotifications}</span>}</Link>
        </div>

        {d.kycStatus !== 'APPROVED' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gold-200/60 p-4 ring-1 ring-gold-300">
            <div className="flex items-center gap-3"><ScanFace size={26} className="text-gold-700" /><div><p className="text-sm font-semibold text-ink">Verificação de identidade: {STATUS_LABEL[d.kycStatus] || 'pendente'}</p><p className="text-[13px] text-ink/65">Conclua o KYC para abrir sua conta e liberar todos os serviços.</p></div></div>
            <Link to="/kyc"><Btn>Continuar</Btn></Link>
          </div>
        )}

        {/* Cartão de saldo + ações primárias integradas (padrão fintech) */}
        <div className="hero-bg overflow-hidden rounded-3xl p-5 text-white shadow-card lg:p-7">
          <div className="flex items-center justify-between"><p className="text-[12px] uppercase tracking-[0.2em] text-gold-300">Saldo total em conta</p><button onClick={() => setHide(!hide)} aria-label={hide ? 'Mostrar valores' : 'Ocultar valores'} className="rounded-lg p-1.5 text-gold-300 hover:bg-white/10">{hide ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
          <p className="tabular mt-1 text-[34px] font-semibold leading-tight lg:text-[40px]">{val(d.totalBalance)}</p>
          {d.accounts.length ? <div className="mt-4 grid gap-2 sm:grid-cols-2">{d.accounts.map((a: any) => <Link key={a.id} to="/extrato" className="flex items-center justify-between rounded-xl bg-white/8 px-3.5 py-2.5 text-sm ring-1 ring-white/10 hover:bg-white/12"><span className="flex items-center gap-2 text-white/85"><Wallet size={15} className="text-gold-300" />Conta {a.type} · {a.number}</span><span className="tabular font-medium">{val(a.balance)}</span></Link>)}</div>
            : <p className="mt-3 text-sm text-white/70">Você ainda não possui conta aberta. <Link to="/contas" className="font-semibold text-gold-300 underline">Abrir agora</Link></p>}
          <div className="gold-line my-4 opacity-50" />
          <div className="grid grid-cols-4 gap-2">{PRIMARY.map((x) => (
            <Link key={x.label} to={x.to} className="flex flex-col items-center gap-2 rounded-2xl bg-white/10 py-3 text-[12px] font-medium text-white ring-1 ring-white/10 transition hover:bg-white/20">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gold-400 text-tree-950"><x.icon size={18} /></span>{x.label}
            </Link>
          ))}</div>
        </div>

        {/* Atalhos secundários */}
        <div className="grid grid-cols-4 gap-2.5 lg:grid-cols-8">{SHORTCUTS.map((x) => (
          <Link key={x.label} to={x.to} className="flex flex-col items-center gap-2 rounded-2xl bg-white px-1 py-3.5 text-center text-[12px] font-medium text-ink shadow-card ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:ring-gold-400">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-tree-50 text-tree-700"><x.icon size={19} /></span>{x.label}
          </Link>
        ))}</div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link to="/investimentos"><Stat label="Investido" value={val(d.invested)} sub="Carteira atual" icon={<TrendingUp size={15} />} /></Link>
          <Link to="/cartoes"><Stat label="Cartões" value={d.cards} sub="Ativos e solicitados" icon={<CreditCard size={15} />} /></Link>
          <Link to="/credito"><Stat label="Crédito em aberto" value={val(d.creditOutstanding)} sub="Saldo devedor" icon={<Landmark size={15} />} /></Link>
        </div>

        <div className="grid gap-4 lg:grid-cols-5">
          <Card title="Entradas e saídas — 6 meses" className="lg:col-span-2">{d.accounts.length ? <BarPairs labels={['Entradas', 'Saídas']} data={d.cashflow.map((c: any) => ({ label: monthLabel(c.month), a: c.in, b: c.out }))} /> : <Empty title="Sem movimentações ainda." />}</Card>
          <Card title="Últimas movimentações" className="lg:col-span-3" action={<Link to="/extrato" className="text-[13px] font-medium text-tree-700 hover:underline">Ver extrato</Link>}><TxList items={d.recent} onOpen={setOpen} /></Card>
        </div>
        <ReceiptModal id={open} onClose={() => setOpen(null)} />
      </div>
    )}</Loadable>
  );
}
