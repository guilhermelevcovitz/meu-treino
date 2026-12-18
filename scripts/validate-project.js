const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const fail = message => {
  process.stderr.write(`ERRO: ${message}\n`);
  process.exitCode = 1;
};

for (const file of [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'assets/css/app.css',
  'assets/js/app.js',
  'assets/js/ui.js',
  'assets/js/charts.js',
  'assets/js/activities.js',
  'assets/js/data-tools.js',
  'assets/js/cloud-sync.js',
  'icon-192.png',
  'icon-512.png',
  'README.md',
  'package-lock.json'
]) {
  if (!fs.existsSync(path.join(root, file))) fail(`Arquivo obrigatório ausente: ${file}`);
}

for (const file of ['index.html', 'sw.js', 'assets/css/app.css', 'assets/js/app.js',
  'assets/js/ui.js',
  'assets/js/charts.js',
  'assets/js/activities.js',
  'assets/js/data-tools.js', 'assets/js/core.js', 'assets/js/cloud-sync.js', 'assets/js/ui.js', 'assets/js/charts.js', 'assets/js/activities.js', 'assets/js/data-tools.js']) {
  if (/^(<{7}|={7}|>{7})/m.test(read(file))) fail(`Marcador de conflito de merge em ${file}.`);
}

const html = read('index.html');
const serviceWorker = read('sw.js');
let manifest;

try {
  manifest = JSON.parse(read('manifest.webmanifest'));
} catch {
  fail('manifest.webmanifest não contém JSON válido.');
}

for (const reference of [
  './assets/css/app.css',
  './assets/js/app.js',
  './assets/js/cloud-sync.js',
  'manifest.webmanifest',
  './assets/img/meu-treino-logo.svg'
]) {
  if (!html.includes(reference)) fail(`Referência ausente no index.html: ${reference}`);
}

if (manifest) {
  for (const icon of manifest.icons || []) {
    const iconPath = icon.src.split('?')[0];
    if (!fs.existsSync(path.join(root, iconPath))) fail(`Ícone declarado no manifesto não encontrado: ${icon.src}`);
    if (icon.type === 'image/svg+xml' && icon.sizes !== 'any') fail(`Ícone SVG deve declarar sizes="any": ${icon.src}`);
    if (icon.src.includes('?') && !serviceWorker.includes(`'./${icon.src}'`)) fail(`Versão do ícone do manifesto não está no cache offline: ${icon.src}`);
  }
  if (!manifest.start_url || !manifest.scope) fail('Manifesto sem start_url ou scope.');
}

for (const asset of ['./index.html', './assets/css/app.css', './assets/js/app.js', './assets/js/cloud-sync.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './assets/img/meu-treino-logo.svg']) {
  if (!serviceWorker.includes(`'${asset}'`)) fail(`Arquivo não incluído no cache offline: ${asset}`);
}
for (const asset of [
  './assets/css/app.css?v=68',
  './assets/js/app.js?v=73',
  './assets/js/ui.js?v=1',
  './assets/js/charts.js?v=1',
  './assets/js/activities.js?v=1',
  './assets/js/data-tools.js?v=1',
  './assets/js/cloud-sync.js?v=11',
  './manifest.webmanifest?v=50',
  './assets/img/meu-treino-logo.svg?v=49'
]) {
  if (!html.includes(asset)) fail(`Versão de recurso ausente no index.html: ${asset}`);
  if (!serviceWorker.includes(`'${asset}'`)) fail(`Versão não incluída no cache offline: ${asset}`);
}

if (process.exitCode) process.exit(process.exitCode);
process.stdout.write('Validação estrutural concluída.\n');
