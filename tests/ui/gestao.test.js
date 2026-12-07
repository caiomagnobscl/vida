/**
 * Área de gestão pela tela (jsdom) contra o servidor de verdade (ADR-10): login, versões, editor do
 * catálogo com dupla conferência, painel do gestor e sessão expirada. Tudo com as contas fictícias.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { SEM_CONEXAO } from '../../src/js/controllers/controlador-gestao.js';
import { montarGestao } from '../helpers/gestao-dom.js';
import {
  HORA,
  MINUTO,
  SENHA_DE_DEMONSTRACAO as SENHA,
  iniciarServidorDeTeste,
  resumoDeTeste,
  rodadaDeTeste,
} from '../helpers/servidor.js';

/** Sobe um servidor só para o teste e garante que ele é fechado no fim. */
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

async function mantenedorComRascunho(servidor, login = 'ana') {
  const t = await montarGestao(servidor);
  await t.entrar(login, SENHA);
  await t.esperar(() => t.porId('btn-criar-rascunho'), 'a tela de versões');
  t.clicar('btn-criar-rascunho');
  await t.esperarTitulo('titulo-editor');
  return t;
}

comServidor('[RNF007] login: campos vazios, senha errada e entrada do mantenedor', async (s) => {
  const t = await montarGestao(s);
  assert.equal(t.texto('titulo-login'), 'Entrar na área de gestão');
  assert.equal(t.document.activeElement.id, 'titulo-login');
  assert.equal(t.porId('campo-senha').type, 'password');
  assert.equal(t.porId('campo-senha').getAttribute('autocomplete'), 'current-password');

  t.clicar('btn-entrar');
  assert.equal(t.status('status-login'), 'Informe login e senha.');
  assert.equal(t.document.activeElement.id, 'campo-login');

  await t.entrar('ana', 'senha-errada');
  assert.equal(t.status('status-login'), 'Login ou senha incorretos.');
  assert.equal(t.porId('campo-senha').value, '', 'a senha errada é apagada do campo');
  assert.equal(t.porId('usuario-logado'), null);

  await t.entrar('ana', SENHA);
  assert.equal(t.texto('usuario-logado'), 'Ana Souza (fictícia) · mantenedor(a) do catálogo');
  await t.esperar(() => t.linhaDaVersao('1.1.0'), 'a tabela de versões');
  assert.equal(t.document.activeElement.id, 'titulo-versoes');
  assert.match(t.linhaDaVersao('1.1.0').textContent, /Publicada \(em uso\)/);
  assert.match(t.linhaDaVersao('1.1.0').textContent, /carga inicial/);
  assert.equal(t.porId('campo-numero').value, '1.2.0', 'sugere a próxima versão');
  assert.equal(t.porId('titulo-painel'), null, 'mantenedor não vê o painel do gestor');
});

comServidor(
  '[RNF007] página recarregada com a sessão aberta vai direto para a área do perfil',
  async (s) => {
    const cliente = s.cliente();
    await cliente.entrar('carla');
    const t = await montarGestao(s, { cliente });
    await t.esperar(() => t.porId('titulo-painel'), 'o painel');
    assert.equal(t.porId('titulo-login'), null);
    assert.equal(t.porId('tabela-versoes'), null, 'gestor não vê as versões do catálogo');
  },
);

comServidor(
  '[RF011,UC-05] rascunho: editar GAS-01, ver o problema, corrigir e salvar',
  async (s) => {
    const t = await mantenedorComRascunho(s);
    assert.equal(t.texto('titulo-editor'), 'Versão 1.2.0 — rascunho');
    assert.equal(t.status('status-editor'), 'Rascunho 1.2.0 criado a partir da versão publicada.');
    assert.match(t.texto('problemas'), /não encontrou problemas/);
    assert.ok(
      t.$$('details').every((d) => !d.open),
      'seções e regras começam recolhidas',
    );
    assert.match(
      t.$('#regra-4 summary').textContent,
      /GAS-01 — .* · Gastroenterologia · p\. \d+provisória/,
    );

    await t.abrir('regra-4');
    t.preencher('campo-regras-4-grupos-0-modo', 'TODOS');
    t.preencher('campo-regras-4-status', 'VALIDADA');
    assert.equal(t.porId('regra-4').open, true, 'continua aberta depois do redesenho');
    assert.equal(t.porId('campo-regras-4-validadaEm').value, '2026-11-20');
    assert.match(
      t.texto('problemas'),
      /Problemas a corrigir \(1\)\$\.regras\[4\]\.validadaPor: texto obrigatório quando a regra é VALIDADA/,
    );
    assert.equal(t.porId('btn-publicar').disabled, true);
    assert.equal(t.texto('nota-publicar'), 'Corrija os problemas e salve antes de publicar.');

    t.preencher('campo-regras-4-validadaPor', 'Central de Regulação (teste)');
    assert.match(t.texto('problemas'), /não encontrou problemas/);
    assert.equal(t.texto('nota-publicar'), 'Há alterações não salvas: salve antes de publicar.');

    t.clicar('btn-salvar');
    await t.esperarTexto('status-editor', /Rascunho 1\.2\.0 salvo\./);
    assert.equal(t.porId('btn-publicar').disabled, false);
    assert.match(
      t.texto('nota-publicar'),
      /outra pessoa mantenedora .* Última alteração: Ana Souza \(fictícia\)\./,
    );
    const salvo = (await t.cliente.pedir('GET', `api/versoes/${t.app.editor.versao.id}`)).dados
      .catalogo;
    const gas01 = salvo.regras.find((r) => r.codigo === 'GAS-01');
    assert.deepEqual(
      [gas01.grupos[0].modo, gas01.status, gas01.validadaEm, gas01.validadaPor],
      ['TODOS', 'VALIDADA', '2026-11-20', 'Central de Regulação (teste)'],
    );

    t.clicar('btn-publicar');
    await t.esperarTexto('status-editor', /Dupla conferência/);
    assert.match(t.status('status-editor'), /a última alteração deste rascunho foi sua/);
    assert.equal(t.texto('titulo-editor'), 'Versão 1.2.0 — rascunho', 'continua no editor');
  },
);

comServidor(
  '[RNF006,UC-05] o servidor recusa salvar catálogo com problema e a tela mostra a lista dele',
  async (s) => {
    const t = await mantenedorComRascunho(s);
    await t.abrir('regra-1');
    t.preencher('campo-regras-1-paginaNoProtocolo', '0');
    assert.match(
      t.texto('problemas'),
      /\$\.regras\[1\]\.paginaNoProtocolo: inteiro positivo obrigatório \(RNF006\)/,
    );
    t.clicar('btn-salvar');
    await t.esperarTexto('status-editor', /não foi salvo/);
    assert.equal(t.status('status-editor'), 'O catálogo tem 1 problema(s) e não foi salvo.');
    assert.match(t.texto('problemas'), /paginaNoProtocolo/);
    const noServidor = (await t.cliente.pedir('GET', `api/versoes/${t.app.editor.versao.id}`)).dados
      .catalogo;
    assert.ok(noServidor.regras[1].paginaNoProtocolo > 0, 'o rascunho guardado não mudou');
  },
);

comServidor(
  '[UC-05] dupla conferência: outra pessoa mantenedora publica; a anterior fica arquivada e só para leitura',
  async (s) => {
    const ana = await mantenedorComRascunho(s);
    await ana.abrir('secao-protocolo');
    ana.preencher('campo-transcricao', 'Rascunho revisado na reunião de 20/11 (teste).');
    ana.clicar('btn-salvar');
    await ana.esperarTexto('status-editor', /salvo/);

    const bruno = await montarGestao(s);
    await bruno.entrar('bruno', SENHA);
    await bruno.esperar(() => bruno.linhaDaVersao('1.2.0'), 'o rascunho na lista');
    assert.match(bruno.linhaDaVersao('1.2.0').textContent, /Rascunho.*Ana Souza \(fictícia\)/);
    assert.match(bruno.texto('status-novo-rascunho') ?? '', /^$/);
    assert.equal(bruno.porId('btn-criar-rascunho').disabled, true, 'um rascunho por vez');
    await bruno.abrirVersao('1.2.0');
    assert.match(bruno.texto('nota-publicar'), /Última alteração: Ana Souza \(fictícia\)\./);
    bruno.clicar('btn-publicar');
    await bruno.esperar(() => bruno.status('status-versoes'), 'a volta para as versões');
    assert.match(bruno.status('status-versoes'), /^Versão 1\.2\.0 publicada\./);
    await bruno.esperar(() => bruno.linhaDaVersao('1.2.0'), 'a tabela atualizada');
    assert.match(
      bruno.linhaDaVersao('1.2.0').textContent,
      /Publicada \(em uso\).*Bruno Lima \(fictício\)/,
    );
    assert.match(bruno.linhaDaVersao('1.1.0').textContent, /Arquivada/);
    assert.equal(bruno.porId('campo-numero').value, '1.3.0');

    const catalogo = (await s.cliente().pedir('GET', 'api/catalogo')).dados;
    assert.equal(catalogo.versao, '1.2.0', 'o verificador passa a receber a versão nova');
    assert.equal(catalogo.transcricao, 'Rascunho revisado na reunião de 20/11 (teste).');

    await bruno.abrirVersao('1.1.0');
    assert.equal(bruno.texto('titulo-editor'), 'Versão 1.1.0 — arquivada');
    assert.equal(bruno.$('fieldset.conteudo-editor').disabled, true);
    assert.equal(bruno.porId('btn-salvar'), null);
    assert.equal(bruno.porId('btn-publicar'), null);
    assert.equal(bruno.porId('btn-adicionar-regra'), null);
    assert.equal(bruno.porId('problemas').hidden, true);
    bruno.clicar('btn-voltar-versoes');
    await bruno.esperarTitulo('titulo-versoes');
  },
);

comServidor(
  '[UC-05] regra nova sem salvar: voltar pede confirmação; descartar o rascunho também',
  async (s) => {
    const t = await mantenedorComRascunho(s);
    t.clicar('btn-adicionar-regra');
    assert.equal(t.porId('regra-7').open, true, 'a regra nova abre');
    assert.equal(t.document.activeElement.id, 'campo-regras-7-codigo');
    assert.equal(t.porId('campo-regras-7-codigo').value, 'NOVA-1');
    assert.match(t.texto('problemas'), /\$\.regras\[7\]\.indicacao: texto obrigatório/);
    assert.equal(t.porId('btn-publicar').disabled, true);

    t.clicar('btn-voltar-versoes');
    assert.match(t.status('status-editor'), /Há alterações não salvas/);
    assert.equal(t.texto('titulo-editor'), 'Versão 1.2.0 — rascunho', 'o primeiro clique só avisa');
    t.clicar('btn-voltar-versoes');
    await t.esperar(() => t.linhaDaVersao('1.2.0'), 'a lista de versões');
    const celulas = [...t.linhaDaVersao('1.2.0').children].map((c) => c.textContent);
    assert.deepEqual(
      celulas.slice(0, 4),
      ['1.2.0', 'Rascunho', '7', '15'],
      'a regra não salva não foi gravada',
    );

    await t.abrirVersao('1.2.0');
    t.clicar('btn-descartar');
    assert.equal(t.texto('btn-descartar'), 'Confirmar descarte');
    assert.match(t.status('status-editor'), /não pode ser desfeita/);
    t.clicar('btn-descartar');
    await t.esperar(() => t.status('status-versoes'), 'a volta para as versões');
    assert.equal(t.status('status-versoes'), 'Rascunho 1.2.0 descartado.');
    await t.esperar(() => t.porId('tabela-versoes'));
    assert.equal(t.linhaDaVersao('1.2.0'), undefined);
    assert.equal(t.porId('btn-criar-rascunho').disabled, false);
  },
);

comServidor('[RF011] especialidade nova pela tela, sem mudar código (OBJ02)', async (s) => {
  const t = await mantenedorComRascunho(s);
  await t.abrir('secao-especialidades');
  t.clicar('btn-adicionar-especialidade');
  assert.equal(t.document.activeElement.id, 'campo-especialidades-2');
  t.preencher('campo-especialidades-2', 'Neurologia');
  t.clicar('btn-adicionar-regra');
  t.preencher('campo-regras-7-codigo', 'NEU-01');
  t.preencher('campo-regras-7-indicacao', 'Cefaleia crônica (teste)');
  t.preencher('campo-regras-7-paginaNoProtocolo', '40');
  t.preencher('campo-regras-7-especialidade', 'Neurologia');
  t.preencher('campo-regras-7-cidsAbrangidos', 'g44.2, R51');
  t.preencher('campo-regras-7-grupos-0-exigencias-0-descricao', 'Exame neurológico descrito');
  t.preencher(
    'campo-regras-7-grupos-0-exigencias-0-trechoDoProtocolo',
    'Trecho fictício para teste.',
  );
  assert.equal(t.porId('campo-regras-7-grupos-0-exigencias-0-idExigencia').value, 'NEU-01.1');
  assert.match(t.texto('problemas'), /não encontrou problemas/);
  t.clicar('btn-salvar');
  await t.esperarTexto('status-editor', /salvo/);
  const salvo = (await t.cliente.pedir('GET', `api/versoes/${t.app.editor.versao.id}`)).dados
    .catalogo;
  assert.deepEqual(salvo.especialidades, ['Cardiologia', 'Gastroenterologia', 'Neurologia']);
  assert.deepEqual(salvo.regras.at(-1).cidsAbrangidos, ['G44.2', 'R51']);
});

/** Encaminhamentos simulados: CAR-01 corrigido; GAS-01 pendente; CID genérico. */
async function registrarVerificacoes(s) {
  const anonimo = s.cliente();
  const enviar = async (resumo) => {
    const r = await anonimo.pedir('POST', 'api/verificacoes', resumo);
    assert.equal(r.status, 201, JSON.stringify(r.dados));
  };
  await enviar(resumoDeTeste({ rodada: rodadaDeTeste(1) }));
  await enviar(
    resumoDeTeste({ rodada: rodadaDeTeste(1), situacao: 'SEM_PENDENCIAS', achados: [] }),
  );
  await enviar(
    resumoDeTeste({
      rodada: rodadaDeTeste(2),
      especialidade: 'Gastroenterologia',
      regras: ['GAS-01'],
      achados: [{ tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'GAS-01.1' }],
    }),
  );
  await enviar(
    resumoDeTeste({
      rodada: rodadaDeTeste(3),
      regras: [],
      achados: [{ tipo: 'CID_GENERICO', exigencia: null }],
    }),
  );
}

comServidor(
  '[PB12] painel do gestor: vazio, com dados, filtro por especialidade e período inválido',
  async (s) => {
    const t = await montarGestao(s);
    await t.entrar('carla', SENHA);
    await t.esperar(() => t.porId('painel-vazio'), 'o painel vazio');
    assert.equal(t.texto('usuario-logado'), 'Carla Dias (fictícia) · gestor(a)');
    assert.equal(t.texto('painel-vazio'), 'Nenhuma verificação registrada neste período.');
    assert.equal(t.texto('periodo-painel'), 'Período: 22/10/2026 a 20/11/2026.');
    assert.deepEqual(
      t.$$('#filtro-especialidade option').map((o) => o.textContent),
      ['Todas', 'Cardiologia', 'Gastroenterologia'],
    );

    await registrarVerificacoes(s);
    t.clicar('btn-filtrar');
    await t.esperar(() => t.porId('ind-verificacoes'), 'os indicadores');
    const valor = (id) => t.$(`#${id} dd`).textContent;
    const nota = (id) => t.$(`#${id} dd.nota`)?.textContent;
    assert.deepEqual(
      ['ind-verificacoes', 'ind-encaminhamentos', 'ind-com-pendencia', 'ind-resolvidos'].map(valor),
      ['4', '3', '3', '1'],
    );
    assert.equal(nota('ind-com-pendencia'), '100% dos encaminhamentos');
    assert.equal(nota('ind-resolvidos'), '33,3% dos que tinham pendência');

    const linhas = (id) =>
      t.$$(`#${id} tbody tr`).map((tr) => [...tr.children].map((c) => c.textContent));
    const pendencias = linhas('tabela-pendencias');
    assert.equal(pendencias.length, 2);
    assert.deepEqual(pendencias[0].slice(1), ['CAR-01', 'Cardiologia', '1', '33,3%']);
    assert.match(pendencias[0][0], /ECG/);
    assert.match(pendencias[1][0], /^Ao menos um destes: /, 'grupo "ao menos um" lista as opções');
    assert.deepEqual(pendencias[1].slice(1), ['GAS-01', 'Gastroenterologia', '1', '33,3%']);
    const recomendacoes = linhas('tabela-recomendacoes');
    assert.deepEqual(recomendacoes[0].slice(1), [
      'GER-01',
      'Todas (exigência geral)',
      '1',
      '33,3%',
    ]);
    assert.deepEqual(linhas('tabela-especialidades'), [
      ['Cardiologia', '3', '2', '2'],
      ['Gastroenterologia', '1', '1', '1'],
    ]);
    assert.match(
      t.texto('cobertura'),
      /^1 encaminhamento\(s\) com CID genérico \(RN02\) e 0 com CID sem regra/,
    );

    t.preencher('filtro-especialidade', 'Gastroenterologia');
    t.clicar('btn-filtrar');
    await t.esperarTexto('periodo-painel', /· Gastroenterologia\.$/);
    assert.equal(valor('ind-verificacoes'), '1');
    assert.equal(
      t.porId('filtro-especialidade').value,
      'Gastroenterologia',
      'o filtro fica escolhido',
    );

    const pedidosAntes = t.pedidos.length;
    t.preencher('filtro-de', '2026-11-21');
    t.preencher('filtro-ate', '2026-11-01');
    t.clicar('btn-filtrar');
    assert.equal(
      t.status('status-painel'),
      'A data "De" precisa ser igual ou anterior à data "Até".',
    );
    assert.equal(t.pedidos.length, pedidosAntes, 'nem chega a pedir ao servidor');

    t.preencher('filtro-de', '2025-01-01');
    t.preencher('filtro-ate', '2026-11-20');
    t.clicar('btn-filtrar');
    await t.esperar(() => t.status('status-painel')?.includes('366'), 'o erro do servidor');
    assert.equal(
      t.status('status-painel'),
      'Filtro do painel inválido. (período: no máximo 366 dias)',
    );
  },
);

comServidor(
  '[segurança] sessão expirada no editor: volta ao login e as alterações não salvas voltam para a mesma pessoa',
  async (s) => {
    const t = await mantenedorComRascunho(s);
    await t.abrir('secao-protocolo');
    t.preencher('campo-protocolo-ano', '2026');
    s.avancar(8 * HORA + MINUTO);
    t.clicar('btn-salvar');
    await t.esperarTitulo('titulo-login');
    assert.match(
      t.status('status-login'),
      /^Sua sessão terminou\. Entre de novo com o mesmo login/,
    );
    assert.equal(t.porId('usuario-logado'), null);

    await t.entrar('ana', SENHA);
    await t.esperarTitulo('titulo-editor');
    assert.equal(
      t.status('status-editor'),
      'Alterações não salvas recuperadas. Confira e salve o rascunho.',
    );
    assert.equal(t.porId('campo-protocolo-ano').value, '2026');
    assert.equal(t.texto('nota-publicar'), 'Há alterações não salvas: salve antes de publicar.');
    t.clicar('btn-salvar');
    await t.esperarTexto('status-editor', /salvo/);
    const salvo = (await t.cliente.pedir('GET', `api/versoes/${t.app.editor.versao.id}`)).dados
      .catalogo;
    assert.equal(salvo.protocolo.ano, 2026);
  },
);

comServidor(
  '[segurança] alterações guardadas não passam para outra pessoa que entrar depois',
  async (s) => {
    const t = await mantenedorComRascunho(s);
    await t.abrir('secao-protocolo');
    t.preencher('campo-protocolo-ano', '2030');
    s.avancar(8 * HORA + MINUTO);
    t.clicar('btn-salvar');
    await t.esperarTitulo('titulo-login');
    await t.entrar('bruno', SENHA);
    await t.esperar(() => t.porId('tabela-versoes'), 'a lista de versões de bruno');
    assert.equal(t.porId('titulo-editor'), null);
  },
);

comServidor('[segurança] sessão expirada no painel e saída pelo botão Sair', async (s) => {
  const t = await montarGestao(s);
  await t.entrar('carla', SENHA);
  await t.esperar(() => t.porId('btn-filtrar'), 'o painel');
  s.avancar(8 * HORA + MINUTO);
  t.clicar('btn-filtrar');
  await t.esperarTitulo('titulo-login');
  assert.equal(t.status('status-login'), 'Sua sessão terminou. Entre de novo.');

  await t.entrar('carla', SENHA);
  await t.esperar(() => t.porId('btn-sair'), 'o botão Sair');
  t.clicar('btn-sair');
  await t.esperarTitulo('titulo-login');
  assert.equal(t.status('status-login'), 'Você saiu da área de gestão.');
  assert.equal(
    (await t.cliente.pedir('GET', 'api/painel')).status,
    401,
    'a sessão acabou no servidor',
  );
});

test('[RNF007] servidor fora do ar: a tela de login diz como resolver', async () => {
  const s = await iniciarServidorDeTeste();
  await s.fechar();
  const t = await montarGestao(s);
  assert.equal(t.status('status-login'), SEM_CONEXAO);
});
