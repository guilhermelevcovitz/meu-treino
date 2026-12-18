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

  return { parseDecimalInput, formatDecimalInput, esc, localDate, dateLabel, stampLabel, sessionVolume, chartLabelIndexes };
});
