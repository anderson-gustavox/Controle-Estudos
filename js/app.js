import { html, render, useEffect, useState, useRef } from '../vendor/preact-htm.js';
import { store, subscribe, restoreSession, logout, setPrefs, applyTheme, exportBackup, importBackup, ui, setUi, ganchos, dadosParaMigrar, concluirMigracao } from './store.js';
import { nuvem, sincronizar } from './nuvem.js';
import { getConcurso } from './selectors.js';
import { Icon, Logo, Menu, Toaster, toast, parseRoute, navigate } from './ui.js';
import { iniciarDicas } from './dicas.js';
import { ConviteInstalar, ItemInstalar } from './instalar.js';
import { ItemTour, ligarTour } from './tour.js';
import { sairDosOutros } from './auth-nuvem.js';
import { downloadBlob, todayISO } from './utils.js';
import { AuthPage, TrocarSenhaModal } from './pages/auth.js';
import { ConcursosPage } from './pages/concursos.js';
import { Dashboard } from './pages/dashboard.js';
import { EditalPage } from './pages/edital.js';
import { CicloPage } from './pages/ciclo.js';
import { QuestoesPage } from './pages/questoes.js';
import { EstatisticasPage } from './pages/estatisticas.js';
import { MetaPage } from './pages/meta.js';
import { IniciarModal, SessaoOverlay, useRelogioSessao } from './session.js';

const ABAS = [
  ['inicio', 'Início', 'home'],
  ['edital', 'Edital', 'list', 'As matérias e os assuntos que caem na prova, e o que você já concluiu.'],
  ['ciclo', 'Ciclo', 'refresh', 'A ordem de estudo das suas matérias e quanto tempo dar a cada uma.'],
  ['questoes', 'Questões', 'checkbox'],
  ['estatisticas', 'Estatísticas', 'chart'],
];

const SITUACAO_NUVEM = {
  sincronizando: 'Sincronizando…', ok: 'Tudo salvo na nuvem', pendente: 'Enviando alterações…',
  offline: 'Sem internet · salvo neste aparelho', erro: 'Não sincronizou · salvo neste aparelho',
};

ganchos.aviso = (msg) => toast(msg, 'erro');

/** Depois da 1ª sincronização, oferece levar para a conta o que foi feito antes neste navegador, sem conta. */
ganchos.sincronizou = () => {
  // Com o app em segundo plano o navegador responde "não" sozinho: espera a próxima, com ele na tela.
  if (document.hidden) return;
  const dados = dadosParaMigrar();
  if (!dados) return;
  const nomes = dados.concursos.map((c) => c.nome).join(', ');
  const levar = confirm(`Encontramos dados salvos só neste navegador (${nomes}). Quer juntar esses dados à conta ${store.user.email}? Se eles não são seus, escolha Cancelar.`);
  concluirMigracao(levar ? dados : null);
  if (levar) toast('Dados levados para a sua conta.');
};

function MenuUsuario() {
  const inputBackup = useRef();
  const claro = store.prefs.tema === 'claro';
  function baixarBackup() {
    downloadBlob(new Blob([exportBackup()], { type: 'application/json' }), `zera-edital-backup-${todayISO()}.json`);
    toast('Backup exportado.');
  }
  async function restaurar(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!confirm('Restaurar o backup substitui TODOS os dados desta conta' + (store.user.nuvem ? ', em todos os seus aparelhos' : ' neste dispositivo') + '. Continuar?')) return;
    try {
      importBackup(await file.text());
      toast('Backup restaurado.');
      navigate('/concursos');
    } catch (err) {
      toast(err.message || 'Backup inválido.', 'erro');
    }
  }
  async function desconectarOutros() {
    if (!confirm('Desconectar sua conta de todos os outros aparelhos? Este continua conectado. Se você acha que alguém descobriu sua senha, use "Trocar senha", que também desconecta os outros.')) return;
    try {
      await sairDosOutros();
      toast('Pronto. Os outros aparelhos vão pedir login em até 1 hora.');
    } catch (err) {
      toast(err.message, 'erro');
    }
  }
  return html`<${Menu} trigger=${html`<button class="avatar" aria-label="Menu da conta">${store.user.nome.slice(0, 1).toUpperCase()}</button>`}>
    <div class="menu-cabecalho"><b>${store.user.nome}</b><small>${store.user.convidado ? 'Sem conta · dados só neste navegador' : store.user.email}</small>
      ${store.user.nuvem && html`<small role="status">${SITUACAO_NUVEM[nuvem.situacao] || ''}</small>`}
      ${nuvem.erro && html`<small class="erro-msg">${nuvem.erro}</small>`}
    </div>
    ${store.user.nuvem && html`<button onClick=${() => sincronizar()}><${Icon} name="refresh" /> Sincronizar agora</button>`}
    ${store.user.nuvem && html`<button onClick=${() => setUi({ trocarSenha: true })}><${Icon} name="settings" /> Trocar senha</button>`}
    ${store.user.nuvem && html`<button onClick=${desconectarOutros}><${Icon} name="logout" /> Sair dos outros aparelhos</button>`}
    <button onClick=${() => navigate('/concursos')}><${Icon} name="trophy" /> Meus concursos</button>
    <button onClick=${() => setPrefs({ tema: claro ? 'escuro' : 'claro' })}><${Icon} name=${claro ? 'moon' : 'sun'} /> Tema ${claro ? 'escuro' : 'claro'}</button>
    <${ItemInstalar} />
    <${ItemTour} />
    <button onClick=${baixarBackup}><${Icon} name="download" /> Exportar backup</button>
    <button onClick=${() => inputBackup.current.click()}><${Icon} name="upload" /> Restaurar backup</button>
    <button class="perigo" onClick=${async () => {
      if (store.data.sessaoAtiva && !confirm('Há uma sessão de estudo em andamento. Ela continuará salva para quando você voltar. Sair?')) return;
      const enviado = await logout();
      navigate('/');
      if (!enviado) toast('Sem conexão: o que faltou enviar ficou guardado neste aparelho. Entre de novo para sincronizar.', 'erro');
    }}><${Icon} name="logout" /> ${store.user.convidado ? 'Voltar ao login' : 'Sair'}</button>
    <input ref=${inputBackup} type="file" accept=".json,application/json" hidden onChange=${restaurar} />
  <//>`;
}

function Cabecalho({ concurso, aba }) {
  const concursos = store.data.concursos;
  return html`<header class="topo">
    <div class="topo-linha">
      <a class="marca" href=${concurso ? `#/c/${concurso.id}/inicio` : '#/concursos'} aria-label="Zera Edital — início">
        <${Logo} /><span class="marca-nome">Zera<b>Edital</b></span>
      </a>
      ${concurso && html`<div class="seletor-concurso">
        <select value=${concurso.id} aria-label="Concurso" onChange=${(e) => {
          if (e.target.value === '__todos') navigate('/concursos');
          else navigate(`/c/${e.target.value}/${aba}`);
        }}>
          ${concursos.map((c) => html`<option value=${c.id}>${c.nome}</option>`)}
          <option value="__todos">Ver todos / novo…</option>
        </select>
        <${Icon} name="chevronDown" size=${14} />
      </div>`}
      <span class="espaco"></span>
      ${concurso && html`<button class="btn btn-primario btn-iniciar" aria-label=${store.data.sessaoAtiva ? 'Ver sessão' : 'Iniciar estudo'} onClick=${() => {
        if (store.data.sessaoAtiva) setUi({ sessaoMinimizada: false });
        else setUi({ iniciar: {} });
      }}><${Icon} name="play" /> <span>${store.data.sessaoAtiva ? 'Ver sessão' : 'Iniciar estudo'}</span></button>`}
      ${concurso && html`<button class="btn-icone ${aba === 'meta' ? 'ativo' : ''}" data-tour="meta" title="Meta e dados do concurso" aria-label="Meta e dados do concurso" onClick=${() => navigate(`/c/${concurso.id}/meta`)}><${Icon} name="target" /></button>`}
      <${MenuUsuario} />
    </div>
    ${concurso && html`<nav class="abas" aria-label="Seções">
      ${ABAS.map(([id, label, , dica]) => html`<a data-dica=${dica} href=${`#/c/${concurso.id}/${id}`} class=${aba === id ? 'ativo' : ''} aria-current=${aba === id ? 'page' : undefined}>${label}</a>`)}
    </nav>`}
  </header>`;
}

/** No celular, as abas ficam embaixo, ao alcance do polegar (o CSS mostra uma navegação ou a outra). */
function BarraInferior({ concurso, aba }) {
  return html`<nav class="barra-inferior" aria-label="Seções">
    ${ABAS.map(([id, label, icone]) => html`<a href=${`#/c/${concurso.id}/${id}`} class=${aba === id ? 'ativo' : ''} aria-current=${aba === id ? 'page' : undefined}>
      <${Icon} name=${icone} size=${22} /><span>${label}</span></a>`)}
  </nav>`;
}

function App() {
  const [, setN] = useState(0);
  useEffect(() => {
    const rerender = () => setN((n) => n + 1);
    const off = subscribe(rerender);
    window.addEventListener('hashchange', rerender);
    rerender(); // a rota pode ter mudado antes destes ouvintes existirem (a tela ficaria em branco)
    return () => {
      off();
      window.removeEventListener('hashchange', rerender);
    };
  }, []);
  useRelogioSessao();

  const rota = parseRoute();
  useEffect(() => window.scrollTo(0, 0), [rota.join('/')]);

  if (!store.user) return html`<${ConviteInstalar} /><${AuthPage} /><${Toaster} />`;

  // 1º acesso neste aparelho: espera os dados da nuvem em vez de mostrar uma conta vazia
  if (nuvem.primeiraCarga) return html`<div class="carregando">Buscando seus dados…</div>`;

  // Rota padrão: último concurso aberto ou lista
  let concurso = null;
  let aba = 'inicio';
  if (rota[0] === 'c' && rota[1]) {
    concurso = getConcurso(rota[1]);
    aba = rota[2] || 'inicio';
    if (!concurso) {
      setTimeout(() => navigate('/concursos'));
      return null;
    }
    if (store.prefs.ultimoConcurso !== concurso.id) setTimeout(() => setPrefs({ ultimoConcurso: concurso.id }));
  } else if (rota[0] !== 'concursos') {
    const ultimo = getConcurso(store.prefs.ultimoConcurso) || (store.data.concursos.length === 1 ? store.data.concursos[0] : null);
    setTimeout(() => navigate(ultimo ? `/c/${ultimo.id}/inicio` : '/concursos'));
    return null;
  }

  const sessao = store.data.sessaoAtiva;
  const sessaoAberta = sessao && !ui.sessaoMinimizada;
  const Pagina = {
    inicio: Dashboard, edital: EditalPage, ciclo: CicloPage, questoes: QuestoesPage, estatisticas: EstatisticasPage, meta: MetaPage,
  }[aba] || Dashboard;

  return html`<div class="app ${sessaoAberta ? 'com-sessao' : ''} ${concurso ? 'com-barra' : ''}">
    <${Cabecalho} concurso=${concurso} aba=${aba} />
    <${ConviteInstalar} />
    ${concurso ? html`<${Pagina} key=${concurso.id + aba} concurso=${concurso} />` : html`<${ConcursosPage} />`}
    ${concurso && html`<${BarraInferior} concurso=${concurso} aba=${aba} />`}
    ${ui.iniciar && concurso && !sessao && html`<${IniciarModal} concursoId=${concurso.id} preset=${ui.iniciar} onClose=${() => setUi({ iniciar: null })} />`}
    ${sessao && html`<${SessaoOverlay} key=${sessao.id} />`}
    ${ui.trocarSenha && html`<${TrocarSenhaModal} onClose=${() => setUi({ trocarSenha: false })} />`}
    <${Toaster} />
  </div>`;
}

applyTheme();
iniciarDicas();
restoreSession();
const raiz = document.getElementById('app');
raiz.textContent = ''; // remove o "Carregando…" do index.html (o Preact não o apaga quando o 1º render é vazio)
render(html`<${App} />`, raiz);
ligarTour();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
