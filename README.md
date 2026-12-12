# Meu Treino

Aplicativo web progressivo (PWA) para organizar fichas de academia, registrar treinos e acompanhar a evolução do peso e de outras atividades físicas.

**Aplicação:** [Abrir Meu Treino](https://guilhermelevcovitz.github.io/meu-treino/)

## Funcionalidades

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

Na primeira abertura, o aplicativo solicita entrar ou criar uma conta. Enquanto a sessão estiver ativa, os dados são sincronizados automaticamente com o Supabase e podem ser acessados em outros dispositivos usando a mesma conta. Ao sair, o aplicativo retorna à tela de acesso. A nuvem mantém o estado atual dos dados, não um histórico completo de versões.

A sincronização não substitui uma cópia de segurança independente: uma exclusão ou alteração sincronizada também pode substituir os dados atuais na nuvem. Em **Configurações → Segurança dos dados (opcional)**, é possível baixar uma cópia JSON e restaurá-la posteriormente.

Quando o registro remoto não existe, o aplicativo preserva uma cópia local de segurança e tenta recuperar os dados locais na nuvem automaticamente.

## Instalação no Android

1. Abra [Meu Treino](https://guilhermelevcovitz.github.io/meu-treino/) no Google Chrome.
2. Abra o menu do navegador e selecione **Instalar app** ou **Adicionar à tela inicial**.
3. Abra o aplicativo pelo ícone instalado.

O modo offline utiliza os arquivos armazenados pelo Service Worker. Uma conexão é necessária para receber novas versões publicadas. Veja também [instruções para Android](docs/android.md).

## Desenvolvimento local

Requisitos: Node.js 22 ou superior e npm.

```bash
npm install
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
│   └── workflows/
│       └── e2e.yml
├── assets/
│   ├── css/
│   │   └── app.css
│   └── js/
│       └── app.js
├── docs/
│   └── android.md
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

O aplicativo é publicado pelo GitHub Pages a partir da branch `main`. O Service Worker recebe uma nova versão de cache quando os arquivos do app são atualizados.

O workflow de CI valida a estrutura e a sintaxe e executa os testes E2E no próprio código do commit, sem depender de a publicação do GitHub Pages já ter terminado.

## Tecnologias

- HTML, CSS e JavaScript.
- Progressive Web App (PWA), Web App Manifest e Service Worker.
- Armazenamento local do navegador (`localStorage`).
- Node.js e Playwright para validação e testes automatizados.

## Licença

Este repositório não contém um arquivo de licença. A publicação pública do código, por si só, não define permissões de reutilização.
