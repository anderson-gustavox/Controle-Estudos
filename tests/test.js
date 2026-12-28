// Testes no navegador: lógica (datas, ciclo, importador, sessão) + renderização de todas as telas.
// Abra tests/test.html pelo servidor local (http://localhost:5173/tests/test.html).

import { html, render } from '../vendor/preact-htm.js';
import { store, subscribe, migrate, emptyData, importBackup, ui, entrarSemConta, logout, CONVIDADO_ID } from '../js/store.js';
import { parseDate, parseIncidencia, norm, normKey, parseNumberBR, fmtHM, fmtClock, addDaysISO, todayISO, separarLista } from '../js/utils.js';
import { intercalar, distribuirHoras, contarBlocos, gerarCiclo, pesosSugeridos, blocosMinimos, resumoBlocos } from '../js/cycle.js';
import { validarWorkbook, workbookExemplo, aplicarImportacao, lerArquivo, semRepetidos } from '../js/importer.js';
import * as A from '../js/actions.js';
import * as S from '../js/selectors.js';
import { AuthPage } from '../js/pages/auth.js';
import { ConcursosPage } from '../js/pages/concursos.js';
import { Dashboard } from '../js/pages/dashboard.js';
import { EditalPage } from '../js/pages/edital.js';
import { CicloPage } from '../js/pages/ciclo.js';
import { QuestoesPage } from '../js/pages/questoes.js';
import { EstatisticasPage } from '../js/pages/estatisticas.js';
import { MetaPage } from '../js/pages/meta.js';
import { Heatmap } from '../js/charts.js';
import { IniciarModal, SessaoOverlay, FechoSessao, useRelogioSessao } from '../js/session.js';
import { Modal, Deslizante } from '../js/ui.js';
import { testesNuvem } from './nuvem.test.js';
import { testesCruzamento } from './cruzamento.test.js';
import { testesVinculos } from './vinculos.test.js';
import { testesSeguranca } from './seguranca.test.js';
import { testesTour } from './tour.test.js';
import { testesIncidencia } from './incidencia.test.js';
import { testesPosEdital } from './posEdital.test.js';
import { testesPosEditalTela } from './posEditalModal.test.js';

const out = [];
let falhas = 0;
function t(nome, fn) {
  try {
    const r = fn();
    if (r === false) throw new Error('retornou false');
    out.push(['ok', nome]);
  } catch (e) {
    falhas++;
    out.push(['falha', `${nome}: ${e.message}`]);
    console.error(nome, e);
  }
}
async function ta(nome, fn) {
  try {
    await fn();
    out.push(['ok', nome]);
  } catch (e) {
    falhas++;
    out.push(['falha', `${nome}: ${e.message}`]);
    console.error(nome, e);
  }
}
const eq = (a, b, msg = '') => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`);
};
const ok = (c, msg) => {
  if (!c) throw new Error(msg || 'condição falsa');
};

/* ------------------------------ utils ------------------------------ */
t('parseDate AAAA-MM-DD', () => eq(parseDate('2027-03-14'), '2027-03-14'));
t('parseDate DD/MM/AAAA', () => eq(parseDate('14/03/2027'), '2027-03-14'));
t('parseDate serial Excel', () => eq(parseDate(46460), '2027-03-14'));
t('parseDate inválida', () => eq(parseDate('31/02/2027'), null));
t('parseIncidencia acentos/caixa', () => eq(['Média', 'MEDIA', 'media', 'Alta', 'baixa', '', 'x'].map(parseIncidencia), ['media', 'media', 'media', 'alta', 'baixa', '', null]));
t('normKey', () => eq(normKey(' Data Prova '), 'data_prova') || eq(normKey('Incidência'), 'incidencia'));
t('parseNumberBR', () => eq([parseNumberBR('4.500,00'), parseNumberBR('72'), parseNumberBR('x')], [4500, 72, null]));
t('parseNumberBR: ponto de milhar sem vírgula', () =>
  eq(['2.400', '1.000.000', '1.5', '0.500', '12.50'].map(parseNumberBR), [2400, 1000000, 1.5, 0.5, 12.5]));
t('busca ignora acentos e caixa', () => ok(norm('Concordância Verbal').includes(norm('CONCORDANCIA'))));
t('fmtHM/fmtClock', () => eq([fmtHM(5400), fmtHM(600), fmtClock(3725), fmtClock(125)], ['1h 30min', '10min', '1:02:05', '02:05']));

/* ------------------------------ ciclo ------------------------------ */
t('intercalar sem repetição adjacente', () => {
  const seq = intercalar([{ id: 'A', n: 4 }, { id: 'B', n: 3 }, { id: 'C', n: 2 }, { id: 'D', n: 1 }]);
  eq(seq.length, 10);
  for (let i = 1; i < seq.length; i++) ok(seq[i] !== seq[i - 1], `repetição em ${i}: ${seq.join('')}`);
  eq(seq.filter((x) => x === 'A').length, 4);
});
t('intercalar dominante (inevitável)', () => {
  const seq = intercalar([{ id: 'A', n: 5 }, { id: 'B', n: 1 }]);
  eq(seq.length, 6);
});
t('distribuirHoras proporcional', () => {
  const h = distribuirHoras({ a: 2, b: 1, c: 1 }, 20);
  eq([h.a, h.b, h.c], [10, 5, 5]);
});
t('contarBlocos: mínimo 1 sem passar do total', () => eq(contarBlocos({ a: 10, b: 0.2, c: 0 }, 50), { a: 11, b: 1, c: 0 }));
t('contarBlocos: mínimo 1 por disciplina não dobra o ciclo', () => {
  const pesos = { a: 10 };
  for (let i = 0; i < 11; i++) pesos['b' + i] = 1;
  const n = contarBlocos(distribuirHoras(pesos, 5), 50); // alvo: 6 blocos, mas são 12 disciplinas
  eq(Object.values(n).reduce((x, y) => x + y, 0), blocosMinimos(pesos), 'só o mínimo inevitável');
  ok(Object.values(n).every((x) => x === 1));
});
t('intercalar: 200 combinações sem repetição evitável', () => {
  for (let k = 0; k < 200; k++) {
    const itens = Array.from({ length: 2 + (k % 6) }, (_, i) => ({ id: String.fromCharCode(65 + i), n: 1 + ((k * 7 + i * 13) % 5) }));
    const seq = intercalar(itens);
    const max = Math.max(...itens.map((x) => x.n));
    const soma = itens.reduce((s, x) => s + x.n, 0);
    if (max <= Math.ceil(soma / 2)) ok(!seq.some((x, i) => i && x === seq[i - 1]), `${JSON.stringify(itens)} -> ${seq.join('')}`);
  }
});
t('contarBlocos respeita o total do ciclo', () => {
  const h = distribuirHoras({ a: 10, b: 3, c: 2, d: 2, e: 7, f: 3, g: 7 }, 18);
  const n = contarBlocos(h, 50);
  eq(Object.values(n).reduce((x, y) => x + y, 0), Math.round((18 * 60) / 50));
  ok(Object.values(n).every((x) => x >= 1));
});

/* ---------------------------- importador ---------------------------- */
const XL = window.XLSX;
let previa;
t('modelo de exemplo importa sem erros', () => {
  const buf = XL.write(workbookExemplo(), { type: 'array', bookType: 'xlsx' });
  previa = validarWorkbook(XL.read(buf, { type: 'array' }));
  eq(previa.erros, [], 'erros');
  eq(previa.disciplinas.length, 7);
  ok(previa.assuntos.length >= 30, 'assuntos');
  eq(previa.concurso.data_prova, '2027-03-14');
  eq(previa.concurso.nome_concurso, 'PMPE 2026 — Soldado');
});
t('CSV: separador ;, acentos, erros por linha e disciplina automática', () => {
  const csv = 'Disciplina;Assunto;Incidência\nPortuguês;Crase;Média\nPortuguês;;Alta\nMatemática;Frações;Muito alta\nMatemática;Juros;ALTA';
  const wb = XL.read(csv, { type: 'string', FS: ';' });
  const p = validarWorkbook(wb, { csv: true });
  eq(p.erros.map((e) => e.linha), [3, 4]);
  eq(p.assuntos.map((a) => a.incidencia), ['media', 'alta']);
  eq(p.disciplinas.map((d) => d.nome), ['Português', 'Matemática']);
});
t('xlsx sem coluna obrigatória gera erro', () => {
  const wb = XL.utils.book_new();
  XL.utils.book_append_sheet(wb, XL.utils.aoa_to_sheet([['disciplina', 'topico'], ['X', 'Y']]), 'Assuntos');
  const p = validarWorkbook(wb);
  ok(p.erros.length === 1 && /assunto/.test(p.erros[0].msg), JSON.stringify(p.erros));
});

t('usar sem conta: perfil fixo e dados preservados', () => {
  entrarSemConta();
  eq([store.user.id, store.user.convidado], [CONVIDADO_ID, true]);
  A.criarConcurso({ nome: 'Teste convidado' });
  logout();
  entrarSemConta();
  ok(store.data.concursos.some((c) => c.nome === 'Teste convidado'), 'dados sumiram');
  A.excluirConcurso(store.data.concursos.find((c) => c.nome === 'Teste convidado').id);
  logout();
});

/* ------------------------------ fluxo ------------------------------ */
store.user = { id: '__teste__', nome: 'Teste da Silva', email: 't@t.com' };
store.data = emptyData();
let conc, ciclo;
t('criar concurso + importar planilha', () => {
  conc = A.criarConcurso({ nome: 'Provisório', ...(new URLSearchParams(location.search).has('demo') ? { id: 'demo' } : {}) });
  const r = aplicarImportacao(conc.id, previa, 'adicionar');
  eq(r.disciplinas, 7);
  conc = S.getConcurso(conc.id);
  eq(conc.nome, 'PMPE 2026 — Soldado');
  eq(conc.banca, 'IAUPE');
  eq(S.disciplinasDe(conc.id).length, 7);
  eq(S.assuntosDoConcurso(conc.id).length, previa.assuntos.length);
});
t('reimportar em modo adicionar não duplica', () => {
  const r = aplicarImportacao(conc.id, previa, 'adicionar');
  eq([r.disciplinas, r.assuntos], [0, 0]);
});
t('gerar ciclo intercalado', () => {
  const discs = S.disciplinasDe(conc.id);
  const pesos = pesosSugeridos(discs);
  eq(pesos[discs[0].id], 10, 'Português (15q×2) recebe peso máximo');
  ciclo = gerarCiclo({
    concursoId: conc.id, numero: 1, horasDia: 3, diasSemana: 6, horasTotal: 18, duracaoBlocoMin: 50,
    priorizaIncidencia: true, pesos, ordem: discs.map((d) => d.id),
  });
  A.salvarCiclo(ciclo);
  const seq = ciclo.blocos.map((b) => b.disciplinaId);
  for (let i = 1; i < seq.length; i++) ok(seq[i] !== seq[i - 1], 'repetição adjacente');
  ok(S.cicloAtual(conc.id).id === ciclo.id);
  eq(S.cicloProgresso(ciclo).pct, 0);
});
t('próximo assunto prioriza incidência Alta', () => {
  const b = S.proximoBloco(S.cicloAtual(conc.id));
  const a = S.proximoAssunto(b.disciplinaId, true);
  eq(a.incidencia, 'alta');
});
t('sessão: iniciar, pausar, retomar, finalizar', () => {
  const c = S.cicloAtual(conc.id);
  const b = S.proximoBloco(c);
  const assunto = S.proximoAssunto(b.disciplinaId, true);
  A.iniciarSessao({ concursoId: conc.id, disciplinaId: b.disciplinaId, assuntoId: assunto.id, blocoId: b.id, cicloId: c.id, duracaoMin: 50 });
  // simula 60 min de relógio com 10 min de pausa
  const s = store.data.sessaoAtiva;
  s.inicio = Date.now() - 60 * 60000;
  A.pausarSessao();
  store.data.sessaoAtiva.pausadoEm = Date.now() - 10 * 60000;
  A.retomarSessao();
  const liq = A.segundosLiquidos(store.data.sessaoAtiva);
  ok(Math.abs(liq - 50 * 60) < 3, `líquido ${liq}`);
  A.finalizarSessao({ assuntoIds: [assunto.id], concluirIds: [assunto.id], marcarBlocoFeito: true, questoes: { feitas: 20, acertos: 15, fonte: 'IAUPE' } });
  eq(store.data.sessaoAtiva, null);
  const c2 = S.cicloAtual(conc.id);
  eq(c2.blocos.find((x) => x.id === b.id).status, 'feito');
  ok(S.cicloProgresso(c2).feito === 50 * 60, 'progresso do ciclo');
  eq(S.getAssunto(assunto.id).status, 'concluido');
  ok(Math.abs(S.horasPorAssunto(conc.id)[assunto.id] - 3000) < 3, 'horas no assunto');
  const qs = S.questoesStats(conc.id);
  eq([qs.geral.feitas, qs.geral.pct], [20, 0.75]);
  eq(qs.porAssunto[assunto.id].feitas, 20);
});
t('estudo livre preenche blocos pendentes da disciplina', () => {
  const c = S.cicloAtual(conc.id);
  const did = c.blocos.find((b) => b.status !== 'feito').disciplinaId;
  A.registrarSessaoManual({ concursoId: conc.id, disciplinaId: did, assuntoIds: [], dataISO: todayISO(), minutos: 75 });
  const blocos = S.cicloAtual(conc.id).blocos.filter((b) => b.disciplinaId === did && b.segundosFeitos > 0);
  ok(blocos.some((b) => b.status === 'feito'), 'um bloco completo');
});
t('limite por matéria: duração e +5 nunca passam do saldo', () => {
  const c = S.cicloAtual(conc.id);
  const m = S.materiasDoCiclo(c).find((x) => x.saldo > 0);
  A.iniciarSessao({ concursoId: conc.id, disciplinaId: m.disciplinaId, cicloId: c.id, duracaoMin: 9999, limiteSeg: m.saldo });
  eq(store.data.sessaoAtiva.alvoSeg, m.saldo);
  A.adicionarTempo(5);
  eq(store.data.sessaoAtiva.alvoSeg, m.saldo);
  A.descartarSessao();
});
t('escolha livre: tempo além do máximo não entra no ciclo', () => {
  const c = S.cicloAtual(conc.id);
  const m = S.materiasDoCiclo(c).find((x) => x.saldo > 3600);
  const antes = S.cicloProgresso(c).feito;
  A.iniciarSessao({ concursoId: conc.id, disciplinaId: m.disciplinaId, cicloId: c.id, duracaoMin: m.saldo / 60, limiteSeg: m.saldo });
  A.finalizarSessao({ assuntoIds: [], concluirIds: [], marcarBlocoFeito: false, questoes: null, segundosAjustados: m.saldo + 1800 });
  const c2 = S.cicloAtual(conc.id) || S.ciclosDe(conc.id).find((x) => x.id === c.id);
  eq(S.saldoDisciplina(c2, m.disciplinaId), 0, 'saldo');
  eq(S.cicloProgresso(c2).feito - antes, m.saldo, 'creditado só até o máximo');
  ok(S.sessoesDe(conc.id).some((x) => x.segundosLiquidos === m.saldo + 1800), 'sessão inteira nas estatísticas');
});
t('bloco: sobra transborda para outros blocos da mesma matéria', () => {
  const c = S.cicloAtual(conc.id);
  const did = S.materiasDoCiclo(c).find((x) => x.saldo >= 100 * 60).disciplinaId;
  const b = c.blocos.find((x) => x.disciplinaId === did && x.status !== 'feito');
  const saldo = S.saldoDisciplina(c, did);
  A.iniciarSessao({ concursoId: conc.id, disciplinaId: did, blocoId: b.id, cicloId: c.id, duracaoMin: 100, limiteSeg: saldo });
  A.finalizarSessao({ assuntoIds: [], concluirIds: [], marcarBlocoFeito: false, questoes: null, segundosAjustados: 100 * 60 });
  const c2 = S.cicloAtual(conc.id);
  eq(c2.blocos.find((x) => x.id === b.id).status, 'feito');
  eq(S.saldoDisciplina(c2, did), saldo - 100 * 60);
});
t('fora do ciclo: conta nas estatísticas, não no ciclo', () => {
  const c = S.cicloAtual(conc.id);
  const antes = S.cicloProgresso(c).feito;
  const total = S.totalSegundos(conc.id);
  const did = c.disciplinas[0].disciplinaId;
  A.iniciarSessao({ concursoId: conc.id, disciplinaId: did, duracaoMin: 30, foraDoCiclo: true });
  A.finalizarSessao({ assuntoIds: [], concluirIds: [], marcarBlocoFeito: false, questoes: null, segundosAjustados: 1800 });
  eq(S.cicloProgresso(S.cicloAtual(conc.id)).feito, antes);
  eq(S.totalSegundos(conc.id), total + 1800);
});
t('questões manuais e disciplinas mais fracas', () => {
  const d = S.disciplinasDe(conc.id)[1];
  A.registrarQuestoes({ concursoId: conc.id, disciplinaId: d.id, feitas: 10, acertos: 4, data: todayISO() });
  eq(S.disciplinasMaisFracas(conc.id)[0].disciplina.id, d.id);
});
t('nota mínima em fração', () => {
  eq(S.notaMinimaFracao({ notaMinima: '40%' }), 0.4);
  eq(S.notaMinimaFracao({ notaMinima: '6', qtdQuestoes: '10' }), 0.6);
});
t('ritmo: atrasado / adiantado', () => {
  const hoje = todayISO();
  A.salvarConcurso(conc.id, { dataInicio: addDaysISO(hoje, -30), dataMetaZerar: addDaysISO(hoje, 30) });
  let r = S.ritmo(S.getConcurso(conc.id));
  ok(Math.abs(r.esperado - 0.5) < 0.01, 'esperado 50%');
  eq(r.status, 'atrasado');
  ok(r.diffAssuntos > 10, 'diferença');
  ok(r.porSemana > 0 && r.projecao, 'porSemana/projeção');
  A.salvarConcurso(conc.id, { dataInicio: hoje, dataMetaZerar: addDaysISO(hoje, 60) });
  r = S.ritmo(S.getConcurso(conc.id));
  eq(r.status, 'adiantado');
});
t('ritmo: sem nada concluído no início = começando (não "no ritmo")', () => {
  const c2 = A.criarConcurso({ nome: 'Zerado' });
  const { herdados } = aplicarImportacao(c2.id, previa, 'adicionar');
  A.desfazerSincronia(herdados.map((x) => x.assuntoId)); // já concluídos no outro concurso de teste
  const hoje = todayISO();
  A.salvarConcurso(c2.id, { dataInicio: hoje, dataMetaZerar: addDaysISO(hoje, 54) });
  eq(S.ritmo(S.getConcurso(c2.id)).status, 'inicio');
  A.salvarConcurso(c2.id, { dataInicio: addDaysISO(hoje, -20) });
  eq(S.ritmo(S.getConcurso(c2.id)).status, 'atrasado');
  A.excluirConcurso(c2.id);
});
t('fechar ciclo ao concluir todos os blocos', () => {
  const c = S.cicloAtual(conc.id);
  for (const b of c.blocos) if (b.status !== 'feito') A.alternarBloco(c.id, b.id);
  eq(S.cicloAtual(conc.id), null);
  ok(S.ciclosDe(conc.id)[0].concluidoEm, 'concluidoEm');
  // reabre para os testes de renderização
  A.alternarBloco(c.id, c.blocos[c.blocos.length - 1].id);
  ok(S.cicloAtual(conc.id), 'reaberto');
});

/* --------------------------- renderização --------------------------- */
const palco = document.getElementById('palco');
function r(nome, vnode, espera) {
  t(`render: ${nome}`, () => {
    render(null, palco);
    render(vnode, palco);
    const txt = palco.textContent;
    ok(txt.length > 20, 'vazio');
    if (espera) ok(txt.includes(espera), `não contém "${espera}"`);
  });
}
const c = S.getConcurso(conc.id);
r('Login', html`<${AuthPage} />`, 'Criar conta');
r('Concursos', html`<${ConcursosPage} />`, 'PMPE 2026');
r('Dashboard', html`<${Dashboard} concurso=${c} />`, 'Próximo bloco');
r('Edital', html`<${EditalPage} concurso=${c} />`, 'Língua Portuguesa');
r('Ciclo', html`<${CicloPage} concurso=${c} />`, 'Blocos do ciclo');
r('Questões', html`<${QuestoesPage} concurso=${c} />`, 'Lançamento rápido');
r('Estatísticas', html`<${EstatisticasPage} concurso=${c} />`, 'Constância');
r('Meta', html`<${MetaPage} concurso=${c} />`, 'Zerar o edital');
t('render: ciclo em escolha livre + modal de matéria', () => {
  const cic = S.cicloAtual(conc.id);
  A.definirModoCiclo(cic.id, 'livre');
  render(null, palco);
  render(html`<${CicloPage} concurso=${S.getConcurso(conc.id)} />`, palco);
  ok(palco.textContent.includes('Escolha livre') && palco.textContent.includes('Matérias no ciclo'), 'ciclo livre');
  render(null, palco);
  render(html`<${Dashboard} concurso=${S.getConcurso(conc.id)} />`, palco);
  ok(palco.textContent.includes('Escolha a matéria'), 'dashboard livre');
  render(null, palco);
  render(html`<${IniciarModal} concursoId=${conc.id} preset=${{}} onClose=${() => {}} />`, palco);
  ok(palco.textContent.includes('restam') && palco.textContent.includes('Máximo desta matéria'), 'modal matéria: ' + JSON.stringify(S.materiasDoCiclo(S.cicloAtual(conc.id)).map((m) => m.saldo)) + ' ' + JSON.stringify(S.cicloAtual(conc.id).blocos.map((b) => [b.status[0], b.segundosFeitos])));
  A.definirModoCiclo(cic.id, 'sequencial');
});
r('Iniciar estudo', html`<${IniciarModal} concursoId=${c.id} preset=${{}} onClose=${() => {}} />`, 'Qual tópico você pretende estudar?');
t('render: Sessão (relógio)', () => {
  const b = S.proximoBloco(S.cicloAtual(c.id));
  A.iniciarSessao({ concursoId: c.id, disciplinaId: b.disciplinaId, blocoId: b.id, cicloId: S.cicloAtual(c.id).id, duracaoMin: 50 });
  render(null, palco);
  render(html`<${SessaoOverlay} />`, palco);
  ok(palco.textContent.includes('Estudando'), 'sem relógio');
  ok(palco.querySelector('[aria-label="Cancelar sessão"]'), 'sem botão cancelar');
  ui.finalizar = true;
  render(null, palco);
  render(html`<${SessaoOverlay} />`, palco);
  ok(palco.textContent.includes('Quais assuntos você estudou?'), 'sem finalizar (tópico livre)');
  ok(palco.textContent.includes('Tópico livre'), 'cabeçalho sem tópico');
  ui.finalizar = false;
  A.descartarSessao();
});
t('sessão com tópico pretendido: confirma e pergunta por outros assuntos', () => {
  const b = S.proximoBloco(S.cicloAtual(c.id));
  const [a1, a2] = S.assuntosDe(b.disciplinaId);
  A.iniciarSessao({ concursoId: c.id, disciplinaId: b.disciplinaId, assuntoId: a1.id, blocoId: b.id, cicloId: S.cicloAtual(c.id).id, duracaoMin: 50 });
  ui.finalizar = true;
  render(null, palco);
  render(html`<${SessaoOverlay} />`, palco);
  const txt = palco.textContent;
  ok(txt.includes('Pretendo estudar') && txt.includes('Você estudou mais algum assunto além desse?'), 'pergunta');
  ui.finalizar = false;
  A.finalizarSessao({ assuntoIds: [a1.id, a2.id], concluirIds: [a2.id], marcarBlocoFeito: false, questoes: null, segundosAjustados: 600 });
  ok(S.getAssunto(a1.id).status !== 'nao_iniciado' && S.getAssunto(a2.id).status === 'concluido', 'edital atualizado');
});
await ta('marcados com o cronômetro ligado: confirma ao finalizar e desfaz o engano', async () => {
  const cx = A.criarConcurso({ nome: 'Marcados' });
  A.salvarDisciplina(cx.id, null, { nome: 'História' });
  A.salvarDisciplina(cx.id, null, { nome: 'Português' });
  const [h, p] = S.disciplinasDe(cx.id);
  A.salvarAssunto(h.id, null, {}, ['Colônia', 'Império', 'República', 'Era Vargas']);
  A.salvarAssunto(p.id, null, {}, ['Crase', 'Verbos']);
  const [col, imp, rep] = S.assuntosDe(h.id).map((a) => a.id);
  const [crase, verbos] = S.assuntosDe(p.id).map((a) => a.id);
  const st = (id) => S.getAssunto(id).status;
  A.definirStatus(rep, 'concluido');
  A.iniciarSessao({ concursoId: cx.id, disciplinaId: h.id, assuntoId: col, duracaoMin: 30 });
  A.definirStatus(col, 'concluido');
  A.definirStatus(imp, 'concluido');
  A.definirStatus(crase, 'concluido');
  A.definirStatus(verbos, 'concluido');
  A.definirStatus(verbos, 'nao_iniciado'); // voltou atrás sozinho
  A.definirStatus(rep, 'andamento'); // desmarcou e marcou de novo: não é novidade
  A.definirStatus(rep, 'concluido');
  eq(A.marcadosNaSessao().map((m) => m.assunto.id), [col, imp, crase]);
  ui.finalizar = true;
  render(null, palco);
  render(html`<${SessaoOverlay} />`, palco);
  const cartoes = [...palco.querySelectorAll('.marcado-sessao')];
  eq(cartoes.map((x) => x.querySelector('.ativo').textContent), ['Estudei agora', 'Estudei agora', 'Manter marcado']);
  ok(!palco.textContent.includes('Tópico que você pretendia'), 'pretendido já marcado não repete');
  const tocar = (el, texto) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === texto).click();
  tocar(cartoes[1], 'Só marquei');
  tocar(cartoes[2], 'Foi sem querer');
  await new Promise((f) => setTimeout(f, 50));
  tocar(palco.querySelector('.modal-rodape'), 'Salvar');
  render(null, palco);
  eq(store.data.sessoes.at(-1).assuntoIds, [col], 'só o confirmado recebe o tempo');
  eq([col, imp, rep, crase, verbos].map(st), ['concluido', 'concluido', 'concluido', 'nao_iniciado', 'nao_iniciado']);
  eq(store.data.sessaoAtiva, null);
  A.excluirConcurso(cx.id);
});
await ta('finalizar: questões separadas por assunto', async () => {
  const cx = A.criarConcurso({ nome: 'Questões por assunto' });
  A.salvarDisciplina(cx.id, null, { nome: 'Português' });
  const [p] = S.disciplinasDe(cx.id);
  A.salvarAssunto(p.id, null, {}, ['Morfologia', 'Crase', 'Verbos']);
  const [mor, crase, verbos] = S.assuntosDe(p.id).map((a) => a.id);
  const espera = () => new Promise((f) => setTimeout(f, 50));
  const tocar = async (texto) => {
    [...palco.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === texto).click();
    await espera();
  };
  const digitar = async (i, valor) => {
    const el = palco.querySelectorAll('.questoes-sessao input[type=number]')[i];
    el.value = valor;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await espera();
  };
  const valores = () => [...palco.querySelectorAll('.questoes-sessao input[type=number]')].map((e) => e.value);
  const nomes = () => [...palco.querySelectorAll('.questoes-nome')].map((e) => e.textContent);
  const marcar = async (i) => { palco.querySelectorAll('.lista-check input[type=checkbox]')[i].click(); await espera(); };
  const abrir = (assuntoId, noEdital = []) => {
    A.iniciarSessao({ concursoId: cx.id, disciplinaId: p.id, assuntoId, duracaoMin: 30 });
    noEdital.forEach((id) => A.definirStatus(id, 'concluido'));
    ui.finalizar = true;
    render(null, palco);
    render(html`<${SessaoOverlay} />`, palco);
  };
  const lancadas = () => S.questoesDe(cx.id).map((q) => [q.assuntoId, q.feitas, q.acertos]);
  const limpar = () => { store.data.questoes = store.data.questoes.filter((q) => q.concursoId !== cx.id); };

  abrir(null);
  await marcar(0);
  eq(nomes(), [], 'um assunto: lançamento único');
  await digitar(0, '10');
  await digitar(1, '8');
  await marcar(1);
  eq([nomes(), valores()], [['Morfologia', 'Crase'], ['10', '8', '', '']], 'o que já foi digitado fica na linha do primeiro');
  await digitar(2, '5');
  await digitar(3, '6');
  await tocar('Salvar');
  ok(store.data.sessaoAtiva && palco.querySelector('.questoes-linha:nth-child(2) .erro-msg'), 'erro na linha do assunto');
  await digitar(3, '4');
  ok(!palco.querySelector('.erro-msg'), 'erro some ao corrigir');
  await marcar(1);
  await marcar(1);
  await tocar('Só o total');
  eq(valores(), ['15', '12'], 'total é a soma');
  await tocar('Por assunto');
  eq(valores(), ['10', '8', '5', '4'], 'trocar de modo ou desmarcar não apaga');
  await marcar(2);
  await tocar('Salvar');
  eq(lancadas(), [[mor, 10, 8], [crase, 5, 4]], 'um lançamento por assunto; em branco não entra');
  eq([S.questoesStats(cx.id).porAssunto[crase].feitas, S.questoesStats(cx.id).porDisc[p.id].feitas], [5, 15]);

  limpar();
  abrir(null, [verbos]);
  await digitar(0, '7');
  await digitar(1, '7');
  await tocar('Salvar');
  eq(lancadas(), [[verbos, 7, 7]], 'o concluído durante o cronômetro recebe as questões');

  limpar();
  abrir(null);
  await digitar(0, '30');
  await digitar(1, '20');
  await marcar(0);
  await marcar(1);
  eq(valores(), ['30', '20'], 'quem digitou o total antes continua no total');
  await tocar('Salvar');
  eq(lancadas(), [[null, 30, 20]], 'total fica só na disciplina');

  abrir(null);
  await digitar(0, '30');
  await marcar(0);
  await marcar(1);
  const campoTotal = palco.querySelector('.questoes-sessao input[type=number]');
  await digitar(0, '');
  eq(valores(), ['', ''], 'apagar o total para digitar de novo não troca para as linhas');
  ok(campoTotal.isConnected, 'o campo que está sendo digitado continua na tela');

  abrir(null);
  await digitar(0, '3');
  await digitar(0, '');
  await marcar(0);
  await marcar(1);
  eq(valores(), ['', '', '', ''], 'total apagado antes de marcar: por assunto');
  await digitar(0, '10');
  await digitar(1, '8');
  await digitar(2, '5');
  await tocar('Só o total');
  eq(valores(), ['15', '8'], 'total apagado volta a ser a soma das linhas');
  await digitar(0, '20');
  await tocar('Por assunto');
  await marcar(0);
  await marcar(1);
  eq(valores(), ['15', '8'], 'separou e desmarcou tudo: a soma, não o total antigo');
  await digitar(0, '30');
  await marcar(0);
  eq(valores(), ['30', '8'], 'total digitado depois de separar não some ao marcar um assunto');
  await digitar(1, '');
  await digitar(0, '');
  eq(valores(), ['', ''], 'apagar o total não traz de volta a linha antiga');
  await digitar(0, '30');
  await marcar(1);
  eq(valores(), ['30', ''], 'nem ao marcar o segundo');
  A.descartarSessao();
  Object.assign(ui, { finalizar: false, fecho: null });
  render(null, palco);
  A.excluirConcurso(cx.id);
});
await ta('questões com o relógio ligado: pergunta o tópico, confere no fim e soma com as novas', async () => {
  const cx = A.criarConcurso({ nome: 'No cronômetro' });
  A.salvarDisciplina(cx.id, null, { nome: 'Português' });
  const [p] = S.disciplinasDe(cx.id);
  A.salvarAssunto(p.id, null, {}, ['Morfologia', 'Crase', 'Verbos']);
  const [mor, crase, verbos] = S.assuntosDe(p.id).map((a) => a.id);
  const espera = () => new Promise((f) => setTimeout(f, 50));
  const tocar = async (texto) => {
    [...palco.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)).click();
    await espera();
  };
  const digitar = async (i, valor) => {
    const el = palco.querySelectorAll('.modal .questoes-sessao input[type=number], .form-lancar input[type=number]')[i];
    el.value = valor;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await espera();
  };
  const desenhar = async () => { render(null, palco); render(html`<${SessaoOverlay} />`, palco); await espera(); };
  const abrir = async (assuntoId = null) => {
    A.iniciarSessao({ concursoId: cx.id, disciplinaId: p.id, assuntoId, duracaoMin: 30 });
    ui.finalizar = false;
    await desenhar();
  };
  const lancadas = () => S.questoesDe(cx.id).map((q) => [q.assuntoId, q.feitas, q.acertos]);

  await abrir();
  await tocar('Lançar questões');
  await digitar(0, '10');
  await digitar(1, '8');
  await tocar('Lançar');
  await palco.querySelector('.modal-rodape .btn-primario').click();
  await espera();
  ok(palco.querySelector('.erro-msg')?.textContent.includes('tópico'), 'tópico livre: exige dizer o tópico');
  [...palco.querySelectorAll('.topico-opcao')].find((b) => b.textContent.includes('Crase')).click();
  await espera();
  await palco.querySelector('.modal-rodape .btn-primario').click();
  await espera();
  ok(!palco.querySelector('.modal'), 'lançou e voltou ao relógio');
  eq([A.questoesDaSessao().map((q) => [q.assuntoId, q.feitas, q.acertos]), !!store.data.sessaoAtiva.pausadoEm, lancadas()], [[[crase, 10, 8]], false, [[crase, 10, 8]]], 'entra na hora, sem pausar');
  ok(palco.querySelector('.sessao-questoes').textContent.includes('10 questões, 8 acertos'), 'resumo no botão');
  eq(migrate(structuredClone(store.data)), store.data, 'sobrevive a recarregar');
  const antiga = structuredClone(store.data);
  antiga.questoes = [];
  antiga.sessaoAtiva.questoes = [{ id: 'v31', assuntoId: crase, feitas: 6, acertos: 2, fonte: 'X', em: antiga.sessaoAtiva.inicio }];
  const nova = migrate(antiga);
  eq([nova.questoes, 'questoes' in nova.sessaoAtiva], [[{ id: 'v31', assuntoId: crase, feitas: 6, acertos: 2, fonte: 'X', concursoId: cx.id, disciplinaId: p.id, sessaoId: antiga.sessaoAtiva.id, data: todayISO() }], false], 'sessão aberta na versão anterior');
  eq(migrate(structuredClone(nova)), nova, 'uma vez só');
  eq(migrate({ ...nova, questoes: [...nova.questoes, ...nova.questoes] }).questoes.length, 1, 'mesmo lançamento vindo de dois aparelhos');
  const torta = (q) => migrate({ ...antiga, sessaoAtiva: { ...antiga.sessaoAtiva, inicio: null, questoes: [{ id: 'x', assuntoId: crase, feitas: 6, acertos: 2, ...q }] } }).questoes;
  eq([torta({ em: 'abc' })[0].data, torta({ em: 9e99 })[0].data, torta({ feitas: 2.5 }).length, torta({ acertos: null }).length], [todayISO(), todayISO(), 0, 0], 'backup alterado à mão');

  A.lancarNaSessao({ assuntoId: verbos, feitas: 4, acertos: 1 });
  A.lancarNaSessao({ assuntoId: mor, feitas: 9, acertos: 9 });
  const devolver = A.tirarQuestoes(A.questoesDaSessao()[1].id);
  eq(A.questoesDaSessao().length, 2);
  devolver();
  devolver();
  eq(A.questoesDaSessao().map((q) => q.assuntoId), [crase, verbos, mor], 'desfazer devolve ao lugar, uma vez só');
  A.tirarQuestoes(A.questoesDaSessao()[2].id);

  ui.finalizar = true;
  await desenhar();
  eq([...palco.querySelectorAll('.lista-planejado .linha-check.sel b')].map((b) => b.textContent), ['Crase', 'Verbos'], 'assuntos das questões vêm marcados');
  eq(palco.querySelectorAll('.lancadas li').length, 2);
  ok(!palco.querySelector('.questoes-sessao'), 'só pergunta se quer lançar mais');
  [...palco.querySelectorAll('.abas-sim-nao')].at(-1).querySelectorAll('button')[1].click();
  await espera();
  await digitar(0, '5');
  await digitar(1, '5');
  await tocar('Salvar');
  eq(lancadas(), [[crase, 10, 8], [verbos, 4, 1], [crase, 5, 5]], 'as do relógio e as do fim');
  eq(store.data.sessoes.at(-1).assuntoIds, [crase, verbos]);
  eq(S.getAssunto(crase).status, 'andamento');

  const limite = store.data.questoes.length;
  await abrir();
  A.lancarNaSessao({ assuntoId: crase, feitas: 10, acertos: 8 });
  ui.finalizar = true;
  await desenhar();
  const naMao = A.questoesDaSessao()[0].id;
  A.excluirQuestoes(naMao);
  render(html`<${SessaoOverlay} />`, palco);
  await espera();
  ok(!palco.querySelector('.linha-check.sel'), 'excluído em outra aba: o assunto não fica marcado às escondidas');
  A.lancarNaSessao({ assuntoId: crase, feitas: 10, acertos: 8 });
  await desenhar();
  const sim = async () => { [...palco.querySelectorAll('.abas-sim-nao')].at(-1).querySelectorAll('button')[1].click(); await espera(); };
  await sim();
  await digitar(0, '20');
  await digitar(1, '15');
  palco.querySelector('.lancadas .btn-icone').click();
  await espera();
  ok(!palco.querySelector('.lancadas') && palco.textContent.includes('Quer lançar alguma questão?'), 'retirou a única');
  ok(!palco.querySelector('.linha-check.sel'), 'sem lançamento, o assunto deixa de vir marcado');
  eq([...palco.querySelectorAll('.questoes-sessao input[type=number]')].map((e) => e.value), ['20', '15'], 'retirar não apaga o que foi digitado');
  await tocar('Salvar');
  eq([store.data.questoes.slice(limite).map((q) => [q.assuntoId, q.feitas]), store.data.sessoes.at(-1).assuntoIds], [[[null, 20]], []]);
  store.data.questoes.length = limite;

  await abrir(mor);
  await tocar('Lançar questões');
  eq(palco.querySelector('.topico-escolhido b').textContent, 'Morfologia', 'o tópico planejado já vem escolhido');
  A.lancarNaSessao({ assuntoId: mor, feitas: 2, acertos: 1 });
  A.excluirAssunto(mor);
  eq(A.questoesDaSessao()[0].assuntoId, null, 'assunto excluído: fica na matéria');
  await digitar(0, '3');
  await digitar(1, '3');
  await palco.querySelector('.modal-rodape .btn-primario').click();
  await espera();
  eq([A.questoesDaSessao().length, !!palco.querySelector('.escolha-topico')], [1, true], 'tópico excluído com a janela aberta: pergunta de novo');
  A.descartarSessao();
  eq(lancadas().length, 4, 'descartar a sessão mantém os lançamentos');
  A.iniciarSessao({ concursoId: cx.id, disciplinaId: p.id, duracaoMin: 30 });
  A.lancarNaSessao({ assuntoId: crase, feitas: 1, acertos: 1 });
  A.descartarSessao({ comQuestoes: true });
  eq(lancadas().length, 4, 'teste do tour não deixa questões');
  await espera();
  Object.assign(ui, { finalizar: false, fecho: null });
  render(null, palco);
  A.excluirConcurso(cx.id);
});
await ta('finalizar: "Ainda não" guarda o tempo e deixa em andamento', async () => {
  const cx = A.criarConcurso({ nome: 'Terminou' });
  A.salvarDisciplina(cx.id, null, { nome: 'Português' });
  const [p] = S.disciplinasDe(cx.id);
  A.salvarAssunto(p.id, null, {}, ['Morfologia', 'Crase', 'Verbos']);
  const [mor, crase, verbos] = S.assuntosDe(p.id).map((a) => a.id);
  const st = (id) => S.getAssunto(id).status;
  const tocar = async (el, texto) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === texto).click();
    await new Promise((f) => setTimeout(f, 50));
  };
  const abrir = (assuntoId, antes) => {
    A.iniciarSessao({ concursoId: cx.id, disciplinaId: p.id, assuntoId, duracaoMin: 30 });
    antes?.();
    ui.finalizar = true;
    render(null, palco);
    render(html`<${SessaoOverlay} />`, palco);
  };
  const salvar = async () => {
    await tocar(palco.querySelector('.modal-rodape'), 'Salvar');
    render(null, palco);
    return store.data.sessoes.at(-1).assuntoIds;
  };
  const resposta = () => palco.querySelector('.terminou .ativo')?.textContent;

  abrir(mor);
  eq(resposta(), 'Ainda não', 'padrão');
  eq(await salvar(), [mor], 'o tempo fica no assunto');
  eq([st(mor), S.getAssunto(mor).concluidoEm], ['andamento', null]);

  abrir(mor);
  await tocar(palco.querySelector('.terminou'), 'Sim, terminei');
  const confirmar = window.confirm;
  let perguntas = 0;
  window.confirm = () => { perguntas += 1; return false; };
  try { await tocar(palco.querySelector('.modal-rodape'), 'Voltar ao relógio'); } finally { window.confirm = confirmar; }
  eq(perguntas, 1, 'fechar com resposta dada pergunta antes');
  await salvar();
  eq(st(mor), 'concluido');

  abrir(mor);
  eq(resposta(), undefined, 'já concluído antes: não pergunta');
  await salvar();
  eq(st(mor), 'concluido');

  abrir(mor, () => A.definirStatus(mor, 'revisado'));
  eq(resposta(), undefined, 'revisado agora: não pergunta');
  await salvar();
  eq(st(mor), 'revisado');

  abrir('', () => { A.definirStatus(crase, 'concluido'); A.definirStatus(verbos, 'concluido'); });
  eq([...palco.querySelectorAll('.terminou .ativo')].map((x) => x.textContent), ['Sim, terminei', 'Sim, terminei'], 'marcado na sessão');
  await tocar(palco.querySelector('.terminou'), 'Ainda não');
  eq(await salvar(), [crase, verbos]);
  eq([st(crase), S.getAssunto(crase).concluidoEm, st(verbos)], ['andamento', null, 'concluido']);
  A.excluirConcurso(cx.id);
});
await ta('seletor deslizante: marcador, cor da resposta e lado para onde anda', async () => {
  const opcoes = [{ v: false, rotulo: 'Ainda não', tom: 'andamento' }, { v: true, rotulo: 'Sim', tom: 'ok' }];
  const desenhar = (valor) => render(html`<${Deslizante} opcoes=${opcoes} valor=${valor} onChange=${() => {}} rotulo="Teste" />`, palco);
  render(null, palco);
  desenhar(false);
  const el = palco.querySelector('.abas-mini');
  eq([el.dataset.tom, el.dataset.anda, 'indicador' in el.dataset], ['andamento', undefined, true], 'começa no lugar, sem deslizar');
  desenhar(true);
  eq([el.dataset.tom, el.dataset.anda, el.querySelector('.ativo').textContent, el.querySelector('.ativo').getAttribute('aria-pressed')], ['ok', 'dir', 'Sim', 'true']);
  desenhar(false);
  eq(el.dataset.anda, 'esq');
  render(null, palco);
});
await ta('salvar a sessão mostra o fecho; sessão de segundos só avisa', async () => {
  const cx = A.criarConcurso({ nome: 'Fecho' });
  A.salvarDisciplina(cx.id, null, { nome: 'Português' });
  const [p] = S.disciplinasDe(cx.id);
  const salvar = (min) => {
    A.iniciarSessao({ concursoId: cx.id, disciplinaId: p.id, assuntoId: '', duracaoMin: 30 });
    store.data.sessaoAtiva.inicio -= min * 60000;
    Object.assign(ui, { finalizar: true, fecho: null });
    render(null, palco);
    render(html`<${SessaoOverlay} />`, palco);
    [...palco.querySelectorAll('.modal-rodape button')].find((b) => b.textContent.trim() === 'Salvar').click();
    render(null, palco);
    return ui.fecho;
  };
  eq(salvar(0), null);
  const fecho = salvar(20);
  eq([Math.round(fecho.segundos / 60), fecho.terminados, fecho.ciclo], [20, 0, null]);
  render(html`<${FechoSessao} fecho=${fecho} />`, palco);
  ok(palco.textContent.includes('20min'), 'mostra o tempo');
  palco.querySelector('.fecho .btn').click();
  eq(ui.fecho, null, 'Continuar fecha');
  render(null, palco);
  A.excluirConcurso(cx.id);
});
t('render: wizard do ciclo (novo concurso sem ciclo)', () => {
  const c2 = A.criarConcurso({ nome: 'Outro' });
  aplicarImportacao(c2.id, previa, 'adicionar');
  render(null, palco);
  render(html`<${CicloPage} concurso=${S.getConcurso(c2.id)} />`, palco);
  ok(palco.textContent.includes('Sua rotina'), 'wizard');
  A.excluirConcurso(c2.id);
});
const abrirTudo = async () => {
  [...palco.querySelectorAll('.filtros button')].find((b) => b.textContent === 'Expandir tudo').click();
  await new Promise((r2) => setTimeout(r2, 20));
};
await ta('edital: entra recolhido, abre uma por vez e volta recolhido', async () => {
  const cx = A.criarConcurso({ nome: 'Recolhido' });
  for (const nome of ['Um', 'Dois']) A.salvarDisciplina(cx.id, null, { nome });
  S.disciplinasDe(cx.id).forEach((d) => A.salvarAssunto(d.id, null, {}, ['A', 'B']));
  const espera = () => new Promise((r2) => setTimeout(r2, 20));
  const entrar = () => { render(null, palco); render(html`<${EditalPage} concurso=${S.getConcurso(cx.id)} />`, palco); };
  const estado = () => [[...palco.querySelectorAll('.disc-toggle')].map((b) => b.getAttribute('aria-expanded')), palco.querySelectorAll('.assunto').length];
  entrar();
  eq(estado(), [['false', 'false'], 0], 'na entrada');
  palco.querySelectorAll('.disc-toggle')[1].click();
  await espera();
  eq(estado(), [['false', 'true'], 2], 'abriu só a segunda');
  palco.querySelectorAll('.disc-toggle')[1].click();
  await espera();
  eq(estado()[0], ['false', 'false'], 'fecha na hora para quem usa');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) eq(estado()[1], 2, 'a lista ainda encolhe');
  palco.querySelectorAll('.disc-toggle')[1].click();
  await new Promise((r2) => setTimeout(r2, 600));
  eq(estado(), [['false', 'true'], 2], 'reabriu no meio');
  palco.querySelectorAll('.disc-toggle')[1].click();
  await new Promise((r2) => setTimeout(r2, 600));
  eq(estado(), [['false', 'false'], 0], 'encolheu e saiu');
  await abrirTudo();
  await new Promise((r2) => setTimeout(r2, 600));
  eq([estado(), [...palco.querySelectorAll('.assuntos')].map((l) => l.style.height + l.style.overflow)], [[['true', 'true'], 4], ['', '']], 'expandiu e soltou a altura');
  palco.querySelectorAll('.btn-recolher')[1].click();
  await new Promise((r2) => setTimeout(r2, 600));
  eq(estado(), [['true', 'false'], 2], 'recolheu pelo fim da lista');
  palco.querySelectorAll('.disc-toggle')[0].click();
  await new Promise((r2) => setTimeout(r2, 600));
  palco.querySelectorAll('.disc-toggle')[1].click();
  await espera();
  entrar();
  eq(estado(), [['false', 'false'], 0], 'ao voltar');
  palco.querySelectorAll('.filtros input')[1].click();
  await espera();
  eq(estado()[0], ['true', 'true'], 'o filtro mostra o resultado');
  palco.querySelectorAll('.filtros input')[1].click();
  await espera();
  eq(estado()[0], ['false', 'false'], 'sem o filtro, recolhe o que ele abriu');
  render(null, palco);
  A.excluirConcurso(cx.id);
});
// As linhas do edital só se redesenham quando mudam: toda mudança que aparece nelas precisa chegar à tela
await ta('edital: a linha acompanha status, edição, horas, questões e exclusão', async () => {
  const cx = A.criarConcurso({ nome: 'Linhas' });
  A.salvarDisciplina(cx.id, null, { nome: 'Matéria das linhas' });
  const d = S.disciplinasDe(cx.id)[0];
  A.salvarAssunto(d.id, null, {}, Array.from({ length: 150 }, (_, i) => `Assunto ${i}`));
  const [a] = S.assuntosDe(d.id);
  const desenhar = () => render(html`<${EditalPage} concurso=${S.getConcurso(cx.id)} />`, palco);
  const linha = () => palco.querySelector('.assunto');
  render(null, palco);
  desenhar();
  await abrirTudo();
  A.definirStatus(a.id, 'concluido');
  desenhar();
  ok(linha().classList.contains('concluido') && linha().querySelector('select').value === 'concluido', 'status');
  A.salvarAssunto(d.id, a.id, { nome: 'Nome novo', incidencia: 'alta' });
  desenhar();
  ok(linha().textContent.includes('Nome novo') && linha().querySelector('.inc-alta'), 'edição');
  const agora = Date.now();
  store.data.sessoes.push({ id: 'linha-s', concursoId: cx.id, disciplinaId: d.id, assuntoIds: [a.id], inicio: agora, fim: agora, segundosLiquidos: 7200 });
  store.data.questoes.push({ id: 'linha-q', concursoId: cx.id, disciplinaId: d.id, assuntoId: a.id, data: todayISO(), feitas: 10, acertos: 8 });
  desenhar();
  ok(linha().textContent.includes('2h') && linha().textContent.includes('80% · 10q'), 'horas e questões');
  A.excluirAssunto(a.id);
  desenhar();
  ok(linha().textContent.includes('Assunto 1'), 'exclusão');
  render(null, palco);
  A.excluirConcurso(cx.id);
});
await ta('edital grande: expandir tudo monta as primeiras matérias e o resto em seguida', async () => {
  const cx = A.criarConcurso({ nome: 'Grande' });
  for (const nome of ['Um', 'Dois', 'Três']) A.salvarDisciplina(cx.id, null, { nome: `Matéria ${nome}` });
  S.disciplinasDe(cx.id).forEach((d) => A.salvarAssunto(d.id, null, {}, Array.from({ length: 50 }, (_, i) => `Assunto ${i} de ${d.nome}`)));
  render(null, palco);
  render(html`<${EditalPage} concurso=${S.getConcurso(cx.id)} />`, palco);
  const buscar = async (v) => {
    const campo = palco.querySelector('.busca');
    campo.value = v;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    for (let i = 0; i < 50 && !!palco.querySelector('.assunto') !== !!v; i++) await new Promise((r2) => setTimeout(r2, 10)); // filtra depois de uma pausa
  };
  await buscar('assunto');
  eq(palco.querySelectorAll('.assunto').length, 100, 'na busca');
  for (let i = 0; i < 40 && palco.querySelectorAll('.assunto').length < 150; i++) await new Promise((r2) => setTimeout(r2, 50));
  eq(palco.querySelectorAll('.assunto').length, 150, 'busca completa');
  await buscar('');
  eq(palco.querySelectorAll('.assunto').length, 0, 'limpar a busca recolhe');
  await abrirTudo();
  eq([palco.querySelectorAll('.disc').length, palco.querySelectorAll('.assunto').length], [3, 100], 'ao expandir');
  for (let i = 0; i < 40 && palco.querySelectorAll('.assunto').length < 150; i++) await new Promise((r2) => setTimeout(r2, 50));
  eq(palco.querySelectorAll('.assunto').length, 150, 'depois');
  render(null, palco);
  A.excluirConcurso(cx.id);
});
await ta('relógio: anda sozinho, sem redesenhar o resto do app', async () => {
  const disc = S.disciplinasDe(c.id)[0];
  A.iniciarSessao({ concursoId: c.id, disciplinaId: disc.id, duracaoMin: 50 });
  let telas = 0;
  const App = () => { useRelogioSessao(); telas += 1; return html`<${SessaoOverlay} />`; };
  render(null, palco);
  render(html`<${App} />`, palco);
  const antes = palco.querySelector('.relogio-tempo').textContent;
  await new Promise((r2) => setTimeout(r2, 1300));
  ok(palco.querySelector('.relogio-tempo').textContent !== antes, 'o relógio parou');
  eq(telas, 1, 'redesenhos do app');
  render(null, palco);
  A.descartarSessao();
});
render(null, palco);

/* ------------------------- integridade dos dados ------------------------- */
// Cenários isolados (concurso pequeno, 2 disciplinas, ciclo de 2h em blocos de 30 min).
const dadosDoFluxo = store.data;
function cenarioPequeno() {
  store.data = emptyData();
  const cp = A.criarConcurso({ nome: 'Pequeno' });
  A.salvarDisciplina(cp.id, null, { nome: 'D0' });
  A.salvarDisciplina(cp.id, null, { nome: 'D1' });
  const ds = S.disciplinasDe(cp.id);
  ds.forEach((d) => A.salvarAssunto(d.id, null, { nome: 'Assunto de ' + d.nome }));
  A.salvarCiclo(gerarCiclo({
    concursoId: cp.id, numero: 1, horasDia: 2, diasSemana: 1, horasTotal: 2, duracaoBlocoMin: 30,
    pesos: Object.fromEntries(ds.map((d) => [d.id, 1])), ordem: ds.map((d) => d.id),
  }));
  return { cp, ds };
}
t('excluir disciplina com bloco parcial: ciclo ainda fecha', () => {
  const { cp, ds } = cenarioPequeno();
  A.registrarSessaoManual({ concursoId: cp.id, disciplinaId: ds[0].id, assuntoIds: [], dataISO: todayISO(), minutos: 10 });
  A.excluirDisciplina(ds[0].id);
  const cic = S.cicloAtual(cp.id);
  ok(!S.materiasDoCiclo(cic).some((m) => m.disciplinaId === ds[0].id), 'disciplina excluída ainda está no ciclo');
  for (const b of cic.blocos) if (b.status !== 'feito') A.alternarBloco(cic.id, b.id);
  eq(S.cicloAtual(cp.id), null, 'ciclo não fechou');
  eq(S.totalSegundos(cp.id), 600, 'horas da sessão continuam no histórico');
});
t('excluir assunto limpa referências em sessões e questões', () => {
  const { cp, ds } = cenarioPequeno();
  const a = S.assuntosDe(ds[0].id)[0];
  A.registrarQuestoes({ concursoId: cp.id, disciplinaId: ds[0].id, assuntoId: a.id, feitas: 5, acertos: 3, data: todayISO() });
  A.registrarSessaoManual({ concursoId: cp.id, disciplinaId: ds[0].id, assuntoIds: [a.id], dataISO: todayISO(), minutos: 5 });
  A.excluirAssunto(a.id);
  ok(!store.data.questoes.some((q) => q.assuntoId === a.id), 'questão órfã');
  ok(!store.data.sessoes.some((s) => s.assuntoIds.includes(a.id)), 'sessão órfã');
  eq(S.questoesStats(cp.id).porDisc[ds[0].id].feitas, 5, 'questões continuam na disciplina');
});
t('questões: acertos negativos, fracionados ou acima do total são recusados', () => {
  eq([A.erroQuestoes(10, -5) !== null, A.erroQuestoes(10, 11) !== null, A.erroQuestoes(2.5, 1) !== null, A.erroQuestoes(10, 4)], [true, true, true, null]);
  const { cp, ds } = cenarioPequeno();
  A.iniciarSessao({ concursoId: cp.id, disciplinaId: ds[1].id, duracaoMin: 30 });
  let recusou = false;
  try {
    A.finalizarSessao({ assuntoIds: [], concluirIds: [], marcarBlocoFeito: false, questoes: { feitas: 10, acertos: -5 }, segundosAjustados: 60 });
  } catch {
    recusou = true;
  }
  ok(recusou, 'finalizarSessao aceitou acertos negativos');
  ok(store.data.sessaoAtiva && store.data.questoes.length === 0, 'gravou algo mesmo recusando');
  A.descartarSessao();
});
t('sessão manual de antes do início do ciclo não entra no ciclo', () => {
  const { cp, ds } = cenarioPequeno();
  A.registrarSessaoManual({ concursoId: cp.id, disciplinaId: ds[0].id, assuntoIds: [], dataISO: addDaysISO(todayISO(), -60), minutos: 30 });
  eq(S.cicloProgresso(S.cicloAtual(cp.id)).feito, 0, 'creditou no ciclo');
  eq(S.totalSegundos(cp.id), 1800, 'não entrou nas estatísticas');
});
t('ciclo: avisa quando o mínimo de 1 bloco por disciplina passa do tamanho pedido', () => {
  const oito = Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['d' + i, 1]));
  const r = resumoBlocos(oito, 2, 30); // pediu 4 blocos, mas são 8 disciplinas
  eq([r.alvo, r.total, r.excedeMinimo], [4, 8, true]);
  eq(resumoBlocos(oito, 10, 30).excedeMinimo, false, 'ciclo grande o bastante');
});
/* ------------------------- iniciar estudo no celular ------------------------- */
const LONGO = 'Revolução Pernambucana de 1817, Confederação do Equador (1824) e Revolução Praieira: causas, participantes e consequências';
const espera = (ms = 60) => new Promise((r) => setTimeout(r, ms));
/** Duas matérias no ciclo, com 10 e 3 tópicos de nome comprido; abre a janela "Iniciar estudo" em D0. */
async function abrirIniciar() {
  const { cp, ds } = cenarioPequeno();
  A.salvarAssunto(ds[0].id, null, {}, Array.from({ length: 9 }, (_, i) => `${LONGO} ${i}`));
  A.salvarAssunto(ds[1].id, null, {}, [`${LONGO} a`, `${LONGO} b`]);
  render(null, palco);
  render(html`<${IniciarModal} concursoId=${cp.id} preset=${{ disciplinaId: ds[0].id }} onClose=${() => {}} />`, palco);
  await espera();
  const tocar = async (sel, texto) => {
    [...palco.querySelectorAll(sel)].find((e) => e.textContent.includes(texto)).click();
    await espera();
  };
  return { tocar, resumo: () => palco.querySelector('.resumo-inicio').textContent, topicos: () => palco.querySelectorAll('.topico-opcao').length - 1 };
}
await ta('iniciar: o resumo diz o que vai ser estudado e "tópico livre" é o padrão', async () => {
  const { tocar, resumo } = await abrirIniciar();
  ok(resumo().includes('D0') && resumo().includes('Tópico livre'), resumo());
  await tocar('.topico-opcao', `${LONGO} 4`);
  ok(resumo().includes(`${LONGO} 4`), resumo());
  await tocar('.materia-opcao', 'D0');
  ok(resumo().includes(`${LONGO} 4`), 'tocar de novo na mesma matéria apagou o tópico');
  await tocar('.materia-opcao', 'D1');
  ok(resumo().includes('D1') && resumo().includes('Tópico livre'), 'trocar de matéria manteve o tópico da outra');
});
await ta('iniciar: a busca de uma matéria não esconde os tópicos da outra', async () => {
  const { tocar, topicos } = await abrirIniciar();
  const busca = palco.querySelector('.busca-topico');
  busca.value = 'zzz';
  busca.dispatchEvent(new Event('input', { bubbles: true }));
  await espera();
  eq(topicos(), 0, 'busca sem resultado');
  ok(palco.textContent.includes('Nenhum tópico encontrado'), 'sem aviso de busca vazia');
  await tocar('.materia-opcao', 'D1');
  eq(topicos(), 3, 'tópicos da outra matéria');
});
await ta('celular: tópico de nome comprido não fica em cima do outro', async () => {
  await abrirIniciar();
  const tela = document.createElement('iframe'); // uma janela de 360px, para valerem as regras de celular do CSS
  tela.style.cssText = 'position:absolute;left:-9999px;width:360px;height:640px';
  document.body.appendChild(tela);
  try {
    const doc = tela.contentDocument;
    const css = doc.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('../css/app.css', location.href).href;
    await new Promise((resolve, reject) => {
      css.onload = resolve;
      css.onerror = () => reject(new Error('app.css não carregou'));
      doc.head.appendChild(css);
    });
    doc.body.innerHTML = palco.innerHTML;
    const linhas = [...doc.querySelectorAll('.topico-opcao')];
    const textos = linhas.map((l) => l.querySelector('.topico-texto').getBoundingClientRect());
    ok(textos[2].height > 40, 'o nome deveria ocupar várias linhas');
    linhas.forEach((l, i) => ok(textos[i].bottom <= l.getBoundingClientRect().bottom + 1, `o texto ${i} vaza da linha`));
  } finally {
    tela.remove();
  }
});
/** Abre uma janela com um campo e devolve o que é preciso para mexer nela; `resposta` é o que a pessoa diz ao aviso. */
async function janelaTeste(props = {}) {
  let fechou = 0;
  render(null, palco);
  render(html`<${Modal} title="Teste" onClose=${() => { fechou++; }} footer=${html`<button data-fechar>Cancelar</button>`} ...${props}><input /><//>`, palco);
  await espera();
  const campo = palco.querySelector('.modal-corpo input');
  return {
    digitar(v) { campo.focus(); campo.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); campo.value = v; campo.dispatchEvent(new Event('input', { bubbles: true })); },
    fechar(seletor, resposta) {
      const original = window.confirm;
      let perguntas = 0;
      fechou = 0;
      window.confirm = () => { perguntas++; return resposta; };
      try { palco.querySelector(seletor).click(); } finally { window.confirm = original; }
      return `${perguntas}/${fechou}`;
    },
  };
}
await ta('janela: só pergunta antes de fechar se algo foi preenchido', async () => {
  const j = await janelaTeste();
  for (const s of ['[aria-label="Fechar"]', '[data-fechar]']) {
    j.digitar('');
    eq(j.fechar(s, false), '0/1', `${s} vazio`);
    j.digitar('texto');
    eq(j.fechar(s, false), '1/0', `${s} recusado`);
    eq(j.fechar(s, true), '1/1', `${s} aceito`);
  }
});
await ta('janela: "perguntar" decide no lugar da detecção', async () => {
  const nunca = await janelaTeste({ perguntar: false });
  nunca.digitar('texto');
  eq(nunca.fechar('[data-fechar]', false), '0/1');
  const sempre = await janelaTeste({ perguntar: true });
  eq(sempre.fechar('[data-fechar]', false), '1/0');
});
/* ------------------------- constância: hoje e virada do dia ------------------------- */
/** Roda `fn` com o relógio partindo de `inicio` (ele continua andando); `pular` avança o relógio, como o aparelho suspenso. */
async function comRelogio(inicio, fn) {
  const Real = Date;
  let salto = new Real(inicio) - Real.now();
  const agora = () => Real.now() + salto;
  window.Date = class extends Real {
    constructor(...a) { super(...(a.length ? a : [agora()])); }
    static now() { return agora(); }
  };
  try {
    await fn((ms) => { salto += ms; });
  } finally {
    render(null, palco);
    window.Date = Real;
  }
}
const DIA_MS = 86400000;
const dicaDe = (el) => el.querySelector('title').textContent;
const quadroHoje = () => {
  const dias = [...palco.querySelectorAll('rect.heat')];
  const hoje = palco.querySelectorAll('.heat-hoje');
  eq(hoje.length, 1, 'quadrados de hoje');
  ok(hoje[0] === dias[dias.length - 1], 'hoje não é o último quadrado');
  eq(dias.filter((x) => dicaDe(x).startsWith('Hoje, ')).length, 1, 'dicas "Hoje"');
  return { dica: dicaDe(hoje[0]), total: dias.length, rect: hoje[0] };
};
for (const [nome, dia, diaSemana, dica] of [
  ['sábado', '2026-12-26', 6, '26/12/2026'],
  ['domingo fecha a coluna', '2026-12-27', 7, '27/12/2026'],
  ['segunda abre coluna nova', '2026-12-28', 1, '28/12/2026'],
  ['último dia do ano', '2026-12-31', 4, '31/12/2026'],
  ['ano novo', '2027-01-01', 5, '01/01/2027'],
  ['29 de fevereiro', '2028-02-29', 2, '29/02/2028'],
  ['dia depois do 29 de fevereiro', '2028-03-01', 3, '01/03/2028'],
]) {
  await ta(`constância: ${nome}`, () => comRelogio(`${dia}T12:00:00`, () => {
    render(null, palco);
    render(html`<${Heatmap} porDia=${{ [dia]: 4800 }} />`, palco);
    const q = quadroHoje();
    eq([q.dica, q.total], [`Hoje, ${dica}: 1h 20min`, 25 * 7 + diaSemana]);
    const n = (a) => Number(q.rect.getAttribute(a));
    const [, , w, h] = palco.querySelector('.heatmap').getAttribute('viewBox').split(' ').map(Number);
    ok(n('x') + n('width') + 2 <= w && n('y') + n('height') + 2 <= h, 'o contorno de hoje seria cortado');
  }));
}
await ta('constância: a cor acompanha as horas e a legenda explica cada tom', () => comRelogio('2026-12-26T12:00:00', async () => {
  const h = 3600;
  const tempos = [0, 60, h - 1, h, 2 * h, 11760, 3.5 * h, 5 * h - 1, 19200, 10 * h];
  render(null, palco);
  render(html`<${Heatmap} porDia=${Object.fromEntries(tempos.map((s, i) => [addDaysISO('2026-12-26', -i), s]))} />`, palco);
  const niveis = [...palco.querySelectorAll('rect.heat')].slice(-tempos.length).reverse().map((x) => Number(x.getAttribute('class').match(/heat-(\d)/)[1]));
  eq(niveis, [0, 1, 1, 2, 3, 3, 4, 4, 5, 5], '3h16 = 3 e 5h20 = 5');
  eq(palco.querySelectorAll('.heat-anel').length, 1, 'anel de hoje');
  const legenda = [...palco.querySelectorAll('.legenda-heat > .heat-q')];
  eq(legenda.map((x) => x.title), ['sem estudo', 'menos de 1h', 'de 1h a 2h', 'de 2h a 3h30', 'de 3h30 a 5h', '5h ou mais'].map((x) => `Esta cor: ${x}`));
  legenda[5].click();
  await espera();
  ok(palco.querySelector('.heatmap-wrap').nextElementSibling.textContent.includes('Esta cor: 5h ou mais'), 'tocar na legenda não explicou a cor');
}));
await ta('constância: a tela aberta vira o dia (e o ano) sozinha', () => comRelogio('2026-12-31T23:59:59.500', async () => {
  const { cp } = cenarioPequeno();
  render(null, palco);
  render(html`<${EstatisticasPage} concurso=${cp} />`, palco);
  await espera();
  const antes = quadroHoje();
  eq(antes.dica, 'Hoje, 31/12/2026: sem estudo');
  antes.rect.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await espera();
  ok(palco.textContent.includes('Hoje, 31/12/2026: sem estudo'), 'tocar no quadrado não escreveu a dica');
  await espera(900);
  const depois = quadroHoje();
  eq([depois.dica, depois.total], ['Hoje, 01/01/2027: sem estudo', antes.total + 1]);
  ok(!palco.textContent.includes('Hoje, 31/12'), 'a dica tocada ainda chama ontem de hoje');
  ok(palco.textContent.includes('sex 01/01/2027'), 'horas por dia não avançou');
  ok(palco.querySelector('.legenda-heat > .heat-legenda-hoje:last-child > .heat-q-hoje'), 'sem legenda de hoje');
}));
await ta('constância: ao voltar para a aba o dia é conferido, e a rolagem só volta para hoje se o dia mudou', () => comRelogio('2026-12-27T12:00:00', async (pular) => {
  const { cp } = cenarioPequeno();
  const tela = () => render(html`<${EstatisticasPage} concurso=${cp} />`, palco);
  render(null, palco);
  tela();
  await espera();
  const rolagem = palco.querySelector('.heatmap-wrap');
  rolagem.style.cssText = 'overflow-x:auto;width:200px';
  const voltar = async () => { document.dispatchEvent(new Event('visibilitychange')); tela(); await espera(); };
  rolagem.scrollLeft = 0;
  await voltar();
  eq(rolagem.scrollLeft, 0, 'puxou a rolagem no mesmo dia');
  pular(DIA_MS);
  document.dispatchEvent(new Event('visibilitychange'));
  await espera();
  eq(quadroHoje().dica, 'Hoje, 28/12/2026: sem estudo');
  ok(rolagem.scrollLeft > 0 && rolagem.scrollLeft + rolagem.clientWidth >= rolagem.scrollWidth - 1, 'hoje ficou fora da vista');
}));
/* ------------------------- sessão que passa da meia-noite ------------------------- */
const hora = (txt) => new Date(txt).getTime();
const sessaoDe = (inicio, fim, extra = {}) => {
  const pausas = (extra.pausas || []).map(([a, b]) => ({ inicio: hora(a), fim: hora(b) }));
  const seg = Math.round((hora(fim) - hora(inicio) - pausas.reduce((x, p) => x + p.fim - p.inicio, 0)) / 1000);
  return { inicio: hora(inicio), fim: hora(fim), segundosLiquidos: seg, ...extra, pausas };
};
for (const [nome, sessao, esperado] of [
  ['22:28 a 00:10 divide entre os dois dias', sessaoDe('2026-12-27T22:28', '2026-12-28T00:10'), { '2026-12-27': 5520, '2026-12-28': 600 }],
  ['no mesmo dia não muda nada', sessaoDe('2026-12-27T20:00', '2026-12-27T21:00'), { '2026-12-27': 3600 }],
  ['terminar à meia-noite em ponto não conta no dia seguinte', sessaoDe('2026-12-27T23:00', '2026-12-28T00:00'), { '2026-12-27': 3600 }],
  ['vira o ano', sessaoDe('2026-12-31T23:30', '2027-01-01T00:30'), { '2026-12-31': 1800, '2027-01-01': 1800 }],
  ['pausa que atravessa a meia-noite sai dos dois dias', sessaoDe('2026-12-27T23:00', '2026-12-28T01:00', { pausas: [['2026-12-27T23:30', '2026-12-28T00:40']] }), { '2026-12-27': 1800, '2026-12-28': 1200 }],
  ['pausado desde antes da meia-noite: nada no dia seguinte', sessaoDe('2026-12-27T23:00', '2026-12-28T00:20', { pausas: [['2026-12-27T23:50', '2026-12-28T00:20']] }), { '2026-12-27': 3000 }],
  ['tempo corrigido para menos vale do começo', sessaoDe('2026-12-27T22:00', '2026-12-28T08:00', { segundosLiquidos: 3600 }), { '2026-12-27': 3600 }],
  ['tempo corrigido para mais sobra no dia em que começou', sessaoDe('2026-12-27T23:30', '2026-12-28T00:10', { segundosLiquidos: 3600 }), { '2026-12-27': 3000, '2026-12-28': 600 }],
  ['estudo manual fica na data escolhida', sessaoDe('2026-12-27T12:00', '2026-12-28T02:00', { manual: true }), { '2026-12-27': 50400 }],
]) t(`virada do dia: ${nome}`, () => eq(S.segundosPorDia(sessao), esperado));
await ta('virada do dia: pelo relógio, depois da meia-noite já conta hoje, na sequência e nas telas', () => comRelogio('2026-12-27T22:28:00', async (pular) => {
  const { cp, ds } = cenarioPequeno();
  A.iniciarSessao({ concursoId: cp.id, disciplinaId: ds[0].id, duracaoMin: 120, foraDoCiclo: true });
  pular(102 * 60000);
  A.finalizarSessao({ assuntoIds: [], concluirIds: [], questoes: null });
  eq(S.horasPorDia(cp.id), { '2026-12-27': 5520, '2026-12-28': 600 });
  eq([S.horasHojeSemana(cp.id).hoje, S.sequencia(cp.id), S.totalSegundos(cp.id)], [600, 2, 6120]);
  render(null, palco);
  render(html`<${EstatisticasPage} concurso=${cp} />`, palco);
  await espera();
  eq(quadroHoje().dica, 'Hoje, 28/12/2026: 10min');
  ok(palco.textContent.includes('27/12: 1h 32min · 28/12: 10min'), 'a lista não mostra a divisão');
}));
await ta('virada do dia: com o relógio ligado, as telas abertas são avisadas uma vez', () => comRelogio('2026-12-27T23:59:59.000', async () => {
  const { cp, ds } = cenarioPequeno();
  A.iniciarSessao({ concursoId: cp.id, disciplinaId: ds[0].id, duracaoMin: 50 });
  const Relogio = () => { useRelogioSessao(); return null; };
  render(null, palco);
  let avisos = 0;
  const parar = subscribe(() => { avisos += 1; });
  try {
    render(html`<${Relogio} />`, palco);
    await espera(300);
    eq(avisos, 0, 'antes da meia-noite');
    await espera(1900);
    eq(avisos, 1, 'depois da meia-noite');
  } finally {
    parar();
    render(null, palco);
    A.descartarSessao();
  }
}));
await ta('constância: sair da tela limpa o timer e o aviso de aba visível', async () => {
  const { cp } = cenarioPequeno();
  const { setTimeout: st, clearTimeout: ct } = window;
  const { addEventListener: ad, removeEventListener: rm } = document;
  const vivos = new Set(); // timers longos: os curtos são do Preact
  const ouvintes = new Set();
  window.setTimeout = (f, ms, ...a) => { const id = st(f, ms, ...a); if (ms > 1000) vivos.add(id); return id; };
  window.clearTimeout = (id) => { vivos.delete(id); ct(id); };
  document.addEventListener = function (tipo, f, ...a) { if (tipo === 'visibilitychange') ouvintes.add(f); return ad.call(this, tipo, f, ...a); };
  document.removeEventListener = function (tipo, f, ...a) { if (tipo === 'visibilitychange') ouvintes.delete(f); return rm.call(this, tipo, f, ...a); };
  try {
    await comRelogio('2026-12-26T12:00:00', async () => {
      render(null, palco);
      render(html`<${EstatisticasPage} concurso=${cp} />`, palco);
      await espera();
      document.dispatchEvent(new Event('visibilitychange'));
      eq([vivos.size, ouvintes.size], [1, 1], 'com a tela aberta');
      render(null, palco);
      eq([vivos.size, ouvintes.size], [0, 0], 'depois de sair');
    });
  } finally {
    Object.assign(window, { setTimeout: st, clearTimeout: ct });
    delete document.addEventListener;
    delete document.removeEventListener;
  }
});
render(null, palco);

/* ------------------------- caça a bugs (28/12/2026) ------------------------- */
const recusa = (fn) => { try { fn(); } catch (e) { return e.message; } return null; };
t('lista colada: tira marcador e numeração, e não o número que é do nome', () => {
  const nomes = ['1º Reinado', '2ª Guerra Mundial', '1988: a Constituição Cidadã', '8.112/90 — Servidores', '11.340 de 2006', '5 Forças de Porter'];
  eq(separarLista(nomes.join('\n')), nomes);
  eq(separarLista('1. Crase\n2) Verbos\n- Sintaxe\n• 3.1 Regência\n2.3 Pontuação\n4.Ortografia\n\n  '), ['Crase', 'Verbos', 'Sintaxe', 'Regência', 'Pontuação', 'Ortografia']);
  eq(separarLista('1 Crase\n2 Verbos\n3 Sintaxe'), ['Crase', 'Verbos', 'Sintaxe']);
  eq(separarLista('1. 1º Reinado\n2. 2ª Guerra'), ['1º Reinado', '2ª Guerra']);
});
const csv = (txt) => lerArquivo(new File([txt], 'x.csv'));
await ta('csv: o texto entra como está escrito, e linhas em branco no início não atrapalham', async () => {
  const leis = ['11.340', '1.500', '1.10', '5/10/1988', '10/2003', '007', '50%'];
  const p = await csv(`\n;;\ndisciplina;assunto;ordem;incidencia\n${leis.map((x, i) => `Leis;${x};${i + 1};Média`).join('\n')}`);
  eq([p.erros, p.assuntos.map((a) => a.nome), p.assuntos[1].ordem, p.assuntos[0].incidencia], [[], leis, 2, 'media']);
});
await ta('planilha: linha repetida entra uma vez, e a prévia conta igual', async () => {
  const p = semRepetidos(await csv('disciplina,assunto\nPort,Crase\nPort,crase\nPort,Crase\nPort,Verbos'));
  eq(p.assuntos.length, 2);
  store.data = emptyData();
  const c1 = A.criarConcurso({ nome: 'R' });
  for (const modo of ['adicionar', 'substituir']) eq(aplicarImportacao(c1.id, p, modo).assuntos, 2, modo);
});
t('planilha: peso quebrado não vira milhar, e valor inválido fica de fora', () => {
  const wb = window.XLSX.utils.book_new();
  const aba = (n, l) => window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(l), n);
  aba('Disciplinas', [['disciplina', 'qtd_questoes', 'peso'], ['A', 10, 1.125], ['B', 10, 2.25], ['C', 'abc', -2]]);
  aba('Assuntos', [['disciplina', 'assunto'], ['A', 'x']]);
  const p = validarWorkbook(wb);
  eq([p.erros.length, p.disciplinas[2].qtdQuestoes, p.disciplinas[2].peso], [2, '', '']);
  eq(pesosSugeridos(p.disciplinas.map((d, i) => ({ ...d, id: 'abc'[i] }))), { a: 5, b: 10, c: 1 });
});
t('sessão: matéria de outro concurso é recusada', () => {
  const { cp } = cenarioPequeno();
  const outro = A.criarConcurso({ nome: 'Outro' });
  A.salvarDisciplina(outro.id, null, { nome: 'Física' });
  ok(recusa(() => A.iniciarSessao({ concursoId: cp.id, disciplinaId: S.disciplinasDe(outro.id)[0].id, duracaoMin: 30 })), 'aceitou');
  ok(!store.data.sessaoAtiva, 'começou');
});
t('estudo manual: data vazia, inválida ou futura e tempo absurdo são recusados', () => {
  const { cp, ds } = cenarioPequeno();
  const registrar = (dataISO, minutos) => recusa(() => A.registrarSessaoManual({ concursoId: cp.id, disciplinaId: ds[0].id, assuntoIds: [], dataISO, minutos }));
  for (const [d, m] of [['', 50], [undefined, 50], ['2026-02-31', 50], [addDaysISO(todayISO(), 1), 50], [todayISO(), 0], [todayISO(), 1441], [todayISO(), NaN]]) ok(registrar(d, m), `aceitou ${d} ${m}`);
  eq([store.data.sessoes.length, registrar(todayISO(), 50), store.data.sessoes.length], [0, null, 1]);
});
await ta('finalizar: tempo apagado ou acima de 24h não é salvo', async () => {
  const { cp, ds } = cenarioPequeno();
  A.iniciarSessao({ concursoId: cp.id, disciplinaId: ds[0].id, duracaoMin: 50, foraDoCiclo: true });
  store.data.sessaoAtiva.inicio -= 100 * 60000;
  Object.assign(ui, { finalizar: true, sessaoMinimizada: false });
  render(null, palco);
  render(html`<${SessaoOverlay} />`, palco);
  for (const v of ['', '99999']) {
    const campo = palco.querySelector('.finalizar-tempo input');
    campo.value = v;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    await espera();
    palco.querySelector('.modal-rodape .btn-primario').click();
    await espera();
    ok(store.data.sessaoAtiva && !store.data.sessoes.length && palco.querySelector('.modal .erro-msg'), `salvou com "${v}"`);
  }
  render(null, palco);
  A.descartarSessao();
  ui.finalizar = false;
});
t('ciclo: sobra de segundos não prende o ciclo, e um bloco pela metade não é dado como feito', () => {
  const { cp, ds } = cenarioPequeno();
  const estudar = (d, seg) => {
    A.iniciarSessao({ concursoId: cp.id, disciplinaId: d.id, duracaoMin: 30 });
    A.finalizarSessao({ assuntoIds: [], concluirIds: [], questoes: null, segundosAjustados: seg });
  };
  estudar(ds[0], 3500); // de 3600: faltam 100 s
  eq(S.cicloAtual(cp.id).blocos.filter((b) => b.status !== 'feito').length, 3);
  estudar(ds[0], 72); // faltam 28 s
  eq(S.saldoDisciplina(S.cicloAtual(cp.id), ds[0].id), 0);
  estudar(ds[1], 3572);
  ok(!S.cicloAtual(cp.id) && S.ultimoCiclo(cp.id).concluidoEm, 'o ciclo não fechou');
});
t('ciclo: guarda quem ficou com peso zero', () => {
  const g = (pesos) => gerarCiclo({ concursoId: 'x', numero: 1, horasDia: 2, diasSemana: 1, horasTotal: 2, duracaoBlocoMin: 30, pesos, ordem: ['a', 'b'] });
  eq([g({ a: 1, b: 0 }).semPeso, 'semPeso' in g({ a: 1, b: 1 })], [['b'], false]);
});
t('backup: arquivo estragado explica em português e não muda nada', () => {
  cenarioPequeno();
  const antes = JSON.stringify(store.data);
  for (const txt of ['', '{"data":{"concursos":[', 'oi']) eq(recusa(() => importBackup(txt)), 'Arquivo de backup inválido.');
  eq(JSON.stringify(store.data), antes);
});
t('backup alterado à mão: etapas em número e questão sem data não derrubam as telas', () => {
  const { cp, ds } = cenarioPequeno();
  store.data.concursos[0].infos = { etapas: 3 };
  store.data.questoes.push({ id: 'q', concursoId: cp.id, disciplinaId: ds[0].id, assuntoId: null, data: null, feitas: 10, acertos: 5, fonte: '' });
  for (const Tela of [Dashboard, EstatisticasPage, QuestoesPage]) {
    render(null, palco);
    render(html`<${Tela} concurso=${S.getConcurso(cp.id)} />`, palco);
    ok(palco.querySelector('main'), Tela.name);
  }
});
t('ritmo: meta vencida é atraso, a cobrança não passa do que falta e edital zerado não projeta', () => {
  const { cp } = cenarioPequeno();
  const com = (dias) => S.ritmo({ ...S.getConcurso(cp.id), dataMetaZerar: addDaysISO(todayISO(), dias) });
  eq([com(-3).status, com(2).porSemana], ['atrasado', 2]);
  store.data.assuntos.forEach((a) => A.definirStatus(a.id, 'concluido'));
  A.salvarConcurso(cp.id, { dataMetaZerar: addDaysISO(todayISO(), -1), dataInicio: addDaysISO(todayISO(), -9) });
  render(null, palco);
  render(html`<${Dashboard} concurso=${S.getConcurso(cp.id)} />`, palco);
  ok(palco.textContent.includes('Você concluiu todos') && !palco.textContent.includes('depois da meta'), 'texto do ritmo');
});
render(null, palco);
store.data = dadosDoFluxo;

testesCruzamento(t, eq, ok);
t('projeção ignora assuntos importados de outro concurso', () => {
  const guardado = store.data;
  const hoje = todayISO();
  const assunto = (id, extra = {}) => ({ id, disciplinaId: 'pd', nome: id, status: 'nao_iniciado', ordem: 0, ...extra });
  const feito = { status: 'concluido', concluidoEm: 1 };
  store.data = {
    ...emptyData(),
    concursos: [{ id: 'pc', nome: 'GCM', dataInicio: addDaysISO(hoje, -10), dataMetaZerar: addDaysISO(hoje, 90) }],
    disciplinas: [{ id: 'pd', concursoId: 'pc', nome: 'Português', ordem: 0 }],
    assuntos: [assunto('p1', { ...feito, progressoDe: { status: 'concluido' } }), assunto('p2'), assunto('p3')],
  };
  try {
    const c = store.data.concursos[0];
    eq([S.ritmo(c).concluidos, S.ritmo(c).projecao], [1, null], 'só importado');
    Object.assign(store.data.assuntos[1], feito);
    eq(S.ritmo(c).projecao, addDaysISO(hoje, 10), '1 próprio em 10 dias, falta 1');
  } finally {
    store.data = guardado;
  }
});
await testesVinculos(t, ta, eq, ok, palco);
await testesNuvem(t, ta, eq, ok);
await testesSeguranca(t, ta, eq, ok);
await testesTour(t, ta, eq, ok);
await testesIncidencia(t, ta, eq, ok);
testesPosEdital(t, eq, ok);
await testesPosEditalTela(t, ta, eq, ok, palco);

/* ------------------------- dados de demonstração ------------------------- */
// Grava uma conta "demo" com histórico para screenshots do app real (abra test.html?demo e depois o app).
if (new URLSearchParams(location.search).has('demo')) {
  const d = store.data;
  const hoje = todayISO();
  // sessões espalhadas nos últimos 40 dias
  const discs = S.disciplinasDe(conc.id);
  for (let i = 40; i >= 1; i--) {
    if (i % 6 === 0) continue;
    const dia = addDaysISO(hoje, -i);
    const [y, m, dd] = dia.split('-').map(Number);
    const ini = new Date(y, m - 1, dd, 19).getTime();
    const seg = (60 + ((i * 37) % 120)) * 60;
    const disc = discs[i % discs.length];
    d.sessoes.push({ id: 's' + i, concursoId: conc.id, disciplinaId: disc.id, assuntoIds: [], inicio: ini, fim: ini + seg * 1000, segundosLiquidos: seg, pausas: [] });
    if (i % 3 === 0) d.questoes.push({ id: 'q' + i, concursoId: conc.id, disciplinaId: disc.id, assuntoId: S.assuntosDe(disc.id)[i % 3]?.id || null, data: dia, feitas: 20, acertos: 10 + (i % 9), fonte: 'IAUPE' });
  }
  S.assuntosDoConcurso(conc.id).slice(0, 12).forEach((a, i) => { if (i % 2 === 0) a.status = 'concluido'; });
  A.salvarConcurso(conc.id, { dataInicio: addDaysISO(hoje, -40), dataMetaZerar: '2027-03-04' });
  localStorage.setItem('ze:users', JSON.stringify([{ id: '__teste__', nome: 'Teste da Silva', email: 't@t.com', salt: '00', hash: '' }]));
  localStorage.setItem('ze:session', '__teste__');
  localStorage.setItem('ze:prefs', JSON.stringify({ tema: 'escuro', ultimoConcurso: conc.id }));
  const q = new URLSearchParams(location.search);
  if (q.has('sessao')) {
    const cic = S.cicloAtual(conc.id);
    const b = S.proximoBloco(cic);
    A.iniciarSessao({ concursoId: conc.id, disciplinaId: b.disciplinaId, assuntoId: S.proximoAssunto(b.disciplinaId, true)?.id, blocoId: b.id, cicloId: cic.id, duracaoMin: 50 });
    store.data.sessaoAtiva.inicio = Date.now() - 18 * 60000;
  }
  if (q.has('semciclo')) d.ciclos = [];
  if (q.has('livre')) A.definirModoCiclo(S.cicloAtual(conc.id).id, 'livre');
  A.salvarConcurso(conc.id, {});
  out.push(['ok', `demo gravado: #/c/${conc.id}/inicio`]);
} else {
  localStorage.removeItem('ze:data:__teste__');
}

/* ------------------------------ resultado ------------------------------ */
const res = document.getElementById('resultado');
res.innerHTML = `<h1 class="${falhas ? 'f' : 'o'}">${falhas ? `${falhas} FALHA(S)` : 'TODOS OS TESTES PASSARAM'} — ${out.length} testes</h1>` +
  out.map(([s, m]) => `<div class="${s === 'ok' ? 'o' : 'f'}">${s === 'ok' ? '✔' : '✘'} ${m.replace(/</g, '&lt;')}</div>`).join('');
document.title = falhas ? `FALHOU (${falhas})` : 'OK';
