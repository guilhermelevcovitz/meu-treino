// Lint leve sem dependências: linhas gigantes, console.log e TODO/FIXME.
import { readFileSync, readdirSync } from 'node:fs';
const files = readdirSync('assets/js').filter(f => f.endsWith('.js')).map(f => 'assets/js/' + f);
let problems = 0;
for (const file of files) {
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (line.length > 400) { console.warn(`aviso: ${file}:${i + 1} linha com ${line.length} caracteres (máx. 400)`); }
    if (/console\.log\(/.test(line)) { console.error(`${file}:${i + 1} console.log esquecido`); problems++; }
    if (/\b(TODO|FIXME)\b/.test(line)) { console.error(`${file}:${i + 1} TODO/FIXME pendente`); problems++; }
  });
}
if (problems) { console.error(`Lint: ${problems} problema(s).`); process.exit(1); }
console.log('Lint leve OK.');
