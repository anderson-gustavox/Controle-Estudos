// Cruzamento de matérias entre concursos: encontra os assuntos em comum para importar o progresso.
// Também leva a conclusão de um assunto para os equivalentes (sincronia). Recebe os dados por parâmetro e não depende da tela.

import { norm, isConcluido, STATUS_ORDEM } from './utils.js';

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

/** Como está escrito, só sem acento e caixa: separa "1. Disposições gerais" de "5. Disposições gerais". */
export const nomeLiteral = (x) => `${norm(x.nome)}|${norm(x.subassunto)}`;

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

/** Começo da observação do concurso criado pelo tour. Ele é de mentira: nunca troca progresso com os outros. */
export const MARCA_EXEMPLO = 'Concurso de exemplo, criado pelo tour.';
export const ehExemplo = (concurso) => String(concurso?.infos?.observacoes ?? '').startsWith(MARCA_EXEMPLO);

/** Outros concursos que têm algum assunto já iniciado (os únicos de onde há o que importar). */
export function concursosComProgresso(dados, destinoId) {
  const concursoDaDisc = new Map(dados.disciplinas.map((d) => [d.id, d.concursoId]));
  const com = new Set(dados.assuntos.filter((a) => nivelStatus(a.status) > 0).map((a) => concursoDaDisc.get(a.disciplinaId)));
  return dados.concursos.filter((c) => c.id !== destinoId && com.has(c.id) && !ehExemplo(c));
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
  const separados = new Set((dados.vinculos || []).filter((v) => !v.ligado).map((v) => idVinculo(v.a, v.b)));

  const { itens, ambiguos } = indexar(dados);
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
          if (nivel <= atual || separados.has(idVinculo(assunto.id, a.id))) continue; // a pessoa já disse que não são o mesmo
          const nota = compararAssuntos(assunto, a);
          if (!nota) continue;
          const origem = { concurso: o.concurso, disciplina: o.disciplina, assunto: a };
          if (nota === 2 && o.tipo === 'igual' && (!ambiguos.has(itens.get(a.id)?.chave) || nomeLiteral(assunto) === nomeLiteral(a))) {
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

/* ------------------------------ Sincronia ------------------------------ */
// Assuntos equivalentes são concluídos juntos. Equivalente = mesmo nome de disciplina e assunto, ou um par que a
// pessoa confirmou. As decisões ficam em dados.vinculos: { id, a, b, ligado, em } (ligado: false = "não são o mesmo").

/** Id igual nos dois sentidos e em qualquer aparelho: a mesma decisão tomada em dois lugares vira uma só. */
export const idVinculo = (a, b) => [a, b].sort().join('~');

function indexar(dados) {
  const discs = new Map(dados.disciplinas.map((d) => [d.id, d]));
  const concursos = new Map(dados.concursos.filter((c) => !ehExemplo(c)).map((c) => [c.id, c]));
  const itens = new Map(); // assuntoId -> { assunto, disciplina, concurso, chave }
  const porChave = new Map();
  for (const assunto of dados.assuntos) {
    const disciplina = discs.get(assunto.disciplinaId);
    const concurso = concursos.get(disciplina?.concursoId);
    if (!concurso) continue;
    const nome = completo(assunto);
    const item = { assunto, disciplina, concurso, chave: nome && `${normalizarNome(disciplina.nome)}|${nome}` };
    itens.set(assunto.id, item);
    if (!nome) continue;
    if (!porChave.has(item.chave)) porChave.set(item.chave, []);
    porChave.get(item.chave).push(item);
  }
  const decisoes = new Map((dados.vinculos || []).map((v) => [idVinculo(v.a, v.b), !!v.ligado]));
  const ligados = new Map();
  for (const v of dados.vinculos || []) {
    if (!v.ligado) continue;
    for (const [de, para] of [[v.a, v.b], [v.b, v.a]]) ligados.set(de, [...(ligados.get(de) || []), para]);
  }
  // Dois assuntos do mesmo concurso com o mesmo nome aproximado ("1. Disposições gerais" e "5. Disposições gerais").
  const ambiguos = new Set();
  for (const lista of porChave.values()) {
    const nomes = new Map();
    for (const x of lista) {
      const nome = nomeLiteral(x.assunto);
      if ((nomes.get(x.concurso.id) ?? nome) !== nome) lista.forEach((y) => ambiguos.add(y.chave));
      nomes.set(x.concurso.id, nome);
    }
  }
  return { itens, porChave, ambiguos, decisoes, ligados };
}

/** Mesmo assunto sem precisar perguntar. Se o nome aproximado é ambíguo, só vale o nome escrito igual. */
const mesmoAssunto = (x, y, ambiguos) =>
  !!x.chave && x.chave === y.chave && (!ambiguos.has(x.chave) || nomeLiteral(x.assunto) === nomeLiteral(y.assunto));

/**
 * Assuntos de outros concursos que são o mesmo que este: os iguais, os ligados a qualquer um dos iguais e os iguais aos
 * ligados. Não encadeia mais que isso: quem liga dois assuntos a um só não quer que um conclua o outro.
 * @returns {{assunto, disciplina, concurso}[]}
 */
export function equivalentes(dados, assuntoId, indice = indexar(dados)) {
  const { itens, porChave, ambiguos, decisoes, ligados } = indice;
  const eu = itens.get(assuntoId);
  if (!eu) return [];
  const iguais = (x) => (porChave.get(x.chave) || []).filter((y) =>
    y.concurso.id !== x.concurso.id && mesmoAssunto(x, y, ambiguos) && decisoes.get(idVinculo(x.assunto.id, y.assunto.id)) !== false);
  const achados = new Map();
  const juntar = (x) => achados.set(x.assunto.id, x);
  const base = [eu, ...iguais(eu)];
  base.forEach(juntar);
  for (const x of base) {
    for (const id of ligados.get(x.assunto.id) || []) {
      const y = itens.get(id);
      if (y) [y, ...iguais(y)].forEach(juntar);
    }
  }
  return [...achados.values()].filter((x) =>
    x.concurso.id !== eu.concurso.id && decisoes.get(idVinculo(assuntoId, x.assunto.id)) !== false);
}

/**
 * Assuntos em comum entre este concurso e os outros, com ou sem progresso, para ligar os parecidos uma vez só.
 * @returns {{iguais: Par[], parecidos: Par[], pendentes: number}} Par = { assunto, disciplina, outro: { assunto, disciplina, concurso },
 *   mesmoNome, ligado }. ligado: true | false | null (parecido ainda não decidido). mesmoNome: só a disciplina difere.
 */
export function assuntosEmComum(dados, concursoId) {
  const { itens, ambiguos, decisoes } = indexar(dados);
  const todos = [...itens.values()];
  const meus = todos.filter((x) => x.concurso.id === concursoId)
    .sort((a, b) => a.disciplina.ordem - b.disciplina.ordem || a.assunto.ordem - b.assunto.ordem);
  const outros = new Map(); // concurso -> disciplina -> itens
  for (const x of todos) {
    if (x.concurso.id === concursoId) continue;
    if (!outros.has(x.concurso.id)) outros.set(x.concurso.id, new Map());
    const discs = outros.get(x.concurso.id);
    if (!discs.has(x.disciplina.id)) discs.set(x.disciplina.id, []);
    discs.get(x.disciplina.id).push(x);
  }
  const res = { iguais: [], parecidos: [], pendentes: 0 };
  for (const x of meus) {
    for (const discs of outros.values()) {
      const parecidos = [];
      let temIgual = false;
      for (const lista of discs.values()) {
        const tipo = compararDisciplinas(x.disciplina.nome, lista[0].disciplina.nome);
        for (const y of lista) {
          const decisao = decisoes.get(idVinculo(x.assunto.id, y.assunto.id)) ?? null;
          const nota = tipo ? compararAssuntos(x.assunto, y.assunto) : 0;
          if (!nota && decisao === null) continue;
          const par = { assunto: x.assunto, disciplina: x.disciplina, outro: { assunto: y.assunto, disciplina: y.disciplina, concurso: y.concurso }, mesmoNome: nota === 2 && !ambiguos.has(x.chave) };
          if (mesmoAssunto(x, y, ambiguos)) {
            temIgual = true;
            res.iguais.push({ ...par, ligado: decisao !== false });
          } else parecidos.push({ ...par, ligado: decisao, nota });
        }
      }
      // Dos parecidos ainda sem decisão, só os mais próximos (e nenhum se já há um igual), para a lista não virar ruído.
      const melhor = Math.max(0, ...parecidos.map((p) => p.nota));
      for (const { nota, ...p } of parecidos) {
        if (p.ligado === null && (temIgual || nota < melhor)) continue;
        res.parecidos.push(p);
        if (p.ligado === null) res.pendentes++;
      }
    }
  }
  return res;
}

/**
 * Leva a conclusão dos assuntos para os equivalentes nos outros concursos. Altera `d`; nunca rebaixa nada.
 * @returns {{assuntoId, concursoId, concursoNome}[]} o que foi concluído
 */
export function propagarConclusao(d, assuntoIds, agora = Date.now()) {
  const feitos = [];
  if (!assuntoIds.length) return feitos;
  const indice = indexar(d);
  for (const id of assuntoIds) {
    const origem = indice.itens.get(id);
    if (!origem || !isConcluido(origem.assunto.status)) continue;
    for (const { assunto: a, concurso } of equivalentes(d, id, indice)) {
      if (nivelStatus(a.status) >= nivelStatus(origem.assunto.status)) continue;
      const importado = isConcluido(a.status) && a.progressoDe && !a.progressoDe.auto; // já era de antes: segue fora do ritmo
      a.progressoDe = {
        concursoId: origem.concurso.id, concursoNome: origem.concurso.nome, assuntoId: id,
        status: origem.assunto.status, em: agora, auto: !importado, antes: a.status,
      };
      a.status = origem.assunto.status;
      a.concluidoEm ||= origem.assunto.concluidoEm || agora;
      feitos.push({ assuntoId: a.id, concursoId: concurso.id, concursoNome: concurso.nome });
    }
  }
  return feitos;
}

/** Volta um assunto concluído pela sincronia ao que era antes (ou a `minimo`, se for mais avançado). */
function devolver(a, minimo = 'nao_iniciado') {
  const antes = a.progressoDe.antes || 'nao_iniciado';
  a.status = nivelStatus(minimo) > nivelStatus(antes) ? minimo : antes;
  if (!isConcluido(a.status)) a.concluidoEm = null;
  if (isConcluido(minimo) && a.status === minimo && minimo !== antes) a.progressoDe = { ...a.progressoDe, status: minimo };
  else delete a.progressoDe;
}

const daSincronia = (a) => !!a.progressoDe?.auto && a.status === a.progressoDe.status;

/** O assunto foi rebaixado: desfaz nos outros só o que tinha sido concluído por causa dele. @returns quantos */
export function recolherConclusao(d, assuntoId, status) {
  const alvos = d.assuntos.filter((a) => a.progressoDe?.assuntoId === assuntoId && daSincronia(a) && nivelStatus(a.status) > nivelStatus(status));
  alvos.forEach((a) => devolver(a, isConcluido(status) ? status : undefined));
  return alvos.length;
}

/** "Desfazer" do aviso: devolve estes assuntos ao que eram antes da sincronia. */
export function devolverConclusao(d, ids) {
  const alvos = d.assuntos.filter((a) => ids.includes(a.id) && daSincronia(a));
  alvos.forEach((a) => devolver(a));
  return alvos.length;
}

/** Tira as decisões sobre assuntos que não existem mais. */
export function limparVinculos(d) {
  if (!d.vinculos) return;
  const ids = new Set(d.assuntos.map((a) => a.id));
  d.vinculos = d.vinculos.filter((v) => ids.has(v.a) && ids.has(v.b));
}
