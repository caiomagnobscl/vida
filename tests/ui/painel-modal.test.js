/**
 * Painel de fundamentação como diálogo modal (M-08). Aqui se confere o contrato com o <dialog>:
 * abrir com showModal(), fechar por qualquer caminho limpa o conteúdo e devolve o foco a quem
 * abriu. O confinamento do foco, o fundo inerte e a tecla Escape são do navegador e são medidos
 * no Chromium por tests/e2e/navegador.e2e.js (o jsdom não os implementa).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAplicacao } from '../helpers/dom.js';

async function ateARelatorio() {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.digitarCid('R07.1');
  t.clicar('#btn-checklist');
  t.marcar('G1', 'G2', 'G3', 'G4');
  t.clicar('#btn-verificar');
  return t;
}

test('[M-08,RF010] o painel nasce fechado, fora do <main>, e é um <dialog> rotulado pelo título', async () => {
  const t = await montarAplicacao();
  const painel = t.$('#painel');
  assert.equal(painel.tagName, 'DIALOG');
  assert.equal(painel.open, false);
  assert.equal(painel.closest('main'), null, 'o diálogo não pode ficar dentro da área inertizada');
  assert.equal(painel.getAttribute('aria-labelledby'), 'painel-titulo');
});

test('[M-08] exibir() abre como modal, mostra o texto e põe o foco no botão Fechar', async () => {
  const t = await ateARelatorio();
  t.$('.bloco.pendencias .info').click();
  const painel = t.$('#painel');
  assert.equal(painel.abertoComoModal, true);
  assert.equal(t.$('#painel-titulo').textContent, 'Fundamentação');
  assert.match(painel.textContent, /p\. 32/);
  assert.equal(t.document.activeElement.id, 'painel-fechar');
});

test('[M-08] o botão Fechar fecha, limpa o conteúdo e devolve o foco ao botão "i" que abriu', async () => {
  const t = await ateARelatorio();
  const info = t.$('.bloco.pendencias .info');
  info.focus();
  info.click();
  t.clicar('#painel-fechar');
  assert.equal(t.$('#painel').open, false);
  assert.equal(t.$('#painel').childElementCount, 0, 'sem texto antigo para o próximo uso');
  assert.equal(t.document.activeElement, info);
});

test('[M-08] fechamento feito pelo navegador (Escape) tem o mesmo efeito que o botão Fechar', async () => {
  const t = await ateARelatorio();
  const info = t.$('.bloco.pendencias .info');
  info.focus();
  info.click();
  t.$('#painel').close(); // é o que o navegador faz ao receber Escape
  assert.equal(t.$('#painel').childElementCount, 0);
  assert.equal(t.document.activeElement, info);
});

test('[M-08] pedir outra fundamentação com o painel aberto troca o texto sem reabrir nem perder a origem', async () => {
  const t = await ateARelatorio();
  const info = t.$('.bloco.pendencias .info');
  info.focus();
  info.click();
  const primeiro = t.$('#painel pre').textContent;
  assert.doesNotThrow(() => t.app.painel.exibir('Outro trecho do protocolo'));
  assert.notEqual(t.$('#painel pre').textContent, primeiro);
  assert.equal(t.$$('#painel button').length, 1);
  t.clicar('#painel-fechar');
  assert.equal(t.document.activeElement, info, 'a origem é a de quando o painel abriu');
});

test('[M-08] fechar() sem painel aberto não faz nada', async () => {
  const t = await montarAplicacao();
  assert.doesNotThrow(() => t.app.painel.fechar());
  assert.equal(t.$('#painel').open, false);
});

test('[M-08] um "close" atrasado não apaga o painel que foi reaberto no meio', async () => {
  const t = await ateARelatorio();
  const info = t.$('.bloco.pendencias .info');
  info.focus();
  info.click();
  const dialogo = t.$('#painel');
  dialogo.close();
  t.app.painel.exibir('Texto novo'); // reaberto antes de o navegador entregar o evento "close" anterior
  dialogo.dispatchEvent(new t.dom.window.Event('close'));
  assert.equal(dialogo.open, true);
  assert.equal(t.$('#painel pre').textContent, 'Texto novo');
});
