/**
 * RNF004 reescrito pelo ADR-10: o verificador continua sem login e sem dado de paciente. Ele não
 * guarda nada no navegador, só fala com o próprio servidor (ler o catálogo publicado e mandar o
 * resumo anônimo) e não injeta HTML. O banco só tem colunas de estatística anônima.
 * Verificação estática do que é implantado: complementa, não substitui, a revisão humana.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { abrirBanco } from '../../servidor/banco/conexao.js';
import { CONFIG } from '../../src/js/config.js';
import { RAIZ } from '../helpers/fabrica.js';

async function arquivos(dir) {
  const itens = await readdir(dir, { withFileTypes: true });
  const lista = await Promise.all(
    itens.map((i) =>
      i.isDirectory() ? arquivos(path.join(dir, i.name)) : [path.join(dir, i.name)],
    ),
  );
  return lista.flat();
}
const lerTodos = async (extensoes, pasta = 'src') =>
  Promise.all(
    (await arquivos(path.join(RAIZ, pasta)))
      .filter((a) => extensoes.some((e) => a.endsWith(e)))
      .map(async (a) => ({
        arquivo: path.relative(RAIZ, a).split(path.sep).join('/'),
        texto: await readFile(a, 'utf8'),
      })),
  );

const PROIBIDOS = [
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bindexedDB\b/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\bsendBeacon\b/,
  /document\.cookie/,
  /\beval\s*\(/,
  /new\s+Function\s*\(/,
  /\.innerHTML\b/,
  /\.outerHTML\b/,
  /insertAdjacentHTML/,
];

/** Nomes de campo de dado pessoal de paciente, como palavra inteira (vale para acentos: "Órgão" não é "rg"). */
const DADO_PESSOAL =
  /(?<![\p{L}\p{N}_])(cpf|rg|cns|nomeDoPaciente|nome_do_paciente|dataDeNascimento|data_de_nascimento|prontuario)(?![\p{L}\p{N}_])/iu;

test('[RNF004] nenhum módulo do navegador usa armazenamento local, rede alternativa ou HTML injetado', async () => {
  const achados = [];
  for (const { arquivo, texto } of await lerTodos(['.js'])) {
    for (const padrao of PROIBIDOS) if (padrao.test(texto)) achados.push(`${arquivo}: ${padrao}`);
  }
  assert.deepEqual(achados, []);
});

test('[RNF004] fetch só nas duas raízes de composição (verificador e gestão), nunca no Model, View ou Controller', async () => {
  const comFetch = (await lerTodos(['.js']))
    .filter(({ texto }) => /\bfetch\s*\(/.test(texto))
    .map((f) => f.arquivo)
    .sort();
  assert.deepEqual(comFetch, ['src/js/gestao.js', 'src/js/main.js']);
});

test('[RNF004] o verificador só fala com o próprio servidor: caminhos relativos, sem endereço externo', async () => {
  for (const chave of ['caminhoCatalogo', 'caminhoVerificacoes']) {
    assert.match(CONFIG[chave], /^[a-z]+(\/[a-z]+)*$/, `${chave} deve ser relativo ao site`);
  }
  const achados = [];
  for (const { arquivo, texto } of await lerTodos(['.js', '.html', '.css'])) {
    if (/https?:\/\//.test(texto)) achados.push(arquivo);
  }
  assert.deepEqual(achados, [], 'nenhuma URL absoluta (http/https) em HTML, CSS ou JS implantável');
});

for (const pagina of ['index.html', 'gestao.html']) {
  test(`[RNF004] ${pagina}: CSP restritiva, sem script nem evento inline`, async () => {
    const html = await readFile(path.join(RAIZ, 'src', pagina), 'utf8');
    const csp = html.match(/Content-Security-Policy"\s+content="([^"]+)"/)?.[1] ?? '';
    for (const diretiva of [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "connect-src 'self'",
      "form-action 'none'",
    ]) {
      assert.ok(csp.includes(diretiva), `CSP sem ${diretiva}`);
    }
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, 'script inline');
    assert.doesNotMatch(html, /\son\w+\s*=/, 'manipulador de evento inline');
  });
}

test('[RNF004,RST01] catálogo, código e esquema do banco não têm campos de dado pessoal de paciente', async () => {
  const textos = [
    ...(await lerTodos(['.json', '.js'])),
    ...(await lerTodos(['.js', '.json', '.sql'], 'servidor')),
  ];
  const achados = textos.filter(({ texto }) => DADO_PESSOAL.test(texto)).map((f) => f.arquivo);
  assert.deepEqual(achados, []);
  assert.ok(DADO_PESSOAL.test('{"cpf": "x"}') && DADO_PESSOAL.test('data_de_nascimento TEXT'));
  assert.ok(!DADO_PESSOAL.test('Órgão regulador') && !DADO_PESSOAL.test('args'));
});

test('[RNF004,PB12] banco: as tabelas são só as previstas e as de estatística não guardam CID, hora ou pessoa', () => {
  const db = abrirBanco(':memory:');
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
  const colunas = (tabela) =>
    db
      .prepare(`PRAGMA table_info(${tabela})`)
      .all()
      .map((c) => c.name);
  assert.deepEqual(colunas('verificacao'), [
    'id',
    'rodada',
    'ordem',
    'dia',
    'versao_id',
    'especialidade_id',
    'situacao',
  ]);
  assert.deepEqual(colunas('verificacao_regra'), ['verificacao_id', 'regra_id']);
  assert.deepEqual(colunas('achado'), ['id', 'verificacao_id', 'tipo', 'exigencia_id']);
  db.close();
});

test('[PB12] o servidor valida o resumo com as mesmas constantes que o verificador usa para montá-lo', async () => {
  const texto = await readFile(
    path.join(RAIZ, 'servidor', 'servicos', 'validar-resumo.js'),
    'utf8',
  );
  assert.match(texto, /from '\.\.\/\.\.\/src\/js\/models\/resumo-anonimo\.js'/);
  for (const nome of [
    'CAMPOS_DO_RESUMO',
    'CAMPOS_DO_ACHADO',
    'TIPOS_REGISTRADOS',
    'PADRAO_DE_RODADA',
  ]) {
    assert.match(texto, new RegExp(`\\b${nome}\\b`), `validar-resumo.js deveria usar ${nome}`);
  }
});
