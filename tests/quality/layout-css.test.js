/**
 * Contrato de CSS do reflow a 320 px (B-09, WCAG 1.4.10). O jsdom não calcula layout; a medição
 * real (nenhum elemento além da borda do cartão, de 320 a 390 px) está em
 * tests/e2e/navegador.e2e.js e roda no Chromium. Este teste só impede que as declarações que a sustentam sumam sem querer.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { RAIZ } from '../helpers/fabrica.js';

/** Declarações de todas as regras cujo seletor (de uma lista separada por vírgula) é exatamente o dado. */
function declaracoes(css, seletor) {
  const semComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...semComentarios.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, seletores]) =>
      seletores
        .split(',')
        .map((s) => s.trim())
        .includes(seletor),
    )
    .map(([, , corpo]) => corpo)
    .join('\n');
}

test('[RNF007,B-09] o item do checklist pode quebrar linha e o texto pode encolher', async () => {
  const css = await readFile(path.join(RAIZ, 'src', 'css', 'estilos.css'), 'utf8');
  assert.match(declaracoes(css, '.item'), /flex-wrap:\s*wrap/);
  const texto = declaracoes(css, '.item label');
  assert.match(texto, /min-width:\s*0/);
  assert.match(texto, /overflow-wrap:\s*break-word/);
});

test('[RNF007,B-09] selo e botão "i" não encolhem (o botão fica inteiro dentro do cartão)', async () => {
  const css = await readFile(path.join(RAIZ, 'src', 'css', 'estilos.css'), 'utf8');
  assert.match(declaracoes(css, '.item button.info'), /flex-shrink:\s*0/);
  assert.match(declaracoes(css, '.item .selo'), /flex-shrink:\s*0/);
});
