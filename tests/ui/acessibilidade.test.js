/** Verificações de acessibilidade por regras estruturais (RNF007). Não substituem teste com leitor de tela. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAplicacao } from '../helpers/dom.js';

const nomeAcessivel = (el) => (el.getAttribute('aria-label') ?? el.textContent).trim();

async function percorrer(t) {
  const telas = [];
  telas.push(['T1', t.document.body.innerHTML]);
  t.escolher('Cardiologia');
  t.digitarCid('R07.1');
  t.clicar('#btn-checklist');
  telas.push(['T2', t.document.body.innerHTML]);
  t.marcar('G1', 'G2', 'G3', 'G4');
  t.clicar('#btn-verificar');
  telas.push(['T3', t.document.body.innerHTML]);
  t.$('.bloco.pendencias .info').click();
  telas.push(['T4', t.document.body.innerHTML]);
}

test('[RNF007] todo campo de formulário tem rótulo associado (label[for] ou label envolvente)', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.digitarCid('R07.1');
  const verificarCampos = () => {
    for (const campo of t.$$('input, select')) {
      const rotulado = campo.closest('label') ?? (campo.id && t.$(`label[for="${campo.id}"]`));
      assert.ok(rotulado, `campo sem rótulo: ${campo.outerHTML}`);
    }
  };
  verificarCampos();
  t.clicar('#btn-checklist');
  verificarCampos();
});

test('[RNF007] todo botão tem nome acessível (texto ou aria-label) e nenhum elemento usa tabindex positivo', async () => {
  const t = await montarAplicacao();
  await percorrer(t);
  for (const botao of t.$$('button')) assert.ok(nomeAcessivel(botao).length > 0, botao.outerHTML);
  for (const el of t.$$('[tabindex]'))
    assert.ok(Number(el.getAttribute('tabindex')) <= 0, el.outerHTML);
});

test('[RNF007] cada tela tem um único título h2 recebendo o foco ao navegar (foco programático)', async () => {
  const t = await montarAplicacao();
  assert.equal(t.$$('main h2').length, 1);
  t.escolher('Cardiologia');
  t.digitarCid('R07.1');
  t.clicar('#btn-checklist');
  assert.equal(t.document.activeElement.id, 'titulo-checklist');
  t.marcar('G1');
  t.clicar('#btn-verificar');
  assert.equal(t.document.activeElement.id, 'titulo-relatorio');
  assert.equal(t.$$('main h2').length, 1);
});

/** Níveis de título na ordem do documento: a hierarquia não pode pular de h1 direto para h3. */
const niveisDeTitulo = (t) => t.$$('h1, h2, h3, h4').map((h) => Number(h.tagName[1]));

test('[RNF007,B-10] a página tem um único h1 (a marca) e, em cada tela, um h2 e títulos em ordem', async () => {
  const t = await montarAplicacao();
  const conferir = (tela) => {
    assert.equal(t.$$('h1').length, 1, `${tela}: um único h1`);
    assert.equal(t.$('h1').textContent, 'VIDA');
    assert.equal(t.$$('main h2').length, 1, `${tela}: um único h2`);
    const niveis = niveisDeTitulo(t);
    assert.equal(niveis[0], 1, `${tela}: o primeiro título é o h1`);
    niveis.slice(1).forEach((n, i) => {
      assert.ok(n - niveis[i] <= 1, `${tela}: salto de h${niveis[i]} para h${n}`);
    });
  };
  conferir('T1');
  t.escolher('Cardiologia');
  t.digitarCid('R07.1');
  t.clicar('#btn-checklist');
  conferir('T2');
  t.marcar('G1');
  t.clicar('#btn-verificar');
  conferir('T3');
});

test('[RNF007,M-08] mensagens dinâmicas usam regiões vivas (role=status) e o painel é um <dialog> aberto como modal e rotulado', async () => {
  const t = await montarAplicacao();
  assert.equal(t.$('#status-cid').getAttribute('role'), 'status');
  assert.equal(t.$('#status-cid').getAttribute('aria-live'), 'polite');
  const painel = t.$('#painel');
  assert.equal(
    painel.tagName,
    'DIALOG',
    'o <dialog> nativo traz o papel de diálogo e o modo modal',
  );
  assert.equal(painel.open, false, 'fechado até alguém pedir a fundamentação');
  t.escolher('Cardiologia');
  t.digitarCid('R07.1');
  t.clicar('#btn-checklist');
  t.marcar('G1', 'G2', 'G3', 'G4');
  t.clicar('#btn-verificar');
  assert.equal(t.$('.situacao').getAttribute('role'), 'status');
  const info = t.$('.bloco.pendencias .info');
  info.focus();
  info.click();
  assert.equal(painel.open, true);
  assert.equal(painel.abertoComoModal, true, 'aberto com showModal(), não com show() nem com open');
  assert.equal(t.document.activeElement.id, 'painel-fechar');
  assert.ok(
    painel.getAttribute('aria-labelledby') && t.$(`#${painel.getAttribute('aria-labelledby')}`),
  );
  t.clicar('#painel-fechar');
  assert.equal(t.document.activeElement, info, 'o foco retorna ao elemento que abriu o painel');
});

test('[RNF007] o estado não depende só de cor: pendências e selos têm texto explícito', async () => {
  const t = await montarAplicacao();
  t.escolher('Cardiologia');
  t.digitarCid('R07.1');
  t.clicar('#btn-checklist');
  t.marcar('G1', 'G2', 'G3', 'G4');
  t.clicar('#btn-verificar');
  assert.match(t.$('.situacao').textContent, /pendências/);
  assert.ok(
    t
      .$$('.bloco h3')
      .map((h) => h.textContent)
      .includes('Pendências'),
  );
});
