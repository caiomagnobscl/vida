/**
 * Erros dos casos de uso do servidor. Cada um carrega o código HTTP que a camada web devolve, a
 * mensagem para a pessoa e, quando houver, a lista de problemas (ex.: erros de esquema do catálogo).
 */
export class ErroDeServico extends Error {
  constructor(status, mensagem, erros = []) {
    super(mensagem);
    this.name = 'ErroDeServico';
    this.status = status;
    this.erros = erros;
  }
}

export const requisicaoInvalida = (mensagem, erros) => new ErroDeServico(400, mensagem, erros);
export const naoAutenticado = (mensagem = 'Entre com seu login para continuar.') =>
  new ErroDeServico(401, mensagem);
export const proibido = (mensagem = 'Seu perfil não tem acesso a esta função.') =>
  new ErroDeServico(403, mensagem);
export const naoEncontrado = (mensagem) => new ErroDeServico(404, mensagem);
export const conflito = (mensagem) => new ErroDeServico(409, mensagem);
export const invalido = (mensagem, erros = []) => new ErroDeServico(422, mensagem, erros);
export const muitasTentativas = (mensagem) => new ErroDeServico(429, mensagem);
