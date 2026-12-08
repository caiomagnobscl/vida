# ADR-10 — Servidor Node.js com banco SQLite: catálogo no banco, área de gestão e estatística anônima

| Campo | Valor |
|---|---|
| Situação | Aceita na v0.5.0 (opção B do P4) |
| Data | 20/11/2026 |
| Substitui | ADR-02 (aplicação estática sem backend) e ADR-06 (execução em servidor estático) |
| Altera | ADR-01 (onde o catálogo fica), ADR-07 (o que a página pode enviar) |
| Requisitos | RF011, RNF003, RNF004, RNF006, PB12; STK04 e STK07; RST01 |

## Contexto

Até o P3, o VIDA era uma página estática (ADR-02). O catálogo de regras era um arquivo JSON editado à mão e
validado pelo esquema (ADR-01), e a página era aberta em qualquer servidor estático (ADR-06). O próprio P3
registrou as consequências negativas dessa escolha:

- **Sem perfis e sem histórico.** O UC-05 não tinha tela: para mudar uma regra era preciso editar o arquivo e
  rodar a validação. Nada registrava quem mudou o quê. A validação das regras provisórias (GAS-01 e GAS-02,
  questão Q05) dependia de quem tivesse acesso ao repositório.
- **Sem painel.** O PB12 (painel de completude para o gestor, STK04) estava condicionado a uma "nova decisão de
  arquitetura" (P1, PB12).

Para o P4, a equipe comparou três opções:

| Opção | O que guarda | Situação |
|---|---|---|
| A | Só o catálogo no banco, sem painel | Descartada: resolve o UC-05, mas não entrega valor ao gestor |
| **B** | **Catálogo no banco com tela do mantenedor, mais estatística anônima e painel do gestor** | **Escolhida** |
| C | Prontuário: paciente, exames já feitos e histórico | Descartada: dado pessoal sensível (LGPD, art. 11), contra RST01 e RNF004; exigiria login do profissional e integração com e-SUS (D03) |

## Decisão

1. **Servidor próprio em Node.js 22.13 ou mais novo, só com módulos nativos.** O servidor usa `node:http`,
   `node:sqlite` e `node:crypto`. Não há pacote para instalar: na pasta do projeto, basta `npm start`. Ele serve
   os arquivos de `src/` e a API em `/api/*`.
2. **Banco SQLite num arquivo** (`servidor/dados/vida.db`, fora do Git). O esquema está em
   `servidor/banco/schema.sql`. A versão do esquema fica em `PRAGMA user_version`: uma mudança futura entra como
   nova etapa de migração, sem apagar dados.
3. **O catálogo vai para o banco, normalizado.** As tabelas são `protocolo`, `versao_catalogo`, `especialidade`,
   `cid_generico`, `regra`, `criterio_cid`, `grupo_exigencias` e `exigencia`.
   - Cada versão é um retrato completo e passa por `RASCUNHO → PUBLICADA → ARQUIVADA`.
   - O JSON do ADR-01 continua sendo o contrato. `GET /api/catalogo` devolve o mesmo JSON do arquivo, e o mesmo
     esquema (`src/js/models/esquema-catalogo.js`) valida o catálogo no navegador e no servidor.
   - O catálogo piloto 1.1.0 entra como carga inicial: `servidor/banco/catalogo-inicial.json`.
4. **Dois perfis com login.**
   - **MANTENEDOR**: cria, edita e salva o rascunho. Publicar exige outra pessoa mantenedora, que não tenha sido
     a última a alterar o rascunho (dupla conferência).
   - **GESTOR**: vê o painel.
   - O profissional da APS continua sem login (RNF001).
5. **Estatística anônima (PB12).**
   - A cada clique em "Verificar", o navegador envia só:
     `{ rodada, versaoCatalogo, especialidade, regras, situacao, achados: [{ tipo, exigencia }] }`.
     A `rodada` é um número aleatório (UUID v4) que junta as verificações do mesmo encaminhamento.
   - Não vão o CID, o texto digitado nem a identificação do paciente ou do profissional.
   - O servidor recusa campo a mais, confere cada código com a versão do catálogo e guarda só o dia (sem hora).
6. **Segurança mínima de um sistema com login.**
   - Senha com `scrypt` e sal aleatório.
   - Sessão em cookie `HttpOnly; SameSite=Strict`, com validade de 8 h; o banco guarda só o SHA-256 do token.
   - A mesma mensagem para login inexistente e senha errada. Depois de 5 tentativas erradas em 15 min, o login
     fica recusado até a janela passar. Limite de 120 resumos por minuto por endereço.
   - Conferência de origem (CSRF) nos pedidos que mudam dados. Corpo só em JSON, com tamanho máximo.
   - CSP também por cabeçalho, com `frame-ancestors 'none'`.

## Padrões de projeto

| Padrão | Onde | Por quê |
|---|---|---|
| Camadas: http → serviços → repositórios → banco | `servidor/` | Cada camada só conhece a de baixo. Verificado por `tests/architecture/dependencias.test.js` |
| Repository | `servidor/repositorios/` | Os serviços não escrevem SQL. Cada camada é testada sozinha |
| Data Mapper | `RepositorioCatalogo` (JSON ↔ tabelas) | O JSON do ADR-01 continua o contrato. Exportar uma versão devolve exatamente o JSON importado (teste de ida e volta) |
| Service Layer | `servidor/servicos/` | Versões, dupla conferência e painel ficam num lugar só, sem HTTP |
| Observer | `ControladorVerificacao.assinar()` → `RegistroAnonimo` | O verificador não sabe que existe estatística (mantém MOD-08). Falha no envio não muda o relatório |
| Factory (já existia) | `CatalogoDeRegras.deObjeto()` | O mesmo catálogo validado serve o navegador e o servidor |
| MVC (ADR-03) | `controlador-gestao.js`, `views/gestao/*`, `app-gestao.js` | A área de gestão segue as mesmas camadas do verificador |

O banco também garante as regras do negócio, além da aplicação:

- No máximo uma versão publicada e um rascunho (índices únicos parciais).
- Versão publicada ou arquivada não muda (gatilhos em todas as tabelas do catálogo).
- `publicada_por <> atualizada_por` (dupla conferência).
- Exigências de um grupo com o mesmo caráter (RN06).
- Página do protocolo sempre positiva (RNF006).

## Alternativas consideradas

- **Express com better-sqlite3 ou Prisma.** São pacotes a instalar, e o better-sqlite3 compila código nativo
  (problema comum no Windows). Isso aumenta a superfície de ataque, e `node:sqlite` resolve o mesmo problema.
- **PostgreSQL ou MySQL.** Exigem um servidor de banco separado para instalar e configurar, o que é
  desproporcional para o MVP. O SQL usado é padrão, então migrar depois é viável.
- **Banco no navegador (IndexedDB).** Não é compartilhado entre pessoas, então não serve para painel nem para
  dupla conferência, e viola o ADR-07.
- **Documento JSON por versão, num banco NoSQL ou numa coluna de texto.** É mais simples, mas perde as garantias
  do banco (chaves estrangeiras, CHECK, gatilhos) e as consultas do painel.

## Consequências

**Positivas**

- O UC-05 ganha tela (`gestao.html`), com os problemas do esquema mostrados enquanto se edita. A dupla
  conferência é garantida pela aplicação e pelo banco.
- Há histórico de versões: quem alterou, quem publicou e quando.
- Regra nova ou especialidade nova entra sem mudar código (OBJ02; caso de teste CT10).
- O gestor tem o painel do PB12: pendências mais frequentes, encaminhamentos corrigidos antes do envio e cobertura
  do catálogo. Tudo isso sem dado pessoal.

**Negativas e limites**

- **Precisa do servidor do VIDA.** O verificador não abre mais num servidor estático qualquer (Live Server): é
  preciso rodar `npm start`, com Node.js 22.13 ou mais novo.
- **Aviso de módulo experimental.** `node:sqlite` ainda é marcado como experimental no Node 22 e 24. O aviso é
  suprimido no `npm start`.
- **Contas de demonstração inseguras para uso real.** As contas têm nomes fictícios (D03) e uma senha conhecida,
  que está no README. Servem só para uso local. Antes de qualquer uso real, é preciso criar contas próprias (o MVP
  não tem tela de cadastro) e servir por HTTPS.
- **Envio sem garantia.** Se o envio do resumo falhar, o relatório sai normalmente, mas aquela verificação não
  entra na estatística.
- **Rodada perdida ao recarregar.** A rodada não sobrevive a F5, porque recarregar começa outro encaminhamento.
  Nesse caso, o painel conta o mesmo encaminhamento duas vezes.

## O que muda nos documentos (P4)

| Documento | Item | Mudança |
|---|---|---|
| P1 | §4.3 Escopo do MVP | PB12 (painel) entra no escopo. A tela do UC-05 também |
| P1 | RNF004 | Nova redação: "O verificador não exige login e não armazena o encaminhamento. O único dado transmitido é um resumo anônimo com campos fechados (códigos do catálogo, situação e dia), sem CID, texto digitado ou identificação". Nova métrica: 0 requisições com CID ou identificação (CT14 e `tests/architecture/privacidade.test.js`) |
| P1 | Dados D04 | O estado do encaminhamento continua só na memória. Incluir o resumo anônimo como novo dado, sem identificação |
| P1 | Decisão D08 | Substituída por uma nova decisão (D10): servidor com banco SQLite (este ADR) |
| P1 | PB01 e PB12 | PB01: catálogo versionado no banco. PB12: implementado |
| P2 | Atores e UC | Novo ator **Gestor** e novo UC-06 "Consultar painel de completude". O UC-05 passa a ter tela e publicação com dupla conferência (`docs/modelos/14_seq_uc05.puml`; painel em `docs/modelos/14b_seq_uc06.puml`) |
| P2 | MOD-01 | Continua valendo: o encaminhamento não é persistido. Acrescentar que o `RegistroAnonimo` envia só o resumo |
| P2 e P3 | Arquitetura | Componentes com servidor e banco (`docs/modelos/18_c4.puml`), contêineres (`docs/modelos/21_c2_containers.puml`) e modelo relacional (`docs/modelos/23_modelo_relacional.puml`) |
| P3 | ADR-02 e ADR-06 | Situação: "Substituída (ADR-10)" |
| P3 | ADR-01 e ADR-07 | ADR-01 continua (regras como dados), mas com armazenamento no banco. ADR-07: `fetch` só nas duas raízes de composição, e a CSP também vai por cabeçalho |
| P3 | Testes | Novos casos CT10–CT14 (`tests/acceptance/gestao-e-estatistica.test.js`) e testes do servidor (`tests/servidor/`) |
