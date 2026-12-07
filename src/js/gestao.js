/**
 * Raiz de composição da área de gestão no navegador. Junto com main.js, é o único módulo que usa
 * `fetch`, sempre para a API do próprio servidor (api/...), com o cookie de sessão HttpOnly — o
 * JavaScript da página nunca lê nem guarda o token.
 */
import { CONFIG } from './config.js';
import { ControladorGestao } from './controllers/controlador-gestao.js';
import { AplicacaoGestao } from './app-gestao.js';

async function http(metodo, caminho, corpo) {
  const opcoes = {
    method: metodo,
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  };
  if (corpo !== undefined) {
    opcoes.headers['Content-Type'] = 'application/json';
    opcoes.body = JSON.stringify(corpo);
  }
  const resposta = await fetch(caminho, opcoes);
  const texto = await resposta.text();
  let dados;
  try {
    dados = texto ? JSON.parse(texto) : null;
  } catch {
    dados = { erro: `Resposta inesperada do servidor (HTTP ${resposta.status}).` };
  }
  return { status: resposta.status, dados };
}

const hoje = () => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
};

document.getElementById('info-versao').textContent =
  `Ambiente: ${CONFIG.ambiente} · v${CONFIG.versao}`;

new AplicacaoGestao({
  documento: document,
  raiz: document.getElementById('gestao'),
  barra: document.getElementById('barra-usuario'),
  controlador: new ControladorGestao({ http }),
  hoje,
}).iniciar();
