/**
 * O servidor só grava o resumo anônimo previsto (RNF004): campos exatos, códigos que existem na
 * versão informada e a mesma coerência que o motor de regras sempre respeita.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMITE_DE_ACHADOS,
  indexarCatalogo,
  validarConteudo,
  validarForma,
} from '../../servidor/servicos/validar-resumo.js';
import { lerCatalogoBruto } from '../helpers/fabrica.js';
import { resumoDeTeste } from '../helpers/servidor.js';

const indice = indexarCatalogo(await lerCatalogoBruto());
const conteudo = (ajustes) => validarConteudo(resumoDeTeste(ajustes), indice);

test('[RNF004] resumo correto não tem erro de forma nem de conteúdo', () => {
  assert.deepEqual(validarForma(resumoDeTeste()), []);
  assert.deepEqual(conteudo(), []);
});

test('[RNF004] campo a mais é recusado — inclusive o CID que o profissional digitou', () => {
  assert.deepEqual(validarForma({ ...resumoDeTeste(), cid: 'R07.1' }), [
    '$.cid: campo não permitido',
  ]);
  assert.deepEqual(validarForma({ ...resumoDeTeste(), paciente: 'x' }), [
    '$.paciente: campo não permitido',
  ]);
  const achadoComExtra = resumoDeTeste({
    achados: [{ tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'CAR-01.1', texto: 'livre' }],
  });
  assert.deepEqual(validarForma(achadoComExtra), ['achados[0].texto: campo não permitido']);
});

test('[RNF004] campo que falta e formas erradas são apontados um a um', () => {
  const { rodada, ...semRodada } = resumoDeTeste();
  assert.ok(rodada);
  assert.deepEqual(validarForma(semRodada), [
    '$.rodada: campo obrigatório',
    '$.rodada: identificador aleatório (UUID v4) obrigatório',
  ]);
  assert.deepEqual(validarForma(null), ['$: o resumo deve ser um objeto JSON']);
  assert.deepEqual(validarForma([]), ['$: o resumo deve ser um objeto JSON']);
  const erros = validarForma({
    rodada: 'ABC',
    versaoCatalogo: '1.1',
    especialidade: '',
    regras: 'CAR-01',
    situacao: 'APROVADO',
    achados: [
      { tipo: 'REGRA_PROVISORIA', exigencia: null },
      'x',
      { tipo: 'CID_GENERICO', exigencia: 'G1' },
    ],
  });
  assert.deepEqual(erros, [
    '$.rodada: identificador aleatório (UUID v4) obrigatório',
    '$.versaoCatalogo: use o formato x.y.z',
    '$.especialidade: texto obrigatório',
    '$.situacao: valor inválido',
    '$.regras: lista de até 20 códigos',
    'achados[0].tipo: valor inválido',
    'achados[1]: deve ser um objeto',
    'achados[2].exigencia: deve ser null para CID_GENERICO',
  ]);
});

test('[RNF004] rodada precisa ser UUID versão 4 em minúsculas; listas têm limite', () => {
  for (const ruim of [
    '00000000-0000-1000-8000-000000000001',
    '00000000-0000-4000-7000-000000000001',
    '00000000-0000-4000-8000-00000000000G',
    '00000000-0000-4000-8000-00000000000A',
  ]) {
    assert.ok(validarForma(resumoDeTeste({ rodada: ruim })).length > 0, ruim);
  }
  const muitos = Array.from({ length: LIMITE_DE_ACHADOS + 1 }, () => ({
    tipo: 'CID_SEM_REGRA',
    exigencia: null,
  }));
  assert.deepEqual(validarForma(resumoDeTeste({ achados: muitos })), [
    `$.achados: lista de até ${LIMITE_DE_ACHADOS} achados`,
  ]);
  assert.deepEqual(validarForma(resumoDeTeste({ regras: ['CAR-01', 'CAR-01'] })), [
    '$.regras: código repetido',
  ]);
  assert.deepEqual(validarForma(resumoDeTeste({ especialidade: 'x'.repeat(101) })), [
    '$.especialidade: texto obrigatório',
  ]);
});

test('[RNF004] especialidade, regra e exigência precisam existir na versão informada', () => {
  assert.deepEqual(conteudo({ especialidade: 'Dermatologia' }), [
    '$.especialidade: "Dermatologia" não está nesta versão do catálogo',
  ]);
  assert.deepEqual(conteudo({ regras: ['GER-01'] }), [
    '$.regras[0]: "GER-01" não é regra de especialidade desta versão',
    '$.achados[0]: "CAR-01.1" é da regra CAR-01, que não foi aplicada',
  ]);
  assert.deepEqual(conteudo({ regras: ['GAS-01'] }), [
    '$.regras[0]: "GAS-01" não pertence a Cardiologia',
    '$.achados[0]: "CAR-01.1" é da regra CAR-01, que não foi aplicada',
  ]);
  assert.deepEqual(
    conteudo({ achados: [{ tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'XYZ.1' }] }),
    ['$.achados[0].exigencia: "XYZ.1" não existe nesta versão'],
  );
});

test('[RN06] o caráter da exigência combina com o tipo do achado; achado repetido é recusado', () => {
  assert.deepEqual(
    conteudo({
      achados: [{ tipo: 'RECOMENDACAO_NAO_ATENDIDA', exigencia: 'CAR-01.1' }],
      situacao: 'SEM_PENDENCIAS',
    }),
    ['$.achados[0]: o caráter de "CAR-01.1" não combina com RECOMENDACAO_NAO_ATENDIDA'],
  );
  assert.deepEqual(
    conteudo({
      achados: [
        { tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'CAR-01.1' },
        { tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'CAR-01.1' },
      ],
    }),
    ['$.achados[1]: achado repetido'],
  );
});

test('[RN02,RN07] a situação acompanha os achados bloqueantes, como no motor de regras', () => {
  assert.deepEqual(conteudo({ situacao: 'SEM_PENDENCIAS' }), [
    '$.situacao: com estes achados a situação seria COM_PENDENCIAS',
  ]);
  assert.deepEqual(conteudo({ achados: [], situacao: 'COM_PENDENCIAS' }), [
    '$.situacao: com estes achados a situação seria SEM_PENDENCIAS',
  ]);
  assert.deepEqual(conteudo({ achados: [], situacao: 'SEM_PENDENCIAS' }), []);
});

test('[RN02] CID genérico e CID sem regra: coerência com as regras aplicadas', () => {
  const generico = { tipo: 'CID_GENERICO', exigencia: null };
  const semRegra = { tipo: 'CID_SEM_REGRA', exigencia: null };
  assert.deepEqual(conteudo({ regras: [], achados: [generico] }), []);
  assert.deepEqual(conteudo({ regras: [], achados: [semRegra], situacao: 'SEM_PENDENCIAS' }), []);
  assert.deepEqual(conteudo({ regras: [], achados: [generico, semRegra] }), [
    '$.achados: CID genérico e CID sem regra não ocorrem juntos',
  ]);
  assert.deepEqual(conteudo({ achados: [semRegra], situacao: 'SEM_PENDENCIAS' }), [
    '$.achados: CID sem regra, mas há regra de especialidade aplicada',
  ]);
  assert.deepEqual(conteudo({ regras: [], achados: [], situacao: 'SEM_PENDENCIAS' }), [
    '$.regras: sem regra de especialidade, o resumo deve trazer CID genérico ou CID sem regra',
  ]);
});

test('[RN01] exigência geral (G1–G5) vale sem regra de especialidade aplicada', () => {
  const resumo = {
    regras: [],
    situacao: 'COM_PENDENCIAS',
    achados: [
      { tipo: 'CID_GENERICO', exigencia: null },
      { tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'G1' },
      { tipo: 'RECOMENDACAO_NAO_ATENDIDA', exigencia: 'G5' },
    ],
  };
  assert.deepEqual(conteudo(resumo), []);
});
