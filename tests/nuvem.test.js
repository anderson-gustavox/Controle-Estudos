// Testes da nuvem: mescla de dados (merge.js) e sincronização entre aparelhos (nuvem.js), sem usar o Supabase.

import { mesclarDados, igual } from '../js/merge.js';
import { criarSincronizador } from '../js/nuvem.js';
import { store, ui, ganchos, emptyData, substituirDados, encerrarLocal, logout } from '../js/store.js';
import { salvarAssunto, salvarDisciplina } from '../js/actions.js';

const copia = (x) => structuredClone(x);
const bloco = (id, extra = {}) => ({ id, disciplinaId: 'd1', posicao: 0, duracaoMin: 50, segundosFeitos: 0, status: 'pendente', ...extra });
const exemplo = () => ({
  ...emptyData(),
  concursos: [{ id: 'c1', nome: 'PMPE', infos: { vagas: 10 } }],
  disciplinas: [{ id: 'd1', concursoId: 'c1', nome: 'Português', ordem: 0 }, { id: 'd2', concursoId: 'c1', nome: 'História', ordem: 1 }],
  assuntos: [{ id: 'a1', disciplinaId: 'd1', nome: 'Crase', status: 'nao_iniciado' }, { id: 'a2', disciplinaId: 'd2', nome: 'Brasil', status: 'nao_iniciado' }],
  ciclos: [{ id: 'k1', concursoId: 'c1', numero: 1, concluidoEm: null, disciplinas: [{ disciplinaId: 'd1' }, { disciplinaId: 'd2' }], blocos: [bloco('b1'), bloco('b2', { disciplinaId: 'd2', posicao: 1 })] }],
});
const sessao = (id) => ({ id, concursoId: 'c1', disciplinaId: 'd1', assuntoIds: [], segundosLiquidos: 600 });

/** Nuvem de mentira: guarda como JSON, igual ao banco. */
function nuvemFalsa() {
  let linha = null;
  const n = {
    gravacoes: 0, falhar: null, antesDeGravar: null,
    get linha() { return linha && JSON.parse(linha); },
    versao: async () => { const l = n.linha; return l && { versao: l.versao, gravacao: l.gravacao }; },
    ler: async () => n.linha,
    async gravar(dados, esperada, gravacao) {
      const antes = n.antesDeGravar;
      n.antesDeGravar = null;
      await antes?.();
      if (n.falhar === 'ida') throw new TypeError('Failed to fetch');
      if ((n.linha?.versao ?? null) !== esperada) return false;
      linha = JSON.stringify({ versao: (esperada ?? 0) + 1, gravacao, dados });
      n.gravacoes++;
      if (n.falhar === 'volta') throw new TypeError('Failed to fetch');
      return true;
    },
  };
  return n;
}
function aparelho(remoto, dados = emptyData(), base = null) {
  const ap = { dados: copia(dados), base };
  ap.motor = criarSincronizador({
    remoto, base,
    local: { ler: () => ap.dados, aplicar: (d) => (ap.dados = d), salvarBase: (b) => (ap.base = copia(b)) },
  });
  ap.sinc = () => ap.motor.sincronizar();
  return ap;
}
async function doisAparelhos() {
  const n = nuvemFalsa();
  const pc = aparelho(n, exemplo());
  await pc.sinc();
  const cel = aparelho(n);
  await cel.sinc();
  return { n, pc, cel };
}

/** t: teste síncrono; ta: assíncrono (use com await). */
export async function testesNuvem(t, ta, eq, ok) {
  t('mescla: igualdade ignora ordem das chaves e undefined', () => {
    ok(igual({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1, z: undefined }));
    ok(!igual({ a: [1, 2] }, { a: [2, 1] }) && !igual({ a: null }, {}) && !igual([], {}));
  });
  t('mescla: junta o que foi criado nos dois lados', () => {
    const base = exemplo(), l = exemplo(), r = exemplo();
    l.sessoes.push(sessao('s1'));
    r.sessoes.push(sessao('s2'));
    r.assuntos[1].status = 'concluido';
    const m = mesclarDados(base, l, r);
    eq(m.sessoes.map((s) => s.id).sort(), ['s1', 's2']);
    eq(m.assuntos[1].status, 'concluido');
  });
  t('mescla: campos diferentes do mesmo registro não se atropelam', () => {
    const base = exemplo(), l = exemplo(), r = exemplo();
    l.assuntos[0].status = 'concluido';
    r.assuntos[0].nome = 'Uso da crase';
    r.concursos[0].infos.banca = 'IAUPE';
    l.concursos[0].infos.vagas = 20;
    const m = mesclarDados(base, l, r);
    eq([m.assuntos[0].status, m.assuntos[0].nome], ['concluido', 'Uso da crase']);
    eq([m.concursos[0].infos.vagas, m.concursos[0].infos.banca], [20, 'IAUPE']);
  });
  t('mescla: exclusão vale e não deixa órfãos', () => {
    const base = exemplo(), l = exemplo(), r = exemplo();
    l.disciplinas.shift();
    l.assuntos.shift();
    r.assuntos.push({ id: 'a3', disciplinaId: 'd1', nome: 'Novo', status: 'nao_iniciado' });
    const m = mesclarDados(base, l, r);
    eq(m.disciplinas.map((x) => x.id), ['d2']);
    eq(m.assuntos.map((x) => x.id), ['a2']);
    eq(m.ciclos[0].blocos.map((b) => [b.id, b.posicao]), [['b2', 0]]);
  });
  t('mescla: sem base, nada é tratado como excluído', () => {
    eq(mesclarDados(null, emptyData(), exemplo()).assuntos.length, 2);
    eq(mesclarDados(null, exemplo(), emptyData()).assuntos.length, 2);
  });
  t('mescla: bloco estudado nos dois aparelhos soma até o limite', () => {
    const base = exemplo(), l = exemplo(), r = exemplo();
    base.ciclos[0].blocos[0].segundosFeitos = 300;
    l.ciclos[0].blocos[0].segundosFeitos = 900;
    r.ciclos[0].blocos[0].segundosFeitos = 1500;
    eq(mesclarDados(base, l, r).ciclos[0].blocos[0].segundosFeitos, 2100);
    r.ciclos[0].blocos[0].segundosFeitos = 2900;
    const b = mesclarDados(base, l, r).ciclos[0].blocos[0];
    eq([b.segundosFeitos, b.status], [3000, 'feito']);
  });
  t('mescla: ciclo fecha quando cada aparelho fez uma parte', () => {
    const base = exemplo(), l = exemplo(), r = exemplo();
    l.ciclos[0].blocos[0].status = 'feito';
    r.ciclos[0].blocos[1].status = 'feito';
    ok(mesclarDados(base, l, r).ciclos[0].concluidoEm);
  });
  t('mescla: temporizador finalizado não volta por causa do outro aparelho', () => {
    const base = exemplo();
    base.sessaoAtiva = { ...sessao('s1'), pausas: [], pausadoEm: null };
    const l = copia(base), r = copia(base);
    l.sessaoAtiva.pausadoEm = 5;
    r.sessaoAtiva = null;
    r.sessoes.push(sessao('s1'));
    eq(mesclarDados(base, l, r).sessaoAtiva, null, 'finalizado');
    r.sessoes = [];
    eq(mesclarDados(base, l, r).sessaoAtiva, null, 'descartado');
    r.sessaoAtiva = sessao('s2');
    eq(mesclarDados(base, l, r).sessaoAtiva.id, 's2', 'outro iniciado');
  });
  t('mescla: sem base, bloco igual nos dois lados não soma em dobro', () => {
    const l = exemplo(), r = exemplo();
    l.ciclos[0].blocos[0].segundosFeitos = 600;
    r.ciclos[0].blocos[0].segundosFeitos = 900;
    eq(mesclarDados(null, l, r).ciclos[0].blocos[0].segundosFeitos, 900);
  });
  t('mescla: status diferente nos dois aparelhos → vale o mais avançado, com a data dele', () => {
    const base = exemplo(), l = exemplo(), r = exemplo();
    Object.assign(l.assuntos[0], { status: 'andamento', concluidoEm: null });
    Object.assign(r.assuntos[0], { status: 'concluido', concluidoEm: 7 });
    for (const m of [mesclarDados(base, l, r), mesclarDados(base, r, l)]) {
      eq([m.assuntos[0].status, m.assuntos[0].concluidoEm], ['concluido', 7]);
    }
    base.assuntos[0].status = 'concluido';
    r.assuntos[0].status = 'concluido';
    eq(mesclarDados(base, l, r).assuntos[0].status, 'andamento', 'rebaixado só em um: vale a mudança');
  });
  t('mescla: não altera os dados recebidos', () => {
    const base = exemplo(), l = exemplo(), r = exemplo();
    l.disciplinas.shift();
    const antes = JSON.stringify([base, l, r]);
    mesclarDados(base, l, r);
    eq(JSON.stringify([base, l, r]), antes);
  });

  await ta('nuvem: aparelho novo recebe tudo e não apaga a nuvem', async () => {
    const { n, cel } = await doisAparelhos();
    eq(cel.dados.assuntos.length, 2);
    eq(n.linha.dados.assuntos.length, 2);
  });
  await ta('nuvem: entrar em um aparelho novo não encerra o temporizador ligado em outro', async () => {
    const n = nuvemFalsa();
    const pc = aparelho(n, { ...exemplo(), sessaoAtiva: sessao('s1') });
    await pc.sinc();
    const cel = aparelho(n);
    await cel.sinc();
    await pc.sinc();
    eq([cel.dados.sessaoAtiva?.id, pc.dados.sessaoAtiva?.id], ['s1', 's1']);
  });
  await ta('nuvem: sem mudança, não grava de novo', async () => {
    const { n, pc, cel } = await doisAparelhos();
    const g = n.gravacoes;
    await pc.sinc();
    await cel.sinc();
    eq(n.gravacoes, g);
  });
  await ta('nuvem: os dois mudam offline e nada se perde', async () => {
    const { n, pc, cel } = await doisAparelhos();
    pc.dados.sessoes.push(sessao('s1'));
    cel.dados.sessoes.push(sessao('s2'));
    pc.dados.ciclos[0].blocos[0].segundosFeitos = 600;
    cel.dados.ciclos[0].blocos[0].segundosFeitos = 900;
    await pc.sinc();
    await cel.sinc();
    await pc.sinc();
    eq(pc.dados.sessoes.length, 2);
    eq(pc.dados.ciclos[0].blocos[0].segundosFeitos, 1500);
    ok(igual(pc.dados, cel.dados) && igual(pc.dados, n.linha.dados), 'aparelhos diferentes');
  });
  await ta('nuvem: o outro grava no meio do envio → relê e mescla', async () => {
    const { n, pc, cel } = await doisAparelhos();
    cel.dados.sessoes.push(sessao('s2'));
    pc.dados.sessoes.push(sessao('s1'));
    n.antesDeGravar = () => cel.sinc();
    await pc.sinc();
    eq(n.linha.dados.sessoes.length, 2);
  });
  await ta('nuvem: falha de rede não conta o tempo em dobro', async () => {
    for (const falha of ['ida', 'volta']) {
      const { n, pc, cel } = await doisAparelhos();
      cel.dados.ciclos[0].blocos[0].segundosFeitos = 600;
      await cel.sinc();
      pc.dados.ciclos[0].blocos[0].segundosFeitos = 600;
      pc.dados.sessoes.push(sessao('s1'));
      n.falhar = falha;
      await pc.sinc().catch(() => {});
      n.falhar = null;
      pc.dados.ciclos[0].blocos[0].segundosFeitos += 60;
      await pc.sinc();
      eq(n.linha.dados.ciclos[0].blocos[0].segundosFeitos, 660, falha);
      eq(n.linha.dados.sessoes.length, 1, falha);
    }
  });
  await ta('nuvem: exclusão chega ao outro aparelho', async () => {
    const { pc, cel } = await doisAparelhos();
    pc.dados.assuntos.shift();
    await pc.sinc();
    await cel.sinc();
    eq(cel.dados.assuntos.map((a) => a.id), ['a2']);
  });
  await ta('nuvem: depois de parar (sair da conta), resposta atrasada é ignorada', async () => {
    const { n, pc, cel } = await doisAparelhos();
    pc.dados.sessoes.push(sessao('s1'));
    await pc.sinc();
    const espera = cel.sinc();
    cel.motor.parar();
    await espera;
    eq([cel.dados.sessoes.length, n.linha.dados.sessoes.length], [0, 1]);
  });

  await testesTela(t, ta, eq, ok);
}

/** A sincronização chega com janelas abertas, e a saída da conta. Guarda e devolve a sessão de quem roda os testes. */
async function testesTela(t, ta, eq, ok) {
  const antes = { user: store.user, data: store.data, ui: { ...ui }, ganchos: { ...ganchos } };
  const chaves = ['ze:session', 'ze:user-nuvem'].map((k) => [k, localStorage.getItem(k)]);
  const preparar = () => {
    store.user = { id: '__nuvem__', nome: 'Ana', email: 'a@exemplo.com', nuvem: true };
    store.data = { ...exemplo(), sessaoAtiva: { ...sessao('s1'), pausas: [], alvoSeg: 60, inicio: Date.now() } };
    Object.assign(ui, { iniciar: null, finalizar: false, trocarSenha: false, sessaoMinimizada: false });
  };
  t('tela: sessão encerrada em outro aparelho fecha "Finalizar", que não reabre na próxima', () => {
    preparar();
    ui.finalizar = true;
    substituirDados({ ...store.data, disciplinas: [...store.data.disciplinas] });
    eq(ui.finalizar, true, 'outra mudança não fecha');
    substituirDados({ ...store.data, sessaoAtiva: null });
    eq(ui.finalizar, false);
  });
  t('tela: salvar o que foi excluído em outro aparelho avisa, sem criar órfão', () => {
    preparar();
    const falha = (fn) => { try { fn(); } catch (e) { return e.message; } return ''; };
    ok(/excluíd/.test(falha(() => salvarDisciplina('c1', 'sumiu', { nome: 'X' }))), 'disciplina');
    ok(/excluíd/.test(falha(() => salvarAssunto('d1', 'sumiu', { nome: 'X' }))), 'assunto');
    ok(/excluíd/.test(falha(() => salvarAssunto('sumiu', null, { nome: 'X' }))), 'assunto novo');
    eq(store.data.assuntos.length, 2);
  });
  t('conta: ao sair, as janelas abertas não passam para a próxima conta', () => {
    preparar();
    Object.assign(ui, { iniciar: {}, finalizar: true, trocarSenha: true, sessaoMinimizada: true });
    encerrarLocal();
    eq([ui.iniciar, ui.finalizar, ui.trocarSenha, ui.sessaoMinimizada], [null, false, false, false]);
  });
  await ta('conta: tocar em Sair duas vezes sai uma vez só', async () => {
    preparar();
    let vezes = 0;
    ganchos.saindo = async () => { vezes++; await new Promise((r) => setTimeout(r, 20)); return vezes === 1; };
    eq([await Promise.all([logout(), logout()]), vezes], [[true, true], 1]);
  });
  localStorage.removeItem('ze:data:__nuvem__');
  for (const [k, v] of chaves) if (v !== null) localStorage.setItem(k, v);
  Object.assign(ganchos, antes.ganchos);
  Object.assign(ui, antes.ui);
  store.user = antes.user;
  store.data = antes.data;
  await ta('nuvem: registro sem id na nuvem não apaga a lista inteira', async () => {
    for (const novo of [true, false]) {
      const { n, pc, cel } = await doisAparelhos();
      const sujos = n.linha.dados;
      sujos.assuntos.push({ nome: 'sem id' });
      sujos.sessoes.push(sessao('s9'));
      await n.gravar(sujos, n.linha.versao, 'x');
      const ap = novo ? aparelho(n) : cel;
      await ap.sinc();
      eq(n.linha.dados.assuntos.map((a) => a.id), ['a1', 'a2'], novo ? 'aparelho novo' : 'aparelho em uso');
      eq(ap.dados.sessoes.length, 1);
      await pc.sinc();
      const g = n.gravacoes;
      await ap.sinc();
      eq(n.gravacoes, g, 'ficou regravando');
    }
  });
}
