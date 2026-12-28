// Montagem do ciclo de estudos: horas por disciplina, divisão em blocos e intercalação.

import { uid, parseNumberBR } from './utils.js';

export const PESO_MAX = 10;

/** Nº de questões ou peso → número (null se inválido). Aqui "1.125" é 1,125: ninguém tem mil e tantas questões na disciplina. */
export const numeroDisciplina = (v) => {
  const s = String(v ?? '').trim();
  return s && Number.isFinite(Number(s)) ? Number(s) : parseNumberBR(s);
};

/**
 * Peso inicial sugerido (1..PESO_MAX) a partir do edital:
 * nº de questões × peso da disciplina. Sem dados, todas ficam com peso médio.
 */
export function pesosSugeridos(disciplinas) {
  const brutos = disciplinas.map((d) => {
    const q = Math.max(0, numeroDisciplina(d.qtdQuestoes) || 0);
    const p = Math.max(0, numeroDisciplina(d.peso) || 0) || 1;
    return q * p;
  });
  const max = Math.max(...brutos, 0);
  const res = {};
  disciplinas.forEach((d, i) => {
    res[d.id] = max > 0 ? (brutos[i] > 0 ? Math.max(1, Math.round((brutos[i] / max) * PESO_MAX)) : 1) : 5;
  });
  return res;
}

/** Horas planejadas por disciplina: horas_ciclo × peso / soma_dos_pesos. */
export function distribuirHoras(pesos, horasTotal) {
  const soma = Object.values(pesos).reduce((a, b) => a + (b > 0 ? b : 0), 0);
  const res = {};
  for (const [id, p] of Object.entries(pesos)) res[id] = soma && p > 0 ? (horasTotal * p) / soma : 0;
  return res;
}

/**
 * Nº de blocos por disciplina: mínimo 1 para quem tem peso, e o total de blocos
 * fica o mais perto possível do tamanho do ciclo (método dos maiores restos).
 * Se o mínimo de 1 bloco estourar o total, os blocos a mais saem de quem ficou mais acima
 * da sua parte exata. O total só passa do alvo quando há mais disciplinas que blocos
 * (ver blocosMinimos).
 */
export function contarBlocos(horas, duracaoMin) {
  const res = {};
  const exatos = Object.entries(horas).map(([id, h]) => [id, h > 0 ? (h * 60) / duracaoMin : 0]);
  const alvo = Math.round(exatos.reduce((t, [, x]) => t + x, 0));
  for (const [id, x] of exatos) res[id] = x > 0 ? Math.max(1, Math.floor(x)) : 0;
  let falta = alvo - Object.values(res).reduce((a, b) => a + b, 0);
  const porResto = exatos.filter(([, x]) => x >= 1).sort((a, b) => (b[1] % 1) - (a[1] % 1));
  for (let i = 0; falta > 0 && porResto.length; i = (i + 1) % porResto.length, falta--) res[porResto[i][0]] += 1;
  const exato = Object.fromEntries(exatos);
  while (falta < 0) {
    const candidatos = Object.keys(res).filter((id) => res[id] > 1);
    if (!candidatos.length) break;
    const id = candidatos.reduce((a, b) => (res[b] - exato[b] > res[a] - exato[a] ? b : a));
    res[id] -= 1;
    falta += 1;
  }
  return res;
}

/** Menor nº de blocos possível num ciclo: 1 por disciplina com peso. */
export const blocosMinimos = (pesos) => Object.values(pesos).filter((p) => p > 0).length;

/**
 * Blocos que o ciclo terá com esses pesos, e se o mínimo de 1 bloco por disciplina
 * o deixou maior que o tamanho pedido (excedeMinimo).
 */
export function resumoBlocos(pesos, horasTotal, duracaoMin) {
  const blocos = contarBlocos(distribuirHoras(pesos, horasTotal), duracaoMin);
  const total = Object.values(blocos).reduce((a, b) => a + b, 0);
  const alvo = Math.round((horasTotal * 60) / duracaoMin);
  return { blocos, total, alvo, excedeMinimo: total > alvo && total === blocosMinimos(pesos) };
}

/**
 * Intercala os blocos para não repetir a mesma disciplina em sequência
 * (round-robin ponderado: cada disciplina espalhada uniformemente pelo ciclo).
 * @param {Array<{id:string, n:number}>} itens na ordem do edital
 * @returns {string[]} sequência de ids de disciplina
 */
export function intercalar(itens) {
  const slots = [];
  itens.forEach(({ id, n }, idx) => {
    for (let i = 0; i < n; i++) slots.push({ id, pos: (i + 0.5) / n, idx });
  });
  slots.sort((a, b) => a.pos - b.pos || a.idx - b.idx);
  const seq = slots.map((s) => s.id);
  // Corrige repetições adjacentes trocando com o próximo bloco diferente
  const n = seq.length;
  for (let i = 1; i < n; i++) {
    const A = seq[i - 1];
    if (seq[i] !== A) continue;
    const perfeito = (j) =>
      seq[j] !== A && seq[j] !== seq[i + 1] && (j - 1 === i || seq[j - 1] !== A) && seq[j + 1] !== A;
    let j = i + 1;
    while (j < n && !perfeito(j)) j++;
    if (j >= n) {
      j = i + 1;
      while (j < n && seq[j] === A) j++;
    }
    if (j < n) [seq[i], seq[j]] = [seq[j], seq[i]];
  }
  return seq;
}

/**
 * Gera um novo ciclo.
 * @param {object} cfg { concursoId, numero, horasDia, diasSemana, horasTotal, duracaoBlocoMin, priorizaIncidencia, pesos: {discId: peso}, ordem: [discId...] }
 */
export function gerarCiclo(cfg) {
  const pesos = {};
  for (const id of cfg.ordem) if (cfg.pesos[id] > 0) pesos[id] = cfg.pesos[id];
  const horas = distribuirHoras(pesos, cfg.horasTotal);
  const nBlocos = contarBlocos(horas, cfg.duracaoBlocoMin);
  const seq = intercalar(cfg.ordem.filter((id) => nBlocos[id] > 0).map((id) => ({ id, n: nBlocos[id] })));
  const blocos = seq.map((disciplinaId, posicao) => ({
    id: uid(), disciplinaId, posicao, duracaoMin: cfg.duracaoBlocoMin, segundosFeitos: 0, status: 'pendente',
  }));
  const semPeso = cfg.ordem.filter((id) => !(cfg.pesos[id] > 0)); // deixadas de fora de propósito: o próximo ciclo lembra
  return {
    id: uid(),
    concursoId: cfg.concursoId,
    numero: cfg.numero,
    horasDia: cfg.horasDia,
    diasSemana: cfg.diasSemana,
    horasTotal: cfg.horasTotal,
    duracaoBlocoMin: cfg.duracaoBlocoMin,
    priorizaIncidencia: !!cfg.priorizaIncidencia,
    modo: cfg.modo === 'livre' ? 'livre' : 'sequencial',
    iniciadoEm: Date.now(),
    concluidoEm: null,
    disciplinas: Object.keys(pesos).map((disciplinaId) => ({
      disciplinaId, peso: pesos[disciplinaId], horasPlanejadas: horas[disciplinaId],
    })),
    blocos,
    ...(semPeso.length ? { semPeso } : {}),
  };
}
