// Testes da planilha só com a incidência. Chamado por tests/test.js: testesIncidencia(t, ta, eq, ok).

import { store, emptyData } from '../js/store.js';
import * as A from '../js/actions.js';
import * as S from '../js/selectors.js';
import { workbookIncidencia, validarIncidencias, lerIncidencias, compararIncidencias, aplicarIncidencias } from '../js/importer.js';

const planilha = (linhas, aba = 'Incidencia') => {
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(linhas), aba);
  return wb;
};
const TOPO = ['Disciplina', 'Assunto', 'Subassunto', 'Incidência'];

function criar() {
  const c = A.criarConcurso({ nome: 'PMPE' });
  A.salvarDisciplina(c.id, null, { nome: 'Língua Portuguesa' });
  const d = S.disciplinasDe(c.id)[0];
  A.salvarAssunto(d.id, null, { nome: 'Crase', status: 'concluido', concluidoEm: 5 });
  A.salvarAssunto(d.id, null, { nome: 'Sintaxe', subassunto: 'Regência', incidencia: 'baixa' });
  A.salvarAssunto(d.id, null, { nome: 'Sintaxe', subassunto: 'Concordância' });
  return { c, d, incidencias: () => S.assuntosDe(d.id).map((a) => a.incidencia) };
}

export async function testesIncidencia(t, ta, eq, ok) {
  const anterior = store.data;
  const caso = (nome, fn) => t(`incidência: ${nome}`, () => {
    store.data = emptyData();
    fn(criar());
  });
  const comparar = (c, linhas, aba) => compararIncidencias(c.id, validarIncidencias(planilha([TOPO, ...linhas], aba)));

  caso('muda só a incidência', ({ c, d, incidencias }) => {
    const antes = structuredClone(store.data);
    const r = comparar(c, [['LINGUA PORTUGUESA', '1. crase', '', 'Alta'], ['Língua Portuguesa', 'Sintaxe', 'Regência', 'baixo']]);
    eq([r.mudancas.length, r.iguais, r.naoEncontrados.length], [1, 1, 0]);
    eq([r.mudancas[0].de, r.mudancas[0].para], ['', 'alta']);
    eq(store.data, antes, 'comparar não altera');
    eq(aplicarIncidencias(r.mudancas), 1);
    eq(incidencias(), ['alta', 'baixa', '']);
    antes.assuntos[0].incidencia = 'alta';
    eq(store.data, antes);
  });
  caso('vazia não apaga; inválida e coluna faltando viram erro', ({ c }) => {
    const l = validarIncidencias(planilha([TOPO, ['Língua Portuguesa', 'Sintaxe', 'Regência', ''], ['Língua Portuguesa', 'Crase', '', 'muito'], ['', 'Crase', '', 'Alta']]));
    eq([l.vazias, l.linhas.length, l.erros.map((e) => e.linha)], [1, 0, [3, 4]]);
    eq(compararIncidencias(c.id, l).mudancas, []);
    ok(/incidencia/.test(validarIncidencias(planilha([['disciplina', 'assunto']])).erros[0].msg));
    eq(validarIncidencias(planilha([])).erros.length, 1, 'planilha vazia');
  });
  caso('não encontrados mostram a linha; outro concurso não é tocado', ({ c }) => {
    const outro = criar();
    const r = comparar(c, [['Matemática', 'Crase', '', 'Alta'], ['Língua Portuguesa', 'Crase', 'Casos', 'Alta'], ['Língua Portuguesa', 'Crase', '', 'Alta']]);
    eq(r.naoEncontrados.map((x) => x.linha), [2, 3]);
    aplicarIncidencias(r.mudancas);
    eq(outro.incidencias(), ['', 'baixa', '']);
  });
  caso('sem subassunto vale para todos, mas a linha exata tem preferência', ({ c, incidencias }) => {
    aplicarIncidencias(comparar(c, [['Língua Portuguesa', 'Sintaxe', 'Regência', 'Média'], ['Língua Portuguesa', 'Sintaxe', '', 'Alta']]).mudancas);
    eq(incidencias(), ['', 'media', 'alta']);
  });
  caso('linhas repetidas em conflito: vale a última, com aviso', ({ c }) => {
    const r = comparar(c, [['Língua Portuguesa', 'Crase', '', 'Alta'], ['Língua Portuguesa', 'Crase', '', 'Baixa']]);
    eq([r.mudancas[0].para, r.avisos.length], ['baixa', 1]);
  });
  caso('nomes que só diferem na numeração ou em símbolos não se misturam', ({ c }) => {
    A.salvarDisciplina(c.id, null, { nome: 'Info' });
    const d = S.disciplinasDe(c.id)[1];
    const nomes = ['Linguagem C', 'Linguagem C++', 'Linguagem C#', '1. Disposições gerais', '5. Disposições gerais'];
    A.salvarAssunto(d.id, null, {}, nomes);
    const valores = () => S.assuntosDe(d.id).map((a) => a.incidencia);
    aplicarIncidencias(comparar(c, [['Info', 'Linguagem C', '', 'Alta'], ['Info', 'Linguagem C++', '', '']]).mudancas);
    eq(valores(), ['alta', '', '', '', ''], 'só o C');
    const r = comparar(c, nomes.map((n, i) => ['Info', n, '', ['Alta', 'Baixa', 'Média', 'Alta', 'Baixa'][i]]));
    eq(r.avisos, []);
    aplicarIncidencias(r.mudancas);
    eq(valores(), ['alta', 'baixa', 'media', 'alta', 'baixa']);
    const vago = comparar(c, [['Info', 'Disposições gerais', '', 'Média']]);
    eq([vago.mudancas.length, vago.naoEncontrados.length, vago.avisos.length], [0, 1, 1], 'ambíguo não escolhe');
  });
  caso('aceita o modelo completo, pela aba Assuntos', ({ c }) => eq(comparar(c, [['Língua Portuguesa', 'Crase', '', 'Alta']], 'Assuntos').mudancas.length, 1));
  await ta('incidência: baixar e subir sem mexer não muda nada; .csv funciona', async () => {
    store.data = emptyData();
    const { c } = criar();
    const arquivo = new File([window.XLSX.write(workbookIncidencia(c.id), { type: 'array', bookType: 'xlsx' })], 'x.xlsx');
    const r = compararIncidencias(c.id, await lerIncidencias(arquivo));
    eq([r.mudancas, r.iguais, r.naoEncontrados], [[], 1, []]);
    const csv = new File(['disciplina;assunto;incidencia\nLíngua Portuguesa;Crase;Média'], 'x.csv');
    eq(compararIncidencias(c.id, await lerIncidencias(csv)).mudancas.map((m) => m.para), ['media']);
  });
  store.data = anterior;
}
