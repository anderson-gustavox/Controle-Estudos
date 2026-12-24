// Testes do cruzamento de matérias entre concursos. Chamado por tests/test.js: testesCruzamento(t, eq, ok).

import { store, emptyData } from '../js/store.js';
import * as A from '../js/actions.js';
import * as S from '../js/selectors.js';
import { normalizarNome, compararDisciplinas, compararAssuntos, buscarCorrespondencias, concursosComProgresso } from '../js/cruzamento.js';

/** edital: { Disciplina: ['Assunto' | ['Assunto', 'Subassunto', 'status', concluidoEm]] } */
function criar(nome, edital) {
  const c = A.criarConcurso({ nome });
  const ids = {};
  for (const [disc, assuntos] of Object.entries(edital)) {
    A.salvarDisciplina(c.id, null, { nome: disc });
    const d = S.disciplinasDe(c.id).find((x) => x.nome === disc);
    for (const x of assuntos) {
      const [n, sub = '', status = 'nao_iniciado', concluidoEm = null] = [].concat(x);
      A.salvarAssunto(d.id, null, { nome: n, subassunto: sub, status, concluidoEm });
      ids[sub ? `${n}/${sub}` : n] = S.assuntosDe(d.id).at(-1).id;
    }
  }
  return { id: c.id, ids };
}
const nomes = (grupos) => grupos.flatMap((g) => g.itens.map((i) => S.labelAssunto(i.assunto)));
const pares = (grupos) => grupos.flatMap((g) => g.itens.map((i) => ({ assuntoId: i.assunto.id, origemId: i.origem.assunto.id })));

export function testesCruzamento(t, eq, ok) {
  const anterior = store.data;
  const caso = (nome, fn) => t(`cruzamento: ${nome}`, () => {
    store.data = emptyData();
    fn();
  });
  const as = (nome, subassunto = '') => ({ nome, subassunto });
  const nota = (a, b) => compararAssuntos([].concat(a).length > 1 ? as(...a) : as([].concat(a)[0]), [].concat(b).length > 1 ? as(...b) : as([].concat(b)[0]));

  caso('normaliza acento, caixa, pontuação e numeração', () => {
    for (const x of ['1.2 Compreensão de Textos.', '1. compreensao de textos', '1 COMPREENSÃO  DE TEXTOS', 'II - Compreensão de textos', 'a) Compreensão de textos;']) {
      eq(normalizarNome(x), 'compreensao de textos', x);
    }
    eq(normalizarNome('Lei nº 8.112/1990'), normalizarNome('Lei 8112/90'));
    ok(normalizarNome('8.112/90') !== normalizarNome('8.666/93'), 'leis diferentes');
    ok(normalizarNome('1ª Guerra Mundial') !== normalizarNome('2ª Guerra Mundial'), 'ordinal não é numeração de item');
  });

  caso('disciplinas iguais, parecidas e diferentes', () => {
    eq(compararDisciplinas('LÍNGUA PORTUGUESA', 'Língua Portuguesa'), 'igual');
    for (const [a, b] of [
      ['Português', 'Língua Portuguesa'], ['Direito Constitucional', 'Noções de Direito Constitucional'],
      ['Informática', 'Noções de Informática Básica'], ['Direito Penal', 'Direito Penal e Processual Penal'],
      ['Raciocínio Lógico', 'Raciocínio Lógico-Matemático'], ['Direito Processual Penal', 'Processo Penal'],
    ]) eq(compararDisciplinas(a, b), 'parecida', `${a} x ${b}`);
    for (const [a, b] of [
      ['Direito Penal', 'Direito Processual Penal'], ['Direito Penal', 'Direito Penal Militar'], ['Direito Constitucional', 'Direito Administrativo'],
      ['História do Brasil', 'História de Pernambuco'], ['Língua Portuguesa', 'Língua Inglesa'], ['Direito', 'Direitos Humanos'],
    ]) eq(compararDisciplinas(a, b), null, `${a} x ${b}`);
  });

  caso('assuntos: parecidos entram, falsos positivos não', () => {
    for (const [a, b] of [
      ['Compreensão e interpretação de textos', 'Interpretação de textos'], ['Crase', 'Emprego do sinal indicativo de crase'],
      ['Direito social', 'Direitos sociais'], ['Ortografia', 'Ortografia oficial'], ['Segurança pública (art. 144)', 'Segurança pública'],
      [['Sintaxe', 'Concordância verbal e nominal'], 'Concordância verbal e nominal'],
      ['Direitos e garantias fundamentais', ['Direitos e garantias fundamentais', 'Direitos individuais']],
    ]) ok(nota(a, b) > 0 && nota(a, b) < 2, `deveria ser parecido: ${a} x ${b}`);
    for (const [a, b] of [
      ['Atos administrativos', 'Poderes administrativos'], ['Concordância nominal', 'Concordância verbal'],
      ['Regência verbal e nominal', 'Concordância verbal e nominal'], ['Crimes contra a pessoa', 'Crimes contra o patrimônio'],
      ['Lei 8.112/90', 'Lei 8.666/93'], ['Lei penal no tempo', 'Lei penal no espaço'], ['Noções gerais', 'Conceitos básicos'],
      [['Sintaxe', 'Crase'], ['Sintaxe', 'Regência']], ['Pena', 'Lei penal'], ['Constituição Federal, art. 5º', 'Constituição Federal, art. 37'],
      ['Crimes contra a administração praticados por funcionário público', 'Crimes contra a administração praticados por particular'],
    ]) eq(nota(a, b), 0, `${a} x ${b}`);
    eq(nota(['1.1 Sintaxe', 'a) Crase'], ['Sintaxe', 'CRASE']), 2);
  });

  caso('separa iguais de parecidos e respeita a disciplina', () => {
    criar('PMPE', {
      'Língua Portuguesa': [['Crase', '', 'concluido'], ['Pontuação', '', 'nao_iniciado']],
      'Direito Constitucional': [['Conceitos básicos', '', 'concluido'], ['Direitos sociais', '', 'revisado']],
    });
    const gcm = criar('GCM', {
      'Língua Portuguesa': ['1. CRASE', 'Pontuação'],
      'Noções de Direito Constitucional': ['Direitos sociais'],
      'Informática': ['Conceitos básicos'],
    });
    const r = buscarCorrespondencias(store.data, gcm.id);
    eq(nomes(r.iguais), ['1. CRASE']);
    eq(nomes(r.parecidos), ['Direitos sociais']);
    eq(r.total, 2);
  });

  caso('entre vários concursos vale o mais avançado; dá para limitar a um', () => {
    const a = criar('A', { Port: [['Crase', '', 'andamento']] });
    const b = criar('B', { Port: [['Crase', '', 'revisado']] });
    const c = criar('C', { Port: ['Crase'] });
    eq(concursosComProgresso(store.data, c.id).map((x) => x.nome), ['A', 'B']);
    eq(buscarCorrespondencias(store.data, c.id).iguais[0].itens[0].origem.assunto.id, b.ids.Crase);
    eq(buscarCorrespondencias(store.data, c.id, a.id).iguais[0].itens[0].origem.assunto.id, a.ids.Crase);
    A.importarProgresso([{ assuntoId: c.ids.Crase, origemId: b.ids.Crase }, { assuntoId: c.ids.Crase, origemId: a.ids.Crase }]);
    eq(S.getAssunto(c.ids.Crase).status, 'revisado');
  });

  caso('importa status, data e origem; não copia horas nem questões', () => {
    const a = criar('PMPE', { Port: [['Crase', '', 'concluido', 1000], ['Pontuação', '', 'andamento']] });
    const disc = S.disciplinasDe(a.id)[0].id;
    A.registrarSessaoManual({ concursoId: a.id, disciplinaId: disc, assuntoIds: [a.ids.Crase], dataISO: '2026-01-10', minutos: 60 });
    A.registrarQuestoes({ concursoId: a.id, disciplinaId: disc, assuntoId: a.ids.Crase, data: '2026-01-10', feitas: 10, acertos: 8 });
    const b = criar('GCM', { Port: ['Crase', 'Pontuação'] });
    const res = A.importarProgresso(pares(buscarCorrespondencias(store.data, b.id).iguais));
    eq(res, { total: 2, concluidos: 1, andamento: 1 });
    const x = S.getAssunto(b.ids.Crase);
    eq([x.status, x.concluidoEm], ['concluido', 1000]);
    eq([x.progressoDe.concursoId, x.progressoDe.concursoNome, x.progressoDe.assuntoId], [a.id, 'PMPE', a.ids.Crase]);
    eq(S.getAssunto(b.ids['Pontuação']).concluidoEm, null);
    eq([S.totalSegundos(b.id), S.questoesDe(b.id).length], [0, 0]);
    eq(JSON.parse(JSON.stringify(x)), x, 'serializável');
    ok(Object.values(x.progressoDe).every((v) => v !== undefined), 'sem undefined');
    eq(buscarCorrespondencias(store.data, b.id).total, 0, 'nada novo depois de importar');
    A.definirStatus(a.ids['Pontuação'], 'concluido');
    eq(nomes(buscarCorrespondencias(store.data, b.id).iguais), ['Pontuação'], 'repetir traz o novo');
    A.excluirConcurso(a.id);
    eq([S.getAssunto(b.ids.Crase).status, buscarCorrespondencias(store.data, b.id).total], ['concluido', 0], 'origem excluída');
  });

  caso('nunca rebaixa', () => {
    const a = criar('A', { Port: [['Crase', '', 'andamento']] });
    const b = criar('B', { Port: [['Crase', '', 'revisado', 5]] });
    eq(buscarCorrespondencias(store.data, b.id).total, 0);
    eq(A.importarProgresso([{ assuntoId: b.ids.Crase, origemId: a.ids.Crase }, { assuntoId: 'x', origemId: 'y' }]).total, 0);
    eq([S.getAssunto(b.ids.Crase).status, S.getAssunto(b.ids.Crase).progressoDe], ['revisado', undefined]);
  });

  store.data = anterior;
}
