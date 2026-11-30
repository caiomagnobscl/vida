/**
 * Contrato do index.html que nenhum teste de tela alcança, porque os testes de tela rodam com o
 * JavaScript ligado: o que a pessoa vê com ele desligado e como a página se apresenta ao navegador.
 * @req RNF007 RNF004
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { RAIZ } from '../helpers/fabrica.js';

const SRC = path.join(RAIZ, 'src');
const html = readFileSync(path.join(SRC, 'index.html'), 'utf8');
const { document } = new JSDOM(html).window;

test('[B-12] sem JavaScript: o <noscript> explica o que fazer e o "Carregando…" é escondido', () => {
  const aviso = document.querySelector('main noscript');
  assert.ok(aviso, 'a página precisa de <noscript> dentro do main');
  assert.match(aviso.textContent, /precisa do JavaScript ativado/);
  assert.match(aviso.textContent, /recarregue/i);
  // Com o JS desligado, um <link> dentro de <noscript> no <head> é aplicado; a CSP só permite 'self'.
  const link = document.querySelector('head noscript link[rel="stylesheet"]');
  assert.ok(link, 'folha de estilo condicional no <head>');
  const arquivo = path.join(SRC, link.getAttribute('href'));
  assert.ok(existsSync(arquivo), `${link.getAttribute('href')} não existe`);
  assert.match(
    readFileSync(arquivo, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
    /#carregando\s*\{\s*display:\s*none/,
  );
  assert.ok(document.querySelector('main #carregando'), 'o texto escondido existe e tem esse id');
});

test('[B-12] o favicon é declarado (data:), então o navegador não pede /favicon.ico e recebe 404', () => {
  const icone = document.querySelector('head link[rel="icon"]');
  assert.ok(icone);
  assert.match(icone.getAttribute('href'), /^data:/);
  const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  assert.match(csp, /img-src[^;]*\bdata:/, 'a CSP precisa permitir data: em img-src');
});

test('[B-10] a marca é o título principal da página e o idioma é pt-BR', () => {
  assert.equal(document.documentElement.lang, 'pt-BR');
  const titulos = document.querySelectorAll('h1');
  assert.equal(titulos.length, 1);
  assert.equal(titulos[0].textContent, 'VIDA');
  assert.ok(titulos[0].closest('header'));
});
