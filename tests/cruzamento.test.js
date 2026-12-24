// Testes do cruzamento de matérias entre concursos. Chamado por tests/test.js: testesCruzamento(t, eq, ok).

import { store, emptyData, migrate, importBackup } from '../js/store.js';
import { mesclarDados } from '../js/merge.js';
import { todayISO, addDaysISO, isConcluido } from '../js/utils.js';
import * as A from '../js/actions.js';
import * as S from '../js/selectors.js';
import { normalizarNome, compararDisciplinas, compararAssuntos, buscarCorrespondencias, concursosComProgresso, assuntosEmComum, equivalentes, MARCA_EXEMPLO } from '../js/cruzamento.js';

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
    eq(S.getAssunto(b.ids['Pontuação']).status, 'concluido', 'o que vier depois sincroniza sozinho');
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

  const st = (id) => S.getAssunto(id).status;

  caso('sincronia: concluir conclui o igual nos outros concursos', () => {
    const a = criar('PMPE', { Port: ['Crase', 'Pontuação'] });
    const b = criar('GCM', { PORT: ['1. CRASE', ['Pontuação', '', 'andamento']], Info: ['Crase'] });
    const c = criar('TJPE', { Port: [['Crase', '', 'revisado', 7]] });
    const r = A.definirStatus(a.ids.Crase, 'concluido');
    eq(r.map((x) => [x.assuntoId, x.concursoNome]), [[b.ids['1. CRASE'], 'GCM']]);
    const x = S.getAssunto(b.ids['1. CRASE']);
    eq([x.status, x.concluidoEm, x.progressoDe.auto], ['concluido', S.getAssunto(a.ids.Crase).concluidoEm, true]);
    eq([st(b.ids.Crase), st(c.ids.Crase), S.getAssunto(c.ids.Crase).concluidoEm], ['nao_iniciado', 'revisado', 7], 'outra disciplina e mais avançado');
    eq(A.definirStatus(a.ids['Pontuação'], 'andamento'), [], 'andamento não sincroniza');
    eq([S.totalSegundos(b.id), S.questoesDe(b.id).length], [0, 0]);
    eq(migrate(store.data), store.data, 'sobrevive à validação');
  });
  caso('sincronia: nomes que só diferem na numeração ou em símbolos não se misturam', () => {
    const lista = ['Linguagem C', 'Linguagem C++', '1. Disposições gerais', '5. Disposições gerais'];
    const a = criar('A', { Info: lista });
    const b = criar('B', { Info: lista });
    const c = criar('C', { Info: ['3. Disposições gerais'] });
    A.definirStatus(a.ids['Linguagem C'], 'concluido');
    A.definirStatus(a.ids['5. Disposições gerais'], 'concluido');
    eq(lista.map((n) => st(b.ids[n])), ['concluido', 'nao_iniciado', 'nao_iniciado', 'concluido']);
    eq(st(c.ids['3. Disposições gerais']), 'nao_iniciado', 'ambíguo: pergunta em vez de adivinhar');
    const r = assuntosEmComum(store.data, c.id);
    ok(r.iguais.length === 0 && r.pendentes > 0 && r.parecidos.every((p) => !p.mesmoNome));
    eq(buscarCorrespondencias(store.data, c.id).iguais, []);
  });
  caso('sincronia: concluir, revisar e desmarcar volta ao começo; Desfazer volta um passo', () => {
    const a = criar('A', { Port: ['Crase'] });
    const b = criar('B', { Port: [['Crase', '', 'andamento']] });
    const c = criar('C', { Port: ['Crase'] });
    const tudo = () => [a, b, c].map((x) => st(x.ids.Crase));
    A.definirStatus(a.ids.Crase, 'concluido');
    const r = A.definirStatus(a.ids.Crase, 'revisado');
    A.desfazerSincronia(r.map((x) => x.assuntoId));
    eq(tudo(), ['revisado', 'concluido', 'concluido']);
    A.definirStatus(a.ids.Crase, 'concluido');
    A.definirStatus(a.ids.Crase, 'nao_iniciado');
    eq(tudo(), ['nao_iniciado', 'andamento', 'nao_iniciado']);
    for (const s of ['concluido', 'revisado', 'concluido', 'andamento']) A.definirStatus(a.ids.Crase, s);
    eq(tudo(), ['andamento', 'andamento', 'nao_iniciado']);
  });
  caso('sincronia: o que a pessoa fez em um concurso não some ao desmarcar em outro', () => {
    const a = criar('A', { Port: ['Crase'] });
    const b = criar('B', { Port: ['Crase'] });
    const c = criar('C', { Port: ['Crase'] });
    const r = A.definirStatus(a.ids.Crase, 'concluido');
    A.definirStatus(b.ids.Crase, 'nao_iniciado');
    A.definirStatus(b.ids.Crase, 'concluido');
    eq(A.desfazerSincronia([b.ids.Crase]), 0, 'aviso antigo');
    A.definirStatus(a.ids.Crase, 'nao_iniciado');
    eq([st(b.ids.Crase), st(c.ids.Crase)], ['concluido', 'concluido'], 'B sustenta o C');
    A.definirStatus(b.ids.Crase, 'nao_iniciado');
    eq(st(c.ids.Crase), 'nao_iniciado', 'ninguém mais sustenta');
    A.definirStatus(a.ids.Crase, 'concluido');
    A.iniciarSessao({ concursoId: b.id, disciplinaId: S.disciplinasDe(b.id)[0].id, duracaoMin: 30 });
    A.finalizarSessao({ assuntoIds: [b.ids.Crase], concluirIds: [] });
    A.definirStatus(a.ids.Crase, 'nao_iniciado');
    eq([r.length, st(b.ids.Crase)], [2, 'concluido'], 'estudado em B: é de B');
  });
  caso('sincronia: nome repetido no mesmo edital pergunta', () => {
    const a = criar('A', { Adm: ['Conceito', 'Atos', 'Conceito'] });
    const b = criar('B', { Adm: ['Conceito', 'Poderes', 'Conceito'] });
    const c = criar('C', { Adm: ['Conceito'] });
    const ids = (x) => S.assuntosDe(S.disciplinasDe(x.id)[0].id).filter((y) => y.nome === 'Conceito');
    eq(A.definirStatus(ids(a)[0].id, 'concluido'), []);
    eq(A.definirStatus(ids(c)[0].id, 'concluido'), []);
    A.definirStatus(ids(a)[0].id, 'nao_iniciado');
    A.decidirVinculos([{ a: ids(a)[0].id, b: ids(b)[1].id, ligado: true }]);
    A.definirStatus(ids(a)[0].id, 'concluido');
    eq(ids(b).map((x) => x.status), ['nao_iniciado', 'concluido']);
  });
  caso('sincronia: numeração de item é ignorada; a que pode mudar o sentido pergunta', () => {
    const sincroniza = (x, y) => {
      store.data = emptyData();
      const a = criar('A', { Info: [x] });
      const b = criar('B', { Info: [y] });
      A.definirStatus(a.ids[x], 'concluido');
      const foi = isConcluido(st(b.ids[y]));
      const r = assuntosEmComum(store.data, b.id);
      eq([r.iguais.length, r.parecidos.filter((p) => !p.mesmoNome).length], foi ? [1, 0] : [0, 1], `${x} x ${y}: oferecido para confirmar`);
      return foi;
    };
    for (const [x, y] of [['1.2 Crase', '3. Crase'], ['3.2 Crase', 'Crase'], ['1 Compreensão e interpretação de textos', '4 Compreensão e interpretação de textos'],
      ['1. Segurança pública', '7) SEGURANÇA PÚBLICA'], ['Disposições gerais', '5. Disposições gerais'], ['Pós-moderno', 'Pós moderno']]) ok(sincroniza(x, y), `${x} x ${y}`);
    for (const [x, y] of [['I - Guerra Mundial', 'II - Guerra Mundial'], ['1 Guerra Mundial', '2 Guerra Mundial'], ['10 Windows', '11 Windows'],
      ['C - Linguagem de programação', 'R - Linguagem de programação'], ['x > 0', 'x < 0'], ['Fator Rh+', 'Fator Rh-'],
      ['5. Disposições gerais', '1. Disposições gerais']]) ok(!sincroniza(x, y), `${x} x ${y}`);
  });
  caso('sincronia: desmarcar desfaz só o que ela fez', () => {
    const a = criar('A', { Port: ['Crase', 'Pontuação'] });
    const b = criar('B', { Port: [['Crase', '', 'andamento'], ['Pontuação', '', 'concluido', 3]] });
    A.definirStatus(a.ids.Crase, 'concluido');
    A.definirStatus(a.ids['Pontuação'], 'concluido');
    A.definirStatus(a.ids.Crase, 'andamento');
    A.definirStatus(a.ids['Pontuação'], 'andamento');
    const x = S.getAssunto(b.ids.Crase);
    eq([x.status, x.concluidoEm, x.progressoDe], ['andamento', null, undefined]);
    eq(st(b.ids['Pontuação']), 'concluido', 'concluído por conta própria');
    A.definirStatus(a.ids.Crase, 'revisado');
    A.definirStatus(a.ids.Crase, 'concluido');
    eq(st(b.ids.Crase), 'concluido', 'de revisado para concluído');
    A.definirStatus(b.ids.Crase, 'revisado');
    A.definirStatus(a.ids.Crase, 'nao_iniciado');
    eq(st(b.ids.Crase), 'revisado', 'a pessoa avançou depois: não mexe');
  });
  caso('sincronia: revisar sobe o que já estava concluído, e voltar devolve', () => {
    const a = criar('A', { Port: [['Crase', '', 'concluido', 1]] });
    const b = criar('B', { Port: [['Crase', '', 'concluido', 2]] });
    A.definirStatus(a.ids.Crase, 'revisado');
    eq([st(b.ids.Crase), S.getAssunto(b.ids.Crase).concluidoEm], ['revisado', 2]);
    A.definirStatus(a.ids.Crase, 'nao_iniciado');
    eq([st(b.ids.Crase), S.getAssunto(b.ids.Crase).concluidoEm], ['concluido', 2]);
  });
  caso('sincronia: botão Desfazer devolve os outros e mantém este', () => {
    const a = criar('A', { Port: ['Crase'] });
    const b = criar('B', { Port: [['Crase', '', 'andamento']] });
    const r = A.definirStatus(a.ids.Crase, 'concluido');
    eq(A.desfazerSincronia(r.map((x) => x.assuntoId)), 1);
    eq([st(a.ids.Crase), st(b.ids.Crase)], ['concluido', 'andamento']);
    eq(A.desfazerSincronia(r.map((x) => x.assuntoId)), 0);
  });
  caso('sincronia: vale ao finalizar uma sessão', () => {
    const a = criar('A', { Port: ['Crase'] });
    const b = criar('B', { Port: ['Crase'] });
    A.iniciarSessao({ concursoId: a.id, disciplinaId: S.disciplinasDe(a.id)[0].id, duracaoMin: 30 });
    const r = A.finalizarSessao({ assuntoIds: [a.ids.Crase], concluirIds: [a.ids.Crase] });
    eq([r.length, st(b.ids.Crase), S.sessoesDe(b.id).length], [1, 'concluido', 0]);
  });
  caso('sincronia: parecido só depois de confirmado; separar um igual desliga', () => {
    const a = criar('PMPE', { 'Direito Constitucional': ['Direitos e garantias fundamentais', 'Segurança pública'] });
    const b = criar('GCM', { 'Direito Constitucional': ['Garantias fundamentais', 'Segurança pública'] });
    const [a1, b1] = [a.ids['Direitos e garantias fundamentais'], b.ids['Garantias fundamentais']];
    let r = assuntosEmComum(store.data, a.id);
    eq([r.iguais.length, r.parecidos.length, r.pendentes, r.parecidos[0].ligado], [1, 1, 1, null]);
    A.definirStatus(a1, 'concluido');
    eq(st(b1), 'nao_iniciado');
    A.definirStatus(a1, 'nao_iniciado');
    A.decidirVinculos([{ a: b1, b: a1, ligado: true }, { a: a.ids['Segurança pública'], b: b.ids['Segurança pública'], ligado: false }]);
    r = assuntosEmComum(store.data, a.id);
    eq([r.iguais[0].ligado, r.parecidos[0].ligado, r.pendentes], [false, true, 0]);
    A.definirStatus(a1, 'concluido');
    A.definirStatus(a.ids['Segurança pública'], 'concluido');
    eq([st(b1), st(b.ids['Segurança pública'])], ['concluido', 'nao_iniciado']);
    eq(buscarCorrespondencias(store.data, b.id).total, 0, 'separado não é oferecido na importação');
    A.excluirAssunto(b1);
    eq(store.data.vinculos.length, 1, 'decisão de assunto excluído sai');
    A.excluirConcurso(a.id);
    eq(store.data.vinculos, []);
  });
  caso('sincronia: dois assuntos ligados ao mesmo não concluem um ao outro', () => {
    const a = criar('A', { Port: ['Concordância verbal', 'Concordância nominal'] });
    const b = criar('B', { Port: ['Concordância verbal e nominal'] });
    const c = criar('C', { Port: ['Concordância nominal'] });
    const alvo = b.ids['Concordância verbal e nominal'];
    A.decidirVinculos(Object.values(a.ids).map((id) => ({ a: id, b: alvo, ligado: true })));
    A.definirStatus(a.ids['Concordância verbal'], 'concluido');
    eq([st(alvo), st(a.ids['Concordância nominal']), st(c.ids['Concordância nominal'])], ['concluido', 'nao_iniciado', 'nao_iniciado']);
  });
  caso('sincronia: o exemplo do tour não troca nada com os concursos de verdade', () => {
    const a = criar('PMPE', { Port: ['Crase'] });
    const x = criar('Exemplo', { Port: ['Crase'] });
    A.salvarConcurso(x.id, { infos: { observacoes: `${MARCA_EXEMPLO} Pode apagar. (1)` } });
    eq(A.definirStatus(x.ids.Crase, 'concluido'), []);
    A.definirStatus(a.ids.Crase, 'concluido');
    eq([concursosComProgresso(store.data, x.id), buscarCorrespondencias(store.data, x.id).total], [[], 0], 'nem recebe');
    A.definirStatus(a.ids.Crase, 'nao_iniciado');
    eq([st(a.ids.Crase), equivalentes(store.data, a.ids.Crase), concursosComProgresso(store.data, a.id), assuntosEmComum(store.data, a.id).iguais], ['nao_iniciado', [], [], []]);
  });
  caso('sincronia: conta no ritmo; o importado continua fora', () => {
    const a = criar('A', { Port: ['Crase', 'Pontuação', 'Sintaxe'] });
    const b = criar('B', { Port: ['Crase', 'Pontuação', 'Sintaxe'] });
    const meta = { dataInicio: addDaysISO(todayISO(), -10), dataMetaZerar: addDaysISO(todayISO(), 30) };
    A.salvarConcurso(b.id, meta);
    const projecao = () => S.ritmo(store.data.concursos.find((c) => c.id === b.id)).projecao;
    A.definirStatus(a.ids.Crase, 'concluido');
    ok(projecao(), 'auto conta');
    A.desfazerSincronia([b.ids.Crase]);
    A.importarProgresso([{ assuntoId: b.ids.Crase, origemId: a.ids.Crase }]);
    eq(projecao(), null);
    A.definirStatus(a.ids.Crase, 'revisado');
    eq([st(b.ids.Crase), projecao()], ['revisado', null], 'importado e depois revisado');
  });
  caso('sincronia: dois aparelhos', () => {
    const a = criar('A', { Port: ['Crase', 'Regência'] });
    const b = criar('B', { Port: ['Crase', 'Regência verbal'] });
    const base = structuredClone(store.data);
    A.definirStatus(a.ids.Crase, 'concluido');
    A.decidirVinculos([{ a: a.ids['Regência'], b: b.ids['Regência verbal'], ligado: true }]);
    const local = structuredClone(store.data);
    store.data = structuredClone(base);
    A.decidirVinculos([{ a: b.ids['Regência verbal'], b: a.ids['Regência'], ligado: true }]);
    A.definirStatus(b.ids.Crase, 'andamento');
    const r = mesclarDados(base, local, store.data);
    eq([r.assuntos.find((x) => x.id === b.ids.Crase).status, r.vinculos.length], ['concluido', 1]);
    // Cada aparelho concluiu um: os dois são próprios, em qualquer ordem de mescla.
    const em = (dados, fn) => {
      store.data = structuredClone(dados);
      fn();
      return structuredClone(store.data);
    };
    const um = em(base, () => A.definirStatus(a.ids.Crase, 'concluido'));
    for (const [s, esperado] of [['concluido', 'concluido'], ['andamento', 'andamento']]) {
      const dois = em(base, () => A.definirStatus(b.ids.Crase, s));
      for (const [x, y] of [[um, dois], [dois, um]]) {
        store.data = mesclarDados(base, x, y);
        eq([st(a.ids.Crase), st(b.ids.Crase)], ['concluido', 'concluido']);
        A.definirStatus(a.ids.Crase, 'nao_iniciado');
        eq(st(b.ids.Crase), esperado, 'o que foi feito no outro aparelho fica');
      }
    }
    const sincronizado = structuredClone(um);
    const confirmou = em(sincronizado, () => A.registrarSessaoManual({ concursoId: b.id, disciplinaId: S.disciplinasDe(b.id)[0].id, assuntoIds: [b.ids.Crase], dataISO: '2026-01-10', minutos: 30 }));
    const desfez = em(sincronizado, () => A.definirStatus(a.ids.Crase, 'nao_iniciado'));
    for (const [x, y] of [[confirmou, desfez], [desfez, confirmou]]) {
      const m = mesclarDados(sincronizado, x, y).assuntos.find((z) => z.id === b.ids.Crase);
      eq([m.status, m.progressoDe], ['concluido', undefined], 'estudado em um aparelho, desfeito no outro');
    }
    const par = { a: a.ids['Regência'], b: b.ids['Regência verbal'] };
    const v = (ligado, quando) => em(base, () => {
      A.decidirVinculos([{ ...par, ligado }]);
      store.data.vinculos[0].em = quando;
    });
    eq([mesclarDados(base, v(true, 1), v(false, 2)), mesclarDados(base, v(false, 2), v(true, 1))].map((m) => m.vinculos[0].ligado), [false, false], 'vale a decisão mais nova');
    const backup = em(base, () => {});
    store.data = structuredClone(local);
    importBackup(JSON.stringify(backup));
    eq(store.data.vinculos, undefined, 'backup sem vínculos não herda os atuais');
    const antigo = structuredClone(base);
    delete antigo.vinculos;
    eq(mesclarDados(antigo, local, antigo).vinculos.length, 1, 'nuvem gravada por versão antiga');
    store.data = structuredClone(local);
    A.excluirAssunto(a.ids['Regência']);
    eq(mesclarDados(base, local, store.data).vinculos.length, 0);
  });

  store.data = anterior;
}
