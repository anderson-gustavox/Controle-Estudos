import { html, Component, useState, useRef, useEffect, useLayoutEffect } from '../../vendor/preact-htm.js';
import { setUi } from '../store.js';
import {
  salvarDisciplina, excluirDisciplina, moverDisciplina, salvarAssunto, excluirAssunto, definirStatus,
} from '../actions.js';
import {
  getConcurso, disciplinasDe, assuntosDe, horasPorAssunto, horasPorDisciplina, questoesStats, corDisciplina, editalProgresso,
} from '../selectors.js';
import { baixarModelo, exportarEdital } from '../importer.js';
import { ImportModal, PromptIAModal } from '../importModal.js';
import { IncidenciaModal } from '../incidenciaModal.js';
import { CruzamentoModal, AvisoCruzamento, OrigemProgresso, podeCruzar } from '../cruzamentoModal.js';
import { VinculosModal, AvisoVinculos, useAssuntosEmComum, avisarSincronia, avisarHerdados } from '../vinculosModal.js';
import { PosEditalModal, SituacaoConcurso } from '../posEditalModal.js';
import { textoAtualizar } from '../situacaoEdital.js';
import { Badge, Icon, Modal, Field, useForm, Empty, Menu, ProgressBar, Deslizante } from '../ui.js';
import { semAnimacao, peloTeclado, voarEmArco } from '../movimento.js';
import { STATUS, STATUS_ORDEM, INCIDENCIA_LABEL, fmtHM, fmtPct, isConcluido, plural, norm, separarLista } from '../utils.js';

function DisciplinaForm({ concursoId, disc, onClose }) {
  const [f, set] = useForm({
    nome: disc?.nome || '', tipo: disc?.tipo || '', bloco: disc?.bloco || '', qtdQuestoes: disc?.qtdQuestoes ?? '',
    peso: disc?.peso ?? '', notaMinima: disc?.notaMinima || '', notaCorteAnterior: disc?.notaCorteAnterior || '',
    professorMaterial: disc?.professorMaterial || '', observacoes: disc?.observacoes || '',
  });
  const [erro, setErro] = useState('');
  function salvar(e) {
    e?.preventDefault();
    const nome = f.nome.trim();
    if (!nome) return setErro('Informe o nome da disciplina.');
    if (Number(f.qtdQuestoes) < 0 || Number(f.peso) < 0) return setErro('Nº de questões e peso não podem ser negativos.');
    const dup = disciplinasDe(concursoId).some((d) => d.id !== disc?.id && norm(d.nome) === norm(nome));
    if (dup) return setErro('Já existe uma disciplina com esse nome.');
    let r;
    try {
      r = salvarDisciplina(concursoId, disc?.id, { ...f, nome });
    } catch (err) {
      return setErro(err.message);
    }
    avisarHerdados(r, disc ? 'Disciplina atualizada.' : 'Disciplina adicionada.');
    onClose();
  }
  return html`<${Modal} title=${disc ? 'Editar disciplina' : 'Nova disciplina'} onClose=${onClose}
    footer=${html`<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" onClick=${salvar}>Salvar</button>`}>
    <form class="grade-form" onSubmit=${salvar}>
      <${Field} label="Nome *" cls="span-2"><input value=${f.nome} onInput=${set('nome')} autofocus /><//>
      <${Field} label="Tipo">
        <select value=${f.tipo} onChange=${set('tipo')}><option value="">—</option><option>Básica</option><option>Específica</option></select>
      <//>
      <${Field} label="Bloco / módulo"><input value=${f.bloco} onInput=${set('bloco')} placeholder="Ex.: Bloco I" /><//>
      <${Field} label="Nº de questões na prova"><input type="number" inputmode="numeric" min="0" value=${f.qtdQuestoes} onInput=${set('qtdQuestoes')} /><//>
      <${Field} label="Peso"><input type="number" inputmode="decimal" min="0" step="0.5" value=${f.peso} onInput=${set('peso')} /><//>
      <${Field} label="Nota mínima" hint="Número de acertos ou %"><input value=${f.notaMinima} onInput=${set('notaMinima')} placeholder="Ex.: 40%" /><//>
      <${Field} label="Nota de corte anterior"><input value=${f.notaCorteAnterior} onInput=${set('notaCorteAnterior')} /><//>
      <${Field} label="Professor / material" cls="span-2"><input value=${f.professorMaterial} onInput=${set('professorMaterial')} /><//>
      <${Field} label="Observações" cls="span-2"><textarea rows="2" value=${f.observacoes} onInput=${set('observacoes')}></textarea><//>
      ${erro && html`<p class="erro-msg span-2">${erro}</p>`}
      <button type="submit" hidden></button>
    </form>
  <//>`;
}

function AssuntoForm({ disciplinaId, assunto, onClose }) {
  const [f, set] = useForm({
    nome: assunto?.nome || '', subassunto: assunto?.subassunto || '', incidencia: assunto?.incidencia || '',
    legislacao: assunto?.legislacao || '', observacoes: assunto?.observacoes || '',
  });
  const [varios, setVarios] = useState(false);
  const [lista, setLista] = useState('');
  const [erro, setErro] = useState('');
  function salvar(e) {
    e?.preventDefault();
    try {
      gravar();
    } catch (err) {
      setErro(err.message);
    }
  }
  function gravar() {
    if (varios) {
      const nomes = separarLista(lista);
      if (!nomes.length) return setErro('Escreva pelo menos um assunto.');
      const r = salvarAssunto(disciplinaId, null, { incidencia: f.incidencia }, nomes);
      avisarHerdados(r, `${plural(nomes.length, 'assunto adicionado', 'assuntos adicionados')}.`);
    } else {
      if (!f.nome.trim()) return setErro('Informe o assunto.');
      const r = salvarAssunto(disciplinaId, assunto?.id, { ...f, nome: f.nome.trim(), subassunto: f.subassunto.trim() });
      avisarHerdados(r, assunto ? 'Assunto atualizado.' : 'Assunto adicionado.');
    }
    onClose();
  }
  return html`<${Modal} title=${assunto ? 'Editar assunto' : 'Novo assunto'} onClose=${onClose}
    footer=${html`<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" onClick=${salvar}>Salvar</button>`}>
    ${!assunto && html`<${Deslizante} rotulo="Quantos assuntos adicionar" valor=${varios} onChange=${setVarios}
      opcoes=${[{ v: false, rotulo: 'Um assunto' }, { v: true, rotulo: 'Vários (um por linha)' }]} />`}
    <form class="grade-form" onSubmit=${salvar}>
      ${varios
        ? html`<${Field} label="Assuntos" cls="span-2" hint="Cole a lista do edital: cada linha vira um assunto.">
            <textarea rows="8" value=${lista} onInput=${(e) => setLista(e.target.value)} autofocus placeholder=${'Compreensão de textos\nOrtografia\nConcordância verbal'}></textarea>
          <//>`
        : html`<${Field} label="Assunto *" cls="span-2"><input value=${f.nome} onInput=${set('nome')} autofocus /><//>
          <${Field} label="Subassunto" cls="span-2"><input value=${f.subassunto} onInput=${set('subassunto')} /><//>`}
      <${Field} label="Incidência">
        <select value=${f.incidencia} onChange=${set('incidencia')}>
          <option value="">—</option><option value="alta">Alta</option><option value="media">Média</option><option value="baixa">Baixa</option>
        </select>
      <//>
      ${!varios && html`<${Field} label="Legislação"><input value=${f.legislacao} onInput=${set('legislacao')} placeholder="Ex.: CF/88 arts. 1º a 4º" /><//>
        <${Field} label="Observações" cls="span-2"><textarea rows="2" value=${f.observacoes} onInput=${set('observacoes')}></textarea><//>`}
      ${erro && html`<p class="erro-msg span-2">${erro}</p>`}
      ${!varios && html`<button type="submit" hidden></button>`}
    </form>
  <//>`;
}

/* ------------------------------ Movimento ------------------------------ */

const tocando = new WeakMap(); // elemento → relógio que tira a marca
/** Põe `data-mov` no elemento só enquanto a animação dura (css/mov-paginas.css). Fora do Preact: redesenhar a tela não a repete. */
function tocar(el, nome, ms) {
  if (!el || semAnimacao()) return;
  clearTimeout(tocando.get(el));
  delete el.dataset.mov;
  void el.offsetWidth; // recomeça mesmo se a anterior ainda não acabou
  el.dataset.mov = nome;
  tocando.set(el, setTimeout(() => delete el.dataset.mov, ms));
}

let mudou = null; // assunto que a pessoa acabou de mudar: só ele se mexe, e não o que já veio concluído
let abriu = null; // disciplina que a pessoa acabou de abrir

/** Muda o status e conta o que mudou junto nos outros concursos. */
function mudarStatus(id, status) {
  mudou = id;
  avisarSincronia(definirStatus(id, status));
}

/** Depois de concluir: a bolinha leva o ponto até a contagem, que reage. Disciplina (ou edital) completa é raro e ganha mais. */
function comemorar(botao, { discCompleta, editalCompleto }) {
  const disc = botao.closest('.disc');
  const contagem = disc?.querySelector('.disc-contagem');
  if (!contagem) return;
  const chegou = () => {
    if (!disc.isConnected) return;
    tocar(contagem, discCompleta ? 'completa' : 'somou', 750);
    tocar(disc.querySelector(':scope > .barra'), 'somou', 450);
    if (editalCompleto) {
      [...disc.parentElement.children].forEach((d, i) => {
        d.style.setProperty('--i', Math.min(i, 8));
        tocar(d, 'completa', 1100);
      });
    } else if (discCompleta) {
      disc.style.setProperty('--i', 0);
      tocar(disc, 'completa', 800);
    }
  };
  const c = contagem.getBoundingClientRect();
  const topo = document.querySelector('.topo')?.getBoundingClientRect().bottom || 0;
  if (c.top < topo || c.bottom > innerHeight) return chegou(); // contagem fora da tela: a bolinha voaria para o nada
  const b = botao.getBoundingClientRect();
  voarEmArco({ left: b.left + b.width / 2 - 6, top: b.top + b.height / 2 - 6, width: 12, height: 12 }, contagem, { cor: 'var(--ok)', escala: 0.6, aoChegar: chegou });
}

/** `conta`: o assunto entra na contagem da disciplina (o que saiu do edital não entra). */
function CheckAssunto({ assunto, conta, discCompleta, editalCompleto }) {
  const ref = useRef();
  const feito = isConcluido(assunto.status);
  const antes = useRef(feito);
  useLayoutEffect(() => {
    if (antes.current === feito) return;
    antes.current = feito;
    if (mudou !== assunto.id) return;
    mudou = null;
    tocar(ref.current, feito ? 'marcou' : 'desmarcou', feito ? 500 : 200);
    if (feito && conta) comemorar(ref.current, { discCompleta, editalCompleto });
  }, [feito]);
  return html`<button class="assunto-check" ref=${ref} aria-label=${feito ? 'Desmarcar assunto' : 'Marcar assunto como concluído'} title=${feito ? 'Desmarcar' : 'Marcar como concluído'}
    onClick=${() => mudarStatus(assunto.id, feito ? 'andamento' : 'concluido')}>
    ${feito && html`<${Icon} name="check" size=${14} />`}
  </button>`;
}

/**
 * No celular, a linha ainda não desenhada conta como 100px (content-visibility), e a conta da altura sairia errada.
 * As primeiras, que enchem qualquer tela de celular, passam a valer a altura real.
 */
const alturaReal = (lista) => [...lista.querySelectorAll('.assunto')].slice(0, 12).forEach((l) => { l.style.contentVisibility = 'visible'; });

/**
 * Rola a página até a disciplina que acabou de abrir caber na tela. Se ela for maior que a tela, para com o nome dela logo
 * abaixo do cabeçalho. Anda só o necessário: se já cabe, a tela fica parada.
 */
function enquadrarDisciplina(disc) {
  if (!disc || document.body.classList.contains('tour-ativo')) return; // o tour faz o próprio enquadramento
  const folga = 8;
  alturaReal(disc);
  const { top, bottom } = disc.getBoundingClientRect();
  const teto = baseDoTopo() + folga;
  const embaixo = [...document.querySelectorAll('.barra-inferior, .pilula-sessao')].map((e) => e.getBoundingClientRect()).filter((r) => r.height);
  const chao = Math.min(innerHeight, ...embaixo.map((r) => r.top)) - folga; // a barra só existe no celular
  const coberta = top < teto - folga; // o cabeçalho do app tapa parte do nome: volta um pouco
  const falta = coberta ? top - teto : Math.max(0, Math.min(top - teto, bottom - chao));
  if (!falta) return;
  const suave = !semAnimacao() && !peloTeclado();
  window.scrollBy({ top: falta, behavior: suave ? 'smooth' : 'auto' });
  if (!suave) return;
  // O dedo na tela ou a roda do mouse interrompem: sozinho, o navegador iria até o fim
  const ouvir = new AbortController();
  const parar = () => { ouvir.abort(); window.scrollTo(0, scrollY); };
  for (const tipo of ['touchstart', 'wheel']) addEventListener(tipo, parar, { passive: true, signal: ouvir.signal });
  setTimeout(() => ouvir.abort(), 600);
}

const alturas = new WeakMap(); // lista → animação de altura em andamento
/** Muda a altura da lista aos poucos, para a página encurtar ou crescer junto e a tela acompanhar em vez de pular. */
function animarAltura(lista, de, ate, aoFim, duracao = Math.abs(de - ate) > 300 ? 380 : 260) {
  const { paddingTop, paddingBottom } = getComputedStyle(lista);
  const quadro = (h) => ({ height: `${h}px`, ...(h ? { paddingTop, paddingBottom } : { paddingTop: 0, paddingBottom: 0 }) });
  alturas.get(lista)?.cancel();
  lista.style.overflow = 'hidden';
  const a = lista.animate([quadro(de), quadro(ate)], { duration: duracao, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' });
  a.onfinish = () => {
    if (ate) soltarAltura(lista);
    aoFim?.();
  };
  alturas.set(lista, a);
  return a;
}
/** A lista volta à altura natural. */
function soltarAltura(lista) {
  alturas.get(lista)?.cancel();
  alturas.delete(lista);
  Object.assign(lista.style, { overflow: '', height: '', padding: '' });
}

const baseDoTopo = () => document.querySelector('.topo')?.getBoundingClientRect().bottom || 0;
const alturaAVista = (lista) => {
  const { top, height } = lista.getBoundingClientRect();
  return Math.max(0, Math.min(height, innerHeight - top));
};

/**
 * Fecha a lista. Só anda a parte à vista: o que está acima e abaixo da tela é cortado antes, sem ninguém ver, então uma lista
 * enorme custa o mesmo que uma pequena. Fechada pelo botão do fim, o nome da disciplina entra por cima enquanto ela encolhe.
 */
function encolher(lista, aoFim) {
  const { top, bottom } = lista.getBoundingClientRect();
  const teto = baseDoTopo();
  const cortado = Math.max(0, teto - top);
  const de = Math.min(bottom, innerHeight) - top - cortado;
  if (de <= 0) {
    aoFim();
    return mostrarNome(lista.closest('.disc'));
  }
  const raiz = document.documentElement;
  raiz.style.overflowAnchor = 'none'; // o navegador não pode corrigir a rolagem por conta própria no meio
  const y = scrollY - cortado;
  const a = animarAltura(lista, de, 0, aoFim);
  lista.scrollTop = cortado;
  window.scrollTo(0, y); // também para a rolagem de abertura, se ainda estiver andando
  const falta = Math.max(0, teto + 8 - lista.closest('.disc').getBoundingClientRect().top);
  const ouvir = new AbortController(); // o dedo ou a roda do mouse assumem a rolagem
  for (const tipo of ['touchstart', 'wheel']) addEventListener(tipo, () => ouvir.abort(), { passive: true, signal: ouvir.signal });
  const acompanhar = () => {
    const p = a.effect.getComputedTiming().progress; // null: cancelada, porque a pessoa reabriu
    if (p !== null && falta && !ouvir.signal.aborted) window.scrollTo(0, y - falta * p);
    if (p !== null && p < 1) return requestAnimationFrame(acompanhar);
    ouvir.abort();
    raiz.style.overflowAnchor = '';
  };
  requestAnimationFrame(acompanhar);
}

/** Sem animação: se o nome da disciplina ficou para cima da tela, vai até ele. */
function mostrarNome(disc) {
  const falta = disc.getBoundingClientRect().top - baseDoTopo() - 8;
  if (falta < 0) window.scrollBy(0, falta);
}

/** "Expandir tudo": as listas à vista crescem juntas; as que vão parar fora da tela só aparecem inteiras no fim. */
function crescer(listas, aoFim) {
  const de = listas.map((l) => (alturas.has(l) ? l.offsetHeight : 0)); // estava fechando: volta de onde está
  listas.forEach(soltarAltura);
  const ate = listas.map((l) => {
    if (l.getBoundingClientRect().top >= innerHeight) return 0;
    alturaReal(l);
    return alturaAVista(l);
  });
  const animacoes = listas.map((l, i) => {
    if (ate[i]) return animarAltura(l, de[i], Math.max(de[i], ate[i]), null, 380);
    Object.assign(l.style, { overflow: 'hidden', height: 0, padding: 0 });
  });
  // Montar as linhas demora em aparelho lento, e o relógio das animações fica para trás: partindo já, ele pularia quase até o fim.
  // Parte no primeiro quadro em dia (ou no 10º, se o aparelho não alcançar).
  animacoes.forEach((a) => a?.pause());
  const partir = (n) => requestAnimationFrame((quadro) => {
    if (n < 10 && (!n || performance.now() - quadro > 30)) return partir(n + 1);
    animacoes.forEach((a, i) => a && alturas.get(listas[i]) === a && a.play());
  });
  partir(0);
  Promise.allSettled(animacoes.map((a) => a?.finished)).then(() => {
    listas.forEach((l, i) => !ate[i] && soltarAltura(l));
    aoFim();
  });
}

/** Lista de assuntos: os primeiros entram em sequência só quando a pessoa abre a disciplina. `saindo`: já fechada, encolhendo até sumir. */
function Assuntos({ disciplinaId, saindo, emGrupo, aoSair, children }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const lista = ref.current;
    if (saindo) encolher(lista, () => aoSair(disciplinaId));
    else if (alturas.has(lista) && !emGrupo) { // reabriu no meio do caminho: volta de onde está
      const de = lista.offsetHeight;
      soltarAltura(lista);
      abriu = null;
      animarAltura(lista, de, Math.max(de, alturaAVista(lista)), () => enquadrarDisciplina(lista.closest('.disc')));
    }
  }, [saindo]);
  useLayoutEffect(() => {
    if (abriu === disciplinaId) {
      tocar(ref.current, 'abriu', 600);
      enquadrarDisciplina(ref.current.closest('.disc'));
    }
    abriu = null;
  }, []);
  return html`<div class="assuntos" ref=${ref}>${children}</div>`;
}

/** Troca a ordem e leva cada cartão de onde estava (mesmo no meio de outra troca) até o lugar novo. */
function mover(id, delta, botao) {
  const cartao = botao.closest('.disc');
  const antes = new Map([...cartao.parentElement.children].map((d) => [d, d.getBoundingClientRect().top]));
  moverDisciplina(id, delta);
  if (semAnimacao()) return;
  requestAnimationFrame(() => {
    for (const [d, topo] of antes) {
      d.getAnimations().forEach((a) => a.id === 'mover' && a.cancel());
      const dy = Math.max(-innerHeight, Math.min(innerHeight, topo - d.getBoundingClientRect().top));
      if (Math.abs(dy) < 1) continue;
      const zIndex = d === cartao ? 1 : 0; // o que foi movido passa por cima
      d.animate([{ transform: `translateY(${dy}px)`, zIndex }, { transform: 'none', zIndex }], { id: 'mover', duration: 280, easing: 'cubic-bezier(0.45, 0, 0.25, 1)' });
    }
  });
}

function StatusSelect({ assunto }) {
  return html`<select class="status-select status-${assunto.status}" value=${assunto.status}
    onChange=${(e) => mudarStatus(assunto.id, e.target.value)} aria-label="Status do assunto">
    ${STATUS_ORDEM.map((s) => html`<option value=${s}>${STATUS[s]}</option>`)}
  </select>`;
}

/** O que aparece na linha do assunto. As ações alteram o mesmo objeto, então comparar o objeto não diria que ele mudou. */
const retrato = (a) => JSON.stringify([a.nome, a.subassunto, a.legislacao, a.incidencia, a.status, a.foraDoEdital, a.progressoDe, a.progressoDe && getConcurso(a.progressoDe.concursoId)?.nome]);

/** Uma linha do edital. São centenas: a cada mudança na tela, só se redesenham as que mudaram. */
class LinhaAssunto extends Component {
  shouldComponentUpdate(novas) {
    return Object.keys(novas).some((k) => novas[k] !== this.props[k]);
  }

  /** `retrato`: ver acima. `onEditar` precisa ser sempre a mesma função, senão toda linha se redesenha. */
  render({ assunto: a, segundos, feitas, pct, discCompleta, editalCompleto, onEditar }) {
    return html`<div class="assunto ${isConcluido(a.status) ? 'concluido' : ''}">
      <${CheckAssunto} assunto=${a} conta=${!a.foraDoEdital} discCompleta=${discCompleta} editalCompleto=${editalCompleto} />
      <div class="assunto-texto">
        <span class="assunto-nome">${a.nome}</span>
        ${a.subassunto && html`<span class="assunto-sub">${a.subassunto}</span>`}
        ${a.legislacao && html`<span class="assunto-leg">${a.legislacao}</span>`}
        ${a.foraDoEdital && html`<span data-dica="Este assunto não está na última planilha de edital que você enviou. Ele ficou porque você quis manter."><${Badge} tipo="aviso">Fora do edital novo<//></span>`}
        <${OrigemProgresso} assunto=${a} />
      </div>
      <div class="assunto-meta">
        ${a.incidencia && html`<span class="inc inc-${a.incidencia}" data-dica="Incidência: o quanto este assunto costuma cair em prova.">${INCIDENCIA_LABEL[a.incidencia]}</span>`}
        ${segundos > 0 && html`<span class="texto-suave pequeno">${fmtHM(segundos)}</span>`}
        ${feitas !== undefined && html`<span class="pequeno ${pct < 0.6 ? 'txt-perigo' : pct < 0.75 ? 'txt-aviso' : 'txt-ok'}">${fmtPct(pct)} · ${feitas}q</span>`}
        <${StatusSelect} assunto=${a} />
        <${Menu} trigger=${html`<button class="btn-icone btn-icone-p" aria-label="Opções do assunto"><${Icon} name="menu" size=${16} /></button>`}>
          <button onClick=${() => setUi({ iniciar: { livre: true, disciplinaId: a.disciplinaId, assuntoId: a.id } })}><${Icon} name="play" /> Estudar agora</button>
          <button onClick=${() => onEditar({ disciplinaId: a.disciplinaId, assunto: a })}><${Icon} name="edit" /> Editar</button>
          <button class="perigo" onClick=${() => confirm(`Excluir "${a.nome}"?`) && excluirAssunto(a.id)}><${Icon} name="trash" /> Excluir</button>
        <//>
      </div>
    </div>`;
  }
}

const LINHAS_NA_ENTRADA = 60;
/**
 * Quantas linhas já podem ser montadas, das que estão à mostra (`total`). Em "Expandir tudo" e na busca, primeiro só as do começo (bem mais
 * do que cabe na tela); o resto vem em seguida, aos poucos, para a tela responder na hora e não congelar.
 */
function useLinhasAosPoucos(total, espera) {
  const [n, setN] = useState(LINHAS_NA_ENTRADA);
  useEffect(() => {
    if (espera) return; // trocar o espaço vazio pelas linhas agora atrapalharia a animação
    if (n >= total) return void setN(Math.min(n, Math.max(LINHAS_NA_ENTRADA, total))); // sobrou: a próxima lista grande recomeça
    const h = setTimeout(() => setN(n + LINHAS_NA_ENTRADA), n === LINHAS_NA_ENTRADA ? 200 : 16); // na 1ª vez, espera a animação de abertura
    return () => clearTimeout(h);
  }, [n, total, espera]);
  return n;
}

export function EditalPage({ concurso }) {
  const cid = concurso.id;
  const [discForm, setDiscForm] = useState(null); // null | 'nova' | disc
  const [assuntoForm, setAssuntoForm] = useState(null); // { disciplinaId, assunto? }
  const [importar, setImportar] = useState(false);
  const [prompt, setPrompt] = useState(false);
  const [cruzar, setCruzar] = useState(false);
  const [incidencia, setIncidencia] = useState(false);
  const [vinculos, setVinculos] = useState(false);
  const [posEdital, setPosEdital] = useState(false);
  const [soAltaMedia, setSoAltaMedia] = useState(false);
  const [busca, setBusca] = useState('');
  const [abertas, setAbertas] = useState({}); // por id; a página sempre entra com tudo recolhido

  const discs = disciplinasDe(cid);
  const hA = horasPorAssunto(cid);
  const hD = horasPorDisciplina(cid);
  const qs = questoesStats(cid);
  const prog = editalProgresso(cid);
  const emComum = useAssuntosEmComum(cid);
  const [buscado, setBuscado] = useState(''); // segue `busca` depois de uma pausa curta: a letra aparece na hora, a lista vem em seguida
  useEffect(() => {
    const h = setTimeout(() => setBuscado(busca), busca ? 150 : 0);
    return () => clearTimeout(h);
  }, [busca]);
  const termo = norm(buscado);
  const filtrar = (lista) =>
    lista.filter((a) =>
      (!soAltaMedia || a.incidencia === 'alta' || a.incidencia === 'media') &&
      (!termo || norm(`${a.nome} ${a.subassunto} ${a.legislacao}`).includes(termo)));
  const todosPorDisc = discs.map((d) => assuntosDe(d.id));
  const listaPorDisc = todosPorDisc.map(filtrar);
  const [expandindo, setExpandindo] = useState(null); // ids que estão crescendo juntas
  const aberta = (d) => !!termo || !!abertas[d.id]; // na busca, todas ficam abertas
  const podeMontar = useLinhasAosPoucos(listaPorDisc.reduce((t, l, i) => t + (aberta(discs[i]) ? l.length : 0), 0), !!expandindo);
  const montadas = useRef(new Set()).current; // o que já está na tela não volta a ser espaço vazio quando se abre outra acima
  let linhasAntes = 0;

  const [saindo, setSaindo] = useState({}); // fechadas que ainda estão encolhendo
  const saiu = (id) => setSaindo(({ [id]: _, ...resto }) => resto);
  const fechar = (ids) => {
    setAbertas(Object.fromEntries(Object.entries(abertas).filter(([id]) => !ids.includes(id))));
    if (!semAnimacao() && !peloTeclado()) setSaindo({ ...saindo, ...Object.fromEntries(ids.map((id) => [id, true])) });
  };
  /** Pelo botão do fim da lista, que some junto com ela: o foco vai para o nome da disciplina. */
  const fecharPeloFim = (id, botao) => {
    const disc = botao.closest('.disc');
    disc.querySelector('.disc-toggle').focus({ preventScroll: true });
    fechar([id]);
    if (semAnimacao() || peloTeclado()) requestAnimationFrame(() => mostrarNome(disc));
  };
  const fecharTodas = () => fechar(Object.keys(abertas).filter((id) => abertas[id]));
  const lista = useRef();
  const abrirTodas = () => {
    const todas = Object.fromEntries(discs.map((d) => [d.id, true]));
    const novas = discs.filter((d) => !abertas[d.id]).map((d) => d.id);
    setAbertas(todas);
    setSaindo({});
    if (novas.length && !semAnimacao() && !peloTeclado()) setExpandindo(novas);
    return todas;
  };
  useLayoutEffect(() => {
    if (!expandindo) return;
    const listas = expandindo.map((id) => lista.current?.querySelector(`[data-disc="${id}"] > .assuntos`)).filter(Boolean);
    crescer(listas, () => setExpandindo((e) => (e === expandindo ? null : e)));
  }, [expandindo]);
  const adicionarAssunto = (disciplinaId) => {
    setAbertas({ ...abertas, [disciplinaId]: true }); // para o assunto novo aparecer
    setAssuntoForm({ disciplinaId });
  };
  const peloFiltro = useRef(null); // o `abertas` que o filtro criou: continua o mesmo se a pessoa não abriu nem fechou nada
  const mudarFiltro = (marcado) => {
    setSoAltaMedia(marcado);
    if (marcado && !discs.some((d) => abertas[d.id])) { // com tudo recolhido, o filtro não mostraria nada
      peloFiltro.current = abrirTodas();
    } else if (!marcado && abertas === peloFiltro.current) fecharTodas();
  };

  const importarPlanilha = html`<${Icon} name="upload" /> Importar planilha`;
  const temEmComum = emComum.iguais.length + emComum.parecidos.length > 0;
  const outrosConcursos = (podeCruzar(cid) || temEmComum) && html`
      ${temEmComum && html`<button onClick=${() => setVinculos(true)}><${Icon} name="refresh" /> Assuntos em comum</button>`}
      ${podeCruzar(cid) && html`<button onClick=${() => setCruzar(true)}><${Icon} name="copy" /> Importar progresso de outro concurso</button>`}`;
  const planilhas = html`
      ${prog.total > 0 && html`<button onClick=${() => setPosEdital(true)}><${Icon} name="calendar" /> ${textoAtualizar(concurso.situacao)}</button>`}
      ${prog.total > 0 && html`<button onClick=${() => setIncidencia(true)}><${Icon} name="flame" /> Atualizar incidência</button>`}
      <button onClick=${() => baixarModelo(false)}><${Icon} name="file" /> Baixar modelo vazio</button>
      <button onClick=${() => baixarModelo(true)}><${Icon} name="file" /> Baixar modelo de exemplo</button>
      <button onClick=${() => setPrompt(true)}><${Icon} name="sparkles" /> Prompt para preencher com IA</button>
      ${discs.length > 0 && html`<button onClick=${() => exportarEdital(concurso, discs, assuntosDe)}><${Icon} name="download" /> Exportar edital atual (.xlsx)</button>`}`;
  // No computador, cada ação tem seu botão; no celular elas ficam juntas em "Mais", para o edital aparecer logo.
  const barraAcoes = html`<div class="acoes">
    <button class="btn so-computador" onClick=${() => setImportar(true)}>${importarPlanilha}</button>
    ${outrosConcursos && html`<${Menu} cls="so-computador" trigger=${html`<button class="btn"><${Icon} name="refresh" /> Outros concursos <${Icon} name="chevronDown" size=${14} /></button>`}>${outrosConcursos}<//>`}
    <${Menu} cls="so-computador" trigger=${html`<button class="btn" data-tour="incidencia"><${Icon} name="file" /> Planilhas <${Icon} name="chevronDown" size=${14} /></button>`}>${planilhas}<//>
    <${Menu} cls="so-celular" trigger=${html`<button class="btn"><${Icon} name="menu" /> Mais <${Icon} name="chevronDown" size=${14} /></button>`}>
      <button onClick=${() => setImportar(true)}>${importarPlanilha}</button>
      ${outrosConcursos}
      ${planilhas}
    <//>
    <button class="btn btn-primario" onClick=${() => setDiscForm('nova')}><${Icon} name="plus" /> Disciplina</button>
  </div>`;

  return html`<main class="pagina">
    <div class="pagina-topo">
      <div>
        <p class="sobretitulo">Edital verticalizado</p>
        <h1 class="titulo">${prog.concluidos}<span class="texto-suave">/${prog.total}</span> assuntos <span class="txt-primaria">${fmtPct(prog.pct)}</span></h1>
        <${SituacaoConcurso} concurso=${concurso} temEdital=${prog.total > 0} />
      </div>
      ${barraAcoes}
    </div>

    <${AvisoCruzamento} concursoId=${cid} onAbrir=${() => setCruzar(true)}>
      <${AvisoVinculos} concursoId=${cid} pendentes=${emComum.pendentes} onAbrir=${() => setVinculos(true)} />
    <//>

    ${discs.length === 0
      ? html`<div class="opcoes-cadastro">
          <button class="card opcao" onClick=${() => setDiscForm('nova')}>
            <${Icon} name="edit" size=${26} /><h3>Manual</h3><p class="texto-suave">Adicione disciplinas e assuntos um a um (ou cole uma lista).</p>
          </button>
          <button class="card opcao" onClick=${() => setImportar(true)}>
            <${Icon} name="upload" size=${26} /><h3>Planilha</h3><p class="texto-suave">Envie um .xlsx ou .csv no modelo do app. Você revisa antes de salvar.</p>
          </button>
          <button class="card opcao" onClick=${() => setPrompt(true)}>
            <${Icon} name="sparkles" size=${26} /><h3>Com IA</h3><p class="texto-suave">Baixe o modelo, peça para uma IA preencher a partir do PDF do edital e importe.</p>
          </button>
        </div>`
      : html`<div class="filtros">
          <input class="busca" type="search" placeholder="Buscar assunto…" value=${busca} onInput=${(e) => setBusca(e.target.value)} />
          <label class="check"><input type="checkbox" checked=${soAltaMedia} onChange=${(e) => mudarFiltro(e.target.checked)} /><span>Só incidência Alta e Média</span></label>
          <span class="espaco"></span>
          <button class="btn btn-link" disabled=${!!termo} onClick=${fecharTodas}>Recolher tudo</button>
          <button class="btn btn-link" disabled=${!!termo} onClick=${abrirTodas}>Expandir tudo</button>
        </div>
        <div class="lista-disc" ref=${lista}>
          ${discs.map((d, i) => {
            const todos = todosPorDisc[i];
            const lista = listaPorDisc[i];
            const fechada = !aberta(d);
            const montar = linhasAntes <= podeMontar || (!termo && montadas.has(d.id));
            if (!fechada) linhasAntes += lista.length;
            const encolhendo = fechada && !!saindo[d.id] && montadas.has(d.id);
            if (encolhendo || (montar && !fechada && !termo)) montadas.add(d.id);
            else montadas.delete(d.id);
            const noEdital = todos.filter((a) => !a.foraDoEdital); // o que saiu do edital não conta
            const concl = noEdital.filter((a) => isConcluido(a.status)).length;
            const q = qs.porDisc[d.id];
            const completa = noEdital.length > 0 && concl === noEdital.length;
            if (termo && !lista.length) return null;
            return html`<section class="card disc" key=${d.id} data-disc=${d.id} style=${{ '--cor': corDisciplina(d.id) }}>
              <header class="disc-topo">
                <button class="disc-toggle" onClick=${() => {
                  if (termo) return; // na busca, todas ficam abertas
                  abriu = fechada ? d.id : null;
                  if (!fechada) return fechar([d.id]);
                  if (saindo[d.id]) saiu(d.id);
                  setAbertas({ ...abertas, [d.id]: true });
                }} aria-expanded=${!fechada}>
                  <${Icon} name="chevronDown" />
                  <span class="ponto-cor"></span>
                  <span class="disc-nome">${d.nome}</span>
                </button>
                <div class="disc-meta">
                  ${d.tipo && html`<span class="badge">${d.tipo}</span>`}
                  ${d.qtdQuestoes && html`<span class="texto-suave pequeno">${d.qtdQuestoes} questões${d.peso ? ` · peso ${d.peso}` : ''}</span>`}
                  <span class="texto-suave pequeno"><${Icon} name="clock" size=${13} /> ${fmtHM(hD[d.id] || 0)}</span>
                  ${q && html`<span class="texto-suave pequeno">${fmtPct(q.pct)} em ${q.feitas}q</span>`}
                  <span class="disc-contagem ${completa ? 'completa' : ''}" data-dica="Assuntos concluídos nesta disciplina, do total.">${concl}/${noEdital.length}</span>
                </div>
                <${Menu} trigger=${html`<button class="btn-icone" aria-label="Opções da disciplina"><${Icon} name="menu" /></button>`}>
                  <button onClick=${() => adicionarAssunto(d.id)}><${Icon} name="plus" /> Adicionar assunto</button>
                  <button onClick=${() => setDiscForm(d)}><${Icon} name="edit" /> Editar disciplina</button>
                  ${i > 0 && html`<button onClick=${(e) => mover(d.id, -1, e.currentTarget)}><${Icon} name="chevronUp" /> Mover para cima</button>`}
                  ${i < discs.length - 1 && html`<button onClick=${(e) => mover(d.id, 1, e.currentTarget)}><${Icon} name="chevronDown" /> Mover para baixo</button>`}
                  <button class="perigo" onClick=${() => {
                    if (confirm(`Excluir a disciplina "${d.nome}" e seus ${todos.length} assuntos?`)) excluirDisciplina(d.id);
                  }}><${Icon} name="trash" /> Excluir</button>
                <//>
              </header>
              <${ProgressBar} value=${noEdital.length ? concl / noEdital.length : 0} cor="var(--cor)" />
              ${!fechada && !montar && html`<div class="assuntos" style=${{ height: `${lista.length * 100}px` }}></div>`}
              ${(encolhendo || (!fechada && montar)) && html`<${Assuntos} disciplinaId=${d.id} saindo=${encolhendo} emGrupo=${!!expandindo} aoSair=${saiu}>
                ${lista.length === 0 && html`<p class="texto-suave pequeno assunto-vazio">${todos.length ? 'Nenhum assunto com esse filtro.' : 'Nenhum assunto ainda.'}</p>`}
                ${lista.map((a) => {
                  const qa = qs.porAssunto[a.id];
                  return html`<${LinhaAssunto} key=${a.id} assunto=${a} retrato=${retrato(a)} segundos=${hA[a.id]} feitas=${qa?.feitas} pct=${qa?.pct}
                    discCompleta=${completa} editalCompleto=${prog.total > 0 && prog.concluidos === prog.total} onEditar=${setAssuntoForm} />`;
                })}
                <div class="assuntos-fim">
                  <button class="btn btn-link" onClick=${() => setAssuntoForm({ disciplinaId: d.id })}><${Icon} name="plus" size=${15} /> Adicionar assunto</button>
                  ${!termo && html`<button class="btn btn-link btn-recolher" aria-label=${`Recolher ${d.nome}`} onClick=${(e) => fecharPeloFim(d.id, e.currentTarget)}>Recolher <${Icon} name="chevronUp" size=${15} /></button>`}
                </div>
              <//>`}
            </section>`;
          })}
        </div>`}

    ${discForm && html`<${DisciplinaForm} concursoId=${cid} disc=${discForm === 'nova' ? null : discForm} onClose=${() => setDiscForm(null)} />`}
    ${assuntoForm && html`<${AssuntoForm} ...${assuntoForm} onClose=${() => setAssuntoForm(null)} />`}
    ${importar && html`<${ImportModal} concursoId=${cid} onClose=${() => setImportar(false)} onDone=${() => setImportar(false)} />`}
    ${cruzar && html`<${CruzamentoModal} concursoId=${cid} onClose=${() => setCruzar(false)} />`}
    ${posEdital && html`<${PosEditalModal} concursoId=${cid} onClose=${() => setPosEdital(false)} />`}
    ${vinculos && html`<${VinculosModal} concursoId=${cid} onClose=${() => setVinculos(false)} />`}
    ${incidencia && html`<${IncidenciaModal} concursoId=${cid} onClose=${() => setIncidencia(false)} />`}
    ${prompt && html`<${PromptIAModal} onClose=${() => setPrompt(false)} />`}
  </main>`;
}

