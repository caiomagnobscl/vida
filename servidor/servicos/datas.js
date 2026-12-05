/**
 * Datas do servidor. O VIDA atende a regulação de Sergipe: o "dia" de uma verificação é o de
 * Brasília, como a hora do relatório exportado (ServicoExportacao), não o de Greenwich.
 */
export const FUSO = 'America/Sao_Paulo';

const formatadorDeDia = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** "2026-11-20" para o instante dado, no fuso de Brasília. */
export function diaNoFuso(data) {
  const p = Object.fromEntries(formatadorDeDia.formatToParts(data).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Data AAAA-MM-DD que existe no calendário (2026-02-30 não existe). */
export function dataValida(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const data = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === texto;
}

/** Dia `dias` antes de `dia` (AAAA-MM-DD), em calendário puro. */
export function diasAntes(dia, dias) {
  const data = new Date(`${dia}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() - dias);
  return data.toISOString().slice(0, 10);
}
