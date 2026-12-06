/**
 * Raiz de composição do servidor: liga banco → repositórios → casos de uso → HTTP. Usada pelo
 * iniciar.js e pelos testes (que passam um banco em memória e um relógio controlado).
 */
import path from 'node:path';
import { RepositorioCatalogo } from './repositorios/repositorio-catalogo.js';
import { RepositorioUsuarios } from './repositorios/repositorio-usuarios.js';
import { RepositorioVerificacoes } from './repositorios/repositorio-verificacoes.js';
import { prepararDadosIniciais } from './servicos/carga-inicial.js';
import { Limitador } from './servicos/limitador.js';
import { ServicoAutenticacao } from './servicos/servico-autenticacao.js';
import { ServicoCatalogo } from './servicos/servico-catalogo.js';
import { ServicoVerificacoes } from './servicos/servico-verificacoes.js';
import { criarRotas } from './http/rotas.js';
import { criarServidorHttp } from './http/servidor-http.js';

/** Pasta das páginas, estilos e scripts servidos ao navegador. */
export const RAIZ_ESTATICA = path.resolve(import.meta.dirname, '..', 'src');

/** Resumos anônimos aceitos por endereço por minuto (impede encher a estatística em massa). */
export const RESUMOS_POR_MINUTO = 120;

export function criarAplicacao({
  db,
  relogio = () => new Date(),
  raizEstatica = RAIZ_ESTATICA,
  registrarErro,
}) {
  const repositorioCatalogo = new RepositorioCatalogo(db);
  const repositorioUsuarios = new RepositorioUsuarios(db);
  const repositorioVerificacoes = new RepositorioVerificacoes(db);
  const servicoCatalogo = new ServicoCatalogo({ repositorio: repositorioCatalogo, relogio });
  const servicoAutenticacao = new ServicoAutenticacao({
    repositorio: repositorioUsuarios,
    relogio,
  });
  const servicoVerificacoes = new ServicoVerificacoes({
    repositorioVerificacoes,
    repositorioCatalogo,
    relogio,
  });
  const limitadorDeResumos = new Limitador({
    maximo: RESUMOS_POR_MINUTO,
    janelaMs: 60_000,
    relogio: () => relogio().getTime(),
  });
  const rotas = criarRotas({
    catalogo: servicoCatalogo,
    verificacoes: servicoVerificacoes,
    autenticacao: servicoAutenticacao,
    limitadorDeResumos,
  });
  const servidor = criarServidorHttp({
    rotas,
    raizEstatica,
    autenticacao: servicoAutenticacao,
    registrarErro,
  });
  const partes = {
    servicoCatalogo,
    servicoAutenticacao,
    servicoVerificacoes,
    repositorioCatalogo,
    repositorioUsuarios,
    repositorioVerificacoes,
  };
  return {
    servidor,
    ...partes,
    prepararDadosIniciais: (opcoes) => prepararDadosIniciais(partes, opcoes),
  };
}
