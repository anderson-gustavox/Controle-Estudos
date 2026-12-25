// Janela "Atualizar edital": sobe a planilha do edital novo, mostra o que muda e aplica sem perder o progresso (posEdital.js).

import { html, useState, useMemo } from '../vendor/preact-htm.js';
import { store, setUi } from './store.js';
import { lerArquivo, baixarModelo, CAMPOS_CONCURSO } from './importer.js';
import { compararEdital, aplicarPosEdital } from './posEdital.js';
import { getConcurso, getDisciplina, labelAssunto, cicloAtual } from './selectors.js';
import { PromptIAModal } from './importModal.js';
import { ListaMarcar, avisarHerdados } from './vinculosModal.js';
import { SeloSituacao, textoAtualizar } from './situacaoEdital.js';
import { baixarBackup } from './backup.js';
import { Modal, Icon, Badge, Dropzone, navigate } from './ui.js';
import { fmtDate, fmtHM, plural } from './utils.js';

const NOME_CAMPO = { ...Object.fromEntries(CAMPOS_CONCURSO.map(([k, rotulo]) => [k, rotulo])), dataProva: 'Data da prova', orgao: 'Órgão', banca: 'Banca', cargo: 'Cargo' };
const NOME_CAMPO_DISC = { tipo: 'tipo', bloco: 'bloco', qtdQuestoes: 'questões', peso: 'peso', notaMinima: 'nota mínima', notaCorteAnterior: 'nota de corte' };
const LISTA_LONGA = 30;

const mostrar = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? fmtDate(v) : v || '—');
const idDe = (x) => x.assunto.id;
const Estudado = () => html`<${Badge} tipo="aviso">você já estudou<//>`;
const Total = ({ n, rotulo, cls = '' }) => html`<div><span class="numero-medio ${n ? cls : ''}">${n}</span><span class="texto-suave">${rotulo}</span></div>`;

function Secao({ nome, titulo, n, aberta, children }) {
  return n > 0 && html`<details class="previa-bloco" data-secao=${nome} open=${aberta ?? n <= LISTA_LONGA}>
    <summary>${titulo} <span class="texto-suave">(${n})</span></summary>
    ${children}
  </details>`;
}

// A escolha de remover vale para o assunto como ele estava: se passar a ter estudo depois, a caixa volta ao padrão (fica).
const chaveSai = (x) => `${idDe(x)}${x.estudado ? '+' : ''}`;
const alternar = (setMudou, chave = idDe) => (itens, v) => setMudou((m) => ({ ...m, ...Object.fromEntries(itens.map((x) => [chave(x), v])) }));

export function PosEditalModal({ concursoId, onClose }) {
  const [arquivo, setArquivo] = useState(null);
  const [previa, setPrevia] = useState(null);
  const [erroLeitura, setErroLeitura] = useState('');
  const [erro, setErro] = useState('');
  const [prompt, setPrompt] = useState(false);
  const [feito, setFeito] = useState(null); // resumo, quando sobra a pergunta sobre o ciclo
  // Só o que a pessoa mudou em relação ao que veio marcado
  const [separadas, setSeparadas] = useState([]);
  const [mesmoMudou, setMesmoMudou] = useState({});
  const [saiMudou, setSaiMudou] = useState({});
  const [manterMudou, setManterMudou] = useState({});

  const concurso = getConcurso(concursoId);
  const pos = concurso?.situacao === 'pos';
  const bloqueado = !!previa && (previa.erros.length > 0 || !previa.assuntos.length);
  // Outra aba ou outro aparelho pode mudar os dados com a prévia aberta. O relógio não conta: ele redesenha a cada segundo.
  const { sessaoAtiva, ...dados } = store.data;
  const chaveDados = previa && !feito && JSON.stringify(dados);
  const r = useMemo(() => (previa && !feito && !bloqueado && concurso ? compararEdital(store.data, concursoId, previa, separadas) : null), [previa, separadas, chaveDados]);

  const ehMesmo = (x) => mesmoMudou[idDe(x)] ?? x.sugerido;
  const sai = (x) => saiMudou[chaveSai(x)] ?? !x.estudado;
  const recusados = r ? r.renomeados.filter((x) => !ehMesmo(x)) : [];
  const fora = r ? [...r.removidos, ...recusados] : [];
  const saem = fora.filter(sai);
  const novos = r ? [...r.novos, ...recusados.map((x) => x.novo)] : [];
  // A disciplina que não está no edital novo sai quando fica sem assuntos, a não ser que a pessoa a mantenha.
  const discsFora = r ? r.disciplinasFora.map((x) => {
    const ficam = fora.filter((f) => f.disciplina.id === x.disciplina.id && !sai(f)).length;
    return { ...x, ficam, manter: ficam > 0 || (manterMudou[x.disciplina.id] ?? (x.segundos > 0 || x.questoes > 0)) };
  }) : [];
  const estudando = store.data.sessaoAtiva?.concursoId === concursoId;

  async function abrir(file) {
    if (!file) return;
    setErroLeitura('');
    setErro('');
    try {
      const lida = await lerArquivo(file);
      setArquivo(file);
      setSeparadas([]);
      setMesmoMudou({});
      setSaiMudou({});
      setManterMudou({});
      setPrevia(lida);
    } catch (e) {
      console.error(e);
      setErroLeitura('Não foi possível ler o arquivo. Use .xlsx no modelo do app ou .csv com as colunas da aba Assuntos.');
    }
  }

  function confirmar() {
    if (!r || estudando) return;
    let res;
    try {
      res = aplicarPosEdital(concursoId, previa, {
        separadas,
        mesmos: r.renomeados.filter(ehMesmo).map(idDe),
        remover: saem.map(idDe),
        removerEstudados: saem.filter((x) => x.estudado).map(idDe),
        manterDisciplinas: discsFora.filter((x) => x.manter).map((x) => x.disciplina.id),
      });
    } catch (e) {
      console.error(e);
      return setErro(e.message || 'Não foi possível atualizar o edital.');
    }
    const resumo = [
      `${plural(res.mantidos, 'assunto continua', 'assuntos continuam')}`,
      res.novos && plural(res.novos, 'novo', 'novos'),
      res.removidos && plural(res.removidos, 'removido', 'removidos'),
      res.ficaram && `${res.ficaram} fora do edital`,
    ].filter(Boolean).join(', ');
    avisarHerdados(res, `Edital atualizado: ${resumo}.`);
    if (res.cicloDesatualizado) setFeito(resumo);
    else onClose();
  }

  function reverCiclo() {
    onClose();
    setUi({ reverCiclo: concursoId });
    navigate(`/c/${concursoId}/ciclo`);
  }

  // As chaves evitam que um botão vire outro no meio do clique (ver importModal.js).
  const rodape = feito
    ? html`<button class="btn" key="depois" data-fechar>Agora não</button>
        <button class="btn btn-primario" key="ciclo" onClick=${reverCiclo}><${Icon} name="refresh" /> Rever o ciclo</button>`
    : previa
      ? html`<button class="btn" key="outro" onClick=${() => { setPrevia(null); setErro(''); }}>Escolher outro arquivo</button>
          ${!bloqueado && html`<button class="btn btn-primario" key="aplicar" disabled=${estudando} onClick=${confirmar}><${Icon} name="check" /> Atualizar edital</button>`}`
      : html`<button class="btn" key="cancelar" data-fechar>Cancelar</button>`;

  return html`<${Modal} title=${pos ? 'Atualizar edital (retificação)' : 'Atualizar para o edital novo'} onClose=${onClose} wide
    perguntar=${!!r && !feito} footer=${rodape}>
    ${feito && html`<div class="previa">
      <h3 class="subtitulo">Edital atualizado</h3>
      <p>${feito}. Seu progresso, suas horas e suas questões continuam aqui.</p>
      <div class="alerta alerta-aviso"><b>Seu ciclo foi montado com o edital anterior.</b> As matérias ou os pesos mudaram. Você pode rever os pesos agora ou depois, na aba Ciclo.${cicloAtual(concursoId) ? ' Ao gerar de novo, os blocos deste ciclo recomeçam; as horas estudadas ficam no histórico.' : ' As horas estudadas ficam no histórico.'}</div>
    </div>`}

    ${!previa && html`<div>
      <p class="texto-suave">${pos
        ? 'Saiu uma retificação? Envie a planilha com o edital inteiro já corrigido.'
        : 'O edital saiu? Envie a planilha com o edital novo inteiro.'} O app compara com o que você tem hoje e mostra o que muda antes de salvar. O que continua mantém seu progresso, suas horas e suas questões.</p>
      <${Dropzone} onArquivo=${abrir}>.xlsx no modelo do app, ou .csv só com os assuntos<//>
      ${erroLeitura && html`<p class="erro-msg">${erroLeitura}</p>`}
      <div class="linha-acoes">
        <button class="btn btn-link" onClick=${() => baixarModelo(false)}><${Icon} name="download" /> Baixar modelo vazio</button>
        <button class="btn btn-link" onClick=${() => setPrompt(true)}><${Icon} name="sparkles" /> Preencher com IA</button>
      </div>
    </div>`}

    ${bloqueado && html`<div class="previa">
      <div class="alerta alerta-perigo">
        <b>${previa.erros.length ? 'Corrija estas linhas na planilha e envie de novo:' : 'Esta planilha não tem nenhum assunto.'}</b>
        ${previa.erros.length > 0 && html`<ul>${previa.erros.map((e) => html`<li><b>${e.aba}${e.linha ? `, linha ${e.linha}` : ''}:</b> ${e.msg}</li>`)}</ul>`}
      </div>
      <p class="texto-suave pequeno">${previa.erros.length ? 'Uma linha com erro pareceria um assunto que saiu do edital, por isso não dá para continuar assim.' : 'Compare com o modelo do app.'} Nada foi alterado.</p>
    </div>`}

    ${r && !feito && html`<div class="previa pos-edital">
      <div class="previa-resumo">
        <${Total} n=${r.mantidos.length + r.renomeados.length - recusados.length} rotulo="continuam" cls="txt-ok" />
        <${Total} n=${novos.length} rotulo="novos" />
        <${Total} n=${saem.length} rotulo="saem" cls="txt-perigo" />
        <${Total} n=${fora.length - saem.length} rotulo="ficam à parte" cls="txt-aviso" />
        <div class="texto-suave pequeno previa-arquivo"><${Icon} name="file" size=${14} /> ${arquivo?.name}</div>
      </div>

      ${estudando && html`<div class="alerta alerta-perigo">Há um estudo em andamento neste concurso. Finalize antes de atualizar o edital.</div>`}
      ${erro && html`<p class="erro-msg" role="alert">${erro}</p>`}
      ${[...r.avisos, ...previa.avisos].length > 0 && html`<div class="alerta alerta-aviso"><ul>${[...r.avisos, ...previa.avisos].map((a) => html`<li>${a}</li>`)}</ul></div>`}

      <div class="faixa-backup">
        <span class="pequeno">Quer poder voltar atrás? Guarde uma cópia dos seus dados antes.</span>
        <button class="btn" onClick=${baixarBackup}><${Icon} name="download" /> Baixar backup</button>
      </div>

      <${Secao} nome="renomeados" titulo="Mudou de nome: é o mesmo assunto?" n=${r.renomeados.length} aberta=${true}>
        <p class="texto-suave pequeno">Marcado: seu progresso passa para o nome novo. Desmarcado: o do edital novo entra zerado, e o antigo vai para “Saíram do edital”.</p>
        <${ListaMarcar} itens=${r.renomeados} chave=${idDe} marcado=${ehMesmo} marcar=${alternar(setMesmoMudou)} linha=${(x) => html`
          <span class="assunto-nome">${labelAssunto(x.assunto)}</span>
          <span class="texto-suave pequeno">→ ${labelAssunto(x.novo)}${x.novo.disciplina !== x.disciplina.nome ? ` · ${x.novo.disciplina}` : ''}</span>
          ${x.estudado && html`<span><${Estudado} /></span>`}`} />
      <//>

      <${Secao} nome="fora" titulo="Saíram do edital" n=${fora.length} aberta=${fora.length <= LISTA_LONGA || fora.some((x) => x.estudado)}>
        <p class="texto-suave pequeno">Marcados serão removidos. Desmarcados ficam no seu edital com o selo “Fora do edital novo”.</p>
        <${ListaMarcar} itens=${fora} chave=${idDe} marcado=${sai} marcar=${alternar(setSaiMudou, chaveSai)} linha=${(x) => html`
          <span class="assunto-nome">${labelAssunto(x.assunto)}</span>
          ${x.estudado && html`<span><${Estudado} /></span>`}`} />
      <//>

      <${Secao} nome="disciplinas-fora" titulo="Disciplinas que não estão no edital novo" n=${discsFora.length} aberta=${true}>
        <p class="texto-suave pequeno">Disciplina que fica sem nenhum assunto é removida. As horas e questões dela continuam nos totais, mas sem o nome da matéria.</p>
        <ul class="lista-mudancas">${discsFora.map((x) => {
          const nome = x.disciplina.nome;
          const estudo = [x.segundos > 0 && fmtHM(x.segundos), x.questoes > 0 && plural(x.questoes, 'questão', 'questões')].filter(Boolean).join(' e ');
          return html`<li key=${x.disciplina.id}>
            ${x.ficam
              ? html`<b>${nome}</b><span class="texto-suave pequeno">Fica, com ${plural(x.ficam, 'assunto', 'assuntos')} à parte${estudo ? ` (${estudo})` : ''}.</span>`
              : html`<label class="check vinculo">
                  <input type="checkbox" checked=${x.manter} onChange=${(e) => setManterMudou({ ...manterMudou, [x.disciplina.id]: e.target.checked })} />
                  <span><b>Manter ${nome}</b><span class="texto-suave pequeno">${x.manter ? 'Fica sem assuntos' : 'Será removida'}${estudo ? ` · tem ${estudo}` : ''}.</span></span>
                </label>`}
          </li>`;
        })}</ul>
      <//>

      <${Mudancas} r=${r} separadas=${separadas} setSeparadas=${setSeparadas} />

      <${Secao} nome="novos" titulo="Assuntos novos" n=${novos.length}>
        ${[...new Set(novos.map((n) => n.disciplina))].map((d) => html`<div key=${d} class="previa-disc">
          <h4>${d}</h4>
          <ul class="lista-novos">${novos.filter((n) => n.disciplina === d).map((n) => html`<li>${labelAssunto(n)}</li>`)}</ul>
        </div>`)}
      <//>
    </div>`}
    ${prompt && html`<${PromptIAModal} onClose=${() => setPrompt(false)} />`}
  <//>`;
}

/** Matérias e dados do concurso que mudam. */
function Mudancas({ r, separadas, setSeparadas }) {
  const discs = r.disciplinas.filter((d) => !d.antiga || d.renomeada || d.mudancas.length);
  const comDados = r.mantidos.filter((m) => m.mudancas.length).length;
  return html`
    <${Secao} nome="disciplinas" titulo="Matérias que mudam" n=${discs.length + separadas.length}>
      <ul class="lista-mudancas">
        ${discs.map((d) => html`<li key=${d.nome}>
          <span>${d.renomeada ? html`<span class="texto-suave">${d.antiga.nome} →</span> ` : ''}<b>${d.nome}</b> ${!d.antiga && html`<${Badge}>nova<//>`}</span>
          ${d.mudancas.length > 0 && html`<span class="texto-suave pequeno">${d.mudancas.map((m) => `${NOME_CAMPO_DISC[m.campo]}: ${mostrar(m.de)} → ${m.para}`).join(' · ')}</span>`}
          ${d.renomeada && html`<button class="btn btn-link pequeno" aria-label=${`${d.antiga.nome} e ${d.nome} não são a mesma matéria`}
            onClick=${() => setSeparadas([...separadas, d.antiga.id])}>Não é a mesma</button>`}
        </li>`)}
        ${separadas.map((id) => html`<li key=${id}>
          <span><b>${getDisciplina(id)?.nome}</b> <span class="texto-suave">conta como outra matéria</span></span>
          <button class="btn btn-link pequeno" onClick=${() => setSeparadas(separadas.filter((x) => x !== id))}>Desfazer</button>
        </li>`)}
      </ul>
    <//>
    <${Secao} nome="concurso" titulo="Dados do concurso que mudam" n=${r.concurso.length}>
      <table class="tabela tabela-compacta tabela-cartao">
        <thead><tr><th>Dado</th><th>Hoje</th><th>Edital novo</th></tr></thead>
        <tbody>${r.concurso.map((m) => html`<tr key=${m.campo}><td class="celula-titulo">${NOME_CAMPO[m.campo] || m.campo}</td><td data-rotulo="Hoje">${mostrar(m.de)}</td><td data-rotulo="Edital novo">${mostrar(m.para)}</td></tr>`)}</tbody>
      </table>
    <//>
    ${comDados > 0 && html`<p class="texto-suave pequeno">${plural(comDados, 'assunto que continua recebe', 'assuntos que continuam recebem')} a legislação ou a incidência que faltava. A incidência que você já preencheu não muda.</p>`}`;
}

/** Selo da situação e, no pré-edital, o atalho para atualizar. Vai no topo do Início e do Edital. */
export function SituacaoConcurso({ concurso, temEdital }) {
  const [aberta, setAberta] = useState(false);
  if (!concurso.situacao && !aberta) return null;
  return html`<div class="situacao-concurso">
    <${SeloSituacao} situacao=${concurso.situacao} />
    ${concurso.situacao === 'pre' && temEdital && html`<button class="btn btn-link pequeno" data-tour="pos-edital" onClick=${() => setAberta(true)}>${textoAtualizar('pre')} <${Icon} name="arrowRight" size=${14} /></button>`}
    ${aberta && html`<${PosEditalModal} concursoId=${concurso.id} onClose=${() => setAberta(false)} />`}
  </div>`;
}
