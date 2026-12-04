/**
 * Painel de completude do gestor (PB12, STK04): o que mais falta nos encaminhamentos verificados,
 * por especialidade, e quantos começaram com pendência e terminaram sem. Só dados anônimos.
 * @req PB12 RNF004 RNF007
 */
import { el } from '../dom.js';
import { campo, formatarDia, linhaDeStatus, mostrarStatus, selecao } from './campos.js';

const formatarPercentual = (valor) => `${String(valor).replace('.', ',')}%`;

function descricaoDoItem(linha) {
  if (!linha.descricao) return linha.exigencia;
  if (linha.modo === 'AO_MENOS_UM' && linha.itensDoGrupo?.length > 1) {
    return `Ao menos um destes: ${linha.itensDoGrupo.join('; ')}`;
  }
  return linha.descricao;
}

export class TelaPainel {
  constructor({ documento, controlador }) {
    Object.assign(this, { documento, controlador });
  }

  async exibir(container) {
    const d = this.documento;
    this.container = container;
    this.titulo = el(d, 'h2', { id: 'titulo-painel', tabindex: -1 }, 'Painel de completude');
    this.status = linhaDeStatus(d, 'status-painel');
    this.resultado = el(d, 'div', { id: 'resultado-painel', 'aria-live': 'polite' });
    container.replaceChildren(
      this.titulo,
      el(
        d,
        'p',
        { class: 'ajuda' },
        'Dados anônimos: a cada verificação, o VIDA registra só códigos do catálogo (versão, especialidade, regras e itens pendentes) e o dia. Nada do paciente nem de quem verificou. Cada encaminhamento conta uma vez, mesmo que tenha sido verificado de novo depois de corrigido.',
      ),
      this.status,
      this.resultado,
    );
    this.titulo.focus();
    await this.atualizar({});
  }

  async atualizar(filtros) {
    if (filtros.de && filtros.ate && filtros.de > filtros.ate) {
      mostrarStatus(this.status, 'erro', 'A data "De" precisa ser igual ou anterior à data "Até".');
      return;
    }
    let dados;
    try {
      dados = await this.controlador.painel(filtros);
    } catch (erro) {
      const detalhes = erro.erros?.length ? ` (${erro.erros.join('; ')})` : '';
      mostrarStatus(this.status, 'erro', `${erro.message}${detalhes}`);
      return;
    }
    mostrarStatus(this.status, 'ok', '');
    this.dados = dados;
    const d = this.documento;
    this.resultado.replaceChildren(
      this.#filtros(dados),
      ...(dados.totais.verificacoes === 0
        ? [
            el(
              d,
              'p',
              { class: 'status aviso', id: 'painel-vazio' },
              'Nenhuma verificação registrada neste período.',
            ),
          ]
        : [
            this.#indicadores(dados.totais),
            this.#tabelaDeItens(
              'Pendências mais frequentes',
              'tabela-pendencias',
              dados.pendencias,
            ),
            this.#tabelaDeItens(
              'Recomendações não atendidas (se disponível)',
              'tabela-recomendacoes',
              dados.recomendacoes,
            ),
            this.#porEspecialidade(dados.porEspecialidade),
            this.#cobertura(dados.cobertura),
          ]),
    );
  }

  #filtros({ filtro, especialidades }) {
    const d = this.documento;
    const formulario = el(
      d,
      'form',
      { novalidate: true, class: 'filtros', id: 'filtros-painel' },
      campo(d, { id: 'filtro-de', rotulo: 'De', tipo: 'date', valor: filtro.de }),
      campo(d, { id: 'filtro-ate', rotulo: 'Até', tipo: 'date', valor: filtro.ate }),
      selecao(d, {
        id: 'filtro-especialidade',
        rotulo: 'Especialidade',
        valor: filtro.especialidade ?? '',
        opcoes: [['', 'Todas'], ...especialidades.map((n) => [n, n])],
      }),
      el(d, 'button', { type: 'submit', id: 'btn-filtrar' }, 'Atualizar'),
    );
    formulario.addEventListener('submit', (e) => {
      e.preventDefault();
      this.atualizar({
        de: d.getElementById('filtro-de').value,
        ate: d.getElementById('filtro-ate').value,
        especialidade: d.getElementById('filtro-especialidade').value,
      });
    });
    return el(
      d,
      'section',
      { 'aria-label': 'Filtros' },
      formulario,
      el(
        d,
        'p',
        { class: 'nota', id: 'periodo-painel' },
        `Período: ${formatarDia(filtro.de)} a ${formatarDia(filtro.ate)}${filtro.especialidade ? ` · ${filtro.especialidade}` : ''}.`,
      ),
    );
  }

  #indicadores(t) {
    const d = this.documento;
    const cartao = (id, rotulo, valor, nota) =>
      el(
        d,
        'div',
        { class: 'indicador', id },
        el(d, 'dt', {}, rotulo),
        el(d, 'dd', {}, valor),
        nota ? el(d, 'dd', { class: 'nota' }, nota) : null,
      );
    return el(
      d,
      'dl',
      { class: 'indicadores' },
      cartao('ind-verificacoes', 'Verificações', String(t.verificacoes)),
      cartao('ind-encaminhamentos', 'Encaminhamentos', String(t.encaminhamentos)),
      cartao(
        'ind-com-pendencia',
        'Com pendência na 1ª verificação',
        String(t.comPendenciaNaPrimeira),
        `${formatarPercentual(t.percentualComPendencia)} dos encaminhamentos`,
      ),
      cartao(
        'ind-resolvidos',
        'Corrigidos antes do envio',
        String(t.resolvidosAntesDoEnvio),
        `${formatarPercentual(t.percentualResolvidos)} dos que tinham pendência`,
      ),
    );
  }

  #tabelaDeItens(titulo, id, linhas) {
    const d = this.documento;
    if (linhas.length === 0) {
      return el(
        d,
        'section',
        { 'aria-label': titulo },
        el(d, 'h3', {}, titulo),
        el(d, 'p', { class: 'nota' }, 'Nenhuma no período.'),
      );
    }
    return el(
      d,
      'section',
      { 'aria-label': titulo },
      el(d, 'h3', {}, titulo),
      el(
        d,
        'div',
        { class: 'rolagem' },
        el(
          d,
          'table',
          { class: 'tabela', id },
          el(
            d,
            'thead',
            {},
            el(
              d,
              'tr',
              {},
              ...['Item', 'Regra', 'Especialidade', 'Encaminhamentos', '% do total'].map((t) =>
                el(d, 'th', { scope: 'col' }, t),
              ),
            ),
          ),
          el(
            d,
            'tbody',
            {},
            ...linhas.map((l) =>
              el(
                d,
                'tr',
                {},
                el(d, 'th', { scope: 'row' }, descricaoDoItem(l)),
                el(d, 'td', { class: 'codigo' }, l.regra ?? '—'),
                el(d, 'td', {}, l.especialidade ?? 'Todas (exigência geral)'),
                el(d, 'td', {}, String(l.encaminhamentos)),
                el(d, 'td', {}, formatarPercentual(l.percentual)),
              ),
            ),
          ),
        ),
      ),
    );
  }

  #porEspecialidade(linhas) {
    const d = this.documento;
    return el(
      d,
      'section',
      { 'aria-label': 'Por especialidade' },
      el(d, 'h3', {}, 'Por especialidade'),
      el(
        d,
        'div',
        { class: 'rolagem' },
        el(
          d,
          'table',
          { class: 'tabela', id: 'tabela-especialidades' },
          el(
            d,
            'thead',
            {},
            el(
              d,
              'tr',
              {},
              ...[
                'Especialidade',
                'Verificações',
                'Encaminhamentos',
                'Verificações com pendência',
              ].map((t) => el(d, 'th', { scope: 'col' }, t)),
            ),
          ),
          el(
            d,
            'tbody',
            {},
            ...linhas.map((l) =>
              el(
                d,
                'tr',
                {},
                el(d, 'th', { scope: 'row' }, l.especialidade),
                el(d, 'td', {}, String(l.verificacoes)),
                el(d, 'td', {}, String(l.encaminhamentos)),
                el(d, 'td', {}, String(l.verificacoesComPendencias)),
              ),
            ),
          ),
        ),
      ),
    );
  }

  #cobertura({ cidGenerico, cidSemRegra }) {
    const d = this.documento;
    return el(
      d,
      'section',
      { 'aria-label': 'Cobertura do catálogo' },
      el(d, 'h3', {}, 'Cobertura do catálogo'),
      el(
        d,
        'p',
        { id: 'cobertura' },
        `${cidGenerico} encaminhamento(s) com CID genérico (RN02) e ${cidSemRegra} com CID sem regra específica no catálogo (só as exigências gerais foram verificadas).`,
      ),
    );
  }
}
