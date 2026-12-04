/**
 * T3 — relatório de completude: pendências, recomendações, avisos e itens atendidos (UC-02, UC-04).
 * @req RF005 RF007 RF010 RN07 RNF007
 */
import { SituacaoDoRelatorio } from '../models/enums.js';
import { AVISO_DE_ALCANCE } from '../models/servico-exportacao.js';
import { baixarTexto, el } from './dom.js';

export class TelaRelatorio {
  constructor({ documento, controlador, painel, aoCorrigir, aoReiniciar, baixar = baixarTexto }) {
    Object.assign(this, { documento, controlador, painel, aoCorrigir, aoReiniciar, baixar });
  }

  exibir(rel, container = this.container) {
    this.container = container;
    const d = this.documento;
    const rotulo = rel.rotuloDaSituacao();
    const comPendencias = rel.situacao === SituacaoDoRelatorio.COM_PENDENCIAS;
    const pendencias = rel.pendencias();
    const exportar = el(
      d,
      'button',
      { type: 'button', id: 'btn-exportar' },
      'Exportar relatório (.txt)',
    );
    exportar.addEventListener('click', () => this.solicitarExportacao());
    const corrigir = el(
      d,
      'button',
      { type: 'button', class: 'secundario', id: 'btn-corrigir' },
      'Corrigir agora',
    );
    corrigir.addEventListener('click', () => this.aoCorrigir());
    const novo = el(
      d,
      'button',
      { type: 'button', class: 'secundario', id: 'btn-novo' },
      'Novo encaminhamento',
    );
    novo.addEventListener('click', () => this.aoReiniciar());
    this.titulo = el(d, 'h2', { id: 'titulo-relatorio', tabindex: -1 }, 'Relatório de completude');
    const blocos = [
      this.titulo,
      el(
        d,
        'p',
        {
          class: `situacao ${comPendencias ? 'com-pendencias' : 'sem-pendencias'}`,
          role: 'status',
        },
        rotulo,
      ),
      this.#lista('Pendências', 'pendencias', pendencias),
      this.#lista('Recomendações', 'recomendacoes', rel.recomendacoes()),
      this.#lista('Avisos', 'avisos', rel.avisos()),
      this.#atendidos(rel),
      el(d, 'p', { class: 'alcance' }, AVISO_DE_ALCANCE),
      ...(rel.contexto.limites ?? []).map((limite) => el(d, 'p', { class: 'alcance' }, limite)),
      el(d, 'div', { class: 'acoes' }, corrigir, novo, exportar),
    ];
    // Seção vazia (#lista devolve null) fica de fora: replaceChildren escreveria "null" na tela.
    container.replaceChildren(...blocos.filter((bloco) => bloco !== null));
  }

  solicitarExportacao() {
    const texto = this.controlador.exportar();
    this.baixar(this.documento, 'relatorio-vida.txt', texto);
    return texto;
  }

  abrirFundamentacao(idExigencia) {
    this.painel.exibir(this.controlador.obterFundamentacao(idExigencia));
  }

  #lista(titulo, classe, achados) {
    if (achados.length === 0) return null;
    const d = this.documento;
    const itens = achados.map((a) => {
      const info = a.idExigencia
        ? el(
            d,
            'button',
            { type: 'button', class: 'info', 'aria-label': `Ver fundamentação: ${a.mensagem}` },
            'i',
          )
        : null;
      info?.addEventListener('click', () => this.abrirFundamentacao(a.idExigencia));
      return el(d, 'li', {}, a.mensagem, info);
    });
    return el(
      d,
      'section',
      { class: `bloco ${classe}`, 'aria-label': titulo },
      el(d, 'h3', {}, titulo),
      el(d, 'ul', {}, ...itens),
    );
  }

  #atendidos(rel) {
    const d = this.documento;
    const atendidos = rel.itensAtendidos();
    return el(
      d,
      'section',
      { class: 'bloco atendidos', 'aria-label': 'Itens atendidos' },
      el(d, 'h3', {}, `Itens atendidos (${atendidos.length} de ${rel.itens.length})`),
      el(d, 'ul', {}, ...atendidos.map((i) => el(d, 'li', {}, i.exigencia.descricao))),
    );
  }
}
