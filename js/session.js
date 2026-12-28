// Sessão de estudo: escolher o que estudar, temporizador em anel, finalizar e registrar.

import { html, useState, useEffect, useLayoutEffect, useMemo, useRef } from '../vendor/preact-htm.js';
import { store, ui, setUi, avisarMudanca } from './store.js';
import {
  iniciarSessao, pausarSessao, retomarSessao, adicionarTempo, finalizarSessao, descartarSessao,
  segundosLiquidos, marcarAvisado, MINUTOS_MAX, erroQuestoes, marcadosNaSessao, lancarNaSessao, tirarQuestoes, questoesDaSessao,
} from './actions.js';
import {
  cicloAtual, proximoBloco, proximoAssunto, disciplinasDe, assuntosDe, getDisciplina, getAssunto,
  corDisciplina, labelAssunto, nomeDisciplina, getConcurso, materiasDoCiclo, saldoDisciplina, modoCiclo, horasHojeSemana, segundosPorDia, sequencia,
} from './selectors.js';
import { Ring } from './charts.js';
import { Modal, Icon, Field, toast, ProgressBar, Deslizante, useVoltar, ehToque, avisoNaTela } from './ui.js';
import { semAnimacao, despedir, voarEmArco } from './movimento.js';
import { avisarSincronia } from './vinculosModal.js';
import { fmtClock, fmtHM, fmtDateShort, fmtPct, STATUS, isConcluido, norm, todayISO } from './utils.js';

/* ------------------------- Escolher o que estudar ------------------------- */

/** Leva a tela do modal até `el`, com o foco junto. Não mexe em nada se ele já está inteiro à vista. */
function rolarAte(el, focar = true) {
  const corpo = el?.closest('.modal-corpo');
  if (!corpo) return;
  if (focar) el.focus({ preventScroll: true }); // tira o foco da busca (fecha o teclado) e leva o leitor de tela junto
  const a = el.getBoundingClientRect();
  const c = corpo.getBoundingClientRect();
  if (a.top >= c.top && a.bottom <= c.bottom) return;
  corpo.scrollBy({ top: a.top - c.top - 12, behavior: semAnimacao() ? 'auto' : 'smooth' });
}

export function IniciarModal({ concursoId, preset, onClose }) {
  const ciclo = cicloAtual(concursoId);
  const disciplinas = disciplinasDe(concursoId);
  const materias = materiasDoCiclo(ciclo);
  const comSaldo = materias.filter((m) => m.saldo > 0);
  const saldoDe = (did) => (ciclo ? saldoDisciplina(ciclo, did) : 0);
  const blocoPreset = preset?.blocoId && ciclo?.blocos.find((b) => b.id === preset.blocoId && b.status !== 'feito');
  const bloco = blocoPreset || proximoBloco(ciclo);
  const sugestao = (did) => proximoAssunto(did, ciclo?.priorizaIncidencia)?.id || '';

  // 'bloco' = próximo bloco (ordem sugerida) · 'materia' = escolher matéria do ciclo · 'extra' = fora do ciclo · 'livre' = sem ciclo
  let modo0 = 'livre';
  if (ciclo) {
    if (blocoPreset) modo0 = 'bloco';
    else if (preset?.disciplinaId) modo0 = saldoDe(preset.disciplinaId) > 0 ? 'materia' : 'extra';
    else modo0 = modoCiclo(ciclo) === 'livre' || !bloco ? 'materia' : 'bloco';
  }
  const disc0 = preset?.disciplinaId || (modo0 === 'bloco' ? bloco?.disciplinaId : modo0 === 'materia' ? comSaldo[0]?.disciplinaId : null) || disciplinas[0]?.id || '';

  const duracaoPadrao = (m, did) => {
    if (m === 'bloco' && bloco) return Math.max(1, Math.round((bloco.duracaoMin * 60 - (bloco.segundosFeitos || 0)) / 60));
    if (m === 'materia') return Math.max(1, Math.min(ciclo.duracaoBlocoMin, Math.floor(saldoDe(did) / 60)));
    return ciclo?.duracaoBlocoMin || 50;
  };

  const [modo, setModo] = useState(modo0);
  const [discId, setDiscId] = useState(disc0);
  // Tópico pretendido: nada pré-escolhido (a não ser que venha do edital) — o usuário decide.
  const [assuntoId, setAssuntoId] = useState(preset?.assuntoId || '');
  const [duracao, setDuracao] = useState(() => duracaoPadrao(modo0, disc0));

  // No celular o tópico fica abaixo das matérias: quem toca numa matéria (aqui ou no Início) é levado até ele.
  const etapaMateria = useRef();
  const etapaTopico = useRef();
  const [irAoTopico, setIrAoTopico] = useState(preset?.disciplinaId ? 1 : 0);
  useEffect(() => {
    if (!irAoTopico || !ehToque()) return;
    const h = setTimeout(() => rolarAte(etapaTopico.current), irAoTopico === 1 ? 300 : 80); // na 1ª vez, espera o modal subir
    return () => clearTimeout(h);
  }, [irAoTopico]);

  const did = modo === 'bloco' && bloco ? bloco.disciplinaId : discId;
  const comLimite = modo === 'bloco' || modo === 'materia';
  const limiteSeg = comLimite ? saldoDe(did) : null;
  const limiteMin = comLimite ? Math.floor(limiteSeg / 60) : null;

  function escolher(m, id) {
    setModo(m);
    setDiscId(id);
    if (id !== discId) setAssuntoId(preset?.assuntoId && id === preset.disciplinaId ? preset.assuntoId : ''); // trocar só a aba mantém o tópico
    setDuracao(duracaoPadrao(m, id));
  }
  function tocarMateria(m, id) {
    if (id !== discId) escolher(m, id); // tocar de novo na mesma matéria não apaga o tópico nem a duração
    setIrAoTopico((n) => n + 2);
  }
  function trocarModo(m) {
    if (m === 'bloco') return escolher(m, bloco.disciplinaId);
    if (m === 'materia') return escolher(m, saldoDe(discId) > 0 ? discId : comSaldo[0]?.disciplinaId || '');
    return escolher(m, discId || disciplinas[0]?.id || '');
  }

  function iniciar() {
    if (!did) return toast('Escolha uma disciplina.', 'erro');
    let min = Number(duracao);
    if (!(min >= 1 && min <= MINUTOS_MAX)) return toast(`Informe a duração: de 1 a ${MINUTOS_MAX} minutos.`, 'erro');
    if (comLimite) {
      if (limiteSeg < 60) return toast('Essa matéria já atingiu o tempo máximo neste ciclo. Escolha outra.', 'erro');
      if (min > limiteSeg / 60) {
        min = limiteSeg / 60;
        toast(`Duração ajustada ao limite da matéria no ciclo (${fmtHM(limiteSeg)}).`);
      }
    }
    iniciarSessao({
      concursoId, disciplinaId: did, assuntoId: assuntoId || null,
      blocoId: modo === 'bloco' ? bloco.id : null,
      cicloId: comLimite ? ciclo.id : null,
      duracaoMin: min, limiteSeg: comLimite ? limiteSeg : null, foraDoCiclo: modo === 'extra',
    });
    pedirPermissaoNotificacao();
    prepararAudio();
    setUi({ sessaoMinimizada: false });
    onClose();
  }

  if (!disciplinas.length) {
    return html`<${Modal} title="Iniciar estudo" onClose=${onClose}>
      <p>Cadastre o edital (disciplinas e assuntos) antes de iniciar uma sessão.</p>
    <//>`;
  }

  const assuntos = assuntosDe(did);
  const opcoesMin = [25, 30, 50, 60, 90].filter((m) => limiteMin === null || m < limiteMin);

  return html`<${Modal} title="Iniciar estudo" onClose=${onClose} perguntar=${false}
    footer=${html`${did && html`<p class="resumo-inicio" aria-live="polite">${Number(duracao) > 0 ? `${duracao} min · ` : ''}${nomeDisciplina(did)} · <b>${assuntoId ? labelAssunto(getAssunto(assuntoId)) : 'Tópico livre'}</b></p>`}
      <button class="btn" onClick=${onClose}>Cancelar</button>
      <button class="btn btn-primario" onClick=${iniciar} disabled=${!did || (comLimite && limiteSeg < 60)}><${Icon} name="play" /> Começar</button>`}>
    ${ciclo && html`<${Deslizante} rotulo="O que estudar" valor=${modo} onChange=${trocarModo}
      opcoes=${[bloco && { v: 'bloco', rotulo: 'Próximo bloco' }, { v: 'materia', rotulo: 'Escolher matéria' }, { v: 'extra', rotulo: 'Fora do ciclo' }].filter(Boolean)} />`}

    <h3 class="etapa" ref=${etapaMateria} tabindex="-1">1. Matéria</h3>
    ${modo === 'bloco' && bloco && html`<div class="bloco-destaque" style=${{ '--cor': corDisciplina(bloco.disciplinaId) }}>
      <span class="sobretitulo">Ciclo ${ciclo.numero} · bloco ${bloco.posicao + 1} de ${ciclo.blocos.length} · ordem sugerida</span>
      <strong>${nomeDisciplina(bloco.disciplinaId)}</strong>
      <span class="texto-suave">${bloco.duracaoMin} min${bloco.segundosFeitos ? ` · ${fmtHM(bloco.segundosFeitos)} já feitos` : ''}</span>
    </div>`}

    ${modo === 'materia' && html`<div class="escolha-materias">
      ${materias.map((m) => html`<button type="button" key=${m.disciplinaId} disabled=${m.saldo < 60}
        class="materia-opcao ${discId === m.disciplinaId ? 'sel' : ''}" style=${{ '--cor': corDisciplina(m.disciplinaId) }}
        onClick=${() => tocarMateria('materia', m.disciplinaId)}>
        <span class="materia-nome"><span class="ponto-cor"></span>${nomeDisciplina(m.disciplinaId)}</span>
        <span class="materia-saldo">${m.saldo >= 60 ? html`restam <b>${fmtHM(m.saldo)}</b> de ${fmtHM(m.total)}` : html`<b class="txt-ok">limite atingido</b>`}</span>
        <${ProgressBar} value=${m.total ? m.feito / m.total : 0} cor="var(--cor)" />
      </button>`)}
    </div>`}

    ${(modo === 'extra' || modo === 'livre') && html`<${Field} label="Disciplina">
      <select value=${discId} onChange=${(e) => tocarMateria(modo, e.target.value)}>
        ${disciplinas.map((d) => html`<option value=${d.id}>${d.nome}</option>`)}
      </select>
    <//>
    ${modo === 'extra' && html`<p class="texto-suave pequeno">Estudo extra: as horas entram nas estatísticas, mas <b>não contam no ciclo</b>.</p>`}`}

    ${did && html`<div class="campo etapa-topico" ref=${etapaTopico} tabindex="-1" role="group" aria-label=${`Tópico de ${nomeDisciplina(did)}`}>
      <h3 class="etapa">2. Tópico <small>opcional</small></h3>
      ${modo === 'materia' && html`<div class="etapa-materia" style=${{ '--cor': corDisciplina(did) }}>
        <span class="materia-nome"><span class="ponto-cor"></span>${nomeDisciplina(did)}</span>
        <button type="button" class="btn-link" onClick=${() => rolarAte(etapaMateria.current)}>Trocar matéria</button>
      </div>`}
      <span class="campo-label">Qual tópico você pretende estudar?</span>
      <${EscolhaTopico} key=${did} assuntos=${assuntos} valor=${assuntoId} onChange=${setAssuntoId} sugeridoId=${sugestao(did)} />
      <span class="campo-dica">No fim da sessão você confirma o que estudou e pode marcar outros assuntos do edital.</span>
    </div>
    <h3 class="etapa">3. Duração</h3>
    <${Field} label="Duração (minutos)" hint=${comLimite ? `Máximo desta matéria no ciclo: ${fmtHM(limiteSeg)}. O temporizador não passa disso.` : ''}>
      <div class="chips">
        ${opcoesMin.map((m) => html`<button type="button" class="chip ${Number(duracao) === m ? 'ativo' : ''}" onClick=${() => setDuracao(m)}>${m}</button>`)}
        ${comLimite && limiteMin >= 1 && html`<button type="button" class="chip ${Number(duracao) === limiteMin ? 'ativo' : ''}" onClick=${() => setDuracao(limiteMin)}>Tudo · ${fmtHM(limiteMin * 60)}</button>`}
        <input type="number" inputmode="numeric" min="1" max=${limiteMin || 600} class="input-curto" value=${duracao} onInput=${(e) => setDuracao(e.target.value)} />
      </div>
    <//>`}
  <//>`;
}

/**
 * Lista de tópicos (escolha única) com busca quando a lista é longa. `livre` é a opção sem tópico (valor '');
 * com valor null, nada está escolhido ainda.
 */
function EscolhaTopico({ assuntos, valor, onChange, sugeridoId, livre = ['Tópico livre', 'decido durante o estudo'] }) {
  const [busca, setBusca] = useState('');
  const lista = useRef();
  // Quem vem do edital já traz o tópico escolhido: numa lista longa, ele precisa aparecer
  useEffect(() => {
    const sel = valor && lista.current?.querySelector('.sel');
    if (sel) lista.current.scrollTop += sel.getBoundingClientRect().top - lista.current.getBoundingClientRect().top - 8;
  }, []);
  if (!assuntos.length) return html`<p class="texto-suave pequeno">Esta disciplina ainda não tem assuntos cadastrados — a sessão fica como tópico livre.</p>`;
  const termo = norm(busca);
  const visiveis = assuntos.filter((a) => !termo || norm(labelAssunto(a)).includes(termo) || a.id === valor);
  return html`<div class="escolha-topico">
    ${assuntos.length > 8 && html`<input class="busca-topico" placeholder="Buscar tópico…" value=${busca} onKeyDown=${(e) => e.key === 'Enter' && e.preventDefault()} onInput=${(e) => setBusca(e.target.value)} />`}
    <div class="lista-topicos ${termo ? 'buscando' : ''}" role="radiogroup" aria-label="Tópico" ref=${lista}>
      <button type="button" role="radio" aria-checked=${valor === ''} class="topico-opcao topico-livre ${valor === '' ? 'sel' : ''}" onClick=${() => onChange('')}>
        <span class="radio-marca"></span>
        <span class="topico-texto"><b>${livre[0]}</b> <small class="texto-suave">· ${livre[1]}</small></span>
      </button>
      ${visiveis.map((a) => html`<button type="button" role="radio" key=${a.id} aria-checked=${valor === a.id}
        class="topico-opcao ${valor === a.id ? 'sel' : ''}" onClick=${() => onChange(a.id)}>
        <span class="radio-marca"></span>
        <span class="topico-texto">${labelAssunto(a)}</span>
        ${a.id === sugeridoId && html`<span class="badge badge-primaria">sugerido</span>`}
        ${isConcluido(a.status) && html`<span class="badge">✓ ${STATUS[a.status]}</span>`}
      </button>`)}
      ${termo && !visiveis.some((a) => a.id !== valor) && html`<p class="texto-suave pequeno sem-topico">Nenhum tópico encontrado com “${busca.trim()}”.</p>`}
    </div>
  </div>`;
}

// Âmbar e verde: as cores que "em andamento" e "concluído" já têm no edital
const RESPOSTAS_TERMINOU = [
  { v: false, rotulo: 'Ainda não', icone: 'clock', tom: 'andamento' },
  { v: true, rotulo: 'Sim, terminei', icone: 'check', tom: 'ok' },
];

/** Estudar não é terminar: o tempo conta nos dois casos, e só "Sim, terminei" conclui o assunto no edital. */
function PerguntaTerminou({ a, terminou, onResponder, explicar }) {
  return html`<div class="terminou">
    <span>Terminou este assunto?</span>
    <${Deslizante} rotulo=${`Terminou ${labelAssunto(a)}?`} valor=${terminou} onChange=${onResponder} opcoes=${RESPOSTAS_TERMINOU} />
    ${explicar && html`<small class="texto-suave" role="status" key=${String(terminou)}>${terminou ? 'O tempo conta e o assunto fica concluído no edital.' : 'O tempo conta e o assunto fica em andamento.'}</small>`}
  </div>`;
}

/** Lista de assuntos com caixa "estudei" e, para os marcados, "terminou este assunto?". */
function ChecklistAssuntos({ assuntos, sel, onMarcar, terminouDe, onTerminou }) {
  const [busca, setBusca] = useState('');
  const termo = norm(busca);
  const visiveis = assuntos.filter((a) => !termo || norm(labelAssunto(a)).includes(termo) || sel.includes(a.id));
  return html`<div>
    ${assuntos.length > 8 && html`<input class="busca-topico" placeholder="Buscar assunto…" value=${busca} onInput=${(e) => setBusca(e.target.value)} />`}
    <div class="lista-check">
      ${visiveis.map((a) => html`<${LinhaAssunto} key=${a.id} a=${a} marcado=${sel.includes(a.id)} onMarcar=${() => onMarcar(a.id)}
        terminou=${terminouDe(a)} onTerminou=${(v) => onTerminou(a.id, v)} />`)}
      ${!visiveis.length && html`<p class="texto-suave pequeno">Nenhum assunto encontrado.</p>`}
    </div>
  </div>`;
}

function LinhaAssunto({ a, marcado, onMarcar, terminou, onTerminou, rotulo, explicar }) {
  return html`<div class="linha-check ${marcado ? 'sel' : ''}">
    <label class="check">
      <input type="checkbox" checked=${marcado} onChange=${onMarcar} />
      <span>${rotulo || labelAssunto(a)} <small class="texto-suave">· ${STATUS[a.status]}</small></span>
    </label>
    ${marcado && !isConcluido(a.status) && html`<${PerguntaTerminou} a=${a} terminou=${terminou} onResponder=${onTerminou} explicar=${explicar} />`}
  </div>`;
}

/* ------------------------------ Avisos ------------------------------ */

function pedirPermissaoNotificacao() {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
}

let audioCtx;
/** No celular o som só toca se o áudio for liberado durante um toque: chamado ao começar/retomar a sessão. */
function prepararAudio() {
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
  } catch {}
}

export function tocarAlarme() {
  try {
    prepararAudio();
    const t0 = audioCtx.currentTime;
    [0, 0.35, 0.7].forEach((dt, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = i === 2 ? 1046 : 880;
      g.gain.setValueAtTime(0.0001, t0 + dt);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.3);
      o.connect(g).connect(audioCtx.destination);
      o.start(t0 + dt);
      o.stop(t0 + dt + 0.32);
    });
  } catch {}
}

function avisarFim(s, limite = false) {
  tocarAlarme();
  const nome = nomeDisciplina(s.disciplinaId);
  const [titulo, corpo] = limite
    ? ['Limite da matéria no ciclo ⏱', `${nome}: você atingiu o tempo máximo desta matéria no ciclo. Finalize e estude outra matéria.`]
    : ['Bloco concluído! ⏱', `${nome}: tempo do bloco encerrado. Finalize e registre o que estudou.`];
  if ('Notification' in window && Notification.permission === 'granted') {
    const opcoes = { body: corpo, icon: 'icons/icon-192.png', tag: 'zera-edital-sessao' };
    // No celular (Android e iPhone) só o service worker pode mostrar notificações.
    Promise.resolve(navigator.serviceWorker?.getRegistration())
      .then((reg) => (reg?.active ? reg.showNotification(titulo, opcoes) : new Notification(titulo, opcoes)))
      .catch(() => {});
  }
}

/* ---------------------------- Relógio global ---------------------------- */

/**
 * Mantém o título da aba e o aviso de fim de bloco, mesmo com a sessão minimizada. Não redesenha nada: quem mostra o
 * tempo usa useSegundos. Redesenhar o app inteiro a cada meio segundo travava o celular.
 */
export function useRelogioSessao() {
  const s = store.data.sessaoAtiva;
  useEffect(() => {
    if (!s) {
      document.title = 'Zera Edital';
      return;
    }
    let dia = todayISO();
    const h = setInterval(() => {
      const atual = store.data.sessaoAtiva;
      if (!atual) return;
      if (dia !== todayISO()) { // virou o dia: "hoje" e "nesta semana" mudaram nas telas abertas
        dia = todayISO();
        avisarMudanca();
      }
      const seg = segundosLiquidos(atual);
      if (atual.limiteSeg && !atual.avisadoLimite && seg >= atual.limiteSeg) {
        avisarFim(atual, true);
        marcarAvisado('avisadoLimite');
        marcarAvisado('avisado');
      } else if (!atual.avisado && seg >= atual.alvoSeg) {
        avisarFim(atual);
        marcarAvisado();
      }
      const resta = atual.alvoSeg - seg;
      document.title = `${atual.pausadoEm ? '⏸' : '▶'} ${resta >= 0 ? fmtClock(resta) : '+' + fmtClock(-resta)} · ${nomeDisciplina(atual.disciplinaId)}`;
    }, 500);
    return () => clearInterval(h);
  }, [s?.id]);
}

/** Redesenha só o componente que o usa, uma vez por segundo, no instante em que o número do relógio muda. Pausado, não redesenha. */
function useSegundos(s) {
  const [, tick] = useState(0);
  const andando = !!s && !s.pausadoEm;
  useEffect(() => {
    if (!andando) return;
    let h;
    const marcar = () => {
      const atual = store.data.sessaoAtiva;
      const passou = atual ? segundosLiquidos(atual) % 1 : 0;
      h = setTimeout(() => {
        tick((n) => n + 1);
        marcar();
      }, (1 - passou) * 1000 + 15);
    };
    marcar();
    return () => clearTimeout(h);
  }, [s?.id, andando]);
}

/* --------------------------- Tela do temporizador --------------------------- */

/**
 * Fica dentro da tela do relógio só para ver ela sair. Minimizando, o anel voa em arco até a pílula, para a pessoa ver
 * onde o relógio foi parar; ao cancelar ou salvar, a tela só se apaga.
 */
function SaidaDoRelogio({ tela }) {
  useLayoutEffect(() => {
    const el = tela.current;
    return () => {
      const anel = ui.sessaoMinimizada && store.data.sessaoAtiva ? el.querySelector('.anel') : null;
      const copia = anel && { getBoundingClientRect: () => rect, cloneNode: () => clone };
      const rect = anel?.getBoundingClientRect();
      const clone = anel?.cloneNode(true);
      despedir(el, { quadros: { opacity: 0 }, dentro: anel ? { '.anel': { opacity: 0 } } : {}, duracao: 180 });
      if (copia) requestAnimationFrame(() => voarEmArco(copia, document.querySelector('.pilula-sessao'), { escala: 0.12 }));
    };
  }, []);
  return null;
}

export function SessaoOverlay() {
  const s = store.data.sessaoAtiva;
  const [foco, setFoco] = useState(false);
  const ref = useRef();
  useSegundos(s);
  // Guarda de qual sessão é a janela: se ela acabar em outro aparelho, a janela não reabre na próxima
  const [lancando, setLancando] = useState(null);
  // O relógio redesenha a cada segundo; a janela, só quando os lançamentos mudam
  const lancadas = questoesDaSessao(s?.id);
  const janelaQuestoes = useMemo(() => s && lancando === s.id && html`<${LancarQuestoes} sessao=${s} onClose=${() => setLancando(null)} />`, [lancando, s?.id, lancadas.map((q) => `${q.id}|${q.assuntoId}`).join()]);
  useVoltar(!!s && !ui.sessaoMinimizada, () => setUi({ sessaoMinimizada: true })); // Voltar minimiza; o tempo continua
  if (!s) return null;
  const seg = segundosLiquidos(s);
  const resta = s.alvoSeg - seg;
  const pausado = !!s.pausadoEm;
  const disc = getDisciplina(s.disciplinaId);
  const assunto = s.assuntoId && getAssunto(s.assuntoId);
  const ciclo = s.cicloId && store.data.ciclos.find((c) => c.id === s.cicloId);
  const bloco = ciclo?.blocos.find((b) => b.id === s.blocoId);

  if (ui.sessaoMinimizada && !ui.finalizar) {
    return html`<button class="pilula-sessao ${pausado ? 'pausado' : ''}" onClick=${() => setUi({ sessaoMinimizada: false })}>
      <span class="ponto-vivo"></span>
      <span class="pilula-tempo">${resta >= 0 ? fmtClock(resta) : '+' + fmtClock(-resta)}</span>
      <span class="pilula-nome">${disc?.nome}</span>
    </button>`;
  }

  async function alternarFoco() {
    const novo = !foco;
    setFoco(novo);
    try {
      if (novo && !document.fullscreenElement) await document.documentElement.requestFullscreen?.(); // a página toda: os avisos ficam fora da tela do relógio
      if (!novo && document.fullscreenElement) await document.exitFullscreen();
    } catch {}
  }

  function cancelar() {
    if (!confirm(`Cancelar esta sessão? O tempo não será registrado em lugar nenhum.${avisoQuestoesFicam(lancadas)}`)) return;
    descartarSessao();
    setUi({ finalizar: false, sessaoMinimizada: false });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    toast(lancadas.length ? 'Sessão cancelada. As questões lançadas continuam na aba Questões.' : 'Sessão cancelada. Nada foi registrado.');
  }

  const progresso = Math.min(1, seg / s.alvoSeg);
  const acabou = resta <= 0;
  const noLimite = !!s.limiteSeg && seg >= s.limiteSeg;
  const podeAdicionar = !s.limiteSeg || s.alvoSeg < s.limiteSeg;

  return html`<div class="sessao ${foco ? 'sessao-foco' : ''}" ref=${ref} style=${{ '--cor-disc': corDisciplina(s.disciplinaId) }}>
    <header class="sessao-topo">
      <button class="btn-icone" onClick=${() => setUi({ sessaoMinimizada: true })} title="Minimizar (o tempo continua)" aria-label="Minimizar">
        <${Icon} name="chevronDown" size=${22} />
      </button>
      <div class="sessao-titulo">
        <span class="sobretitulo">${bloco ? `Ciclo ${ciclo.numero} · bloco ${bloco.posicao + 1}/${ciclo.blocos.length}` : ciclo ? `Ciclo ${ciclo.numero} · escolha livre` : s.foraDoCiclo ? 'Fora do ciclo' : 'Estudo livre'}</span>
        <strong>${disc?.nome ?? 'Disciplina removida'}</strong>
        ${assunto
          ? html`<span class="texto-suave"><span class="rotulo-topico">Pretendo estudar</span> ${labelAssunto(assunto)}</span>`
          : html`<span class="texto-suave">Tópico livre · você marca o que estudou ao finalizar</span>`}
      </div>
      <button class="btn-icone" onClick=${alternarFoco} title="Modo foco" aria-label="Modo foco">
        <${Icon} name=${foco ? 'minimize' : 'maximize'} size=${20} />
      </button>
    </header>

    <div class="sessao-relogio">
      <${Ring} progress=${progresso} size=${foco ? 380 : 300} cor=${acabou ? 'var(--ok)' : 'var(--primaria)'}>
        <span class="relogio-estado ${pausado ? 'pausado' : acabou ? 'ok' : ''}">${pausado ? 'Pausado' : noLimite ? 'Limite da matéria' : acabou ? 'Tempo concluído' : 'Estudando'}</span>
        <span class="relogio-tempo">${resta >= 0 ? fmtClock(resta) : '+' + fmtClock(-resta)}</span>
        <span class="relogio-sub">${fmtClock(seg)} líquidos de ${fmtClock(s.alvoSeg)}</span>
        ${s.limiteSeg && html`<span class="relogio-sub">máx. no ciclo: ${fmtHM(s.limiteSeg)}</span>`}
      <//>
    </div>

    ${noLimite && html`<div class="alerta alerta-aviso aviso-limite">
      <b>Você atingiu o tempo máximo de ${disc?.nome} neste ciclo (${fmtHM(s.limiteSeg)}).</b>${' '}
      Finalize e passe para outra matéria — o tempo a mais não conta no ciclo.
    </div>`}

    <div class="sessao-controles">
      <button class="btn btn-redondo btn-cancelar" onClick=${cancelar} title="Cancelar sessão (não registra o tempo)" aria-label="Cancelar sessão">
        <${Icon} name="x" size=${22} />
      </button>
      <button class="btn btn-redondo" onClick=${() => adicionarTempo(5)} disabled=${!podeAdicionar}
        title=${podeAdicionar ? 'Adicionar 5 minutos' : 'Limite da matéria no ciclo atingido'}><span>+5</span></button>
      ${pausado
        ? html`<button class="btn btn-primario btn-grande" onClick=${() => { prepararAudio(); retomarSessao(); }}><${Icon} name="play" size=${22} /> Retomar</button>`
        : html`<button class="btn btn-grande" onClick=${pausarSessao}><${Icon} name="pause" size=${22} /> Pausar</button>`}
      <button class="btn btn-redondo btn-finalizar" onClick=${() => { if (!pausado) pausarSessao(); setUi({ finalizar: true }); }} title="Finalizar sessão" aria-label="Finalizar sessão">
        <${Icon} name="check" size=${22} />
      </button>
    </div>
    <button class="btn sessao-questoes" onClick=${() => setLancando(s.id)}>
      <${Icon} name="checkbox" size=${18} /> Lançar questões${lancadas.length ? html` <small class="texto-suave">· ${resumoQuestoes(lancadas)}</small>` : ''}
    </button>
    <p class="sessao-dica texto-suave pequeno">Pausas não contam como hora líquida. Pode fechar ou trocar de aba: o tempo é calculado pelo horário de início.</p>

    <${SaidaDoRelogio} tela=${ref} />
    ${!ui.finalizar && janelaQuestoes}
    ${ui.finalizar && html`<${FinalizarModal} sessao=${s} bloco=${bloco} onClose=${() => setUi({ finalizar: false })} />`}
  </div>`;
}

/* -------------------------------- Fecho -------------------------------- */

const TEMPO_FECHO = 5000;

/** O fim da sessão é o que fica na memória (regra de pico e fim): mostra o que a pessoa conquistou e some sozinho. */
export function FechoSessao({ fecho }) {
  const [parado, setParado] = useState(false);
  const ref = useRef();
  const fechar = () => ui.fecho === fecho && setUi({ fecho: null });
  useVoltar(true, fechar);
  useEffect(() => {
    if (parado) return;
    const h = setTimeout(fechar, TEMPO_FECHO);
    return () => clearTimeout(h);
  }, [parado]);
  useLayoutEffect(() => {
    const el = ref.current;
    const quem = document.activeElement;
    el.querySelector('.btn').focus({ preventScroll: true });
    const onKey = (e) => e.key === 'Escape' && fechar();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (quem?.isConnected) quem.focus?.({ preventScroll: true });
      despedir(el, { dentro: { '.fecho': { opacity: 0, transform: 'scale(0.96)' } }, duracao: 180 });
    };
  }, []);
  const { hoje } = horasHojeSemana(fecho.concursoId);
  const dias = sequencia(fecho.concursoId);
  return html`<div class="fecho-fundo" ref=${ref} onClick=${fechar}>
    <div class="fecho card" role="dialog" aria-label="Sessão registrada" onPointerEnter=${(e) => e.pointerType === 'mouse' && setParado(true)} onPointerLeave=${() => setParado(false)}>
      <svg class="fecho-anel" viewBox="0 0 100 100" width="112" height="112" aria-hidden="true">
        <circle cx="50" cy="50" r="42" class="fecho-trilho" />
        <circle cx="50" cy="50" r="42" class="fecho-arco" pathLength="100" transform="rotate(-90 50 50)" />
        <path d="M32 52l13 13 24-28" class="fecho-visto" pathLength="100" />
      </svg>
      <span class="sobretitulo">Sessão registrada${fecho.ciclo ? html` · <span class="txt-ok">ciclo ${fecho.ciclo} completo</span>` : ''}</span>
      <strong class="fecho-tempo">${fmtHM(fecho.segundos)}</strong>
      <span class="texto-suave">${nomeDisciplina(fecho.disciplinaId)}${fecho.terminados ? html` · <span class="txt-ok">${fecho.terminados === 1 ? '1 assunto terminado' : `${fecho.terminados} assuntos terminados`}</span>` : ''}</span>
      ${fecho.porDia?.length > 1 && html`<span class="texto-suave pequeno">Passou da meia-noite: ${fecho.porDia.map(([d, seg]) => `${fmtHM(seg)} em ${fmtDateShort(d)}`).join(' e ')}</span>`}
      <p class="fecho-resumo">Hoje: <b>${fmtHM(hoje)}</b>${dias > 1 ? html` · <b>${dias} dias</b> seguidos` : ''}</p>
      <button type="button" class="btn">Continuar</button>
    </div>
  </div>`;
}

/* ------------------------------ Finalizar ------------------------------ */

/** Um assunto marcado no edital com o relógio ligado: foi estudo desta sessão, só uma atualização ou um engano? */
function MarcadoNaSessao({ assunto, antes, daMateria, resposta, onResponder, terminou, onTerminou }) {
  const opcoes = daMateria
    ? [{ v: 'estudei', rotulo: 'Estudei agora' }, { v: 'manter', rotulo: 'Só marquei' }, { v: 'desfazer', rotulo: 'Foi sem querer', tom: 'perigo' }]
    : [{ v: 'manter', rotulo: 'Manter marcado' }, { v: 'desfazer', rotulo: 'Foi sem querer', tom: 'perigo' }];
  return html`<div class="marcado-sessao">
    <p>${!daMateria && html`<span class="texto-suave">${nomeDisciplina(assunto.disciplinaId)}:</span> `}<b>${labelAssunto(assunto)}</b> <small class="texto-suave">· ${STATUS[assunto.status]}</small></p>
    <${Deslizante} rotulo=${labelAssunto(assunto)} valor=${resposta} onChange=${onResponder} opcoes=${opcoes} />
    ${resposta === 'estudei' && !isConcluido(antes) && html`<${PerguntaTerminou} a=${assunto} terminou=${terminou} onResponder=${onTerminou} explicar />`}
  </div>`;
}

const EM_BRANCO = { feitas: '', acertos: '' };
const temValor = (l) => !!l && (l.feitas !== '' || l.acertos !== '');
const somar = (linhas) => {
  const com = linhas.filter(temValor);
  if (!com.length) return EM_BRANCO;
  const total = (k) => String(com.reduce((t, l) => t + (Number(l[k]) || 0), 0));
  return { feitas: total('feitas'), acertos: total('acertos') };
};
/** Mensagem de erro de uma linha, ou null. Em branco vale: não houve questões. */
const erroDaLinha = (l) => (Number(l.feitas) || Number(l.acertos) ? erroQuestoes(Number(l.feitas), Number(l.acertos)) : null);

const MODOS_QUESTOES = [{ v: 'assunto', rotulo: 'Por assunto' }, { v: 'total', rotulo: 'Só o total' }];

/**
 * Questões da sessão. Com um assunto (ou nenhum) há um lançamento só; com dois ou mais, cada assunto tem a sua linha e
 * quem não separou pode lançar só o total. O que foi digitado é guardado por assunto: desmarcar e marcar de novo, ou
 * trocar de modo, não apaga nada.
 */
function useQuestoes(estudados) {
  const [modo, setModo] = useState(null); // só o que a pessoa escolheu
  const [linhas, setLinhas] = useState({}); // assuntoId → { feitas, acertos }
  const [geral, setGeral] = useState(null); // null: a pessoa não mexeu no total, que então é a soma das linhas
  const [conferir, setConferir] = useState(false); // os erros só aparecem depois de tentar salvar

  const varios = estudados.length > 1;
  const linhaDe = (a) => linhas[a.id] || EM_BRANCO;
  // Quem digitou o total antes de marcar os assuntos continua vendo o total
  const porAssunto = varios ? (modo ? modo === 'assunto' : !temValor(geral)) : estudados.length > 0 && (geral === null || modo === 'assunto');
  const soma = somar(estudados.length ? estudados.map(linhaDe) : Object.values(linhas));
  const total = modo === 'assunto' && temValor(soma) ? soma : geral ?? soma; // quem separou e desmarcou tudo vê a soma, não um total antigo
  const soltarTotalVazio = () => setGeral((g) => (temValor(g) ? g : null)); // apagado, o total volta a ser a soma
  function mudarLinha(id, v) {
    setLinhas((l) => ({ ...l, [id]: { ...EM_BRANCO, ...l[id], ...v } }));
    soltarTotalVazio();
  }
  function mudarTotal(v) {
    setGeral({ ...total, ...v });
    setModo(varios ? 'total' : null); // apagar para digitar de novo não troca a tela no meio, e o total não some ao marcar assuntos
  }
  const itens = porAssunto
    ? estudados.map((a) => ({ assunto: a, valor: linhaDe(a), mudar: (v) => mudarLinha(a.id, v) }))
    : [{ assunto: varios ? null : estudados[0] || null, valor: total, mudar: mudarTotal }];
  return {
    varios, porAssunto, itens, conferir,
    setModo(m) {
      setModo(m);
      soltarTotalVazio();
    },
    soma: somar(itens.map((i) => i.valor)),
    /** Lançamentos prontos para salvar, ou null se algum tem erro (que passa a aparecer na linha). */
    fechar(fonte) {
      if (itens.some((i) => erroDaLinha(i.valor))) {
        setConferir(true);
        return null;
      }
      return itens.filter((i) => Number(i.valor.feitas) > 0)
        .map((i) => ({ assuntoId: i.assunto?.id ?? null, feitas: Number(i.valor.feitas), acertos: Number(i.valor.acertos), fonte }));
    },
  };
}

function CamposQuestoes({ item, erro }) {
  const campo = (k, rotulo) => html`<${Field} label=${rotulo}>
    <input type="number" inputmode="numeric" min="0" aria-invalid=${erro ? 'true' : undefined} value=${item.valor[k]} onInput=${(e) => item.mudar({ [k]: e.target.value })} />
  <//>`;
  return html`${campo('feitas', 'Feitas')}${campo('acertos', 'Acertos')}`;
}

function QuestoesDaSessao({ q, fonte, onFonte, titulo }) {
  const campoFonte = html`<${Field} label="Fonte / banca" key="fonte"><input value=${fonte} onInput=${(e) => onFonte(e.target.value)} /><//>`;
  const erroDe = (i) => (q.conferir ? erroDaLinha(i.valor) : null);
  const lista = q.varios && q.porAssunto;
  const { feitas, acertos } = q.soma;
  return html`<div class="questoes-sessao" tabindex="-1">
    <div class="questoes-topo">
      <h3 class="subtitulo">${titulo}</h3>
      ${q.varios && html`<${Deslizante} rotulo="Como lançar as questões" valor=${q.porAssunto ? 'assunto' : 'total'} onChange=${q.setModo} opcoes=${MODOS_QUESTOES} />`}
    </div>
    ${lista
      ? html`<p class="texto-suave pequeno">Deixe em branco o assunto em que você não fez questões.</p>
        <div class="questoes-lista">
          ${q.itens.map((i) => {
            const erro = erroDe(i);
            const n = Number(i.valor.feitas);
            return html`<div class="questoes-linha" key=${i.assunto.id} role="group" aria-label=${`Questões de ${labelAssunto(i.assunto)}`}>
              <span class="questoes-nome">${labelAssunto(i.assunto)}</span>
              <${CamposQuestoes} item=${i} erro=${erro} />
              <span class="questoes-pct">${n > 0 && !erroDaLinha(i.valor) ? fmtPct(Number(i.valor.acertos) / n) : ''}</span>
              ${erro && html`<p class="erro-msg" role="alert">${erro}</p>`}
            </div>`;
          })}
        </div>
        ${Number(feitas) > 0 && !q.itens.some((i) => erroDaLinha(i.valor)) && html`<p class="questoes-soma pequeno">Total: <b>${feitas}</b> ${feitas === '1' ? 'questão' : 'questões'} · <b>${acertos}</b> ${acertos === '1' ? 'acerto' : 'acertos'} · <b>${fmtPct(Number(acertos) / Number(feitas))}</b></p>`}
        ${campoFonte}`
      : html`<div class="grade-form grade-3"><${CamposQuestoes} item=${q.itens[0]} erro=${erroDe(q.itens[0])} />${campoFonte}</div>
        ${q.varios && html`<p class="texto-suave pequeno">O total fica registrado só na disciplina, sem separar por assunto.</p>`}
        ${erroDe(q.itens[0]) && html`<p class="erro-msg" role="alert">${erroDe(q.itens[0])}</p>`}`}
  </div>`;
}

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const resumoQuestoes = (lista) => {
  const total = (k) => lista.reduce((t, q) => t + q[k], 0);
  return `${contar(total('feitas'), 'questão', 'questões')}, ${contar(total('acertos'), 'acerto', 'acertos')}`;
};

const avisoQuestoesFicam = (lista) => (lista.length ? ` O que você já lançou (${resumoQuestoes(lista)}) continua na aba Questões.` : '');

/**
 * Exclui um lançamento de questões e oferece Desfazer. Excluindo outro com o aviso ainda na tela, o Desfazer devolve todos.
 * `aoDesfazer` (opcional) roda junto com a volta deste.
 */
export function excluirComDesfazer(id, aoDesfazer) {
  const devolver = tirarQuestoes(id);
  const lote = [...(avisoNaTela()?.acao?.lote || []), () => { devolver(); aoDesfazer?.(); }];
  toast(lote.length > 1 ? `${lote.length} lançamentos excluídos.` : 'Lançamento excluído.', 'ok', {
    lote, rotulo: 'Desfazer', descricao: lote.length > 1 ? 'Devolver os lançamentos' : 'Devolver o lançamento',
    fazer: () => [...lote].reverse().forEach((f) => f()), // do último para o primeiro: cada um volta ao seu lugar
  });
}

/** O que já foi lançado com o relógio ligado, com a opção de tirar o que saiu errado. */
function QuestoesLancadas({ lista, titulo, nota, onTirar }) {
  const ref = useRef();
  function tirar(q) {
    const janela = ref.current.closest('.modal');
    const aoDesfazer = onTirar?.(q);
    excluirComDesfazer(q.id, aoDesfazer);
    setTimeout(() => (ref.current || janela)?.focus({ preventScroll: true }), 0); // a lixeira tocada some: o foco fica por perto
  }
  return html`<div class="lancadas" ref=${ref} tabindex="-1" role="group" aria-label=${titulo}>
    <p class="lancadas-titulo">${titulo} <span class="texto-suave">· ${resumoQuestoes(lista)}</span>${nota && html`<small class="texto-suave">${nota}</small>`}</p>
    <ul>
      ${lista.map((q) => {
        const a = q.assuntoId && getAssunto(q.assuntoId);
        const nome = a ? labelAssunto(a) : 'Matéria inteira';
        return html`<li key=${q.id}>
          <span class="lancadas-nome">${nome}</span>
          <span class="lancadas-valor"><b>${q.acertos}</b> de <b>${q.feitas}</b> · ${fmtPct(q.acertos / q.feitas)}</span>
          <button type="button" class="btn-icone btn-icone-p" title="Excluir" aria-label=${`Excluir ${contar(q.feitas, 'questão', 'questões')} de ${nome}`} onClick=${() => tirar(q)}><${Icon} name="trash" size=${15} /></button>
        </li>`;
      })}
    </ul>
  </div>`;
}

/** Lançar questões sem parar o relógio. O tópico vem escolhido quando dá para saber qual é; no tópico livre, a pessoa diz. */
function LancarQuestoes({ sessao, onClose }) {
  const assuntos = assuntosDe(sessao.disciplinaId);
  const lancadas = questoesDaSessao(sessao.id);
  const ultima = lancadas.at(-1);
  const existe = (id) => assuntos.some((a) => a.id === id);
  const [topico, setTopico] = useState(() => { // null: falta escolher; '': matéria inteira
    if (!assuntos.length) return '';
    if (ultima) return existe(ultima.assuntoId) ? ultima.assuntoId : '';
    return existe(sessao.assuntoId) ? sessao.assuntoId : null;
  });
  const [trocando, setTrocando] = useState(false);
  const falta = () => topico === null || (topico !== '' && !getAssunto(topico)); // ou foi excluído em outro aparelho
  const escolhendo = trocando || falta();
  const [v, setV] = useState(EM_BRANCO);
  const [fonte, setFonte] = useState(ultima?.fonte ?? (getConcurso(sessao.concursoId)?.banca || ''));
  const [erro, setErro] = useState('');
  const form = useRef();
  const salvo = useRef(false);

  function escolher(id) {
    setTopico(id);
    setTrocando(false);
    setErro('');
    // A lista some: o foco segue para o próximo passo. No toque, focar um campo abriria o teclado sem pedir
    setTimeout(() => form.current?.querySelector(ehToque() ? '.topico-escolhido' : 'input[type=number]')?.focus(), 0);
  }
  function trocar() {
    setTrocando(true);
    setTimeout(() => form.current?.querySelector('.topico-opcao.sel')?.focus(), 0);
  }
  function salvar(e) {
    e.preventDefault();
    if (salvo.current) return; // toque duplo
    if (falta()) return setErro('Escolha de qual tópico são as questões.');
    const q = { assuntoId: topico || null, feitas: Number(v.feitas), acertos: Number(v.acertos), fonte: fonte.trim() };
    const erroQ = erroQuestoes(q.feitas, q.acertos);
    if (erroQ) return setErro(erroQ);
    salvo.current = true;
    lancarNaSessao(q);
    toast(`${contar(q.feitas, 'questão lançada', 'questões lançadas')} (${fmtPct(q.acertos / q.feitas)} de acerto).`);
    onClose();
  }

  const nome = topico && !falta() ? labelAssunto(getAssunto(topico)) : 'Matéria inteira';
  return html`<${Modal} title="Lançar questões" onClose=${onClose}
    footer=${html`<button type="button" class="btn" data-fechar>Voltar ao relógio</button>
      <button type="submit" form="form-lancar" class="btn btn-primario"><${Icon} name="check" /> Lançar</button>`}>
    <form id="form-lancar" class="form-lancar" ref=${form} onSubmit=${salvar} noValidate>
      ${escolhendo
        ? html`<div class="campo" role="group" aria-label="Tópico das questões">
            <span class="campo-label">De qual tópico são as questões?</span>
            <${EscolhaTopico} assuntos=${assuntos} valor=${topico} onChange=${escolher} livre=${['Matéria inteira', 'questões misturadas']} />
            ${erro && falta() && html`<p class="erro-msg" role="alert">${erro}</p>`}
          </div>`
        : assuntos.length > 0 && html`<div class="topico-escolhido" tabindex="-1" style=${{ '--cor': corDisciplina(sessao.disciplinaId) }}>
            <span><small class="campo-label">Tópico</small><b>${nome}</b></span>
            <button type="button" class="btn-link" onClick=${trocar}>Trocar</button>
          </div>`}
      <div class="grade-form grade-3">
        <${CamposQuestoes} item=${{ valor: v, mudar: (novo) => { setV({ ...v, ...novo }); setErro(''); } }} erro=${!falta() && erro} />
        <${Field} label="Fonte / banca"><input value=${fonte} onInput=${(e) => setFonte(e.target.value)} /><//>
      </div>
      ${erro && !falta() && html`<p class="erro-msg" role="alert">${erro}</p>`}
      <p class="texto-suave pequeno">O relógio continua contando. Ao tocar em Lançar, as questões entram na hora na aba Questões e nas estatísticas.</p>
    </form>
    ${lancadas.length > 0 && html`<${QuestoesLancadas} lista=${lancadas} titulo="Já lançadas nesta sessão" />`}
  <//>`;
}

function FinalizarModal({ sessao, bloco, onClose }) {
  const seg = Math.round(segundosLiquidos(sessao));
  const assuntos = assuntosDe(sessao.disciplinaId);
  const conc = getConcurso(sessao.concursoId);
  // Quem lançou questões de um assunto com o relógio ligado o estudou: ele já vem marcado, para confirmar
  const lancadas = questoesDaSessao(sessao.id);
  const idsLancados = [...new Set(lancadas.map((q) => q.assuntoId))].filter((id) => id && id !== sessao.assuntoId && assuntos.some((a) => a.id === id));
  const [sel, setSel] = useState([...(sessao.assuntoId ? [sessao.assuntoId] : []), ...idsLancados]);
  const [terminou, setTerminou] = useState({}); // só o que a pessoa respondeu
  // Sem resposta, vale o que está no edital: quem marcou como concluído durante a sessão já disse que terminou
  const terminouDe = (a) => terminou[a.id] ?? isConcluido(a.status);
  const responderTerminou = (id, v) => setTerminou((t) => ({ ...t, [id]: v }));
  const [blocoFeito, setBlocoFeito] = useState(bloco ? (bloco.segundosFeitos || 0) + seg >= bloco.duracaoMin * 60 * 0.8 : false);
  const [minutos, setMinutos] = useState(Math.round(seg / 60));
  const [fonte, setFonte] = useState(conc?.banca || '');
  const [erro, setErro] = useState('');

  // O que já foi marcado no edital com o relógio ligado é confirmado à parte. De outra matéria não recebe o tempo
  // desta sessão: só fica marcado ou é desfeito.
  const marcados = marcadosNaSessao();
  const idsMarcados = new Set(marcados.map((m) => m.assunto.id));
  const daMateria = (a) => a.disciplinaId === sessao.disciplinaId;
  const [respostas, setRespostas] = useState({});
  const respostaDe = (a) => respostas[a.id] ?? (daMateria(a) ? 'estudei' : 'manter');
  const marcadosCom = (r) => marcados.filter((m) => respostaDe(m.assunto) === r).map((m) => m.assunto.id);
  const estudados = [...sel.filter((id) => !idsMarcados.has(id)), ...marcadosCom('estudei')];
  const questoes = useQuestoes(assuntos.filter((a) => estudados.includes(a.id)));

  const planejado = !idsMarcados.has(sessao.assuntoId) && assuntos.find((a) => a.id === sessao.assuntoId);
  const comQuestoes = assuntos.filter((a) => idsLancados.includes(a.id) && !idsMarcados.has(a.id));
  const demais = assuntos.filter((a) => a.id !== planejado?.id && !idsMarcados.has(a.id) && !comQuestoes.includes(a));
  const jaTemAssunto = !!planejado || comQuestoes.length > 0 || marcados.some((m) => daMateria(m.assunto));
  const [outros, setOutros] = useState(false);
  const [maisQuestoes, setMaisQuestoes] = useState(false);
  // Já lançou: os campos só abrem se tiver mais. Decidido ao abrir: retirar e desfazer não pode sumir com o que foi digitado
  const [perguntarMais] = useState(lancadas.length > 0);
  const camposQuestoes = useRef();
  useEffect(() => {
    if (maisQuestoes) rolarAte(camposQuestoes.current?.querySelector('.questoes-sessao'), ehToque()); // os campos nascem fora da vista
  }, [maisQuestoes]);
  // Excluído em outra aba ou aparelho com esta janela aberta: o assunto some da lista e não pode ficar marcado às escondidas
  const lancadosAntes = useRef(idsLancados);
  useEffect(() => {
    const sairam = lancadosAntes.current.filter((id) => !idsLancados.includes(id));
    lancadosAntes.current = idsLancados;
    if (sairam.length) setSel((atual) => atual.filter((id) => !sairam.includes(id)));
  }, [idsLancados.join()]);
  /** Sem nenhum lançamento, o assunto que só estava marcado por causa deles deixa de estar; desfazer marca de novo. */
  function aoTirar(q) {
    const id = q.assuntoId;
    if (!idsLancados.includes(id) || !sel.includes(id) || lancadas.some((x) => x.id !== q.id && x.assuntoId === id)) return undefined;
    setSel((atual) => atual.filter((x) => x !== id));
    return () => setSel((atual) => (atual.includes(id) ? atual : [...atual, id]));
  }

  function desmarcar(ids) {
    setSel(sel.filter((x) => !ids.includes(x)));
    setTerminou((t) => Object.fromEntries(Object.entries(t).filter(([id]) => !ids.includes(id))));
  }
  const marcar = (id) => (sel.includes(id) ? desmarcar([id]) : setSel([...sel, id]));
  function definirOutros(v) {
    setOutros(v);
    if (!v) desmarcar(demais.map((a) => a.id)); // "Não": desmarca os extras, mantém só o planejado
  }

  function salvar() {
    setErro('');
    const lancamentos = perguntarMais && !maisQuestoes ? [] : questoes.fechar(fonte);
    if (!lancamentos) return;
    const min = Number(minutos);
    const editou = min !== Math.round(seg / 60);
    if (String(minutos).trim() === '' || !(min >= 0)) return setErro('Informe o tempo líquido, em minutos.');
    if (editou && min > MINUTOS_MAX) return setErro(`O tempo líquido vai até ${MINUTOS_MAX} minutos (24 horas).`);
    // Usa o tempo exato do relógio se não foi editado
    const segundosAjustados = editou ? min * 60 : seg;
    const terminados = assuntos.filter((a) => estudados.includes(a.id) && terminouDe(a)).map((a) => a.id);
    const sincronizados = finalizarSessao({
      assuntoIds: estudados, concluirIds: terminados, incompletosIds: estudados.filter((id) => !terminados.includes(id)), desfazerIds: marcadosCom('desfazer'), marcarBlocoFeito: blocoFeito,
      questoes: lancamentos, segundosAjustados,
    });
    setUi({ finalizar: false, sessaoMinimizada: false });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    // Sessão curta ou tour na tela: só o aviso. Senão, o fecho; o aviso fica para o que dá para desfazer.
    const aviso = `Sessão registrada: ${fmtHM(segundosAjustados)} líquidos.`;
    if (segundosAjustados < 60 || document.querySelector('#tour > *')) return avisarSincronia(sincronizados, aviso);
    const ciclo = store.data.ciclos.find((c) => c.id === sessao.cicloId);
    const salva = store.data.sessoes.find((s) => s.id === sessao.id);
    const porDia = salva ? Object.entries(segundosPorDia(salva)) : [];
    setUi({ fecho: { id: Date.now(), porDia, concursoId: sessao.concursoId, segundos: segundosAjustados, disciplinaId: sessao.disciplinaId, terminados: terminados.length, ciclo: ciclo?.concluidoEm ? ciclo.numero : null } });
    avisarSincronia(sincronizados);
  }

  function descartar() {
    if (!confirm(`Descartar esta sessão? O tempo não será registrado.${avisoQuestoesFicam(lancadas)}`)) return;
    descartarSessao();
    setUi({ finalizar: false, sessaoMinimizada: false });
    toast(lancadas.length ? 'Sessão descartada. As questões lançadas continuam na aba Questões.' : 'Sessão descartada. Nada foi registrado.');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  return html`<${Modal} title="Finalizar sessão" onClose=${onClose}
    perguntar=${Object.keys(terminou).length + Object.keys(respostas).length > 0 || undefined /* botões não são campos: a janela não os percebe */}
    footer=${html`<button class="btn btn-texto-perigo" onClick=${descartar}><${Icon} name="trash" /> Descartar</button>
      <span class="espaco"></span>
      <button class="btn" data-fechar>Voltar ao relógio</button>
      <button class="btn btn-primario" onClick=${salvar}><${Icon} name="check" /> Salvar</button>`}>
    <div class="finalizar-tempo">
      <${Field} label="Tempo líquido (min)" hint=${`Relógio: ${fmtClock(seg)}`}>
        <input type="number" inputmode="numeric" min="0" class="input-curto" value=${minutos} onInput=${(e) => setMinutos(e.target.value)} />
      <//>
      ${bloco && html`<label class="check">
        <input type="checkbox" checked=${blocoFeito} onChange=${(e) => setBlocoFeito(e.target.checked)} />
        <span>Marcar bloco ${bloco.posicao + 1} do ciclo como concluído</span>
      </label>`}
    </div>

    ${marcados.length > 0 && html`<div class="marcados-sessao">
      <h3 class="subtitulo">Você marcou no edital durante esta sessão</h3>
      <p class="texto-suave pequeno">Confirme cada um. “Foi sem querer” devolve o assunto ao que era antes.</p>
      ${marcados.map(({ assunto: a, antes }) => html`<${MarcadoNaSessao} key=${a.id} assunto=${a} antes=${antes} daMateria=${daMateria(a)}
        resposta=${respostaDe(a)} onResponder=${(v) => setRespostas((r) => ({ ...r, [a.id]: v }))}
        terminou=${terminouDe(a)} onTerminou=${(v) => responderTerminou(a.id, v)} />`)}
    </div>`}

    ${assuntos.length === 0
      ? html`<h3 class="subtitulo">O que você estudou?</h3>
        <p class="texto-suave">Esta disciplina ainda não tem assuntos cadastrados.</p>`
      : jaTemAssunto
        ? html`${planejado && html`<h3 class="subtitulo">Tópico que você pretendia estudar</h3>
          <div class="lista-check lista-planejado">
            <${LinhaAssunto} a=${planejado} marcado=${sel.includes(planejado.id)} rotulo=${html`Estudei <b>${labelAssunto(planejado)}</b>`}
              onMarcar=${() => marcar(planejado.id)} terminou=${terminouDe(planejado)} onTerminou=${(v) => responderTerminou(planejado.id, v)} explicar />
          </div>`}
          ${comQuestoes.length > 0 && html`<h3 class="subtitulo">Você lançou questões ${comQuestoes.length > 1 ? 'destes assuntos' : 'deste assunto'}</h3>
          <div class="lista-check lista-planejado">
            ${comQuestoes.map((a) => html`<${LinhaAssunto} key=${a.id} a=${a} marcado=${sel.includes(a.id)} rotulo=${html`Estudei <b>${labelAssunto(a)}</b>`}
              onMarcar=${() => marcar(a.id)} terminou=${terminouDe(a)} onTerminou=${(v) => responderTerminou(a.id, v)} explicar />`)}
          </div>`}
          ${demais.length > 0 && html`<div class="pergunta-extra">
            <span>Você estudou mais algum assunto além ${marcados.length + comQuestoes.length + (planejado ? 1 : 0) > 1 ? 'desses' : 'desse'}?</span>
            <${Deslizante} cls="abas-mini abas-sim-nao" rotulo="Estudou mais algum assunto?" valor=${outros} onChange=${definirOutros}
              opcoes=${[{ v: false, rotulo: 'Não' }, { v: true, rotulo: 'Sim' }]} />
          </div>`}
          ${outros && html`<p class="texto-suave pequeno">Marque o que você também estudou, mesmo que só uma parte. O que não terminou fica em andamento.</p>
            <${ChecklistAssuntos} assuntos=${demais} sel=${sel} onMarcar=${marcar} terminouDe=${terminouDe} onTerminou=${responderTerminou} />`}`
        : html`<h3 class="subtitulo">Quais assuntos você estudou?</h3>
          <p class="texto-suave pequeno">Marque o que você estudou, mesmo que só uma parte. O que não terminou fica em andamento.</p>
          <${ChecklistAssuntos} assuntos=${demais} sel=${sel} onMarcar=${marcar} terminouDe=${terminouDe} onTerminou=${responderTerminou} />`}

    ${(perguntarMais || lancadas.length > 0) && html`<h3 class="subtitulo">Questões</h3>`}
    ${lancadas.length > 0 && html`<${QuestoesLancadas} lista=${lancadas} titulo="Já lançadas pelo relógio" nota="Já estão na aba Questões. Não precisa lançar de novo." onTirar=${aoTirar} />`}
    ${perguntarMais && html`<div class="pergunta-extra">
        <span>Quer lançar ${lancadas.length ? 'mais alguma' : 'alguma'} questão?</span>
        <${Deslizante} cls="abas-mini abas-sim-nao" rotulo=${lancadas.length ? 'Lançar mais alguma questão?' : 'Lançar alguma questão?'} valor=${maisQuestoes} onChange=${setMaisQuestoes}
          opcoes=${[{ v: false, rotulo: 'Não' }, { v: true, rotulo: 'Sim' }]} />
      </div>`}
    <div ref=${camposQuestoes}>${(!perguntarMais || maisQuestoes) && html`<${QuestoesDaSessao} q=${questoes} fonte=${fonte} onFonte=${setFonte} titulo=${lancadas.length ? 'Mais questões' : perguntarMais ? 'Novas questões' : 'Questões (opcional)'} />`}</div>
    ${sessao.limiteSeg && Number(minutos) * 60 > sessao.limiteSeg + 30 && html`<p class="alerta alerta-aviso pequeno">
      Só <b>${fmtHM(sessao.limiteSeg)}</b> entram no ciclo (limite de ${nomeDisciplina(sessao.disciplinaId)}). O restante conta apenas nas estatísticas.
    </p>`}
    ${sessao.foraDoCiclo && html`<p class="texto-suave pequeno">Sessão fora do ciclo: conta nas estatísticas, não no ciclo.</p>`}
    ${erro && html`<p class="erro-msg">${erro}</p>`}
  <//>`;
}
