# Supabase Auth e sincronização do Meu Treino

## Estado do projeto

- Repositório: `guilhermelevcovitz/meu-treino`.
- Publicado a partir da branch `main` via GitHub Pages.
- Projeto Supabase: `Meu Treino`, região `sa-east-1` (São Paulo), ref `vqeyhoectwpkycmnkxix`.
- URL: `https://vqeyhoectwpkycmnkxix.supabase.co`.
- Banco: PostgreSQL 17.
- Tabela remota: `public.user_training_data`; RLS habilitado e políticas SELECT/INSERT/UPDATE limitadas a `auth.uid() = user_id`.
- Migrations versionadas em `supabase/migrations/`: criação da tabela, uso/keepalive, keepalive diário, histórico + validação de payload, exclusão de conta e endurecimento (`20261229190000_hardening.sql`).
- **A migration de endurecimento de 29/12/2026 está versionada, mas ainda pendente de aplicação** — aplicar primeiro no QAS e só depois em produção. Ela revoga grants anônimos diretos do keepalive, define `search_path` vazio nas funções privilegiadas, limita o payload e faz o servidor definir revisão/horário.
- Existe um projeto QAS separado (`meu-treino-qas`), com schema igual ao de produção; testes reais só nele, nunca com conta de teste em produção.
- O frontend usa somente a chave pública/publishable do projeto. Nenhuma chave `service_role` pode ser incluída nos assets públicos.

## Auditoria do aplicativo anterior

A aplicação é HTML/CSS/JavaScript estático publicado pelo GitHub Pages como PWA e empacotada como app Android via Capacitor a partir da branch `feat/app-android-capacitor`. A interface tem 4 abas (Menu, Academia, Atividades e Peso) e Configurações com painel único Conta. A persistência original é síncrona em `localStorage`, com a chave `meuTreinoDataV2` e recuperação de legado por `meuTreinoDataV1`.

O objeto `db` contém:

- `routines`: fichas e os exercícios associados;
- `sessions`: histórico de treinos, datas, séries, cargas e repetições;
- `exercises`: catálogo de exercícios;
- `activities`: cardio e outras atividades;
- `activityCatalog`: catálogo de modalidades;
- `weights`: registros de peso por data.

As fichas e sessões guardam referências por IDs. O backup JSON v3 usa o envelope `app: "Meu Treino"`, `version: 3` e `data: db`. O rascunho do treino em andamento é uma chave local separada e a preferência de tema também permanece no aparelho.

Como `saveDB()` é chamada de forma síncrona por vários fluxos da interface, ela não foi transformada numa chamada de rede assíncrona. Agora continua gravando primeiro no aparelho e, quando existe uma sessão autenticada, agenda a sincronização remota.

## Modelo do banco

A primeira versão usa uma linha JSONB por usuário em `public.user_training_data`. Essa abordagem preserva o formato existente e os IDs/referências do backup, reduzindo o risco de conversão prematura para várias tabelas relacionais.

Campos principais:

| Campo | Uso |
| --- | --- |
| `user_id` | Chave primária e referência a `auth.users(id)` |
| `payload` | Snapshot dos dados do aplicativo |
| `format_version` | Versão do formato |
| `revision` | Controle otimista de concorrência |
| `created_at`, `updated_at` | Datas de criação e atualização |

O JSONB é a primeira etapa. Tabelas normalizadas podem ser introduzidas futuramente quando consultas ou relatórios justificarem a mudança.

## Autenticação e segurança

O aplicativo oferece criação de conta, entrada por e-mail e senha, recuperação de senha e saída. A sessão é mantida pelo cliente oficial do Supabase. O fluxo do navegador usa PKCE, renovação automática de sessão e chave pública/publishable.

RLS está ativo na tabela. As políticas concedem SELECT, INSERT e UPDATE somente para a linha cujo `user_id` corresponde a `auth.uid()`. Não há permissão/política de DELETE para o cliente. O papel `anon` não tem permissões na tabela.

Os dados locais são separados por usuário depois da autenticação. Ao sair, a interface deixa de exibir os dados da conta e passa a mostrar uma estrutura local vazia; os dados daquela conta permanecem guardados na chave local específica e no banco remoto. O rascunho de treino também usa chave por conta, mantendo o treino em andamento fora da sincronização de cada digitação.

## Migração inicial do backup

No primeiro login, o aplicativo consulta a linha remota da conta:

1. Se a conta ainda não possui linha remota e há dados locais, a interface mostra um resumo e pede autorização antes do primeiro envio.
2. Se a pessoa confirma, o app preserva um backup de segurança local, envia o payload e grava a revisão inicial.
3. Se já existe uma linha remota e não há dados locais daquela conta, o app carrega a cópia remota.
4. Se há dados locais e remotos diferentes sem histórico suficiente para identificar qual versão é mais recente, o app não escolhe por conta própria. Exibe opções para carregar a nuvem ou substituir a nuvem pela cópia local após confirmação e cópia de segurança.
5. Baixar uma cópia JSON continua disponível em Configurações, no painel Conta. A restauração não fica exposta na interface atual.

O backup fornecido para esta migração é um arquivo privado do usuário. Seu conteúdo, metadados, contagens, IDs, cargas, repetições, notas e datas não são reproduzidos neste repositório. A conferência do conteúdo deve ser feita no próprio aplicativo, após autenticação, comparando o resumo apresentado com o arquivo original.

**O snapshot pessoal não foi incluído no repositório.** A tabela foi criada e verificada, mas permanece sem linhas até a primeira conta do aplicativo autenticar. O arquivo anexado à conversa não pode ser lido automaticamente pelo navegador do GitHub Pages. Se os mesmos dados já estiverem no armazenamento local do PWA, a migração inicial oferecerá o envio. Caso contrário, depois de entrar na conta, a restauração de backup não fica exposta na interface atual; o caminho é a migração inicial oferecida no primeiro login.

## Sincronização e conflitos

- A interface grava primeiro no armazenamento local para continuar funcionando offline.
- O snapshot da conta e um marcador de sincronização pendente ficam em `localStorage`.
- Gravações remotas são serializadas e usam `revision` como condição de atualização.
- Se outra sessão alterar a revisão antes da gravação, a atualização não encontra a revisão esperada e o app preserva os dois lados para resolução explícita.
- A sincronização pode ser tentada manualmente ou retomada quando a conexão volta.
- Erros de rede não apagam a cópia local.
- O Service Worker continua responsável apenas pelo cache dos arquivos da aplicação, não pelas mutações do banco.

## Configuração obrigatória no painel Supabase

Antes de testar criação de conta por e-mail:

1. Abra Authentication → URL Configuration.
2. Defina Site URL como `https://guilhermelevcovitz.github.io/meu-treino/`.
3. Adicione aos Redirect URLs o endereço `https://guilhermelevcovitz.github.io/meu-treino/**`.
4. Mantenha a confirmação de e-mail habilitada; depois de criar conta, abra o e-mail enviado pelo Supabase e confirme o endereço antes de entrar.

A URL de redirecionamento usada pelo app é calculada a partir da página atual. Para uma implantação sob outro domínio ou caminho, ajuste a lista de Redirect URLs antes do teste.

## Arquivos alterados para a integração

- `assets/js/cloud-sync.js`: cliente Supabase, autenticação, isolamento local por conta, migração inicial, sincronização com revisão otimista e resolução de conflitos.
- `assets/js/app.js`: mantém `saveDB()` síncrona e usa chaves por conta para dados e rascunhos quando autenticado.
- `index.html`: painel de conta, entrada/criação de conta, recuperação de senha e controles de sincronização.
- `assets/css/app.css`: estilos responsivos do painel.
- `sw.js`: nova versão de cache e inclusão do módulo de sincronização.
- `manifest.webmanifest`: versão do asset de ícone.
- `scripts/validate-project.js`: valida a existência e o cache do novo módulo.
- `tests/app.spec.js`: regressão do painel e preservação dos dados locais.
- `supabase/migrations/20261212013958_create_user_training_data.sql`: definição versionada correspondente à migração aplicada.
- `docs/supabase-auth-database.md`: arquitetura e instruções de configuração.

## Estado atual e pendências

- Autenticação, sincronização, histórico do servidor (últimas 20 versões), validação de payload e exclusão de conta já estão em uso.
- Configurações de Auth no painel (confirmação de e-mail, redirect URLs, rate limits, SMTP) não estão versionadas no repo; conferir no painel antes de abrir cadastro ao público, junto com CAPTCHA.
- Pendente: aplicar `20261229190000_hardening.sql` no QAS, validar e só depois aplicar em produção.
- Edge cases 30/12/2026: limites de domínio no cliente/normalizador e migration `20261230210000_edge_case_limits.sql` versionada para o servidor recusar nomes, datas e números absurdos; aplicar no QAS, rodar `node scripts/test-qas.mjs` e só depois aplicar em produção.
- Nunca testar exclusão de conta em produção; validação só com conta descartável no QAS.

## Login com Google (código pronto, falta credencial)

O app já tem o botão "Continuar com Google" (`signInWithOAuth`, provedor
`google`), deep link Android `br.com.meutreino.app://auth-callback`
(intent-filter no manifesto da branch Android, plugins `@capacitor/browser`
e `@capacitor/app`, troca do código PKCE por sessão no retorno). Para ligar:

1. Google Cloud Console → APIs e serviços → Credenciais → criar ID do
   cliente OAuth do tipo "Aplicativo da Web". URIs de redirecionamento
   autorizados: `https://vqeyhoectwpkycmnkxix.supabase.co/auth/v1/callback`
   (produção) e `https://thigngjkmpyulfaujguk.supabase.co/auth/v1/callback`
   (QAS). Configurar a tela de consentimento OAuth se ainda não existir.
2. Supabase (produção e QAS) → Authentication → Providers → Google: ativar e
   colar Client ID e Client Secret da credencial criada.
3. Supabase → Authentication → URL Configuration → Redirect URLs: adicionar
   `br.com.meutreino.app://auth-callback` nos dois projetos.
4. Testar no site e no APK. Sem os passos 1–3 o botão retorna erro do
   provedor; e-mail/senha continuam funcionando normalmente.
