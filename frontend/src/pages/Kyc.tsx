import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Camera, CheckCircle2, Circle, Clock, FileUp, ScanFace, ShieldAlert, Upload, XCircle } from 'lucide-react';
import { get, post } from '../api/client';
import { useAuth } from '../auth';
import { fileToBase64, fmtDateTime } from '../lib';
import { Btn, Card, cx, Loadable, Notice, PageHead, Row, StatusBadge, TextArea, useAction, useLoad, useToast } from '../ui';

type Shot = { dataBase64: string; mimeType: string; fileName: string };

// Reduz imagens grandes para JPEG (máx. 1280px) antes do envio.
async function shrink(file: File): Promise<Shot> {
  if (!file.type.startsWith('image/')) return { dataBase64: await fileToBase64(file), mimeType: file.type, fileName: file.name };
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Imagem inválida.')); i.src = url; });
    const k = Math.min(1, 1280 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return { dataBase64: c.toDataURL('image/jpeg', 0.82).split(',')[1], mimeType: 'image/jpeg', fileName: file.name.replace(/\.\w+$/, '') + '.jpg' };
  } finally { URL.revokeObjectURL(url); }
}
// Imagem sintética para testes quando não há câmera disponível (claramente identificada como sandbox).
function testImage(label: string): Shot {
  const c = document.createElement('canvas'); c.width = 480; c.height = 360; const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 480, 360); gr.addColorStop(0, '#06281E'); gr.addColorStop(1, '#125240'); g.fillStyle = gr; g.fillRect(0, 0, 480, 360);
  g.fillStyle = '#EBD79B'; g.beginPath(); g.arc(240, 150, 62, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(240, 330, 120, 90, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.fillText('IMAGEM DE TESTE — SANDBOX', 240, 34); g.font = '14px sans-serif'; g.fillText(label, 240, 56);
  return { dataBase64: c.toDataURL('image/jpeg', 0.8).split(',')[1], mimeType: 'image/jpeg', fileName: 'teste-sandbox.jpg' };
}

function useCamera() {
  const video = useRef<HTMLVideoElement>(null); const stream = useRef<MediaStream | null>(null);
  const [on, setOn] = useState(false); const [error, setError] = useState<string | null>(null);
  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setOn(false); };
  const start = async () => {
    setError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 } }, audio: false });
      setOn(true); requestAnimationFrame(() => { if (video.current) { video.current.srcObject = stream.current; video.current.play().catch(() => {}); } });
    } catch { setError('Não foi possível acessar a câmera neste dispositivo ou navegador. Envie uma foto ou use a imagem de teste.'); }
  };
  const snap = (): Shot | null => {
    const v = video.current; if (!v || !v.videoWidth) return null;
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d')!.drawImage(v, 0, 0);
    return { dataBase64: c.toDataURL('image/jpeg', 0.85).split(',')[1], mimeType: 'image/jpeg', fileName: 'captura.jpg' };
  };
  useEffect(() => stop, []);
  return { video, on, error, start, stop, snap };
}

function FilePick({ onPick, accept, label, capture }: { onPick: (s: Shot) => void; accept: string; label: string; capture?: boolean }) {
  const ref = useRef<HTMLInputElement>(null); const toast = useToast();
  return (<>
    <input ref={ref} type="file" accept={accept} {...(capture ? { capture: 'user' as any } : {})} className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (f.size > 12 * 1024 * 1024) { toast('err', 'Arquivo muito grande. O limite é de 5 MB.'); return; } try { const s = await shrink(f); if (s.dataBase64.length * 0.75 > 5 * 1024 * 1024) { toast('err', 'Arquivo muito grande. O limite é de 5 MB.'); return; } onPick(s); } catch (er: any) { toast('err', er?.message || 'Não foi possível ler o arquivo.'); } }} />
    <Btn variant="outline" icon={<Upload size={16} />} onClick={() => ref.current?.click()}>{label}</Btn>
  </>);
}

const STEPS = [
  { type: 'ID_FRONT', title: 'Documento — frente', desc: 'RG ou CNH. Foto nítida, sem reflexos, com todos os dados legíveis.', icon: FileUp },
  { type: 'ID_BACK', title: 'Documento — verso', desc: 'Verso do mesmo documento enviado na etapa anterior.', icon: FileUp },
  { type: 'SELFIE', title: 'Imagem facial (selfie)', desc: 'Rosto centralizado, boa iluminação, sem óculos escuros ou boné.', icon: Camera },
  { type: 'LIVENESS', title: 'Prova de vida', desc: 'Siga três movimentos simples para confirmar que é você, ao vivo.', icon: ScanFace },
];
const CHALLENGES = [['OLHAR', 'Olhe diretamente para a câmera'], ['VIRAR_ROSTO', 'Vire o rosto lentamente para a esquerda'], ['SORRIR', 'Sorria']];

export function KycPage() {
  const { reload: reloadMe } = useAuth();
  const q = useLoad(() => get('/kyc'));
  const refresh = async () => { await q.reload(); await reloadMe(); };
  return (<>
    <PageHead title="Verificação de identidade" sub="KYC — exigência regulatória para abrir sua conta com segurança." />
    <Loadable q={q}>{(k: any) => (
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {k.sandboxNotice && <Notice kind="sandbox">{k.sandboxNotice}</Notice>}
          {k.status === 'APPROVED' && <Card><div className="flex flex-col items-center gap-3 py-6 text-center"><BadgeCheck size={48} className="text-tree-600" /><h2 className="text-lg font-semibold">Identidade verificada</h2><p className="max-w-sm text-sm text-ink/60">Seu cadastro foi aprovado. Você já pode abrir e usar sua conta 33T Invest.</p><Link to="/contas"><Btn variant="gold" size="lg">Abrir minha conta</Btn></Link></div></Card>}
          {k.status === 'REJECTED' && <Card><div className="flex flex-col items-center gap-3 py-6 text-center"><XCircle size={48} className="text-red-600" /><h2 className="text-lg font-semibold">Cadastro não aprovado</h2><p className="max-w-sm text-sm text-ink/60">{k.reason || 'Não foi possível validar sua identidade.'}</p><Link to="/atendimento"><Btn variant="outline">Falar com o atendimento</Btn></Link></div></Card>}
          {k.status === 'IN_REVIEW' && <InReview k={k} refresh={refresh} />}
          {k.canEdit && <Wizard k={k} refresh={refresh} />}
        </div>
        <aside className="space-y-4">
          <Card title="Situação"><Row k="Status"><StatusBadge s={k.status} /></Row><Row k="Provedor">{k.provider} <span className="text-xs font-normal text-ink/50">({k.mode})</span></Row>{k.score != null && <Row k="Score (demonstrativo)">{k.score}/100</Row>}{k.faceMatch != null && <Row k="Biometria facial">{k.faceMatch}%</Row>}{k.submittedAt && <Row k="Enviado em">{fmtDateTime(k.submittedAt)}</Row>}{k.decidedAt && <Row k="Decisão em">{fmtDateTime(k.decidedAt)}</Row>}</Card>
          <Card title="Itens do cadastro"><ul className="space-y-2.5">{k.steps.map((s: any) => <li key={s.type} className="flex items-center gap-2.5 text-sm">{s.done ? <CheckCircle2 size={17} className="text-tree-600" /> : <Circle size={17} className="text-ink/25" />}{STEPS.find((x) => x.type === s.type)?.title}</li>)}</ul></Card>
          {k.history?.length > 0 && <Card title="Acompanhamento"><ol className="space-y-3">{[...k.history].reverse().map((h: any, i: number) => <li key={i} className="border-l-2 border-gold-400 pl-3 text-[13px]"><StatusBadge s={h.status} /><p className="mt-1 text-xs text-ink/55">{fmtDateTime(h.at)}</p>{h.reason && <p className="mt-0.5 text-ink/75">{h.reason}</p>}</li>)}</ol></Card>}
        </aside>
      </div>
    )}</Loadable>
  </>);
}

function InReview({ k, refresh }: { k: any; refresh: () => void }) {
  const { run, busy } = useAction(); const [reason, setReason] = useState('');
  const decide = (decision: string) => run(async () => { await post('/kyc/sandbox/decision', { decision, reason: reason || undefined }); await refresh(); }, { key: decision, ok: 'Resultado simulado aplicado.' });
  return (
    <Card>
      <div className="flex flex-col items-center gap-3 py-4 text-center"><Clock size={44} className="text-gold-600" /><h2 className="text-lg font-semibold">Cadastro em análise</h2><p className="max-w-sm text-sm text-ink/60">Recebemos seus documentos. A análise cadastral é feita pela equipe de compliance no painel administrativo — você será notificado do resultado.</p><Btn variant="outline" onClick={refresh}>Atualizar status</Btn></div>
      <div className="mt-4 rounded-2xl bg-sky-50 p-4 ring-1 ring-sky-200">
        <p className="text-[13px] font-semibold text-sky-900">Simular resultado (apenas sandbox)</p>
        <p className="mb-3 mt-1 text-[12.5px] text-sky-900/80">Para testar sem o painel administrativo, escolha o desfecho. Em produção, este recurso não existe.</p>
        <TextArea placeholder="Motivo (opcional — exibido ao cliente em reprovação ou correção)" value={reason} onChange={(e) => setReason(e.target.value)} className="!min-h-16 text-sm" />
        <div className="mt-3 flex flex-wrap gap-2"><Btn size="sm" loading={busy === 'APPROVED'} onClick={() => decide('APPROVED')}>Aprovar</Btn><Btn size="sm" variant="outline" loading={busy === 'CORRECTION_REQUESTED'} onClick={() => decide('CORRECTION_REQUESTED')}>Solicitar correção</Btn><Btn size="sm" variant="danger" loading={busy === 'REJECTED'} onClick={() => decide('REJECTED')}>Reprovar</Btn></div>
      </div>
    </Card>
  );
}

function Wizard({ k, refresh }: { k: any; refresh: () => void }) {
  const firstMissing = Math.max(0, STEPS.findIndex((s) => k.missing.includes(s.type)));
  const [step, setStep] = useState(k.missing.length ? firstMissing : 4);
  const { run, loading } = useAction(); const toast = useToast();
  const [shot, setShot] = useState<Shot | null>(null);
  const cam = useCamera();
  const [ch, setCh] = useState(0); const [manual, setManual] = useState(false);
  useEffect(() => { setShot(null); setCh(0); setManual(false); cam.stop(); /* eslint-disable-next-line */ }, [step]);
  const done = (t: string) => k.steps.find((s: any) => s.type === t)?.done;
  const s = STEPS[step];

  const send = () => {
    if (!shot) { toast('err', 'Selecione ou capture a imagem antes de enviar.'); return; }
    run(async () => {
      if (s.type === 'SELFIE') await post('/kyc/selfie', shot);
      else if (s.type === 'LIVENESS') await post('/kyc/liveness', { ...shot, challenges: CHALLENGES.map((c) => c[0]) });
      else await post('/kyc/documents', { ...shot, type: s.type });
      await refresh(); setStep(step + 1);
    }, { ok: 'Enviado com sucesso.' });
  };
  const capture = () => { const x = cam.snap(); if (!x) { toast('err', 'A câmera ainda não está pronta. Tente novamente.'); return; } setShot(x); cam.stop(); };
  const nextChallenge = () => { if (ch < CHALLENGES.length - 1) setCh(ch + 1); else { const x = cam.on ? cam.snap() : null; setShot(x || testImage('Prova de vida')); cam.stop(); setCh(CHALLENGES.length); } };

  return (
    <Card>
      {k.status === 'CORRECTION_REQUESTED' && <div className="mb-4"><Notice kind="warn"><b>Correção solicitada:</b> {k.reason} Reenvie o item indicado e conclua novamente.</Notice></div>}
      <ol className="mb-5 flex gap-1.5" aria-label="Etapas">{[...STEPS, { type: 'SUBMIT', title: 'Enviar' }].map((x, i) => (
        <li key={x.type} className="flex-1"><button onClick={() => setStep(i)} aria-current={i === step} className="w-full text-left"><span className={cx('block h-1.5 rounded-full', i === step ? 'bg-gold-500' : i < 4 && done(x.type) ? 'bg-tree-600' : 'bg-black/10')} /><span className={cx('mt-1.5 hidden text-[11px] sm:block', i === step ? 'font-semibold text-ink' : 'text-ink/50')}>{i + 1}. {x.title}</span></button></li>))}</ol>

      {step < 4 ? (<>
        <div className="mb-4 flex items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tree-50 text-tree-700"><s.icon size={22} /></span><div><h2 className="font-semibold">{s.title} {done(s.type) && <span className="ml-1 text-[12px] font-medium text-tree-700">· já enviado</span>}</h2><p className="text-sm text-ink/60">{s.desc}</p></div></div>

        {shot ? (
          <div className="overflow-hidden rounded-2xl bg-tree-950">{shot.mimeType.startsWith('image/') ? <img src={`data:${shot.mimeType};base64,${shot.dataBase64}`} alt="Pré-visualização do envio" className="mx-auto max-h-72 object-contain" /> : <p className="p-8 text-center text-sm text-white/80">{shot.fileName} (PDF)</p>}</div>
        ) : cam.on ? (
          <div className="relative overflow-hidden rounded-2xl bg-tree-950"><video ref={cam.video} playsInline muted className="mx-auto max-h-80 w-full -scale-x-100 object-cover" /><div className="pointer-events-none absolute inset-0 flex items-center justify-center"><div className="h-[70%] w-[46%] rounded-[50%] border-2 border-dashed border-gold-300/80" /></div>
            {s.type === 'LIVENESS' && <div className="absolute inset-x-0 bottom-0 bg-tree-950/75 p-3 text-center text-white"><p className="text-[11px] uppercase tracking-widest text-gold-300">Desafio {ch + 1} de {CHALLENGES.length}</p><p className="text-base font-semibold">{CHALLENGES[ch][1]}</p></div>}</div>
        ) : s.type === 'LIVENESS' && manual && ch < CHALLENGES.length ? (
          <div className="rounded-2xl bg-tree-50 p-6 text-center"><p className="text-[11px] uppercase tracking-widest text-tree-700">Desafio {ch + 1} de {CHALLENGES.length} · modo de teste</p><p className="text-base font-semibold">{CHALLENGES[ch][1]}</p></div>
        ) : (
          <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-black/12 p-6 text-center text-sm text-ink/55"><s.icon size={30} className="text-tree-600/50" />{step >= 2 ? 'Use a câmera do dispositivo ou envie uma foto.' : 'Envie uma foto ou PDF (JPG, PNG, WEBP ou PDF, até 5 MB).'}</div>
        )}
        {cam.error && <div className="mt-3"><Notice kind="warn">{cam.error}</Notice></div>}

        <div className="mt-4 flex flex-wrap gap-2">
          {shot ? (<><Btn loading={loading} onClick={send}>Enviar e continuar</Btn><Btn variant="ghost" onClick={() => { setShot(null); setCh(0); setManual(false); }}>Refazer</Btn></>)
            : s.type === 'LIVENESS' ? (cam.on || manual
              ? <Btn onClick={nextChallenge}>{ch < CHALLENGES.length - 1 ? 'Feito — próximo movimento' : 'Feito — concluir prova de vida'}</Btn>
              : <><Btn icon={<Camera size={16} />} onClick={cam.start}>Iniciar com a câmera</Btn><Btn variant="outline" onClick={() => setManual(true)}>Sem câmera — modo de teste (sandbox)</Btn></>)
            : step === 2 ? (cam.on ? <Btn icon={<Camera size={16} />} onClick={capture}>Capturar</Btn>
              : <><Btn icon={<Camera size={16} />} onClick={cam.start}>Abrir câmera</Btn><FilePick accept="image/*" capture label="Enviar foto" onPick={setShot} /><Btn variant="ghost" onClick={() => setShot(testImage('Selfie'))}>Imagem de teste (sandbox)</Btn></>)
            : <><FilePick accept="image/jpeg,image/png,image/webp,application/pdf" label="Selecionar arquivo" onPick={setShot} /><Btn variant="ghost" onClick={() => setShot(testImage(s.title))}>Imagem de teste (sandbox)</Btn></>}
          {done(s.type) && !shot && <Btn variant="ghost" onClick={() => setStep(step + 1)}>Manter o atual e avançar</Btn>}
        </div>
      </>) : (
        <div className="text-center">
          <ShieldAlert size={40} className="mx-auto text-gold-600" />
          <h2 className="mt-2 text-lg font-semibold">Revisar e enviar para análise</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink/60">Ao enviar, seus documentos e sua biometria serão analisados para validação de identidade e análise cadastral, conforme a LGPD.</p>
          {k.missing.length > 0 && <div className="mx-auto mt-4 max-w-md text-left"><Notice kind="warn">Ainda faltam: {k.missing.map((m: string) => STEPS.find((x) => x.type === m)?.title).join(', ')}.</Notice></div>}
          <Btn className="mt-5" size="lg" variant="gold" disabled={k.missing.length > 0} loading={loading} onClick={() => run(async () => { await post('/kyc/submit'); await refresh(); }, { ok: 'Cadastro enviado para análise.' })}>Enviar para análise</Btn>
        </div>
      )}
    </Card>
  );
}
