// Login na nuvem (Supabase Auth): e-mail + senha. Não importa store.js, para não criar ciclo de importação.
// O supabase-js só é carregado quando js/config.js está preenchido.

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const nuvemConfigurada = !!(SUPABASE_URL?.trim() && SUPABASE_KEY?.trim());

const TEMPO_LIMITE = 15000;

/* ------------------------------ Cliente ------------------------------ */

let base = ''; // https://<projeto>.supabase.co, sem barra nem caminho
try {
  if (nuvemConfigurada) base = new URL(SUPABASE_URL.trim()).origin;
} catch {
  // endereço inválido: cliente() explica
}
const chave = SUPABASE_KEY?.trim() || '';
const CHAVE_SESSAO = `ze:nuvem:${base.replace(/^https?:\/\//, '').split('.')[0]}`;

let clientePronto = null;

/** Cliente único do supabase-js. */
export function cliente() {
  clientePronto ??= criarCliente().catch((e) => {
    clientePronto = null; // permite tentar de novo (ex.: a internet voltou)
    throw e;
  });
  return clientePronto;
}

async function criarCliente() {
  if (!nuvemConfigurada) throw new Error('A nuvem não está configurada (js/config.js).');
  if (!base) throw new Error('O endereço do Supabase em js/config.js é inválido. Ele é parecido com https://abcdefgh.supabase.co');
  if (chaveSecreta(chave)) {
    throw new Error('A chave em js/config.js é SECRETA e não pode ficar no app. Apague essa chave no painel do Supabase e use a "publishable".');
  }
  await carregarBiblioteca();
  const c = window.supabase.createClient(base, chave, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: CHAVE_SESSAO },
    global: { fetch: buscar },
  });
  // Registrado logo após criar o cliente: pega até a sessão recusada na abertura do app.
  c.auth.onAuthStateChange((evento, sessao) => {
    if (evento === 'SIGNED_OUT') avisarFim();
    else if (sessao) sessaoAberta();
  });
  return c;
}

function chaveSecreta(k) {
  if (k.startsWith('sb_secret_')) return true;
  try {
    return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role';
  } catch {
    return false;
  }
}

function carregarBiblioteca() {
  if (window.supabase?.createClient) return Promise.resolve();
  return new Promise((ok, falhou) => {
    const s = document.createElement('script');
    s.src = new URL('../vendor/supabase.js', import.meta.url).href;
    s.onload = ok;
    s.onerror = () => {
      s.remove();
      falhou(new Error('Não foi possível carregar o login na nuvem. Verifique sua internet e tente de novo.'));
    };
    document.head.append(s);
  });
}

/**
 * fetch usado pelo supabase-js. Nas chamadas de login:
 * - desiste depois de TEMPO_LIMITE;
 * - na renovação automática da sessão, só deixa passar como recusa o que for recusa de verdade. Sem isso o
 *   supabase-js apagaria a sessão ao receber 429 (muitas tentativas), 402/540 (projeto bloqueado ou pausado)
 *   ou a página de login de um Wi-Fi público. Trocado por 503, ele guarda a sessão e tenta de novo depois.
 */
async function buscar(url, opcoes = {}) {
  const endereco = String(url?.url ?? url);
  if (!endereco.startsWith(`${base}/auth/v1/`)) return fetch(url, opcoes);

  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE);
  let res;
  try {
    res = await fetch(url, { ...opcoes, signal: controle.signal });
  } finally {
    clearTimeout(relogio);
  }
  if (res.ok) return res;
  const recusada = endereco.includes('grant_type=refresh_token')
    ? await sessaoRecusada(res.clone())
    : res.status < 500 && res.status !== 402;
  return recusada ? res : new Response('{"message":"indisponível"}', { status: 503, headers: { 'Content-Type': 'application/json' } });
}

async function sessaoRecusada(res) {
  if (![400, 401, 403, 404].includes(res.status)) return false;
  const corpo = await res.json().catch(() => null);
  return typeof corpo?.code === 'string' || typeof corpo?.error_code === 'string' || corpo?.error === 'invalid_grant';
}

/* ------------------------------- Sessão ------------------------------- */

function sessaoGuardada() {
  if (!nuvemConfigurada) return null;
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE_SESSAO));
    return s?.refresh_token && s.user?.id ? s : null;
  } catch {
    return null;
  }
}

const paraUsuario = (u) => ({
  id: u.id,
  // Conta criada pelo painel do Supabase não tem nome: usa o começo do e-mail.
  nome: u.user_metadata?.nome?.trim() || u.email?.split('@')[0] || 'Estudante',
  email: u.email || '',
  nuvem: true,
});

/**
 * Lê a sessão guardada no aparelho, sem rede. Não usa getSession(): com o token vencido e sem internet ele
 * passa cerca de 25 s tentando renovar e responde "sem sessão", embora ela continue guardada. Se o servidor
 * recusar a renovação mais tarde, quem avisa é aoEncerrarSessao.
 */
export async function usuarioDaSessao() {
  const s = sessaoGuardada();
  return s && paraUsuario(s.user);
}

/**
 * Encerra só neste aparelho. Não usa signOut(): sem internet e com o token vencido ele demora cerca de 25 s,
 * e a saída atrasada poderia derrubar quem entrasse nesse meio-tempo.
 */
export async function sairNuvem() {
  const s = sessaoGuardada();
  localStorage.removeItem(CHAVE_SESSAO);
  if (s?.expires_at * 1000 > Date.now()) {
    // Invalida a sessão no servidor, se der; a saída não espera por isso.
    fetch(`${base}/auth/v1/logout?scope=local`, {
      method: 'POST', keepalive: true, headers: { apikey: chave, Authorization: `Bearer ${s.access_token}` },
    }).catch(() => {});
  }
  if (s) avisarFim();
}

const aoEncerrar = new Set();
let encerrada = false; // evita avisar duas vezes a mesma saída
let semOuvinte = false; // a sessão terminou antes de alguém se registrar

function sessaoAberta() {
  encerrada = false;
  semOuvinte = false;
}

function avisarFim() {
  if (encerrada) return;
  encerrada = true;
  semOuvinte = !aoEncerrar.size;
  aoEncerrar.forEach((fn) => fn());
}

/**
 * Chama callback quando a sessão termina de verdade: saída (aqui ou em outra aba) ou sessão recusada pelo
 * servidor (conta excluída, por exemplo). Falta de internet não conta. Devolve uma função que cancela o aviso.
 */
export async function aoEncerrarSessao(callback) {
  aoEncerrar.add(callback);
  if (semOuvinte) {
    semOuvinte = false;
    callback();
  }
  // O cliente precisa existir para renovar a sessão e perceber a recusa. Se não carregar agora, fica para o próximo uso.
  if (nuvemConfigurada) cliente().catch(() => {});
  return () => aoEncerrar.delete(callback);
}

if (nuvemConfigurada) {
  window.addEventListener('storage', (e) => {
    if (e.key === CHAVE_SESSAO && !e.newValue) avisarFim();
  });
}

/* -------------------------- Entrar, criar, senha -------------------------- */

const arrumarEmail = (email) => {
  const e = email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(e)) throw new Error('E-mail inválido.');
  return e;
};

function conferirSenhaNova(senha) {
  if (senha.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
  if (new TextEncoder().encode(senha).length > 72) throw new Error('A senha é longa demais: use até 72 caracteres.');
}

function exigirInternet() {
  if (!navigator.onLine) throw new Error('Sem internet. Conecte-se e tente de novo.');
}

export async function entrarNuvem(email, senha) {
  email = arrumarEmail(email);
  if (!senha) throw new Error('Informe a senha.');
  exigirInternet();
  const c = await cliente();
  const { data, error } = await c.auth.signInWithPassword({ email, password: senha });
  if (error) throw traduzir(error);
  sessaoAberta();
  return paraUsuario(data.user);
}

export async function criarContaNuvem(nome, email, senha) {
  nome = nome.trim();
  if (!nome) throw new Error('Informe seu nome.');
  email = arrumarEmail(email);
  conferirSenhaNova(senha);
  exigirInternet();
  const c = await cliente();
  const { data, error } = await c.auth.signUp({ email, password: senha, options: { data: { nome } } });
  if (error) throw traduzir(error);
  if (!data.session) {
    // Com a confirmação ligada, o Supabase responde igual para conta nova e para e-mail já cadastrado.
    throw new Error('O projeto está exigindo confirmação por e-mail, e por isso a entrada não foi liberada. Avise o dono do app: ele precisa desligar "Confirm email" no Supabase. Se você já tem conta, use "Entrar".');
  }
  sessaoAberta();
  return paraUsuario(data.user);
}

/** Cliente com a sessão pronta para uso, ou erro claro se não der. */
async function clienteLogado() {
  exigirInternet();
  const c = await cliente();
  // Com o token vencido e a rede ruim, getSession() insiste por muito tempo: aqui há alguém esperando na tela.
  const pronta = await Promise.race([
    c.auth.getSession(),
    new Promise((ok) => setTimeout(ok, TEMPO_LIMITE, { error: { status: 0 } })),
  ]);
  if (pronta.error) throw traduzir(pronta.error);
  return c;
}

/**
 * Desconecta todos os aparelhos, menos este. Nos outros, o acesso já emitido ainda pode valer até vencer
 * (normalmente 1 hora); depois disso eles voltam para a tela de login.
 */
export async function sairDosOutros() {
  const c = await clienteLogado();
  const { error } = await c.auth.signOut({ scope: 'others' });
  if (error) throw traduzir(error);
}

export async function trocarSenha(novaSenha) {
  conferirSenhaNova(novaSenha);
  const c = await clienteLogado();
  const { error } = await c.auth.updateUser({ password: novaSenha });
  if (error) throw traduzir(error);
}

/* ------------------------------- Erros ------------------------------- */

const SESSAO_VENCIDA = 'Sua sessão expirou. Saia e entre de novo.';
const MENSAGENS = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  user_already_exists: 'Já existe uma conta com esse e-mail. Use "Entrar".',
  email_exists: 'Já existe uma conta com esse e-mail. Use "Entrar".',
  weak_password: 'Senha fraca. Use uma mais longa, misturando letras maiúsculas, minúsculas, números e símbolos.',
  same_password: 'A nova senha precisa ser diferente da atual.',
  signup_disabled: 'O cadastro de novas contas está desativado. Peça ao dono do app para criar a sua.',
  email_provider_disabled: 'O login por e-mail está desativado no Supabase. Avise o dono do app.',
  email_not_confirmed: 'Esta conta está presa na confirmação por e-mail. Avise o dono do app para liberá-la no Supabase.',
  email_address_invalid: 'O Supabase não aceitou esse e-mail. Use um endereço real.',
  email_address_not_authorized: 'O projeto está tentando enviar e-mail de confirmação. Avise o dono do app para desligar "Confirm email" no Supabase.',
  over_email_send_rate_limit: 'O projeto está tentando enviar e-mail de confirmação e passou do limite. Avise o dono do app para desligar "Confirm email" no Supabase.',
  over_request_rate_limit: 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
  user_banned: 'Esta conta foi bloqueada. Fale com o dono do app.',
  reauthentication_needed: 'Por segurança, saia, entre de novo e troque a senha em seguida.',
  current_password_required: 'O Supabase está pedindo a senha atual, o que o app não faz. Avise o dono para desligar "Require current password" no painel.',
  session_expired: SESSAO_VENCIDA,
  session_not_found: SESSAO_VENCIDA,
  refresh_token_not_found: SESSAO_VENCIDA,
  refresh_token_already_used: SESSAO_VENCIDA,
};

function traduzir(erro) {
  return new Error(mensagem(erro), { cause: erro });
}

function mensagem(erro) {
  if (MENSAGENS[erro.code]) return MENSAGENS[erro.code];
  if (erro.name === 'AuthSessionMissingError') return SESSAO_VENCIDA;
  if (erro.status === 429) return MENSAGENS.over_request_rate_limit;
  if (!navigator.onLine) return 'Sem internet. Conecte-se e tente de novo.';
  if (!erro.status) return 'Não foi possível falar com a nuvem. Verifique sua internet. Se ela estiver normal, o projeto do Supabase pode estar pausado: avise o dono do app.';
  if (erro.status >= 500) return 'A nuvem está fora do ar ou o projeto do Supabase está pausado. Tente de novo em alguns minutos; se continuar, avise o dono do app.';
  if (erro.status === 401) return 'O Supabase recusou a chave do app. O dono precisa conferir js/config.js.';
  return `Não deu certo: ${erro.message || 'erro desconhecido'}`;
}
