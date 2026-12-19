import { html, render, useEffect, useState, useRef } from '../vendor/preact-htm.js';
import { store, subscribe, restoreSession, logout, setPrefs, applyTheme, exportBackup, importBackup, ui, setUi } from './store.js';
import { getConcurso } from './selectors.js';
import { Icon, Logo, Menu, Toaster, toast, parseRoute, navigate } from './ui.js';
import { downloadBlob, todayISO } from './utils.js';
import { AuthPage } from './pages/auth.js';
import { ConcursosPage } from './pages/concursos.js';
import { Dashboard } from './pages/dashboard.js';
import { EditalPage } from './pages/edital.js';
import { CicloPage } from './pages/ciclo.js';
import { QuestoesPage } from './pages/questoes.js';
import { EstatisticasPage } from './pages/estatisticas.js';
import { MetaPage } from './pages/meta.js';
import { IniciarModal, SessaoOverlay, useRelogioSessao } from './session.js';

const ABAS = [
  ['inicio', 'Início'],
  ['edital', 'Edital'],
  ['ciclo', 'Ciclo'],
  ['questoes', 'Questões'],
  ['estatisticas', 'Estatísticas'],
];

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
    if (!confirm('Restaurar o backup substitui TODOS os dados desta conta neste dispositivo. Continuar?')) return;
    try {
      importBackup(await file.text());
      toast('Backup restaurado.');
      navigate('/concursos');
    } catch (err) {
      toast(err.message || 'Backup inválido.', 'erro');
    }
  }
  return html`<${Menu} trigger=${html`<button class="avatar" aria-label="Menu da conta">${store.user.nome.slice(0, 1).toUpperCase()}</button>`}>
    <div class="menu-cabecalho"><b>${store.user.nome}</b><small>${store.user.convidado ? 'Sem conta · dados só neste navegador' : store.user.email}</small></div>
    <button onClick=${() => navigate('/concursos')}><${Icon} name="trophy" /> Meus concursos</button>
    <button onClick=${() => setPrefs({ tema: claro ? 'escuro' : 'claro' })}><${Icon} name=${claro ? 'moon' : 'sun'} /> Tema ${claro ? 'escuro' : 'claro'}</button>
    <button onClick=${baixarBackup}><${Icon} name="download" /> Exportar backup</button>
    <button onClick=${() => inputBackup.current.click()}><${Icon} name="upload" /> Restaurar backup</button>
    <button class="perigo" onClick=${() => {
      if (store.data.sessaoAtiva && !confirm('Há uma sessão de estudo em andamento. Ela continuará salva para quando você voltar. Sair?')) return;
      logout();
      navigate('/');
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
      ${concurso && html`<button class="btn btn-primario btn-iniciar" onClick=${() => {
        if (store.data.sessaoAtiva) setUi({ sessaoMinimizada: false });
        else setUi({ iniciar: {} });
      }}><${Icon} name="play" /> <span>${store.data.sessaoAtiva ? 'Ver sessão' : 'Iniciar estudo'}</span></button>`}
      ${concurso && html`<button class="btn-icone ${aba === 'meta' ? 'ativo' : ''}" title="Meta e dados do concurso" onClick=${() => navigate(`/c/${concurso.id}/meta`)}><${Icon} name="target" /></button>`}
      <${MenuUsuario} />
    </div>
    ${concurso && html`<nav class="abas" aria-label="Seções">
      ${ABAS.map(([id, label]) => html`<a href=${`#/c/${concurso.id}/${id}`} class=${aba === id ? 'ativo' : ''} aria-current=${aba === id ? 'page' : undefined}>${label}</a>`)}
    </nav>`}
  </header>`;
}

function App() {
  const [, setN] = useState(0);
  useEffect(() => {
    const rerender = () => setN((n) => n + 1);
    const off = subscribe(rerender);
    window.addEventListener('hashchange', rerender);
    return () => {
      off();
      window.removeEventListener('hashchange', rerender);
    };
  }, []);
  useRelogioSessao();

  const rota = parseRoute();
  useEffect(() => window.scrollTo(0, 0), [rota.join('/')]);

  if (!store.user) return html`<${AuthPage} /><${Toaster} />`;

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

  return html`<div class="app ${sessaoAberta ? 'com-sessao' : ''}">
    <${Cabecalho} concurso=${concurso} aba=${aba} />
    ${concurso ? html`<${Pagina} key=${concurso.id + aba} concurso=${concurso} />` : html`<${ConcursosPage} />`}
    ${ui.iniciar && concurso && !sessao && html`<${IniciarModal} concursoId=${concurso.id} preset=${ui.iniciar} onClose=${() => setUi({ iniciar: null })} />`}
    ${sessao && html`<${SessaoOverlay} />`}
    <${Toaster} />
  </div>`;
}

applyTheme();
restoreSession();
const raiz = document.getElementById('app');
raiz.textContent = ''; // remove o "Carregando…" do index.html (o Preact não o apaga quando o 1º render é vazio)
render(html`<${App} />`, raiz);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
