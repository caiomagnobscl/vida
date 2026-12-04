/**
 * Testes de arquitetura (fitness functions) derivados das decisões ADR-03 (MVC no navegador) e
 * ADR-10 (servidor em camadas). Falham se o código violar a separação em camadas, criar ciclo ou
 * trouxer dependência externa.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import {
  alcancaveis,
  camadaDe,
  camadaDoServidor,
  construirGrafo,
  construirGrafoDoServidor,
  encontrarCiclo,
} from '../helpers/grafo-modulos.js';
import { RAIZ } from '../helpers/fabrica.js';

const PERMITIDO = {
  models: ['models'],
  controllers: ['models', 'controllers'],
  views: ['models', 'views'],
  raiz: ['models', 'controllers', 'views', 'raiz'],
};

/** http → servicos → repositorios → banco; os serviços usam o Model compartilhado do navegador. */
const PERMITIDO_NO_SERVIDOR = {
  banco: ['banco'],
  repositorios: ['repositorios', 'banco'],
  servicos: ['servicos', 'repositorios', 'modelos'],
  http: ['http', 'servicos'],
  raiz: ['raiz', 'banco', 'repositorios', 'servicos', 'http'],
};

test('[RNF003] ADR-03 (MVC): cada pasta só depende das permitidas (Model isolado; View e Controller dependem do Model)', async () => {
  const { arestas } = await construirGrafo();
  const violacoes = arestas.filter((a) => !PERMITIDO[camadaDe(a.de)].includes(camadaDe(a.para)));
  assert.deepEqual(violacoes, [], `dependências proibidas: ${JSON.stringify(violacoes)}`);
});

test('[RNF003] ADR-03 (MVC): o Model não depende de View nem de Controller', async () => {
  const { arestas } = await construirGrafo();
  const doModel = arestas.filter((a) => camadaDe(a.de) === 'models');
  assert.ok(doModel.length > 0);
  assert.ok(doModel.every((a) => camadaDe(a.para) === 'models'));
});

test('[RNF003] não há ciclos de dependência entre módulos (navegador e servidor)', async () => {
  assert.equal(encontrarCiclo(await construirGrafo()), null);
  assert.equal(encontrarCiclo(await construirGrafoDoServidor()), null);
});

test('[RNF004] o código do navegador não tem dependências externas nem módulos de Node', async () => {
  const { externos } = await construirGrafo();
  assert.deepEqual(externos, []);
});

test('[ADR-10] verificador e gestão são entradas separadas: a gestão não entra na página do profissional', async () => {
  const grafo = await construirGrafo();
  const doVerificador = alcancaveis(grafo, 'main.js');
  const daGestao = alcancaveis(grafo, 'gestao.js');
  assert.ok([...doVerificador].every((m) => !m.startsWith('views/gestao/')));
  assert.ok(!doVerificador.has('controllers/controlador-gestao.js'));
  assert.ok(!doVerificador.has('models/edicao-catalogo.js'));
  assert.ok(!daGestao.has('controllers/registro-anonimo.js'));
  assert.ok(daGestao.has('models/esquema-catalogo.js'), 'a gestão valida com o mesmo esquema');
});

test('[ADR-10] servidor em camadas: http → serviços → repositórios → banco', async () => {
  const { arestas } = await construirGrafoDoServidor();
  assert.ok(arestas.length > 20);
  const violacoes = arestas.filter(
    (a) =>
      !(PERMITIDO_NO_SERVIDOR[camadaDoServidor(a.de)] ?? []).includes(camadaDoServidor(a.para)),
  );
  assert.deepEqual(violacoes, [], `dependências proibidas: ${JSON.stringify(violacoes)}`);
});

test('[ADR-10] o servidor só usa módulos nativos do Node (node:...): nenhum pacote para instalar', async () => {
  const { externos } = await construirGrafoDoServidor();
  assert.ok(externos.length > 0);
  assert.deepEqual(
    externos.filter((e) => !e.alvo.startsWith('node:')),
    [],
  );
  const pacote = JSON.parse(await readFile(path.join(RAIZ, 'package.json'), 'utf8'));
  assert.equal(pacote.dependencies, undefined, 'package.json da raiz sem dependências');
  assert.equal(pacote.devDependencies, undefined);
});

test('[ADR-10] o Model que o servidor reutiliza não usa nada do navegador', async () => {
  const servidor = await construirGrafoDoServidor();
  const navegador = await construirGrafo();
  const usados = new Set(
    servidor.arestas
      .filter((a) => a.para.startsWith('src/js/'))
      .map((a) => a.para.slice('src/js/'.length)),
  );
  const todos = new Set([...usados].flatMap((m) => [...alcancaveis(navegador, m)]));
  assert.ok(todos.size >= 4);
  for (const modulo of todos) {
    assert.equal(camadaDe(modulo), 'models', `${modulo} não é do Model`);
    const texto = (await readFile(path.join(RAIZ, 'src', 'js', modulo), 'utf8'))
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(texto, /\b(document|window|navigator|fetch|crypto)\b/, modulo);
  }
});

test('[ADR-10] ferramentas de linha de comando: só módulos nativos e o código do próprio VIDA', async () => {
  const pasta = path.join(RAIZ, 'ferramentas');
  const arquivos = (await readdir(pasta)).filter((a) => a.endsWith('.js'));
  assert.ok(arquivos.length > 0);
  for (const arquivo of arquivos) {
    const texto = await readFile(path.join(pasta, arquivo), 'utf8');
    const alvos = [...texto.matchAll(/import\s+(?:[^'"]*?from\s+)?['"]([^'"]+)['"]/g)].map(
      (m) => m[1],
    );
    const estranhos = alvos.filter((a) => !a.startsWith('node:') && !a.startsWith('../src/js/'));
    assert.deepEqual(estranhos, [], arquivo);
  }
});
