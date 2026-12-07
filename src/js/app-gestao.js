/**
 * Composição da área de gestão: login, e depois a área do perfil — versões e editor do catálogo
 * (MANTENEDOR) ou painel de completude (GESTOR). Sessão expirada volta ao login com aviso; se havia
 * alteração não salva no editor, ela fica na memória da página e volta para a mesma pessoa depois
 * do novo login (nada é gravado no navegador).
 * @req RF011 PB12 RNF007
 */
import { el } from './views/dom.js';
import { EditorCatalogo } from './views/gestao/editor-catalogo.js';
import { TelaLogin } from './views/gestao/tela-login.js';
import { TelaPainel } from './views/gestao/tela-painel.js';
import { TelaVersoes } from './views/gestao/tela-versoes.js';
import { mostrarStatus } from './views/gestao/campos.js';

const ROTULO_DO_PERFIL = { MANTENEDOR: 'mantenedor(a) do catálogo', GESTOR: 'gestor(a)' };

export class AplicacaoGestao {
  /** `hoje()` devolve "AAAA-MM-DD"; `barra` é onde aparecem o nome e o botão Sair. */
  constructor({ documento, raiz, barra, controlador, hoje }) {
    Object.assign(this, { documento, raiz, barra, controlador });
    this.usuario = null;
    this.guardado = null;
    controlador.aoPerderSessao = () => this.#sessaoPerdida();
    this.login = new TelaLogin({
      documento,
      controlador,
      aoEntrar: (usuario) => this.aposEntrar(usuario),
    });
    this.versoes = new TelaVersoes({
      documento,
      controlador,
      aoAbrir: (id, aviso) => this.abrirVersao(id, aviso),
    });
    this.editor = new EditorCatalogo({
      documento,
      controlador,
      hoje,
      aoVoltar: (aviso) => this.mostrarVersoes(aviso),
    });
    this.painel = new TelaPainel({ documento, controlador });
  }

  async iniciar() {
    let usuario;
    try {
      usuario = await this.controlador.sessaoAtual();
    } catch (erro) {
      this.mostrarLogin(erro.message);
      return;
    }
    if (usuario) this.aposEntrar(usuario);
    else this.mostrarLogin();
  }

  mostrarLogin(aviso = null) {
    this.usuario = null;
    this.barra.replaceChildren();
    this.login.exibir(this.raiz, aviso);
  }

  #sessaoPerdida() {
    if (!this.usuario) return;
    const naoSalvo = this.editor.alteracoesNaoSalvas();
    this.guardado = naoSalvo ? { ...naoSalvo, login: this.usuario.login } : null;
    this.mostrarLogin(
      naoSalvo
        ? 'Sua sessão terminou. Entre de novo com o mesmo login: as alterações não salvas do rascunho voltam para o editor.'
        : 'Sua sessão terminou. Entre de novo.',
    );
  }

  aposEntrar(usuario) {
    const d = this.documento;
    this.usuario = usuario;
    const sair = el(d, 'button', { type: 'button', class: 'secundario', id: 'btn-sair' }, 'Sair');
    sair.addEventListener('click', () => this.sair());
    this.barra.replaceChildren(
      el(
        d,
        'span',
        { id: 'usuario-logado' },
        `${usuario.nome} · ${ROTULO_DO_PERFIL[usuario.perfil] ?? usuario.perfil}`,
      ),
      sair,
    );
    const guardado = this.guardado;
    this.guardado = null;
    if (usuario.perfil === 'GESTOR') return this.painel.exibir(this.raiz);
    if (guardado?.login === usuario.login) {
      return this.abrirVersao(guardado.versaoId, {
        aviso: 'Alterações não salvas recuperadas. Confira e salve o rascunho.',
        naoSalvo: guardado.catalogo,
      });
    }
    return this.mostrarVersoes();
  }

  mostrarVersoes(aviso = null) {
    return this.versoes.exibir(this.raiz, aviso);
  }

  /** `opcoes` = { aviso, naoSalvo } do editor; aceita também só o texto do aviso. */
  async abrirVersao(id, opcoes = null) {
    const { aviso = null, naoSalvo = null } =
      typeof opcoes === 'string' ? { aviso: opcoes } : (opcoes ?? {});
    try {
      const dados = await this.controlador.abrirVersao(id);
      this.editor.exibir(this.raiz, dados, { aviso, naoSalvo });
    } catch (erro) {
      if (erro.status === 401) return;
      await this.mostrarVersoes();
      mostrarStatus(this.versoes.status, 'erro', erro.message);
    }
  }

  async sair() {
    try {
      await this.controlador.sair();
    } finally {
      this.mostrarLogin('Você saiu da área de gestão.');
    }
  }
}
