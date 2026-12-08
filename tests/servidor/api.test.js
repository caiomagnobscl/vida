/**
 * API HTTP de ponta a ponta (servidor real numa porta livre, banco em memória): rotas, perfis,
 * proteções (CSRF, tipo e tamanho do corpo, JSON malformado), cookies e arquivos estáticos.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { POLITICA_DE_CONTEUDO } from '../../servidor/http/protocolo-http.js';
import { RAIZ } from '../helpers/fabrica.js';
import {
  iniciarServidorDeTeste,
  lerCatalogoInicial,
  resumoDeTeste,
  rodadaDeTeste,
} from '../helpers/servidor.js';

let ambiente;
before(async () => {
  ambiente = await iniciarServidorDeTeste();
});
after(() => ambiente.fechar());

const cliente = () => ambiente.cliente();

test('[RF011] GET /api/catalogo devolve a versão publicada igual ao arquivo da carga inicial', async () => {
  const r = await cliente().pedir('GET', 'api/catalogo');
  assert.equal(r.status, 200);
  assert.deepEqual(r.dados, lerCatalogoInicial());
  assert.match(r.cabecalhos.get('content-type'), /^application\/json; charset=utf-8$/);
  assert.equal(r.cabecalhos.get('cache-control'), 'no-store');
});

test('[segurança] toda resposta leva os cabeçalhos de segurança (CSP com frame-ancestors)', async () => {
  for (const caminho of [
    'api/catalogo',
    '',
    'gestao.html',
    'js/main.js',
    'nao-existe.html',
    'api/nada',
  ]) {
    const r = await cliente().pedir('GET', caminho);
    assert.equal(r.cabecalhos.get('content-security-policy'), POLITICA_DE_CONTEUDO, caminho);
    assert.match(POLITICA_DE_CONTEUDO, /frame-ancestors 'none'/);
    assert.equal(r.cabecalhos.get('x-content-type-options'), 'nosniff', caminho);
    assert.equal(r.cabecalhos.get('referrer-policy'), 'no-referrer', caminho);
    assert.equal(r.cabecalhos.get('x-frame-options'), 'DENY', caminho);
  }
});

test('[PB12] POST /api/verificacoes grava o resumo anônimo e recusa campo a mais', async () => {
  const c = cliente();
  const ok = await c.pedir(
    'POST',
    'api/verificacoes',
    resumoDeTeste({ rodada: '00000000-0000-4000-8000-0000000000a1' }),
  );
  assert.deepEqual([ok.status, ok.dados], [201, { registrada: true, ordem: 1 }]);
  const ruim = await c.pedir('POST', 'api/verificacoes', { ...resumoDeTeste(), cid: 'R07.1' });
  assert.equal(ruim.status, 422);
  assert.deepEqual(ruim.dados, {
    erro: 'Resumo da verificação inválido.',
    erros: ['$.cid: campo não permitido'],
  });
});

test('[segurança] login: cookie HttpOnly e SameSite=Strict; sessão; logout apaga o cookie', async () => {
  const c = cliente();
  assert.deepEqual((await c.pedir('GET', 'api/sessao')).dados, { usuario: null });
  const errado = await c.pedir('POST', 'api/sessao', { login: 'ana', senha: 'errada' });
  assert.deepEqual([errado.status, errado.dados], [401, { erro: 'Login ou senha incorretos.' }]);
  assert.equal(errado.setCookie, null);
  await c.entrar('ana');
  const ultimo = await c.pedir('GET', 'api/sessao');
  assert.deepEqual(ultimo.dados.usuario, {
    login: 'ana',
    nome: 'Ana Souza (fictícia)',
    perfil: 'MANTENEDOR',
  });
  const login = await cliente().pedir('POST', 'api/sessao', {
    login: 'carla',
    senha: 'vida-demo-2026',
  });
  assert.match(
    login.setCookie,
    /^vida_sessao=[\w-]{40,}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=28800$/,
  );
  const saida = await c.pedir('DELETE', 'api/sessao');
  assert.equal(saida.status, 204);
  assert.match(saida.setCookie, /Max-Age=0/);
  assert.deepEqual((await c.pedir('GET', 'api/sessao')).dados, { usuario: null });
});

test('[segurança] rotas do mantenedor e do gestor exigem login (401) e o perfil certo (403)', async () => {
  const anonimo = cliente();
  const gestor = cliente();
  const mantenedor = cliente();
  await gestor.entrar('carla');
  await mantenedor.entrar('bruno');
  const casos = [
    ['GET', 'api/versoes'],
    ['POST', 'api/versoes', { numero: '9.0.0' }],
    ['GET', 'api/versoes/1'],
    ['PUT', 'api/versoes/1', {}],
    ['POST', 'api/versoes/1/publicar', {}],
    ['DELETE', 'api/versoes/1'],
  ];
  for (const [metodo, caminho, corpo] of casos) {
    assert.equal((await anonimo.pedir(metodo, caminho, corpo)).status, 401, `${metodo} ${caminho}`);
    assert.equal((await gestor.pedir(metodo, caminho, corpo)).status, 403, `${metodo} ${caminho}`);
  }
  assert.equal((await anonimo.pedir('GET', 'api/painel')).status, 401);
  assert.equal((await mantenedor.pedir('GET', 'api/painel')).status, 403);
  const painel = await gestor.pedir('GET', 'api/painel?de=2026-11-01&ate=2026-11-30');
  assert.equal(painel.status, 200);
  assert.deepEqual(painel.dados.filtro, {
    de: '2026-11-01',
    ate: '2026-11-30',
    especialidade: null,
  });
  const ruim = await gestor.pedir('GET', 'api/painel?de=2026-13-01');
  assert.equal(ruim.status, 422);
});

test('[UC-05] fluxo do mantenedor pela API: rascunho, salvar, dupla conferência, publicar', async () => {
  const ana = cliente();
  const bruno = cliente();
  await ana.entrar('ana');
  await bruno.entrar('bruno');
  const lista = await ana.pedir('GET', 'api/versoes');
  assert.equal(lista.dados.proximaSugerida, '1.2.0');
  const criado = await ana.pedir('POST', 'api/versoes', { numero: '1.2.0' });
  assert.equal(criado.status, 201);
  const { id } = criado.dados.versao;
  const catalogo = criado.dados.catalogo;
  catalogo.regras.find((r) => r.codigo === 'CAR-03').indicacao =
    'Malformações congênitas do coração';
  const salvo = await ana.pedir('PUT', `api/versoes/${id}`, catalogo);
  assert.equal(salvo.status, 200);
  const invalido = await ana.pedir('PUT', `api/versoes/${id}`, { ...catalogo, regras: [] });
  assert.equal(invalido.status, 422);
  assert.ok(invalido.dados.erros.includes('$.regras: lista não vazia obrigatória'));
  const mesmaPessoa = await ana.pedir('POST', `api/versoes/${id}/publicar`, {});
  assert.equal(mesmaPessoa.status, 409);
  assert.match(mesmaPessoa.dados.erro, /Dupla conferência/);
  const publicado = await bruno.pedir('POST', `api/versoes/${id}/publicar`, {});
  assert.equal(publicado.status, 200);
  const doVerificador = await cliente().pedir('GET', 'api/catalogo');
  assert.equal(doVerificador.dados.versao, '1.2.0');
  assert.equal(
    doVerificador.dados.regras.find((r) => r.codigo === 'CAR-03').indicacao,
    'Malformações congênitas do coração',
  );
  assert.equal((await ana.pedir('GET', `api/versoes/${id}`)).dados.versao.situacao, 'PUBLICADA');
  assert.equal((await ana.pedir('DELETE', `api/versoes/${id}`)).status, 409);
  assert.equal((await ana.pedir('GET', 'api/versoes/999')).status, 404);
  const outro = await ana.pedir('POST', 'api/versoes', { numero: '1.3.0' });
  assert.equal((await bruno.pedir('DELETE', `api/versoes/${outro.dados.versao.id}`)).status, 204);
});

test('[segurança] CSRF: pedido que muda dados vindo de outra origem é recusado (403)', async () => {
  const c = cliente();
  await c.entrar('ana');
  const deFora = await c.pedir(
    'POST',
    'api/versoes',
    { numero: '7.0.0' },
    {
      cabecalhos: { Origin: 'http://site-malicioso.example' },
    },
  );
  assert.equal(deFora.status, 403);
  const outroSite = await c.pedir('DELETE', 'api/sessao', undefined, {
    cabecalhos: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.equal(outroSite.status, 403);
  const leitura = await c.pedir('GET', 'api/versoes', undefined, {
    cabecalhos: { Origin: 'http://outro.example' },
  });
  assert.equal(leitura.status, 200, 'leitura não muda dados');
  const mesmaOrigem = await c.pedir(
    'POST',
    'api/verificacoes',
    resumoDeTeste({ rodada: '00000000-0000-4000-8000-0000000000b2' }),
    {
      cabecalhos: { Origin: ambiente.base, 'Sec-Fetch-Site': 'same-origin' },
    },
  );
  assert.equal(mesmaOrigem.status, 201);
});

test('[segurança] corpo: só JSON (415), tamanho máximo (413), JSON malformado ou vazio (400)', async () => {
  const c = cliente();
  const texto = await c.pedir('POST', 'api/sessao', undefined, {
    bruto: 'login=ana&senha=x',
    cabecalhos: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  assert.equal(texto.status, 415);
  const grande = await c.pedir('POST', 'api/verificacoes', undefined, {
    bruto: JSON.stringify({ lixo: 'x'.repeat(9000) }),
    cabecalhos: { 'Content-Type': 'application/json' },
  });
  assert.equal(grande.status, 413);
  const malformado = await c.pedir('POST', 'api/sessao', undefined, {
    bruto: '{"login": ',
    cabecalhos: { 'Content-Type': 'application/json' },
  });
  assert.deepEqual(
    [malformado.status, malformado.dados.erro],
    [400, 'O corpo da requisição não é um JSON válido.'],
  );
  const vazio = await c.pedir('POST', 'api/sessao', undefined, {
    bruto: '',
    cabecalhos: { 'Content-Type': 'application/json' },
  });
  assert.equal(vazio.status, 400);
});

test('[segurança] rota inexistente é 404 e método errado é 405 com Allow', async () => {
  const c = cliente();
  assert.equal((await c.pedir('GET', 'api/nada')).status, 404);
  assert.equal((await c.pedir('GET', 'api')).status, 404);
  assert.equal((await c.pedir('GET', 'api/versoes/abc')).status, 404);
  assert.equal((await c.pedir('GET', 'api/versoes/0')).status, 404);
  const metodo = await c.pedir('DELETE', 'api/catalogo');
  assert.equal(metodo.status, 405);
  assert.equal(metodo.cabecalhos.get('allow'), 'GET');
});

test('[ADR-10] os arquivos de src/ são servidos com o tipo certo; / é o verificador', async () => {
  const c = cliente();
  const pagina = await c.pedir('GET', '');
  assert.equal(pagina.status, 200);
  assert.match(pagina.cabecalhos.get('content-type'), /^text\/html/);
  assert.equal(pagina.dados, await readFile(path.join(RAIZ, 'src', 'index.html'), 'utf8'));
  for (const [caminho, tipo] of [
    ['gestao.html', /^text\/html/],
    ['css/estilos.css', /^text\/css/],
    ['js/main.js', /^text\/javascript/],
    ['js/views/gestao/editor-catalogo.js', /^text\/javascript/],
  ]) {
    const r = await c.pedir('GET', caminho);
    assert.equal(r.status, 200, caminho);
    assert.match(r.cabecalhos.get('content-type'), tipo, caminho);
  }
  const cabeca = await fetch(`${ambiente.base}/js/main.js`, { method: 'HEAD' });
  assert.equal(cabeca.status, 200);
  assert.equal(await cabeca.text(), '');
  assert.equal((await c.pedir('POST', 'index.html', {})).status, 405);
});

test('[segurança] nada fora de src/ é servido: "..", codificações, barra invertida e arquivos ocultos', async () => {
  const pedirCru = async (caminho) => {
    const { request } = await import('node:http');
    const { hostname, port } = new URL(ambiente.base);
    return new Promise((resolve, reject) => {
      const req = request({ hostname, port, path: caminho, method: 'GET' }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      req.end();
    });
  };
  for (const caminho of [
    '/../servidor/banco/schema.sql',
    '/%2e%2e/servidor/config.js',
    '/js/%2e%2e/%2e%2e/package.json',
    '/..%5cservidor%5cconfig.js',
    '/js/..%2f..%2fservidor/config.js',
    '/.gitignore',
    '/%00index.html',
    '/%E0%A4%A',
    '/js/',
    '/README.md',
  ]) {
    assert.equal(await pedirCru(caminho), 404, caminho);
  }
});

test('[segurança] POST /api/verificacoes: mais de 120 por minuto do mesmo endereço é 429; depois de 1 min volta', async () => {
  const s = await iniciarServidorDeTeste();
  try {
    const anonimo = s.cliente();
    for (let i = 1; i <= 120; i += 1) {
      const r = await anonimo.pedir(
        'POST',
        'api/verificacoes',
        resumoDeTeste({ rodada: rodadaDeTeste(i) }),
      );
      assert.equal(r.status, 201, `envio ${i}`);
    }
    const excesso = await anonimo.pedir(
      'POST',
      'api/verificacoes',
      resumoDeTeste({ rodada: rodadaDeTeste(121) }),
    );
    assert.equal(excesso.status, 429);
    assert.equal(
      excesso.dados.erro,
      'Muitos registros em pouco tempo. Tente de novo em instantes.',
    );
    assert.equal(s.db.prepare('SELECT count(*) AS n FROM verificacao').get().n, 120);
    s.avancar(61_000);
    const depois = await anonimo.pedir(
      'POST',
      'api/verificacoes',
      resumoDeTeste({ rodada: rodadaDeTeste(122) }),
    );
    assert.equal(depois.status, 201);
  } finally {
    await s.fechar();
  }
});

test('[segurança] erro inesperado vira 500 sem detalhe para quem pediu e vai para o registro do servidor', async () => {
  const s = await iniciarServidorDeTeste();
  try {
    s.app.servicoCatalogo.listarVersoes = () => {
      throw new Error('falha simulada no banco: /caminho/interno/vida.db');
    };
    const ana = s.cliente();
    await ana.entrar('ana');
    const r = await ana.pedir('GET', 'api/versoes');
    assert.equal(r.status, 500);
    assert.deepEqual(r.dados, { erro: 'Erro interno do servidor.' });
    assert.equal(s.erros.length, 1);
    assert.match(s.erros[0].message, /falha simulada/);
  } finally {
    await s.fechar();
  }
});
