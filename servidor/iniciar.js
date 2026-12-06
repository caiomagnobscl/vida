#!/usr/bin/env node
/**
 * Inicia o VIDA: abre (ou cria) o banco, faz a carga inicial se ele estiver vazio e sobe o servidor.
 * Uso, na pasta do projeto:  node servidor/iniciar.js   (ou npm start)
 */
import { lerConfiguracao, nodeCompativel } from './config.js';

if (!nodeCompativel()) {
  console.error(
    `O VIDA precisa do Node.js 22.13 ou mais novo (este computador tem o ${process.versions.node}). Instale a versão LTS em nodejs.org.`,
  );
  process.exit(1);
}

// Importados só depois da conferência de versão: em Node antigo, node:sqlite nem existe.
const { abrirBanco } = await import('./banco/conexao.js');
const { criarAplicacao } = await import('./aplicacao.js');
const { SENHA_DE_DEMONSTRACAO } = await import('./servicos/carga-inicial.js');

const config = lerConfiguracao();
const db = abrirBanco(config.banco);
const app = criarAplicacao({ db });
const feito = app.prepararDadosIniciais();

app.servidor.on('error', (erro) => {
  if (erro.code === 'EADDRINUSE') {
    const outra = config.porta === 3001 ? 3002 : 3001;
    const exemplo =
      process.platform === 'win32'
        ? `$env:PORTA=${outra}; npm start (PowerShell)`
        : `PORTA=${outra} npm start`;
    console.error(
      `A porta ${config.porta} já está em uso. Feche o outro programa ou escolha outra porta, por exemplo: ${exemplo}`,
    );
  } else {
    console.error('Não foi possível iniciar o servidor:', erro.message);
  }
  db.close();
  process.exit(1);
});

app.servidor.listen(config.porta, config.host, () => {
  const { port } = app.servidor.address();
  const base = `http://${config.host === '0.0.0.0' ? '127.0.0.1' : config.host}:${port}`;
  console.log(`VIDA no ar. Banco: ${config.banco}`);
  if (feito.catalogo) console.log('Banco novo: catálogo piloto 1.1.0 carregado e publicado.');
  console.log(`  Verificador:      ${base}/`);
  console.log(`  Área de gestão:   ${base}/gestao.html`);
  if (feito.contas.length > 0) {
    console.log(`  Contas de demonstração (fictícias), senha "${SENHA_DE_DEMONSTRACAO}":`);
    for (const conta of feito.contas) console.log(`    ${conta.login.padEnd(6)} ${conta.perfil}`);
  }
  console.log('Para parar: Ctrl+C');
});

function encerrar() {
  app.servidor.close(() => {
    db.close();
    process.exit(0);
  });
  app.servidor.closeAllConnections?.();
}
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
