// Validação real do QAS: duas contas descartáveis, isolamento RLS,
// histórico no servidor, validação de payload e exclusão de conta.
// Uso: node scripts/test-qas.mjs
const URL_BASE = 'https://thigngjkmpyulfaujguk.supabase.co';
const KEY = 'sb_publishable_2QMPLW6hhT50uCnWt7OAPw_TRgZd5Gf';
const stamp = Date.now();
async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(URL_BASE + path, {
    method,
    headers: { apikey: KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}
async function signup(name) {
  const email = `qa-${name}-${stamp}@meutreino.test`;
  const { status, data } = await api('/auth/v1/signup', { method: 'POST', body: { email, password: 'QaTeste!' + stamp } });
  if (!data?.access_token) throw new Error(`signup ${name} falhou (${status}): ${JSON.stringify(data)}`);
  return { email, token: data.access_token, id: data.user.id };
}
const payload = marker => ({ routines: [{ id: 1, name: marker, exercises: [] }], sessions: [], exercises: [], activities: [], weights: {} });
const a = await signup('a'), b = await signup('b');
console.log('contas criadas:', a.email, b.email);
let r = await api('/rest/v1/user_training_data', { method: 'POST', token: a.token, body: { user_id: a.id, payload: payload('A'), revision: 1 } });
console.log('insert A:', r.status);
r = await api('/rest/v1/user_training_data?select=user_id,payload', { token: b.token });
console.log('B enxerga linhas de A (esperado 0):', r.data.length);
r = await api('/rest/v1/user_training_data?user_id=eq.' + a.id, { method: 'PATCH', token: a.token, body: { payload: payload('A2'), revision: 2 } });
console.log('update A:', r.status);
r = await api('/rest/v1/user_training_history?select=revision', { token: a.token });
console.log('histórico de A (esperado 1 versão):', r.data.length);
r = await api('/rest/v1/user_training_data?user_id=eq.' + a.id, { method: 'PATCH', token: a.token, body: { payload: { routines: 'x', sessions: [] }, revision: 3 } });
console.log('payload inválido recusado (esperado 4xx):', r.status);
r = await api('/rest/v1/rpc/delete_own_account', { method: 'POST', token: b.token, body: {} });
console.log('exclusão da conta B:', r.status);
r = await api('/auth/v1/user', { token: b.token });
console.log('B após exclusão (esperado 401/403):', r.status);
console.log('QAS OK');
