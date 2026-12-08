/**
 * RNF002 com o servidor (ADR-10): o verificador não pode ficar mais lento por causa da API, e o
 * painel do gestor responde rápido mesmo com muitos registros. Medido com HTTP de verdade numa
 * porta local e banco em memória; os limites são folgados para não falhar em máquina lenta.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { DIA, iniciarServidorDeTeste, resumoDeTeste, rodadaDeTeste } from '../helpers/servidor.js';

const p95 = (tempos) => {
  const ordenados = [...tempos].sort((a, b) => a - b);
  return ordenados[Math.ceil(0.95 * ordenados.length) - 1];
};

async function medir(vezes, acao) {
  const tempos = [];
  for (let i = 0; i < vezes; i += 1) {
    const inicio = performance.now();
    await acao(i);
    tempos.push(performance.now() - inicio);
  }
  return p95(tempos);
}

test('[RNF002] GET /api/catalogo e POST /api/verificacoes: p95 de 40 pedidos ≤ 200 ms', async () => {
  const s = await iniciarServidorDeTeste();
  try {
    const cliente = s.cliente();
    const leitura = await medir(40, async () => {
      const r = await cliente.pedir('GET', 'api/catalogo');
      assert.equal(r.status, 200);
    });
    const envio = await medir(40, async (i) => {
      const r = await cliente.pedir(
        'POST',
        'api/verificacoes',
        resumoDeTeste({ rodada: rodadaDeTeste(i + 1) }),
      );
      assert.equal(r.status, 201);
    });
    assert.ok(leitura <= 200, `GET catálogo p95=${leitura.toFixed(1)} ms`);
    assert.ok(envio <= 200, `POST verificação p95=${envio.toFixed(1)} ms`);
  } finally {
    await s.fechar();
  }
});

test('[RNF002,PB12] painel com 5.000 verificações em 30 dias: p95 de 10 consultas ≤ 1 s', async () => {
  const s = await iniciarServidorDeTeste();
  try {
    const servico = s.app.servicoVerificacoes;
    s.ir('2026-10-22T15:00:00Z');
    const variacoes = [
      {},
      { situacao: 'SEM_PENDENCIAS', achados: [] },
      {
        especialidade: 'Gastroenterologia',
        regras: ['GAS-01'],
        achados: [{ tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'GAS-01.1' }],
      },
      { regras: [], achados: [{ tipo: 'CID_GENERICO', exigencia: null }] },
    ];
    for (let i = 0; i < 5000; i += 1) {
      if (i > 0 && i % 170 === 0) s.avancar(DIA);
      // Duas verificações por rodada: a primeira com pendência, a segunda varia.
      const rodada = rodadaDeTeste(Math.floor(i / 2) + 1);
      const ajuste = i % 2 === 0 ? {} : variacoes[(i >> 1) % variacoes.length];
      servico.registrar(resumoDeTeste({ rodada, ...ajuste }));
    }
    const contagem = s.db.prepare('SELECT count(*) AS n FROM verificacao').get().n;
    assert.equal(contagem, 5000);
    s.ir('2026-11-20T15:00:00Z');

    const carla = s.cliente();
    await carla.entrar('carla');
    let ultimo;
    const tempo = await medir(10, async () => {
      ultimo = await carla.pedir('GET', 'api/painel');
      assert.equal(ultimo.status, 200);
    });
    assert.equal(ultimo.dados.totais.verificacoes, 5000);
    assert.equal(ultimo.dados.totais.encaminhamentos, 2500);
    assert.ok(tempo <= 1000, `painel p95=${tempo.toFixed(1)} ms`);
  } finally {
    await s.fechar();
  }
});
