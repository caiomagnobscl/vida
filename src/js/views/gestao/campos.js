/**
 * Peças de formulário da área de gestão: cada campo tem rótulo associado (RNF007) e, quando edita
 * o catálogo, diz o caminho no JSON (data-caminho) e a conversão do valor (data-conversao).
 */
import { el } from '../dom.js';

const FUSO = 'America/Sao_Paulo';
const formatadorDeDataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "20/11/2026 16:40" no fuso de Brasília; "—" quando não há data. */
export function formatarDataHora(iso) {
  if (!iso) return '—';
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? '—' : formatadorDeDataHora.format(data).replace(',', '');
}

/** "2026-11-20" → "20/11/2026". */
export const formatarDia = (dia) => (dia ? dia.split('-').reverse().join('/') : '—');

export const idDoCaminho = (caminho) => `campo-${caminho.replaceAll('.', '-')}`;

function envolver(d, id, rotulo, controle, ajuda) {
  const idAjuda = ajuda ? `${id}-ajuda` : null;
  if (idAjuda) controle.setAttribute('aria-describedby', idAjuda);
  return el(
    d,
    'div',
    { class: 'campo' },
    el(d, 'label', { for: id }, rotulo),
    controle,
    ajuda ? el(d, 'p', { class: 'nota', id: idAjuda }, ajuda) : null,
  );
}

/** Campo de texto, número, data ou senha. */
export function campo(
  d,
  { id, rotulo, valor = '', tipo = 'text', caminho, conversao, ajuda, ...extra },
) {
  const idFinal = id ?? idDoCaminho(caminho);
  const controle = el(d, 'input', {
    type: tipo,
    id: idFinal,
    name: idFinal,
    'data-caminho': caminho,
    'data-conversao': conversao,
    ...extra,
  });
  controle.value = valor ?? '';
  return envolver(d, idFinal, rotulo, controle, ajuda);
}

export function areaDeTexto(d, { id, rotulo, valor = '', caminho, conversao, ajuda, ...extra }) {
  const idFinal = id ?? idDoCaminho(caminho);
  const controle = el(d, 'textarea', {
    id: idFinal,
    name: idFinal,
    rows: 2,
    'data-caminho': caminho,
    'data-conversao': conversao,
    ...extra,
  });
  controle.value = valor ?? '';
  return envolver(d, idFinal, rotulo, controle, ajuda);
}

/** Lista de seleção; `opcoes` é uma lista de [valor, texto]. */
export function selecao(
  d,
  { id, rotulo, valor = '', opcoes, caminho, conversao, ajuda, ...extra },
) {
  const idFinal = id ?? idDoCaminho(caminho);
  const controle = el(
    d,
    'select',
    { id: idFinal, name: idFinal, 'data-caminho': caminho, 'data-conversao': conversao, ...extra },
    ...opcoes.map(([v, texto]) => el(d, 'option', { value: v }, texto)),
  );
  controle.value = valor ?? '';
  return envolver(d, idFinal, rotulo, controle, ajuda);
}

export function caixa(d, { id, rotulo, marcada = false, caminho, conversao, ...extra }) {
  const idFinal = id ?? idDoCaminho(caminho);
  const controle = el(d, 'input', {
    type: 'checkbox',
    id: idFinal,
    name: idFinal,
    'data-caminho': caminho,
    'data-conversao': conversao,
    ...extra,
  });
  controle.checked = Boolean(marcada);
  return el(d, 'div', { class: 'campo caixa' }, controle, el(d, 'label', { for: idFinal }, rotulo));
}

/** Linha de status (role=status): avisos e erros das ações, lidos pelo leitor de tela. */
export function linhaDeStatus(d, id) {
  return el(d, 'p', { id, class: 'status', role: 'status', hidden: true });
}

export function mostrarStatus(linha, tipo, texto) {
  linha.className = `status ${tipo}`;
  linha.textContent = texto;
  linha.hidden = !texto;
}

export function botao(d, texto, { classe = null, ...extra } = {}, aoClicar = null) {
  const b = el(d, 'button', { type: 'button', class: classe, ...extra }, texto);
  if (aoClicar) b.addEventListener('click', aoClicar);
  return b;
}
