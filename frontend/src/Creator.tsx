// MODO CRIADOR (apenas no build de pré-visualização): navegação livre por todas as telas, sem login.
// Troca de persona automática (cliente completo, cliente em análise, administrador) e mapa de telas.
import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Compass, Map as MapIcon, RotateCcw, ShieldCheck, UserRound, X } from 'lucide-react';
import { IS_DEMO, post, resetDemo, setTokens } from './api/client';
import { useAuth } from './auth';
import { cx, useToast } from './ui';

type Persona = 'ana' | 'bruno' | 'admin' | null;
export const PERSONAS: Record<string, { login: string; password: string; label: string }> = {
  ana: { login: 'ana@demo.tree', password: 'Tree@Demo2026', label: 'Cliente Ana (conta completa)' },
  bruno: { login: 'bruno@demo.tree', password: 'Tree@Demo2026', label: 'Cliente Bruno (KYC em análise)' },
  admin: { login: 'admin@tree.local', password: 'Admin@Tree2026', label: 'Administrador' },
};
const MAP: { group: string; persona: Persona; note: string; items: [string, string][] }[] = [
  { group: 'Aplicativo do cliente', persona: 'ana', note: 'Visão de uma cliente com conta PF e PJ, cartões, carteira, apólice e maquininhas.', items: [['Início', '/inicio'], ['Contas PF e PJ', '/contas'], ['Extrato', '/extrato'], ['Pix', '/pagar?aba=pix'], ['Transferência', '/pagar?aba=ted'], ['Boletos e contas', '/pagar?aba=boleto'], ['Agendados', '/pagar?aba=agendados'], ['Receber (QR Code)', '/receber'], ['Cartões', '/cartoes'], ['Investimentos', '/investimentos'], ['Crédito', '/credito'], ['Seguros', '/seguros'], ['Maquininhas', '/maquininhas'], ['Atendimento', '/atendimento'], ['Notificações', '/notificacoes'], ['Perfil e segurança', '/perfil'], ['KYC aprovado', '/kyc']] },
  { group: 'Cliente novo, ainda sem conta', persona: 'bruno', note: 'Como o aplicativo aparece antes da aprovação do cadastro.', items: [['KYC em análise', '/kyc'], ['Início sem conta', '/inicio'], ['Serviço bloqueado até o KYC', '/cartoes']] },
  { group: 'Entrada e cadastro', persona: null, note: 'Telas públicas, vistas por quem ainda não entrou.', items: [['Login', '/entrar'], ['Cadastro (abrir conta)', '/cadastro'], ['Recuperar senha', '/recuperar'], ['Login do painel', '/admin/entrar']] },
  { group: 'Painel administrativo', persona: 'admin', note: 'Área da equipe: gestão, análise e auditoria.', items: [['Visão geral', '/admin'], ['Usuários', '/admin/usuarios'], ['Análise de KYC', '/admin/kyc'], ['Contas PF/PJ', '/admin/contas'], ['Operações', '/admin/operacoes'], ['Crédito', '/admin/credito'], ['Produtos', '/admin/produtos'], ['Parceiros e integrações', '/admin/parceiros'], ['Solicitações', '/admin/solicitacoes'], ['Relatórios', '/admin/relatorios'], ['Auditoria', '/admin/auditoria']] },
];

export async function loginAs(persona: 'ana' | 'bruno' | 'admin') {
  const c = PERSONAS[persona];
  const attempt = async () => { const r = await post('/auth/login', { login: c.login, password: c.password }); if (!r?.accessToken) throw new Error('mfa'); return r; };
  setTokens(null);
  try { return await attempt(); } catch { await resetDemo(); return attempt(); } // senha/MFA alteradas no teste: restaura a demonstração
}

export function CreatorBar() {
  const { user, signIn } = useAuth(); const nav = useNavigate(); const loc = useLocation(); const toast = useToast();
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false);
  if (!IS_DEMO) return null;
  const current: Persona = !user ? null : user.email === PERSONAS.admin.login ? 'admin' : user.email === PERSONAS.bruno.login ? 'bruno' : user.email === PERSONAS.ana.login ? 'ana' : null;
  const go = async (persona: Persona, path: string) => {
    if (busy) return; setBusy(true);
    try { if (persona && persona !== current) await signIn(await loginAs(persona)); nav(path); setOpen(false); window.scrollTo?.(0, 0); }
    catch { toast('err', 'Não foi possível abrir esta tela. Use “Restaurar dados” e tente de novo.'); }
    finally { setBusy(false); }
  };
  const here = loc.pathname + loc.search;
  const tab = (p: Persona, label: string, path: string, Icon: any) => <button key={label} disabled={busy} onClick={() => go(p, path)} className={cx('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition', (p === 'admin') === (current === 'admin') && !!user ? 'bg-tree-950 text-gold-300' : 'bg-tree-950/10 text-tree-950 hover:bg-tree-950/20')}><Icon size={13} />{label}</button>;
  return (<>
    <div className="no-print bg-gold-400 px-3 py-2 text-tree-950">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
        <p className="text-[11.5px] font-medium leading-tight"><b>MODO CRIADOR</b> · navegue por todas as telas sem login · dados fictícios</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {tab(current === 'bruno' ? 'bruno' : 'ana', 'Cliente', '/inicio', UserRound)}
          {tab('admin', 'Painel', '/admin', ShieldCheck)}
          <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-full bg-tree-800 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-tree-700"><MapIcon size={13} />Mapa de telas</button>
        </div>
      </div>
    </div>
    <button onClick={() => setOpen(true)} aria-label="Abrir mapa de telas" className="no-print fixed bottom-[76px] right-3 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-b from-gold-300 to-gold-500 text-tree-950 shadow-lg ring-2 ring-white/70 lg:bottom-5 lg:right-5"><Compass size={22} /></button>
    {open && (
      <div className="fixed inset-0 z-[60] flex flex-col bg-tree-950 text-white" role="dialog" aria-modal="true" aria-label="Mapa de telas">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5">
          <div><p className="font-display text-xl tracking-[0.18em] gold-text">MAPA DE TELAS</p><p className="text-[12px] text-white/60">Toque em qualquer tela. O perfil certo é aberto automaticamente.</p></div>
          <button aria-label="Fechar mapa" onClick={() => setOpen(false)} className="rounded-full bg-white/10 p-2.5 hover:bg-white/20"><X size={20} /></button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-4 py-4">
          <div className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-2">
            {MAP.map((g) => (
              <section key={g.group} className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                <h2 className="text-[13px] font-semibold uppercase tracking-[0.16em] text-gold-300">{g.group}</h2>
                <p className="mb-3 mt-0.5 text-[12.5px] text-white/60">{g.note}</p>
                <div className="grid grid-cols-2 gap-2">{g.items.map(([label, path]) => { const active = here === path || (loc.pathname === path && !path.includes('?')); const on = active && g.persona === current; return (
                  <button key={label + path} disabled={busy} onClick={() => go(g.persona, path)} className={cx('rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition disabled:opacity-60', on ? 'bg-gold-400 text-tree-950' : 'bg-white/8 text-white ring-1 ring-white/10 hover:bg-white/15')}>{label}</button>); })}</div>
              </section>
            ))}
          </div>
          <div className="mx-auto mt-5 flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/5 p-4 text-[12.5px] text-white/70 ring-1 ring-white/10">
            <span>Tudo o que você alterar fica só nesta pré-visualização. Nenhuma instituição real é acionada.</span>
            <button disabled={busy} onClick={async () => { setBusy(true); try { await resetDemo(); await signIn(await loginAs('ana')); nav('/inicio'); setOpen(false); toast('ok', 'Dados da demonstração restaurados.'); } finally { setBusy(false); } }} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 font-semibold text-gold-300 hover:bg-white/20"><RotateCcw size={14} />Restaurar dados</button>
          </div>
        </div>
      </div>
    )}
  </>);
}
