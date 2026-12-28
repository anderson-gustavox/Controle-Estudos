import { html, useEffect, useRef, useState } from '../../vendor/preact-htm.js';
import { ui, setUi } from '../store.js';
import { salvarCiclo, encerrarCiclo, alternarBloco, definirModoCiclo } from '../actions.js';
import {
  disciplinasDe, ciclosDe, cicloAtual, ultimoCiclo, cicloProgresso, proximoBloco, corDisciplina, nomeDisciplina,
  totalSegundos, sessoesDe, assuntosDe, proximoAssunto, labelAssunto, materiasDoCiclo, modoCiclo,
} from '../selectors.js';
import { gerarCiclo, pesosSugeridos, resumoBlocos, PESO_MAX } from '../cycle.js';
import { Donut, useVirou } from '../charts.js';
import { voarEmArco } from '../movimento.js';
import { Icon, Empty, navigate, toast, ProgressBar, Field, Deslizante } from '../ui.js';
import { Termo } from '../dicas.js';
import { fmtHM, fmtPct, fmtNum, fmtDate, tsToISO, plural, clamp } from '../utils.js';

/* -------------------------------- Wizard -------------------------------- */

function Pips({ valor, onChange, cor }) {
  // Só os bloquinhos que mudaram se mexem, um atrás do outro, a partir do valor anterior
  const mudou = useRef({ de: valor, ate: valor });
  if (mudou.current.ate !== valor) mudou.current = { de: mudou.current.ate, ate: valor };
  const { de } = mudou.current;
  const ordem = (i) => (i >= Math.min(de, valor) && i < Math.max(de, valor) ? (valor > de ? i - de : de - 1 - i) : -1);
  return html`<div class="pips" role="slider" aria-valuemin="0" aria-valuemax=${PESO_MAX} aria-valuenow=${valor} tabindex="0"
    onKeyDown=${(e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(clamp(valor + 1, 0, PESO_MAX));
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(clamp(valor - 1, 0, PESO_MAX));
    }}>
    ${Array.from({ length: PESO_MAX }, (_, i) => html`<button type="button" class="pip ${i < valor ? 'on' : ''} ${ordem(i) >= 0 ? 'mexeu' : ''}" tabindex="-1"
      style=${{ background: i < valor ? cor : '', '--i': Math.max(0, ordem(i)) }} aria-label=${`Peso ${i + 1}`}
      onClick=${() => onChange(valor === i + 1 ? i : i + 1)}></button>`)}
  </div>`;
}

const HORAS_MAX = 500; // acima disso são milhares de blocos, e a tela congela

function CicloWizard({ concurso, base, substituir, onClose }) {
  const cid = concurso.id;
  const discs = disciplinasDe(cid).filter((d) => !d.foraDoEdital);
  const sugeridos = pesosSugeridos(discs);
  const pesosIniciais = {};
  for (const d of discs) {
    const anterior = base?.disciplinas.find((x) => x.disciplinaId === d.id);
    pesosIniciais[d.id] = anterior ? anterior.peso : base?.semPeso?.includes(d.id) ? 0 : sugeridos[d.id];
  }
  const [horasDia, setHorasDia] = useState(base?.horasDia ?? 3);
  const [dias, setDias] = useState(base?.diasSemana ?? 6);
  const [totalManual, setTotalManual] = useState(base && base.horasTotal !== base.horasDia * base.diasSemana ? base.horasTotal : null);
  const [duracao, setDuracao] = useState(base?.duracaoBlocoMin ?? 50);
  const [pesos, setPesos] = useState(pesosIniciais);
  const [prioriza, setPrioriza] = useState(base?.priorizaIncidencia ?? true);
  const [{ passo, lado, fica }, setEtapa] = useState({ passo: 1 });
  // Avançar entra pela direita e voltar, pela esquerda. A rosca é a mesma nos passos 2 e 3: entre eles, ela não se mexe
  const setPasso = (p) => p !== passo && setEtapa({ passo: p, lado: p > passo ? 'dir' : 'esq', fica: Math.min(p, passo) >= 2 });
  const topo = useRef();
  // Ao trocar de passo, volta ao começo do assistente (senão a tela fica parada no fim do passo novo)
  useEffect(() => {
    if (topo.current?.getBoundingClientRect().top < 0) topo.current.scrollIntoView({ block: 'start' });
  }, [passo]);

  const sugerido = Math.round(Number(horasDia) * Number(dias) * 10) / 10;
  const horasTotal = totalManual ?? sugerido; // vazio enquanto a pessoa digita
  const grande = Number(horasTotal) > HORAS_MAX;
  const { blocos, total: totalBlocos, excedeMinimo } = resumoBlocos(pesos, Math.min(Number(horasTotal) || 0, HORAS_MAX), Math.max(5, Number(duracao) || 50));
  const horasReais = (totalBlocos * (Number(duracao) || 0)) / 60;
  const ativos = discs.filter((d) => pesos[d.id] > 0);
  const numero = substituir ? substituir.numero : (ultimoCiclo(cid)?.numero ?? 0) + 1;

  const valido = horasDia > 0 && dias > 0 && horasTotal > 0 && !grande && duracao >= 5 && ativos.length > 0;

  function gerar() {
    if (!valido) return toast('Revise as configurações: horas, dias, duração e ao menos uma disciplina com peso.', 'erro');
    if (substituir && !confirm('Reconfigurar o ciclo atual recria os blocos e zera o progresso dos blocos deste ciclo (as horas continuam no histórico de sessões). Continuar?')) return;
    const ciclo = gerarCiclo({
      concursoId: cid, numero, horasDia: Number(horasDia), diasSemana: Number(dias), horasTotal: Number(horasTotal),
      duracaoBlocoMin: Number(duracao), priorizaIncidencia: prioriza, pesos, ordem: discs.map((d) => d.id), modo: base?.modo,
    });
    salvarCiclo(ciclo, { substituirId: substituir?.id });
    toast(`Ciclo ${numero} criado com ${plural(ciclo.blocos.length, 'bloco', 'blocos')}.`);
    onClose?.();
  }

  const preview = html`<div class="wizard-preview">
    <${Donut} size=${200} thickness=${24} slices=${discs.map((d) => ({
      key: d.id, value: (blocos[d.id] || 0) * duracao, filled: 1, color: corDisciplina(d.id), label: `${d.nome}: ${fmtHM((blocos[d.id] || 0) * duracao * 60)}`,
    }))}>
      <span class="rosca-pct">${fmtNum(horasReais, horasReais % 1 ? 1 : 0)}h</span>
      <span class="texto-suave pequeno">${plural(totalBlocos, 'bloco', 'blocos')}</span>
    <//>
    ${excedeMinimo
      ? html`<p class="alerta alerta-aviso pequeno centro">
          Com ${plural(ativos.length, 'disciplina', 'disciplinas')}, o ciclo precisa de pelo menos ${plural(ativos.length, 'bloco', 'blocos')} (1 por disciplina):
          ${fmtNum(horasReais, 1)}h em vez de ${fmtNum(horasTotal, 1)}h. Aumente as horas do ciclo, diminua a duração do bloco ou tire disciplinas (peso zero).
        </p>`
      : Math.abs(horasReais - horasTotal) >= 0.05 && horasTotal > 0 && html`<p class="texto-suave pequeno centro">
          Arredondado para blocos inteiros de ${duracao} min (meta: ${fmtNum(horasTotal, 1)}h).
        </p>`}
  </div>`;

  return html`<section class="card wizard ${fica ? 'rosca-fica' : ''}" data-lado=${lado} ref=${topo}>
    <header class="wizard-topo">
      <div>
        <p class="sobretitulo">${substituir ? `Reconfigurar ciclo ${numero}` : `Montar ciclo ${numero}`}</p>
        <h2 class="card-titulo" key=${passo}>${['', 'Sua rotina', 'Peso das disciplinas', 'Revisar e gerar'][passo]}</h2>
      </div>
      <div class="wizard-passos">${[1, 2, 3].map((p) => html`<button aria-label=${`Passo ${p}`} class="wizard-passo ${p === passo ? 'ativo' : p < passo ? 'feito' : ''}" onClick=${() => setPasso(p)}>${p}</button>`)}</div>
      ${onClose && html`<button class="btn-icone" onClick=${onClose} aria-label="Fechar"><${Icon} name="x" /></button>`}
    </header>

    ${passo === 1 && html`<div class="wizard-corpo">
      <div class="grade-form">
        <${Field} label="1. Horas líquidas por dia">
          <div class="stepper">
            <button type="button" class="btn-icone" onClick=${() => setHorasDia(Math.max(0.5, Number(horasDia) - 0.5))} aria-label="Menos meia hora"><${Icon} name="minus" /></button>
            <input type="number" inputmode="decimal" min="0.5" max="16" step="0.5" value=${horasDia} onInput=${(e) => setHorasDia(e.target.value)} />
            <button type="button" class="btn-icone" onClick=${() => setHorasDia(Math.min(16, Number(horasDia) + 0.5))} aria-label="Mais meia hora"><${Icon} name="plus" /></button>
          </div>
        <//>
        <${Field} label="2. Dias de estudo por semana">
          <div class="chips">${[1, 2, 3, 4, 5, 6, 7].map((n) => html`<button type="button" class="chip ${Number(dias) === n ? 'ativo' : ''}" onClick=${() => setDias(n)}>${n}</button>`)}</div>
        <//>
      </div>
      <div class="destaque-calculo">
        <div>
          <span class="sobretitulo">3. Tamanho do ciclo</span>
          <p><b>${fmtNum(horasDia, 1)}h</b> × <b>${dias} dias</b> = <b class="txt-primaria">${fmtNum(sugerido, 1)}h líquidas por semana</b></p>
          <p class="texto-suave pequeno">Sugerimos esse total como tamanho do ciclo. Você estuda o próximo bloco em qualquer dia; quando terminar todos, o ciclo fecha.</p>
        </div>
        <${Field} label="Horas do ciclo">
          <input type="number" inputmode="decimal" min="1" step="0.5" class="input-curto" value=${horasTotal}
            max=${HORAS_MAX} onInput=${(e) => setTotalManual(e.target.value)} onBlur=${() => Number(totalManual) > 0 || setTotalManual(null)} />
        <//>
      </div>
      ${grande && html`<p class="alerta alerta-aviso pequeno">Um ciclo vai até ${HORAS_MAX} horas. Diminua as horas do ciclo.</p>`}
      <${Field} label="4. Duração de cada bloco (min)">
        <div class="chips">
          ${[30, 50, 60, 90, 120].map((m) => html`<button type="button" class="chip ${Number(duracao) === m ? 'ativo' : ''}" onClick=${() => setDuracao(m)}>${m}</button>`)}
          <input type="number" inputmode="numeric" min="5" max="240" class="input-curto" value=${duracao} onInput=${(e) => setDuracao(e.target.value)} />
        </div>
      <//>
      <div class="wizard-rodape"><span class="espaco"></span><button class="btn btn-primario" onClick=${() => setPasso(2)}>Próximo: pesos <${Icon} name="arrowRight" /></button></div>
    </div>`}

    ${passo === 2 && html`<div class="wizard-corpo wizard-pesos">
      <div>
        <p class="texto-suave">Dê mais blocos para o que cai mais e para onde você tem mais dificuldade. Use os bloquinhos ou os botões − / +. Peso zero tira a disciplina do ciclo.</p>
        <div class="pesos">
          ${discs.map((d) => html`<div class="peso-linha ${pesos[d.id] ? '' : 'inativa'}" key=${d.id}>
            <span class="peso-nome"><span class="ponto-cor" style=${{ background: corDisciplina(d.id) }}></span>${d.nome}
              ${d.qtdQuestoes && html`<small class="texto-suave"> · ${d.qtdQuestoes}q${d.peso ? ` × ${d.peso}` : ''}</small>`}</span>
            <div class="peso-controle">
              <button type="button" class="btn-icone btn-icone-p" onClick=${() => setPesos({ ...pesos, [d.id]: clamp(pesos[d.id] - 1, 0, PESO_MAX) })} aria-label="Menos peso"><${Icon} name="minus" size=${16} /></button>
              <${Pips} valor=${pesos[d.id]} cor=${corDisciplina(d.id)} onChange=${(v) => setPesos({ ...pesos, [d.id]: v })} />
              <button type="button" class="btn-icone btn-icone-p" onClick=${() => setPesos({ ...pesos, [d.id]: clamp(pesos[d.id] + 1, 0, PESO_MAX) })} aria-label="Mais peso"><${Icon} name="plus" size=${16} /></button>
            </div>
            <span class="peso-horas">${pesos[d.id] ? html`<b>${fmtHM(blocos[d.id] * duracao * 60)}</b><small class="texto-suave">${plural(blocos[d.id], 'bloco', 'blocos')}</small>` : html`<small class="texto-suave">fora do ciclo</small>`}</span>
          </div>`)}
        </div>
        <div class="linha-acoes">
          <button class="btn btn-link" onClick=${() => setPesos(sugeridos)}><${Icon} name="refresh" size=${15} /> Usar sugestão do edital</button>
          <button class="btn btn-link" onClick=${() => setPesos(Object.fromEntries(discs.map((d) => [d.id, 5])))}>Pesos iguais</button>
        </div>
      </div>
      ${preview}
      <div class="wizard-rodape span-total">
        <button class="btn" onClick=${() => setPasso(1)}><${Icon} name="chevronLeft" /> Voltar</button>
        <span class="espaco"></span>
        <button class="btn btn-primario" onClick=${() => setPasso(3)}>Próximo <${Icon} name="arrowRight" /></button>
      </div>
    </div>`}

    ${passo === 3 && html`<div class="wizard-corpo wizard-pesos">
      <div>
        <dl class="lista-dados">
          <div><dt>Rotina</dt><dd>${fmtNum(horasDia, 1)}h/dia · ${dias} dias/semana</dd></div>
          <div><dt>Ciclo</dt><dd>${fmtNum(horasReais, 1)}h em ${plural(totalBlocos, 'bloco', 'blocos')} de ${duracao} min</dd></div>
          <div><dt>Disciplinas</dt><dd>${ativos.length} de ${discs.length}</dd></div>
          <div><dt>Duração estimada</dt><dd>~${fmtNum(Math.ceil(horasReais / horasDia))} dias de estudo</dd></div>
        </dl>
        <label class="check check-card">
          <input type="checkbox" checked=${prioriza} onChange=${(e) => setPrioriza(e.target.checked)} />
          <span><b>Priorizar incidência</b><br /><small class="texto-suave">Sugerir primeiro os assuntos de incidência Alta, depois Média, depois Baixa (dentro de cada disciplina).</small></span>
        </label>
        <p class="texto-suave pequeno">Os blocos são intercalados para não repetir a mesma disciplina em sequência.</p>
      </div>
      ${preview}
      <div class="wizard-rodape span-total">
        <button class="btn" onClick=${() => setPasso(2)}><${Icon} name="chevronLeft" /> Voltar</button>
        <span class="espaco"></span>
        <button class="btn btn-primario" disabled=${!valido} onClick=${gerar}><${Icon} name="check" /> ${substituir ? 'Recriar ciclo' : 'Gerar ciclo'}</button>
      </div>
    </div>`}
  </section>`;
}

/* ----------------------------- Ciclo atual ----------------------------- */

function Bloco({ ciclo, b, estado }) {
  const virou = useVirou(estado);
  const parcial = b.status !== 'feito' && b.segundosFeitos > 0 ? Math.min(1, b.segundosFeitos / (b.duracaoMin * 60)) : 0;
  function alternar(e) {
    // As horas do bloco vão em arco para a rosca, se ela estiver na tela
    const rosca = document.querySelector('.ciclo-rosca .rosca')?.getBoundingClientRect();
    if (estado !== 'feito' && rosca && rosca.bottom > 160 && rosca.top < window.innerHeight - 80) {
      voarEmArco(e.currentTarget.getBoundingClientRect(), rosca, { cor: corDisciplina(b.disciplinaId) });
    }
    alternarBloco(ciclo.id, b.id);
  }
  return html`<li class="bloco bloco-${estado} ${virou ? 'virou' : ''}" style=${{ '--cor': corDisciplina(b.disciplinaId) }}>
    <button class="bloco-check" onClick=${alternar} title=${estado === 'feito' ? 'Marcar como pendente' : 'Marcar como feito'}>
      ${estado === 'feito' ? html`<${Icon} name="check" size=${14} />` : b.posicao + 1}
    </button>
    <div class="bloco-texto">
      <span class="bloco-nome">${nomeDisciplina(b.disciplinaId)}</span>
      <span class="texto-suave pequeno">${b.duracaoMin} min${parcial ? ` · ${fmtHM(b.segundosFeitos)} feitos` : ''}${estado === 'proximo' ? ' · próximo' : ''}</span>
      ${parcial > 0 && html`<span class="bloco-parcial" style=${{ width: parcial * 100 + '%' }}></span>`}
    </div>
    ${estado !== 'feito' && html`<button class="btn-icone btn-icone-p" title="Estudar este bloco" aria-label="Estudar este bloco" onClick=${() => setUi({ iniciar: { blocoId: b.id } })}><${Icon} name="play" size=${14} /></button>`}
  </li>`;
}

function CicloAtualView({ concurso, ciclo, onReconfigurar }) {
  const prog = cicloProgresso(ciclo);
  const prox = proximoBloco(ciclo);
  const livre = modoCiclo(ciclo) === 'livre';
  const sugestao = prox && proximoAssunto(prox.disciplinaId, ciclo.priorizaIncidencia);
  const virou = useVirou(livre ? 'livre' : prox?.id);

  return html`<div class="ciclo-grid">
    <section class="card ciclo-resumo">
      <div class="ciclo-rosca">
        <${Donut} id=${`ciclo-${ciclo.id}`} size=${240} thickness=${28} title="Progresso do ciclo por disciplina" slices=${ciclo.disciplinas.map((d) => {
          const p = prog.porDisc[d.disciplinaId];
          return {
            key: d.disciplinaId, value: p?.total || 0, filled: p ? p.feito / p.total : 0, color: corDisciplina(d.disciplinaId),
            label: `${nomeDisciplina(d.disciplinaId)}: ${fmtHM(p?.feito || 0)} de ${fmtHM(p?.total || 0)}`,
          };
        })}>
          <span class="rosca-pct">${fmtPct(prog.pct)}</span>
          <span class="texto-suave pequeno">do ciclo ${ciclo.numero}</span>
        <//>
      </div>
      <div class="ciclo-numeros">
        <div class="kpis">
          <div class="kpi"><span class="kpi-valor">${fmtHM(prog.feito)}</span><span class="kpi-label">estudadas</span></div>
          <div class="kpi"><span class="kpi-valor">${fmtHM(prog.total)}</span><span class="kpi-label">total do ciclo</span></div>
          <div class="kpi"><span class="kpi-valor">${fmtHM(prog.restante)}</span><span class="kpi-label">restantes</span></div>
        </div>
        <${ProgressBar} value=${prog.pct} alto label="Progresso do ciclo" />
        <p class="texto-suave pequeno">${prog.blocosFeitos} de ${prog.blocosTotal} blocos · iniciado em ${fmtDate(tsToISO(ciclo.iniciadoEm))}</p>
        <${Deslizante} cls="seletor-modo" papel="radio" rotulo="Como seguir o ciclo" valor=${livre ? 'livre' : 'sequencial'} onChange=${(m) => definirModoCiclo(ciclo.id, m)}
          opcoes=${[
            { v: 'sequencial', rotulo: 'Ordem sugerida', icone: 'list', dica: 'O app diz qual matéria estudar em seguida, alternando entre elas.' },
            { v: 'livre', rotulo: 'Escolha livre', icone: 'grip', dica: 'Você escolhe a matéria. Cada uma continua com um tempo máximo no ciclo.' },
          ]} />
        ${livre && html`<div class="proximo-compacto escolha-livre-aviso ${virou ? 'virou' : ''}">
          <div>
            <span class="sobretitulo">Escolha livre</span>
            <p class="texto-suave pequeno">Estude a matéria que quiser, na ordem que quiser. Cada uma tem um tempo máximo neste ciclo: ao atingir, o app avisa para passar para outra.</p>
          </div>
          <button class="btn btn-primario" onClick=${() => setUi({ iniciar: {} })}><${Icon} name="play" /> Escolher matéria</button>
        </div>`}
        ${!livre && prox && html`<div class="proximo proximo-compacto ${virou ? 'virou' : ''}" key=${prox.id} style=${{ '--cor': corDisciplina(prox.disciplinaId) }}>
          <span class="proximo-faixa"></span>
          <div>
            <span class="sobretitulo">Próximo bloco · ${prox.posicao + 1}</span>
            <h3 class="proximo-nome">${nomeDisciplina(prox.disciplinaId)}</h3>
            <p class="texto-suave pequeno">${sugestao ? labelAssunto(sugestao) : 'Revisão / questões'} · ${prox.duracaoMin} min</p>
          </div>
          <button class="btn btn-primario" onClick=${() => setUi({ iniciar: { blocoId: prox.id } })}><${Icon} name="play" /> Iniciar</button>
        </div>`}
        <div class="linha-acoes">
          <button class="btn btn-pequeno" data-dica="Mudar horas, duração dos blocos e pesos das matérias." onClick=${onReconfigurar}><${Icon} name="settings" size=${15} /> Reconfigurar ciclo</button>
          <button class="btn btn-pequeno" data-dica="Fecha este ciclo antes de terminar os blocos. As horas estudadas continuam no histórico." onClick=${() => {
            if (confirm(`Encerrar o ciclo ${ciclo.numero} agora (com ${fmtPct(prog.pct)} feito) e partir para o próximo?`)) encerrarCiclo(ciclo.id);
          }}><${Icon} name="check" size=${15} /> Encerrar ciclo</button>
        </div>
      </div>
    </section>

    <section class="card">
      <h2 class="card-titulo">Matérias no ciclo <span class="texto-suave">· <${Termo} dica="maximo">tempo máximo por matéria<//></span></h2>
      <table class="tabela tabela-materias tabela-cartao">
        <thead><tr><th>Disciplina</th><th class="num">Feito</th><th class="num">Máximo</th><th class="num">Resta</th><th></th></tr></thead>
        <tbody>
          ${materiasDoCiclo(ciclo).map((m) => html`<tr class=${m.saldo < 60 ? 'materia-completa' : ''}>
            <td class="celula-titulo"><span class="ponto-cor" style=${{ background: corDisciplina(m.disciplinaId) }}></span> ${nomeDisciplina(m.disciplinaId)}
              <div class="barra-celula"><${ProgressBar} value=${m.total ? m.feito / m.total : 0} cor=${corDisciplina(m.disciplinaId)} /></div></td>
            <td class="num" data-rotulo="Feito">${fmtHM(m.feito)}</td>
            <td class="num" data-rotulo="Máximo">${fmtHM(m.total)}</td>
            <td class="num" data-rotulo="Resta">${m.saldo >= 60 ? html`<b>${fmtHM(m.saldo)}</b>` : html`<span class="txt-ok"><${Icon} name="check" size=${14} /> completa</span>`}</td>
            <td class="celula-acao">${m.saldo >= 60 && html`<button class="btn-icone btn-icone-p" aria-label="Estudar" title=${`Estudar ${nomeDisciplina(m.disciplinaId)} (até ${fmtHM(m.saldo)})`}
              onClick=${() => setUi({ iniciar: { disciplinaId: m.disciplinaId } })}><${Icon} name="play" size=${14} /></button>`}</td>
          </tr>`)}
        </tbody>
      </table>
    </section>

    <section class="card span-total">
      <h2 class="card-titulo"><${Termo} dica="blocos">Blocos do ciclo<//> <span class="texto-suave">· ${livre ? 'referência (na escolha livre, o tempo preenche os blocos da matéria)' : 'ordem sugerida, intercalada'}</span></h2>
      <ol class="blocos">
        ${ciclo.blocos.map((b) => {
          const estado = b.status === 'feito' ? 'feito' : !livre && b.id === prox?.id ? 'proximo' : 'pendente';
          return html`<${Bloco} key=${b.id} ciclo=${ciclo} b=${b} estado=${estado} />`;
        })}
      </ol>
    </section>
  </div>`;
}

/* ---------------------------- Ciclo completo ---------------------------- */

const festejados = new Set();
const UMA_HORA = 3600e3;

/** O pico do ciclo: a festa acontece uma vez, logo depois de fechar. Nas próximas visitas fica só o cartão. */
function Celebracao({ ciclo }) {
  const [novo] = useState(() => !festejados.has(ciclo.id) && Date.now() - ciclo.concluidoEm < UMA_HORA);
  const festa = novo && !ui.fecho; // espera o fecho da sessão sair da frente
  useEffect(() => {
    festejados.add(ciclo.id);
  }, []);
  const cores = ciclo.disciplinas.map((d) => corDisciplina(d.disciplinaId));
  return html`<section class="card celebracao ${festa ? 'festa' : ''}">
    <span class="celebracao-trofeu"><${Icon} name="trophy" size=${34} />
      ${festa && html`<span class="celebracao-blocos" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => html`<i style=${{
        '--x': `${((i * 61) % 260) - 40}px`, '--y': `${-50 - ((i * 37) % 70)}px`, '--giro': `${((i * 83) % 360) - 180}deg`, '--i': i % 6,
      }}><b style=${{ background: cores[i % cores.length] || 'var(--primaria)' }}></b></i>`)}</span>`}
    </span>
    <div>
      <h2>Parabéns! Você fechou o ciclo ${ciclo.numero}.</h2>
      <p class="texto-suave">Aproveite para ajustar os pesos: dê mais blocos às disciplinas em que está mais fraco.</p>
    </div>
  </section>`;
}

/* ------------------------------ Histórico ------------------------------ */

function Historico({ concurso }) {
  const ciclos = ciclosDe(concurso.id);
  const completos = ciclos.filter((c) => c.concluidoEm);
  if (!ciclos.length) return null;
  const sessoes = sessoesDe(concurso.id);
  return html`<section class="card">
    <h2 class="card-titulo"><${Termo} dica="acumulador">Acumulador de ciclos<//></h2>
    <div class="kpis">
      <div class="kpi"><span class="kpi-valor">${completos.length}</span><span class="kpi-label">${completos.length === 1 ? 'ciclo completo' : 'ciclos completos'}</span></div>
      <div class="kpi"><span class="kpi-valor">${fmtHM(totalSegundos(concurso.id), { short: true })}</span><span class="kpi-label">horas totais estudadas</span></div>
    </div>
    <table class="tabela tabela-cartao">
      <thead><tr><th>Ciclo</th><th>Início</th><th>Fim</th><th class="num">Horas</th><th>Distribuição de pesos</th></tr></thead>
      <tbody>
        ${[...ciclos].reverse().map((c) => {
          const prog = cicloProgresso(c);
          const segSessoes = sessoes.filter((s) => s.cicloId === c.id).reduce((t, s) => t + s.segundosLiquidos, 0);
          const somaPesos = c.disciplinas.reduce((t, d) => t + d.peso, 0) || 1;
          return html`<tr>
            <td class="celula-titulo"><span class="so-celular">Ciclo </span><b>${c.numero}</b> ${!c.concluidoEm && html`<span class="badge badge-primaria">atual</span>`}</td>
            <td data-rotulo="Início">${fmtDate(tsToISO(c.iniciadoEm))}</td>
            <td data-rotulo="Fim">${c.concluidoEm ? fmtDate(tsToISO(c.concluidoEm)) : '—'}</td>
            <td class="num" data-rotulo="Horas" title=${`Sessões vinculadas a blocos: ${fmtHM(segSessoes)}`}>${fmtHM(prog.feito)} <small class="texto-suave">/ ${fmtHM(prog.total)}</small></td>
            <td class="celula-larga" data-rotulo="Pesos"><div class="barra-empilhada">${c.disciplinas.map((d) => html`<span title=${`${nomeDisciplina(d.disciplinaId)}: peso ${d.peso}`}
              style=${{ width: (d.peso / somaPesos) * 100 + '%', background: corDisciplina(d.disciplinaId) }}></span>`)}</div></td>
          </tr>`;
        })}
      </tbody>
    </table>
  </section>`;
}

/* -------------------------------- Página -------------------------------- */

export function CicloPage({ concurso }) {
  const cid = concurso.id;
  const discs = disciplinasDe(cid).filter((d) => !d.foraDoEdital);
  const atual = cicloAtual(cid);
  const ultimo = ultimoCiclo(cid);
  // Já aberto quando a pessoa vem da atualização do edital (que pode ter fechado ou esvaziado o ciclo)
  const [wizard, setWizard] = useState(() => (ui.reverCiclo === cid ? (atual ? 'reconfigurar' : ultimo ? 'novo' : null) : null)); // null | 'novo' | 'reconfigurar'
  useEffect(() => {
    ui.reverCiclo = null;
  }, []);

  if (!discs.length || !discs.some((d) => assuntosDe(d.id).length)) {
    return html`<main class="pagina"><${Empty} icon="refresh" title="Cadastre o edital primeiro">
      <p>O ciclo é montado a partir das disciplinas do edital.</p>
      <button class="btn btn-primario" onClick=${() => navigate(`/c/${cid}/edital`)}>Ir para o edital</button>
    <//></main>`;
  }

  const mostrarWizard = wizard || !ultimo;

  return html`<main class="pagina">
    <div class="pagina-topo">
      <div>
        <p class="sobretitulo">Ciclo de estudos</p>
        <h1 class="titulo">${atual ? `Ciclo ${atual.numero}` : ultimo ? `Ciclo ${ultimo.numero} concluído` : 'Monte seu ciclo'}</h1>
      </div>
      ${!mostrarWizard && !atual && html`<div class="acoes">
        ${ultimo.disciplinas.some((d) => d.peso > 0 && discs.some((x) => x.id === d.disciplinaId)) && html`<button class="btn" onClick=${() => {
          const c = gerarCiclo({
            concursoId: cid, numero: ultimo.numero + 1, horasDia: ultimo.horasDia, diasSemana: ultimo.diasSemana,
            horasTotal: ultimo.horasTotal, duracaoBlocoMin: ultimo.duracaoBlocoMin, priorizaIncidencia: ultimo.priorizaIncidencia, modo: ultimo.modo,
            pesos: Object.fromEntries(ultimo.disciplinas.filter((d) => discs.some((x) => x.id === d.disciplinaId)).map((d) => [d.disciplinaId, d.peso])),
            ordem: discs.map((d) => d.id),
          });
          salvarCiclo(c);
          toast(`Ciclo ${c.numero} iniciado com a mesma configuração.`);
        }}><${Icon} name="refresh" /> Repetir configuração</button>`}
        <button class="btn btn-primario" onClick=${() => setWizard('novo')}><${Icon} name="settings" /> Ajustar pesos e iniciar ciclo ${ultimo.numero + 1}</button>
      </div>`}
    </div>

    ${mostrarWizard && html`<${CicloWizard} key=${wizard || 'primeiro'} concurso=${concurso} base=${wizard === 'reconfigurar' ? atual : ultimo}
      substituir=${wizard === 'reconfigurar' ? atual : null} onClose=${ultimo ? () => setWizard(null) : null} />`}

    ${!mostrarWizard && atual && html`<${CicloAtualView} concurso=${concurso} ciclo=${atual} onReconfigurar=${() => setWizard('reconfigurar')} />`}

    ${!mostrarWizard && !atual && ultimo && html`<${Celebracao} key=${ultimo.id} ciclo=${ultimo} />`}

    <${Historico} concurso=${concurso} />
  </main>`;
}
