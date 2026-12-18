# Contribuindo com o Meu Treino

## Fluxo de trabalho

1. Nunca commite direto na `main`. Crie uma branch a partir dela:
   - `feat/<descricao>` para funcionalidades;
   - `fix/<descricao>` para correções;
   - `chore/<descricao>` para organização, CI e documentação;
   - `test/<descricao>` para testes.
2. Faça mudanças pequenas e focadas. Não misture refatoração com mudança de comportamento.
3. Rode a suíte completa antes de abrir a PR: `npm test`.
4. Abra a PR para a `main` preenchendo o template. O CI (validação + Playwright desktop/mobile) precisa estar verde.
5. Merge somente após revisão. Depois do merge, confira a publicação no GitHub Pages e a atualização do cache do PWA.

## Regras que protegem os dados

- Nunca teste com a conta ou os dados reais do proprietário. Use o ambiente local/QAS descrito em [docs/environments.md](docs/environments.md).
- Mudanças em formato de dados, chaves de `localStorage`, backup ou sincronização exigem: migração compatível com versões anteriores, teste de migração e plano de reversão descritos na PR.
- Toda alteração em arquivos do app exige subir as versões de cache (`?v=` no `index.html`, lista do `sw.js`, nome do cache e `scripts/validate-project.js`) de forma consistente.
- Nenhuma chave `service_role`, senha ou token pode entrar no repositório. O frontend usa somente a chave publishable do Supabase, protegida por RLS.

## Testes

- `npm run check` — sintaxe e validação estrutural.
- `npm run test:e2e` — Playwright em desktop e mobile, com usuário fictício e Supabase mockado/bloqueado.
- Toda correção de bug entra com um teste que falhava antes dela.
- Erros de JavaScript no console devem fazer o teste falhar, não ser ignorados.
