/**
 * Operações de edição do catálogo usadas pelo editor da área de gestão (funções puras): caminhos,
 * conversões dos campos, abrangência, status, inclusões e renomeações. O resultado de cada operação
 * passa pelo mesmo esquema do verificador.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONVERSOES,
  adicionarEspecialidade,
  adicionarExigencia,
  adicionarGrupo,
  adicionarRegra,
  contarConteudo,
  copiarCatalogo,
  definirAbrangencia,
  definirCaminho,
  definirCaraterDoGrupo,
  definirStatus,
  lerCaminho,
  listaDeCodigos,
  partesDoCaminho,
  removerDaLista,
  renomearEspecialidade,
  renomearRegra,
  textoDaLista,
} from '../../src/js/models/edicao-catalogo.js';
import { validarEsquema } from '../../src/js/models/esquema-catalogo.js';
import { catalogoSinteticoBruto } from '../helpers/fabrica.js';

const novo = () => copiarCatalogo(catalogoSinteticoBruto());

test('[RF011] caminhos do JSON: ler, gravar e apagar chave opcional', () => {
  const c = novo();
  assert.deepEqual(partesDoCaminho('regras.2.grupos.0.modo'), ['regras', 2, 'grupos', 0, 'modo']);
  assert.equal(lerCaminho(c, 'regras.2.grupos.0.modo'), 'AO_MENOS_UM');
  assert.equal(lerCaminho(c, 'regras.9.codigo'), undefined);
  definirCaminho(c, 'regras.2.grupos.0.modo', 'TODOS');
  assert.equal(c.regras[2].grupos[0].modo, 'TODOS');
  definirCaminho(c, 'regras.2.observacao', undefined);
  assert.equal('observacao' in c.regras[2], false);
});

test('[RF011] conversões dos campos do formulário', () => {
  assert.equal(CONVERSOES.texto(' x '), ' x ');
  assert.equal(CONVERSOES['texto-opcional']('   '), undefined);
  assert.equal(CONVERSOES['texto-opcional']('nota'), 'nota');
  assert.equal(CONVERSOES.inteiro('32'), 32);
  assert.equal(CONVERSOES.inteiro(''), null);
  assert.ok(Number.isNaN(CONVERSOES.inteiro('abc')));
  assert.deepEqual(CONVERSOES.lista('r07.1, I20;  q20-q26  I20'), ['R07.1', 'I20', 'Q20-Q26']);
  assert.deepEqual(CONVERSOES.lista(''), []);
  assert.equal(CONVERSOES['lista-opcional'](' , '), undefined);
  assert.deepEqual(CONVERSOES['lista-opcional']('k27.8'), ['K27.8']);
  assert.equal(CONVERSOES.booleano(1), true);
  assert.equal(textoDaLista(['A10', 'B20-B22']), 'A10, B20-B22');
  assert.equal(textoDaLista(undefined), '');
  assert.deepEqual(listaDeCodigos(null), []);
});

test('[RF011] mudar a abrangência tira ou cria os campos de especialidade (esquema M-03)', () => {
  const c = novo();
  const regra = c.regras[1];
  definirAbrangencia(regra, 'GERAL', c.especialidades);
  assert.equal('especialidade' in regra, false);
  assert.equal('cidsAbrangidos' in regra, false);
  assert.deepEqual(validarEsquema(c), [], 'GERAL sem campos de especialidade é válida');
  definirAbrangencia(regra, 'ESPECIALIDADE', c.especialidades);
  assert.equal(regra.especialidade, 'Alfa');
  assert.deepEqual(regra.cidsAbrangidos, []);
  assert.deepEqual(validarEsquema(c), ['$.regras[1].cidsAbrangidos: lista não vazia obrigatória']);
});

test('[A-01] status: VALIDADA ganha data e responsável; os outros perdem esses campos', () => {
  const c = novo();
  const regra = c.regras[1];
  definirStatus(regra, 'VALIDADA', '2026-11-20');
  assert.deepEqual(
    [regra.status, regra.validadaEm, regra.validadaPor],
    ['VALIDADA', '2026-11-20', ''],
  );
  assert.deepEqual(validarEsquema(c), [
    '$.regras[1].validadaPor: texto obrigatório quando a regra é VALIDADA',
  ]);
  regra.validadaPor = 'Regulação (teste)';
  assert.deepEqual(validarEsquema(c), []);
  definirStatus(regra, 'PROVISORIA', '2026-11-20');
  assert.equal(regra.status, 'PROVISORIA');
  assert.equal('validadaEm' in regra, false);
  definirStatus(regra, '', '2026-11-20');
  assert.equal('status' in regra, false);
  const jaValidada = c.regras[3];
  definirStatus(jaValidada, 'VALIDADA', '2030-01-01');
  assert.equal(jaValidada.validadaEm, '2026-12-01', 'não sobrescreve a data que já existia');
});

test('[RF011] regra nova: código livre, um grupo com uma exigência, e o esquema diz o que falta', () => {
  const c = novo();
  const regra = adicionarRegra(c);
  assert.equal(regra.codigo, 'NOVA-1');
  assert.equal(regra.especialidade, 'Alfa');
  assert.equal(regra.grupos[0].exigencias[0].idExigencia, 'NOVA-1.1');
  assert.equal(adicionarRegra(c).codigo, 'NOVA-2');
  const erros = validarEsquema(c);
  assert.ok(erros.includes('$.regras[5].indicacao: texto obrigatório'));
  assert.ok(erros.includes('$.regras[5].cidsAbrangidos: lista não vazia obrigatória'));
  assert.ok(erros.includes('$.regras[5].grupos[0].exigencias[0].descricao: texto obrigatório'));
});

test('[RN06] exigência e grupo novos: identificador único e o caráter do grupo', () => {
  const c = novo();
  const regra = c.regras[3];
  const grupo = regra.grupos[0];
  const exigencia = adicionarExigencia(c, regra, grupo);
  assert.equal(exigencia.idExigencia, 'ALF-3.4');
  assert.equal(exigencia.carater, 'OBRIGATORIA');
  definirCaraterDoGrupo(grupo, 'SE_DISPONIVEL');
  assert.ok(grupo.exigencias.every((e) => e.carater === 'SE_DISPONIVEL'));
  const outra = adicionarExigencia(c, regra, grupo);
  assert.equal(outra.carater, 'SE_DISPONIVEL');
  const novoGrupo = adicionarGrupo(c, regra);
  assert.equal(novoGrupo.modo, 'TODOS');
  assert.equal(novoGrupo.exigencias.length, 1);
  assert.equal(
    new Set(regra.grupos.flatMap((g) => g.exigencias.map((e) => e.idExigencia))).size,
    6,
  );
});

test('[RF011] renomear a regra leva junto o prefixo das exigências, sem colidir', () => {
  const c = novo();
  const regra = c.regras[3];
  renomearRegra(c, regra, 'ALF-9');
  assert.deepEqual(
    regra.grupos.flatMap((g) => g.exigencias.map((e) => e.idExigencia)),
    ['ALF-9.1', 'ALF-9.2', 'ALF-9.3'],
  );
  assert.deepEqual(validarEsquema(c), []);
  const outra = c.regras[1];
  renomearRegra(c, outra, 'ALF-9');
  assert.equal(
    outra.grupos[0].exigencias[0].idExigencia,
    'ALF-1.1',
    'não troca para um id que já existe',
  );
});

test('[RF011] especialidades: incluir, renomear (as regras acompanham) e remover', () => {
  const c = novo();
  assert.equal(adicionarEspecialidade(c), 'Nova especialidade 1');
  assert.equal(adicionarEspecialidade(c), 'Nova especialidade 2');
  renomearEspecialidade(c, 0, 'Alfa-Nova');
  assert.ok(c.regras.filter((r) => r.especialidade).every((r) => r.especialidade !== 'Alfa'));
  assert.equal(c.regras[1].especialidade, 'Alfa-Nova');
  removerDaLista(c.especialidades, 3);
  removerDaLista(c.especialidades, 2);
  assert.deepEqual(validarEsquema(c), []);
  removerDaLista(c.especialidades, 1);
  assert.deepEqual(validarEsquema(c), [
    '$.regras[4].especialidade: "Beta" não está em $.especialidades',
  ]);
});

test('[RF011] contar regras e exigências; copiar não compartilha objetos', () => {
  const original = catalogoSinteticoBruto();
  const copia = copiarCatalogo(original);
  copia.regras[0].codigo = 'mudou';
  assert.equal(original.regras[0].codigo, 'GER-T');
  assert.deepEqual(contarConteudo(original), { regras: 5, exigencias: 8 });
});
