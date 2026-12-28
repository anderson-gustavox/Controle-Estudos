import { html, useState, useRef } from '../../vendor/preact-htm.js';
import { salvarConcurso, excluirConcurso } from '../actions.js';
import { ritmo, inicioEstudos } from '../selectors.js';
import { CAMPOS_CONCURSO } from '../importer.js';
import { StatusRitmo } from './dashboard.js';
import { Icon, Field, toast, navigate } from '../ui.js';
import { semAnimacao } from '../movimento.js';
import { Termo } from '../dicas.js';
import { addDaysISO, fmtDate, daysBetween, todayISO } from '../utils.js';

const CAMPOS_TOPO = ['nome_concurso', 'orgao', 'banca', 'cargo', 'data_prova'];

export function MetaPage({ concurso }) {
  const [f, setF] = useState(() => ({
    nome: concurso.nome, orgao: concurso.orgao || '', banca: concurso.banca || '', cargo: concurso.cargo || '',
    dataProva: concurso.dataProva || '', dataMetaZerar: concurso.dataMetaZerar || '', dataInicio: inicioEstudos(concurso),
    ponderarIncidencia: !!concurso.ponderarIncidencia, metodo: concurso.metodo || 'ciclo', infos: { ...(concurso.infos || {}) },
  }));
  const [erro, setErro] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setInfo = (k) => (e) => setF({ ...f, infos: { ...f.infos, [k]: e.target.value } });
  const campoMeta = useRef();
  /** O atalho preenche o campo de cima: um clarão mostra onde a data entrou. */
  function usarAtalho(data) {
    setF({ ...f, dataMetaZerar: data });
    if (!semAnimacao()) campoMeta.current?.animate([{ boxShadow: '0 0 0 3px var(--primaria-fundo)', borderColor: 'var(--primaria)' }, {}], { duration: 600, easing: 'ease-out' });
  }
  const r = { ...ritmo({ ...concurso, ...f }), concursoId: concurso.id };

  // A página é longa e tem um Salvar em cada ponta: o aviso aparece onde a pessoa estiver
  function falhar(msg) {
    setErro(msg);
    toast(msg, 'erro');
  }
  function salvar(e) {
    e?.preventDefault();
    setErro('');
    if (!f.nome.trim()) return falhar('O nome do concurso é obrigatório.');
    if (f.dataMetaZerar && f.dataProva && f.dataMetaZerar > f.dataProva) return falhar('A meta de zerar deve ser antes (ou no dia) da prova.');
    if (f.dataMetaZerar && f.dataInicio && f.dataMetaZerar <= f.dataInicio) return falhar('A meta precisa ser depois da data de início dos estudos.');
    const infos = Object.fromEntries(Object.entries(f.infos).filter(([, v]) => String(v ?? '').trim() !== ''));
    salvarConcurso(concurso.id, { ...f, nome: f.nome.trim(), infos });
    toast('Dados salvos.');
  }

  const atalhos = f.dataProva
    ? [7, 10, 15, 30].map((n) => ({ n, data: addDaysISO(f.dataProva, -n) })).filter((a) => a.data > (f.dataInicio || todayISO()))
    : [];

  return html`<main class="pagina">
    <div class="pagina-topo">
      <div>
        <p class="sobretitulo">Meta e concurso</p>
        <h1 class="titulo">Zerar o edital</h1>
      </div>
      <div class="acoes"><button class="btn btn-primario" onClick=${salvar}><${Icon} name="check" /> Salvar</button></div>
    </div>

    <form onSubmit=${salvar}>
      <div class="grade-2">
        <section class="card">
          <h2 class="card-titulo">Meta</h2>
          <div class="grade-form">
            <${Field} label="Data prevista da prova"><input type="date" value=${f.dataProva} onInput=${set('dataProva')} /><//>
            <${Field} label="Quero zerar o edital até"><input type="date" ref=${campoMeta} value=${f.dataMetaZerar} onInput=${set('dataMetaZerar')} max=${f.dataProva || undefined} /><//>
            ${atalhos.length > 0 && html`<div class="chips span-2">
              <span class="texto-suave pequeno">Atalhos:</span>
              ${atalhos.map((a) => html`<button type="button" class="chip ${f.dataMetaZerar === a.data ? 'ativo' : ''}" onClick=${() => usarAtalho(a.data)}>${a.n} dias antes da prova</button>`)}
            </div>`}
            <${Field} label="Início dos estudos" hint="Base para o % esperado (linear até a meta)."><input type="date" value=${f.dataInicio} onInput=${set('dataInicio')} max=${todayISO()} /><//>
            <${Field} label="Método de estudo">
              <select value=${f.metodo} onChange=${set('metodo')}>
                <option value="ciclo">Ciclo de estudos (recomendado)</option>
                <option value="cronograma" disabled>Cronograma — em breve</option>
              </select>
            <//>
            <label class="check span-2"><input type="checkbox" checked=${f.ponderarIncidencia} onChange=${set('ponderarIncidencia')} />
              <span>Ponderar o progresso pela incidência <small class="texto-suave">(Alta vale 3, Média 2, Baixa 1)</small></span></label>
          </div>
          ${f.dataMetaZerar && f.dataProva && html`<p class="texto-suave pequeno">Folga para revisão: <b>${daysBetween(f.dataMetaZerar, f.dataProva)} dias</b> entre a meta (${fmtDate(f.dataMetaZerar)}) e a prova.</p>`}
        </section>

        <section class="card">
          <h2 class="card-titulo"><${Termo} dica="ritmo">Ritmo<//></h2>
          <${StatusRitmo} r=${r} naMeta />
        </section>
      </div>

      <section class="card">
        <h2 class="card-titulo">Dados do concurso</h2>
        <div class="grade-form grade-3">
          <${Field} label="Nome *"><input value=${f.nome} onInput=${set('nome')} /><//>
          <${Field} label="Órgão"><input value=${f.orgao} onInput=${set('orgao')} /><//>
          <${Field} label="Banca"><input value=${f.banca} onInput=${set('banca')} /><//>
          <${Field} label="Cargo"><input value=${f.cargo} onInput=${set('cargo')} /><//>
          ${CAMPOS_CONCURSO.filter(([k]) => !CAMPOS_TOPO.includes(k)).map(([k, label, , tipo]) => html`<${Field} label=${label}
            cls=${['observacoes', 'etapas', 'criterios_desempate', 'prova_discursiva', 'link_edital'].includes(k) ? 'span-3' : ''}>
            ${k === 'observacoes'
              ? html`<textarea rows="3" value=${f.infos[k] || ''} onInput=${setInfo(k)}></textarea>`
              : html`<input type=${tipo === 'data' ? 'date' : 'text'} value=${f.infos[k] || ''} onInput=${setInfo(k)}
                  placeholder=${k === 'penalidade_erro' ? 'Nenhuma / 1 errada anula 1 certa' : ''} />`}
          <//>`)}
        </div>
        ${f.infos.link_edital && /^https?:\/\//.test(f.infos.link_edital) && html`<a class="btn btn-link" href=${f.infos.link_edital} target="_blank" rel="noopener noreferrer"><${Icon} name="file" /> Abrir edital</a>`}
      </section>
      ${erro && html`<p class="erro-msg">${erro}</p>`}
      <div class="linha-acoes">
        <button class="btn btn-primario"><${Icon} name="check" /> Salvar</button>
        <span class="espaco"></span>
        <button type="button" class="btn btn-texto-perigo" onClick=${() => {
          if (confirm(`Excluir "${concurso.nome}" e todo o histórico? Essa ação não pode ser desfeita.`)) {
            excluirConcurso(concurso.id);
            navigate('/concursos');
          }
        }}><${Icon} name="trash" /> Excluir concurso</button>
      </div>
    </form>
  </main>`;
}
