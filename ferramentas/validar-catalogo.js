#!/usr/bin/env node
/**
 * Valida um arquivo de catálogo (JSON) pelo terminal, com o mesmo esquema do navegador e do servidor
 * (UC-05 em texto: InterfaceManutencao). Útil antes de trocar a carga inicial de um banco novo.
 * Uso, na pasta do projeto:  npm run validar:catalogo [-- caminho/do/catalogo.json]
 * Sem caminho, valida servidor/banco/catalogo-inicial.json. Sai com código 1 se houver erro.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { CarregadorCatalogo } from '../src/js/controllers/carregador-catalogo.js';
import { InterfaceManutencao } from '../src/js/views/interface-manutencao.js';

const PADRAO = path.join(import.meta.dirname, '..', 'servidor', 'banco', 'catalogo-inicial.json');
const caminho = process.argv[2] ?? PADRAO;

const ler = async (arquivo) => {
  try {
    return await readFile(arquivo, 'utf8');
  } catch (erro) {
    console.error(`Não foi possível ler ${arquivo}: ${erro.code ?? erro.message}`);
    process.exit(2);
  }
};

const interfaceDeTexto = new InterfaceManutencao(new CarregadorCatalogo(ler), (linha) =>
  console.log(linha),
);
const { ok } = await interfaceDeTexto.validarCatalogo(caminho);
process.exitCode = ok ? 0 : 1;
