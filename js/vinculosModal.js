// Sincronia entre concursos na tela: janela "Assuntos em comum", aviso de parecidos a confirmar e o "concluído também em…".

import { html, useState, useMemo, useEffect } from '../vendor/preact-htm.js';
import { store, setPrefs } from './store.js';
import { decidirVinculos, desfazerSincronia, importarProgresso } from './actions.js';
import { getAssunto, getConcurso, labelAssunto } from './selectors.js';
import { assuntosEmComum, idVinculo, nivelStatus, normalizarNome } from './cruzamento.js';
import { Modal, Badge, Icon, toast } from './ui.js';
import { STATUS, plural } from './utils.js';

/* ----------------------------- Aviso ao concluir ----------------------------- */

const juntar = (nomes) => (nomes.length > 2 ? `${nomes[0]} e mais ${nomes.length - 1} concursos` : nomes.join(' e '));

/** "Concluído também em GCM Recife". `feitos` é o que definirStatus e finalizarSessao devolvem. */
export function textoSincronia(feitos) {
  const porConcurso = new Map();
  for (const f of feitos) porConcurso.set(f.concursoId, { nome: f.concursoNome, n: (porConcurso.get(f.concursoId)?.n || 0) + 1 });
  const concursos = [...porConcurso.values()];
  const onde = juntar(concursos.map((c) => c.nome));
  const revisado = feitos.every((f) => getAssunto(f.assuntoId)?.status === 'revisado');
  if (concursos.every((c) => c.n === 1)) return `${revisado ? 'Revisado' : 'Concluído'} também em ${onde}`;
  const verbo = revisado ? 'revisados' : 'concluídos';
  return concursos.length === 1 ? `${concursos[0].n} assuntos ${verbo} também em ${onde}` : `Assuntos ${verbo} também em ${onde}`;
}

/** Mostra o que foi concluído nos outros concursos, com "Desfazer". `antes`: mensagem que já ia aparecer. */
export function avisarSincronia(feitos, antes = '') {
  if (!feitos.length) return antes && toast(antes);
  const onde = juntar([...new Map(feitos.map((f) => [f.concursoId, f.concursoNome])).values()]);
  // O aviso dura alguns segundos: dizer o assunto evita desfazer o errado se a pessoa já concluiu outro.
  const nomes = new Set(feitos.map((f) => normalizarNome(getAssunto(f.assuntoId)?.nome)));
  const nome = !antes && nomes.size === 1 ? getAssunto(feitos[0].assuntoId)?.nome ?? '' : '';
  const quem = nome && `${nome.length > 40 ? `${nome.slice(0, 38).trim()}…` : nome}: `;
  const texto = textoSincronia(feitos);
  toast(`${antes ? `${antes} ` : ''}${quem}${quem ? texto[0].toLowerCase() + texto.slice(1) : texto}.`, 'ok', {
    rotulo: 'Desfazer',
    descricao: `Desfazer em ${onde}`,
    fazer: () => toast(desfazerSincronia(feitos.map((f) => f.assuntoId)) ? `Desfeito em ${onde}.` : 'Nada para desfazer: já tinha mudado.'),
  });
}

/**
 * Depois de mudar o edital: diz o que entrou já concluído por causa dos outros concursos e o que passou para eles.
 * @param {{herdados, levados}} sincronia o que salvarAssunto, salvarDisciplina, aplicarImportacao ou aplicarPosEdital devolvem
 */
export function avisarHerdados({ herdados, levados = [] }, antes) {
  const todos = [...herdados, ...levados];
  if (!todos.length) return toast(antes);
  const onde = juntar([...new Map(herdados.map((f) => [f.concursoId, f.concursoNome])).values()]);
  const partes = [
    herdados.length && `${plural(herdados.length, 'assunto já concluído', 'assuntos já concluídos')} em ${onde} ${herdados.length === 1 ? 'veio marcado' : 'vieram marcados'}.`,
    levados.length && `${textoSincronia(levados)}.`,
  ].filter(Boolean);
  toast(`${antes} ${partes.join(' ')}`, 'ok', {
    rotulo: 'Desfazer',
    descricao: 'Desfazer o que veio dos outros concursos ou passou para eles',
    fazer: () => toast(desfazerSincronia(todos.map((f) => f.assuntoId)) ? 'Desfeito. O edital continua como você salvou.' : 'Nada para desfazer: já tinha mudado.'),
  });
}

/* ------------------------------ Aviso no edital ------------------------------ */

// Comparar editais grandes leva décimos de segundo, e a tela redesenha a cada segundo com o relógio ligado: só recalcula
// quando nomes ou decisões mudam, e guarda o último resultado para quando a pessoa volta à tela.
let ultimo = { chave: null, r: null };

/** Os assuntos em comum, para saber se há e quantos faltam responder. O status dos assuntos pode estar desatualizado. */
export function useAssuntosEmComum(concursoId) {
  const d = store.data;
  const chave = [
    concursoId,
    ...d.concursos.map((c) => c.id + c.nome),
    ...d.disciplinas.map((x) => x.id + x.nome),
    ...d.assuntos.map((a) => a.id + a.nome + a.subassunto),
    ...(d.vinculos || []).map((v) => v.id + v.ligado),
  ].join('|');
  return useMemo(() => {
    if (ultimo.chave !== chave) ultimo = { chave, r: assuntosEmComum(d, concursoId) };
    return ultimo.r;
  }, [chave]);
}

// "Agora não" guarda (só neste aparelho) quantos parecidos já foram vistos: o aviso volta se surgirem mais.
const marcarVisto = (cid, n) => setPrefs({ vinculosVisto: { ...(store.prefs.vinculosVisto || {}), [cid]: n } });

export function AvisoVinculos({ concursoId, pendentes, onAbrir }) {
  const visto = store.prefs.vinculosVisto?.[concursoId] || 0;
  // Respondeu alguns (aqui ou pelo outro concurso): os próximos que surgirem voltam a avisar
  useEffect(() => {
    if (pendentes < visto) marcarVisto(concursoId, pendentes);
  }, [pendentes, visto, concursoId]);
  if (pendentes <= visto) return null;
  return html`<div class="card aviso-edital" role="note">
    <span class="pequeno"><${Icon} name="refresh" size=${15} /> ${pendentes === 1 ? '1 assunto parece ser o mesmo' : `${pendentes} assuntos parecem ser os mesmos`} em outro concurso. Confirme uma vez, e concluir em um conclui no outro.</span>
    <button class="btn btn-link" onClick=${onAbrir}>Conferir</button>
    <button class="btn btn-link agora-nao" onClick=${() => marcarVisto(concursoId, pendentes)}>Agora não</button>
  </div>`;
}

/* ----------------------------------- Janela ----------------------------------- */

const chaveDe = (p) => idVinculo(p.assunto.id, p.outro.assunto.id);
const padrao = (p) => p.ligado ?? p.mesmoNome;

function porDisciplina(itens) {
  const grupos = new Map();
  for (const x of itens) {
    if (!grupos.has(x.disciplina.id)) grupos.set(x.disciplina.id, { disciplina: x.disciplina, itens: [] });
    grupos.get(x.disciplina.id).itens.push(x);
  }
  return [...grupos.values()];
}

/** Caixas de marcar agrupadas pela `disciplina` de cada item. `linha(item)` desenha o conteúdo; `marcar(itens, valor)` muda vários. */
export function ListaMarcar({ itens: todosItens, chave, marcado, marcar, linha }) {
  return porDisciplina(todosItens).map(({ disciplina, itens }) => {
    const todos = itens.every(marcado);
    return html`<section class="previa-disc" key=${disciplina.id}>
      <div class="vinculo-disc">
        <h4>${disciplina.nome}</h4>
        ${itens.length > 1 && html`<button type="button" class="btn btn-link pequeno" aria-label=${`${todos ? 'Desmarcar' : 'Marcar'} todos de ${disciplina.nome}`}
          onClick=${() => marcar(itens, !todos)}>${todos ? 'Desmarcar todos' : 'Marcar todos'}</button>`}
      </div>
      ${itens.map((x) => html`<label class="check vinculo" key=${chave(x)}>
        <input type="checkbox" checked=${marcado(x)} onChange=${(e) => marcar([x], e.target.checked)} />
        <span>${linha(x)}</span>
      </label>`)}
    </section>`;
  });
}

function linhaPar({ assunto, disciplina, outro }) {
  return html`<span class="assunto-nome">${labelAssunto(assunto)}</span>
    <span class="texto-suave pequeno">= ${labelAssunto(outro.assunto)}${outro.disciplina.nome !== disciplina.nome ? ` · ${outro.disciplina.nome}` : ''} (${outro.concurso.nome})</span>
    ${outro.assunto.status !== assunto.status && html`<span class="pequeno vinculo-status">
      <span class="texto-suave">aqui:</span> <${Badge}>${STATUS[assunto.status]}<//> <span class="texto-suave">lá:</span> <${Badge}>${STATUS[outro.assunto.status]}<//>
    </span>`}`;
}
const Lista = ({ pares, ...props }) => html`<${ListaMarcar} itens=${pares} chave=${chaveDe} linha=${linhaPar} ...${props} />`;

export function VinculosModal({ concursoId, onClose }) {
  // A lista é a de quando a janela abriu: nada muda de lugar enquanto a pessoa marca.
  const [r] = useState(() => assuntosEmComum(store.data, concursoId));
  const [mudou, setMudou] = useState({}); // só o que a pessoa alterou
  const marcado = (p) => mudou[chaveDe(p)] ?? padrao(p);
  const marcar = (pares, v) => setMudou((m) => ({ ...m, ...Object.fromEntries(pares.map((p) => [chaveDe(p), v])) }));

  const novos = r.parecidos.filter((p) => p.ligado === null);
  const decididos = r.parecidos.filter((p) => p.ligado !== null);
  // Os novos sempre viram decisão, marcados ou não: assim o app não pergunta de novo.
  const decisoes = [...novos, ...[...r.iguais, ...decididos].filter((p) => marcado(p) !== p.ligado)];
  const separados = r.iguais.filter((p) => !marcado(p)).length;

  function salvar() {
    if (!decisoes.length) return;
    // Acabou de ligar e um lado está mais adiantado: o outro alcança.
    const alcancar = decisoes.filter(marcado).flatMap((p) => {
      const [a, b] = [getAssunto(p.assunto.id), getAssunto(p.outro.assunto.id)];
      if (!a || !b || nivelStatus(a.status) === nivelStatus(b.status)) return [];
      return nivelStatus(a.status) < nivelStatus(b.status) ? [{ assuntoId: a.id, origemId: b.id }] : [{ assuntoId: b.id, origemId: a.id }];
    });
    decidirVinculos(decisoes.map((p) => ({ a: p.assunto.id, b: p.outro.assunto.id, ligado: marcado(p) })));
    const { total, outros } = alcancar.length ? importarProgresso(alcancar) : { total: 0, outros: [] };
    toast(`Assuntos em comum salvos.${total ? ` ${plural(total, 'assunto alcançou', 'assuntos alcançaram')} o outro concurso.` : ''}${outros.length ? ` ${textoSincronia(outros)}.` : ''}`);
    onClose();
  }

  return html`<${Modal} title="Assuntos em comum" onClose=${onClose} wide perguntar=${Object.keys(mudou).length > 0}
    footer=${html`<button class="btn" data-fechar>Cancelar</button>
      <button class="btn btn-primario" disabled=${!decisoes.length} onClick=${salvar}><${Icon} name="check" /> Salvar</button>`}>
    <div class="previa vinculos">
      <p class="texto-suave">Quando você conclui um assunto em ${getConcurso(concursoId)?.nome || 'um concurso'}, ele é concluído também nos outros que têm o mesmo assunto, e vice-versa. Horas e questões não são copiadas.</p>

      ${novos.length > 0 && html`<div data-secao="parecidos">
        <h3 class="subtitulo">Parecidos: são o mesmo assunto? <span class="texto-suave">(${novos.length})</span></h3>
        <p class="texto-suave pequeno">Marque só os que forem o mesmo conteúdo. Se você ligar um tema geral a uma parte dele, concluir um conclui o outro. Os que ficarem desmarcados não serão perguntados de novo, mas dá para mudar aqui depois.</p>
        <${Lista} pares=${novos} marcado=${marcado} marcar=${marcar} />
      </div>`}

      ${decididos.length > 0 && html`<details class="previa-bloco" data-secao="decididos" open=${!novos.length}>
        <summary>Parecidos já respondidos <span class="texto-suave">(${decididos.length})</span></summary>
        <p class="texto-suave pequeno">Marcados são o mesmo assunto; desmarcados, não.</p>
        <${Lista} pares=${decididos} marcado=${marcado} marcar=${marcar} />
      </details>`}

      ${r.iguais.length > 0 && html`<details class="previa-bloco" data-secao="iguais" open=${!r.parecidos.length}>
        <summary>Mesmo nome: sincronizam sozinhos <span class="texto-suave">(${r.iguais.length}${separados ? `, ${plural(separados, 'desligado', 'desligados')}` : ''})</span></summary>
        <p class="texto-suave pequeno">Desmarque um par se, apesar do nome, o conteúdo for diferente.</p>
        <${Lista} pares=${r.iguais} marcado=${marcado} marcar=${marcar} />
      </details>`}
    </div>
  <//>`;
}
