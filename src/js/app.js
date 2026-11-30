/**
 * Composição da interface: navegação T1 → T2 → T3 e painel de fundamentação (T4).
 * A navegação usa o histórico do navegador (M-11): cada tela é uma entrada que guarda só o nome da
 * etapa, sem dado do encaminhamento e sem alterar a URL. O botão Voltar do navegador e os botões
 * da tela seguem o mesmo caminho; F5 recomeça na primeira tela, o que protege a privacidade.
 * @req RF001 RF005 RF009 RNF007
 */
import { Etapa } from './controllers/controlador-verificacao.js';
import { PainelFundamentacao } from './views/painel-fundamentacao.js';
import { TelaChecklist } from './views/tela-checklist.js';
import { TelaRelatorio } from './views/tela-relatorio.js';
import { TelaSelecao } from './views/tela-selecao.js';

/**
 * Depois de trocar de tela, cliques são ignorados por este tempo. Sem isso, o segundo clique de um
 * duplo clique cai sobre a tela nova e aciona o controle que estiver sob o cursor — um item do
 * checklist marcado sem intenção muda o relatório (M-01).
 */
export const JANELA_DE_CLIQUE_RESIDUAL_MS = 300;

const ORDEM = [Etapa.SELECAO, Etapa.CHECKLIST, Etapa.RELATORIO];
/** Posição da etapa no fluxo; entrada desconhecida conta como a primeira tela. */
const posicao = (etapa) => Math.max(ORDEM.indexOf(etapa), 0);

export class Aplicacao {
  constructor({
    documento,
    raiz,
    painelContainer,
    controlador,
    catalogo,
    baixar,
    relogio = () => performance.now(),
    janela = documento.defaultView,
  }) {
    this.raiz = raiz;
    this.controlador = controlador;
    this.relogio = relogio;
    this.janela = janela;
    this.etapa = null;
    this.telaTrocadaEm = null;
    raiz.addEventListener('click', (evento) => this.#descartarCliqueResidual(evento), true);
    janela.addEventListener('popstate', (evento) => this.#aoNavegar(evento.state));
    const painel = new PainelFundamentacao(documento, painelContainer);
    this.painel = painel;
    this.selecao = new TelaSelecao({
      documento,
      controlador,
      catalogo,
      aoAvancar: () => this.#avancarPara(Etapa.CHECKLIST),
    });
    this.checklist = new TelaChecklist({
      documento,
      controlador,
      painel,
      aoVerificar: () => this.#avancarPara(Etapa.RELATORIO),
      aoVoltar: () => this.voltar(),
    });
    this.relatorio = new TelaRelatorio({
      documento,
      controlador,
      painel,
      baixar,
      aoCorrigir: () => this.voltar(),
      aoReiniciar: () => this.reiniciar(),
    });
  }

  iniciar() {
    // F5 reabre a primeira tela, mesmo que a entrada do histórico seja de outra etapa.
    this.janela.history.replaceState({ etapa: Etapa.SELECAO }, '');
    this.#exibir(Etapa.SELECAO);
  }

  /** Volta uma tela, como o botão Voltar do navegador (o evento popstate redesenha). */
  voltar() {
    this.#registrarTrocaDeTela();
    this.janela.history.back();
  }

  /** Novo encaminhamento: zera o estado e volta à primeira tela, recolhendo as entradas do fluxo. */
  reiniciar() {
    this.controlador.reiniciar();
    this.#registrarTrocaDeTela();
    const passos = posicao(this.etapa);
    if (passos > 0) this.janela.history.go(-passos);
    else this.#exibir(Etapa.SELECAO);
  }

  #avancarPara(etapa) {
    this.janela.history.pushState({ etapa }, '');
    this.#exibir(etapa);
    this.#registrarTrocaDeTela();
  }

  /** Voltar/Avançar do navegador, F5 com entradas antigas, ou volta/reinício feitos pela tela. */
  #aoNavegar(estado) {
    const pedida = posicao(estado?.etapa);
    const possivel = posicao(this.controlador.etapaMaxima());
    if (pedida > possivel) {
      // Entrada de uma tela cujo estado deixou de existir: recua até a tela que existe.
      this.janela.history.go(possivel - pedida);
      return;
    }
    this.#exibir(ORDEM[pedida]);
    this.#registrarTrocaDeTela();
  }

  #exibir(etapa) {
    this.painel.fechar();
    this.etapa = etapa;
    this.#montar(etapa).titulo.focus();
  }

  #montar(etapa) {
    const { controlador, raiz } = this;
    if (etapa === Etapa.RELATORIO) {
      this.relatorio.exibir(controlador.relatorio, raiz);
      return this.relatorio;
    }
    if (etapa === Etapa.CHECKLIST) {
      this.checklist.exibir(raiz, controlador.obterChecklist());
      return this.checklist;
    }
    this.selecao.exibir(raiz);
    return this.selecao;
  }

  #registrarTrocaDeTela() {
    this.telaTrocadaEm = this.relogio();
  }

  /** Falha aberta: se o relógio recuar, o tempo decorrido fica negativo e o clique passa. */
  #descartarCliqueResidual(evento) {
    if (this.telaTrocadaEm === null) return;
    const decorrido = this.relogio() - this.telaTrocadaEm;
    if (decorrido < 0 || decorrido >= JANELA_DE_CLIQUE_RESIDUAL_MS) return;
    evento.preventDefault();
    evento.stopPropagation();
  }
}
