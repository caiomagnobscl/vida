/**
 * M-10 (aviso provisório): o protocolo só dá exemplos de CID genérico ("Z00, R50, R68 etc."), então
 * a checagem da RN02 é parcial. Enquanto a regulação não confirmar a lista inteira, o relatório diz
 * isso, na tela e no .txt, para um "sem pendências" não ser lido como "o CID é aceitável".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { validarEsquema } from '../../src/js/models/esquema-catalogo.js';
import { montarAplicacao } from '../helpers/dom.js';
import {
  carregarCatalogoPiloto,
  catalogoSinteticoBruto,
  declarar,
  novoControlador,
  prepararFluxo,
} from '../helpers/fabrica.js';

const comListaCompleta = (valor) => {
  const bruto = catalogoSinteticoBruto();
  bruto.fundamentoCidGenerico.listaCompleta = valor;
  return bruto;
};
const relatorioSemPendencias = async (bruto) => {
  const c = await novoControlador(bruto);
  prepararFluxo(c, 'Alfa', 'A10');
  declarar(c, ['GT1', 'GT2', 'ALF-1.1']);
  c.verificar();
  return c;
};

test('[M-10] o catálogo diz o que a checagem cobre: a lista do catálogo e a página do protocolo', async () => {
  const catalogo = (await novoControlador(catalogoSinteticoBruto())).catalogo;
  assert.deepEqual(catalogo.limitesDaVerificacao(), [
    'Limite da verificação: a checagem de CID genérico (RN02) reconhece só os CIDs da lista do catálogo (Z00). O protocolo (p. 1) cita apenas exemplos, sem a lista completa; outro CID genérico pode passar sem alerta.',
  ]);
});

test('[M-10] o catálogo piloto lista os três CIDs do protocolo e a página 17 no aviso', async () => {
  const [limite, ...resto] = (await carregarCatalogoPiloto()).limitesDaVerificacao();
  assert.equal(resto.length, 0);
  assert.match(limite, /\(Z00, R50, R68\)/);
  assert.match(limite, /\(p\. 17\)/);
});

test('[M-10] só listaCompleta verdadeiro (a regulação confirmou a lista) apaga o limite', async () => {
  const completo = (await novoControlador(comListaCompleta(true))).catalogo;
  assert.deepEqual(completo.limitesDaVerificacao(), []);
  for (const valor of [false, undefined]) {
    const { catalogo } = await novoControlador(comListaCompleta(valor));
    assert.equal(catalogo.limitesDaVerificacao().length, 1, String(valor));
  }
});

test('[M-10] o relatório sem pendências traz o limite no contexto e no texto exportado', async () => {
  const c = await relatorioSemPendencias(catalogoSinteticoBruto());
  assert.equal(c.relatorio.situacao, 'SEM_PENDENCIAS');
  assert.equal(c.relatorio.contexto.limites.length, 1);
  const linhas = c.exportar().split('\n');
  const alcance = linhas.findIndex((l) => l.startsWith('Aviso de alcance:'));
  assert.match(linhas[alcance + 1], /^Limite da verificação: a checagem de CID genérico \(RN02\)/);
});

test('[M-10] com a lista completa, o relatório e o texto não trazem o limite', async () => {
  const c = await relatorioSemPendencias(comListaCompleta(true));
  assert.deepEqual(c.relatorio.contexto.limites, []);
  assert.doesNotMatch(c.exportar(), /Limite da verificação/);
});

test('[M-10] na tela do relatório o limite aparece junto do aviso de alcance', async () => {
  const t = await montarAplicacao({ bruto: catalogoSinteticoBruto() });
  t.escolher('Alfa');
  t.selecionarIndicacao('A10');
  t.clicar('#btn-checklist');
  t.marcar('GT1', 'GT2', 'ALF-1.1');
  t.clicar('#btn-verificar');
  const [alcance, limite, ...resto] = t.$$('.alcance').map((p) => p.textContent);
  assert.equal(resto.length, 0);
  assert.match(alcance, /Não é autorização, aprovação nem priorização/);
  assert.match(limite, /^Limite da verificação: .*\(Z00\)/);
});

test('[M-10] na tela, com a lista completa só resta o aviso de alcance', async () => {
  const t = await montarAplicacao({ bruto: comListaCompleta(true) });
  t.escolher('Alfa');
  t.selecionarIndicacao('A10');
  t.clicar('#btn-checklist');
  t.marcar('GT1', 'GT2', 'ALF-1.1');
  t.clicar('#btn-verificar');
  assert.equal(t.$$('.alcance').length, 1);
});

test('[M-10,M-03] listaCompleta é uma chave conhecida do esquema e só aceita verdadeiro ou falso', () => {
  assert.deepEqual(validarEsquema(comListaCompleta(true)), []);
  assert.deepEqual(validarEsquema(comListaCompleta(false)), []);
  for (const invalido of ['sim', 1, null, []]) {
    assert.deepEqual(
      validarEsquema(comListaCompleta(invalido)),
      ['$.fundamentoCidGenerico.listaCompleta: deve ser verdadeiro ou falso'],
      JSON.stringify(invalido),
    );
  }
});
