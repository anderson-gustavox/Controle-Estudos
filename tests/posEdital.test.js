// Testes da troca do pré pelo pós-edital. Chamado por tests/test.js: testesPosEdital(t, eq, ok).

import { store, emptyData, migrate } from '../js/store.js';
import * as A from '../js/actions.js';
import * as S from '../js/selectors.js';
import { validarWorkbook, aplicarImportacao } from '../js/importer.js';
import { gerarCiclo } from '../js/cycle.js';
import { compararEdital, aplicarPosEdital } from '../js/posEdital.js';

/** edital: { 'Disciplina|peso': ['Assunto' | ['Assunto', 'Subassunto', 'incidência', 'legislação']] } */
function previaDe(edital, concurso = {}) {
  const X = window.XLSX;
  const wb = X.utils.book_new();
  const aba = (nome, linhas) => X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(linhas), nome);
  const discs = Object.keys(edital).map((k) => k.split('|'));
  aba('Concurso', [['campo', 'valor'], ...Object.entries(concurso)]);
  aba('Disciplinas', [['disciplina', 'peso'], ...discs]);
  aba('Assuntos', [['disciplina', 'assunto', 'subassunto', 'incidencia', 'legislacao'],
    ...Object.entries(edital).flatMap(([k, l]) => l.map((x) => [k.split('|')[0], ...[].concat(x)]))]);
  return validarWorkbook(wb);
}
function criar(edital, nome = 'PMPE') {
  const c = A.criarConcurso({ nome, situacao: 'pre' });
  aplicarImportacao(c.id, previaDe(edital));
  return c.id;
}
const achar = (cid, nome) => S.disciplinasDe(cid).flatMap((d) => S.assuntosDe(d.id)).find((a) => a.nome === nome);
const lista = (cid) => S.disciplinasDe(cid).map((d) => [d.nome, S.assuntosDe(d.id).map((a) => a.nome)]);

export function testesPosEdital(t, eq, ok) {
  const anterior = store.data;
  const caso = (nome, fn) => t(`pós-edital: ${nome}`, () => {
    store.data = emptyData();
    fn();
  });

  caso('o que continua mantém id, status, horas e questões; o resto entra e sai', () => {
    const cid = criar({ 'Português|1': ['Crase', 'Pontuação'], Informática: ['Windows'] });
    const antes = achar(cid, 'Crase');
    const disc = S.disciplinasDe(cid)[0].id;
    A.registrarSessaoManual({ concursoId: cid, disciplinaId: disc, assuntoIds: [antes.id], dataISO: '2026-01-10', minutos: 60 });
    A.registrarQuestoes({ concursoId: cid, disciplinaId: disc, assuntoId: antes.id, data: '2026-01-10', feitas: 10, acertos: 8 });
    A.definirStatus(antes.id, 'concluido');
    const previa = previaDe({ 'Português|3': ['Sintaxe', ['1. CRASE', '', 'Alta', 'Decreto 1']], Direito: ['Constituição'] }, { banca: 'CEBRASPE', data_prova: '2027-05-01', vagas: '100', nome_concurso: 'Outro nome' });
    const foto = structuredClone(store.data);
    const r = compararEdital(store.data, cid, previa);
    eq(store.data, foto, 'comparar não altera');
    eq([r.mantidos.length, r.renomeados.length, r.novos.length, r.removidos.map((x) => [x.assunto.nome, x.estudado])], [1, 0, 2, [['Pontuação', false], ['Windows', false]]]);
    eq(r.disciplinas[0].mudancas, [{ campo: 'peso', de: '1', para: '3' }]);
    const res = aplicarPosEdital(cid, previa, { remover: r.removidos.map((x) => x.assunto.id) });
    eq([res.mantidos, res.novos, res.removidos, res.disciplinasNovas, res.disciplinasRemovidas], [1, 2, 2, 1, 1]);
    eq(lista(cid), [['Português', ['Sintaxe', '1. CRASE']], ['Direito', ['Constituição']]]);
    const a = achar(cid, '1. CRASE');
    eq([a.id, a.status, a.incidencia, a.legislacao, a.concluidoEm], [antes.id, 'concluido', 'alta', 'Decreto 1', antes.concluidoEm]);
    eq([S.horasPorAssunto(cid)[a.id], S.questoesStats(cid).porAssunto[a.id].feitas], [3600, 10]);
    const c = S.getConcurso(cid);
    eq([c.nome, c.banca, c.dataProva, c.infos.vagas, c.situacao], ['PMPE', 'CEBRASPE', '2027-05-01', '100', 'pos']);
    eq(migrate(store.data), store.data, 'sobrevive à validação');
  });
  caso('subir o mesmo edital não muda nada', () => {
    const e = { 'Português|1': ['Crase', ['Sintaxe', 'Regência', 'Alta'], ['Sintaxe', 'Concordância']], Informática: ['Windows'] };
    const cid = criar(e);
    const antes = structuredClone([store.data.disciplinas, store.data.assuntos]);
    const r = compararEdital(store.data, cid, previaDe(e));
    eq([r.mantidos.length, r.renomeados.length, r.novos.length, r.removidos.length, r.mantidos.flatMap((m) => m.mudancas).length], [4, 0, 0, 0, 0]);
    aplicarPosEdital(cid, previaDe(e));
    const semOrdem = (l) => l.map(({ ordem, ...x }) => x);
    eq([semOrdem(store.data.disciplinas), semOrdem(store.data.assuntos)], antes.map(semOrdem));
  });
  caso('nomes que só diferem na numeração ou em símbolos não trocam o progresso', () => {
    const cid = criar({ Info: ['Linguagem C', 'Linguagem C++', '1. Disposições gerais', '5. Disposições gerais'] });
    A.definirStatus(achar(cid, 'Linguagem C++').id, 'concluido');
    A.definirStatus(achar(cid, '5. Disposições gerais').id, 'concluido');
    const novo = previaDe({ Info: ['5. Disposições gerais', 'Linguagem C++', 'Linguagem C'] });
    const r = compararEdital(store.data, cid, novo);
    eq([r.mantidos.length, r.renomeados.length, r.removidos.map((x) => x.assunto.nome)], [3, 0, ['1. Disposições gerais']]);
    aplicarPosEdital(cid, novo, { remover: r.removidos.map((x) => x.assunto.id) });
    eq(['5. Disposições gerais', 'Linguagem C++', 'Linguagem C'].map((n) => achar(cid, n).status), ['concluido', 'concluido', 'nao_iniciado']);
    const renumerado = compararEdital(store.data, cid, previaDe({ Info: ['2. Disposições gerais', '6. Disposições gerais'] }));
    eq(renumerado.renomeados.map((x) => x.sugerido), [false], 'renumerado e ambíguo: a pessoa confirma');
  });
  caso('célula vazia não apaga peso nem incidência', () => {
    const cid = criar({ 'Português|2': [['Crase', '', 'Alta', 'Lei 1']] });
    aplicarPosEdital(cid, previaDe({ Português: ['Crase'] }));
    eq([S.disciplinasDe(cid)[0].peso, achar(cid, 'Crase').incidencia, achar(cid, 'Crase').legislacao], ['2', 'alta', 'Lei 1']);
    aplicarPosEdital(cid, previaDe({ Português: [['Crase', '', 'Baixa', 'Lei 2']] }));
    eq([achar(cid, 'Crase').incidencia, achar(cid, 'Crase').legislacao], ['alta', 'Lei 2'], 'a incidência pesquisada fica');
  });
  caso('mudou de nome: confirmado mantém; recusado vira novo e o antigo fica se não for removido', () => {
    const novo = previaDe({ Direito: ['Direitos e garantias fundamentais'] });
    const montar = () => {
      store.data = emptyData();
      const cid = criar({ Direito: ['Garantias fundamentais'] });
      const a = achar(cid, 'Garantias fundamentais');
      A.definirStatus(a.id, 'concluido');
      return [cid, a.id];
    };
    let [cid, id] = montar();
    const r = compararEdital(store.data, cid, novo);
    eq([r.renomeados.length, r.renomeados[0].estudado, r.novos.length, r.removidos.length], [1, true, 0, 0]);
    aplicarPosEdital(cid, novo, { mesmos: [id] });
    eq([achar(cid, 'Direitos e garantias fundamentais').id, S.editalProgresso(cid).pct], [id, 1]);
    [cid, id] = montar();
    aplicarPosEdital(cid, novo);
    eq(lista(cid), [['Direito', ['Direitos e garantias fundamentais', 'Garantias fundamentais']]]);
    eq([S.getAssunto(id).status, S.getAssunto(id).foraDoEdital], ['concluido', true]);
    eq([S.editalProgresso(cid).total, S.editalProgresso(cid).concluidos], [1, 0], 'fora do edital não conta');
    A.definirStatus(id, 'andamento');
    eq(S.proximoAssunto(S.disciplinasDe(cid)[0].id).nome, 'Direitos e garantias fundamentais', 'nem é sugerido');
    A.definirStatus(id, 'concluido');
    aplicarPosEdital(cid, previaDe({ Direito: ['Garantias fundamentais'] }), {});
    eq(S.getAssunto(id).foraDoEdital, undefined, 'voltou ao edital');
  });
  caso('disciplina com nome parecido é a mesma, a não ser que a pessoa separe', () => {
    const novo = previaDe({ 'Noções de Direito Penal': ['Crime'] });
    let cid = criar({ 'Direito Penal': ['Crime'] });
    let id = S.disciplinasDe(cid)[0].id;
    let r = compararEdital(store.data, cid, novo);
    eq([r.disciplinas[0].renomeada, r.mantidos.length], [true, 1]);
    aplicarPosEdital(cid, novo);
    eq([S.disciplinasDe(cid)[0].id, S.disciplinasDe(cid)[0].nome], [id, 'Noções de Direito Penal']);
    store.data = emptyData();
    cid = criar({ 'Direito Penal': ['Crime'] });
    id = S.disciplinasDe(cid)[0].id;
    r = compararEdital(store.data, cid, novo, [id]);
    eq([r.mantidos.length, r.renomeados.length, r.novos.length, r.removidos.length, r.disciplinasFora.length], [0, 0, 1, 1, 1]);
    aplicarPosEdital(cid, novo, { separadas: [id], remover: [achar(cid, 'Crime').id], manterDisciplinas: [id] });
    eq(lista(cid), [['Noções de Direito Penal', ['Crime']], ['Direito Penal', []]]);
  });
  caso('disciplina dividida em duas: os assuntos acompanham', () => {
    const cid = criar({ 'Direito Penal e Processual Penal': ['Crime', 'Inquérito policial'] });
    const ids = ['Crime', 'Inquérito policial'].map((n) => achar(cid, n).id);
    const novo = previaDe({ 'Direito Penal': ['Crime'], 'Direito Processual Penal': ['Inquérito policial'] });
    const r = compararEdital(store.data, cid, novo);
    eq([r.mantidos.length, r.renomeados.map((x) => x.sugerido), r.removidos.length], [1, [true], 0]);
    aplicarPosEdital(cid, novo, { mesmos: ids });
    eq(lista(cid), [['Direito Penal', ['Crime']], ['Direito Processual Penal', ['Inquérito policial']]]);
    eq(['Crime', 'Inquérito policial'].map((n) => achar(cid, n).id), ids);
  });
  caso('ciclo aberto continua, sem as disciplinas que saíram', () => {
    const cid = criar({ Português: ['Crase'], Informática: ['Windows'] });
    const [p, i] = S.disciplinasDe(cid).map((d) => d.id);
    A.salvarCiclo(gerarCiclo({ concursoId: cid, numero: 1, horasDia: 2, diasSemana: 2, horasTotal: 4, duracaoBlocoMin: 60, pesos: { [p]: 1, [i]: 1 }, ordem: [p, i] }));
    const windows = achar(cid, 'Windows').id;
    const r = aplicarPosEdital(cid, previaDe({ Português: ['Crase'] }), { remover: [windows] });
    ok(r.cicloDesatualizado);
    ok(S.cicloAtual(cid).blocos.length && S.cicloAtual(cid).blocos.every((b) => b.disciplinaId === p));
    eq(aplicarPosEdital(cid, previaDe({ Português: ['Crase', 'Pontuação'] })).cicloDesatualizado, false);
  });
  caso('recusa com estudo em andamento, erro na planilha ou planilha vazia, sem mudar nada', () => {
    const cid = criar({ Português: ['Crase'] });
    const recusa = (previa) => {
      const antes = JSON.stringify(store.data);
      let erro = '';
      try { aplicarPosEdital(cid, previa); } catch (e) { erro = e.message; }
      ok(erro, 'deveria recusar');
      eq(JSON.stringify(store.data), antes);
    };
    recusa(previaDe({ Português: [['Crase', '', 'xx']] }));
    recusa(previaDe({}));
    A.iniciarSessao({ concursoId: cid, disciplinaId: S.disciplinasDe(cid)[0].id, duracaoMin: 30 });
    recusa(previaDe({ Português: ['Crase'] }));
  });
  caso('mudar de nome não desliga a sincronia com o outro concurso', () => {
    const a = criar({ Direito: ['Garantias fundamentais'] });
    const b = criar({ Direito: ['Garantias fundamentais'] }, 'GCM');
    const id = achar(a, 'Garantias fundamentais').id;
    aplicarPosEdital(a, previaDe({ Direito: ['Direitos e garantias fundamentais'] }), { mesmos: [id] });
    A.definirStatus(id, 'concluido');
    eq(achar(b, 'Garantias fundamentais').status, 'concluido');
    eq(lista(b), [['Direito', ['Garantias fundamentais']]], 'o outro concurso não muda');
  });
  caso('avisa quando a planilha parece incompleta', () => {
    const cid = criar({ Português: ['Crase', 'Pontuação', 'Sintaxe'] });
    eq(compararEdital(store.data, cid, previaDe({ Português: ['Crase'] })).avisos.length, 1);
  });
  store.data = anterior;
}
