// Cruzamento de matérias entre concursos: encontra os assuntos em comum para importar o progresso.
// Lógica pura: recebe os dados por parâmetro, não altera nada e não depende da tela.

import { norm, STATUS_ORDEM } from './utils.js';

export const nivelStatus = (s) => Math.max(0, STATUS_ORDEM.indexOf(s));

/* ----------------------------- Normalização ----------------------------- */

// "1. ", "1.2 ", "1.2.3)", "2 - ", "1 Compreensão", "II - ", "a) ". Só 1–2 dígitos por nível, para não comer "8.112/90".
const NUMERACAO = /^\s*(?:\d{1,2}(?:\.\d{1,2})*(?:\s*[.):\-–—]+\s*|\s+)(?=[^\d\s])|(?:[ivxl]{1,6}|[a-z])\s*[.):\-–—]+\s+(?=\S))/;

// Os mesmos nomes são comparados muitas vezes: guarda o resultado de cada um.
function comMemoria(fn) {
  const memo = new Map();
  return (texto) => {
    const s = String(texto ?? '');
    let r = memo.get(s);
    if (r === undefined) {
      r = fn(s);
      if (memo.size > 20000) memo.clear();
      memo.set(s, r);
    }
    return r;
  };
}

/** Nome comparável: sem acentos, caixa, pontuação nem numeração de item. */
export const normalizarNome = comMemoria((s) => {
  const n = norm(s);
  const limpar = (x) =>
    x.replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1') // 8.112 -> 8112
      .replace(/(\d)\/(?:19|20)(\d\d)(?!\d)/g, '$1/$2') // 8112/1990 -> 8112/90
      .replace(/(\d)[ºª°]/g, '$1')
      .replace(/\bn\s*[º°o.]+\s*(?=\d)/g, '')
      .replace(/([a-z])\+\+/g, '$1plusplus').replace(/([a-z])#/g, '$1sharp') // C, C++ e C# são assuntos diferentes
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  return limpar(n.replace(NUMERACAO, '')) || limpar(n);
});

const SINONIMOS = {
  portuguesa: 'portugues', inglesa: 'ingles', espanhola: 'espanhol', processo: 'processual',
  textual: 'texto', textuais: 'texto',
};

/** Raiz aproximada: junta singular/plural e masculino/feminino ("públicas" = "público"), mas não "penal" e "pena". */
function raiz(p) {
  p = SINONIMOS[p] ?? p;
  if (/\d/.test(p) || p.length <= 3) return p;
  if (p.endsWith('oes') || p.endsWith('aes')) p = p.slice(0, -3) + 'ao';
  else if (/[aou]is$/.test(p)) p = p.slice(0, -2) + 'l';
  else if (p.length > 4 && p.endsWith('eis')) p = p.slice(0, -2) + 'l';
  else if (p.length > 4 && p.endsWith('is')) p = p.slice(0, -1) + 'l';
  else if (p.endsWith('res') || p.endsWith('zes')) p = p.slice(0, -2);
  else if (p.endsWith('ns')) p = p.slice(0, -2) + 'm';
  else if (p.endsWith('s') && !p.endsWith('ss')) p = p.slice(0, -1);
  return p.length > 4 ? p.replace(/[aoe]$/, '') : p;
}

const lista = (s) => new Set(s.split(' '));
const LIGACAO = lista('a o as os e ou de da do das dos em na no nas nos ao aos com para por pela pelo um uma sobre contra entre seu sua seus suas');
// Palavras que aparecem em muitos nomes e, sozinhas, não dizem de que assunto se trata.
const VAGAS_DISC = lista('nocoes nocao lingua basico basica basicos basicas conhecimentos fundamentos introducao elementos direito direitos');
const VAGAS_ASSUNTO = lista('nocoes nocao conceito conceitos basico basica basicos basicas geral gerais introducao aspectos principais oficial emprego uso estudo sinal sinais indicativo fundamentos disposicoes');

const palavras = (vagas) => comMemoria((s) =>
  new Set(normalizarNome(s).split(' ').filter((p) => p && !LIGACAO.has(p) && !vagas.has(p)).map(raiz)));
const palavrasDisc = palavras(VAGAS_DISC);
const palavrasAssunto = palavras(VAGAS_ASSUNTO);

const mesmoConjunto = (a, b) => a.size > 0 && a.size === b.size && [...a].every((x) => b.has(x));

/* ----------------------------- Disciplinas ----------------------------- */

/** "Direito Penal e Processual Penal" -> [penal], [processual penal]: cada matéria do nome é comparada sozinha. */
function materias(nome) {
  return String(nome ?? '').split(/\s+e\s+|[,;/+&]/i).map((p) => {
    const c = palavrasDisc(p);
    return c.has('raciocini') ? new Set(['raciocini', 'logic']) : c; // "raciocínio lógico-matemático/quantitativo"
  }).filter((c) => c.size);
}

/** 'igual' (mesmo nome normalizado), 'parecida' (nome próximo ou matéria contida) ou null. */
export function compararDisciplinas(a, b) {
  const na = normalizarNome(a);
  if (na && na === normalizarNome(b)) return 'igual';
  const mb = materias(b);
  return materias(a).some((x) => mb.some((y) => mesmoConjunto(x, y))) ? 'parecida' : null;
}

/* ------------------------------- Assuntos ------------------------------- */

const ARTIGOS = /\(?\s*(?:\bcf(?:\/\d+)?\s*,?\s*)?\barts?\b\.?\s*\d[^;)]*\)?/i;

/**
 * Semelhança de 0 a 1 entre dois textos, pelas palavras significativas.
 * Se cada lado tem uma palavra que o outro não tem ("concordância nominal" x "verbal"), quase sempre são
 * assuntos diferentes: só passa quando um nome contém o outro.
 */
function semelhanca(a, b) {
  // Só um lado cita artigos ("Segurança pública (art. 144)"): a citação não conta. Se os dois citam, conta ("art. 5º" x "art. 37").
  if (ARTIGOS.test(a) !== ARTIGOS.test(b)) {
    a = a.replace(ARTIGOS, ' ');
    b = b.replace(ARTIGOS, ' ');
  }
  const pa = palavrasAssunto(a);
  const pb = palavrasAssunto(b);
  if (!pa.size || !pb.size) return 0;
  const comuns = [...pa].filter((x) => pb.has(x)).length;
  if (comuns < Math.min(pa.size, pb.size)) return 0;
  const j = comuns / Math.max(pa.size, pb.size);
  return j >= 0.6 ? j : 0;
}

const completo = (x) => `${normalizarNome(x.nome)} ${normalizarNome(x.subassunto)}`.trim();

/** Nota de 0 a 2: 2 = mesmo assunto (e subassunto); entre 0 e 1 = parecido; 0 = não combina. */
export function compararAssuntos(a, b) {
  const ca = completo(a);
  if (ca && ca === completo(b)) return 2;
  const sa = (a.subassunto || '').trim();
  const sb = (b.subassunto || '').trim();
  const mesmoNome = normalizarNome(a.nome) === normalizarNome(b.nome) || semelhanca(a.nome, b.nome) === 1;
  if (sa && sb) {
    // Mesmo assunto: quem decide é o subassunto ("Sintaxe — crase" x "Sintaxe — regência").
    return mesmoNome ? semelhanca(sa, sb) : semelhanca(`${a.nome} ${sa}`, `${b.nome} ${sb}`);
  }
  if (!sa && !sb) return semelhanca(a.nome, b.nome);
  // Só um lado detalha: assunto geral x parte dele, ou o subassunto de lá é o assunto daqui.
  if (mesmoNome) return 0.7;
  const [comSub, semSub] = sa ? [a, b] : [b, a];
  return Math.max(semelhanca(comSub.subassunto, semSub.nome), semelhanca(`${comSub.nome} ${comSub.subassunto}`, semSub.nome));
}

/* --------------------------- Busca nos dados --------------------------- */

/** Outros concursos que têm algum assunto já iniciado (os únicos de onde há o que importar). */
export function concursosComProgresso(dados, destinoId) {
  const concursoDaDisc = new Map(dados.disciplinas.map((d) => [d.id, d.concursoId]));
  const com = new Set(dados.assuntos.filter((a) => nivelStatus(a.status) > 0).map((a) => concursoDaDisc.get(a.disciplinaId)));
  return dados.concursos.filter((c) => c.id !== destinoId && com.has(c.id));
}

/**
 * Assuntos do concurso de destino que estão mais adiantados em outro concurso.
 * @param origemId limita a um concurso (null = todos)
 * @returns {{iguais: Grupo[], parecidos: Grupo[], total: number}} Grupo = { disciplina, itens: [{ assunto, origem }] },
 *   origem = { concurso, disciplina, assunto }. Entre vários iguais, vale o status mais avançado.
 */
export function buscarCorrespondencias(dados, destinoId, origemId = null) {
  const origens = concursosComProgresso(dados, destinoId).filter((c) => !origemId || c.id === origemId);
  const porDisc = new Map();
  for (const a of dados.assuntos) {
    if (!porDisc.has(a.disciplinaId)) porDisc.set(a.disciplinaId, []);
    porDisc.get(a.disciplinaId).push(a);
  }
  const ordenados = (l) => [...l].sort((a, b) => a.ordem - b.ordem);
  const res = { iguais: [], parecidos: [], total: 0 };
  if (!origens.length) return res;

  const discsOrigem = origens.flatMap((concurso) =>
    dados.disciplinas.filter((d) => d.concursoId === concurso.id).map((disciplina) => ({
      concurso, disciplina, assuntos: (porDisc.get(disciplina.id) || []).filter((a) => nivelStatus(a.status) > 0),
    })));

  for (const disciplina of ordenados(dados.disciplinas.filter((d) => d.concursoId === destinoId))) {
    const candidatas = discsOrigem
      .map((o) => ({ ...o, tipo: compararDisciplinas(disciplina.nome, o.disciplina.nome) }))
      .filter((o) => o.tipo && o.assuntos.length);
    if (!candidatas.length) continue;
    const iguais = [];
    const parecidos = [];
    for (const assunto of ordenados(porDisc.get(disciplina.id) || [])) {
      const atual = nivelStatus(assunto.status);
      let igual = null;
      let parecido = null;
      for (const o of candidatas) {
        for (const a of o.assuntos) {
          const nivel = nivelStatus(a.status);
          if (nivel <= atual) continue;
          const nota = compararAssuntos(assunto, a);
          if (!nota) continue;
          const origem = { concurso: o.concurso, disciplina: o.disciplina, assunto: a };
          if (nota === 2 && o.tipo === 'igual') {
            if (!igual || nivel > igual.nivel) igual = { nivel, origem };
          } else if (!parecido || nota > parecido.nota || (nota === parecido.nota && nivel > parecido.nivel)) {
            parecido = { nota, nivel, origem };
          }
        }
      }
      if (igual) iguais.push({ assunto, origem: igual.origem });
      // O parecido só interessa se trouxer algo além do que o igual já traz.
      if (parecido && parecido.nivel > (igual?.nivel ?? 0)) parecidos.push({ assunto, origem: parecido.origem });
      if (igual || parecido) res.total += 1;
    }
    if (iguais.length) res.iguais.push({ disciplina, itens: iguais });
    if (parecidos.length) res.parecidos.push({ disciplina, itens: parecidos });
  }
  return res;
}
