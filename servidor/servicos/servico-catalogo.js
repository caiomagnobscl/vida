/**
 * Casos de uso do catálogo (UC-05 com interface, ADR-10): publicar a versão em uso para o
 * verificador e, para o mantenedor, criar, editar, publicar e descartar o rascunho.
 * O mesmo esquema do verificador (src/js/models/esquema-catalogo.js) decide se um catálogo é válido.
 * @req RF011 RNF003 RNF006
 */
import { validarEsquema } from '../../src/js/models/esquema-catalogo.js';
import { CatalogoDeRegras } from '../../src/js/models/catalogo.js';
import { SituacaoDaVersao } from '../repositorios/repositorio-catalogo.js';
import { conflito, invalido, naoEncontrado } from './erros.js';

const NUMERO = /^\d+\.\d+\.\d+$/;

/** Compara versões x.y.z pelo valor numérico (1.10.0 é maior que 1.9.0). */
export function compararVersoes(a, b) {
  const [pa, pb] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i += 1) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

/** Próximo número sugerido para um rascunho: sobe o segundo número (1.1.0 → 1.2.0). */
export function sugerirProximaVersao(numeros) {
  if (numeros.length === 0) return '1.0.0';
  const [maior] = [...numeros].sort(compararVersoes).reverse();
  const [x, y] = maior.split('.').map(Number);
  return `${x}.${y + 1}.0`;
}

/** Valida pelo esquema e confere que o catálogo monta as entidades do verificador. */
function exigirCatalogoValido(catalogo) {
  const erros = validarEsquema(catalogo);
  if (erros.length > 0) {
    throw invalido(`O catálogo tem ${erros.length} problema(s) e não foi salvo.`, erros);
  }
  CatalogoDeRegras.deObjeto(catalogo);
}

/** A tela recebe o nome de quem alterou; o id interno do usuário fica só no servidor. */
function semIdDoAutor(versao) {
  const copia = { ...versao };
  delete copia.atualizadaPorId;
  return copia;
}

export class ServicoCatalogo {
  constructor({ repositorio, relogio = () => new Date() }) {
    this.repositorio = repositorio;
    this.relogio = relogio;
    this.publicado = null;
  }

  #agora() {
    return this.relogio().toISOString();
  }

  /** Versão em uso pelo verificador (GET /api/catalogo); fica em memória até a próxima publicação. */
  catalogoPublicado() {
    if (!this.publicado) {
      const id = this.repositorio.idNaSituacao(SituacaoDaVersao.PUBLICADA);
      if (id === null) throw naoEncontrado('Nenhuma versão do catálogo foi publicada.');
      this.publicado = this.repositorio.exportar(id);
    }
    return this.publicado;
  }

  /** Carga inicial: a versão transcrita no P1 e conferida no P3 entra publicada, sem autor. */
  importarInicial(catalogo) {
    exigirCatalogoValido(catalogo);
    const agora = this.#agora();
    const id = this.repositorio.inserirRascunho(catalogo, { usuarioId: null, agora });
    this.repositorio.publicar(id, { usuarioId: null, agora });
    this.publicado = null;
    return id;
  }

  listarVersoes() {
    const versoes = this.repositorio.listarVersoes();
    return {
      versoes: versoes.map(semIdDoAutor),
      proximaSugerida: sugerirProximaVersao(versoes.map((v) => v.numero)),
      temRascunho: versoes.some((v) => v.situacao === SituacaoDaVersao.RASCUNHO),
    };
  }

  #exigirVersao(id) {
    const versao = this.repositorio.obterVersao(id);
    if (!versao) throw naoEncontrado(`A versão ${id} não existe.`);
    return versao;
  }

  #exigirRascunho(id) {
    const versao = this.#exigirVersao(id);
    if (versao.situacao !== SituacaoDaVersao.RASCUNHO) {
      throw conflito(
        `A versão ${versao.numero} está ${versao.situacao.toLowerCase()}: só o rascunho pode mudar.`,
      );
    }
    return versao;
  }

  obterVersao(id) {
    const versao = semIdDoAutor(this.#exigirVersao(id));
    return { versao, catalogo: this.repositorio.exportar(id) };
  }

  /** Novo rascunho, cópia da versão publicada com o número informado. */
  criarRascunho({ numero, usuario }) {
    if (typeof numero !== 'string' || !NUMERO.test(numero)) {
      throw invalido('Informe o número da nova versão no formato x.y.z (ex.: 1.2.0).');
    }
    if (this.repositorio.idNaSituacao(SituacaoDaVersao.RASCUNHO) !== null) {
      throw conflito(
        'Já existe um rascunho. Termine (publique) ou descarte o rascunho atual antes.',
      );
    }
    if (this.repositorio.versaoPorNumero(numero)) {
      throw conflito(`A versão ${numero} já existe.`);
    }
    const base = this.catalogoPublicado();
    if (compararVersoes(numero, base.versao) <= 0) {
      throw invalido(`A nova versão precisa ser maior que a publicada (${base.versao}).`);
    }
    const id = this.repositorio.inserirRascunho(
      { ...structuredClone(base), versao: numero },
      { usuarioId: usuario.id, agora: this.#agora() },
    );
    return this.obterVersao(id);
  }

  salvarRascunho({ id, catalogo, usuario }) {
    const versao = this.#exigirRascunho(id);
    if (catalogo?.versao !== versao.numero) {
      throw invalido(`O número da versão do rascunho é ${versao.numero} e não pode mudar.`);
    }
    exigirCatalogoValido(catalogo);
    this.repositorio.substituirConteudo(id, catalogo, {
      usuarioId: usuario.id,
      agora: this.#agora(),
    });
    return this.obterVersao(id);
  }

  /**
   * Publica o rascunho. Dupla conferência: quem publica não pode ser quem fez a última alteração
   * (o banco também recusa). A versão publicada passa a ser a do verificador na próxima carga.
   */
  publicar({ id, usuario }) {
    const versao = this.#exigirRascunho(id);
    if (versao.atualizadaPorId === usuario.id) {
      throw conflito(
        'Dupla conferência: a última alteração deste rascunho foi sua. Outra pessoa mantenedora precisa revisar e publicar.',
      );
    }
    exigirCatalogoValido(this.repositorio.exportar(id));
    this.repositorio.publicar(id, { usuarioId: usuario.id, agora: this.#agora() });
    this.publicado = null;
    return this.obterVersao(id);
  }

  descartar({ id }) {
    this.#exigirRascunho(id);
    this.repositorio.descartar(id);
  }
}
