// Consultas e cálculos derivados (progresso, ritmo, estatísticas).

import { store } from './store.js';
import {
  todayISO, daysBetween, addDaysISO, tsToISO, weekStartISO, isConcluido,
  INCIDENCIA_PESO, INCIDENCIA_ORDEM, PALETA, parseNumberBR, norm,
} from './utils.js';

const D = () => store.data;

export const getConcurso = (id) => D().concursos.find((c) => c.id === id);

export const disciplinasDe = (cid) =>
  D().disciplinas.filter((d) => d.concursoId === cid).sort((a, b) => a.ordem - b.ordem);

export const getDisciplina = (id) => D().disciplinas.find((d) => d.id === id);
export const getAssunto = (id) => D().assuntos.find((a) => a.id === id);

export const assuntosDe = (did) =>
  D().assuntos.filter((a) => a.disciplinaId === did).sort((a, b) => a.ordem - b.ordem);

export function assuntosDoConcurso(cid) {
  const ids = new Set(disciplinasDe(cid).map((d) => d.id));
  return D().assuntos.filter((a) => ids.has(a.disciplinaId));
}

/** Cor estável por disciplina (pela posição no edital). */
export function corDisciplina(did) {
  const disc = getDisciplina(did);
  if (!disc) return '#6B7280';
  const idx = disciplinasDe(disc.concursoId).findIndex((d) => d.id === did);
  return PALETA[(idx < 0 ? 0 : idx) % PALETA.length];
}

export const nomeDisciplina = (did) => getDisciplina(did)?.nome ?? '(disciplina removida)';

export const labelAssunto = (a) => (a ? (a.subassunto ? `${a.nome} — ${a.subassunto}` : a.nome) : '');

/* ----------------------------- Ciclo ----------------------------- */

export const ciclosDe = (cid) =>
  D().ciclos.filter((c) => c.concursoId === cid).sort((a, b) => a.numero - b.numero);

export const cicloAtual = (cid) => ciclosDe(cid).filter((c) => !c.concluidoEm).pop() ?? null;

export const ultimoCiclo = (cid) => ciclosDe(cid).pop() ?? null;

export const blocoSegFeitos = (b) => Math.min(b.segundosFeitos || 0, b.duracaoMin * 60);

export function cicloProgresso(ciclo) {
  if (!ciclo) return null;
  const porDisc = {};
  let feito = 0;
  let total = 0;
  for (const b of ciclo.blocos) {
    const t = b.duracaoMin * 60;
    const f = b.status === 'feito' ? t : blocoSegFeitos(b);
    total += t;
    feito += f;
    porDisc[b.disciplinaId] ??= { feito: 0, total: 0, blocos: 0, blocosFeitos: 0 };
    porDisc[b.disciplinaId].feito += f;
    porDisc[b.disciplinaId].total += t;
    porDisc[b.disciplinaId].blocos += 1;
    if (b.status === 'feito') porDisc[b.disciplinaId].blocosFeitos += 1;
  }
  const blocosFeitos = ciclo.blocos.filter((b) => b.status === 'feito').length;
  return {
    feito, total, restante: Math.max(0, total - feito),
    pct: total ? feito / total : 0,
    porDisc, blocosFeitos, blocosTotal: ciclo.blocos.length,
  };
}

export const proximoBloco = (ciclo) => ciclo?.blocos.find((b) => b.status !== 'feito') ?? null;

/** Segundos que ainda cabem para a disciplina neste ciclo (limite máximo da matéria). */
export function saldoDisciplina(ciclo, did) {
  if (!ciclo) return 0;
  return ciclo.blocos
    .filter((b) => b.disciplinaId === did && b.status !== 'feito')
    .reduce((t, b) => t + Math.max(0, b.duracaoMin * 60 - (b.segundosFeitos || 0)), 0);
}

/** Disciplinas do ciclo com planejado, feito e saldo, na ordem do ciclo. */
export function materiasDoCiclo(ciclo) {
  if (!ciclo) return [];
  const prog = cicloProgresso(ciclo);
  return ciclo.disciplinas.map((d) => ({
    disciplinaId: d.disciplinaId,
    peso: d.peso,
    feito: prog.porDisc[d.disciplinaId]?.feito || 0,
    total: prog.porDisc[d.disciplinaId]?.total || 0,
    saldo: saldoDisciplina(ciclo, d.disciplinaId),
  }));
}

export const modoCiclo = (ciclo) => (ciclo?.modo === 'livre' ? 'livre' : 'sequencial');

/** Próximo assunto sugerido dentro da disciplina (ordem do edital ± incidência). */
export function proximoAssunto(did, priorizaIncidencia = false) {
  const lista = assuntosDe(did).filter((a) => !isConcluido(a.status) && !a.foraDoEdital);
  if (priorizaIncidencia) {
    lista.sort((a, b) => INCIDENCIA_ORDEM[a.incidencia || ''] - INCIDENCIA_ORDEM[b.incidencia || ''] || a.ordem - b.ordem);
  }
  if (!lista.length) return null;
  // Continua o que já está em andamento (dentro da mesma faixa de incidência, se priorizada)
  const faixa = priorizaIncidencia ? lista.filter((a) => (a.incidencia || '') === (lista[0].incidencia || '')) : lista;
  return faixa.find((a) => a.status === 'andamento') ?? lista[0];
}

/* ----------------------------- Edital ----------------------------- */

/** O que saiu do edital (foraDoEdital) continua guardado, mas não conta: não cai mais na prova. */
export function editalProgresso(cid, ponderado = false) {
  const lista = assuntosDoConcurso(cid).filter((a) => !a.foraDoEdital);
  let total = 0;
  let feito = 0;
  let concluidos = 0;
  for (const a of lista) {
    const w = ponderado ? INCIDENCIA_PESO[a.incidencia || ''] : 1;
    total += w;
    if (isConcluido(a.status)) {
      feito += w;
      concluidos += 1;
    }
  }
  return { total: lista.length, concluidos, pct: total ? feito / total : 0 };
}

/** Data em que o acompanhamento de ritmo começa. */
export const inicioEstudos = (c) => c.dataInicio || tsToISO(c.criadoEm || Date.now());

/**
 * Ritmo para zerar o edital até a data meta.
 * status: 'adiantado' | 'ritmo' | 'atrasado' | null (sem meta)
 */
export function ritmo(c) {
  const hoje = todayISO();
  const prog = editalProgresso(c.id, !!c.ponderarIncidencia);
  const inicio = inicioEstudos(c);
  const res = {
    ...prog, hoje, inicio, meta: c.dataMetaZerar || null, prova: c.dataProva || null,
    diasProva: c.dataProva ? daysBetween(hoje, c.dataProva) : null,
    diasMeta: c.dataMetaZerar ? daysBetween(hoje, c.dataMetaZerar) : null,
    status: null, esperado: null, diffAssuntos: 0, porSemana: null, projecao: null,
  };
  if (!c.dataMetaZerar || !prog.total) return res;

  const totalDias = Math.max(1, daysBetween(inicio, c.dataMetaZerar));
  const passados = Math.max(0, daysBetween(inicio, hoje));
  res.esperado = res.diasMeta < 0 ? 1 : Math.min(1, passados / totalDias); // meta vencida: já era para ter zerado
  const diff = prog.pct - res.esperado; // positivo = adiantado
  res.diffAssuntos = Math.round(Math.abs(diff) * prog.total);
  const tolerancia = Math.max(0.5 / prog.total, 0.01);
  res.status = diff > tolerancia ? 'adiantado' : diff < -tolerancia ? 'atrasado' : 'ritmo';
  if (res.diffAssuntos === 0) res.status = 'ritmo';
  // Sem nenhum assunto concluído não dá para dizer que está "no ritmo" (nem adiantado):
  // enquanto ainda não estiver atrasado, fica como "começando".
  if (prog.concluidos === 0 && res.status !== 'atrasado') res.status = 'inicio';

  const restantes = prog.total - prog.concluidos;
  const semanas = Math.max(res.diasMeta, 1) / 7;
  res.porSemana = res.diasMeta > 0 ? Math.min(restantes, restantes / semanas) : restantes;

  // Projeção pelo ritmo atual (assuntos/dia desde o início)
  if (restantes === 0) res.projecao = hoje;
  else {
    // O que foi importado de outro concurso conta no progresso, mas não como velocidade de estudo neste.
    // O que a sincronização concluiu (auto) conta: foi estudado agora e vale para os dois. O herdado já vinha de antes.
    const proprios = assuntosDoConcurso(c.id).filter((a) => !a.foraDoEdital && isConcluido(a.status) && ((a.progressoDe?.auto && !a.progressoDe.herdado) || !isConcluido(a.progressoDe?.status))).length;
    if (proprios > 0) {
      const porDia = proprios / Math.max(1, passados || 1);
      res.projecao = addDaysISO(hoje, Math.ceil(restantes / porDia));
    }
  }
  return res;
}

/* --------------------------- Horas estudadas --------------------------- */

export const sessoesDe = (cid) => D().sessoes.filter((s) => s.concursoId === cid);

export function horasPorAssunto(cid) {
  const map = {};
  for (const s of sessoesDe(cid)) {
    const ids = s.assuntoIds?.length ? s.assuntoIds : [];
    if (!ids.length) continue;
    const parte = s.segundosLiquidos / ids.length;
    for (const id of ids) map[id] = (map[id] || 0) + parte;
  }
  return map;
}

export function horasPorDisciplina(cid) {
  const map = {};
  for (const s of sessoesDe(cid)) map[s.disciplinaId] = (map[s.disciplinaId] || 0) + s.segundosLiquidos;
  return map;
}

/**
 * Segundos de uma sessão em cada dia: { 'AAAA-MM-DD': segundos }. O que passa da meia-noite conta no dia seguinte,
 * e as pausas saem do dia em que aconteceram. A soma é sempre `segundosLiquidos`.
 * Se a pessoa corrigiu o tempo: para menos, vale o começo da sessão (o relógio ficou ligado à toa no fim);
 * para mais, o que sobra vai para o dia em que começou.
 */
export function segundosPorDia(s) {
  const primeiro = tsToISO(s.inicio);
  const total = s.segundosLiquidos;
  if (s.manual || !(s.fim > s.inicio) || tsToISO(s.fim) === primeiro) return { [primeiro]: total };
  const pausas = [...(s.pausas || [])].sort((a, b) => a.inicio - b.inicio);
  const res = {};
  let resta = total;
  let de = s.inicio;
  const contar = (ate) => {
    while (de < ate && resta > 0) {
      const d = new Date(de);
      const corte = Math.min(ate, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime());
      const seg = Math.min(resta, Math.round((corte - de) / 1000));
      if (seg > 0) res[tsToISO(de)] = (res[tsToISO(de)] || 0) + seg;
      resta -= seg;
      de = corte;
    }
  };
  for (const p of pausas) {
    contar(Math.min(p.inicio, s.fim));
    de = Math.max(de, p.fim);
  }
  contar(s.fim);
  if (resta > 0) {
    // Sobra de arredondamento fica no último dia contado; tempo acrescentado à mão, no dia em que começou
    const dia = resta <= pausas.length + 2 ? Object.keys(res).pop() || primeiro : primeiro;
    res[dia] = (res[dia] || 0) + resta;
  }
  return res;
}

export function horasPorDia(cid) {
  const map = {};
  for (const s of sessoesDe(cid)) {
    for (const [dia, seg] of Object.entries(segundosPorDia(s))) map[dia] = (map[dia] || 0) + seg;
  }
  return map;
}

export const totalSegundos = (cid) => sessoesDe(cid).reduce((t, s) => t + s.segundosLiquidos, 0);

export function horasHojeSemana(cid) {
  const porDia = horasPorDia(cid);
  const hoje = todayISO();
  const seg = weekStartISO(hoje);
  let semana = 0;
  for (const [dia, s] of Object.entries(porDia)) if (dia >= seg && dia <= hoje) semana += s;
  return { hoje: porDia[hoje] || 0, semana };
}

/** Dias seguidos com estudo (conta hoje se já estudou, senão a partir de ontem). */
export function sequencia(cid) {
  const porDia = horasPorDia(cid);
  let dia = todayISO();
  if (!porDia[dia]) dia = addDaysISO(dia, -1);
  let n = 0;
  while (porDia[dia]) {
    n += 1;
    dia = addDaysISO(dia, -1);
  }
  return n;
}

/* ------------------------------ Questões ------------------------------ */

export const questoesDe = (cid) => D().questoes.filter((q) => q.concursoId === cid);

/** Banca penaliza erro? (ex.: "1 errada anula 1 certa") */
export const temPenalidade = (c) => {
  const p = norm(c?.infos?.penalidade_erro);
  return !!p && p !== 'nenhuma' && p !== 'nao' && /anula|descont|penal|errad/.test(p);
};

const acc = () => ({ feitas: 0, acertos: 0 });
const fin = (o) => ({
  ...o, erros: o.feitas - o.acertos,
  pct: o.feitas ? o.acertos / o.feitas : null,
  liquida: o.feitas ? (o.acertos - (o.feitas - o.acertos)) / o.feitas : null,
});

export function questoesStats(cid) {
  const geral = acc();
  const porDisc = {};
  const porAssunto = {};
  for (const q of questoesDe(cid)) {
    geral.feitas += q.feitas;
    geral.acertos += q.acertos;
    porDisc[q.disciplinaId] ??= acc();
    porDisc[q.disciplinaId].feitas += q.feitas;
    porDisc[q.disciplinaId].acertos += q.acertos;
    if (q.assuntoId) {
      porAssunto[q.assuntoId] ??= acc();
      porAssunto[q.assuntoId].feitas += q.feitas;
      porAssunto[q.assuntoId].acertos += q.acertos;
    }
  }
  const mapFin = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, fin(v)]));
  return { geral: fin(geral), porDisc: mapFin(porDisc), porAssunto: mapFin(porAssunto) };
}

/** Assuntos com menor % de acerto (com volume mínimo). */
export function assuntosMaisFracos(cid, minQuestoes = 10, limite = 8) {
  const { porAssunto } = questoesStats(cid);
  return Object.entries(porAssunto)
    .filter(([id, s]) => s.feitas >= minQuestoes && getAssunto(id))
    .map(([id, s]) => ({ assunto: getAssunto(id), ...s }))
    .sort((a, b) => a.pct - b.pct || b.feitas - a.feitas)
    .slice(0, limite);
}

export function disciplinasMaisFracas(cid, minQuestoes = 5, limite = 3) {
  const { porDisc } = questoesStats(cid);
  return Object.entries(porDisc)
    .filter(([id, s]) => s.feitas >= minQuestoes && getDisciplina(id))
    .map(([id, s]) => ({ disciplina: getDisciplina(id), ...s }))
    .sort((a, b) => a.pct - b.pct)
    .slice(0, limite);
}

/** % de acerto por semana (para o gráfico de evolução). */
export function evolucaoAcertos(cid) {
  const semanas = {};
  for (const q of questoesDe(cid)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(q.data ?? '')) continue; // backup alterado à mão
    const w = weekStartISO(q.data);
    semanas[w] ??= acc();
    semanas[w].feitas += q.feitas;
    semanas[w].acertos += q.acertos;
  }
  return Object.keys(semanas)
    .sort()
    .map((w) => ({ x: w, feitas: semanas[w].feitas, pct: semanas[w].feitas ? semanas[w].acertos / semanas[w].feitas : 0 }));
}

/**
 * Nota mínima da disciplina como fração (0–1), se der para interpretar.
 * "50%" -> 0.5 ; "6" com 10 questões -> 0.6 ; "0,5" -> 0.5
 */
export function notaMinimaFracao(disc) {
  const raw = disc?.notaMinima;
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const s = String(raw);
  const n = parseNumberBR(s);
  if (n === null) return null;
  if (s.includes('%')) return n / 100;
  if (n > 0 && n <= 1) return n;
  if (disc.qtdQuestoes && n <= disc.qtdQuestoes) return n / disc.qtdQuestoes;
  if (n <= 100) return n / 100;
  return null;
}
