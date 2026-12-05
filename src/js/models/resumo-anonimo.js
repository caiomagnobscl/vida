/**
 * Resumo anônimo de uma verificação, para a estatística do gestor (PB12, ADR-10).
 * Leva só códigos do catálogo: versão, especialidade, regras aplicadas, situação e o que ficou
 * pendente. Nada do que o profissional digitou entra no resumo (nem o CID), e nada identifica
 * pessoa. O servidor aceita exatamente estes campos: servidor/servicos/validar-resumo.js usa as
 * mesmas listas, e o teste de privacidade confere que as duas pontas concordam.
 * @req PB12 RNF004
 */
import { Abrangencia, SituacaoDoRelatorio, TipoDeAchado } from './enums.js';

export const CAMPOS_DO_RESUMO = Object.freeze([
  'rodada',
  'versaoCatalogo',
  'especialidade',
  'regras',
  'situacao',
  'achados',
]);

export const CAMPOS_DO_ACHADO = Object.freeze(['tipo', 'exigencia']);

/** Achados que interessam à estatística. Avisos sobre a própria regra ficam de fora. */
export const TIPOS_REGISTRADOS = Object.freeze([
  TipoDeAchado.CID_GENERICO,
  TipoDeAchado.CID_SEM_REGRA,
  TipoDeAchado.EXIGENCIA_NAO_ATENDIDA,
  TipoDeAchado.RECOMENDACAO_NAO_ATENDIDA,
]);

/** Tipos que apontam uma exigência do catálogo; os de CID não apontam nenhuma. */
export const TIPOS_COM_EXIGENCIA = Object.freeze([
  TipoDeAchado.EXIGENCIA_NAO_ATENDIDA,
  TipoDeAchado.RECOMENDACAO_NAO_ATENDIDA,
]);

/** Achados que tornam a situação COM_PENDENCIAS (são os bloqueantes do motor). */
export const TIPOS_BLOQUEANTES = Object.freeze([
  TipoDeAchado.CID_GENERICO,
  TipoDeAchado.EXIGENCIA_NAO_ATENDIDA,
]);

/** Identificador de rodada: UUID versão 4 em minúsculas. */
export const PADRAO_DE_RODADA =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * Monta o resumo de um relatório. `regras` são as regras aplicadas na verificação (gerais e da
 * especialidade); só os códigos das regras da especialidade entram. Num grupo "ao menos um", o
 * achado aponta a primeira exigência do grupo (o mesmo identificador que o motor usa).
 */
export function resumirVerificacao({ relatorio, regras, rodada }) {
  if (!Object.values(SituacaoDoRelatorio).includes(relatorio.situacao)) {
    throw new Error('Situação do relatório não calculada: não há o que resumir.');
  }
  return {
    rodada,
    versaoCatalogo: relatorio.contexto.versaoCatalogo,
    especialidade: relatorio.contexto.especialidade,
    regras: regras.filter((r) => r.abrangencia === Abrangencia.ESPECIALIDADE).map((r) => r.codigo),
    situacao: relatorio.situacao,
    achados: relatorio.achados
      .filter((a) => TIPOS_REGISTRADOS.includes(a.tipo))
      .map((a) => ({
        tipo: a.tipo,
        exigencia: TIPOS_COM_EXIGENCIA.includes(a.tipo) ? a.idExigencia : null,
      })),
  };
}

/**
 * Nova rodada a partir de 16 bytes aleatórios (`aleatorio(16)` devolve um Uint8Array). Usa
 * getRandomValues, que existe mesmo fora de contexto seguro (randomUUID não existe numa página aberta por endereço IP sem HTTPS).
 */
export function novaRodada(aleatorio) {
  const bytes = aleatorio(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}
