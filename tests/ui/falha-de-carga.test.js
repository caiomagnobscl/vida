/**
 * B-12: a falha ao carregar o catálogo é a tela que a pessoa vê quando algo dá errado; ela precisa
 * receber o foco (e assim ser lida pelo leitor de tela), dizer quantos erros ficaram de fora e
 * tratar o texto como texto.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { CarregadorCatalogo } from '../../src/js/controllers/carregador-catalogo.js';
import { CatalogoInvalidoError } from '../../src/js/models/erros.js';
import { LIMITE_DE_ERROS_EXIBIDOS, exibirFalhaDeCarga } from '../../src/js/views/falha-de-carga.js';

function pagina() {
  const dom = new JSDOM(
    '<!doctype html><body><main id="app" tabindex="-1"><p id="carregando">Carregando…</p></main>',
  );
  const { document } = dom.window;
  return { document, raiz: document.getElementById('app') };
}

const itens = (raiz) => [...raiz.querySelectorAll('li')].map((li) => li.textContent);

test('[B-12] a falha troca o "Carregando…" por um título que recebe o foco e pela lista de erros', () => {
  const { document, raiz } = pagina();
  exibirFalhaDeCarga(raiz, new CatalogoInvalidoError(['$.regras[0]: falta "codigo"']));
  assert.equal(raiz.querySelector('#carregando'), null);
  const titulo = raiz.querySelector('h2');
  assert.equal(titulo.textContent, 'Não foi possível carregar o catálogo de regras');
  assert.equal(document.activeElement, titulo, 'foco no título: o leitor de tela lê a falha');
  assert.deepEqual(itens(raiz), ['$.regras[0]: falta "codigo"']);
});

test('[B-12] depois do corte de erros diz quantos ficaram de fora (no singular e no plural)', () => {
  const erros = (n) => Array.from({ length: n }, (_, i) => `erro ${i + 1}`);
  const exibir = (n) => {
    const { raiz } = pagina();
    exibirFalhaDeCarga(raiz, new CatalogoInvalidoError(erros(n)));
    return itens(raiz);
  };
  assert.equal(LIMITE_DE_ERROS_EXIBIDOS, 5);
  assert.deepEqual(exibir(5), erros(5), 'cabendo todos, não há aviso de corte');
  assert.deepEqual(exibir(6), [...erros(5), '… e mais 1 erro.']);
  assert.deepEqual(exibir(9), [...erros(5), '… e mais 4 erros.']);
});

test('[B-12] erro que não é do catálogo (rede, HTTP) mostra a própria mensagem', () => {
  const { raiz } = pagina();
  exibirFalhaDeCarga(raiz, new Error('HTTP 404 ao ler dados/catalogo-piloto.json'));
  assert.deepEqual(itens(raiz), ['HTTP 404 ao ler dados/catalogo-piloto.json']);
});

test('[B-12] o texto do erro é texto: marcação dentro dele não vira elemento', () => {
  const { raiz } = pagina();
  exibirFalhaDeCarga(raiz, new Error('<img src=x onerror=alert(1)> & <b>negrito</b>'));
  assert.equal(raiz.querySelector('img, b'), null);
  assert.equal(itens(raiz)[0], '<img src=x onerror=alert(1)> & <b>negrito</b>');
});

test('[B-12,RF011] com um catálogo de verdade inválido, a tela lista os erros do esquema', async () => {
  const carregador = new CarregadorCatalogo(async () => JSON.stringify({ versao: '1.0.0' }));
  const erro = await carregador.carregar('x.json').catch((e) => e);
  assert.ok(erro instanceof CatalogoInvalidoError);
  const { raiz } = pagina();
  exibirFalhaDeCarga(raiz, erro);
  assert.ok(itens(raiz).length >= 1);
  assert.ok(itens(raiz).every((t) => t.length > 0));
});
