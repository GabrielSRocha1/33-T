/* 33T Invest — Service Worker (PWA)
   Estratégia:
   - /api/*  → somente rede (dados dinâmicos, nunca em cache)
   - navegações (HTML) → rede primeiro, com fallback ao app shell em cache (offline)
   - demais GET do mesmo domínio (JS/CSS/imagens) → cache primeiro, revalidando em segundo plano
   Troque a versão para invalidar o cache em novas publicações. */
const VERSION = 'v1';
const CACHE = `t33-${VERSION}`;
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/favicon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => {}),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;      // deixa requisições externas passarem
  if (url.pathname.startsWith('/api/')) return;         // API sempre na rede, nunca em cache

  // Navegações (carregar/atualizar a página): rede primeiro, cai no shell quando offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(request).then((r) => r || caches.match('/'))),
    );
    return;
  }

  // Assets estáticos: cache primeiro + revalidação em segundo plano (stale-while-revalidate).
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
