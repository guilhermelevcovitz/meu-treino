/* Núcleo puro do Meu Treino: sem DOM, sem estado, testável em Node e no navegador. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MeuTreinoCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  function parseDecimalInput(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    const normalized = raw.replace(',', '.');
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return NaN;
    const number = Number(normalized);
    return Number.isFinite(number) ? number : NaN;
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
    return String(name || '').trim().toLocaleLowerCase('pt-BR');
  }

  function normalizeActivityCatalog(catalog, activityRecords = [], now = Date.now()) {
    const result = [], seen = new Set();
    const add = entry => {
      const name = String(typeof entry === 'string' ? entry : entry?.name || '').trim();
      if (!name) return;
      const key = name.toLocaleLowerCase('pt-BR');
      if (seen.has(key)) return;
      seen.add(key);
      const source = entry && typeof entry === 'object' ? entry : {};
      result.push({
        id: Number.isSafeInteger(Number(source.id)) && Number(source.id) > 0 ? Number(source.id) : now + result.length,
        name,
        createdAt: source.createdAt || new Date(now).toISOString()
      });
    };
    if (Array.isArray(catalog)) catalog.forEach(add);
    else DEFAULT_ACTIVITY_CATALOG.forEach(add);
    (Array.isArray(activityRecords) ? activityRecords : []).forEach(item => add(item?.type));
    return result;
  }

  // Fronteira de confiança de backup/nuvem: IDs só inteiros seguros, números
  // só finitos, chaves de peso só datas AAAA-MM-DD. Lança em formato inválido.
  function normalizeImportedBackup(data, now = Date.now()) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.routines) || !Array.isArray(data.sessions)) {
      throw new Error('Formato de backup inválido');
    }
    let nextId = now;
    const makeId = () => nextId++;
    const safeId = value => { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : makeId(); };
    const safeNumber = (value, fallback = null) => { const n = Number(value); return Number.isFinite(n) ? n : fallback; };
    const imported = {
      ...data,
      routines: data.routines.map(r => {
        if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error('Ficha inválida no backup');
        return { ...r, id: safeId(r.id), name: String(r.name || ''), exercises: Array.isArray(r.exercises) ? r.exercises : [] };
      }),
      sessions: data.sessions.map(s => {
        if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('Treino inválido no backup');
        return { ...s, id: safeId(s.id), routineId: s.routineId == null ? s.routineId : safeId(s.routineId), exercises: Array.isArray(s.exercises) ? s.exercises : [] };
      }),
      activities: (Array.isArray(data.activities) ? data.activities : [])
        .filter(a => a && typeof a === 'object' && !Array.isArray(a))
        .map(a => ({ ...a, id: safeId(a.id), type: String(a.type || ''), date: String(a.date || ''), duration: safeNumber(a.duration, 0), distance: safeNumber(a.distance), calories: safeNumber(a.calories) })),
      activityCatalog: normalizeActivityCatalog(data.activityCatalog, Array.isArray(data.activities) ? data.activities : [], now),
      exercises: Array.isArray(data.exercises) ? data.exercises : [],
      weights: Object.fromEntries(
        Object.entries(data.weights && typeof data.weights === 'object' && !Array.isArray(data.weights) ? data.weights : {})
          .filter(([date, value]) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Number(value)))
          .map(([date, value]) => [date, Number(value)])
      )
    };
    const catalog = new Map();
    const ensureCatalogExercise = entry => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry) || !String(entry.name || '').trim()) throw new Error('Exercício inválido no backup');
      const name = String(entry.name).trim(), key = exerciseKey(name);
      let global = catalog.get(key);
      if (!global) {
        global = { id: safeId(entry.id), name, notes: String(entry.notes || ''), createdAt: entry.createdAt || new Date(now).toISOString() };
        catalog.set(key, global);
        imported.exercises.push(global);
      } else if (!global.notes && entry.notes) {
        global.notes = String(entry.notes);
      }
      return global;
    };
    imported.exercises = imported.exercises.filter(e => e && typeof e === 'object' && !Array.isArray(e) && String(e.name || '').trim());
    const originalExercises = imported.exercises;
    imported.exercises = [];
    originalExercises.forEach(ensureCatalogExercise);
    imported.routines.forEach(r => {
      r.exercises = r.exercises.map(entry => {
        const global = ensureCatalogExercise(entry), item = { ...entry, id: global.id, name: global.name };
        delete item.notes;
        delete item.favorite;
        return item;
      });
    });
    imported.sessions.forEach(s => {
      const routine = imported.routines.find(r => r.id === s.routineId) || imported.routines.find(r => r.name === s.routineName);
      s.exercises = s.exercises.map(entry => {
        const global = ensureCatalogExercise(entry);
        return { ...entry, exerciseId: global.id, name: global.name, sets: (Array.isArray(entry.sets) ? entry.sets : []).map(set => ({ weight: safeNumber(set?.weight, 0), reps: safeNumber(set?.reps, 0) })) };
      });
      if (!s.routineId && routine) s.routineId = routine.id;
      if (!s.startedAt) s.startedAt = s.date || new Date(Number(s.id) || now).toISOString();
      s.date = s.startedAt;
    });
    return imported;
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
    parseDecimalInput, formatDecimalInput, formatOneDecimal, plural, esc,
    localDate, dateLabel, stampLabel, shortStampLabel, sessionVolume,
    chartLabelIndexes, exerciseKey, normalizeActivityCatalog,
    normalizeImportedBackup, DEFAULT_ACTIVITY_CATALOG,
    canonicalSyncData, sameSyncData, emptyTrainingData, hasTrainingRecords,
    trainingDataSummary, parseCachedSessionUserId, decideCloudSync,
    normalizeRemoteSessionDates, shouldRecordUserActivity, friendlyCloudError
  };
});
