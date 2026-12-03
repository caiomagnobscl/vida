/**
 * A-01, B-03 e M-04 na interface: a regra provisória e a regra sem exigência própria aparecem em
 * T1, T2, T3 e no painel; a nota "basta um" e o selo valem por grupo, não pela regra inteira.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAplicacao } from '../helpers/dom.js';
import { catalogoSinteticoBruto } from '../helpers/fabrica.js';

const textos = (lista) => lista.map((n) => n.textContent.trim());

test('[A-01,B-03] T1: CID de regra provisória avisa; CID sem exigência própria explica; o resto não muda', async () => {
  const t = await montarAplicacao();
  t.escolher('Gastroenterologia');
  t.selecionarIndicacao('C26.9');
  assert.equal(t.$('#status-cid').className, 'status aviso');
  assert.match(
    t.$('#status-cid').textContent,
    /CID reconhecido: as regras da especialidade serão aplicadas\. Atenção: interpretação provisória em GAS-01, ainda não confirmada com a regulação\./,
  );
  t.selecionarIndicacao('K29');
  assert.equal(t.$('#status-cid').className, 'status ok');
  assert.match(t.$('#status-cid').textContent, /O protocolo não lista exigência específica/);
  assert.doesNotMatch(t.$('#status-cid').textContent, /as regras da especialidade serão aplicadas/);
  t.escolher('Cardiologia');
  t.selecionarIndicacao('R07.1');
  assert.equal(
    t.$('#status-cid').textContent,
    'CID reconhecido: as regras da especialidade serão aplicadas.',
  );
});

test('[A-01] T2: a regra provisória mostra selo e observação; as demais não', async () => {
  const t = await montarAplicacao();
  t.escolher('Gastroenterologia');
  t.selecionarIndicacao('C26.9');
  t.clicar('#btn-checklist');
  const secoes = t.$$('.grupo');
  assert.equal(secoes.length, 2);
  assert.equal(secoes[0].querySelector('.selo.provisoria'), null, 'regra geral sem selo');
  assert.equal(secoes[0].querySelector('.aviso-regra'), null);
  assert.equal(
    secoes[1].querySelector('h3 .selo.provisoria').textContent,
    'interpretação provisória',
  );
  assert.match(secoes[1].querySelector('.aviso-regra').textContent, /HIPÓTESE A VALIDAR/);
  assert.match(
    secoes[1].querySelector('h3').textContent,
    /GAS-01 Neoplasias malignas interpretação/,
  );
});

test('[B-03] T2: indicação sem exigência própria (GAS-03) tem seção explicando; só as gerais têm itens', async () => {
  const t = await montarAplicacao();
  t.escolher('Gastroenterologia');
  t.selecionarIndicacao('K29');
  t.clicar('#btn-checklist');
  assert.equal(t.$$('.item').length, 5, 'apenas as exigências gerais');
  const secao = t.$$('.grupo').at(-1);
  assert.match(secao.querySelector('h3').textContent, /GAS-03 .* \(sem exigência específica\)/);
  assert.match(
    secao.querySelector('.aviso-regra').textContent,
    /não lista pré-requisito específico/,
  );
  assert.equal(secao.querySelectorAll('li').length, 0);
});

test('[M-04] T2: nota "basta um" e selo "um dos itens" valem só para o grupo AO_MENOS_UM', async () => {
  const t = await montarAplicacao();
  t.escolher('Gastroenterologia');
  t.selecionarIndicacao('C26.9');
  t.clicar('#btn-checklist');
  const gas01 = t.$$('.grupo').at(-1);
  assert.equal(gas01.querySelectorAll('.nota').length, 1);
  assert.deepEqual(textos([...gas01.querySelectorAll('.selo:not(.provisoria)')]), [
    'um dos itens',
    'um dos itens',
    'um dos itens',
    'um dos itens',
  ]);
  const gerais = t.$$('.grupo')[0];
  assert.equal(gerais.querySelectorAll('.nota').length, 0);
  assert.deepEqual(textos([...gerais.querySelectorAll('.selo')]), [
    'obrigatória',
    'obrigatória',
    'obrigatória',
    'obrigatória',
    'se disponível',
  ]);
});

test('[M-04] T2: regra com dois grupos (TODOS e AO_MENOS_UM) sinaliza só o grupo que precisa', async () => {
  const t = await montarAplicacao({ bruto: catalogoSinteticoBruto() });
  t.escolher('Alfa');
  t.selecionarIndicacao('C30');
  t.clicar('#btn-checklist');
  const mista = t.$$('.grupo').at(-1);
  assert.deepEqual(
    [...mista.children].map((n) => n.tagName),
    ['H3', 'UL', 'P', 'UL'],
    'nota só antes do segundo grupo',
  );
  assert.match(mista.children[2].textContent, /Basta indicar um dos itens abaixo\./);
  assert.deepEqual(textos([...mista.children[1].querySelectorAll('.selo')]), ['obrigatória']);
  assert.deepEqual(textos([...mista.children[3].querySelectorAll('.selo')]), [
    'um dos itens',
    'um dos itens',
  ]);
  assert.equal(mista.querySelector('.selo.provisoria'), null, 'regra VALIDADA não leva selo');
});

test('[M-04] T2: se a regra mista começa por AO_MENOS_UM, o grupo TODOS não ganha a nota', async () => {
  const bruto = catalogoSinteticoBruto();
  const alf3 = bruto.regras.find((r) => r.codigo === 'ALF-3');
  alf3.grupos.reverse();
  const t = await montarAplicacao({ bruto });
  t.escolher('Alfa');
  t.selecionarIndicacao('C30');
  t.clicar('#btn-checklist');
  const mista = t.$$('.grupo').at(-1);
  assert.deepEqual(
    [...mista.children].map((n) => n.tagName),
    ['H3', 'P', 'UL', 'UL'],
  );
});

test('[A-01,RN07] T3 e painel: aviso da regra provisória no relatório, com ligação para a fundamentação', async () => {
  const t = await montarAplicacao();
  t.escolher('Gastroenterologia');
  t.selecionarIndicacao('C26.9');
  t.clicar('#btn-checklist');
  t.marcar('G1', 'G2', 'G3', 'G4', 'GAS-01.3');
  t.clicar('#btn-verificar');
  assert.equal(t.$('.situacao').textContent, 'Sem pendências');
  const aviso = t.$('.bloco.avisos');
  assert.match(
    aviso.textContent,
    /a regra GAS-01 \(Neoplasias malignas\) usa interpretação provisória/,
  );
  aviso.querySelector('.info').click();
  assert.match(t.$('#painel').textContent, /Situação da regra: interpretação provisória/);
  assert.match(t.$('#painel').textContent, /Observação: O protocolo lista os exames/);
  t.clicar('#painel-fechar');
  t.clicar('#btn-exportar');
  assert.match(t.baixados[0].texto, /\nAVISOS\n- Atenção: a regra GAS-01 /);
});

test('[A-01] painel da T2: o botão "i" de uma exigência da regra provisória mostra a situação da regra', async () => {
  const t = await montarAplicacao();
  t.escolher('Gastroenterologia');
  t.selecionarIndicacao('K27');
  t.clicar('#btn-checklist');
  t.$$('.grupo').at(-1).querySelector('.info').click();
  assert.match(t.$('#painel').textContent, /Regra GAS-02 — Úlcera péptica/);
  assert.match(t.$('#painel').textContent, /Situação da regra: interpretação provisória/);
});
