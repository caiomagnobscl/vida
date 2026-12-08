/**
 * Casos de teste novos do P4 (opção B, ADR-10), de ponta a ponta sobre o servidor de verdade:
 * o verificador lê o catálogo da API e manda o resumo anônimo, como faz main.js no navegador.
 *   CT10 especialidade nova sem mudar código (OBJ02)
 *   CT11 regra validada com a regulação muda o resultado de um caso do P2 (CT05)
 *   CT12 dupla conferência na publicação
 *   CT13 painel do gestor com os números dos encaminhamentos verificados
 *   CT14 nenhum CID nem dado do paciente sai do navegador ou chega ao banco
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/js/config.js';
import { CarregadorCatalogo } from '../../src/js/controllers/carregador-catalogo.js';
import { ControladorVerificacao } from '../../src/js/controllers/controlador-verificacao.js';
import { RegistroAnonimo } from '../../src/js/controllers/registro-anonimo.js';
import { MotorDeRegras } from '../../src/js/models/motor-de-regras.js';
import { ServicoExportacao } from '../../src/js/models/servico-exportacao.js';
import { GERAIS, declarar, prepararFluxo } from '../helpers/fabrica.js';
import { iniciarServidorDeTeste } from '../helpers/servidor.js';

/** Monta o verificador como main.js: catálogo pela API e resumo anônimo para a API. */
async function abrirVerificador(s) {
  const corpos = [];
  const envios = [];
  const falhas = [];
  const leitor = async (caminho) => (await fetch(new URL(caminho, `${s.base}/`))).text();
  const catalogo = await new CarregadorCatalogo(leitor).carregar(CONFIG.caminhoCatalogo);
  const controlador = new ControladorVerificacao(
    catalogo,
    new MotorDeRegras(catalogo),
    new ServicoExportacao(),
  );
  let semente = 0;
  const registro = new RegistroAnonimo({
    enviar: (resumo) => {
      const corpo = JSON.stringify(resumo);
      corpos.push(corpo);
      const envio = fetch(new URL(CONFIG.caminhoVerificacoes, `${s.base}/`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: corpo,
      }).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
      });
      envios.push(envio);
      return envio;
    },
    aleatorio: (n) => {
      semente += 1;
      return Uint8Array.from({ length: n }, (_, i) => (semente * 31 + i * 7) % 256);
    },
    aoFalhar: (erro) => falhas.push(erro.message),
  });
  controlador.assinar(registro);
  return {
    catalogo,
    controlador,
    corpos,
    falhas,
    /** Um encaminhamento: especialidade, CID, itens declarados e verificação. */
    verificar(especialidade, cid, declarados) {
      prepararFluxo(controlador, especialidade, cid);
      declarar(controlador, declarados);
      return controlador.verificar();
    },
    /** Corrige o mesmo encaminhamento (Corrigir na T3) e verifica de novo. */
    corrigir(declarados) {
      declarar(controlador, declarados);
      return controlador.verificar();
    },
    novo: () => controlador.reiniciar(),
    async esperarEnvios() {
      await Promise.all(envios.splice(0));
      assert.deepEqual(falhas, [], 'o servidor aceitou todos os resumos');
    },
  };
}

/** Mantenedora cria e salva o rascunho com `mudar(catalogo)`; outro mantenedor publica. */
async function publicarAlteracao(s, numero, mudar) {
  const ana = s.cliente();
  await ana.entrar('ana');
  const criado = await ana.pedir('POST', 'api/versoes', { numero });
  assert.equal(criado.status, 201, JSON.stringify(criado.dados));
  const { versao, catalogo } = (await ana.pedir('GET', `api/versoes/${criado.dados.versao.id}`))
    .dados;
  mudar(catalogo);
  const salvo = await ana.pedir('PUT', `api/versoes/${versao.id}`, catalogo);
  assert.equal(salvo.status, 200, JSON.stringify(salvo.dados));
  const bruno = s.cliente();
  await bruno.entrar('bruno');
  const publicado = await bruno.pedir('POST', `api/versoes/${versao.id}/publicar`, {});
  assert.equal(publicado.status, 200, JSON.stringify(publicado.dados));
  return versao.id;
}

async function comServidor(corpo) {
  const s = await iniciarServidorDeTeste();
  try {
    await corpo(s);
  } finally {
    await s.fechar();
  }
}

test('CT10 [OBJ02,RF011] especialidade nova pela gestão: o verificador passa a oferecê-la sem mudar código', () =>
  comServidor(async (s) => {
    await publicarAlteracao(s, '1.2.0', (c) => {
      c.especialidades.push('Neurologia');
      c.regras.push({
        codigo: 'NEU-01',
        abrangencia: 'ESPECIALIDADE',
        especialidade: 'Neurologia',
        indicacao: 'Cefaleia crônica (regra fictícia de teste)',
        cidsAbrangidos: ['G44.2', 'R51'],
        paginaNoProtocolo: 40,
        grupos: [
          {
            modo: 'TODOS',
            exigencias: [
              {
                idExigencia: 'NEU-01.1',
                descricao: 'Exame neurológico descrito',
                tipo: 'CAMPO_CLINICO',
                carater: 'OBRIGATORIA',
                trechoDoProtocolo: 'Trecho fictício para teste.',
              },
            ],
          },
        ],
      });
    });
    const v = await abrirVerificador(s);
    assert.equal(v.catalogo.versao, '1.2.0');
    assert.deepEqual(v.catalogo.especialidades(), [
      'Cardiologia',
      'Gastroenterologia',
      'Neurologia',
    ]);
    const pendente = v.verificar('Neurologia', 'G44.2', GERAIS);
    assert.equal(pendente.situacao, 'COM_PENDENCIAS');
    assert.deepEqual(
      pendente.pendencias().map((a) => a.idExigencia),
      ['NEU-01.1'],
    );
    assert.equal(v.corrigir(['NEU-01.1']).situacao, 'SEM_PENDENCIAS');
    await v.esperarEnvios();
    assert.deepEqual(
      v.corpos
        .map((c) => JSON.parse(c))
        .map((r) => [r.versaoCatalogo, r.especialidade, r.regras.join()]),
      [
        ['1.2.0', 'Neurologia', 'NEU-01'],
        ['1.2.0', 'Neurologia', 'NEU-01'],
      ],
    );
  }));

test('CT11 [RN06,A-01] GAS-01 validada como "todos os exames": o CT05 do P2 passa a ter pendências', () =>
  comServidor(async (s) => {
    const antes = await abrirVerificador(s);
    const ct05 = antes.verificar('Gastroenterologia', 'C26.9', [...GERAIS, 'GAS-01.3']);
    assert.equal(ct05.situacao, 'SEM_PENDENCIAS', 'na versão 1.1.0 basta um dos exames');
    assert.ok(ct05.listarAchados().some((a) => a.tipo === 'REGRA_PROVISORIA'));

    await publicarAlteracao(s, '1.2.0', (c) => {
      const gas01 = c.regras.find((r) => r.codigo === 'GAS-01');
      gas01.grupos[0].modo = 'TODOS';
      gas01.status = 'VALIDADA';
      gas01.validadaEm = '2026-11-20';
      gas01.validadaPor = 'Central de Regulação (validação fictícia de teste)';
    });
    const depois = await abrirVerificador(s);
    const rel = depois.verificar('Gastroenterologia', 'C26.9', [...GERAIS, 'GAS-01.3']);
    assert.equal(rel.situacao, 'COM_PENDENCIAS');
    assert.deepEqual(
      rel.pendencias().map((a) => a.idExigencia),
      ['GAS-01.1', 'GAS-01.2', 'GAS-01.4'],
    );
    assert.ok(
      !rel.listarAchados().some((a) => a.tipo === 'REGRA_PROVISORIA'),
      'sem aviso de provisória',
    );
    await antes.esperarEnvios();
    await depois.esperarEnvios();
  }));

test('CT12 [UC-05] dupla conferência: quem alterou não publica; outra pessoa mantenedora publica', () =>
  comServidor(async (s) => {
    const ana = s.cliente();
    await ana.entrar('ana');
    const { versao } = (await ana.pedir('POST', 'api/versoes', { numero: '1.2.0' })).dados;
    const recusa = await ana.pedir('POST', `api/versoes/${versao.id}/publicar`, {});
    assert.equal(recusa.status, 409);
    assert.match(recusa.dados.erro, /^Dupla conferência/);
    const carla = s.cliente();
    await carla.entrar('carla');
    assert.equal(
      (await carla.pedir('POST', `api/versoes/${versao.id}/publicar`, {})).status,
      403,
      'gestor não publica',
    );
    const bruno = s.cliente();
    await bruno.entrar('bruno');
    assert.equal((await bruno.pedir('POST', `api/versoes/${versao.id}/publicar`, {})).status, 200);
    const linha = s.db
      .prepare('SELECT publicada_por, atualizada_por FROM versao_catalogo WHERE id = ?')
      .get(versao.id);
    assert.notEqual(linha.publicada_por, linha.atualizada_por);
  }));

test('CT13 [PB12] painel: 4 encaminhamentos verificados, 3 com pendência na 1ª verificação e 1 corrigido antes do envio', () =>
  comServidor(async (s) => {
    const v = await abrirVerificador(s);
    v.verificar('Cardiologia', 'R07.1', ['G1', 'G2', 'G3', 'G4']); // CT02
    v.corrigir(['CAR-01.1', 'G5']); // corrigido → CT01
    v.novo();
    v.verificar('Gastroenterologia', 'C26.9', GERAIS); // CT04
    v.novo();
    v.verificar('Cardiologia', 'R68', GERAIS); // CT07: CID genérico
    v.novo();
    v.verificar('Gastroenterologia', 'K27.8', GERAIS); // CT08: CID sem regra
    await v.esperarEnvios();

    const carla = s.cliente();
    await carla.entrar('carla');
    const { dados } = await carla.pedir('GET', 'api/painel');
    assert.deepEqual(
      [
        dados.totais.verificacoes,
        dados.totais.encaminhamentos,
        dados.totais.comPendenciaNaPrimeira,
      ],
      [5, 4, 3],
    );
    assert.equal(dados.totais.resolvidosAntesDoEnvio, 1);
    assert.equal(dados.totais.percentualComPendencia, 75);
    assert.equal(dados.totais.percentualResolvidos, 33.3);
    assert.deepEqual(
      dados.pendencias.map((p) => [p.exigencia, p.encaminhamentos]),
      [
        ['CAR-01.1', 1],
        ['GAS-01.1', 1],
      ],
    );
    assert.deepEqual(
      dados.recomendacoes.map((p) => p.exigencia),
      ['G5'],
    );
    assert.deepEqual(dados.cobertura, { cidGenerico: 1, cidSemRegra: 1 });
    const gastro = (await carla.pedir('GET', 'api/painel?especialidade=Gastroenterologia')).dados;
    assert.equal(gastro.totais.encaminhamentos, 2);
  }));

test('CT14 [RNF004,PB12] nenhum CID nem texto digitado sai do navegador ou fica no banco', () =>
  comServidor(async (s) => {
    const v = await abrirVerificador(s);
    const cids = ['R07.1', 'Q21', 'C26.9', 'K27.3', 'R68', 'K27.8', 'K29.7'];
    v.verificar('Cardiologia', 'R07.1', GERAIS);
    v.novo();
    v.verificar('Cardiologia', 'q21', ['G1']);
    v.novo();
    v.verificar('Gastroenterologia', 'C26.9', []);
    v.novo();
    v.verificar('Gastroenterologia', 'K27.3', GERAIS);
    v.novo();
    v.verificar('Cardiologia', 'R68', []);
    v.novo();
    v.verificar('Gastroenterologia', 'K27.8', []);
    v.novo();
    v.verificar('Gastroenterologia', 'K29.7', []);
    await v.esperarEnvios();
    assert.equal(v.corpos.length, 7);
    const enviado = v.corpos.join('\n');
    for (const cid of cids) {
      assert.ok(!enviado.toUpperCase().includes(cid.toUpperCase()), `${cid} saiu do navegador`);
      assert.ok(!enviado.includes(cid.replace('.', '')), `${cid} sem ponto saiu do navegador`);
    }
    for (const corpo of v.corpos) {
      assert.deepEqual(Object.keys(JSON.parse(corpo)), [
        'rodada',
        'versaoCatalogo',
        'especialidade',
        'regras',
        'situacao',
        'achados',
      ]);
    }
    const linhas = [
      ...s.db.prepare('SELECT * FROM verificacao').all(),
      ...s.db.prepare('SELECT * FROM verificacao_regra').all(),
      ...s.db.prepare('SELECT * FROM achado').all(),
    ];
    const noBanco = JSON.stringify(linhas).toUpperCase();
    for (const cid of cids) assert.ok(!noBanco.includes(cid.toUpperCase()), `${cid} no banco`);
    assert.ok(
      s.db
        .prepare('SELECT dia FROM verificacao')
        .all()
        .every((l) => /^\d{4}-\d{2}-\d{2}$/.test(l.dia)),
      'só o dia, sem hora',
    );
  }));
