/**
 * Utilidades HTTP sem dependência externa: cabeçalhos de segurança, respostas JSON, leitura do
 * corpo com limite de tamanho e cookies.
 */
import { ErroDeServico, requisicaoInvalida } from '../servicos/erros.js';

/**
 * A mesma política do <meta> das páginas, mais o que só funciona em cabeçalho: frame-ancestors
 * (ninguém embute o VIDA num iframe).
 */
export const POLITICA_DE_CONTEUDO = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export const CABECALHOS_DE_SEGURANCA = Object.freeze({
  'Content-Security-Policy': POLITICA_DE_CONTEUDO,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
});

export const NOME_DO_COOKIE = 'vida_sessao';

export function responderJson(res, status, dados, cabecalhos = {}) {
  const corpo = status === 204 ? '' : JSON.stringify(dados ?? {});
  res.writeHead(status, {
    ...CABECALHOS_DE_SEGURANCA,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(corpo),
    ...cabecalhos,
  });
  res.end(corpo);
}

export function responderTexto(res, status, texto, cabecalhos = {}) {
  res.writeHead(status, {
    ...CABECALHOS_DE_SEGURANCA,
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(texto),
    ...cabecalhos,
  });
  res.end(texto);
}

const muitoGrande = (limite) =>
  new ErroDeServico(413, `O corpo da requisição passa do limite de ${limite} bytes.`);

/** Lê o corpo JSON, recusando o que passa de `limite` bytes, o que não é JSON e o JSON malformado. */
export function lerCorpoJson(req, limite) {
  const tipo = String(req.headers['content-type'] ?? '');
  if (!/^application\/json(\s*;|$)/i.test(tipo)) {
    return Promise.reject(new ErroDeServico(415, 'Envie o corpo como application/json.'));
  }
  const declarado = Number(req.headers['content-length']);
  if (Number.isFinite(declarado) && declarado > limite) {
    req.resume();
    return Promise.reject(muitoGrande(limite));
  }
  return new Promise((resolve, reject) => {
    const partes = [];
    let total = 0;
    let excedeu = false;
    req.on('data', (parte) => {
      total += parte.length;
      if (total > limite) excedeu = true;
      if (!excedeu) partes.push(parte);
    });
    req.on('error', reject);
    req.on('end', () => {
      if (excedeu) return reject(muitoGrande(limite));
      const texto = Buffer.concat(partes).toString('utf8');
      if (texto.trim() === '') return reject(requisicaoInvalida('Corpo da requisição vazio.'));
      try {
        return resolve(JSON.parse(texto));
      } catch {
        return reject(requisicaoInvalida('O corpo da requisição não é um JSON válido.'));
      }
    });
  });
}

export function lerCookies(req) {
  const cookies = new Map();
  for (const parte of String(req.headers.cookie ?? '').split(';')) {
    const i = parte.indexOf('=');
    if (i > 0) cookies.set(parte.slice(0, i).trim(), parte.slice(i + 1).trim());
  }
  return cookies;
}

/** Cookie da sessão: inacessível ao JavaScript da página (HttpOnly) e só no próprio site (Strict). */
export function cookieDeSessao(token, maxAgeSegundos) {
  return `${NOME_DO_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSegundos}`;
}

export const cookieApagado = () => cookieDeSessao('', 0);

/**
 * Proteção contra requisição forjada por outro site (CSRF), além do cookie SameSite=Strict:
 * pedido que muda dados só é aceito se vier da própria origem.
 */
export function origemPermitida(req) {
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && !['same-origin', 'none'].includes(site)) return false;
  const origem = req.headers.origin;
  return origem === undefined || origem === `http://${req.headers.host}`;
}
