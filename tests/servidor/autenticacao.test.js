/**
 * Login e sessões da área de gestão: senha só como hash, mesma mensagem para login e senha errados,
 * bloqueio depois de 5 tentativas, sessão que expira e conta desativada que perde o acesso.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Limitador } from '../../servidor/servicos/limitador.js';
import { conferirSenha, gerarHashDeSenha, hashDoToken } from '../../servidor/servicos/senhas.js';
import {
  DURACAO_DA_SESSAO_MS,
  JANELA_DE_LOGIN_MS,
  TENTATIVAS_DE_LOGIN,
  publico,
} from '../../servidor/servicos/servico-autenticacao.js';
import { MINUTO, SENHA_DE_DEMONSTRACAO, criarAmbiente } from '../helpers/servidor.js';

const falhaCom = (status, padrao) => (erro) => {
  assert.equal(erro.status, status);
  if (padrao) assert.match(erro.message, padrao);
  return true;
};

test('[segurança] a senha vira hash scrypt com sal: o banco não guarda a senha', () => {
  const { db } = criarAmbiente();
  const linhas = db.prepare('SELECT login, sal, hash_senha FROM usuario').all();
  assert.equal(linhas.length, 3);
  for (const l of linhas) {
    assert.notEqual(l.hash_senha, SENHA_DE_DEMONSTRACAO);
    assert.match(l.hash_senha, /^[0-9a-f]{128}$/);
    assert.match(l.sal, /^[0-9a-f]{32}$/);
  }
  assert.equal(new Set(linhas.map((l) => l.sal)).size, 3, 'cada conta tem o seu sal');
  const { sal, hash } = gerarHashDeSenha('segredo-123');
  assert.equal(conferirSenha('segredo-123', sal, hash), true);
  assert.equal(conferirSenha('segredo-124', sal, hash), false);
  assert.equal(
    conferirSenha('segredo-123', sal, 'abcd'),
    false,
    'hash de tamanho errado não confere',
  );
});

test('[segurança] login certo abre sessão; o banco guarda só o hash do token', () => {
  const { db, app } = criarAmbiente();
  const { token, usuario } = app.servicoAutenticacao.entrar({
    login: 'ana',
    senha: SENHA_DE_DEMONSTRACAO,
  });
  assert.deepEqual(usuario, { login: 'ana', nome: 'Ana Souza (fictícia)', perfil: 'MANTENEDOR' });
  assert.ok(token.length >= 40);
  const sessao = db.prepare('SELECT token_hash FROM sessao').get();
  assert.equal(sessao.token_hash, hashDoToken(token));
  assert.notEqual(sessao.token_hash, token);
  assert.equal(app.servicoAutenticacao.usuarioDaSessao(token).login, 'ana');
});

test('[segurança] login com maiúsculas e espaços é normalizado; login e senha errados têm a mesma mensagem', () => {
  const { app } = criarAmbiente();
  const auth = app.servicoAutenticacao;
  assert.equal(auth.entrar({ login: '  ANA ', senha: SENHA_DE_DEMONSTRACAO }).usuario.login, 'ana');
  assert.throws(
    () => auth.entrar({ login: 'ana', senha: 'errada' }),
    falhaCom(401, /^Login ou senha incorretos\.$/),
  );
  assert.throws(
    () => auth.entrar({ login: 'zeca', senha: 'qualquer' }),
    falhaCom(401, /^Login ou senha incorretos\.$/),
  );
  assert.throws(() => auth.entrar({}), falhaCom(400, /Informe login e senha/));
  assert.throws(() => auth.entrar({ login: 'ana', senha: 123 }), falhaCom(400));
  assert.throws(() => auth.entrar({ login: 'a'.repeat(31), senha: 'x' }), falhaCom(400));
});

test(`[segurança] ${TENTATIVAS_DE_LOGIN} senhas erradas bloqueiam o login por 15 minutos (até a senha certa)`, () => {
  const amb = criarAmbiente();
  const auth = amb.app.servicoAutenticacao;
  for (let i = 0; i < TENTATIVAS_DE_LOGIN; i += 1) {
    assert.throws(() => auth.entrar({ login: 'ana', senha: `errada-${i}` }), falhaCom(401));
  }
  assert.throws(
    () => auth.entrar({ login: 'ana', senha: SENHA_DE_DEMONSTRACAO }),
    falhaCom(429, /Tente de novo em 15 minuto/),
  );
  amb.avancar(10 * MINUTO);
  assert.throws(
    () => auth.entrar({ login: 'ana', senha: SENHA_DE_DEMONSTRACAO }),
    falhaCom(429, /em 5 minuto/),
  );
  // Outra conta não é afetada pelo bloqueio da primeira.
  assert.equal(
    auth.entrar({ login: 'bruno', senha: SENHA_DE_DEMONSTRACAO }).usuario.login,
    'bruno',
  );
  amb.avancar(JANELA_DE_LOGIN_MS);
  assert.equal(auth.entrar({ login: 'ana', senha: SENHA_DE_DEMONSTRACAO }).usuario.login, 'ana');
});

test('[segurança] a sessão vale 8 horas; sair apaga a sessão na hora', () => {
  const amb = criarAmbiente();
  const auth = amb.app.servicoAutenticacao;
  const { token } = auth.entrar({ login: 'carla', senha: SENHA_DE_DEMONSTRACAO });
  amb.avancar(DURACAO_DA_SESSAO_MS - 1);
  assert.equal(auth.usuarioDaSessao(token).perfil, 'GESTOR');
  amb.avancar(1);
  assert.equal(auth.usuarioDaSessao(token), null);
  const outra = auth.entrar({ login: 'carla', senha: SENHA_DE_DEMONSTRACAO }).token;
  assert.equal(
    amb.db.prepare('SELECT count(*) AS n FROM sessao').get().n,
    1,
    'a expirada foi limpa',
  );
  auth.sair(outra);
  assert.equal(auth.usuarioDaSessao(outra), null);
  assert.equal(auth.usuarioDaSessao(''), null);
  assert.equal(auth.usuarioDaSessao('x'.repeat(101)), null);
  assert.equal(auth.usuarioDaSessao(undefined), null);
  auth.sair(undefined);
});

test('[segurança] conta desativada perde as sessões e não entra mais', () => {
  const { app } = criarAmbiente();
  const auth = app.servicoAutenticacao;
  const { token } = auth.entrar({ login: 'bruno', senha: SENHA_DE_DEMONSTRACAO });
  app.repositorioUsuarios.desativar('bruno');
  assert.equal(auth.usuarioDaSessao(token), null);
  assert.throws(() => auth.entrar({ login: 'bruno', senha: SENHA_DE_DEMONSTRACAO }), falhaCom(401));
});

test('[segurança] cadastro exige login, nome, perfil e senha de 8+ caracteres; login é único', () => {
  const { app } = criarAmbiente();
  const auth = app.servicoAutenticacao;
  assert.throws(
    () => auth.cadastrar({ login: 'A', nome: ' ', perfil: 'ADMIN', senha: '123' }),
    (e) => {
      assert.equal(e.status, 422);
      assert.deepEqual(e.erros, [
        'login: 3 a 30 caracteres, começando por letra minúscula',
        'nome: texto obrigatório',
        'perfil: MANTENEDOR ou GESTOR',
        'senha: pelo menos 8 caracteres',
      ]);
      return true;
    },
  );
  auth.cadastrar({
    login: 'dora',
    nome: 'Dora (fictícia)',
    perfil: 'GESTOR',
    senha: 'senha-longa',
  });
  assert.equal(auth.entrar({ login: 'dora', senha: 'senha-longa' }).usuario.perfil, 'GESTOR');
  assert.throws(
    () => auth.cadastrar({ login: 'dora', nome: 'Outra', perfil: 'GESTOR', senha: 'senha-longa' }),
    /UNIQUE constraint failed/,
  );
});

test('[segurança] dados públicos do usuário não incluem id, sal nem hash', () => {
  assert.deepEqual(
    publico({ id: 1, login: 'x', nome: 'X', perfil: 'GESTOR', sal: 's', hashSenha: 'h' }),
    {
      login: 'x',
      nome: 'X',
      perfil: 'GESTOR',
    },
  );
  assert.equal(publico(null), null);
});

test('[segurança] limitador: janela deslizante por chave, espera calculada e poda de chaves antigas', () => {
  let agora = 0;
  const limitador = new Limitador({ maximo: 2, janelaMs: 1000, relogio: () => agora });
  limitador.registrar('a');
  limitador.registrar('a');
  assert.equal(limitador.excedido('a'), true);
  assert.equal(limitador.excedido('b'), false);
  agora = 400;
  assert.equal(limitador.esperaMs('a'), 600);
  agora = 1000;
  assert.equal(limitador.excedido('a'), false);
  assert.equal(limitador.esperaMs('a'), 0);
  limitador.registrar('c');
  limitador.limpar('c');
  assert.equal(limitador.excedido('c'), false);
  for (let i = 0; i < 10_001; i += 1) limitador.registrar(`ip-${i}`);
  assert.ok(limitador.eventos.size <= 10_001);
});
