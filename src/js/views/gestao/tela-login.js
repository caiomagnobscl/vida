/**
 * Login da área de gestão (mantenedor do catálogo e gestor). O profissional da APS não precisa de
 * conta: o verificador continua aberto (RNF001).
 * @req RNF007
 */
import { el } from '../dom.js';
import { campo, linhaDeStatus, mostrarStatus } from './campos.js';

export class TelaLogin {
  constructor({ documento, controlador, aoEntrar }) {
    Object.assign(this, { documento, controlador, aoEntrar });
  }

  /** `aviso` aparece acima do formulário (ex.: "Você saiu", "Sua sessão terminou"). */
  exibir(container, aviso = null) {
    const d = this.documento;
    this.status = linhaDeStatus(d, 'status-login');
    this.botao = el(d, 'button', { type: 'submit', id: 'btn-entrar' }, 'Entrar');
    const formulario = el(
      d,
      'form',
      { novalidate: true, class: 'formulario-login' },
      campo(d, {
        id: 'campo-login',
        rotulo: 'Login',
        autocomplete: 'username',
        autocapitalize: 'none',
      }),
      campo(d, {
        id: 'campo-senha',
        rotulo: 'Senha',
        tipo: 'password',
        autocomplete: 'current-password',
      }),
      this.status,
      this.botao,
    );
    formulario.addEventListener('submit', (e) => {
      e.preventDefault();
      this.entrar();
    });
    this.titulo = el(d, 'h2', { id: 'titulo-login', tabindex: -1 }, 'Entrar na área de gestão');
    container.replaceChildren(
      this.titulo,
      el(
        d,
        'p',
        { class: 'ajuda' },
        'Área do mantenedor do catálogo de regras e do gestor. Para verificar um encaminhamento não é preciso entrar: use o verificador.',
      ),
      formulario,
    );
    if (aviso) mostrarStatus(this.status, 'aviso', aviso);
    this.titulo.focus();
  }

  async entrar() {
    const d = this.documento;
    const login = d.getElementById('campo-login').value.trim();
    const senha = d.getElementById('campo-senha');
    if (!login || !senha.value) {
      mostrarStatus(this.status, 'erro', 'Informe login e senha.');
      (login ? senha : d.getElementById('campo-login')).focus();
      return;
    }
    this.botao.disabled = true;
    try {
      const usuario = await this.controlador.entrar(login, senha.value);
      this.aoEntrar(usuario);
    } catch (erro) {
      senha.value = '';
      mostrarStatus(this.status, 'erro', erro.message);
      senha.focus();
    } finally {
      this.botao.disabled = false;
    }
  }
}
