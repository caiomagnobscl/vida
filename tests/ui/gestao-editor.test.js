/**
 * Editor do catálogo pela tela (jsdom + servidor de teste): incluir e remover regra, grupo,
 * exigência e especialidade; mudar abrangência, caráter e código; recolher seções; e os erros que
 * aparecem quando outra pessoa mexeu no rascunho ao mesmo tempo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { secaoDoProblema } from '../../src/js/views/gestao/editor-catalogo.js';
import { montarGestao } from '../helpers/gestao-dom.js';
import {
  HORA,
  MINUTO,
  SENHA_DE_DEMONSTRACAO as SENHA,
  iniciarServidorDeTeste,
} from '../helpers/servidor.js';

function comServidor(nome, corpo) {
  test(nome, async () => {
    const servidor = await iniciarServidorDeTeste();
    try {
      await corpo(servidor);
    } finally {
      await servidor.fechar();
    }
  });
}

async function editorDeRascunho(s, login = 'ana') {
  const t = await montarGestao(s);
  await t.entrar(login, SENHA);
  await t.esperar(() => t.porId('btn-criar-rascunho'), 'a tela de versões');
  t.clicar('btn-criar-rascunho');
  await t.esperarTitulo('titulo-editor');
  return t;
}

/**
 * Ana edita o rascunho sem salvar, a sessão dela expira ao tentar salvar e Bruno entra por outro
 * navegador (cliente da API) para mexer no mesmo rascunho.
 */
async function sessaoExpiradaComAlteracao(s) {
  const t = await editorDeRascunho(s);
  const id = t.app.editor.versao.id;
  await t.abrir('secao-protocolo');
  t.preencher('campo-protocolo-ano', '2031');
  s.avancar(8 * HORA + MINUTO);
  t.clicar('btn-salvar');
  await t.esperarTitulo('titulo-login');
  const bruno = s.cliente();
  await bruno.entrar('bruno');
  return { t, id, bruno };
}

const codigoNoResumo = (t, i) => t.$(`#regra-${i} summary .codigo-regra`)?.textContent;
const catalogoNaTela = (t) => t.app.editor.catalogo;

test('[RF011] cada problema do esquema abre a seção onde está o campo', () => {
  assert.equal(secaoDoProblema('$.regras[12].grupos[0].modo: valor inválido'), 'regra-12');
  assert.equal(secaoDoProblema('$.versao: formato x.y.z'), 'secao-protocolo');
  assert.equal(secaoDoProblema('$.protocolo.ano: inteiro'), 'secao-protocolo');
  assert.equal(secaoDoProblema('$.especialidades[2]: texto'), 'secao-especialidades');
  assert.equal(secaoDoProblema('$.cidsGenericos[0]: CID'), 'secao-generico');
  assert.equal(
    secaoDoProblema('$.fundamentoCidGenerico.paginaNoProtocolo: inteiro'),
    'secao-generico',
  );
  assert.equal(secaoDoProblema('$: JSON inválido'), null);
});

comServidor('[RF011] remover uma regra: as de baixo sobem e continuam abertas', async (s) => {
  const t = await editorDeRascunho(s);
  await t.abrir('regra-5');
  await t.abrir('regra-6');
  t.clicar('btn-remover-regra-4');
  assert.equal(t.document.activeElement.id, 'btn-adicionar-regra');
  assert.deepEqual(
    catalogoNaTela(t).regras.map((r) => r.codigo),
    ['GER-01', 'CAR-01', 'CAR-02', 'CAR-03', 'GAS-02', 'GAS-03'],
  );
  assert.equal(codigoNoResumo(t, 4), 'GAS-02');
  assert.equal(t.porId('regra-4').open, true, 'GAS-02 subiu e continua aberta');
  assert.equal(t.porId('regra-5').open, true, 'GAS-03 subiu e continua aberta');
  assert.equal(t.porId('regra-6'), null);
  assert.match(t.texto('titulo-regras'), /^Regras \(6\) · 11 exigências$/);
});

comServidor('[RN06] grupo e exigência: incluir, mudar o caráter do grupo e remover', async (s) => {
  const t = await editorDeRascunho(s);
  await t.abrir('regra-6');
  assert.equal(codigoNoResumo(t, 6), 'GAS-03');
  t.clicar('btn-adicionar-grupo-6');
  assert.equal(t.document.activeElement.id, 'campo-regras-6-grupos-0-modo');
  t.clicar('btn-adicionar-exigencia-6-0');
  assert.equal(t.document.activeElement.id, 'campo-regras-6-grupos-0-exigencias-1-descricao');
  const grupo = () => catalogoNaTela(t).regras[6].grupos[0];
  assert.deepEqual(
    grupo().exigencias.map((e) => e.idExigencia),
    ['GAS-03.1', 'GAS-03.2'],
  );

  t.preencher('campo-regras-6-grupos-0-carater', 'SE_DISPONIVEL');
  assert.deepEqual(
    grupo().exigencias.map((e) => e.carater),
    ['SE_DISPONIVEL', 'SE_DISPONIVEL'],
    'RN06: o caráter vale para o grupo inteiro',
  );

  t.clicar('btn-remover-exigencia-6-0-1');
  assert.equal(grupo().exigencias.length, 1);
  assert.equal(t.document.activeElement.id, 'btn-adicionar-exigencia-6-0');
  t.clicar('btn-remover-grupo-6-0');
  assert.deepEqual(catalogoNaTela(t).regras[6].grupos, []);
  assert.equal(t.document.activeElement.id, 'btn-adicionar-grupo-6');
});

comServidor(
  '[RF011] abrangência: geral tira os campos de especialidade; voltar pede os CIDs',
  async (s) => {
    const t = await editorDeRascunho(s);
    await t.abrir('regra-1');
    t.preencher('campo-regras-1-abrangencia', 'GERAL');
    assert.equal(t.porId('campo-regras-1-especialidade'), null);
    assert.equal(t.porId('campo-regras-1-cidsAbrangidos'), null);
    assert.match(t.$('#regra-1 summary').textContent, /· geral ·/);
    assert.match(t.texto('problemas'), /não encontrou problemas/);

    t.preencher('campo-regras-1-abrangencia', 'ESPECIALIDADE');
    assert.equal(t.porId('campo-regras-1-especialidade').value, 'Cardiologia');
    assert.equal(t.porId('campo-regras-1-cidsAbrangidos').value, '');
    assert.match(
      t.texto('problemas'),
      /\$\.regras\[1\]\.cidsAbrangidos: lista não vazia obrigatória/,
    );
    assert.equal(t.porId('regra-1').open, true);
  },
);

comServidor('[RF011] renomear a regra leva junto o prefixo das exigências', async (s) => {
  const t = await editorDeRascunho(s);
  await t.abrir('regra-3');
  t.preencher('campo-regras-3-codigo', 'CAR-30');
  assert.equal(codigoNoResumo(t, 3), 'CAR-30');
  assert.deepEqual(
    catalogoNaTela(t).regras[3].grupos[0].exigencias.map((e) => e.idExigencia),
    ['CAR-30.1', 'CAR-30.2'],
  );
  assert.equal(t.document.activeElement.id, 'campo-regras-3-codigo', 'o foco fica no campo');
});

comServidor(
  '[RF011] remover uma especialidade em uso: as regras dela mostram o problema',
  async (s) => {
    const t = await editorDeRascunho(s);
    await t.abrir('secao-especialidades');
    t.$('button[aria-label="Remover a especialidade Gastroenterologia"]').click();
    assert.deepEqual(catalogoNaTela(t).especialidades, ['Cardiologia']);
    const problemas = t.texto('problemas');
    for (const i of [4, 5, 6]) {
      assert.match(
        problemas,
        new RegExp(
          `\\$\\.regras\\[${i}\\]\\.especialidade: "Gastroenterologia" não está em \\$\\.especialidades`,
        ),
      );
      assert.equal(t.porId(`regra-${i}`).open, true, `regra ${i} aberta para corrigir`);
    }
    assert.deepEqual(
      t.$$('#campo-regras-4-especialidade option').map((o) => o.textContent),
      ['Gastroenterologia (não está na lista)', 'Cardiologia'],
    );
    t.preencher('campo-especialidades-0', 'Cardiologia Adulto');
    assert.equal(
      catalogoNaTela(t).regras[1].especialidade,
      'Cardiologia Adulto',
      'renomear leva as regras junto',
    );
  },
);

comServidor(
  '[RNF007] seção fechada pela pessoa continua fechada depois de um redesenho',
  async (s) => {
    const t = await editorDeRascunho(s);
    await t.abrir('secao-protocolo');
    t.$('#secao-protocolo summary').click();
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(t.porId('secao-protocolo').open, false);
    t.clicar('btn-adicionar-regra');
    assert.equal(t.porId('secao-protocolo').open, false);
    assert.equal(t.porId('regra-7').open, true);
  },
);

comServidor(
  '[UC-05] número de versão recusado ao criar o rascunho: a mensagem do servidor aparece no formulário',
  async (s) => {
    const t = await montarGestao(s);
    await t.entrar('ana', SENHA);
    await t.esperar(() => t.porId('btn-criar-rascunho'));
    t.preencher('campo-numero', '1.0.0');
    t.clicar('btn-criar-rascunho');
    await t.esperar(() => t.status('status-novo-rascunho'), 'o erro');
    assert.match(t.status('status-novo-rascunho'), /maior que a publicada/);
    assert.equal(
      t.porId('btn-criar-rascunho').disabled,
      false,
      'dá para corrigir e tentar de novo',
    );
  },
);

comServidor(
  '[UC-05] rascunho publicado por outra pessoa enquanto estava aberto: descartar é recusado',
  async (s) => {
    const t = await editorDeRascunho(s);
    const bruno = s.cliente();
    await bruno.entrar('bruno');
    const id = t.app.editor.versao.id;
    assert.equal((await bruno.pedir('POST', `api/versoes/${id}/publicar`, {})).status, 200);
    t.clicar('btn-descartar');
    t.clicar('btn-descartar');
    await t.esperar(() => t.$('#status-editor.erro'), 'o erro do servidor');
    assert.match(t.status('status-editor'), /publicada/);
    assert.equal(t.texto('titulo-editor'), 'Versão 1.2.0 — rascunho', 'a tela não some');
  },
);

comServidor(
  '[segurança] sessão expirou e o rascunho foi publicado por outra pessoa: avisa que não deu para recuperar',
  async (s) => {
    const { t, id, bruno } = await sessaoExpiradaComAlteracao(s);
    assert.equal((await bruno.pedir('POST', `api/versoes/${id}/publicar`, {})).status, 200);
    await t.entrar('ana', SENHA);
    await t.esperarTitulo('titulo-editor');
    assert.equal(t.texto('titulo-editor'), 'Versão 1.2.0 — publicada (em uso pelo verificador)');
    assert.equal(
      t.status('status-editor'),
      'Não foi possível recuperar as alterações não salvas: esta versão deixou de ser rascunho.',
    );
    assert.equal(
      t.porId('campo-protocolo-ano').value,
      '2025',
      'mostra o que foi publicado, não o que se perdeu',
    );
  },
);

comServidor(
  '[segurança] sessão expirou e o rascunho foi descartado: volta para as versões com o motivo',
  async (s) => {
    const { t, id, bruno } = await sessaoExpiradaComAlteracao(s);
    assert.equal((await bruno.pedir('DELETE', `api/versoes/${id}`)).status, 204);
    await t.entrar('ana', SENHA);
    await t.esperar(() => t.status('status-versoes'), 'o aviso na lista de versões');
    assert.equal(t.status('status-versoes'), `A versão ${id} não existe.`);
  },
);
