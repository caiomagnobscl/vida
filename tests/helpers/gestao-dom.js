/**
 * Área de gestão num DOM simulado (jsdom) falando com o servidor de teste de verdade (HTTP numa
 * porta livre, banco em memória). As ações esperam a tela se atualizar, porque cada clique vira um
 * pedido à API.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { AplicacaoGestao } from '../../src/js/app-gestao.js';
import { ControladorGestao } from '../../src/js/controllers/controlador-gestao.js';
import { RAIZ } from './fabrica.js';

const HTML = readFileSync(path.join(RAIZ, 'src', 'gestao.html'), 'utf8').replace(
  /<script[\s\S]*?<\/script>/g,
  '',
);

/** Espera `condicao()` ficar verdadeira (a API responde em milissegundos; limite de 3 s). */
export async function esperar(condicao, descricao = 'a tela atualizar', limiteMs = 3000) {
  const fim = Date.now() + limiteMs;
  for (;;) {
    const valor = condicao();
    if (valor) return valor;
    if (Date.now() > fim) throw new Error(`Tempo esgotado esperando ${descricao}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/**
 * Monta gestao.html com a AplicacaoGestao de verdade. `servidor` vem de iniciarServidorDeTeste();
 * cada chamada é um navegador separado (cookie próprio), a não ser que receba um `cliente` que já
 * entrou (página recarregada com a sessão aberta).
 */
export async function montarGestao(
  servidor,
  { hoje = () => '2026-11-20', cliente = servidor.cliente() } = {},
) {
  const dom = new JSDOM(HTML, { url: 'http://localhost/gestao.html' });
  const { document } = dom.window;
  const pedidos = [];
  const controlador = new ControladorGestao({
    http: (metodo, caminho, corpo) => {
      pedidos.push(`${metodo} ${caminho}`);
      return cliente.http(metodo, caminho, corpo);
    },
  });
  const app = new AplicacaoGestao({
    documento: document,
    raiz: document.getElementById('gestao'),
    barra: document.getElementById('barra-usuario'),
    controlador,
    hoje,
  });
  await app.iniciar();
  const evento = (tipo) => new dom.window.Event(tipo, { bubbles: true });
  const $ = (seletor) => document.querySelector(seletor);
  const $$ = (seletor) => [...document.querySelectorAll(seletor)];
  const porId = (id) => document.getElementById(id);
  const texto = (id) => porId(id)?.textContent ?? null;

  const t = {
    dom,
    document,
    app,
    cliente,
    pedidos,
    $,
    $$,
    porId,
    texto,
    esperar,
    /** Digita no campo e sai dele (input + change), como a pessoa faz. */
    preencher(id, valor) {
      const campo = porId(id);
      if (!campo) throw new Error(`campo #${id} não existe`);
      campo.value = valor;
      campo.dispatchEvent(evento('input'));
      campo.dispatchEvent(evento('change'));
    },
    marcarCaixa(id, marcada = true) {
      const caixa = porId(id);
      caixa.checked = marcada;
      caixa.dispatchEvent(evento('change'));
    },
    clicar(id) {
      const alvo = porId(id);
      if (!alvo) throw new Error(`#${id} não existe`);
      alvo.click();
    },
    /** Abre um bloco recolhível clicando no resumo, e espera o evento toggle (assíncrono). */
    async abrir(idDoBloco) {
      const bloco = porId(idDoBloco);
      if (!bloco.open) bloco.querySelector('summary').click();
      await new Promise((resolve) => setTimeout(resolve, 5));
    },
    /** Status visível (role=status) com o id dado, quando tiver texto. */
    status(id) {
      const linha = porId(id);
      return linha && !linha.hidden ? linha.textContent : null;
    },
    async entrar(login, senha) {
      t.preencher('campo-login', login);
      t.preencher('campo-senha', senha);
      t.clicar('btn-entrar');
      await esperar(
        () =>
          porId('usuario-logado') || (t.status('status-login') && !porId('btn-entrar').disabled),
        `o login de ${login}`,
      );
    },
    async esperarTitulo(id) {
      return esperar(() => porId(id), `o título #${id}`);
    },
    /** Espera um texto aparecer num elemento. */
    async esperarTexto(id, padrao) {
      return esperar(() => padrao.test(texto(id) ?? ''), `${padrao} em #${id}`);
    },
    /** Linha da tabela de versões para o número dado. */
    linhaDaVersao(numero) {
      return $$('#tabela-versoes tbody tr').find(
        (tr) => tr.querySelector('th').textContent === numero,
      );
    },
    async abrirVersao(numero) {
      t.linhaDaVersao(numero).querySelector('button').click();
      await t.esperarTitulo('titulo-editor');
    },
  };
  return t;
}
