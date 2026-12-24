// Pré para pós-edital: compara o edital cadastrado com a planilha do edital novo e atualiza sem perder o progresso.
// O assunto que continua é o mesmo registro (mesmo id): status, horas, questões e ciclo ficam ligados a ele.

import { update } from './store.js';
import { novaDisciplina, novoAssunto, removerDisciplinas, removerAssuntos, tirarDoCiclo } from './actions.js';
import { camposConcurso } from './importer.js';
import { compararDisciplinas, compararAssuntos, normalizarNome, marcasDiferem, nomeGenerico, ehExemplo, equivalentes, idVinculo } from './cruzamento.js';
import { norm } from './utils.js';

const CAMPOS_DISC = ['tipo', 'bloco', 'qtdQuestoes', 'peso', 'notaMinima', 'notaCorteAnterior'];
/** A incidência que a pessoa já preencheu é pesquisa dela: a planilha nova só completa a que falta. */
const camposAssunto = (a) => (a.incidencia ? ['legislacao'] : ['legislacao', 'incidencia']);
const literal = (x) => `${norm(x.nome)}|${norm(x.subassunto)}`; // mantém numeração e símbolos
const porOrdem = (a, b) => a.ordem - b.ordem;
const diferente = (a, b) => String(a ?? '').trim() !== String(b ?? '').trim();
/** Campos preenchidos no edital novo que mudam o que está salvo. Célula vazia não apaga nada. */
const mudancas = (campos, atual, novo) => campos.filter((k) => diferente(novo[k], '') && diferente(novo[k], atual[k]))
  .map((campo) => ({ campo, de: atual[campo] ?? '', para: novo[campo] }));

const nomeDoAssunto = (x) => `${normalizarNome(x.nome)}|${normalizarNome(x.subassunto)}`;

/**
 * Liga cada disciplina nova a no máximo uma antiga: as de mesmo nome, depois as parecidas e, por fim, as que trocaram de
 * nome mas têm pelo menos metade dos assuntos iguais ("Legislação Específica" -> "Normas da PMPE").
 */
function casarDisciplinas(antigas, novas, separadas, velhos, linhas, comEstudo) {
  const par = new Map(); // nome novo -> disciplina antiga
  const usadas = new Set();
  for (const tipo of ['igual', 'parecida']) {
    for (const n of novas) {
      if (par.has(n.nome)) continue;
      const a = antigas.find((x) => !usadas.has(x.id) && compararDisciplinas(x.nome, n.nome) === tipo && !(tipo === 'parecida' && separadas.has(x.id)));
      if (!a) continue;
      par.set(n.nome, a);
      usadas.add(a.id);
    }
  }
  const nomesDe = (lista) => new Set(lista.filter((x) => !nomeGenerico(x)).map(nomeDoAssunto));
  const livres = novas.filter((n) => !par.has(n.nome)).map((n) => ({ nome: n.nome, nomes: nomesDe(linhas.filter((x) => x.disciplina === n.nome)) }));
  const candidatas = [];
  for (const a of antigas) {
    if (usadas.has(a.id) || separadas.has(a.id)) continue;
    const meus = velhos.filter((x) => x.disciplinaId === a.id);
    for (const { nome, nomes } of livres) {
      const iguais = meus.filter((x) => nomes.has(nomeDoAssunto(x)));
      // Um assunto só em comum não basta, a não ser que a disciplina só tenha ele.
      if (!iguais.length || iguais.length * 2 < meus.length || (iguais.length < 2 && meus.length > 1)) continue;
      candidatas.push({ a, nome, parte: iguais.length / meus.length, n: iguais.length, estudados: iguais.filter((x) => comEstudo.has(x.id)).length });
    }
  }
  // Primeiro a que tem mais estudo a preservar, depois a mais parecida.
  candidatas.sort((x, y) => y.estudados - x.estudados || y.parte - x.parte || y.n - x.n);
  for (const { a, nome } of candidatas) {
    if (usadas.has(a.id) || par.has(nome)) continue;
    par.set(nome, a);
    usadas.add(a.id);
  }
  return par;
}

/**
 * Compara sem alterar nada.
 * @param previa resultado de lerArquivo (importer.js)
 * @param separadas ids das disciplinas antigas que a pessoa disse NÃO serem a nova de nome parecido
 * @returns {{
 *   disciplinas: {nome, antiga: object|null, renomeada: boolean, mudancas: {campo, de, para}[]}[],
 *   mantidos: {assunto, novo, mudancas}[],
 *   renomeados: {assunto, disciplina, novo, sugerido: boolean}[],   // para confirmar; sugerido = vem marcado
 *   novos: object[],
 *   removidos: {assunto, disciplina, estudado: boolean}[],
 *   disciplinasFora: {disciplina, segundos, questoes}[],
 *   concurso: {campo, de, para}[], avisos: string[] }}
 */
export function compararEdital(dados, concursoId, previa, separadas = []) {
  const concurso = dados.concursos.find((c) => c.id === concursoId);
  const antigas = dados.disciplinas.filter((d) => d.concursoId === concursoId).sort(porOrdem);
  const discDe = new Map(antigas.map((d) => [d.id, d]));
  const velhos = dados.assuntos.filter((a) => discDe.has(a.disciplinaId))
    .sort((a, b) => discDe.get(a.disciplinaId).ordem - discDe.get(b.disciplinaId).ordem || porOrdem(a, b));
  const recusadas = new Set(separadas);
  const { comEstudo, horas, questoes } = estudos(dados, velhos);
  const par = casarDisciplinas(antigas, previa.disciplinas, recusadas, velhos, previa.assuntos, comEstudo);

  // Linha repetida na planilha entra uma vez só, a não ser que o edital atual já tenha as repetições.
  const contar = (mapa, k) => mapa.set(k, (mapa.get(k) || 0) + 1).get(k);
  const jaTem = new Map();
  velhos.forEach((a) => contar(jaTem, `${a.disciplinaId}|${literal(a)}`));
  const vistos = new Map();
  const linhas = previa.assuntos.filter((n) =>
    contar(vistos, `${norm(n.disciplina)}|${literal(n)}`) <= Math.max(1, jaTem.get(`${par.get(n.disciplina)?.id}|${literal(n)}`) || 0));

  // Pares possíveis, do mais certo ao menos certo. O mesmo assunto pode ter mudado para outra disciplina parecida.
  const tipos = new Map();
  const parecidas = (disc, nome) => {
    const k = `${disc.id}|${nome}`;
    if (!tipos.has(k)) tipos.set(k, !!compararDisciplinas(disc.nome, nome));
    return tipos.get(k);
  };
  const pares = [];
  linhas.forEach((novo, i) => {
    const casada = par.get(novo.disciplina);
    for (const assunto of velhos) {
      const disciplina = discDe.get(assunto.disciplinaId);
      const mesma = casada?.id === disciplina.id;
      if (!mesma && recusadas.has(disciplina.id)) continue;
      const base = { i, novo, assunto, disciplina, mesma, estudado: comEstudo.has(assunto.id), escrito: literal(assunto) === literal(novo) };
      if (!mesma && !parecidas(disciplina, novo.disciplina)) {
        // Mudou para uma matéria sem relação: só com o nome igual, depois de todos os outros, e a pessoa confirma.
        if (nomeDoAssunto(assunto) === nomeDoAssunto(novo)) pares.push({ ...base, nota: 0.1, mudouDeMateria: true });
        continue;
      }
      const nota = compararAssuntos(assunto, novo);
      if (nota) pares.push({ ...base, nota });
    }
  });
  pares.sort((a, b) => b.nota - a.nota || b.mesma - a.mesma || b.escrito - a.escrito || b.estudado - a.estudado || a.i - b.i);
  // "1. Disposições gerais" e "5. Disposições gerais" no mesmo edital: sem o nome igual, a pessoa é quem confirma.
  const repetidos = (lista, disc) => {
    const n = new Map();
    for (const x of lista) {
      const k = `${disc(x)}|${normalizarNome(x.nome)}|${normalizarNome(x.subassunto)}`;
      n.set(k, (n.get(k) || 0) + 1);
    }
    return (x) => n.get(`${disc(x)}|${normalizarNome(x.nome)}|${normalizarNome(x.subassunto)}`) > 1;
  };
  const velhoRepetido = repetidos(velhos, (x) => x.disciplinaId);
  const novoRepetido = repetidos(linhas, (x) => x.disciplina);
  const res = { disciplinas: [], mantidos: [], renomeados: [], novos: [], removidos: [], disciplinasFora: [], concurso: [], avisos: [] };
  const usadosNovos = new Set();
  const usadosVelhos = new Set();
  for (const { i, novo, assunto, disciplina, mesma, nota, escrito, mudouDeMateria } of pares) {
    if (usadosNovos.has(i) || usadosVelhos.has(assunto.id)) continue;
    usadosNovos.add(i);
    usadosVelhos.add(assunto.id);
    const certo = escrito || !(velhoRepetido(assunto) || novoRepetido(novo) || marcasDiferem(assunto, novo));
    if (nota === 2 && mesma && certo) res.mantidos.push({ assunto, novo, mudancas: mudancas(camposAssunto(assunto), assunto, novo) });
    else res.renomeados.push({ assunto, disciplina, novo, sugerido: certo && (mudouDeMateria ? !nomeGenerico(novo, 3) : nota >= 1) });
  }
  res.novos = linhas.filter((_, i) => !usadosNovos.has(i));

  res.renomeados.forEach((r) => (r.estudado = comEstudo.has(r.assunto.id)));
  res.removidos = velhos.filter((a) => !usadosVelhos.has(a.id))
    .map((assunto) => ({ assunto, disciplina: discDe.get(assunto.disciplinaId), estudado: comEstudo.has(assunto.id) }));

  res.disciplinas = previa.disciplinas.map((n) => {
    const antiga = par.get(n.nome) ?? null;
    return {
      nome: n.nome, antiga, renomeada: !!antiga && normalizarNome(antiga.nome) !== normalizarNome(n.nome),
      mudancas: antiga ? mudancas(CAMPOS_DISC, antiga, n) : [],
    };
  });
  const continuam = new Set([...par.values()].map((d) => d.id));
  res.disciplinasFora = antigas.filter((d) => !continuam.has(d.id))
    .map((disciplina) => ({ disciplina, segundos: horas.get(disciplina.id) || 0, questoes: questoes.get(disciplina.id) || 0 }));

  // O nome do concurso fica como a pessoa escolheu.
  const { infos, nome, ...campos } = camposNovos(concurso, previa);
  res.concurso = [
    ...mudancas(Object.keys(campos), concurso, campos),
    ...mudancas(Object.keys(infos), concurso.infos || {}, infos),
  ];
  if (velhos.length && res.removidos.length > velhos.length / 2) {
    res.avisos.push(`${res.removidos.length} dos ${velhos.length} assuntos atuais não estão nesta planilha. Confira se ela tem o edital inteiro.`);
  }
  if (campos.dataProva && concurso.dataMetaZerar > campos.dataProva) {
    res.avisos.push('A sua meta de zerar o edital fica depois da nova data da prova. Ajuste na aba Meta.');
  }
  return res;
}

/** O que já foi estudado: assuntos com status, sessão ou questão; horas e questões por disciplina. */
function estudos(dados, assuntos) {
  const comEstudo = new Set(assuntos.filter((a) => a.status !== 'nao_iniciado').map((a) => a.id));
  const horas = new Map();
  const questoes = new Map();
  for (const s of dados.sessoes) {
    s.assuntoIds?.forEach((id) => comEstudo.add(id));
    horas.set(s.disciplinaId, (horas.get(s.disciplinaId) || 0) + (s.segundosLiquidos || 0));
  }
  for (const q of dados.questoes) {
    comEstudo.add(q.assuntoId);
    questoes.set(q.disciplinaId, (questoes.get(q.disciplinaId) || 0) + (q.feitas || 0));
  }
  return { comEstudo, horas, questoes };
}

function camposNovos(concurso, previa) {
  const campos = camposConcurso(previa.concurso);
  if (ehExemplo(concurso)) delete campos.infos.observacoes; // é a marca que o separa dos concursos de verdade
  return campos;
}

/** Id tirado do conteúdo: a mesma planilha aplicada em dois aparelhos cria os mesmos registros, e a mescla não duplica. */
function idDoConteudo(ocupados, ...partes) {
  for (let n = 0; ; n++) {
    let [a, b] = [0xdeadbeef, 0x41c6ce57];
    for (const ch of [...partes, n].join('|')) {
      a = Math.imul(a ^ ch.codePointAt(0), 2654435761);
      b = Math.imul(b ^ ch.codePointAt(0), 1597334677);
    }
    const id = `e${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
    if (!ocupados.has(id)) {
      ocupados.add(id);
      return id;
    }
  }
}

/**
 * Aplica a planilha do edital novo e marca o concurso como pós-edital.
 * @param {object} escolhas
 *   separadas: ids de disciplinas (como em compararEdital) · mesmos: ids dos `renomeados` confirmados
 *   remover: ids dos assuntos que saem (de `removidos` e dos `renomeados` recusados); os outros ficam, marcados como fora do edital
 *   removerEstudados: os de `remover` que a pessoa viu como já estudados e mesmo assim quis tirar; um assunto que passou a
 *     ter estudo depois da prévia (outra aba, nuvem) não é removido
 *   manterDisciplinas: ids de `disciplinasFora` que ficam mesmo sem nenhum assunto
 * @returns {{mantidos, novos, removidos, ficaram, disciplinasNovas, disciplinasRemovidas, cicloDesatualizado: boolean}}
 */
export function aplicarPosEdital(concursoId, previa, { separadas = [], mesmos = [], remover = [], removerEstudados = [], manterDisciplinas = [] } = {}) {
  let res;
  update((d) => {
    if (!d.concursos.some((c) => c.id === concursoId)) throw new Error('Este concurso foi excluído em outro aparelho ou aba.');
    if (d.sessaoAtiva?.concursoId === concursoId) throw new Error('Há um estudo em andamento neste concurso. Finalize antes de atualizar o edital.');
    if (previa.erros.length || !previa.assuntos.length) throw new Error('Corrija os erros da planilha antes de atualizar o edital.');
    const r = compararEdital(d, concursoId, previa, separadas);
    const confirmados = new Set(mesmos);
    const aceitos = [...r.mantidos, ...r.renomeados.filter((x) => confirmados.has(x.assunto.id))];
    const recusados = r.renomeados.filter((x) => !confirmados.has(x.assunto.id));
    // Quem muda de nome continua sincronizado com quem já era o mesmo assunto nos outros concursos.
    const irmaos = aceitos.map(({ assunto }) => [assunto.id, equivalentes(d, assunto.id).map((x) => x.assunto.id)]);

    // Disciplinas
    const alvo = new Map();
    let ordem = 0;
    let disciplinasNovas = 0;
    let pesoMudou = false;
    let voltou = false; // disciplina que tinha saído do edital (e do ciclo)
    const ocupados = new Set([...d.disciplinas, ...d.assuntos].map((x) => x.id));
    for (const n of previa.disciplinas) {
      const { _linha, auto, ...campos } = n;
      const { antiga, mudancas: m } = r.disciplinas.find((x) => x.nome === n.nome);
      let disc = antiga;
      if (disc) {
        disc.nome = n.nome;
        m.forEach(({ campo, para }) => (disc[campo] = para));
        for (const k of ['professorMaterial', 'observacoes']) disc[k] ||= n[k];
        pesoMudou ||= m.some(({ campo }) => campo === 'peso' || campo === 'qtdQuestoes');
        disc.ordem = ordem++;
        voltou ||= !!disc.foraDoEdital;
        delete disc.foraDoEdital;
      } else {
        disc = novaDisciplina(concursoId, { ...campos, id: idDoConteudo(ocupados, concursoId, norm(n.nome)) }, ordem++);
        d.disciplinas.push(disc);
        disciplinasNovas++;
      }
      alvo.set(n.nome, disc.id);
    }
    r.disciplinasFora.forEach((x) => (x.disciplina.ordem = ordem++));

    // Assuntos: os que continuam mudam no lugar; a ordem passa a ser a do edital novo.
    const posicao = new Map(previa.assuntos.map((n, i) => [n, i]));
    for (const { assunto: a, novo } of aceitos) {
      const mudou = mudancas(camposAssunto(a), a, novo);
      Object.assign(a, { disciplinaId: alvo.get(novo.disciplina), nome: novo.nome, subassunto: novo.subassunto, ordem: posicao.get(novo) });
      mudou.forEach(({ campo, para }) => (a[campo] = para));
      a.observacoes ||= novo.observacoes;
      delete a.foraDoEdital;
    }
    const novos = [...r.novos, ...recusados.map((x) => x.novo)];
    for (const n of novos) {
      d.assuntos.push(novoAssunto(alvo.get(n.disciplina), {
        id: idDoConteudo(ocupados, concursoId, norm(n.disciplina), literal(n)),
        nome: n.nome, subassunto: n.subassunto, incidencia: n.incidencia, legislacao: n.legislacao, observacoes: n.observacoes,
      }, posicao.get(n)));
    }

    // O que saiu do edital
    const cientes = new Set(removerEstudados);
    const pedidos = new Set(remover);
    const foraDoNovo = [...r.removidos, ...recusados];
    const saem = new Set(foraDoNovo.filter((x) => pedidos.has(x.assunto.id) && (!x.estudado || cientes.has(x.assunto.id))).map((x) => x.assunto.id));
    const fora = foraDoNovo.map((x) => x.assunto);
    const removidos = fora.filter((a) => saem.has(a.id));
    const ficaram = fora.filter((a) => !saem.has(a.id));
    ficaram.forEach((a, i) => Object.assign(a, { foraDoEdital: true, ordem: previa.assuntos.length + i }));
    removerAssuntos(d, new Set(removidos.map((a) => a.id)));
    const comAssunto = new Set(d.assuntos.map((a) => a.disciplinaId));
    const vazias = r.disciplinasFora.map((x) => x.disciplina.id).filter((id) => !comAssunto.has(id) && !manterDisciplinas.includes(id));
    const temCiclo = d.ciclos.some((c) => c.concursoId === concursoId && !c.concluidoEm);
    // A disciplina que ficou só pelo histórico não cai mais na prova: sai do ciclo e não entra nos próximos.
    const guardadas = r.disciplinasFora.map((x) => x.disciplina).filter((x) => !vazias.includes(x.id));
    guardadas.forEach((x) => (x.foraDoEdital = true));
    const saiuDoCiclo = tirarDoCiclo(d, new Set(guardadas.map((x) => x.id)));
    removerDisciplinas(d, new Set(vazias));

    manterLigados(d, irmaos);

    const concurso = d.concursos.find((c) => c.id === concursoId);
    const { infos, nome, ...campos } = camposNovos(concurso, previa);
    Object.assign(concurso, campos, { infos: { ...(concurso.infos || {}), ...infos }, situacao: 'pos' });
    res = {
      mantidos: aceitos.length, novos: novos.length, removidos: removidos.length, ficaram: ficaram.length,
      disciplinasNovas, disciplinasRemovidas: vazias.length,
      cicloDesatualizado: temCiclo && (disciplinasNovas > 0 || vazias.length > 0 || saiuDoCiclo || voltou || pesoMudou),
    };
  });
  return res;
}

function manterLigados(d, irmaos) {
  const novos = [];
  for (const [id, antes] of irmaos) {
    if (!antes.length) continue;
    const agora = new Set(equivalentes(d, id).map((x) => x.assunto.id));
    for (const outro of antes) if (!agora.has(outro)) novos.push({ id: idVinculo(id, outro), a: id, b: outro, ligado: true, em: Date.now() });
  }
  if (novos.length) d.vinculos = [...new Map([...(d.vinculos || []), ...novos].map((v) => [v.id, v])).values()];
}
