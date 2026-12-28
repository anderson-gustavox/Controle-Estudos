// Tour guiado de primeiro uso (só no computador): um holofote destaca o elemento real da tela e um balão explica.
//
// Como funciona: o tour é uma lista de cenas (CENAS). Cada cena sabe deixar o app no ponto certo (preparar), o que
// destacar (alvo), quando a pessoa já fez a ação (quando) e como fazer por ela (fazer). O tour vive fora do #app, em
// <div id="tour">, e nunca bloqueia nada quando não há balão na tela: qualquer falha dele libera o app.
//
// Dados: o tour só cria um concurso se a pessoa escolher o edital de exemplo, e só apaga esse, pelo id guardado.

import { html, render, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { store, ui, setUi, setPrefs, subscribe, update } from './store.js';
import { nuvem } from './nuvem.js';
import { excluirConcurso, descartarSessao, retomarSessao } from './actions.js';
import { getConcurso, disciplinasDe, assuntosDe, cicloAtual, ultimoCiclo } from './selectors.js';
import { workbookExemplo } from './importer.js';
import { MARCA_EXEMPLO } from './cruzamento.js';
import { Icon, navigate, parseRoute, toast } from './ui.js';
import { addDaysISO, clamp, isoToDate, todayISO, uid, PALETA } from './utils.js';

/** Medido: 870 palavras a 200 por minuto + 32 ações de 2,5 s. Refaça a conta se mudar os textos. */
export const MINUTOS = 6;
const LARGURA_MINIMA = 1024;
const DURACAO = 460; // ms do deslize do holofote e do balão
const ONDE_REFAZER = 'Para ver o tour de novo: menu da conta → Fazer o tour.';

/* ------------------------------ Onde estamos ------------------------------ */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const ehDesktop = () => window.matchMedia(`(min-width: ${LARGURA_MINIMA}px) and (pointer: fine)`).matches;
const semAnimacao = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function esperarPor(fn, ms = 2500) {
  for (const fim = Date.now() + ms; ;) {
    const r = fn();
    if (r || Date.now() > fim) return r;
    await espera(40);
  }
}

const abaAtual = () => {
  const r = parseRoute();
  return r[0] === 'c' ? r[2] || 'inicio' : null;
};
const modalDoTopo = () => $$('#app .modal').pop() ?? null;
const visivel = (el) => !!el?.isConnected && el.getClientRects().length > 0;

/** Fecha as janelas para trocar de passo. A pergunta "Fechar sem salvar?" fica para quando é a pessoa que fecha. */
function fecharModais() {
  const perguntar = window.confirm;
  window.confirm = () => true;
  try {
    $$('#app .modal').reverse().forEach((m) => m.querySelector('.modal-topo [aria-label="Fechar"]')?.click());
  } finally {
    window.confirm = perguntar;
  }
}
function fecharMenu() {
  if ($('.topo .menu-lista')) $('.avatar')?.click();
}

/** Vai para uma tela do app sem nada na frente. */
async function abrirTela(rota) {
  fecharModais();
  fecharMenu();
  if (store.data.sessaoAtiva && !ui.sessaoMinimizada) setUi({ sessaoMinimizada: true });
  if (location.hash.replace(/^#/, '') !== rota) navigate(rota);
  await espera(70);
}

/* ---------------------------- Estado guardado ---------------------------- */
// Por conta e por navegador: { visto } ou, com o tour aberto, { visto, ativo: true, cena, ...contexto }.

const chave = (userId) => `ze:tour:${userId}`;
const CHAVE_ABA = 'ze:tour-aba'; // sessionStorage: a mesma aba retoma sozinha ao recarregar

export function lerEstado(userId) {
  try {
    const e = JSON.parse(localStorage.getItem(chave(userId)));
    return e && typeof e === 'object' ? e : {};
  } catch {
    return {};
  }
}
function gravarEstado(userId, estado) {
  try {
    localStorage.setItem(chave(userId), JSON.stringify(estado));
  } catch {}
}

/** Regra do convite, separada para poder ser testada. */
export const deveConvidar = ({ desktop, usuario, nuvemCarregada, concursos, estado }) =>
  !!desktop && !!usuario && (!usuario.nuvem || !!nuvemCarregada) && concursos === 0 && !estado.visto && !estado.ativo;

/* --------------------------- Edital de exemplo --------------------------- */

/** A planilha de exemplo do app, com nome de exemplo, datas a partir de hoje e uma marca única para reconhecer o concurso criado. */
export function planilhaExemplo(marca) {
  const X = window.XLSX;
  const wb = workbookExemplo();
  const hoje = todayISO();
  const trocas = {
    nome_concurso: 'Exemplo do tour (PMPE Soldado)',
    data_publicacao_edital: addDaysISO(hoje, -20), data_inscricao_fim: addDaysISO(hoje, 10), data_prova: addDaysISO(hoje, 90),
    link_edital: '', observacoes: marca,
  };
  const linhas = X.utils.sheet_to_json(wb.Sheets.Concurso, { header: 1, defval: '' });
  wb.Sheets.Concurso = X.utils.aoa_to_sheet(linhas.map(([k, v]) => [k, k in trocas ? trocas[k] : v]));
  return new File([X.write(wb, { type: 'array', bookType: 'xlsx' })], 'edital-de-exemplo.xlsx');
}
export const novaMarca = () => `${MARCA_EXEMPLO} Pode apagar. (${uid()})`;
export const acharExemplo = (marca) => (marca && store.data.concursos.find((c) => c.infos?.observacoes === marca)?.id) || null;

/** Alguns dias de estudo fictícios, para as estatísticas do exemplo não aparecerem vazias. Só mexe no concurso recebido. */
export function semearExemplo(cid) {
  const conc = getConcurso(cid);
  if (!conc) return;
  const hoje = todayISO();
  const discs = disciplinasDe(cid);
  update((d) => {
    [13, 12, 11, 9, 8, 6, 5, 4, 2, 1].forEach((atras, i) => {
      const disc = discs[i % discs.length];
      const assunto = assuntosDe(disc.id)[i < discs.length ? 0 : 1];
      if (!assunto) return;
      const dia = addDaysISO(hoje, -atras);
      const inicio = isoToDate(dia).setHours(19, 0, 0, 0);
      const seg = (45 + ((i * 25) % 70)) * 60;
      d.sessoes.push({
        id: uid(), concursoId: cid, cicloId: null, cicloBlocoId: null, disciplinaId: disc.id, assuntoIds: [assunto.id],
        inicio, fim: inicio + seg * 1000, segundosLiquidos: seg, pausas: [],
      });
      d.questoes.push({
        id: uid(), concursoId: cid, disciplinaId: disc.id, assuntoId: assunto.id, data: dia, feitas: 20, acertos: 9 + ((i * 3) % 5) + Math.floor(i / 2), fonte: 'Exemplo',
      });
      if (i < 6 && assunto.status === 'nao_iniciado') Object.assign(d.assuntos.find((a) => a.id === assunto.id), { status: 'concluido', concluidoEm: inicio });
    });
    Object.assign(d.concursos.find((c) => c.id === cid), { dataInicio: addDaysISO(hoje, -14) });
  });
}

/** Encerra a sessão aberta pelo tour (e só ela): um teste de segundos não pode virar hora de estudo. */
export function descartarTeste(ctx) {
  if (!ctx.sessaoId || store.data.sessaoAtiva?.id !== ctx.sessaoId) return;
  descartarSessao({ comQuestoes: true });
  setUi({ finalizar: false, sessaoMinimizada: false });
}

/** Apaga o concurso de exemplo criado neste tour. Sem id guardado, não apaga nada. */
export function apagarExemplo(ctx) {
  if (!ctx.exemploId || !getConcurso(ctx.exemploId)) return false;
  excluirConcurso(ctx.exemploId);
  return true;
}

/* -------------------------------- Roteiro -------------------------------- */

const ehExemplo = (c) => !!c.exemploId && c.cid === c.exemploId;
const temCurso = (c) => !!c.cid;
const temAssuntos = (c) => temCurso(c) && disciplinasDe(c.cid).some((d) => assuntosDe(d.id).length > 0);
const temCiclo = (c) => !!c.cid && !!ultimoCiclo(c.cid);
const sessaoDoTour = (c) => !!c.sessaoId && store.data.sessaoAtiva?.id === c.sessaoId;
/** Há um temporizador que não é do tour: o relógio não é tocado. */
const outraSessao = (c) => !!store.data.sessaoAtiva && !sessaoDoTour(c);

const abaDoTopo = (aba) => $(`.topo .abas a[href$="/${aba}"]`);
const botaoWizard = () => $('.wizard .wizard-rodape .btn-primario');
const primeiraDisc = () => $('.lista-disc .disc');
const perguntaSituacao = () => $('#app .previa [data-tour="situacao"]');
/** Responde "O edital já saiu?" se a pessoa não respondeu. */
const responderSituacao = () => !perguntaSituacao()?.querySelector('input:checked') && perguntaSituacao()?.querySelector('input[value="pre"]')?.click();
const botaoConfirmar = () => $('[data-tour="confirmar-importacao"]');

async function abrirImportacao() {
  if (!$('#app .dropzone') && !$('#app .previa')) {
    await abrirTela('/concursos');
    (await esperarPor(() => $('[data-tour="importar"]')))?.click();
  }
}
async function abrirEdital(c) {
  await abrirTela(`/c/${c.cid}/edital`);
  if (await esperarPor(primeiraDisc)) primeiraDisc().querySelector('.disc-toggle[aria-expanded="false"]')?.click();
}
async function abrirWizard(c, passo) {
  if (abaAtual() !== 'ciclo') await abrirTela(`/c/${c.cid}/ciclo`);
  (await esperarPor(() => $(`.wizard-passo[aria-label="Passo ${passo}"]`)))?.click();
  await espera(40);
}

/*
 * passo: número mostrado · disponivel: a cena faz sentido agora? · preparar: põe o app no ponto · alvo: elemento(s) em destaque
 * quando: a pessoa fez a ação, avança sozinho · fazer: o que "Continuar" faz por ela · senao: para onde voltar se o alvo sumir
 * passivo: só explica, cliques no destaque não valem · texto/titulo/dica: textos (ou função do contexto)
 * redondo: holofote em círculo · formato: 'largo' (balão mais baixo, para destaques grandes) ou 'estreito' (cabe ao lado de uma janela)
 */
export const CENAS = [
  {
    id: 'concursos', passo: 1,
    preparar: () => abrirTela('/concursos'),
    alvo: () => $('[data-tour="importar"]'),
    quando: () => !!$('#app .dropzone'),
    fazer: () => $('[data-tour="importar"]')?.click(),
    titulo: 'Tudo começa pelo concurso',
    texto: 'Cada concurso guarda seu edital, sua rotina e seus números, separados dos outros. O jeito mais rápido de criar um é com uma planilha.',
    dica: 'Clique no botão destacado.',
  },
  {
    id: 'planilha', passo: 2, senao: 'concursos',
    async preparar() {
      await abrirImportacao();
      if ($('#app .previa')) $('#app .modal-rodape .btn')?.click();
    },
    alvo: () => $('[data-tour="modelos"]'),
    titulo: 'A planilha é a lista do que cai',
    texto: 'Baixe o modelo vazio, abra no Excel ou no Google Planilhas e preencha com as matérias e os assuntos do edital. Se preferir, “Preencher com IA” traz um pedido pronto para uma IA fazer isso com o PDF.',
  },
  {
    id: 'enviar', passo: 3, formato: 'largo', senao: 'concursos',
    disponivel: (c) => !temCurso(c),
    async preparar(c) {
      await abrirImportacao();
      if ($('#app .previa')) $('#app .modal-rodape .btn')?.click();
      c.idsAntes = store.data.concursos.map((x) => x.id);
    },
    alvo: () => ($('#app .modal-corpo .erro-msg') ? [$('#app .dropzone'), $('#app .modal-corpo .erro-msg')] : $('#app .dropzone')),
    quando: () => !!$('#app .previa'),
    titulo: 'Agora é só enviar',
    texto: 'Se a sua planilha já está pronta, use ela. Se não está, siga com um edital de exemplo: no fim, você escolhe se apaga ou se guarda.',
    escolhas: true,
  },
  {
    id: 'previa', passo: 4, senao: 'enviar',
    disponivel: (c) => !temCurso(c) && !!$('#app .previa'),
    preparar() {},
    alvo: () => $('#app .previa-resumo'),
    passivo: true,
    titulo: () => (botaoConfirmar()?.disabled ? 'Não achei assuntos aqui' : 'Confira antes de salvar'),
    texto: () => (botaoConfirmar()?.disabled
      ? 'Esta planilha não tem nenhum assunto que o app consiga ler. Compare com o modelo e tente de novo, ou siga com o exemplo.'
      : 'O app mostra quantas matérias e assuntos encontrou. Se algo estiver errado, ele diz em qual linha da planilha.'),
    get escolhas() { return !!botaoConfirmar()?.disabled; },
  },
  {
    id: 'situacao', passo: 4, senao: 'enviar',
    disponivel: (c) => !temCurso(c) && !!perguntaSituacao(),
    preparar() {},
    alvo: perguntaSituacao,
    fazer() {
      responderSituacao();
      avancar();
    },
    titulo: 'O edital já saiu?',
    texto: 'Muita gente começa pelo edital passado, antes de sair o novo. Diga qual é o seu caso: no pré-edital, o app deixa à mão a troca pelo edital novo.',
    dica: 'Se não escolher, marco “Ainda não”. Dá para mudar em Editar concurso.',
  },
  {
    id: 'confirmar', passo: 4, senao: 'enviar',
    disponivel: (c) => !temCurso(c) && !!$('#app .previa') && !botaoConfirmar()?.disabled,
    preparar: responderSituacao, // sem a resposta, confirmar só mostraria um erro
    alvo: botaoConfirmar,
    quando(c) {
      const [tipo, cid] = parseRoute();
      if (tipo !== 'c' || c.idsAntes?.includes(cid) || !getConcurso(cid)) return false;
      c.cid = cid;
      c.exemploId = acharExemplo(c.marca) === cid ? cid : null;
      return true;
    },
    fazer: () => botaoConfirmar()?.click(),
    titulo: 'Está tudo certo? Confirme',
    texto: 'Só agora o concurso e o edital são salvos no app.',
    dica: 'Clique em “Confirmar importação”.',
  },
  {
    id: 'edital', passo: 5, formato: 'largo',
    disponivel: temCurso,
    preparar: abrirEdital,
    alvo: () => primeiraDisc() && [primeiraDisc().querySelector('.disc-topo'), ...[...primeiraDisc().querySelectorAll('.assunto')].slice(0, 3)],
    passivo: true,
    titulo: 'Seu edital, linha por linha',
    texto: 'Este é o edital verticalizado: cada assunto da prova vira uma linha para você ir riscando. Assim você vê o que falta e nada fica para trás.',
  },
  {
    id: 'status', passo: 5,
    disponivel: temCurso,
    preparar: abrirEdital,
    alvo: () => primeiraDisc()?.querySelector('.status-select'),
    get passivo() { return !ehExemplo(T.ctx); },
    titulo: 'Diga em que ponto está',
    texto: 'Cada assunto começa como “Não iniciado” e termina como “Revisado”. É daqui que o app tira quanto do edital você já venceu.',
    dica: (c) => ehExemplo(c) && 'Experimente mudar este.',
  },
  {
    id: 'sincronia', passo: 5,
    disponivel: temAssuntos,
    preparar: abrirEdital,
    alvo: () => primeiraDisc()?.querySelector('.assunto-check'),
    passivo: true,
    titulo: 'Estudou uma vez, vale para todos',
    texto: 'Está estudando para mais de um concurso? Ao concluir um assunto em um, ele é concluído também nos outros que têm o mesmo assunto. Se o nome for só parecido, o app pergunta uma vez.',
    dica: (c) => ehExemplo(c) && 'Este concurso de exemplo fica de fora: ele não mexe nos seus.',
  },
  {
    id: 'incidencia', passo: 5,
    disponivel: temAssuntos,
    preparar: (c) => abrirTela(`/c/${c.cid}/edital`),
    alvo: () => $('[data-tour="incidencia"]'),
    passivo: true,
    titulo: 'O que cai mais? Marque depois',
    texto: 'Cada assunto pode ter incidência Alta, Média ou Baixa: o quanto ele costuma cair. Não precisa ser agora. Quando pesquisar, abra “Planilhas” e use “Atualizar incidência”: você baixa seus assuntos, preenche e envia. O resto não muda.',
  },
  {
    id: 'pos-edital', passo: 5,
    disponivel: temAssuntos,
    preparar: (c) => abrirTela(`/c/${c.cid}/edital`),
    alvo: () => $('[data-tour="pos-edital"]') || $('[data-tour="incidencia"]'),
    passivo: true,
    titulo: 'Saiu o edital novo? Atualize',
    texto: (c) => `${getConcurso(c.cid)?.situacao === 'pre' ? 'Quando o edital sair, clique aqui' : 'Se sair uma retificação ou um edital novo, abra “Planilhas”'} e envie a planilha dele. O app mostra o que entrou, o que saiu e o que mudou de nome, e mantém seu progresso, suas horas e suas questões.`,
  },
  {
    id: 'aba-ciclo', passo: 6,
    disponivel: temCurso,
    preparar: (c) => abrirTela(`/c/${c.cid}/edital`),
    alvo: () => abaDoTopo('ciclo'),
    quando: () => abaAtual() === 'ciclo',
    fazer: () => abaDoTopo('ciclo')?.click(),
    titulo: 'Hora de montar a rotina',
    texto: 'O ciclo diz qual matéria estudar agora, sem dia marcado. Se você perder um dia, continua de onde parou.',
    dica: 'Clique em “Ciclo”.',
  },
  {
    id: 'rotina', passo: 6,
    disponivel: (c) => temCurso(c) && !temCiclo(c),
    preparar: (c) => abrirWizard(c, 1),
    alvo: () => $('.wizard .grade-form'),
    titulo: 'Quanto você consegue estudar?',
    texto: 'Escolha as horas por dia e os dias da semana. Prefira um número que caiba na sua vida: dá para mudar depois.',
  },
  {
    id: 'pesos', passo: 6, formato: 'largo',
    disponivel: (c) => temCurso(c) && !temCiclo(c),
    preparar: (c) => abrirWizard(c, 2),
    alvo: () => [$('.wizard .pesos'), $('.wizard .wizard-preview')],
    titulo: 'Mais peso, mais tempo',
    texto: 'Aumente o que cai mais na prova ou o que é mais difícil para você. O gráfico mostra na hora como as horas se dividem.',
    dica: 'Experimente aumentar uma matéria.',
  },
  {
    id: 'gerar', passo: 6,
    disponivel: (c) => temCurso(c) && !temCiclo(c),
    preparar: (c) => abrirWizard(c, 3),
    alvo: botaoWizard,
    quando: temCiclo,
    fazer: () => botaoWizard()?.click(),
    titulo: 'Agora o app faz a conta',
    texto: 'Ele divide as horas em blocos e alterna as matérias, para você não passar o dia preso em uma só.',
    dica: 'Clique em “Gerar ciclo”.',
  },
  {
    id: 'ciclo', passo: 6, formato: 'largo',
    disponivel: temCiclo,
    preparar: (c) => abrirTela(`/c/${c.cid}/ciclo`),
    alvo: () => $$('.blocos .bloco').slice(0, 10),
    passivo: true,
    titulo: 'Este é o seu ciclo',
    texto: 'É uma fila: estude o próximo bloco, depois o seguinte. Quando a fila acaba, você ajusta os pesos e começa outra.',
  },
  {
    id: 'iniciar', passo: 7,
    disponivel: temCurso,
    async preparar(c) {
      descartarTeste(c);
      await abrirTela(`/c/${c.cid}/inicio`);
      setUi({ iniciar: null });
    },
    alvo: () => $('.topo .btn-iniciar'),
    get passivo() { return outraSessao(T.ctx) || !!T.ctx.sessaoFeita; },
    quando: () => !!ui.iniciar && !!modalDoTopo(),
    fazer: (c) => (outraSessao(c) || c.sessaoFeita ? avancar() : $('.topo .btn-iniciar')?.click()),
    titulo: (c) => (outraSessao(c) ? 'Aqui você estuda com o relógio' : 'Sentou para estudar? É aqui'),
    texto: (c) => (outraSessao(c)
      ? 'Você tem um estudo em andamento, então não vou mexer no relógio. Ao finalizar, você marca os assuntos que estudou e lança as questões que fez.'
      : 'Este botão aparece em todas as telas do concurso e já sabe qual é o próximo bloco.'),
    dica: (c) => !outraSessao(c) && !c.sessaoFeita && 'Clique em “Iniciar estudo”.',
  },
  {
    id: 'escolher', passo: 7, formato: 'estreito', senao: 'iniciar',
    disponivel: (c) => temCurso(c) && !store.data.sessaoAtiva && !c.sessaoFeita,
    async preparar(c) {
      if (abaAtual() === null) await abrirTela(`/c/${c.cid}/inicio`);
      if (!ui.iniciar) setUi({ iniciar: {} });
    },
    alvo: modalDoTopo,
    quando(c) {
      const s = store.data.sessaoAtiva;
      if (!s || s.concursoId !== c.cid) return false;
      c.sessaoId = s.id;
      return true;
    },
    fazer: () => modalDoTopo()?.querySelector('.modal-rodape .btn-primario')?.click(),
    titulo: 'Escolha o tópico e o tempo',
    texto: (c) => (ehExemplo(c)
      ? 'Não sabe o tópico? Deixe livre e decida no fim. O navegador pode perguntar sobre notificações: servem para avisar quando o tempo acabar.'
      : 'Não sabe o tópico? Deixe livre e decida no fim. Agora é só um teste: ele não entra nas suas estatísticas.'),
    dica: 'Clique em “Começar”.',
  },
  {
    id: 'relogio', passo: 8, formato: 'estreito',
    disponivel: sessaoDoTour,
    async preparar() {
      setUi({ finalizar: false, sessaoMinimizada: false });
      if (store.data.sessaoAtiva?.pausadoEm) retomarSessao();
    },
    alvo: () => $('.sessao .anel'),
    redondo: true,
    passivo: true,
    titulo: 'Só conta estudo de verdade',
    texto: 'Levantou para tomar água? Pause, e o tempo parado não entra na conta. Pode até fechar o navegador que o relógio não se perde.',
  },
  {
    id: 'parar', passo: 8,
    disponivel: sessaoDoTour,
    async preparar() {
      setUi({ finalizar: false, sessaoMinimizada: false });
    },
    alvo: () => $('.sessao .btn-finalizar'),
    quando: () => !!ui.finalizar && !!modalDoTopo(),
    fazer: () => $('.sessao .btn-finalizar')?.click(),
    titulo: 'Terminou? Botão verde',
    texto: 'Ele para o relógio e abre o registro do que você estudou.',
    dica: 'Clique no botão verde.',
  },
  {
    id: 'registrar', passo: 9, formato: 'estreito', senao: 'relogio',
    disponivel: sessaoDoTour,
    async preparar() {
      setUi({ finalizar: true, sessaoMinimizada: false });
    },
    alvo: modalDoTopo,
    get passivo() { return !ehExemplo(T.ctx); },
    quando(c) {
      if (store.data.sessaoAtiva) return false;
      c.sessaoFeita = true;
      return true;
    },
    fazer(c) {
      if (ehExemplo(c)) modalDoTopo()?.querySelector('.modal-rodape .btn-primario')?.click();
      else descartarTeste(c);
    },
    titulo: 'Registre o que estudou',
    texto: 'Marque o que estudou e diga se terminou: o que falta fica em andamento no edital. Se fez questões, lance quantas fez e quantas acertou em cada assunto (também dá para lançar com o relógio ligado ou depois, na aba Questões).',
    dica: (c) => (ehExemplo(c) ? 'Preencha se quiser e clique em “Salvar”.' : 'Como foi um teste, ao continuar eu descarto este registro.'),
  },
  {
    id: 'aba-estatisticas', passo: 10,
    disponivel: temCurso,
    async preparar(c) {
      descartarTeste(c);
      await abrirTela(`/c/${c.cid}/inicio`);
    },
    alvo: () => abaDoTopo('estatisticas'),
    quando: () => abaAtual() === 'estatisticas',
    fazer: () => abaDoTopo('estatisticas')?.click(),
    titulo: 'Veja se está dando certo',
    texto: 'Suas horas, questões e acertos viram gráficos nesta aba, sem você fazer nenhuma conta.',
    dica: 'Clique em “Estatísticas”.',
  },
  {
    id: 'numeros', passo: 10,
    disponivel: temCurso,
    async preparar(c) {
      if (ehExemplo(c) && !c.semeado) {
        c.semeado = true;
        semearExemplo(c.cid);
      }
      await abrirTela(`/c/${c.cid}/estatisticas`);
    },
    alvo: () => $('.kpis-cards'),
    passivo: true,
    titulo: 'Seus números, juntos',
    texto: (c) => (ehExemplo(c)
      ? 'Coloquei uns dias de estudo inventados no exemplo, só para você ver a tela cheia. No seu concurso, tudo vem do que você registrar.'
      : 'Por enquanto está vazio. A cada estudo que você registrar, estes números crescem sozinhos.'),
  },
  {
    id: 'graficos', passo: 10, formato: 'largo',
    disponivel: temCurso,
    preparar: (c) => abrirTela(`/c/${c.cid}/estatisticas`),
    alvo: () => $$('.pagina .grade-2 > .card').slice(0, 2),
    passivo: true,
    titulo: 'Descubra onde melhorar',
    texto: 'De um lado, se você acerta mais a cada semana. Do outro, se está estudando todo dia. Mais abaixo ficam seus assuntos mais fracos, bons para revisar primeiro.',
  },
  {
    id: 'botao-meta', passo: 11,
    disponivel: temCurso,
    preparar: (c) => abrirTela(`/c/${c.cid}/inicio`),
    alvo: () => $('.topo [data-tour="meta"]'),
    quando: () => abaAtual() === 'meta',
    fazer: () => $('.topo [data-tour="meta"]')?.click(),
    titulo: 'Vai dar tempo até a prova?',
    texto: 'O botão do alvo abre a tela que responde isso.',
    dica: 'Clique no alvo.',
  },
  {
    id: 'meta', passo: 11, formato: 'largo',
    disponivel: temCurso,
    preparar: (c) => abrirTela(`/c/${c.cid}/meta`),
    alvo: () => $$('.pagina form .grade-2 > .card'),
    async fazer(c) {
      const escolhida = $$('.pagina form .grade-2 input[type="date"]')[1]?.value;
      if (escolhida && escolhida !== getConcurso(c.cid)?.dataMetaZerar) {
        $('.pagina-topo .btn-primario')?.click();
        await espera(80);
        const erro = $('.pagina form .erro-msg')?.textContent;
        if (erro) return toast(erro, 'erro');
      }
      avancar();
    },
    titulo: 'Marque sua data',
    texto: 'Diga até quando quer ver o edital inteiro. O app calcula quantos assuntos vencer por semana e avisa se você atrasar.',
    dica: 'Escolha uma data. Ao continuar, ela é salva.',
  },
  {
    id: 'conta', passo: 12,
    async preparar(c) {
      descartarTeste(c);
      await abrirTela(c.cid ? `/c/${c.cid}/inicio` : '/concursos');
    },
    alvo: () => $('.topo .avatar'),
    quando: () => !!$('.topo .menu-lista'),
    fazer: () => $('.topo .avatar')?.click(),
    titulo: 'Sua conta fica aqui',
    texto: 'Tema claro ou escuro, cópia de segurança e o próprio tour ficam neste menu.',
    dica: 'Clique para abrir.',
  },
  {
    id: 'backup', passo: 12, senao: 'conta',
    async preparar(c) {
      if (parseRoute()[0] !== (c.cid ? 'c' : 'concursos')) await abrirTela(c.cid ? `/c/${c.cid}/inicio` : '/concursos');
      if (!$('.topo .menu-lista')) $('.topo .avatar')?.click();
    },
    alvo: () => $('.topo .menu-lista'),
    passivo: true,
    titulo: () => (store.user?.nuvem ? 'Seus dados estão guardados' : 'Guarde seus dados'),
    texto: () => (store.user?.nuvem
      ? 'Tudo fica salvo na nuvem: entre com o mesmo login no celular e continue de lá. “Exportar backup” guarda também uma cópia em arquivo.'
      : 'Sem conta na nuvem, tudo fica só neste navegador. Use “Exportar backup” de vez em quando para guardar uma cópia em arquivo.'),
    dica: 'Para rever este passeio, use “Fazer o tour”.',
  },
];
export const TOTAL_PASSOS = CENAS.at(-1).passo;

const cabe = (cena, ctx) => !cena.disponivel || !!cena.disponivel(ctx);
/** Próxima cena possível a partir de `id`, para frente (1) ou para trás (-1). `pular`: vai para outro passo. */
export function vizinha(id, sentido, ctx, { pular = false } = {}) {
  const i = CENAS.findIndex((c) => c.id === id);
  for (let j = i + sentido; j >= 0 && j < CENAS.length; j += sentido) {
    if (pular && CENAS[j].passo === CENAS[i].passo) continue;
    if (cabe(CENAS[j], ctx)) return CENAS[j];
  }
  return null;
}

/* ------------------------------ Geometria ------------------------------ */

const FOLGA = 8; // entre o elemento e a borda do holofote
const VAO = 16; // entre o holofote e o balão
const MARGEM = 12; // entre o balão e a borda da tela

/** Onde pôr o balão: o primeiro lado em que ele cabe sem cobrir o destaque. Sem lado livre, o canto de baixo à direita. */
export function posicionar(alvo, balao, tela) {
  const meioX = clamp(alvo.x + alvo.w / 2 - balao.w / 2, MARGEM, Math.max(MARGEM, tela.w - balao.w - MARGEM));
  const meioY = clamp(alvo.y + alvo.h / 2 - balao.h / 2, MARGEM, Math.max(MARGEM, tela.h - balao.h - MARGEM));
  const lados = {
    baixo: { x: meioX, y: alvo.y + alvo.h + VAO },
    direita: { x: alvo.x + alvo.w + VAO, y: meioY },
    esquerda: { x: alvo.x - balao.w - VAO, y: meioY },
    cima: { x: meioX, y: alvo.y - balao.h - VAO },
  };
  const ordem = alvo.h > tela.h * 0.35 ? ['direita', 'esquerda', 'baixo', 'cima'] : ['baixo', 'direita', 'esquerda', 'cima'];
  for (const lado of ordem) {
    const p = lados[lado];
    if (p.x >= MARGEM && p.y >= MARGEM && p.x + balao.w <= tela.w - MARGEM && p.y + balao.h <= tela.h - MARGEM) return { ...p, lado };
  }
  return { x: tela.w - balao.w - MARGEM, y: tela.h - balao.h - MARGEM, lado: 'canto' };
}

/** Retângulo que envolve os elementos, limitado ao que está visível na tela. */
function medir(els, redondo) {
  const rs = els.map((e) => e.getBoundingClientRect());
  const noTopo = els[0].closest('.topo, .modal-fundo, .sessao');
  const teto = noTopo ? 4 : ($('.topo')?.getBoundingClientRect().bottom ?? 0) + 4;
  const x = Math.max(4, Math.min(...rs.map((r) => r.left)) - FOLGA);
  const y = Math.max(teto, Math.min(...rs.map((r) => r.top)) - FOLGA);
  const x2 = Math.min(document.documentElement.clientWidth - 4, Math.max(...rs.map((r) => r.right)) + FOLGA);
  const y2 = Math.min(window.innerHeight - 4, Math.max(...rs.map((r) => r.bottom)) + FOLGA);
  if (y2 - y < 8 || x2 - x < 8) return null; // rolado para fora da tela
  if (redondo) return { x, y, w: x2 - x, h: y2 - y, r: (x2 - x) / 2 };
  const raio = els.length === 1 ? parseFloat(getComputedStyle(els[0]).borderTopLeftRadius) || 0 : 6;
  return { x, y, w: x2 - x, h: y2 - y, r: Math.min(raio + FOLGA, (y2 - y) / 2, (x2 - x) / 2) };
}

const suavizar = (t) => 1 - (1 - t) ** 4;
const misturar = (a, b, p) => Object.fromEntries(Object.keys(b).map((k) => [k, a[k] + (b[k] - a[k]) * p]));
const centroDaTela = () => ({ x: window.innerWidth / 2, y: window.innerHeight / 2, w: 0, h: 0, r: 0 });

/* --------------------------------- Motor --------------------------------- */

/** modo: null | 'convite' | 'retomar' | 'cena' | 'fim' */
const T = {
  modo: null, cena: null, ctx: {}, userId: null, celebrar: false, extra: false, perdido: false, ocupado: false,
  sumiuEm: 0, luz: null, balao: null, vez: 0,
};
let raiz = null;
let atualizar = null; // re-render do componente
const nos = {}; // elementos movidos quadro a quadro
let quadroPedido = 0;
let vigia = null;
let soltarTrava = null;
let voltarFoco = null;

/** Só uma aba faz o tour por vez. A trava some sozinha se a aba fechar. */
function travar(userId) {
  if (soltarTrava) return Promise.resolve(true);
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((resolver) => {
    navigator.locks.request(chave(userId), { ifAvailable: true }, (trava) => {
      resolver(!!trava);
      return trava ? new Promise((r) => (soltarTrava = r)) : undefined;
    }).catch(() => resolver(true));
  });
}

function guardar() {
  if (T.userId && T.cena) gravarEstado(T.userId, { visto: true, ativo: true, cena: T.cena.id, ...T.ctx });
}

function mostrar(modo) {
  if (!T.modo) {
    voltarFoco = document.activeElement;
    T.luz = centroDaTela();
    T.balao = null;
    vigia = setInterval(protegido(vigiar), 120);
    ouvir(true);
  }
  T.modo = modo;
  T.de = T.luz;
  T.deBalao = T.balao;
  T.inicio = T.inicioBalao = performance.now();
  raiz.hidden = false;
  document.body.classList.toggle('tour-ativo', modo === 'cena');
  document.body.classList.toggle('tour-janela', modo === 'cena' && T.extra);
  atualizar?.();
  cancelAnimationFrame(quadroPedido);
  quadroPedido = requestAnimationFrame(protegido(quadro));
}

/** Tira o tour da tela sem mexer nos dados. */
function esconder() {
  T.vez++;
  Object.assign(T, { modo: null, cena: null, extra: false, perdido: false, ocupado: false, sumiuEm: 0, balao: null });
  cancelAnimationFrame(quadroPedido);
  clearInterval(vigia);
  ouvir(false);
  soltarTrava?.();
  soltarTrava = null;
  document.body.classList.remove('tour-ativo', 'tour-janela');
  if (raiz) raiz.hidden = true;
  atualizar?.();
}

/** Um erro no tour nunca pode prender a pessoa: ele sai da frente e o app continua. */
const protegido = (fn) => (...a) => {
  const falhou = (e) => {
    console.error('Tour:', e);
    esconder();
  };
  try {
    const r = fn(...a);
    return r?.catch ? r.catch(falhou) : r;
  } catch (e) {
    return falhou(e);
  }
};

const irPara = protegido(async (cena) => {
  const vez = ++T.vez;
  T.ocupado = true;
  await cena.preparar(T.ctx);
  if (vez !== T.vez) return;
  const achou = await esperarPor(() => alvos(cena).els.length > 0, 2000);
  if (vez !== T.vez) return;
  if (!achou && cena.senao && T.cena?.id !== cena.senao) return irPara(CENAS.find((c) => c.id === cena.senao));
  Object.assign(T, { cena, ocupado: false, perdido: !achou, sumiuEm: 0, extra: false });
  guardar();
  mostrar('cena');
  await espera(20);
  if (vez !== T.vez) return;
  enquadrar();
  focarBalao();
});

function avancar({ pular = false } = {}) {
  const prox = vizinha(T.cena.id, 1, T.ctx, { pular });
  return prox ? irPara(prox) : terminar(true);
}
function voltar() {
  const ant = vizinha(T.cena.id, -1, T.ctx);
  if (ant && !T.ocupado) irPara(ant);
}
function continuar() {
  if (T.ocupado || T.modo !== 'cena') return;
  if (T.extra) return modalDoTopo()?.querySelector('.modal-topo [aria-label="Fechar"]')?.click();
  if (T.perdido) return avancar();
  if (T.cena.escolhas) return;
  if (!T.cena.fazer) return avancar();
  // Quem avança é o vigia, ao ver que a ação deu certo. Um segundo clique seguido não repete a ação.
  if (performance.now() - (T.fezEm || 0) < 500) return;
  T.fezEm = performance.now();
  return T.cena.fazer(T.ctx);
}

/** O que destacar agora. Se há uma janela na frente do alvo, o destaque vai para ela (`extra`). */
function alvos(cena) {
  const els = [cena.alvo(T.ctx)].flat().filter(visivel);
  const janela = modalDoTopo();
  if (janela && !els.some((e) => janela.contains(e))) return { els: [janela], extra: true };
  return { els, extra: false };
}

/** Rola a página para o destaque aparecer com espaço para o balão. */
function enquadrar() {
  const { els } = alvos(T.cena);
  if (!els.length || els[0].closest('.topo')) return;
  if (els[0].closest('.modal-fundo, .sessao')) return els[0].scrollIntoView({ block: 'nearest' });
  const teto = $('.topo')?.offsetHeight ?? 0;
  const rs = els.map((e) => e.getBoundingClientRect());
  const topo = Math.min(...rs.map((r) => r.top));
  const base = Math.max(...rs.map((r) => r.bottom));
  const largura = Math.max(...rs.map((r) => r.right)) - Math.min(...rs.map((r) => r.left));
  const balao = nos.balao?.offsetHeight ?? 0;
  const temLado = (window.innerWidth - largura) / 2 > (nos.balao?.offsetWidth ?? 0) + VAO + MARGEM;
  if (topo >= teto + FOLGA && base + FOLGA + (temLado ? 0 : balao + VAO + MARGEM) <= window.innerHeight) return;
  window.scrollTo({ top: Math.max(0, window.scrollY + topo - teto - 24), behavior: semAnimacao() ? 'auto' : 'smooth' });
}

/** Acompanha o app: a pessoa fez a ação? o alvo sumiu? os dados mudaram por baixo (outra aba, nuvem)? */
function vigiar() {
  if (T.modo !== 'cena' || T.ocupado) return;
  const c = T.ctx;
  if (c.cid && !getConcurso(c.cid)) {
    Object.assign(c, { cid: null, exemploId: null });
    toast('O concurso do tour foi excluído. Vou direto ao final.', 'erro');
  }
  if (T.cena.quando?.(c)) return void avancar();
  if (!cabe(T.cena, c)) return void (T.cena.senao && cabe(CENAS.find((x) => x.id === T.cena.senao), c) ? irPara(CENAS.find((x) => x.id === T.cena.senao)) : avancar());
  const { els, extra } = alvos(T.cena);
  if (extra !== T.extra && els.length) {
    T.extra = extra;
    mostrar('cena');
  }
  if (els.length) {
    T.sumiuEm = 0;
    if (T.perdido) {
      T.perdido = false;
      mostrar('cena');
    }
  } else if (!T.sumiuEm) T.sumiuEm = Date.now();
  else if (!T.perdido && Date.now() - T.sumiuEm > 500) {
    if (T.cena.senao) return void irPara(CENAS.find((x) => x.id === T.cena.senao));
    T.perdido = true; // o balão continua na tela, sem holofote e sem bloquear nada
    mostrar('cena');
  }
}

/** Um quadro da animação: leva o holofote e o balão até onde o alvo está agora (ele pode rolar ou crescer). */
function quadro(agora) {
  if (!T.modo) return;
  quadroPedido = requestAnimationFrame(protegido(quadro));
  const dur = semAnimacao() ? 0 : DURACAO;
  const avanco = (desde) => (dur ? suavizar(clamp((agora - desde) / dur, 0, 1)) : 1);
  if (T.modo === 'cena' && T.ocupado) return; // trocando de cena: espera parado até o próximo alvo existir
  const emCena = T.modo === 'cena' && !T.perdido;
  const { els, extra } = emCena ? alvos(T.cena) : { els: [], extra: T.extra };
  if (extra !== T.extra) return; // abriu ou fechou uma janela: o vigia decide se é a próxima cena ou outra coisa
  const destino = els.length ? medir(els, T.cena.redondo) : T.modo === 'cena' ? null : centroDaTela();
  if (destino) {
    T.luz = misturar(T.de, destino, avanco(T.inicio));
    const { x, y, w, h, r } = T.luz;
    Object.assign(nos.luz.style, { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`, width: `${w.toFixed(1)}px`, height: `${h.toFixed(1)}px`, borderRadius: `${r.toFixed(1)}px` });
  }
  if (T.modo !== 'cena' || !nos.balao) return;
  const b = { w: nos.balao.offsetWidth, h: nos.balao.offsetHeight };
  const tela = { w: document.documentElement.clientWidth, h: window.innerHeight };
  const ref = destino || (emCena ? T.luz : null);
  const p = ref ? posicionar(ref, b, tela) : { x: tela.w - b.w - MARGEM, y: tela.h - b.h - MARGEM, lado: 'canto' };
  if (T.balao && p.lado !== T.lado) {
    T.deBalao = T.balao;
    T.inicioBalao = agora;
  }
  T.lado = p.lado;
  T.balao = T.deBalao ? misturar(T.deBalao, { x: p.x, y: p.y }, avanco(T.inicioBalao)) : { x: p.x, y: p.y };
  // No meio do caminho o balão pode mudar de largura: não deixa passar da borda.
  T.balao.x = clamp(T.balao.x, MARGEM, Math.max(MARGEM, tela.w - b.w - MARGEM));
  nos.balao.style.transform = `translate(${T.balao.x.toFixed(1)}px, ${T.balao.y.toFixed(1)}px)`;
  nos.balao.dataset.lado = p.lado;
  if (ref) {
    nos.balao.style.setProperty('--bico-x', `${clamp(ref.x + ref.w / 2 - p.x, 22, b.w - 22)}px`);
    nos.balao.style.setProperty('--bico-y', `${clamp(ref.y + ref.h / 2 - p.y, 22, b.h - 22)}px`);
  }
}

/* ------------------------------ Mouse e teclado ------------------------------ */

const FOCAVEIS = 'a[href], button:not(:disabled), input:not(:disabled):not([hidden]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';
const focaveis = (el) => [el, ...el.querySelectorAll(FOCAVEIS)].filter((e) => e.matches(FOCAVEIS) && e.tabIndex >= 0 && visivel(e));

/** Elementos do app em que a pessoa pode mexer agora. null = tudo liberado. */
function liberados() {
  if (T.modo !== 'cena') return [];
  if (T.perdido) return null;
  const { els, extra } = alvos(T.cena);
  if (!els.length) return null;
  return T.cena.passivo && !extra ? [] : els;
}

function aoClicar(e) {
  // Cliques feitos pelo próprio tour (el.click()) passam.
  if (!T.modo || !e.isTrusted || raiz.contains(e.target)) return;
  const livres = liberados();
  if (!livres || livres.some((el) => el.contains(e.target))) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.type === 'click') chamarAtencao();
}

function chamarAtencao() {
  if (semAnimacao()) return;
  (nos.balao || nos.dialogo)?.firstElementChild?.animate(
    [{ transform: 'none' }, { transform: 'scale(1.025)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
}

function aoTeclar(e) {
  if (!T.modo || e.ctrlKey || e.metaKey || e.altKey) return;
  const parar = () => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  if (e.key === 'Escape') {
    parar();
    if (e.repeat) return;
    if (T.modo === 'convite') return recusar();
    if (T.modo === 'fim') return finalizar(false);
    if (T.modo === 'retomar') return terminar(false);
    return T.extra ? continuar() : terminar(false);
  }
  if (e.key === 'Tab') return girarFoco(e, parar);
  if (T.modo !== 'cena' || e.repeat) return;
  if (e.key === 'Enter' && document.activeElement === nos.balao) {
    parar();
    return continuar();
  }
  if (document.activeElement?.matches('input, select, textarea, [role="slider"], [role="radio"]')) return;
  if (e.key === 'ArrowRight') parar(), continuar();
  if (e.key === 'ArrowLeft') parar(), voltar();
}

/** Tab passeia só pelo balão e pelo destaque. Dentro de cada grupo, o navegador cuida da ordem. */
function girarFoco(e, parar) {
  const livres = liberados();
  if (!livres) return;
  const caixa = nos.balao || nos.dialogo;
  const grupos = [focaveis(caixa).filter((x) => x !== caixa), livres.flatMap(focaveis)].filter((g) => g.length);
  if (!grupos.length) return parar();
  const atual = document.activeElement;
  const g = grupos.findIndex((x) => x.includes(atual));
  const passo = e.shiftKey ? -1 : 1;
  if (g >= 0 && atual !== grupos[g].at(e.shiftKey ? 0 : -1)) return;
  parar();
  const proximo = g < 0 ? grupos[0] : grupos[(g + passo + grupos.length) % grupos.length];
  proximo.at(e.shiftKey ? -1 : 0).focus();
}

const EVENTOS = ['pointerdown', 'mousedown', 'click', 'dblclick', 'auxclick'];
function ouvir(ligar) {
  const f = ligar ? 'addEventListener' : 'removeEventListener';
  EVENTOS.forEach((ev) => window[f](ev, aoClicar, true));
  window[f]('keydown', aoTeclar, true);
}

const focarBalao = () => (nos.balao || nos.dialogo)?.focus({ preventScroll: true });

/* ----------------------------- Começo e fim ----------------------------- */

/** Abre o tour pelo convite ou pelo menu da conta. */
const comecar = protegido(async () => {
  const userId = store.user?.id;
  if (!userId) return;
  if (!(await travar(userId))) {
    esconder();
    return toast('O tour já está aberto em outra aba.', 'erro');
  }
  if (store.user?.id !== userId) return esconder();
  T.userId = userId;
  const anterior = lerEstado(userId);
  if (anterior.ativo) return oferecerRetomada(anterior);
  T.ctx = { origem: { rota: location.hash.replace(/^#/, ''), ultimo: store.prefs.ultimoConcurso ?? null, relogioAberto: !!store.data.sessaoAtiva && !ui.sessaoMinimizada } };
  marcarAba();
  T.cena = CENAS[0];
  guardar();
  await irPara(CENAS[0]);
});

const marcarAba = () => {
  try {
    sessionStorage.setItem(CHAVE_ABA, T.userId);
  } catch {}
};
const mesmaAba = (userId) => {
  try {
    return sessionStorage.getItem(CHAVE_ABA) === userId;
  } catch {
    return false;
  }
};

function carregarContexto({ visto, ativo, cena, ...ctx }) {
  // Recarregou bem na hora de importar: reconhece o exemplo pela marca, para poder apagar no fim.
  const perdido = !ctx.cid && acharExemplo(ctx.marca);
  if (perdido) Object.assign(ctx, { cid: perdido, exemploId: perdido });
  if (ctx.cid && !getConcurso(ctx.cid)) Object.assign(ctx, { cid: null, exemploId: null });
  T.ctx = ctx;
  T.cena = CENAS.find((c) => c.id === cena) || CENAS[0];
}
function oferecerRetomada(estado) {
  carregarContexto(estado);
  mostrar('retomar');
  setTimeout(focarBalao, 30);
}
function retomar() {
  marcarAba();
  if (cabe(T.cena, T.ctx)) return irPara(T.cena);
  const volta = T.cena.senao && CENAS.find((c) => c.id === T.cena.senao);
  return volta && cabe(volta, T.ctx) ? irPara(volta) : avancar();
}

function recusar() {
  gravarEstado(store.user.id, { visto: true });
  esconder();
  toast(ONDE_REFAZER);
}

/** Fim do roteiro (com comemoração) ou "Encerrar". Se há um exemplo, pergunta antes o que fazer com ele. */
function terminar(completo) {
  T.vez++;
  T.ocupado = false;
  descartarTeste(T.ctx);
  fecharModais();
  fecharMenu();
  T.celebrar = completo;
  if (!completo && !(T.ctx.exemploId && getConcurso(T.ctx.exemploId))) return finalizar(false);
  mostrar('fim');
  setTimeout(focarBalao, 30);
}

function finalizar(apagar) {
  const { ctx, userId, celebrar } = T;
  const { rota, ultimo, relogioAberto } = ctx.origem || {};
  const exemplo = !!ctx.exemploId && !!getConcurso(ctx.exemploId);
  gravarEstado(userId, { visto: true });
  esconder();
  if (apagar) {
    const destino = rota?.startsWith('/c/') && getConcurso(rota.split('/')[2]) ? rota : '/concursos';
    navigate(destino);
    apagarExemplo(ctx);
    setPrefs({ ultimoConcurso: ultimo });
    toast('Exemplo apagado. O caminho está livre para o seu concurso.');
  } else {
    if (celebrar && ctx.cid) navigate(`/c/${ctx.cid}/inicio`);
    toast(exemplo ? 'O exemplo ficou guardado em Meus concursos.' : ONDE_REFAZER);
  }
  if (relogioAberto && store.data.sessaoAtiva) setUi({ sessaoMinimizada: false });
  (voltarFoco?.isConnected && voltarFoco !== document.body ? voltarFoco : $('.avatar'))?.focus({ preventScroll: true });
}

/** Janela estreita demais: o tour sai da frente e fica guardado para quando ela voltar a crescer. */
function pausar() {
  const emTour = T.modo === 'cena';
  if (emTour) descartarTeste(T.ctx);
  esconder();
  if (emTour) toast('Tour pausado: ele precisa de uma janela mais larga.');
}

/* --------------------- Quando convidar, retomar ou sumir --------------------- */

let conferindo = null;
function conferirLogo(ms = 500) {
  clearTimeout(conferindo);
  conferindo = setTimeout(protegido(conferir), ms);
}

async function conferir() {
  const user = store.user;
  if (T.modo && (!user || (T.userId && user.id !== T.userId))) esconder(); // saiu da conta: o tour fica guardado
  if (!user || nuvem.primeiraCarga) return;
  if (!ehDesktop()) {
    if (T.modo) pausar();
    return;
  }
  const concursos = store.data.concursos.length;
  const estado = lerEstado(user.id);
  if (T.modo === 'convite' && (concursos || estado.visto)) return esconder();
  if (T.modo) return;
  if (estado.ativo) {
    if (!(await travar(user.id))) return; // aberto em outra aba
    if (store.user?.id !== user.id || T.modo) return;
    T.userId = user.id;
    if (!mesmaAba(user.id)) return oferecerRetomada(estado);
    carregarContexto(estado);
    return retomar();
  }
  if (concursos && !estado.visto) return gravarEstado(user.id, { visto: true }); // já usa o app: não é interrompido
  if (deveConvidar({ desktop: true, usuario: user, nuvemCarregada: nuvem.ultima, concursos, estado }) && parseRoute()[0] === 'concursos' && !modalDoTopo()) {
    T.userId = user.id;
    mostrar('convite');
    setTimeout(focarBalao, 30);
  }
}

/** Chamado uma vez pelo app. */
export function ligarTour() {
  raiz = document.createElement('div');
  raiz.id = 'tour';
  raiz.hidden = true;
  // O app fecha menus ao ouvir um toque fora deles; mexer no balão não conta.
  raiz.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.body.append(raiz);
  render(html`<${Tela} />`, raiz);
  subscribe(() => conferirLogo());
  window.addEventListener('hashchange', () => conferirLogo());
  window.addEventListener('resize', () => conferirLogo(T.modo ? 0 : 500));
  window.addEventListener('storage', (e) => e.key?.startsWith('ze:tour:') && conferirLogo(0));
  conferirLogo();
}

/** Item "Fazer o tour" do menu da conta (só no computador). */
export function ItemTour() {
  return ehDesktop() ? html`<button onClick=${() => setTimeout(comecar)}><${Icon} name="sparkles" /> Fazer o tour</button>` : null;
}

/* ---------------------------------- Tela ---------------------------------- */

const valor = (v) => (typeof v === 'function' ? v(T.ctx) : v);

function Tela() {
  const [, setN] = useState(0);
  atualizar = () => setN((n) => n + 1);
  useEffect(() => () => (atualizar = null), []);
  if (!T.modo) return null;
  return html`
    <div class="tour-luz ${T.modo === 'cena' ? (T.perdido ? 'apagada' : '') : 'fechada'}" ref=${(el) => (nos.luz = el)}>
      ${T.modo === 'cena' && !T.perdido && html`<span class="tour-onda" key=${T.cena.id + T.extra}></span>`}
    </div>
    ${T.modo === 'cena' && html`<${Balao} key="balao" />`}
    ${T.modo !== 'cena' && html`<${Dialogo} key=${T.modo} />`}`;
}

function Progresso({ passo }) {
  return html`<div class="tour-progresso">
    <span class="tour-pips" aria-hidden="true">${Array.from({ length: TOTAL_PASSOS }, (_, i) => html`<i class=${i + 1 < passo ? 'feito' : i + 1 === passo ? 'atual' : ''}></i>`)}</span>
    <span>Passo ${passo} de ${TOTAL_PASSOS}</span>
  </div>`;
}

function usarExemplo() {
  const input = $('#app .dropzone input[type="file"]');
  if (!input) {
    // Veio de uma pré-visualização sem assuntos: volta para o envio e tenta de novo.
    $('#app .modal-rodape .btn')?.click();
    return esperarPor(() => $('#app .dropzone input[type="file"]')).then((el) => el && usarExemplo());
  }
  T.ctx.marca = novaMarca();
  guardar();
  const dt = new DataTransfer();
  dt.items.add(planilhaExemplo(T.ctx.marca));
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
function usarMinha() {
  const input = $('#app .dropzone input[type="file"]');
  if (input) input.click();
  else irPara(CENAS.find((c) => c.id === 'enviar'));
}

function Balao() {
  const { cena, extra, perdido } = T;
  const escolhas = cena.escolhas && !extra && !perdido;
  const titulo = extra ? 'Tem uma janela na frente' : perdido ? 'Este ponto não está na tela' : valor(cena.titulo);
  const texto = extra ? 'Use à vontade. Quando terminar, feche a janela e eu continuo daqui.'
    : perdido ? `Não encontrei o que eu ia mostrar (${valor(cena.titulo).toLowerCase()}). Você pode seguir para o próximo ponto.` : valor(cena.texto);
  const dica = !extra && !perdido && valor(cena.dica);
  return html`<section class="tour-balao ${extra ? 'estreito' : cena.formato || ''}" ref=${(el) => (nos.balao = el)} tabindex="-1" role="dialog" aria-labelledby="tour-titulo" aria-describedby="tour-texto">
    <div class="tour-miolo">
      <header>
        <${Progresso} passo=${cena.passo} />
        <button class="tour-encerrar" onClick=${() => terminar(false)}>Encerrar</button>
      </header>
      <div class="tour-conteudo" key=${cena.id + extra + perdido}>
        <h2 id="tour-titulo">${titulo}</h2>
        <div id="tour-texto"><p>${texto}</p>${dica && html`<p class="tour-dica">${dica}</p>`}</div>
        ${escolhas && html`<div class="tour-escolhas">
          <button class="btn btn-primario" onClick=${usarExemplo}>Usar um edital de exemplo</button>
          <button class="btn" onClick=${usarMinha}>Usar minha planilha</button>
        </div>`}
      </div>
      <footer>
        <button class="tour-link" onClick=${voltar} disabled=${!vizinha(cena.id, -1, T.ctx)}>Voltar</button>
        <button class="tour-link" onClick=${() => !T.ocupado && avancar({ pular: true })}>Pular passo</button>
        <span class="espaco"></span>
        ${!escolhas && html`<button class="btn btn-primario" onClick=${continuar}>${extra ? 'Fechar a janela' : cena === CENAS.at(-1) ? 'Concluir' : 'Continuar'}</button>`}
      </footer>
    </div>
  </section>`;
}

/** O anel da marca, que se fecha quando o tour termina. */
function Anel({ cheio }) {
  return html`<svg class="tour-anel ${cheio ? 'cheio' : ''}" viewBox="0 0 32 32" width="84" height="84" aria-hidden="true">
    <circle cx="16" cy="16" r="12.5" class="trilho" />
    <circle cx="16" cy="16" r="12.5" class="arco" pathLength="100" transform="rotate(-90 16 16)" />
    ${cheio ? html`<path d="M10.5 16.5l3.8 3.8 7.4-8" class="visto" pathLength="100" />` : html`<path d="M11 11.5h10l-10 9h10" class="letra" />`}
  </svg>`;
}

/** Comemoração: blocos do ciclo, nas cores das matérias, saltam do anel. */
function Blocos() {
  return html`<div class="tour-blocos" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => {
    const ang = (i / 26) * Math.PI * 2 + (i % 3) * 0.2;
    const raio = 120 + ((i * 47) % 110);
    return html`<i style=${{
      '--x': `${Math.cos(ang) * raio}px`, '--y': `${Math.sin(ang) * raio * 0.75}px`, '--giro': `${((i * 83) % 360) - 180}deg`,
      background: PALETA[i % PALETA.length], animationDelay: `${620 + (i % 5) * 25}ms`,
    }}></i>`;
  })}</div>`;
}

function Dialogo() {
  const ref = useRef();
  const temExemplo = !!T.ctx.exemploId && !!getConcurso(T.ctx.exemploId);
  const caixa = {
    convite: () => ({
      titulo: 'Primeira vez por aqui?',
      texto: `Em cerca de ${MINUTOS} minutos eu mostro o caminho todo: trazer o edital, montar a rotina e estudar com o relógio. Dá para parar quando quiser.`,
      botoes: html`<button class="btn btn-primario" onClick=${comecar}>Fazer o tour</button><button class="btn" onClick=${recusar}>Agora não</button>`,
    }),
    retomar: () => ({
      titulo: 'Continuar o tour?',
      texto: `Você parou no passo ${T.cena.passo} de ${TOTAL_PASSOS}.`,
      botoes: html`<button class="btn btn-primario" onClick=${retomar}>Continuar</button><button class="btn" onClick=${() => terminar(false)}>Encerrar</button>`,
    }),
    fim: () => ({
      titulo: T.celebrar ? 'Você zerou o tour!' : 'O que fazer com o exemplo?',
      texto: temExemplo
        ? 'Quer apagar o concurso de exemplo? Só ele sai; nada mais muda na sua conta.'
        : T.ctx.cid ? 'Seu concurso está pronto. Agora é um bloco de cada vez.' : 'Quando sua planilha estiver pronta, é só voltar aqui e criar o concurso.',
      botoes: temExemplo
        ? html`<button class="btn btn-primario" onClick=${() => finalizar(true)}>Apagar o exemplo</button><button class="btn" onClick=${() => finalizar(false)}>Manter para explorar</button>`
        : html`<button class="btn btn-primario" onClick=${() => finalizar(false)}>Começar a usar</button>`,
      nota: T.celebrar && ONDE_REFAZER,
    }),
  }[T.modo]();
  const celebrando = T.modo === 'fim' && T.celebrar;
  return html`<div class="tour-palco">
    <section class="tour-dialogo" ref=${(el) => { ref.current = el; nos.dialogo = el; }} tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="tour-titulo" aria-describedby="tour-texto">
      <div class="tour-miolo">
        ${celebrando && html`<${Blocos} />`}
        ${(celebrando || T.modo === 'convite') && html`<${Anel} cheio=${celebrando} />`}
        <h2 id="tour-titulo">${caixa.titulo}</h2>
        <p id="tour-texto">${caixa.texto}</p>
        <div class="tour-botoes">${caixa.botoes}</div>
        ${caixa.nota && html`<p class="tour-nota">${caixa.nota}</p>`}
      </div>
    </section>
  </div>`;
}
