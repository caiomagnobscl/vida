/**
 * Inicialização como a equipe vai usar (node servidor/iniciar.js): cria o banco no primeiro uso,
 * mostra os endereços e as contas fictícias, não refaz a carga na segunda vez e encerra limpo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BANCO_PADRAO, lerConfiguracao, nodeCompativel } from '../../servidor/config.js';
import { RAIZ } from '../helpers/fabrica.js';

const INICIAR = path.join(RAIZ, 'servidor', 'iniciar.js');

/** Sobe o servidor numa porta livre e espera ele dizer o endereço; devolve o processo e a saída. */
function subir(banco, extra = {}) {
  const processo = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', INICIAR], {
    env: { ...process.env, PORTA: '0', HOST: '127.0.0.1', BANCO: banco, ...extra },
    stdio: 'pipe',
  });
  let saida = '';
  let erros = '';
  processo.stderr.on('data', (d) => {
    erros += d;
  });
  const pronto = new Promise((resolve, reject) => {
    processo.stdout.on('data', (d) => {
      saida += d;
      const endereco = /Verificador:\s+(http:\/\/127\.0\.0\.1:\d+)\//.exec(saida);
      if (endereco && saida.includes('Ctrl+C')) resolve(endereco[1]);
    });
    processo.on('exit', (codigo) => reject(new Error(`saiu com ${codigo}: ${erros}`)));
  });
  // Quem espera a falha (porta em uso) não aguarda "pronto": evita rejeição sem tratamento.
  pronto.catch(() => {});
  const terminou = new Promise((resolve) => processo.on('exit', (codigo) => resolve(codigo)));
  return { processo, pronto, terminou, saida: () => saida, erros: () => erros };
}

test('[ADR-10] primeira execução: cria o banco, publica o catálogo e lista as contas fictícias', async () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'vida-iniciar-'));
  const banco = path.join(pasta, 'dados', 'vida.db');
  try {
    const primeira = subir(banco);
    const base = await primeira.pronto;
    assert.ok(existsSync(banco));
    assert.match(primeira.saida(), /Banco novo: catálogo piloto 1\.1\.0 carregado e publicado\./);
    assert.match(primeira.saida(), /Área de gestão:\s+http:\/\/127\.0\.0\.1:\d+\/gestao\.html/);
    assert.match(primeira.saida(), /senha "vida-demo-2026"/);
    assert.match(
      primeira.saida(),
      /ana\s+MANTENEDOR[\s\S]*bruno\s+MANTENEDOR[\s\S]*carla\s+GESTOR/,
    );
    const catalogo = await (await fetch(`${base}/api/catalogo`)).json();
    assert.equal(catalogo.versao, '1.1.0');
    primeira.processo.kill('SIGTERM');
    assert.equal(await primeira.terminou, 0);

    const segunda = subir(banco);
    await segunda.pronto;
    assert.doesNotMatch(segunda.saida(), /Banco novo/);
    assert.doesNotMatch(segunda.saida(), /Contas de demonstração/);
    segunda.processo.kill('SIGINT');
    assert.equal(await segunda.terminou, 0);
    assert.equal(segunda.erros(), '', 'sem avisos nem erros no stderr');
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('[ADR-10] porta já em uso: mensagem clara e saída com erro', async () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'vida-iniciar-'));
  try {
    const primeira = subir(path.join(pasta, 'a.db'));
    const porta = new URL(await primeira.pronto).port;
    const segunda = subir(path.join(pasta, 'b.db'), { PORTA: porta });
    assert.equal(await segunda.terminou, 1);
    assert.match(segunda.erros(), new RegExp(`A porta ${porta} já está em uso`));
    primeira.processo.kill('SIGTERM');
    await primeira.terminou;
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('[ADR-10] configuração: padrões seguros e porta inválida recusada', () => {
  assert.deepEqual(lerConfiguracao({}), { porta: 3000, host: '127.0.0.1', banco: BANCO_PADRAO });
  assert.deepEqual(lerConfiguracao({ PORTA: '8080', HOST: '0.0.0.0', BANCO: '/tmp/x.db' }), {
    porta: 8080,
    host: '0.0.0.0',
    banco: '/tmp/x.db',
  });
  assert.throws(() => lerConfiguracao({ PORTA: 'abc' }), /PORTA inválida/);
  assert.throws(() => lerConfiguracao({ PORTA: '70000' }), /PORTA inválida/);
  assert.equal(
    path.relative(path.join(RAIZ, 'servidor'), BANCO_PADRAO),
    path.join('dados', 'vida.db'),
  );
});

test('[ADR-10] versão do Node: node:sqlite sem opção extra a partir da 22.13', () => {
  assert.equal(nodeCompativel('22.13.0'), true);
  assert.equal(nodeCompativel('22.12.9'), false);
  assert.equal(nodeCompativel('20.19.0'), false);
  assert.equal(nodeCompativel('24.1.0'), true);
  assert.equal(nodeCompativel(process.versions.node), true);
});
