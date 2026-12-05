/**
 * Resumo anônimo de cada verificação (PB12, RNF004): só códigos do catálogo, nunca o CID nem o que
 * o profissional digitou; e a rodada aleatória no formato UUID v4.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMPOS_DO_ACHADO,
  CAMPOS_DO_RESUMO,
  PADRAO_DE_RODADA,
  novaRodada,
  resumirVerificacao,
} from '../../src/js/models/resumo-anonimo.js';
import { RelatorioDeCompletude } from '../../src/js/models/relatorio.js';
import { GERAIS, declarar, novoControlador, prepararFluxo } from '../helpers/fabrica.js';

const RODADA = '0f1e2d3c-4b5a-4968-8776-655443322110';

async function resumoDo(especialidade, cid, declarados) {
  const controlador = await novoControlador();
  prepararFluxo(controlador, especialidade, cid);
  declarar(controlador, declarados);
  const relatorio = controlador.verificar();
  return resumirVerificacao({ relatorio, regras: controlador.regrasAplicaveis(), rodada: RODADA });
}

test('[PB12] CT02: ECG pendente e G5 recomendado — só códigos, sem o CID', async () => {
  const resumo = await resumoDo('Cardiologia', 'R07.1', ['G1', 'G2', 'G3', 'G4']);
  assert.deepEqual(resumo, {
    rodada: RODADA,
    versaoCatalogo: '1.1.0',
    especialidade: 'Cardiologia',
    regras: ['CAR-01'],
    situacao: 'COM_PENDENCIAS',
    achados: [
      { tipo: 'RECOMENDACAO_NAO_ATENDIDA', exigencia: 'G5' },
      { tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'CAR-01.1' },
    ],
  });
  assert.deepEqual(Object.keys(resumo), [...CAMPOS_DO_RESUMO]);
  resumo.achados.forEach((a) => assert.deepEqual(Object.keys(a), [...CAMPOS_DO_ACHADO]));
  assert.doesNotMatch(JSON.stringify(resumo), /R07/);
});

test('[PB12] CT01: tudo declarado — sem pendências e sem achados', async () => {
  const resumo = await resumoDo('Cardiologia', 'R07.1', [...GERAIS, 'CAR-01.1']);
  assert.equal(resumo.situacao, 'SEM_PENDENCIAS');
  assert.deepEqual(resumo.achados, []);
});

test('[RN06] CT04: grupo "ao menos um" pendente aponta a primeira exigência do grupo', async () => {
  const resumo = await resumoDo('Gastroenterologia', 'C26.9', GERAIS);
  assert.deepEqual(resumo.regras, ['GAS-01']);
  assert.deepEqual(resumo.achados, [{ tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'GAS-01.1' }]);
});

test('[RN02] CT07 e CT08: CID genérico e CID sem regra entram sem exigência e sem o código do CID', async () => {
  const generico = await resumoDo('Cardiologia', 'R68', GERAIS);
  assert.deepEqual(generico.regras, []);
  assert.deepEqual(generico.achados, [{ tipo: 'CID_GENERICO', exigencia: null }]);
  assert.doesNotMatch(JSON.stringify(generico), /R68/);
  const semRegra = await resumoDo('Gastroenterologia', 'K27.8', GERAIS);
  assert.equal(semRegra.situacao, 'SEM_PENDENCIAS');
  assert.deepEqual(semRegra.achados, [{ tipo: 'CID_SEM_REGRA', exigencia: null }]);
});

test('[A-01] avisos sobre a própria regra (provisória, sem exigência) ficam fora do resumo', async () => {
  const provisoria = await resumoDo('Gastroenterologia', 'K27.3', [
    ...GERAIS,
    'GAS-02.1',
    'GAS-02.2',
  ]);
  assert.deepEqual(provisoria.regras, ['GAS-02']);
  assert.deepEqual(provisoria.achados, []);
  const semExigencia = await resumoDo('Gastroenterologia', 'K29.7', GERAIS);
  assert.deepEqual(semExigencia.regras, ['GAS-03']);
  assert.deepEqual(semExigencia.achados, []);
});

test('[RN07] relatório sem situação calculada não é resumido', () => {
  const relatorio = new RelatorioDeCompletude([], [], {
    versaoCatalogo: '1.1.0',
    especialidade: 'X',
  });
  assert.throws(
    () => resumirVerificacao({ relatorio, regras: [], rodada: RODADA }),
    /não calculada/,
  );
});

test('[PB12] rodada: UUID v4 a partir de bytes aleatórios (versão 4 e variante RFC 4122)', () => {
  const zeros = novaRodada(() => new Uint8Array(16));
  assert.equal(zeros, '00000000-0000-4000-8000-000000000000');
  const cheios = novaRodada(() => new Uint8Array(16).fill(255));
  assert.equal(cheios, 'ffffffff-ffff-4fff-bfff-ffffffffffff');
  let chamada = 0;
  const contador = (tamanho) => {
    chamada += 1;
    const bytes = new Uint8Array(tamanho).fill(chamada * 3);
    bytes[0] = chamada;
    return bytes;
  };
  const rodadas = new Set(Array.from({ length: 50 }, () => novaRodada(contador)));
  assert.equal(rodadas.size, 50);
  for (const r of rodadas) assert.match(r, PADRAO_DE_RODADA);
});
