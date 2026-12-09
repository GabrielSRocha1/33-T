import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { ArrowLeft, Barcode, Keyboard } from 'lucide-react';
import { Btn, Modal, Notice, TextArea } from '../ui';

// Leitor em TELA CHEIA do código de barras do boleto (Interleaved 2 of 5 / ITF, 44 dígitos),
// com entrada manual da linha digitável como alternativa. Usa a câmera traseira do dispositivo.
export function BarcodeScannerFullScreen({ open, onClose, onResult }: { open: boolean; onClose: () => void; onResult: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  const [manual, setManual] = useState(false);
  const [line, setLine] = useState('');
  // Mantém o callback num ref para o efeito da câmera depender só de `open` (evita reiniciar o stream a cada re-render do pai).
  const onResultRef = useRef(onResult);
  useEffect(() => { onResultRef.current = onResult; }, [onResult]);

  useEffect(() => {
    if (!open) return;
    setErr(''); setManual(false); setLine('');
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.ITF]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    const reader = new BrowserMultiFormatReader(hints);
    let controls: { stop: () => void } | null = null;
    let stopped = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) { setErr('Câmera não disponível neste navegador. Use “Digitar a linha digitável”.'); return; }
        const c = await reader.decodeFromVideoDevice(undefined, videoRef.current!, (result) => {
          if (stopped || !result) return;
          const text = result.getText().replace(/\D/g, '');
          // O código de barras do boleto tem 44 dígitos; ignora leituras parciais.
          if (text.length === 44) { stopped = true; c.stop(); onResultRef.current(text); }
        });
        controls = c;
        // Se a tela foi fechada durante a inicialização da câmera, encerra o stream recém-criado.
        if (stopped) c.stop();
      } catch (e: any) {
        setErr(e?.name === 'NotAllowedError' ? 'Permissão de câmera negada. Autorize o acesso ou use “Digitar a linha digitável”.' : 'Não foi possível acessar a câmera. Use “Digitar a linha digitável”.');
      }
    })();
    return () => { stopped = true; try { controls?.stop(); } catch { /* já parado */ } };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black" role="dialog" aria-modal="true" aria-label="Ler código de barras do boleto">
      {err
        ? <div className="flex h-full items-center justify-center px-8 text-center"><p className="max-w-xs text-sm text-white/70">{err}</p></div>
        : <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />}

      <div className="pointer-events-none absolute inset-0 flex flex-col">
        <div className="flex items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),1rem)]">
          <button type="button" aria-label="Voltar" onClick={onClose} className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/60"><ArrowLeft size={22} /></button>
          <span className="mx-auto -ml-11 flex items-center gap-2 rounded-full bg-black/45 px-4 py-2.5 text-[15px] font-medium text-white backdrop-blur"><Barcode size={18} />Centralize o código de barras</span>
        </div>

        {/* Moldura horizontal (código de barras) */}
        {!err && <div className="flex flex-1 items-center justify-center px-6"><div className="h-28 w-full max-w-md rounded-2xl border-2 border-white/80 shadow-[0_0_0_100vmax_rgba(0,0,0,0.35)]" /></div>}
        {err && <div className="flex-1" />}

        <div className="flex items-center gap-3 px-5 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-4">
          <button type="button" onClick={() => setManual(true)} className="pointer-events-auto flex h-12 flex-1 items-center gap-3 rounded-full bg-white px-5 text-left text-[15px] font-medium text-ink shadow-lg"><Keyboard size={20} className="shrink-0 text-ink/70" />Digitar a linha digitável</button>
        </div>
      </div>

      {/* Entrada manual: a linha digitável (47/48 dígitos) é passada adiante como está. */}
      <Modal open={manual} onClose={() => setManual(false)} title="Linha digitável" footer={<><Btn variant="ghost" onClick={() => setManual(false)}>Cancelar</Btn><Btn variant="gold" disabled={line.replace(/\D/g, '').length < 44} onClick={() => { const v = line.replace(/\D/g, ''); setManual(false); setLine(''); onResult(v); }}>Continuar</Btn></>}>
        <div className="space-y-2">
          <Notice>Digite ou cole os números do boleto (linha digitável de 47 dígitos ou conta de consumo de 48), ou o código de barras de 44 dígitos.</Notice>
          <TextArea value={line} onChange={(e) => setLine(e.target.value)} placeholder="00000.00000 00000.000000 00000.000000 0 00000000000000" className="tabular text-sm" />
        </div>
      </Modal>
    </div>,
    document.body,
  );
}
