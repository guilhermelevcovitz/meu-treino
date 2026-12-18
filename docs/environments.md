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

## QAS (ativo desde 18/12/2026)

- Projeto Supabase separado `meu-treino-qas` (ref `thigngjkmpyulfaujguk`,
  sa-east-1), com o mesmo schema de produção: tabelas, RLS, histórico no
  servidor, validação de payload e exclusão de conta.
- Confirmação de e-mail desligada só no QAS, para contas descartáveis.
- O frontend aponta para o QAS apenas em ambiente local com `?env=qas`
  explícito (`http://127.0.0.1:4173/?env=qas`); em produção não há override.
- Validação real: `node scripts/test-qas.mjs` cria duas contas descartáveis e
  prova isolamento RLS entre usuários, histórico de versões, recusa de payload
  inválido e exclusão de conta. Rodado com sucesso em 18/12/2026.

## Produção

- Frontend: GitHub Pages a partir da `main`.
- Backend: projeto Supabase oficial, com RLS ativo.
- Publicação é o merge na `main`; por isso toda mudança passa por branch,
  PR e CI verde antes.
