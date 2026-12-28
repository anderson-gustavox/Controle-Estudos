import { html, useState } from '../../vendor/preact-htm.js';
import { store } from '../store.js';
import { criarConcurso, salvarConcurso, excluirConcurso } from '../actions.js';
import { editalProgresso, totalSegundos, ciclosDe } from '../selectors.js';
import { Icon, Modal, Field, useForm, navigate, toast, Empty, Menu, ProgressBar } from '../ui.js';
import { ImportModal } from '../importModal.js';
import { PerguntaSituacao, SeloSituacao, ERRO_SITUACAO } from '../situacaoEdital.js';
import { fmtDate, fmtHM, fmtPct, daysBetween, todayISO, plural } from '../utils.js';

export function ConcursoForm({ concurso, onClose, onSaved }) {
  const [f, set] = useForm({
    nome: concurso?.nome || '', orgao: concurso?.orgao || '', banca: concurso?.banca || '', cargo: concurso?.cargo || '',
    dataProva: concurso?.dataProva || '', dataMetaZerar: concurso?.dataMetaZerar || '',
    situacao: concurso?.situacao || '',
  });
  const [erro, setErro] = useState('');
  function salvar(e) {
    e?.preventDefault();
    if (!f.nome.trim()) return setErro('Dê um nome ao concurso.');
    if (!concurso && !f.situacao) return setErro(ERRO_SITUACAO);
    if (f.dataMetaZerar && f.dataProva && f.dataMetaZerar > f.dataProva) return setErro('A meta de zerar o edital deve ser antes da prova.');
    if (f.dataMetaZerar && f.dataMetaZerar < todayISO() && f.dataMetaZerar !== concurso?.dataMetaZerar) return setErro('A meta de zerar o edital já passou. Escolha uma data a partir de hoje.');
    const campos = { ...f, nome: f.nome.trim() };
    if (concurso) {
      salvarConcurso(concurso.id, campos);
      onSaved?.(concurso);
    } else {
      onSaved?.(criarConcurso(campos));
    }
  }
  return html`<${Modal} title=${concurso ? 'Editar concurso' : 'Novo concurso'} onClose=${onClose}
    footer=${html`<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" onClick=${salvar}>Salvar</button>`}>
    <form class="grade-form" onSubmit=${salvar}>
      <${Field} label="Nome do concurso / objetivo *" cls="span-2"><input value=${f.nome} onInput=${set('nome')} placeholder="Ex.: PMPE 2026 — Soldado, OAB 41º exame, ENEM…" autofocus /><//>
      <${PerguntaSituacao} cls="span-2" valor=${f.situacao} obrigatoria=${!concurso} erro=${!f.situacao && erro === ERRO_SITUACAO ? erro : ''} onChange=${set('situacao')} />
      <${Field} label="Órgão"><input value=${f.orgao} onInput=${set('orgao')} /><//>
      <${Field} label="Banca"><input value=${f.banca} onInput=${set('banca')} /><//>
      <${Field} label="Cargo"><input value=${f.cargo} onInput=${set('cargo')} /><//>
      <${Field} label="Data da prova"><input type="date" value=${f.dataProva} onInput=${set('dataProva')} /><//>
      <${Field} label="Quero zerar o edital até" hint="Pode definir depois na aba Meta." cls="span-2">
        <input type="date" value=${f.dataMetaZerar} onInput=${set('dataMetaZerar')} max=${f.dataProva || undefined} />
      <//>
      ${erro && erro !== ERRO_SITUACAO && html`<p class="erro-msg span-2">${erro}</p>`}
      <button type="submit" hidden></button>
    </form>
  <//>`;
}

function CardConcurso({ c, onEdit }) {
  const prog = editalProgresso(c.id);
  const horas = totalSegundos(c.id);
  const ciclos = ciclosDe(c.id).filter((x) => x.concluidoEm).length;
  const dias = c.dataProva ? daysBetween(todayISO(), c.dataProva) : null;
  return html`<article class="card card-concurso" onClick=${() => navigate(`/c/${c.id}/inicio`)}>
    <div class="card-concurso-topo">
      <div>
        <h3><a href=${`#/c/${c.id}/inicio`} onClick=${(e) => e.stopPropagation()}>${c.nome}</a></h3>
        <p class="texto-suave">${[c.orgao, c.banca, c.cargo].filter(Boolean).join(' · ') || 'Sem detalhes'}</p>
        <${SeloSituacao} situacao=${c.situacao} />
      </div>
      <div onClick=${(e) => e.stopPropagation()}>
        <${Menu} trigger=${html`<button class="btn-icone" aria-label="Opções"><${Icon} name="menu" /></button>`}>
          <button onClick=${() => onEdit(c)}><${Icon} name="edit" /> Editar</button>
          <button class="perigo" onClick=${() => {
            if (confirm(`Excluir "${c.nome}" e todo o histórico (edital, ciclos, sessões e questões)? Essa ação não pode ser desfeita.`)) {
              excluirConcurso(c.id);
              toast('Concurso excluído.');
            }
          }}><${Icon} name="trash" /> Excluir</button>
        <//>
      </div>
    </div>
    <div class="card-concurso-meio">
      <div class="numero-grande">${fmtPct(prog.pct)}</div>
      <div class="texto-suave">do edital · ${prog.concluidos}/${prog.total} assuntos</div>
    </div>
    <${ProgressBar} value=${prog.pct} label="Progresso no edital" />
    <div class="card-concurso-rodape">
      <span><${Icon} name="clock" size=${14} /> ${fmtHM(horas)}</span>
      <span><${Icon} name="refresh" size=${14} /> ${plural(ciclos, 'ciclo', 'ciclos')}</span>
      <span><${Icon} name="calendar" size=${14} /> ${c.dataProva ? (dias >= 0 ? `${dias} dias · ${fmtDate(c.dataProva)}` : `Prova em ${fmtDate(c.dataProva)}`) : 'Sem data de prova'}</span>
    </div>
  </article>`;
}

export function ConcursosPage() {
  const [form, setForm] = useState(null); // null | 'novo' | concurso
  const [importar, setImportar] = useState(false);
  const lista = [...store.data.concursos].sort((a, b) => b.criadoEm - a.criadoEm);

  return html`<main class="pagina">
    <div class="pagina-topo">
      <div>
        <p class="sobretitulo">Olá, ${store.user.nome.split(' ')[0]}</p>
        <h1 class="titulo">Meus concursos</h1>
      </div>
      <div class="acoes">
        <button class="btn" data-tour="importar" onClick=${() => setImportar(true)}><${Icon} name="upload" /> Criar a partir de planilha</button>
        <button class="btn btn-primario" onClick=${() => setForm('novo')}><${Icon} name="plus" /> Novo concurso</button>
      </div>
    </div>

    ${lista.length === 0
      ? html`<${Empty} icon="trophy" title="Comece adicionando um concurso">
          <p>Pode ser um concurso público, vestibular, OAB, certificação… Cada um tem seu edital, ciclo e estatísticas.</p>
          <div class="acoes centro">
            <button class="btn btn-primario" onClick=${() => setForm('novo')}><${Icon} name="plus" /> Novo concurso</button>
            <button class="btn" onClick=${() => setImportar(true)}><${Icon} name="upload" /> Importar planilha</button>
          </div>
        <//>`
      : html`<div class="grade-cards">${lista.map((c) => html`<${CardConcurso} key=${c.id} c=${c} onEdit=${setForm} />`)}</div>`}

    ${form && html`<${ConcursoForm} concurso=${form === 'novo' ? null : form} onClose=${() => setForm(null)}
      onSaved=${(c) => {
        const novo = form === 'novo';
        setForm(null);
        toast(novo ? 'Concurso criado!' : 'Concurso atualizado.');
        if (novo) navigate(`/c/${c.id}/inicio`);
      }} />`}
    ${importar && html`<${ImportModal} concursoId=${null} onClose=${() => setImportar(false)}
      onDone=${(cid) => {
        setImportar(false);
        navigate(`/c/${cid}/edital`);
      }} />`}
  </main>`;
}
