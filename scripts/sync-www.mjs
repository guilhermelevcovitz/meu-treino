// Copia o site (fonte única) para www/, que o Capacitor empacota no app.
// www/ é gerado: não editar à mão nem versionar.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const f of ['index.html','privacidade.html','termos.html','manifest.webmanifest','icon-192.png','icon-512.png']) cpSync(f, 'www/'+f);
cpSync('assets', 'www/assets', { recursive: true });
console.log('www/ sincronizado a partir do site.');

// Build do APK de teste disparado pelo CI a cada push nesta branch.
