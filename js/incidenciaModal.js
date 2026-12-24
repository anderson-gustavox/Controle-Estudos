// Janela "Atualizar incidência": planilha só com Alta/Média/Baixa, para preencher ou mudar depois do edital cadastrado.

import { html, useState, useMemo } from '../vendor/preact-htm.js';
import { baixarPlanilhaIncidencia, lerIncidencias, compararIncidencias, aplicarIncidencias } from './importer.js';
import { getConcurso } from './selectors.js';
import { Modal, Icon, Dropzone, toast } from './ui.js';
import { INCIDENCIA_LABEL, plural } from './utils.js';

const Selo = ({ valor }) => (valor
  ? html`<span class="inc inc-${valor}">${INCIDENCIA_LABEL[valor]}</span>`
  : html`<span class="texto-suave pequeno">sem incidência</span>`);

const Total = ({ n, rotulo, cls = '' }) => html`<div><span class="numero-medio ${n ? cls : ''}">${n}</span><span class="texto-suave">${rotulo}</span></div>`;

function porDisciplina(mudancas) {
  const grupos = new Map();
  for (const m of mudancas) {
    if (!grupos.has(m.disciplina)) grupos.set(m.disciplina, []);
    grupos.get(m.disciplina).push(m);
  }
  return [...grupos];
}

function motivoSemMudanca({ iguais, naoEncontrados }, { linhas, erros }) {
  if (iguais) return 'Nada para mudar: a incidência da planilha já é a que está no edital.';
  if (naoEncontrados.length) return 'Nada para mudar: nenhum assunto da planilha foi encontrado neste edital.';
  if (erros.length && !linhas.length) return 'Nada para mudar: nenhuma linha pôde ser usada.';
  return 'Nada para mudar: a coluna incidencia está vazia. Escreva Alta, Média ou Baixa e envie de novo.';
}

export function IncidenciaModal({ concursoId, onClose }) {
  const [arquivo, setArquivo] = useState(null);
  const [leitura, setLeitura] = useState(null);
  const [erroLeitura, setErroLeitura] = useState('');
  const r = useMemo(() => leitura && compararIncidencias(concursoId, leitura), [leitura, concursoId]);
  const n = r?.mudancas.length ?? 0;

  async function abrir(file) {
    if (!file) return;
    setErroLeitura('');
    try {
      setLeitura(await lerIncidencias(file));
      setArquivo(file);
    } catch (e) {
      console.error(e);
      setErroLeitura('Não foi possível ler o arquivo. Use a planilha baixada aqui (.xlsx) ou um .csv com as mesmas colunas.');
    }
  }

  function confirmar() {
    if (!n) return;
    toast(`Incidência atualizada em ${plural(aplicarIncidencias(r.mudancas), 'assunto', 'assuntos')}.`);
    onClose();
  }

  // As chaves evitam que "Escolher outro arquivo" vire o botão "Cancelar" no meio do clique e feche a janela.
  const rodape = r
    ? html`<button class="btn" key="outro" onClick=${() => setLeitura(null)}>Escolher outro arquivo</button>
        <button class="btn btn-primario" disabled=${!n} onClick=${confirmar}>
          <${Icon} name="check" /> ${n ? `Atualizar ${plural(n, 'assunto', 'assuntos')}` : 'Nada para mudar'}
        </button>`
    : html`<button class="btn" key="cancelar" data-fechar>Cancelar</button>`;

  return html`<${Modal} title="Atualizar incidência" onClose=${onClose} wide perguntar=${n > 0} footer=${rodape}>
    ${!r && html`<div>
      <p class="texto-suave">Incidência é o quanto um assunto costuma cair na prova. Ela é opcional, e você pode preencher aos poucos.</p>
      <ol class="passos">
        <li>Baixe a planilha: ela já vem com os seus assuntos.</li>
        <li>Na coluna <b>incidencia</b>, escreva <b>Alta</b>, <b>Média</b> ou <b>Baixa</b>.</li>
        <li>Envie a planilha de volta. Você confere tudo antes de salvar.</li>
      </ol>
      <div class="linha-acoes incidencia-baixar">
        <button class="btn" onClick=${() => baixarPlanilhaIncidencia(getConcurso(concursoId))}><${Icon} name="download" /> Baixar planilha com meus assuntos</button>
      </div>
      <${Dropzone} onArquivo=${abrir}>.xlsx baixado aqui, ou .csv com as mesmas colunas<//>
      ${erroLeitura && html`<p class="erro-msg">${erroLeitura}</p>`}
      <p class="texto-suave pequeno incidencia-nota">Só a incidência muda. Seu progresso, suas horas e o resto do edital ficam como estão, e célula vazia não apaga nada.</p>
    </div>`}

    ${r && html`<div class="previa">
      <div class="previa-resumo">
        <${Total} n=${n} rotulo="vão mudar" cls="txt-ok" />
        <${Total} n=${r.iguais} rotulo="já iguais" />
        <${Total} n=${r.naoEncontrados.length} rotulo="não encontrados" cls="txt-aviso" />
        <${Total} n=${leitura.erros.length} rotulo="erros" cls="txt-perigo" />
        <div class="texto-suave pequeno previa-arquivo"><${Icon} name="file" size=${14} /> ${arquivo?.name}</div>
      </div>
      <p class="texto-suave pequeno incidencia-nota">Só a incidência muda.${leitura.vazias > 0 ? ` ${plural(leitura.vazias, 'linha vazia foi ignorada', 'linhas vazias foram ignoradas')}: célula vazia não apaga nada.` : ''}</p>

      ${n === 0 && html`<div class="alerta alerta-aviso">${motivoSemMudanca(r, leitura)}</div>`}

      ${leitura.erros.length > 0 && html`<div class="alerta alerta-perigo">
        <b>Linhas com erro, que serão ignoradas:</b>
        <ul>${leitura.erros.map((e) => html`<li><b>Linha ${e.linha}:</b> ${e.msg}</li>`)}</ul>
      </div>`}
      ${r.naoEncontrados.length > 0 && html`<div class="alerta alerta-aviso">
        <b>Não encontrei estes assuntos no edital (confira se o nome está igual):</b>
        <ul>${r.naoEncontrados.map((x) => html`<li><b>Linha ${x.linha}:</b> ${[x.disciplina, x.assunto, x.subassunto].filter(Boolean).join(' › ')}</li>`)}</ul>
      </div>`}
      ${r.avisos.length > 0 && html`<div class="alerta alerta-aviso"><ul>${r.avisos.map((a) => html`<li>${a}</li>`)}</ul></div>`}

      ${n > 0 && html`<div class="previa-bloco">
        <h3 class="subtitulo">O que vai mudar</h3>
        ${porDisciplina(r.mudancas).map(([nome, itens]) => html`<details class="previa-disc" key=${nome} open=${n <= 40}>
          <summary><span>${nome}</span><span class="texto-suave pequeno">${plural(itens.length, 'assunto', 'assuntos')}</span></summary>
          <table class="tabela tabela-compacta tabela-cartao">
            <thead><tr><th>Assunto</th><th>Incidência</th></tr></thead>
            <tbody>${itens.map((m) => html`<tr key=${m.assuntoId}>
              <td class="celula-titulo">${m.nome}${m.subassunto && html`<br /><small class="texto-suave">${m.subassunto}</small>`}</td>
              <td data-rotulo="Incidência"><span class="incidencia-troca"><${Selo} valor=${m.de} /> <span aria-label="muda para">→</span> <${Selo} valor=${m.para} /></span></td>
            </tr>`)}</tbody>
          </table>
        </details>`)}
      </div>`}
    </div>`}
  <//>`;
}
