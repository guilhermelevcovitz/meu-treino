/* Núcleo puro do Meu Treino: sem DOM, sem estado, testável em Node e no navegador. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MeuTreinoCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const LIMITS = Object.freeze({
    routineName: 60, exerciseName: 80, activityName: 80,
    exerciseNotes: 500, activityNotes: 1000, search: 100,
    email: 254, password: 128,
    loadKg: 2000, reps: 1000, bodyWeightKg: 1000,
    durationMinutes: 1440, distanceKm: 1000, calories: 20000,
    routines: 200, sessions: 5000, exercises: 2000, activities: 5000,
    activityCatalog: 500, exercisesPerRoutine: 100, setsPerExercise: 10,
    minDate: '1900-01-01', confirmBeforeDate: '2000-01-01'
  });

  function cleanText(value, { multiline = false } = {}) {
    let text = String(value ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '');
    text = multiline ? text.replace(/\r\n?/g, '\n') : text.replace(/\s+/g, ' ');
    return text.trim();
  }

  function textLength(value) {
    const text = String(value ?? '');
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      return [...new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }).segment(text)].length;
    }
    return [...text].length;
  }

  function truncateText(value, max) {
    const text = String(value ?? '');
    if (textLength(text) <= max) return text;
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      return [...new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }).segment(text)]
        .slice(0, max).map(part => part.segment).join('').trim();
    }
    return [...text].slice(0, max).join('').trim();
  }

  function validText(value, max, options) {
    const text = cleanText(value, options);
    return text && textLength(text) <= max ? text : null;
  }

  function parseDecimalInput(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    // 1.000 / 1,000 em pt-BR pode ser mil; recusar a armadilha silenciosa.
    if (/^\d+[.,]0{3}$/.test(raw)) return NaN;
    const normalized = raw.replace(',', '.');
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return NaN;
    const number = Number(normalized);
    return Number.isFinite(number) ? number : NaN;
  }

  function decimalPlaces(value) {
    const raw = String(value ?? '').trim().replace(',', '.');
    return raw.includes('.') ? raw.split('.')[1].replace(/0+$/, '').length : 0;
  }

  function validNumber(value, { min = 0, max, integer = false, decimals = null } = {}) {
    const number = typeof value === 'number' ? value : parseDecimalInput(value);
    if (!Number.isFinite(number) || number < min || (max !== undefined && number > max)) return null;
    if (integer && !Number.isInteger(number)) return null;
    if (decimals !== null) {
      const places = typeof value === 'number'
        ? (String(value).includes('.') ? String(value).split('.')[1].replace(/0+$/, '').length : 0)
        : decimalPlaces(value);
      if (places > decimals) return null;
    }
    return number;
  }

  function isValidDateString(value, { allowFuture = false, now = Date.now() } = {}) {
    const raw = String(value ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw < LIMITS.minDate) return false;
    const [year, month, day] = raw.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return false;
    return allowFuture || raw <= localDate(new Date(now));
  }

  function validTimestamp(value, { now = Date.now() } = {}) {
    if (typeof value !== 'string') return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const day = localDate(date);
    // Um dia de folga para relógio/fuso; futuro distante continua inválido.
    if (day < LIMITS.minDate || date.getTime() > now + 86400000) return null;
    return date.toISOString();
  }

  function formatDecimalInput(value) {
    if (value === null || value === undefined || String(value).trim() === '') return '';
    const number = Number(String(value).trim().replace(',', '.'));
    return Number.isFinite(number)
      ? number.toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: 4 })
      : '';
  }

  // Peso corporal sempre com uma casa decimal, inclusive zero (71,0 kg).
  function formatOneDecimal(value) {
    const number = Number(String(value ?? '').trim().replace(',', '.'));
    return Number.isFinite(number)
      ? number.toLocaleString('pt-BR', { useGrouping: false, minimumFractionDigits: 1, maximumFractionDigits: 1 })
      : '';
  }

  function plural(n,singular,pluralForm){return n+' '+(n===1?singular:pluralForm)}
function esc(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function localDate(date = new Date()) {
    return date.getFullYear() + '-'
      + String(date.getMonth() + 1).padStart(2, '0') + '-'
      + String(date.getDate()).padStart(2, '0');
  }

  function dateLabel(iso) {
    const date = new Date(iso + 'T12:00:00');
    return date.toLocaleDateString('pt-BR', {
      weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric'
    });
  }

  function stampLabel(iso) {
    const date = new Date(iso);
    return date.toLocaleDateString('pt-BR', {
      weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric'
    }) + ' às ' + date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function workoutTopMetaLabel(startedAt, savedAt) {
    const start = new Date(startedAt);
    const saved = new Date(savedAt || startedAt);
    const weekday = start.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    const day = String(start.getDate()).padStart(2, '0');
    const month = String(start.getMonth() + 1).padStart(2, '0');
    const time = date => date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return 'Início ' + weekday + ', ' + day + '/' + month + ' às ' + time(start) + ' · Rascunho salvo ' + time(saved);
  }

  function sessionVolume(session) {
    if (!session || !Array.isArray(session.exercises)) return 0;
    return session.exercises.reduce((total, exercise) => {
      const sets = Array.isArray(exercise?.sets) ? exercise.sets : [];
      return total + sets.reduce((sum, set) => {
        const weight = Number(set?.weight);
        const reps = Number(set?.reps);
        return sum + (Number.isFinite(weight) && Number.isFinite(reps) ? weight * reps : 0);
      }, 0);
    }, 0);
  }

  // Rótulos do eixo X: primeiro e último sempre; no meio, intervalos redondos
  // (1, 2, 3, 5, 7, 14, 30... dias) ancorados no último dia, escolhidos para
  // manter um espaçamento mínimo em pixels entre rótulos vizinhos.
  function chartLabelIndexes(dayCount, pxPerDay, minSpacing = 54) {
    if (!Number.isFinite(dayCount) || dayCount <= 1) return [0];
    const steps = [1, 2, 3, 5, 7, 14, 21, 30, 60, 90, 180, 365];
    const step = steps.find(candidate => candidate * pxPerDay >= minSpacing) || steps[steps.length - 1];
    const last = dayCount - 1;
    const indexes = [];
    for (let index = last; index > 0; index -= step) indexes.push(index);
    indexes.push(0);
    indexes.sort((a, b) => a - b);
    // Se o segundo rótulo ficar colado no primeiro, ele sai (o primeiro fica).
    if (indexes.length > 2 && (indexes[1] - indexes[0]) * pxPerDay < minSpacing * 0.75) {
      indexes.splice(1, 1);
    }
    return indexes;
  }


  const DEFAULT_ACTIVITY_CATALOG = ['Corrida','Caminhada','Bicicleta','Natação','Elíptico','Escada','Remo','Tênis','Beach tennis','Futebol'];

  function exerciseKey(name) {
    return cleanText(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  }

  function normalizeActivityCatalog(catalog, activityRecords = [], now = Date.now()) {
    const result = [], seen = new Set();
    const add = entry => {
      const name = validText(typeof entry === 'string' ? entry : entry?.name, LIMITS.activityName);
      if (!name) return;
      const key = exerciseKey(name);
      if (seen.has(key)) return;
      seen.add(key);
      const source = entry && typeof entry === 'object' ? entry : {};
      result.push({
        id: Number.isSafeInteger(Number(source.id)) && Number(source.id) > 0 ? Number(source.id) : now + result.length,
        name,
        createdAt: validTimestamp(source.createdAt, { now }) || new Date(now).toISOString()
      });
    };
    if (Array.isArray(catalog)) catalog.forEach(add);
    else DEFAULT_ACTIVITY_CATALOG.forEach(add);
    (Array.isArray(activityRecords) ? activityRecords : []).forEach(item => add(item?.type));
    return result;
  }

  // Fronteira de confiança de backup/nuvem/local: uma única normalização.
  // Estrita rejeita domínio absurdo; tolerante salva o que é aproveitável do
  // armazenamento local sem quebrar a abertura nem perder o restante.
  function normalizeTrainingData(data, { strict = true, now = Date.now() } = {}) {
    const fail = message => { if (strict) throw new Error(message); return null; };
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.routines) || !Array.isArray(data.sessions)) {
      if (strict) throw new Error('Formato de backup inválido');
      data = { routines: [], sessions: [] };
    }
    for (const [field, max] of [['routines', LIMITS.routines], ['sessions', LIMITS.sessions],
      ['exercises', LIMITS.exercises], ['activities', LIMITS.activities], ['activityCatalog', LIMITS.activityCatalog]]) {
      if (data[field] !== undefined && !Array.isArray(data[field])) fail('Coleção inválida no backup');
      if (Array.isArray(data[field]) && data[field].length > max) fail('Quantidade acima do limite no backup');
    }
    let nextId = Math.max(now, 1);
    const usedIds = { routine: new Set(), session: new Set(), exercise: new Set(), activity: new Set(), catalog: new Set() };
    const uniqueId = (value, kind) => {
      let id = Number(value);
      if (!Number.isSafeInteger(id) || id <= 0 || usedIds[kind].has(id)) {
        do { id = nextId++; } while (usedIds[kind].has(id));
      }
      usedIds[kind].add(id);
      return id;
    };
    const text = (value, max, label, options) => {
      const cleaned = cleanText(value, options);
      if (!cleaned || textLength(cleaned) > max) {
        if (strict) throw new Error(label + ' inválido no backup');
        return truncateText(cleaned, max);
      }
      return cleaned;
    };
    const optionalText = (value, max, label) => {
      const cleaned = cleanText(value, { multiline: true });
      if (textLength(cleaned) > max) {
        if (strict) throw new Error(label + ' acima do limite no backup');
        return truncateText(cleaned, max);
      }
      return cleaned;
    };
    const number = (value, rules, label) => {
      const parsed = validNumber(value, rules);
      if (parsed === null) {
        if (strict) throw new Error(label + ' inválido no backup');
        const raw = Number(value);
        if (!Number.isFinite(raw)) return rules.min ?? 0;
        let salvaged = Math.min(rules.max ?? raw, Math.max(rules.min ?? 0, raw));
        if (rules.integer) salvaged = Math.round(salvaged);
        if (rules.decimals !== null && rules.decimals !== undefined) salvaged = Number(salvaged.toFixed(rules.decimals));
        return salvaged;
      }
      return parsed;
    };

    const catalog = new Map();
    const exercises = [];
    const ensureExercise = entry => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return fail('Exercício inválido no backup');
      const name = text(entry.name, LIMITS.exerciseName, 'Nome de exercício');
      if (!name) return null;
      const key = exerciseKey(name);
      let global = catalog.get(key);
      if (!global) {
        if (exercises.length >= LIMITS.exercises) return fail('Catálogo de exercícios acima do limite');
        global = {
          id: uniqueId(entry.id, 'exercise'), name,
          notes: optionalText(entry.notes, LIMITS.exerciseNotes, 'Observações do exercício'),
          createdAt: validTimestamp(entry.createdAt, { now }) || new Date(now).toISOString()
        };
        catalog.set(key, global);
        exercises.push(global);
      } else if (!global.notes && entry.notes) {
        global.notes = optionalText(entry.notes, LIMITS.exerciseNotes, 'Observações do exercício');
      }
      return global;
    };
    (Array.isArray(data.exercises) ? data.exercises : []).forEach(entry => ensureExercise(entry));

    const routines = [];
    for (const routine of data.routines.slice(0, LIMITS.routines)) {
      if (!routine || typeof routine !== 'object' || Array.isArray(routine)) { fail('Ficha inválida no backup'); continue; }
      const name = text(routine.name, LIMITS.routineName, 'Nome de ficha');
      if (!name) continue;
      if (!Array.isArray(routine.exercises)) { fail('Exercícios da ficha inválidos no backup'); }
      const entries = Array.isArray(routine.exercises) ? routine.exercises : [];
      if (entries.length > LIMITS.exercisesPerRoutine) fail('Ficha com exercícios acima do limite');
      const seen = new Set(), routineExercises = [];
      for (const entry of entries.slice(0, LIMITS.exercisesPerRoutine)) {
        const global = ensureExercise(entry);
        if (!global || seen.has(global.id)) continue;
        seen.add(global.id);
        routineExercises.push({
          id: global.id, name: global.name,
          setCount: number(entry.setCount ?? 3, { min: 1, max: LIMITS.setsPerExercise, integer: true }, 'Quantidade de séries')
        });
      }
      routines.push({ id: uniqueId(routine.id, 'routine'), name, archived: Boolean(routine.archived), exercises: routineExercises });
    }

    const sessions = [];
    for (const session of data.sessions.slice(0, LIMITS.sessions)) {
      if (!session || typeof session !== 'object' || Array.isArray(session)) { fail('Treino inválido no backup'); continue; }
      const startedAt = validTimestamp(session.startedAt || session.date, { now })
        || (Number.isSafeInteger(Number(session.id)) && Number(session.id) > Date.UTC(2000, 0, 1)
          ? validTimestamp(new Date(Number(session.id)).toISOString(), { now }) : null);
      if (!startedAt) { fail('Data de treino inválida no backup'); continue; }
      if (!Array.isArray(session.exercises)) fail('Exercícios do treino inválidos no backup');
      const entries = Array.isArray(session.exercises) ? session.exercises : [];
      if (entries.length > LIMITS.exercisesPerRoutine) fail('Treino com exercícios acima do limite');
      const sessionExercises = [];
      for (const entry of entries.slice(0, LIMITS.exercisesPerRoutine)) {
        const global = ensureExercise(entry);
        if (!global) continue;
        if (!Array.isArray(entry.sets)) fail('Séries inválidas no backup');
        const sets = Array.isArray(entry.sets) ? entry.sets : [];
        if (sets.length > LIMITS.setsPerExercise) fail('Séries acima do limite no backup');
        sessionExercises.push({
          exerciseId: global.id, name: global.name,
          sets: sets.slice(0, LIMITS.setsPerExercise).map(set => ({
            weight: number(set?.weight ?? 0, { min: 0, max: LIMITS.loadKg, decimals: 3 }, 'Carga'),
            reps: number(set?.reps ?? 0, { min: 0, max: LIMITS.reps, integer: true }, 'Repetições')
          }))
        });
      }
      const routine = routines.find(item => item.id === Number(session.routineId))
        || routines.find(item => exerciseKey(item.name) === exerciseKey(session.routineName));
      sessions.push({
        id: uniqueId(session.id, 'session'),
        routineId: routine ? routine.id : null,
        routineName: routine ? routine.name : text(session.routineName || 'Treino', LIMITS.routineName, 'Nome de ficha'),
        startedAt, date: startedAt, exercises: sessionExercises
      });
    }

    const rawActivities = Array.isArray(data.activities) ? data.activities : [];
    const activityCatalog = normalizeActivityCatalog(data.activityCatalog, rawActivities, now)
      .slice(0, LIMITS.activityCatalog)
      .map(item => ({ ...item, id: uniqueId(item.id, 'catalog') }));
    const catalogActivity = new Map(activityCatalog.map(item => [exerciseKey(item.name), item]));
    const activities = [];
    for (const activity of rawActivities.slice(0, LIMITS.activities)) {
      if (!activity || typeof activity !== 'object' || Array.isArray(activity)) { fail('Atividade inválida no backup'); continue; }
      const type = text(activity.type, LIMITS.activityName, 'Nome de atividade');
      const catalogItem = catalogActivity.get(exerciseKey(type));
      if (!type || !catalogItem) { fail('Atividade fora do catálogo no backup'); continue; }
      if (!isValidDateString(activity.date, { now })) { fail('Data de atividade inválida no backup'); continue; }
      const optional = (value, rules, label) => value === null || value === undefined || value === ''
        ? null : number(value, rules, label);
      activities.push({
        id: uniqueId(activity.id, 'activity'), type: catalogItem.name, date: activity.date,
        duration: number(activity.duration, { min: 1, max: LIMITS.durationMinutes, integer: true }, 'Duração'),
        distance: optional(activity.distance, { min: 0, max: LIMITS.distanceKm, decimals: 2 }, 'Distância'),
        calories: optional(activity.calories, { min: 0, max: LIMITS.calories, integer: true }, 'Calorias'),
        notes: optionalText(activity.notes, LIMITS.activityNotes, 'Observações da atividade')
      });
    }

    const weights = {};
    const rawWeights = data.weights && typeof data.weights === 'object' && !Array.isArray(data.weights) ? data.weights : {};
    if (data.weights !== undefined && (typeof data.weights !== 'object' || Array.isArray(data.weights))) fail('Pesos inválidos no backup');
    for (const [date, value] of Object.entries(rawWeights)) {
      const parsed = validNumber(value, { min: 1, max: LIMITS.bodyWeightKg, decimals: 1 });
      if (!isValidDateString(date, { now }) || parsed === null) { fail('Peso inválido no backup'); continue; }
      weights[date] = parsed;
    }
    return { routines, sessions, activities, activityCatalog, exercises, weights };
  }

  function normalizeImportedBackup(data, now = Date.now()) {
    return normalizeTrainingData(data, { strict: true, now });
  }

  function normalizeStoredData(data, now = Date.now()) {
    return normalizeTrainingData(data, { strict: false, now });
  }

  function shortStampLabel(value){const d=new Date(value);if(Number.isNaN(d.getTime()))return String(value||'');const wd=['dom','seg','ter','qua','qui','sex','sáb'][d.getDay()];const pad=n=>String(n).padStart(2,'0');return wd+', '+pad(d.getDate())+'/'+pad(d.getMonth()+1)+'/'+d.getFullYear()+' · '+pad(d.getHours())+':'+pad(d.getMinutes())}

  // --- Lógica pura de sincronização (extraída de cloud-sync.js) ---

  function canonicalSyncData(value, key = '') {
    if (Array.isArray(value)) return '[' + value.map(item => canonicalSyncData(item, key)).join(',') + ']';
    if (value && typeof value === 'object') {
      // createdAt de catálogos é gerado pela normalização quando ausente;
      // não pode transformar dados idênticos em conflito de sincronização.
      const keys = Object.keys(value).filter(name => !(name === 'createdAt' && (key === 'exercises' || key === 'activityCatalog')));
      return '{' + keys.sort().map(name => JSON.stringify(name) + ':' + canonicalSyncData(value[name], name)).join(',') + '}';
    }
    return JSON.stringify(value);
  }

  function sameSyncData(a, b) {
    return canonicalSyncData(a) === canonicalSyncData(b);
  }

  function emptyTrainingData(now = Date.now()) {
    return {
      routines: [],
      sessions: [],
      activities: [],
      activityCatalog: normalizeActivityCatalog(null, [], now),
      exercises: [],
      weights: {}
    };
  }

  function hasTrainingRecords(data) {
    return Boolean(
      data && (
        (Array.isArray(data.routines) && data.routines.length) ||
        (Array.isArray(data.sessions) && data.sessions.length) ||
        (Array.isArray(data.exercises) && data.exercises.length) ||
        (Array.isArray(data.activities) && data.activities.length) ||
        (data.weights && Object.keys(data.weights).length)
      )
    );
  }

  function trainingDataSummary(data) {
    const safe = data || {};
    return [
      plural((safe.routines || []).length, 'ficha', 'fichas'),
      plural((safe.sessions || []).length, 'treino', 'treinos'),
      plural((safe.exercises || []).length, 'exercício', 'exercícios'),
      plural((safe.activities || []).length, 'atividade', 'atividades'),
      Object.keys(safe.weights || {}).length + ' pesagem(ns)'
    ].join(' · ');
  }

  function parseCachedSessionUserId(raw) {
    try {
      const session = JSON.parse(raw || 'null');
      const id = session?.user?.id;
      return typeof id === 'string' && id.length >= 20 ? id : null;
    } catch {
      return null;
    }
  }

  // Decide o que fazer quando já existe registro remoto, comparando a cópia
  // local, a remota (ambas normalizadas) e a última sincronização conhecida.
  // 'load-remote-local' carrega a nuvem preservando a cópia local em backup
  // de segurança; 'load-remote' carrega sem backup (dados já iguais);
  // 'push-local' envia a cópia local; 'conflict*' pede escolha ao usuário.
  function decideCloudSync({ localPayload, remotePayload, metaPayload }) {
    if (!localPayload || !hasTrainingRecords(localPayload)) return 'load-remote-local';
    if (sameSyncData(localPayload, remotePayload)) return 'load-remote';
    if (metaPayload) {
      if (sameSyncData(localPayload, metaPayload)) return 'load-remote-local';
      if (sameSyncData(remotePayload, metaPayload)) return 'push-local';
      return 'conflict';
    }
    return 'conflict-no-meta';
  }

  function normalizeRemoteSessionDates(payload, now = Date.now()) {
    const copy = JSON.parse(JSON.stringify(payload));
    let needsNormalization = false;
    if (Array.isArray(copy?.sessions)) {
      copy.sessions.forEach(session => {
        if (!session || typeof session !== 'object' || Array.isArray(session)) return;
        const startedAt = session.startedAt || session.date || new Date(Number(session.id) || now).toISOString();
        if (session.startedAt !== startedAt || session.date !== startedAt) needsNormalization = true;
        session.startedAt = startedAt;
        session.date = startedAt;
      });
    }
    return { payload: copy, needsNormalization };
  }

  function shouldRecordUserActivity(lastAttempt, now, intervalMs) {
    const last = Number(lastAttempt || 0);
    return !(Number.isFinite(last) && last > 0 && now - last < intervalMs);
  }

  function friendlyCloudError(error) {
    const message = String(error?.message || error || '');
    if (/Invalid login credentials/i.test(message)) return 'E-mail ou senha incorretos.';
    if (/Email not confirmed/i.test(message)) return 'Confirme seu e-mail antes de entrar.';
    if (/User already registered/i.test(message)) return 'Este e-mail já possui uma conta. Entre com sua senha.';
    if (/Password should be at least|password.*characters/i.test(message)) return 'A senha não atende ao tamanho mínimo exigido.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return 'Verifique sua conexão com a internet.';
    if (/relation .* does not exist|Could not find the table/i.test(message)) return 'A tabela do Meu Treino não foi encontrada no banco.';
    if (/row-level security|permission denied/i.test(message)) return 'O banco recusou o acesso. Confira a sessão e as políticas de segurança.';
    return message || 'Ocorreu um erro inesperado.';
  }

  return {
    LIMITS, cleanText, textLength, truncateText, validText, validNumber,
    isValidDateString, validTimestamp, parseDecimalInput, formatDecimalInput, formatOneDecimal, plural, esc,
    localDate, dateLabel, stampLabel, shortStampLabel, workoutTopMetaLabel, sessionVolume,
    chartLabelIndexes, exerciseKey, normalizeActivityCatalog,
    normalizeImportedBackup, normalizeStoredData, normalizeTrainingData, DEFAULT_ACTIVITY_CATALOG,
    canonicalSyncData, sameSyncData, emptyTrainingData, hasTrainingRecords,
    trainingDataSummary, parseCachedSessionUserId, decideCloudSync,
    normalizeRemoteSessionDates, shouldRecordUserActivity, friendlyCloudError
  };
});
