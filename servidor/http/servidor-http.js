/**
 * Servidor HTTP do VIDA (node:http): /api/* vai para as rotas; o resto, para os arquivos de src/.
 * Erros dos casos de uso viram a resposta JSON com o código certo; erro inesperado vira 500 sem
 * expor detalhes (que ficam só no registro do servidor).
 */
import http from 'node:http';
import { servirArquivo } from './arquivos-estaticos.js';
import {
  NOME_DO_COOKIE,
  lerCookies,
  lerCorpoJson,
  origemPermitida,
  responderJson,
} from './protocolo-http.js';
import { ErroDeServico, naoAutenticado, naoEncontrado, proibido } from '../servicos/erros.js';

const MUDAM_DADOS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);
const COM_CORPO = new Set(['POST', 'PUT']);

function responderErro(res, erro, registrarErro) {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  if (erro instanceof ErroDeServico) {
    const dados = { erro: erro.message };
    if (erro.erros.length > 0) dados.erros = erro.erros;
    const extra = erro.allow ? { Allow: erro.allow } : {};
    responderJson(res, erro.status, dados, extra);
    return;
  }
  registrarErro(erro);
  responderJson(res, 500, { erro: 'Erro interno do servidor.' });
}

/** Rota do caminho e do método pedidos; 404 se o caminho não existe, 405 (com Allow) se o método não serve. */
function escolherRota(rotas, metodo, caminho) {
  const candidatas = rotas.filter((r) => r.casa(caminho) !== null);
  if (candidatas.length === 0) throw naoEncontrado('Rota inexistente.');
  const rota = candidatas.find((r) => r.metodo === metodo);
  if (rota) return rota;
  const erro = new ErroDeServico(405, 'Método não permitido nesta rota.');
  erro.allow = candidatas.map((r) => r.metodo).join(', ');
  throw erro;
}

/** CSRF: pedido que muda dados precisa vir do próprio VIDA. */
function exigirOrigemPropria(req) {
  if (MUDAM_DADOS.has(req.method) && !origemPermitida(req)) {
    throw proibido('Pedido recusado: a origem não é o próprio VIDA.');
  }
}

function exigirPerfil(rota, usuario) {
  if (!rota.perfil) return;
  if (!usuario) throw naoAutenticado();
  if (usuario.perfil !== rota.perfil) throw proibido();
}

export function criarServidorHttp({
  rotas,
  raizEstatica,
  autenticacao,
  registrarErro = console.error,
}) {
  async function atenderApi(req, res, url) {
    const rota = escolherRota(rotas, req.method, url.pathname);
    exigirOrigemPropria(req);
    const corpo = COM_CORPO.has(req.method) ? await lerCorpoJson(req, rota.limite) : null;
    const token = lerCookies(req).get(NOME_DO_COOKIE) ?? null;
    const usuario = token ? autenticacao.usuarioDaSessao(token) : null;
    exigirPerfil(rota, usuario);
    const resposta = await rota.atender({
      corpo,
      params: rota.casa(url.pathname),
      consulta: url.searchParams,
      usuario,
      token,
      ip: req.socket.remoteAddress ?? 'desconhecido',
    });
    const cabecalhos = resposta.cookie ? { 'Set-Cookie': resposta.cookie } : {};
    responderJson(res, resposta.status ?? 200, resposta.dados, cabecalhos);
  }

  async function atender(req, res) {
    const url = new URL(req.url, 'http://vida.local');
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      await atenderApi(req, res, url);
      return;
    }
    await servirArquivo(req, res, raizEstatica, url.pathname);
  }

  return http.createServer((req, res) => {
    atender(req, res).catch((erro) => responderErro(res, erro, registrarErro));
  });
}
