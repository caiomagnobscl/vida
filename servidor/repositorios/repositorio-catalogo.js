/**
 * Repositório do catálogo de regras (padrões Repository e Data Mapper — ADR-10).
 * Converte o catálogo no formato JSON (o mesmo que o esquema valida e que o verificador lê) em
 * linhas das tabelas, e as linhas de volta em JSON. Quem usa o repositório não escreve SQL.
 * Chave opcional ausente no JSON vira NULL na tabela e volta ausente (não como null).
 * @req RF011 RNF003 RNF006
 */
import { transacao } from '../banco/conexao.js';

const SITUACAO = Object.freeze({
  RASCUNHO: 'RASCUNHO',
  PUBLICADA: 'PUBLICADA',
  ARQUIVADA: 'ARQUIVADA',
});

export { SITUACAO as SituacaoDaVersao };

/** NULL do banco para "chave ausente": o JSON volta sem a chave, como o esquema espera. */
const seHouver = (valor) => (valor === undefined ? null : valor);
const booleanoParaBanco = (valor) => (typeof valor === 'boolean' ? Number(valor) : null);

export class RepositorioCatalogo {
  constructor(db) {
    this.db = db;
  }

  /** Versões da mais nova para a mais antiga, com os nomes de quem criou, alterou e publicou. */
  listarVersoes() {
    return this.db
      .prepare(
        `SELECT v.id, v.numero, v.situacao, v.criada_em AS criadaEm, c.nome AS criadaPor,
                v.atualizada_em AS atualizadaEm, a.nome AS atualizadaPor, v.atualizada_por AS atualizadaPorId,
                v.publicada_em AS publicadaEm, p.nome AS publicadaPor,
                (SELECT count(*) FROM regra r WHERE r.versao_id = v.id) AS regras,
                (SELECT count(*) FROM exigencia e WHERE e.versao_id = v.id) AS exigencias
           FROM versao_catalogo v
           LEFT JOIN usuario c ON c.id = v.criada_por
           LEFT JOIN usuario a ON a.id = v.atualizada_por
           LEFT JOIN usuario p ON p.id = v.publicada_por
          ORDER BY v.id DESC`,
      )
      .all()
      .map((linha) => ({ ...linha }));
  }

  obterVersao(id) {
    return this.listarVersoes().find((v) => v.id === id) ?? null;
  }

  versaoPorNumero(numero) {
    const linha = this.db
      .prepare('SELECT id, numero, situacao FROM versao_catalogo WHERE numero = ?')
      .get(numero);
    return linha ? { ...linha } : null;
  }

  idNaSituacao(situacao) {
    return (
      this.db.prepare('SELECT id FROM versao_catalogo WHERE situacao = ?').get(situacao)?.id ?? null
    );
  }

  numeros() {
    return this.db
      .prepare('SELECT numero FROM versao_catalogo')
      .all()
      .map((l) => l.numero);
  }

  /** Ids das linhas de uma versão, pelo código usado no JSON (nome, código da regra, idExigencia). */
  idsDaVersao(versaoId) {
    const mapa = (sql) =>
      new Map(
        this.db
          .prepare(sql)
          .all(versaoId)
          .map((l) => [l.chave, l.id]),
      );
    return {
      especialidades: mapa('SELECT nome AS chave, id FROM especialidade WHERE versao_id = ?'),
      regras: mapa('SELECT codigo AS chave, id FROM regra WHERE versao_id = ?'),
      exigencias: mapa('SELECT codigo AS chave, id FROM exigencia WHERE versao_id = ?'),
    };
  }

  /** Cria uma versão RASCUNHO com o conteúdo do catálogo; devolve o id da versão. */
  inserirRascunho(catalogo, { usuarioId = null, agora }) {
    return transacao(this.db, () => {
      const { lastInsertRowid } = this.db
        .prepare(
          `INSERT INTO versao_catalogo
             (numero, situacao, protocolo_id, transcricao, generico_trecho, generico_pagina,
              lista_completa, criada_em, criada_por, atualizada_em, atualizada_por)
           VALUES (?, 'RASCUNHO', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          catalogo.versao,
          this.#idDoProtocolo(catalogo.protocolo),
          ...this.#cabecalho(catalogo),
          agora,
          usuarioId,
          agora,
          usuarioId,
        );
      const versaoId = Number(lastInsertRowid);
      this.#inserirConteudo(versaoId, catalogo);
      return versaoId;
    });
  }

  /** Troca todo o conteúdo do rascunho pelo do catálogo recebido (edição do mantenedor). */
  substituirConteudo(versaoId, catalogo, { usuarioId = null, agora }) {
    transacao(this.db, () => {
      // Regras e o que pende delas saem em cascata; especialidades e CIDs genéricos, aqui.
      this.db.prepare('DELETE FROM regra WHERE versao_id = ?').run(versaoId);
      this.db.prepare('DELETE FROM especialidade WHERE versao_id = ?').run(versaoId);
      this.db.prepare('DELETE FROM cid_generico WHERE versao_id = ?').run(versaoId);
      this.db
        .prepare(
          `UPDATE versao_catalogo
              SET protocolo_id = ?, transcricao = ?, generico_trecho = ?, generico_pagina = ?,
                  lista_completa = ?, atualizada_em = ?, atualizada_por = ?
            WHERE id = ?`,
        )
        .run(
          this.#idDoProtocolo(catalogo.protocolo),
          ...this.#cabecalho(catalogo),
          agora,
          usuarioId,
          versaoId,
        );
      this.#inserirConteudo(versaoId, catalogo);
    });
  }

  /** Publica o rascunho e arquiva a versão que estava publicada, numa só transação. */
  publicar(versaoId, { usuarioId = null, agora }) {
    transacao(this.db, () => {
      this.db
        .prepare(`UPDATE versao_catalogo SET situacao = 'ARQUIVADA' WHERE situacao = 'PUBLICADA'`)
        .run();
      this.db
        .prepare(
          `UPDATE versao_catalogo SET situacao = 'PUBLICADA', publicada_em = ?, publicada_por = ?
            WHERE id = ? AND situacao = 'RASCUNHO'`,
        )
        .run(agora, usuarioId, versaoId);
    });
  }

  descartar(versaoId) {
    this.db.prepare(`DELETE FROM versao_catalogo WHERE id = ?`).run(versaoId);
  }

  /** Monta o catálogo de uma versão no formato JSON do arquivo (mesma ordem de chaves). */
  exportar(versaoId) {
    const v = this.db
      .prepare(
        `SELECT v.numero, v.transcricao, v.generico_trecho, v.generico_pagina, v.lista_completa,
                p.nome, p.edicao, p.ano, p.orgao_emissor
           FROM versao_catalogo v JOIN protocolo p ON p.id = v.protocolo_id
          WHERE v.id = ?`,
      )
      .get(versaoId);
    if (!v) return null;
    const catalogo = { versao: v.numero };
    if (v.transcricao !== null) catalogo.transcricao = v.transcricao;
    catalogo.protocolo = {
      nome: v.nome,
      edicao: v.edicao,
      ano: v.ano,
      orgaoEmissor: v.orgao_emissor,
    };
    catalogo.especialidades = this.#lista(
      'SELECT nome AS valor FROM especialidade WHERE versao_id = ? ORDER BY ordem',
      versaoId,
    );
    catalogo.cidsGenericos = this.#lista(
      'SELECT padrao AS valor FROM cid_generico WHERE versao_id = ? ORDER BY ordem',
      versaoId,
    );
    catalogo.fundamentoCidGenerico = {
      trechoDoProtocolo: v.generico_trecho,
      paginaNoProtocolo: v.generico_pagina,
    };
    if (v.lista_completa !== null) {
      catalogo.fundamentoCidGenerico.listaCompleta = v.lista_completa === 1;
    }
    catalogo.regras = this.#exportarRegras(versaoId);
    return catalogo;
  }

  #lista(sql, versaoId) {
    return this.db
      .prepare(sql)
      .all(versaoId)
      .map((l) => l.valor);
  }

  #cabecalho(catalogo) {
    const fundamento = catalogo.fundamentoCidGenerico;
    return [
      seHouver(catalogo.transcricao),
      fundamento.trechoDoProtocolo,
      fundamento.paginaNoProtocolo,
      booleanoParaBanco(fundamento.listaCompleta),
    ];
  }

  /** O protocolo é compartilhado entre versões: procura o mesmo e só cria se for novo. */
  #idDoProtocolo({ nome, edicao, ano, orgaoEmissor }) {
    const existente = this.db
      .prepare(
        'SELECT id FROM protocolo WHERE nome = ? AND edicao = ? AND ano = ? AND orgao_emissor = ?',
      )
      .get(nome, edicao, ano, orgaoEmissor);
    if (existente) return existente.id;
    const { lastInsertRowid } = this.db
      .prepare('INSERT INTO protocolo (nome, edicao, ano, orgao_emissor) VALUES (?, ?, ?, ?)')
      .run(nome, edicao, ano, orgaoEmissor);
    return Number(lastInsertRowid);
  }

  #inserirConteudo(versaoId, catalogo) {
    const idsDeEspecialidade = new Map();
    const novaEspecialidade = this.db.prepare(
      'INSERT INTO especialidade (versao_id, ordem, nome) VALUES (?, ?, ?)',
    );
    catalogo.especialidades.forEach((nome, ordem) => {
      const { lastInsertRowid } = novaEspecialidade.run(versaoId, ordem, nome);
      idsDeEspecialidade.set(nome, Number(lastInsertRowid));
    });
    const novoGenerico = this.db.prepare(
      'INSERT INTO cid_generico (versao_id, ordem, padrao) VALUES (?, ?, ?)',
    );
    catalogo.cidsGenericos.forEach((padrao, ordem) => novoGenerico.run(versaoId, ordem, padrao));
    catalogo.regras.forEach((regra, ordem) =>
      this.#inserirRegra(versaoId, ordem, regra, idsDeEspecialidade),
    );
  }

  #inserirRegra(versaoId, ordem, regra, idsDeEspecialidade) {
    const { lastInsertRowid } = this.db
      .prepare(
        `INSERT INTO regra (versao_id, ordem, codigo, indicacao, abrangencia, especialidade_id,
                            pagina, observacao, status, validada_em, validada_por)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        versaoId,
        ordem,
        regra.codigo,
        regra.indicacao,
        regra.abrangencia,
        regra.especialidade === undefined
          ? null
          : (idsDeEspecialidade.get(regra.especialidade) ?? -1),
        regra.paginaNoProtocolo,
        seHouver(regra.observacao),
        seHouver(regra.status),
        seHouver(regra.validadaEm),
        seHouver(regra.validadaPor),
      );
    const regraId = Number(lastInsertRowid);
    const novoCriterio = this.db.prepare(
      'INSERT INTO criterio_cid (regra_id, versao_id, ordem, padrao, exclusao) VALUES (?, ?, ?, ?, ?)',
    );
    (regra.cidsAbrangidos ?? []).forEach((p, i) => novoCriterio.run(regraId, versaoId, i, p, 0));
    (regra.excecoes ?? []).forEach((p, i) => novoCriterio.run(regraId, versaoId, i, p, 1));
    const novoGrupo = this.db.prepare(
      'INSERT INTO grupo_exigencias (regra_id, versao_id, ordem, modo) VALUES (?, ?, ?, ?)',
    );
    const novaExigencia = this.db.prepare(
      `INSERT INTO exigencia (grupo_id, versao_id, ordem, codigo, descricao, tipo, carater, trecho)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    regra.grupos.forEach((grupo, i) => {
      const grupoId = Number(novoGrupo.run(regraId, versaoId, i, grupo.modo).lastInsertRowid);
      grupo.exigencias.forEach((e, j) =>
        novaExigencia.run(
          grupoId,
          versaoId,
          j,
          e.idExigencia,
          e.descricao,
          e.tipo,
          e.carater,
          e.trechoDoProtocolo,
        ),
      );
    });
  }

  #exportarRegras(versaoId) {
    const regras = this.db
      .prepare(
        `SELECT r.id, r.codigo, r.indicacao, r.abrangencia, e.nome AS especialidade, r.pagina,
                r.observacao, r.status, r.validada_em, r.validada_por
           FROM regra r LEFT JOIN especialidade e ON e.id = r.especialidade_id
          WHERE r.versao_id = ? ORDER BY r.ordem`,
      )
      .all(versaoId);
    const criterios = this.db
      .prepare(
        'SELECT regra_id, padrao, exclusao FROM criterio_cid WHERE versao_id = ? ORDER BY regra_id, exclusao, ordem',
      )
      .all(versaoId);
    const grupos = this.db
      .prepare(
        'SELECT id, regra_id, modo FROM grupo_exigencias WHERE versao_id = ? ORDER BY regra_id, ordem',
      )
      .all(versaoId);
    const exigencias = this.db
      .prepare(
        `SELECT grupo_id, codigo, descricao, tipo, carater, trecho
           FROM exigencia WHERE versao_id = ? ORDER BY grupo_id, ordem`,
      )
      .all(versaoId);
    return regras.map((r) => {
      const regra = { codigo: r.codigo, indicacao: r.indicacao, abrangencia: r.abrangencia };
      if (r.especialidade !== null) regra.especialidade = r.especialidade;
      const daRegra = criterios.filter((c) => c.regra_id === r.id);
      if (r.abrangencia === 'ESPECIALIDADE') {
        regra.cidsAbrangidos = daRegra.filter((c) => c.exclusao === 0).map((c) => c.padrao);
      }
      const excecoes = daRegra.filter((c) => c.exclusao === 1).map((c) => c.padrao);
      if (excecoes.length > 0) regra.excecoes = excecoes;
      regra.paginaNoProtocolo = r.pagina;
      if (r.observacao !== null) regra.observacao = r.observacao;
      if (r.status !== null) regra.status = r.status;
      if (r.validada_em !== null) regra.validadaEm = r.validada_em;
      if (r.validada_por !== null) regra.validadaPor = r.validada_por;
      regra.grupos = grupos
        .filter((g) => g.regra_id === r.id)
        .map((g) => ({
          modo: g.modo,
          exigencias: exigencias
            .filter((e) => e.grupo_id === g.id)
            .map((e) => ({
              idExigencia: e.codigo,
              descricao: e.descricao,
              tipo: e.tipo,
              carater: e.carater,
              trechoDoProtocolo: e.trecho,
            })),
        }));
      return regra;
    });
  }
}
