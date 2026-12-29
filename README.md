# Meu Treino

Aplicativo para organizar fichas de academia, registrar treinos, atividades e peso. Disponível como PWA no navegador e como app Android via Capacitor (branch `feat/app-android-capacitor`).

**Aplicação:** [Abrir Meu Treino](https://guilhermelevcovitz.github.io/meu-treino/)

## Funcionalidades

O app tem 4 abas: **Menu**, **Academia** (catálogo de exercícios, fichas e desempenho), **Atividades** (catálogo, registro e histórico) e **Peso** (registro, gráfico e histórico).

- Criação, edição, duplicação e arquivamento de fichas.
- Catálogo único de exercícios, compartilhado entre as fichas.
- Registro de séries, cargas e repetições.
- Histórico de treinos e comparação com desempenhos anteriores.
- Análise de volume e frequência de treino.
- Registro de corrida, caminhada, bicicleta, esportes e outras atividades.
- Controle e gráfico de evolução do peso.
- Tema claro e escuro.
- Funcionamento offline por meio de Service Worker.
- Exportação e restauração de backups em JSON.

## Privacidade e armazenamento

O aplicativo mantém uma cópia local dos dados no navegador, usando `localStorage`. Essa cópia permite abrir o app e continuar registrando treinos mesmo sem conexão; alterações pendentes são sincronizadas quando a conexão volta.

Na primeira abertura, o aplicativo solicita entrar ou criar uma conta. Enquanto a sessão estiver ativa, os dados são sincronizados automaticamente com o Supabase e podem ser acessados em outros dispositivos usando a mesma conta. Ao sair, o aplicativo retorna à tela de acesso. A nuvem mantém o estado atual e um histórico das últimas 20 versões por usuário, com validação de formato no servidor.

A sincronização não substitui uma cópia de segurança independente: uma exclusão ou alteração sincronizada também pode substituir os dados atuais na nuvem. Em **Configurações**, no painel único **Conta**, é possível baixar uma cópia JSON dos dados. A restauração de backup não fica exposta na interface atual.

Quando o registro remoto não existe, o aplicativo preserva uma cópia local de segurança e tenta recuperar os dados locais na nuvem automaticamente.

## Android

Há duas formas de usar no Android: o PWA instalável pelo Chrome e o app nativo via Capacitor, compilado no CI a partir da branch `feat/app-android-capacitor` (artefato `meu-treino-apk-teste`). Veja [instruções para Android](docs/android.md).

## Desenvolvimento local

Requisitos: Node.js 22 ou superior e npm.

```bash
npm ci
npm run dev
```

A aplicação ficará disponível em [http://127.0.0.1:4173](http://127.0.0.1:4173).

### Verificações e testes

```bash
npm run check
npm run test:e2e
```

Ou execute as duas etapas em sequência:

```bash
npm test
```

Os testes E2E usam Playwright e executam em Chromium, com projetos para desktop e emulação mobile (Pixel 7). O servidor local é iniciado automaticamente pela configuração do Playwright.

## Estrutura do repositório

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/
│   ├── dependabot.yml
│   ├── pull_request_template.md
│   └── workflows/
│       ├── e2e.yml
│       └── supabase-keepalive.yml
├── assets/
│   ├── css/
│   │   └── app.css
│   ├── img/
│   └── js/
│       ├── activities.js
│       ├── app.js
│       ├── charts.js
│       ├── cloud-sync.js
│       ├── core.js
│       ├── data-tools.js
│       └── ui.js
├── docs/
│   ├── android.md
│   ├── audits/
│   ├── environments.md
│   └── supabase-auth-database.md
├── supabase/
│   └── migrations/
├── scripts/
│   ├── serve.js
│   └── validate-project.js
├── tests/
│   └── app.spec.js
├── icon-192.png
├── icon-512.png
├── index.html
├── manifest.webmanifest
├── package.json
├── playwright.config.js
└── sw.js
```

## Publicação

O site/PWA é publicado pelo GitHub Pages a partir da branch `main`. O app Android é compilado no CI a partir da branch `feat/app-android-capacitor`, com o mesmo conteúdo web sincronizado para `www/`. O Service Worker recebe uma nova versão de cache quando os arquivos do app são atualizados.

O workflow de CI valida a estrutura e a sintaxe e executa os testes E2E no próprio código do commit, sem depender de a publicação do GitHub Pages já ter terminado.

## Tecnologias

- HTML, CSS e JavaScript (sem framework e sem etapa de build).
- Progressive Web App (PWA), Web App Manifest e Service Worker.
- Armazenamento local do navegador (`localStorage`), separado por conta.
- Supabase Auth e PostgreSQL (JSONB por usuário, com RLS) para conta e sincronização.
- Node.js e Playwright para validação e testes automatizados.

## Licença

Este repositório não contém um arquivo de licença. A publicação pública do código, por si só, não define permissões de reutilização.

## Desenvolvimento e ambientes

O fluxo de trabalho (branch, PR, CI e regras de proteção de dados) está em
[CONTRIBUTING.md](CONTRIBUTING.md). A estratégia de ambientes — local, QAS e
produção, sem conta de teste no ambiente oficial — está em
[docs/environments.md](docs/environments.md). Auditorias de código e de testes
ficam em [docs/audits/](docs/audits/).
