/**
 * Observador do ControladorVerificacao (padrão Observer, ADR-10): a cada relatório gerado, monta o
 * resumo anônimo e o envia para a estatística do gestor (PB12). Cada encaminhamento em preparação
 * recebe uma "rodada" aleatória, que junta as verificações dele sem dizer de quem é.
 * O envio nunca atrapalha o profissional: se falhar, o relatório continua na tela.
 * @req PB12 RNF004
 */
import { novaRodada, resumirVerificacao } from '../models/resumo-anonimo.js';

export class RegistroAnonimo {
  /**
   * `enviar(resumo)` faz o envio (devolve uma promessa); `aleatorio(n)` devolve n bytes aleatórios;
   * `aoFalhar(erro)` é avisado quando o envio falha.
   */
  constructor({ enviar, aleatorio, aoFalhar = () => {} }) {
    Object.assign(this, { enviar, aleatorio, aoFalhar });
    this.rodadas = new WeakMap();
  }

  rodadaDe(encaminhamento) {
    if (!this.rodadas.has(encaminhamento)) {
      this.rodadas.set(encaminhamento, novaRodada(this.aleatorio));
    }
    return this.rodadas.get(encaminhamento);
  }

  relatorioGerado({ encaminhamento, relatorio, regras }) {
    try {
      const resumo = resumirVerificacao({
        relatorio,
        regras,
        rodada: this.rodadaDe(encaminhamento),
      });
      return Promise.resolve(this.enviar(resumo)).catch((erro) => this.aoFalhar(erro));
    } catch (erro) {
      this.aoFalhar(erro);
      return Promise.resolve();
    }
  }
}
