import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, MemoryRouter } from 'react-router-dom';
import './index.css';
import { App } from './App';
import { AuthProvider } from './auth';
import { DialogProvider, ToastProvider } from './ui';
import { applyTheme, EMBED, getTheme } from './lib';

applyTheme(getTheme()); // aplica o tema salvo antes de renderizar

// PWA: registra o service worker apenas em produção servida por http(s) (ignora dev e a pré-visualização em arquivo).
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

// Embutida em um quadro (pré-visualização publicada), a página não controla a URL: usa roteamento em memória.
const Router: any = EMBED ? MemoryRouter : HashRouter;

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Router>
      <ToastProvider>
        <DialogProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </DialogProvider>
      </ToastProvider>
    </Router>
  </React.StrictMode>,
);
