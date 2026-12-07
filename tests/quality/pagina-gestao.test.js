/**
 * Contrato do gestao.html e do gestao.css que os testes de tela não alcançam: página sem
 * JavaScript, idioma, marca, favicon, caminho de volta ao verificador e nenhuma cor fora da paleta
 * verificada por contraste.test.js.
 * @req RNF007 RNF004
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { RAIZ } from '../helpers/fabrica.js';

const SRC = path.join(RAIZ, 'src');
const html = readFileSync(path.join(SRC, 'gestao.html'), 'utf8');
const { document } = new JSDOM(html).window;
const semComentarios = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

test('[RNF007] gestao.html: pt-BR, uma marca VIDA como h1 no cabeçalho e título próprio', () => {
  assert.equal(document.documentElement.lang, 'pt-BR');
  const titulos = document.querySelectorAll('h1');
  assert.equal(titulos.length, 1);
  assert.equal(titulos[0].textContent, 'VIDA');
  assert.ok(titulos[0].closest('header'));
  assert.match(document.title, /^VIDA — Gestão/);
  assert.ok(document.querySelector('meta[name="viewport"][content*="width=device-width"]'));
});

test('[B-12] gestao.html sem JavaScript: aviso no <noscript> e "Carregando…" escondido', () => {
  const aviso = document.querySelector('main noscript');
  assert.ok(aviso);
  assert.match(aviso.textContent, /precisa do JavaScript ativado/);
  const link = document.querySelector('head noscript link[rel="stylesheet"]');
  assert.ok(existsSync(path.join(SRC, link.getAttribute('href'))));
  assert.ok(document.querySelector('main #carregando'));
});

test('[B-12] gestao.html declara o favicon (data:) e carrega só CSS e JS do próprio site', () => {
  assert.match(document.querySelector('head link[rel="icon"]').getAttribute('href'), /^data:/);
  const recursos = [
    ...[...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.getAttribute('href')),
    ...[...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')),
  ];
  assert.deepEqual(recursos, [
    'css/estilos.css',
    'css/gestao.css',
    'css/sem-js.css',
    'js/gestao.js',
  ]);
  for (const recurso of recursos)
    assert.ok(existsSync(path.join(SRC, recurso)), `${recurso} não existe`);
  assert.equal(document.querySelector('script[src="js/gestao.js"]').type, 'module');
});

test('[RNF007] as duas páginas se ligam: verificador ↔ área de gestão', () => {
  assert.equal(document.querySelector('footer a').getAttribute('href'), './');
  const verificador = new JSDOM(readFileSync(path.join(SRC, 'index.html'), 'utf8')).window.document;
  assert.ok(verificador.querySelector('footer a[href="gestao.html"]'));
  assert.ok(document.getElementById('barra-usuario'), 'lugar do nome e do botão Sair');
  assert.ok(document.getElementById('info-versao'), 'ambiente e versão no rodapé');
});

test('[RNF007] gestao.css não cria cor nova: só var(--cor-*), já conferidas por contraste', () => {
  const css = semComentarios(readFileSync(path.join(SRC, 'css', 'gestao.css'), 'utf8'));
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, 'cor hexadecimal');
  assert.doesNotMatch(css, /\b(rgb|rgba|hsl|hsla|oklch|lab|lch)\s*\(/i, 'função de cor');
  const nomes = new Set([...css.matchAll(/var\(--cor-([\w-]+)\)/g)].map((m) => m[1]));
  const paleta = readFileSync(path.join(SRC, 'css', 'estilos.css'), 'utf8');
  const faltando = [...nomes].filter((n) => !new RegExp(`--cor-${n}:`).test(paleta));
  assert.deepEqual(faltando, [], 'cores usadas que não existem em estilos.css');
});

/** Declarações das regras CSS cujo seletor (numa lista separada por vírgula) é exatamente `seletor`. */
function declaracoesDe(css, seletor) {
  return [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .filter(([, seletores]) => seletores.split(',').some((s) => s.trim() === seletor))
    .map(([, , corpo]) => corpo)
    .join(';');
}

test('[RNF007] gestao.css: a grade do editor nunca é mais larga que a tela (vira uma coluna em 320 px)', () => {
  const css = semComentarios(readFileSync(path.join(SRC, 'css', 'gestao.css'), 'utf8'));
  const grade = declaracoesDe(css, '.grade');
  assert.match(grade, /display:\s*grid/);
  // Coluna mínima limitada à largura disponível: em 320 px sobra uma coluna só, sem rolagem lateral.
  assert.match(
    grade,
    /grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(min\([^,]+,\s*100%\),\s*1fr\)\)/,
  );
  assert.match(
    declaracoesDe(css, '.grade > *'),
    /min-width:\s*0/,
    'campo comprido não estica a coluna',
  );
  assert.match(
    declaracoesDe(css, '.rolagem'),
    /overflow-x:\s*auto/,
    'tabelas largas rolam dentro do bloco',
  );
});
