// Tela "Importar progresso de outro concurso", aviso discreto e indicação de origem na tela Edital.

import { html, useState, useMemo, useEffect } from '../vendor/preact-htm.js';
import { store, setPrefs } from './store.js';
import { importarProgresso, decidirVinculos } from './actions.js';
import { getConcurso, labelAssunto } from './selectors.js';
import { buscarCorrespondencias, concursosComProgresso, nivelStatus } from './cruzamento.js';
import { textoSincronia } from './vinculosModal.js';
import { Modal, Field, Badge, Icon, Empty, toast } from './ui.js';
import { STATUS, isConcluido, plural, fmtDate, tsToISO } from './utils.js';

const TOQUE = { minHeight: '44px' };

/** Há outro concurso com algo estudado e este já tem assuntos? */
export function podeCruzar(concursoId) {
  const discs = new Set(store.data.disciplinas.filter((d) => d.concursoId === concursoId).map((d) => d.id));
  return store.data.assuntos.some((a) => discs.has(a.disciplinaId)) && concursosComProgresso(store.data, concursoId).length > 0;
}

/* -------------------------------- Aviso -------------------------------- */
// "Agora não" guarda (só neste aparelho) quantas correspondências já foram vistas: o aviso volta se surgirem mais.

const marcarVisto = (cid, total) => setPrefs({ cruzamentoVisto: { ...(store.prefs.cruzamentoVisto || {}), [cid]: total } });

let ultimo = { chave: null, total: 0 }; // o último resultado, para quando a pessoa volta à tela do edital

/** `children`: o que mostrar quando não há progresso a importar (um aviso por vez). */
export function AvisoCruzamento({ concursoId, onAbrir, children = null }) {
  // Comparar editais grandes é caro: só recalcula quando nomes, status ou decisões mudam.
  const d = store.data;
  const chave = [
    concursoId,
    ...d.concursos.map((c) => c.id),
    ...d.disciplinas.map((x) => x.id + x.nome),
    ...d.assuntos.map((a) => a.id + a.status + a.nome + a.subassunto),
    ...(d.vinculos || []).map((v) => v.id + v.ligado),
  ].join('|');
  const total = useMemo(() => {
    if (ultimo.chave !== chave) ultimo = { chave, total: buscarCorrespondencias(d, concursoId).total };
    return ultimo.total;
  }, [chave]);
  const visto = store.prefs.cruzamentoVisto?.[concursoId] || 0;
  // Diminuiu (estudou ou importou alguns): os próximos que surgirem voltam a avisar
  useEffect(() => {
    if (total < visto) marcarVisto(concursoId, total);
  }, [total, visto, concursoId]);
  if (total <= visto) return children;
  return html`<div class="card aviso-edital" role="note">
    <span class="pequeno"><${Icon} name="copy" size=${15} /> Você já estudou em outro concurso ${plural(total, 'assunto igual ou parecido', 'assuntos iguais ou parecidos')} com os deste edital.</span>
    <button class="btn btn-link" onClick=${onAbrir}>Ver e importar</button>
    <button class="btn btn-link agora-nao" onClick=${() => marcarVisto(concursoId, total)}>Agora não</button>
  </div>`;
}

/* --------------------------- Origem no edital --------------------------- */

/** Linha discreta "Importado de…" ou "Concluído junto com…". Some se o status for rebaixado depois; sobrevive à exclusão do concurso de origem. */
export function OrigemProgresso({ assunto }) {
  const p = assunto.progressoDe;
  if (!p || nivelStatus(assunto.status) < nivelStatus(p.status)) return null;
  const nome = getConcurso(p.concursoId)?.nome || p.concursoNome || 'outro concurso';
  const quando = fmtDate(tsToISO(p.em));
  return html`<span class="assunto-leg">${p.auto ? `${STATUS[p.status]} junto com ${nome} em ${quando}` : `Progresso importado de ${nome} em ${quando}`}</span>`;
}

/* -------------------------------- Modal -------------------------------- */

const chaveItem = (tipo, item) => `${tipo}:${item.assunto.id}:${item.origem.assunto.id}`;

function Grupo({ tipo, grupo, marcado, alternar, marcarTodos }) {
  const chaves = grupo.itens.map((i) => chaveItem(tipo, i));
  const todos = chaves.every(marcado);
  return html`<section class="previa-disc">
    <div style=${{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
      <h4 style=${{ flex: 1, minWidth: 0, margin: 0, overflowWrap: 'anywhere' }}>${grupo.disciplina.nome}</h4>
      <button type="button" class="btn btn-link pequeno" style=${TOQUE} aria-label=${`${todos ? 'Desmarcar' : 'Marcar'} todos de ${grupo.disciplina.nome}`}
        onClick=${() => marcarTodos(chaves, !todos)}>${todos ? 'Desmarcar todos' : 'Marcar todos'}</button>
    </div>
    ${grupo.itens.map((item, i) => {
      const { assunto, origem } = item;
      const outraDisc = origem.disciplina.nome !== grupo.disciplina.nome;
      return html`<label class="check" key=${chaves[i]} style=${{ ...TOQUE, alignItems: 'flex-start', padding: '0.55rem 0' }}>
        <input type="checkbox" checked=${marcado(chaves[i])} onChange=${() => alternar(chaves[i])}
          style=${{ width: '20px', height: '20px', flex: 'none', margin: '1px 0 0' }} />
        <span style=${{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          <span class="assunto-nome">${labelAssunto(assunto)}</span><br />
          <span class="texto-suave pequeno">← ${labelAssunto(origem.assunto)}${outraDisc ? ` · ${origem.disciplina.nome}` : ''} (${origem.concurso.nome}) </span>
          <${Badge} tipo=${isConcluido(origem.assunto.status) ? '' : 'aviso'}>${STATUS[origem.assunto.status]}<//>
          ${assunto.status !== 'nao_iniciado' && html`<span class="texto-suave pequeno">aqui: ${STATUS[assunto.status].toLowerCase()}</span>`}
        </span>
      </label>`;
    })}
  </section>`;
}

export function CruzamentoModal({ concursoId, onClose }) {
  const [origemId, setOrigemId] = useState('');
  const [mudou, setMudou] = useState({}); // só o que o usuário alterou em relação ao padrão
  const origens = concursosComProgresso(store.data, concursoId);
  const r = buscarCorrespondencias(store.data, concursoId, origemId || null);

  const marcado = (k) => mudou[k] ?? k.startsWith('igual:');
  const alternar = (k) => setMudou((m) => ({ ...m, [k]: !(m[k] ?? k.startsWith('igual:')) }));
  const marcarTodos = (ks, v) => setMudou((m) => ({ ...m, ...Object.fromEntries(ks.map((k) => [k, v])) }));

  const escolhidosDe = (tipo, grupos) => grupos.flatMap((g) => g.itens).filter((i) => marcado(chaveItem(tipo, i)));
  const parecidosMarcados = escolhidosDe('parecido', r.parecidos);
  const escolhidos = [...escolhidosDe('igual', r.iguais), ...parecidosMarcados];
  const n = new Set(escolhidos.map((i) => i.assunto.id)).size;
  const qtdIguais = r.iguais.reduce((t, g) => t + g.itens.length, 0);
  const qtdParecidos = r.parecidos.reduce((t, g) => t + g.itens.length, 0);

  function confirmar() {
    if (!n) return;
    // Marcar um parecido é dizer que são o mesmo assunto: daqui em diante eles sincronizam. Liga antes de importar, para o
    // progresso seguir também para os demais concursos.
    if (parecidosMarcados.length) decidirVinculos(parecidosMarcados.map((i) => ({ a: i.assunto.id, b: i.origem.assunto.id, ligado: true })));
    const res = importarProgresso(escolhidos.map((i) => ({ assuntoId: i.assunto.id, origemId: i.origem.assunto.id })));
    // O que sobrou foi visto e deixado de fora de propósito: o aviso não precisa insistir.
    marcarVisto(concursoId, buscarCorrespondencias(store.data, concursoId).total);
    const partes = [
      res.concluidos && plural(res.concluidos, 'concluído', 'concluídos'),
      res.andamento && plural(res.andamento, 'em andamento', 'em andamento'),
    ].filter(Boolean).join(', ');
    toast(`Progresso importado: ${plural(res.total, 'assunto', 'assuntos')}${partes ? ` (${partes})` : ''}.${res.outros.length ? ` ${textoSincronia(res.outros)}.` : ''}`);
    onClose();
  }

  return html`<${Modal} title="Importar progresso de outro concurso" onClose=${onClose} wide perguntar=${Object.keys(mudou).length > 0}
    footer=${html`<button class="btn" style=${TOQUE} data-fechar>Cancelar</button>
      <button class="btn btn-primario" style=${TOQUE} disabled=${!n} onClick=${confirmar}><${Icon} name="check" /> ${n ? `Importar ${plural(n, 'assunto', 'assuntos')}` : 'Nada marcado'}</button>`}>
    <div class="previa">
      <${Field} label="Trazer de">
        <select value=${origemId} style=${{ ...TOQUE, width: '100%' }} onChange=${(e) => { setOrigemId(e.target.value); setMudou({}); }}>
          ${origens.length !== 1 && html`<option value="">Todos os outros concursos</option>`}
          ${origens.map((c) => html`<option value=${origens.length === 1 ? '' : c.id}>${c.nome}</option>`)}
        </select>
      <//>
      <p class="texto-suave pequeno" style=${{ margin: 0 }}>Traz o que você já estudou: só o status do assunto, sem nunca rebaixar o que você marcou aqui. Horas, sessões e questões ficam no concurso de origem, para não inflar suas estatísticas nem o ciclo. O que você concluir daqui em diante passa sozinho de um concurso para o outro quando o assunto é o mesmo.</p>

      ${r.total === 0 && html`<${Empty} icon="check" title="Nada novo para importar">
        <p>Nenhum assunto deste edital está mais adiantado ${origemId || origens.length === 1 ? 'nesse concurso' : 'em outro concurso'}.</p>
      <//>`}

      ${qtdIguais > 0 && html`<div>
        <h3 class="subtitulo" style=${{ marginTop: 0 }}>Mesmo assunto <span class="texto-suave">(${qtdIguais})</span></h3>
        ${r.iguais.map((g) => html`<${Grupo} key=${g.disciplina.id} tipo="igual" grupo=${g} ...${{ marcado, alternar, marcarTodos }} />`)}
      </div>`}

      ${qtdParecidos > 0 && html`<div>
        <h3 class="subtitulo" style=${{ marginTop: 0 }}>Parecidos: confira <span class="texto-suave">(${qtdParecidos})</span></h3>
        <p class="texto-suave pequeno">O nome do assunto ou da disciplina não é idêntico. Marque só os que forem o mesmo conteúdo: os marcados também passam a ser concluídos juntos.</p>
        ${r.parecidos.map((g) => html`<${Grupo} key=${g.disciplina.id} tipo="parecido" grupo=${g} ...${{ marcado, alternar, marcarTodos }} />`)}
      </div>`}
    </div>
  <//>`;
}
