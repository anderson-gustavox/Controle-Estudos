// Situação do edital (concurso.situacao): 'pre' = estuda pelo edital passado, 'pos' = o edital já saiu, '' = não informado.

import { html } from '../vendor/preact-htm.js';
import { Badge } from './ui.js';

const OPCOES = [
  ['pre', 'Ainda não (pré-edital)', 'Use o edital passado para começar. Quando sair o novo, você envia a planilha dele e o app atualiza sem perder seu progresso.'],
  ['pos', 'Já saiu (pós-edital)', 'Você vai estudar pelo edital deste concurso.'],
];
export const ERRO_SITUACAO = 'Diga se o edital já saiu.';

/** Pergunta "O edital já saiu?". */
export function PerguntaSituacao({ valor, onChange, erro = '', obrigatoria = true, cls = '' }) {
  return html`<fieldset class="pergunta-situacao ${cls}" data-tour="situacao" aria-describedby=${erro ? 'erro-situacao' : undefined}>
    <legend class="campo-label">O edital já saiu?${obrigatoria ? ' *' : ''}</legend>
    <div class="opcoes-modo">
      ${OPCOES.map(([v, titulo, texto]) => html`<label class="radio" key=${v}>
        <input type="radio" name="situacao" value=${v} checked=${valor === v} onChange=${() => onChange(v)} />
        <span><b>${titulo}</b><br /><small class="texto-suave">${texto}</small></span>
      </label>`)}
    </div>
    ${erro && html`<p class="erro-msg" id="erro-situacao" role="alert">${erro}</p>`}
  </fieldset>`;
}

export function SeloSituacao({ situacao }) {
  if (situacao === 'pre') return html`<${Badge} tipo="aviso">Pré-edital<//>`;
  return situacao === 'pos' ? html`<${Badge}>Pós-edital<//>` : null;
}

/** Nome da ação de subir outro edital, conforme a situação. */
export const textoAtualizar = (situacao) =>
  ({ pre: 'Saiu o edital? Atualizar', pos: 'Atualizar edital (retificação)' })[situacao] || 'Atualizar para o edital novo';
