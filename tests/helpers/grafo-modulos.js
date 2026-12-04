#!/usr/bin/env node
/**
 * Grafos de dependências extraídos do código real: o do navegador (src/js, imports estáticos) e o
 * do servidor (servidor/, imports estáticos e dinâmicos). Usados pelo teste de arquitetura
 * (tests/architecture/dependencias.test.js).
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const RAIZ = path.resolve(import.meta.dirname, '..', '..');
const IMPORT = /import\s+(?:[^'"]*?from\s+)?['"]([^'"]+)['"]/g;
const IMPORT_DINAMICO = /import\(\s*['"]([^'"]+)['"]\s*\)/g;

async function listar(dir) {
  const itens = await readdir(dir, { withFileTypes: true });
  const arquivos = await Promise.all(
    itens.map((i) => (i.isDirectory() ? listar(path.join(dir, i.name)) : [path.join(dir, i.name)])),
  );
  return arquivos.flat().filter((a) => a.endsWith('.js'));
}

/** Grafo do código do navegador; `pasta` é a que contém js/ (o padrão é src). */
export async function construirGrafo(raiz = RAIZ, pasta = 'src') {
  const base = path.join(raiz, pasta, 'js');
  const modulos = (await listar(base)).map((a) => path.relative(base, a).split(path.sep).join('/'));
  const arestas = [];
  const externos = [];
  for (const modulo of modulos) {
    const texto = await readFile(path.join(base, modulo), 'utf8');
    for (const [, alvo] of texto.matchAll(IMPORT)) {
      if (!alvo.startsWith('.')) {
        externos.push({ de: modulo, alvo });
        continue;
      }
      const resolvido = path.posix.normalize(path.posix.join(path.posix.dirname(modulo), alvo));
      arestas.push({ de: modulo, para: resolvido });
    }
  }
  return { modulos, arestas, externos };
}

export const camadaDe = (modulo) => (modulo.includes('/') ? modulo.split('/')[0] : 'raiz');

/**
 * Grafo do servidor. Os caminhos são relativos à raiz do projeto ("servidor/http/rotas.js"), porque
 * os serviços também importam o Model compartilhado de src/js/models.
 */
export async function construirGrafoDoServidor(raiz = RAIZ) {
  const base = path.join(raiz, 'servidor');
  const modulos = (await listar(base)).map((a) => path.relative(raiz, a).split(path.sep).join('/'));
  const arestas = [];
  const externos = [];
  for (const modulo of modulos) {
    const texto = await readFile(path.join(raiz, modulo), 'utf8');
    const alvos = [...texto.matchAll(IMPORT), ...texto.matchAll(IMPORT_DINAMICO)].map((m) => m[1]);
    for (const alvo of alvos) {
      if (!alvo.startsWith('.')) {
        externos.push({ de: modulo, alvo });
        continue;
      }
      arestas.push({
        de: modulo,
        para: path.posix.normalize(path.posix.join(path.posix.dirname(modulo), alvo)),
      });
    }
  }
  return { modulos, arestas, externos };
}

/** Camada de um módulo no grafo do servidor: banco, repositorios, servicos, http, raiz ou modelos. */
export function camadaDoServidor(modulo) {
  if (modulo.startsWith('src/js/models/')) return 'modelos';
  if (!modulo.startsWith('servidor/')) return `fora:${modulo}`;
  const partes = modulo.split('/');
  return partes.length === 2 ? 'raiz' : partes[1];
}

export function encontrarCiclo({ modulos, arestas }) {
  const vizinhos = new Map(
    modulos.map((m) => [m, arestas.filter((a) => a.de === m).map((a) => a.para)]),
  );
  const estado = new Map();
  const visitar = (no, trilha) => {
    if (estado.get(no) === 'fim') return null;
    if (estado.get(no) === 'em-visita') return [...trilha, no];
    estado.set(no, 'em-visita');
    for (const vizinho of vizinhos.get(no) ?? []) {
      const ciclo = visitar(vizinho, [...trilha, no]);
      if (ciclo) return ciclo;
    }
    estado.set(no, 'fim');
    return null;
  };
  for (const m of modulos) {
    const ciclo = visitar(m, []);
    if (ciclo) return ciclo;
  }
  return null;
}

/** Módulos que a `entrada` alcança por imports (inclusive ela mesma). */
export function alcancaveis({ arestas }, entrada) {
  const vistos = new Set([entrada]);
  const fila = [entrada];
  while (fila.length > 0) {
    const atual = fila.pop();
    for (const a of arestas.filter((x) => x.de === atual && !vistos.has(x.para))) {
      vistos.add(a.para);
      fila.push(a.para);
    }
  }
  return vistos;
}

export function gerarPlantUml({ modulos, arestas }) {
  const id = (m) => m.replace(/[^\w]/g, '_');
  const camadas = ['models', 'controllers', 'views', 'raiz'];
  const rotulos = {
    models: 'models (Model: entidades, regras e catálogo)',
    controllers: 'controllers (Controller: fluxo e carga)',
    views: 'views (View: telas)',
    raiz: 'composição (app, main, app-gestao, gestao, config)',
  };
  const linhas = [
    '@startuml',
    '!include style.puml',
    'skinparam componentStyle rectangle',
    'left to right direction',
    'title Visão de módulos (gerada do código por tests/helpers/grafo-modulos.js)',
  ];
  for (const camada of camadas) {
    const doGrupo = modulos.filter((m) => camadaDe(m) === camada);
    linhas.push(`package "${rotulos[camada]}" {`);
    for (const m of doGrupo) linhas.push(`  [${path.posix.basename(m, '.js')}] as ${id(m)}`);
    linhas.push('}');
  }
  for (const a of arestas) linhas.push(`${id(a.de)} --> ${id(a.para)}`);
  linhas.push('@enduml');
  return linhas.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const grafo = await construirGrafo();
  console.log(
    `Módulos: ${grafo.modulos.length} · dependências internas: ${grafo.arestas.length} · externas: ${grafo.externos.length}`,
  );
  const i = process.argv.indexOf('--puml');
  if (i > -1) await writeFile(process.argv[i + 1], `${gerarPlantUml(grafo)}\n`);
}
