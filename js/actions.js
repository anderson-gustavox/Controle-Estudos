// Ações que alteram os dados (CRUD, sessões de estudo, ciclos, questões).

import { store, update } from './store.js';
import { uid, tsToISO, todayISO, parseDate, STATUS_ORDEM, isConcluido } from './utils.js';
import { cicloAtual } from './selectors.js';
import { nivelStatus, daSincronia, idVinculo, propagarConclusao, recolherConclusao, devolverConclusao, herdarConclusao, parceiros, aposRenomear, semSeparar } from './cruzamento.js';

/* ----------------------------- Concursos ----------------------------- */

export function criarConcurso(campos) {
  const c = {
    id: uid(), criadoEm: Date.now(), metodo: 'ciclo', ponderarIncidencia: false,
    situacao: '', // 'pre' | 'pos' | '' (não informado: concursos criados antes desta opção)
    nome: '', orgao: '', banca: '', cargo: '', dataProva: '', dataMetaZerar: '', dataInicio: '',
    infos: {}, ...campos,
  };
  update((d) => d.concursos.push(c));
  return c;
}

export function salvarConcurso(id, patch) {
  update((d) => {
    const c = d.concursos.find((x) => x.id === id);
    if (c) Object.assign(c, patch);
  });
}

export function excluirConcurso(id) {
  update((d) => {
    const discIds = new Set(d.disciplinas.filter((x) => x.concursoId === id).map((x) => x.id));
    const ids = new Set(d.assuntos.filter((x) => discIds.has(x.disciplinaId)).map((x) => x.id));
    semSeparar(d, ids, () => (d.assuntos = d.assuntos.filter((x) => !ids.has(x.id))));
    d.disciplinas = d.disciplinas.filter((x) => x.concursoId !== id);
    d.concursos = d.concursos.filter((x) => x.id !== id);
    d.ciclos = d.ciclos.filter((x) => x.concursoId !== id);
    d.sessoes = d.sessoes.filter((x) => x.concursoId !== id);
    d.questoes = d.questoes.filter((x) => x.concursoId !== id);
    if (d.sessaoAtiva?.concursoId === id) d.sessaoAtiva = null;
  });
}

/* ------------------------ Disciplinas e assuntos ------------------------ */

export const novaDisciplina = (concursoId, campos, ordem) => ({
  id: uid(), concursoId, nome: '', tipo: '', bloco: '', qtdQuestoes: '', peso: '', notaMinima: '',
  notaCorteAnterior: '', professorMaterial: '', observacoes: '', ordem, ...campos,
});

export const novoAssunto = (disciplinaId, campos, ordem) => ({
  id: uid(), disciplinaId, nome: '', subassunto: '', incidencia: '', status: 'nao_iniciado',
  legislacao: '', observacoes: '', ordem, concluidoEm: null, ...campos,
});

/** O registro pode ter sumido com a janela aberta: excluído em outro aparelho e sincronizado, ou em outra aba. */
function exigir(lista, id, aviso) {
  const x = lista.find((y) => y.id === id);
  if (!x) throw new Error(`${aviso} em outro aparelho ou aba.`);
  return x;
}

/** @returns {{herdados, levados}} o que mudou por causa dos outros concursos (ver aposRenomear) */
export function salvarDisciplina(concursoId, id, campos) {
  let sincronia = SEM_SINCRONIA;
  update((d) => {
    if (id) {
      const disc = exigir(d.disciplinas, id, 'Esta disciplina foi excluída');
      const renomeou = campos.nome !== undefined && campos.nome !== disc.nome;
      const antes = parceiros(d, renomeou ? d.assuntos.filter((a) => a.disciplinaId === id).map((a) => a.id) : []);
      Object.assign(disc, campos);
      sincronia = aposRenomear(d, antes);
    } else {
      const ordem = Math.max(0, ...d.disciplinas.filter((x) => x.concursoId === concursoId).map((x) => x.ordem + 1));
      d.disciplinas.push(novaDisciplina(concursoId, campos, ordem));
    }
  });
  return sincronia;
}

export function excluirDisciplina(id) {
  update((d) => {
    removerDisciplinas(d, new Set([id]));
  });
}

/** Tira as disciplinas, seus assuntos e o lugar delas no ciclo aberto. Altera `d`. */
export function removerDisciplinas(d, ids) {
  const assuntos = new Set(d.assuntos.filter((x) => ids.has(x.disciplinaId)).map((x) => x.id));
  semSeparar(d, assuntos, () => (d.assuntos = d.assuntos.filter((x) => !assuntos.has(x.id))));
  d.disciplinas = d.disciplinas.filter((x) => !ids.has(x.id));
  tirarDoCiclo(d, ids);
}

/** Tira as disciplinas do ciclo aberto. Altera `d`. @returns se alguma tinha blocos nele */
export function tirarDoCiclo(d, ids) {
  let mudou = false;
  // Os blocos parciais também saem do ciclo: senão ficariam pendentes para sempre e o ciclo nunca fecharia.
  // As horas continuam nas sessões.
  for (const c of d.ciclos) {
    if (c.concluidoEm) continue;
    mudou ||= c.blocos.some((b) => ids.has(b.disciplinaId));
    c.blocos = c.blocos.filter((b) => !ids.has(b.disciplinaId));
    c.blocos.forEach((b, i) => (b.posicao = i));
    c.disciplinas = c.disciplinas.filter((x) => !ids.has(x.disciplinaId));
    verificarFimCiclo(c);
  }
  if (mudou) d.ciclos = d.ciclos.filter((c) => c.concluidoEm || c.blocos.length); // não sobrou nada para estudar nele
  return mudou;
}

export function moverDisciplina(id, delta) {
  update((d) => {
    const disc = d.disciplinas.find((x) => x.id === id);
    const lista = d.disciplinas.filter((x) => x.concursoId === disc.concursoId).sort((a, b) => a.ordem - b.ordem);
    const i = lista.indexOf(disc);
    const j = i + delta;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    lista.forEach((x, k) => (x.ordem = k));
  });
}

const SEM_SINCRONIA = { herdados: [], levados: [] };

/**
 * Salva um assunto; com `varios` (array de nomes) cria vários de uma vez. O que já está concluído em outro concurso
 * entra concluído. @returns {{herdados, levados}} como em salvarDisciplina
 */
export function salvarAssunto(disciplinaId, id, campos, varios = null) {
  let sincronia = SEM_SINCRONIA;
  update((d) => {
    if (id) {
      const a = exigir(d.assuntos, id, 'Este assunto foi excluído');
      const renomeou = ['nome', 'subassunto'].some((k) => campos[k] !== undefined && campos[k] !== a[k]);
      const antes = parceiros(d, renomeou ? [id] : []);
      Object.assign(a, campos);
      sincronia = aposRenomear(d, antes);
      return;
    }
    delete exigir(d.disciplinas, disciplinaId, 'Esta disciplina foi excluída').foraDoEdital;
    let ordem = Math.max(0, ...d.assuntos.filter((x) => x.disciplinaId === disciplinaId).map((x) => x.ordem + 1));
    const nomes = varios ?? [campos.nome];
    const novos = nomes.map((nome) => novoAssunto(disciplinaId, { ...campos, nome }, ordem++));
    d.assuntos.push(...novos);
    sincronia = { herdados: herdarConclusao(d, novos.map((a) => a.id)), levados: [] };
  });
  return sincronia;
}

export function excluirAssunto(id) {
  update((d) => removerAssuntos(d, new Set([id])));
}

/** Tira os assuntos e limpa as referências: as horas e questões continuam contando na disciplina. Altera `d`. */
export function removerAssuntos(d, ids) {
  semSeparar(d, ids, () => (d.assuntos = d.assuntos.filter((x) => !ids.has(x.id))));
  for (const s of d.sessoes) if (s.assuntoIds?.some((x) => ids.has(x))) s.assuntoIds = s.assuntoIds.filter((x) => !ids.has(x));
  for (const q of d.questoes) if (ids.has(q.assuntoId)) q.assuntoId = null;
  if (ids.has(d.sessaoAtiva?.assuntoId)) d.sessaoAtiva.assuntoId = null;
  for (const q of d.sessaoAtiva?.questoes || []) if (ids.has(q.assuntoId)) q.assuntoId = null;
}

/**
 * Muda o status e mantém os outros concursos em dia: concluir conclui também os assuntos equivalentes; voltar atrás
 * desfaz neles só o que tinha sido concluído por causa deste.
 * @returns {{assuntoId, concursoId, concursoNome}[]} o que foi concluído nos outros concursos
 */
export function definirStatus(id, status) {
  let sincronizados = [];
  update((d) => {
    const a = d.assuntos.find((x) => x.id === id);
    if (!a) return;
    anotarNaSessao(d, a);
    sincronizados = mudarStatus(d, a, status);
  });
  return sincronizados;
}

function mudarStatus(d, a, status) {
  const antes = nivelStatus(a.status);
  // A pessoa decidiu aqui: deixa de depender do outro concurso. O importado que ela desmarcou, se for refeito, é estudo daqui.
  if (a.progressoDe?.auto || !isConcluido(status)) delete a.progressoDe;
  a.status = status;
  a.concluidoEm = isConcluido(status) ? a.concluidoEm || Date.now() : null;
  if (nivelStatus(status) > antes) return propagarConclusao(d, [a.id]);
  if (nivelStatus(status) < antes) recolherConclusao(d, a.id);
  return [];
}

/** Com o cronômetro ligado, guarda como o assunto estava antes da primeira mudança, para confirmar ao finalizar. */
function anotarNaSessao(d, a) {
  const s = d.sessaoAtiva;
  if (!s || d.disciplinas.find((x) => x.id === a.disciplinaId)?.concursoId !== s.concursoId) return;
  s.marcados ??= [];
  if (!s.marcados.some((m) => m.id === a.id)) s.marcados.push({ id: a.id, antes: a.status, ...(a.progressoDe ? { de: { ...a.progressoDe } } : {}) });
}

/**
 * Assuntos que avançaram no edital durante a sessão. Quem marcou e voltou atrás fica de fora.
 * @returns {{assunto, antes: string, de?: object}[]} de: o progressoDe que o assunto tinha
 */
export function marcadosNaSessao(d = store.data) {
  return (d.sessaoAtiva?.marcados || []).flatMap(({ id, antes, de }) => {
    const assunto = d.assuntos.find((a) => a.id === id);
    return assunto && nivelStatus(assunto.status) > nivelStatus(antes) ? [{ assunto, antes: antes || 'nao_iniciado', ...(de ? { de } : {}) }] : [];
  });
}

/** Estudar o assunto neste concurso torna próprio o que a sincronia tinha concluído. */
function tornarProprios(d, ids) {
  for (const a of d.assuntos) if (ids.includes(a.id) && daSincronia(a)) delete a.progressoDe;
}

/** Desfaz a última sincronia (o "Desfazer" do aviso), sem mexer no assunto que a pessoa concluiu. */
export function desfazerSincronia(assuntoIds) {
  let n = 0;
  update((d) => {
    n = devolverConclusao(d, assuntoIds);
  });
  return n;
}

/**
 * Guarda se dois assuntos de concursos diferentes são o mesmo (ligado: true) ou não (false).
 * Só decide; para trazer o progresso que já existe, use importarProgresso.
 * @param {{a: string, b: string, ligado: boolean}[]} decisoes
 */
export function decidirVinculos(decisoes) {
  update((d) => {
    const ids = new Set(d.assuntos.map((x) => x.id));
    const mapa = new Map((d.vinculos || []).map((v) => [v.id, v]));
    for (const { a, b, ligado } of decisoes) {
      if (a === b || !ids.has(a) || !ids.has(b)) continue;
      const id = idVinculo(a, b);
      mapa.set(id, { id, a, b, ligado: !!ligado, em: Date.now() });
    }
    d.vinculos = [...mapa.values()];
  });
}

/**
 * Copia o status de assuntos de outros concursos (ver cruzamento.js). Nunca rebaixa; se o mesmo destino vier
 * mais de uma vez, vale o mais avançado. Horas, sessões e questões não são copiadas. O que ficar concluído aqui passa
 * também para os demais concursos que têm o mesmo assunto (`outros`, como em definirStatus).
 * @param {{assuntoId: string, origemId: string}[]} pares
 */
export function importarProgresso(pares) {
  const alterados = new Map();
  let outros = [];
  update((d) => {
    const agora = Date.now();
    const porId = new Map(d.assuntos.map((a) => [a.id, a]));
    for (const { assuntoId, origemId } of pares) {
      const a = porId.get(assuntoId);
      const o = porId.get(origemId);
      if (!a || !o || STATUS_ORDEM.indexOf(o.status) <= STATUS_ORDEM.indexOf(a.status)) continue;
      const concursoId = d.disciplinas.find((x) => x.id === o.disciplinaId)?.concursoId ?? '';
      a.status = o.status;
      // Data real da conclusão, lá na origem: com a de hoje, pareceria que tudo foi estudado de uma vez agora.
      a.concluidoEm = isConcluido(o.status) ? a.concluidoEm || o.concluidoEm || agora : null;
      a.progressoDe = {
        concursoId, concursoNome: d.concursos.find((c) => c.id === concursoId)?.nome ?? '',
        assuntoId: o.id, status: o.status, em: agora,
      };
      alterados.set(a.id, a.status);
    }
    // Não volta para o concurso de onde veio: lá, o que não está concluído ainda não foi estudado.
    const concursoDe = new Map(d.disciplinas.map((x) => [x.id, x.concursoId]));
    outros = propagarConclusao(d, [...alterados.keys()], agora, {
      herdado: true, vale: (alvo, id) => concursoDe.get(porId.get(alvo).disciplinaId) !== porId.get(id).progressoDe.concursoId,
    });
  });
  const concluidos = [...alterados.values()].filter(isConcluido).length;
  return { total: alterados.size, concluidos, andamento: alterados.size - concluidos, outros };
}

/* ------------------------------- Ciclos ------------------------------- */

/** Salva um ciclo novo. Se `substituir`, o ciclo aberto atual é trocado (mantém horas já feitas no histórico de sessões). */
export function salvarCiclo(ciclo, { substituirId = null } = {}) {
  update((d) => {
    if (substituirId) {
      const antigo = d.ciclos.find((c) => c.id === substituirId);
      if (antigo) {
        ciclo.numero = antigo.numero;
        ciclo.iniciadoEm = antigo.iniciadoEm;
        d.ciclos = d.ciclos.filter((c) => c.id !== substituirId);
      }
    }
    d.ciclos.push(ciclo);
  });
}

export function encerrarCiclo(id) {
  update((d) => {
    const c = d.ciclos.find((x) => x.id === id);
    if (c && !c.concluidoEm) c.concluidoEm = Date.now();
  });
}

export function alternarBloco(cicloId, blocoId) {
  update((d) => {
    const c = d.ciclos.find((x) => x.id === cicloId);
    const b = c?.blocos.find((x) => x.id === blocoId);
    if (!b) return;
    if (b.status === 'feito') {
      // Desmarcar = "não fiz este bloco": zera o tempo dele, devolvendo o saldo à matéria
      b.status = 'pendente';
      b.segundosFeitos = 0;
    } else b.status = 'feito';
    verificarFimCiclo(c);
  });
}

function verificarFimCiclo(c) {
  if (c.blocos.length && c.blocos.every((b) => b.status === 'feito')) c.concluidoEm ??= Date.now();
  else if (c.concluidoEm && c.blocos.some((b) => b.status !== 'feito')) c.concluidoEm = null;
}

/**
 * Credita horas líquidas no ciclo aberto, respeitando o limite de cada matéria.
 * - Com blocoId: enche primeiro esse bloco; o que sobrar vai para os outros blocos pendentes da mesma matéria.
 * - Sem blocoId (escolha livre): preenche os blocos pendentes da matéria, na ordem.
 * O que passar do total planejado da matéria no ciclo não entra no ciclo (fica só nas estatísticas).
 * Com dataISO (registro manual): estudo de antes do início do ciclo não entra nele.
 * @returns {number} segundos efetivamente creditados no ciclo
 */
function creditarCiclo(d, { concursoId, blocoId, disciplinaId, segundos, marcarFeito, dataISO = null }) {
  const ciclo = d.ciclos
    .filter((c) => c.concursoId === concursoId && !c.concluidoEm)
    .sort((a, b) => b.numero - a.numero)[0];
  if (!ciclo) return 0;
  if (dataISO && dataISO < tsToISO(ciclo.iniciadoEm)) return 0;
  const escolhido = blocoId && ciclo.blocos.find((b) => b.id === blocoId && b.disciplinaId === disciplinaId);
  const fila = ciclo.blocos.filter((b) => b.disciplinaId === disciplinaId && b.status !== 'feito' && b !== escolhido);
  if (escolhido && escolhido.status !== 'feito') fila.unshift(escolhido);
  let resto = segundos;
  for (const b of fila) {
    if (resto <= 0) break;
    const usa = Math.min(Math.max(0, b.duracaoMin * 60 - (b.segundosFeitos || 0)), resto);
    b.segundosFeitos = (b.segundosFeitos || 0) + usa;
    resto -= usa;
    if (b.segundosFeitos >= b.duracaoMin * 60) b.status = 'feito';
  }
  // Menos de 1 min não dá para estudar: as telas já mostram a matéria como completa, e o ciclo ficaria preso por segundos
  const faltam = fila.filter((b) => b.status !== 'feito');
  if (resto < segundos && faltam.reduce((t, b) => t + b.duracaoMin * 60 - (b.segundosFeitos || 0), 0) < 60) {
    for (const b of faltam) b.status = 'feito';
  }
  if (marcarFeito) {
    const b = escolhido || ciclo.blocos.find((x) => x.disciplinaId === disciplinaId && x.status !== 'feito' && x.segundosFeitos > 0);
    if (b) b.status = 'feito';
  }
  verificarFimCiclo(ciclo);
  return segundos - resto;
}

export function definirModoCiclo(cicloId, modo) {
  update((d) => {
    const c = d.ciclos.find((x) => x.id === cicloId);
    if (c) c.modo = modo === 'livre' ? 'livre' : 'sequencial';
  });
}

/* --------------------------- Sessão de estudo --------------------------- */

export const segundosLiquidos = (s, agora = Date.now()) => {
  if (!s) return 0;
  const fim = s.pausadoEm ?? agora;
  const pausas = (s.pausas || []).reduce((t, p) => t + (p.fim - p.inicio), 0);
  return Math.max(0, (fim - s.inicio - pausas) / 1000);
};

/**
 * Inicia o temporizador. Em sessão do ciclo, `limiteSeg` é o saldo da matéria no ciclo:
 * a duração nunca passa dele e o app avisa quando ele é atingido.
 */
export function iniciarSessao({ concursoId, disciplinaId, assuntoId = null, blocoId = null, cicloId = null, duracaoMin, limiteSeg = null, foraDoCiclo = false }) {
  const disciplina = store.data.disciplinas.find((d) => d.id === disciplinaId);
  if (disciplina && disciplina.concursoId !== concursoId) throw new Error('Essa matéria é de outro concurso.');
  let alvoSeg = Math.round(duracaoMin * 60);
  if (limiteSeg !== null) alvoSeg = Math.min(alvoSeg, Math.round(limiteSeg));
  update((d) => {
    d.sessaoAtiva = {
      id: uid(), concursoId, disciplinaId, assuntoId, blocoId, cicloId, foraDoCiclo,
      limiteSeg: limiteSeg !== null ? Math.round(limiteSeg) : null,
      alvoSeg, inicio: Date.now(), pausas: [], pausadoEm: null, avisado: false, avisadoLimite: false,
    };
  });
}

export function pausarSessao() {
  update((d) => {
    const s = d.sessaoAtiva;
    if (s && !s.pausadoEm) s.pausadoEm = Date.now();
  });
}

export function retomarSessao() {
  update((d) => {
    const s = d.sessaoAtiva;
    if (s?.pausadoEm) {
      s.pausas.push({ inicio: s.pausadoEm, fim: Date.now() });
      s.pausadoEm = null;
    }
  });
}

export function adicionarTempo(min) {
  update((d) => {
    const s = d.sessaoAtiva;
    if (s) {
      const novo = s.alvoSeg + min * 60;
      s.alvoSeg = s.limiteSeg ? Math.min(novo, s.limiteSeg) : novo;
      s.avisado = false;
    }
  });
}

export function marcarAvisado(campo = 'avisado') {
  update((d) => {
    if (d.sessaoAtiva) d.sessaoAtiva[campo] = true;
  });
}

/** Questões lançadas com o relógio ligado: ficam na sessão e só entram nas estatísticas quando ela é finalizada. */
export function lancarNaSessao({ assuntoId = null, feitas, acertos, fonte = '' }) {
  const erro = erroQuestoes(feitas, acertos);
  if (erro) throw new Error(erro);
  update((d) => {
    const s = d.sessaoAtiva;
    if (s) s.questoes = [...(s.questoes || []), { id: uid(), assuntoId, feitas, acertos, fonte, em: Date.now() }];
  });
}

/** Tira um lançamento da sessão. @returns função que o devolve ao mesmo lugar, enquanto a sessão estiver aberta */
export function tirarDaSessao(id) {
  const s = store.data.sessaoAtiva;
  const onde = (s?.questoes || []).findIndex((q) => q.id === id);
  if (onde < 0) return () => {};
  const tirada = { ...s.questoes[onde] };
  update((d) => { d.sessaoAtiva.questoes = d.sessaoAtiva.questoes.filter((q) => q.id !== id); });
  return () => update((d) => {
    const atual = d.sessaoAtiva;
    if (atual?.id !== s.id || atual.questoes?.some((q) => q.id === id)) return;
    atual.questoes = [...(atual.questoes || [])];
    atual.questoes.splice(onde, 0, tirada);
  });
}

export function descartarSessao() {
  update((d) => {
    d.sessaoAtiva = null;
  });
}

/**
 * Finaliza a sessão ativa.
 * @param {object} r { assuntoIds, concluirIds, incompletosIds?, desfazerIds?, marcarBlocoFeito, questoes, segundosAjustados? }
 *   questoes: {feitas, acertos, fonte} do total (vai para o assunto quando só um foi estudado), ou uma lista com um
 *   lançamento por assunto: {assuntoId, feitas, acertos, fonte}[]; null se não houve. As lançadas com o relógio ligado
 *   (lancarNaSessao) entram junto
 *   incompletosIds: estudados sem terminar; o que foi concluído nesta sessão volta para em andamento
 *   desfazerIds: marcados sem querer durante a sessão; voltam ao status de antes
 * @returns o que foi concluído também nos outros concursos (como em definirStatus)
 */
export function finalizarSessao(r) {
  const unico = r.assuntoIds?.length === 1 ? r.assuntoIds[0] : null;
  const lancamentos = Array.isArray(r.questoes) ? r.questoes : r.questoes?.feitas > 0 ? [{ ...r.questoes, assuntoId: unico }] : [];
  for (const q of lancamentos) {
    const erro = erroQuestoes(q.feitas, q.acertos);
    if (erro) throw new Error(erro);
  }
  let sincronizados = [];
  update((d) => {
    const s = d.sessaoAtiva;
    if (!s) return;
    const agora = Date.now();
    for (const { assunto, antes, de } of marcadosNaSessao(d)) {
      if (r.incompletosIds?.includes(assunto.id) && isConcluido(assunto.status) && !isConcluido(antes)) mudarStatus(d, assunto, 'andamento');
      if (!r.desfazerIds?.includes(assunto.id)) continue;
      mudarStatus(d, assunto, antes);
      if (de) assunto.progressoDe = { ...de }; // se tinha vindo de outro concurso, continua dependendo dele
    }
    const seg = Math.round(r.segundosAjustados ?? segundosLiquidos(s, agora));
    const pausas = [...s.pausas];
    if (s.pausadoEm) pausas.push({ inicio: s.pausadoEm, fim: agora });
    d.sessoes.push({
      id: s.id, concursoId: s.concursoId, cicloId: s.cicloId, cicloBlocoId: s.blocoId,
      disciplinaId: s.disciplinaId, assuntoIds: r.assuntoIds || [],
      inicio: s.inicio, fim: agora, segundosLiquidos: seg, pausas,
      ...(s.foraDoCiclo ? { foraDoCiclo: true } : {}),
    });
    if (!s.foraDoCiclo) {
      creditarCiclo(d, {
        concursoId: s.concursoId, blocoId: s.blocoId, disciplinaId: s.disciplinaId,
        segundos: seg, marcarFeito: r.marcarBlocoFeito,
      });
    }
    tornarProprios(d, [...(r.assuntoIds || []), ...(r.concluirIds || [])]);
    const novos = [];
    for (const a of d.assuntos) {
      if (r.concluirIds?.includes(a.id)) {
        if (!isConcluido(a.status)) novos.push(a.id);
        if (a.status !== 'revisado') a.status = 'concluido';
        a.concluidoEm ??= agora;
      } else if (r.assuntoIds?.includes(a.id) && a.status === 'nao_iniciado') a.status = 'andamento';
    }
    sincronizados = propagarConclusao(d, novos, agora);
    for (const q of s.questoes || []) {
      if (erroQuestoes(q.feitas, q.acertos)) continue; // backup alterado à mão
      d.questoes.push({
        id: q.id, concursoId: s.concursoId, disciplinaId: s.disciplinaId,
        assuntoId: d.assuntos.some((a) => a.id === q.assuntoId && a.disciplinaId === s.disciplinaId) ? q.assuntoId : null,
        data: tsToISO(q.em || agora), feitas: q.feitas, acertos: q.acertos, fonte: q.fonte || '',
      });
    }
    for (const q of lancamentos) {
      d.questoes.push({
        id: uid(), concursoId: s.concursoId, disciplinaId: s.disciplinaId,
        assuntoId: r.assuntoIds?.includes(q.assuntoId) ? q.assuntoId : null,
        data: tsToISO(agora), feitas: q.feitas, acertos: q.acertos, fonte: q.fonte || '',
      });
    }
    d.sessaoAtiva = null;
  });
  return sincronizados;
}

/** Um dia inteiro: teto para qualquer tempo digitado à mão. */
export const MINUTOS_MAX = 1440;

/** Valida o registro manual. Retorna a mensagem de erro ou null se estiver tudo certo. */
export function erroSessaoManual(dataISO, minutos) {
  if (parseDate(dataISO) !== dataISO) return 'Informe a data do estudo.';
  if (dataISO > todayISO()) return 'A data não pode ser depois de hoje.';
  if (!(minutos >= 1 && minutos <= MINUTOS_MAX)) return `Informe de 1 a ${MINUTOS_MAX} minutos (24 horas).`;
  return null;
}

/** Registro manual de sessão (estudo feito fora do app). */
export function registrarSessaoManual({ concursoId, disciplinaId, assuntoIds, dataISO, minutos }) {
  const erro = erroSessaoManual(dataISO, minutos);
  if (erro) throw new Error(erro);
  const [y, m, dd] = dataISO.split('-').map(Number);
  const inicio = new Date(y, m - 1, dd, 12, 0).getTime();
  const seg = Math.round(minutos * 60);
  update((d) => {
    d.sessoes.push({
      id: uid(), concursoId, cicloId: null, cicloBlocoId: null, disciplinaId, assuntoIds: assuntoIds || [],
      inicio, fim: inicio + seg * 1000, segundosLiquidos: seg, pausas: [], manual: true,
    });
    tornarProprios(d, assuntoIds || []);
    creditarCiclo(d, { concursoId, blocoId: null, disciplinaId, segundos: seg, marcarFeito: false, dataISO });
  });
}

export function excluirSessao(id) {
  update((d) => {
    d.sessoes = d.sessoes.filter((s) => s.id !== id);
  });
}

/* ------------------------------ Questões ------------------------------ */

/** Valida um lançamento de questões. Retorna a mensagem de erro ou null se estiver tudo certo. */
export function erroQuestoes(feitas, acertos) {
  if (!Number.isInteger(feitas) || feitas <= 0) return 'Informe quantas questões fez (número inteiro).';
  if (!Number.isInteger(acertos) || acertos < 0) return 'Acertos deve ser um número inteiro, zero ou mais.';
  if (acertos > feitas) return 'Acertos não podem ser maiores que questões feitas.';
  return null;
}

export function registrarQuestoes(q) {
  const erro = erroQuestoes(q.feitas, q.acertos);
  if (erro) throw new Error(erro);
  update((d) => d.questoes.push({ id: uid(), fonte: '', assuntoId: null, ...q }));
}

export function excluirQuestoes(id) {
  update((d) => {
    d.questoes = d.questoes.filter((q) => q.id !== id);
  });
}

export const temCicloAberto = (cid) => !!cicloAtual(cid);
export const dados = () => store.data;
