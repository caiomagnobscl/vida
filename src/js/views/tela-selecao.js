/**
 * T1 — especialidade e CID (UC-01). O CID é escolhido numa lista gerada pelo catálogo
 * ("Outro CID" permite digitar, mantendo o bloqueio de CID genérico e o aviso de CID sem regra).
 * @req RF001 RF003 RF008 RNF001 RNF007
 */
import { SituacaoDoCID } from '../models/enums.js';
import { el } from './dom.js';

const OUTRO = 'OUTRO';

const MENSAGENS = {
  [SituacaoDoCID.VALIDO]: ['ok', 'CID reconhecido: as regras da especialidade serão aplicadas.'],
  [SituacaoDoCID.GENERICO]: [
    'aviso',
    'CID genérico não aceito (RN02). Informe um CID específico; o checklist mostrará só as exigências gerais.',
  ],
  [SituacaoDoCID.SEM_REGRA]: [
    'aviso',
    'Sem regra específica no catálogo piloto para este CID: só as exigências gerais serão verificadas.',
  ],
  [SituacaoDoCID.FORMATO_INVALIDO]: [
    'erro',
    'Formato de CID inválido. Use uma letra, dois dígitos e, se houver, ponto e 1 ou 2 dígitos (ex.: R07.1).',
  ],
};
const SEM_EXIGENCIA_ESPECIFICA = [
  'ok',
  'CID reconhecido. O protocolo não lista exigência específica para esta indicação: só as exigências gerais serão verificadas.',
];
const SEM_ESPECIALIDADE = ['erro', 'Selecione primeiro a especialidade.'];
const SEM_INDICACAO = [
  'erro',
  'Escolha a indicação (CID) na lista ou selecione “Outro CID (digitar)”.',
];

export class TelaSelecao {
  constructor({ documento, controlador, catalogo, aoAvancar }) {
    Object.assign(this, { documento, controlador, catalogo, aoAvancar });
    this.especialidade = null;
    this.situacao = null;
  }

  /** Monta a tela a partir do encaminhamento em curso: ao voltar, o usuário vê o que já escolheu. */
  exibir(container) {
    const d = this.documento;
    const encaminhamento = this.controlador.encaminhamento;
    this.especialidade = encaminhamento?.especialidade.nome ?? null;
    this.situacao = null;
    this.#montarCampos();
    const formulario = el(
      d,
      'form',
      { novalidate: true },
      this.#especialidades(),
      el(
        d,
        'div',
        { class: 'campo' },
        el(d, 'label', { for: 'campo-indicacao' }, 'Indicação (CID-10)'),
        this.seletor,
      ),
      this.areaDigitada,
      this.status,
      this.#botaoDeEnvio(),
    );
    formulario.addEventListener('submit', (e) => {
      e.preventDefault();
      this.solicitarChecklist();
    });
    this.titulo = el(d, 'h2', { id: 'titulo-selecao', tabindex: -1 }, 'Novo encaminhamento');
    container.replaceChildren(
      this.titulo,
      el(
        d,
        'p',
        { class: 'ajuda' },
        'O VIDA não pede dados do paciente: informe apenas a especialidade e o CID.',
      ),
      formulario,
    );
    if (encaminhamento) this.#restaurar(encaminhamento);
  }

  /**
   * O clique neste botão não tira o foco do campo de CID. Se tirasse, a mensagem que aparece ao sair
   * do campo empurraria o botão para baixo entre o apertar e o soltar do mouse, e o primeiro clique
   * se perderia. Sem a troca de foco, o envio avalia o texto na hora (solicitarChecklist).
   */
  #botaoDeEnvio() {
    const botao = el(
      this.documento,
      'button',
      { type: 'submit', id: 'btn-checklist' },
      'Ver checklist',
    );
    botao.addEventListener('mousedown', (e) => e.preventDefault());
    return botao;
  }

  #restaurar(encaminhamento) {
    this.#preencherOpcoes();
    const { cid } = encaminhamento;
    if (cid === null) return;
    const naLista = [...this.seletor.options].some((o) => o.value === cid);
    this.seletor.value = naLista ? cid : OUTRO;
    this.#alternarCampoDigitado(!naLista);
    if (!naLista) this.campoCid.value = cid;
    this.situacao = encaminhamento.situacaoDoCID;
    this.#mostrar(this.#mensagemDoCID(this.situacao));
  }

  #especialidades() {
    const d = this.documento;
    const opcoes = this.catalogo.especialidades().map((nome) => {
      const radio = el(d, 'input', {
        type: 'radio',
        name: 'especialidade',
        value: nome,
        checked: nome === this.especialidade,
      });
      radio.addEventListener('change', () => this.selecionarEspecialidade(nome));
      return el(d, 'label', { class: 'opcao' }, radio, ` ${nome}`);
    });
    return el(d, 'fieldset', {}, el(d, 'legend', {}, 'Especialidade'), ...opcoes);
  }

  #montarCampos() {
    const d = this.documento;
    this.seletor = el(
      d,
      'select',
      { id: 'campo-indicacao', disabled: true, 'aria-describedby': 'status-cid' },
      el(d, 'option', { value: '' }, 'Escolha primeiro a especialidade'),
    );
    this.seletor.addEventListener('change', () => this.selecionarIndicacao(this.seletor.value));
    this.campoCid = el(d, 'input', {
      id: 'campo-cid',
      type: 'text',
      autocomplete: 'off',
      maxlength: 6,
      'aria-describedby': 'status-cid',
    });
    // Digitando, o estado acompanha o campo mas nada é dito: "R", "R0" e "R07." são um CID pela
    // metade, não erros. O resultado aparece ao sair do campo (change) ou ao pedir o checklist (B-01).
    this.campoCid.addEventListener('input', () =>
      this.informarCID(this.campoCid.value, { mostrar: false }),
    );
    this.campoCid.addEventListener('change', () => this.informarCID(this.campoCid.value));
    this.areaDigitada = el(
      d,
      'div',
      { class: 'campo', hidden: true },
      el(d, 'label', { for: 'campo-cid' }, 'CID-10 (digite o código)'),
      this.campoCid,
    );
    this.status = el(d, 'p', { id: 'status-cid', role: 'status', 'aria-live': 'polite' });
  }

  selecionarEspecialidade(nome) {
    this.controlador.iniciar(nome);
    this.especialidade = nome;
    this.situacao = null;
    this.#preencherOpcoes();
    this.#alternarCampoDigitado(false);
    this.#mostrar(null);
  }

  selecionarIndicacao(valor) {
    this.situacao = null;
    this.#alternarCampoDigitado(valor === OUTRO);
    this.#mostrar(null);
    if (valor === OUTRO) return this.campoCid.focus();
    return valor === '' ? null : this.informarCID(valor);
  }

  /** `mostrar: false` só atualiza o estado (e apaga a mensagem antiga, que já não vale para o texto). */
  informarCID(codigo, { mostrar = true } = {}) {
    if (!this.especialidade) {
      this.#mostrar(SEM_ESPECIALIDADE);
      return null;
    }
    this.situacao = this.controlador.informarCID(codigo);
    this.#mostrar(mostrar ? this.#mensagemDoCID(this.situacao) : null);
    return this.situacao;
  }

  /** Mensagem da situação do CID; para CID com regra, avisa se a regra é provisória ou não exige nada. */
  #mensagemDoCID(situacao) {
    const [classe, texto] = MENSAGENS[situacao];
    if (situacao !== SituacaoDoCID.VALIDO) return [classe, texto];
    const regras = this.controlador.regrasEspecificas();
    const provisorias = regras.filter((r) => r.ehProvisoria()).map((r) => r.codigo);
    if (provisorias.length > 0) {
      const aviso = `Atenção: interpretação provisória em ${provisorias.join(', ')}, ainda não confirmada com a regulação.`;
      return ['aviso', `${texto} ${aviso}`];
    }
    return regras.every((r) => r.semExigenciaEspecifica())
      ? SEM_EXIGENCIA_ESPECIFICA
      : [classe, texto];
  }

  solicitarChecklist() {
    if (!this.especialidade) return this.#mostrar(SEM_ESPECIALIDADE);
    if (this.seletor.value === '') return this.#mostrar(SEM_INDICACAO);
    if (this.seletor.value === OUTRO) this.informarCID(this.campoCid.value);
    if (this.situacao === SituacaoDoCID.FORMATO_INVALIDO) {
      return this.#mostrar(MENSAGENS[this.situacao]);
    }
    return this.aoAvancar();
  }

  #preencherOpcoes() {
    const d = this.documento;
    const grupos = this.controlador
      .listarOpcoesDeCID()
      .map((grupo) =>
        el(
          d,
          'optgroup',
          { label: `${grupo.codigoDaRegra} — ${grupo.indicacao}` },
          ...grupo.opcoes.map((o) => el(d, 'option', { value: o.codigo }, o.rotulo)),
        ),
      );
    this.seletor.replaceChildren(
      el(d, 'option', { value: '' }, 'Selecione a indicação (CID)…'),
      ...grupos,
      el(d, 'option', { value: OUTRO }, 'Outro CID (digitar)'),
    );
    this.seletor.disabled = false;
  }

  #alternarCampoDigitado(visivel) {
    this.areaDigitada.hidden = !visivel;
    if (!visivel) this.campoCid.value = '';
  }

  #mostrar(mensagem) {
    this.status.className = mensagem ? `status ${mensagem[0]}` : '';
    this.status.textContent = mensagem ? mensagem[1] : '';
  }
}
