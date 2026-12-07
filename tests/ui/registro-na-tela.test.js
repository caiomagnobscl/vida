/**
 * Estatística anônima vista pela tela do verificador (PB12, ADR-10): o profissional usa a T1–T3
 * como antes e, a cada "Verificar", sai um resumo sem CID. "Corrigir" mantém a rodada; "Novo
 * encaminhamento" abre outra; servidor fora do ar não muda nada na tela.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { RegistroAnonimo } from '../../src/js/controllers/registro-anonimo.js';
import { montarAplicacao } from '../helpers/dom.js';

function registroQueGuarda({ falhar = false } = {}) {
  const enviados = [];
  const falhas = [];
  let semente = 0;
  const registro = new RegistroAnonimo({
    enviar: async (resumo) => {
      enviados.push(JSON.parse(JSON.stringify(resumo)));
      if (falhar) throw new Error('HTTP 503 ao registrar a verificação');
    },
    aleatorio: (n) => {
      semente += 1;
      return new Uint8Array(n).fill(semente);
    },
    aoFalhar: (erro) => falhas.push(erro.message),
  });
  return { registro, enviados, falhas };
}

async function ateOChecklist(t, especialidade, cid) {
  t.escolher(especialidade);
  t.digitarCid(cid);
  t.clicar('#btn-checklist');
}

test('[PB12] Verificar → Corrigir → Verificar: dois resumos na mesma rodada, nenhum com o CID', async () => {
  const { registro, enviados } = registroQueGuarda();
  const t = await montarAplicacao({ observador: registro });
  await ateOChecklist(t, 'Cardiologia', 'R07.1');
  t.marcar('G1', 'G2', 'G3', 'G4');
  t.clicar('#btn-verificar');
  assert.equal(t.$('.situacao').textContent, 'Com pendências (1)');
  await t.clicarENavegar('#btn-corrigir');
  t.marcar('CAR-01.1', 'G5');
  t.clicar('#btn-verificar');
  assert.equal(t.$('.situacao').textContent, 'Sem pendências');

  assert.equal(enviados.length, 2);
  assert.equal(enviados[0].rodada, enviados[1].rodada);
  assert.deepEqual(enviados[0].achados, [
    { tipo: 'RECOMENDACAO_NAO_ATENDIDA', exigencia: 'G5' },
    { tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'CAR-01.1' },
  ]);
  assert.deepEqual(enviados[1].achados, []);
  for (const resumo of enviados) assert.doesNotMatch(JSON.stringify(resumo), /R07/i);
});

test('[PB12] "Novo encaminhamento" começa outra rodada', async () => {
  const { registro, enviados } = registroQueGuarda();
  const t = await montarAplicacao({ observador: registro });
  await ateOChecklist(t, 'Gastroenterologia', 'C26.9');
  t.clicar('#btn-verificar');
  await t.clicarENavegar('#btn-novo');
  await ateOChecklist(t, 'Gastroenterologia', 'C26.9');
  t.clicar('#btn-verificar');
  assert.equal(enviados.length, 2);
  assert.notEqual(enviados[0].rodada, enviados[1].rodada);
});

test('[PB12] nada é enviado antes de "Verificar" (escolher, digitar e marcar não geram resumo)', async () => {
  const { registro, enviados } = registroQueGuarda();
  const t = await montarAplicacao({ observador: registro });
  await ateOChecklist(t, 'Cardiologia', 'R07.1');
  t.marcar('G1', 'G2');
  await t.navegador(-1);
  assert.deepEqual(enviados, []);
});

test('[RNF001] servidor recusando o resumo: o relatório aparece igual e o erro não chega à tela', async () => {
  const { registro, enviados, falhas } = registroQueGuarda({ falhar: true });
  const t = await montarAplicacao({ observador: registro });
  await ateOChecklist(t, 'Cardiologia', 'R07.1');
  t.clicar('#btn-verificar');
  assert.match(t.$('.situacao').textContent, /Com pendências/);
  await t.assentar();
  assert.equal(enviados.length, 1);
  assert.deepEqual(falhas, ['HTTP 503 ao registrar a verificação']);
  assert.doesNotMatch(t.document.body.textContent, /503|registrar a verificação/);
});
