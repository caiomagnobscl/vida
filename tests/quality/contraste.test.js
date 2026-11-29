/**
 * RNF007: contraste mínimo WCAG 2.2 AA para os pares realmente usados na interface: 4,5:1 para texto
 * e 3:1 para componentes (borda dos campos e indicador de foco — critério 1.4.11, M-09).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { RAIZ } from '../helpers/fabrica.js';

const canal = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminancia = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => canal(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contraste = (a, b) => {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
};

const PARES = [
  ['texto', 'fundo'],
  ['texto', 'superficie'],
  ['texto-suave', 'fundo'],
  ['texto-suave', 'superficie'],
  ['sobre-primaria', 'primaria'],
  ['primaria', 'superficie'],
  ['destaque', 'superficie'],
  ['obrigatoria-texto', 'obrigatoria-fundo'],
  ['disponivel-texto', 'disponivel-fundo'],
  ['pendencia-texto', 'pendencia-fundo'],
  ['ok-texto', 'ok-fundo'],
  ['aviso-texto', 'aviso-fundo'],
  // Área de gestão (gestao.css) e rodapé: link, botão de remover, título dos problemas, versão publicada.
  ['destaque', 'fundo'],
  ['pendencia-texto', 'superficie'],
  ['pendencia-texto', 'fundo'],
  ['ok-texto', 'superficie'],
];

/** Cor do limite de um componente contra cada fundo em que ele aparece (campo sobre a superfície e a página). */
const PARES_DE_COMPONENTE = [
  ['borda-campo', 'superficie'],
  ['borda-campo', 'fundo'],
  ['destaque', 'fundo'],
  ['destaque', 'superficie'],
  ['aviso-texto', 'fundo'],
  ['pendencia-texto', 'fundo'],
];

async function lerCores() {
  const css = await readFile(path.join(RAIZ, 'src', 'css', 'estilos.css'), 'utf8');
  return Object.fromEntries(
    [...css.matchAll(/--cor-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]),
  );
}

test('[RNF007,M-09] bordas de campo e indicador de foco têm contraste ≥ 3:1 (WCAG 1.4.11)', async () => {
  const cores = await lerCores();
  const abaixo = PARES_DE_COMPONENTE.map(([a, b]) => [a, b, contraste(cores[a], cores[b])]).filter(
    ([, , r]) => !(r >= 3),
  );
  assert.deepEqual(abaixo, [], 'pares abaixo de 3:1');
});

test('[RNF007,M-09] o CSS usa a borda de contraste suficiente nos campos de formulário', async () => {
  const css = await readFile(path.join(RAIZ, 'src', 'css', 'estilos.css'), 'utf8');
  const regra = css.match(/select,\s*input\[type='text'\]\s*\{[^}]*\}/)?.[0] ?? '';
  assert.match(regra, /border:\s*1px solid var\(--cor-borda-campo\)/);
});

test('[RNF007] todos os pares de cores usados têm contraste ≥ 4,5:1', async () => {
  const cores = await lerCores();
  const abaixo = PARES.map(([a, b]) => [a, b, contraste(cores[a], cores[b])]).filter(
    ([, , r]) => !(r >= 4.5),
  );
  assert.deepEqual(abaixo, [], 'pares abaixo de 4,5:1');
});

test('[RNF007] cálculo de contraste: preto/branco = 21:1 e iguais = 1:1', () => {
  assert.ok(Math.abs(contraste('#000000', '#ffffff') - 21) < 1e-9);
  assert.equal(contraste('#777777', '#777777'), 1);
});
