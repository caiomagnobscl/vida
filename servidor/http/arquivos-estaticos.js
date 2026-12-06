/**
 * Entrega os arquivos de src/ (páginas, estilos e módulos JavaScript). Só GET e HEAD, só extensões
 * conhecidas, nada fora de src/ e nada que comece com ponto — inclusive "..", em qualquer grafia.
 */
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { CABECALHOS_DE_SEGURANCA, responderTexto } from './protocolo-http.js';

const TIPOS = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
});

const naoEncontrado = (res) => responderTexto(res, 404, 'Não encontrado.');

/** Segmentos do caminho pedido, ou null se o caminho não é aceitável. */
function segmentosSeguros(caminhoDaUrl) {
  let caminho;
  try {
    caminho = decodeURIComponent(caminhoDaUrl);
  } catch {
    return null;
  }
  if (caminho === '/') caminho = '/index.html';
  const segmentos = caminho.split('/').filter((s) => s !== '');
  const proibido = (s) => s.startsWith('.') || /[\\:\0]/.test(s);
  if (segmentos.length === 0 || segmentos.some(proibido)) return null;
  return segmentos;
}

export async function servirArquivo(req, res, raiz, caminhoDaUrl) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return responderTexto(res, 405, 'Método não permitido.', { Allow: 'GET, HEAD' });
  }
  const segmentos = segmentosSeguros(caminhoDaUrl);
  if (!segmentos) return naoEncontrado(res);
  const alvo = path.join(raiz, ...segmentos);
  const relativo = path.relative(raiz, alvo);
  if (relativo.startsWith('..') || path.isAbsolute(relativo)) return naoEncontrado(res);
  const tipo = TIPOS[path.extname(alvo).toLowerCase()];
  if (!tipo) return naoEncontrado(res);
  const info = await stat(alvo).catch(() => null);
  if (!info?.isFile()) return naoEncontrado(res);
  const conteudo = await readFile(alvo);
  res.writeHead(200, {
    ...CABECALHOS_DE_SEGURANCA,
    'Content-Type': tipo,
    'Content-Length': conteudo.length,
    'Cache-Control': 'no-cache',
  });
  res.end(req.method === 'HEAD' ? undefined : conteudo);
  return undefined;
}
