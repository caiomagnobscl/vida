/**
 * Estatística anônima (PB12): o que é gravado de cada verificação e os números do painel do gestor,
 * conferidos contra um conjunto pequeno de verificações cujo resultado se conhece de antemão.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAXIMO_POR_RODADA } from '../../servidor/servicos/servico-verificacoes.js';
import { DIA, criarAmbiente, resumoDeTeste, rodadaDeTeste } from '../helpers/servidor.js';

const ECG_PENDENTE = resumoDeTeste();
const TUDO_OK = resumoDeTeste({ situacao: 'SEM_PENDENCIAS', achados: [] });
const GAS_GRUPO_PENDENTE = resumoDeTeste({
  especialidade: 'Gastroenterologia',
  regras: ['GAS-01'],
  achados: [{ tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'GAS-01.1' }],
});
const GENERICO = resumoDeTeste({
  regras: [],
  achados: [{ tipo: 'CID_GENERICO', exigencia: null }],
});
const SEM_REGRA = resumoDeTeste({
  especialidade: 'Gastroenterologia',
  regras: [],
  situacao: 'SEM_PENDENCIAS',
  achados: [{ tipo: 'CID_SEM_REGRA', exigencia: null }],
});

/** Registra cada [semente da rodada, resumo] e devolve o ambiente. */
function comVerificacoes(lista, opcoes) {
  const amb = criarAmbiente(opcoes);
  for (const [semente, resumo] of lista) {
    amb.app.servicoVerificacoes.registrar({ ...resumo, rodada: rodadaDeTeste(semente) });
  }
  return amb;
}

test('[PB12] grava só códigos e o dia (sem hora), com a ordem da verificação no encaminhamento', () => {
  const { db, app } = criarAmbiente({ inicio: '2026-11-21T02:30:00Z' }); // 23h30 do dia 20 em Brasília
  assert.deepEqual(app.servicoVerificacoes.registrar(ECG_PENDENTE), { id: 1, ordem: 1 });
  assert.equal(app.servicoVerificacoes.registrar(TUDO_OK).ordem, 2);
  const linhas = db
    .prepare('SELECT rodada, ordem, dia, situacao FROM verificacao ORDER BY id')
    .all();
  assert.deepEqual(
    linhas.map((l) => ({ ...l })),
    [
      { rodada: rodadaDeTeste(1), ordem: 1, dia: '2026-11-20', situacao: 'COM_PENDENCIAS' },
      { rodada: rodadaDeTeste(1), ordem: 2, dia: '2026-11-20', situacao: 'SEM_PENDENCIAS' },
    ],
  );
  const achados = db
    .prepare(
      'SELECT a.tipo, e.codigo FROM achado a LEFT JOIN exigencia e ON e.id = a.exigencia_id ORDER BY a.id',
    )
    .all()
    .map((l) => [l.tipo, l.codigo]);
  assert.deepEqual(achados, [
    ['EXIGENCIA_NAO_ATENDIDA', 'CAR-01.1'],
    ['RECOMENDACAO_NAO_ATENDIDA', 'G5'],
  ]);
  const regras = db
    .prepare('SELECT r.codigo FROM verificacao_regra vr JOIN regra r ON r.id = vr.regra_id')
    .all()
    .map((l) => l.codigo);
  assert.deepEqual(regras, ['CAR-01', 'CAR-01']);
});

test('[PB12] resumo inválido ou de versão não publicada é recusado com 422 e nada é gravado', () => {
  const { db, app } = criarAmbiente();
  const ana = app.repositorioUsuarios.buscarParaLogin('ana');
  app.servicoCatalogo.criarRascunho({ numero: '1.2.0', usuario: ana });
  const recusado = (resumo, padrao) =>
    assert.throws(
      () => app.servicoVerificacoes.registrar(resumo),
      (e) => e.status === 422 && e.erros.some((t) => padrao.test(t)),
    );
  recusado({ ...ECG_PENDENTE, cid: 'R07.1' }, /\$\.cid: campo não permitido/);
  recusado({ ...ECG_PENDENTE, versaoCatalogo: '1.2.0' }, /não foi publicada/);
  recusado({ ...ECG_PENDENTE, versaoCatalogo: '7.0.0' }, /não foi publicada/);
  recusado({ ...ECG_PENDENTE, especialidade: 'Dermatologia' }, /não está nesta versão/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM verificacao').get().n, 0);
});

test('[PB12] a versão arquivada continua aceita (a página do verificador pode ter aberto antes da troca)', () => {
  const { app } = criarAmbiente();
  const [ana, bruno] = ['ana', 'bruno'].map((l) => app.repositorioUsuarios.buscarParaLogin(l));
  const { versao } = app.servicoCatalogo.criarRascunho({ numero: '1.2.0', usuario: ana });
  app.servicoCatalogo.publicar({ id: versao.id, usuario: bruno });
  assert.equal(app.servicoVerificacoes.registrar(ECG_PENDENTE).ordem, 1);
  assert.equal(app.servicoVerificacoes.registrar({ ...TUDO_OK, versaoCatalogo: '1.2.0' }).ordem, 2);
});

test(`[PB12] no máximo ${MAXIMO_POR_RODADA} verificações por encaminhamento`, () => {
  const { app } = criarAmbiente();
  for (let i = 0; i < MAXIMO_POR_RODADA; i += 1) app.servicoVerificacoes.registrar(TUDO_OK);
  assert.throws(
    () => app.servicoVerificacoes.registrar(TUDO_OK),
    (e) => e.status === 429,
  );
  assert.equal(
    app.servicoVerificacoes.registrar({ ...TUDO_OK, rodada: rodadaDeTeste(2) }).ordem,
    1,
  );
});

test('[PB12,OBJ01] painel: totais por encaminhamento, corrigidos antes do envio e itens mais frequentes', () => {
  const { app } = comVerificacoes([
    [1, ECG_PENDENTE], // encaminhamento 1: começa com pendência...
    [1, ECG_PENDENTE], // ...verificado de novo sem corrigir (não conta duas vezes)...
    [1, TUDO_OK], // ...e termina sem pendência: corrigido antes do envio
    [2, ECG_PENDENTE], // encaminhamento 2: fica com pendência
    [3, TUDO_OK], // encaminhamento 3: já começa sem pendência
    [4, GAS_GRUPO_PENDENTE],
    [5, GENERICO],
    [6, SEM_REGRA],
  ]);
  const painel = app.servicoVerificacoes.painel({});
  assert.deepEqual(painel.filtro, { de: '2026-10-22', ate: '2026-11-20', especialidade: null });
  assert.deepEqual(painel.totais, {
    verificacoes: 8,
    encaminhamentos: 6,
    comPendenciaNaPrimeira: 4,
    resolvidosAntesDoEnvio: 1,
    percentualComPendencia: 66.7,
    percentualResolvidos: 25,
  });
  assert.deepEqual(
    painel.pendencias.map((p) => [p.exigencia, p.encaminhamentos, p.percentual, p.regra, p.modo]),
    [
      ['CAR-01.1', 2, 33.3, 'CAR-01', 'TODOS'],
      ['GAS-01.1', 1, 16.7, 'GAS-01', 'AO_MENOS_UM'],
    ],
  );
  const grupo = painel.pendencias[1];
  assert.deepEqual(grupo.itensDoGrupo, [
    'Endoscopia',
    'US de abdômen total',
    'Colonoscopia',
    'Enema opaco',
  ]);
  assert.deepEqual(
    painel.recomendacoes.map((r) => [r.exigencia, r.encaminhamentos, r.especialidade]),
    [['G5', 2, null]],
  );
  assert.deepEqual(painel.porEspecialidade, [
    {
      especialidade: 'Cardiologia',
      verificacoes: 6,
      encaminhamentos: 4,
      verificacoesComPendencias: 4,
    },
    {
      especialidade: 'Gastroenterologia',
      verificacoes: 2,
      encaminhamentos: 2,
      verificacoesComPendencias: 1,
    },
  ]);
  assert.deepEqual(painel.cobertura, { cidGenerico: 1, cidSemRegra: 1 });
  assert.deepEqual(painel.especialidades, ['Cardiologia', 'Gastroenterologia']);
});

test('[PB12] painel filtrado por especialidade e por período (dia em Brasília)', () => {
  const amb = criarAmbiente({ inicio: '2026-11-10T15:00:00Z' });
  const registrar = (semente, resumo) =>
    amb.app.servicoVerificacoes.registrar({ ...resumo, rodada: rodadaDeTeste(semente) });
  registrar(1, ECG_PENDENTE);
  amb.avancar(5 * DIA);
  registrar(2, GAS_GRUPO_PENDENTE);
  registrar(3, ECG_PENDENTE);
  const servico = amb.app.servicoVerificacoes;
  assert.equal(servico.painel({ especialidade: 'Gastroenterologia' }).totais.encaminhamentos, 1);
  assert.equal(servico.painel({ de: '2026-11-15', ate: '2026-11-15' }).totais.encaminhamentos, 2);
  assert.equal(servico.painel({ de: '2026-11-01', ate: '2026-11-14' }).totais.encaminhamentos, 1);
  const vazio = servico.painel({ de: '2026-01-01', ate: '2026-01-31' });
  assert.deepEqual(vazio.totais, {
    verificacoes: 0,
    encaminhamentos: 0,
    comPendenciaNaPrimeira: 0,
    resolvidosAntesDoEnvio: 0,
    percentualComPendencia: 0,
    percentualResolvidos: 0,
  });
  assert.deepEqual(vazio.pendencias, []);
});

test('[PB12] filtro inválido do painel volta 422 com o motivo', () => {
  const { app } = criarAmbiente();
  const motivo = (consulta) => {
    try {
      app.servicoVerificacoes.painel(consulta);
    } catch (e) {
      assert.equal(e.status, 422);
      return e.erros;
    }
    return assert.fail('esperava erro');
  };
  assert.deepEqual(motivo({ de: '2026-02-30' }), ['de: data AAAA-MM-DD inválida']);
  assert.deepEqual(motivo({ ate: 'ontem' }), ['ate: data AAAA-MM-DD inválida']);
  assert.deepEqual(motivo({ de: '2026-11-20', ate: '2026-11-01' }), [
    'de: deve ser igual ou anterior a "ate"',
  ]);
  assert.deepEqual(motivo({ de: '2024-01-01', ate: '2026-11-20' }), [
    'período: no máximo 366 dias',
  ]);
  assert.deepEqual(motivo({ especialidade: 'x'.repeat(101) }), [
    'especialidade: nome longo demais',
  ]);
});
