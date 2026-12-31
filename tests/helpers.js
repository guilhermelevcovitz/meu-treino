// Helpers únicos da suíte: seed, mock do Supabase, diálogos, arraste e
// espera por condição de layout. Nenhum teste copia setup nem dorme tempo fixo.
const { expect } = require('@playwright/test');
const SUPABASE_VENDOR_ROUTE = '**/assets/vendor/supabase-*.js';

async function seedData(page, data) {
  await page.evaluate(value => localStorage.setItem('meuTreinoDataV2', JSON.stringify(value)), data);
  await page.reload();
}

async function waitForLayout(page) {
  await page.evaluate(() => document.fonts.ready.then(() => new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  })));
}

async function dragBy(page, locator, dx, dy) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('elemento sem caixa para arrastar');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 12 });
  await page.mouse.up();
}

// Arrasto por toque real via CDP: o gesto do Card precisa funcionar com
// polegar (arco diagonal, velocidade), não só com mouse em linha reta.
async function touchDrag(page, start, dx, dy, options = {}) {
  const session = await page.context().newCDPSession(page);
  const steps = options.steps || 16;
  const point = (x, y) => [{ x, y, id: 1 }];
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(start.x, start.y) });
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = start.x + dx * t;
      const y = start.y + dy * t + (options.arc || 0) * Math.sin(Math.PI * t);
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(x, y) });
      if (options.onMove && i === Math.ceil(steps / 2)) await options.onMove();
      if (options.stepDelay) await page.waitForTimeout(options.stepDelay);
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await session.detach().catch(() => {});
  }
}

async function submitAppPrompt(page, value) {
  const dialog = page.locator('#appDialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveClass(/appActionDialog/);
  await dialog.locator('#appDialogInput').fill(value);
  await dialog.locator('#appDialogConfirm').click();
}

async function confirmAppDialog(page) {
  const dialog = page.locator('#appDialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('#appDialogConfirm').click();
}

async function preserveSavedWorkoutDraft(page) {
  const dialog = page.locator('#appDialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Deseja continuar de onde parou?');
  await dialog.getByRole('button', { name: 'Agora não' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Manter rascunho' }).click();
}

async function installCloudMock(page, { userId, remotePayload = null, revision = 1 }) {
  const remoteRow = remotePayload ? {
    user_id: userId,
    payload: remotePayload,
    format_version: 1,
    revision,
    updated_at: '2026-12-17T00:00:00.000Z'
  } : null;
  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: `
      (() => {
        const clone = value => JSON.parse(JSON.stringify(value));
        const state = { row: ${JSON.stringify(remoteRow)}, updates: [], insertions: [] };
        window.__cloudMock = state;
        window.supabase = {
          createClient() {
            return {
              auth: {
                onAuthStateChange() {},
                async getSession() {
                  return { data: { session: { user: { id: ${JSON.stringify(userId)}, email: 'qa@meutreino.test' } } }, error: null };
                },
                async signOut() { return { error: null }; },
                async signInWithPassword({ email, password }) {
                  (state.signInCalls = state.signInCalls || []).push({ email });
                  return password === 'senha-certa'
                    ? { data: { user: { id: ${JSON.stringify(userId)}, email } }, error: null }
                    : { data: {}, error: { message: 'Invalid login credentials' } };
                }
              },
              rpc(name) { (state.rpcCalls = state.rpcCalls || []).push(name); return Promise.resolve({ data: null, error: null }); },
              from() {
                return {
                  select() {
                    const query = {
                      eq() { return query; },
                      async maybeSingle() { return { data: clone(state.row), error: null }; }
                    };
                    return query;
                  },
                  insert(values) {
                    const query = {
                      select() { return query; },
                      async single() {
                        state.insertions.push(clone(values));
                        state.row = { ...clone(values), revision: 1, updated_at: '2026-12-17T00:00:00.000Z' };
                        return { data: clone(state.row), error: null };
                      }
                    };
                    return query;
                  },
                  update(values) {
                    const query = {
                      expectedRevision: null,
                      eq(column, value) {
                        if (column === 'revision') this.expectedRevision = value;
                        return this;
                      },
                      select() { return this; },
                      async maybeSingle() {
                        state.updates.push(clone(values));
                        if (!state.row || state.row.revision !== this.expectedRevision) return { data: null, error: null };
                        state.row = { ...state.row, ...clone(values) };
                        return { data: clone(state.row), error: null };
                      }
                    };
                    return query;
                  }
                };
              }
            };
          }
        };
      })();
    `
  }));
}

function cloudPayload(name, weight) {
  return {
    routines: [{ id: 2101, name, archived: false, exercises: [{ id: 2102, name: 'Supino' }] }],
    sessions: [],
    activities: [],
    activityCatalog: [],
    exercises: [{ id: 2102, name: 'Supino', notes: '' }],
    weights: { '2026-12-17': weight }
  };
}


module.exports = { SUPABASE_VENDOR_ROUTE, seedData, waitForLayout, dragBy, touchDrag, submitAppPrompt, confirmAppDialog, preserveSavedWorkoutDraft, installCloudMock, cloudPayload };
