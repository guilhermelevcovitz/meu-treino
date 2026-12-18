# Ambientes: local, QAS e produção

## Decisão

Não criamos conta de teste no ambiente oficial. Conta em produção polui o Auth,
entra nas métricas de uso/keepalive e mistura dado de teste com dado real se
um dia houver falha de RLS. Testes acontecem em ambientes isolados.

## Local (disponível hoje)

- `npm run dev` serve o app em `http://127.0.0.1:4173`.
- A suíte Playwright (`npm run test:e2e`) roda com usuário fictício
  (`qa@meutreino.test`), sessão semeada localmente e o CDN do Supabase
  bloqueado ou mockado. Nenhum teste toca a conta nem os dados reais.
- Para testar manualmente sem nuvem, use a suíte ou semeie `localStorage`
  com dados fictícios. Não faça login com a conta real no ambiente local de
  desenvolvimento compartilhado.

## QAS (próximo passo, requer o proprietário)

Objetivo: validar Auth, RLS, migrations e sincronização de verdade, sem risco
para produção.

1. O proprietário cria um projeto Supabase separado (ex.: `meu-treino-qas`),
   na mesma região de produção. Criar conta/projeto em nome de outra pessoa
   não é feito pelo agente.
2. Aplicar as migrations de `supabase/migrations/` no projeto QAS, na ordem.
3. Criar duas contas descartáveis no QAS para provar isolamento entre usuários.
4. Apontar uma cópia do frontend para o QAS. Hoje a URL e a chave publishable
   estão fixas em `assets/js/cloud-sync.js`; a externalização dessa
   configuração (arquivo de configuração por ambiente, sem override em tempo
   de execução em produção) é pré-requisito e deve entrar em PR própria.
5. Rodar no QAS: cadastro, confirmação de e-mail, login, recuperação de
   senha, sincronização entre dois navegadores, conflito, troca de conta e
   tentativa de acesso cruzado entre as duas contas.

## Produção

- Frontend: GitHub Pages a partir da `main`.
- Backend: projeto Supabase oficial, com RLS ativo.
- Publicação é o merge na `main`; por isso toda mudança passa por branch,
  PR e CI verde antes.
