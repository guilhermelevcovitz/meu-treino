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

  return { parseDecimalInput, formatDecimalInput, esc, localDate, dateLabel, stampLabel, sessionVolume };
});
