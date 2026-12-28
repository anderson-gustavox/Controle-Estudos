import { html, useState } from '../../vendor/preact-htm.js';
import { excluirSessao, registrarSessaoManual, erroSessaoManual, MINUTOS_MAX } from '../actions.js';
import {
  disciplinasDe, assuntosDe, horasPorDia, horasPorDisciplina, totalSegundos, questoesStats, evolucaoAcertos,
  segundosPorDia, assuntosMaisFracos, corDisciplina, nomeDisciplina, sessoesDe, getAssunto, labelAssunto, ciclosDe, sequencia,
  temPenalidade, editalProgresso,
} from '../selectors.js';
import { LineChart, BarChart, Heatmap, BarrasQueCrescem, useHoje } from '../charts.js';
import { Icon, Modal, Field, toast, ProgressBar } from '../ui.js';
import { Termo } from '../dicas.js';
import {
  todayISO, addDaysISO, fmtHM, fmtPct, fmtNum, fmtDate, fmtDateShort, tsToISO, weekdayShort, parseNumberBR, plural,
} from '../utils.js';

function SessaoManualModal({ concurso, onClose }) {
  const discs = disciplinasDe(concurso.id);
  const [f, setF] = useState({ disciplinaId: discs[0]?.id || '', assuntoId: '', data: todayISO(), minutos: 50 });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, ...(k === 'disciplinaId' ? { assuntoId: '' } : {}) });
  function salvar() {
    if (!f.disciplinaId) return toast('Escolha a disciplina.', 'erro');
    const erro = erroSessaoManual(f.data, Number(f.minutos));
    if (erro) return toast(erro, 'erro');
    registrarSessaoManual({
      concursoId: concurso.id, disciplinaId: f.disciplinaId, assuntoIds: f.assuntoId ? [f.assuntoId] : [],
      dataISO: f.data, minutos: Number(f.minutos),
    });
    toast('Sessão registrada.');
    onClose();
  }
  return html`<${Modal} title="Registrar estudo feito fora do app" onClose=${onClose}
    footer=${html`<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" onClick=${salvar}>Salvar</button>`}>
    <div class="grade-form">
      <${Field} label="Disciplina"><select value=${f.disciplinaId} onChange=${set('disciplinaId')}>${discs.map((d) => html`<option value=${d.id}>${d.nome}</option>`)}</select><//>
      <${Field} label="Assunto"><select value=${f.assuntoId} onChange=${set('assuntoId')}><option value="">—</option>${assuntosDe(f.disciplinaId).map((a) => html`<option value=${a.id}>${labelAssunto(a)}</option>`)}</select><//>
      <${Field} label="Data"><input type="date" value=${f.data} max=${todayISO()} onInput=${set('data')} /><//>
      <${Field} label="Minutos líquidos"><input type="number" inputmode="numeric" min="1" max=${MINUTOS_MAX} value=${f.minutos} onInput=${set('minutos')} /><//>
    </div>
    <p class="texto-suave pequeno">As horas entram nos próximos blocos pendentes dessa disciplina no ciclo atual.</p>
  <//>`;
}

/** Sessão que passou da meia-noite: quanto contou em cada dia. */
function DiasDaSessao({ s }) {
  const dias = Object.entries(segundosPorDia(s));
  return dias.length > 1 && html`<br /><small class="texto-suave">${dias.map(([d, seg]) => `${fmtDateShort(d)}: ${fmtHM(seg)}`).join(' · ')}</small>`;
}

export function EstatisticasPage({ concurso }) {
  const cid = concurso.id;
  const hoje = useHoje();
  const [manual, setManual] = useState(false);
  const [limite, setLimite] = useState(10);
  const porDia = horasPorDia(cid);
  const hD = horasPorDisciplina(cid);
  const discs = disciplinasDe(cid);
  const qs = questoesStats(cid);
  const evol = evolucaoAcertos(cid);
  const fracos = assuntosMaisFracos(cid, 10);
  const fracosMin = fracos.length ? 10 : 5;
  const fracosLista = fracos.length ? fracos : assuntosMaisFracos(cid, 5);
  const total = totalSegundos(cid);
  const completos = ciclosDe(cid).filter((c) => c.concluidoEm).length;
  const sessoes = [...sessoesDe(cid)].sort((a, b) => b.inicio - a.inicio);
  const diasEstudados = Object.keys(porDia).length;
  const penal = temPenalidade(concurso);
  const edital = editalProgresso(cid);
  const minGeral = parseNumberBR(concurso.infos?.nota_minima_geral);
  const refMin = minGeral !== null ? (String(concurso.infos.nota_minima_geral).includes('%') || minGeral > 1 ? minGeral / 100 : minGeral) : null;

  const ultimos30 = Array.from({ length: 30 }, (_, i) => addDaysISO(hoje, i - 29)).map((d) => ({
    label: fmtDateShort(d), value: (porDia[d] || 0) / 3600, tip: `${weekdayShort(d)} ${fmtDate(d)}: ${fmtHM(porDia[d] || 0)}`,
  }));
  const maxDisc = Math.max(...Object.values(hD), 1);

  return html`<main class="pagina">
    <div class="pagina-topo">
      <div>
        <p class="sobretitulo">Estatísticas</p>
        <h1 class="titulo">Seu desempenho</h1>
      </div>
      <div class="acoes"><button class="btn" onClick=${() => setManual(true)}><${Icon} name="plus" /> Registrar estudo manual</button></div>
    </div>

    <section class="kpis kpis-cards">
      <div class="card kpi"><span class="kpi-valor">${fmtHM(total, { short: true })}</span><span class="kpi-label"><${Termo} dica="horasLiquidas">horas líquidas<//></span></div>
      <div class="card kpi"><span class="kpi-valor">${completos}</span><span class="kpi-label">${completos === 1 ? 'ciclo completo' : 'ciclos completos'}</span></div>
      <div class="card kpi"><span class="kpi-valor">${diasEstudados}</span><span class="kpi-label">dias estudados · ${sequencia(cid)} seguidos</span></div>
      <div class="card kpi"><span class="kpi-valor">${fmtPct(edital.pct)}</span><span class="kpi-label"><${Termo} dica="editalConcluido">do edital concluído<//></span></div>
      <div class="card kpi"><span class="kpi-valor">${fmtNum(qs.geral.feitas)}</span><span class="kpi-label">questões</span></div>
      <div class="card kpi"><span class="kpi-valor">${fmtPct(qs.geral.pct)}</span><span class="kpi-label">de acerto${penal && html` · <${Termo} dica="notaLiquida">líquida<//> ${fmtPct(qs.geral.liquida)}`}</span></div>
    </section>

    <div class="grade-2">
      <section class="card">
        <h2 class="card-titulo">Evolução do % de acerto <span class="texto-suave">· por semana</span></h2>
        ${evol.length
          ? html`<${LineChart} id=${`acertos-${cid}`} points=${evol.map((p) => ({ x: fmtDateShort(p.x), y: p.pct, tip: `Semana de ${fmtDate(p.x)}: ${fmtPct(p.pct)} em ${p.feitas} questões` }))}
              refLine=${refMin} refLabel=${refMin !== null ? `mínimo ${fmtPct(refMin)}` : ''} />`
          : html`<p class="texto-suave">Registre questões para ver sua evolução.</p>`}
      </section>

      <section class="card">
        <h2 class="card-titulo">Horas por dia <span class="texto-suave">· últimos 30 dias</span></h2>
        <${BarChart} id=${`dias-${cid}`} data=${ultimos30} yFmt=${(v) => `${fmtNum(v, v < 10 && v % 1 ? 1 : 0)}h`} labelEvery=${5} />
      </section>

      <section class="card">
        <h2 class="card-titulo">Horas por disciplina</h2>
        ${discs.length === 0 ? html`<p class="texto-suave">Sem disciplinas.</p>` : html`<${BarrasQueCrescem} id=${`disciplinas-${cid}`} cls="hbarras">
          ${discs.map((d) => html`<div class="hbarra">
            <span class="hbarra-nome"><span class="ponto-cor" style=${{ background: corDisciplina(d.id) }}></span>${d.nome}</span>
            <${ProgressBar} value=${(hD[d.id] || 0) / maxDisc} cor=${corDisciplina(d.id)} />
            <b>${fmtHM(hD[d.id] || 0)}</b>
          </div>`)}
        <//>`}
      </section>

      <section class="card">
        <h2 class="card-titulo"><${Termo} dica="fracos">Assuntos mais fracos<//> <span class="texto-suave">· mín. ${fracosMin} questões</span></h2>
        ${fracosLista.length === 0
          ? html`<p class="texto-suave">Ainda não há volume de questões por assunto. Registre questões vinculadas a assuntos.</p>`
          : html`<ol class="ranking">${fracosLista.map((f, i) => html`<li>
              <span class="ranking-pos">${i + 1}</span>
              <div><span>${labelAssunto(f.assunto)}</span><small class="texto-suave">${nomeDisciplina(f.assunto.disciplinaId)} · ${f.feitas} questões</small></div>
              <b class=${f.pct < 0.6 ? 'txt-perigo' : f.pct < 0.75 ? 'txt-aviso' : 'txt-ok'}>${fmtPct(f.pct)}</b>
            </li>`)}</ol>`}
      </section>
    </div>

    <section class="card">
      <h2 class="card-titulo"><${Termo} dica="constancia">Constância<//></h2>
      <${Heatmap} id=${`constancia-${cid}`} porDia=${porDia} />
    </section>

    <section class="card">
      <h2 class="card-titulo">Sessões de estudo</h2>
      ${sessoes.length === 0
        ? html`<p class="texto-suave">Nenhuma sessão registrada.</p>`
        : html`<table class="tabela tabela-cartao tabela-registros">
            <thead><tr><th>Data</th><th>Disciplina / assuntos</th><th class="num">Líquido</th><th class="num">Pausas</th><th></th></tr></thead>
            <tbody>${sessoes.slice(0, limite).map((s, i) => html`<tr key=${s.id} class=${i >= 10 ? 'linha-nova' : ''} style=${i >= 10 ? { '--i': Math.min(i - limite + 30, 8) } : null}>
              <td data-rotulo="Data">${fmtDate(tsToISO(s.inicio))}${s.manual ? html` <span class="badge">manual</span>` : html`<br /><small class="texto-suave">${new Date(s.inicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small>`}</td>
              <td class="celula-titulo"><span class="ponto-cor" style=${{ background: corDisciplina(s.disciplinaId) }}></span> ${nomeDisciplina(s.disciplinaId)}
                ${s.assuntoIds?.length > 0 && html`<br /><small class="texto-suave">${s.assuntoIds.map((id) => labelAssunto(getAssunto(id))).filter(Boolean).join('; ')}</small>`}</td>
              <td class="num" data-rotulo="Líquido"><span>${fmtHM(s.segundosLiquidos)}<${DiasDaSessao} s=${s} /></span></td>
              <td class="num texto-suave" data-rotulo="Pausas">${s.pausas?.length ? plural(s.pausas.length, 'pausa', 'pausas') : '—'}</td>
              <td class="celula-acao"><button class="btn-icone btn-icone-p" title="Excluir sessão" aria-label="Excluir sessão" onClick=${() => confirm('Excluir esta sessão? As horas saem das estatísticas (o progresso já creditado no ciclo não é desfeito).') && excluirSessao(s.id)}><${Icon} name="trash" size=${15} /></button></td>
            </tr>`)}</tbody>
          </table>
          ${sessoes.length > limite && html`<button class="btn btn-link" onClick=${() => setLimite(limite + 30)}>Mostrar mais</button>`}`}
    </section>
    ${manual && html`<${SessaoManualModal} concurso=${concurso} onClose=${() => setManual(false)} />`}
  </main>`;
}
