/**
 * Configuração do servidor por variáveis de ambiente, com padrões seguros para uso local:
 * só o próprio computador acessa (127.0.0.1) e o banco fica em servidor/dados/vida.db.
 *   PORTA  porta HTTP (padrão 3000)
 *   HOST   endereço de escuta (padrão 127.0.0.1)
 *   BANCO  arquivo do banco SQLite (padrão servidor/dados/vida.db)
 */
import path from 'node:path';

export const BANCO_PADRAO = path.join(import.meta.dirname, 'dados', 'vida.db');

export function lerConfiguracao(ambiente = process.env) {
  const porta = Number(ambiente.PORTA ?? 3000);
  if (!Number.isInteger(porta) || porta < 0 || porta > 65535) {
    throw new Error(`PORTA inválida: "${ambiente.PORTA}". Use um número de 0 a 65535.`);
  }
  return {
    porta,
    host: ambiente.HOST || '127.0.0.1',
    banco: ambiente.BANCO || BANCO_PADRAO,
  };
}

/** node:sqlite funciona sem opção extra a partir do Node 22.13. */
export function nodeCompativel(versao = process.versions.node) {
  const [maior, menor] = versao.split('.').map(Number);
  return maior > 22 || (maior === 22 && menor >= 13);
}
