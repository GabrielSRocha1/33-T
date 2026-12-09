import puppeteer from 'puppeteer-core';
const URL0 = process.env.APP_URL; const OUT = process.env.OUT || '/tmp/shots'; const tag = process.env.TAG || 'demo';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
let pass = 0, fail = 0; const errors = [];
const ok = (c, l, x) => { if (c) { pass++; console.log('  ✓ ' + l); } else { fail++; console.log('  ✗ ' + l + (x ? ' → ' + x : '')); } };
async function newPage(w, h, mobile) { const p = await browser.newPage(); await p.setViewport({ width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, isMobile: !!mobile, hasTouch: !!mobile }); p.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); }); p.on('dialog', (d) => d.accept('Motivo de teste')); return p; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const go = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await sleep(650); };
const text = async (p) => { const t = await p.evaluate(() => document.body.innerText); return { includes: (x) => t.toLowerCase().includes(String(x).toLowerCase()), raw: t }; };
const clickText = async (p, t, sel = 'button, a', first = false) => { const done = await p.evaluate((t, sel, first) => { const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null && e.innerText.trim().replace(/\s+/g, ' ').includes(t)); const el = first ? els[0] : els[els.length - 1]; if (!el) return false; el.click(); return true; }, t, sel, first); await sleep(500); return done; };
const type = async (p, sel, v, idx = 0) => { const els = await p.$$(sel); await els[idx].click({ clickCount: 3 }); await els[idx].type(v, { delay: 4 }); };
const shot = (p, n) => p.screenshot({ path: `${OUT}/${tag}-${n}.png` });
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// ---------- 1. Cliente demo: todas as telas (mobile) ----------
console.log('▶ Cliente Ana — navegação mobile');
let p = await newPage(390, 844, true);
await p.goto(URL0, { waitUntil: 'networkidle0' }); await sleep(600);
ok((await text(p)).includes('Acesse sua conta'), 'tela de login renderiza');
await shot(p, 'm-01-login');
await clickText(p, 'Cliente Ana'); await clickText(p, 'Entrar', 'button[type=submit]'); await sleep(1200);
ok((await text(p)).includes('Saldo total em conta'), 'login leva ao dashboard');
await shot(p, 'm-02-inicio');
const routes = [['/contas', 'Chaves Pix'], ['/extrato', 'movimentação'], ['/pagar', 'Chave Pix do destinatário'], ['/pagar?aba=ted', 'Banco de destino'], ['/pagar?aba=boleto', 'Linha digitável'], ['/pagar?aba=agendados', 'Internet residencial'], ['/receber', 'Encomenda de bolo'], ['/cartoes', 'Limites e controles'], ['/investimentos', 'CDB Liquidez'], ['/credito', 'Empréstimo pessoal'], ['/seguros', 'Carta Verde'], ['/maquininhas', 'Minhas maquininhas'], ['/atendimento', 'limite do cartão'], ['/notificacoes', 'Bem-vinda'], ['/perfil', 'Sessões ativas'], ['/kyc', 'Identidade verificada']];
for (const [r, expect] of routes) { await go(p, r); const t = await text(p); const of = await overflow(p); ok(t.includes(expect) && of <= 1, `rota ${r} (overflow ${of}px)`, t.includes(expect) ? '' : 'texto ausente: ' + expect); }
for (const [r, n] of [['/cartoes', 'm-03-cartoes'], ['/investimentos', 'm-04-invest'], ['/seguros', 'm-05-seguros'], ['/maquininhas', 'm-06-pos'], ['/pagar', 'm-07-pagar']]) { await go(p, r); await shot(p, n); }
// Pix interno pela interface
await go(p, '/pagar'); await type(p, 'input[placeholder^="CPF, CNPJ"]', 'loja@exemplo.com'); await type(p, 'input[placeholder="R$ 0,00"]', '1234'); await clickText(p, 'Continuar'); await sleep(500);
ok((await text(p)).includes('Destinatário Sandbox'), 'Pix: confirmação mostra destinatário e natureza');
await clickText(p, 'Enviar Pix'); await sleep(700);
ok((await text(p)).includes('Operação concluída'), 'Pix: operação concluída'); await shot(p, 'm-08-pix-ok');
await clickText(p, 'Ver comprovante'); await sleep(600); ok((await text(p)).includes('Autenticação'), 'Pix: comprovante abre'); await shot(p, 'm-09-comprovante');
// Menu "Mais"
await go(p, '/inicio'); await clickText(p, 'Mais'); ok((await text(p)).includes('Todos os serviços'), 'menu Mais abre no mobile'); await shot(p, 'm-10-mais');
await p.close();

// ---------- 2. Desktop ----------
console.log('▶ Cliente Ana — desktop');
p = await newPage(1366, 860); await p.goto(URL0, { waitUntil: 'networkidle0' }); await sleep(500);
await clickText(p, 'Cliente Ana'); await clickText(p, 'Entrar', 'button[type=submit]'); await sleep(1200);
await shot(p, 'd-01-inicio');
for (const [r, n] of [['/investimentos', 'd-02-invest'], ['/credito', 'd-03-credito'], ['/cartoes', 'd-04-cartoes'], ['/maquininhas', 'd-05-pos']]) { await go(p, r); await shot(p, n); }
// simulação de crédito
await go(p, '/credito'); await clickText(p, 'Simular'); await sleep(600); ok((await text(p)).includes('Total a pagar'), 'crédito: simulação exibe CET e parcelas');
// cotação de seguro
await go(p, '/seguros'); await clickText(p, 'Seguro automotivo'); await clickText(p, 'Cotar e comparar'); await sleep(600); ok((await text(p)).includes('MENOR PREÇO'), 'seguros: cotação compara seguradoras'); await shot(p, 'd-06-cotacao');
await p.close();

// ---------- 3. Cadastro → verificação → KYC → conta (fluxo completo pela interface) ----------
console.log('▶ Novo cliente — cadastro, KYC e abertura de conta');
p = await newPage(390, 844, true); await p.goto(URL0, { waitUntil: 'networkidle0' }); await sleep(400);
await p.evaluate(() => sessionStorage.clear()); await go(p, '/cadastro');
const uniq = Date.now().toString().slice(-7); const rnd = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10));
const cpf = (() => { const d = rnd(9); for (const len of [9, 10]) { let s = 0; for (let i = 0; i < len; i++) s += d[i] * (len + 1 - i); const r = (s * 10) % 11; d.push(r === 10 ? 0 : r); } return d.join(''); })();
await clickText(p, 'Continuar', 'button[type=submit]'); ok((await text(p)).includes('CPF inválido'), 'cadastro: validação de campos vazios');
const inputs = 'form input';
await type(p, inputs, 'Carla Teste Interface', 0); await type(p, inputs, cpf, 1);
await p.$eval('input[type=date]', (e) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, '1991-04-12'); e.dispatchEvent(new Event('input', { bubbles: true })); });
await type(p, 'input[type=email]', `carla.${uniq}@exemplo.com`); await type(p, 'input[inputmode=tel]', '11987650000');
const pws = await p.$$('input[type=password]'); await pws[0].type('Senha@Forte1'); await pws[1].type('Senha@Forte1'); await p.click('input[type=checkbox]');
await clickText(p, 'Continuar', 'button[type=submit]'); await sleep(900);
let t = await text(p); ok(t.includes('Confirme seus contatos'), 'cadastro: segue para confirmação de contatos'); await shot(p, 'm-11-verificar');
const codes = await p.evaluate(() => [...document.querySelectorAll('b.tabular')].map((b) => b.innerText.trim()));
ok(codes.length === 2 && codes.every((c) => /^\d{6}$/.test(c)), 'verificação: códigos sandbox exibidos');
await type(p, 'input[autocomplete="one-time-code"]', codes[0], 0); await clickText(p, 'Confirmar', 'button', true); await sleep(700);
await type(p, 'input[autocomplete="one-time-code"]', codes[1], 0); await clickText(p, 'Confirmar'); await sleep(1300);
t = await text(p); ok(t.includes('Verificação de identidade'), 'após confirmar e-mail e telefone, usuário é direcionado ao KYC'); await shot(p, 'm-12-kyc');
for (let i = 0; i < 2; i++) { await clickText(p, 'Imagem de teste (sandbox)'); await clickText(p, 'Enviar e continuar'); await sleep(900); }
await clickText(p, 'Abrir câmera'); await sleep(1500); const camOn = await p.$('video'); ok(!!camOn, 'KYC: câmera abre para captura facial'); await shot(p, 'm-13-selfie');
if (camOn) { await clickText(p, 'Capturar'); } else { await clickText(p, 'Imagem de teste (sandbox)'); }
await clickText(p, 'Enviar e continuar'); await sleep(900);
await clickText(p, 'Iniciar com a câmera'); await sleep(1500);
if (!(await p.$('video'))) await clickText(p, 'Sem câmera');
await shot(p, 'm-14-prova-vida');
await clickText(p, 'Feito — próximo movimento'); await clickText(p, 'Feito — próximo movimento'); await clickText(p, 'Feito — concluir prova de vida'); await clickText(p, 'Enviar e continuar'); await sleep(900);
await clickText(p, 'Enviar para análise'); await sleep(900); t = await text(p); ok(t.includes('Cadastro em análise'), 'KYC: enviado para análise'); await shot(p, 'm-15-kyc-analise');
await clickText(p, 'Aprovar'); await sleep(900); t = await text(p); ok(t.includes('Identidade verificada'), 'KYC: aprovado (simulação sandbox)');
await clickText(p, 'Abrir minha conta'); await sleep(700); await clickText(p, 'Abrir conta PF'); await sleep(1000); t = await text(p); ok(t.includes('Conta Pessoa Física') && t.includes('Banco 000'), 'conta PF aberta pela interface');
await clickText(p, 'Abrir conta PJ'); await sleep(400); await type(p, 'input[placeholder="00.000.000/0000-00"]', '11444777000161');
const mi = await p.$$('[role=dialog] input'); await mi[1].type('Carla Comércio LTDA'); await mi[2].type('Loja da Carla'); await clickText(p, 'Abrir conta PJ', '[role=dialog] button'); await sleep(1000);
t = await text(p); ok(t.includes('Conta Pessoa Jurídica'), 'conta PJ aberta pela interface'); await shot(p, 'm-16-contas');
await p.close();

// ---------- 4. Painel administrativo ----------
console.log('▶ Painel administrativo');
p = await newPage(1366, 860); await p.goto(URL0, { waitUntil: 'networkidle0' }); await sleep(400); await p.evaluate(() => sessionStorage.clear()); await go(p, '/admin/entrar'); await sleep(300);
await clickText(p, 'Administrador'); await clickText(p, 'Entrar', 'button[type=submit]'); await sleep(1200);
ok((await text(p)).includes('Pendências'), 'login admin leva ao painel'); await shot(p, 'a-01-visao');
for (const [r, expect] of [['/admin/usuarios', 'Ana Beatriz'], ['/admin/kyc', 'Bruno Carvalho'], ['/admin/contas', 'Padaria Aurora'], ['/admin/operacoes', 'Origem'], ['/admin/credito', 'Capital de giro'], ['/admin/produtos', 'Tesouro Selic'], ['/admin/parceiros', 'Asaas'], ['/admin/solicitacoes', 'TREE-SMART'], ['/admin/relatorios', 'Operações por dia'], ['/admin/auditoria', 'LOGIN']]) { await go(p, r); const tt = await text(p); ok(tt.includes(expect), `rota ${r}`, 'texto ausente: ' + expect); }
await go(p, '/admin/kyc'); await shot(p, 'a-02-kyc'); await clickText(p, 'Bruno Carvalho', 'tr'); await sleep(700); await shot(p, 'a-03-kyc-detalhe');
await clickText(p, 'Aprovar', '[role=dialog] button'); await sleep(900); ok(!(await text(p)).includes('Bruno Carvalho'), 'admin: KYC aprovado sai da fila');
await go(p, '/admin/parceiros'); await shot(p, 'a-04-parceiros');
// cliente comum não entra no admin
await p.evaluate(() => sessionStorage.clear()); await go(p, '/admin/entrar'); await p.reload({ waitUntil: 'networkidle0' }); await sleep(400);
await type(p, 'input[autocomplete=username]', 'ana@demo.tree'); await type(p, 'input[type=password]', 'Tree@Demo2026'); await clickText(p, 'Entrar', 'button[type=submit]'); await sleep(1300);
ok((await text(p)).includes('restrito à equipe') || (await text(p)).includes('Painel administrativo'), 'cliente comum é barrado no acesso administrativo');
await p.close();

ok(errors.length === 0, `sem erros de JavaScript no console (${errors.length})`, errors.slice(0, 5).join(' | '));
console.log(`\nUI: ${pass} aprovados, ${fail} reprovados`);
await browser.close(); process.exit(fail ? 1 : 0);
