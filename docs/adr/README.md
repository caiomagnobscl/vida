# Decisões de arquitetura (ADR)

As decisões ADR-01 a ADR-09 estão descritas no P3 (tabela de ADRs). O ADR-10 está neste repositório porque é a
decisão do P4. A coluna "Situação" já considera o ADR-10.

| ADR | Decisão | Situação |
|---|---|---|
| ADR-01 | Regras do protocolo como dados: catálogo JSON validado por esquema | Aceita. O JSON e o esquema continuam sendo o contrato; o armazenamento passou para o banco (ADR-10) |
| ADR-02 | Aplicação web estática no navegador, sem backend nem persistência | **Substituída pelo ADR-10** |
| ADR-03 | Arquitetura em camadas no padrão MVC (models, views, controllers) | Aceita. Vale também para a área de gestão |
| ADR-04 | JavaScript com módulos ES, sem framework de UI e sem bundler | Aceita. O servidor também não usa pacotes |
| ADR-05 | Qualidade por testes automatizados locais (node:test + jsdom), sem CI | Aceita |
| ADR-06 | Execução local com `src/` em qualquer servidor estático | **Substituída pelo ADR-10** (`npm start`) |
| ADR-07 | CSP restritiva; proibição de armazenamento, rede de dados e HTML injetado | Aceita, com ajuste do ADR-10: `fetch` só em `main.js` e `gestao.js`, e a CSP também vai por cabeçalho |
| ADR-08 | Situação de validação das regras (PROVISORIA ou VALIDADA) no catálogo 1.1.0 | Aceita. A validação agora é feita pela tela do mantenedor |
| ADR-09 | Interface: `<dialog>` nativo, histórico do navegador e descarte de clique residual | Aceita |
| [ADR-10](ADR-10-servidor-e-banco.md) | Servidor Node.js com SQLite: catálogo no banco, área de gestão e estatística anônima | Aceita (v0.5.0) |
