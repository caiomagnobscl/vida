/**
 * UC-05 em texto: `npm run validar:catalogo` valida um arquivo de catálogo com o mesmo esquema do
 * navegador e do servidor, e o código de saída diz o resultado (0 válido, 1 inválido, 2 sem arquivo).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { RAIZ, catalogoSinteticoBruto } from '../helpers/fabrica.js';

const FERRAMENTA = path.join(RAIZ, 'ferramentas', 'validar-catalogo.js');

async function validar(...argumentos) {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [
      FERRAMENTA,
      ...argumentos,
    ]);
    return { codigo: 0, saida: stdout, erros: stderr };
  } catch (falha) {
    return { codigo: falha.code, saida: falha.stdout, erros: falha.stderr };
  }
}

test('[RF011,UC-05] sem argumento valida a carga inicial do banco (catálogo piloto 1.1.0)', async () => {
  const r = await validar();
  assert.equal(r.codigo, 0);
  assert.equal(r.saida.trim(), 'Catálogo válido: versão 1.1.0, 7 regras, 15 exigências.');
});

test('[RNF006,UC-05] arquivo com problema: lista os erros do esquema e sai com código 1', async () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'vida-catalogo-'));
  try {
    const catalogo = catalogoSinteticoBruto();
    catalogo.regras[1].paginaNoProtocolo = 0;
    const arquivo = path.join(pasta, 'catalogo.json');
    writeFileSync(arquivo, JSON.stringify(catalogo));
    const r = await validar(arquivo);
    assert.equal(r.codigo, 1);
    assert.match(r.saida, /^Catálogo inválido \(1 erro\(s\)\):/);
    assert.match(
      r.saida,
      /\$\.regras\[1\]\.paginaNoProtocolo: inteiro positivo obrigatório \(RNF006\)/,
    );

    writeFileSync(arquivo, '{ isto não é JSON');
    const quebrado = await validar(arquivo);
    assert.equal(quebrado.codigo, 1);
    assert.match(quebrado.saida, /\$: JSON inválido/);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('[UC-05] arquivo que não existe: mensagem clara e código 2', async () => {
  const r = await validar(path.join(tmpdir(), 'nao-existe-vida.json'));
  assert.equal(r.codigo, 2);
  assert.match(r.erros, /Não foi possível ler .*nao-existe-vida\.json: ENOENT/);
});
