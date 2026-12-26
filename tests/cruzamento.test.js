// Testes do cruzamento de matérias entre concursos. Chamado por tests/test.js: testesCruzamento(t, eq, ok).

import { store, emptyData, migrate, importBackup } from '../js/store.js';
import { mesclarDados } from '../js/merge.js';
import { todayISO, addDaysISO, isConcluido } from '../js/utils.js';
import * as A from '../js/actions.js';
import * as S from '../js/selectors.js';
import { normalizarNome, compararDisciplinas, compararAssuntos, buscarCorrespondencias, concursosComProgresso, assuntosEmComum, equivalentes, MARCA_EXEMPLO } from '../js/cruzamento.js';

/**
 * edital: { Disciplina: ['Assunto' | ['Assunto', 'Subassunto', 'status', concluidoEm]] }
 * Sem `herda`, cada assunto fica com o status pedido, como nos dados de antes de o edital novo receber o que já foi concluído.
 */
function criar(nome, edital, { herda = false } = {}) {
  const c = A.criarConcurso({ nome });
  const ids = {};
  for (const [disc, assuntos] of Object.entries(edital)) {
    A.salvarDisciplina(c.id, null, { nome: disc });
    const d = S.disciplinasDe(c.id).find((x) => x.nome === disc);
    for (const x of assuntos) {
      const [n, sub = '', status = 'nao_iniciado', concluidoEm = null] = [].concat(x);
      A.salvarAssunto(d.id, null, { nome: n, subassunto: sub, status, concluidoEm });
      const a = S.assuntosDe(d.id).at(-1);
      if (!herda) {
        Object.assign(a, { status, concluidoEm });
        delete a.progressoDe;
      }
      ids[sub ? `${n}/${sub}` : n] = a.id;
    }
  }
  return { id: c.id, ids };
}
const criarHerdando = (nome, edital) => criar(nome, edital, { herda: true });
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
      'Direito Constitucional e Administrativo': ['Direitos sociais'],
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
    eq(res, { total: 2, concluidos: 1, andamento: 1, outros: [] });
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
  const DG = 'Direitos e garantias fundamentais';
  caso('sincronia: a mesma matéria com outro nome sincroniza; matéria que só contém a outra pergunta', () => {
    for (const [x, y, junto] of [
      ['Direito Constitucional', 'Noções de Direito Constitucional', true], ['Língua Portuguesa', 'Português', true],
      ['Informática', 'Noções de Informática', true], ['Processo Penal', 'Direito Processual Penal', true],
      ['Matemática e Raciocínio Lógico', 'Raciocínio Lógico e Matemática', true],
      ['Direito Penal', 'Direito Penal e Processual Penal', false], ['Direito Processual Penal', 'Direito Penal e Processual Penal', false],
      ['Direito Penal', 'Direito Processual Penal', false], ['Direito Penal', 'Direito Penal Militar', false],
      ['Língua Portuguesa', 'Língua Inglesa', false], ['Direito', 'Direitos Humanos', false], ['Legislação', 'Direito e Legislação', false],
      ['Raciocínio Lógico', 'Raciocínio Crítico', false], ['Direito Administrativo', 'Conhecimentos Administrativos', false],
      ['Língua Portuguesa (Nível Médio)', 'Português', true], ['História (Brasil)', 'História (Pernambuco)', false],
      ['Direito Constitucional e Administrativo', 'Direito Administrativo e Constitucional', true],
      ['História do Brasil', 'História de Pernambuco', false], ['Conhecimentos Gerais', 'Conhecimentos Básicos', false],
    ]) {
      store.data = emptyData();
      const a = criar('A', { [x]: [DG] });
      const b = criar('B', { [y]: [DG] });
      A.definirStatus(a.ids[DG], 'concluido');
      eq(isConcluido(st(b.ids[DG])), junto, `${x} x ${y}`);
      eq(assuntosEmComum(store.data, a.id).iguais.length, junto ? 1 : 0, `${x} x ${y} na janela`);
    }
  });
  caso('sincronia: duas disciplinas equivalentes no mesmo edital não se confundem', () => {
    const edital = { 'Direito Penal': ['Crimes'], 'Noções de Direito Penal': ['Crimes '] };
    const a = criar('A', edital);
    const b = criar('B', edital);
    A.definirStatus(a.ids.Crimes, 'concluido');
    eq([st(b.ids.Crimes), st(b.ids['Crimes '])], ['concluido', 'nao_iniciado']);
  });
  caso('sincronia: nome repetido em um edital não atrapalha os outros dois', () => {
    const a = criar('A', { Port: ['Crase'] });
    const b = criar('B', { Port: ['Crase'] });
    const c = criar('C', { Port: ['Crase'] });
    A.salvarAssunto(S.disciplinasDe(c.id)[0].id, null, {}, ['Crase']);
    A.definirStatus(a.ids.Crase, 'concluido');
    eq([st(b.ids.Crase), st(c.ids.Crase)], ['concluido', 'nao_iniciado']);
  });
  caso('herança: concurso criado depois já recebe o que foi concluído', () => {
    const a = criar('PMPE', { 'Direito Constitucional': [DG, 'Segurança pública', 'Nacionalidade'] });
    A.definirStatus(a.ids[DG], 'revisado');
    A.definirStatus(a.ids['Segurança pública'], 'andamento');
    S.getAssunto(a.ids[DG]).concluidoEm = 1000;
    const b = criarHerdando('GCM', { 'Noções de Direito Constitucional': [DG, 'Segurança pública', 'Garantias fundamentais'] });
    const x = S.getAssunto(b.ids[DG]);
    eq([x.status, x.concluidoEm, x.progressoDe.concursoNome, x.progressoDe.auto, x.progressoDe.herdado], ['revisado', 1000, 'PMPE', true, true]);
    eq([st(b.ids['Segurança pública']), st(b.ids['Garantias fundamentais'])], ['nao_iniciado', 'nao_iniciado'], 'andamento e parecido não vêm sozinhos');
    eq(migrate(store.data), store.data, 'sobrevive à validação');
    A.salvarConcurso(b.id, { dataInicio: addDaysISO(todayISO(), -10), dataMetaZerar: addDaysISO(todayISO(), 30) });
    eq(S.ritmo(S.getConcurso(b.id)).projecao, null, 'não conta como ritmo de estudo');
    // O terceiro recebe pelo segundo, mas depende de quem a pessoa concluiu
    const c = criarHerdando('PRF', { 'Direito Constitucional': [DG] });
    eq([st(c.ids[DG]), S.getAssunto(c.ids[DG]).progressoDe.assuntoId], ['revisado', a.ids[DG]]);
    A.definirStatus(a.ids[DG], 'nao_iniciado');
    eq([st(b.ids[DG]), st(c.ids[DG])], ['nao_iniciado', 'nao_iniciado'], 'desmarcar na origem desfaz');
  });
  caso('herança: Desfazer vale, e editar outra coisa não traz de volta', () => {
    const a = criar('A', { Port: [['Crase', '', 'concluido', 1]] });
    const b = criar('B', { Port: [] });
    const disc = S.disciplinasDe(b.id)[0].id;
    const r = A.salvarAssunto(disc, null, { nome: '1. Crase' });
    eq([r.herdados.length, r.herdados[0].concursoNome], [1, 'A']);
    const id = r.herdados[0].assuntoId;
    eq([A.desfazerSincronia([id]), st(id), st(a.ids.Crase)], [1, 'nao_iniciado', 'concluido']);
    eq(A.salvarAssunto(disc, id, { nome: '2. Crase', observacoes: 'x' }), { herdados: [], levados: [] });
    eq(A.salvarDisciplina(b.id, disc, { nome: 'PORT' }), { herdados: [], levados: [] });
    eq(st(id), 'nao_iniciado');
  });
  caso('herança: o exemplo do tour não dá nem recebe', () => {
    const x = criar('Exemplo', { Port: ['Crase'] });
    A.salvarConcurso(x.id, { infos: { observacoes: MARCA_EXEMPLO } });
    A.definirStatus(x.ids.Crase, 'concluido');
    eq(st(criarHerdando('A', { Port: ['Crase'] }).ids.Crase), 'nao_iniciado');
  });
  caso('mudar o nome: corrigir põe em dia, variação continua ligada, outro assunto se separa', () => {
    const a = criar('A', { Port: [['Crase', '', 'concluido', 1], 'Regência verbal', 'Pontuação'] });
    const b = criar('B', { Port: ['Craze', 'Regência verbal', 'Pontuação'] });
    const disc = S.disciplinasDe(b.id)[0].id;
    eq(A.salvarAssunto(disc, b.ids.Craze, { nome: 'Crase' }).herdados.length, 1);
    A.salvarAssunto(disc, b.ids['Regência verbal'], { nome: 'Emprego da regência verbal e casos' });
    A.salvarAssunto(disc, b.ids['Pontuação'], { nome: 'Ortografia' });
    A.definirStatus(a.ids['Regência verbal'], 'concluido');
    A.definirStatus(a.ids['Pontuação'], 'concluido');
    eq(['Craze', 'Regência verbal', 'Pontuação'].map((n) => st(b.ids[n])), ['concluido', 'concluido', 'nao_iniciado']);
    const c = criar('C', { Redação: ['Crase'] });
    eq(A.salvarDisciplina(c.id, S.disciplinasDe(c.id)[0].id, { nome: 'Port' }).herdados.length, 1, 'nome da disciplina');
    const d = criar('D', { Redação: [['Interpretação', '', 'concluido', 1]] });
    const e = criar('E', { Port: ['Interpretação'] });
    A.salvarDisciplina(d.id, S.disciplinasDe(d.id)[0].id, { nome: 'Port' });
    eq(st(e.ids['Interpretação']), 'concluido', 'o corrigido já estava concluído: passa para os outros');
  });
  caso('ligar ou importar em um concurso chega ao terceiro', () => {
    const a = criar('A', { Port: [['Garantias fundamentais', '', 'concluido', 1]] });
    const b = criar('B', { Port: [DG] });
    const c = criar('C', { Port: [DG] });
    A.decidirVinculos([{ a: a.ids['Garantias fundamentais'], b: b.ids[DG], ligado: true }]);
    const r = A.importarProgresso([{ assuntoId: b.ids[DG], origemId: a.ids['Garantias fundamentais'] }]);
    eq([r.total, r.outros.map((x) => x.concursoNome), st(c.ids[DG])], [1, ['C'], 'concluido']);
  });
  caso('sincronia: nomes que mudam de conteúdo conforme o lugar perguntam; jeitos de citar a lei, não', () => {
    for (const [x, y, junto] of [
      ['Lei Orgânica do Município', 'Lei orgânica do município', false], ['Estatuto dos servidores públicos', 'Estatuto dos Servidores Públicos', false],
      ['Atribuições do cargo', 'Atribuições do cargo', false], ['Lei Orgânica do Recife', 'Lei Orgânica do Recife', true],
      ['Estatuto do Desarmamento', 'Estatuto do Desarmamento', true], ['Direitos sociais (art. 6º)', 'Direitos sociais (artigo 6)', true],
      ['Poderes na CF/1988', 'Poderes na CF/88', true], ['Direitos sociais (art. 6º)', 'Direitos sociais (art. 7º)', false],
    ]) {
      store.data = emptyData();
      const a = criar('A', { Leg: [x] });
      const b = criar('B', { Leg: [y] });
      A.definirStatus(a.ids[x], 'concluido');
      eq(isConcluido(st(b.ids[y])), junto, `${x} x ${y}`);
    }
    for (const [x, y] of [['I - Guerra Mundial', 'II - Guerra Mundial'], ['10 Windows', '11 Windows'], ['1. Disposições gerais', '5. Disposições gerais']]) {
      const a = criar('A', { Info: [['Tema', x]] });
      const b = criar('B', { Info: [['Tema', y]] });
      A.definirStatus(a.ids[`Tema/${x}`], 'concluido');
      eq(st(b.ids[`Tema/${y}`]), 'nao_iniciado', `subassunto ${x} x ${y}`);
      A.excluirConcurso(a.id);
      A.excluirConcurso(b.id);
    }
  });
  caso('importado, desmarcado e concluído de novo conta como estudo deste concurso', () => {
    const a = criar('A', { Port: [['Crase', '', 'concluido', 1]] });
    const b = criar('B', { Port: ['Crase'] });
    A.importarProgresso([{ assuntoId: b.ids.Crase, origemId: a.ids.Crase }]);
    A.definirStatus(b.ids.Crase, 'nao_iniciado');
    A.definirStatus(b.ids.Crase, 'concluido');
    eq(S.getAssunto(b.ids.Crase).progressoDe, undefined);
  });
  caso('importar não volta para o concurso de origem', () => {
    const a = criar('A', { Port: [['Concordância verbal', '', 'concluido', 1], 'Concordância nominal'] });
    const b = criar('B', { Port: ['Concordância verbal e nominal'] });
    const alvo = b.ids['Concordância verbal e nominal'];
    A.decidirVinculos(Object.values(a.ids).map((id) => ({ a: id, b: alvo, ligado: true })));
    A.importarProgresso([{ assuntoId: alvo, origemId: a.ids['Concordância verbal'] }]);
    eq([st(alvo), st(a.ids['Concordância nominal'])], ['concluido', 'nao_iniciado']);
  });
  caso('excluir concurso: os que sobram continuam ligados e dá para voltar atrás', () => {
    const a = criar('A', { Port: ['Crase', 'Garantias fundamentais'] });
    const b = criar('B', { Port: ['Crase', DG] });
    const c = criar('C', { Port: ['Crase', DG] });
    const d = criar('D', { Port: ['Garantias fundamentais'] });
    A.decidirVinculos([{ a: a.ids['Garantias fundamentais'], b: b.ids[DG], ligado: true }]);
    A.definirStatus(a.ids.Crase, 'concluido');
    A.excluirConcurso(a.id);
    eq([st(b.ids.Crase), st(c.ids.Crase)], ['concluido', 'concluido']);
    A.definirStatus(b.ids.Crase, 'nao_iniciado');
    eq(st(c.ids.Crase), 'nao_iniciado', 'quem concluiu não existe mais');
    A.definirStatus(d.ids['Garantias fundamentais'], 'concluido');
    eq([st(b.ids[DG]), st(c.ids[DG])], ['concluido', 'concluido'], 'ligados por meio do excluído');
  });
  caso('sessão: desfazer o que foi marcado devolve também a origem', () => {
    const a = criar('A', { Port: ['Crase'] });
    const b = criar('B', { Port: ['Crase'] });
    A.definirStatus(b.ids.Crase, 'concluido');
    A.iniciarSessao({ concursoId: a.id, disciplinaId: S.disciplinasDe(a.id)[0].id, duracaoMin: 30 });
    A.definirStatus(a.ids.Crase, 'revisado');
    eq(migrate(store.data), store.data, 'sobrevive à validação');
    A.finalizarSessao({ assuntoIds: [], concluirIds: [], desfazerIds: [a.ids.Crase] });
    A.definirStatus(b.ids.Crase, 'nao_iniciado');
    eq(st(a.ids.Crase), 'nao_iniciado');
  });
  caso('sessão: "ainda não terminei" recolhe nos outros concursos, menos o que já era deles', () => {
    const [a, b, c] = ['A', 'B', 'C'].map((n) => criar(n, { Port: ['Crase', 'Verbos'] }));
    A.definirStatus(c.ids.Verbos, 'concluido');
    A.definirStatus(a.ids.Verbos, 'nao_iniciado');
    A.iniciarSessao({ concursoId: a.id, disciplinaId: S.disciplinasDe(a.id)[0].id, duracaoMin: 30 });
    A.definirStatus(a.ids.Crase, 'concluido');
    A.definirStatus(a.ids.Verbos, 'concluido');
    eq(st(b.ids.Crase), 'concluido');
    const ids = [a.ids.Crase, a.ids.Verbos];
    A.finalizarSessao({ assuntoIds: ids, concluirIds: [], incompletosIds: ids });
    eq([a, b, c].map((x) => st(x.ids.Crase)), ['andamento', 'nao_iniciado', 'nao_iniciado']);
    eq([st(a.ids.Verbos), st(c.ids.Verbos)], ['andamento', 'concluido'], 'conclusão própria do outro fica');
  });
  caso('sincronia: desmarcar em um nunca sobe o status em outro', () => {
    const [a, b, c] = ['A', 'B', 'C'].map((n) => criar(n, { Port: ['Crase'] }));
    A.definirStatus(a.ids.Crase, 'concluido');
    const r = A.definirStatus(c.ids.Crase, 'revisado');
    A.desfazerSincronia(r.map((x) => x.assuntoId));
    eq([a, b, c].map((x) => st(x.ids.Crase)), ['concluido', 'concluido', 'revisado']);
    A.salvarAssunto(S.disciplinasDe(b.id)[0].id, null, {}, ['Sintaxe']);
    A.definirStatus(a.ids.Crase, 'nao_iniciado');
    eq([a, b, c].map((x) => st(x.ids.Crase)), ['nao_iniciado', 'concluido', 'revisado']);
  });
  caso('dois aparelhos: concurso criado em um recebe o que foi concluído no outro', () => {
    const a = criar('PMPE', { Port: ['Crase', 'Pontuação', 'Regência'] });
    const base = structuredClone(store.data);
    A.definirStatus(a.ids.Crase, 'concluido');
    const um = structuredClone(store.data);
    store.data = structuredClone(base);
    A.definirStatus(a.ids['Pontuação'], 'concluido');
    const b = criarHerdando('GCM', { Port: ['Crase', 'Pontuação', 'Regência'] });
    A.desfazerSincronia([b.ids['Pontuação']]);
    const dois = structuredClone(store.data);
    for (const [x, y] of [[um, dois], [dois, um]]) {
      const m = mesclarDados(base, x, y);
      const de = (n) => m.assuntos.find((z) => z.id === b.ids[n]).status;
      eq([de('Crase'), de('Pontuação'), de('Regência')], ['concluido', 'nao_iniciado', 'nao_iniciado'], 'o que foi desfeito continua desfeito');
      eq(mesclarDados(m, m, m), m, 'estável');
    }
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
    eq([A.desfazerSincronia([b.ids.Crase]), st(b.ids.Crase), projecao()], [1, 'concluido', null], 'Desfazer funciona também no importado');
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
