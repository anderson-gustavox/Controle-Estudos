// Gráficos em SVG puro: rosca do ciclo, anel do temporizador, linha, barras e heatmap.

import { html, useEffect, useMemo, useRef, useState } from '../vendor/preact-htm.js';
import { semAnimacao } from './movimento.js';
import { todayISO, addDaysISO, weekStartISO, isoToDate, monthShort, fmtHM, fmtDate } from './utils.js';

/** Largura do desenho: 640 no computador; no celular, a largura real, para o texto não encolher junto. */
function useLargura() {
  const ref = useRef();
  const [w, setW] = useState(640);
  useEffect(() => {
    const medir = () => {
      const real = ref.current?.clientWidth || 640;
      setW(real < 440 && window.matchMedia('(max-width: 760px), (pointer: coarse)').matches ? Math.max(240, real) : 640);
    };
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, []);
  return [ref, w];
}

const desenhados = new Set(); // gráficos que já se desenharam desde que o app abriu

/**
 * O gráfico `id` se desenha uma vez só, quando aparece na tela; nas visitas seguintes já vem pronto.
 * Devolve o valor de `data-desenhar`: 'espera' (fora da tela), 'vai' (desenhando) ou nada. O desenho está em css/mov-dados.css.
 */
function useDesenho(id, ref) {
  const [estado, setEstado] = useState(() => (id && !desenhados.has(id) && !semAnimacao() && window.IntersectionObserver ? 'espera' : undefined));
  useEffect(() => {
    if (!estado) return;
    let timer;
    const io = new IntersectionObserver((vistas) => {
      if (!vistas.some((v) => v.isIntersecting)) return;
      io.disconnect();
      desenhados.add(id);
      setEstado('vai');
      timer = setTimeout(() => setEstado(undefined), 900);
    }, { threshold: 0.15 });
    io.observe(ref.current);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, []);
  return estado;
}

/** Caixa cujas barras de progresso crescem na primeira vez que aparecem. */
export function BarrasQueCrescem({ id, cls, children }) {
  const ref = useRef();
  return html`<div class=${cls} ref=${ref} data-desenhar=${useDesenho(id, ref)}>${children}</div>`;
}

/** `true` depois que `valor` muda com a tela já aberta: anima a mudança, e não a chegada na página. */
export function useVirou(valor) {
  const r = useRef({ valor, virou: false });
  if (r.current.valor !== valor) r.current = { valor, virou: true };
  return r.current.virou;
}

/** No toque não existe "passar o mouse": tocar no gráfico escreve o valor embaixo dele (o CSS só mostra no celular/tablet). */
const DicaToque = ({ texto }) => html`<p class="grafico-dica" aria-live="polite">${texto || 'Toque no gráfico para ver os valores.'}</p>`;

const TAU = Math.PI * 2;
const pt = (cx, cy, r, a) => [cx + r * Math.cos(a - Math.PI / 2), cy + r * Math.sin(a - Math.PI / 2)];

export function arcPath(cx, cy, r, a0, a1) {
  if (a1 - a0 >= TAU - 1e-4) {
    // círculo completo: dois semicírculos
    const [x0, y0] = pt(cx, cy, r, 0);
    const [x1, y1] = pt(cx, cy, r, Math.PI);
    return `M${x0} ${y0} A${r} ${r} 0 1 1 ${x1} ${y1} A${r} ${r} 0 1 1 ${x0} ${y0}`;
  }
  const [x0, y0] = pt(cx, cy, r, a0);
  const [x1, y1] = pt(cx, cy, r, a1);
  return `M${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
}

/**
 * Rosca com uma fatia por item; cada fatia "enche" conforme `filled` (0–1).
 * slices: [{ key, value, filled, color, label }]
 * As fatias são círculos tracejados: girar (onde começa) e mudar o traço (até onde vai) deslizam quando o valor muda.
 * `id`: a rosca se desenha na primeira vez que aparece.
 */
export function Donut({ slices, size = 220, thickness = 26, children, gap = 0.025, title, id }) {
  const ref = useRef();
  const desenhar = useDesenho(id, ref);
  const total = slices.reduce((t, s) => t + (s.value || 0), 0);
  const c = size / 2;
  const r = c - thickness / 2 - 2;
  let a = 0;
  const circ = TAU * r;
  const g = slices.filter((s) => s.value > 0).length > 1 ? gap : 0;
  return html`<div class="rosca" ref=${ref} data-desenhar=${desenhar} style=${{ width: size + 'px', height: size + 'px' }}>
    <svg viewBox="0 0 ${size} ${size}" width=${size} height=${size} role="img" aria-label=${title || 'Gráfico de rosca'}>
      <circle cx=${c} cy=${c} r=${r} fill="none" stroke="var(--trilho)" stroke-width=${thickness} />
      ${total > 0 &&
      slices.map((s) => {
        const span = (s.value / total) * TAU;
        const a0 = a + g / 2;
        const a1 = a + span - g / 2;
        a += span;
        const f = Math.max(0, Math.min(1, s.filled ?? 1));
        const tamanho = Math.max(0, a1 - a0) * r;
        const fatia = (parte, opacidade) => html`<circle class="rosca-fatia" cx=${c} cy=${c} r=${r} fill="none" stroke=${s.color} stroke-opacity=${opacidade} stroke-width=${thickness}
          stroke-dasharray=${`${tamanho * parte} ${circ}`} style=${{ transform: `rotate(${(a0 / TAU) * 360 - 90}deg)`, transformOrigin: `${c}px ${c}px`, '--f': a0 / TAU }} />`;
        // O caminho transparente por cima recebe o mouse: o tracejado não serve de alvo em todo navegador
        return html`<g key=${s.key}>
          <title>${s.label}</title>
          ${fatia(1, 0.22)}
          ${fatia(f, 1)}
          ${a1 > a0 && html`<path d=${arcPath(c, c, r, a0, a1)} fill="none" stroke="transparent" stroke-width=${thickness} />`}
        </g>`;
      })}
    </svg>
    ${children && html`<div class="rosca-centro">${children}</div>`}
  </div>`;
}

/** Anel do temporizador. progress 0–1. */
export function Ring({ progress, size = 300, thickness = 14, cor = 'var(--primaria)', children }) {
  const c = size / 2;
  const r = c - thickness / 2 - 4;
  const circ = TAU * r;
  // De meio em meio pixel: num bloco de 1 h o arco anda menos que isso por segundo, e cada mudança repinta o anel e a sombra
  const p = Math.round(Math.max(0, Math.min(1, progress)) * circ * 2) / (circ * 2);
  // Só desliza quando o salto aparece (bloco curto, "+5"): menos de 2px por vez, deslizar seria repintar sem ninguém ver
  const antes = useRef(p);
  const deslizaAte = useRef(0); // o segundo pode virar no meio do caminho: a transição (0,5 s) continua ligada até o fim
  if (Math.abs(p - antes.current) * circ > 2) deslizaAte.current = performance.now() + 600;
  const desliza = performance.now() < deslizaAte.current;
  antes.current = p;
  const ticks = useMemo(() => Array.from({ length: 60 }, (_, i) => {
    const a = (i / 60) * TAU;
    const [x0, y0] = pt(c, c, r - thickness - 6, a);
    const [x1, y1] = pt(c, c, r - thickness - (i % 5 === 0 ? 16 : 10), a);
    return html`<line x1=${x0} y1=${y0} x2=${x1} y2=${y1} class=${i % 5 === 0 ? 'tick tick-forte' : 'tick'} />`;
  }), [size, thickness]);
  return html`<div class="anel" style=${{ width: size + 'px', height: size + 'px' }}>
    <svg viewBox="0 0 ${size} ${size}" width=${size} height=${size} aria-hidden="true">
      ${ticks}
      <circle cx=${c} cy=${c} r=${r} fill="none" stroke="var(--trilho)" stroke-width=${thickness} />
      <circle class="anel-progresso" cx=${c} cy=${c} r=${r} fill="none" stroke=${cor} stroke-width=${thickness}
        stroke-linecap="round" stroke-dasharray=${circ} stroke-dashoffset=${circ * (1 - p)}
        transform="rotate(-90 ${c} ${c})" style=${desliza ? undefined : { transition: 'stroke 0.3s' }} />
      ${p > 0 && (() => {
        const [x, y] = pt(c, c, r, p * TAU);
        return html`<circle cx=${x} cy=${y} r=${thickness / 2 + 3} fill=${cor} class="anel-ponta" />`;
      })()}
    </svg>
    <div class="anel-centro">${children}</div>
  </div>`;
}

/**
 * Gráfico de linha (valores 0–1 por padrão).
 * points: [{ x: label, y: number, tip?: string }]. `id`: a linha se desenha na primeira vez que aparece.
 */
export function LineChart({ points, height = 220, yMax = 1, yFmt = (v) => `${Math.round(v * 100)}%`, refLine = null, refLabel = '', id }) {
  const [ref, W] = useLargura();
  const desenhar = useDesenho(id, ref);
  const [sel, setSel] = useState(null);
  const H = height;
  const m = { t: 16, r: 16, b: 30, l: 44 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const n = points.length;
  const x = (i) => m.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v) => m.t + ih - (Math.min(v, yMax) / yMax) * ih;
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.y)}`).join(' ');
  const area = n > 1 ? `${d} L${x(n - 1)} ${m.t + ih} L${x(0)} ${m.t + ih} Z` : '';
  const passo = Math.max(1, Math.ceil(n / (W < 440 ? 5 : 8)));
  const dica = (p) => p.tip || `${p.x}: ${yFmt(p.y)}`;
  return html`<div ref=${ref} data-desenhar=${desenhar}><svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de linha">
    ${grid.map((g) => html`<g>
      <line x1=${m.l} x2=${W - m.r} y1=${y(g)} y2=${y(g)} class="grade" />
      <text x=${m.l - 8} y=${y(g) + 4} text-anchor="end" class="eixo">${yFmt(g)}</text>
    </g>`)}
    ${refLine !== null && html`<g>
      <line x1=${m.l} x2=${W - m.r} y1=${y(refLine)} y2=${y(refLine)} class="linha-ref" />
      <text x=${W - m.r} y=${y(refLine) - 6} text-anchor="end" class="eixo eixo-ref">${refLabel}</text>
    </g>`}
    ${area && html`<path d=${area} class="linha-area" />`}
    <path d=${d} class="linha" fill="none" pathLength="1" />
    ${points.map((p, i) => html`<g>
      <circle cx=${x(i)} cy=${y(p.y)} r="4" class="linha-ponto" style=${{ '--f': i / Math.max(1, n - 1) }}><title>${dica(p)}</title></circle>
      ${i % passo === 0 && html`<text x=${x(i)} y=${H - 8} text-anchor="middle" class="eixo">${p.x}</text>`}
      <rect class="area-toque" x=${x(i) - iw / n / 2} y="0" width=${iw / n} height=${H} onClick=${() => setSel(i)}><title>${dica(p)}</title></rect>
    </g>`)}
  </svg><${DicaToque} texto=${points[sel] && dica(points[sel])} /></div>`;
}

/** Barras verticais. data: [{ label, value, color?, tip? }]. `id`: as barras crescem na primeira vez que aparecem. */
export function BarChart({ data, height = 200, yFmt = (v) => v, labelEvery = 1, id }) {
  const [ref, W] = useLargura();
  const desenhar = useDesenho(id, ref);
  const [sel, setSel] = useState(null);
  const dica = (d) => d.tip || `${d.label}: ${yFmt(d.value)}`;
  const H = height;
  const m = { t: 12, r: 8, b: 26, l: 40 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const max = Math.max(...data.map((d) => d.value), 0) || 1;
  const bw = iw / Math.max(1, data.length);
  const grid = [0, 0.5, 1].map((f) => f * max);
  return html`<div ref=${ref} data-desenhar=${desenhar}><svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de barras">
    ${grid.map((g) => html`<g>
      <line x1=${m.l} x2=${W - m.r} y1=${m.t + ih - (g / max) * ih} y2=${m.t + ih - (g / max) * ih} class="grade" />
      <text x=${m.l - 6} y=${m.t + ih - (g / max) * ih + 4} text-anchor="end" class="eixo">${yFmt(g)}</text>
    </g>`)}
    ${data.map((d, i) => {
      const h = (d.value / max) * ih;
      return html`<g>
        <rect x=${m.l + i * bw + bw * 0.18} y=${m.t + ih - h} width=${bw * 0.64} height=${Math.max(h, d.value > 0 ? 2 : 0)}
          rx="3" fill=${d.color || 'var(--primaria)'} class="barra-vert" style=${{ '--f': i / data.length }}><title>${dica(d)}</title></rect>
        ${i % labelEvery === 0 && html`<text x=${m.l + i * bw + bw / 2} y=${H - 8} text-anchor="middle" class="eixo">${d.label}</text>`}
        <rect class="area-toque" x=${m.l + i * bw} y="0" width=${bw} height=${H} onClick=${() => setSel(i)} />
      </g>`;
    })}
  </svg><${DicaToque} texto=${data[sel] && dica(data[sel])} /></div>`;
}

/** Dia de hoje (AAAA-MM-DD); redesenha a tela sozinho quando o dia vira. */
export function useHoje() {
  const [, setDia] = useState(todayISO);
  useEffect(() => {
    let timer;
    const conferir = () => {
      clearTimeout(timer);
      setDia(todayISO()); // mesmo dia: não redesenha
      const d = new Date();
      const falta = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1) - d;
      // No máximo 1 min por vez: com o aparelho suspenso o timer para, e um único até a meia-noite dispararia horas atrasado.
      timer = setTimeout(conferir, Math.min(falta, 60000));
    };
    conferir();
    document.addEventListener('visibilitychange', conferir);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', conferir);
    };
  }, []);
  return todayISO();
}

/** Cor do dia pelo tempo estudado: [a partir de (horas), legenda]. Limites fixos: a cor de um dia não muda depois. */
const NIVEIS = [
  [0, 'sem estudo'], [0, 'menos de 1h'], [1, 'de 1h a 2h'], [2, 'de 2h a 3h30'], [3.5, 'de 3h30 a 5h'], [5, '5h ou mais'],
];
const nivelDoDia = (s) => (s > 0 ? NIVEIS.findLastIndex(([h]) => s >= h * 3600) : 0);

/** Heatmap de constância (estilo calendário de contribuições). porDia: { 'AAAA-MM-DD': segundos }. `id`: as semanas surgem em sequência na primeira vez. */
export function Heatmap({ porDia, semanas = 26, id }) {
  const rolagem = useRef();
  const desenhar = useDesenho(id, rolagem);
  const [sel, setSel] = useState(null); // { dia } ou { nivel } (tocado na legenda)
  const hoje = todayISO();
  // No celular o calendário não cabe inteiro: mostra as semanas mais recentes ao abrir e quando o dia vira.
  useEffect(() => {
    const el = rolagem.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [hoje]);
  const inicio = addDaysISO(weekStartISO(hoje), -7 * (semanas - 1));
  // Na tela (x1,25) tudo cai em pixel inteiro: 16px, vão de 4px, topo de 25px
  const cel = 12.8;
  const gap = 3.2;
  const topo = 20;
  const W = 28 + semanas * (cel + gap);
  const H = topo + 7 * (cel + gap);
  const dica = (dia) => `${dia === hoje ? 'Hoje, ' : ''}${fmtDate(dia)}: ${porDia[dia] ? fmtHM(porDia[dia]) : 'sem estudo'}`;
  const dicaNivel = (n) => `Esta cor: ${NIVEIS[n][1]}`;
  const cells = [];
  let anel = null;
  const meses = [];
  let ultimoMes = -1;
  for (let w = 0; w < semanas; w++) {
    const coluna = [];
    for (let d = 0; d < 7; d++) {
      const dia = addDaysISO(inicio, w * 7 + d);
      if (dia > hoje) continue;
      const x = 28 + w * (cel + gap);
      const y = topo + d * (cel + gap);
      if (dia === hoje) anel = html`<rect class="heat-anel" x=${x - 1.2} y=${y - 1.2} width=${cel + 2.4} height=${cel + 2.4} rx="4.2" />`;
      coluna.push(html`<rect x=${x} y=${y} width=${cel} height=${cel} rx="3"
        class="heat heat-${nivelDoDia(porDia[dia])}${dia === hoje ? ' heat-hoje' : ''}" onClick=${() => setSel({ dia })}><title>${dica(dia)}</title></rect>`);
      if (d === 0) {
        const mes = isoToDate(dia).getMonth();
        if (mes !== ultimoMes) {
          // mês que só aparece na 1ª coluna: o nome ficaria em cima do seguinte
          if (w === 1) meses.pop();
          meses.push(html`<text x=${28 + w * (cel + gap)} y="11" class="eixo">${monthShort(mes)}</text>`);
          ultimoMes = mes;
        }
      }
    }
    cells.push(html`<g class="heat-semana" style=${{ '--f': w / semanas }}>${coluna}</g>`);
  }
  return html`<div class="heatmap-wrap" ref=${rolagem} data-desenhar=${desenhar}><svg class="grafico heatmap" viewBox="0 0 ${W} ${H}" width=${W * 1.25} height=${H * 1.25} role="img" aria-label="Constância de estudo">
    ${meses}
    ${['seg', '', 'qua', '', 'sex', '', 'dom'].map((t, i) => t && html`<text x="0" y=${topo + i * (cel + gap) + 10} class="eixo">${t}</text>`)}
    ${cells}
    ${anel}
  </svg></div><${DicaToque} texto=${sel && (sel.dia ? dica(sel.dia) : dicaNivel(sel.nivel))} />
  <div class="legenda-heat texto-suave pequeno">menos ${NIVEIS.map((_, n) => html`<span class="heat-q heat-${n}" title=${dicaNivel(n)} onClick=${() => setSel({ nivel: n })}></span>`)} mais <span class="heat-legenda-hoje"><span class="heat-q heat-q-hoje"></span> hoje</span></div>`;
}
