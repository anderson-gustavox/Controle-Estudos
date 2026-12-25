import { html, useState } from '../../vendor/preact-htm.js';
import { setUi } from '../store.js';
import {
  salvarDisciplina, excluirDisciplina, moverDisciplina, salvarAssunto, excluirAssunto, definirStatus,
} from '../actions.js';
import {
  disciplinasDe, assuntosDe, horasPorAssunto, horasPorDisciplina, questoesStats, corDisciplina, editalProgresso,
} from '../selectors.js';
import { baixarModelo, exportarEdital } from '../importer.js';
import { ImportModal, PromptIAModal } from '../importModal.js';
import { IncidenciaModal } from '../incidenciaModal.js';
import { CruzamentoModal, AvisoCruzamento, OrigemProgresso, podeCruzar } from '../cruzamentoModal.js';
import { VinculosModal, AvisoVinculos, useAssuntosEmComum, avisarSincronia, avisarHerdados } from '../vinculosModal.js';
import { PosEditalModal, SituacaoConcurso } from '../posEditalModal.js';
import { textoAtualizar } from '../situacaoEdital.js';
import { Badge, Icon, Modal, Field, useForm, Empty, Menu, ProgressBar } from '../ui.js';
import { STATUS, STATUS_ORDEM, INCIDENCIA_LABEL, fmtHM, fmtPct, isConcluido, plural, norm } from '../utils.js';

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
      const nomes = lista.split('\n').map((s) => s.replace(/^\s*[-•*\d.)]+\s*/, '').trim()).filter(Boolean);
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
    ${!assunto && html`<div class="abas-mini">
      <button class=${!varios ? 'ativo' : ''} onClick=${() => setVarios(false)}>Um assunto</button>
      <button class=${varios ? 'ativo' : ''} onClick=${() => setVarios(true)}>Vários (um por linha)</button>
    </div>`}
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

/** Muda o status e conta o que mudou junto nos outros concursos. */
const mudarStatus = (id, status) => avisarSincronia(definirStatus(id, status));

function StatusSelect({ assunto }) {
  return html`<select class="status-select status-${assunto.status}" value=${assunto.status}
    onChange=${(e) => mudarStatus(assunto.id, e.target.value)} aria-label="Status do assunto">
    ${STATUS_ORDEM.map((s) => html`<option value=${s}>${STATUS[s]}</option>`)}
  </select>`;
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
  const [fechadas, setFechadas] = useState({});

  const discs = disciplinasDe(cid);
  const hA = horasPorAssunto(cid);
  const hD = horasPorDisciplina(cid);
  const qs = questoesStats(cid);
  const prog = editalProgresso(cid);
  const emComum = useAssuntosEmComum(cid);
  const termo = norm(busca);

  const filtrar = (lista) =>
    lista.filter((a) =>
      (!soAltaMedia || a.incidencia === 'alta' || a.incidencia === 'media') &&
      (!termo || norm(`${a.nome} ${a.subassunto} ${a.legislacao}`).includes(termo)));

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
          <label class="check"><input type="checkbox" checked=${soAltaMedia} onChange=${(e) => setSoAltaMedia(e.target.checked)} /><span>Só incidência Alta e Média</span></label>
          <span class="espaco"></span>
          <button class="btn btn-link" onClick=${() => setFechadas(Object.fromEntries(discs.map((d) => [d.id, true])))}>Recolher tudo</button>
          <button class="btn btn-link" onClick=${() => setFechadas({})}>Expandir tudo</button>
        </div>
        <div class="lista-disc">
          ${discs.map((d, i) => {
            const todos = assuntosDe(d.id);
            const lista = filtrar(todos);
            const noEdital = todos.filter((a) => !a.foraDoEdital); // o que saiu do edital não conta
            const concl = noEdital.filter((a) => isConcluido(a.status)).length;
            const q = qs.porDisc[d.id];
            const fechada = fechadas[d.id] && !termo;
            if (termo && !lista.length) return null;
            return html`<section class="card disc" key=${d.id} style=${{ '--cor': corDisciplina(d.id) }}>
              <header class="disc-topo">
                <button class="disc-toggle" onClick=${() => setFechadas({ ...fechadas, [d.id]: !fechadas[d.id] })} aria-expanded=${!fechada}>
                  <${Icon} name=${fechada ? 'chevronRight' : 'chevronDown'} />
                  <span class="ponto-cor"></span>
                  <span class="disc-nome">${d.nome}</span>
                </button>
                <div class="disc-meta">
                  ${d.tipo && html`<span class="badge">${d.tipo}</span>`}
                  ${d.qtdQuestoes && html`<span class="texto-suave pequeno">${d.qtdQuestoes} questões${d.peso ? ` · peso ${d.peso}` : ''}</span>`}
                  <span class="texto-suave pequeno"><${Icon} name="clock" size=${13} /> ${fmtHM(hD[d.id] || 0)}</span>
                  ${q && html`<span class="texto-suave pequeno">${fmtPct(q.pct)} em ${q.feitas}q</span>`}
                  <span class="disc-contagem" data-dica="Assuntos concluídos nesta disciplina, do total.">${concl}/${noEdital.length}</span>
                </div>
                <${Menu} trigger=${html`<button class="btn-icone" aria-label="Opções da disciplina"><${Icon} name="menu" /></button>`}>
                  <button onClick=${() => setAssuntoForm({ disciplinaId: d.id })}><${Icon} name="plus" /> Adicionar assunto</button>
                  <button onClick=${() => setDiscForm(d)}><${Icon} name="edit" /> Editar disciplina</button>
                  ${i > 0 && html`<button onClick=${() => moverDisciplina(d.id, -1)}><${Icon} name="chevronUp" /> Mover para cima</button>`}
                  ${i < discs.length - 1 && html`<button onClick=${() => moverDisciplina(d.id, 1)}><${Icon} name="chevronDown" /> Mover para baixo</button>`}
                  <button class="perigo" onClick=${() => {
                    if (confirm(`Excluir a disciplina "${d.nome}" e seus ${todos.length} assuntos?`)) excluirDisciplina(d.id);
                  }}><${Icon} name="trash" /> Excluir</button>
                <//>
              </header>
              <${ProgressBar} value=${noEdital.length ? concl / noEdital.length : 0} cor="var(--cor)" />
              ${!fechada && html`<div class="assuntos">
                ${lista.length === 0 && html`<p class="texto-suave pequeno assunto-vazio">${todos.length ? 'Nenhum assunto com esse filtro.' : 'Nenhum assunto ainda.'}</p>`}
                ${lista.map((a) => {
                  const qa = qs.porAssunto[a.id];
                  return html`<div class="assunto ${isConcluido(a.status) ? 'concluido' : ''}" key=${a.id}>
                    <button class="assunto-check" aria-label=${isConcluido(a.status) ? 'Desmarcar assunto' : 'Marcar assunto como concluído'} title=${isConcluido(a.status) ? 'Desmarcar' : 'Marcar como concluído'}
                      onClick=${() => mudarStatus(a.id, isConcluido(a.status) ? 'andamento' : 'concluido')}>
                      ${isConcluido(a.status) && html`<${Icon} name="check" size=${14} />`}
                    </button>
                    <div class="assunto-texto">
                      <span class="assunto-nome">${a.nome}</span>
                      ${a.subassunto && html`<span class="assunto-sub">${a.subassunto}</span>`}
                      ${a.legislacao && html`<span class="assunto-leg">${a.legislacao}</span>`}
                      ${a.foraDoEdital && html`<span data-dica="Este assunto não está na última planilha de edital que você enviou. Ele ficou porque você quis manter."><${Badge} tipo="aviso">Fora do edital novo<//></span>`}
                      <${OrigemProgresso} assunto=${a} />
                    </div>
                    <div class="assunto-meta">
                      ${a.incidencia && html`<span class="inc inc-${a.incidencia}" data-dica="Incidência: o quanto este assunto costuma cair em prova.">${INCIDENCIA_LABEL[a.incidencia]}</span>`}
                      ${hA[a.id] > 0 && html`<span class="texto-suave pequeno">${fmtHM(hA[a.id])}</span>`}
                      ${qa && html`<span class="pequeno ${qa.pct < 0.6 ? 'txt-perigo' : qa.pct < 0.75 ? 'txt-aviso' : 'txt-ok'}">${fmtPct(qa.pct)} · ${qa.feitas}q</span>`}
                      <${StatusSelect} assunto=${a} />
                      <${Menu} trigger=${html`<button class="btn-icone btn-icone-p" aria-label="Opções do assunto"><${Icon} name="menu" size=${16} /></button>`}>
                        <button onClick=${() => setUi({ iniciar: { livre: true, disciplinaId: d.id, assuntoId: a.id } })}><${Icon} name="play" /> Estudar agora</button>
                        <button onClick=${() => setAssuntoForm({ disciplinaId: d.id, assunto: a })}><${Icon} name="edit" /> Editar</button>
                        <button class="perigo" onClick=${() => confirm(`Excluir "${a.nome}"?`) && excluirAssunto(a.id)}><${Icon} name="trash" /> Excluir</button>
                      <//>
                    </div>
                  </div>`;
                })}
                <button class="btn btn-link btn-add-assunto" onClick=${() => setAssuntoForm({ disciplinaId: d.id })}><${Icon} name="plus" size=${15} /> Adicionar assunto</button>
              </div>`}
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

