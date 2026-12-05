/**
 * Repositório de usuários e sessões da área de gestão (mantenedor e gestor).
 * O profissional da APS não tem conta: o verificador continua aberto e sem login (RNF001).
 */
export class RepositorioUsuarios {
  constructor(db) {
    this.db = db;
  }

  criar({ login, nome, perfil, sal, hashSenha }) {
    const { lastInsertRowid } = this.db
      .prepare(
        'INSERT INTO usuario (login, nome, perfil, sal, hash_senha, ativo) VALUES (?, ?, ?, ?, ?, 1)',
      )
      .run(login, nome, perfil, sal, hashSenha);
    return Number(lastInsertRowid);
  }

  /** Usuário ativo pelo login, com sal e hash para conferir a senha; null se não existe. */
  buscarParaLogin(login) {
    const linha = this.db
      .prepare(
        'SELECT id, login, nome, perfil, sal, hash_senha AS hashSenha FROM usuario WHERE login = ? AND ativo = 1',
      )
      .get(login);
    return linha ? { ...linha } : null;
  }

  quantidade() {
    return this.db.prepare('SELECT count(*) AS n FROM usuario').get().n;
  }

  desativar(login) {
    this.db.prepare('UPDATE usuario SET ativo = 0 WHERE login = ?').run(login);
    this.db
      .prepare('DELETE FROM sessao WHERE usuario_id = (SELECT id FROM usuario WHERE login = ?)')
      .run(login);
  }

  criarSessao(tokenHash, usuarioId, expiraEm) {
    this.db
      .prepare('INSERT INTO sessao (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)')
      .run(tokenHash, usuarioId, expiraEm);
  }

  /** Dono de uma sessão válida (não expirada, usuário ativo), sem dados de senha. */
  usuarioDaSessao(tokenHash, agoraMs) {
    const linha = this.db
      .prepare(
        `SELECT u.id, u.login, u.nome, u.perfil
           FROM sessao s JOIN usuario u ON u.id = s.usuario_id
          WHERE s.token_hash = ? AND s.expira_em > ? AND u.ativo = 1`,
      )
      .get(tokenHash, agoraMs);
    return linha ? { ...linha } : null;
  }

  apagarSessao(tokenHash) {
    this.db.prepare('DELETE FROM sessao WHERE token_hash = ?').run(tokenHash);
  }

  apagarSessoesExpiradas(agoraMs) {
    this.db.prepare('DELETE FROM sessao WHERE expira_em <= ?').run(agoraMs);
  }
}
