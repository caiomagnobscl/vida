/**
 * Repositório da estatística anônima (PB12): grava o resumo de cada verificação e responde às
 * consultas do painel do gestor. Conta encaminhamentos pela "rodada" (número aleatório por
 * encaminhamento), para que verificar de novo o mesmo encaminhamento não infle os números.
 * @req PB12 RNF004
 */
import { transacao } from '../banco/conexao.js';

/** Verificações do período (e da especialidade, se pedida): base de todas as consultas. */
const FILTRADAS = `
  filtradas AS (
    SELECT v.id, v.rodada, v.ordem, v.situacao, e.nome AS especialidade
      FROM verificacao v JOIN especialidade e ON e.id = v.especialidade_id
     WHERE v.dia BETWEEN $de AND $ate
       AND ($especialidade IS NULL OR e.nome = $especialidade))`;

const parametros = ({ de, ate, especialidade = null }) => ({ de, ate, especialidade });

export class RepositorioVerificacoes {
  constructor(db) {
    this.db = db;
  }

  proximaOrdem(rodada) {
    return this.db
      .prepare('SELECT coalesce(max(ordem), 0) + 1 AS ordem FROM verificacao WHERE rodada = ?')
      .get(rodada).ordem;
  }

  /** Grava a verificação, as regras aplicadas e os achados numa só transação. */
  registrar({ rodada, dia, versaoId, especialidadeId, situacao, regrasIds, achados }) {
    return transacao(this.db, () => {
      const ordem = this.proximaOrdem(rodada);
      const { lastInsertRowid } = this.db
        .prepare(
          `INSERT INTO verificacao (rodada, ordem, dia, versao_id, especialidade_id, situacao)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(rodada, ordem, dia, versaoId, especialidadeId, situacao);
      const id = Number(lastInsertRowid);
      const novaRegra = this.db.prepare(
        'INSERT INTO verificacao_regra (verificacao_id, regra_id) VALUES (?, ?)',
      );
      regrasIds.forEach((regraId) => novaRegra.run(id, regraId));
      const novoAchado = this.db.prepare(
        'INSERT INTO achado (verificacao_id, tipo, exigencia_id) VALUES (?, ?, ?)',
      );
      achados.forEach(({ tipo, exigenciaId }) => novoAchado.run(id, tipo, exigenciaId));
      return { id, ordem };
    });
  }

  /**
   * Totais do período. "Resolvidos antes do envio": encaminhamentos cuja primeira verificação teve
   * pendência e a última não — o efeito que o VIDA quer produzir (OBJ01).
   */
  totais(filtro) {
    const linha = this.db
      .prepare(
        `WITH ${FILTRADAS},
         por_rodada AS (
           SELECT f.rodada,
                  (SELECT p.situacao FROM filtradas p WHERE p.rodada = f.rodada ORDER BY p.ordem LIMIT 1) AS primeira,
                  (SELECT u.situacao FROM filtradas u WHERE u.rodada = f.rodada ORDER BY u.ordem DESC LIMIT 1) AS ultima
             FROM filtradas f GROUP BY f.rodada)
         SELECT (SELECT count(*) FROM filtradas) AS verificacoes,
                count(*) AS encaminhamentos,
                coalesce(sum(primeira = 'COM_PENDENCIAS'), 0) AS comPendenciaNaPrimeira,
                coalesce(sum(primeira = 'COM_PENDENCIAS' AND ultima = 'SEM_PENDENCIAS'), 0)
                  AS resolvidosAntesDoEnvio
           FROM por_rodada`,
      )
      .get(parametros(filtro));
    return { ...linha };
  }

  /** Exigências mais frequentes de um tipo de achado, contadas por encaminhamento. */
  frequencia(filtro, tipo, limite = 10) {
    return this.db
      .prepare(
        `WITH ${FILTRADAS}
         SELECT ex.codigo AS exigencia, count(DISTINCT f.rodada) AS encaminhamentos
           FROM filtradas f
           JOIN achado a ON a.verificacao_id = f.id
           JOIN exigencia ex ON ex.id = a.exigencia_id
          WHERE a.tipo = $tipo
          GROUP BY ex.codigo
          ORDER BY encaminhamentos DESC, ex.codigo
          LIMIT $limite`,
      )
      .all({ ...parametros(filtro), tipo, limite })
      .map((l) => ({ ...l }));
  }

  /**
   * Como descrever uma exigência no painel: texto, regra e especialidade da versão mais nova já
   * publicada que a contém; num grupo "ao menos um", também os demais itens do grupo.
   */
  descreverExigencia(codigo) {
    const linha = this.db
      .prepare(
        `SELECT ex.descricao, g.id AS grupoId, g.modo, r.codigo AS regra, es.nome AS especialidade
           FROM exigencia ex
           JOIN grupo_exigencias g ON g.id = ex.grupo_id
           JOIN regra r ON r.id = g.regra_id
           JOIN versao_catalogo v ON v.id = ex.versao_id
           LEFT JOIN especialidade es ON es.id = r.especialidade_id
          WHERE ex.codigo = ? AND v.situacao <> 'RASCUNHO'
          ORDER BY ex.versao_id DESC LIMIT 1`,
      )
      .get(codigo);
    if (!linha) return null;
    const doGrupo = this.db
      .prepare('SELECT descricao FROM exigencia WHERE grupo_id = ? ORDER BY ordem')
      .all(linha.grupoId)
      .map((l) => l.descricao);
    return {
      descricao: linha.descricao,
      modo: linha.modo,
      itensDoGrupo: doGrupo,
      regra: linha.regra,
      especialidade: linha.especialidade,
    };
  }

  porEspecialidade(filtro) {
    return this.db
      .prepare(
        `WITH ${FILTRADAS}
         SELECT especialidade, count(*) AS verificacoes,
                count(DISTINCT rodada) AS encaminhamentos,
                sum(situacao = 'COM_PENDENCIAS') AS verificacoesComPendencias
           FROM filtradas GROUP BY especialidade ORDER BY especialidade`,
      )
      .all(parametros(filtro))
      .map((l) => ({ ...l }));
  }

  /** Encaminhamentos com CID genérico e com CID fora do catálogo (o que o catálogo não cobre). */
  cobertura(filtro) {
    const linhas = this.db
      .prepare(
        `WITH ${FILTRADAS}
         SELECT a.tipo, count(DISTINCT f.rodada) AS encaminhamentos
           FROM filtradas f JOIN achado a ON a.verificacao_id = f.id
          WHERE a.tipo IN ('CID_GENERICO', 'CID_SEM_REGRA')
          GROUP BY a.tipo`,
      )
      .all(parametros(filtro));
    const contagem = Object.fromEntries(linhas.map((l) => [l.tipo, l.encaminhamentos]));
    return { cidGenerico: contagem.CID_GENERICO ?? 0, cidSemRegra: contagem.CID_SEM_REGRA ?? 0 };
  }

  /** Especialidades que já têm verificações registradas (para o filtro do painel). */
  especialidadesComDados() {
    return this.db
      .prepare(
        `SELECT DISTINCT e.nome FROM verificacao v JOIN especialidade e ON e.id = v.especialidade_id
          ORDER BY e.nome`,
      )
      .all()
      .map((l) => l.nome);
  }
}
