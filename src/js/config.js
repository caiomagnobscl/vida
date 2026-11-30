/**
 * Configuração das páginas. Os caminhos são relativos à página e atendidos pelo servidor do VIDA
 * (servidor/iniciar.js), que entrega estes arquivos e a API. Sem segredos.
 */
export const CONFIG = Object.freeze({
  ambiente: 'desenvolvimento',
  versao: '0.5.0',
  caminhoCatalogo: 'api/catalogo',
  caminhoVerificacoes: 'api/verificacoes',
});
