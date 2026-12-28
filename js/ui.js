// Componentes de interface reutilizáveis: ícones, modal, toast, roteador, campos.

import { html, useEffect, useLayoutEffect, useState, useRef } from '../vendor/preact-htm.js';
import { useIndicador, useSaida, despedir, origemDoToque, marcarEntrada } from './movimento.js';

/* ------------------------------ Roteador ------------------------------ */

let navegando = false;
export const parseRoute = () => (location.hash.replace(/^#/, '') || '/').split('/').filter(Boolean);
export const navigate = (path) => {
  // Com uma janela aberta no celular, a página nova ocupa o lugar que a janela tinha no histórico (veja useVoltar)
  if (history.state?.janela) {
    navegando = location.hash !== `#${path}`; // quem navega é o app: as janelas saem sem perguntar
    location.replace(`#${path}`);
  }
  else location.hash = path;
};

/** Celular ou tablet: a mesma condição do CSS de toque. */
export const ehToque = () => window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;

/* ------------------ Botão Voltar do celular fecha a janela ------------------ */
// Cada janela aberta (modal, menu, relógio) ocupa uma posição no histórico. O Voltar fecha só a de cima,
// em vez de sair da tela e perder o que estava sendo preenchido.

const janelas = []; // funções de fechar, da mais antiga para a mais nova
if (history.state?.janela) history.replaceState(null, ''); // recarregou com uma janela aberta: ela não existe mais
window.addEventListener('popstate', () => {
  const abertas = history.state?.janela || 0;
  const semPerguntar = navegando;
  navegando = false;
  while (janelas.length > abertas) {
    const janela = janelas.pop();
    if (janela.fechar(semPerguntar) !== false) continue;
    // A pessoa preferiu não perder o que preencheu: a janela fica, e o histórico volta ao lugar dela.
    // (avançar em vez de criar outra posição: o Chrome pula, no Voltar, as posições criadas sem um toque)
    janelas.push(janela);
    history.go(janelas.length - abertas);
    break;
  }
});

/** onFechar pode devolver `false` para continuar aberta. */
export function useVoltar(aberta, onFechar) {
  const fechar = useRef();
  fechar.current = onFechar;
  useEffect(() => {
    if (!aberta || !ehToque()) return;
    const janela = { fechar: (semPerguntar) => fechar.current?.(semPerguntar) };
    janelas.push(janela);
    history.pushState({ janela: janelas.length }, '');
    return () => {
      const i = janelas.indexOf(janela);
      if (i < 0) return; // foi fechada pelo próprio Voltar
      janelas.splice(i, 1);
      if ((history.state?.janela || 0) > janelas.length) history.back();
    };
  }, [aberta]);
}

/* ------------------------------- Ícones ------------------------------- */

const P = {
  play: 'M7 4.5v15l13-7.5z',
  pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  download: 'M12 4v12M7 11l5 5 5-5M4 16v4h16v-4',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  chevronDown: 'M6 9l6 6 6-6',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronUp: 'M6 15l6-6 6 6',
  menu: 'M4 7h16M4 12h16M4 17h16',
  sun: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6L4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 8a4 4 0 100 8 4 4 0 000-8z',
  moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
  clock: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z',
  target: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7a5 5 0 100 10 5 5 0 000-10zM12 11a1 1 0 100 2 1 1 0 000-2z',
  flame: 'M12 3c1 3 5 5 5 10a5 5 0 01-10 0c0-2 1-3.5 2-4.5.5 2 1.5 3 2.5 3 0-3-1-5.5.5-8.5z',
  maximize: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  minimize: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  settings: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 000 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 5v16M8 7h7',
  refresh: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  sparkles: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  bell: 'M6 16V11a6 6 0 1112 0v5l2 2H4zM10 21h4',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5M12 8h.01',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  chart: 'M5 20v-8M12 20V4M19 20v-5',
  checkbox: 'M4 4h16v16H4zM8 12l3 3 5-6',
  share: 'M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2',
  trophy: 'M8 4h8v5a4 4 0 01-8 0zM8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8 20h8M9 17h6',
};

export function Icon({ name, size = 18, fill = false, cls = '' }) {
  const solid = fill || name === 'play' || name === 'pause';
  return html`<svg class="icon ${cls}" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden="true"
    fill=${solid ? 'currentColor' : 'none'} stroke=${solid ? 'none' : 'currentColor'}
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d=${P[name] || ''} /></svg>`;
}

export function Logo({ size = 28 }) {
  return html`<svg width=${size} height=${size} viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="12.5" fill="none" stroke="var(--borda-forte)" stroke-width="4" />
    <path d="M16 3.5 A12.5 12.5 0 1 1 3.5 16" fill="none" stroke="var(--primaria)" stroke-width="4" stroke-linecap="round" />
    <path d="M11 11.5h10l-10 9h10" fill="none" stroke="var(--texto)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
  </svg>`;
}

/* -------------------------- Teclado virtual -------------------------- */
// No iPhone o teclado cobre a página sem mudar a altura dela. Estas variáveis dizem ao CSS qual parte
// da tela está visível, para o rodapé dos modais ficar acima do teclado (e a barra inferior sumir).

const alturaCheia = {}; // maior altura já vista em cada largura (retrato/paisagem)
function medirTela() {
  const vv = window.visualViewport;
  const raiz = document.documentElement;
  if (!vv || vv.scale > 1.05) return; // com zoom de pinça, não mexe
  const altura = window.innerHeight;
  alturaCheia[window.innerWidth] = Math.max(alturaCheia[window.innerWidth] || 0, altura);
  raiz.style.setProperty('--tela-topo', `${Math.max(0, vv.offsetTop)}px`);
  raiz.style.setProperty('--teclado', `${Math.max(0, Math.round(altura - vv.offsetTop - vv.height))}px`);
  const campo = document.activeElement?.matches('input, textarea') ? document.activeElement : null;
  const aberto = !!campo && alturaCheia[window.innerWidth] - vv.height > 150;
  const abriuAgora = aberto && !raiz.classList.contains('teclado-aberto');
  raiz.classList.toggle('teclado-aberto', aberto);
  // O modal encolheu: traz de volta o campo que está sendo preenchido
  if (abriuAgora && campo.closest('.modal')) requestAnimationFrame(() => campo.scrollIntoView({ block: campo.matches('.busca-topico') ? 'start' : 'center' })); // na busca, sobra espaço para os resultados
}
if (window.visualViewport && window.matchMedia('(pointer: coarse)').matches) {
  window.visualViewport.addEventListener('resize', medirTela);
  window.visualViewport.addEventListener('scroll', medirTela);
  document.addEventListener('focusout', () => setTimeout(medirTela, 100));
  medirTela();
}

/* ------------------------------- Modal ------------------------------- */

let modaisAbertos = 0; // um modal pode abrir outro: só libera a rolagem quando o último fecha

const pilhaModais = []; // o Esc fecha só a janela de cima

/** Tab dentro de uma janela dá a volta nela, em vez de passear pela página de trás. */
function prenderTab(e, janela) {
  const alvos = [...janela.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')]
    .filter((x) => x.tabIndex >= 0 && !x.disabled && x.getClientRects().length);
  if (!alvos.length) return e.preventDefault();
  const [primeiro, ultimo] = [alvos[0], alvos.at(-1)];
  const atual = document.activeElement;
  const fora = !janela.contains(atual) || atual === janela;
  if (e.shiftKey ? fora || atual === primeiro : fora || atual === ultimo) {
    e.preventDefault();
    (e.shiftKey ? ultimo : primeiro).focus();
  }
}

/**
 * Fechar pelo X, pelo fundo, pelo Esc, pelo Voltar ou por um botão com `data-fechar` pergunta antes
 * quando algum campo foi alterado. `perguntar` (true/false) decide no lugar dessa detecção.
 */
export function Modal({ title, onClose, children, footer, wide = false, size = '', perguntar }) {
  const fundo = useRef();
  const corpo = useRef();
  // Cresce de onde a pessoa tocou e sai mais depressa do que entrou (no celular, desce de volta)
  useLayoutEffect(() => {
    marcarEntrada(fundo.current);
    origemDoToque(fundo.current.firstElementChild);
  }, []);
  useSaida(fundo, (el) => despedir(el, {
    duracao: 150,
    dentro: { '.modal': window.matchMedia('(max-width: 760px)').matches ? { opacity: 1, transform: 'translateY(100%)' } : { opacity: 0, transform: 'scale(0.96)' } },
  }));
  const antes = useRef(new Map()); // campo → valor que tinha antes de a pessoa mexer
  const valorDe = (el) => (/^(checkbox|radio)$/.test(el.type) ? el.checked : el.value);
  const lembrar = (e) => {
    const el = e.target;
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.type === 'file' || el.classList.contains('busca-topico') || antes.current.has(el)) return;
    // Se já chegou alterado (caixa tocada sem receber foco), a caixa era o contrário; nos outros, conta como preenchido
    antes.current.set(el, e.type === 'focusin' ? valorDe(el) : typeof valorDe(el) === 'boolean' ? !valorDe(el) : null);
  };
  const preenchido = () => perguntar ?? [...antes.current].some(([el, v]) => valorDe(el) !== v);
  const pedirFechar = (semPerguntar) => {
    if (!onClose || (semPerguntar !== true && preenchido() && !confirm('Fechar sem salvar? O que você preencheu será perdido.'))) return false;
    onClose();
    return true;
  };
  const pedir = useRef();
  pedir.current = pedirFechar;
  useVoltar(!!onClose, pedirFechar);
  // Ao salvar com erro, a mensagem pode estar fora da tela (parecia que o botão não funcionava)
  const mostrarErro = () => setTimeout(() => corpo.current?.querySelector('.erro-msg')?.scrollIntoView({ block: 'nearest' }), 60);
  useEffect(() => {
    const eu = {};
    pilhaModais.push(eu);
    const janela = fundo.current.firstElementChild;
    const onKey = (e) => {
      if (pilhaModais.at(-1) !== eu) return;
      if (e.key === 'Escape') pedir.current();
      if (e.key === 'Tab') prenderTab(e, janela);
    };
    document.addEventListener('keydown', onKey);
    const el = corpo.current;
    for (const t of ['focusin', 'input', 'change']) el.addEventListener(t, lembrar, true);
    modaisAbertos += 1;
    document.body.classList.add('modal-aberto');
    // O foco entra na janela e volta para o botão que a abriu. No toque, focar um campo abriria o teclado sem pedir
    const quem = document.activeElement;
    if (!janela.contains(quem)) ((!ehToque() && janela.querySelector('[autofocus]')) || janela).focus({ preventScroll: true });
    return () => {
      if (quem?.isConnected && !ehToque()) quem.focus?.({ preventScroll: true });
      document.removeEventListener('keydown', onKey);
      pilhaModais.splice(pilhaModais.indexOf(eu), 1);
      modaisAbertos -= 1;
      if (!modaisAbertos) document.body.classList.remove('modal-aberto');
    };
  }, []);
  return html`<div class="modal-fundo" ref=${fundo} onMouseDown=${(e) => e.target === e.currentTarget && pedirFechar()}>
    <div class="modal ${wide ? 'modal-largo' : ''} ${size}" role="dialog" aria-modal="true" aria-label=${title} tabindex="-1" onSubmit=${mostrarErro}>
      <header class="modal-topo">
        <h2>${title}</h2>
        ${onClose && html`<button class="btn-icone" onClick=${pedirFechar} aria-label="Fechar"><${Icon} name="x" /></button>`}
      </header>
      <div class="modal-corpo" ref=${corpo}>${children}</div>
      ${footer && html`<footer class="modal-rodape" onClick=${(e) => (e.target.closest('[data-fechar]') ? pedirFechar() : mostrarErro())}>${footer}</footer>`}
    </div>
  </div>`;
}

/* ------------------------------- Toast ------------------------------- */

let toastSet = null;
let noAr = null;
/** O aviso que está na tela agora, ou null. */
export const avisoNaTela = () => noAr;
/** `acao` (opcional): { rotulo, fazer, descricao? } vira um botão no aviso, que então fica mais tempo na tela. */
export function toast(msg, tipo = 'ok', acao = null) {
  toastSet?.({ msg, tipo, acao, id: Date.now() });
}

/** O aviso na tela: um componente por aviso, para cada um ter a sua entrada e a sua saída. */
function Aviso({ tipo, cls = '', children, ...resto }) {
  const ref = useRef();
  useSaida(ref, (el) => despedir(el, { quadros: { opacity: 0, transform: 'translateY(8px) scale(0.97)' }, duracao: 140 }));
  return html`<div class="toast toast-${tipo} ${cls}" role="status" ref=${ref} ...${resto}>${children}</div>`;
}

const TEMPO_TOAST = 3200;
const TEMPO_TOAST_ACAO = 9000;

export function Toaster() {
  const [t, setT] = useState(null);
  noAr = t;
  const [parado, setParado] = useState(false); // com o mouse ou o foco no aviso, ele espera
  const veioDe = useRef(null);
  const usado = useRef(null);
  toastSet = (novo) => {
    setParado(false);
    setT(novo);
  };
  useEffect(() => {
    if (!t || parado) return;
    const h = setTimeout(() => setT(null), t.acao ? TEMPO_TOAST_ACAO : TEMPO_TOAST);
    return () => clearTimeout(h);
  }, [t, parado]);
  const agir = () => {
    if (usado.current === t) return; // tecla repetida antes de o aviso sair da tela
    usado.current = t;
    const { fazer } = t.acao;
    setT(null);
    if (veioDe.current?.isConnected) veioDe.current.focus({ preventScroll: true }); // quem chegou pelo teclado volta para onde estava
    veioDe.current = null;
    fazer();
  };
  const atual = useRef();
  atual.current = agir;
  // O aviso é o último da página: pelo teclado, Ctrl+Z chega antes do Tab
  useEffect(() => {
    if (!t?.acao) return;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      if (e.target.closest?.('input:not([type="checkbox"]):not([type="radio"]), textarea')) return; // ali ele desfaz o texto
      e.preventDefault();
      atual.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [t]);
  if (!t) return null;
  if (!t.acao) return html`<${Aviso} key=${t.id} tipo=${t.tipo}>${t.msg}<//>`;
  return html`<${Aviso} key=${t.id} tipo=${t.tipo} cls="toast-acao"
    onPointerEnter=${(e) => e.pointerType === 'mouse' && setParado(true)} onPointerLeave=${() => setParado(false)}>
    <span>${t.msg}</span>
    <button type="button" class="btn btn-link" title=${`${t.acao.descricao || t.acao.rotulo} (Ctrl+Z)`} aria-label=${t.acao.descricao || t.acao.rotulo} aria-keyshortcuts="Control+Z"
      onFocus=${(e) => { veioDe.current = e.relatedTarget; setParado(true); }} onBlur=${() => setParado(false)} onClick=${agir}>${t.acao.rotulo}</button>
  <//>`;
}

/* ------------------------------- Campos ------------------------------- */

export function Field({ label, hint, children, cls = '' }) {
  return html`<label class="campo ${cls}">
    <span class="campo-label">${label}</span>
    ${children}
    ${hint && html`<span class="campo-dica">${hint}</span>`}
  </label>`;
}

/**
 * Escolha entre poucas opções, com o marcador que desliza até a escolhida.
 * `opcoes`: [{ v, rotulo, icone?, dica?, tom? }]; `tom` ('andamento' | 'ok' | 'perigo') colore o marcador quando a opção tem um significado.
 * `papel`: 'grupo' (padrão, botões com aria-pressed) ou 'radio'.
 */
export function Deslizante({ opcoes, valor, onChange, rotulo, cls = 'abas-mini', papel = 'grupo' }) {
  const ref = useRef();
  useIndicador(ref, `${valor}|${opcoes.length}`);
  const radio = papel === 'radio';
  return html`<div class=${cls} ref=${ref} role=${radio ? 'radiogroup' : 'group'} aria-label=${rotulo} data-tom=${opcoes.find((o) => o.v === valor)?.tom}>
    ${opcoes.map((o) => html`<button type="button" key=${o.rotulo} class=${o.v === valor ? 'ativo' : ''} data-dica=${o.dica}
      role=${radio ? 'radio' : undefined} aria-checked=${radio ? o.v === valor : undefined} aria-pressed=${radio ? undefined : o.v === valor}
      onClick=${() => onChange(o.v)}>${o.icone && html`<${Icon} name=${o.icone} size=${15} />`}${o.rotulo}</button>`)}
  </div>`;
}

/** Formulário controlado simples: retorna [valores, set(campo)(evento|valor), setAll]. */
export function useForm(inicial) {
  const [v, setV] = useState(inicial);
  const set = (k) => (e) => {
    const val = e && e.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e;
    setV((old) => ({ ...old, [k]: val }));
  };
  return [v, set, setV];
}

export function Empty({ icon = 'info', title, children }) {
  return html`<div class="vazio">
    <div class="vazio-icone"><${Icon} name=${icon} size=${26} /></div>
    <h3>${title}</h3>
    ${children}
  </div>`;
}

function ListaMenu({ align, fechar, children }) {
  const lista = useRef();
  useLayoutEffect(() => { marcarEntrada(lista.current); }, []);
  useSaida(lista, (el) => despedir(el, {
    quadros: window.matchMedia('(max-width: 760px)').matches ? { opacity: 1, transform: 'translateY(100%)' } : { opacity: 0, transform: 'scale(0.96)' }, duracao: 120,
  }));
  return html`<div class="menu-lista menu-${align}" ref=${lista} onClick=${fechar}>${children}</div>`;
}

export function Menu({ trigger, children, align = 'right', cls = '' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useVoltar(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const fn = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const tecla = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // fecha só o menu, e não a janela em que ele está
      setOpen(false);
      ref.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', fn);
    document.addEventListener('keydown', tecla, true);
    return () => {
      document.removeEventListener('pointerdown', fn);
      document.removeEventListener('keydown', tecla, true);
    };
  }, [open]);
  return html`<div class="menu ${cls}" ref=${ref}>
    <div onClick=${() => setOpen(!open)}>${trigger}</div>
    ${open && html`<div class="menu-fundo" onClick=${() => setOpen(false)}></div>
    <${ListaMenu} align=${align} fechar=${() => setOpen(false)}>${children}<//>`}
  </div>`;
}

/** Área para escolher ou arrastar um arquivo. `children`: a linha que diz quais arquivos servem. */
export function Dropzone({ onArquivo, accept = '.xlsx,.xls,.csv', children }) {
  const [arrastando, setArrastando] = useState(false);
  const input = useRef();
  return html`<div class="dropzone ${arrastando ? 'arrastando' : ''}" onClick=${() => input.current.click()}
    onDragOver=${(e) => { e.preventDefault(); setArrastando(true); }}
    onDragLeave=${() => setArrastando(false)}
    onDrop=${(e) => { e.preventDefault(); setArrastando(false); onArquivo(e.dataTransfer.files[0]); }}>
    <${Icon} name="upload" size=${30} />
    <p class="so-mouse"><b>Clique para escolher</b> ou arraste o arquivo aqui</p>
    <p class="so-toque"><b>Toque para escolher o arquivo</b></p>
    <p class="texto-suave pequeno">${children}</p>
    <input ref=${input} type="file" accept=${accept} hidden onChange=${(e) => {
      onArquivo(e.target.files[0]);
      e.target.value = ''; // permite escolher de novo o mesmo arquivo, depois de corrigido
    }} />
  </div>`;
}

export function Badge({ tipo = '', children }) {
  return html`<span class="badge ${tipo ? 'badge-' + tipo : ''}">${children}</span>`;
}

export function ProgressBar({ value, cor, alto = false, label }) {
  const pct = Math.max(0, Math.min(1, value || 0)) * 100;
  return html`<div class="barra ${alto ? 'barra-alta' : ''}" role="progressbar" aria-valuenow=${Math.round(pct)} aria-valuemin="0" aria-valuemax="100" aria-label=${label}>
    <div class="barra-preench" style=${{ width: pct + '%', background: cor || undefined }}></div>
  </div>`;
}
