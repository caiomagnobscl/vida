/**
 * Rotas da API. Cada rota diz o método, o caminho, o perfil exigido (se houver) e o tamanho máximo
 * do corpo; a função só chama o caso de uso e diz o que responder.
 *
 *   GET    /api/catalogo                  público   versão publicada (lida pelo verificador)
 *   POST   /api/verificacoes              público   resumo anônimo de uma verificação
 *   GET    /api/sessao                    público   quem está logado (ou null)
 *   POST   /api/sessao                    público   login
 *   DELETE /api/sessao                    público   logout
 *   GET    /api/versoes                   MANTENEDOR
 *   POST   /api/versoes                   MANTENEDOR  novo rascunho
 *   GET    /api/versoes/:id               MANTENEDOR
 *   PUT    /api/versoes/:id               MANTENEDOR  salvar o rascunho
 *   POST   /api/versoes/:id/publicar      MANTENEDOR  publicar (dupla conferência)
 *   DELETE /api/versoes/:id               MANTENEDOR  descartar o rascunho
 *   GET    /api/painel?de=&ate=&especialidade=   GESTOR
 */
import { DURACAO_DA_SESSAO_MS, PERFIS, publico } from '../servicos/servico-autenticacao.js';
import { muitasTentativas } from '../servicos/erros.js';
import { cookieApagado, cookieDeSessao } from './protocolo-http.js';

const KB = 1024;
const ID = /^[1-9]\d{0,9}$/;

function rota(metodo, padrao, atender, { perfil = null, limite = 16 * KB } = {}) {
  const partes = padrao.split('/');
  return {
    metodo,
    padrao,
    atender,
    perfil,
    limite,
    /** Parâmetros do caminho (ex.: { id: 3 }) ou null se o caminho não é desta rota. */
    casa(caminho) {
      const pedidas = caminho.split('/');
      if (pedidas.length !== partes.length) return null;
      const params = {};
      for (let i = 0; i < partes.length; i += 1) {
        if (partes[i] === ':id') {
          if (!ID.test(pedidas[i])) return null;
          params.id = Number(pedidas[i]);
        } else if (partes[i] !== pedidas[i]) return null;
      }
      return params;
    },
  };
}

/** Rotas abertas: o verificador (sem login) e a sessão. */
function rotasPublicas({ catalogo, verificacoes, autenticacao, limitadorDeResumos }) {
  return [
    rota('GET', '/api/catalogo', () => ({ dados: catalogo.catalogoPublicado() })),

    rota(
      'POST',
      '/api/verificacoes',
      ({ corpo, ip }) => {
        if (limitadorDeResumos.excedido(ip)) {
          throw muitasTentativas('Muitos registros em pouco tempo. Tente de novo em instantes.');
        }
        limitadorDeResumos.registrar(ip);
        const { ordem } = verificacoes.registrar(corpo);
        return { status: 201, dados: { registrada: true, ordem } };
      },
      { limite: 8 * KB },
    ),

    rota('GET', '/api/sessao', ({ usuario }) => ({ dados: { usuario: publico(usuario) } })),

    rota(
      'POST',
      '/api/sessao',
      ({ corpo }) => {
        const { token, usuario } = autenticacao.entrar(corpo ?? {});
        return {
          dados: { usuario },
          cookie: cookieDeSessao(token, Math.floor(DURACAO_DA_SESSAO_MS / 1000)),
        };
      },
      { limite: 2 * KB },
    ),

    rota('DELETE', '/api/sessao', ({ token }) => {
      autenticacao.sair(token);
      return { status: 204, cookie: cookieApagado() };
    }),
  ];
}

/** Rotas do mantenedor do catálogo (UC-05): versões, rascunho, publicação e descarte. */
function rotasDoMantenedor({ catalogo }) {
  const mantenedor = { perfil: PERFIS.MANTENEDOR };
  return [
    rota('GET', '/api/versoes', () => ({ dados: catalogo.listarVersoes() }), mantenedor),

    rota(
      'POST',
      '/api/versoes',
      ({ corpo, usuario }) => ({
        status: 201,
        dados: catalogo.criarRascunho({ numero: corpo?.numero, usuario }),
      }),
      { ...mantenedor, limite: 1 * KB },
    ),

    rota(
      'GET',
      '/api/versoes/:id',
      ({ params }) => ({ dados: catalogo.obterVersao(params.id) }),
      mantenedor,
    ),

    rota(
      'PUT',
      '/api/versoes/:id',
      ({ params, corpo, usuario }) => ({
        dados: catalogo.salvarRascunho({ id: params.id, catalogo: corpo, usuario }),
      }),
      { ...mantenedor, limite: 512 * KB },
    ),

    rota(
      'POST',
      '/api/versoes/:id/publicar',
      ({ params, usuario }) => ({ dados: catalogo.publicar({ id: params.id, usuario }) }),
      { ...mantenedor, limite: 1 * KB },
    ),

    rota(
      'DELETE',
      '/api/versoes/:id',
      ({ params }) => {
        catalogo.descartar({ id: params.id });
        return { status: 204 };
      },
      mantenedor,
    ),
  ];
}

/** Rota do gestor (PB12): painel de completude. */
function rotasDoGestor({ verificacoes }) {
  return [
    rota(
      'GET',
      '/api/painel',
      ({ consulta }) => ({
        dados: verificacoes.painel({
          de: consulta.get('de'),
          ate: consulta.get('ate'),
          especialidade: consulta.get('especialidade'),
        }),
      }),
      { perfil: PERFIS.GESTOR },
    ),
  ];
}

export function criarRotas(servicos) {
  return [...rotasPublicas(servicos), ...rotasDoMantenedor(servicos), ...rotasDoGestor(servicos)];
}
