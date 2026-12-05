/**
 * Repositório do catálogo (Data Mapper): o catálogo que entra no banco sai idêntico — mesmo
 * conteúdo e mesma ordem de chaves —, e o ciclo rascunho → publicada → arquivada funciona.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../../servidor/banco/conexao.js';
import { RepositorioCatalogo } from '../../servidor/repositorios/repositorio-catalogo.js';
import { validarEsquema } from '../../src/js/models/esquema-catalogo.js';
import { catalogoSinteticoBruto, lerCatalogoBruto } from '../helpers/fabrica.js';

const AGORA = '2026-11-20T15:00:00.000Z';

function repositorioVazio() {
  const db = abrirBanco(':memory:');
  return { db, repo: new RepositorioCatalogo(db) };
}

test('[RF011,ADR-10] o catálogo piloto volta do banco idêntico ao arquivo (conteúdo e ordem das chaves)', async () => {
  const { repo } = repositorioVazio();
  const original = await lerCatalogoBruto();
  const id = repo.inserirRascunho(original, { agora: AGORA });
  const exportado = repo.exportar(id);
  assert.deepEqual(exportado, original);
  assert.equal(JSON.stringify(exportado), JSON.stringify(original));
});

test('[RF011,ADR-10] catálogo sintético com exceção, status VALIDADA e regra sem grupo também volta igual', () => {
  const { repo } = repositorioVazio();
  const original = catalogoSinteticoBruto();
  original.fundamentoCidGenerico.listaCompleta = true;
  assert.deepEqual(validarEsquema(original), []);
  const exportado = repo.exportar(repo.inserirRascunho(original, { agora: AGORA }));
  assert.deepEqual(exportado, original);
  assert.equal('transcricao' in exportado, false, 'chave ausente continua ausente');
  assert.equal(exportado.fundamentoCidGenerico.listaCompleta, true);
  const geral = exportado.regras.find((r) => r.abrangencia === 'GERAL');
  for (const chave of ['especialidade', 'cidsAbrangidos', 'excecoes', 'status', 'observacao']) {
    assert.equal(chave in geral, false, `regra GERAL sem ${chave}`);
  }
});

test('[ADR-10] o protocolo é compartilhado entre versões, e cada versão guarda o seu retrato completo', async () => {
  const { db, repo } = repositorioVazio();
  const original = await lerCatalogoBruto();
  const primeira = repo.inserirRascunho(original, { agora: AGORA });
  repo.publicar(primeira, { agora: AGORA });
  const segunda = repo.inserirRascunho({ ...original, versao: '1.2.0' }, { agora: AGORA });
  assert.equal(db.prepare('SELECT count(*) AS n FROM protocolo').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM regra').get().n, 2 * original.regras.length);
  const ids = repo.idsDaVersao(segunda);
  assert.equal(ids.regras.size, original.regras.length);
  assert.equal(ids.exigencias.size, 15);
  assert.deepEqual([...ids.especialidades.keys()], ['Cardiologia', 'Gastroenterologia']);
});

test('[ADR-10] publicar arquiva a versão anterior; descartar apaga só o rascunho', async () => {
  const { repo } = repositorioVazio();
  const original = await lerCatalogoBruto();
  const v1 = repo.inserirRascunho(original, { agora: AGORA });
  repo.publicar(v1, { agora: AGORA });
  const v2 = repo.inserirRascunho({ ...original, versao: '1.2.0' }, { agora: AGORA });
  assert.equal(repo.idNaSituacao('RASCUNHO'), v2);
  repo.publicar(v2, { agora: '2026-11-21T10:00:00.000Z' });
  assert.equal(repo.idNaSituacao('PUBLICADA'), v2);
  assert.equal(repo.obterVersao(v1).situacao, 'ARQUIVADA');
  assert.equal(repo.obterVersao(v2).publicadaEm, '2026-11-21T10:00:00.000Z');
  const v3 = repo.inserirRascunho({ ...original, versao: '1.3.0' }, { agora: AGORA });
  repo.descartar(v3);
  assert.equal(repo.obterVersao(v3), null);
  assert.deepEqual(
    repo.listarVersoes().map((v) => [v.numero, v.situacao]),
    [
      ['1.2.0', 'PUBLICADA'],
      ['1.1.0', 'ARQUIVADA'],
    ],
  );
});

test('[ADR-10] substituir o conteúdo do rascunho troca tudo e registra quem alterou', async () => {
  const { db, repo } = repositorioVazio();
  db.prepare(
    "INSERT INTO usuario (id, login, nome, perfil, sal, hash_senha) VALUES (7, 'teste', 'Pessoa de teste', 'MANTENEDOR', 's', 'h')",
  ).run();
  const original = await lerCatalogoBruto();
  const id = repo.inserirRascunho(original, { usuarioId: 7, agora: AGORA });
  const novo = structuredClone(original);
  novo.especialidades.push('Dermatologia');
  novo.regras.push({
    codigo: 'DER-01',
    indicacao: 'Lesão de pele suspeita',
    abrangencia: 'ESPECIALIDADE',
    especialidade: 'Dermatologia',
    cidsAbrangidos: ['L98.9'],
    paginaNoProtocolo: 40,
    grupos: [
      {
        modo: 'TODOS',
        exigencias: [
          {
            idExigencia: 'DER-01.1',
            descricao: 'Foto da lesão (teste)',
            tipo: 'DOCUMENTO',
            carater: 'OBRIGATORIA',
            trechoDoProtocolo: 'Trecho de teste.',
          },
        ],
      },
    ],
  });
  novo.regras[0].indicacao = 'Exigências gerais (texto alterado)';
  repo.substituirConteudo(id, novo, { usuarioId: 7, agora: '2026-11-20T16:00:00.000Z' });
  assert.deepEqual(repo.exportar(id), novo);
  const versao = repo.obterVersao(id);
  assert.equal(versao.atualizadaPor, 'Pessoa de teste');
  assert.equal(versao.atualizadaEm, '2026-11-20T16:00:00.000Z');
  assert.equal(versao.regras, 8);
  assert.equal(versao.exigencias, 16);
});

test('[RNF006] conteúdo que fere uma regra do banco não entra pela metade (a transação desfaz)', async () => {
  const { db, repo } = repositorioVazio();
  const original = await lerCatalogoBruto();
  const id = repo.inserirRascunho(original, { agora: AGORA });
  const ruim = structuredClone(original);
  ruim.regras[3].paginaNoProtocolo = 0;
  assert.throws(
    () => repo.substituirConteudo(id, ruim, { agora: AGORA }),
    /CHECK constraint failed/,
  );
  assert.deepEqual(repo.exportar(id), original, 'o rascunho continua como estava');
  assert.equal(db.prepare('SELECT count(*) AS n FROM versao_catalogo').get().n, 1);
});

test('[ADR-10] exportar uma versão que não existe devolve null; números e versão por número', async () => {
  const { repo } = repositorioVazio();
  assert.equal(repo.exportar(999), null);
  assert.deepEqual(repo.numeros(), []);
  repo.inserirRascunho(await lerCatalogoBruto(), { agora: AGORA });
  assert.deepEqual(repo.numeros(), ['1.1.0']);
  assert.equal(repo.versaoPorNumero('1.1.0').situacao, 'RASCUNHO');
  assert.equal(repo.versaoPorNumero('9.9.9'), null);
});
