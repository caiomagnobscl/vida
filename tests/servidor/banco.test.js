/**
 * Regras do negócio que o próprio banco garante (ADR-10): restrições CHECK, chaves estrangeiras,
 * índices únicos e gatilhos. Cada teste tenta gravar algo errado direto em SQL — passando por cima
 * da aplicação — e confere que o banco recusa.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { VERSAO_DO_ESQUEMA, abrirBanco, transacao } from '../../servidor/banco/conexao.js';
import { criarAmbiente } from '../helpers/servidor.js';

/** Banco com o catálogo piloto publicado (versão 1) e um rascunho (versão 2) do mantenedor 1. */
function bancoComRascunho() {
  const { db, app } = criarAmbiente();
  const ana = app.repositorioUsuarios.buscarParaLogin('ana');
  app.servicoCatalogo.criarRascunho({ numero: '1.2.0', usuario: ana });
  const id = (numero) => app.repositorioCatalogo.versaoPorNumero(numero).id;
  return { db, app, ana, publicada: id('1.1.0'), rascunho: id('1.2.0') };
}

const recusa = (funcao, padrao) => assert.throws(funcao, padrao);
const idDe = (db, sql, ...args) => db.prepare(sql).get(...args).id;

test('[ADR-10] o banco novo recebe o esquema e fica na versão de esquema atual', () => {
  const db = abrirBanco(':memory:');
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, VERSAO_DO_ESQUEMA);
  const tabelas = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((t) => t.name);
  assert.deepEqual(tabelas, [
    'achado',
    'cid_generico',
    'criterio_cid',
    'especialidade',
    'exigencia',
    'grupo_exigencias',
    'protocolo',
    'regra',
    'sessao',
    'usuario',
    'verificacao',
    'verificacao_regra',
    'versao_catalogo',
  ]);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  db.close();
});

test('[ADR-10] reabrir o mesmo arquivo não reaplica o esquema e mantém os dados', () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'vida-banco-'));
  const arquivo = path.join(pasta, 'sub', 'vida.db');
  try {
    const db = abrirBanco(arquivo);
    db.prepare(
      "INSERT INTO protocolo (nome, edicao, ano, orgao_emissor) VALUES ('P', '1ª', 2025, 'O')",
    ).run();
    db.close();
    const outra = abrirBanco(arquivo);
    assert.equal(outra.prepare('SELECT count(*) AS n FROM protocolo').get().n, 1);
    outra.close();
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('[ADR-10] banco de uma versão mais nova do VIDA é recusado com mensagem clara', () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'vida-banco-'));
  const arquivo = path.join(pasta, 'vida.db');
  try {
    const cru = new DatabaseSync(arquivo);
    cru.exec(`PRAGMA user_version = ${VERSAO_DO_ESQUEMA + 1}`);
    cru.close();
    assert.throws(() => abrirBanco(arquivo), /mais novo que o deste código/);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('[ADR-10] transação: erro no meio desfaz tudo; transação dentro de transação é reaproveitada', () => {
  const db = abrirBanco(':memory:');
  const inserir = (nome) =>
    db
      .prepare("INSERT INTO protocolo (nome, edicao, ano, orgao_emissor) VALUES (?, 'e', 1, 'o')")
      .run(nome);
  assert.throws(() =>
    transacao(db, () => {
      inserir('A');
      transacao(db, () => inserir('B'));
      throw new Error('falha no meio');
    }),
  );
  assert.equal(db.prepare('SELECT count(*) AS n FROM protocolo').get().n, 0);
  transacao(db, () => {
    inserir('C');
    transacao(db, () => inserir('D'));
  });
  assert.equal(db.prepare('SELECT count(*) AS n FROM protocolo').get().n, 2);
  db.close();
});

test('[RNF006] página do protocolo zero ou negativa é recusada pelo banco (defeito Q-04)', () => {
  const { db, rascunho } = bancoComRascunho();
  recusa(
    () =>
      db
        .prepare('UPDATE regra SET pagina = 0 WHERE versao_id = ? AND codigo = ?')
        .run(rascunho, 'CAR-01'),
    /CHECK constraint failed/,
  );
  recusa(
    () => db.prepare('UPDATE versao_catalogo SET generico_pagina = -1 WHERE id = ?').run(rascunho),
    /CHECK constraint failed/,
  );
});

test('[RF011] padrão de CID malformado é recusado pelo banco', () => {
  const { db, rascunho } = bancoComRascunho();
  const regra = idDe(
    db,
    'SELECT id FROM regra WHERE versao_id = ? AND codigo = ?',
    rascunho,
    'CAR-01',
  );
  const inserir = (padrao) =>
    db
      .prepare(
        'INSERT INTO criterio_cid (regra_id, versao_id, ordem, padrao, exclusao) VALUES (?, ?, 99, ?, 0)',
      )
      .run(regra, rascunho, padrao);
  for (const ruim of ['r07.1', 'R7', 'R07.123', 'R07-', 'R07.1-R08', '7X', '']) {
    recusa(() => inserir(ruim), /CHECK constraint failed/, ruim);
  }
  inserir('Q20-Q26');
  db.prepare('DELETE FROM criterio_cid WHERE ordem = 99').run();
  inserir('R07.12');
});

test('[RN06] o banco recusa grupo com exigências de caráter diferente', () => {
  const { db, rascunho } = bancoComRascunho();
  const grupo = db
    .prepare(
      `SELECT g.id FROM grupo_exigencias g JOIN regra r ON r.id = g.regra_id
        WHERE r.versao_id = ? AND r.codigo = 'GAS-01'`,
    )
    .get(rascunho).id;
  recusa(
    () =>
      db
        .prepare(
          `INSERT INTO exigencia (grupo_id, versao_id, ordem, codigo, descricao, tipo, carater, trecho)
           VALUES (?, ?, 9, 'GAS-01.9', 'x', 'EXAME', 'SE_DISPONIVEL', 't')`,
        )
        .run(grupo, rascunho),
    /mesmo caráter/,
  );
  recusa(
    () =>
      db
        .prepare(
          `UPDATE exigencia SET carater = 'SE_DISPONIVEL' WHERE versao_id = ? AND codigo = 'GAS-01.2'`,
        )
        .run(rascunho),
    /mesmo caráter/,
  );
});

test('[ADR-10] regra GERAL sem especialidade; regra de especialidade com especialidade da mesma versão', () => {
  const { db, rascunho, publicada } = bancoComRascunho();
  const daPublicada = idDe(
    db,
    "SELECT id FROM especialidade WHERE versao_id = ? AND nome = 'Cardiologia'",
    publicada,
  );
  // Aponta a regra do rascunho para a especialidade da versão publicada: a chave composta recusa.
  recusa(
    () =>
      db
        .prepare("UPDATE regra SET especialidade_id = ? WHERE versao_id = ? AND codigo = 'CAR-01'")
        .run(daPublicada, rascunho),
    /FOREIGN KEY constraint failed/,
  );
  const doRascunho = idDe(
    db,
    "SELECT id FROM especialidade WHERE versao_id = ? AND nome = 'Cardiologia'",
    rascunho,
  );
  recusa(
    () =>
      db
        .prepare("UPDATE regra SET especialidade_id = ? WHERE versao_id = ? AND codigo = 'GER-01'")
        .run(doRascunho, rascunho),
    /CHECK constraint failed/,
  );
  recusa(
    () =>
      db
        .prepare(
          "UPDATE regra SET especialidade_id = NULL WHERE versao_id = ? AND codigo = 'CAR-01'",
        )
        .run(rascunho),
    /CHECK constraint failed/,
  );
});

test('[A-01] regra VALIDADA exige data e responsável; PROVISORIA exige observação', () => {
  const { db, rascunho } = bancoComRascunho();
  recusa(
    () =>
      db
        .prepare("UPDATE regra SET status = 'VALIDADA' WHERE versao_id = ? AND codigo = 'GAS-01'")
        .run(rascunho),
    /CHECK constraint failed/,
  );
  recusa(
    () =>
      db
        .prepare(
          "UPDATE regra SET status = 'PROVISORIA', observacao = NULL WHERE versao_id = ? AND codigo = 'CAR-01'",
        )
        .run(rascunho),
    /CHECK constraint failed/,
  );
  db.prepare(
    "UPDATE regra SET status = 'VALIDADA', validada_em = '2026-11-20', validada_por = 'Teste' WHERE versao_id = ? AND codigo = 'GAS-01'",
  ).run(rascunho);
});

test('[ADR-10] no máximo uma versão publicada e um rascunho por vez', () => {
  const { db, publicada } = bancoComRascunho();
  const copiar = (numero, situacao, publicadaEm) =>
    db
      .prepare(
        `INSERT INTO versao_catalogo (numero, situacao, protocolo_id, generico_trecho, generico_pagina,
                                      criada_em, atualizada_em, publicada_em)
         SELECT ?, ?, protocolo_id, generico_trecho, generico_pagina, criada_em, atualizada_em, ?
           FROM versao_catalogo WHERE id = ?`,
      )
      .run(numero, situacao, publicadaEm, publicada);
  recusa(() => copiar('9.0.0', 'RASCUNHO', null), /UNIQUE constraint failed/);
  recusa(() => copiar('9.0.1', 'PUBLICADA', '2026-11-20T00:00:00Z'), /UNIQUE constraint failed/);
  recusa(() => copiar('1.1.0', 'ARQUIVADA', '2026-11-20T00:00:00Z'), /UNIQUE constraint failed/);
  recusa(() => copiar('1.3', 'ARQUIVADA', '2026-11-20T00:00:00Z'), /CHECK constraint failed/);
  recusa(() => copiar('1..3', 'ARQUIVADA', '2026-11-20T00:00:00Z'), /CHECK constraint failed/);
});

test('[ADR-10] versão publicada não muda: conteúdo, cabeçalho e exclusão são recusados', () => {
  const { db, publicada } = bancoComRascunho();
  const travada = /não pode ser alterada|só o rascunho pode ser descartado/;
  recusa(
    () => db.prepare("UPDATE regra SET indicacao = 'x' WHERE versao_id = ?").run(publicada),
    travada,
  );
  recusa(() => db.prepare('DELETE FROM exigencia WHERE versao_id = ?').run(publicada), travada);
  recusa(
    () => db.prepare("UPDATE especialidade SET nome = 'x' WHERE versao_id = ?").run(publicada),
    travada,
  );
  recusa(() => db.prepare('DELETE FROM cid_generico WHERE versao_id = ?').run(publicada), travada);
  recusa(() => db.prepare('DELETE FROM criterio_cid WHERE versao_id = ?').run(publicada), travada);
  recusa(
    () =>
      db.prepare("UPDATE grupo_exigencias SET modo = 'TODOS' WHERE versao_id = ?").run(publicada),
    travada,
  );
  recusa(
    () => db.prepare("UPDATE versao_catalogo SET numero = '1.1.9' WHERE id = ?").run(publicada),
    travada,
  );
  recusa(
    () =>
      db.prepare("UPDATE versao_catalogo SET situacao = 'RASCUNHO' WHERE id = ?").run(publicada),
    travada,
  );
  recusa(() => db.prepare('DELETE FROM versao_catalogo WHERE id = ?').run(publicada), travada);
  // A única mudança aceita: virar ARQUIVADA (ao publicar outra), e daí em diante nada mais muda.
  db.prepare("UPDATE versao_catalogo SET situacao = 'ARQUIVADA' WHERE id = ?").run(publicada);
  recusa(
    () =>
      db.prepare("UPDATE versao_catalogo SET situacao = 'PUBLICADA' WHERE id = ?").run(publicada),
    travada,
  );
});

test('[ADR-10] o rascunho é editável e pode ser descartado em cascata; não vira ARQUIVADA direto', () => {
  const { db, rascunho } = bancoComRascunho();
  db.prepare("UPDATE regra SET indicacao = 'nova' WHERE versao_id = ? AND codigo = 'CAR-01'").run(
    rascunho,
  );
  recusa(
    () =>
      db
        .prepare(
          "UPDATE versao_catalogo SET situacao = 'ARQUIVADA', publicada_em = 'x' WHERE id = ?",
        )
        .run(rascunho),
    /não pode ser alterada/,
  );
  db.prepare('DELETE FROM versao_catalogo WHERE id = ?').run(rascunho);
  for (const tabela of [
    'especialidade',
    'regra',
    'criterio_cid',
    'grupo_exigencias',
    'exigencia',
    'cid_generico',
  ]) {
    assert.equal(
      db.prepare(`SELECT count(*) AS n FROM ${tabela} WHERE versao_id = ?`).get(rascunho).n,
      0,
      tabela,
    );
  }
});

test('[ADR-10] dupla conferência no banco: quem publica não pode ser quem fez a última alteração', () => {
  const { db, ana, rascunho } = bancoComRascunho();
  recusa(
    () =>
      db
        .prepare(
          "UPDATE versao_catalogo SET situacao = 'PUBLICADA', publicada_em = 'agora', publicada_por = ? WHERE id = ?",
        )
        .run(ana.id, rascunho),
    /CHECK constraint failed/,
  );
});

test('[RNF004] a estatística só aceita achados coerentes e rodada com 36 caracteres', () => {
  const { db, publicada } = bancoComRascunho();
  const esp = idDe(
    db,
    "SELECT id FROM especialidade WHERE versao_id = ? AND nome = 'Cardiologia'",
    publicada,
  );
  const nova = (rodada) =>
    db
      .prepare(
        "INSERT INTO verificacao (rodada, ordem, dia, versao_id, especialidade_id, situacao) VALUES (?, 1, '2026-11-20', ?, ?, 'SEM_PENDENCIAS')",
      )
      .run(rodada, publicada, esp);
  recusa(() => nova('curta'), /CHECK constraint failed/);
  const verificacao = Number(nova('00000000-0000-4000-8000-000000000001').lastInsertRowid);
  const exigencia = idDe(
    db,
    "SELECT id FROM exigencia WHERE versao_id = ? AND codigo = 'CAR-01.1'",
    publicada,
  );
  const achado = (tipo, ex) =>
    db
      .prepare('INSERT INTO achado (verificacao_id, tipo, exigencia_id) VALUES (?, ?, ?)')
      .run(verificacao, tipo, ex);
  recusa(() => achado('EXIGENCIA_NAO_ATENDIDA', null), /CHECK constraint failed/);
  recusa(() => achado('CID_GENERICO', exigencia), /CHECK constraint failed/);
  recusa(() => achado('REGRA_PROVISORIA', null), /CHECK constraint failed/);
  achado('EXIGENCIA_NAO_ATENDIDA', exigencia);
  achado('CID_SEM_REGRA', null);
});
