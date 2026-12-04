/**
 * Tela da falha ao carregar o catálogo (RF011): diz o que houve, até quantos erros couberem, e leva
 * o foco ao título como as demais telas, para quem usa teclado ou leitor de tela perceber a troca.
 * @req RF011 RNF007
 */
import { el } from './dom.js';

export const LIMITE_DE_ERROS_EXIBIDOS = 5;

export function exibirFalhaDeCarga(raiz, erro) {
  const d = raiz.ownerDocument;
  const erros = erro.erros ?? [erro.message];
  const omitidos = erros.length - LIMITE_DE_ERROS_EXIBIDOS;
  const titulo = el(
    d,
    'h2',
    { id: 'titulo-falha', tabindex: -1 },
    'Não foi possível carregar o catálogo de regras',
  );
  const lista = el(
    d,
    'ul',
    {},
    ...erros.slice(0, LIMITE_DE_ERROS_EXIBIDOS).map((texto) => el(d, 'li', {}, texto)),
    omitidos > 0
      ? el(d, 'li', {}, `… e mais ${omitidos} ${omitidos === 1 ? 'erro' : 'erros'}.`)
      : null,
  );
  raiz.replaceChildren(titulo, lista);
  titulo.focus();
}
