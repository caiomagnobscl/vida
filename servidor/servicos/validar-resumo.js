/**
 * Validação do resumo anônimo que o verificador envia (POST /api/verificacoes). O servidor recusa
 * qualquer campo além dos previstos — é assim que garante que nada além de códigos do catálogo
 * chega ao banco (RNF004) — e confere o conteúdo contra a versão do catálogo informada.
 * @req PB12 RNF004
 */
import {
  CAMPOS_DO_ACHADO,
  CAMPOS_DO_RESUMO,
  PADRAO_DE_RODADA,
  TIPOS_BLOQUEANTES,
  TIPOS_COM_EXIGENCIA,
  TIPOS_REGISTRADOS,
} from '../../src/js/models/resumo-anonimo.js';
import {
  Abrangencia,
  CaraterDaExigencia,
  SituacaoDoRelatorio,
  TipoDeAchado,
} from '../../src/js/models/enums.js';

export const LIMITE_DE_REGRAS = 20;
export const LIMITE_DE_ACHADOS = 60;
const TEXTO_CURTO = 100;

const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const textoCurto = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= TEXTO_CURTO;

function chavesExatas(objeto, esperadas, caminho, erros) {
  for (const chave of Object.keys(objeto)) {
    if (!esperadas.includes(chave)) erros.push(`${caminho}.${chave}: campo não permitido`);
  }
  for (const chave of esperadas) {
    if (!(chave in objeto)) erros.push(`${caminho}.${chave}: campo obrigatório`);
  }
}

function validarAchado(achado, i, erros) {
  const caminho = `achados[${i}]`;
  if (!ehObjeto(achado)) {
    erros.push(`${caminho}: deve ser um objeto`);
    return;
  }
  chavesExatas(achado, CAMPOS_DO_ACHADO, caminho, erros);
  if (!TIPOS_REGISTRADOS.includes(achado.tipo)) {
    erros.push(`${caminho}.tipo: valor inválido`);
    return;
  }
  if (TIPOS_COM_EXIGENCIA.includes(achado.tipo)) {
    if (!textoCurto(achado.exigencia)) erros.push(`${caminho}.exigencia: código obrigatório`);
  } else if (achado.exigencia !== null) {
    erros.push(`${caminho}.exigencia: deve ser null para ${achado.tipo}`);
  }
}

/** Campos simples do resumo: rodada, versão, especialidade e situação. */
function validarCamposSimples(resumo, erros) {
  if (typeof resumo.rodada !== 'string' || !PADRAO_DE_RODADA.test(resumo.rodada)) {
    erros.push('$.rodada: identificador aleatório (UUID v4) obrigatório');
  }
  if (typeof resumo.versaoCatalogo !== 'string' || !/^\d+\.\d+\.\d+$/.test(resumo.versaoCatalogo)) {
    erros.push('$.versaoCatalogo: use o formato x.y.z');
  }
  if (!textoCurto(resumo.especialidade)) erros.push('$.especialidade: texto obrigatório');
  if (!Object.values(SituacaoDoRelatorio).includes(resumo.situacao)) {
    erros.push('$.situacao: valor inválido');
  }
}

function validarListas({ regras, achados }, erros) {
  if (!Array.isArray(regras) || regras.length > LIMITE_DE_REGRAS || !regras.every(textoCurto)) {
    erros.push(`$.regras: lista de até ${LIMITE_DE_REGRAS} códigos`);
  } else if (new Set(regras).size !== regras.length) {
    erros.push('$.regras: código repetido');
  }
  if (!Array.isArray(achados) || achados.length > LIMITE_DE_ACHADOS) {
    erros.push(`$.achados: lista de até ${LIMITE_DE_ACHADOS} achados`);
  } else {
    achados.forEach((a, i) => validarAchado(a, i, erros));
  }
}

/** Forma do resumo, sem consultar o catálogo. Devolve a lista de erros (vazia se estiver certo). */
export function validarForma(resumo) {
  if (!ehObjeto(resumo)) return ['$: o resumo deve ser um objeto JSON'];
  const erros = [];
  chavesExatas(resumo, CAMPOS_DO_RESUMO, '$', erros);
  validarCamposSimples(resumo, erros);
  validarListas(resumo, erros);
  return erros;
}

/** Índice de uma versão do catálogo (objeto JSON) para conferir o resumo. */
export function indexarCatalogo(catalogo) {
  const regras = new Map();
  const exigencias = new Map();
  for (const regra of catalogo.regras) {
    regras.set(regra.codigo, {
      abrangencia: regra.abrangencia,
      especialidade: regra.especialidade,
    });
    for (const grupo of regra.grupos) {
      for (const e of grupo.exigencias) {
        exigencias.set(e.idExigencia, { carater: e.carater, regra: regra.codigo });
      }
    }
  }
  return { especialidades: new Set(catalogo.especialidades), regras, exigencias };
}

const CARATER_DO_TIPO = {
  [TipoDeAchado.EXIGENCIA_NAO_ATENDIDA]: CaraterDaExigencia.OBRIGATORIA,
  [TipoDeAchado.RECOMENDACAO_NAO_ATENDIDA]: CaraterDaExigencia.SE_DISPONIVEL,
};

function validarRegras(resumo, indice, erros) {
  resumo.regras.forEach((codigo, i) => {
    const regra = indice.regras.get(codigo);
    if (!regra || regra.abrangencia !== Abrangencia.ESPECIALIDADE) {
      erros.push(`$.regras[${i}]: "${codigo}" não é regra de especialidade desta versão`);
    } else if (regra.especialidade !== resumo.especialidade) {
      erros.push(`$.regras[${i}]: "${codigo}" não pertence a ${resumo.especialidade}`);
    }
  });
}

function validarAchados(resumo, indice, erros) {
  const vistos = new Set();
  resumo.achados.forEach((achado, i) => {
    const chave = `${achado.tipo}:${achado.exigencia}`;
    if (vistos.has(chave)) erros.push(`$.achados[${i}]: achado repetido`);
    vistos.add(chave);
    if (!TIPOS_COM_EXIGENCIA.includes(achado.tipo)) return;
    const exigencia = indice.exigencias.get(achado.exigencia);
    if (!exigencia) {
      erros.push(`$.achados[${i}].exigencia: "${achado.exigencia}" não existe nesta versão`);
      return;
    }
    if (exigencia.carater !== CARATER_DO_TIPO[achado.tipo]) {
      erros.push(
        `$.achados[${i}]: o caráter de "${achado.exigencia}" não combina com ${achado.tipo}`,
      );
    }
    const daRegra = indice.regras.get(exigencia.regra);
    if (daRegra.abrangencia !== Abrangencia.GERAL && !resumo.regras.includes(exigencia.regra)) {
      erros.push(
        `$.achados[${i}]: "${achado.exigencia}" é da regra ${exigencia.regra}, que não foi aplicada`,
      );
    }
  });
}

/** Coerência que o motor de regras sempre respeita (RN02, RN06): situação e avisos de CID. */
function validarCoerencia(resumo, erros) {
  const tipos = new Set(resumo.achados.map((a) => a.tipo));
  const bloqueia = TIPOS_BLOQUEANTES.some((t) => tipos.has(t));
  const esperada = bloqueia
    ? SituacaoDoRelatorio.COM_PENDENCIAS
    : SituacaoDoRelatorio.SEM_PENDENCIAS;
  if (resumo.situacao !== esperada) {
    erros.push(`$.situacao: com estes achados a situação seria ${esperada}`);
  }
  const generico = tipos.has(TipoDeAchado.CID_GENERICO);
  const semRegra = tipos.has(TipoDeAchado.CID_SEM_REGRA);
  if (generico && semRegra)
    erros.push('$.achados: CID genérico e CID sem regra não ocorrem juntos');
  if (semRegra && resumo.regras.length > 0) {
    erros.push('$.achados: CID sem regra, mas há regra de especialidade aplicada');
  }
  if (!generico && !semRegra && resumo.regras.length === 0) {
    erros.push(
      '$.regras: sem regra de especialidade, o resumo deve trazer CID genérico ou CID sem regra',
    );
  }
}

/** Conteúdo do resumo conforme o índice da versão informada. Devolve a lista de erros. */
export function validarConteudo(resumo, indice) {
  const erros = [];
  if (!indice.especialidades.has(resumo.especialidade)) {
    erros.push(`$.especialidade: "${resumo.especialidade}" não está nesta versão do catálogo`);
    return erros;
  }
  validarRegras(resumo, indice, erros);
  validarAchados(resumo, indice, erros);
  validarCoerencia(resumo, erros);
  return erros;
}
