import puppeteer from 'puppeteer-core';
const MODE = process.env.MODE; // 'file' | 'frame'
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 160)); });
await p.goto(MODE === 'frame' ? 'http://localhost:8765/index.html' : 'file:///home/claude/tree/frontend/dist-preview/index.html', { waitUntil: 'networkidle0' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); await sleep(1500);
const f = MODE === 'frame' ? p.frames().find((x) => x.url().includes('app.html')) : p.mainFrame();
let pass = 0, fail = 0; const ok = (c, l) => { c ? pass++ : fail++; if (!c) console.log('  ✗ ' + l); };
const txt = async () => (await f.evaluate(() => document.body.innerText)).toLowerCase();
const click = async (t, sel = 'button, a') => { const r = await f.evaluate((t, sel) => { const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null && e.innerText.trim().replace(/\s+/g, ' ') === t); const el = els[els.length - 1]; if (!el) return false; el.click(); return true; }, t, sel); await sleep(650); return r; };
let t = await txt();
ok(t.includes('modo criador') && t.includes('saldo total em conta'), 'abre direto no aplicativo, sem login');
await p.screenshot({ path: `/tmp/shots/creator-${MODE}-1-inicio.png` });
await click('Mapa de telas'); ok((await txt()).includes('mapa de telas') && (await txt()).includes('painel administrativo'), 'mapa de telas abre');
await p.screenshot({ path: `/tmp/shots/creator-${MODE}-2-mapa.png` });
const groups = { 'Aplicativo do cliente': [['Início', 'saldo total'], ['Contas PF e PJ', 'chaves pix'], ['Extrato', 'movimentação'], ['Pix', 'chave pix do destinatário'], ['Transferência', 'banco de destino'], ['Boletos e contas', 'linha digitável'], ['Agendados', 'internet residencial'], ['Receber (QR Code)', 'nova cobrança'], ['Cartões', 'limites e controles'], ['Investimentos', 'cdb liquidez'], ['Crédito', 'empréstimo pessoal'], ['Seguros', 'carta verde'], ['Maquininhas', 'minhas maquininhas'], ['Atendimento', 'perguntas frequentes'], ['Notificações', 'bem-vinda'], ['Perfil e segurança', 'sessões ativas'], ['KYC aprovado', 'identidade verificada']],
  'Cliente novo': [['KYC em análise', 'cadastro em análise'], ['Início sem conta', 'verificação de identidade: em análise'], ['Serviço bloqueado até o KYC', 'conclua a verificação']],
  'Entrada': [['Login', 'acesse sua conta'], ['Cadastro (abrir conta)', 'abra sua conta tree'], ['Recuperar senha', 'recuperar senha'], ['Login do painel', 'acesso restrito']],
  'Painel': [['Visão geral', 'pendências'], ['Usuários', 'ana beatriz'], ['Análise de KYC', 'bruno carvalho'], ['Contas PF/PJ', 'padaria aurora'], ['Operações', 'origem'], ['Crédito', 'capital de giro'], ['Produtos', 'tesouro selic'], ['Parceiros e integrações', 'asaas'], ['Solicitações', 'tree-smart'], ['Relatórios', 'operações por dia'], ['Auditoria', 'login']] };
let first = true;
for (const [g, items] of Object.entries(groups)) for (const [label, expect] of items) {
  if (!first) await click('Abrir mapa de telas', 'button[aria-label]') || await f.evaluate(() => document.querySelector('button[aria-label="Abrir mapa de telas"]').click()); 
  first = false; await sleep(300);
  await f.evaluate((label, g) => { const sec = [...document.querySelectorAll('[aria-label="Mapa de telas"] section')].find((x) => x.querySelector('h2').innerText.toLowerCase().startsWith(g.toLowerCase())); const el = [...sec.querySelectorAll('button')].find((e) => e.innerText.trim() === label); el && el.click(); }, label, g);
  await sleep(1500); t = await txt(); ok(t.includes(expect), `${g} › ${label} (esperado: ${expect})`);
  if (['Análise de KYC', 'KYC em análise', 'Cadastro (abrir conta)'].includes(label)) await p.screenshot({ path: `/tmp/shots/creator-${MODE}-${label.replace(/\W+/g, '_')}.png` });
}
// alternância rápida pela faixa superior
await click('Cliente'); await sleep(900); ok((await txt()).includes('saldo total'), 'botão “Cliente” volta ao aplicativo');
await click('Painel'); await sleep(900); ok((await txt()).includes('pendências'), 'botão “Painel” abre a área administrativa');
ok(errs.length === 0, 'sem erros de JavaScript: ' + errs.slice(0, 3).join(' | '));
console.log(`CRIADOR [${MODE}]: ${pass} aprovados, ${fail} reprovados`); await b.close();
