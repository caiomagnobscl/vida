/**
 * Diálogo modal com a fundamentação de uma exigência (trecho e página do protocolo).
 * Usa o elemento <dialog> com showModal(): o navegador deixa o resto da página inerte, mantém o
 * foco dentro do diálogo, fecha com Escape e devolve o foco a quem o abriu (M-08).
 * @req RF010 RNF006 RNF007
 */
import { el } from './dom.js';

export class PainelFundamentacao {
  constructor(documento, container) {
    this.documento = documento;
    this.container = container;
    this.origem = null;
    // O botão Fechar e a tecla Escape terminam no mesmo evento "close": a limpeza fica só aqui.
    this.container.addEventListener('close', () => this.#aoFechar());
  }

  exibir(texto) {
    if (!this.container.open) this.origem = this.documento.activeElement;
    const botao = el(this.documento, 'button', { type: 'button', id: 'painel-fechar' }, 'Fechar');
    botao.addEventListener('click', () => this.fechar());
    this.container.replaceChildren(
      el(this.documento, 'h2', { id: 'painel-titulo' }, 'Fundamentação'),
      el(this.documento, 'pre', { class: 'fundamentacao' }, texto),
      botao,
    );
    if (!this.container.open) this.container.showModal();
    botao.focus();
  }

  fechar() {
    this.container.close();
  }

  #aoFechar() {
    if (this.container.open) return; // reaberto antes de o evento "close" chegar
    this.container.replaceChildren();
    this.origem?.focus?.();
    this.origem = null;
  }
}
