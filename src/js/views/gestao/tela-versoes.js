/**
 * Versões do catálogo (mantenedor): qual está publicada, o rascunho em andamento e o histórico.
 * Daqui se cria o rascunho (cópia da versão publicada) e se abre uma versão no editor.
 * @req RF011 RNF003 RNF006
 */
import { el } from '../dom.js';
import { botao, campo, formatarDataHora, linhaDeStatus, mostrarStatus } from './campos.js';

const ROTULO_DA_SITUACAO = {
  RASCUNHO: 'Rascunho',
  PUBLICADA: 'Publicada (em uso)',
  ARQUIVADA: 'Arquivada',
};

const quemQuando = (data, nome) =>
  data ? `${formatarDataHora(data)} · ${nome ?? 'carga inicial'}` : '—';

export class TelaVersoes {
  constructor({ documento, controlador, aoAbrir }) {
    Object.assign(this, { documento, controlador, aoAbrir });
  }

  async exibir(container, aviso = null) {
    const d = this.documento;
    this.container = container;
    this.titulo = el(
      d,
      'h2',
      { id: 'titulo-versoes', tabindex: -1 },
      'Versões do catálogo de regras',
    );
    this.status = linhaDeStatus(d, 'status-versoes');
    container.replaceChildren(this.titulo, this.status);
    this.titulo.focus();
    let dados;
    try {
      dados = await this.controlador.listarVersoes();
    } catch (erro) {
      mostrarStatus(this.status, 'erro', erro.message);
      return;
    }
    container.append(
      el(
        d,
        'p',
        { class: 'ajuda' },
        'O verificador usa a versão publicada. Para mudar uma regra: crie um rascunho, edite e salve; depois outra pessoa mantenedora revisa e publica (dupla conferência).',
      ),
      this.#tabela(dados.versoes),
      this.#novoRascunho(dados),
    );
    if (aviso) mostrarStatus(this.status, 'ok', aviso);
  }

  #tabela(versoes) {
    const d = this.documento;
    const cabecalho = [
      'Versão',
      'Situação',
      'Regras',
      'Exigências',
      'Última alteração',
      'Publicação',
      'Ação',
    ];
    const linhas = versoes.map((v) =>
      el(
        d,
        'tr',
        { class: `versao ${v.situacao.toLowerCase()}` },
        el(d, 'th', { scope: 'row' }, v.numero),
        el(d, 'td', {}, ROTULO_DA_SITUACAO[v.situacao] ?? v.situacao),
        el(d, 'td', {}, String(v.regras)),
        el(d, 'td', {}, String(v.exigencias)),
        el(d, 'td', {}, quemQuando(v.atualizadaEm, v.atualizadaPor)),
        el(d, 'td', {}, v.publicadaEm ? quemQuando(v.publicadaEm, v.publicadaPor) : '—'),
        el(
          d,
          'td',
          {},
          botao(
            d,
            v.situacao === 'RASCUNHO' ? 'Editar' : 'Ver',
            {
              classe: 'secundario',
              'aria-label': `${v.situacao === 'RASCUNHO' ? 'Editar' : 'Ver'} a versão ${v.numero}`,
            },
            () => this.aoAbrir(v.id),
          ),
        ),
      ),
    );
    return el(
      d,
      'div',
      { class: 'rolagem' },
      el(
        d,
        'table',
        { class: 'tabela', id: 'tabela-versoes' },
        el(d, 'caption', {}, 'Versões, da mais nova para a mais antiga'),
        el(
          d,
          'thead',
          {},
          el(d, 'tr', {}, ...cabecalho.map((t) => el(d, 'th', { scope: 'col' }, t))),
        ),
        el(d, 'tbody', {}, ...linhas),
      ),
    );
  }

  #novoRascunho({ proximaSugerida, temRascunho }) {
    const d = this.documento;
    const statusNovo = linhaDeStatus(d, 'status-novo-rascunho');
    const criar = el(d, 'button', { type: 'submit', id: 'btn-criar-rascunho' }, 'Criar rascunho');
    const formulario = el(
      d,
      'form',
      { novalidate: true, class: 'novo-rascunho' },
      el(d, 'h3', {}, 'Novo rascunho'),
      temRascunho
        ? el(
            d,
            'p',
            { class: 'nota' },
            'Já existe um rascunho. Abra-o para continuar ou descarte-o antes de criar outro.',
          )
        : el(d, 'p', { class: 'nota' }, 'O rascunho começa como cópia da versão publicada.'),
      campo(d, {
        id: 'campo-numero',
        rotulo: 'Número da nova versão (x.y.z)',
        valor: proximaSugerida,
        inputmode: 'decimal',
        disabled: temRascunho,
      }),
      statusNovo,
      criar,
    );
    criar.disabled = temRascunho;
    formulario.addEventListener('submit', async (e) => {
      e.preventDefault();
      criar.disabled = true;
      try {
        const { versao } = await this.controlador.criarRascunho(
          d.getElementById('campo-numero').value.trim(),
        );
        this.aoAbrir(versao.id, `Rascunho ${versao.numero} criado a partir da versão publicada.`);
      } catch (erro) {
        mostrarStatus(statusNovo, 'erro', erro.message);
        criar.disabled = false;
      }
    });
    return formulario;
  }
}
