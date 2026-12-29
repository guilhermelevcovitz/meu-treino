# Meu Treino no Android

Há duas formas de usar o app no Android:

## 1. App nativo (Capacitor)

- Código na branch `feat/app-android-capacitor`; o site na `main` permanece intacto.
- O conteúdo web é sincronizado para `www/` por `scripts/sync-www.mjs` e empacotado com Capacitor (`appId` `br.com.meutreino.app`).
- A compilação é feita no CI do GitHub (workflow `android-apk.yml`), gerando o artefato `meu-treino-apk-teste` com `app-debug.apk`. Baixar exige login no GitHub: Actions → workflow Android → Artifacts → `meu-treino-apk-teste`, extrair e instalar por cima da versão anterior para preservar os dados.
- É um APK de teste (debug), ainda sem assinatura definitiva de loja. Antes da Play Store faltam: assinatura com backup da chave, conta de desenvolvedor e teste fechado.
- Backup automático do Android está desligado (`android:allowBackup="false"`), para não copiar sessão e dados da WebView.
- Pendências conhecidas: botão voltar do Android dentro de ficha/treino, deep link dos e-mails de confirmação/recuperação abrindo no app e splash.

## 2. PWA pelo Chrome

1. Abra https://guilhermelevcovitz.github.io/meu-treino/ no Google Chrome.
2. Abra o menu ⋮ do navegador.
3. Selecione **Instalar app** ou **Adicionar à tela inicial**.
4. Confirme e abra o app pelo ícone criado.

Quando uma nova versão for publicada, feche completamente o aplicativo e abra-o novamente para carregar a versão atualizada. O navegador também precisa se conectar à internet para receber os novos arquivos.

## Proteção dos dados

Os registros ficam no aparelho e são sincronizados automaticamente com a sua conta no Supabase quando há internet, podendo ser acessados em outros dispositivos. Mesmo assim, baixe periodicamente uma cópia em **Configurações**, no painel **Conta**, e guarde o arquivo JSON em outro local.
