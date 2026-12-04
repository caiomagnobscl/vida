/** Auxiliar mínimo para montar elementos DOM sem innerHTML (evita injeção de conteúdo). */
const ausente = (valor) => valor === null || valor === undefined || valor === false;

function definirAtributos(no, atributos) {
  for (const [nome, valor] of Object.entries(atributos)) {
    if (!ausente(valor)) no.setAttribute(nome, valor === true ? '' : String(valor));
  }
}

export function el(doc, tag, atributos = {}, ...filhos) {
  const no = doc.createElement(tag);
  definirAtributos(no, atributos);
  for (const filho of filhos.flat().filter((f) => !ausente(f))) {
    no.append(typeof filho === 'string' ? doc.createTextNode(filho) : filho);
  }
  return no;
}

/**
 * O navegador começa a baixar depois do click(), não durante: revogar a URL do arquivo na mesma
 * hora pode cancelar o download em alguns navegadores (suspeita S-01 da auditoria, não conferida em
 * Firefox/Safari). A URL é revogada depois deste prazo, o mesmo que o FileSaver.js usa; o arquivo é
 * um texto pequeno e a URL só vale na própria origem.
 */
export const PRAZO_DE_REVOGACAO_MS = 40_000;

/** `agendar(funcao, ms)` é injetável para o teste não esperar o prazo de verdade. */
export function baixarTexto(
  doc,
  nomeDoArquivo,
  texto,
  agendar = (funcao, ms) => doc.defaultView.setTimeout(funcao, ms),
) {
  const janela = doc.defaultView;
  if (!janela?.URL?.createObjectURL) return false;
  const url = janela.URL.createObjectURL(
    new janela.Blob([texto], { type: 'text/plain;charset=utf-8' }),
  );
  const ancora = el(doc, 'a', { href: url, download: nomeDoArquivo });
  doc.body.append(ancora);
  ancora.click();
  ancora.remove();
  agendar(() => janela.URL.revokeObjectURL(url), PRAZO_DE_REVOGACAO_MS);
  return true;
}
