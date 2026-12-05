/**
 * Operações de edição do catálogo no formato JSON (UC-05 pela área de gestão, ADR-10). Funções
 * puras sobre o objeto do catálogo: a tela só chama estas funções e mostra o resultado; quem decide
 * se o catálogo ficou válido continua sendo o esquema (esquema-catalogo.js).
 * Chave opcional sem valor é removida, não gravada vazia: assim o JSON segue o esquema.
 * @req RF011 RNF003
 */
import {
  Abrangencia,
  CaraterDaExigencia,
  ModoDeSatisfacao,
  StatusDaRegra,
  TipoDeExigencia,
} from './enums.js';

export const copiarCatalogo = (catalogo) => JSON.parse(JSON.stringify(catalogo));

/** "regras.2.grupos.0.modo" → ['regras', 2, 'grupos', 0, 'modo']. */
export function partesDoCaminho(caminho) {
  return caminho.split('.').map((parte) => (/^\d+$/.test(parte) ? Number(parte) : parte));
}

export function lerCaminho(objeto, caminho) {
  return partesDoCaminho(caminho).reduce((atual, parte) => atual?.[parte], objeto);
}

/** Grava o valor no caminho; `undefined` remove a chave (campo opcional deixado em branco). */
export function definirCaminho(objeto, caminho, valor) {
  const partes = partesDoCaminho(caminho);
  const ultima = partes.pop();
  const dono = partes.reduce((atual, parte) => atual[parte], objeto);
  if (valor === undefined) delete dono[ultima];
  else dono[ultima] = valor;
}

/** Texto digitado → lista de códigos: separa por vírgula, ponto e vírgula ou espaço; maiúsculas. */
export function listaDeCodigos(texto) {
  const vistos = new Set();
  return String(texto ?? '')
    .split(/[\s,;]+/)
    .map((c) => c.trim().toUpperCase())
    .filter((c) => c !== '' && !vistos.has(c) && vistos.add(c));
}

export const textoDaLista = (lista) => (lista ?? []).join(', ');

/**
 * Conversões dos campos do formulário. Cada uma recebe o texto (ou a marcação da caixa) e devolve
 * o valor do JSON; `undefined` apaga a chave opcional.
 */
export const CONVERSOES = Object.freeze({
  texto: (v) => String(v),
  'texto-opcional': (v) => (String(v).trim() === '' ? undefined : String(v)),
  inteiro: (v) => (String(v).trim() === '' ? null : Number(v)),
  lista: (v) => listaDeCodigos(v),
  'lista-opcional': (v) => {
    const lista = listaDeCodigos(v);
    return lista.length === 0 ? undefined : lista;
  },
  booleano: (v) => Boolean(v),
});

/** Abrangência: GERAL vale para qualquer CID e não tem especialidade nem CIDs (esquema M-03). */
export function definirAbrangencia(regra, abrangencia, especialidades) {
  regra.abrangencia = abrangencia;
  if (abrangencia === Abrangencia.GERAL) {
    delete regra.especialidade;
    delete regra.cidsAbrangidos;
    delete regra.excecoes;
    return;
  }
  regra.especialidade ??= especialidades[0] ?? '';
  regra.cidsAbrangidos ??= [];
}

/** Situação da interpretação: '' é transcrição direta; VALIDADA pede data e responsável. */
export function definirStatus(regra, status, hoje) {
  if (status === StatusDaRegra.VALIDADA) {
    regra.status = status;
    regra.validadaEm ??= hoje;
    regra.validadaPor ??= '';
    return;
  }
  delete regra.validadaEm;
  delete regra.validadaPor;
  if (status === StatusDaRegra.PROVISORIA) regra.status = status;
  else delete regra.status;
}

function codigoLivre(prefixo, usados) {
  let n = 1;
  while (usados.has(`${prefixo}${n}`)) n += 1;
  return `${prefixo}${n}`;
}

const idsDeExigencias = (catalogo) =>
  new Set(
    catalogo.regras.flatMap((r) => r.grupos.flatMap((g) => g.exigencias.map((e) => e.idExigencia))),
  );

/** Exigência nova com identificador único no catálogo ("CAR-04.1"); mesmo caráter do grupo. */
export function novaExigencia(catalogo, regra, grupo = null) {
  const carater = grupo?.exigencias[0]?.carater ?? CaraterDaExigencia.OBRIGATORIA;
  return {
    idExigencia: codigoLivre(`${regra.codigo}.`, idsDeExigencias(catalogo)),
    descricao: '',
    tipo: TipoDeExigencia.EXAME,
    carater,
    trechoDoProtocolo: '',
  };
}

export function adicionarGrupo(catalogo, regra) {
  const grupo = { modo: ModoDeSatisfacao.TODOS, exigencias: [] };
  grupo.exigencias.push(novaExigencia(catalogo, regra));
  regra.grupos.push(grupo);
  return grupo;
}

export function adicionarExigencia(catalogo, regra, grupo) {
  const exigencia = novaExigencia(catalogo, regra, grupo);
  grupo.exigencias.push(exigencia);
  return exigencia;
}

/** Caráter do grupo inteiro (RN06: todas as exigências de um grupo têm o mesmo caráter). */
export function definirCaraterDoGrupo(grupo, carater) {
  for (const exigencia of grupo.exigencias) exigencia.carater = carater;
}

/** Regra nova de especialidade, com código livre ("NOVA-1"); o mantenedor completa os campos. */
export function adicionarRegra(catalogo) {
  const regra = {
    codigo: codigoLivre('NOVA-', new Set(catalogo.regras.map((r) => r.codigo))),
    indicacao: '',
    abrangencia: Abrangencia.ESPECIALIDADE,
    especialidade: catalogo.especialidades[0] ?? '',
    cidsAbrangidos: [],
    paginaNoProtocolo: 1,
    grupos: [],
  };
  catalogo.regras.push(regra);
  adicionarGrupo(catalogo, regra);
  return regra;
}

/** Troca o código da regra e o prefixo dos identificadores das exigências que o seguiam. */
export function renomearRegra(catalogo, regra, novoCodigo) {
  const antigo = regra.codigo;
  regra.codigo = novoCodigo;
  const usados = idsDeExigencias(catalogo);
  for (const exigencia of regra.grupos.flatMap((g) => g.exigencias)) {
    if (!exigencia.idExigencia.startsWith(`${antigo}.`) || antigo === '') continue;
    const candidato = `${novoCodigo}${exigencia.idExigencia.slice(antigo.length)}`;
    if (!usados.has(candidato)) {
      usados.delete(exigencia.idExigencia);
      exigencia.idExigencia = candidato;
      usados.add(candidato);
    }
  }
}

export function adicionarEspecialidade(catalogo) {
  const usados = new Set(catalogo.especialidades);
  const nome = codigoLivre('Nova especialidade ', usados);
  catalogo.especialidades.push(nome);
  return nome;
}

/** Renomeia a especialidade e leva o novo nome para as regras que a usavam. */
export function renomearEspecialidade(catalogo, indice, novoNome) {
  const antigo = catalogo.especialidades[indice];
  catalogo.especialidades[indice] = novoNome;
  for (const regra of catalogo.regras) {
    if (regra.especialidade === antigo) regra.especialidade = novoNome;
  }
}

export function removerDaLista(lista, indice) {
  lista.splice(indice, 1);
}

export function contarConteudo(catalogo) {
  const regras = catalogo.regras.length;
  const exigencias = catalogo.regras.reduce(
    (n, r) => n + r.grupos.reduce((m, g) => m + g.exigencias.length, 0),
    0,
  );
  return { regras, exigencias };
}
