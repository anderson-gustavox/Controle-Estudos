// Testes de segurança: dados de backup ou da nuvem não podem virar HTML na tela, e a limpeza não pode perder
// dados legítimos nem fazer a sincronização regravar sem parar.

import { html, render } from '../vendor/preact-htm.js';
import { store, ui, emptyData, substituirDados, importBackup } from '../js/store.js';
import { mesclarDados, igual } from '../js/merge.js';
import { criarSincronizador } from '../js/nuvem.js';
import { ConcursosPage } from '../js/pages/concursos.js';
import { Dashboard } from '../js/pages/dashboard.js';
import { EditalPage } from '../js/pages/edital.js';
import { CicloPage } from '../js/pages/ciclo.js';
import { QuestoesPage } from '../js/pages/questoes.js';
import { EstatisticasPage } from '../js/pages/estatisticas.js';
import { MetaPage } from '../js/pages/meta.js';
import { SessaoOverlay } from '../js/session.js';

const copia = (x) => JSON.parse(JSON.stringify(x));
const HTML_MAU = '<i data-mau></i>';
/** Objetos JSON que imitam um elemento do Preact (os nomes internos mudam conforme a versão). */
const falsos = () => [
  { type: 'b', props: { 'data-mau': '1', dangerouslySetInnerHTML: { __html: HTML_MAU } }, __b: 1 },
  { type: 'b', props: { 'data-mau': '1', dangerouslySetInnerHTML: { __html: HTML_MAU } }, constructor: null, __b: 1, __k: null, __v: 1 },
  { type: 'b', props: { 'data-mau': '1', dangerouslySetInnerHTML: { __html: HTML_MAU } }, key: null, ref: null, __b: 5, __i: -1, __u: 0 },
];

/** Um registro de cada tipo, com todos os campos que o app grava. */
const completo = () => ({
  version: 1,
  concursos: [{
    id: 'c1', criadoEm: 1790000000000, metodo: 'ciclo', ponderarIncidencia: false, nome: 'PMPE', orgao: 'PM', banca: 'IAUPE', cargo: 'Soldado',
    dataProva: '2027-03-14', dataMetaZerar: '2027-03-04', dataInicio: '2026-10-01', infos: { vagas: '2400', link_edital: 'https://exemplo.com/e.pdf', campo_novo: 5 },
  }],
  disciplinas: [{
    id: 'd1', concursoId: 'c1', nome: 'Português', tipo: 'Básica', bloco: 'I', qtdQuestoes: '15', peso: '2', notaMinima: '40%',
    notaCorteAnterior: '7', professorMaterial: 'Ana', observacoes: 'obs', ordem: 0,
  }],
  assuntos: [
    { id: 'a1', disciplinaId: 'd1', nome: 'Crase', subassunto: 'Casos', incidencia: 'alta', status: 'concluido', legislacao: 'art. 5º', observacoes: 'x', ordem: 0, concluidoEm: 1790000000000,
      progressoDe: { concursoId: 'c0', concursoNome: 'GCM', assuntoId: 'a0', status: 'concluido', em: 1790000000000 } },
    { id: 'a2', disciplinaId: 'd1', nome: 'Verbos', subassunto: '', incidencia: '', status: 'nao_iniciado', legislacao: '', observacoes: '', ordem: 1, concluidoEm: null },
  ],
  ciclos: [{
    id: 'k1', concursoId: 'c1', numero: 1, horasDia: 2, diasSemana: 5, horasTotal: 10, duracaoBlocoMin: 50, priorizaIncidencia: true, modo: 'livre',
    iniciadoEm: 1790000000000, concluidoEm: null, disciplinas: [{ disciplinaId: 'd1', peso: 3, horasPlanejadas: 1.5 }],
    blocos: [{ id: 'b1', disciplinaId: 'd1', posicao: 0, duracaoMin: 50, segundosFeitos: 600, status: 'pendente' }],
  }],
  sessoes: [{
    id: 's1', concursoId: 'c1', cicloId: 'k1', cicloBlocoId: 'b1', disciplinaId: 'd1', assuntoIds: ['a1', 'a2'], inicio: 1790000000000, fim: 1790000700000,
    segundosLiquidos: 600, pausas: [{ inicio: 1790000100000, fim: 1790000200000 }], foraDoCiclo: true, manual: true,
  }],
  questoes: [{ id: 'q1', concursoId: 'c1', disciplinaId: 'd1', assuntoId: 'a1', sessaoId: 's1', data: '2026-10-02', feitas: 20, acertos: 15, fonte: 'IAUPE' }],
  sessaoAtiva: {
    id: 's2', concursoId: 'c1', disciplinaId: 'd1', assuntoId: 'a1', blocoId: 'b1', cicloId: 'k1', foraDoCiclo: false, limiteSeg: 2400, alvoSeg: 2400,
    inicio: 1790001000000, pausas: [{ inicio: 1790001100000, fim: 1790001200000 }], pausadoEm: null, avisado: false, avisadoLimite: false,
    marcados: [{ id: 'a1', antes: 'nao_iniciado' }],
  },
});

/** Troca cada valor simples por `mau`, um de cada vez, e devolve [caminho, dados]. Ids próprios ficam. */
function* comUmCampoRuim(mau) {
  const base = completo();
  function* andar(x, caminho) {
    for (const [k, v] of Object.entries(x)) {
      const c = [...caminho, k];
      if (v !== null && typeof v === 'object') yield* andar(v, c);
      else if (k !== 'id' && k !== 'version') yield c;
    }
  }
  for (const c of andar(base, [])) {
    const d = copia(base);
    c.slice(0, -1).reduce((o, k) => o[k], d)[c.at(-1)] = mau;
    yield [c.join('.'), d];
  }
}

/** Sobrou em algum lugar um objeto que imita um elemento? */
const temFalso = (x) => x !== null && typeof x === 'object' && ('dangerouslySetInnerHTML' in x || 'props' in x || Object.values(x).some(temFalso));

/** Nuvem de mentira com uma linha já gravada por outra versão do app. */
function nuvemCom(dados) {
  let linha = JSON.stringify({ versao: 5, gravacao: null, dados });
  const n = {
    gravacoes: 0,
    get dados() { return JSON.parse(linha).dados; },
    versao: async () => { const { versao, gravacao } = JSON.parse(linha); return { versao, gravacao }; },
    ler: async () => JSON.parse(linha),
    async gravar(d, esperada, gravacao) {
      if (JSON.parse(linha).versao !== esperada) return false;
      linha = JSON.stringify({ versao: esperada + 1, gravacao, dados: d });
      n.gravacoes++;
      return true;
    },
  };
  return n;
}
const motorDe = (remoto) => criarSincronizador({ remoto, local: { ler: () => store.data, aplicar: substituirDados, salvarBase: () => {} } });

export async function testesSeguranca(t, ta, eq, ok) {
  const antes = { user: store.user, data: store.data, ui: { ...ui } };
  store.data = emptyData(); // importBackup altera o objeto atual: não pode ser o dos outros testes
  const palco = document.getElementById('palco');
  const desenhar = (v) => { render(null, palco); render(v, palco); };
  const semHtml = (onde) => ok(!palco.querySelector('[data-mau]'), `virou HTML: ${onde}`);
  const carregar = (d) => { substituirDados(copia(d)); return store.data; };
  store.user = { id: '__seg__', nome: 'Ana', email: '' };
  Object.assign(ui, { iniciar: null, finalizar: false, sessaoMinimizada: false });
  try {
    t('segurança: o Preact não aceita elemento vindo de JSON', () => {
      for (const f of falsos()) {
        const v = copia(f);
        desenhar(html`<p>${v}</p>`);
        semHtml('filho único');
        desenhar(html`<p>a ${v} ${[v]}</p>`);
        semHtml('entre outros filhos');
      }
    });

    t('segurança: backup com objeto no lugar de qualquer campo não deixa objeto nos dados', () => {
      for (const f of falsos()) {
        for (const [caminho, d] of comUmCampoRuim(f)) {
          importBackup(JSON.stringify({ app: 'zera-edital', data: d }));
          ok(!temFalso(store.data), `sobrou objeto em ${caminho}`);
          ok(igual(carregar(store.data), JSON.parse(JSON.stringify(store.data))), `limpeza instável em ${caminho}`);
          eq(['concursos', 'disciplinas', 'assuntos', 'ciclos', 'sessoes', 'questoes'].map((k) => store.data[k].length), [1, 1, 2, 1, 1, 1], `registro perdido em ${caminho}`);
        }
      }
    });

    t('segurança: telas com backup adulterado não criam HTML nem quebram', () => {
      const telas = { ConcursosPage, Dashboard, EditalPage, CicloPage, QuestoesPage, EstatisticasPage, MetaPage, SessaoOverlay };
      for (const [caminho, d] of comUmCampoRuim(falsos()[0])) {
        importBackup(JSON.stringify(d));
        const concurso = store.data.concursos[0];
        for (const [nome, Tela] of Object.entries(telas)) {
          try {
            desenhar(html`<${Tela} concurso=${concurso} />`);
          } catch (e) {
            throw new Error(`${nome} com ${caminho}: ${e.message}`);
          }
          semHtml(`${nome} com ${caminho}`);
        }
      }
    });

    t('limpeza: o objeto num campo de texto continua lá, como texto', () => {
      const d = completo();
      d.concursos[0].nome = { a: 1 };
      d.concursos[0].infos.etapas = ['TAF', 'Objetiva'];
      const c = carregar(d).concursos[0];
      eq([c.nome, c.infos.etapas], ['{"a":1}', '["TAF","Objetiva"]']);
    });

    t('limpeza: dados completos passam sem nenhuma mudança', () => {
      eq(carregar(completo()), completo());
    });

    t('limpeza: campos desconhecidos, listas novas e formatos antigos são preservados', () => {
      const d = completo();
      d.anotacoes = [{ qualquer: { coisa: [1] } }];
      d.corFavorita = 'azul';
      Object.assign(d.concursos[0], { corDoCard: '#fff', arquivado: true, extra: { a: [1, 2] } });
      Object.assign(d.assuntos[1], { favorito: true, nota: 7.5, progressoDe: null });
      Object.assign(d.disciplinas[0], { qtdQuestoes: 15, peso: 2 }); // número em vez de texto
      Object.assign(d.sessaoAtiva, { origem: 'widget' });
      eq(carregar(d), d);
      // Versão antiga: sem progressoDe, modo, foraDoCiclo, infos, pausas nem temporizador
      const v = {
        version: 1,
        concursos: [{ id: 'c1', nome: 'X' }], disciplinas: [{ id: 'd1', concursoId: 'c1', nome: 'Y', ordem: 0 }],
        assuntos: [{ id: 'a1', disciplinaId: 'd1', nome: 'Z', ordem: 0 }],
        ciclos: [{ id: 'k', concursoId: 'c1', numero: 1, disciplinas: [], blocos: [] }],
        sessoes: [{ id: 's', concursoId: 'c1', disciplinaId: 'd1', inicio: 1, segundosLiquidos: 2 }], questoes: [],
      };
      eq(carregar(v), { ...v, sessaoAtiva: null });
      eq(carregar(null), emptyData());
    });

    t('limpeza: registro sem id de texto é descartado; id numérico vira texto junto com as referências', () => {
      const d = completo();
      d.assuntos.push({ nome: 'sem id' }, null, 'x', [1], { id: { a: 1 } }, { id: '' }, { id: '__proto__', disciplinaId: 'd1' });
      d.ciclos[0].blocos.push(null, { disciplinaId: 'd1' });
      d.sessoes[0].assuntoIds.push(null, { a: 1 });
      eq(carregar(d), completo());
      d.concursos = [{ id: 7, nome: 'N' }];
      d.disciplinas = [{ id: 8, concursoId: 7, nome: 'M', ordem: 0 }];
      const r = carregar(d);
      eq([r.concursos[0].id, r.disciplinas[0].id, r.disciplinas[0].concursoId], ['7', '8', '7']);
    });

    t('segurança: chave "__proto__" no backup não troca protótipo', () => {
      const s = JSON.stringify(completo()).replace('"nome":"PMPE"', '"nome":"PMPE","__proto__":{"poluido":1}').replace('{"version"', '{"__proto__":{"poluido":1},"version"');
      importBackup(s);
      const c = store.data.concursos[0];
      ok(!('poluido' in store.data) && !('poluido' in c) && !Object.hasOwn(c, '__proto__'), 'protótipo trocado');
      ok(!('poluido' in mesclarDados(null, copia(store.data), copia(store.data)).concursos[0]), 'mescla');
    });

    t('segurança: backup sem nenhum concurso aproveitável é recusado e nada muda', () => {
      carregar(completo());
      let recusou = false;
      try { importBackup(JSON.stringify({ concursos: [{ nome: 'sem id' }] })); } catch { recusou = true; }
      ok(recusou, 'aceitou');
      eq(store.data, completo());
    });

    await ta('segurança: dados adulterados na nuvem são limpos e regravados uma única vez', async () => {
      const mau = completo();
      mau.concursos[0].nome = falsos()[0];
      mau.assuntos[0].progressoDe.concursoNome = falsos()[1];
      mau.sessoes[0].fim = falsos()[2];
      const nuvem = nuvemCom(mau);
      store.data = emptyData();
      const m = motorDe(nuvem);
      for (let i = 0; i < 4; i++) await m.sincronizar();
      ok(!temFalso(store.data) && !temFalso(nuvem.dados), 'sobrou objeto');
      eq([nuvem.gravacoes, m.pendente(), nuvem.dados.assuntos.length], [1, false, 2]);
      // Outro aparelho, começando do zero, recebe e não regrava
      store.data = emptyData();
      const outro = motorDe(nuvem);
      for (let i = 0; i < 3; i++) await outro.sincronizar();
      eq([nuvem.gravacoes, outro.pendente()], [1, false]);
    });

    await ta('segurança: dados legítimos na nuvem não são regravados pela limpeza', async () => {
      const nuvem = nuvemCom(completo());
      store.data = emptyData();
      const m = motorDe(nuvem);
      for (let i = 0; i < 3; i++) await m.sincronizar();
      eq([nuvem.gravacoes, m.pendente()], [0, false]);
      eq(store.data, completo());
    });
  } finally {
    render(null, palco);
    localStorage.removeItem('ze:data:__seg__');
    store.user = antes.user;
    store.data = antes.data;
    Object.assign(ui, antes.ui);
  }
}
