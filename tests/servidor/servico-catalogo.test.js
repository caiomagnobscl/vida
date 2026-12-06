/**
 * Casos de uso do mantenedor (UC-05 com interface): criar, salvar, publicar e descartar o rascunho,
 * com o esquema do verificador decidindo o que é válido e a dupla conferência na publicação.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { compararVersoes, sugerirProximaVersao } from '../../servidor/servicos/servico-catalogo.js';
import { ErroDeServico } from '../../servidor/servicos/erros.js';
import { criarAmbiente } from '../helpers/servidor.js';

function ambiente() {
  const amb = criarAmbiente();
  const usuario = (login) => amb.app.repositorioUsuarios.buscarParaLogin(login);
  return { ...amb, servico: amb.app.servicoCatalogo, ana: usuario('ana'), bruno: usuario('bruno') };
}

/** Confere que a função lança o ErroDeServico com o código HTTP e a mensagem esperados. */
function falha(funcao, status, mensagem) {
  assert.throws(funcao, (erro) => {
    assert.ok(erro instanceof ErroDeServico, `esperava ErroDeServico, veio ${erro}`);
    assert.equal(erro.status, status);
    if (mensagem) assert.match(erro.message, mensagem);
    return true;
  });
}

test('[ADR-10] comparar e sugerir versões x.y.z pelo valor numérico', () => {
  assert.ok(compararVersoes('1.10.0', '1.9.0') > 0);
  assert.ok(compararVersoes('2.0.0', '1.99.99') > 0);
  assert.equal(compararVersoes('1.2.3', '1.2.3'), 0);
  assert.equal(sugerirProximaVersao(['1.1.0', '1.10.0', '1.9.3']), '1.11.0');
  assert.equal(sugerirProximaVersao([]), '1.0.0');
});

test('[RF011] a carga inicial publica o catálogo piloto 1.1.0, servido ao verificador', () => {
  const { servico } = ambiente();
  const catalogo = servico.catalogoPublicado();
  assert.equal(catalogo.versao, '1.1.0');
  assert.equal(catalogo.regras.length, 7);
  const { versoes, proximaSugerida, temRascunho } = servico.listarVersoes();
  assert.deepEqual(
    versoes.map((v) => [v.numero, v.situacao, v.publicadaPor]),
    [['1.1.0', 'PUBLICADA', null]],
  );
  assert.equal(proximaSugerida, '1.2.0');
  assert.equal(temRascunho, false);
  assert.equal('atualizadaPorId' in versoes[0], false, 'id interno não sai na listagem');
});

test('[ADR-10] sem versão publicada, o verificador recebe 404 com mensagem', () => {
  const { app } = criarAmbiente({ carga: false });
  falha(() => app.servicoCatalogo.catalogoPublicado(), 404, /Nenhuma versão/);
});

test('[UC-05] o rascunho nasce como cópia da versão publicada, com o número informado', () => {
  const { servico, ana } = ambiente();
  const { versao, catalogo } = servico.criarRascunho({ numero: '1.2.0', usuario: ana });
  assert.equal(versao.situacao, 'RASCUNHO');
  assert.equal(versao.criadaPor, 'Ana Souza (fictícia)');
  assert.deepEqual(catalogo, { ...servico.catalogoPublicado(), versao: '1.2.0' });
});

test('[UC-05] número inválido, repetido, menor que o publicado ou segundo rascunho são recusados', () => {
  const { servico, ana } = ambiente();
  falha(() => servico.criarRascunho({ numero: '1.2', usuario: ana }), 422, /x\.y\.z/);
  falha(() => servico.criarRascunho({ numero: undefined, usuario: ana }), 422);
  falha(() => servico.criarRascunho({ numero: '1.1.0', usuario: ana }), 409, /já existe/);
  falha(
    () => servico.criarRascunho({ numero: '1.0.9', usuario: ana }),
    422,
    /maior que a publicada/,
  );
  servico.criarRascunho({ numero: '1.2.0', usuario: ana });
  falha(
    () => servico.criarRascunho({ numero: '1.3.0', usuario: ana }),
    409,
    /Já existe um rascunho/,
  );
});

test('[RF011] salvar valida pelo esquema do verificador: catálogo inválido volta com a lista de erros', () => {
  const { servico, ana } = ambiente();
  const { versao, catalogo } = servico.criarRascunho({ numero: '1.2.0', usuario: ana });
  const ruim = structuredClone(catalogo);
  ruim.regras[1].paginaNoProtocolo = 0;
  ruim.regras[1].campoInventado = true;
  assert.throws(
    () => servico.salvarRascunho({ id: versao.id, catalogo: ruim, usuario: ana }),
    (erro) => {
      assert.equal(erro.status, 422);
      assert.match(erro.message, /2 problema\(s\)/);
      assert.deepEqual(erro.erros, [
        '$.regras[1].campoInventado: chave desconhecida',
        '$.regras[1].paginaNoProtocolo: inteiro positivo obrigatório (RNF006)',
      ]);
      return true;
    },
  );
  falha(
    () =>
      servico.salvarRascunho({
        id: versao.id,
        catalogo: { ...catalogo, versao: '9.9.9' },
        usuario: ana,
      }),
    422,
    /não pode mudar/,
  );
  falha(() => servico.salvarRascunho({ id: versao.id, catalogo: null, usuario: ana }), 422);
  falha(() => servico.salvarRascunho({ id: 999, catalogo, usuario: ana }), 404);
});

test('[RNF003] incluir uma especialidade nova com 1 regra só muda dados (0 arquivos de código)', () => {
  const { servico, ana, bruno } = ambiente();
  const { versao, catalogo } = servico.criarRascunho({ numero: '1.2.0', usuario: ana });
  catalogo.especialidades.push('Dermatologia');
  catalogo.regras.push({
    codigo: 'DER-01',
    indicacao: 'Lesão pigmentada suspeita (teste)',
    abrangencia: 'ESPECIALIDADE',
    especialidade: 'Dermatologia',
    cidsAbrangidos: ['D48.5'],
    paginaNoProtocolo: 40,
    grupos: [
      {
        modo: 'TODOS',
        exigencias: [
          {
            idExigencia: 'DER-01.1',
            descricao: 'Descrição da lesão (teste)',
            tipo: 'CAMPO_CLINICO',
            carater: 'OBRIGATORIA',
            trechoDoProtocolo: 'Trecho fictício de teste.',
          },
        ],
      },
    ],
  });
  servico.salvarRascunho({ id: versao.id, catalogo, usuario: ana });
  servico.publicar({ id: versao.id, usuario: bruno });
  const publicado = servico.catalogoPublicado();
  assert.equal(publicado.versao, '1.2.0');
  assert.deepEqual(publicado.especialidades, ['Cardiologia', 'Gastroenterologia', 'Dermatologia']);
});

test('[ADR-10] dupla conferência: quem fez a última alteração não publica; outra pessoa publica', () => {
  const { servico, ana, bruno } = ambiente();
  const { versao, catalogo } = servico.criarRascunho({ numero: '1.2.0', usuario: ana });
  falha(() => servico.publicar({ id: versao.id, usuario: ana }), 409, /Dupla conferência/);
  servico.salvarRascunho({ id: versao.id, catalogo, usuario: bruno });
  falha(() => servico.publicar({ id: versao.id, usuario: bruno }), 409, /Dupla conferência/);
  const publicada = servico.publicar({ id: versao.id, usuario: ana });
  assert.equal(publicada.versao.situacao, 'PUBLICADA');
  assert.equal(publicada.versao.publicadaPor, 'Ana Souza (fictícia)');
  assert.equal(servico.catalogoPublicado().versao, '1.2.0', 'a versão em memória é renovada');
  const anterior = servico.listarVersoes().versoes.find((v) => v.numero === '1.1.0');
  assert.equal(anterior.situacao, 'ARQUIVADA');
});

test('[ADR-10] versão publicada ou arquivada não se edita, não se publica de novo nem se descarta', () => {
  const { servico, ana, bruno } = ambiente();
  const id = servico.listarVersoes().versoes[0].id;
  const catalogo = servico.catalogoPublicado();
  falha(
    () => servico.salvarRascunho({ id, catalogo, usuario: ana }),
    409,
    /publicada: só o rascunho pode mudar/,
  );
  falha(() => servico.publicar({ id, usuario: bruno }), 409);
  falha(() => servico.descartar({ id }), 409);
  falha(() => servico.descartar({ id: 4242 }), 404);
});

test('[ADR-10] descartar o rascunho libera a criação de outro', () => {
  const { servico, ana } = ambiente();
  const { versao } = servico.criarRascunho({ numero: '1.2.0', usuario: ana });
  servico.descartar({ id: versao.id });
  assert.equal(servico.listarVersoes().temRascunho, false);
  const outro = servico.criarRascunho({ numero: '1.2.0', usuario: ana });
  assert.equal(outro.versao.numero, '1.2.0');
});

test('[RF011] a carga inicial recusa um catálogo inválido (nada é gravado)', () => {
  const { app } = criarAmbiente({ carga: false });
  assert.throws(
    () => app.servicoCatalogo.importarInicial({ versao: '1.0.0' }),
    (e) => e.status === 422,
  );
  assert.deepEqual(app.repositorioCatalogo.numeros(), []);
});
