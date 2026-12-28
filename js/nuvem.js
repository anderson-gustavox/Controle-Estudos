// Sincronização com o Supabase. O app continua gravando primeiro neste aparelho (funciona offline);
// a nuvem recebe as mudanças em seguida e, se outro aparelho também mudou algo, os dados são mesclados.

import { migrate, store, gravacaoFalhou, ganchos, substituirDados, encerrarLocal, avisarMudanca } from './store.js';
import { igual, mesclarDados } from './merge.js';
import { cliente, usuarioDaSessao, aoEncerrarSessao } from './auth-nuvem.js';

const ESPERA_ENVIO = 2000;
const INTERVALO = 60000;
const baseKey = (userId) => `ze:base:${userId}`;

/** situacao: 'desligada' | 'sincronizando' | 'ok' | 'pendente' | 'offline' | 'erro' */
export const nuvem = { situacao: 'desligada', ultima: null, erro: '', primeiraCarga: false };

/**
 * Motor da sincronização, separado do Supabase para poder ser testado.
 * @param local  { ler(): dados, aplicar(dados), salvarBase({versao, dados}|null) }
 * @param remoto { versao(): {versao, gravacao}|null, ler(): {versao, gravacao, dados}|null, gravar(dados, versaoEsperada|null, gravacao): boolean }
 */
export function criarSincronizador({ local, remoto, base = null }) {
  let ativo = true;
  let enviando = null; // gravação cuja resposta pode ter se perdido no caminho

  const definirBase = (b) => {
    base = b;
    local.salvarBase(b);
  };

  async function rodada() {
    const topo = await remoto.versao();
    if (!ativo) return true;
    if (topo && enviando && topo.gravacao === enviando.gravacao) definirBase({ versao: topo.versao, dados: enviando.dados });
    enviando = null;

    if (topo && base?.versao !== topo.versao) {
      const r = await remoto.ler();
      if (!ativo) return true;
      if (!r) return false;
      const atual = local.ler();
      // migrate: um único registro sem id na nuvem faria a mescla tratar a lista inteira como um valor só e perdê-la.
      const junto = mesclarDados(base && migrate(base.dados), atual, migrate(r.dados));
      if (!igual(junto, atual)) local.aplicar(junto);
      definirBase({ versao: r.versao, dados: r.dados });
    }
    if (!topo && base) definirBase(null); // a linha sumiu da nuvem: reenvia tudo

    if (base && igual(local.ler(), base.dados)) return true;
    const dados = structuredClone(local.ler());
    const versao = base ? base.versao + 1 : 1;
    enviando = { gravacao: crypto.randomUUID(), dados };
    const gravou = await remoto.gravar(dados, base?.versao ?? null, enviando.gravacao);
    if (!ativo) return true;
    enviando = null;
    if (!gravou) return false; // outro aparelho gravou antes: lê de novo e mescla
    definirBase({ versao, dados });
    return true;
  }

  return {
    parar: () => (ativo = false),
    pendente: () => !base || !igual(local.ler(), base.dados),
    async sincronizar() {
      for (let i = 0; i < 5; i++) if (await rodada()) return;
      throw new Error('Outro aparelho está gravando ao mesmo tempo. Tentando de novo em instantes.');
    },
  };
}

function remotoSupabase(sb, userId) {
  const tabela = () => sb.from('dados_usuario');
  // Com o acesso vencido e sem rede para renovar, o supabase-js seguiria como anônimo e o banco recusaria.
  // Trata como falta de rede: tenta de novo depois, sem assustar com erro de permissão.
  const conferirAcesso = async () => {
    const { data } = await sb.auth.getSession();
    if (!data?.session) throw new TypeError('Failed to fetch');
  };
  const checar = ({ data, error }) => {
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return data;
  };
  return {
    async versao() {
      await conferirAcesso();
      return checar(await tabela().select('versao, gravacao').eq('user_id', userId).maybeSingle());
    },
    ler: async () => checar(await tabela().select('versao, gravacao, dados').eq('user_id', userId).maybeSingle()),
    async gravar(dados, versaoEsperada, gravacao) {
      if (versaoEsperada === null) {
        const { error } = await tabela().insert({ user_id: userId, dados, versao: 1, gravacao });
        if (error?.code === '23505') return false; // outro aparelho criou a linha antes
        checar({ error });
        return true;
      }
      const linhas = checar(await tabela().update({ dados, versao: versaoEsperada + 1, gravacao })
        .eq('user_id', userId).eq('versao', versaoEsperada).select('versao'));
      return linhas.length === 1;
    },
  };
}

/* ------------------------- Ligação com o app ------------------------- */

let motor = null;
let sessao = 0; // muda a cada entrada/saída, para ignorar respostas atrasadas de outra conta
let rodando = null;
let deNovo = false;
let espera = null;
let cancelarAviso = null;

const situar = (patch) => {
  Object.assign(nuvem, patch);
  avisarMudanca();
};

function mensagemErro(e) {
  if (e.code === '42P01' || e.code === 'PGRST205') return 'As tabelas não existem no Supabase. Rode supabase/esquema.sql.';
  if (e.code === '42501') return 'O Supabase recusou o acesso. Rode supabase/esquema.sql de novo.';
  if (e.code === '23514') return 'Seus dados passaram do tamanho máximo aceito na nuvem.';
  return e.message || 'Não foi possível sincronizar.';
}

function lerBase(userId) {
  try {
    return JSON.parse(localStorage.getItem(baseKey(userId)));
  } catch {
    return null;
  }
}

function salvarBase(userId, base) {
  try {
    // Com a cópia dos dados desatualizada, uma base nova faria o que falta nela parecer excluído (e apagaria na nuvem).
    if (base && !gravacaoFalhou) localStorage.setItem(baseKey(userId), JSON.stringify(base));
    else localStorage.removeItem(baseKey(userId));
  } catch {
    // Sem espaço: melhor ficar sem base (nada é tratado como excluído) do que com uma desatualizada.
    localStorage.removeItem(baseKey(userId));
  }
}

async function ligarMotor(user, minha, temDadosLocais) {
  const logado = await usuarioDaSessao();
  if (minha !== sessao) return false;
  if (!logado || logado.id !== user.id) {
    if (navigator.onLine) {
      encerrarLocal('Sua sessão expirou. Entre de novo; o que você estudou continua salvo neste aparelho.');
      return false;
    }
    throw new TypeError('Failed to fetch');
  }
  const sb = await cliente();
  if (minha !== sessao) return false;
  motor = criarSincronizador({
    base: temDadosLocais ? lerBase(user.id) : null,
    remoto: remotoSupabase(sb, user.id),
    local: {
      ler: () => store.data,
      aplicar: substituirDados,
      salvarBase: (b) => salvarBase(user.id, b),
    },
  });
  return true;
}

let contexto = null; // { user, temDadosLocais }

export function sincronizar() {
  clearTimeout(espera);
  if (!contexto) return Promise.resolve();
  if (rodando) {
    deNovo = true;
    return rodando;
  }
  if (!navigator.onLine) {
    situar({ situacao: 'offline', erro: '', primeiraCarga: false });
    return Promise.resolve(); // o evento 'online' chama de novo
  }
  const minha = sessao;
  const { user, temDadosLocais } = contexto;
  const execucao = (async () => {
    situar({ situacao: 'sincronizando' });
    try {
      if (!motor && !(await ligarMotor(user, minha, temDadosLocais))) return;
      const m = motor;
      await m.sincronizar();
      if (minha !== sessao) return;
      situar({ situacao: m !== motor || m.pendente() ? 'pendente' : 'ok', ultima: Date.now(), erro: '', primeiraCarga: false });
      ganchos.sincronizou?.(user);
    } catch (e) {
      if (minha !== sessao) return;
      const semRede = !navigator.onLine || /failed to fetch|networkerror|load failed/i.test(e.message);
      if (!semRede) console.error('Sincronização:', e);
      situar({ situacao: semRede ? 'offline' : 'erro', erro: semRede ? '' : mensagemErro(e), primeiraCarga: false });
    }
  })().finally(() => {
    if (rodando !== execucao) return;
    rodando = null;
    if (deNovo || nuvem.situacao === 'pendente') {
      deNovo = false;
      agendar();
    }
  });
  rodando = execucao;
  return execucao;
}

function agendar() {
  if (!contexto) return;
  clearTimeout(espera);
  espera = setTimeout(sincronizar, ESPERA_ENVIO);
}

function desligar() {
  sessao++;
  clearTimeout(espera);
  cancelarAviso?.();
  cancelarAviso = null;
  motor?.parar();
  motor = null;
  rodando = null;
  deNovo = false;
  contexto = null;
  Object.assign(nuvem, { situacao: 'desligada', ultima: null, erro: '', primeiraCarga: false });
}

ganchos.entrou = (user, temDadosLocais) => {
  desligar();
  if (!user.nuvem) return;
  contexto = { user, temDadosLocais };
  nuvem.primeiraCarga = !temDadosLocais;
  const minha = sessao;
  sincronizar();
  aoEncerrarSessao(() => {
    if (minha === sessao) encerrarLocal('Sua sessão expirou. Entre de novo; o que você estudou continua salvo neste aparelho.');
  }).then((cancelar) => {
    if (minha === sessao) cancelarAviso = cancelar;
    else cancelar?.();
  }).catch(() => {});
};

ganchos.mudou = () => {
  if (!contexto) return;
  if (nuvem.situacao === 'ok') nuvem.situacao = 'pendente';
  agendar();
};

/** Outra aba gravou: recarrega dados e base juntos, senão o que ela criou pareceria excluído aqui. */
ganchos.outraAba = () => {
  if (!contexto) return;
  contexto.temDadosLocais = true;
  motor?.parar();
  motor = null;
  agendar();
};

/** Antes de sair: tenta enviar o que falta. Retorna true se tudo está na nuvem (pode limpar este aparelho). */
ganchos.saindo = async (user) => {
  const minha = sessao;
  const limite = new Promise((r) => setTimeout(r, 5000));
  await Promise.race([(async () => {
    await rodando;
    if (minha === sessao && (!motor || motor.pendente())) await sincronizar();
  })(), limite]);
  const enviado = minha === sessao && !!motor && !motor.pendente();
  desligar();
  if (enviado) localStorage.removeItem(baseKey(user.id));
  return enviado;
};

ganchos.desligar = desligar;

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => sincronizar());
  window.addEventListener('offline', () => contexto && situar({ situacao: 'offline' }));
  // Ao voltar para o app, busca o que veio de outro aparelho; ao sair dele, envia logo o que falta.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' || motor?.pendente()) sincronizar();
  });
  setInterval(() => document.visibilityState === 'visible' && sincronizar(), INTERVALO);
}
