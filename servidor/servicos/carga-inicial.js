/**
 * Dados iniciais de um banco novo: o catálogo piloto (versão 1.1.0, transcrita no P1 e conferida no
 * P3) já publicado e as contas fictícias de demonstração (D03 do P1: nomes fictícios).
 * Banco que já tem dados não é tocado.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

export const CAMINHO_DO_CATALOGO_INICIAL = path.join(
  import.meta.dirname,
  '..',
  'banco',
  'catalogo-inicial.json',
);

/** Senha das contas de demonstração (dados fictícios, uso local). Está no README. */
export const SENHA_DE_DEMONSTRACAO = 'vida-demo-2026';

export const CONTAS_DE_DEMONSTRACAO = Object.freeze([
  { login: 'ana', nome: 'Ana Souza (fictícia)', perfil: 'MANTENEDOR' },
  { login: 'bruno', nome: 'Bruno Lima (fictício)', perfil: 'MANTENEDOR' },
  { login: 'carla', nome: 'Carla Dias (fictícia)', perfil: 'GESTOR' },
]);

export function lerCatalogoInicial() {
  return JSON.parse(readFileSync(CAMINHO_DO_CATALOGO_INICIAL, 'utf8'));
}

export function prepararDadosIniciais(
  { servicoCatalogo, servicoAutenticacao, repositorioCatalogo, repositorioUsuarios },
  { catalogoInicial = lerCatalogoInicial(), contas = CONTAS_DE_DEMONSTRACAO } = {},
) {
  const feito = { catalogo: false, contas: [] };
  if (repositorioCatalogo.numeros().length === 0) {
    servicoCatalogo.importarInicial(catalogoInicial);
    feito.catalogo = true;
  }
  if (repositorioUsuarios.quantidade() === 0) {
    for (const conta of contas) {
      servicoAutenticacao.cadastrar({ ...conta, senha: SENHA_DE_DEMONSTRACAO });
      feito.contas.push(conta);
    }
  }
  return feito;
}
