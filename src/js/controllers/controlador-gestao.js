/**
 * Controlador da área de gestão (UC-05 com interface e painel do gestor — ADR-10). Fala com a API
 * do servidor por uma função `http` injetada (o `fetch` fica só na raiz de composição, gestao.js),
 * e devolve dados prontos para as telas. Erro da API vira ErroDaApi, com a mensagem do servidor.
 * @req RF011 RNF003 RNF006 PB12
 */
import { validarEsquema } from '../models/esquema-catalogo.js';

export class ErroDaApi extends Error {
  constructor(status, mensagem, erros = []) {
    super(mensagem);
    this.name = 'ErroDaApi';
    this.status = status;
    this.erros = erros;
  }
}

export const SEM_CONEXAO =
  'Sem resposta do servidor do VIDA. Confira se ele está rodando (node servidor/iniciar.js).';

export class ControladorGestao {
  /** `http(metodo, caminho, corpo)` devolve { status, dados }. */
  constructor({ http }) {
    this.http = http;
    this.aoPerderSessao = () => {};
  }

  async #pedir(metodo, caminho, corpo) {
    let resposta;
    try {
      resposta = await this.http(metodo, caminho, corpo);
    } catch {
      throw new ErroDaApi(0, SEM_CONEXAO);
    }
    const { status, dados } = resposta;
    if (status >= 400) {
      if (status === 401 && caminho !== 'api/sessao') this.aoPerderSessao();
      throw new ErroDaApi(status, dados?.erro ?? `Erro ${status} no servidor.`, dados?.erros ?? []);
    }
    return dados;
  }

  async sessaoAtual() {
    return (await this.#pedir('GET', 'api/sessao')).usuario;
  }

  async entrar(login, senha) {
    return (await this.#pedir('POST', 'api/sessao', { login, senha })).usuario;
  }

  async sair() {
    await this.#pedir('DELETE', 'api/sessao');
  }

  listarVersoes() {
    return this.#pedir('GET', 'api/versoes');
  }

  abrirVersao(id) {
    return this.#pedir('GET', `api/versoes/${id}`);
  }

  criarRascunho(numero) {
    return this.#pedir('POST', 'api/versoes', { numero });
  }

  salvarRascunho(id, catalogo) {
    return this.#pedir('PUT', `api/versoes/${id}`, catalogo);
  }

  publicar(id) {
    return this.#pedir('POST', `api/versoes/${id}/publicar`, {});
  }

  descartar(id) {
    return this.#pedir('DELETE', `api/versoes/${id}`);
  }

  painel({ de = '', ate = '', especialidade = '' } = {}) {
    const consulta = new URLSearchParams(
      Object.entries({ de, ate, especialidade }).filter(([, valor]) => valor),
    ).toString();
    return this.#pedir('GET', consulta ? `api/painel?${consulta}` : 'api/painel');
  }

  /** Mesmo esquema do servidor: o editor mostra os problemas enquanto a pessoa digita. */
  validar(catalogo) {
    return validarEsquema(catalogo);
  }
}
