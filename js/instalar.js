// Instalar o app na tela inicial (PWA): convite dispensável, item no menu da conta e passo a passo no iPhone.

import { html, useEffect, useState } from '../vendor/preact-htm.js';
import { Icon, Logo, Modal, toast } from './ui.js';

const LS_DISPENSADO = 'ze:instalar-dispensado';

const ua = navigator.userAgent;
const ehIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ehAndroid = /Android/.test(ua);

const lerDispensado = () => {
  try {
    return !!localStorage.getItem(LS_DISPENSADO);
  } catch {
    return false;
  }
};

const estado = {
  evento: null, // beforeinstallprompt guardado (Chrome, Edge, Samsung…)
  instalado: false,
  dispensado: lerDispensado(),
  ajuda: false,
};
const ouvintes = new Set();
function mudar(patch) {
  Object.assign(estado, patch);
  ouvintes.forEach((fn) => fn());
}

// O navegador pode avisar cedo: os ouvintes são registrados já na carga do módulo.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  mudar({ evento: e, instalado: false });
});
window.addEventListener('appinstalled', () => {
  mudar({ evento: null, instalado: true, ajuda: false });
  toast('App instalado! Procure o Zera Edital na tela inicial.');
});

const abertoComoApp = () =>
  navigator.standalone === true || ['standalone', 'fullscreen', 'minimal-ui'].some((m) => window.matchMedia(`(display-mode: ${m})`).matches);

function dispensar() {
  try {
    localStorage.setItem(LS_DISPENSADO, '1');
  } catch {}
  mudar({ dispensado: true });
}

async function instalar() {
  const { evento } = estado;
  if (!evento) return mudar({ ajuda: true });
  mudar({ evento: null }); // cada evento só pode ser usado uma vez
  evento.prompt();
  const { outcome } = await evento.userChoice;
  if (outcome === 'dismissed') dispensar();
}

function useInstalar() {
  const [, setN] = useState(0);
  useEffect(() => {
    const fn = () => setN((n) => n + 1);
    ouvintes.add(fn);
    return () => ouvintes.delete(fn);
  }, []);
  // Celular sem o evento (iPhone, Firefox) ainda pode instalar pelo menu do navegador.
  const possivel = !abertoComoApp() && !estado.instalado && (!!estado.evento || ehIOS || ehAndroid);
  return { ...estado, possivel };
}

/** Item "Instalar app" do menu da conta. */
export function ItemInstalar() {
  const { possivel } = useInstalar();
  return possivel ? html`<button onClick=${instalar}><${Icon} name="download" /> Instalar app</button>` : null;
}

/** Faixa de convite no topo (só no celular/tablet) e a janela com o passo a passo. */
export function ConviteInstalar() {
  const { possivel, evento, dispensado, ajuda } = useInstalar();
  const mostrar = possivel && !dispensado && (evento || ehIOS);
  return html`
    ${mostrar && html`<aside class="convite-instalar" aria-label="Instalar o aplicativo">
      <${Logo} size=${30} />
      <p><b>Instale o Zera Edital</b><small>Abre até sem internet.</small></p>
      <button class="btn btn-primario" onClick=${instalar}>${evento ? 'Instalar' : 'Como fazer'}</button>
      <button class="btn-icone" onClick=${dispensar} aria-label="Dispensar convite"><${Icon} name="x" /></button>
    </aside>`}
    ${ajuda && html`<${AjudaInstalar} onClose=${() => mudar({ ajuda: false })} />`}`;
}

function AjudaInstalar({ onClose }) {
  return html`<${Modal} title="Instalar na tela inicial" onClose=${onClose}
    footer=${html`<button class="btn btn-primario" onClick=${onClose}>Entendi</button>`}>
    ${ehIOS
      ? html`<ol class="passos">
          <li>Toque em <b>Compartilhar</b> <${Icon} name="share" /> na barra do navegador. Se não aparecer, toque antes em <b>•••</b>.</li>
          <li>Role a lista e toque em <b>Adicionar à Tela de Início</b> <${Icon} name="plus" />.</li>
          <li>Confirme em <b>Adicionar</b>. O ícone aparece junto dos seus outros apps.</li>
        </ol>
        <p class="texto-suave pequeno">Se abriu este link dentro de outro app (WhatsApp, Instagram…), abra primeiro no Safari.</p>
        <p class="texto-suave pequeno">No iPhone, o app instalado guarda os dados separado do navegador. Se você já usa sem conta por aqui, exporte um backup no menu da conta e restaure no app instalado.</p>`
      : html`<ol class="passos">
          <li>Abra o <b>menu do navegador</b> (geralmente os três pontinhos).</li>
          <li>Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li>
          <li>Confirme. O ícone aparece junto dos seus outros apps.</li>
        </ol>
        <p class="texto-suave pequeno">Se a opção não aparecer, o app pode já estar instalado, ou este link foi aberto dentro de outro app: abra no Chrome.</p>`}
  <//>`;
}
