/**
 * Senhas e tokens de sessão. A senha nunca é guardada: só o hash scrypt com sal aleatório.
 * O token da sessão vai só no cookie; o banco guarda o SHA-256 dele.
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const TAMANHO = 64;
const PARAMETROS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function gerarHashDeSenha(senha, sal = randomBytes(16).toString('hex')) {
  return { sal, hash: scryptSync(senha, sal, TAMANHO, PARAMETROS).toString('hex') };
}

/** Comparação em tempo constante: o tempo da resposta não revela quantos bytes coincidiram. */
export function conferirSenha(senha, sal, hash) {
  const calculado = scryptSync(senha, sal, TAMANHO, PARAMETROS);
  const esperado = Buffer.from(hash, 'hex');
  return esperado.length === calculado.length && timingSafeEqual(calculado, esperado);
}

export const novoToken = () => randomBytes(32).toString('base64url');

export const hashDoToken = (token) => createHash('sha256').update(token).digest('hex');
