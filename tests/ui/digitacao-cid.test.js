/**
 * B-01: o CID digitado só é avaliado ao sair do campo (ou ao pedir o checklist). Antes, cada tecla
 * disparava a avaliação, e quem digitava R07.1 via erro, erro, "sem regra" (em "R07"), erro e só
 * então "ok" — ruído na tela e na região viva (role="status") que o leitor de tela anuncia.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAplicacao } from '../helpers/dom.js';

const ESCREVER_R071 = ['R', 'R0', 'R07', 'R07.', 'R07.1'];

async function comCampoAberto() {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.selecionarIndicacao('OUTRO');
  return t;
}

test('[B-01] digitando, nenhuma mensagem aparece: só o texto final é avaliado', async () => {
  const t = await comCampoAberto();
  const vistas = [];
  for (const parcial of ESCREVER_R071) {
    t.digitarSemSair(parcial);
    vistas.push(t.$('#status-cid').textContent);
  }
  assert.deepEqual(vistas, ['', '', '', '', ''], 'nem erro de formato, nem "sem regra" em "R07"');
  assert.equal(t.$('#status-cid').className, '');
});

test('[B-01] o estado do controlador acompanha o texto mesmo sem mensagem', async () => {
  const t = await comCampoAberto();
  t.digitarSemSair('R07.1');
  assert.equal(t.controlador.encaminhamento.cid, 'R07.1');
  assert.equal(t.controlador.etapaMaxima(), 'checklist');
  t.digitarSemSair('R07.');
  assert.equal(t.controlador.encaminhamento.cid, null, 'texto incompleto não é um CID');
  assert.equal(t.controlador.etapaMaxima(), 'selecao');
});

test('[B-01] ao sair do campo, o resultado aparece uma vez (ok, aviso ou erro)', async () => {
  const t = await comCampoAberto();
  t.digitarCid('R07.1');
  assert.match(t.$('#status-cid').textContent, /CID reconhecido/);
  assert.match(t.$('#status-cid').className, /\bok\b/);
  t.digitarCid('R07.');
  assert.match(t.$('#status-cid').textContent, /Formato de CID inválido/);
  assert.match(t.$('#status-cid').className, /\berro\b/);
  t.digitarCid('K29.7');
  assert.match(t.$('#status-cid').className, /\baviso\b/, 'CID sem regra para a especialidade');
});

test('[B-01] editar o texto apaga a mensagem antiga, que já não vale para o que está no campo', async () => {
  const t = await comCampoAberto();
  t.digitarCid('R07.1');
  assert.match(t.$('#status-cid').textContent, /CID reconhecido/);
  t.digitarSemSair('R07.');
  assert.equal(
    t.$('#status-cid').textContent,
    '',
    'sem "CID reconhecido" para um texto incompleto',
  );
});

test('[B-01] "Ver checklist" sem ter saído do campo avalia o texto e barra formato inválido', async () => {
  const t = await comCampoAberto();
  t.digitarSemSair('7X');
  assert.equal(t.$('#status-cid').textContent, '', 'ainda no campo: nada dito');
  t.clicar('#btn-checklist');
  assert.match(t.$('#status-cid').textContent, /Formato de CID inválido/);
  assert.ok(t.$('#titulo-selecao'), 'continua na T1');
  assert.equal(t.$('#titulo-checklist'), null);
});

test('[B-01] "Ver checklist" sem ter saído do campo avança com um CID válido', async () => {
  const t = await comCampoAberto();
  t.digitarSemSair('R07.1');
  t.clicar('#btn-checklist');
  assert.equal(t.$('#titulo-checklist').textContent, 'Checklist — Cardiologia · R07.1');
});

test('[B-01] apertar o mouse em "Ver checklist" não tira o foco do campo de CID', async () => {
  // Regressão achada no Chromium: sem isto, o primeiro clique depois de digitar se perdia, porque
  // a mensagem exibida ao sair do campo empurrava o botão entre o apertar e o soltar do mouse
  // (o clique real está em tests/e2e/navegador.e2e.js; o jsdom não calcula layout).
  const t = await comCampoAberto();
  const aperto = new t.dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true });
  t.$('#btn-checklist').dispatchEvent(aperto);
  assert.equal(aperto.defaultPrevented, true);
});

test('[B-01] a lista de CIDs continua avaliando na hora: é uma escolha, não uma digitação', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.selecionarIndicacao('R07.1');
  assert.match(t.$('#status-cid').textContent, /CID reconhecido/);
});
