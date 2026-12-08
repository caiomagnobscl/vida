/**
 * Testes no navegador de verdade (Chromium via Playwright), contra o servidor do VIDA numa porta
 * local com banco em memória. Cobrem o que o jsdom não faz: layout (reflow a 320–390 px), o
 * <dialog> modal (foco confinado, Escape, retorno do foco), o primeiro clique depois de digitar,
 * o fetch real do resumo anônimo e a área de gestão inteira com dupla conferência.
 *
 * Opcional: rode com `npm run e2e` (pasta tests). Precisa do Playwright e do Chromium:
 *   npm install --no-save playwright && npx playwright install chromium
 * Sem eles, os testes aparecem como "skipped" e nada falha.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { JANELA_DE_CLIQUE_RESIDUAL_MS } from '../../src/js/app.js';
import { SENHA_DE_DEMONSTRACAO as SENHA, iniciarServidorDeTeste } from '../helpers/servidor.js';

async function carregarPlaywright() {
  try {
    const modulo = await import('playwright');
    return modulo.chromium ? modulo : modulo.default;
  } catch {
    // Instalação global (NODE_PATH) só é achada pelo require do CommonJS.
  }
  try {
    return createRequire(import.meta.url)('playwright');
  } catch {
    return null;
  }
}

const playwright = await carregarPlaywright();
let navegador = null;
let motivoParaPular = false;
if (!playwright) {
  motivoParaPular =
    'Playwright não instalado (npm install --no-save playwright && npx playwright install chromium)';
} else {
  try {
    navegador = await playwright.chromium.launch();
  } catch (erro) {
    motivoParaPular = `Chromium não abriu: ${erro.message.split('\n')[0]}`;
  }
}

/** Abre uma página nova num servidor novo; `fechar()` encerra os dois. */
async function abrir(caminho = '/', viewport = { width: 1024, height: 800 }) {
  const servidor = await iniciarServidorDeTeste();
  const contexto = await navegador.newContext({ viewport, locale: 'pt-BR' });
  contexto.setDefaultTimeout(5000);
  const pagina = await contexto.newPage();
  const errosDaPagina = [];
  pagina.on('pageerror', (erro) => errosDaPagina.push(erro.message));
  pagina.on('console', (msg) => {
    if (msg.type() === 'error') errosDaPagina.push(msg.text());
  });
  await pagina.goto(`${servidor.base}${caminho}`);
  return {
    servidor,
    contexto,
    pagina,
    errosDaPagina,
    async fechar() {
      await contexto.close();
      await servidor.fechar();
    },
  };
}

const marcar = (pagina, id) => pagina.check(`[id="chk-ITEM-${id}"]`);

/**
 * Depois de trocar de tela, o verificador ignora cliques por JANELA_DE_CLIQUE_RESIDUAL_MS (M-01:
 * o segundo clique de um duplo clique não pode cair na tela nova). Uma pessoa não clica tão rápido;
 * o robô precisa esperar.
 */
const assentarTela = (pagina) => pagina.waitForTimeout(JANELA_DE_CLIQUE_RESIDUAL_MS + 50);

async function ateOChecklist(pagina, especialidade, cid) {
  await pagina.check(`input[name="especialidade"][value="${especialidade}"]`);
  await pagina.selectOption('#campo-indicacao', 'OUTRO');
  await pagina.fill('#campo-cid', cid);
  // Clique direto, sem sair do campo antes: o primeiro clique depois de digitar não pode se perder.
  await pagina.click('#btn-checklist');
  await pagina.waitForSelector('#titulo-checklist');
  await assentarTela(pagina);
}

/** Clica em Verificar e espera o resumo anônimo chegar ao servidor; devolve o corpo enviado. */
async function verificarEEsperarEnvio(pagina) {
  const [resposta] = await Promise.all([
    pagina.waitForResponse(
      (r) => r.url().endsWith('/api/verificacoes') && r.request().method() === 'POST',
    ),
    pagina.click('#btn-verificar'),
  ]);
  assert.equal(resposta.status(), 201);
  await assentarTela(pagina);
  return JSON.parse(resposta.request().postData());
}

/** Elementos visíveis que passam da borda direita do contêiner (fora das tabelas com rolagem). */
function vazamentos(pagina, seletorDoConteiner) {
  return pagina.evaluate((seletor) => {
    const conteiner = document.querySelector(seletor);
    const limite = conteiner.getBoundingClientRect().right + 0.5;
    const fora = [];
    for (const elemento of conteiner.querySelectorAll('*')) {
      if (elemento.closest('.rolagem') || elemento.tagName === 'OPTION') continue;
      const caixa = elemento.getBoundingClientRect();
      if (caixa.width === 0 || caixa.height === 0) continue;
      if (caixa.right > limite) {
        fora.push(`${elemento.tagName.toLowerCase()}#${elemento.id}.${elemento.className}`);
      }
    }
    return {
      fora,
      rolagemDaPagina: document.documentElement.scrollWidth > window.innerWidth,
    };
  }, seletorDoConteiner);
}

async function semVazamento(pagina, seletor, onde) {
  const { fora, rolagemDaPagina } = await vazamentos(pagina, seletor);
  assert.deepEqual(fora, [], `${onde}: elementos além da borda`);
  assert.equal(rolagemDaPagina, false, `${onde}: rolagem horizontal da página`);
}

async function entrar(pagina, login) {
  await pagina.fill('#campo-login', login);
  await pagina.fill('#campo-senha', SENHA);
  await pagina.click('#btn-entrar');
  await pagina.waitForSelector('#usuario-logado');
}

async function sair(pagina) {
  await pagina.click('#btn-sair');
  await pagina.waitForSelector('#titulo-login');
}

describe('navegador (Chromium)', { skip: motivoParaPular }, () => {
  after(async () => {
    await navegador?.close();
  });

  test('[PB12,RNF004] verificador: fluxo completo, resumo anônimo sem CID e mesma rodada ao corrigir', async () => {
    const { pagina, servidor, errosDaPagina, fechar } = await abrir('/');
    try {
      await pagina.waitForSelector('input[name="especialidade"]');
      assert.match(await pagina.textContent('#info-versao'), /v0\.5\.0 · catálogo v1\.1\.0/);
      await ateOChecklist(pagina, 'Cardiologia', 'R07.1');
      for (const id of ['G1', 'G2', 'G3', 'G4']) await marcar(pagina, id);
      const primeiro = await verificarEEsperarEnvio(pagina);
      assert.equal(await pagina.textContent('.situacao'), 'Com pendências (1)');
      await pagina.click('#btn-corrigir');
      await pagina.waitForSelector('#titulo-checklist');
      await assentarTela(pagina);
      await marcar(pagina, 'CAR-01.1');
      const segundo = await verificarEEsperarEnvio(pagina);
      assert.equal(await pagina.textContent('.situacao'), 'Sem pendências');

      assert.equal(primeiro.rodada, segundo.rodada);
      assert.deepEqual(Object.keys(primeiro), [
        'rodada',
        'versaoCatalogo',
        'especialidade',
        'regras',
        'situacao',
        'achados',
      ]);
      assert.doesNotMatch(JSON.stringify([primeiro, segundo]), /R07/i);
      const linhas = servidor.db
        .prepare('SELECT rodada, ordem, situacao FROM verificacao ORDER BY ordem')
        .all();
      assert.deepEqual(
        linhas.map((l) => [l.ordem, l.situacao]),
        [
          [1, 'COM_PENDENCIAS'],
          [2, 'SEM_PENDENCIAS'],
        ],
      );
      const armazenamento = await pagina.evaluate(() => [
        localStorage.length,
        sessionStorage.length,
        document.cookie,
      ]);
      assert.deepEqual(armazenamento, [0, 0, ''], 'o verificador não guarda nada no navegador');
      assert.deepEqual(errosDaPagina, []);
    } finally {
      await fechar();
    }
  });

  test('[RNF007] fundamentação: diálogo modal, foco confinado, Escape fecha e o foco volta ao botão', async () => {
    const { pagina, fechar } = await abrir('/');
    try {
      await ateOChecklist(pagina, 'Cardiologia', 'R07.1');
      await pagina.click('#btn-verificar');
      await pagina.waitForSelector('.situacao');
      await assentarTela(pagina);
      const botao = pagina.locator('.bloco.pendencias .info').first();
      await botao.click();
      await pagina.waitForSelector('#painel[open]');
      assert.equal(
        await pagina.evaluate(() => document.getElementById('painel').matches(':modal')),
        true,
      );
      assert.equal(await pagina.evaluate(() => document.activeElement.id), 'painel-fechar');
      for (let i = 0; i < 4; i += 1) {
        await pagina.keyboard.press('Tab');
        const dentro = await pagina.evaluate(
          () =>
            document.activeElement === document.body ||
            Boolean(document.activeElement.closest('#painel')),
        );
        assert.ok(dentro, 'o foco não sai do diálogo');
      }
      await pagina.keyboard.press('Escape');
      await pagina.waitForSelector('#painel:not([open])', { state: 'attached' });
      const foco = await pagina.evaluate(() => document.activeElement.getAttribute('aria-label'));
      assert.match(foco, /^Ver fundamentação/);
    } finally {
      await fechar();
    }
  });

  test('[RNF007,B-09] reflow: nada passa da borda nem cria rolagem lateral de 320 a 390 px (verificador)', async () => {
    for (const largura of [320, 360, 390]) {
      const { pagina, fechar } = await abrir('/', { width: largura, height: 740 });
      try {
        await pagina.waitForSelector('input[name="especialidade"]');
        await semVazamento(pagina, 'main', `T1 a ${largura}px`);
        await ateOChecklist(pagina, 'Gastroenterologia', 'C26.9');
        await semVazamento(pagina, 'main', `T2 a ${largura}px`);
        await pagina.click('#btn-verificar');
        await pagina.waitForSelector('.situacao');
        await semVazamento(pagina, 'main', `T3 a ${largura}px`);
      } finally {
        await fechar();
      }
    }
  });

  test('[UC-05,PB12] gestão: editar GAS-01, dupla conferência, publicar e ver o efeito no verificador e no painel', async () => {
    const { pagina, servidor, errosDaPagina, fechar } = await abrir('/gestao.html');
    try {
      await pagina.waitForSelector('#titulo-login');
      await pagina.fill('#campo-login', 'ana');
      await pagina.fill('#campo-senha', 'errada');
      await pagina.click('#btn-entrar');
      await pagina.waitForSelector('#status-login:not([hidden])');
      assert.equal(await pagina.textContent('#status-login'), 'Login ou senha incorretos.');
      const cookies = await pagina.context().cookies();
      assert.deepEqual(cookies, [], 'sem cookie antes do login');

      await entrar(pagina, 'ana');
      const [cookie] = await pagina.context().cookies();
      assert.equal(cookie.httpOnly, true);
      assert.equal(cookie.sameSite, 'Strict');
      assert.equal(
        await pagina.evaluate(() => document.cookie),
        '',
        'o JavaScript da página não vê o token',
      );

      await pagina.click('#btn-criar-rascunho');
      await pagina.waitForSelector('#titulo-editor');
      assert.equal(await pagina.textContent('#titulo-editor'), 'Versão 1.2.0 — rascunho');
      await pagina.click('#regra-4 > summary');
      await pagina.selectOption('#campo-regras-4-grupos-0-modo', 'TODOS');
      await pagina.selectOption('#campo-regras-4-status', 'VALIDADA');
      await pagina.fill('#campo-regras-4-validadaPor', 'Central de Regulação (teste)');
      await pagina.keyboard.press('Tab');
      await pagina.click('#btn-salvar');
      await pagina.waitForFunction(() =>
        /salvo/.test(document.getElementById('status-editor')?.textContent),
      );
      await pagina.click('#btn-publicar');
      await pagina.waitForFunction(() =>
        /Dupla conferência/.test(document.getElementById('status-editor').textContent),
      );
      await sair(pagina);

      await entrar(pagina, 'bruno');
      await pagina.click('button[aria-label="Editar a versão 1.2.0"]');
      await pagina.waitForSelector('#titulo-editor');
      await pagina.click('#btn-publicar');
      await pagina.waitForFunction(() =>
        /publicada/.test(document.getElementById('status-versoes')?.textContent ?? ''),
      );
      await sair(pagina);

      await pagina.goto(`${servidor.base}/`);
      await pagina.waitForFunction(() =>
        /catálogo v1\.2\.0/.test(document.getElementById('info-versao').textContent),
      );
      await ateOChecklist(pagina, 'Gastroenterologia', 'C26.9');
      for (const id of ['G1', 'G2', 'G3', 'G4', 'G5', 'GAS-01.3']) await marcar(pagina, id);
      await verificarEEsperarEnvio(pagina);
      assert.equal(
        await pagina.textContent('.situacao'),
        'Com pendências (3)',
        'CT05 com a regra validada',
      );

      await pagina.goto(`${servidor.base}/gestao.html`);
      await entrar(pagina, 'carla');
      await pagina.waitForSelector('#ind-verificacoes');
      assert.equal(await pagina.textContent('#ind-verificacoes dd'), '1');
      assert.match(await pagina.textContent('#tabela-pendencias'), /GAS-01/);
      // 401 (senha errada) e 409 (dupla conferência) são respostas esperadas neste roteiro.
      const inesperados = errosDaPagina.filter((e) => !/status of (401|409)\b/.test(e));
      assert.deepEqual(inesperados, []);
    } finally {
      await fechar();
    }
  });

  test('[RNF007,B-09] reflow da área de gestão a 320 px: login, versões, editor aberto e painel', async () => {
    const { pagina, servidor, fechar } = await abrir('/gestao.html', { width: 320, height: 740 });
    try {
      await pagina.waitForSelector('#titulo-login');
      await semVazamento(pagina, 'main', 'login');
      await entrar(pagina, 'ana');
      await pagina.waitForSelector('#tabela-versoes');
      await semVazamento(pagina, 'main', 'versões');
      await pagina.click('#btn-criar-rascunho');
      await pagina.waitForSelector('#titulo-editor');
      await pagina.click('#regra-4 > summary');
      await pagina.click('#secao-protocolo > summary');
      await semVazamento(pagina, 'main', 'editor');
      await sair(pagina);
      const anonimo = servidor.cliente();
      await anonimo.pedir('POST', 'api/verificacoes', {
        rodada: '00000000-0000-4000-8000-000000000001',
        versaoCatalogo: '1.1.0',
        especialidade: 'Cardiologia',
        regras: ['CAR-01'],
        situacao: 'COM_PENDENCIAS',
        achados: [{ tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'CAR-01.1' }],
      });
      await entrar(pagina, 'carla');
      await pagina.waitForSelector('#ind-verificacoes');
      await semVazamento(pagina, 'main', 'painel');
    } finally {
      await fechar();
    }
  });
});

before(() => {
  if (motivoParaPular) console.log(`# e2e pulado: ${motivoParaPular}`);
});
