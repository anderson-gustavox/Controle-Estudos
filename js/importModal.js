// Modal de importação de planilha com validação e pré-visualização.

import { html, useState } from '../vendor/preact-htm.js';
import { lerArquivo, semRepetidos, aplicarImportacao, baixarModelo, camposConcurso, CAMPOS_CONCURSO, PROMPT_IA } from './importer.js';
import { criarConcurso, excluirConcurso } from './actions.js';
import { disciplinasDe, getConcurso } from './selectors.js';
import { PerguntaSituacao, ERRO_SITUACAO } from './situacaoEdital.js';
import { avisarHerdados } from './vinculosModal.js';
import { Modal, Icon, toast, Badge, Dropzone } from './ui.js';
import { INCIDENCIA_LABEL, copyText, fmtDate, plural } from './utils.js';

export function PromptIAModal({ onClose }) {
  const [copiado, setCopiado] = useState(false);
  return html`<${Modal} title="Preencher o edital com IA" onClose=${onClose} wide
    footer=${html`<button class="btn" onClick=${() => baixarModelo(false)}><${Icon} name="download" /> Baixar modelo vazio</button>
      <button class="btn btn-primario" onClick=${async () => {
        if (await copyText(PROMPT_IA)) {
          setCopiado(true);
          toast('Prompt copiado!');
        }
      }}><${Icon} name=${copiado ? 'check' : 'copy'} cls=${copiado ? 'icone-feito' : ''} /> ${copiado ? 'Copiado' : 'Copiar prompt'}</button>`}>
    <ol class="passos">
      <li>Baixe o <b>modelo vazio</b> da planilha.</li>
      <li>Abra uma IA (ChatGPT, Claude, Gemini…) e envie o <b>PDF do edital</b> + o <b>modelo</b>.</li>
      <li>Cole o prompt abaixo e peça para devolver o <b>.xlsx preenchido</b>.</li>
      <li>Volte aqui e use <b>Importar planilha</b>. Você revisa tudo antes de salvar.</li>
    </ol>
    <pre class="prompt">${PROMPT_IA}</pre>
    <p class="texto-suave pequeno">Confira o resultado: IAs podem errar. A pré-visualização mostra erros por linha antes de confirmar.</p>
  <//>`;
}

export function ImportModal({ concursoId, onClose, onDone }) {
  const [previa, setPrevia] = useState(null);
  const [arquivo, setArquivo] = useState(null);
  const [erroLeitura, setErroLeitura] = useState('');
  const [lendo, setLendo] = useState(false);
  const [modo, setModo] = useState('adicionar');
  const [prompt, setPrompt] = useState(false);
  const [situacao, setSituacao] = useState('');
  const [erroSituacao, setErroSituacao] = useState('');
  const temEdital = concursoId && disciplinasDe(concursoId).length > 0;

  async function abrir(file) {
    if (!file) return;
    setErroLeitura('');
    setArquivo(file);
    setLendo(true);
    try {
      setPrevia(semRepetidos(await lerArquivo(file)));
    } catch (e) {
      console.error(e);
      setPrevia(null);
      setErroLeitura('Não foi possível ler o arquivo. Use .xlsx no modelo do app ou .csv com as colunas da aba Assuntos.');
    } finally {
      setLendo(false);
    }
  }

  function confirmar() {
    if (!previa.assuntos.length) return;
    if (!concursoId && !situacao) return setErroSituacao(ERRO_SITUACAO); // a janela rola até o erro
    let cid = concursoId;
    if (!cid) {
      const nome = previa.concurso.nome_concurso || arquivo.name.replace(/\.(xlsx|xls|csv)$/i, '');
      cid = criarConcurso({ nome, situacao }).id;
    }
    if (modo === 'substituir' && !confirm('Substituir o edital apaga as disciplinas/assuntos atuais e o ciclo em andamento deste concurso. Sessões e questões antigas ficam no histórico. Continuar?')) return;
    try {
      const r = aplicarImportacao(cid, previa, temEdital ? modo : 'adicionar');
      avisarHerdados(r, `Importado: ${plural(r.disciplinas, 'disciplina nova', 'disciplinas novas')}, ${plural(r.assuntos, 'assunto', 'assuntos')}.`);
      onDone?.(cid);
    } catch (e) {
      console.error(e);
      if (!concursoId) excluirConcurso(cid);
      toast('Erro ao importar a planilha.', 'erro');
    }
  }

  const porDisc = previa
    ? previa.disciplinas.map((d) => ({ ...d, assuntos: previa.assuntos.filter((a) => a.disciplina === d.nome) }))
    : [];
  const conc = previa ? camposConcurso(previa.concurso) : null;
  const nomeCampo = Object.fromEntries(CAMPOS_CONCURSO.map(([k, l]) => [k, l]));

  // As chaves evitam que "Escolher outro arquivo" vire o botão "Cancelar" no meio do clique e feche a janela.
  const rodape = previa
    ? html`<button class="btn" key="outro" onClick=${() => { setPrevia(null); setArquivo(null); }}>Escolher outro arquivo</button>
        <button class="btn btn-primario" data-tour="confirmar-importacao" disabled=${!previa.assuntos.length} onClick=${confirmar}>
          <${Icon} name="check" /> ${previa.erros.length ? 'Importar ignorando linhas com erro' : 'Confirmar importação'}
        </button>`
    : html`<button class="btn" key="cancelar" data-fechar>Cancelar</button>`;

  return html`<${Modal} title="Importar edital (planilha)" onClose=${onClose} wide perguntar=${!!previa} footer=${rodape}>
    ${!previa && html`<div>
      <${Dropzone} onArquivo=${abrir}>.xlsx com as abas Concurso, Disciplinas e Assuntos — ou .csv só com os assuntos<//>
      ${lendo && html`<p class="lendo texto-suave pequeno" role="status">Lendo a planilha…</p>`}
      ${erroLeitura && html`<p class="erro-msg">${erroLeitura}</p>`}
      <div class="linha-acoes" data-tour="modelos">
        <button class="btn btn-link" onClick=${() => baixarModelo(false)}><${Icon} name="download" /> Baixar modelo vazio</button>
        <button class="btn btn-link" onClick=${() => baixarModelo(true)}><${Icon} name="download" /> Baixar modelo de exemplo preenchido</button>
        <button class="btn btn-link" onClick=${() => setPrompt(true)}><${Icon} name="sparkles" /> Preencher com IA</button>
      </div>
    </div>`}

    ${previa && html`<div class="previa">
      <div class="previa-resumo">
        <div><span class="numero-medio">${previa.disciplinas.length}</span><span class="texto-suave">disciplinas</span></div>
        <div><span class="numero-medio">${previa.assuntos.length}</span><span class="texto-suave">assuntos</span></div>
        <div><span class="numero-medio ${previa.erros.length ? 'txt-perigo' : 'txt-ok'}">${previa.erros.length}</span><span class="texto-suave">erros</span></div>
        <div class="texto-suave pequeno previa-arquivo"><${Icon} name="file" size=${14} /> ${arquivo?.name}</div>
      </div>

      ${!concursoId && previa.assuntos.length > 0 && html`<${PerguntaSituacao} valor=${situacao} erro=${erroSituacao}
        onChange=${(v) => { setSituacao(v); setErroSituacao(''); }} />`}

      ${previa.erros.length > 0 && html`<div class="alerta alerta-perigo">
        <b>Corrija na planilha ou importe ignorando estas linhas:</b>
        <ul>${previa.erros.map((e) => html`<li><b>${e.aba}${e.linha ? `, linha ${e.linha}` : ''}:</b> ${e.msg}</li>`)}</ul>
      </div>`}
      ${previa.avisos.length > 0 && html`<div class="alerta alerta-aviso"><ul>${previa.avisos.map((a) => html`<li>${a}</li>`)}</ul></div>`}

      ${temEdital && html`<div class="opcoes-modo">
        <label class="radio"><input type="radio" checked=${modo === 'adicionar'} onChange=${() => setModo('adicionar')} />
          <span><b>Adicionar ao edital atual</b><br /><small class="texto-suave">Mescla disciplinas com o mesmo nome e ignora assuntos repetidos.</small></span></label>
        <label class="radio"><input type="radio" checked=${modo === 'substituir'} onChange=${() => setModo('substituir')} />
          <span><b>Substituir edital atual</b><br /><small class="texto-suave">Apaga disciplinas/assuntos atuais e o ciclo em andamento.</small></span></label>
      </div>`}

      ${Object.keys(previa.concurso).length > 0 && html`<details class="previa-bloco" open=${!concursoId}>
        <summary>Dados do concurso</summary>
        <dl class="lista-dados">
          ${Object.entries(previa.concurso).map(([k, v]) => html`<div><dt>${nomeCampo[k]}</dt><dd>${k.startsWith('data_') ? fmtDate(v) : v}</dd></div>`)}
        </dl>
        ${concursoId && conc?.nome && conc.nome !== getConcurso(concursoId)?.nome && html`<p class="texto-suave pequeno">Os dados preenchidos substituirão os atuais do concurso.</p>`}
      </details>`}

      <div class="previa-bloco">
        <h3 class="subtitulo">Edital verticalizado</h3>
        ${porDisc.map((d) => html`<details class="previa-disc">
          <summary>
            <span>${d.nome}</span>
            ${d.auto && html`<${Badge} tipo="aviso">criada automaticamente<//>`}
            <span class="texto-suave pequeno">${plural(d.assuntos.length, 'assunto', 'assuntos')}${d.qtdQuestoes ? ` · ${d.qtdQuestoes} questões` : ''}${d.peso ? ` · peso ${d.peso}` : ''}</span>
          </summary>
          <table class="tabela tabela-compacta tabela-cartao">
            <thead><tr><th>Assunto</th><th>Subassunto</th><th>Incidência</th><th>Legislação</th></tr></thead>
            <tbody>${d.assuntos.map((a) => html`<tr><td class="celula-titulo">${a.nome}</td><td data-rotulo="Subassunto">${a.subassunto}</td><td data-rotulo="Incidência">${a.incidencia ? html`<span class="inc inc-${a.incidencia}">${INCIDENCIA_LABEL[a.incidencia]}</span>` : '—'}</td><td data-rotulo="Legislação">${a.legislacao}</td></tr>`)}</tbody>
          </table>
        </details>`)}
      </div>
    </div>`}
    ${prompt && html`<${PromptIAModal} onClose=${() => setPrompt(false)} />`}
  <//>`;
}
