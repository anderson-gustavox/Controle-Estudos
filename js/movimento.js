// Movimento do app: base comum das animações (os tempos e as curvas ficam em css/movimento.css).
// Regras da casa: só `transform` e `opacity` nas animações grandes, nada espera a animação terminar para funcionar,
// e quem pede menos movimento no aparelho não vê nenhuma delas.

import { useLayoutEffect, useRef } from '../vendor/preact-htm.js';

export const semAnimacao = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const CURVA = {
  saida: 'cubic-bezier(0.22, 1, 0.36, 1)', // chega freando
  entrada: 'cubic-bezier(0.55, 0, 0.8, 0.4)', // parte acelerando: para o que vai embora
};

/* ------------------------------ Origem do toque ------------------------------ */

let toque = null; // onde foi o último toque ou clique
let teclado = false; // a última ação veio do teclado
document.addEventListener('pointerdown', (e) => {
  toque = { x: e.clientX, y: e.clientY, quando: performance.now() };
  teclado = false;
}, true);
document.addEventListener('keydown', () => {
  toque = null;
  teclado = true;
}, true);

/** Pelo teclado as ações se repetem muito: janelas, menus e páginas abrem na hora. */
export const peloTeclado = () => teclado;
/** Decide uma vez, quando `el` nasce: se dependesse da última tecla, um clique depois de digitar abriria a janela de novo. */
export const marcarEntrada = (el) => teclado && el?.classList.add('direto');

/** Faz `el` crescer a partir do ponto que a pessoa acabou de tocar. Sem toque recente, cresce do centro. */
export function origemDoToque(el) {
  if (!el || !toque || performance.now() - toque.quando > 900) return;
  // offsetWidth não muda com a escala da animação de entrada; getBoundingClientRect muda, mas o centro continua certo
  const r = el.getBoundingClientRect();
  const x = toque.x - (r.left + r.width / 2) + el.offsetWidth / 2;
  const y = toque.y - (r.top + r.height / 2) + el.offsetHeight / 2;
  el.style.transformOrigin = `${Math.round(x)}px ${Math.round(y)}px`;
}

/* ---------------------------- Seletor que desliza ---------------------------- */

/**
 * Mede o filho `.ativo` de `ref` e guarda a posição em --ini e --fim (distância das bordas esquerda e direita).
 * O CSS desenha o marcador com `::before`/`::after` e o faz deslizar. Precisa de `position: relative` no elemento.
 * `data-anda` diz para que lado ele vai ("dir"/"esq"): a borda da frente corre e a de trás vem depois, esticando.
 */
export function useIndicador(ref, chave) {
  const ultimo = useRef(null);
  const medir = (animar) => {
    const el = ref.current;
    const ativo = el?.querySelector(':scope > .ativo');
    if (!ativo?.offsetWidth) {
      el?.removeAttribute('data-indicador');
      ultimo.current = null;
      return;
    }
    const ini = ativo.offsetLeft;
    const fim = el.clientWidth - ini - ativo.offsetWidth;
    if (animar && ultimo.current !== null) {
      if (ini !== ultimo.current) el.dataset.anda = ini > ultimo.current ? 'dir' : 'esq';
    } else el.removeAttribute('data-anda'); // primeira vez ou mudança de tamanho: vai direto para o lugar
    ultimo.current = ini;
    el.style.setProperty('--ini', `${ini}px`);
    el.style.setProperty('--fim', `${fim}px`);
    el.dataset.indicador = '';
  };
  useLayoutEffect(() => medir(true), [chave]);
  useLayoutEffect(() => {
    if (!ref.current || !window.ResizeObserver) return;
    // Largura da tela, fonte que terminou de carregar, navegação que apareceu
    let larguras = '';
    const ro = new ResizeObserver(() => {
      const el = ref.current;
      if (!el) return;
      const agora = [el, ...el.children].map((x) => x.offsetWidth).join();
      if (agora !== larguras) medir(false);
      larguras = agora;
    });
    [ref.current, ...ref.current.children].forEach((x) => ro.observe(x));
    return () => ro.disconnect();
  }, []);
}

/* --------------------------------- Saídas --------------------------------- */

/**
 * O Preact tira o elemento da página na hora. Para ele sair com suavidade, uma cópia sem função nenhuma faz a
 * despedida no mesmo lugar, fora do #app: a tela de baixo já responde enquanto isso.
 * `quadros`: estado final do elemento. `dentro`: { seletor: estadoFinal } para partes dele.
 */
export function despedir(el, { quadros = { opacity: 0 }, dentro = {}, duracao = 160, curva = CURVA.entrada } = {}) {
  if (!el?.isConnected || semAnimacao() || !el.animate || document.hidden) return;
  const r = el.getBoundingClientRect();
  if (!r.width || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return;
  const copia = el.cloneNode(true);
  const originais = [el, ...el.querySelectorAll('*')];
  const copias = [copia, ...copia.querySelectorAll('*')];
  copias.forEach((c, i) => {
    for (const a of ['id', 'name', 'autofocus', 'role', 'aria-live']) c.removeAttribute(a);
    if (c.tagName === 'SELECT') c.value = originais[i].value;
    if (i && c.classList.contains('modal-fundo')) c.style.display = 'none'; // a janela aberta dentro dele faz a sua própria saída
  });
  copia.inert = true;
  copia.setAttribute('aria-hidden', 'true');
  copia.classList.add('despedida');
  Object.assign(copia.style, {
    position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, right: 'auto', bottom: 'auto', width: `${r.width}px`, height: `${r.height}px`,
    maxWidth: 'none', maxHeight: 'none', margin: 0, transform: 'none', pointerEvents: 'none',
  });
  // Se ainda estava entrando, a saída começa de onde ele estava (movimento interrompível)
  const estado = (alvo) => {
    const cs = getComputedStyle(alvo);
    return { opacity: cs.opacity, transform: cs.transform, transformOrigin: cs.transformOrigin };
  };
  const partes = Object.entries(dentro).map(([seletor, fim]) => {
    const o = el.querySelector(seletor);
    return o && [copias[originais.indexOf(o)], estado(o), fim];
  }).filter(Boolean);
  const { opacity } = estado(el);
  document.body.append(copia);
  originais.forEach((o, i) => { if (o.scrollTop) copias[i].scrollTop = o.scrollTop; });
  const opcoes = { duration: duracao, easing: curva, fill: 'forwards' };
  for (const [parte, de, fim] of partes) {
    parte.style.transformOrigin = de.transformOrigin;
    parte.animate([{ opacity: de.opacity, transform: de.transform }, fim], opcoes);
  }
  copia.animate([{ opacity, transform: 'none' }, quadros], opcoes);
  setTimeout(() => copia.remove(), duracao + 20);
}

/** Chama `fazer(elemento)` quando o componente sai da tela, com o elemento ainda no lugar. */
export function useSaida(ref, fazer) {
  const atual = useRef();
  atual.current = fazer;
  useLayoutEffect(() => {
    const el = ref.current;
    return () => el && atual.current(el);
  }, []);
}

/* ---------------------------------- Arcos ---------------------------------- */

const retangulo = (x) => (x?.getBoundingClientRect ? x.getBoundingClientRect() : x);

/**
 * Leva uma cópia de `de` até `para` em curva, e não em linha reta. `de`: elemento (vai uma cópia dele) ou retângulo
 * (vai uma bolinha da cor `cor`). `para`: elemento ou retângulo. `aoChegar` roda no fim, ou na hora sem animação.
 */
export function voarEmArco(de, para, { cor = 'var(--primaria)', duracao = 380, escala = 0.2, aoChegar } = {}) {
  const a = retangulo(de);
  const b = retangulo(para);
  if (!a?.width || !b?.width || semAnimacao() || document.hidden || !document.body.animate) return aoChegar?.();
  const fora = document.createElement('div');
  const dentro = de.cloneNode ? de.cloneNode(true) : document.createElement('i');
  fora.className = 'voo';
  fora.inert = true;
  fora.setAttribute('aria-hidden', 'true');
  Object.assign(fora.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  if (!de.cloneNode) {
    dentro.className = 'voo-ponto';
    dentro.style.background = cor;
  } else Object.assign(dentro.style, { margin: 0, width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none' });
  fora.append(dentro);
  document.body.append(fora);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  // Cada eixo com a sua curva: é isso que desenha o arco
  fora.animate([{ transform: 'none' }, { transform: `translateX(${dx}px)` }], { duration: duracao, easing: 'cubic-bezier(0.4, 0, 1, 0.7)', fill: 'forwards' });
  dentro.animate(
    [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.7 }, { transform: `translateY(${dy}px) scale(${escala})`, opacity: 0 }],
    { duration: duracao, easing: 'cubic-bezier(0.1, 0.6, 0.5, 1)', fill: 'forwards' },
  );
  setTimeout(() => {
    fora.remove();
    aoChegar?.();
  }, duracao);
}
