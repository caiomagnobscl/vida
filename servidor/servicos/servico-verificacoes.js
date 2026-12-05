/**
 * Casos de uso da estatística anônima (PB12): registrar o resumo de cada verificação e montar o
 * painel do gestor (STK04). Conta por encaminhamento ("rodada"), não por clique em Verificar.
 * @req PB12 RNF004
 */
import { TipoDeAchado } from '../../src/js/models/enums.js';
import { SituacaoDaVersao } from '../repositorios/repositorio-catalogo.js';
import { dataValida, diaNoFuso, diasAntes } from './datas.js';
import { invalido, muitasTentativas } from './erros.js';
import { indexarCatalogo, validarConteudo, validarForma } from './validar-resumo.js';

/** Verificações aceitas por encaminhamento: acima disso é repetição, não uso real. */
export const MAXIMO_POR_RODADA = 50;
export const DIAS_PADRAO_DO_PAINEL = 30;
const LIMITE_DO_PERIODO_EM_DIAS = 366;

const percentual = (parte, todo) => (todo > 0 ? Math.round((parte / todo) * 1000) / 10 : 0);

/** Problemas do filtro do painel (datas, ordem, tamanho do período e da especialidade). */
function errosDoFiltro({ de, ate, especialidade }) {
  const erros = [];
  if (!dataValida(de)) erros.push('de: data AAAA-MM-DD inválida');
  if (!dataValida(ate)) erros.push('ate: data AAAA-MM-DD inválida');
  if (erros.length === 0 && de > ate) erros.push('de: deve ser igual ou anterior a "ate"');
  if (erros.length === 0 && de < diasAntes(ate, LIMITE_DO_PERIODO_EM_DIAS)) {
    erros.push(`período: no máximo ${LIMITE_DO_PERIODO_EM_DIAS} dias`);
  }
  if (especialidade !== null && especialidade.length > 100) {
    erros.push('especialidade: nome longo demais');
  }
  return erros;
}

export class ServicoVerificacoes {
  constructor({ repositorioVerificacoes, repositorioCatalogo, relogio = () => new Date() }) {
    this.verificacoes = repositorioVerificacoes;
    this.catalogo = repositorioCatalogo;
    this.relogio = relogio;
    /** Versões publicadas não mudam: o índice de cada uma é montado uma vez só. */
    this.indices = new Map();
  }

  #daVersao(versaoId) {
    if (!this.indices.has(versaoId)) {
      this.indices.set(versaoId, {
        indice: indexarCatalogo(this.catalogo.exportar(versaoId)),
        ids: this.catalogo.idsDaVersao(versaoId),
      });
    }
    return this.indices.get(versaoId);
  }

  registrar(resumo) {
    const erros = validarForma(resumo);
    if (erros.length > 0) throw invalido('Resumo da verificação inválido.', erros);
    const versao = this.catalogo.versaoPorNumero(resumo.versaoCatalogo);
    if (!versao || versao.situacao === SituacaoDaVersao.RASCUNHO) {
      throw invalido('Resumo da verificação inválido.', [
        `$.versaoCatalogo: a versão ${resumo.versaoCatalogo} não foi publicada`,
      ]);
    }
    const { indice, ids } = this.#daVersao(versao.id);
    const errosDeConteudo = validarConteudo(resumo, indice);
    if (errosDeConteudo.length > 0) {
      throw invalido('Resumo da verificação inválido.', errosDeConteudo);
    }
    if (this.verificacoes.proximaOrdem(resumo.rodada) > MAXIMO_POR_RODADA) {
      throw muitasTentativas('Limite de verificações registradas para este encaminhamento.');
    }
    return this.verificacoes.registrar({
      rodada: resumo.rodada,
      dia: diaNoFuso(this.relogio()),
      versaoId: versao.id,
      especialidadeId: ids.especialidades.get(resumo.especialidade),
      situacao: resumo.situacao,
      regrasIds: resumo.regras.map((codigo) => ids.regras.get(codigo)),
      achados: resumo.achados.map((a) => ({
        tipo: a.tipo,
        exigenciaId: a.exigencia === null ? null : ids.exigencias.get(a.exigencia),
      })),
    });
  }

  /** Período padrão: os últimos 30 dias até hoje (fuso de Brasília). */
  #filtro({ de, ate, especialidade }) {
    const hoje = diaNoFuso(this.relogio());
    const filtro = {
      de: de || diasAntes(hoje, DIAS_PADRAO_DO_PAINEL - 1),
      ate: ate || hoje,
      especialidade: especialidade || null,
    };
    const erros = errosDoFiltro(filtro);
    if (erros.length > 0) throw invalido('Filtro do painel inválido.', erros);
    return filtro;
  }

  #especialidadesDoFiltro() {
    const publicada = this.catalogo.idNaSituacao(SituacaoDaVersao.PUBLICADA);
    const doCatalogo = publicada === null ? [] : this.catalogo.exportar(publicada).especialidades;
    return [...new Set([...doCatalogo, ...this.verificacoes.especialidadesComDados()])].sort(
      (a, b) => a.localeCompare(b, 'pt-BR'),
    );
  }

  painel(consulta = {}) {
    const filtro = this.#filtro(consulta);
    const totais = this.verificacoes.totais(filtro);
    const descrever = (linha) => ({
      ...linha,
      percentual: percentual(linha.encaminhamentos, totais.encaminhamentos),
      ...this.verificacoes.descreverExigencia(linha.exigencia),
    });
    return {
      filtro,
      especialidades: this.#especialidadesDoFiltro(),
      totais: {
        ...totais,
        percentualComPendencia: percentual(totais.comPendenciaNaPrimeira, totais.encaminhamentos),
        percentualResolvidos: percentual(
          totais.resolvidosAntesDoEnvio,
          totais.comPendenciaNaPrimeira,
        ),
      },
      pendencias: this.verificacoes
        .frequencia(filtro, TipoDeAchado.EXIGENCIA_NAO_ATENDIDA)
        .map(descrever),
      recomendacoes: this.verificacoes
        .frequencia(filtro, TipoDeAchado.RECOMENDACAO_NAO_ATENDIDA)
        .map(descrever),
      porEspecialidade: this.verificacoes.porEspecialidade(filtro),
      cobertura: this.verificacoes.cobertura(filtro),
    };
  }
}
