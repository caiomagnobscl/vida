/**
 * Login da área de gestão e controle de acesso por perfil (MANTENEDOR e GESTOR — "perfis de
 * acesso", item "pode ter depois" do P1 §4.3, trazido para o escopo pela ADR-10).
 */
import { Limitador } from './limitador.js';
import { invalido, muitasTentativas, naoAutenticado, requisicaoInvalida } from './erros.js';
import { conferirSenha, gerarHashDeSenha, hashDoToken, novoToken } from './senhas.js';

export const PERFIS = Object.freeze({ MANTENEDOR: 'MANTENEDOR', GESTOR: 'GESTOR' });
export const DURACAO_DA_SESSAO_MS = 8 * 60 * 60 * 1000;
export const TENTATIVAS_DE_LOGIN = 5;
export const JANELA_DE_LOGIN_MS = 15 * 60 * 1000;
export const TAMANHO_MINIMO_DE_SENHA = 8;
const LOGIN = /^[a-z][a-z0-9._-]{2,29}$/;

/** Dados do usuário que podem sair do servidor (nunca sal, hash ou id). */
export const publico = (usuario) =>
  usuario ? { login: usuario.login, nome: usuario.nome, perfil: usuario.perfil } : null;

export class ServicoAutenticacao {
  constructor({ repositorio, relogio = () => new Date(), limitador }) {
    this.repositorio = repositorio;
    this.relogio = relogio;
    this.limitador =
      limitador ??
      new Limitador({
        maximo: TENTATIVAS_DE_LOGIN,
        janelaMs: JANELA_DE_LOGIN_MS,
        relogio: () => relogio().getTime(),
      });
    this.ficticio = null;
  }

  cadastrar({ login, nome, perfil, senha }) {
    const erros = [];
    if (typeof login !== 'string' || !LOGIN.test(login)) {
      erros.push('login: 3 a 30 caracteres, começando por letra minúscula');
    }
    if (typeof nome !== 'string' || nome.trim() === '') erros.push('nome: texto obrigatório');
    if (!Object.values(PERFIS).includes(perfil)) erros.push('perfil: MANTENEDOR ou GESTOR');
    if (typeof senha !== 'string' || senha.length < TAMANHO_MINIMO_DE_SENHA) {
      erros.push(`senha: pelo menos ${TAMANHO_MINIMO_DE_SENHA} caracteres`);
    }
    if (erros.length > 0) throw invalido('Usuário inválido.', erros);
    const { sal, hash } = gerarHashDeSenha(senha);
    return this.repositorio.criar({ login, nome: nome.trim(), perfil, sal, hashSenha: hash });
  }

  /**
   * Confere login e senha e abre uma sessão. Login inexistente também calcula um hash, para que o
   * tempo da resposta não revele quais logins existem; a mensagem de erro é a mesma nos dois casos.
   */
  entrar({ login, senha } = {}) {
    if (
      typeof login !== 'string' ||
      typeof senha !== 'string' ||
      login.length > 30 ||
      senha.length > 200
    ) {
      throw requisicaoInvalida('Informe login e senha.');
    }
    const chave = login.trim().toLowerCase();
    if (this.limitador.excedido(chave)) {
      const minutos = Math.ceil(this.limitador.esperaMs(chave) / 60_000);
      throw muitasTentativas(
        `Muitas tentativas sem sucesso. Tente de novo em ${minutos} minuto(s).`,
      );
    }
    const usuario = this.repositorio.buscarParaLogin(chave);
    const confere = usuario
      ? conferirSenha(senha, usuario.sal, usuario.hashSenha)
      : this.#conferirComFicticio(senha);
    if (!confere) {
      this.limitador.registrar(chave);
      throw naoAutenticado('Login ou senha incorretos.');
    }
    this.limitador.limpar(chave);
    const agora = this.relogio().getTime();
    const token = novoToken();
    this.repositorio.apagarSessoesExpiradas(agora);
    this.repositorio.criarSessao(hashDoToken(token), usuario.id, agora + DURACAO_DA_SESSAO_MS);
    return { token, usuario: publico(usuario) };
  }

  #conferirComFicticio(senha) {
    this.ficticio ??= gerarHashDeSenha('senha-que-nao-existe');
    conferirSenha(senha, this.ficticio.sal, this.ficticio.hash);
    return false;
  }

  /** Usuário da sessão (com id, para uso interno), ou null se o token não vale. */
  usuarioDaSessao(token) {
    if (typeof token !== 'string' || token === '' || token.length > 100) return null;
    return this.repositorio.usuarioDaSessao(hashDoToken(token), this.relogio().getTime());
  }

  sair(token) {
    if (typeof token === 'string' && token !== '') {
      this.repositorio.apagarSessao(hashDoToken(token));
    }
  }
}
