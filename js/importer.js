// Importação/exportação do edital verticalizado (.xlsx com 3 abas ou .csv só com Assuntos).
// Usa o SheetJS carregado globalmente (window.XLSX).

import { update } from './store.js';
import { novaDisciplina, novoAssunto } from './actions.js';
import { disciplinasDe, assuntosDe } from './selectors.js';
import { normalizarNome, limparVinculos, herdarConclusao, ehExemplo } from './cruzamento.js';
import { numeroDisciplina } from './cycle.js';
import { normKey, norm, isBlank, parseDate, parseIncidencia, parseNumberBR } from './utils.js';

const X = () => {
  if (!window.XLSX) throw new Error('Biblioteca de planilhas não carregada.');
  return window.XLSX;
};

export const CAMPOS_CONCURSO = [
  ['nome_concurso', 'Nome do concurso', true],
  ['orgao', 'Órgão'],
  ['banca', 'Banca'],
  ['cargo', 'Cargo'],
  ['escolaridade', 'Escolaridade'],
  ['data_publicacao_edital', 'Publicação do edital', false, 'data'],
  ['data_prova', 'Data da prova', false, 'data'],
  ['data_inscricao_fim', 'Fim das inscrições', false, 'data'],
  ['vagas', 'Vagas'],
  ['cadastro_reserva', 'Cadastro reserva'],
  ['remuneracao', 'Remuneração'],
  ['total_questoes', 'Total de questões'],
  ['duracao_prova_horas', 'Duração da prova (h)'],
  ['tipo_questao', 'Tipo de questão'],
  ['penalidade_erro', 'Penalidade por erro'],
  ['nota_minima_geral', 'Nota mínima geral'],
  ['nota_corte_anterior', 'Nota de corte anterior'],
  ['etapas', 'Etapas'],
  ['prova_discursiva', 'Prova discursiva'],
  ['criterios_desempate', 'Critérios de desempate'],
  ['link_edital', 'Link do edital'],
  ['observacoes', 'Observações'],
];

const COLS_DISC = ['disciplina', 'tipo', 'bloco', 'qtd_questoes', 'peso', 'nota_minima', 'nota_corte_anterior', 'professor_material', 'observacoes'];
const COLS_ASSUNTO = ['disciplina', 'assunto', 'subassunto', 'ordem', 'incidencia', 'legislacao', 'observacoes'];

/* ------------------------------ Leitura ------------------------------ */

const str = (v) => (isBlank(v) ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim());

/** Linhas de uma aba como objetos com chaves normalizadas; preserva o nº da linha na planilha. */
function linhasDaAba(ws) {
  const rows = X().utils.sheet_to_json(ws, { header: 1, defval: '', raw: true, blankrows: true });
  let h = rows.findIndex((r) => r.some((c) => !isBlank(c)));
  if (h < 0) return { headers: [], linhas: [] };
  const headers = rows[h].map((c) => normKey(c));
  const linhas = [];
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((c) => isBlank(c))) continue;
    const obj = { _linha: i + 1 };
    headers.forEach((k, j) => k && (obj[k] = r[j]));
    linhas.push(obj);
  }
  return { headers, linhas };
}

function acharAba(wb, nome) {
  const alvo = normKey(nome);
  const n = wb.SheetNames.find((s) => normKey(s) === alvo);
  return n ? wb.Sheets[n] : null;
}

/**
 * Lê e valida um arquivo. Retorna uma prévia:
 * { concurso: {campos}, disciplinas: [...], assuntos: [...], erros: [{aba, linha, msg}], avisos: [...] }
 */
export async function lerArquivo(file) {
  return validarWorkbook(await abrirWorkbook(file), { csv: ehCSV(file) });
}

const ehCSV = (file) => /\.csv$/i.test(file.name);

async function abrirWorkbook(file) {
  const buf = await file.arrayBuffer();
  if (!ehCSV(file)) return X().read(buf, { type: 'array' });
  let texto = new TextDecoder('utf-8').decode(buf);
  if (texto.includes('\uFFFD')) texto = new TextDecoder('windows-1252').decode(buf);
  // raw: o texto fica como está escrito. Sem isso, "11.340" viraria 11.34 e "5/10/1988", um número
  return X().read(texto, { type: 'string', raw: true, FS: detectarSeparador(texto) });
}

function detectarSeparador(texto) {
  const linha = texto.split(/\r?\n/).find((l) => /\p{L}/u.test(l)) || '';
  const conta = (c) => linha.split(c).length - 1;
  return conta(';') > conta(',') ? ';' : conta('\t') > conta(',') ? '\t' : ',';
}

export function validarWorkbook(wb, { csv = false } = {}) {
  const erros = [];
  const avisos = [];
  const err = (aba, linha, msg) => erros.push({ aba, linha, msg });

  // ---- Concurso (chave/valor) ----
  const concurso = {};
  const wsC = csv ? null : acharAba(wb, 'Concurso');
  if (wsC) {
    const rows = X().utils.sheet_to_json(wsC, { header: 1, defval: '', raw: true });
    const validos = new Map(CAMPOS_CONCURSO.map((c) => [c[0], c]));
    rows.forEach((r, i) => {
      const k = normKey(r[0]);
      if (!k || k === 'campo') return;
      const def = validos.get(k);
      if (!def) {
        if (!isBlank(r[1])) avisos.push(`Concurso, linha ${i + 1}: campo "${r[0]}" desconhecido foi ignorado.`);
        return;
      }
      if (isBlank(r[1])) return;
      if (def[3] === 'data') {
        const d = parseDate(r[1]);
        if (!d) err('Concurso', i + 1, `Data inválida em "${k}": "${str(r[1])}" (use AAAA-MM-DD ou DD/MM/AAAA).`);
        else concurso[k] = d;
      } else concurso[k] = str(r[1]);
    });
  } else if (!csv) {
    avisos.push('Aba "Concurso" não encontrada: os dados gerais não serão importados.');
  }

  // ---- Disciplinas ----
  const disciplinas = [];
  const porNome = new Map();
  const wsD = csv ? null : acharAba(wb, 'Disciplinas');
  if (wsD) {
    const { headers, linhas } = linhasDaAba(wsD);
    if (headers.length && !headers.includes('disciplina')) err('Disciplinas', 1, 'Coluna obrigatória "disciplina" não encontrada.');
    else {
      for (const l of linhas) {
        const nome = str(l.disciplina);
        if (!nome) {
          err('Disciplinas', l._linha, 'Nome da disciplina vazio.');
          continue;
        }
        if (porNome.has(norm(nome))) {
          err('Disciplinas', l._linha, `Disciplina "${nome}" repetida.`);
          continue;
        }
        const numeroOk = (campo) => {
          const v = str(l[campo]);
          const n = numeroDisciplina(v);
          if (!v || n >= 0 && n !== null) return v;
          err('Disciplinas', l._linha, `${campo} inválido: "${v}" (a disciplina entra sem esse dado).`);
          return '';
        };
        const qtd = numeroOk('qtd_questoes');
        const peso = numeroOk('peso');
        const d = {
          nome, tipo: str(l.tipo), bloco: str(l.bloco), qtdQuestoes: qtd, peso,
          notaMinima: str(l.nota_minima), notaCorteAnterior: str(l.nota_corte_anterior),
          professorMaterial: str(l.professor_material), observacoes: str(l.observacoes), _linha: l._linha,
        };
        disciplinas.push(d);
        porNome.set(norm(nome), d);
      }
    }
  } else if (!csv) {
    avisos.push('Aba "Disciplinas" não encontrada: as disciplinas serão criadas a partir dos assuntos.');
  }

  // ---- Assuntos ----
  const assuntos = [];
  const wsA = csv ? wb.Sheets[wb.SheetNames[0]] : acharAba(wb, 'Assuntos');
  if (!wsA) err('Assuntos', 0, 'Aba "Assuntos" não encontrada.');
  else {
    const { headers, linhas } = linhasDaAba(wsA);
    const faltando = ['disciplina', 'assunto'].filter((c) => !headers.includes(c));
    if (faltando.length) err('Assuntos', 1, `Coluna(s) obrigatória(s) não encontrada(s): ${faltando.join(', ')}.`);
    else {
      const criadas = [];
      const vistos = new Set();
      linhas.forEach((l, idx) => {
        const disc = str(l.disciplina);
        const nome = str(l.assunto);
        const problemas = [];
        if (!disc) problemas.push('disciplina vazia');
        if (!nome) problemas.push('assunto vazio');
        const inc = parseIncidencia(l.incidencia);
        if (inc === null) problemas.push(`incidência "${str(l.incidencia)}" inválida (use Alta, Média ou Baixa)`);
        const ordemRaw = str(l.ordem);
        const ordem = ordemRaw ? parseNumberBR(ordemRaw) : null;
        if (ordemRaw && ordem === null) problemas.push(`ordem "${ordemRaw}" inválida`);
        if (problemas.length) {
          err('Assuntos', l._linha, problemas.join('; ') + '.');
          return;
        }
        const chave = `${norm(disc)}|${norm(nome)}|${norm(l.subassunto)}`;
        if (vistos.has(chave)) avisos.push(`Assuntos, linha ${l._linha}: assunto repetido "${nome}" (só o primeiro entra).`);
        vistos.add(chave);
        if (!porNome.has(norm(disc))) {
          const d = { nome: disc, tipo: '', bloco: '', qtdQuestoes: '', peso: '', notaMinima: '', notaCorteAnterior: '', professorMaterial: '', observacoes: '', auto: true };
          disciplinas.push(d);
          porNome.set(norm(disc), d);
          criadas.push(disc);
        }
        assuntos.push({
          disciplina: porNome.get(norm(disc)).nome, nome, subassunto: str(l.subassunto),
          ordem: ordem ?? 100000 + idx, idx, incidencia: inc, legislacao: str(l.legislacao),
          observacoes: str(l.observacoes), _linha: l._linha,
        });
      });
      if (criadas.length) avisos.push(`Disciplina(s) criada(s) automaticamente a partir da aba Assuntos: ${criadas.join(', ')}.`);
    }
  }

  // Ordena assuntos por (ordem, linha) dentro de cada disciplina
  assuntos.sort((a, b) => a.ordem - b.ordem || a.idx - b.idx);

  const semAssuntos = disciplinas.filter((d) => !assuntos.some((a) => a.disciplina === d.nome)).map((d) => d.nome);
  if (semAssuntos.length) avisos.push(`Disciplina(s) sem nenhum assunto: ${semAssuntos.join(', ')}.`);

  return { concurso, disciplinas, assuntos, erros, avisos };
}

/** Tira as linhas repetidas da prévia. O pós-edital não usa: ele precisa delas quando o edital atual já tem repetições. */
export function semRepetidos(previa) {
  const vistos = new Set();
  const assuntos = previa.assuntos.filter((a) => {
    const chave = `${norm(a.disciplina)}|${norm(a.nome)}|${norm(a.subassunto)}`;
    return !vistos.has(chave) && vistos.add(chave);
  });
  return { ...previa, assuntos };
}

/* ------------------------------ Gravação ------------------------------ */

/** Converte campos da aba Concurso para o formato do app. */
export function camposConcurso(c) {
  const out = { infos: {} };
  if (c.nome_concurso) out.nome = c.nome_concurso;
  if (c.orgao) out.orgao = c.orgao;
  if (c.banca) out.banca = c.banca;
  if (c.cargo) out.cargo = c.cargo;
  if (c.data_prova) out.dataProva = c.data_prova;
  for (const [k] of CAMPOS_CONCURSO) {
    if (['nome_concurso', 'orgao', 'banca', 'cargo', 'data_prova'].includes(k)) continue;
    if (c[k]) out.infos[k] = c[k];
  }
  return out;
}

/**
 * Grava a prévia no concurso.
 * modo: 'adicionar' (mescla por nome) | 'substituir' (apaga edital atual e ciclo aberto)
 * O que já está concluído em outro concurso entra concluído (`herdados`).
 */
export function aplicarImportacao(concursoId, previa, modo = 'adicionar') {
  const res = { disciplinas: 0, assuntos: 0, herdados: [] };
  const novos = [];
  update((d) => {
    const conc = d.concursos.find((c) => c.id === concursoId);
    const campos = camposConcurso(previa.concurso);
    const { infos, ...resto } = campos;
    for (const [k, v] of Object.entries(resto)) if (v) conc[k] = v;
    if (ehExemplo(conc)) delete infos.observacoes; // é a marca que o separa dos concursos de verdade
    conc.infos = { ...(conc.infos || {}), ...infos };

    if (modo === 'substituir') {
      const ids = new Set(d.disciplinas.filter((x) => x.concursoId === concursoId).map((x) => x.id));
      d.disciplinas = d.disciplinas.filter((x) => x.concursoId !== concursoId);
      d.assuntos = d.assuntos.filter((x) => !ids.has(x.disciplinaId));
      d.ciclos = d.ciclos.filter((c) => c.concursoId !== concursoId || c.concluidoEm);
      limparVinculos(d);
    }

    const existentes = d.disciplinas.filter((x) => x.concursoId === concursoId);
    const mapa = new Map(existentes.map((x) => [norm(x.nome), x]));
    let ordemD = Math.max(-1, ...existentes.map((x) => x.ordem)) + 1;
    for (const pd of previa.disciplinas) {
      const { _linha, auto, ...campos } = pd;
      let disc = mapa.get(norm(pd.nome));
      if (disc) {
        delete disc.foraDoEdital;
        for (const [k, v] of Object.entries(campos)) if (v && !disc[k]) disc[k] = v;
      } else {
        disc = novaDisciplina(concursoId, campos, ordemD++);
        d.disciplinas.push(disc);
        mapa.set(norm(pd.nome), disc);
        res.disciplinas++;
      }
    }

    const ordemPorDisc = {};
    const chaves = new Set(
      d.assuntos.map((a) => `${a.disciplinaId}|${norm(a.nome)}|${norm(a.subassunto)}`),
    );
    for (const pa of previa.assuntos) {
      const disc = mapa.get(norm(pa.disciplina));
      const chave = `${disc.id}|${norm(pa.nome)}|${norm(pa.subassunto)}`;
      if (chaves.has(chave)) continue;
      chaves.add(chave);
      ordemPorDisc[disc.id] ??= Math.max(-1, ...d.assuntos.filter((a) => a.disciplinaId === disc.id).map((a) => a.ordem)) + 1;
      const novo = novoAssunto(disc.id, {
        nome: pa.nome, subassunto: pa.subassunto, incidencia: pa.incidencia,
        legislacao: pa.legislacao, observacoes: pa.observacoes,
      }, ordemPorDisc[disc.id]++);
      d.assuntos.push(novo);
      novos.push(novo.id);
      res.assuntos++;
    }
    res.herdados = herdarConclusao(d, novos);
  });
  return res;
}

/* ----------------------------- Incidência ----------------------------- */
// Planilha só com a incidência, para preencher ou atualizar depois. Nada além da incidência é alterado.

const COLS_INCIDENCIA = ['disciplina', 'assunto', 'subassunto', 'incidencia'];
const LABEL_PLANILHA = { alta: 'Alta', media: 'Media', baixa: 'Baixa', '': '' };

/** Planilha com os assuntos do edital e a incidência atual, pronta para preencher. */
export function workbookIncidencia(concursoId) {
  const XL = X();
  const wb = XL.utils.book_new();
  const ws = XL.utils.aoa_to_sheet([
    COLS_INCIDENCIA,
    ...disciplinasDe(concursoId).flatMap((d) => assuntosDe(d.id).filter((a) => !a.foraDoEdital).map((a) => [d.nome, a.nome, a.subassunto, LABEL_PLANILHA[a.incidencia || '']])),
  ]);
  ws['!cols'] = [{ wch: 34 }, { wch: 44 }, { wch: 40 }, { wch: 11 }];
  XL.utils.book_append_sheet(wb, ws, 'Incidencia');
  return wb;
}

export function baixarPlanilhaIncidencia(concurso) {
  X().writeFile(workbookIncidencia(concurso.id), `${nomeDeArquivo(concurso.nome)} - incidencia.xlsx`);
}

/** Lê a planilha de incidência. Aceita também o modelo completo (aba Assuntos) ou um .csv. */
export async function lerIncidencias(file) {
  return validarIncidencias(await abrirWorkbook(file));
}

/** @returns {{linhas: object[], vazias: number, erros: {aba, linha, msg}[]}} vazias = linhas sem incidência, ignoradas */
export function validarIncidencias(wb) {
  const aba = ['Incidencia', 'Assuntos'].map((n) => wb.SheetNames.find((s) => normKey(s) === normKey(n))).find(Boolean) ?? wb.SheetNames[0];
  const res = { linhas: [], vazias: 0, erros: [] };
  const err = (linha, msg) => res.erros.push({ aba, linha, msg });
  const { headers, linhas } = linhasDaAba(wb.Sheets[aba]);
  const faltando = ['disciplina', 'assunto', 'incidencia'].filter((c) => !headers.includes(c));
  if (faltando.length) {
    err(1, `Coluna(s) obrigatória(s) não encontrada(s): ${faltando.join(', ')}.`);
    return res;
  }
  for (const l of linhas) {
    const incidencia = parseIncidencia(l.incidencia);
    const x = { linha: l._linha, disciplina: str(l.disciplina), assunto: str(l.assunto), subassunto: str(l.subassunto), incidencia };
    if (incidencia === '') res.vazias++;
    else if (incidencia === null) err(l._linha, `incidência "${str(l.incidencia)}" inválida (use Alta, Média ou Baixa).`);
    else if (!x.disciplina || !x.assunto) err(l._linha, `${x.disciplina ? 'assunto' : 'disciplina'} em branco.`);
    else res.linhas.push(x);
  }
  return res;
}

/**
 * Cruza a leitura com o edital, sem alterar nada. Procura o nome como está escrito (sem acento nem caixa) e, se não
 * achar, também sem pontuação nem numeração; se aí servir a assuntos diferentes, não escolhe nenhum.
 * Linha sem subassunto, quando não existe o assunto sozinho, vale para todos os subassuntos dele; a linha que cita o
 * subassunto tem preferência.
 */
export function compararIncidencias(concursoId, leitura) {
  const literal = (...partes) => partes.map((p) => norm(p)).join('|');
  const aproximada = (...partes) => partes.map(normalizarNome).join('|');
  const mapas = [literal, aproximada].map((chave) => ({ chave, exatos: new Map(), porNome: new Map() }));
  const guardar = (mapa, k, x) => (mapa.has(k) ? mapa.get(k).push(x) : mapa.set(k, [x]));
  const todos = disciplinasDe(concursoId).flatMap((d) => assuntosDe(d.id).map((assunto) => ({ d, assunto })));
  for (const x of todos) {
    for (const { chave, exatos, porNome } of mapas) {
      guardar(exatos, chave(x.d.nome, x.assunto.nome, x.assunto.subassunto), x);
      guardar(porNome, chave(x.d.nome, x.assunto.nome), x);
    }
  }
  /** Assuntos a que a linha se refere. `ambigua`: o nome aproximado serve a mais de um assunto diferente. */
  const procurar = (l) => {
    for (const [campo, partes] of [['exatos', [l.disciplina, l.assunto, l.subassunto]], ['porNome', [l.disciplina, l.assunto]]]) {
      if (campo === 'porNome' && l.subassunto) break;
      for (const m of mapas) {
        const achados = m[campo].get(m.chave(...partes));
        if (!achados) continue;
        const nomes = new Set(achados.map((x) => literal(x.d.nome, x.assunto.nome, campo === 'exatos' ? x.assunto.subassunto : '')));
        return { achados, exata: campo === 'exatos', ambigua: nomes.size > 1 };
      }
    }
    return null;
  };
  const escolha = new Map(); // assuntoId -> { linha, exata }
  const naoEncontrados = [];
  const avisos = new Set();
  for (const l of leitura.linhas) {
    const { achados, exata, ambigua } = procurar(l) ?? {};
    if (ambigua) avisos.add(`Linha ${l.linha}: "${l.assunto}" serve a mais de um assunto do edital. Escreva o nome igual ao do edital, com a numeração.`);
    if (!achados || ambigua) {
      naoEncontrados.push({ linha: l.linha, disciplina: l.disciplina, assunto: l.assunto, subassunto: l.subassunto });
      continue;
    }
    for (const { assunto } of achados) {
      const antes = escolha.get(assunto.id);
      if (antes?.exata && !exata) continue;
      if (antes && antes.exata === exata && antes.l.incidencia !== l.incidencia) {
        avisos.add(`"${assunto.nome}" aparece nas linhas ${antes.l.linha} e ${l.linha} com incidências diferentes: vale a linha ${l.linha}.`);
      }
      escolha.set(assunto.id, { l, exata });
    }
  }
  const mudancas = [];
  let iguais = 0;
  for (const { d, assunto } of todos) {
    const para = escolha.get(assunto.id)?.l.incidencia;
    if (!para) continue;
    const de = assunto.incidencia || '';
    if (de === para) iguais++;
    else mudancas.push({ assuntoId: assunto.id, disciplina: d.nome, nome: assunto.nome, subassunto: assunto.subassunto, de, para });
  }
  return { mudancas, iguais, naoEncontrados, avisos: [...avisos] };
}

/** Grava as mudanças confirmadas na prévia. @returns quantos assuntos mudaram */
export function aplicarIncidencias(mudancas) {
  let n = 0;
  update((d) => {
    const porId = new Map(d.assuntos.map((a) => [a.id, a]));
    for (const { assuntoId, para } of mudancas) {
      const a = porId.get(assuntoId);
      if (!a || a.incidencia === para) continue;
      a.incidencia = para;
      n++;
    }
  });
  return n;
}

/* ------------------------------ Modelos ------------------------------ */

const EXEMPLO_CONCURSO = {
  nome_concurso: 'PMPE 2026 — Soldado',
  orgao: 'Polícia Militar de Pernambuco',
  banca: 'IAUPE',
  cargo: 'Soldado',
  escolaridade: 'Médio',
  data_publicacao_edital: '2026-10-01',
  data_prova: '2027-03-14',
  data_inscricao_fim: '2026-11-30',
  vagas: '2400',
  cadastro_reserva: 'Sim',
  remuneracao: '4.500,00',
  total_questoes: '60',
  duracao_prova_horas: '4',
  tipo_questao: 'Múltipla escolha (5 alternativas)',
  penalidade_erro: 'Nenhuma',
  nota_minima_geral: '50%',
  nota_corte_anterior: '72 pontos (2022)',
  etapas: 'Objetiva; Discursiva; TAF; Psicotécnico; Investigação social',
  prova_discursiva: 'Redação, 30 linhas, peso 2',
  criterios_desempate: 'Maior nota em Português; maior idade',
  link_edital: 'https://exemplo.com/edital.pdf',
  observacoes: 'Planilha de exemplo — dados ilustrativos.',
};

const EXEMPLO_DISCIPLINAS = [
  ['Língua Portuguesa', 'Básica', 'Bloco I', 15, 2, '40%', '', '', ''],
  ['Matemática', 'Básica', 'Bloco I', 10, 1, '', '', '', ''],
  ['História de Pernambuco', 'Básica', 'Bloco I', 5, 1, '', '', '', ''],
  ['Informática', 'Básica', 'Bloco I', 5, 1, '', '', '', ''],
  ['Direito Constitucional', 'Específica', 'Bloco II', 10, 2, '40%', '', '', ''],
  ['Direitos Humanos', 'Específica', 'Bloco II', 5, 2, '', '', '', ''],
  ['Direito Penal e Processual Penal', 'Específica', 'Bloco II', 10, 2, '', '', '', ''],
];

const EXEMPLO_ASSUNTOS = [
  ['Língua Portuguesa', 'Compreensão e interpretação de textos', '', '', 'Alta', '', ''],
  ['Língua Portuguesa', 'Tipologia e gêneros textuais', '', '', 'Media', '', ''],
  ['Língua Portuguesa', 'Ortografia oficial', 'Acentuação gráfica', '', 'Baixa', '', ''],
  ['Língua Portuguesa', 'Classes de palavras', '', '', 'Media', '', ''],
  ['Língua Portuguesa', 'Sintaxe', 'Termos da oração', '', 'Alta', '', ''],
  ['Língua Portuguesa', 'Sintaxe', 'Concordância verbal e nominal', '', 'Alta', '', ''],
  ['Língua Portuguesa', 'Sintaxe', 'Regência verbal e nominal; crase', '', 'Alta', '', ''],
  ['Língua Portuguesa', 'Pontuação', '', '', 'Media', '', ''],
  ['Matemática', 'Números e operações', 'Frações e decimais', '', 'Media', '', ''],
  ['Matemática', 'Razão e proporção', '', '', 'Alta', '', ''],
  ['Matemática', 'Porcentagem e juros simples', '', '', 'Alta', '', ''],
  ['Matemática', 'Equações de 1º e 2º graus', '', '', 'Media', '', ''],
  ['Matemática', 'Geometria plana', 'Áreas e perímetros', '', 'Baixa', '', ''],
  ['Matemática', 'Raciocínio lógico', '', '', 'Media', '', ''],
  ['História de Pernambuco', 'Pernambuco colonial', 'Ciclo do açúcar', '', 'Media', '', ''],
  ['História de Pernambuco', 'Invasões holandesas', '', '', 'Alta', '', ''],
  ['História de Pernambuco', 'Revoluções pernambucanas', '1817 e Confederação do Equador', '', 'Alta', '', ''],
  ['História de Pernambuco', 'Pernambuco contemporâneo', '', '', 'Baixa', '', ''],
  ['Informática', 'Sistemas operacionais', 'Windows', '', 'Media', '', ''],
  ['Informática', 'Editores de texto e planilhas', '', '', 'Alta', '', ''],
  ['Informática', 'Internet e correio eletrônico', '', '', 'Media', '', ''],
  ['Informática', 'Segurança da informação', '', '', 'Alta', '', ''],
  ['Direito Constitucional', 'Princípios fundamentais', '', '', 'Media', 'CF/88 arts. 1º a 4º', ''],
  ['Direito Constitucional', 'Direitos e garantias fundamentais', 'Direitos e deveres individuais e coletivos', '', 'Alta', 'CF/88 art. 5º', ''],
  ['Direito Constitucional', 'Direitos sociais', '', '', 'Media', 'CF/88 arts. 6º a 11', ''],
  ['Direito Constitucional', 'Segurança pública', '', '', 'Alta', 'CF/88 art. 144', ''],
  ['Direito Constitucional', 'Administração pública', '', '', 'Media', 'CF/88 arts. 37 a 41', ''],
  ['Direitos Humanos', 'Declaração Universal dos Direitos Humanos', '', '', 'Alta', '', ''],
  ['Direitos Humanos', 'Pacto de San José da Costa Rica', '', '', 'Media', '', ''],
  ['Direitos Humanos', 'Uso da força e armas de fogo', '', '', 'Media', '', ''],
  ['Direito Penal e Processual Penal', 'Aplicação da lei penal', '', '', 'Media', 'CP arts. 1º a 12', ''],
  ['Direito Penal e Processual Penal', 'Crime', 'Tipicidade, ilicitude e culpabilidade', '', 'Alta', '', ''],
  ['Direito Penal e Processual Penal', 'Crimes contra a pessoa', '', '', 'Alta', '', ''],
  ['Direito Penal e Processual Penal', 'Crimes contra o patrimônio', '', '', 'Alta', '', ''],
  ['Direito Penal e Processual Penal', 'Prisão em flagrante', '', '', 'Alta', 'CPP arts. 301 a 310', ''],
  ['Direito Penal e Processual Penal', 'Inquérito policial', '', '', 'Media', 'CPP arts. 4º a 23', ''],
];

function montarWorkbook(exemplo) {
  const XL = X();
  const wb = XL.utils.book_new();
  const conc = [['campo', 'valor'], ...CAMPOS_CONCURSO.map(([k]) => [k, exemplo ? EXEMPLO_CONCURSO[k] ?? '' : ''])];
  const wsC = XL.utils.aoa_to_sheet(conc);
  wsC['!cols'] = [{ wch: 26 }, { wch: 60 }];
  XL.utils.book_append_sheet(wb, wsC, 'Concurso');

  const wsD = XL.utils.aoa_to_sheet([COLS_DISC, ...(exemplo ? EXEMPLO_DISCIPLINAS : [])]);
  wsD['!cols'] = COLS_DISC.map((c) => ({ wch: c === 'disciplina' ? 34 : 16 }));
  XL.utils.book_append_sheet(wb, wsD, 'Disciplinas');

  const wsA = XL.utils.aoa_to_sheet([COLS_ASSUNTO, ...(exemplo ? EXEMPLO_ASSUNTOS : [])]);
  wsA['!cols'] = [{ wch: 34 }, { wch: 44 }, { wch: 40 }, { wch: 8 }, { wch: 11 }, { wch: 24 }, { wch: 30 }];
  XL.utils.book_append_sheet(wb, wsA, 'Assuntos');
  return wb;
}

export const workbookExemplo = () => montarWorkbook(true);

export function baixarModelo(exemplo = false) {
  X().writeFile(montarWorkbook(exemplo), exemplo ? 'modelo-edital-exemplo.xlsx' : 'modelo-edital-vazio.xlsx');
}

/** Exporta o edital atual do concurso no mesmo formato do modelo. */
export function exportarEdital(concurso, disciplinas, assuntosDe) {
  const XL = X();
  const wb = XL.utils.book_new();
  const base = {
    nome_concurso: concurso.nome, orgao: concurso.orgao, banca: concurso.banca, cargo: concurso.cargo,
    data_prova: concurso.dataProva, ...(concurso.infos || {}),
  };
  XL.utils.book_append_sheet(wb, XL.utils.aoa_to_sheet([['campo', 'valor'], ...CAMPOS_CONCURSO.map(([k]) => [k, base[k] ?? ''])]), 'Concurso');
  XL.utils.book_append_sheet(wb, XL.utils.aoa_to_sheet([
    COLS_DISC,
    ...disciplinas.filter((d) => !d.foraDoEdital).map((d) => [d.nome, d.tipo, d.bloco, d.qtdQuestoes, d.peso, d.notaMinima, d.notaCorteAnterior, d.professorMaterial, d.observacoes]),
  ]), 'Disciplinas');
  XL.utils.book_append_sheet(wb, XL.utils.aoa_to_sheet([
    COLS_ASSUNTO,
    ...disciplinas.flatMap((d) => assuntosDe(d.id).filter((a) => !a.foraDoEdital).map((a, i) => [d.nome, a.nome, a.subassunto, i + 1, LABEL_PLANILHA[a.incidencia || ''], a.legislacao, a.observacoes])),
  ]), 'Assuntos');
  XL.writeFile(wb, `${nomeDeArquivo(concurso.nome)}.xlsx`);
}

const nomeDeArquivo = (nome) => (nome || 'edital').replace(/[^\p{L}\p{N}_\- ]+/gu, '').replace(/ +/g, ' ').trim() || 'edital';

export const PROMPT_IA = `Vou te enviar o edital de um concurso (PDF/texto) e um modelo de planilha com 3 abas:
"Concurso", "Disciplinas" e "Assuntos".

Preencha a planilha seguindo EXATAMENTE os nomes das abas e colunas do modelo.
Regras:
- Na aba "Assuntos", liste cada tópico do conteúdo programático em uma linha
  (edital verticalizado), separando subtópicos na coluna "subassunto" quando fizer sentido.
- Mantenha os nomes das disciplinas idênticos entre as abas.
- Em "incidencia", use apenas Alta, Media ou Baixa, com base no histórico de cobrança
  da banca, se você tiver essa informação. Se não tiver certeza, deixe vazio.
- Preencha nota mínima, peso, número de questões, etapas e datas somente se estiverem no edital.
  Não invente dados: deixe vazio o que não souber.
- Datas no formato AAAA-MM-DD.
Devolva o arquivo .xlsx preenchido.`;

