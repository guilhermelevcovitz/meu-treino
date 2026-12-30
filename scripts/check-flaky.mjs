// Gate anti-flake: retry que passa não vira verde silencioso.
// Lê o relatório JSON do Playwright e reprova se algum teste só passou no retry.
import { readFileSync } from 'node:fs';
const report = JSON.parse(readFileSync('test-results/results.json', 'utf8'));
const flaky = [];
function walk(suite) {
  for (const spec of suite.specs || []) {
    for (const t of spec.tests || []) {
      if (t.status === 'flaky') flaky.push(spec.title);
    }
  }
  for (const child of suite.suites || []) walk(child);
}
for (const suite of report.suites || []) walk(suite);
if (flaky.length) {
  console.error('Testes flaky (passaram só no retry):\n- ' + flaky.join('\n- '));
  process.exit(1);
}
console.log('Sem testes flaky.');
