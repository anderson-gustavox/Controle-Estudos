import { html, useState } from '../../vendor/preact-htm.js';
import { registrarQuestoes, erroQuestoes } from '../actions.js';
import { excluirComDesfazer } from '../session.js';
import {
  disciplinasDe, assuntosDe, questoesDe, questoesStats, corDisciplina, nomeDisciplina, getAssunto, labelAssunto,
  notaMinimaFracao, temPenalidade,
} from '../selectors.js';
import { Icon, Field, toast, Empty, navigate, ProgressBar } from '../ui.js';
import { Termo } from '../dicas.js';
import { todayISO, fmtDate, fmtPct, fmtNum } from '../utils.js';

const corPct = (p) => (p === null ? '' : p < 0.6 ? 'txt-perigo' : p < 0.75 ? 'txt-aviso' : 'txt-ok');

function FormQuestoes({ concurso }) {
  const discs = disciplinasDe(concurso.id);
  const [f, setF] = useState({ disciplinaId: discs[0]?.id || '', assuntoId: '', feitas: '', acertos: '', data: todayISO(), fonte: concurso.banca || '' });
  const [erro, setErro] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, ...(k === 'disciplinaId' ? { assuntoId: '' } : {}) });
  const feitas = Number(f.feitas) || 0;
  const acertos = Number(f.acertos) || 0;

  function salvar(e) {
    e.preventDefault();
    setErro('');
    if (!f.disciplinaId) return setErro('Escolha a disciplina.');
    const erroQ = erroQuestoes(feitas, acertos);
    if (erroQ) return setErro(erroQ);
    if (!f.data) return setErro('Informe a data.');
    registrarQuestoes({
      concursoId: concurso.id, disciplinaId: f.disciplinaId, assuntoId: f.assuntoId || null,
      feitas, acertos, data: f.data, fonte: f.fonte.trim(),
    });
    toast(`${feitas} questões registradas (${fmtPct(acertos / feitas)} de acerto).`);
    setF({ ...f, feitas: '', acertos: '' });
  }

  return html`<form class="card form-questoes" onSubmit=${salvar}>
    <h2 class="card-titulo">Lançamento rápido</h2>
    <div class="grade-form grade-questoes">
      <${Field} label="Disciplina">
        <select value=${f.disciplinaId} onChange=${set('disciplinaId')}>${discs.map((d) => html`<option value=${d.id}>${d.nome}</option>`)}</select>
      <//>
      <${Field} label="Assunto (opcional)">
        <select value=${f.assuntoId} onChange=${set('assuntoId')}>
          <option value="">— Disciplina inteira —</option>
          ${assuntosDe(f.disciplinaId).map((a) => html`<option value=${a.id}>${labelAssunto(a)}</option>`)}
        </select>
      <//>
      <${Field} label="Feitas"><input type="number" min="1" inputmode="numeric" value=${f.feitas} onInput=${set('feitas')} /><//>
      <${Field} label="Acertos"><input type="number" min="0" inputmode="numeric" value=${f.acertos} onInput=${set('acertos')} /><//>
      <${Field} label="Erros"><input value=${feitas ? Math.max(0, feitas - acertos) : ''} disabled /><//>
      <${Field} label="Data"><input type="date" value=${f.data} onInput=${set('data')} max=${todayISO()} /><//>
      <${Field} label="Fonte / banca"><input value=${f.fonte} onInput=${set('fonte')} placeholder="Opcional" /><//>
      <div class="campo campo-botao"><button class="btn btn-primario btn-bloco"><${Icon} name="plus" /> Registrar</button></div>
    </div>
    ${feitas > 0 && acertos <= feitas && html`<p class="texto-suave pequeno">Aproveitamento: <b class=${corPct(acertos / feitas)}>${fmtPct(acertos / feitas)}</b></p>`}
    ${erro && html`<p class="erro-msg">${erro}</p>`}
  </form>`;
}

export function QuestoesPage({ concurso }) {
  const cid = concurso.id;
  const discs = disciplinasDe(cid);
  const stats = questoesStats(cid);
  const penal = temPenalidade(concurso);
  const [aberta, setAberta] = useState(null);
  const [limite, setLimite] = useState(15);
  const [antigas] = useState(() => new Set(questoesDe(cid).map((q) => q.id))); // o que já estava aqui não anima
  const registros = [...questoesDe(cid)].reverse().sort( // no mesmo dia, o último lançado vem primeiro
    (a, b) => (b.data > a.data ? 1 : b.data < a.data ? -1 : 0));
  const novo = (q) => !antigas.has(q.id);

  if (!discs.length) {
    return html`<main class="pagina"><${Empty} icon="list" title="Cadastre o edital primeiro">
      <p>As questões são lançadas por disciplina e assunto.</p>
      <button class="btn btn-primario" onClick=${() => navigate(`/c/${cid}/edital`)}>Ir para o edital</button>
    <//></main>`;
  }

  return html`<main class="pagina">
    <div class="pagina-topo">
      <div>
        <p class="sobretitulo">Questões</p>
        <h1 class="titulo">${stats.geral.feitas ? html`<span key=${stats.geral.feitas} class="pct-geral ${corPct(stats.geral.pct)} ${registros.some(novo) ? 'somou' : ''}">${fmtPct(stats.geral.pct)}</span> de acerto` : 'Registre suas questões'}</h1>
        ${stats.geral.feitas > 0 && html`<p class="texto-suave">${fmtNum(stats.geral.feitas)} questões · ${fmtNum(stats.geral.acertos)} acertos · ${fmtNum(stats.geral.erros)} erros
          ${penal && html` · <${Termo} dica="notaLiquida">nota líquida<//> <b class=${corPct(stats.geral.liquida)}>${fmtPct(stats.geral.liquida)}</b>`}</p>`}
      </div>
    </div>

    <${FormQuestoes} concurso=${concurso} />

    <section class="card">
      <h2 class="card-titulo">Por disciplina e assunto</h2>
      <table class="tabela tabela-questoes tabela-cartao">
        <thead><tr>
          <th>Disciplina</th><th class="num">Feitas</th><th class="num">Acertos</th><th class="num">%</th>
          ${penal && html`<th class="num"><${Termo} dica="notaLiquida">Líquida<//></th>`}<th class="num"><${Termo} dica="minimo">Mínimo<//></th><th></th>
        </tr></thead>
        <tbody>
          ${discs.map((d) => {
            const s = stats.porDisc[d.id];
            const min = notaMinimaFracao(d);
            const assuntos = assuntosDe(d.id).filter((a) => stats.porAssunto[a.id]);
            const abre = aberta === d.id;
            return html`
              <tr class="linha-disc ${assuntos.length ? 'clicavel' : ''} ${abre ? 'aberta' : ''}" onClick=${() => assuntos.length && setAberta(abre ? null : d.id)}>
                <td class="celula-titulo">${assuntos.length ? html`<${Icon} name="chevronDown" cls="seta" size=${14} />` : html`<span class="icone-espaco"></span>`}
                  <span class="ponto-cor" style=${{ background: corDisciplina(d.id) }}></span> ${d.nome}</td>
                <td class="num" data-rotulo="Feitas">${s ? fmtNum(s.feitas) : '—'}</td>
                <td class="num" data-rotulo="Acertos">${s ? fmtNum(s.acertos) : '—'}</td>
                <td class="num" data-rotulo="%"><b class=${s ? corPct(s.pct) : ''}>${s ? fmtPct(s.pct) : '—'}</b></td>
                ${penal && html`<td class="num" data-rotulo="Líquida">${s ? fmtPct(s.liquida) : '—'}</td>`}
                <td class="num" data-rotulo="Mínimo">${min !== null
                  ? html`<span class=${s ? (s.pct >= min ? 'txt-ok' : 'txt-perigo') : 'texto-suave'} title=${s ? (s.pct >= min ? 'Acima do mínimo' : 'Abaixo do mínimo') : ''}>${fmtPct(min)}</span>`
                  : html`<span class="texto-suave">—</span>`}</td>
                <td class="col-barra">${s && html`<div class="barra-com-marca"><${ProgressBar} value=${s.pct} cor=${corDisciplina(d.id)} />
                  ${min !== null && html`<span class="marca-minimo" style=${{ left: min * 100 + '%' }} title="Nota mínima"></span>`}</div>`}</td>
              </tr>
              ${abre && assuntos.map((a, i) => {
                const sa = stats.porAssunto[a.id];
                return html`<tr class="linha-assunto" key=${a.id} style=${{ '--i': Math.min(i, 7) }}>
                  <td class="celula-titulo">${labelAssunto(a)}</td>
                  <td class="num" data-rotulo="Feitas">${fmtNum(sa.feitas)}</td><td class="num" data-rotulo="Acertos">${fmtNum(sa.acertos)}</td>
                  <td class="num" data-rotulo="%"><b class=${corPct(sa.pct)}>${fmtPct(sa.pct)}</b></td>
                  ${penal && html`<td class="num" data-rotulo="Líquida">${fmtPct(sa.liquida)}</td>`}
                  <td></td><td class="col-barra"><${ProgressBar} value=${sa.pct} cor=${corDisciplina(d.id)} /></td>
                </tr>`;
              })}`;
          })}
        </tbody>
      </table>
    </section>

    <section class="card">
      <h2 class="card-titulo">Registros</h2>
      ${registros.length === 0
        ? html`<p class="texto-suave">Nenhum registro ainda.</p>`
        : html`<table class="tabela tabela-cartao tabela-registros">
            <thead><tr><th>Data</th><th>Disciplina / assunto</th><th class="num">Feitas</th><th class="num">Acertos</th><th class="num">%</th><th>Fonte</th><th></th></tr></thead>
            <tbody>${registros.slice(0, limite).map((q) => html`<tr key=${q.id} class=${novo(q) ? 'registro-novo' : ''}>
              <td data-rotulo="Data">${fmtDate(q.data)}</td>
              <td class="celula-titulo"><span class="ponto-cor" style=${{ background: corDisciplina(q.disciplinaId) }}></span> ${nomeDisciplina(q.disciplinaId)}
                ${q.assuntoId && getAssunto(q.assuntoId) && html`<br /><small class="texto-suave">${labelAssunto(getAssunto(q.assuntoId))}</small>`}</td>
              <td class="num" data-rotulo="Feitas">${q.feitas}</td><td class="num" data-rotulo="Acertos">${q.acertos}</td>
              <td class="num" data-rotulo="%"><b class=${corPct(q.acertos / q.feitas)}>${fmtPct(q.acertos / q.feitas)}</b></td>
              <td class="texto-suave" data-rotulo="Fonte">${q.fonte || '—'}</td>
              <td class="celula-acao"><button class="btn-icone btn-icone-p" title="Excluir" aria-label="Excluir registro" onClick=${() => excluirComDesfazer(q.id)}><${Icon} name="trash" size=${15} /></button></td>
            </tr>`)}</tbody>
          </table>
          ${registros.length > limite && html`<button class="btn btn-link" onClick=${() => setLimite(limite + 30)}>Mostrar mais</button>`}`}
    </section>
  </main>`;
}

