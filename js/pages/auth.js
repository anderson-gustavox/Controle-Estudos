import { html, useState } from '../../vendor/preact-htm.js';
import { login, register, entrarSemConta } from '../store.js';
import { Logo, Icon, Field } from '../ui.js';

export function AuthPage() {
  const [modo, setModo] = useState('entrar');
  const [f, setF] = useState({ nome: '', email: '', senha: '' });
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function enviar(e) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    try {
      if (modo === 'entrar') await login(f.email, f.senha);
      else await register(f.nome, f.email, f.senha);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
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
          <button type="button" class=${modo === 'entrar' ? 'ativo' : ''} onClick=${() => setModo('entrar')}>Entrar</button>
          <button type="button" class=${modo === 'criar' ? 'ativo' : ''} onClick=${() => setModo('criar')}>Criar conta</button>
        </div>
        ${modo === 'criar' && html`<${Field} label="Nome"><input value=${f.nome} onInput=${set('nome')} autocomplete="name" required /><//>`}
        <${Field} label="E-mail"><input type="email" value=${f.email} onInput=${set('email')} autocomplete="email" required /><//>
        <${Field} label="Senha" hint=${modo === 'criar' ? 'Mínimo de 6 caracteres.' : ''}>
          <input type="password" value=${f.senha} onInput=${set('senha')} autocomplete=${modo === 'criar' ? 'new-password' : 'current-password'} required />
        <//>
        ${erro && html`<p class="erro-msg">${erro}</p>`}
        <button class="btn btn-primario btn-bloco" disabled=${carregando}>
          ${carregando ? 'Aguarde…' : modo === 'entrar' ? 'Entrar' : 'Criar conta'}
        </button>
        <div class="separador"><span>ou</span></div>
        <button type="button" class="btn btn-bloco" onClick=${entrarSemConta}>
          <${Icon} name="arrowRight" /> Usar sem conta
        </button>
        <p class="auth-nota"><${Icon} name="info" size=${14} /> Sua conta e seus dados ficam salvos neste navegador. Use "Backup" no menu para levar para outro aparelho.</p>
      </form>
    </section>
  </div>`;
}
