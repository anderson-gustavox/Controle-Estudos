// Gráficos em SVG puro: rosca do ciclo, anel do temporizador, linha, barras e heatmap.

import { html } from '../vendor/preact-htm.js';
import { todayISO, addDaysISO, weekStartISO, isoToDate, monthShort, fmtHM, fmtDate } from './utils.js';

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
 */
export function Donut({ slices, size = 220, thickness = 26, children, gap = 0.025, title }) {
  const total = slices.reduce((t, s) => t + (s.value || 0), 0);
  const c = size / 2;
  const r = c - thickness / 2 - 2;
  let a = 0;
  const g = slices.length > 1 ? gap : 0;
  return html`<div class="rosca" style=${{ width: size + 'px', height: size + 'px' }}>
    <svg viewBox="0 0 ${size} ${size}" width=${size} height=${size} role="img" aria-label=${title || 'Gráfico de rosca'}>
      <circle cx=${c} cy=${c} r=${r} fill="none" stroke="var(--trilho)" stroke-width=${thickness} />
      ${total > 0 &&
      slices.map((s) => {
        const span = (s.value / total) * TAU;
        const a0 = a + g / 2;
        const a1 = a + span - g / 2;
        a += span;
        if (a1 <= a0) return null;
        const f = Math.max(0, Math.min(1, s.filled ?? 1));
        return html`<g key=${s.key}>
          <title>${s.label}</title>
          <path d=${arcPath(c, c, r, a0, a1)} fill="none" stroke=${s.color} stroke-opacity="0.22" stroke-width=${thickness} />
          ${f > 0 && html`<path class="rosca-fatia" d=${arcPath(c, c, r, a0, a0 + (a1 - a0) * f)} fill="none" stroke=${s.color} stroke-width=${thickness} />`}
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
  const p = Math.max(0, Math.min(1, progress));
  const ticks = [];
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const [x0, y0] = pt(c, c, r - thickness - 6, a);
    const [x1, y1] = pt(c, c, r - thickness - (i % 5 === 0 ? 16 : 10), a);
    ticks.push(html`<line x1=${x0} y1=${y0} x2=${x1} y2=${y1} class=${i % 5 === 0 ? 'tick tick-forte' : 'tick'} />`);
  }
  return html`<div class="anel" style=${{ width: size + 'px', height: size + 'px' }}>
    <svg viewBox="0 0 ${size} ${size}" width=${size} height=${size} aria-hidden="true">
      ${ticks}
      <circle cx=${c} cy=${c} r=${r} fill="none" stroke="var(--trilho)" stroke-width=${thickness} />
      <circle class="anel-progresso" cx=${c} cy=${c} r=${r} fill="none" stroke=${cor} stroke-width=${thickness}
        stroke-linecap="round" stroke-dasharray=${circ} stroke-dashoffset=${circ * (1 - p)}
        transform="rotate(-90 ${c} ${c})" />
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
 * points: [{ x: label, y: number, tip?: string }]
 */
export function LineChart({ points, height = 220, yMax = 1, yFmt = (v) => `${Math.round(v * 100)}%`, refLine = null, refLabel = '' }) {
  const W = 640;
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
  const passo = Math.max(1, Math.ceil(n / 8));
  return html`<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de linha">
    ${grid.map((g) => html`<g>
      <line x1=${m.l} x2=${W - m.r} y1=${y(g)} y2=${y(g)} class="grade" />
      <text x=${m.l - 8} y=${y(g) + 4} text-anchor="end" class="eixo">${yFmt(g)}</text>
    </g>`)}
    ${refLine !== null && html`<g>
      <line x1=${m.l} x2=${W - m.r} y1=${y(refLine)} y2=${y(refLine)} class="linha-ref" />
      <text x=${W - m.r} y=${y(refLine) - 6} text-anchor="end" class="eixo eixo-ref">${refLabel}</text>
    </g>`}
    ${area && html`<path d=${area} class="linha-area" />`}
    <path d=${d} class="linha" fill="none" />
    ${points.map((p, i) => html`<g>
      <circle cx=${x(i)} cy=${y(p.y)} r="4" class="linha-ponto"><title>${p.tip || `${p.x}: ${yFmt(p.y)}`}</title></circle>
      ${i % passo === 0 && html`<text x=${x(i)} y=${H - 8} text-anchor="middle" class="eixo">${p.x}</text>`}
    </g>`)}
  </svg>`;
}

/** Barras verticais. data: [{ label, value, color?, tip? }] */
export function BarChart({ data, height = 200, yFmt = (v) => v, labelEvery = 1 }) {
  const W = 640;
  const H = height;
  const m = { t: 12, r: 8, b: 26, l: 40 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const max = Math.max(...data.map((d) => d.value), 0) || 1;
  const bw = iw / Math.max(1, data.length);
  const grid = [0, 0.5, 1].map((f) => f * max);
  return html`<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de barras">
    ${grid.map((g) => html`<g>
      <line x1=${m.l} x2=${W - m.r} y1=${m.t + ih - (g / max) * ih} y2=${m.t + ih - (g / max) * ih} class="grade" />
      <text x=${m.l - 6} y=${m.t + ih - (g / max) * ih + 4} text-anchor="end" class="eixo">${yFmt(g)}</text>
    </g>`)}
    ${data.map((d, i) => {
      const h = (d.value / max) * ih;
      return html`<g>
        <rect x=${m.l + i * bw + bw * 0.18} y=${m.t + ih - h} width=${bw * 0.64} height=${Math.max(h, d.value > 0 ? 2 : 0)}
          rx="3" fill=${d.color || 'var(--primaria)'} class="barra-vert"><title>${d.tip || `${d.label}: ${yFmt(d.value)}`}</title></rect>
        ${i % labelEvery === 0 && html`<text x=${m.l + i * bw + bw / 2} y=${H - 8} text-anchor="middle" class="eixo">${d.label}</text>`}
      </g>`;
    })}
  </svg>`;
}

/** Heatmap de constância (estilo calendário de contribuições). porDia: { 'AAAA-MM-DD': segundos } */
export function Heatmap({ porDia, semanas = 26 }) {
  const hoje = todayISO();
  const inicio = addDaysISO(weekStartISO(hoje), -7 * (semanas - 1));
  const cel = 13;
  const gap = 3;
  const W = 28 + semanas * (cel + gap);
  const H = 18 + 7 * (cel + gap);
  const nivel = (s) => (!s ? 0 : s < 1800 ? 1 : s < 3600 * 1.5 ? 2 : s < 3600 * 3 ? 3 : 4);
  const cells = [];
  const meses = [];
  let ultimoMes = -1;
  for (let w = 0; w < semanas; w++) {
    for (let d = 0; d < 7; d++) {
      const dia = addDaysISO(inicio, w * 7 + d);
      if (dia > hoje) continue;
      const s = porDia[dia] || 0;
      cells.push(html`<rect x=${28 + w * (cel + gap)} y=${18 + d * (cel + gap)} width=${cel} height=${cel} rx="3"
        class="heat heat-${nivel(s)}"><title>${fmtDate(dia)}: ${s ? fmtHM(s) : 'sem estudo'}</title></rect>`);
      if (d === 0) {
        const mes = isoToDate(dia).getMonth();
        if (mes !== ultimoMes) {
          meses.push(html`<text x=${28 + w * (cel + gap)} y="11" class="eixo">${monthShort(mes)}</text>`);
          ultimoMes = mes;
        }
      }
    }
  }
  return html`<svg class="grafico heatmap" viewBox="0 0 ${W} ${H}" width=${W * 1.25} height=${H * 1.25} role="img" aria-label="Constância de estudo">
    ${meses}
    ${['seg', '', 'qua', '', 'sex', '', 'dom'].map((t, i) => t && html`<text x="0" y=${18 + i * (cel + gap) + 10} class="eixo">${t}</text>`)}
    ${cells}
  </svg>`;
}
