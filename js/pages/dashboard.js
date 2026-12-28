import { html } from '../../vendor/preact-htm.js';
import { setUi } from '../store.js';
import {
  disciplinasDe, cicloAtual, ultimoCiclo, cicloProgresso, proximoBloco, proximoAssunto, corDisciplina,
  nomeDisciplina, labelAssunto, ritmo, horasHojeSemana, sequencia, questoesStats, disciplinasMaisFracas,
  temPenalidade, totalSegundos, ciclosDe, modoCiclo, materiasDoCiclo,
} from '../selectors.js';
import { Donut, BarrasQueCrescem, useVirou, useHoje } from '../charts.js';
import { Icon, navigate, ProgressBar, Badge } from '../ui.js';
import { SituacaoConcurso } from '../posEditalModal.js';
import { Termo } from '../dicas.js';
import { fmtHM, fmtPct, fmtDate, fmtDateLong, fmtNum, plural } from '../utils.js';

export function StatusRitmo({ r, compacto = false, naMeta = false }) {
  if (!r.meta) {
    return html`<div class="ritmo ritmo-vazio">
      <p>Defina a data em que quer zerar o edital para acompanhar seu ritmo.</p>
      ${!naMeta && html`<button class="btn btn-pequeno" onClick=${() => navigate(`/c/${r.concursoId}/meta`)}><${Icon} name="target" /> Definir meta</button>`}
    </div>`;
  }
  if (!r.total) return html`<p class="texto-suave">Cadastre os assuntos do edital para calcular o ritmo.</p>`;
  const txt = {
    adiantado: [`Adiantado`, `você está ${plural(r.diffAssuntos, 'assunto', 'assuntos')} à frente`],
    ritmo: ['No ritmo', 'continue assim'],
    inicio: ['Começando', 'conclua o primeiro assunto para medir seu ritmo'],
    atrasado: ['Atrasado', `você está ${plural(r.diffAssuntos, 'assunto', 'assuntos')} atrás`],
  }[r.status];
  return html`<div class="ritmo">
    <div class="ritmo-status ritmo-${r.status}">
      <span class="ritmo-ponto"></span><b>${txt[0]}</b><span>— ${txt[1]}</span>
    </div>
    <${BarrasQueCrescem} id=${naMeta ? null : `ritmo-${r.concursoId}`} cls="ritmo-barras">
      <div class="ritmo-linha"><span>Concluído</span><${ProgressBar} value=${r.pct} /><b>${fmtPct(r.pct)}</b></div>
      <div class="ritmo-linha"><span><${Termo} dica="esperado">Esperado hoje<//></span><${ProgressBar} value=${r.esperado} cor="var(--texto-suave)" /><b>${fmtPct(r.esperado)}</b></div>
    <//>
    ${!compacto && html`<ul class="ritmo-info">
      ${r.diasMeta >= 0 && r.porSemana !== null && r.total > r.concluidos
        ? html`<li>Para zerar até <b>${fmtDate(r.meta)}</b>, conclua <b>${r.diasMeta < 7 ? plural(r.total - r.concluidos, 'assunto', 'assuntos') : `${plural(Math.ceil(r.porSemana), 'assunto', 'assuntos')} por semana`}</b>.</li>`
        : r.total > r.concluidos ? html`<li>A data meta (${fmtDate(r.meta)}) já passou. Atualize sua meta.</li>` : null}
      ${r.total === r.concluidos ? html`<li>Você concluiu todos os assuntos do edital.</li>` : r.projecao
        ? html`<li>No ritmo atual, você zera o edital em <b>${fmtDate(r.projecao)}</b>${r.projecao > r.meta ? html` <span class="txt-perigo">(depois da meta)</span>` : html` <span class="txt-ok">(antes da meta)</span>`}.</li>`
        : html`<li>Conclua o primeiro assunto para ver a projeção.</li>`}
    </ul>`}
  </div>`;
}

export function Dashboard({ concurso }) {
  useHoje(); // "hoje", "nesta semana" e o ritmo viram junto com o dia
  const cid = concurso.id;
  const discs = disciplinasDe(cid);
  const ciclo = cicloAtual(cid);
  const ultimo = ultimoCiclo(cid);
  const prog = cicloProgresso(ciclo);
  const bloco = proximoBloco(ciclo);
  const sugestao = bloco && proximoAssunto(bloco.disciplinaId, ciclo.priorizaIncidencia);
  const r = { ...ritmo(concurso), concursoId: cid };
  const hs = horasHojeSemana(cid);
  const seq = sequencia(cid);
  const qs = questoesStats(cid);
  const fracas = disciplinasMaisFracas(cid);
  const penal = temPenalidade(concurso);
  const ciclosCompletos = ciclosDe(cid).filter((c) => c.concluidoEm).length;
  const infos = concurso.infos || {};
  const virou = useVirou(bloco?.id);

  const passos = [
    { ok: discs.length > 0, txt: 'Cadastrar o edital', acao: () => navigate(`/c/${cid}/edital`) },
    { ok: !!ultimo, txt: 'Montar o ciclo de estudos', acao: () => navigate(`/c/${cid}/ciclo`) },
    { ok: !!concurso.dataMetaZerar, txt: 'Definir a meta para zerar o edital', acao: () => navigate(`/c/${cid}/meta`) },
  ];
  const onboarding = passos.some((p) => !p.ok);

  return html`<main class="pagina">
    <div class="pagina-topo">
      <div>
        <p class="sobretitulo">${[concurso.orgao, concurso.banca, concurso.cargo].filter(Boolean).join(' · ') || 'Painel do concurso'}</p>
        <h1 class="titulo">${concurso.nome}</h1>
        <${SituacaoConcurso} concurso=${concurso} temEdital=${r.total > 0} />
      </div>
      ${r.diasProva !== null && html`<div class="contagem">
        <span class="numero-grande ${r.diasProva <= 30 ? 'txt-primaria' : ''}">${r.diasProva >= 0 ? r.diasProva : '—'}</span>
        <span class="texto-suave">${r.diasProva >= 0 ? `dias para a prova · ${fmtDateLong(concurso.dataProva)}` : `prova em ${fmtDate(concurso.dataProva)}`}</span>
      </div>`}
    </div>

    ${onboarding && html`<section class="card onboarding">
      <h2 class="card-titulo">Primeiros passos</h2>
      <ol class="passos-check">
        ${passos.map((p, i) => html`<li class=${p.ok ? 'ok' : ''}>
          <span class="passo-num">${p.ok ? html`<${Icon} name="check" size=${14} />` : i + 1}</span>
          <span>${p.txt}</span>
          ${!p.ok && html`<button class="btn btn-pequeno" onClick=${p.acao}>Fazer agora <${Icon} name="arrowRight" size=${14} /></button>`}
        </li>`)}
      </ol>
    </section>`}

    <div class="grade-dash">
      <div class="coluna-dash">
      <section class="card card-proximo">
        <h2 class="card-titulo">${ciclo && modoCiclo(ciclo) === 'livre' ? 'Escolha a matéria' : 'Próximo bloco'}</h2>
        ${ciclo && modoCiclo(ciclo) === 'livre'
          ? html`<div class="lista-materias-mini">
              ${materiasDoCiclo(ciclo).map((m) => html`<button class="materia-mini" disabled=${m.saldo < 60} style=${{ '--cor': corDisciplina(m.disciplinaId) }}
                onClick=${() => setUi({ iniciar: { disciplinaId: m.disciplinaId } })}>
                <span class="ponto-cor"></span>
                <span class="materia-mini-nome">${nomeDisciplina(m.disciplinaId)}</span>
                <span class="texto-suave pequeno">${m.saldo >= 60 ? `resta ${fmtHM(m.saldo)}` : 'completa'}</span>
                ${m.saldo >= 60 && html`<${Icon} name="play" size=${13} />`}
              </button>`)}
            </div>`
          : bloco
          ? html`<div class="proximo ${virou ? 'virou' : ''}" key=${bloco.id} style=${{ '--cor': corDisciplina(bloco.disciplinaId) }}>
              <span class="proximo-faixa"></span>
              <div>
                <span class="sobretitulo">Ciclo ${ciclo.numero} · bloco ${bloco.posicao + 1} de ${ciclo.blocos.length}</span>
                <h3 class="proximo-nome">${nomeDisciplina(bloco.disciplinaId)}</h3>
                <p class="texto-suave">${sugestao ? labelAssunto(sugestao) : 'Todos os assuntos concluídos — hora de revisar ou fazer questões'}</p>
                <p class="proximo-tempo"><${Icon} name="clock" size=${15} /> ${bloco.duracaoMin} min${bloco.segundosFeitos ? ` · ${fmtHM(bloco.segundosFeitos)} já feitos` : ''}</p>
              </div>
            </div>
            <button class="btn btn-primario btn-bloco" onClick=${() => setUi({ iniciar: { blocoId: bloco.id } })}><${Icon} name="play" /> Iniciar bloco</button>`
          : html`<p class="texto-suave">${ultimo ? `Ciclo ${ultimo.numero} concluído! Monte o próximo ciclo.` : 'Monte seu ciclo para ver aqui o próximo bloco.'}</p>
            <button class="btn btn-primario" onClick=${() => navigate(`/c/${cid}/ciclo`)}><${Icon} name="refresh" /> ${ultimo ? 'Iniciar próximo ciclo' : 'Montar ciclo'}</button>`}
      </section>

      <section class="card card-horas">
        <h2 class="card-titulo"><${Termo} dica="horasLiquidas">Horas líquidas<//></h2>
        <div class="kpis">
          <div class="kpi"><span class="kpi-valor">${fmtHM(hs.hoje)}</span><span class="kpi-label">hoje</span></div>
          <div class="kpi"><span class="kpi-valor">${fmtHM(hs.semana)}</span><span class="kpi-label">nesta semana</span></div>
          <div class="kpi"><span class="kpi-valor"><${Icon} name="flame" size=${20} cls=${seq ? 'txt-primaria' : ''} /> ${seq}</span><span class="kpi-label"><${Termo} dica="diasSeguidos">${seq === 1 ? 'dia seguido' : 'dias seguidos'}<//></span></div>
          <div class="kpi"><span class="kpi-valor">${fmtHM(totalSegundos(cid), { short: true })}</span><span class="kpi-label">total · ${plural(ciclosCompletos, 'ciclo', 'ciclos')}</span></div>
        </div>
      </section>
      </div>
      <div class="coluna-dash">
      <section class="card card-ciclo-mini">
        <h2 class="card-titulo"><${Termo} dica="ciclo">Ciclo atual<//></h2>
        ${ciclo
          ? html`<div class="ciclo-mini">
              <${Donut} id=${`inicio-${cid}`} size=${150} thickness=${18} slices=${ciclo.disciplinas.map((d) => ({
                key: d.disciplinaId, value: prog.porDisc[d.disciplinaId]?.total || 0,
                filled: prog.porDisc[d.disciplinaId] ? prog.porDisc[d.disciplinaId].feito / prog.porDisc[d.disciplinaId].total : 0,
                color: corDisciplina(d.disciplinaId), label: nomeDisciplina(d.disciplinaId),
              }))}>
                <span class="rosca-pct">${fmtPct(prog.pct)}</span>
              <//>
              <dl class="kpis-vert">
                <div><dt>Feito</dt><dd>${fmtHM(prog.feito)}</dd></div>
                <div><dt>Restante</dt><dd>${fmtHM(prog.restante)}</dd></div>
                <div><dt><${Termo} dica="blocos">Blocos<//></dt><dd>${prog.blocosFeitos}/${prog.blocosTotal}</dd></div>
              </dl>
            </div>
            <button class="btn btn-link" onClick=${() => navigate(`/c/${cid}/ciclo`)}>Ver ciclo <${Icon} name="arrowRight" size=${14} /></button>`
          : html`<p class="texto-suave">Nenhum ciclo em andamento.</p>`}
      </section>

      <section class="card card-questoes">
        <h2 class="card-titulo">Questões</h2>
        ${qs.geral.feitas
          ? html`<div class="kpis">
              <div class="kpi"><span class="kpi-valor">${fmtPct(qs.geral.pct)}</span><span class="kpi-label">de acerto · ${fmtNum(qs.geral.feitas)} questões</span></div>
              ${penal && html`<div class="kpi"><span class="kpi-valor">${fmtPct(qs.geral.liquida)}</span><span class="kpi-label"><${Termo} dica="notaLiquida">nota líquida<//></span></div>`}
            </div>
            ${fracas.length > 0 && html`<div class="fracas">
              <span class="sobretitulo">Disciplinas mais fracas</span>
              ${fracas.map((f) => html`<div class="fraca-linha">
                <span class="ponto-cor" style=${{ background: corDisciplina(f.disciplina.id) }}></span>
                <span>${f.disciplina.nome}</span>
                <b class=${f.pct < 0.6 ? 'txt-perigo' : f.pct < 0.75 ? 'txt-aviso' : 'txt-ok'}>${fmtPct(f.pct)}</b>
              </div>`)}
            </div>`}`
          : html`<p class="texto-suave">Nenhuma questão registrada ainda.</p>`}
        <button class="btn btn-link" onClick=${() => navigate(`/c/${cid}/questoes`)}>Lançar questões <${Icon} name="arrowRight" size=${14} /></button>
      </section>
      </div>
      <div class="coluna-dash">
      <section class="card card-ritmo">
        <h2 class="card-titulo">Edital <span class="texto-suave">· ${r.concluidos}/${r.total} assuntos</span></h2>
        <${StatusRitmo} r=${r} />
      </section>

      <section class="card card-infos">
        <h2 class="card-titulo">Informações do edital</h2>
        <dl class="lista-dados">
          ${concurso.dataProva && html`<div><dt>Prova</dt><dd>${fmtDate(concurso.dataProva)}</dd></div>`}
          ${concurso.dataMetaZerar && html`<div><dt>Meta zerar edital</dt><dd>${fmtDate(concurso.dataMetaZerar)}</dd></div>`}
          ${infos.nota_minima_geral && html`<div><dt>Nota mínima</dt><dd>${infos.nota_minima_geral}</dd></div>`}
          ${infos.nota_corte_anterior && html`<div><dt><${Termo} dica="corte">Nota de corte anterior<//></dt><dd>${infos.nota_corte_anterior}</dd></div>`}
          ${infos.total_questoes && html`<div><dt>Questões</dt><dd>${infos.total_questoes}${infos.tipo_questao ? ` · ${infos.tipo_questao}` : ''}</dd></div>`}
          ${infos.penalidade_erro && html`<div><dt><${Termo} dica="penalidade">Penalidade<//></dt><dd>${infos.penalidade_erro}</dd></div>`}
          ${infos.vagas && html`<div><dt>Vagas</dt><dd>${infos.vagas}</dd></div>`}
          ${infos.etapas && html`<div class="span-2"><dt>Etapas</dt><dd>${String(infos.etapas).split(/;\s*/).map((e) => html`<${Badge}>${e}<//> `)}</dd></div>`}
        </dl>
        <button class="btn btn-link" onClick=${() => navigate(`/c/${cid}/meta`)}>Dados do concurso e meta <${Icon} name="arrowRight" size=${14} /></button>
      </section>
      </div>
    </div>
  </main>`;
}
