/**
 * Ambiente de teste do servidor: banco SQLite em memória, carga inicial, relógio controlado e um
 * cliente HTTP que guarda o cookie da sessão como o navegador.
 */
import { abrirBanco } from '../../servidor/banco/conexao.js';
import { criarAplicacao } from '../../servidor/aplicacao.js';
import {
  SENHA_DE_DEMONSTRACAO,
  lerCatalogoInicial,
} from '../../servidor/servicos/carga-inicial.js';

export { SENHA_DE_DEMONSTRACAO, lerCatalogoInicial };

/** Relógio que só anda quando o teste manda (início padrão: 20/11/2026 12:00 em Brasília). */
export function relogioControlado(inicio = '2026-11-20T15:00:00Z') {
  let agora = new Date(inicio).getTime();
  return {
    relogio: () => new Date(agora),
    avancar: (ms) => {
      agora += ms;
    },
    ir: (iso) => {
      agora = new Date(iso).getTime();
    },
  };
}

export const MINUTO = 60_000;
export const HORA = 60 * MINUTO;
export const DIA = 24 * HORA;

/** Aplicação completa sobre um banco em memória já com o catálogo publicado e as contas fictícias. */
export function criarAmbiente({ inicio, carga = true, ...opcoesDaCarga } = {}) {
  const tempo = relogioControlado(inicio);
  const db = abrirBanco(':memory:');
  const erros = [];
  const app = criarAplicacao({ db, relogio: tempo.relogio, registrarErro: (e) => erros.push(e) });
  if (carga) app.prepararDadosIniciais(opcoesDaCarga);
  return { db, app, erros, ...tempo };
}

/** Cliente HTTP com cookie de sessão. `pedir` aceita cabeçalhos extras e corpo bruto (texto). */
export function novoCliente(base) {
  let cookie = null;
  async function pedir(metodo, caminho, corpo, { cabecalhos = {}, bruto } = {}) {
    const headers = { Accept: 'application/json', ...cabecalhos };
    if (cookie) headers.Cookie = cookie;
    let body;
    if (bruto !== undefined) body = bruto;
    else if (corpo !== undefined) {
      headers['Content-Type'] ??= 'application/json';
      body = JSON.stringify(corpo);
    }
    const resposta = await fetch(new URL(caminho, `${base}/`), { method: metodo, headers, body });
    const setCookie = resposta.headers.get('set-cookie');
    if (setCookie) {
      const valor = setCookie.split(';')[0];
      cookie = valor.endsWith('=') ? null : valor;
    }
    const texto = await resposta.text();
    let dados;
    try {
      dados = texto ? JSON.parse(texto) : null;
    } catch {
      dados = texto;
    }
    return { status: resposta.status, dados, cabecalhos: resposta.headers, setCookie };
  }
  return {
    pedir,
    /** Mesmo contrato do `http` de src/js/gestao.js, para usar o ControladorGestao de verdade. */
    http: async (metodo, caminho, corpo) => {
      const { status, dados } = await pedir(metodo, caminho, corpo);
      return { status, dados };
    },
    async entrar(login, senha = SENHA_DE_DEMONSTRACAO) {
      const r = await pedir('POST', 'api/sessao', { login, senha });
      if (r.status !== 200) throw new Error(`login de ${login} falhou: ${r.status}`);
      return r.dados.usuario;
    },
    esquecerSessao() {
      cookie = null;
    },
    get cookie() {
      return cookie;
    },
  };
}

/** Servidor HTTP real numa porta livre, com banco em memória. Feche com `fechar()`. */
export async function iniciarServidorDeTeste(opcoes = {}) {
  const ambiente = criarAmbiente(opcoes);
  const { servidor } = ambiente.app;
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  return {
    ...ambiente,
    base,
    cliente: () => novoCliente(base),
    fechar: () =>
      new Promise((resolve) => {
        servidor.closeAllConnections?.();
        servidor.close(() => {
          ambiente.db.close();
          resolve();
        });
      }),
  };
}

/** Rodada (UUID v4) determinística para os testes: a mesma semente dá a mesma rodada. */
export function rodadaDeTeste(semente) {
  const hex = semente.toString(16).padStart(12, '0').slice(-12);
  return `00000000-0000-4000-8000-${hex}`;
}

/** Resumo anônimo pronto para o catálogo piloto (CAR-01, ECG pendente), com ajustes opcionais. */
export function resumoDeTeste(ajustes = {}) {
  return {
    rodada: rodadaDeTeste(1),
    versaoCatalogo: '1.1.0',
    especialidade: 'Cardiologia',
    regras: ['CAR-01'],
    situacao: 'COM_PENDENCIAS',
    achados: [
      { tipo: 'EXIGENCIA_NAO_ATENDIDA', exigencia: 'CAR-01.1' },
      { tipo: 'RECOMENDACAO_NAO_ATENDIDA', exigencia: 'G5' },
    ],
    ...ajustes,
  };
}
