// Service worker: deixa o app funcionando offline (PWA).
// Estratégia: rede primeiro para arquivos do app (pega atualizações), com cache como reserva.
const CACHE = 'zera-edital-v29';
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/movimento.css', 'css/mov-paginas.css', 'css/mov-dados.css', 'css/tour.css',
  'js/app.js', 'js/store.js', 'js/utils.js', 'js/selectors.js', 'js/actions.js', 'js/cycle.js',
  'js/config.js', 'js/merge.js', 'js/nuvem.js', 'js/auth-nuvem.js', 'js/instalar.js',
  'js/cruzamento.js', 'js/cruzamentoModal.js', 'js/vinculosModal.js', 'js/dicas.js', 'js/tour.js',
  'js/importer.js', 'js/importModal.js', 'js/incidenciaModal.js',
  'js/posEdital.js', 'js/posEditalModal.js', 'js/situacaoEdital.js', 'js/backup.js', 'js/session.js', 'js/ui.js', 'js/movimento.js', 'js/charts.js',
  'js/pages/auth.js', 'js/pages/concursos.js', 'js/pages/dashboard.js', 'js/pages/edital.js',
  'js/pages/ciclo.js', 'js/pages/questoes.js', 'js/pages/estatisticas.js', 'js/pages/meta.js',
  'vendor/preact-htm.js', 'vendor/supabase.js', 'vendor/xlsx.full.min.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // 'reload' ignora o cache HTTP: a versão nova não pode ser montada com arquivos antigos.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // Só os caches deste app: outros sites do mesmo endereço (github.io) guardam os deles no mesmo lugar.
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('zera-edital-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const fontes = url.hostname.endsWith('googleapis.com') || url.hostname.endsWith('gstatic.com');
  if (url.origin !== location.origin && !fontes) return;
  // Endereços com parâmetros (?…) não são guardados: podem trazer dados de login e encheriam o cache.
  const guardar = fontes || !url.search;
  // 'no-cache' revalida com o servidor (304 se não mudou), evitando servir versão antiga do app.
  e.respondWith(
    (url.origin === location.origin ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req))
      .then((res) => {
        if (guardar && (res.ok || res.type === 'opaque')) {
          const copia = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copia));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => {
        if (r) return r;
        return req.mode === 'navigate' ? caches.match('index.html') : Response.error();
      })),
  );
});

// Aviso de fim do bloco (mostrado pelo app): tocar nele volta para o app.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((abas) => (abas.length ? abas[0].focus() : self.clients.openWindow('./'))),
  );
});
