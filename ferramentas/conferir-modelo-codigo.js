#!/usr/bin/env node
/**
 * Conformidade modelo ↔ código (v0.5.0): confere se cada classe, operação e atributo dos diagramas de
 * classes do P2 v1.2 (docs/modelos/03–05) existe no código, na camada que corresponde ao estereótipo.
 * - Classes do navegador: src/js/{models,controllers,views} (ADR-03).
 * - Serviços do servidor («control»): servidor/servicos (ADR-10, Service Layer).
 * - Entidades persistidas sem classe própria (Data Mapper): VersaoDoCatalogo e UsuarioDaGestao viram
 *   tabelas do banco (atributos = colunas) e as operações ficam no repositório; ResumoAnonimo é o objeto
 *   de CAMPOS_DO_RESUMO montado por resumirVerificacao().
 * Também lista "extras" do código que o modelo não traz (registrados no P3, DT-06).
 * Uso, na pasta do projeto:  npm run conferir:codigo   (sai com código 1 se faltar algo do modelo)
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const RAIZ = path.resolve(import.meta.dirname, '..');
const ARQUIVOS = [
  '03_classes_entidades.puml',
  '04_classes_fronteira_controle.puml',
  '05_classes_manutencao.puml',
];
const MODULOS = {
  Protocolo: 'src/js/models/catalogo.js',
  Especialidade: 'src/js/models/catalogo.js',
  Exigencia: 'src/js/models/catalogo.js',
  GrupoDeExigencias: 'src/js/models/catalogo.js',
  RegraDoProtocolo: 'src/js/models/catalogo.js',
  CatalogoDeRegras: 'src/js/models/catalogo.js',
  Encaminhamento: 'src/js/models/encaminhamento.js',
  ItemDoChecklist: 'src/js/models/encaminhamento.js',
  RelatorioDeCompletude: 'src/js/models/relatorio.js',
  Achado: 'src/js/models/relatorio.js',
  MotorDeRegras: 'src/js/models/motor-de-regras.js',
  ServicoExportacao: 'src/js/models/servico-exportacao.js',
  ControladorVerificacao: 'src/js/controllers/controlador-verificacao.js',
  RegistroAnonimo: 'src/js/controllers/registro-anonimo.js',
  CarregadorCatalogo: 'src/js/controllers/carregador-catalogo.js',
  ControladorGestao: 'src/js/controllers/controlador-gestao.js',
  InterfaceManutencao: 'src/js/views/interface-manutencao.js',
  TelaSelecao: 'src/js/views/tela-selecao.js',
  TelaChecklist: 'src/js/views/tela-checklist.js',
  TelaRelatorio: 'src/js/views/tela-relatorio.js',
  PainelFundamentacao: 'src/js/views/painel-fundamentacao.js',
  TelaLogin: 'src/js/views/gestao/tela-login.js',
  TelaVersoes: 'src/js/views/gestao/tela-versoes.js',
  EditorCatalogo: 'src/js/views/gestao/editor-catalogo.js',
  TelaPainel: 'src/js/views/gestao/tela-painel.js',
  ServicoAutenticacao: 'servidor/servicos/servico-autenticacao.js',
  ServicoCatalogo: 'servidor/servicos/servico-catalogo.js',
  ServicoVerificacoes: 'servidor/servicos/servico-verificacoes.js',
};
/** Entidades guardadas no banco: atributos = colunas da tabela; operações = métodos do repositório. */
const PERSISTIDAS = {
  VersaoDoCatalogo: {
    tabela: 'versao_catalogo',
    repositorio: ['servidor/repositorios/repositorio-catalogo.js', 'RepositorioCatalogo'],
  },
  UsuarioDaGestao: {
    tabela: 'usuario',
    repositorio: ['servidor/repositorios/repositorio-usuarios.js', 'RepositorioUsuarios'],
  },
};
const CAMADAS = { entity: 'models', control: 'controllers', boundary: 'views' };
/** ADR-03: motor e exportação são «control» na análise, mas contêm regra de negócio (Model). */
const EXCECOES_DE_CAMADA = { MotorDeRegras: 'models', ServicoExportacao: 'models' };

const snake = (nome) => nome.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`);

export function lerClassesDoModelo(texto) {
  const classes = new Map();
  for (const [, nome, estereotipo, corpo] of texto.matchAll(
    /class\s+(\w+)\s*<<(\w+)>>\s*\{([^}]*)\}/g,
  )) {
    const operacoes = [];
    const atributos = [];
    for (const linha of corpo
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)) {
      const op = linha.match(/^(\w+)\s*\(/);
      const atributo = linha.match(/^(\w+)\s*:/);
      if (op) operacoes.push(op[1]);
      else if (atributo) atributos.push(atributo[1]);
    }
    classes.set(nome, { nome, estereotipo, operacoes, atributos });
  }
  return classes;
}

const importar = (raiz, relativo) => import(pathToFileURL(path.join(raiz, relativo)).href);

async function amostras(raiz) {
  const { CatalogoDeRegras, Especialidade } = await importar(raiz, 'src/js/models/catalogo.js');
  const { Encaminhamento, ItemDoChecklist } = await importar(
    raiz,
    'src/js/models/encaminhamento.js',
  );
  const { Achado, RelatorioDeCompletude } = await importar(raiz, 'src/js/models/relatorio.js');
  const json = JSON.parse(
    await readFile(path.join(raiz, 'servidor/banco/catalogo-inicial.json'), 'utf8'),
  );
  const catalogo = CatalogoDeRegras.deObjeto(json);
  const regra = catalogo.regras.find((r) => r.codigo === 'CAR-01');
  const relatorio = new RelatorioDeCompletude();
  relatorio.calcularSituacao();
  return {
    Protocolo: catalogo.protocolo,
    CatalogoDeRegras: catalogo,
    Especialidade: new Especialidade('Cardiologia'),
    RegraDoProtocolo: regra,
    GrupoDeExigencias: regra.grupos[0],
    Exigencia: regra.grupos[0].exigencias[0],
    Encaminhamento: new Encaminhamento(new Especialidade('Cardiologia')),
    ItemDoChecklist: new ItemDoChecklist(regra.grupos[0].exigencias[0]),
    RelatorioDeCompletude: relatorio,
    Achado: new Achado({ tipo: 'CID_GENERICO', bloqueante: true, mensagem: 'm' }),
  };
}

function camadaEsperada(modelo, caminho) {
  if (caminho.startsWith('servidor/servicos/')) return modelo.estereotipo === 'control';
  const pasta = caminho.split('/')[2];
  return pasta === (EXCECOES_DE_CAMADA[modelo.nome] ?? CAMADAS[modelo.estereotipo]);
}

async function verificarClasse(modelo, raiz, instancia) {
  const caminho = MODULOS[modelo.nome];
  const resultado = {
    ...modelo,
    modulo: caminho ?? null,
    camadaOk: false,
    operacoesAusentes: [],
    atributosAusentes: [],
    extras: [],
  };
  if (!caminho) return { ...resultado, classeAusente: true };
  const exportado = (await importar(raiz, caminho))[modelo.nome];
  if (typeof exportado !== 'function') return { ...resultado, classeAusente: true };
  resultado.camadaOk = camadaEsperada(modelo, caminho);
  const proto = Object.getOwnPropertyNames(exportado.prototype).filter((n) => n !== 'constructor');
  resultado.operacoesAusentes = modelo.operacoes.filter(
    (o) => typeof exportado.prototype[o] !== 'function',
  );
  resultado.extras = proto.filter((n) => !modelo.operacoes.includes(n)).map((n) => `${n}()`);
  if (instancia) {
    resultado.atributosAusentes = modelo.atributos.filter((a) => !Object.hasOwn(instancia, a));
    resultado.extras.push(...Object.keys(instancia).filter((k) => !modelo.atributos.includes(k)));
  }
  return resultado;
}

async function verificarPersistida(modelo, raiz, schema) {
  const { tabela, repositorio } = PERSISTIDAS[modelo.nome];
  const bloco = schema.match(new RegExp(`CREATE TABLE ${tabela} \\(([\\s\\S]*?)\\) STRICT;`));
  const colunas = bloco
    ? [...bloco[1].matchAll(/^\s{2}(\w+)\s+(INTEGER|TEXT)/gm)].map((m) => m[1])
    : [];
  const Repositorio = (await importar(raiz, repositorio[0]))[repositorio[1]];
  const metodos = Object.getOwnPropertyNames(Repositorio.prototype);
  return {
    ...modelo,
    modulo: `servidor/banco/schema.sql (${tabela}) + ${repositorio[0]}`,
    camadaOk: Boolean(bloco),
    classeAusente: !bloco,
    operacoesAusentes: modelo.operacoes.filter((o) => !metodos.includes(o)),
    atributosAusentes: modelo.atributos.filter((a) => !colunas.includes(snake(a))),
    extras: colunas.filter((c) => c !== 'id' && !modelo.atributos.map(snake).includes(c)),
  };
}

async function verificarResumo(modelo, raiz) {
  const { CAMPOS_DO_RESUMO, resumirVerificacao } = await importar(
    raiz,
    'src/js/models/resumo-anonimo.js',
  );
  return {
    ...modelo,
    modulo: 'src/js/models/resumo-anonimo.js (CAMPOS_DO_RESUMO, resumirVerificacao)',
    camadaOk: typeof resumirVerificacao === 'function',
    classeAusente: false,
    operacoesAusentes: [],
    atributosAusentes: modelo.atributos.filter((a) => !CAMPOS_DO_RESUMO.includes(a)),
    extras: CAMPOS_DO_RESUMO.filter((c) => !modelo.atributos.includes(c)),
  };
}

export async function verificarConformidade({
  raiz = RAIZ,
  modelos: pastaModelos = path.join(RAIZ, 'docs', 'modelos'),
} = {}) {
  const modelos = new Map();
  for (const arquivo of ARQUIVOS) {
    const texto = await readFile(path.join(pastaModelos, arquivo), 'utf8');
    for (const [nome, classe] of lerClassesDoModelo(texto)) modelos.set(nome, classe);
  }
  const instancias = await amostras(raiz);
  const schema = await readFile(path.join(raiz, 'servidor/banco/schema.sql'), 'utf8');
  const classes = [];
  for (const modelo of modelos.values()) {
    if (PERSISTIDAS[modelo.nome]) classes.push(await verificarPersistida(modelo, raiz, schema));
    else if (modelo.nome === 'ResumoAnonimo') classes.push(await verificarResumo(modelo, raiz));
    else classes.push(await verificarClasse(modelo, raiz, instancias[modelo.nome]));
  }
  const faltas = classes.flatMap((c) => [
    ...(c.classeAusente ? [`${c.nome}: classe ausente no código`] : []),
    ...(!c.classeAusente && !c.camadaOk
      ? [`${c.nome}: camada incorreta para «${c.estereotipo}»`]
      : []),
    ...c.operacoesAusentes.map((o) => `${c.nome}.${o}(): operação ausente`),
    ...c.atributosAusentes.map((a) => `${c.nome}.${a}: atributo ausente`),
  ]);
  const soma = (campo) => classes.reduce((n, c) => n + c[campo].length, 0);
  return {
    totais: {
      classes: classes.length,
      classesImplementadas: classes.filter((c) => !c.classeAusente).length,
      noNavegador: classes.filter((c) => c.modulo?.startsWith('src/')).length,
      noServidor: classes.filter((c) => c.modulo?.startsWith('servidor/')).length,
      operacoes: soma('operacoes'),
      atributos: soma('atributos'),
      extras: soma('extras'),
    },
    classes,
    faltas,
  };
}

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  const { totais, classes, faltas } = await verificarConformidade();
  console.log(
    `Classes do modelo: ${totais.classes} (no código: ${totais.classesImplementadas}; navegador ` +
      `${totais.noNavegador}, servidor ${totais.noServidor}) · operações: ${totais.operacoes} · ` +
      `atributos: ${totais.atributos}`,
  );
  console.log(`Extras no código (não previstos no modelo): ${totais.extras}`);
  for (const c of classes.filter((x) => x.extras.length))
    console.log(`  + ${c.nome}: ${c.extras.join(', ')}`);
  console.log(
    faltas.length
      ? `FALTAS (${faltas.length}):\n  - ${faltas.join('\n  - ')}`
      : 'Conformidade: 0 faltas.',
  );
  process.exitCode = faltas.length ? 1 : 0;
}
