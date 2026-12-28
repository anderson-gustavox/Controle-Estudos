// Utilitários gerais: ids, normalização de texto, datas e formatação (pt-BR).

export const uid = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Remove acentos, apara e deixa minúsculo. */
export const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/** Normaliza nomes de colunas/chaves: "Data Prova" -> "data_prova". */
export const normKey = (s) => norm(s).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';

/* ---------------------------- Datas ---------------------------- */

const pad = (n) => String(n).padStart(2, '0');

export const dateToISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const todayISO = () => dateToISO(new Date());

export const isoToDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** Diferença em dias (b - a) entre duas datas ISO (AAAA-MM-DD). */
export const daysBetween = (a, b) =>
  Math.round((isoToDate(b) - isoToDate(a)) / 86400000);

export const addDaysISO = (iso, n) => {
  const d = isoToDate(iso);
  d.setDate(d.getDate() + n);
  return dateToISO(d);
};

/** ISO da data local de um timestamp (ms). */
export const tsToISO = (ts) => dateToISO(new Date(ts));

/**
 * Converte valores de planilha em AAAA-MM-DD.
 * Aceita Date, número serial do Excel, "AAAA-MM-DD" e "DD/MM/AAAA".
 * Retorna null se não for uma data válida.
 */
export function parseDate(v) {
  if (isBlank(v)) return null;
  if (v instanceof Date && !isNaN(v)) return dateToISO(v);
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    // Serial do Excel (base 1899-12-30)
    const ms = Math.round((v - 25569) * 86400000);
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const s = String(v).trim();
  let y, m, d;
  let mt = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (mt) [, y, m, d] = mt.map(Number);
  else if ((mt = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
    [, d, m, y] = mt.map(Number);
  } else return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dateToISO(dt);
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export const fmtDate = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
export const fmtDateShort = (iso) => {
  if (!iso) return '—';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
};
export const fmtDateLong = (iso) => {
  if (!iso) return '—';
  const dt = isoToDate(iso);
  return `${dt.getDate()} ${MESES[dt.getMonth()]} ${dt.getFullYear()}`;
};
export const weekdayShort = (iso) => DIAS[isoToDate(iso).getDay()];
export const monthShort = (i) => MESES[i];

/** Segunda-feira da semana de uma data ISO. */
export const weekStartISO = (iso) => {
  const d = isoToDate(iso);
  const wd = (d.getDay() + 6) % 7; // 0 = segunda
  d.setDate(d.getDate() - wd);
  return dateToISO(d);
};

/* ---------------------------- Listas ---------------------------- */

/**
 * Lista colada → um item por linha, sem marcador nem numeração ("- ", "1. ", "2.3 ", "a lista 1 X / 2 Y").
 * Número que faz parte do nome fica: "1º Reinado", "8.112/90", "1988: a Constituição".
 */
export function separarLista(txt) {
  const linhas = String(txt).split('\n').map((l) => l.replace(/^\s*(?:[-–—•*]+\s*)?/, '').trim()).filter(Boolean);
  // "1 Crase", "2 Verbos": sem ponto, só é numeração se todas as linhas seguem a contagem
  const soltos = linhas.map((l) => Number(l.match(/^(\d{1,3})\s+\p{L}/u)?.[1] ?? NaN));
  const contagem = linhas.length > 1 && soltos.every((n, i) => n === soltos[0] + i);
  const numeracao = contagem ? /^\d+\s+/ : /^(?:\d{1,3}(?:\.\d{1,2})*[.)](?:\s+|(?=(?![ºª])\p{L}))|\d{1,2}(?:\.\d{1,2})+\s+)/u;
  return linhas.map((l) => l.replace(numeracao, '').trim()).filter(Boolean);
}

/* -------------------------- Formatação -------------------------- */

/** 5400 -> "1h 30min" */
export function fmtHM(seconds, { short = false } = {}) {
  const s = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h === 0) return `${m}min`;
  if (m === 0 || short) return `${h}h`;
  return `${h}h ${pad(m)}min`;
}

/** Horas decimais com 1 casa: 5400 -> "1,5h" */
export const fmtHours = (seconds) => `${fmtNum((seconds || 0) / 3600, 1)}h`;

/** 3725 -> "1:02:05", 125 -> "02:05" */
export function fmtClock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(ss)}` : `${pad(m)}:${pad(ss)}`;
}

// Montar o formato custa bem mais que usá-lo, e a tela do edital formata centenas de números de uma vez.
const formatos = {};
export const fmtNum = (n, dec = 0) =>
  (formatos[dec] ??= new Intl.NumberFormat('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec })).format(Number(n || 0));

export const fmtPct = (ratio, dec = 0) =>
  ratio === null || ratio === undefined || isNaN(ratio) ? '—' : `${fmtNum(ratio * 100, dec)}%`;

/** "4.500,00" -> 4500 ; "2.400" -> 2400 ; "1.5" -> 1.5 ; "72" -> 72 ; retorna null se inválido. */
export function parseNumberBR(v) {
  if (isBlank(v)) return null;
  if (typeof v === 'number') return v;
  let s = String(v).trim().replace(/[^\d,.-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  // Sem vírgula, pontos em grupos de 3 dígitos são separador de milhar (padrão brasileiro).
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

/** Normaliza incidência; retorna 'alta' | 'media' | 'baixa' | '' (vazio) ou null (inválido). */
export function parseIncidencia(v) {
  if (isBlank(v)) return '';
  const n = norm(v);
  if (n === 'alta' || n === 'alto') return 'alta';
  if (n === 'media' || n === 'medio') return 'media';
  if (n === 'baixa' || n === 'baixo') return 'baixa';
  return null;
}

export const INCIDENCIA_LABEL = { alta: 'Alta', media: 'Média', baixa: 'Baixa', '': '—' };
export const INCIDENCIA_PESO = { alta: 3, media: 2, baixa: 1, '': 2 };
export const INCIDENCIA_ORDEM = { alta: 0, media: 1, baixa: 2, '': 1.5 };

export const STATUS = {
  nao_iniciado: 'Não iniciado',
  andamento: 'Em andamento',
  concluido: 'Concluído',
  revisado: 'Revisado',
};
export const STATUS_ORDEM = ['nao_iniciado', 'andamento', 'concluido', 'revisado'];
export const isConcluido = (status) => status === 'concluido' || status === 'revisado';

export const plural = (n, um, varios) => `${fmtNum(n)} ${n === 1 ? um : varios}`;

/** Paleta das disciplinas (o vermelho fica reservado para destaque). */
export const PALETA = [
  '#60A5FA', '#F59E0B', '#34D399', '#A78BFA', '#F472B6', '#22D3EE',
  '#FB923C', '#A3E635', '#E879F9', '#2DD4BF', '#FACC15', '#818CF8',
  '#94A3B8', '#FDA4AF', '#86EFAC', '#C4B5FD',
];

export function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
