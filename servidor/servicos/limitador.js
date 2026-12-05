/**
 * Limite de tentativas por chave numa janela de tempo (ex.: 5 senhas erradas em 15 minutos).
 * Fica em memória: reiniciar o servidor zera as contagens, o que basta para uma instância local.
 */
const MAXIMO_DE_CHAVES = 10_000;

export class Limitador {
  constructor({ maximo, janelaMs, relogio = () => Date.now() }) {
    Object.assign(this, { maximo, janelaMs, relogio });
    this.eventos = new Map();
  }

  #recentes(chave) {
    const agora = this.relogio();
    const lista = (this.eventos.get(chave) ?? []).filter((t) => agora - t < this.janelaMs);
    if (lista.length === 0) this.eventos.delete(chave);
    else this.eventos.set(chave, lista);
    return lista;
  }

  excedido(chave) {
    return this.#recentes(chave).length >= this.maximo;
  }

  registrar(chave) {
    if (this.eventos.size >= MAXIMO_DE_CHAVES) this.#podar();
    this.eventos.set(chave, [...this.#recentes(chave), this.relogio()]);
  }

  limpar(chave) {
    this.eventos.delete(chave);
  }

  /** Quanto falta para a tentativa mais antiga sair da janela (0 se não há bloqueio). */
  esperaMs(chave) {
    const lista = this.#recentes(chave);
    if (lista.length < this.maximo) return 0;
    return Math.max(0, lista[0] + this.janelaMs - this.relogio());
  }

  #podar() {
    for (const chave of [...this.eventos.keys()]) this.#recentes(chave);
    if (this.eventos.size >= MAXIMO_DE_CHAVES) this.eventos.clear();
  }
}
