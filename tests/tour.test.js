// Testes do tour guiado (tour.js): convite, ordem das cenas, posição do balão, edital de exemplo e o que ele pode apagar.

import { store, ui, emptyData } from '../js/store.js';
import { criarConcurso, iniciarSessao } from '../js/actions.js';
import { lerArquivo, aplicarImportacao } from '../js/importer.js';
import { gerarCiclo } from '../js/cycle.js';
import { todayISO } from '../js/utils.js';
import {
  CENAS, TOTAL_PASSOS, vizinha, posicionar, deveConvidar, lerEstado, planilhaExemplo, novaMarca, acharExemplo,
  semearExemplo, apagarExemplo, descartarTeste,
} from '../js/tour.js';

const real = () => ({
  ...emptyData(),
  concursos: [{ id: 'r1', nome: 'TJPE', infos: { observacoes: 'meu' }, criadoEm: 1 }],
  disciplinas: [{ id: 'rd', concursoId: 'r1', nome: 'Português', ordem: 0 }],
  assuntos: [{ id: 'ra', disciplinaId: 'rd', nome: 'Crase', status: 'andamento', ordem: 0 }],
  sessoes: [{ id: 'rs', concursoId: 'r1', disciplinaId: 'rd', assuntoIds: ['ra'], inicio: 1, fim: 2, segundosLiquidos: 60, pausas: [] }],
  questoes: [{ id: 'rq', concursoId: 'r1', disciplinaId: 'rd', assuntoId: 'ra', data: '2026-01-01', feitas: 10, acertos: 5 }],
});
async function importarExemplo() {
  const marca = novaMarca();
  const previa = await lerArquivo(planilhaExemplo(marca));
  const cid = criarConcurso({ nome: 'x' }).id;
  aplicarImportacao(cid, previa);
  return { marca, cid, previa };
}

export async function testesTour(t, ta, eq, ok) {
  const guardado = store.data;
  const base = { desktop: true, usuario: { id: 'u' }, nuvemCarregada: null, concursos: 0, estado: {} };

  t('tour: convida só no computador, no primeiro uso e com a nuvem carregada', () => {
    const c = (x) => deveConvidar({ ...base, ...x });
    eq([c({}), c({ desktop: false }), c({ usuario: null }), c({ concursos: 1 }), c({ estado: { visto: true } }), c({ estado: { ativo: true } })],
      [true, false, false, false, false, false]);
    eq([c({ usuario: { nuvem: true } }), c({ usuario: { nuvem: true }, nuvemCarregada: 1 })], [false, true], 'nuvem');
  });
  t('tour: estado guardado inválido não quebra', () => {
    localStorage.setItem('ze:tour:__x__', '{quebrado');
    eq(lerEstado('__x__'), {});
    localStorage.setItem('ze:tour:__x__', 'null');
    eq(lerEstado('__x__'), {});
    localStorage.removeItem('ze:tour:__x__');
  });
  t('tour: passos em ordem, sem buraco, e toda volta aponta para uma cena que existe', () => {
    eq([...new Set(CENAS.map((c) => c.passo))], Array.from({ length: TOTAL_PASSOS }, (_, i) => i + 1));
    ok(TOTAL_PASSOS >= 8 && TOTAL_PASSOS <= 12, 'de 8 a 12 passos');
    CENAS.forEach((c) => ok(!c.senao || CENAS.some((x) => x.id === c.senao), c.id));
  });
  t('tour: sem concurso, pular o envio da planilha leva direto à conta', () => {
    store.data = emptyData();
    eq(vizinha('enviar', 1, {}, { pular: true }).id, 'conta');
    eq(vizinha('concursos', -1, {}), null);
    eq(vizinha('backup', 1, {}), null);
  });
  t('tour: com outro estudo em andamento, não passa pelo relógio', () => {
    store.data = real();
    iniciarSessao({ concursoId: 'r1', disciplinaId: 'rd', duracaoMin: 30 });
    eq(vizinha('iniciar', 1, { cid: 'r1' }).id, 'aba-estatisticas');
    const antes = JSON.stringify(store.data);
    descartarTeste({ sessaoId: 'outra' });
    descartarTeste({});
    eq(JSON.stringify(store.data), antes, 'mexeu no estudo da pessoa');
    descartarTeste({ sessaoId: store.data.sessaoAtiva.id });
    eq(store.data.sessaoAtiva, null, 'a do tour sai');
  });
  t('tour: sincronia, incidência e edital novo vêm depois do status, no passo 5, e só com assuntos no edital', () => {
    store.data = real();
    eq(vizinha('status', 1, { cid: 'r1' }).id, 'sincronia');
    eq(vizinha('sincronia', 1, { cid: 'r1' }).id, 'incidencia');
    eq(vizinha('incidencia', 1, { cid: 'r1' }).id, 'pos-edital');
    eq(CENAS.filter((c) => ['sincronia', 'incidencia', 'pos-edital'].includes(c.id)).map((c) => [c.passo, c.passivo]), [[5, true], [5, true], [5, true]]);
    store.data.assuntos = [];
    eq(vizinha('status', 1, { cid: 'r1' }).id, 'aba-ciclo');
  });
  t('tour: com o ciclo pronto, pula a montagem', () => {
    store.data = real();
    store.data.ciclos = [gerarCiclo({ concursoId: 'r1', numero: 1, horasDia: 1, diasSemana: 1, horasTotal: 1, duracaoBlocoMin: 30, pesos: { rd: 1 }, ordem: ['rd'] })];
    eq(vizinha('aba-ciclo', 1, { cid: 'r1' }).id, 'ciclo');
    eq(vizinha('ciclo', -1, { cid: 'r1' }).id, 'aba-ciclo');
  });
  t('tour: o balão cabe na tela e não cobre o destaque', () => {
    const balao = { w: 320, h: 300 };
    for (const tela of [{ w: 1024, h: 700 }, { w: 1280, h: 800 }, { w: 1920, h: 1080 }]) {
      for (const alvo of [{ x: 20, y: 10, w: 80, h: 40 }, { x: tela.w - 60, y: 10, w: 44, h: 44 }, { x: tela.w / 2 - 280, y: 60, w: 560, h: tela.h - 120 }, { x: 30, y: 130, w: tela.w - 60, h: 200 }]) {
        const p = posicionar(alvo, balao, tela);
        if (tela.w === 1024 && alvo.w === 560) continue; // não há lado livre: vai para o canto
        ok(p.x >= 0 && p.y >= 0 && p.x + balao.w <= tela.w && p.y + balao.h <= tela.h, `fora da tela ${JSON.stringify([tela, alvo, p])}`);
        ok(p.x >= alvo.x + alvo.w || p.x + balao.w <= alvo.x || p.y >= alvo.y + alvo.h || p.y + balao.h <= alvo.y, `cobriu ${JSON.stringify([tela, alvo, p])}`);
      }
    }
    eq(posicionar({ x: 0, y: 0, w: 1280, h: 800 }, balao, { w: 1280, h: 800 }).lado, 'canto');
  });
  await ta('tour: a planilha de exemplo é lida sem erros e reconhecida pela marca', async () => {
    store.data = real();
    const { marca, cid, previa } = await importarExemplo();
    eq([previa.erros, previa.avisos], [[], []]);
    ok(/exemplo/i.test(store.data.concursos.find((c) => c.id === cid).nome), 'nome diz que é exemplo');
    ok(store.data.concursos.find((c) => c.id === cid).dataProva > todayISO(), 'prova no futuro');
    eq([acharExemplo(marca), acharExemplo(novaMarca()), acharExemplo(undefined)], [cid, null, null]);
  });
  await ta('tour: apagar o exemplo devolve os dados exatamente como estavam', async () => {
    store.data = real();
    iniciarSessao({ concursoId: 'r1', disciplinaId: 'rd', duracaoMin: 30 });
    const antes = JSON.stringify(store.data);
    const { cid } = await importarExemplo();
    semearExemplo(cid);
    ok(store.data.sessoes.length > 5 && store.data.sessoes.every((s) => s.concursoId === cid || s.id === 'rs'), 'sessões só no exemplo');
    ok(store.data.sessoes.every((s) => s.fim < Date.now()) && store.data.questoes.every((q) => q.acertos <= q.feitas), 'dados possíveis');
    eq(apagarExemplo({ cid }), false, 'sem o id guardado não apaga');
    eq(apagarExemplo({ exemploId: cid }), true);
    eq(JSON.stringify(store.data), antes);
    eq(apagarExemplo({ exemploId: cid }), false, 'segunda vez');
  });
  store.data = guardado;
  Object.assign(ui, { iniciar: null, sessaoMinimizada: false, finalizar: false });
}
