/**
 * Editor do catálogo (UC-05 pela interface — ADR-10). Mostra a versão inteira num formulário; cada
 * campo sabe o caminho do seu valor no JSON (data-caminho). Seções e regras ficam recolhidas
 * (<details>) e se abrem quando a pessoa clica, quando ela mexe nelas ou quando têm problema.
 * O rascunho pode ser salvo e publicado; versões publicadas ou arquivadas são só para leitura.
 * Os problemas do esquema aparecem a cada alteração, com o texto que o servidor usa para recusar.
 * @req RF011 RNF003 RNF006 RNF007
 */
import { el } from '../dom.js';
import {
  Abrangencia,
  CaraterDaExigencia,
  ModoDeSatisfacao,
  StatusDaRegra,
  TipoDeExigencia,
} from '../../models/enums.js';
import {
  CONVERSOES,
  adicionarEspecialidade,
  adicionarExigencia,
  adicionarGrupo,
  adicionarRegra,
  contarConteudo,
  copiarCatalogo,
  definirAbrangencia,
  definirCaminho,
  definirCaraterDoGrupo,
  definirStatus,
  partesDoCaminho,
  removerDaLista,
  renomearEspecialidade,
  renomearRegra,
  textoDaLista,
} from '../../models/edicao-catalogo.js';
import {
  areaDeTexto,
  botao,
  caixa,
  campo,
  idDoCaminho,
  linhaDeStatus,
  mostrarStatus,
  selecao,
} from './campos.js';

const ROTULO_DA_SITUACAO = {
  RASCUNHO: 'rascunho',
  PUBLICADA: 'publicada (em uso pelo verificador)',
  ARQUIVADA: 'arquivada',
};
const OPCOES_DE_ABRANGENCIA = [
  [Abrangencia.GERAL, 'Geral (toda solicitação)'],
  [Abrangencia.ESPECIALIDADE, 'Da especialidade (por CID)'],
];
const OPCOES_DE_STATUS = [
  ['', 'Transcrição direta'],
  [StatusDaRegra.PROVISORIA, 'Provisória (a confirmar)'],
  [StatusDaRegra.VALIDADA, 'Validada com a regulação'],
];
const OPCOES_DE_MODO = [
  [ModoDeSatisfacao.TODOS, 'Todos os itens'],
  [ModoDeSatisfacao.AO_MENOS_UM, 'Ao menos um dos itens'],
];
const OPCOES_DE_TIPO = [
  [TipoDeExigencia.CAMPO_CLINICO, 'Campo clínico'],
  [TipoDeExigencia.EXAME, 'Exame'],
  [TipoDeExigencia.DOCUMENTO, 'Documento'],
];
const OPCOES_DE_CARATER = [
  [CaraterDaExigencia.OBRIGATORIA, 'Obrigatória (gera pendência)'],
  [CaraterDaExigencia.SE_DISPONIVEL, 'Se disponível (gera recomendação)'],
];
const ROTULO_CURTO_DO_STATUS = {
  [StatusDaRegra.PROVISORIA]: 'provisória',
  [StatusDaRegra.VALIDADA]: 'validada',
};
const PROBLEMAS_EXIBIDOS = 30;

/** Seção recolhível em que um problema de esquema aparece, pelo caminho do erro ("$.regras[4]..."). */
export function secaoDoProblema(texto) {
  const regra = /^\$\.regras\[(\d+)\]/.exec(texto);
  if (regra) return `regra-${regra[1]}`;
  if (/^\$\.(versao|transcricao|protocolo)\b/.test(texto)) return 'secao-protocolo';
  if (/^\$\.especialidades\b/.test(texto)) return 'secao-especialidades';
  if (/^\$\.(cidsGenericos|fundamentoCidGenerico)\b/.test(texto)) return 'secao-generico';
  return null;
}

/** Marca o campo como largo (ocupa a linha inteira na grade do formulário). */
const largo = (bloco) => {
  bloco.classList.add('largo');
  return bloco;
};

export class EditorCatalogo {
  /** `hoje()` devolve "AAAA-MM-DD" (data sugerida ao marcar uma regra como validada). */
  constructor({ documento, controlador, aoVoltar, hoje }) {
    Object.assign(this, { documento, controlador, aoVoltar, hoje });
  }

  /**
   * `dados` = { versao, catalogo } da API. `naoSalvo` é um catálogo editado que ainda não foi
   * salvo (guardado na memória da página quando a sessão terminou no meio da edição).
   */
  exibir(container, dados, { aviso = null, naoSalvo = null } = {}) {
    this.container = container;
    this.#carregar(dados);
    this.mensagem = aviso ? ['ok', aviso] : null;
    if (naoSalvo && this.editavel) {
      this.catalogo = copiarCatalogo(naoSalvo);
      this.alterado = true;
      this.mensagem = ['aviso', aviso];
    } else if (naoSalvo) {
      this.mensagem = [
        'aviso',
        'Não foi possível recuperar as alterações não salvas: esta versão deixou de ser rascunho.',
      ];
    }
    this.abertos = new Set();
    this.#desenhar('titulo-editor');
  }

  /** Rascunho com alterações não salvas que está na tela agora, ou null. */
  alteracoesNaoSalvas() {
    const naTela = this.container?.contains(this.titulo) ?? false;
    if (!naTela || !this.editavel || !this.alterado) return null;
    return { versaoId: this.versao.id, catalogo: copiarCatalogo(this.catalogo) };
  }

  #carregar({ versao, catalogo }) {
    this.versao = versao;
    this.catalogo = copiarCatalogo(catalogo);
    this.editavel = versao.situacao === 'RASCUNHO';
    this.alterado = false;
    this.confirmando = null;
  }

  #desenhar(focar = null) {
    const d = this.documento;
    this.titulo = el(
      d,
      'h2',
      { id: 'titulo-editor', tabindex: -1 },
      `Versão ${this.versao.numero} — ${ROTULO_DA_SITUACAO[this.versao.situacao]}`,
    );
    this.status = linhaDeStatus(d, 'status-editor');
    this.problemas = el(d, 'section', {
      id: 'problemas',
      class: 'problemas',
      'aria-live': 'polite',
      'aria-label': 'Problemas do catálogo',
    });
    const conteudo = this.#conteudo();
    const formulario = el(d, 'form', { novalidate: true, class: 'editor', id: 'editor' }, conteudo);
    formulario.addEventListener('submit', (e) => e.preventDefault());
    formulario.addEventListener('change', (e) => this.#aoMudar(e.target));
    formulario.addEventListener('toggle', (e) => this.#aoAbrirOuFechar(e.target), true);
    this.container.replaceChildren(
      this.titulo,
      el(
        d,
        'p',
        { class: 'ajuda' },
        this.editavel
          ? 'Edite os campos e salve o rascunho. Os problemas do esquema aparecem logo abaixo; o servidor recusa catálogo com problema.'
          : 'Versão somente para leitura: publicada ou arquivada, ela não muda mais. Para alterar regras, crie um rascunho.',
      ),
      this.status,
      this.problemas,
      formulario,
      this.#acoes(),
    );
    if (this.mensagem) mostrarStatus(this.status, ...this.mensagem);
    this.#atualizarProblemas();
    if (focar) d.getElementById(focar)?.focus();
  }

  /** Formulário com as seções e as regras (desabilitado se a versão não é rascunho). */
  #conteudo() {
    const d = this.documento;
    const { regras, exigencias } = contarConteudo(this.catalogo);
    return el(
      d,
      'fieldset',
      { class: 'conteudo-editor', disabled: !this.editavel },
      el(d, 'legend', { class: 'visualmente-oculto' }, 'Conteúdo do catálogo'),
      this.#secaoProtocolo(),
      this.#secaoEspecialidades(),
      this.#secaoGenerico(),
      el(d, 'h3', { id: 'titulo-regras' }, `Regras (${regras}) · ${exigencias} exigências`),
      el(d, 'p', { class: 'nota' }, 'Clique numa regra para ver e editar os campos dela.'),
      ...this.catalogo.regras.map((r, i) => this.#regra(r, i)),
      this.editavel
        ? botao(d, 'Adicionar regra', { classe: 'secundario', id: 'btn-adicionar-regra' }, () =>
            this.#estrutura(
              () => {
                adicionarRegra(this.catalogo);
                this.abertos.add(`regra-${this.catalogo.regras.length - 1}`);
              },
              () => idDoCaminho(`regras.${this.catalogo.regras.length - 1}.codigo`),
            ),
          )
        : null,
    );
  }

  /** Bloco recolhível; fica aberto se a pessoa o abriu antes do redesenho. */
  #recolhivel(id, resumo, classe, ...conteudo) {
    const d = this.documento;
    return el(
      d,
      'details',
      { id, class: classe, open: this.abertos.has(id) },
      el(d, 'summary', {}, ...[resumo].flat()),
      el(d, 'div', { class: 'grade' }, ...conteudo),
    );
  }

  #aoAbrirOuFechar(alvo) {
    if (alvo.tagName !== 'DETAILS' || !alvo.id) return;
    if (alvo.open) this.abertos.add(alvo.id);
    else this.abertos.delete(alvo.id);
  }

  // --- Seções do formulário --------------------------------------------------------------

  #secaoProtocolo() {
    const d = this.documento;
    const c = this.catalogo;
    return this.#recolhivel(
      'secao-protocolo',
      `Protocolo: ${c.protocolo.edicao} (${c.protocolo.ano}) · ${c.protocolo.orgaoEmissor}`,
      'secao',
      campo(d, {
        id: 'campo-versao',
        rotulo: 'Versão do catálogo',
        valor: c.versao,
        readonly: true,
      }),
      campo(d, {
        rotulo: 'Ano',
        tipo: 'number',
        valor: c.protocolo.ano,
        caminho: 'protocolo.ano',
        conversao: 'inteiro',
        min: 1,
      }),
      largo(
        campo(d, {
          rotulo: 'Nome do protocolo',
          valor: c.protocolo.nome,
          caminho: 'protocolo.nome',
          conversao: 'texto',
        }),
      ),
      campo(d, {
        rotulo: 'Edição',
        valor: c.protocolo.edicao,
        caminho: 'protocolo.edicao',
        conversao: 'texto',
      }),
      campo(d, {
        rotulo: 'Órgão emissor',
        valor: c.protocolo.orgaoEmissor,
        caminho: 'protocolo.orgaoEmissor',
        conversao: 'texto',
      }),
      largo(
        areaDeTexto(d, {
          rotulo: 'Nota sobre a transcrição',
          valor: c.transcricao ?? '',
          caminho: 'transcricao',
          conversao: 'texto-opcional',
        }),
      ),
    );
  }

  #secaoEspecialidades() {
    const d = this.documento;
    const nomes = this.catalogo.especialidades;
    const linhas = nomes.map((nome, i) =>
      el(
        d,
        'div',
        { class: 'linha-edicao largo' },
        campo(d, {
          rotulo: `Especialidade ${i + 1}`,
          valor: nome,
          caminho: `especialidades.${i}`,
          conversao: 'texto',
          'data-acao': 'especialidade',
        }),
        this.editavel
          ? botao(
              d,
              'Remover',
              { classe: 'secundario perigo', 'aria-label': `Remover a especialidade ${nome}` },
              () =>
                this.#estrutura(
                  () => removerDaLista(this.catalogo.especialidades, i),
                  'btn-adicionar-especialidade',
                ),
            )
          : null,
      ),
    );
    return this.#recolhivel(
      'secao-especialidades',
      `Especialidades (${nomes.length}): ${nomes.join(', ') || '—'}`,
      'secao',
      ...linhas,
      this.editavel
        ? el(
            d,
            'div',
            { class: 'largo' },
            botao(
              d,
              'Adicionar especialidade',
              { classe: 'secundario', id: 'btn-adicionar-especialidade' },
              () =>
                this.#estrutura(
                  () => adicionarEspecialidade(this.catalogo),
                  () => idDoCaminho(`especialidades.${this.catalogo.especialidades.length - 1}`),
                ),
            ),
          )
        : null,
    );
  }

  #secaoGenerico() {
    const d = this.documento;
    const f = this.catalogo.fundamentoCidGenerico;
    return this.#recolhivel(
      'secao-generico',
      `CID genérico (RN02): ${textoDaLista(this.catalogo.cidsGenericos) || '—'} · p. ${f.paginaNoProtocolo}`,
      'secao',
      largo(
        campo(d, {
          rotulo: 'CIDs genéricos',
          valor: textoDaLista(this.catalogo.cidsGenericos),
          caminho: 'cidsGenericos',
          conversao: 'lista',
          class: 'cid',
          ajuda: 'Separe por vírgula. Ex.: Z00, R50, R68.',
        }),
      ),
      largo(
        areaDeTexto(d, {
          rotulo: 'Trecho do protocolo',
          valor: f.trechoDoProtocolo,
          caminho: 'fundamentoCidGenerico.trechoDoProtocolo',
          conversao: 'texto',
        }),
      ),
      campo(d, {
        rotulo: 'Página do protocolo',
        tipo: 'number',
        valor: f.paginaNoProtocolo,
        caminho: 'fundamentoCidGenerico.paginaNoProtocolo',
        conversao: 'inteiro',
        min: 1,
      }),
      largo(
        caixa(d, {
          rotulo: 'A lista de CIDs genéricos está completa (confirmada pela regulação)',
          marcada: f.listaCompleta === true,
          caminho: 'fundamentoCidGenerico.listaCompleta',
          conversao: 'booleano',
        }),
      ),
    );
  }

  #resumoDaRegra(r) {
    const d = this.documento;
    const alcance =
      r.abrangencia === Abrangencia.GERAL ? 'geral' : r.especialidade || 'sem especialidade';
    const status = ROTULO_CURTO_DO_STATUS[r.status];
    return [
      el(d, 'span', { class: 'codigo-regra' }, r.codigo || '(sem código)'),
      ` — ${r.indicacao || 'nova regra'} · ${alcance} · p. ${r.paginaNoProtocolo ?? '—'}`,
      status
        ? el(
            d,
            'span',
            { class: `selo ${r.status === StatusDaRegra.PROVISORIA ? 'provisoria' : 'validada'}` },
            status,
          )
        : null,
    ];
  }

  #regra(r, i) {
    return this.#recolhivel(
      `regra-${i}`,
      this.#resumoDaRegra(r),
      'regra',
      ...this.#camposBasicos(r, `regras.${i}`),
      ...this.#camposDeEspecialidade(r, `regras.${i}`),
      ...this.#camposDeInterpretacao(r, `regras.${i}`),
      ...r.grupos.map((g, j) => this.#grupo(r, i, g, j)),
      this.editavel ? this.#acoesDaRegra(r, i) : null,
    );
  }

  #camposBasicos(r, base) {
    const d = this.documento;
    return [
      campo(d, {
        rotulo: 'Código da regra',
        valor: r.codigo,
        caminho: `${base}.codigo`,
        conversao: 'texto',
        'data-acao': 'codigo',
      }),
      campo(d, {
        rotulo: 'Página do protocolo',
        tipo: 'number',
        valor: r.paginaNoProtocolo,
        caminho: `${base}.paginaNoProtocolo`,
        conversao: 'inteiro',
        min: 1,
      }),
      largo(
        campo(d, {
          rotulo: 'Indicação',
          valor: r.indicacao,
          caminho: `${base}.indicacao`,
          conversao: 'texto',
        }),
      ),
      selecao(d, {
        rotulo: 'Abrangência',
        valor: r.abrangencia,
        opcoes: OPCOES_DE_ABRANGENCIA,
        caminho: `${base}.abrangencia`,
        'data-acao': 'abrangencia',
      }),
    ];
  }

  /** Especialidade, CIDs e exceções: só para regra de especialidade (esquema M-03). */
  #camposDeEspecialidade(r, base) {
    if (r.abrangencia !== Abrangencia.ESPECIALIDADE) return [];
    const d = this.documento;
    const nomes = this.catalogo.especialidades;
    const opcoes = nomes.map((n) => [n, n]);
    if (!nomes.includes(r.especialidade)) {
      opcoes.unshift([r.especialidade ?? '', `${r.especialidade || '—'} (não está na lista)`]);
    }
    return [
      selecao(d, {
        rotulo: 'Especialidade',
        valor: r.especialidade ?? '',
        opcoes,
        caminho: `${base}.especialidade`,
        conversao: 'texto',
      }),
      largo(
        campo(d, {
          rotulo: 'CIDs abrangidos',
          valor: textoDaLista(r.cidsAbrangidos),
          caminho: `${base}.cidsAbrangidos`,
          conversao: 'lista',
          class: 'cid',
          ajuda: 'Código (R07.1), categoria (I20) ou faixa (Q20-Q26), separados por vírgula.',
        }),
      ),
      largo(
        campo(d, {
          rotulo: 'Exceções',
          valor: textoDaLista(r.excecoes),
          caminho: `${base}.excecoes`,
          conversao: 'lista-opcional',
          class: 'cid',
          ajuda: 'CIDs que não entram, mesmo dentro da faixa (ex.: K27.8). Vazio se não houver.',
        }),
      ),
    ];
  }

  /** Situação da interpretação (A-01): validada pede data e responsável. */
  #camposDeInterpretacao(r, base) {
    const d = this.documento;
    const validada = r.status === StatusDaRegra.VALIDADA;
    return [
      selecao(d, {
        rotulo: 'Situação da interpretação',
        valor: r.status ?? '',
        opcoes: OPCOES_DE_STATUS,
        caminho: `${base}.status`,
        'data-acao': 'status',
      }),
      validada
        ? campo(d, {
            rotulo: 'Validada em',
            tipo: 'date',
            valor: r.validadaEm ?? '',
            caminho: `${base}.validadaEm`,
            conversao: 'texto',
          })
        : null,
      validada
        ? campo(d, {
            rotulo: 'Validada por',
            valor: r.validadaPor ?? '',
            caminho: `${base}.validadaPor`,
            conversao: 'texto',
          })
        : null,
      largo(
        areaDeTexto(d, {
          rotulo: 'Observação',
          valor: r.observacao ?? '',
          caminho: `${base}.observacao`,
          conversao: 'texto-opcional',
          ajuda: 'Obrigatória quando a regra é provisória ou não tem grupo de exigências.',
        }),
      ),
    ];
  }

  #acoesDaRegra(r, i) {
    const d = this.documento;
    return el(
      d,
      'div',
      { class: 'acoes-regra largo' },
      botao(
        d,
        'Adicionar grupo de exigências',
        { classe: 'secundario', id: `btn-adicionar-grupo-${i}` },
        () =>
          this.#estrutura(
            () => adicionarGrupo(this.catalogo, r),
            () => idDoCaminho(`regras.${i}.grupos.${r.grupos.length - 1}.modo`),
          ),
      ),
      botao(
        d,
        'Remover regra',
        {
          classe: 'secundario perigo',
          id: `btn-remover-regra-${i}`,
          'aria-label': `Remover a regra ${r.codigo}`,
        },
        () => this.#estrutura(() => this.#removerRegra(i), 'btn-adicionar-regra'),
      ),
    );
  }

  /** Remove a regra i; as regras seguintes sobem uma posição e continuam abertas se estavam. */
  #removerRegra(i) {
    removerDaLista(this.catalogo.regras, i);
    this.abertos = new Set(
      [...this.abertos]
        .map((id) => {
          const n = /^regra-(\d+)$/.exec(id)?.[1];
          if (n === undefined) return id;
          if (Number(n) === i) return null;
          return Number(n) > i ? `regra-${Number(n) - 1}` : id;
        })
        .filter(Boolean),
    );
  }

  #grupo(r, i, g, j) {
    const d = this.documento;
    const base = `regras.${i}.grupos.${j}`;
    return el(
      d,
      'fieldset',
      { class: 'grupo-edicao largo' },
      el(d, 'legend', {}, `${r.codigo} · grupo ${j + 1}`),
      el(
        d,
        'div',
        { class: 'grade' },
        selecao(d, {
          rotulo: 'Modo',
          valor: g.modo,
          opcoes: OPCOES_DE_MODO,
          caminho: `${base}.modo`,
          conversao: 'texto',
        }),
        selecao(d, {
          id: idDoCaminho(`${base}.carater`),
          rotulo: 'Caráter (todos os itens do grupo — RN06)',
          valor: g.exigencias[0]?.carater ?? CaraterDaExigencia.OBRIGATORIA,
          opcoes: OPCOES_DE_CARATER,
          caminho: base,
          'data-acao': 'carater',
        }),
        ...g.exigencias.map((e, k) => this.#exigencia(i, g, j, e, k)),
        this.editavel
          ? el(
              d,
              'div',
              { class: 'acoes-regra largo' },
              botao(
                d,
                'Adicionar exigência',
                { classe: 'secundario', id: `btn-adicionar-exigencia-${i}-${j}` },
                () =>
                  this.#estrutura(
                    () => adicionarExigencia(this.catalogo, r, g),
                    () => idDoCaminho(`${base}.exigencias.${g.exigencias.length - 1}.descricao`),
                  ),
              ),
              botao(
                d,
                'Remover grupo',
                {
                  classe: 'secundario perigo',
                  id: `btn-remover-grupo-${i}-${j}`,
                  'aria-label': `Remover o grupo ${j + 1} da regra ${r.codigo}`,
                },
                () =>
                  this.#estrutura(() => removerDaLista(r.grupos, j), `btn-adicionar-grupo-${i}`),
              ),
            )
          : null,
      ),
    );
  }

  #exigencia(i, g, j, e, k) {
    const d = this.documento;
    const base = `regras.${i}.grupos.${j}.exigencias.${k}`;
    return el(
      d,
      'div',
      { class: 'exigencia-edicao largo' },
      campo(d, {
        rotulo: 'Identificador',
        valor: e.idExigencia,
        caminho: `${base}.idExigencia`,
        conversao: 'texto',
      }),
      selecao(d, {
        rotulo: 'Tipo',
        valor: e.tipo,
        opcoes: OPCOES_DE_TIPO,
        caminho: `${base}.tipo`,
        conversao: 'texto',
      }),
      largo(
        campo(d, {
          rotulo: 'Descrição',
          valor: e.descricao,
          caminho: `${base}.descricao`,
          conversao: 'texto',
        }),
      ),
      largo(
        areaDeTexto(d, {
          rotulo: 'Trecho do protocolo',
          valor: e.trechoDoProtocolo,
          caminho: `${base}.trechoDoProtocolo`,
          conversao: 'texto',
        }),
      ),
      this.editavel
        ? el(
            d,
            'div',
            { class: 'largo' },
            botao(
              d,
              'Remover exigência',
              {
                classe: 'secundario perigo',
                id: `btn-remover-exigencia-${i}-${j}-${k}`,
                'aria-label': `Remover a exigência ${e.idExigencia}`,
              },
              () =>
                this.#estrutura(
                  () => removerDaLista(g.exigencias, k),
                  `btn-adicionar-exigencia-${i}-${j}`,
                ),
            ),
          )
        : null,
    );
  }

  #acoes() {
    const d = this.documento;
    const voltar = botao(
      d,
      'Voltar às versões',
      { classe: 'secundario', id: 'btn-voltar-versoes' },
      () => this.#voltar(),
    );
    if (!this.editavel) return el(d, 'div', { class: 'acoes' }, voltar);
    this.notaPublicar = el(d, 'p', { class: 'nota', id: 'nota-publicar' });
    this.botaoPublicar = botao(
      d,
      'Publicar',
      { id: 'btn-publicar', 'aria-describedby': 'nota-publicar' },
      () => this.publicar(),
    );
    return el(
      d,
      'div',
      { class: 'acoes acoes-editor' },
      botao(d, 'Salvar rascunho', { id: 'btn-salvar' }, () => this.salvar()),
      this.botaoPublicar,
      botao(
        d,
        this.confirmando === 'descartar' ? 'Confirmar descarte' : 'Descartar rascunho',
        { classe: 'secundario perigo', id: 'btn-descartar' },
        () => this.descartar(),
      ),
      voltar,
      this.notaPublicar,
    );
  }

  // --- Reações -----------------------------------------------------------------------------

  /** Alteração estrutural (incluir/remover): muda o objeto e redesenha, levando o foco a `focar`. */
  #estrutura(mudar, focar) {
    mudar();
    this.alterado = true;
    this.confirmando = null;
    this.mensagem = null;
    this.#desenhar(typeof focar === 'function' ? focar() : focar);
  }

  /**
   * Campos que mudam a estrutura do formulário (redesenham) ou do grupo inteiro. Os demais só
   * gravam o valor convertido no caminho do JSON.
   */
  static REACOES = {
    abrangencia: (editor, { regra, alvo }) => {
      definirAbrangencia(regra, alvo.value, editor.catalogo.especialidades);
      return true;
    },
    status: (editor, { regra, alvo }) => {
      definirStatus(regra, alvo.value, editor.hoje());
      return true;
    },
    especialidade: (editor, { partes, alvo }) => {
      renomearEspecialidade(editor.catalogo, partes[1], alvo.value);
      return true;
    },
    codigo: (editor, { regra, alvo }) => {
      renomearRegra(editor.catalogo, regra, alvo.value);
      return true;
    },
    carater: (editor, { regra, partes, alvo }) => {
      definirCaraterDoGrupo(regra.grupos[partes[3]], alvo.value);
      return false;
    },
  };

  #aoMudar(alvo) {
    const caminho = alvo.dataset?.caminho;
    if (!caminho || !this.editavel) return;
    const partes = partesDoCaminho(caminho);
    const regra = partes[0] === 'regras' ? this.catalogo.regras[partes[1]] : null;
    const reacao = EditorCatalogo.REACOES[alvo.dataset.acao];
    if (reacao) {
      if (reacao(this, { regra, partes, alvo })) {
        this.#estrutura(() => {}, alvo.id);
        return;
      }
    } else {
      const valor = alvo.type === 'checkbox' ? alvo.checked : alvo.value;
      definirCaminho(this.catalogo, caminho, CONVERSOES[alvo.dataset.conversao](valor));
    }
    this.alterado = true;
    this.confirmando = null;
    this.#atualizarProblemas();
  }

  #atualizarProblemas(doServidor = null) {
    const d = this.documento;
    if (!this.editavel) {
      this.problemas.replaceChildren();
      this.problemas.hidden = true;
      return;
    }
    const erros = doServidor ?? this.controlador.validar(this.catalogo);
    this.erros = erros;
    this.problemas.hidden = false;
    if (erros.length === 0) {
      this.problemas.replaceChildren(
        el(d, 'p', { class: 'status ok' }, 'O esquema não encontrou problemas neste catálogo.'),
      );
    } else {
      const extras = erros.length - PROBLEMAS_EXIBIDOS;
      this.problemas.replaceChildren(
        el(d, 'h3', {}, `Problemas a corrigir (${erros.length})`),
        el(
          d,
          'ul',
          { class: 'lista-problemas' },
          ...erros.slice(0, PROBLEMAS_EXIBIDOS).map((texto) => el(d, 'li', {}, texto)),
          extras > 0 ? el(d, 'li', {}, `… e mais ${extras}.`) : null,
        ),
      );
      this.#abrirSecoesCom(erros);
    }
    this.#atualizarPublicar();
  }

  /** Abre as seções e regras que têm problema, para a pessoa achar o campo a corrigir. */
  #abrirSecoesCom(erros) {
    for (const id of new Set(erros.map(secaoDoProblema).filter(Boolean))) {
      this.abertos.add(id);
      const bloco = this.documento.getElementById(id);
      if (bloco) bloco.open = true;
    }
  }

  #atualizarPublicar() {
    if (!this.botaoPublicar) return;
    let nota = `Quem publica precisa ser outra pessoa mantenedora (dupla conferência). Última alteração: ${this.versao.atualizadaPor ?? 'carga inicial'}.`;
    if (this.erros.length > 0) nota = 'Corrija os problemas e salve antes de publicar.';
    else if (this.alterado) nota = 'Há alterações não salvas: salve antes de publicar.';
    this.botaoPublicar.disabled = this.erros.length > 0 || this.alterado;
    this.notaPublicar.textContent = nota;
  }

  async salvar() {
    try {
      const dados = await this.controlador.salvarRascunho(this.versao.id, this.catalogo);
      this.#carregar(dados);
      this.mensagem = ['ok', `Rascunho ${this.versao.numero} salvo.`];
      this.#desenhar('btn-salvar');
    } catch (erro) {
      this.mensagem = ['erro', erro.message];
      mostrarStatus(this.status, 'erro', erro.message);
      if (erro.erros?.length) this.#atualizarProblemas(erro.erros);
    }
  }

  async publicar() {
    try {
      await this.controlador.publicar(this.versao.id);
      this.aoVoltar(
        `Versão ${this.versao.numero} publicada. O verificador passa a usá-la quando a página dele for aberta de novo.`,
      );
    } catch (erro) {
      this.mensagem = ['erro', erro.message];
      mostrarStatus(this.status, 'erro', erro.message);
    }
  }

  /** Descartar pede um segundo clique (sem janela modal do navegador). */
  async descartar() {
    if (this.confirmando !== 'descartar') {
      this.confirmando = 'descartar';
      this.mensagem = [
        'aviso',
        'Clique em "Confirmar descarte" para apagar este rascunho. Esta ação não pode ser desfeita.',
      ];
      this.#desenhar('btn-descartar');
      return;
    }
    try {
      await this.controlador.descartar(this.versao.id);
      this.aoVoltar(`Rascunho ${this.versao.numero} descartado.`);
    } catch (erro) {
      this.mensagem = ['erro', erro.message];
      mostrarStatus(this.status, 'erro', erro.message);
    }
  }

  #voltar() {
    if (this.alterado && this.confirmando !== 'sair') {
      this.confirmando = 'sair';
      this.mensagem = [
        'aviso',
        'Há alterações não salvas. Clique de novo em "Voltar às versões" para sair sem salvar.',
      ];
      this.#desenhar('btn-voltar-versoes');
      return;
    }
    this.aoVoltar(null);
  }
}
