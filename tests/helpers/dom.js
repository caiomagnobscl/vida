import { readFileSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { Aplicacao } from '../../src/js/app.js';
import { RAIZ, novoControlador } from './fabrica.js';

const HTML = readFileSync(path.join(RAIZ, 'src', 'index.html'), 'utf8').replace(
  /<script[\s\S]*?<\/script>/g,
  '',
);

/**
 * O jsdom não implementa showModal() nem close() de <dialog>. Aqui entra só o contrato que o
 * código usa: atributo `open`, evento `close` e o registro de que a abertura foi modal. O que o
 * navegador faz de verdade (foco confinado, fundo inerte, Escape, retorno do foco) é verificado
 * no Chromium por tests/e2e/navegador.e2e.js (opcional, npm run e2e) — este simulador não prova isso.
 */
function simularDialogoModal(janela) {
  const proto = janela.HTMLDialogElement.prototype;
  proto.showModal = function showModal() {
    if (this.hasAttribute('open'))
      throw new janela.DOMException('já está aberto', 'InvalidStateError');
    this.setAttribute('open', '');
    this.abertoComoModal = true;
  };
  proto.close = function close() {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.abertoComoModal = false;
    this.dispatchEvent(new janela.Event('close'));
  };
}

/** Relógio de teste que o usuário "sempre espera": cada leitura avança 1 s, além da janela de M-01. */
function relogioDePessoa() {
  let agora = 0;
  return () => (agora += 1000);
}

/** Relógio manual para testar a janela de clique residual: `passar(ms)` avança o tempo. */
export function relogioManual() {
  let agora = 0;
  return { agora: () => agora, passar: (ms) => (agora += ms) };
}

/** O histórico do jsdom navega em tarefas assíncronas; espera as encadeadas (volta → recuo → ...). */
const assentar = () => new Promise((resolve) => setTimeout(resolve, 25));

/**
 * Monta a aplicação num DOM simulado. Sem argumento usa o catálogo piloto e um relógio que nunca
 * cai na janela de clique residual; `bruto` usa outro catálogo; `relogio` controla o tempo.
 * `historicoInicial` (lista de estados, a última é a entrada atual) simula uma página recarregada
 * (F5): o navegador conserva as entradas e o estado delas, mas o JavaScript recomeça do zero.
 * `observador` assina o controlador como em main.js (ex.: o RegistroAnonimo do ADR-10).
 */
export async function montarAplicacao({
  bruto = null,
  relogio = relogioDePessoa(),
  historicoInicial = [],
  observador = null,
} = {}) {
  const dom = new JSDOM(HTML, { url: 'http://localhost/' });
  simularDialogoModal(dom.window);
  historicoInicial.forEach((estado, i) => {
    if (i === 0) dom.window.history.replaceState(estado, '');
    else dom.window.history.pushState(estado, '');
  });
  const { document } = dom.window;
  const controlador = await novoControlador(bruto);
  if (observador) controlador.assinar(observador);
  const { catalogo } = controlador;
  const baixados = [];
  const app = new Aplicacao({
    documento: document,
    raiz: document.getElementById('app'),
    painelContainer: document.getElementById('painel'),
    controlador,
    catalogo,
    baixar: (doc, nome, texto) => baixados.push({ nome, texto }),
    relogio,
  });
  app.iniciar();
  const $ = (seletor) => document.querySelector(seletor);
  const $$ = (seletor) => [...document.querySelectorAll(seletor)];
  const evento = (tipo) => new dom.window.Event(tipo, { bubbles: true });
  const acoes = {
    escolher(especialidade) {
      $$('input[name="especialidade"]')
        .find((r) => r.value === especialidade)
        .click();
    },
    selecionarIndicacao(valor) {
      const lista = $('#campo-indicacao');
      lista.value = valor;
      lista.dispatchEvent(evento('change'));
    },
    /** Digita o CID e sai do campo (o evento change confirma o texto: B-01). */
    digitarCid(codigo) {
      acoes.digitarSemSair(codigo);
      $('#campo-cid').dispatchEvent(evento('change'));
    },
    /** Digita o CID e continua no campo: só o evento input, como a cada tecla. */
    digitarSemSair(codigo) {
      if ($('#campo-indicacao').value !== 'OUTRO') acoes.selecionarIndicacao('OUTRO');
      const campo = $('#campo-cid');
      campo.value = codigo;
      campo.dispatchEvent(evento('input'));
    },
    marcar(...ids) {
      for (const id of ids) {
        const caixa = document.getElementById(`chk-ITEM-${id}`);
        caixa.checked = true;
        caixa.dispatchEvent(evento('change'));
      }
    },
    clicar: (seletor) => $(seletor).click(),
    assentar,
    /** Clique que navega pelo histórico (Voltar, Corrigir, Novo): espera a tela ser redesenhada. */
    async clicarENavegar(seletor) {
      $(seletor).click();
      await assentar();
    },
    /** Botões do navegador: delta -1 = Voltar, +1 = Avançar. */
    async navegador(delta) {
      dom.window.history.go(delta);
      await assentar();
    },
  };
  return { dom, document, app, controlador, baixados, $, $$, ...acoes };
}
