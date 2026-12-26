// Dicas: explicação curta ao descansar o mouse, ao chegar pelo teclado ou, no celular, ao tocar em um termo.
// Valem para tudo que tiver data-dica ou title e para os botões só com ícone (usam o aria-label).

import { html } from '../vendor/preact-htm.js';

/** Explicações dos termos do app. Frases curtas, sem jargão. */
export const GLOSSARIO = {
  horasLiquidas: 'Só o tempo em que você realmente estudou. As pausas não contam.',
  diasSeguidos: 'Quantos dias sem falhar você estudou. Se ainda não estudou hoje, a contagem de ontem continua valendo.',
  ciclo: 'Uma volta completa pelas suas matérias. Não tem dia fixo: você estuda o próximo bloco quando puder e, ao terminar todos, começa outro ciclo.',
  blocos: 'Cada bloco é um período de estudo de uma matéria. Todos os blocos juntos formam o ciclo.',
  maximo: 'Quanto tempo esta matéria tem no ciclo. O que você estudar além disso conta nas estatísticas, mas não no ciclo.',
  acumulador: 'O histórico dos ciclos que você já fez, com as horas e os pesos de cada um.',
  esperado: 'Quanto do edital você já deveria ter concluído hoje para terminar na data da sua meta.',
  ritmo: 'Compara o que você já concluiu com o que era esperado até hoje.',
  notaLiquida: 'Sua nota quando cada erro desconta um acerto: acertos menos erros, dividido pelo total de questões.',
  editalConcluido: 'Assuntos marcados como concluídos ou revisados, em relação ao total do edital.',
  fracos: 'Os assuntos com menor percentual de acerto. Só entram os que já têm questões suficientes para dar uma ideia.',
  constancia: 'Cada quadradinho é um dia. A cor muda conforme as horas: passe o mouse ou toque nas cores da legenda para ver quanto vale cada uma. O que tem contorno é o dia de hoje.',
  minimo: 'A nota mínima que o edital exige na disciplina para não ser eliminado.',
  corte: 'A nota de quem passou em último lugar no concurso anterior. Serve de referência.',
  penalidade: 'Quanto cada resposta errada tira da sua nota.',
};

/** Termo com explicação: sublinhado pontilhado, funciona com mouse, teclado e toque. */
export function Termo({ dica, children }) {
  return html`<span class="termo" tabindex="0" data-dica=${GLOSSARIO[dica]}>${children}</span>`;
}

const ALVOS = '[data-dica], [title], .btn-icone[aria-label], .avatar[aria-label]';
const ESPERA = 400;
const FOLGA = 8;

export function iniciarDicas() {
  const caixa = document.createElement('div');
  caixa.className = 'dica';
  caixa.id = 'dica';
  caixa.setAttribute('role', 'tooltip');
  caixa.hidden = true;
  document.body.append(caixa);

  let alvo = null;
  let relogio = null;
  let titulo = null; // title retirado enquanto a dica está em uso, para o navegador não mostrar a dele junto
  let fechouEm = 0;

  function fechar() {
    clearTimeout(relogio);
    if (!alvo) return;
    if (titulo !== null && !alvo.hasAttribute('title')) alvo.setAttribute('title', titulo);
    if (alvo.getAttribute('aria-describedby') === 'dica') alvo.removeAttribute('aria-describedby');
    if (!caixa.hidden) fechouEm = Date.now();
    alvo = null;
    titulo = null;
    caixa.hidden = true;
  }

  function mostrar(texto) {
    if (!alvo?.isConnected) return fechar();
    caixa.textContent = texto;
    caixa.hidden = false;
    if (texto !== alvo.getAttribute('aria-label')) alvo.setAttribute('aria-describedby', 'dica');
    const a = alvo.getBoundingClientRect();
    const c = caixa.getBoundingClientRect();
    const largura = document.documentElement.clientWidth;
    const acima = a.top - c.height - FOLGA;
    caixa.style.left = `${Math.max(FOLGA, Math.min(a.left + a.width / 2 - c.width / 2, largura - c.width - FOLGA))}px`;
    caixa.style.top = `${acima >= FOLGA ? acima : a.bottom + FOLGA}px`;
  }

  function preparar(el, espera) {
    if (el === alvo) return;
    fechar();
    const texto = el?.dataset.dica || el?.getAttribute('title') || el?.getAttribute('aria-label');
    if (!texto) return;
    alvo = el;
    if (el.hasAttribute('title')) {
      titulo = el.getAttribute('title');
      el.removeAttribute('title');
    }
    // Passando de uma dica para outra, a próxima aparece logo.
    relogio = setTimeout(() => mostrar(texto), Date.now() - fechouEm < 300 ? 0 : espera);
  }

  const achar = (e) => (e.target instanceof Element ? e.target.closest(ALVOS) : null);
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = achar(e);
    if (el) preparar(el, ESPERA);
    else fechar();
  });
  document.documentElement.addEventListener('pointerleave', fechar);
  document.addEventListener('focusin', (e) => {
    const el = achar(e);
    if (el && el === e.target && el.matches(':focus-visible') && !el.matches('input, textarea')) preparar(el, 150);
  });
  document.addEventListener('focusout', fechar);
  document.addEventListener('pointerdown', (e) => {
    // No toque, o segundo toque no mesmo termo fecha.
    const termo = e.pointerType !== 'mouse' && e.target instanceof Element ? e.target.closest('.termo') : null;
    if (termo && termo === alvo && !caixa.hidden) termo.dataset.fechar = '1';
    if (!(e.target instanceof Element && e.target.closest('.termo'))) fechar();
  });
  document.addEventListener('click', (e) => {
    const termo = e.target instanceof Element ? e.target.closest('.termo') : null;
    if (!termo) return fechar();
    if (termo.dataset.fechar) {
      delete termo.dataset.fechar;
      return fechar();
    }
    preparar(termo, 0);
  });
  document.addEventListener('keydown', (e) => e.key !== 'Tab' && fechar());
  window.addEventListener('scroll', fechar, { capture: true, passive: true });
  window.addEventListener('resize', fechar);
}
