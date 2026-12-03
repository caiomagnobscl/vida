/**
 * Navegação e estado (M-11, B-02). Os botões Voltar/Avançar do navegador percorrem as telas pelo
 * histórico, sem dado do encaminhamento na URL nem no estado; ao voltar, a tela inicial mostra o
 * que já foi escolhido; F5 recomeça na primeira tela.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAplicacao } from '../helpers/dom.js';

const tituloAtual = (t) => t.$('main h2').id;
const marcados = (t) => t.$$('.item input:checked').map((c) => c.id);

async function ateOChecklist(t) {
  t.escolher('Cardiologia');
  t.digitarCid('R07.1');
  t.clicar('#btn-checklist');
}

async function ateORelatorio(t) {
  await ateOChecklist(t);
  t.marcar('G1', 'G2', 'G3', 'G4');
  t.clicar('#btn-verificar');
}

// ---------- M-11: histórico do navegador ----------

test('[M-11] cada tela é uma entrada do histórico com só o nome da etapa; a URL não muda', async () => {
  const t = await montarAplicacao();
  const { history, location } = t.dom.window;
  assert.deepEqual(history.state, { etapa: 'selecao' });
  assert.equal(history.length, 1);
  await ateOChecklist(t);
  assert.deepEqual(history.state, { etapa: 'checklist' });
  t.marcar('G1', 'G2', 'G3', 'G4');
  t.clicar('#btn-verificar');
  assert.deepEqual(history.state, { etapa: 'relatorio' });
  assert.equal(history.length, 3);
  assert.equal(location.href, 'http://localhost/', 'nenhum dado do encaminhamento na URL');
});

test('[M-11] Voltar do navegador: T3 → T2 → T1, e Avançar refaz o caminho com as marcas e o relatório', async () => {
  const t = await montarAplicacao();
  await ateORelatorio(t);
  const situacao = t.$('.situacao').textContent;
  await t.navegador(-1);
  assert.equal(tituloAtual(t), 'titulo-checklist');
  assert.deepEqual(marcados(t), ['chk-ITEM-G1', 'chk-ITEM-G2', 'chk-ITEM-G3', 'chk-ITEM-G4']);
  await t.navegador(-1);
  assert.equal(tituloAtual(t), 'titulo-selecao');
  await t.navegador(+1);
  assert.equal(tituloAtual(t), 'titulo-checklist');
  await t.navegador(+1);
  assert.equal(tituloAtual(t), 'titulo-relatorio');
  assert.equal(t.$('.situacao').textContent, situacao);
  assert.equal(t.document.activeElement.id, 'titulo-relatorio', 'o foco vai ao título da tela');
});

test('[M-11] os botões da tela usam o mesmo caminho do navegador (Voltar e Corrigir agora)', async () => {
  const t = await montarAplicacao();
  await ateORelatorio(t);
  const { history } = t.dom.window;
  await t.clicarENavegar('#btn-corrigir');
  assert.equal(tituloAtual(t), 'titulo-checklist');
  assert.equal(history.length, 3, 'voltar não cria entrada nova');
  await t.clicarENavegar('#btn-voltar');
  assert.equal(tituloAtual(t), 'titulo-selecao');
  assert.deepEqual(history.state, { etapa: 'selecao' });
});

test('[M-11] se o estado mudou, Avançar do navegador não mostra um relatório que deixou de valer', async () => {
  const t = await montarAplicacao();
  await ateORelatorio(t);
  await t.navegador(-1); // T2
  t.marcar('CAR-01.1'); // altera uma declaração: o relatório anterior fica inválido
  assert.equal(t.controlador.relatorio, null);
  await t.navegador(+1); // tenta T3
  assert.equal(tituloAtual(t), 'titulo-checklist', 'continua no checklist');
  assert.ok(marcados(t).includes('chk-ITEM-CAR-01.1'));
});

test('[M-11] Avançar até um checklist cujo CID foi trocado recua para a tela inicial', async () => {
  const t = await montarAplicacao();
  await ateOChecklist(t);
  await t.navegador(-1); // T1
  t.digitarCid('7X'); // CID com formato inválido
  await t.navegador(+1); // tenta T2
  assert.equal(tituloAtual(t), 'titulo-selecao');
});

test('[M-11] F5 recomeça na primeira tela, mesmo com uma entrada de outra etapa, e sem dados na URL', async () => {
  const t = await montarAplicacao({
    historicoInicial: [{ etapa: 'selecao' }, { etapa: 'checklist' }, { etapa: 'relatorio' }],
  });
  assert.equal(tituloAtual(t), 'titulo-selecao');
  assert.deepEqual(t.dom.window.history.state, { etapa: 'selecao' });
  assert.equal(t.$$('input[name="especialidade"]:checked').length, 0, 'nada restaurado');
  assert.equal(t.dom.window.location.href, 'http://localhost/');
});

test('[M-11] depois do F5, Voltar passa por entradas antigas sem mostrar tela sem estado', async () => {
  const t = await montarAplicacao({
    historicoInicial: [{ etapa: 'selecao' }, { etapa: 'checklist' }, { etapa: 'relatorio' }],
  });
  await t.navegador(-1); // entrada antiga do checklist: o estado não existe mais
  assert.equal(tituloAtual(t), 'titulo-selecao');
  assert.equal(t.$('#campo-indicacao').disabled, true);
  assert.equal(t.$$('.item').length, 0);
});

test('[M-11] Novo encaminhamento zera o estado e recolhe as entradas; Avançar não ressuscita o fluxo', async () => {
  const t = await montarAplicacao();
  await ateORelatorio(t);
  await t.clicarENavegar('#btn-novo');
  assert.equal(tituloAtual(t), 'titulo-selecao');
  assert.equal(t.controlador.estado(), 'Inicial');
  await t.navegador(+1);
  assert.equal(tituloAtual(t), 'titulo-selecao', 'a entrada de checklist ficou sem estado');
  assert.equal(t.$$('.item').length, 0);
});

test('[M-11] com o painel de fundamentação aberto, Voltar do navegador fecha o painel e troca a tela', async () => {
  const t = await montarAplicacao();
  await ateORelatorio(t);
  t.$('.bloco.pendencias .info').click();
  assert.equal(t.$('#painel').open, true);
  await t.navegador(-1);
  assert.equal(t.$('#painel').open, false);
  assert.equal(tituloAtual(t), 'titulo-checklist');
});

// ---------- B-02: a tela inicial se reconstrói a partir do estado ----------

test('[B-02] Voltar mostra a tela inicial com a especialidade, o CID e a mensagem que o usuário já tinha', async () => {
  const t = await montarAplicacao();
  await ateOChecklist(t); // R07.1 foi digitado, mas existe na lista de indicações
  await t.clicarENavegar('#btn-voltar');
  assert.equal(t.$('input[name="especialidade"]:checked').value, 'Cardiologia');
  assert.equal(
    t.$('#campo-indicacao').disabled,
    false,
    'lista habilitada, sem mensagem contraditória',
  );
  assert.equal(t.$('#campo-indicacao').value, 'R07.1', 'o CID aparece selecionado na lista');
  assert.equal(t.$('#campo-cid').closest('.campo').hidden, true);
  assert.match(t.$('#status-cid').textContent, /CID reconhecido/);
  assert.equal(t.document.activeElement.id, 'titulo-selecao');
});

test('[B-02] CID fora da lista volta em "Outro CID", com o código no campo e a mensagem de CID sem regra', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.digitarCid('c26.9');
  t.clicar('#btn-checklist');
  await t.clicarENavegar('#btn-voltar');
  assert.equal(t.$('#campo-indicacao').value, 'OUTRO');
  assert.equal(t.$('#campo-cid').closest('.campo').hidden, false);
  assert.equal(t.$('#campo-cid').value, 'C26.9');
  assert.match(t.$('#status-cid').textContent, /Sem regra específica/);
});

test('[B-02] CID escolhido na lista volta selecionado na lista, sem abrir o campo de digitação', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  const opcao = t.$$('#campo-indicacao option').find((o) => o.value && o.value !== 'OUTRO');
  t.selecionarIndicacao(opcao.value);
  t.clicar('#btn-checklist');
  await t.clicarENavegar('#btn-voltar');
  assert.equal(t.$('#campo-indicacao').value, opcao.value);
  assert.equal(t.$('#campo-cid').closest('.campo').hidden, true);
  assert.match(t.$('#status-cid').textContent, /CID reconhecido|Sem regra|genérico/);
});

test('[B-02] Voltar e "Ver checklist" de novo, sem mexer em nada, preservam as marcas', async () => {
  const t = await montarAplicacao();
  await ateOChecklist(t);
  t.marcar('G1', 'G2');
  await t.clicarENavegar('#btn-voltar');
  t.clicar('#btn-checklist');
  assert.deepEqual(marcados(t), ['chk-ITEM-G1', 'chk-ITEM-G2']);
});

test('[B-02] trocar o CID na mesma especialidade preserva as marcas das exigências em comum', async () => {
  const t = await montarAplicacao();
  await ateOChecklist(t);
  t.marcar('G1', 'G3', 'CAR-01.1');
  await t.clicarENavegar('#btn-voltar');
  t.digitarCid('I10'); // outro CID, sem regra específica: sobram só as exigências gerais
  t.clicar('#btn-checklist');
  assert.deepEqual(marcados(t), ['chk-ITEM-G1', 'chk-ITEM-G3']);
});

test('[B-02] trocar a especialidade zera as marcas', async () => {
  const t = await montarAplicacao();
  await ateOChecklist(t);
  t.marcar('G1', 'G2');
  await t.clicarENavegar('#btn-voltar');
  t.escolher('Gastroenterologia');
  assert.equal(t.$('#status-cid').textContent, '', 'mensagem limpa ao trocar de especialidade');
  t.digitarCid('K29.7');
  t.clicar('#btn-checklist');
  assert.deepEqual(marcados(t), []);
});

test('[B-02] CID genérico digitado volta com o aviso de CID genérico', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.digitarCid('R68');
  t.clicar('#btn-checklist');
  await t.clicarENavegar('#btn-voltar');
  assert.equal(t.$('#campo-cid').value, 'R68');
  assert.match(t.$('#status-cid').textContent, /CID genérico não aceito/);
});

test('[B-02] só a especialidade escolhida (sem CID) volta com a lista habilitada e nada selecionado', async () => {
  const t = await montarAplicacao();
  t.escolher('Gastroenterologia');
  t.dom.window.history.pushState({ etapa: 'selecao' }, ''); // outra entrada, mesma tela
  await t.navegador(-1);
  assert.equal(t.$('input[name="especialidade"]:checked').value, 'Gastroenterologia');
  assert.equal(t.$('#campo-indicacao').disabled, false);
  assert.equal(t.$('#campo-indicacao').value, '');
  assert.equal(t.$('#status-cid').textContent, '');
});

test('[B-02] Novo encaminhamento devolve a tela inicial limpa', async () => {
  const t = await montarAplicacao();
  await ateORelatorio(t);
  await t.clicarENavegar('#btn-novo');
  assert.equal(t.$$('input[name="especialidade"]:checked').length, 0);
  assert.equal(t.$('#campo-indicacao').disabled, true);
  assert.equal(t.$('#status-cid').textContent, '');
  assert.equal(t.$('#titulo-selecao').textContent, 'Novo encaminhamento');
});

test('[B-02] reconstruir a tela inicial não altera o estado do controlador', async () => {
  const t = await montarAplicacao();
  await ateORelatorio(t);
  const relatorio = t.controlador.relatorio;
  await t.navegador(-2);
  assert.equal(t.controlador.relatorio, relatorio, 'o relatório continua válido: nada mudou');
  assert.equal(t.controlador.encaminhamento.cid, 'R07.1');
});

test('[B-02] reiniciar() na tela inicial só redesenha a tela, sem mexer no histórico', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  const { history } = t.dom.window;
  const antes = history.length;
  t.app.reiniciar();
  assert.equal(t.$$('input[name="especialidade"]:checked').length, 0);
  assert.equal(history.length, antes);
  assert.equal(tituloAtual(t), 'titulo-selecao');
});
