// Testes de tela da sincronia entre concursos (vinculosModal.js): aviso com Desfazer, janela "Assuntos em comum" e avisos do edital.

import { html, render } from '../vendor/preact-htm.js';
import { store, emptyData } from '../js/store.js';
import * as A from '../js/actions.js';
import * as S from '../js/selectors.js';
import { Toaster, toast } from '../js/ui.js';
import { EditalPage } from '../js/pages/edital.js';
import { VinculosModal, textoSincronia } from '../js/vinculosModal.js';
import { CruzamentoModal } from '../js/cruzamentoModal.js';

const espera = (ms = 40) => new Promise((r) => setTimeout(r, ms));

function criar(nome, disciplina, assuntos) {
  const c = A.criarConcurso({ nome });
  A.salvarDisciplina(c.id, null, { nome: disciplina });
  const d = S.disciplinasDe(c.id)[0];
  A.salvarAssunto(d.id, null, {}, assuntos);
  return { id: c.id, ids: Object.fromEntries(S.assuntosDe(d.id).map((a) => [a.nome, a.id])) };
}

export async function testesVinculos(t, ta, eq, ok, palco) {
  const guardado = { data: store.data, prefs: store.prefs };
  const st = (id) => S.getAssunto(id).status;
  const $ = (sel) => palco.querySelector(sel);
  const com = (texto) => [...palco.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
  let pmpe;
  let gcm;
  const DG = 'Direitos e garantias fundamentais';
  const caso = (nome, fn) => ta(`vínculos: ${nome}`, async () => {
    store.data = emptyData();
    store.prefs = { ...guardado.prefs, vinculosVisto: {}, cruzamentoVisto: {} };
    pmpe = criar('PMPE', 'Direito Constitucional', [DG, 'Segurança pública']);
    gcm = criar('GCM Recife', 'Direito Constitucional', ['Garantias fundamentais', 'Segurança pública']);
    render(null, palco);
    await fn();
  });
  const mostrar = async (vnode) => {
    render(vnode, palco);
    await espera();
  };
  const edital = async (c) => {
    await mostrar(html`<div><${EditalPage} concurso=${S.getConcurso(c.id)} /><${Toaster} /></div>`);
    com('Expandir tudo').click(); // o edital entra recolhido
    await espera();
  };

  await caso('o texto resume um ou vários concursos e assuntos', () => {
    const f = (assuntoId, concursoNome) => ({ assuntoId, concursoId: concursoNome, concursoNome });
    eq(textoSincronia([f('1', 'GCM')]), 'Concluído também em GCM');
    eq(textoSincronia([f('1', 'GCM'), f('2', 'TJPE')]), 'Concluído também em GCM e TJPE');
    eq(textoSincronia([f('1', 'GCM'), f('2', 'TJPE'), f('3', 'PF')]), 'Concluído também em GCM e mais 2 concursos');
    eq(textoSincronia([f('1', 'GCM'), f('2', 'GCM')]), '2 assuntos concluídos também em GCM');
    eq(textoSincronia([f('1', 'GCM'), f('2', 'GCM'), f('3', 'PF')]), 'Assuntos concluídos também em GCM e PF');
  });

  await caso('concluir no edital avisa, e Desfazer volta só o outro', async () => {
    await edital(pmpe);
    palco.querySelectorAll('.assunto-check')[1].click();
    await espera();
    ok($('.toast').textContent.includes('concluído também em GCM Recife'), $('.toast').textContent);
    eq(st(gcm.ids['Segurança pública']), 'concluido');
    $('.toast button').click();
    await espera();
    eq([st(pmpe.ids['Segurança pública']), st(gcm.ids['Segurança pública'])], ['concluido', 'nao_iniciado']);
    eq($('.toast button'), null, 'o botão some');
  });

  await caso('Ctrl+Z aciona o aviso, menos dentro de um campo de texto', async () => {
    let n = 0;
    await mostrar(html`<div><input /><${Toaster} /></div>`);
    const tecla = (el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    toast('Feito.', 'ok', { rotulo: 'Desfazer', fazer: () => n++ });
    await espera();
    tecla($('input'));
    eq(n, 0, 'no campo');
    tecla(document.body);
    tecla(document.body);
    await espera();
    eq([n, $('.toast')], [1, null]);
    toast('Simples.');
    await espera();
    eq([$('.toast').textContent, $('.toast button')], ['Simples.', null], 'aviso sem ação continua igual');
  });

  await caso('confirmar o parecido liga os dois e o atrasado alcança', async () => {
    A.definirStatus(pmpe.ids[DG], 'concluido');
    let fechou = 0;
    await mostrar(html`<${VinculosModal} concursoId=${gcm.id} onClose=${() => fechou++} />`);
    const caixa = $('[data-secao="parecidos"] input');
    eq(caixa.checked, false, 'nome diferente vem desmarcado');
    caixa.click();
    await espera();
    com('Salvar').click();
    eq([fechou, st(gcm.ids['Garantias fundamentais'])], [1, 'concluido']);
    A.definirStatus(pmpe.ids['Segurança pública'], 'concluido');
    eq(st(gcm.ids['Segurança pública']), 'concluido');
  });

  await caso('deixar desmarcado e salvar não pergunta de novo, e dá para mudar depois', async () => {
    await edital(gcm);
    ok($('.aviso-edital')?.textContent.includes('1 assunto parece'), 'aviso de pendente');
    com('Conferir').click();
    await espera();
    com('Salvar').click();
    await espera();
    eq([$('.aviso-edital'), store.data.vinculos.map((v) => v.ligado)], [null, [false]]);
    A.definirStatus(pmpe.ids[DG], 'concluido');
    eq(st(gcm.ids['Garantias fundamentais']), 'nao_iniciado');
    await mostrar(html`<${VinculosModal} key="de-novo" concursoId=${gcm.id} onClose=${() => {}} />`);
    eq([$('[data-secao="parecidos"]'), com('Salvar').disabled], [null, true], 'nada a responder');
    $('[data-secao="decididos"] input').click();
    await espera();
    com('Salvar').click();
    eq([store.data.vinculos.map((v) => v.ligado), st(gcm.ids['Garantias fundamentais'])], [[true], 'concluido']);
  });

  await caso('mesmo assunto em disciplina parecida vem marcado; desligar um igual vale', async () => {
    const pf = criar('PF', 'Direito Constitucional e Administrativo', ['Segurança pública']);
    await mostrar(html`<${VinculosModal} concursoId=${pf.id} onClose=${() => {}} />`);
    eq([...palco.querySelectorAll('[data-secao="parecidos"] input')].map((x) => x.checked), [true, true]);
    await mostrar(html`<${VinculosModal} key="pmpe" concursoId=${pmpe.id} onClose=${() => {}} />`);
    $('[data-secao="iguais"] input').click();
    await espera();
    com('Salvar').click();
    A.definirStatus(pmpe.ids['Segurança pública'], 'concluido');
    eq(st(gcm.ids['Segurança pública']), 'nao_iniciado');
  });

  await caso('adicionar um assunto já concluído em outro concurso avisa e dá para desfazer', async () => {
    A.definirStatus(pmpe.ids[DG], 'concluido');
    await edital(gcm);
    com('Adicionar assunto').click();
    await espera();
    const campo = $('.grade-form input');
    campo.value = DG;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    await espera();
    com('Salvar').click();
    await espera();
    const novo = () => S.assuntosDe(S.disciplinasDe(gcm.id)[0].id).find((a) => a.nome === DG);
    eq(novo().status, 'concluido');
    ok($('.toast').textContent.includes('1 assunto já concluído em PMPE veio marcado'), $('.toast').textContent);
    $('.toast button').click();
    await espera();
    eq([novo().status, st(pmpe.ids[DG])], ['nao_iniciado', 'concluido']);
  });

  await caso('um aviso por vez: progresso a importar vem primeiro', async () => {
    store.data.assuntos.find((a) => a.id === pmpe.ids['Segurança pública']).status = 'andamento';
    await edital(gcm);
    eq(palco.querySelectorAll('.aviso-edital').length, 1);
    ok($('.aviso-edital').textContent.includes('já estudou'), 'progresso');
    com('Agora não').click();
    await edital(gcm);
    eq(palco.querySelectorAll('.aviso-edital').length, 1);
    ok($('.aviso-edital').textContent.includes('parece'), 'parecidos');
    com('Agora não').click();
    await edital(gcm);
    eq($('.aviso-edital'), null);
  });

  await caso('"Agora não" antigo não esconde progresso novo', async () => {
    store.prefs.cruzamentoVisto = { [gcm.id]: 4 };
    await edital(gcm);
    eq(store.prefs.cruzamentoVisto[gcm.id], 0);
    store.data.assuntos.find((a) => a.id === pmpe.ids['Segurança pública']).status = 'andamento';
    await edital(gcm);
    ok($('.aviso-edital').textContent.includes('já estudou'), 'avisa de novo');
  });

  await caso('ligar dois de uma vez chega ao que também estava atrasado', async () => {
    A.definirStatus(pmpe.ids[DG], 'concluido');
    const q = criar('PRF', 'Direito Constitucional', [DG]);
    const atrasado = store.data.assuntos.find((a) => a.id === q.ids[DG]);
    atrasado.status = 'nao_iniciado';
    delete atrasado.progressoDe;
    await mostrar(html`<${VinculosModal} concursoId=${gcm.id} onClose=${() => {}} />`);
    for (const x of palco.querySelectorAll('[data-secao="parecidos"] input')) x.click();
    await espera();
    com('Salvar').click();
    eq([st(gcm.ids['Garantias fundamentais']), st(q.ids[DG])], ['concluido', 'concluido']);
  });

  await caso('importar um parecido marcado também liga os dois', async () => {
    A.definirStatus(pmpe.ids[DG], 'andamento');
    await mostrar(html`<${CruzamentoModal} concursoId=${gcm.id} onClose=${() => {}} />`);
    $('input[type="checkbox"]').click();
    await espera();
    com('Importar 1').click();
    eq([st(gcm.ids['Garantias fundamentais']), store.data.vinculos.map((v) => v.ligado)], ['andamento', [true]]);
    A.definirStatus(gcm.ids['Garantias fundamentais'], 'concluido');
    eq(st(pmpe.ids[DG]), 'concluido', 'vale nos dois sentidos');
    await edital(pmpe);
    ok(palco.textContent.includes('Concluído junto com GCM Recife'), 'origem');
  });

  render(null, palco);
  store.data = guardado.data;
  store.prefs = guardado.prefs;
  localStorage.setItem('ze:prefs', JSON.stringify(guardado.prefs));
}
