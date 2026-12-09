import React, { useState } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, BarChart3, Bell, Building2, CreditCard, FileSearch, Handshake, Home, Inbox, Landmark, LayoutGrid, LifeBuoy, LogOut, Package, QrCode, Receipt, ScanLine, ScrollText, Settings, TrendingUp, User, Users, Wallet, Zap } from 'lucide-react';
import { IS_DEMO } from './api/client';
import { isStaff, useAuth } from './auth';
import { Brand, Btn, cx, Modal, Spinner } from './ui';
import { AdminLogin, Login, Recover, Register } from './pages/Auth';
import { HomePage } from './pages/Home';
import { KycPage } from './pages/Kyc';
import { AccountsPage, StatementPage } from './pages/Accounts';
import { PayPage, ReceivePage } from './pages/Pay';
import { PixCardPage, PaymentMethodsPage } from './pages/PixCard';
import { CardsPage, CardRequestWatcher } from './pages/Cards';
import { InvestPage } from './pages/Invest';
import { CreditPage } from './pages/Credit';
import { SettingsPage } from './pages/Settings';
import { NotificationsPage, ProfilePage, SupportPage } from './pages/More';
import * as Adm from './admin/Admin';
import { CreatorBar } from './Creator';

const NAV = [
  { to: '/inicio', label: 'Início', icon: Home }, { to: '/contas', label: 'Contas', icon: Wallet }, { to: '/extrato', label: 'Extrato', icon: Receipt },
  { to: '/pagar', label: 'Pagar e transferir', icon: ArrowLeftRight }, { to: '/pix-cartao', label: 'Pix com cartão', icon: ScanLine }, { to: '/receber', label: 'Receber', icon: QrCode }, { to: '/cartoes', label: 'Cartões', icon: CreditCard },
  { to: '/investimentos', label: 'Investimentos', icon: TrendingUp }, { to: '/credito', label: 'Crédito', icon: Landmark },
  { to: '/atendimento', label: 'Atendimento', icon: LifeBuoy }, { to: '/perfil', label: 'Perfil e segurança', icon: User }, { to: '/configuracoes', label: 'Configurações', icon: Settings },
];
// Navegação inferior (mobile): itens à esquerda e à direita do botão central "Pix".
// Os demais serviços permanecem acessíveis pelo botão "Mais" e pela sidebar.
const BOTTOM = [{ to: '/inicio', label: 'Início', icon: Home }, { to: '/pagar', label: 'Pagar', icon: ArrowLeftRight }];
const BOTTOM_RIGHT = [{ to: '/cartoes', label: 'Cartões', icon: CreditCard }];
const MENU_PATHS = ['/inicio', '/pagar', '/cartoes'];

const DemoStrip = () => null; // no build de pré-visualização, a faixa do Modo Criador fica no topo de todas as telas

function Shell() {
  const { user, signOut } = useAuth();
  const nav = useNavigate(); const loc = useLocation();
  const [more, setMore] = useState(false);
  const exit = async () => { await signOut(); nav('/entrar', { replace: true }); };
  const link = ({ isActive }: { isActive: boolean }) => cx('flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] transition', isActive ? 'bg-white/10 font-medium text-gold-300' : 'text-white/75 hover:bg-white/5 hover:text-white');
  return (
    <div className="flex min-h-full flex-col">
      <CardRequestWatcher />
      <DemoStrip />
      <div className="flex min-h-0 flex-1">
        <aside className="no-print hero-bg sticky top-0 hidden h-dvh w-64 shrink-0 flex-col px-4 py-6 lg:flex">
          <div className="px-2"><Brand size={38} /></div>
          <div className="gold-line my-5 opacity-60" />
          <nav className="scroll-thin flex-1 space-y-0.5 overflow-y-auto" aria-label="Navegação principal">{NAV.map((n) => <NavLink key={n.to} to={n.to} className={link}><n.icon size={18} />{n.label}</NavLink>)}</nav>
          <div className="mt-4 rounded-xl bg-white/5 p-3">
            <p className="truncate text-sm font-medium text-white">{user?.fullName}</p><p className="truncate text-xs text-white/55">{user?.email}</p>
            <button onClick={exit} className="mt-2.5 flex items-center gap-2 text-[13px] text-gold-300 hover:text-gold-200"><LogOut size={15} />Sair</button>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print hero-bg sticky top-0 z-30 flex items-center justify-between px-4 py-3 lg:hidden">
            <Brand size={30} />
            <div className="flex items-center gap-1">
              <NavLink to="/notificacoes" aria-label="Notificações" className="rounded-lg p-2 text-gold-300 hover:bg-white/10"><Bell size={20} /></NavLink>
              <button aria-label="Sair" onClick={exit} className="rounded-lg p-2 text-gold-300 hover:bg-white/10"><LogOut size={20} /></button>
            </div>
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-5 lg:px-8 lg:pb-10 lg:pt-8"><div key={(user?.id || "") + loc.pathname} className="anim-in"><Outlet /></div></main>
        </div>
      </div>
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-end border-t border-black/8 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Navegação inferior">
        {BOTTOM.map((n) => <NavLink key={n.to} to={n.to} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium', isActive ? 'text-tree-800' : 'text-ink/50')}><n.icon size={21} />{n.label}</NavLink>)}
        {/* Ação central destacada: Pix (usa o fluxo de pagamento existente) */}
        <Link to="/pagar?aba=pix" aria-label="Pix" className="flex flex-col items-center">
          <span className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-tree-800 text-gold-300 shadow-lg ring-4 ring-white transition active:scale-95"><Zap size={24} /></span>
          <span className="pb-1.5 pt-0.5 text-[10.5px] font-medium text-tree-800">Pix</span>
        </Link>
        {BOTTOM_RIGHT.map((n) => <NavLink key={n.to} to={n.to} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium', isActive ? 'text-tree-800' : 'text-ink/50')}><n.icon size={21} />{n.label}</NavLink>)}
        <button onClick={() => setMore(true)} className={cx('flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium', MENU_PATHS.includes(loc.pathname) ? 'text-ink/50' : 'text-tree-800')}><LayoutGrid size={21} />Mais</button>
      </nav>
      <Modal open={more} onClose={() => setMore(false)} title="Todos os serviços">
        <div className="grid grid-cols-3 gap-2.5">{NAV.map((n) => <NavLink key={n.to} to={n.to} onClick={() => setMore(false)} className={({ isActive }) => cx('flex flex-col items-center gap-2 rounded-2xl px-2 py-4 text-center text-[12px] font-medium ring-1', isActive ? 'bg-tree-800 text-white ring-tree-800' : 'bg-tree-50 text-tree-800 ring-tree-100')}><n.icon size={22} />{n.label}</NavLink>)}</div>
      </Modal>
    </div>
  );
}

const ADMIN_NAV = [
  { to: '/admin', label: 'Visão geral', icon: BarChart3, end: true }, { to: '/admin/usuarios', label: 'Usuários', icon: Users }, { to: '/admin/kyc', label: 'KYC', icon: FileSearch, roles: ['ADMIN', 'COMPLIANCE'] },
  { to: '/admin/contas', label: 'Contas PF/PJ', icon: Building2 }, { to: '/admin/operacoes', label: 'Operações', icon: ArrowLeftRight }, { to: '/admin/credito', label: 'Crédito', icon: Landmark },
  { to: '/admin/produtos', label: 'Produtos', icon: Package }, { to: '/admin/parceiros', label: 'Parceiros', icon: Handshake }, { to: '/admin/solicitacoes', label: 'Solicitações', icon: Inbox },
  { to: '/admin/relatorios', label: 'Relatórios', icon: BarChart3 }, { to: '/admin/auditoria', label: 'Auditoria', icon: ScrollText, roles: ['ADMIN', 'COMPLIANCE'] },
];
function AdminShell() {
  const { user, signOut } = useAuth(); const nav = useNavigate(); const loc = useLocation();
  const items = ADMIN_NAV.filter((n) => !n.roles || n.roles.includes(user!.role));
  const exit = async () => { await signOut(); nav('/admin/entrar', { replace: true }); };
  return (
    <div className="flex min-h-full flex-col bg-[#eef0ec]">
      <DemoStrip />
      <header className="no-print sticky top-0 z-30 bg-tree-950 text-white">
        <div className="flex items-center justify-between gap-3 px-4 py-3 lg:px-6">
          <Brand size={28} sub="Painel administrativo" />
          <div className="flex items-center gap-3 text-[13px]"><span className="hidden text-white/70 sm:inline">{user?.email} · <b className="text-gold-300">{user?.role}</b></span><Btn size="sm" variant="gold" onClick={exit} icon={<LogOut size={14} />}>Sair</Btn></div>
        </div>
        <nav className="scroll-thin flex gap-1 overflow-x-auto px-3 pb-2 lg:px-5" aria-label="Navegação administrativa">
          {items.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] transition', isActive ? 'bg-gold-400 font-semibold text-tree-950' : 'text-white/75 hover:bg-white/10')}><n.icon size={15} />{n.label}</NavLink>)}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-6"><div key={(user?.id || "") + loc.pathname} className="anim-in"><Outlet /></div></main>
    </div>
  );
}

function Guard({ staff, children }: { staff?: boolean; children: React.ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="hero-bg flex h-dvh items-center justify-center"><Spinner label="Carregando 33T Invest…" /></div>;
  if (!user) return <Navigate to={staff ? '/admin/entrar' : '/entrar'} replace />;
  if (staff && !isStaff(user)) return <Navigate to="/inicio" replace />;
  if (!staff && isStaff(user)) return <Navigate to="/admin" replace />;
  return <>{children}</>;
}
function Index() { const { user, ready } = useAuth(); if (!ready) return <div className="hero-bg flex h-dvh items-center justify-center"><Spinner label="Carregando 33T Invest…" /></div>; return <Navigate to={!user ? '/entrar' : isStaff(user) ? '/admin' : '/inicio'} replace />; }

export function App() {
  return (<>
    <CreatorBar />
    <Routes>
      <Route path="/" element={<Index />} />
      <Route path="/entrar" element={<Login />} />
      <Route path="/cadastro" element={<Register />} />
      <Route path="/recuperar" element={<Recover />} />
      <Route path="/admin/entrar" element={<AdminLogin />} />
      <Route element={<Guard><Shell /></Guard>}>
        <Route path="/inicio" element={<HomePage />} />
        <Route path="/kyc" element={<KycPage />} />
        <Route path="/contas" element={<AccountsPage />} />
        <Route path="/extrato" element={<StatementPage />} />
        <Route path="/pagar" element={<PayPage />} />
        <Route path="/pix-cartao" element={<PixCardPage />} />
        <Route path="/metodos-pagamento" element={<PaymentMethodsPage />} />
        <Route path="/receber" element={<ReceivePage />} />
        <Route path="/cartoes" element={<CardsPage />} />
        <Route path="/investimentos" element={<InvestPage />} />
        <Route path="/credito" element={<CreditPage />} />
        <Route path="/atendimento" element={<SupportPage />} />
        <Route path="/notificacoes" element={<NotificationsPage />} />
        <Route path="/perfil" element={<ProfilePage />} />
        <Route path="/configuracoes" element={<SettingsPage />} />
      </Route>
      <Route path="/admin" element={<Guard staff><AdminShell /></Guard>}>
        <Route index element={<Adm.Overview />} />
        <Route path="usuarios" element={<Adm.UsersPage />} />
        <Route path="kyc" element={<Adm.KycAdmin />} />
        <Route path="contas" element={<Adm.AccountsAdmin />} />
        <Route path="operacoes" element={<Adm.Operations />} />
        <Route path="credito" element={<Adm.CreditAdmin />} />
        <Route path="produtos" element={<Adm.Products />} />
        <Route path="parceiros" element={<Adm.Partners />} />
        <Route path="solicitacoes" element={<Adm.Requests />} />
        <Route path="relatorios" element={<Adm.Reports />} />
        <Route path="auditoria" element={<Adm.Audit />} />
      </Route>
      <Route path="*" element={<Index />} />
    </Routes>
  </>);
}
