// Estado global, persistência local (localStorage) e contas locais.
// Os dados de cada conta ficam neste navegador/dispositivo, em uma chave própria.

import { uid } from './utils.js';

const LS_USERS = 'ze:users';
const LS_SESSION = 'ze:session';
const LS_PREFS = 'ze:prefs';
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

function save() {
  if (!store.user) return;
  try {
    localStorage.setItem(dataKey(store.user.id), JSON.stringify(store.data));
  } catch (e) {
    console.error(e);
    alert('Não foi possível salvar os dados (armazenamento cheio?). Exporte um backup.');
  }
}

/** Aplica uma mutação nos dados, salva e re-renderiza. */
export function update(mutator) {
  mutator(store.data);
  save();
  emit();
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
  store.user = { id: user.id, nome: user.nome, email: user.email, convidado: !!user.convidado };
  store.data = migrate(readJSON(dataKey(user.id), emptyData()));
  localStorage.setItem(LS_SESSION, user.id);
  emit();
}

export async function register(nome, email, senha) {
  email = email.trim().toLowerCase();
  if (!nome.trim()) throw new Error('Informe seu nome.');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('E-mail inválido.');
  if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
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
  if (!user || (await hashSenha(senha, user.salt)) !== user.hash) {
    throw new Error('E-mail ou senha incorretos.');
  }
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

export function logout() {
  localStorage.removeItem(LS_SESSION);
  store.user = null;
  store.data = emptyData();
  emit();
}

export function restoreSession() {
  const id = localStorage.getItem(LS_SESSION);
  const user = id && users().find((u) => u.id === id);
  if (user) startSession(user);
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
export const ui = { iniciar: null, sessaoMinimizada: false, finalizar: false };
export function setUi(patch) {
  Object.assign(ui, patch);
  emit();
}
