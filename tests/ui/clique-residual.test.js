/**
 * M-01: o segundo clique de um duplo clique cai sobre a tela que acabou de aparecer. Nos testes o
 * tempo é manual: `passar(ms)` avança o relógio e nada espera de verdade.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAplicacao, relogioManual } from '../helpers/dom.js';
import { JANELA_DE_CLIQUE_RESIDUAL_MS } from '../../src/js/app.js';

async function ateOChecklist() {
  const relogio = relogioManual();
  const t = await montarAplicacao({ relogio: relogio.agora });
  t.escolher('Cardiologia');
  t.digitarCid('R07.1');
  return { t, relogio };
}

const marcados = (t) => t.$$('.item input:checked').length;

test('[M-01] a janela de clique residual é de 300 ms', () => {
  assert.equal(JANELA_DE_CLIQUE_RESIDUAL_MS, 300);
});

test('[M-01] duplo clique em "Ver checklist" não marca o item que ficou sob o cursor', async () => {
  const { t, relogio } = await ateOChecklist();
  t.clicar('#btn-checklist'); // 1º clique: troca de tela
  relogio.passar(80); // 2º clique do duplo clique, já sobre a tela nova
  t.$('#chk-ITEM-G4').click();
  assert.equal(marcados(t), 0, 'nenhuma caixa marcada na tela');
  assert.equal(
    t.controlador.encaminhamento.itens.filter((i) => i.atendido).length,
    0,
    'nenhuma declaração registrada no encaminhamento',
  );
});

test('[M-01] o mesmo vale para o clique no texto do item (label) e no botão "i"', async () => {
  const { t, relogio } = await ateOChecklist();
  t.clicar('#btn-checklist');
  relogio.passar(80);
  t.$('label[for="chk-ITEM-G2"]').click();
  t.$('.item .info').click();
  assert.equal(marcados(t), 0);
  assert.equal(t.$('#painel').open, false, 'o painel de fundamentação também não abre');
});

test('[M-01] passada a janela, o clique volta a funcionar normalmente', async () => {
  const { t, relogio } = await ateOChecklist();
  t.clicar('#btn-checklist');
  relogio.passar(JANELA_DE_CLIQUE_RESIDUAL_MS - 1);
  t.$('#chk-ITEM-G4').click();
  assert.equal(marcados(t), 0, 'aos 299 ms ainda é clique residual');
  relogio.passar(1);
  t.$('#chk-ITEM-G4').click();
  assert.equal(marcados(t), 1, 'aos 300 ms é uma ação deliberada');
  assert.equal(t.controlador.encaminhamento.itens.filter((i) => i.atendido).length, 1);
});

test('[M-01] duplo clique em "Verificar completude" não aciona os botões do relatório', async () => {
  const { t, relogio } = await ateOChecklist();
  t.clicar('#btn-checklist');
  relogio.passar(1000);
  t.marcar('G1', 'G2', 'G3', 'G4');
  t.clicar('#btn-verificar');
  relogio.passar(80);
  for (const botao of ['#btn-exportar', '#btn-corrigir', '#btn-novo']) t.clicar(botao);
  await t.assentar();
  assert.equal(t.baixados.length, 0, 'nenhum .txt baixado sem pedido');
  assert.ok(t.$('#titulo-relatorio'), 'continua no relatório');
});

test('[M-01] duplo clique em "Voltar" não troca a especialidade que a tela inicial restaurou', async () => {
  const { t, relogio } = await ateOChecklist();
  t.clicar('#btn-checklist');
  relogio.passar(1000);
  await t.clicarENavegar('#btn-voltar'); // volta para a T1, com Cardiologia ainda marcada
  const marcada = () => t.$('input[name="especialidade"]:checked').value;
  assert.equal(marcada(), 'Cardiologia');
  relogio.passar(80);
  t.escolher('Gastroenterologia'); // 2º clique do duplo clique
  assert.equal(marcada(), 'Cardiologia');
  relogio.passar(JANELA_DE_CLIQUE_RESIDUAL_MS);
  t.escolher('Gastroenterologia');
  assert.equal(marcada(), 'Gastroenterologia');
});

test('[M-01] a primeira tela não tem janela: o usuário pode agir logo que a página carrega', async () => {
  const relogio = relogioManual();
  const t = await montarAplicacao({ relogio: relogio.agora });
  t.escolher('Cardiologia');
  assert.equal(t.$$('input[name="especialidade"]:checked').length, 1);
});

test('[M-01] se o relógio recuar, o clique passa (falha aberta: nunca trava a tela)', async () => {
  const { t, relogio } = await ateOChecklist();
  relogio.passar(5000);
  t.clicar('#btn-checklist');
  relogio.passar(-3000); // ajuste do relógio do sistema
  t.$('#chk-ITEM-G4').click();
  assert.equal(marcados(t), 1);
});
