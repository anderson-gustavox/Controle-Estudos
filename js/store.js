// Estado global, persistência local (localStorage) e contas (locais ou na nuvem).
// Os dados de cada conta ficam neste navegador/dispositivo, em uma chave própria; nas contas da nuvem,
// js/nuvem.js sincroniza essa cópia com o Supabase.

import { uid } from './utils.js';
import { mesclarDados } from './merge.js';
import { nuvemConfigurada, entrarNuvem, criarContaNuvem, sairNuvem } from './auth-nuvem.js';

const LS_USERS = 'ze:users';
const LS_SESSION = 'ze:session';
const LS_PREFS = 'ze:prefs';
const LS_USER_NUVEM = 'ze:user-nuvem'; // última conta da nuvem usada aqui (permite abrir o app offline)
const dataKey = (userId) => `ze:data:${userId}`;

export const SCHEMA_VERSION = 1;

export const emptyData = () => ({
  version: SCHEMA_VERSION,
  concursos: [],
  disciplinas: [],
  assuntos: [],
  ciclos: [],
  sessoes: [],
  questoes: [],
  sessaoAtiva: null,
});

const readJSON = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

export const store = {
  user: null,
  data: emptyData(),
  prefs: { tema: 'escuro', ...readJSON(LS_PREFS, {}) },
};

const listeners = new Set();
export const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const emit = () => listeners.forEach((fn) => fn());
export const avisarMudanca = emit;

/** Preenchidos por js/nuvem.js (assim este arquivo não depende da sincronização, e os testes rodam sem ela). */
export const ganchos = { entrou: null, mudou: null, outraAba: null, saindo: null, desligar: null, sincronizou: null, aviso: null };

/** A última gravação neste aparelho falhou (armazenamento cheio): a cópia guardada está mais velha que a tela. */
export let gravacaoFalhou = false;

function save() {
  if (!store.user) return;
  try {
    localStorage.setItem(dataKey(store.user.id), JSON.stringify(store.data));
    gravacaoFalhou = false;
  } catch (e) {
    gravacaoFalhou = true;
    console.error(e);
    alert('Não foi possível salvar os dados (armazenamento cheio?). Exporte um backup.');
  }
}

/** Aplica uma mutação nos dados, salva e re-renderiza. */
export function update(mutator) {
  mutator(store.data);
  save();
  ganchos.mudou?.();
  emit();
}

/** Troca todos os dados pelo resultado da sincronização (não conta como alteração do usuário). */
export function substituirDados(data) {
  trocarDados(data);
  save();
  emit();
}

/** Se o temporizador mudou em outro aparelho ou aba, fecha as janelas que falavam do anterior. */
function trocarDados(data) {
  const antes = store.data.sessaoAtiva?.id;
  store.data = migrate(data);
  if (store.data.sessaoAtiva?.id !== antes) Object.assign(ui, { iniciar: null, finalizar: false });
}

export function setPrefs(patch) {
  store.prefs = { ...store.prefs, ...patch };
  localStorage.setItem(LS_PREFS, JSON.stringify(store.prefs));
  applyTheme();
  emit();
}

export function applyTheme() {
  document.documentElement.dataset.theme = store.prefs.tema === 'claro' ? 'claro' : 'escuro';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = store.prefs.tema === 'claro' ? '#F6F6F8' : '#0F0F12';
}

function migrate(data) {
  const d = { ...emptyData(), ...data };
  for (const k of ['concursos', 'disciplinas', 'assuntos', 'ciclos', 'sessoes', 'questoes']) {
    if (!Array.isArray(d[k])) d[k] = [];
  }
  d.version = SCHEMA_VERSION;
  return d;
}

/* ----------------------------- Contas ----------------------------- */

const users = () => readJSON(LS_USERS, []);

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hashSenha(senha, saltHex) {
  if (!crypto?.subtle) throw new Error('Abra o app por http://localhost (contexto seguro) para usar contas.');
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
  return toHex(bits);
}

function startSession(user) {
  store.user = { id: user.id, nome: user.nome, email: user.email, convidado: !!user.convidado, nuvem: !!user.nuvem };
  const salvos = readJSON(dataKey(user.id), null);
  store.data = migrate(salvos);
  localStorage.setItem(LS_SESSION, user.id);
  if (user.nuvem) localStorage.setItem(LS_USER_NUVEM, JSON.stringify(store.user));
  ganchos.entrou?.(store.user, !!salvos);
  emit();
}

export async function register(nome, email, senha) {
  email = email.trim().toLowerCase();
  if (!nome.trim()) throw new Error('Informe seu nome.');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('E-mail inválido.');
  if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
  if (nuvemConfigurada) return startSession(await criarContaNuvem(nome.trim(), email, senha));
  const list = users();
  if (list.some((u) => u.email === email)) throw new Error('Já existe uma conta com esse e-mail neste dispositivo.');
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const user = { id: uid(), nome: nome.trim(), email, salt, hash: await hashSenha(senha, salt), criadoEm: Date.now() };
  list.push(user);
  localStorage.setItem(LS_USERS, JSON.stringify(list));
  startSession(user);
}

export async function login(email, senha) {
  email = email.trim().toLowerCase();
  const user = users().find((u) => !u.convidado && u.email === email);
  const confere = async () => !!user && (await hashSenha(senha, user.salt)) === user.hash;
  if (nuvemConfigurada) {
    let conta;
    try {
      conta = await entrarNuvem(email, senha);
    } catch (e) {
      if (navigator.onLine && (await confere())) {
        throw new Error('Essa conta é antiga e só existe neste navegador. Toque em "Criar conta" e use o mesmo e-mail para levar seus dados para a nuvem.');
      }
      throw e;
    }
    return startSession(conta);
  }
  if (!(await confere())) throw new Error('E-mail ou senha incorretos.');
  startSession(user);
}

/** Perfil local sem senha ("usar sem conta"). Sempre o mesmo neste navegador, então os dados ficam salvos. */
export const CONVIDADO_ID = 'convidado';
export function entrarSemConta() {
  const list = users();
  let user = list.find((u) => u.id === CONVIDADO_ID);
  if (!user) {
    user = { id: CONVIDADO_ID, nome: 'Visitante', email: '', convidado: true, criadoEm: Date.now() };
    list.push(user);
    localStorage.setItem(LS_USERS, JSON.stringify(list));
  }
  startSession(user);
}

/**
 * Sai da conta. Na nuvem, envia antes o que falta e limpa a cópia deste aparelho;
 * se não deu para enviar (offline), a cópia fica guardada aqui até o próximo login.
 * @returns {Promise<boolean>} false se ficou algo sem enviar
 */
export function logout() {
  saindo ??= sair().finally(() => (saindo = null)); // um segundo toque em "Sair" espera o primeiro
  return saindo;
}
let saindo = null;

async function sair() {
  const user = store.user;
  if (!user?.nuvem) {
    fecharSessao();
    return true;
  }
  const enviado = (await ganchos.saindo?.(user)) ?? false;
  if (enviado) localStorage.removeItem(dataKey(user.id));
  fecharSessao();
  await sairNuvem().catch(() => {});
  return enviado;
}

function fecharSessao() {
  localStorage.removeItem(LS_SESSION);
  localStorage.removeItem(LS_USER_NUVEM);
  limparTela();
}

function limparTela() {
  store.user = null;
  store.data = emptyData();
  Object.assign(ui, { iniciar: null, sessaoMinimizada: false, finalizar: false, trocarSenha: false });
  emit();
}

/** A sessão da nuvem acabou sem o usuário pedir: volta ao login sem apagar nada deste aparelho. */
export function encerrarLocal(aviso) {
  ganchos.desligar?.();
  fecharSessao();
  if (aviso) ganchos.aviso?.(aviso);
}

export function restoreSession() {
  const id = localStorage.getItem(LS_SESSION);
  if (!id) return;
  const daNuvem = nuvemConfigurada ? readJSON(LS_USER_NUVEM, null) : null;
  const user = daNuvem?.id === id ? daNuvem : users().find((u) => u.id === id);
  if (user) startSession(user);
}

/** Mantém as abas abertas iguais: sem isso, uma aba antiga gravaria por cima do que a outra fez. */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!store.user) return;
    if (e.key === LS_SESSION && e.newValue !== store.user.id) {
      ganchos.desligar?.();
      limparTela();
    } else if (e.key === dataKey(store.user.id) && e.newValue) {
      trocarDados(readJSON(e.key, store.data));
      ganchos.outraAba?.();
      emit();
    }
  });
}

/* ---------------- Levar dados deste navegador para a nuvem ---------------- */

const migradoKey = (userId) => `ze:migrado:${userId}`;

/** Dados guardados só neste navegador (visitante ou conta local de mesmo e-mail) que ainda não foram oferecidos a esta conta. */
export function dadosParaMigrar() {
  if (!store.user?.nuvem || localStorage.getItem(migradoKey(store.user.id))) return null;
  const achados = users()
    .filter((u) => u.convidado || u.email === store.user.email)
    .map((u) => readJSON(dataKey(u.id), null))
    .filter((d) => d?.concursos?.length)
    .map(migrate);
  if (!achados.length) return null;
  return achados.reduce((a, b) => mesclarDados(null, a, b));
}

export function concluirMigracao(dados) {
  localStorage.setItem(migradoKey(store.user.id), '1');
  // O que já está na conta tem prioridade sobre a cópia antiga do navegador.
  if (dados) update(() => { store.data = migrate(mesclarDados(null, store.data, dados)); });
}

/* ----------------------------- Backup ----------------------------- */

export function exportBackup() {
  return JSON.stringify({ app: 'zera-edital', exportadoEm: new Date().toISOString(), data: store.data }, null, 2);
}

export function importBackup(text) {
  const parsed = JSON.parse(text);
  const data = parsed?.data ?? parsed;
  if (!data || !Array.isArray(data.concursos)) throw new Error('Arquivo de backup inválido.');
  update((d) => Object.assign(d, migrate(data)));
}

/* ------------------------- Estado de interface ------------------------- */
// Estado efêmero (não salvo): modais globais, sessão minimizada etc.
export const ui = { iniciar: null, sessaoMinimizada: false, finalizar: false, trocarSenha: false };
export function setUi(patch) {
  Object.assign(ui, patch);
  emit();
}
