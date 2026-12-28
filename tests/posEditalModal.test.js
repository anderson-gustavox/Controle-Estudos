// Testes de tela do pré/pós-edital: a pergunta ao criar, o selo e a janela "Atualizar edital" (posEditalModal.js).

import { html, render } from '../vendor/preact-htm.js';
import { store, ui, emptyData } from '../js/store.js';
import * as A from '../js/actions.js';
import * as S from '../js/selectors.js';
import { ConcursoForm } from '../js/pages/concursos.js';
import { EditalPage } from '../js/pages/edital.js';
import { CicloPage } from '../js/pages/ciclo.js';
import { ImportModal } from '../js/importModal.js';
import { PosEditalModal } from '../js/posEditalModal.js';
import { gerarCiclo } from '../js/cycle.js';

const espera = (ms = 60) => new Promise((r) => setTimeout(r, ms));

export async function testesPosEditalTela(t, ta, eq, ok, palco) {
  const guardado = store.data;
  const rota = location.hash;
  const $ = (sel) => palco.querySelector(sel);
  const com = (texto) => [...palco.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
  const clicar = async (el) => {
    el.click();
    await espera();
  };
  const mostrar = async (vnode) => {
    render(null, palco);
    render(vnode, palco);
    await espera();
  };
  /** linhas: 'Disciplina;Assunto[;incidência]' */
  const enviar = async (linhas) => {
    const dt = new DataTransfer();
    const arquivo = new File([['disciplina;assunto;incidencia', ...linhas].join('\n')], 'edital.csv');
    dt.items.add(arquivo);
    const input = $('.modal input[type="file"]');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    // Espera a prévia (ou o erro) em vez de um tempo fixo: ler o arquivo demora mais em máquina ocupada.
    for (let i = 0; i < 100 && $('.modal .dropzone') && !$('.modal .erro-msg'); i++) {
      await arquivo.arrayBuffer();
      await espera(20);
    }
    await espera();
  };
  const criar = (situacao, edital) => {
    const c = A.criarConcurso({ nome: 'PMPE', situacao });
    for (const [nome, assuntos] of Object.entries(edital)) {
      A.salvarDisciplina(c.id, null, { nome });
      A.salvarAssunto(S.disciplinasDe(c.id).at(-1).id, null, {}, assuntos);
    }
    return c.id;
  };
  const achar = (cid, nome) => S.disciplinasDe(cid).flatMap((d) => S.assuntosDe(d.id)).find((a) => a.nome === nome);
  const secao = (nome) => $(`[data-secao="${nome}"]`);
  const caixa = (nome, texto) => [...secao(nome).querySelectorAll('label')].find((l) => l.textContent.includes(texto)).querySelector('input');
  const caso = (nome, fn) => ta(`pós-edital (tela): ${nome}`, async () => {
    store.data = emptyData();
    await fn();
  });

  await caso('criar exige dizer se o edital saiu; editar um concurso antigo não', async () => {
    let salvo = null;
    await mostrar(html`<${ConcursoForm} onClose=${() => {}} onSaved=${(c) => (salvo = c)} />`);
    const nome = $('.modal input');
    nome.value = 'PMPE';
    nome.dispatchEvent(new Event('input', { bubbles: true }));
    await espera();
    eq(palco.querySelectorAll('input[type="radio"]:checked').length, 0, 'nada vem marcado');
    await clicar(com('Salvar'));
    eq([salvo, !!$('.pergunta-situacao .erro-msg')], [null, true]);
    await clicar($('input[value="pre"]'));
    eq($('.erro-msg'), null, 'o erro some ao responder');
    await clicar(com('Salvar'));
    eq(salvo.situacao, 'pre');
    const antigo = A.criarConcurso({ nome: 'Antigo' });
    salvo = null;
    await mostrar(html`<${ConcursoForm} concurso=${antigo} onClose=${() => {}} onSaved=${(c) => (salvo = c)} />`);
    await clicar(com('Salvar'));
    eq(salvo?.id, antigo.id);
  });

  await caso('criar por planilha também pergunta; importar em um que já existe, não', async () => {
    let cid = null;
    await mostrar(html`<${ImportModal} concursoId=${null} onClose=${() => {}} onDone=${(id) => (cid = id)} />`);
    await enviar(['Português;Crase']);
    await clicar(com('Confirmar'));
    eq([cid, store.data.concursos.length, !!$('.erro-msg')], [null, 0, true]);
    await clicar($('input[value="pos"]'));
    await clicar(com('Confirmar'));
    eq(S.getConcurso(cid).situacao, 'pos');
    await mostrar(html`<${ImportModal} concursoId=${cid} onClose=${() => {}} />`);
    await enviar(['Português;Pontuação']);
    eq($('.pergunta-situacao'), null);
  });

  await caso('planilha com erro mostra a linha e não deixa continuar', async () => {
    const cid = criar('pre', { Português: ['Crase'] });
    const antes = JSON.stringify(store.data);
    await mostrar(html`<${PosEditalModal} concursoId=${cid} onClose=${() => {}} />`);
    await enviar(['Português;Crase;Altíssima']);
    ok($('.alerta-perigo').textContent.includes('linha 2'), $('.alerta-perigo').textContent);
    eq([com('Atualizar edital'), JSON.stringify(store.data) === antes], [undefined, true]);
  });

  await caso('atualiza: mantém, renomeia, inclui e só remove o que não foi estudado', async () => {
    const cid = criar('pre', { Direito: ['Atos', 'Garantias fundamentais', 'Licitações', 'Contratos'], Informática: ['Windows'] });
    const ids = Object.fromEntries(['Atos', 'Garantias fundamentais', 'Licitações', 'Windows'].map((n) => [n, achar(cid, n).id]));
    A.definirStatus(ids.Atos, 'concluido');
    A.definirStatus(ids['Garantias fundamentais'], 'concluido');
    A.definirStatus(ids['Licitações'], 'andamento');
    let fechou = 0;
    await mostrar(html`<${PosEditalModal} concursoId=${cid} onClose=${() => fechou++} />`);
    await enviar(['Direito;Atos', 'Direito;Direitos e garantias fundamentais', 'Direito;Improbidade']);
    eq([caixa('fora', 'Licitações').checked, caixa('fora', 'Contratos').checked, caixa('fora', 'Windows').checked], [false, true, true]);
    ok(secao('disciplinas-fora').textContent.includes('Será removida'), 'Informática sai');
    // Recusado, o renomeado aparece em "Saíram", sem marca, porque já foi estudado.
    if (caixa('renomeados', 'Garantias').checked) await clicar(caixa('renomeados', 'Garantias'));
    eq(caixa('fora', 'Garantias').checked, false);
    await clicar(caixa('renomeados', 'Garantias'));
    ok(!secao('fora').textContent.includes('Garantias'), 'confirmado sai da lista');
    await clicar(com('Atualizar edital'));
    eq(fechou, 1);
    eq([achar(cid, 'Direitos e garantias fundamentais').id, S.getAssunto(ids['Garantias fundamentais']).status], [ids['Garantias fundamentais'], 'concluido']);
    eq([S.getAssunto(ids.Atos).status, S.getAssunto(ids['Licitações']).foraDoEdital, achar(cid, 'Contratos'), achar(cid, 'Improbidade').status], ['concluido', true, undefined, 'nao_iniciado']);
    eq([S.disciplinasDe(cid).map((d) => d.nome), S.getConcurso(cid).situacao], [['Direito'], 'pos']);
    await mostrar(html`<${EditalPage} concurso=${S.getConcurso(cid)} />`);
    await clicar(com('Expandir tudo'));
    ok(palco.textContent.includes('Fora do edital novo') && $('.situacao-concurso').textContent.includes('Pós-edital'), 'selos');
  });

  await caso('"Não é a mesma" separa a disciplina, e dá para desfazer', async () => {
    const cid = criar('pre', { 'Direito Penal': ['Crime'] });
    await mostrar(html`<${PosEditalModal} concursoId=${cid} onClose=${() => {}} />`);
    await enviar(['Noções de Direito Penal;Crime']);
    eq(secao('fora'), null);
    await clicar(com('Não é a mesma'));
    ok(caixa('fora', 'Crime').checked && secao('disciplinas-fora').textContent.includes('Direito Penal'), 'virou outra');
    await clicar(com('Desfazer'));
    eq(secao('fora'), null);
  });

  await caso('ciclo aberto e matérias novas: oferece rever, e o Ciclo abre a configuração', async () => {
    const cid = criar('pre', { Português: ['Crase'] });
    const p = S.disciplinasDe(cid)[0].id;
    A.salvarCiclo(gerarCiclo({ concursoId: cid, numero: 1, horasDia: 1, diasSemana: 2, horasTotal: 2, duracaoBlocoMin: 60, pesos: { [p]: 1 }, ordem: [p] }));
    let fechou = 0;
    await mostrar(html`<${PosEditalModal} concursoId=${cid} onClose=${() => fechou++} />`);
    await enviar(['Português;Crase', 'Direito;Atos']);
    await clicar(com('Atualizar edital'));
    eq(fechou, 0, 'espera a resposta');
    await clicar(com('Rever o ciclo'));
    eq([fechou > 0, ui.reverCiclo, location.hash], [true, cid, `#/c/${cid}/ciclo`]);
    await mostrar(html`<${CicloPage} concurso=${S.getConcurso(cid)} />`);
    ok($('.wizard')?.textContent.includes('Reconfigurar ciclo 1'), 'assistente aberto');
    eq(ui.reverCiclo, null, 'só uma vez');
  });

  await caso('marcado para sair e estudado depois, em outra aba: a caixa desmarca e o assunto fica', async () => {
    const cid = criar('pre', { Português: ['Crase', 'Pontuação', 'Sintaxe'] });
    const id = achar(cid, 'Pontuação').id;
    const tela = () => render(html`<${PosEditalModal} concursoId=${cid} onClose=${() => {}} />`, palco);
    await mostrar(html`<${PosEditalModal} concursoId=${cid} onClose=${() => {}} />`);
    await enviar(['Português;Crase']);
    await clicar(caixa('fora', 'Pontuação'));
    await clicar(caixa('fora', 'Pontuação'));
    eq(caixa('fora', 'Pontuação').checked, true);
    A.definirStatus(id, 'concluido');
    tela();
    await espera();
    eq(caixa('fora', 'Pontuação').checked, false);
    await clicar(com('Atualizar edital'));
    eq([S.getAssunto(id)?.status, achar(cid, 'Sintaxe')], ['concluido', undefined]);
  });

  await caso('rever o ciclo que ficou vazio: monta um só e fecha o assistente', async () => {
    const cid = criar('pre', { Informática: ['Windows'] });
    const i = S.disciplinasDe(cid)[0].id;
    A.salvarCiclo(gerarCiclo({ concursoId: cid, numero: 1, horasDia: 1, diasSemana: 2, horasTotal: 2, duracaoBlocoMin: 60, pesos: { [i]: 1 }, ordem: [i] }));
    await mostrar(html`<${PosEditalModal} concursoId=${cid} onClose=${() => {}} />`);
    await enviar(['Direito;Atos administrativos']);
    await clicar(com('Atualizar edital'));
    await clicar(com('Rever o ciclo'));
    await mostrar(html`<${CicloPage} concurso=${S.getConcurso(cid)} />`);
    for (let k = 0; k < 4 && com('Próximo'); k++) await clicar(com('Próximo'));
    await clicar(com('Gerar ciclo'));
    render(html`<${CicloPage} concurso=${S.getConcurso(cid)} />`, palco);
    await espera();
    eq([store.data.ciclos.length, store.data.ciclos[0]?.numero, !!$('.wizard')], [1, 1, false]);
  });

  await caso('com estudo em andamento, avisa e não atualiza', async () => {
    const cid = criar('pre', { Português: ['Crase'] });
    A.iniciarSessao({ concursoId: cid, disciplinaId: S.disciplinasDe(cid)[0].id, duracaoMin: 30 });
    await mostrar(html`<${PosEditalModal} concursoId=${cid} onClose=${() => {}} />`);
    await enviar(['Português;Crase']);
    ok(com('Atualizar edital').disabled && $('.alerta-perigo'), 'bloqueado');
  });

  render(null, palco);
  history.replaceState(null, '', rota || location.pathname + location.search);
  store.data = guardado;
}
