#!/usr/bin/env node
/**
 * Consistência entre os modelos do P2 (docs/modelos/*.puml) e a matriz de rastreabilidade (P2, §8 e §9):
 * - classes, estereótipos e operações dos diagramas de classes (03, 04 e 05);
 * - participantes e mensagens das sequências: cada mensagem é uma operação declarada nas classes;
 * - operações que não aparecem em nenhum modelo dinâmico e literais de enumeração não usados (avisos);
 * - casos de uso do diagrama 02 e a matriz (requisito → casos de uso, classes, modelos dinâmicos e telas).
 * Uso, na pasta do projeto:  npm run conferir:modelos   (sai com código 1 se houver erro)
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

const PASTA = path.resolve(import.meta.dirname, '..', 'docs', 'modelos');
const ler = (arquivo) => readFileSync(path.join(PASTA, arquivo), 'utf8');

export const ENUMERACOES = {
  ModoDeSatisfacao: ['TODOS', 'AO_MENOS_UM'],
  CaraterDaExigencia: ['OBRIGATORIA', 'SE_DISPONIVEL'],
  SituacaoDoCID: ['VALIDO', 'FORMATO_INVALIDO', 'GENERICO', 'SEM_REGRA'],
  StatusDaRegra: ['PROVISORIA', 'VALIDADA'],
  TipoDeAchado: [
    'CID_GENERICO',
    'CID_SEM_REGRA',
    'REGRA_PROVISORIA',
    'REGRA_SEM_EXIGENCIA',
    'EXIGENCIA_NAO_ATENDIDA',
    'RECOMENDACAO_NAO_ATENDIDA',
  ],
  SituacaoDoRelatorio: ['SEM_PENDENCIAS', 'COM_PENDENCIAS'],
  SituacaoDaVersao: ['RASCUNHO', 'PUBLICADA', 'ARQUIVADA'],
  PerfilDeAcesso: ['MANTENEDOR', 'GESTOR'],
};

/** Caso de uso → diagrama de sequência que o detalha. */
export const CASOS_DE_USO = {
  'UC-01': 'SD-01',
  'UC-02': 'SD-02',
  'UC-03': 'SD-03',
  'UC-04': 'SD-04',
  'UC-05': 'SD-05',
  'UC-06': 'SD-06',
};

export const DIAGRAMAS = {
  'SD-01': '10_seq_uc01.puml',
  'SD-02': '11_seq_uc02.puml',
  'SD-02r': '11b_seq_uc02_ref.puml',
  'SD-03': '12_seq_uc03.puml',
  'SD-04': '13_seq_uc04.puml',
  'SD-05': '14_seq_uc05.puml',
  'SD-06': '14b_seq_uc06.puml',
  'ST-01': '15_estados.puml',
  'AT-01': '16_atividades.puml',
  'NAV-01': '17_navegacao.puml',
};

export const TELAS = ['T1a', 'T1b', 'T2a', 'T2b', 'T3a', 'T3b', 'T4', 'G1', 'G2', 'G3', 'G4'];

const [CL, NV, MO, PR] = [
  'ControladorVerificacao',
  'NAV-01',
  'MotorDeRegras',
  ['TelaSelecao', 'TelaChecklist', 'TelaRelatorio', 'PainelFundamentacao'],
];

/** Matriz do P2 v1.2 (§8): requisito, casos de uso, classes, modelos dinâmicos e telas. */
export const MATRIZ = [
  [
    'RF001',
    ['UC-01'],
    ['Especialidade', 'Encaminhamento', 'TelaSelecao', CL],
    ['SD-01', NV],
    ['T1a'],
  ],
  [
    'RF002',
    ['UC-01'],
    [
      'CatalogoDeRegras',
      'RegraDoProtocolo',
      'GrupoDeExigencias',
      'Exigencia',
      'ItemDoChecklist',
      CL,
    ],
    ['SD-01', NV],
    ['T2a', 'T2b'],
  ],
  [
    'RF003',
    ['UC-01', 'UC-02'],
    ['CatalogoDeRegras', 'Achado', MO, CL],
    ['SD-01', 'SD-02r', 'AT-01', 'ST-01'],
    ['T1b', 'T3a'],
  ],
  [
    'RF004',
    ['UC-02'],
    [MO, 'GrupoDeExigencias', 'Exigencia', 'Achado'],
    ['SD-02r', 'AT-01', 'ST-01'],
    ['T2a', 'T2b', 'T3a'],
  ],
  [
    'RF005',
    ['UC-02'],
    ['RelatorioDeCompletude', 'Achado', 'TelaRelatorio'],
    ['SD-02', 'SD-02r', 'ST-01'],
    ['T3a', 'T3b'],
  ],
  ['RF007', ['UC-04'], ['ServicoExportacao', 'RelatorioDeCompletude'], ['SD-04'], ['T3a', 'T3b']],
  ['RF008', ['UC-01'], ['Encaminhamento', CL, 'TelaSelecao'], ['SD-01', 'ST-01'], ['T1a', 'T1b']],
  [
    'RF009',
    ['UC-02'],
    ['Encaminhamento', 'ItemDoChecklist', 'TelaChecklist'],
    ['SD-02', 'ST-01'],
    ['T2a', 'T2b'],
  ],
  [
    'RF010',
    ['UC-03'],
    ['Exigencia', 'RegraDoProtocolo', 'Protocolo', 'PainelFundamentacao', 'CatalogoDeRegras'],
    ['SD-03'],
    ['T4'],
  ],
  [
    'RF011',
    ['UC-05'],
    [
      'VersaoDoCatalogo',
      'UsuarioDaGestao',
      'TelaVersoes',
      'EditorCatalogo',
      'ControladorGestao',
      'ServicoCatalogo',
      'CatalogoDeRegras',
      'CarregadorCatalogo',
      'InterfaceManutencao',
    ],
    ['SD-05', NV],
    ['G2', 'G3'],
  ],
  [
    'RF012',
    ['UC-02'],
    ['RegistroAnonimo', 'ResumoAnonimo', CL, 'ServicoVerificacoes'],
    ['SD-02'],
    ['T3a'],
  ],
  [
    'RF013',
    ['UC-06'],
    [
      'TelaPainel',
      'ControladorGestao',
      'ServicoVerificacoes',
      'ResumoAnonimo',
      'TelaLogin',
      'ServicoAutenticacao',
    ],
    ['SD-06', NV],
    ['G1', 'G4'],
  ],
  ['RNF001', ['UC-01', 'UC-02'], PR.slice(0, 3), [NV], ['T1a', 'T2a', 'T3a']],
  ['RNF002', ['UC-02', 'UC-06'], [MO, 'ServicoVerificacoes'], ['SD-02r', 'SD-06'], ['T3a', 'G4']],
  [
    'RNF003',
    ['UC-05'],
    [
      'CatalogoDeRegras',
      'GrupoDeExigencias',
      'VersaoDoCatalogo',
      'EditorCatalogo',
      'CarregadorCatalogo',
    ],
    ['SD-05'],
    ['G3'],
  ],
  [
    'RNF004',
    ['UC-01', 'UC-02', 'UC-03', 'UC-04', 'UC-06'],
    [
      'Encaminhamento',
      'ItemDoChecklist',
      'RegistroAnonimo',
      'ResumoAnonimo',
      'ServicoVerificacoes',
    ],
    ['SD-01', 'SD-02', 'SD-06'],
    ['T1a', 'T2a', 'G4'],
  ],
  ['RNF005', ['UC-01', 'UC-02', 'UC-03', 'UC-04'], PR, [NV], ['T1a', 'T2a', 'T3a', 'T4']],
  [
    'RNF006',
    ['UC-05', 'UC-03'],
    ['RegraDoProtocolo', 'Protocolo', 'Exigencia', 'CarregadorCatalogo', 'ServicoCatalogo'],
    ['SD-05', 'SD-03'],
    ['T4', 'G3'],
  ],
  ['RNF007', ['UC-01', 'UC-02', 'UC-03', 'UC-04'], PR, [NV], ['T1a', 'T2a', 'T3a', 'T4']],
  [
    'RNF008',
    ['UC-05', 'UC-06'],
    [
      'UsuarioDaGestao',
      'TelaLogin',
      'ControladorGestao',
      'ServicoAutenticacao',
      'VersaoDoCatalogo',
    ],
    ['SD-05', 'SD-06', NV],
    ['G1'],
  ],
];

const ARQUIVOS_DE_CLASSES = [
  '03_classes_entidades.puml',
  '04_classes_fronteira_controle.puml',
  '05_classes_manutencao.puml',
];

/** Classes declaradas nos três diagramas: nome → { estereotipo, operacoes }. */
export function lerClasses(textos = ARQUIVOS_DE_CLASSES.map(ler)) {
  const classes = new Map();
  for (const texto of textos) {
    for (const [, nome, estereotipo, corpo = ''] of texto.matchAll(
      /^class\s+(\w+)\s*(?:<<(\w+)>>)?\s*(?:\{([\s\S]*?)^\})?/gm,
    )) {
      const classe = classes.get(nome) ?? { estereotipo, operacoes: new Set() };
      classe.estereotipo ??= estereotipo;
      for (const [, operacao] of corpo.matchAll(/^\s*(\w+)\s*\(/gm)) classe.operacoes.add(operacao);
      classes.set(nome, classe);
    }
  }
  return classes;
}

function participantes(id, texto, classes, erros) {
  const apelidos = new Map();
  for (const [, tipo, rotulo, apelido, estereotipo] of texto.matchAll(
    /^(actor|participant)\s+"([^"]+)"\s+as\s+(\w+)\s*(?:<<(\w+)>>)?/gm,
  )) {
    if (tipo === 'actor') {
      apelidos.set(apelido, null);
      continue;
    }
    const nome = rotulo.replace(/^:/, '').replaceAll('\\n', '');
    apelidos.set(apelido, nome);
    if (!classes.has(nome)) erros.push(`${id}: participante ${nome} não existe nas classes`);
    else if (estereotipo && classes.get(nome).estereotipo !== estereotipo)
      erros.push(`${id}: estereótipo de ${nome} difere do diagrama de classes`);
  }
  return apelidos;
}

function conferirMensagem(id, linha, apelidos, classes, erros) {
  const [, origem, destino, texto] = linha;
  if (!apelidos.has(origem) || !apelidos.has(destino)) {
    erros.push(`${id}: apelido desconhecido em "${linha[0].trim()}"`);
    return null;
  }
  const alvo = apelidos.get(destino);
  if (texto.trim().startsWith('<<create>>') || alvo === null) return null;
  const operacao = texto.trim().match(/^(\w+)\s*\(/)?.[1];
  if (!operacao) erros.push(`${id}: mensagem sem operação: "${texto}"`);
  else if (!classes.get(alvo).operacoes.has(operacao))
    erros.push(`${id}: operação ${alvo}.${operacao}() não existe nas classes`);
  else return `${alvo}.${operacao}`;
  return null;
}

/** Confere as sequências; devolve as operações usadas e o número de mensagens. */
export function conferirSequencias(classes, erros, lerDiagrama = ler) {
  const usadas = new Set();
  let mensagens = 0;
  for (const [id, arquivo] of Object.entries(DIAGRAMAS).filter(([d]) => d.startsWith('SD'))) {
    const texto = lerDiagrama(arquivo);
    const apelidos = participantes(id, texto, classes, erros);
    for (const linha of texto.matchAll(/^\s*(\w+)\s*->\s*(\w+)\s*:\s*(.*)$/gm)) {
      mensagens += 1;
      const usada = conferirMensagem(id, linha, apelidos, classes, erros);
      if (usada) usadas.add(usada);
    }
  }
  return { usadas, mensagens };
}

function conferirUsoDasOperacoes(classes, usadas, textoDinamico, avisos) {
  for (const [nome, { operacoes }] of classes) {
    for (const operacao of operacoes) {
      const citada = new RegExp(`\\b${operacao}\\(`).test(textoDinamico);
      if (!usadas.has(`${nome}.${operacao}`) && !citada)
        avisos.push(`operação ${nome}.${operacao}() não aparece em nenhum modelo dinâmico`);
    }
  }
}

function conferirLiterais(textoDinamico, avisos) {
  for (const [enumeracao, literais] of Object.entries(ENUMERACOES)) {
    for (const literal of literais.filter((l) => !textoDinamico.includes(l)))
      avisos.push(`literal ${enumeracao}.${literal} não aparece nos modelos dinâmicos`);
  }
}

function conferirCasosDeUso(textoDoDiagrama, erros) {
  const noDiagrama = [...new Set(textoDoDiagrama.match(/UC-0\d/g))].sort();
  const esperados = Object.keys(CASOS_DE_USO).sort();
  if (noDiagrama.join() !== esperados.join())
    erros.push(`casos de uso do diagrama (${noDiagrama}) ≠ esperados (${esperados})`);
  const naMatriz = new Set(MATRIZ.flatMap(([, ucs]) => ucs));
  for (const uc of esperados.filter((u) => !naMatriz.has(u))) erros.push(`${uc} fora da matriz`);
}

function conferirMatriz(classes, erros, avisos) {
  const faltas = (lista, existe, oque, id) =>
    lista.filter((x) => !existe(x)).forEach((x) => erros.push(`${id}: ${oque} ${x} inexistente`));
  for (const [id, ucs, elementos, dinamicos, telas] of MATRIZ) {
    faltas(ucs, (u) => u in CASOS_DE_USO, 'caso de uso', id);
    faltas(elementos, (c) => classes.has(c), 'classe', id);
    faltas(dinamicos, (d) => d in DIAGRAMAS, 'modelo dinâmico', id);
    faltas(telas, (t) => TELAS.includes(t), 'tela', id);
  }
  const citadas = new Set(MATRIZ.flatMap(([, , elementos]) => elementos));
  for (const nome of [...classes.keys()].filter((c) => !citadas.has(c)))
    avisos.push(`classe ${nome} não é citada na matriz`);
}

export function conferirModelos() {
  const erros = [];
  const avisos = [];
  const classes = lerClasses();
  const { usadas, mensagens } = conferirSequencias(classes, erros);
  const textoDinamico = Object.values(DIAGRAMAS).map(ler).join('\n');
  conferirUsoDasOperacoes(classes, usadas, textoDinamico, avisos);
  conferirLiterais(textoDinamico, avisos);
  conferirCasosDeUso(ler('02_casos_de_uso.puml'), erros);
  conferirMatriz(classes, erros, avisos);
  const operacoes = [...classes.values()].reduce((n, c) => n + c.operacoes.size, 0);
  return {
    erros,
    avisos,
    contagens: {
      classes: classes.size,
      operacoes,
      mensagens,
      requisitos: MATRIZ.length,
      casosDeUso: Object.keys(CASOS_DE_USO).length,
      modelosDinamicos: Object.keys(DIAGRAMAS).length,
      telas: TELAS.length,
    },
  };
}

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  const { erros, avisos, contagens } = conferirModelos();
  console.log(
    Object.entries(contagens)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' · '),
  );
  for (const aviso of avisos) console.log(`aviso: ${aviso}`);
  for (const erro of erros) console.error(`ERRO: ${erro}`);
  console.log(`${erros.length} erro(s) e ${avisos.length} aviso(s).`);
  process.exitCode = erros.length ? 1 : 0;
}
