const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../../assets/js/core.js');

test('parseDecimalInput aceita vírgula, ponto e vazio', () => {
  assert.equal(core.parseDecimalInput('80,5'), 80.5);
  assert.equal(core.parseDecimalInput('80.5'), 80.5);
  assert.equal(core.parseDecimalInput(' 20 '), 20);
  assert.equal(core.parseDecimalInput(''), null);
  assert.ok(Number.isNaN(core.parseDecimalInput('abc')));
  assert.ok(Number.isNaN(core.parseDecimalInput('1.2.3')));
  assert.ok(Number.isNaN(core.parseDecimalInput('-5')));
});

test('formatDecimalInput formata em pt-BR sem agrupar', () => {
  assert.equal(core.formatDecimalInput(80.5), '80,5');
  assert.equal(core.formatDecimalInput('1020.25'), '1020,25');
  assert.equal(core.formatDecimalInput(''), '');
  assert.equal(core.formatDecimalInput(null), '');
  assert.equal(core.formatDecimalInput('abc'), '');
});

test('formatOneDecimal mantém sempre uma casa decimal', () => {
  assert.equal(core.formatOneDecimal(71), '71,0');
  assert.equal(core.formatOneDecimal(71.25), '71,3');
  assert.equal(core.formatOneDecimal('80,5'), '80,5');
  assert.equal(core.formatOneDecimal('abc'), '');
});

test('esc neutraliza HTML e aspas', () => {
  assert.equal(core.esc('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  assert.equal(core.esc("a & b 'c'"), 'a &amp; b &#39;c&#39;');
});

test('localDate usa a data local com zeros', () => {
  assert.equal(core.localDate(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(core.localDate(new Date(2026, 11, 17)), '2026-12-17');
});

test('dateLabel e stampLabel em pt-BR', () => {
  assert.match(core.dateLabel('2026-12-17'), /17\/12\/2026/);
  assert.match(core.stampLabel('2026-12-17T21:30:00'), /17\/12\/2026 às 21:30/);
});

test('sessionVolume soma peso x repetições ignorando inválidos', () => {
  const session = { exercises: [
    { sets: [{ weight: 20, reps: 10 }, { weight: 22.5, reps: 8 }] },
    { sets: [{ weight: 'x', reps: 10 }] },
    {}
  ] };
  assert.equal(core.sessionVolume(session), 380);
  assert.equal(core.sessionVolume(null), 0);
  assert.equal(core.sessionVolume({}), 0);
});

test('chartLabelIndexes mostra todos os dias quando há espaço', () => {
  assert.deepEqual(core.chartLabelIndexes(3, 138), [0, 1, 2]);
  assert.deepEqual(core.chartLabelIndexes(1, 100), [0]);
});

test('chartLabelIndexes usa intervalos redondos ancorados no último dia', () => {
  const indexes = core.chartLabelIndexes(90, 9);
  assert.equal(indexes[0], 0);
  assert.equal(indexes[indexes.length - 1], 89);
  // 7 dias * 9px = 63px de espaçamento, ancorado no último dia.
  assert.deepEqual(indexes.slice(1), [5, 12, 19, 26, 33, 40, 47, 54, 61, 68, 75, 82, 89]);
});

test('chartLabelIndexes remove rótulo colado no primeiro', () => {
  const indexes = core.chartLabelIndexes(92, 9);
  assert.equal(indexes[0], 0);
  assert.ok((indexes[1] - indexes[0]) * 9 >= 40);
  assert.equal(indexes[indexes.length - 1], 91);
});

test('normalizeActivityCatalog deduplica e usa o padrão', () => {
  const catalog = core.normalizeActivityCatalog([{ id: 5, name: 'Corrida' }, 'corrida', ''], [{ type: 'Padel' }], 1000);
  assert.deepEqual(catalog.map(item => item.name), ['Corrida', 'Padel']);
  assert.equal(catalog[0].id, 5);
  assert.equal(core.normalizeActivityCatalog(null, [], 1000).length, core.DEFAULT_ACTIVITY_CATALOG.length);
});

test('normalizeImportedBackup saneia IDs e números hostis', () => {
  const imported = core.normalizeImportedBackup({
    routines: [{ id: '1);alert(1)//', name: 'A', exercises: [{ id: 'x', name: 'Supino', notes: 'n' }] }],
    sessions: [{ id: -3, routineName: 'A', exercises: [{ name: 'supino', sets: [{ weight: '80', reps: 'x' }] }] }],
    activities: [{ id: 'y', type: 'Corrida', duration: '30', distance: 'z' }],
    weights: { '2026-12-18': '71.1', '18/12/2026': 70, '2026-12-17': 'abc' }
  }, 1000000);
  assert.ok(Number.isSafeInteger(imported.routines[0].id));
  assert.equal(imported.sessions[0].routineId, imported.routines[0].id);
  assert.equal(imported.sessions[0].exercises[0].sets[0].weight, 80);
  assert.equal(imported.sessions[0].exercises[0].sets[0].reps, 0);
  assert.deepEqual(imported.weights, { '2026-12-18': 71.1 });
  assert.equal(imported.exercises.length, 1);
});

test('normalizeImportedBackup rejeita formato inválido', () => {
  assert.throws(() => core.normalizeImportedBackup(null));
  assert.throws(() => core.normalizeImportedBackup({ routines: [], sessions: [null] }));
});
