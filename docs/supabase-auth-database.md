# Migração para Supabase Auth e PostgreSQL

## Objetivo

Adicionar login individual e cópia remota dos dados sem substituir de uma vez a estrutura atual do Meu Treino, sem publicar mudanças na `main` e sem descartar os dados locais.

## Auditoria da versão atual

A versão auditada está na branch `main` no commit `55e140c9d3e20b93499a7e19e80c55a4c32047dc`.

O estado atual do app é:

- Aplicação estática HTML/CSS/JavaScript publicada pelo GitHub Pages.
- PWA com Web App Manifest e Service Worker.
- Persistência principal em `localStorage`, sob a chave `meuTreinoDataV2`.
- Migração legada: na ausência de V2, o início do app tenta recuperar `meuTreinoDataV1`, normaliza os dados e grava a estrutura atual em V2.
- O objeto `db` contém `routines`, `sessions`, `exercises`, `activities`, `activityCatalog` e `weights`.
- Fichas referenciam exercícios do catálogo por ID. Sessões históricas guardam `routineId`, `exerciseId`, nome e séries/cargas/repetições.
- Rascunho de treino em andamento é persistido separadamente em `meuTreinoWorkoutDraftV1`.
- Preferência de tema e metadados do lembrete de backup também ficam em chaves locais próprias.
- Backup JSON usa envelope `app: "Meu Treino"`, `version: 3` e `data: db`. A restauração substitui os dados em memória/localStorage após confirmação.
- `saveDB()` é síncrona e chamada por diversos fluxos de gravação. Alterá-la diretamente para uma chamada de rede assíncrona quebraria contratos implícitos das telas.
- O Service Worker faz cache dos assets do próprio domínio; ele não oferece uma fila de gravações nem sincronização offline com um servidor externo.
- Os testes existentes usam Playwright em Chromium desktop e mobile e cobrem navegação, fichas, exercícios, histórico, atividades, peso, rascunhos, backup, tema e calendário. Ainda não há testes de autenticação, isolamento entre contas ou conflitos de sincronização.

## Decisão inicial de arquitetura

A primeira versão remota usará **uma linha JSONB por usuário** em `public.user_training_data`, definida em `supabase/migrations/20261211000100_create_user_training_data.sql`.

Essa decisão é intencional e reduz o risco da primeira migração:

1. Mantém o formato de objeto que as telas já consomem.
2. Preserva IDs e referências existentes sem conversões prematuras.
3. Permite introduzir uma camada de persistência e sincronização antes de normalizar o modelo em várias tabelas.
4. Mantém os dados separados por `user_id` e protegidos por RLS.
5. Inclui `revision` para detectar escritas concorrentes, em vez de sobrescrever silenciosamente alterações feitas em outro dispositivo.

O JSONB é um ponto de partida, não uma afirmação de que todas as consultas futuras devam permanecer nesse formato. A normalização em tabelas próprias pode ser avaliada quando houver necessidade real de consultas, relatórios ou integrações diretamente no PostgreSQL.

## Conteúdo do documento

O campo `payload` preservará a estrutura atual:

| Propriedade | Conteúdo |
| --- | --- |
| `routines` | Fichas, exercícios associados, ordem e estado de arquivamento |
| `sessions` | Histórico de sessões, datas, exercícios realizados e séries |
| `exercises` | Catálogo global de exercícios do usuário |
| `activities` | Histórico de cardio e outras atividades |
| `activityCatalog` | Catálogo de modalidades |
| `weights` | Registros de peso indexados por data |

O banco não receberá rascunho em andamento nem preferência de tema nesta etapa. O rascunho permanece local para evitar sincronizar cada digitação e para que uma falha de conexão não interrompa um treino.

## Regras de segurança

- Supabase Auth identifica a conta e fornece a sessão.
- A tabela tem RLS habilitado.
- As políticas permitem SELECT, INSERT e UPDATE somente quando `auth.uid() = user_id`.
- O papel `anon` não recebe permissões nessa tabela.
- O cliente web usará somente a chave pública/publishable do projeto. A chave `service_role` ou qualquer segredo administrativo nunca poderá entrar no HTML, JavaScript, GitHub Pages ou armazenamento do navegador.
- Nenhum fluxo de aplicação deve confiar em `user_metadata` para decidir autorização.
- O isolamento deve ser testado usando duas contas reais distintas, além dos testes automatizados.

## Estratégia de migração de dados

1. Exportar um backup JSON local antes da primeira sincronização.
2. Autenticar o usuário e obter seu ID estável do Supabase Auth.
3. Buscar a linha remota daquele usuário.
4. Se ainda não existir linha remota, detectar os dados locais V2 ou, como fallback, recuperar V1 pelo normalizador atual.
5. Mostrar um resumo do que será enviado e pedir confirmação explícita.
6. Inserir a cópia inicial e ler novamente a linha para conferir versão, revisão e contagens.
7. Manter V1, V2 e o backup original intactos durante o período de validação.
8. Se já existir dado remoto e também houver dados locais legados, nunca escolher um lado nem sobrescrever automaticamente. Oferecer uma decisão explícita e preservar um backup antes de qualquer substituição.

## Estratégia de gravação e sincronização

A adaptação deve manter `saveDB()` como ponto de entrada síncrono para a interface, mas separar responsabilidades:

- Primeiro, gravar localmente para que a interface continue responsiva.
- Marcar a cópia remota como pendente e persistir a fila de sincronização em armazenamento durável apropriado (preferencialmente IndexedDB).
- Serializar gravações remotas para evitar reordenação.
- Atualizar a linha apenas com a revisão que o cliente leu anteriormente; incrementar `revision` em cada gravação aceita.
- Se a revisão remota tiver mudado, declarar conflito, preservar a cópia local pendente e não sobrescrever a versão remota.
- Permitir resolver conflito carregando a versão remota ou substituindo-a após confirmação e backup.
- Retomar sincronização ao recuperar a conectividade e ao reabrir o app.

O Service Worker continuará responsável pelo cache de recursos; não será usado como banco de dados ou como fila de mutações.

## Arquivos e fluxos que exigirão revisão na implementação

- `assets/js/app.js`: inicialização, carregamento, `saveDB()`, rascunhos, criação/edição/exclusão de fichas, exercícios, sessões, atividades e peso, backup/restauração e logout.
- `index.html`: tela de autenticação, estados de carregamento/sincronização e ações de conta.
- `assets/css/app.css`: layout responsivo e acessibilidade da tela de autenticação/estados.
- `sw.js` e `manifest.webmanifest`: versão de cache e disponibilidade dos arquivos necessários no modo offline.
- `tests/app.spec.js`: regressão dos fluxos atuais e novos testes de autenticação, isolamento, migração, sincronização e conflito.
- `package.json` e workflow: dependências e verificações para o cliente Supabase, caso a integração use pacote local.

## Matriz mínima de testes antes da publicação

- Todos os testes E2E existentes, em desktop e mobile.
- Primeira autenticação com dados V2 locais e sem dados locais.
- Recuperação do legado V1 sem perda de rotinas e sessões.
- Carregamento de conta que já possui uma cópia remota.
- Duas contas no mesmo navegador, alternando login/logout sem vazamento de dados.
- Tentativas de SELECT/INSERT/UPDATE de uma conta sobre dados de outra (RLS).
- Backup e restauração com e sem sessão autenticada.
- Continuidade do treino em andamento após recarregar e após ficar offline.
- Escrita offline, reconexão, gravação pendente e conflito de revisão em duas sessões/dispositivos.
- Falha de rede e expiração/renovação da sessão sem apagar dados locais.
- Verificação de que nenhum segredo administrativo foi incluído nos assets públicos.
- Revisão do diff da branch e validação do ambiente de produção antes do merge.

## Dependências externas para concluir a integração

A branch e a migração SQL estão preparadas, mas a aplicação ainda não está conectada a um projeto Supabase. Para provisionar o banco, configurar Auth e executar a migração com verificação real, é necessário conectar o Supabase ao ambiente de trabalho e selecionar/criar o projeto de destino. Também serão necessários a URL do projeto e sua chave pública/publishable. Não é necessário compartilhar a chave `service_role`.

Até que o projeto esteja disponível, não se deve habilitar um login que não consiga autenticar, nem publicar placeholders de configuração.
