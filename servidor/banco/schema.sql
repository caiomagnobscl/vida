-- VIDA — modelo relacional (SQLite). Aplicado quando o banco é criado (PRAGMA user_version = 0).
--
-- Três grupos de tabelas:
--   1. Acesso: usuario e sessao (perfis MANTENEDOR e GESTOR; o profissional da APS não faz login).
--   2. Catálogo: cada versão é um retrato completo e imutável depois de publicada. Especialidades,
--      regras, critérios de CID, grupos e exigências pertencem a uma versão (como uma tag do Git).
--   3. Estatística anônima: o resumo de cada verificação, sem nada que identifique paciente ou
--      profissional (só dia, versão, especialidade, regras aplicadas e o que ficou pendente).
--
-- Regras do negócio que o próprio banco garante (além do esquema validado pela aplicação):
--   * página do protocolo sempre positiva (RNF006) e padrão de CID bem formado;
--   * regra GERAL sem especialidade, regra de especialidade com especialidade da MESMA versão;
--   * regra VALIDADA com data e responsável; regra PROVISORIA com observação;
--   * exigências de um grupo com o mesmo caráter (RN06);
--   * no máximo uma versão publicada e um rascunho; versão publicada ou arquivada não muda;
--   * quem publica não é quem fez a última alteração (dupla conferência).

-- 1. Acesso -----------------------------------------------------------------------------------

CREATE TABLE usuario (
  id          INTEGER PRIMARY KEY,
  login       TEXT NOT NULL UNIQUE CHECK (length(login) BETWEEN 3 AND 30 AND login = lower(login)),
  nome        TEXT NOT NULL CHECK (length(trim(nome)) > 0),
  perfil      TEXT NOT NULL CHECK (perfil IN ('MANTENEDOR', 'GESTOR')),
  sal         TEXT NOT NULL,
  hash_senha  TEXT NOT NULL,
  ativo       INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1))
) STRICT;

-- Guarda só o hash do token: quem lê o banco não consegue se passar pelo usuário.
CREATE TABLE sessao (
  token_hash  TEXT PRIMARY KEY,
  usuario_id  INTEGER NOT NULL REFERENCES usuario (id) ON DELETE CASCADE,
  expira_em   INTEGER NOT NULL
) STRICT;

-- 2. Catálogo de regras ------------------------------------------------------------------------

CREATE TABLE protocolo (
  id             INTEGER PRIMARY KEY,
  nome           TEXT NOT NULL CHECK (length(trim(nome)) > 0),
  edicao         TEXT NOT NULL CHECK (length(trim(edicao)) > 0),
  ano            INTEGER NOT NULL CHECK (ano > 0),
  orgao_emissor  TEXT NOT NULL CHECK (length(trim(orgao_emissor)) > 0),
  UNIQUE (nome, edicao, ano, orgao_emissor)
) STRICT;

-- criada_por, atualizada_por e publicada_por ficam vazios só na carga inicial (versão transcrita
-- no P1 e conferida no P3, anterior ao sistema).
CREATE TABLE versao_catalogo (
  id               INTEGER PRIMARY KEY,
  numero           TEXT NOT NULL UNIQUE CHECK (
                     numero NOT GLOB '*[^0-9.]*'
                     AND length(numero) - length(replace(numero, '.', '')) = 2
                     AND numero NOT GLOB '.*' AND numero NOT GLOB '*.' AND numero NOT GLOB '*..*'),
  situacao         TEXT NOT NULL CHECK (situacao IN ('RASCUNHO', 'PUBLICADA', 'ARQUIVADA')),
  protocolo_id     INTEGER NOT NULL REFERENCES protocolo (id),
  transcricao      TEXT,
  generico_trecho  TEXT NOT NULL CHECK (length(trim(generico_trecho)) > 0),
  generico_pagina  INTEGER NOT NULL CHECK (generico_pagina > 0),
  lista_completa   INTEGER CHECK (lista_completa IN (0, 1)),
  criada_em        TEXT NOT NULL,
  criada_por       INTEGER REFERENCES usuario (id),
  atualizada_em    TEXT NOT NULL,
  atualizada_por   INTEGER REFERENCES usuario (id),
  publicada_em     TEXT,
  publicada_por    INTEGER REFERENCES usuario (id),
  CHECK ((situacao = 'RASCUNHO') = (publicada_em IS NULL)),
  CHECK (publicada_por IS NULL OR atualizada_por IS NULL OR publicada_por <> atualizada_por)
) STRICT;

CREATE UNIQUE INDEX uma_versao_publicada ON versao_catalogo (situacao) WHERE situacao = 'PUBLICADA';
CREATE UNIQUE INDEX um_rascunho_por_vez ON versao_catalogo (situacao) WHERE situacao = 'RASCUNHO';

CREATE TABLE especialidade (
  id         INTEGER PRIMARY KEY,
  versao_id  INTEGER NOT NULL REFERENCES versao_catalogo (id) ON DELETE CASCADE,
  ordem      INTEGER NOT NULL,
  nome       TEXT NOT NULL CHECK (length(trim(nome)) > 0),
  UNIQUE (versao_id, nome),
  UNIQUE (versao_id, ordem),
  UNIQUE (id, versao_id)
) STRICT;

CREATE TABLE cid_generico (
  versao_id  INTEGER NOT NULL REFERENCES versao_catalogo (id) ON DELETE CASCADE,
  ordem      INTEGER NOT NULL,
  padrao     TEXT NOT NULL CHECK (
               padrao GLOB '[A-Z][0-9][0-9]' OR padrao GLOB '[A-Z][0-9][0-9].[0-9]'
               OR padrao GLOB '[A-Z][0-9][0-9].[0-9][0-9]'
               OR padrao GLOB '[A-Z][0-9][0-9]-[A-Z][0-9][0-9]'),
  PRIMARY KEY (versao_id, ordem),
  UNIQUE (versao_id, padrao)
) STRICT;

-- A chave estrangeira composta (especialidade_id, versao_id) impede que uma regra aponte para a
-- especialidade de outra versão.
CREATE TABLE regra (
  id                INTEGER PRIMARY KEY,
  versao_id         INTEGER NOT NULL REFERENCES versao_catalogo (id) ON DELETE CASCADE,
  ordem             INTEGER NOT NULL,
  codigo            TEXT NOT NULL CHECK (length(trim(codigo)) > 0),
  indicacao         TEXT NOT NULL CHECK (length(trim(indicacao)) > 0),
  abrangencia       TEXT NOT NULL CHECK (abrangencia IN ('GERAL', 'ESPECIALIDADE')),
  especialidade_id  INTEGER,
  pagina            INTEGER NOT NULL CHECK (pagina > 0),
  observacao        TEXT,
  status            TEXT CHECK (status IN ('PROVISORIA', 'VALIDADA')),
  validada_em       TEXT,
  validada_por      TEXT,
  UNIQUE (versao_id, codigo),
  UNIQUE (versao_id, ordem),
  UNIQUE (id, versao_id),
  FOREIGN KEY (especialidade_id, versao_id) REFERENCES especialidade (id, versao_id),
  CHECK ((abrangencia = 'GERAL') = (especialidade_id IS NULL)),
  CHECK ((coalesce(status, '') = 'VALIDADA') = (validada_em IS NOT NULL AND validada_por IS NOT NULL)),
  CHECK (coalesce(status, '') <> 'PROVISORIA' OR observacao IS NOT NULL)
) STRICT;

-- cidsAbrangidos (exclusao = 0) e excecoes (exclusao = 1) da regra, na ordem do catálogo.
CREATE TABLE criterio_cid (
  id         INTEGER PRIMARY KEY,
  regra_id   INTEGER NOT NULL,
  versao_id  INTEGER NOT NULL,
  ordem      INTEGER NOT NULL,
  padrao     TEXT NOT NULL CHECK (
               padrao GLOB '[A-Z][0-9][0-9]' OR padrao GLOB '[A-Z][0-9][0-9].[0-9]'
               OR padrao GLOB '[A-Z][0-9][0-9].[0-9][0-9]'
               OR padrao GLOB '[A-Z][0-9][0-9]-[A-Z][0-9][0-9]'),
  exclusao   INTEGER NOT NULL CHECK (exclusao IN (0, 1)),
  UNIQUE (regra_id, exclusao, ordem),
  FOREIGN KEY (regra_id, versao_id) REFERENCES regra (id, versao_id) ON DELETE CASCADE
) STRICT;

CREATE TABLE grupo_exigencias (
  id         INTEGER PRIMARY KEY,
  regra_id   INTEGER NOT NULL,
  versao_id  INTEGER NOT NULL,
  ordem      INTEGER NOT NULL,
  modo       TEXT NOT NULL CHECK (modo IN ('TODOS', 'AO_MENOS_UM')),
  UNIQUE (regra_id, ordem),
  UNIQUE (id, versao_id),
  FOREIGN KEY (regra_id, versao_id) REFERENCES regra (id, versao_id) ON DELETE CASCADE
) STRICT;

CREATE TABLE exigencia (
  id         INTEGER PRIMARY KEY,
  grupo_id   INTEGER NOT NULL,
  versao_id  INTEGER NOT NULL,
  ordem      INTEGER NOT NULL,
  codigo     TEXT NOT NULL CHECK (length(trim(codigo)) > 0),
  descricao  TEXT NOT NULL CHECK (length(trim(descricao)) > 0),
  tipo       TEXT NOT NULL CHECK (tipo IN ('CAMPO_CLINICO', 'EXAME', 'DOCUMENTO')),
  carater    TEXT NOT NULL CHECK (carater IN ('OBRIGATORIA', 'SE_DISPONIVEL')),
  trecho     TEXT NOT NULL CHECK (length(trim(trecho)) > 0),
  UNIQUE (versao_id, codigo),
  UNIQUE (grupo_id, ordem),
  FOREIGN KEY (grupo_id, versao_id) REFERENCES grupo_exigencias (id, versao_id) ON DELETE CASCADE
) STRICT;

-- RN06: num grupo, todas as exigências têm o mesmo caráter.
CREATE TRIGGER exigencia_mesmo_carater_insert BEFORE INSERT ON exigencia
WHEN EXISTS (SELECT 1 FROM exigencia WHERE grupo_id = NEW.grupo_id AND carater <> NEW.carater)
BEGIN
  SELECT RAISE(ABORT, 'exigências de um mesmo grupo devem ter o mesmo caráter');
END;

CREATE TRIGGER exigencia_mesmo_carater_update BEFORE UPDATE OF carater, grupo_id ON exigencia
WHEN EXISTS (SELECT 1 FROM exigencia
             WHERE grupo_id = NEW.grupo_id AND id <> NEW.id AND carater <> NEW.carater)
BEGIN
  SELECT RAISE(ABORT, 'exigências de um mesmo grupo devem ter o mesmo caráter');
END;

-- Versão publicada ou arquivada não muda: só o rascunho recebe alterações. A única troca aceita
-- numa versão publicada é virar ARQUIVADA, sem mexer em mais nada.
CREATE TRIGGER versao_imutavel BEFORE UPDATE ON versao_catalogo
WHEN OLD.situacao = 'ARQUIVADA'
  OR (OLD.situacao = 'RASCUNHO' AND NEW.situacao = 'ARQUIVADA')
  OR (OLD.situacao = 'PUBLICADA' AND (
        NEW.situacao <> 'ARQUIVADA'
        OR NEW.numero IS NOT OLD.numero
        OR NEW.protocolo_id IS NOT OLD.protocolo_id
        OR NEW.transcricao IS NOT OLD.transcricao
        OR NEW.generico_trecho IS NOT OLD.generico_trecho
        OR NEW.generico_pagina IS NOT OLD.generico_pagina
        OR NEW.lista_completa IS NOT OLD.lista_completa
        OR NEW.atualizada_em IS NOT OLD.atualizada_em
        OR NEW.atualizada_por IS NOT OLD.atualizada_por
        OR NEW.publicada_em IS NOT OLD.publicada_em
        OR NEW.publicada_por IS NOT OLD.publicada_por))
BEGIN
  SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada');
END;

CREATE TRIGGER versao_so_rascunho_sai BEFORE DELETE ON versao_catalogo
WHEN OLD.situacao <> 'RASCUNHO'
BEGIN
  SELECT RAISE(ABORT, 'só o rascunho pode ser descartado');
END;

-- Conteúdo de versão publicada ou arquivada não muda (uma trava por tabela e por operação).
-- Na exclusão em cascata de um rascunho a versão já saiu da tabela, e a trava não dispara.
CREATE TRIGGER especialidade_travada_insert BEFORE INSERT ON especialidade
WHEN (SELECT situacao FROM versao_catalogo WHERE id = NEW.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER especialidade_travada_update BEFORE UPDATE ON especialidade
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER especialidade_travada_delete BEFORE DELETE ON especialidade
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;

CREATE TRIGGER cid_generico_travado_insert BEFORE INSERT ON cid_generico
WHEN (SELECT situacao FROM versao_catalogo WHERE id = NEW.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER cid_generico_travado_update BEFORE UPDATE ON cid_generico
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER cid_generico_travado_delete BEFORE DELETE ON cid_generico
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;

CREATE TRIGGER regra_travada_insert BEFORE INSERT ON regra
WHEN (SELECT situacao FROM versao_catalogo WHERE id = NEW.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER regra_travada_update BEFORE UPDATE ON regra
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER regra_travada_delete BEFORE DELETE ON regra
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;

CREATE TRIGGER criterio_cid_travado_insert BEFORE INSERT ON criterio_cid
WHEN (SELECT situacao FROM versao_catalogo WHERE id = NEW.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER criterio_cid_travado_update BEFORE UPDATE ON criterio_cid
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER criterio_cid_travado_delete BEFORE DELETE ON criterio_cid
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;

CREATE TRIGGER grupo_travado_insert BEFORE INSERT ON grupo_exigencias
WHEN (SELECT situacao FROM versao_catalogo WHERE id = NEW.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER grupo_travado_update BEFORE UPDATE ON grupo_exigencias
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER grupo_travado_delete BEFORE DELETE ON grupo_exigencias
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;

CREATE TRIGGER exigencia_travada_insert BEFORE INSERT ON exigencia
WHEN (SELECT situacao FROM versao_catalogo WHERE id = NEW.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER exigencia_travada_update BEFORE UPDATE ON exigencia
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;
CREATE TRIGGER exigencia_travada_delete BEFORE DELETE ON exigencia
WHEN (SELECT situacao FROM versao_catalogo WHERE id = OLD.versao_id) IN ('PUBLICADA', 'ARQUIVADA')
BEGIN SELECT RAISE(ABORT, 'versão publicada ou arquivada não pode ser alterada'); END;

-- 3. Estatística anônima (PB12) ------------------------------------------------------------------
-- "rodada" é um número aleatório criado no navegador para cada encaminhamento em preparação: junta
-- as verificações do mesmo encaminhamento (antes e depois de corrigir) sem dizer de quem é.
-- Só o dia é guardado, sem a hora.

CREATE TABLE verificacao (
  id                INTEGER PRIMARY KEY,
  rodada            TEXT NOT NULL CHECK (length(rodada) = 36),
  ordem             INTEGER NOT NULL CHECK (ordem > 0),
  dia               TEXT NOT NULL CHECK (dia GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  versao_id         INTEGER NOT NULL,
  especialidade_id  INTEGER NOT NULL,
  situacao          TEXT NOT NULL CHECK (situacao IN ('SEM_PENDENCIAS', 'COM_PENDENCIAS')),
  UNIQUE (rodada, ordem),
  FOREIGN KEY (especialidade_id, versao_id) REFERENCES especialidade (id, versao_id)
) STRICT;

CREATE INDEX verificacao_por_dia ON verificacao (dia);

CREATE TABLE verificacao_regra (
  verificacao_id  INTEGER NOT NULL REFERENCES verificacao (id) ON DELETE CASCADE,
  regra_id        INTEGER NOT NULL REFERENCES regra (id),
  PRIMARY KEY (verificacao_id, regra_id)
) STRICT;

CREATE TABLE achado (
  id              INTEGER PRIMARY KEY,
  verificacao_id  INTEGER NOT NULL REFERENCES verificacao (id) ON DELETE CASCADE,
  tipo            TEXT NOT NULL CHECK (tipo IN (
                    'CID_GENERICO', 'CID_SEM_REGRA',
                    'EXIGENCIA_NAO_ATENDIDA', 'RECOMENDACAO_NAO_ATENDIDA')),
  exigencia_id    INTEGER REFERENCES exigencia (id),
  CHECK ((tipo IN ('EXIGENCIA_NAO_ATENDIDA', 'RECOMENDACAO_NAO_ATENDIDA')) = (exigencia_id IS NOT NULL))
) STRICT;

CREATE INDEX achado_por_verificacao ON achado (verificacao_id);
