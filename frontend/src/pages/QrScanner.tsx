import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import jsQR from 'jsqr';
import { ArrowLeft, FileText, Flashlight, FlashlightOff, Keyboard } from 'lucide-react';
import { Btn, Modal, Notice, TextArea } from '../ui';

// Leitor de QR Code Pix (reutilizado na aba Pix e na página "Fazer Pix com cartão").
// Fica em módulo próprio para evitar dependência circular entre Pay.tsx e PixCard.tsx.
export function QrScannerModal({ open, onClose, onResult }: { open: boolean; onClose: () => void; onResult: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null; let raf = 0; let stopped = false;
    const canvas = canvasRef.current!; const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = () => {
      const video = videoRef.current;
      if (!stopped && video && ctx && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
        if (found && found.data.trim()) { stopped = true; onResult(found.data.trim()); return; }
      }
      raf = requestAnimationFrame(tick);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) { setErr('Câmera não disponível neste navegador.'); return; }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
        const video = videoRef.current!; video.srcObject = stream; video.setAttribute('playsinline', 'true'); await video.play();
        raf = requestAnimationFrame(tick);
      } catch (e: any) {
        setErr(e?.name === 'NotAllowedError' ? 'Permissão de câmera negada. Autorize o acesso para escanear.' : 'Não foi possível acessar a câmera.');
      }
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [open, onResult]);
  useEffect(() => { if (open) setErr(''); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Escanear QR Code Pix">
      {err ? <Notice kind="sandbox">{err}</Notice> : (
        <div className="space-y-3 text-center">
          <div className="relative mx-auto aspect-square w-full max-w-[320px] overflow-hidden rounded-2xl bg-black ring-1 ring-black/10">
            <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
            <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-white/80" />
          </div>
          <p className="text-sm text-ink/60">Aponte a câmera para o QR Code Pix. A leitura é automática.</p>
        </div>
      )}
      <canvas ref={canvasRef} className="hidden" />
    </Modal>
  );
}

// Leitor de QR Code em TELA CHEIA (estilo câmera do app), com lanterna, leitura de
// imagem da galeria e entrada manual "Pix Copia e Cola".
export function QrScanFullScreen({ open, onClose, onResult }: { open: boolean; onClose: () => void; onResult: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [err, setErr] = useState('');
  const [torch, setTorch] = useState(false);
  const [torchable, setTorchable] = useState(false);
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState('');

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null; let raf = 0; let stopped = false;
    const canvas = canvasRef.current!; const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = () => {
      const video = videoRef.current;
      if (!stopped && video && ctx && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
        if (found && found.data.trim()) { stopped = true; onResult(found.data.trim()); return; }
      }
      raf = requestAnimationFrame(tick);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) { setErr('Câmera não disponível neste navegador. Use “Digitar Pix Copia e Cola”.'); return; }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
        const video = videoRef.current!; video.srcObject = stream; video.setAttribute('playsinline', 'true'); await video.play();
        const track = stream.getVideoTracks()[0]; trackRef.current = track;
        setTorchable(!!(track.getCapabilities?.() as any)?.torch);
        raf = requestAnimationFrame(tick);
      } catch (e: any) {
        setErr(e?.name === 'NotAllowedError' ? 'Permissão de câmera negada. Autorize o acesso ou use “Digitar Pix Copia e Cola”.' : 'Não foi possível acessar a câmera. Use “Digitar Pix Copia e Cola”.');
      }
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); trackRef.current = null; stream?.getTracks().forEach((t) => t.stop()); };
  }, [open, onResult]);

  useEffect(() => { if (open) { setErr(''); setTorch(false); setTorchable(false); setManual(false); setCode(''); } }, [open]);

  const toggleTorch = async () => {
    const track = trackRef.current; if (!track) return;
    try { const next = !torch; await track.applyConstraints({ advanced: [{ torch: next } as any] }); setTorch(next); } catch { /* lanterna indisponível */ }
  };
  // Lê um QR Code a partir de uma imagem escolhida na galeria.
  const onFile = async (file?: File | null) => {
    if (!file) return;
    try {
      const url = URL.createObjectURL(file); const img = new Image(); img.src = url;
      await img.decode(); URL.revokeObjectURL(url);
      const canvas = canvasRef.current!; const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const found = jsQR(data.data, data.width, data.height);
      if (found && found.data.trim()) onResult(found.data.trim()); else setErr('Nenhum QR Code encontrado nesta imagem.');
    } catch { setErr('Não foi possível ler a imagem selecionada.'); }
  };

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black" role="dialog" aria-modal="true" aria-label="Ler QR Code Pix">
      {/* Câmera (ou tela escura com mensagem) */}
      {err
        ? <div className="flex h-full items-center justify-center px-8 text-center"><p className="max-w-xs text-sm text-white/70">{err}</p></div>
        : <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />}

      {/* Sobreposições */}
      <div className="pointer-events-none absolute inset-0 flex flex-col">
        <div className="flex items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),1rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/60"><ArrowLeft size={22} /></button>
          <span className="mx-auto -ml-11 flex items-center gap-2 rounded-full bg-black/45 px-4 py-2.5 text-[15px] font-medium text-white backdrop-blur"><QrIcon />Aproxime para ler o QR Code</span>
        </div>

        {/* Moldura de leitura */}
        {!err && <div className="flex flex-1 items-center justify-center"><div className="h-60 w-60 rounded-3xl border-2 border-white/80 shadow-[0_0_0_100vmax_rgba(0,0,0,0.35)]" /></div>}
        {err && <div className="flex-1" />}

        {/* Controles inferiores */}
        <div className="flex items-center gap-3 px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-4">
          <button type="button" aria-label={torch ? 'Desligar lanterna' : 'Ligar lanterna'} disabled={!torchable} onClick={toggleTorch} className="pointer-events-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-ink shadow-lg transition disabled:opacity-45">{torch ? <Flashlight size={20} /> : <FlashlightOff size={20} />}</button>
          <button type="button" aria-label="Ler de uma imagem" onClick={() => fileRef.current?.click()} className="pointer-events-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-ink shadow-lg"><FileText size={20} /></button>
          <button type="button" onClick={() => setManual(true)} className="pointer-events-auto flex h-12 flex-1 items-center gap-3 rounded-full bg-white px-5 text-left text-[15px] font-medium text-ink shadow-lg"><Keyboard size={20} className="shrink-0 text-ink/70" />Digitar Pix Copia e Cola</button>
        </div>
      </div>

      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
      <canvas ref={canvasRef} className="hidden" />

      {/* Entrada manual */}
      <Modal open={manual} onClose={() => setManual(false)} title="Pix Copia e Cola" footer={<><Btn variant="ghost" onClick={() => setManual(false)}>Cancelar</Btn><Btn variant="gold" disabled={code.trim().length < 20} onClick={() => { const c = code.trim(); setManual(false); setCode(''); onResult(c); }}>Continuar</Btn></>}>
        <TextArea value={code} onChange={(e) => setCode(e.target.value)} placeholder="Cole aqui o código Pix Copia e Cola (00020126…)" className="font-mono text-xs" />
      </Modal>
    </div>,
    document.body,
  );
}

// Ícone de QR compacto para a pílula superior.
const QrIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden>
    <path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2" />
    <rect x="9" y="9" width="6" height="6" rx="1" />
  </svg>
);
