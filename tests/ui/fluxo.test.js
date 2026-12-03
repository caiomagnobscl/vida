/** Testes de interface (jsdom): percorrem T1 → T2 → T3 → T4 como o usuário, via eventos DOM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAplicacao } from '../helpers/dom.js';
import { catalogoSinteticoBruto } from '../helpers/fabrica.js';
import { PRAZO_DE_REVOGACAO_MS, baixarTexto } from '../../src/js/views/dom.js';
import { Achado, RelatorioDeCompletude } from '../../src/js/models/relatorio.js';

test('[RF001] T1 oferece exatamente as duas especialidades do MVP e começa com foco no título', async () => {
  const t = await montarAplicacao();
  assert.deepEqual(
    t.$$('input[name="especialidade"]').map((r) => r.value),
    ['Cardiologia', 'Gastroenterologia'],
  );
  assert.equal(t.document.activeElement.id, 'titulo-selecao');
});

test('[RF008,RF002] CID válido libera o checklist com gerais + exigência da especialidade e selos de caráter', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.digitarCid('r07.1');
  assert.match(t.$('#status-cid').textContent, /CID reconhecido/);
  t.clicar('#btn-checklist');
  assert.equal(t.$('#titulo-checklist').textContent, 'Checklist — Cardiologia · R07.1');
  assert.equal(t.$$('.item').length, 6);
  assert.deepEqual(
    t.$$('.selo').map((s) => s.textContent),
    ['obrigatória', 'obrigatória', 'obrigatória', 'obrigatória', 'se disponível', 'obrigatória'],
  );
  assert.match(t.$$('.grupo h3').at(-1).textContent, /CAR-01 Dor torácica e precordialgia/);
});

test('[RF005,RF009,RF010,RF007,RN07] fluxo completo: pendência de ECG, fundamentação, exportação, correção e novo encaminhamento', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.digitarCid('R07.1');
  t.clicar('#btn-checklist');
  t.marcar('G1', 'G2', 'G3', 'G4');
  t.clicar('#btn-verificar');
  assert.equal(t.$('.situacao').textContent, 'Com pendências (1)');
  assert.match(t.$('.bloco.pendencias').textContent, /ECG/);
  assert.match(t.$('.bloco.recomendacoes').textContent, /Resultados de exames prévios/);
  assert.match(t.$('.alcance').textContent, /Não é autorização, aprovação nem priorização/);

  t.$('.bloco.pendencias .info').click();
  assert.equal(t.$('#painel').open, true);
  assert.match(t.$('#painel').textContent, /4ª edição \(2025\), p\. 32/);
  t.clicar('#painel-fechar');
  assert.equal(t.$('#painel').open, false);

  t.clicar('#btn-exportar');
  assert.equal(t.baixados[0].nome, 'relatorio-vida.txt');
  assert.match(t.baixados[0].texto, /COM PENDÊNCIAS \(1\)/);

  await t.clicarENavegar('#btn-corrigir');
  assert.equal(
    t.$$('.item input:checked').length,
    4,
    'declarações preservadas ao voltar para corrigir',
  );
  t.marcar('CAR-01.1');
  t.clicar('#btn-verificar');
  assert.equal(t.$('.situacao').textContent, 'Sem pendências');
  assert.equal(t.$$('.bloco.atendidos li').length, 5);

  await t.clicarENavegar('#btn-novo');
  assert.equal(t.$('#titulo-selecao').textContent, 'Novo encaminhamento');
  assert.equal(t.$$('input[name="especialidade"]:checked').length, 0);
});

test('[RF008] formato inválido mostra erro e não avança para o checklist', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.digitarCid('7X');
  assert.equal(t.$('#status-cid').className, 'status erro');
  assert.match(t.$('#status-cid').textContent, /Formato de CID inválido/);
  t.clicar('#btn-checklist');
  assert.equal(t.$('#titulo-checklist'), null);
});

test('[RF003,RN02] CID genérico: aviso na T1, checklist só com gerais e pendência CID_GENERICO no relatório', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.digitarCid('R68');
  assert.match(t.$('#status-cid').textContent, /CID genérico não aceito \(RN02\)/);
  t.clicar('#btn-checklist');
  assert.equal(t.$$('.item').length, 5);
  t.marcar('G1', 'G2', 'G3', 'G4', 'G5');
  t.clicar('#btn-verificar');
  assert.equal(t.$('.situacao').textContent, 'Com pendências (1)');
  t.$('.bloco.pendencias .info').click();
  assert.match(t.$('#painel').textContent, /p\. 17/);
});

test('[RF008] sem especialidade, a lista de CIDs fica desabilitada e a T1 orienta o usuário', async () => {
  const t = await montarAplicacao();
  assert.equal(t.$('#campo-indicacao').disabled, true);
  t.clicar('#btn-checklist');
  assert.match(t.$('#status-cid').textContent, /Selecione primeiro a especialidade/);
  assert.equal(t.$('#titulo-checklist'), null);
});

test('[RF008] trocar a especialidade refaz a lista de CIDs e limpa a escolha anterior', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.digitarCid('C26.9');
  assert.match(t.$('#status-cid').textContent, /Sem regra específica no catálogo piloto/);
  t.escolher('Gastroenterologia');
  assert.equal(t.$('#status-cid').textContent, '');
  assert.equal(t.$('#campo-indicacao').value, '');
  assert.equal(t.$('#campo-cid').closest('.campo').hidden, true);
  const valores = [...t.$$('#campo-indicacao option')].map((o) => o.value);
  assert.ok(valores.includes('C26.9') && !valores.includes('R07.1'));
});

test('[RF004,RN04] Gastroenterologia C26.9: grupo AO_MENOS_UM é sinalizado e uma colonoscopia resolve', async () => {
  const t = await montarAplicacao();
  t.escolher('Gastroenterologia');
  t.digitarCid('C26.9');
  t.clicar('#btn-checklist');
  assert.match(t.$('.nota').textContent, /Basta indicar um dos itens/);
  t.marcar('G1', 'G2', 'G3', 'G4', 'G5');
  t.clicar('#btn-verificar');
  assert.equal(t.$('.situacao').textContent, 'Com pendências (1)');
  await t.clicarENavegar('#btn-corrigir');
  t.marcar('GAS-01.3');
  t.clicar('#btn-verificar');
  assert.equal(t.$('.situacao').textContent, 'Sem pendências');
});

test('[RF007] download padrão: sem suporte a blob devolve false; com suporte cria e remove a âncora', async () => {
  const t = await montarAplicacao();
  assert.equal(baixarTexto(t.document, 'a.txt', 'x'), false);
  t.dom.window.URL.createObjectURL = () => 'blob:teste';
  t.dom.window.URL.revokeObjectURL = () => {};
  assert.equal(
    baixarTexto(t.document, 'a.txt', 'x', () => {}),
    true,
  );
  assert.equal(t.$('a[download]'), null);
});

test('[S-01,RF007] a URL do arquivo só é revogada depois do prazo, não logo após o click()', async () => {
  const t = await montarAplicacao();
  const revogadas = [];
  const agendadas = [];
  t.dom.window.URL.createObjectURL = () => 'blob:teste';
  t.dom.window.URL.revokeObjectURL = (u) => revogadas.push(u);
  let clicado = false;
  t.dom.window.HTMLAnchorElement.prototype.click = () => {
    clicado = true;
    assert.deepEqual(revogadas, [], 'no click a URL ainda tem de valer');
  };
  baixarTexto(t.document, 'a.txt', 'x', (funcao, ms) => agendadas.push({ funcao, ms }));
  assert.ok(clicado);
  assert.deepEqual(revogadas, [], 'logo depois do click também');
  assert.equal(agendadas.length, 1);
  assert.equal(agendadas[0].ms, PRAZO_DE_REVOGACAO_MS);
  assert.ok(PRAZO_DE_REVOGACAO_MS >= 1000, 'prazo de segundos, não de milissegundos');
  agendadas[0].funcao();
  assert.deepEqual(revogadas, ['blob:teste'], 'e não vaza: passado o prazo, é revogada');
});

test('[S-01] sem agendador injetado, usa o setTimeout da janela e não deixa a URL presa', async () => {
  const t = await montarAplicacao();
  const revogadas = [];
  const prazos = [];
  t.dom.window.URL.createObjectURL = () => 'blob:teste';
  t.dom.window.URL.revokeObjectURL = (u) => revogadas.push(u);
  t.dom.window.setTimeout = (funcao, ms) => prazos.push({ funcao, ms });
  baixarTexto(t.document, 'a.txt', 'x');
  assert.equal(prazos.length, 1);
  assert.equal(prazos[0].ms, PRAZO_DE_REVOGACAO_MS);
  prazos[0].funcao();
  assert.deepEqual(revogadas, ['blob:teste']);
});

const opcoesDaLista = (t) =>
  [...t.$$('#campo-indicacao option')].map((o) => [o.value, o.textContent]);

test('[RF008,RNF001] a lista de CIDs vem do catálogo: indicações agrupadas por regra, com a faixa expandida', async () => {
  const t = await montarAplicacao({ bruto: catalogoSinteticoBruto() });
  t.escolher('Alfa');
  const grupos = [...t.$$('#campo-indicacao optgroup')].map((g) => g.label);
  assert.deepEqual(grupos, [
    'ALF-1 — Indicação ALF-1',
    'ALF-2 — Indicação ALF-2',
    'ALF-3 — Indicação ALF-3',
  ]);
  const valores = opcoesDaLista(t).map(([v]) => v);
  for (const esperado of ['A10', 'A11.1', 'B20', 'B21', 'B22', 'C30', 'OUTRO']) {
    assert.ok(valores.includes(esperado), esperado);
  }
  assert.ok(!valores.includes('B23') && !valores.includes('D40'));
});

test('[RF008,RNF001] com o catálogo piloto, a lista de cada especialidade é a que o catálogo informa', async () => {
  const t = await montarAplicacao();
  for (const especialidade of t.controlador.catalogo.especialidades()) {
    t.escolher(especialidade);
    const doCatalogo = t.controlador.catalogo.opcoesDeCID(especialidade);
    assert.deepEqual(
      [...t.$$('#campo-indicacao optgroup')].map((g) => g.label),
      doCatalogo.map((g) => `${g.codigoDaRegra} — ${g.indicacao}`),
      especialidade,
    );
    assert.deepEqual(
      opcoesDaLista(t)
        .map(([v]) => v)
        .filter((v) => v !== '' && v !== 'OUTRO'),
      doCatalogo.flatMap((g) => g.opcoes.map((o) => o.codigo)),
      especialidade,
    );
  }
});

test('[RF008] escolher um CID na lista libera o checklist sem digitar', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.selecionarIndicacao('R07.1');
  assert.match(t.$('#status-cid').textContent, /CID reconhecido/);
  assert.equal(t.$('#campo-cid').closest('.campo').hidden, true);
  t.clicar('#btn-checklist');
  assert.equal(t.$('#titulo-checklist').textContent, 'Checklist — Cardiologia · R07.1');
});

test('[RF008,RN04] categoria com exceção: K27 aparece como “K27 e subcategorias (exceto K27.8)” e aplica GAS-02', async () => {
  const t = await montarAplicacao();
  t.escolher('Gastroenterologia');
  const k27 = opcoesDaLista(t).find(([v]) => v === 'K27');
  assert.equal(k27[1], 'K27 e subcategorias (exceto K27.8)');
  t.selecionarIndicacao('K27');
  t.clicar('#btn-checklist');
  assert.match(t.$$('.grupo h3').at(-1).textContent, /GAS-02 Úlcera péptica/);
});

test('[RF008,RN03] faixa expandida: escolher Q23 aplica CAR-03 e exige ECG e ECO', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.selecionarIndicacao('Q23');
  t.clicar('#btn-checklist');
  const itens = t.$$('.item label').map((l) => l.textContent.trim());
  assert.ok(itens.some((x) => x.includes('ECG')) && itens.some((x) => x.includes('ECO')));
});

test('[RF008] “Outro CID (digitar)” revela o campo com foco; sem escolha, “Ver checklist” orienta', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.clicar('#btn-checklist');
  assert.match(t.$('#status-cid').textContent, /Escolha a indicação \(CID\) na lista/);
  assert.equal(t.$('#titulo-checklist'), null);
  t.selecionarIndicacao('OUTRO');
  assert.equal(t.$('#campo-cid').closest('.campo').hidden, false);
  assert.equal(t.document.activeElement.id, 'campo-cid');
  t.selecionarIndicacao('R07.1');
  assert.equal(t.$('#campo-cid').closest('.campo').hidden, true);
});

test('[B-05,RN07] a T3 recusa um relatório sem situação calculada em vez de mostrar "Sem pendências"', async () => {
  const t = await montarAplicacao();
  const bloqueante = new Achado({
    tipo: 'EXIGENCIA_NAO_ATENDIDA',
    bloqueante: true,
    mensagem: 'm',
  });
  const relatorio = new RelatorioDeCompletude([bloqueante]);
  assert.throws(() => t.app.relatorio.exibir(relatorio, t.$('#app')), /não calculada/);
  assert.doesNotMatch(t.$('#app').textContent, /Sem pendências/);
});
