/**
 * Controlador da área de gestão: monta os pedidos certos para a API e transforma resposta de erro
 * em ErroDaApi com a mensagem do servidor. Usa uma função http falsa que registra os pedidos.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ControladorGestao,
  ErroDaApi,
  SEM_CONEXAO,
} from '../../src/js/controllers/controlador-gestao.js';
import { catalogoSinteticoBruto } from '../helpers/fabrica.js';

function comRespostas(...respostas) {
  const pedidos = [];
  const fila = [...respostas];
  const http = async (metodo, caminho, corpo) => {
    pedidos.push(corpo === undefined ? [metodo, caminho] : [metodo, caminho, corpo]);
    const proxima = fila.shift() ?? { status: 200, dados: {} };
    if (proxima instanceof Error) throw proxima;
    return proxima;
  };
  return { controlador: new ControladorGestao({ http }), pedidos };
}

test('[UC-05] cada ação vira o pedido certo na API', async () => {
  const { controlador, pedidos } = comRespostas(
    { status: 200, dados: { usuario: null } },
    { status: 200, dados: { usuario: { login: 'ana' } } },
  );
  assert.equal(await controlador.sessaoAtual(), null);
  assert.deepEqual(await controlador.entrar('ana', 'segredo'), { login: 'ana' });
  await controlador.listarVersoes();
  await controlador.abrirVersao(3);
  await controlador.criarRascunho('1.2.0');
  await controlador.salvarRascunho(3, { versao: '1.2.0' });
  await controlador.publicar(3);
  await controlador.descartar(3);
  await controlador.sair();
  assert.deepEqual(pedidos, [
    ['GET', 'api/sessao'],
    ['POST', 'api/sessao', { login: 'ana', senha: 'segredo' }],
    ['GET', 'api/versoes'],
    ['GET', 'api/versoes/3'],
    ['POST', 'api/versoes', { numero: '1.2.0' }],
    ['PUT', 'api/versoes/3', { versao: '1.2.0' }],
    ['POST', 'api/versoes/3/publicar', {}],
    ['DELETE', 'api/versoes/3'],
    ['DELETE', 'api/sessao'],
  ]);
});

test('[PB12] filtros do painel viram a consulta, sem parâmetros vazios', async () => {
  const { controlador, pedidos } = comRespostas();
  await controlador.painel();
  await controlador.painel({ de: '2026-11-01', ate: '', especialidade: 'Gastroenterologia' });
  await controlador.painel({ especialidade: 'Cardiologia & Cia' });
  assert.deepEqual(pedidos, [
    ['GET', 'api/painel'],
    ['GET', 'api/painel?de=2026-11-01&especialidade=Gastroenterologia'],
    ['GET', 'api/painel?especialidade=Cardiologia+%26+Cia'],
  ]);
});

test('[UC-05] erro da API vira ErroDaApi com a mensagem e a lista de erros do servidor', async () => {
  const { controlador } = comRespostas(
    {
      status: 422,
      dados: { erro: 'O catálogo tem 1 problema(s) e não foi salvo.', erros: ['$.x: erro'] },
    },
    { status: 500, dados: null },
  );
  await assert.rejects(controlador.salvarRascunho(1, {}), (e) => {
    assert.ok(e instanceof ErroDaApi);
    assert.equal(e.status, 422);
    assert.equal(e.message, 'O catálogo tem 1 problema(s) e não foi salvo.');
    assert.deepEqual(e.erros, ['$.x: erro']);
    return true;
  });
  await assert.rejects(controlador.listarVersoes(), {
    status: 500,
    message: 'Erro 500 no servidor.',
  });
});

test('[UC-05] servidor fora do ar: mensagem que diz como resolver', async () => {
  const { controlador } = comRespostas(new TypeError('fetch failed'));
  await assert.rejects(controlador.listarVersoes(), { status: 0, message: SEM_CONEXAO });
  assert.match(SEM_CONEXAO, /node servidor\/iniciar\.js/);
});

test('[segurança] 401 fora do login avisa que a sessão acabou; 401 no login não', async () => {
  const { controlador } = comRespostas(
    { status: 401, dados: { erro: 'Login ou senha incorretos.' } },
    { status: 401, dados: { erro: 'Entre com seu login para continuar.' } },
  );
  let avisos = 0;
  controlador.aoPerderSessao = () => {
    avisos += 1;
  };
  await assert.rejects(controlador.entrar('ana', 'x'), { message: 'Login ou senha incorretos.' });
  assert.equal(avisos, 0);
  await assert.rejects(controlador.listarVersoes(), { status: 401 });
  assert.equal(avisos, 1);
});

test('[RF011] validação local usa o mesmo esquema do servidor', () => {
  const { controlador } = comRespostas();
  const catalogo = catalogoSinteticoBruto();
  assert.deepEqual(controlador.validar(catalogo), []);
  catalogo.regras[1].paginaNoProtocolo = 0;
  assert.deepEqual(controlador.validar(catalogo), [
    '$.regras[1].paginaNoProtocolo: inteiro positivo obrigatório (RNF006)',
  ]);
});
