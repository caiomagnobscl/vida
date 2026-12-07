/**
 * Padrão Observer no fluxo de verificação (ADR-10): o controlador avisa o RegistroAnonimo a cada
 * relatório; o registro agrupa as verificações do mesmo encaminhamento numa rodada e nunca
 * atrapalha o profissional. Inclui o contrato com o servidor: o que o verificador monta, o servidor
 * aceita (CT01–CT09 sobre o catálogo piloto).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { RegistroAnonimo } from '../../src/js/controllers/registro-anonimo.js';
import {
  indexarCatalogo,
  validarConteudo,
  validarForma,
} from '../../servidor/servicos/validar-resumo.js';
import {
  GERAIS,
  declarar,
  lerCatalogoBruto,
  novoControlador,
  prepararFluxo,
} from '../helpers/fabrica.js';

/** Bytes "aleatórios" previsíveis: cada chamada muda o primeiro byte. */
function aleatorioDeTeste() {
  let chamada = 0;
  return (n) => {
    chamada += 1;
    const bytes = new Uint8Array(n);
    bytes[15] = chamada;
    return bytes;
  };
}

async function montar({ enviar = async () => {}, aoFalhar } = {}) {
  const enviados = [];
  const controlador = await novoControlador();
  const registro = new RegistroAnonimo({
    enviar: async (resumo) => {
      enviados.push(resumo);
      return enviar(resumo);
    },
    aleatorio: aleatorioDeTeste(),
    aoFalhar,
  });
  controlador.assinar(registro);
  return { controlador, registro, enviados };
}

test('[PB12] cada verificação gera um resumo; verificar de novo o mesmo encaminhamento repete a rodada', async () => {
  const { controlador, enviados } = await montar();
  prepararFluxo(controlador, 'Cardiologia', 'R07.1');
  declarar(controlador, ['G1', 'G2', 'G3', 'G4']);
  controlador.verificar();
  declarar(controlador, ['G5', 'CAR-01.1']);
  controlador.verificar();
  assert.equal(enviados.length, 2);
  assert.equal(enviados[0].rodada, enviados[1].rodada);
  assert.deepEqual(
    enviados.map((r) => r.situacao),
    ['COM_PENDENCIAS', 'SEM_PENDENCIAS'],
  );
});

test('[PB12] novo encaminhamento (reiniciar ou trocar de especialidade) ganha rodada nova', async () => {
  const { controlador, enviados } = await montar();
  prepararFluxo(controlador, 'Cardiologia', 'R07.1');
  controlador.verificar();
  controlador.reiniciar();
  prepararFluxo(controlador, 'Gastroenterologia', 'C26.9');
  controlador.verificar();
  prepararFluxo(controlador, 'Gastroenterologia', 'K29.7');
  controlador.verificar();
  assert.equal(new Set(enviados.map((r) => r.rodada)).size, 3);
});

test('[RNF001] falha no envio não chega ao profissional: o relatório sai normalmente', async () => {
  const falhas = [];
  const { controlador } = await montar({
    enviar: async () => {
      throw new Error('servidor fora do ar');
    },
    aoFalhar: (erro) => falhas.push(erro.message),
  });
  prepararFluxo(controlador, 'Cardiologia', 'R07.1');
  const relatorio = controlador.verificar();
  assert.equal(relatorio.situacao, 'COM_PENDENCIAS');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(falhas, ['servidor fora do ar']);
});

test('[ADR-10] observador com defeito (que lança) não impede o relatório; cancelar a assinatura funciona', async () => {
  const controlador = await novoControlador();
  const chamados = [];
  controlador.assinar({
    relatorioGerado() {
      throw new Error('defeito');
    },
  });
  const cancelar = controlador.assinar({
    relatorioGerado: (e) => chamados.push(e.relatorio.situacao),
  });
  prepararFluxo(controlador, 'Cardiologia', 'R07.1');
  assert.equal(controlador.verificar().situacao, 'COM_PENDENCIAS');
  cancelar();
  controlador.verificar();
  assert.deepEqual(chamados, ['COM_PENDENCIAS']);
});

test('[ADR-10] o evento traz o encaminhamento, o relatório e as regras aplicadas', async () => {
  const controlador = await novoControlador();
  let evento = null;
  controlador.assinar({ relatorioGerado: (e) => (evento = e) });
  prepararFluxo(controlador, 'Gastroenterologia', 'C26.9');
  const relatorio = controlador.verificar();
  assert.equal(evento.relatorio, relatorio);
  assert.equal(evento.encaminhamento, controlador.encaminhamento);
  assert.deepEqual(
    evento.regras.map((r) => r.codigo),
    ['GER-01', 'GAS-01'],
  );
});

test('[PB12] erro ao montar o resumo vai para aoFalhar, sem lançar', async () => {
  const falhas = [];
  const registro = new RegistroAnonimo({
    enviar: async () => {},
    aleatorio: aleatorioDeTeste(),
    aoFalhar: (e) => falhas.push(e.message),
  });
  await registro.relatorioGerado({ encaminhamento: {}, relatorio: { situacao: null }, regras: [] });
  assert.equal(falhas.length, 1);
});

/** Os 9 casos de aceitação do P1/P2, como o profissional os faria na tela. */
const CASOS = [
  ['CT01', 'Cardiologia', 'R07.1', [...GERAIS, 'CAR-01.1']],
  ['CT02', 'Cardiologia', 'R07.1', ['G1', 'G2', 'G3', 'G4']],
  ['CT03', 'Cardiologia', 'Q21', [...GERAIS, 'CAR-03.1']],
  ['CT04', 'Gastroenterologia', 'C26.9', GERAIS],
  ['CT05', 'Gastroenterologia', 'C26.9', [...GERAIS, 'GAS-01.3']],
  ['CT06', 'Gastroenterologia', 'K27.3', GERAIS],
  ['CT07', 'Cardiologia', 'R68', GERAIS],
  ['CT08', 'Gastroenterologia', 'K27.8', GERAIS],
  ['CT08b', 'Gastroenterologia', 'K29.7', []],
];

test('[PB12,RNF004] contrato: o resumo de cada caso de aceitação passa na validação do servidor', async () => {
  const indice = indexarCatalogo(await lerCatalogoBruto());
  for (const [caso, especialidade, cid, declarados] of CASOS) {
    const { controlador, enviados } = await montar();
    prepararFluxo(controlador, especialidade, cid);
    declarar(controlador, declarados);
    controlador.verificar();
    const [resumo] = enviados;
    assert.deepEqual(validarForma(resumo), [], `${caso}: forma`);
    assert.deepEqual(validarConteudo(resumo, indice), [], `${caso}: conteúdo`);
  }
});
