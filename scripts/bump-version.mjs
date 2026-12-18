// Uso: node scripts/bump-version.mjs 1.5.3 85
// Atualiza versão/build/cache de forma consistente em index.html, sw.js,
// scripts/validate-project.js e package.json. Os ?v= de assets são
// incrementados apenas para arquivos alterados no git (staged ou não).
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const [version, build] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version || '') || !/^\d+$/.test(build || '')) {
  console.error('Uso: node scripts/bump-version.mjs <versão x.y.z> <build>');
  process.exit(1);
}
const changed = execSync('git status --porcelain', { encoding: 'utf8' })
  .split('\n').map(l => l.slice(3).trim()).filter(Boolean);
const bumpAsset = (content, asset) => {
  if (!changed.includes(asset)) return content;
  return content.replace(new RegExp('(' + asset.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\?v=)(\\d+)', 'g'),
    (_, prefix, n) => prefix + (Number(n) + 1));
};
const assets = ['assets/css/app.css','assets/js/app.js','assets/js/ui.js','assets/js/charts.js',
  'assets/js/activities.js','assets/js/data-tools.js','assets/js/core.js','assets/js/cloud-sync.js'];
for (const file of ['index.html', 'sw.js', 'scripts/validate-project.js']) {
  let s = readFileSync(file, 'utf8');
  s = s.replace(/versão \d+\.\d+\.\d+ \(build \d+\)/, `versão ${version} (build ${build})`);
  s = s.replace(/meu-treino-v\d+-[a-z-]+/, `meu-treino-v${build}-release`);
  for (const asset of assets) s = bumpAsset(s, asset);
  writeFileSync(file, s);
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
pkg.version = version;
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
console.log(`Versão ${version} (build ${build}) aplicada. Assets alterados com ?v= incrementado:`,
  assets.filter(a => changed.includes(a)).join(', ') || 'nenhum');
