// Uso: node scripts/update-supabase-sdk.mjs 2.121.0
// Baixa o SDK do Supabase da versão informada, grava em assets/vendor/,
// registra SHA-256 em docs/supabase-sdk.md e aponta index.html/sw.js.
// Rotina: rodar mensalmente ou ao sair correção de segurança do SDK;
// depois npm test e conferir login/sincronização no QAS (?env=qas).
import { createHash } from 'node:crypto';
import { writeFileSync, readFileSync, existsSync, unlinkSync, readdirSync } from 'node:fs';
const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('Uso: node scripts/update-supabase-sdk.mjs <versão>'); process.exit(1); }
const url = `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@${version}/dist/umd/supabase.js`;
const res = await fetch(url);
if (!res.ok) { console.error('Download falhou:', res.status, url); process.exit(1); }
const body = Buffer.from(await res.arrayBuffer());
const sha = createHash('sha256').update(body).digest('hex');
const file = `assets/vendor/supabase-${version}.js`;
writeFileSync(file, body);
for (const old of readdirSync('assets/vendor')) {
  if (old.startsWith('supabase-') && old !== `supabase-${version}.js`) unlinkSync('assets/vendor/' + old);
}
for (const f of ['index.html', 'sw.js', 'scripts/validate-project.js']) {
  if (existsSync(f)) writeFileSync(f, readFileSync(f, 'utf8').replace(/supabase-\d+\.\d+\.\d+\.js/g, `supabase-${version}.js`));
}
writeFileSync('docs/supabase-sdk.md',
`# SDK do Supabase (vendorizado)\n\n- Versão: ${version}\n- Arquivo: ${file}\n- SHA-256: ${sha}\n- Origem: ${url}\n\nAtualizar com \`node scripts/update-supabase-sdk.mjs <versão>\` (rotina mensal ou em correção de segurança), depois \`npm test\` e conferência no QAS.\n`);
console.log(`SDK ${version} gravado em ${file} (sha256 ${sha})`);
