/**
 * Raiz de composição do verificador no navegador. Junto com gestao.js, é o único módulo que usa
 * `fetch`: lê o catálogo publicado (GET api/catalogo) e envia o resumo anônimo de cada verificação
 * (POST api/verificacoes). O encaminhamento continua só na memória da página (ADR-02, ADR-10).
 */
import { CONFIG } from './config.js';
import { CarregadorCatalogo } from './controllers/carregador-catalogo.js';
import { ControladorVerificacao } from './controllers/controlador-verificacao.js';
import { RegistroAnonimo } from './controllers/registro-anonimo.js';
import { MotorDeRegras } from './models/motor-de-regras.js';
import { ServicoExportacao } from './models/servico-exportacao.js';
import { Aplicacao } from './app.js';
import { exibirFalhaDeCarga } from './views/falha-de-carga.js';

async function lerArquivo(caminho) {
  const resposta = await fetch(caminho, { cache: 'no-cache' });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status} ao ler ${caminho}`);
  return resposta.text();
}

async function enviarResumo(resumo) {
  const resposta = await fetch(CONFIG.caminhoVerificacoes, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(resumo),
  });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status} ao registrar a verificação`);
}

async function iniciar() {
  const raiz = document.getElementById('app');
  // Ambiente e versão aparecem desde o início: numa falha de carga é o que a equipe precisa ler.
  const rodape = document.getElementById('info-versao');
  rodape.textContent = `Ambiente: ${CONFIG.ambiente} · v${CONFIG.versao}`;
  try {
    const catalogo = await new CarregadorCatalogo(lerArquivo).carregar(CONFIG.caminhoCatalogo);
    const controlador = new ControladorVerificacao(
      catalogo,
      new MotorDeRegras(catalogo),
      new ServicoExportacao(),
    );
    controlador.assinar(
      new RegistroAnonimo({
        enviar: enviarResumo,
        aleatorio: (n) => crypto.getRandomValues(new Uint8Array(n)),
        aoFalhar: (erro) => console.warn('Estatística anônima não registrada:', erro.message),
      }),
    );
    new Aplicacao({
      documento: document,
      raiz,
      painelContainer: document.getElementById('painel'),
      controlador,
      catalogo,
    }).iniciar();
    rodape.textContent += ` · catálogo v${catalogo.versao}`;
  } catch (erro) {
    exibirFalhaDeCarga(raiz, erro);
  }
}

iniciar();
