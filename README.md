# VIDA — Verificador Inteligente de Dados Assistenciais

Checklist inteligente que valida a completude de encaminhamentos médicos antes do envio à regulação do SUS,
com base em protocolos oficiais (piloto: Cardiologia e Gastroenterologia; Protocolo de Acesso SES-SE/SMS Aracaju,
4ª ed., 2025). Projeto Integrador — COMP0503/UFS, equipe P2602.

Versão **0.5.0** (P4, opção B): o verificador continua sem login e sem dado de paciente. A equipe ganhou um
servidor com banco de dados, uma área de gestão do catálogo de regras e um painel de completude para o gestor.
A decisão está em [`docs/adr/ADR-10-servidor-e-banco.md`](docs/adr/ADR-10-servidor-e-banco.md).

## O que tem

| Parte | Quem usa | Endereço | O que faz |
|---|---|---|---|
| Verificador | Profissional da APS (sem login) | `/` | Especialidade e CID → checklist → relatório de pendências com a fundamentação do protocolo (T1–T4). O encaminhamento fica só na memória da página |
| Área de gestão | Mantenedor do catálogo | `/gestao.html` | Versões do catálogo; rascunho editável com validação na hora; publicação por outra pessoa mantenedora (dupla conferência) |
| Painel | Gestor | `/gestao.html` | Pendências mais frequentes, encaminhamentos corrigidos antes do envio e cobertura do catálogo. Só dados anônimos |

## Como rodar

Precisa só do **Node.js 22.13 ou mais novo** (`node --version` mostra a versão; a LTS de
[nodejs.org](https://nodejs.org) serve). O servidor não usa nenhum pacote: não é preciso `npm install` para
rodar.

Na pasta do projeto, execute:

```bash
npm start
```

Depois, abra no navegador:

- Verificador: <http://127.0.0.1:3000/>
- Área de gestão: <http://127.0.0.1:3000/gestao.html>

Na primeira execução, o servidor cria o banco `servidor/dados/vida.db`, carrega e publica o catálogo piloto
1.1.0 e cria as contas de demonstração. Para parar, use `Ctrl+C`. Para recomeçar do zero, pare o servidor e
apague `servidor/dados/vida.db`.

### Contas de demonstração

As contas são **fictícias** (D03) e servem só para uso local. Todas usam a senha `vida-demo-2026`.

| Login | Perfil | Para testar |
|---|---|---|
| `ana` | Mantenedora | Criar e editar o rascunho |
| `bruno` | Mantenedor | Publicar o rascunho da ana (dupla conferência) |
| `carla` | Gestora | Painel de completude |

### Roteiro rápido de demonstração

1. **Verificador.** Escolha Cardiologia e a indicação R07.1 e clique em "Ver checklist". Marque as quatro
   exigências gerais obrigatórias (quadro clínico, hipótese diagnóstica, CID/CIAP e requisição legível) e clique
   em "Verificar completude": o relatório mostra o ECG pendente. Clique em "Corrigir agora", marque o ECG e
   verifique de novo.
2. **Gestão, como ana.** Crie o rascunho 1.2.0 e abra a regra GAS-01. Troque o modo para "Todos os itens" e a
   situação para "Validada com a regulação". Preencha "Validada por" e salve. Tente publicar: é recusado, porque a
   última alteração foi dela.
3. **Gestão, como bruno.** Clique em Sair e entre como bruno. Abra o rascunho 1.2.0 e publique. Depois, abra de
   novo o verificador: o rodapé mostra "catálogo v1.2.0".
4. **Gestão, como carla.** O painel mostra as verificações feitas no passo 1, contadas como um único
   encaminhamento, que teve pendência e foi corrigido antes do envio.

### Configuração (opcional)

| Variável | Padrão | Para quê |
|---|---|---|
| `PORTA` | `3000` | Porta HTTP |
| `HOST` | `127.0.0.1` | Endereço de escuta. O padrão só aceita acesso do próprio computador |
| `BANCO` | `servidor/dados/vida.db` | Arquivo do banco |

Exemplo para trocar a porta:

- Linux ou macOS: `PORTA=3001 npm start`
- PowerShell (Windows): `$env:PORTA=3001; npm start`

> O verificador não abre mais em um servidor estático qualquer, como o Live Server: o catálogo vem da API
> (`/api/catalogo`). Use `npm start`.

Para conferir um arquivo de catálogo pelo terminal, com o mesmo esquema do navegador e do servidor, use
`npm run validar:catalogo`. Sem argumento, o comando valida a carga inicial. Para outro arquivo, use
`npm run validar:catalogo -- outro.json`.

Para conferir os diagramas de `docs/modelos`, há dois comandos. `npm run conferir:modelos` confere os modelos
entre si e a matriz de rastreabilidade do P2. `npm run conferir:codigo` confere se as classes, operações e
atributos do modelo existem no código.

## Como testar

```bash
cd tests
npm install     # só o jsdom, usado nos testes de tela
npm test
```

São 365 testes, organizados assim:

| Pasta | Testes | O que cobre |
|---|---:|---|
| `tests/unit` | 88 | Model: CID, catálogo, esquema, motor de regras, relatório, resumo anônimo, edição do catálogo |
| `tests/integration` | 43 | Controladores, avisos de regra, limites, Observer do registro anônimo, controlador da gestão e `validar:catalogo` |
| `tests/ui` | 107 | Telas em jsdom: verificador (T1–T4, histórico, diálogo, acessibilidade) e área de gestão contra o servidor de teste |
| `tests/acceptance` | 14 | CT01–CT09 do P2 e CT10–CT14 do P4 (especialidade nova, regra validada, dupla conferência, painel, nenhum CID enviado) |
| `tests/servidor` | 74 | Banco (restrições e gatilhos), repositórios, serviços, autenticação, API HTTP e inicialização |
| `tests/architecture` | 17 | Camadas do MVC e do servidor, ausência de ciclos, só módulos nativos e regras de privacidade |
| `tests/quality` | 22 | Contraste (WCAG AA), páginas sem JavaScript, reflow, determinismo e desempenho (inclusive painel com 5.000 verificações) |

Outros comandos, também na pasta `tests`:

- `npm run cobertura`: cobertura de `src/` e `servidor/`. Na v0.5.0: 99,8% das linhas e 96,0% dos ramos.
- `npm run e2e`: 5 testes no Chromium real (fluxo completo, diálogo modal, reflow a 320 px e gestão inteira).
  São opcionais. Antes, instale o Playwright e o Chromium:
  `npm install --no-save playwright && npx playwright install chromium`. Sem eles, os testes aparecem como
  "skipped".

## Estrutura

```
package.json            npm start (sem dependências)
src/                    o que o navegador recebe
  index.html            verificador (T1–T4)
  gestao.html           área de gestão
  css/                  estilos (cores com contraste verificado)
  js/models/            Model: regras, catálogo, esquema, resumo anônimo, edição do catálogo
  js/controllers/       Controller: verificação, registro anônimo (Observer), gestão
  js/views/             View: telas do verificador e views/gestao/ (login, versões, editor, painel)
  js/main.js, gestao.js raízes de composição (únicos módulos com fetch)
servidor/
  iniciar.js            ponto de entrada (npm start)
  aplicacao.js          liga banco, repositórios, serviços e HTTP
  banco/                schema.sql, conexão/migração e catalogo-inicial.json (catálogo piloto 1.1.0)
  repositorios/         SQL (Repository e Data Mapper)
  servicos/             casos de uso: catálogo, verificações/painel, autenticação
  http/                 rotas da API, segurança HTTP e arquivos estáticos
  dados/                banco local (criado na primeira execução; fora do Git)
ferramentas/            validar-catalogo.js, conferir-modelos.js e conferir-modelo-codigo.js
tests/                  testes automatizados (node:test + jsdom; e2e opcional com Playwright)
docs/adr/               ADR-10
docs/modelos/           diagramas PlantUML (com PNG) do P2 v1.2 (01 a 18 e 14b) e do P3 v1.2 (19 a 23)
```

## API

| Método e caminho | Acesso | Uso |
|---|---|---|
| `GET /api/catalogo` | público | Catálogo publicado (o mesmo JSON do ADR-01) |
| `POST /api/verificacoes` | público | Resumo anônimo de uma verificação |
| `GET`, `POST`, `DELETE /api/sessao` | público | Sessão atual, login e logout |
| `GET`, `POST /api/versoes` | mantenedor | Listar versões e criar rascunho |
| `GET`, `PUT`, `DELETE /api/versoes/:id` | mantenedor | Abrir, salvar e descartar o rascunho |
| `POST /api/versoes/:id/publicar` | mantenedor | Publicar (outra pessoa mantenedora) |
| `GET /api/painel?de=&ate=&especialidade=` | gestor | Dados do painel (padrão: últimos 30 dias) |

## Privacidade (RNF004) e segurança

- **O verificador não guarda o encaminhamento.** Não usa armazenamento do navegador nem cookie, e recarregar a
  página recomeça do zero.
- **A cada verificação, sai só o resumo anônimo.** Ele leva a rodada aleatória, a versão do catálogo, a
  especialidade, os códigos das regras aplicadas, a situação e os códigos das exigências pendentes. Não vão o CID,
  o texto digitado nem a identificação de paciente ou de profissional.
- **O servidor confere o resumo.** Ele recusa qualquer campo a mais, confere cada código com o catálogo e guarda
  só o dia, sem a hora. Os testes `tests/architecture/privacidade.test.js` e CT14 verificam isso, inclusive as
  colunas do banco.
- **Senhas e sessões.** A senha é guardada com `scrypt` e sal. A sessão fica num cookie `HttpOnly` e
  `SameSite=Strict`, válido por 8 h, e o banco guarda só o hash do token. Há limite de tentativas de login e de
  envios.
- **Proteções HTTP.** Conferência de origem nos pedidos que mudam dados, corpo só em JSON com tamanho máximo, e
  CSP por cabeçalho e por `<meta>`.
- **Dados sintéticos.** Todos os dados são sintéticos ou públicos (RST01). As contas de demonstração têm senha
  conhecida e não servem para uso real: um uso real precisaria de contas próprias e HTTPS (ver o ADR-10).
