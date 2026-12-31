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

test('normalizeImportedBackup saneia IDs hostis sem aceitar domínio absurdo', () => {
  const now = new Date('2026-12-30T12:00:00').getTime();
  const imported = core.normalizeImportedBackup({
    routines: [{ id: '1);alert(1)//', name: 'A', exercises: [{ id: 'x', name: 'Supino', notes: 'n', setCount: 3 }] }],
    sessions: [{ id: -3, routineName: 'A', startedAt: '2026-12-18T10:00:00.000Z', exercises: [{ name: 'supino', sets: [{ weight: '80', reps: '10' }] }] }],
    activities: [{ id: 'y', type: 'Corrida', date: '2026-12-18', duration: '30', distance: null }],
    weights: { '2026-12-18': '71.1' }
  }, now);
  assert.ok(Number.isSafeInteger(imported.routines[0].id));
  assert.equal(imported.sessions[0].routineId, imported.routines[0].id);
  assert.equal(imported.sessions[0].exercises[0].sets[0].weight, 80);
  assert.equal(imported.sessions[0].exercises[0].sets[0].reps, 10);
  assert.deepEqual(imported.weights, { '2026-12-18': 71.1 });
  assert.equal(imported.exercises.length, 1);
});

test('normalizeImportedBackup rejeita formato inválido', () => {
  assert.throws(() => core.normalizeImportedBackup(null));
  assert.throws(() => core.normalizeImportedBackup({ routines: [], sessions: [null] }));
});

// --- Lógica pura de sincronização (extraída de cloud-sync.js) ---

test('sameSyncData ignora ordem das chaves e createdAt de catálogos', () => {
  const a = { routines: [{ id: 1, name: 'A' }], exercises: [{ id: 2, name: 'Supino', createdAt: '2026-01-01T00:00:00.000Z' }] };
  const b = { exercises: [{ name: 'Supino', id: 2, createdAt: '2026-02-02T00:00:00.000Z' }], routines: [{ name: 'A', id: 1 }] };
  assert.equal(core.sameSyncData(a, b), true);
  // createdAt fora de catálogo continua contando como diferença.
  assert.equal(core.sameSyncData({ sessions: [{ id: 1, createdAt: 'x' }] }, { sessions: [{ id: 1, createdAt: 'y' }] }), false);
  // Ordem de itens em array importa.
  assert.equal(core.sameSyncData({ routines: [1, 2] }, { routines: [2, 1] }), false);
  assert.equal(core.sameSyncData(null, null), true);
  assert.equal(core.sameSyncData(null, {}), false);
});

test('canonicalSyncData serializa de forma estável', () => {
  assert.equal(core.canonicalSyncData({ b: 1, a: [true, null, 'x'] }), '{"a":[true,null,"x"],"b":1}');
  assert.equal(core.canonicalSyncData('texto'), '"texto"');
});

test('emptyTrainingData traz coleções vazias e catálogo padrão', () => {
  const empty = core.emptyTrainingData(1000);
  assert.deepEqual(empty.routines, []);
  assert.deepEqual(empty.sessions, []);
  assert.deepEqual(empty.activities, []);
  assert.deepEqual(empty.exercises, []);
  assert.deepEqual(empty.weights, {});
  assert.equal(empty.activityCatalog.length, core.DEFAULT_ACTIVITY_CATALOG.length);
  assert.equal(core.hasTrainingRecords(empty), false);
});

test('hasTrainingRecords detecta qualquer registro e ignora lixo', () => {
  assert.equal(core.hasTrainingRecords(null), false);
  assert.equal(core.hasTrainingRecords({}), false);
  assert.equal(core.hasTrainingRecords({ routines: 'não é array' }), false);
  assert.equal(core.hasTrainingRecords({ routines: [{ id: 1 }] }), true);
  assert.equal(core.hasTrainingRecords({ sessions: [{}] }), true);
  assert.equal(core.hasTrainingRecords({ exercises: [{}] }), true);
  assert.equal(core.hasTrainingRecords({ activities: [{}] }), true);
  assert.equal(core.hasTrainingRecords({ weights: { '2026-12-29': 71 } }), true);
  assert.equal(core.hasTrainingRecords({ weights: {} }), false);
  // Catálogo padrão sozinho não conta como registro do usuário.
  assert.equal(core.hasTrainingRecords({ activityCatalog: [{ id: 1, name: 'Corrida' }] }), false);
});

test('trainingDataSummary resume contagens em pt-BR', () => {
  assert.equal(
    core.trainingDataSummary({ routines: [{}], sessions: [{}, {}], exercises: [], activities: [{}], weights: { '2026-12-29': 71 } }),
    '1 ficha · 2 treinos · 0 exercícios · 1 atividade · 1 pesagem(ns)'
  );
  assert.equal(core.trainingDataSummary(null), '0 fichas · 0 treinos · 0 exercícios · 0 atividades · 0 pesagem(ns)');
});

test('parseCachedSessionUserId só aceita id de sessão plausível', () => {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  assert.equal(core.parseCachedSessionUserId(JSON.stringify({ user: { id } })), id);
  assert.equal(core.parseCachedSessionUserId(JSON.stringify({ user: { id: 'curto' } })), null);
  assert.equal(core.parseCachedSessionUserId(JSON.stringify({ user: { id: 12345678901234567890 } })), null);
  assert.equal(core.parseCachedSessionUserId('{"user":'), null);
  assert.equal(core.parseCachedSessionUserId(null), null);
  assert.equal(core.parseCachedSessionUserId(''), null);
});

test('decideCloudSync carrega a nuvem quando não há dados locais', () => {
  const remote = { routines: [{ id: 1 }] };
  assert.equal(core.decideCloudSync({ localPayload: null, remotePayload: remote, metaPayload: null }), 'load-remote-local');
  assert.equal(core.decideCloudSync({ localPayload: core.emptyTrainingData(1000), remotePayload: remote, metaPayload: null }), 'load-remote-local');
});

test('decideCloudSync carrega a nuvem sem backup quando já está igual', () => {
  const data = { routines: [{ id: 1, name: 'A' }] };
  assert.equal(core.decideCloudSync({ localPayload: data, remotePayload: { routines: [{ name: 'A', id: 1 }] }, metaPayload: null }), 'load-remote');
});

test('decideCloudSync usa a última sincronização para decidir o lado', () => {
  const meta = { routines: [{ id: 1, name: 'Base' }] };
  const changed = { routines: [{ id: 1, name: 'Mudou' }] };
  // Só a nuvem mudou desde a última sincronização: carrega a nuvem.
  assert.equal(core.decideCloudSync({ localPayload: meta, remotePayload: changed, metaPayload: meta }), 'load-remote-local');
  // Só o aparelho mudou: envia o local.
  assert.equal(core.decideCloudSync({ localPayload: changed, remotePayload: meta, metaPayload: meta }), 'push-local');
  // Os dois mudaram de formas diferentes: conflito.
  assert.equal(core.decideCloudSync({
    localPayload: { routines: [{ id: 1, name: 'Local' }] },
    remotePayload: { routines: [{ id: 1, name: 'Remoto' }] },
    metaPayload: meta
  }), 'conflict');
});

test('decideCloudSync sem última sincronização conhecida é conflito', () => {
  assert.equal(core.decideCloudSync({
    localPayload: { routines: [{ id: 1, name: 'Local' }] },
    remotePayload: { routines: [{ id: 2, name: 'Remoto' }] },
    metaPayload: null
  }), 'conflict-no-meta');
});

test('normalizeRemoteSessionDates completa datas sem mutar a origem', () => {
  const payload = { sessions: [
    { id: 10, startedAt: '2026-12-01T10:00:00.000Z', date: '2026-12-01T10:00:00.000Z' },
    { id: 11, date: '2026-12-02T10:00:00.000Z' },
    { id: 1767225600000 },
    null,
    'lixo'
  ] };
  const { payload: normalized, needsNormalization } = core.normalizeRemoteSessionDates(payload, 999);
  assert.equal(needsNormalization, true);
  assert.equal(normalized.sessions[1].startedAt, '2026-12-02T10:00:00.000Z');
  assert.equal(normalized.sessions[2].startedAt, new Date(1767225600000).toISOString());
  assert.equal(normalized.sessions[2].date, normalized.sessions[2].startedAt);
  assert.equal(payload.sessions[1].startedAt, undefined);
});

test('normalizeRemoteSessionDates não pede normalização quando já está certo', () => {
  const payload = { sessions: [{ id: 1, startedAt: '2026-12-01T10:00:00.000Z', date: '2026-12-01T10:00:00.000Z' }] };
  assert.equal(core.normalizeRemoteSessionDates(payload).needsNormalization, false);
  assert.deepEqual(core.normalizeRemoteSessionDates({}), { payload: {}, needsNormalization: false });
  assert.deepEqual(core.normalizeRemoteSessionDates(null), { payload: null, needsNormalization: false });
});

test('shouldRecordUserActivity respeita o intervalo mínimo', () => {
  const interval = 6 * 60 * 60 * 1000;
  const now = 100000000;
  assert.equal(core.shouldRecordUserActivity(null, now, interval), true);
  assert.equal(core.shouldRecordUserActivity('0', now, interval), true);
  assert.equal(core.shouldRecordUserActivity('abc', now, interval), true);
  assert.equal(core.shouldRecordUserActivity(String(now - interval + 1), now, interval), false);
  assert.equal(core.shouldRecordUserActivity(String(now - interval), now, interval), true);
  assert.equal(core.shouldRecordUserActivity(String(now + 1000), now, interval), false);
});

test('friendlyCloudError traduz erros conhecidos e preserva o resto', () => {
  assert.equal(core.friendlyCloudError(new Error('Invalid login credentials')), 'E-mail ou senha incorretos.');
  assert.equal(core.friendlyCloudError(new Error('Email not confirmed')), 'Confirme seu e-mail antes de entrar.');
  assert.equal(core.friendlyCloudError(new Error('User already registered')), 'Este e-mail já possui uma conta. Entre com sua senha.');
  assert.equal(core.friendlyCloudError(new Error('Password should be at least 8 characters')), 'A senha não atende ao tamanho mínimo exigido.');
  assert.equal(core.friendlyCloudError(new Error('Failed to fetch')), 'Verifique sua conexão com a internet.');
  assert.equal(core.friendlyCloudError(new Error('relation "x" does not exist')), 'A tabela do Meu Treino não foi encontrada no banco.');
  assert.equal(core.friendlyCloudError(new Error('new row violates row-level security policy')), 'O banco recusou o acesso. Confira a sessão e as políticas de segurança.');
  assert.equal(core.friendlyCloudError(new Error('outro problema')), 'outro problema');
  assert.equal(core.friendlyCloudError(null), 'Ocorreu um erro inesperado.');
  assert.equal(core.friendlyCloudError(''), 'Ocorreu um erro inesperado.');
});

test('limites de texto contam grafemas e removem invisíveis', () => {
  assert.equal(core.textLength('a👨‍👩‍👧‍👦b'), 3);
  assert.equal(core.validText('  Supino\u200b reto  ', 80), 'Supino reto');
  assert.equal(core.validText('x'.repeat(61), core.LIMITS.routineName), null);
  assert.equal(core.exerciseKey('Supíno'), core.exerciseKey('supino\u200b'));
});

test('decimal ambíguo e limites numéricos são recusados', () => {
  assert.ok(Number.isNaN(core.parseDecimalInput('1.000')));
  assert.ok(Number.isNaN(core.parseDecimalInput('1,000')));
  assert.equal(core.validNumber('2000', { min: 0, max: core.LIMITS.loadKg, decimals: 3 }), 2000);
  assert.equal(core.validNumber('2000,1', { min: 0, max: core.LIMITS.loadKg, decimals: 3 }), null);
  assert.equal(core.validNumber('1e21', { min: 0, max: core.LIMITS.loadKg }), null);
  assert.equal(core.validNumber('10,5', { min: 0, max: core.LIMITS.reps, integer: true }), null);
});

test('datas reais, sem futuro e sem ano absurdo', () => {
  const now = new Date('2026-12-30T12:00:00').getTime();
  assert.equal(core.isValidDateString('2026-02-31', { now }), false);
  assert.equal(core.isValidDateString('2999-12-31', { now }), false);
  assert.equal(core.isValidDateString('1899-12-31', { now }), false);
  assert.equal(core.isValidDateString('1900-01-01', { now }), true);
});

test('backup absurdo é rejeitado no domínio, não só no tamanho', () => {
  const base = { routines: [{ id: 1, name: 'A', exercises: [{ id: 2, name: 'Supino', setCount: 3 }] }], sessions: [], exercises: [], activities: [], weights: {} };
  assert.throws(() => core.normalizeImportedBackup({ ...base, routines: [{ id: 1, name: 'x'.repeat(100000), exercises: [] }] }));
  assert.throws(() => core.normalizeImportedBackup({ ...base, routines: [{ id: 1, name: 'A', exercises: [{ id: 2, name: 'Supino', setCount: 999 }] }] }));
  assert.throws(() => core.normalizeImportedBackup({ ...base, sessions: [{ id: 3, startedAt: 123, exercises: [] }] }));
  assert.throws(() => core.normalizeImportedBackup({ ...base, sessions: [{ id: 3, startedAt: '2026-01-01T10:00:00.000Z', exercises: [{ name: 'Supino', sets: [{ weight: -1, reps: -2 }] }] }] }));
  assert.throws(() => core.normalizeImportedBackup({ ...base, activities: [{ id: 4, type: 'Corrida', date: '2999-12-31', duration: -1 }] }));
  assert.throws(() => core.normalizeImportedBackup({ ...base, weights: { '2026-02-31': -1 } }));
});

test('IDs duplicados são remapeados e exercício duplicado por acento funde', () => {
  const imported = core.normalizeImportedBackup({
    routines: [
      { id: 1, name: 'A', exercises: [{ id: 2, name: 'Supíno', setCount: 3 }] },
      { id: 1, name: 'B', exercises: [{ id: 2, name: 'Supino\u200b', setCount: 3 }] }
    ],
    sessions: [], exercises: [], activities: [], weights: {}
  }, new Date('2026-12-30T12:00:00').getTime());
  assert.notEqual(imported.routines[0].id, imported.routines[1].id);
  assert.equal(imported.exercises.length, 1);
  assert.equal(imported.routines[0].exercises[0].id, imported.routines[1].exercises[0].id);
});

test('localStorage semanticamente inválido é recuperado sem quebrar', () => {
  const recovered = core.normalizeStoredData({
    routines: [null, { id: 1, name: 'A', exercises: [null, { id: 2, name: 'Supino', setCount: 999 }] }],
    sessions: [{ id: 3, startedAt: '2026-01-01T10:00:00.000Z' }, null],
    activities: [{ id: 4, type: 'Corrida', date: '2999-12-31', duration: -1 }],
    weights: { '2026-02-31': -1, '2026-01-01': 80 }
  }, new Date('2026-12-30T12:00:00').getTime());
  assert.equal(recovered.routines.length, 1);
  assert.equal(recovered.routines[0].exercises[0].setCount, 10);
  assert.equal(recovered.sessions.length, 1);
  assert.deepEqual(recovered.sessions[0].exercises, []);
  assert.deepEqual(recovered.activities, []);
  assert.deepEqual(recovered.weights, { '2026-01-01': 80 });
});
