import { html, useState } from '../../vendor/preact-htm.js';
import { store, login, register, entrarSemConta } from '../store.js';
import { nuvemConfigurada, trocarSenha } from '../auth-nuvem.js';
import { Logo, Icon, Field, Modal, toast } from '../ui.js';

const ESQUECI = nuvemConfigurada
  ? 'O app não envia e-mail de recuperação. Peça ao dono do app: ele define uma senha nova para você, e seus dados continuam na conta. Depois de entrar, troque a senha no menu da conta.'
  : 'Esta conta existe só neste navegador e a senha não pode ser recuperada. Você pode criar outra conta ou usar sem conta e, se tiver um arquivo de backup, restaurar seus dados pelo menu da conta.';

const NOTA = nuvemConfigurada
  ? 'Com conta, seus dados ficam na nuvem e aparecem em qualquer aparelho em que você entrar. Sem conta, ficam só neste navegador, e quem usar este navegador consegue ver. Em computador compartilhado, saia da conta ao terminar.'
  : 'Sua conta e seus dados ficam salvos só neste navegador. Use "Exportar backup" no menu da conta para levar para outro aparelho.';

function MostrarSenha({ ver, setVer }) {
  return html`<label class="check"><input type="checkbox" checked=${ver} onChange=${(e) => setVer(e.target.checked)} /><span>Mostrar senha</span></label>`;
}

export function AuthPage() {
  const [modo, setModo] = useState('entrar');
  const [f, setF] = useState({ nome: '', email: '', senha: '' });
  const [ver, setVer] = useState(false);
  const [esqueci, setEsqueci] = useState(false);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  function trocarModo(m) {
    setModo(m);
    setErro('');
    setEsqueci(false);
  }

  async function executar(acao) {
    if (carregando) return;
    setErro('');
    setCarregando(true);
    try {
      await acao();
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }

  function enviar(e) {
    e.preventDefault();
    executar(() => (modo === 'entrar' ? login(f.email, f.senha) : register(f.nome, f.email, f.senha)));
  }

  return html`<div class="auth">
    <section class="auth-marca">
      <div class="auth-logo"><${Logo} size=${44} /><span>Zera<b>Edital</b></span></div>
      <h1>Seu edital verticalizado,<br />um bloco de cada vez.</h1>
      <ul class="auth-lista">
        <li><${Icon} name="list" /> Importe o edital por planilha (ou com ajuda de IA)</li>
        <li><${Icon} name="refresh" /> Ciclo de estudos com pesos visuais e intercalado</li>
        <li><${Icon} name="clock" /> Temporizador de horas líquidas</li>
        <li><${Icon} name="target" /> Saiba se está no ritmo para zerar antes da prova</li>
      </ul>
    </section>
    <section class="auth-form-wrap">
      <form class="auth-form card" onSubmit=${enviar}>
        <div class="abas-mini">
          <button type="button" class=${modo === 'entrar' ? 'ativo' : ''} onClick=${() => trocarModo('entrar')}>Entrar</button>
          <button type="button" class=${modo === 'criar' ? 'ativo' : ''} onClick=${() => trocarModo('criar')}>Criar conta</button>
        </div>
        ${modo === 'criar' && html`<${Field} label="Nome"><input value=${f.nome} onInput=${set('nome')} autocomplete="name" required /><//>`}
        <${Field} label="E-mail"><input type="email" value=${f.email} onInput=${set('email')} autocomplete="username" required /><//>
        <${Field} label="Senha" hint=${modo === 'criar' ? 'Mínimo de 8 caracteres. Não use a mesma senha de outros sites.' : ''}>
          <input type=${ver ? 'text' : 'password'} value=${f.senha} onInput=${set('senha')} autocapitalize="none" spellcheck=${false}
            autocomplete=${modo === 'criar' ? 'new-password' : 'current-password'} required />
        <//>
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.25rem 1rem">
          <${MostrarSenha} ver=${ver} setVer=${setVer} />
          ${modo === 'entrar' && html`<button type="button" class="btn-link" aria-expanded=${esqueci} onClick=${() => setEsqueci(!esqueci)}>Esqueci a senha</button>`}
        </div>
        ${esqueci && html`<p class="auth-nota"><${Icon} name="info" size=${14} /> <span>${ESQUECI}</span></p>`}
        ${erro && html`<p class="erro-msg" role="alert">${erro}</p>`}
        <button class="btn btn-primario btn-bloco" disabled=${carregando}>
          ${carregando ? 'Aguarde…' : modo === 'entrar' ? 'Entrar' : 'Criar conta'}
        </button>
        <div class="separador"><span>ou</span></div>
        <button type="button" class="btn btn-bloco" disabled=${carregando} onClick=${() => executar(() => entrarSemConta())}>
          <${Icon} name="arrowRight" /> Usar sem conta
        </button>
        <p class="auth-nota"><${Icon} name="info" size=${14} /> <span>${NOTA}</span></p>
      </form>
    </section>
  </div>`;
}

/** Troca a senha da conta na nuvem (não serve para contas locais). */
export function TrocarSenhaModal({ onClose }) {
  const [nova, setNova] = useState('');
  const [repetida, setRepetida] = useState('');
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const tipo = ver ? 'text' : 'password';

  async function enviar(e) {
    e.preventDefault();
    if (salvando) return;
    if (nova !== repetida) return setErro('As duas senhas não são iguais.');
    setErro('');
    setSalvando(true);
    try {
      await trocarSenha(nova);
      toast('Senha alterada.');
      onClose();
    } catch (err) {
      setErro(err.message);
      setSalvando(false);
    }
  }

  return html`<${Modal} title="Trocar senha" onClose=${onClose} footer=${html`
    <button type="button" class="btn" onClick=${onClose}>Cancelar</button>
    <button class="btn btn-primario" form="form-trocar-senha" disabled=${salvando}>${salvando ? 'Salvando…' : 'Salvar senha'}</button>`}>
    <form id="form-trocar-senha" onSubmit=${enviar}>
      <input type="text" value=${store.user?.email || ''} autocomplete="username" readonly hidden />
      <${Field} label="Nova senha" hint="Mínimo de 8 caracteres. Não use a mesma senha de outros sites.">
        <input type=${tipo} value=${nova} onInput=${(e) => setNova(e.target.value)} autocomplete="new-password" autocapitalize="none" spellcheck=${false} required />
      <//>
      <${Field} label="Repita a nova senha">
        <input type=${tipo} value=${repetida} onInput=${(e) => setRepetida(e.target.value)} autocomplete="new-password" autocapitalize="none" spellcheck=${false} required />
      <//>
      <p class="auth-nota" style="margin-top:0.9rem"><${Icon} name="info" size=${14} /> <span>Seus outros aparelhos vão precisar entrar de novo com a senha nova.</span></p>
      <div style="margin-top:0.9rem"><${MostrarSenha} ver=${ver} setVer=${setVer} /></div>
      ${erro && html`<p class="erro-msg" role="alert">${erro}</p>`}
    </form>
  <//>`;
}
