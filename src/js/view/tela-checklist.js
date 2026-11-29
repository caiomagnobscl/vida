/**
 * T2 — checklist de exigências (gerais + da especialidade), com declaração item a item (UC-01, UC-02).
 * O VIDA não lê documentos: considera a declaração do profissional. A nota "basta um" e o selo de
 * caráter são decididos por grupo, e a regra mostra sua observação e se a interpretação é provisória.
 * @req RF002 RF004 RF009 RF010 RNF007
 */
import { Abrangencia, CaraterDaExigencia, ModoDeSatisfacao } from '../models/enums.js';
import { el } from './dom.js';

const ROTULO = {
  [CaraterDaExigencia.OBRIGATORIA]: ['obrigatoria', 'obrigatória'],
  [CaraterDaExigencia.SE_DISPONIVEL]: ['se-disponivel', 'se disponível'],
};
/** Alternativa de um grupo "ao menos um": obrigatória no conjunto, não individualmente (M-04). */
const ROTULO_AO_MENOS_UM = ['obrigatoria', 'um dos itens'];

export class TelaChecklist {
  constructor({ documento, controlador, painel, aoVerificar, aoVoltar }) {
    Object.assign(this, { documento, controlador, painel, aoVerificar, aoVoltar });
  }

  exibir(container, itens) {
    const d = this.documento;
    const secoes = this.controlador.regrasAplicaveis().map((regra) =>
      this.#secao(
        regra,
        itens.filter((i) => i.exigencia.regra === regra),
      ),
    );
    const verificar = el(
      d,
      'button',
      { type: 'button', id: 'btn-verificar' },
      'Verificar completude',
    );
    verificar.addEventListener('click', () => this.solicitarVerificacao());
    const voltar = el(
      d,
      'button',
      { type: 'button', class: 'secundario', id: 'btn-voltar' },
      'Voltar',
    );
    voltar.addEventListener('click', () => this.aoVoltar());
    const { especialidade, cid } = this.controlador.encaminhamento;
    this.titulo = el(
      d,
      'h2',
      { id: 'titulo-checklist', tabindex: -1 },
      `Checklist — ${especialidade.nome} · ${cid}`,
    );
    container.replaceChildren(
      this.titulo,
      el(
        d,
        'p',
        { class: 'ajuda' },
        'Marque o que você já atendeu. O VIDA não lê documentos: considera a sua declaração.',
      ),
      ...secoes,
      el(d, 'div', { class: 'acoes' }, voltar, verificar),
    );
  }

  marcarItem(idItem, atendido) {
    this.controlador.registrarAtendimento(idItem, atendido);
  }

  solicitarVerificacao() {
    this.controlador.verificar();
    return this.aoVerificar();
  }

  abrirFundamentacao(idExigencia) {
    this.painel.exibir(this.controlador.obterFundamentacao(idExigencia));
  }

  #titulo(regra) {
    if (regra.abrangencia === Abrangencia.GERAL) return 'Exigências gerais (RN01)';
    if (regra.semExigenciaEspecifica()) {
      return `Indicação — ${regra.codigo} ${regra.indicacao} (sem exigência específica)`;
    }
    return `Exigência da especialidade — ${regra.codigo} ${regra.indicacao}`;
  }

  #secao(regra, itens) {
    const d = this.documento;
    const titulo = this.#titulo(regra);
    const selo = regra.ehProvisoria()
      ? [' ', el(d, 'span', { class: 'selo provisoria' }, 'interpretação provisória')]
      : null;
    return el(
      d,
      'section',
      { class: 'grupo', 'aria-label': titulo },
      el(d, 'h3', {}, titulo, selo),
      regra.observacao ? el(d, 'p', { class: 'aviso-regra' }, regra.observacao) : null,
      ...regra.grupos.map((grupo) =>
        this.#grupo(
          grupo,
          itens.filter((i) => i.exigencia.grupo === grupo),
        ),
      ),
    );
  }

  /** Um grupo de exigências: a nota "basta um" vale só para ele, não para a regra inteira. */
  #grupo(grupo, itens) {
    if (itens.length === 0) return null;
    const d = this.documento;
    const aoMenosUm = grupo.modo === ModoDeSatisfacao.AO_MENOS_UM;
    return [
      aoMenosUm ? el(d, 'p', { class: 'nota' }, 'Basta indicar um dos itens abaixo.') : null,
      el(d, 'ul', { class: 'itens' }, ...itens.map((item) => this.#linha(item, aoMenosUm))),
    ];
  }

  #linha(item, aoMenosUm) {
    const d = this.documento;
    const { exigencia } = item;
    const alternativa = aoMenosUm && exigencia.carater === CaraterDaExigencia.OBRIGATORIA;
    const [classe, rotulo] = alternativa ? ROTULO_AO_MENOS_UM : ROTULO[exigencia.carater];
    const caixa = el(d, 'input', {
      type: 'checkbox',
      id: `chk-${item.idItem}`,
      checked: item.atendido,
    });
    caixa.addEventListener('change', () => this.marcarItem(item.idItem, caixa.checked));
    const info = el(
      d,
      'button',
      { type: 'button', class: 'info', 'aria-label': `Ver fundamentação: ${exigencia.descricao}` },
      'i',
    );
    info.addEventListener('click', () => this.abrirFundamentacao(exigencia.idExigencia));
    return el(
      d,
      'li',
      { class: 'item' },
      el(d, 'label', { for: caixa.id }, caixa, ` ${exigencia.descricao}`),
      el(d, 'span', { class: `selo ${classe}` }, rotulo),
      info,
    );
  }
}
