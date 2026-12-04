/**
 * Conexão com o banco SQLite embutido no Node (node:sqlite, sem pacote externo — ADR-10).
 * Abre o arquivo (ou ':memory:' nos testes), liga as chaves estrangeiras e aplica o esquema quando
 * o banco é novo. A versão do esquema fica em PRAGMA user_version: uma mudança futura de tabelas
 * entra como uma nova etapa em MIGRACOES, sem apagar dados.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = path.join(import.meta.dirname, 'schema.sql');

/** Etapas do esquema, na ordem. A posição + 1 é o user_version depois de aplicá-la. */
const MIGRACOES = [() => readFileSync(SCHEMA, 'utf8')];

export const VERSAO_DO_ESQUEMA = MIGRACOES.length;

function versaoAtual(db) {
  return db.prepare('PRAGMA user_version').get().user_version;
}

function migrar(db) {
  const atual = versaoAtual(db);
  if (atual > VERSAO_DO_ESQUEMA) {
    throw new Error(
      `O banco usa o esquema ${atual}, mais novo que o deste código (${VERSAO_DO_ESQUEMA}). Atualize o VIDA.`,
    );
  }
  for (let etapa = atual; etapa < VERSAO_DO_ESQUEMA; etapa += 1) {
    transacao(db, () => {
      db.exec(MIGRACOES[etapa]());
      db.exec(`PRAGMA user_version = ${etapa + 1}`);
    });
  }
}

/** Abre o banco. Caminho de arquivo cria a pasta se preciso; ':memory:' é um banco descartável. */
export function abrirBanco(caminho) {
  if (caminho !== ':memory:') mkdirSync(path.dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec('PRAGMA foreign_keys = ON');
  migrar(db);
  return db;
}

/** Bancos com transação aberta por esta função (contagem própria: não depende da versão do Node). */
const abertas = new WeakSet();

/**
 * Executa `funcao` numa transação: ou tudo é gravado, ou nada. Uma transação já aberta (chamada
 * dentro de outra) é reaproveitada, sem abrir uma segunda.
 */
export function transacao(db, funcao) {
  if (abertas.has(db)) return funcao();
  db.exec('BEGIN IMMEDIATE');
  abertas.add(db);
  try {
    const resultado = funcao();
    db.exec('COMMIT');
    return resultado;
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  } finally {
    abertas.delete(db);
  }
}
