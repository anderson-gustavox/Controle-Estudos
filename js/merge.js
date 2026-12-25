// Mescla os dados de dois aparelhos sem perder o que foi feito em cada um.
// Compara os dois lados com a "base" (última versão da nuvem que este aparelho já incorporou):
// só um lado mudou → vale a mudança; os dois mudaram → junta campo a campo (no empate, vale o local);
// um lado excluiu → fica excluído.

import { STATUS_ORDEM, isConcluido } from './utils.js';
import { propagarConclusao } from './cruzamento.js';

const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const chaveDe = (x) => (ehObjeto(x) ? x.id ?? x.disciplinaId : undefined);
const ehListaDeRegistros = (v) => Array.isArray(v) && v.every((x) => chaveDe(x) !== undefined);

/** Igualdade profunda. Ignora a ordem das chaves (o jsonb do Postgres reordena) e trata undefined como ausente. */
export function igual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => igual(x, b[i]));
  if (!ehObjeto(a) || !ehObjeto(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => igual(a[k], b[k]));
}

function mesclarValor(base, local, remoto) {
  if (igual(local, remoto) || igual(remoto, base)) return local;
  if (igual(local, base)) return remoto;
  if (ehObjeto(local) && ehObjeto(remoto)) return mesclarObjeto(ehObjeto(base) ? base : {}, local, remoto);
  if (ehListaDeRegistros(local) && ehListaDeRegistros(remoto)) return mesclarLista(ehListaDeRegistros(base) ? base : [], local, remoto);
  return local;
}

const nivelDe = (s) => STATUS_ORDEM.indexOf(s);
const daSincronia = (x) => !!x.progressoDe?.auto && x.status === x.progressoDe.status; // concluído por outro concurso

function mesclarObjeto(base, local, remoto) {
  // Decisão "é o mesmo assunto?" tomada dos dois lados: vale a mais nova.
  if (typeof local.ligado === 'boolean' && typeof remoto.ligado === 'boolean') return (remoto.em || 0) > (local.em || 0) ? remoto : local;
  const r = {};
  for (const k of new Set([...Object.keys(remoto), ...Object.keys(local)])) {
    const v = mesclarValor(base[k], local[k], remoto[k]);
    if (v !== undefined) r[k] = v;
  }
  // Status do assunto mudado nos dois lados: vale o mais avançado, com a data de conclusão dele.
  const nivel = (x) => (x.disciplinaId ? STATUS_ORDEM.indexOf(x.status) : -1);
  if (nivel(local) >= 0 && nivel(remoto) >= 0 && new Set([base.status, local.status, remoto.status]).size === 3) {
    const x = nivel(remoto) > nivel(local) ? remoto : local;
    r.status = x.status;
    r.concluidoEm = x.concluidoEm ?? null;
    if (x.progressoDe) r.progressoDe = x.progressoDe;
    else delete r.progressoDe;
  }
  // Um aparelho mexeu no assunto e o outro só recebeu a sincronia: o que a pessoa fez tem de sobreviver ao desmarcar.
  if (nivel(local) >= 0 && nivel(remoto) >= 0 && local.status !== base.status && remoto.status !== base.status
    && daSincronia(local) !== daSincronia(remoto)) {
    const [auto, proprio] = daSincronia(local) ? [local, remoto] : [remoto, local];
    if (nivelDe(proprio.status) >= nivelDe(r.status)) delete r.progressoDe;
    else r.progressoDe = { ...auto.progressoDe, antes: proprio.status, passo: proprio.status };
  }
  // Era da sincronia, um aparelho tornou próprio (estudou ou confirmou) e o outro desfez: o próprio fica.
  const virouProprio = (x) => daSincronia(base) && !x.progressoDe?.auto && nivel(x) >= nivelDe(base.status);
  if (nivel(local) >= 0 && nivel(remoto) >= 0 && virouProprio(local) !== virouProprio(remoto)) {
    const proprio = virouProprio(local) ? local : remoto;
    if (nivel(proprio) >= nivelDe(r.status)) {
      r.status = proprio.status;
      r.concluidoEm = proprio.concluidoEm ?? null;
      delete r.progressoDe;
    }
  }
  // Bloco do ciclo estudado nos dois aparelhos: soma o que cada um fez, até o tamanho do bloco.
  if (typeof r.segundosFeitos === 'number' && !igual(local.segundosFeitos, remoto.segundosFeitos)) {
    const [l, m] = [local.segundosFeitos || 0, remoto.segundosFeitos || 0];
    // Sem base não dá para saber o que é novo: somar contaria o mesmo tempo duas vezes.
    const soma = base.id ? l + m - (base.segundosFeitos || 0) : Math.max(l, m);
    r.segundosFeitos = Math.max(0, Math.min(soma, r.duracaoMin * 60));
    if (r.segundosFeitos >= r.duracaoMin * 60) r.status = 'feito';
  }
  return r;
}

function mesclarLista(base, local, remoto) {
  const mapa = (l) => new Map(l.map((x) => [chaveDe(x), x]));
  const b = mapa(base);
  const l = mapa(local);
  const r = mapa(remoto);
  const saida = [];
  for (const k of new Set([...l.keys(), ...r.keys()])) {
    if (l.has(k) && r.has(k)) saida.push(mesclarValor(b.get(k), l.get(k), r.get(k)));
    else if (!b.has(k)) saida.push(l.get(k) ?? r.get(k)); // novo em um dos lados
  }
  return saida;
}

/** Remove o que ficou órfão (ex.: assunto criado aqui numa disciplina excluída no outro aparelho). */
function arrumar(d) {
  const concursos = new Set(d.concursos.map((c) => c.id));
  const doConcurso = (x) => concursos.has(x.concursoId);
  d.disciplinas = d.disciplinas.filter(doConcurso);
  const discs = new Set(d.disciplinas.map((x) => x.id));
  d.assuntos = d.assuntos.filter((a) => discs.has(a.disciplinaId));
  const assuntos = new Set(d.assuntos.map((a) => a.id));
  if (d.vinculos) d.vinculos = d.vinculos.filter((v) => assuntos.has(v.a) && assuntos.has(v.b));
  d.ciclos = d.ciclos.filter(doConcurso).map((c) => {
    if (c.concluidoEm) return c;
    const blocos = c.blocos.filter((b) => discs.has(b.disciplinaId)).map((b, i) => (b.posicao === i ? b : { ...b, posicao: i }));
    const fechou = blocos.length > 0 && blocos.every((b) => b.status === 'feito');
    return {
      ...c, blocos,
      disciplinas: (c.disciplinas || []).filter((x) => discs.has(x.disciplinaId)),
      concluidoEm: fechou ? Date.now() : c.concluidoEm,
    };
  });
  d.ciclos = d.ciclos.filter((c) => c.concluidoEm || c.blocos.length); // cada aparelho tirou uma parte: não sobrou nada
  // Sessões e questões de disciplina excluída continuam no histórico (regra do app).
  d.sessoes = d.sessoes.filter(doConcurso);
  d.questoes = d.questoes.filter(doConcurso);
  const s = d.sessaoAtiva;
  if (s && (!concursos.has(s.concursoId) || d.sessoes.some((x) => x.id === s.id))) d.sessaoAtiva = null;
  return d;
}

/**
 * Um aparelho pôs um assunto novo (ou ligou dois) sem saber que o outro tinha concluído o equivalente: a conclusão passa
 * agora. Só nesses casos: se o aparelho já sabia, o que está diferente é escolha da pessoa.
 */
function alcancarNovos(d, base, local, remoto) {
  const porId = (x, lista) => new Map((x[lista] || []).map((y) => [y.id, y]));
  const antes = porId(base, 'assuntos');
  const ligadosAntes = porId(base, 'vinculos');
  for (const [um, outro] of [[local, remoto], [remoto, local]]) {
    const [meus, dele] = [porId(um, 'assuntos'), porId(outro, 'assuntos')];
    const novos = new Set([...meus.keys()].filter((id) => !antes.has(id) && !dele.has(id)));
    const pares = new Set((um.vinculos || []).filter((v) => v.ligado && !ligadosAntes.get(v.id)?.ligado).flatMap((v) => [`${v.a}|${v.b}`, `${v.b}|${v.a}`]));
    if (!novos.size && !pares.size) continue;
    const avancou = [...dele.values()].filter((a) => isConcluido(a.status) && nivelDe(a.status) > nivelDe(meus.get(a.id)?.status)).map((a) => a.id);
    propagarConclusao(d, avancou, Date.now(), { vale: (alvo, origem) => novos.has(alvo) || pares.has(`${alvo}|${origem}`) });
  }
  return d;
}

/**
 * @param base   última versão da nuvem incorporada neste aparelho (null se nunca sincronizou: aí nada é tratado como excluído)
 * @returns cópia nova; não altera os argumentos
 */
export function mesclarDados(base, local, remoto) {
  base = base || {};
  const r = mesclarObjeto(base, local, remoto);
  // Temporizador: finalizado ou descartado em um aparelho não volta por causa do outro.
  const b = base.sessaoAtiva;
  if (b && [local, remoto].some((x) => x.sessaoAtiva?.id !== b.id)) {
    r.sessaoAtiva = [local.sessaoAtiva, remoto.sessaoAtiva].find((s) => s && s.id !== b.id) ?? null;
  } else {
    // Aparelho novo (sem base) está com null só porque ainda não recebeu nada: não encerra o temporizador do outro.
    r.sessaoAtiva ??= remoto.sessaoAtiva ?? null;
  }
  return alcancarNovos(arrumar(structuredClone(r)), base, local, remoto);
}
