const { test, expect } = require('@playwright/test');
const { SUPABASE_VENDOR_ROUTE, seedData, waitForLayout, dragBy, touchDrag, submitAppPrompt, confirmAppDialog, preserveSavedWorkoutDraft, installCloudMock, cloudPayload } = require('./helpers');


test.beforeEach(async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => {
    const text = message.text();
    // Único erro esperado: rede desligada no teste offline. Asset 404 e
    // qualquer outro erro de recurso continuam reprovando.
    if (message.type() === 'error' && !text.includes('ERR_INTERNET_DISCONNECTED')) {
      pageErrors.push(text);
    }
  });
  await page.addInitScript(() => {
    const testUserId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const nativeGetItem = Storage.prototype.getItem;
    const nativeSetItem = Storage.prototype.setItem;
    const nativeRemoveItem = Storage.prototype.removeItem;
    function scopedKey(key) {
      if (this !== window.localStorage) return key;
      let session = null;
      try { session = JSON.parse(nativeGetItem.call(localStorage, 'meu-treino-auth-v1') || 'null'); } catch {}
      if (session?.user?.id !== testUserId) return key;
      if (key === 'meuTreinoDataV2' || key === 'meuTreinoWorkoutDraftV1') return key + ':' + testUserId;
      return key;
    }
    Storage.prototype.getItem = function(key) {
      return nativeGetItem.call(this, scopedKey.call(this, key));
    };
    Storage.prototype.setItem = function(key, value) {
      return nativeSetItem.call(this, scopedKey.call(this, key), value);
    };
    Storage.prototype.removeItem = function(key) {
      return nativeRemoveItem.call(this, scopedKey.call(this, key));
    };
    if (sessionStorage.getItem('__meuTreinoTestSessionSeeded')) return;
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({
      user: { id: testUserId, email: 'qa@meutreino.test' }
    }));
    sessionStorage.setItem('__meuTreinoTestSessionSeeded', '1');
  });
  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  // Turnstile real recusa localhost e polui o console; testes específicos
  // registram o próprio mock depois e têm precedência sobre este padrão.
  await page.route('**/turnstile/v0/api.js*', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: `let cb;window.turnstile={render(el,opts){cb=opts.callback;return 'widget-padrao';},execute(){setTimeout(()=>cb('token-padrao'),0);},reset(){}};` }));
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  page.__pageErrors = pageErrors;
});

test.afterEach(async ({ page }) => {
  expect(page.__pageErrors || []).toEqual([]);
});



test('reordenação por arrastar na edição da ficha persiste a ordem sem alterar os exercícios', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2:' + 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', JSON.stringify({
    routines:[{id:801,name:'Ficha A',archived:false,exercises:[
      {id:811,name:'Supino reto'},{id:812,name:'Remada curvada'},{id:813,name:'Desenvolvimento'}
    ]}],
    sessions:[],activities:[],activityCatalog:[],
    exercises:[
      {id:811,name:'Supino reto',notes:''},{id:812,name:'Remada curvada',notes:''},{id:813,name:'Desenvolvimento',notes:''}
    ],weights:{}
  })));
  await page.reload();
  await page.getByRole('button',{name:/Academia/}).click();
  await page.locator('#routines [data-routine-id="801"]').click();
  const list=page.locator('#routineExercises');
  const names=()=>list.locator('.routineExerciseName').allTextContents();
  await expect.poll(names).toEqual(['Supino reto','Remada curvada','Desenvolvimento']);
  const grip=list.locator('.routineExerciseGrip').nth(2);
  const target=list.locator('.routineExerciseItem').nth(0);
  const from=await grip.boundingBox(),to=await target.boundingBox();
  await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
  await page.mouse.down();
  await page.mouse.move(from.x+from.width/2,from.y+from.height/2-8,{steps:3});
  await page.mouse.move(to.x+to.width/2,to.y+to.height*0.25,{steps:12});
  await page.mouse.up();
  await expect.poll(names).toEqual(['Desenvolvimento','Supino reto','Remada curvada']);
  await expect(list.locator('.stepperCompact > span').allTextContents()).resolves.toEqual(['3 séries','3 séries','3 séries']);
  await expect(list.locator('.routineExerciseItem').last()).toHaveCSS('border-top-width','1px');
  await expect(list.locator('.routineExerciseItem').last()).toHaveCSS('border-right-width','1px');
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('meuTreinoDataV2:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')));
  expect(stored.routines[0].exercises.map(ex=>ex.id)).toEqual([813,811,812]);
  expect(stored.exercises).toHaveLength(3);
});

test('reordenação das fichas usa arraste animado e preserva fichas arquivadas e histórico', async ({ page }) => {
  const sessions=[{id:991,routineId:902,routineName:'Ficha B',startedAt:'2026-12-10T10:00:00.000Z',exercises:[]}];
  await page.evaluate(({sessions}) => localStorage.setItem('meuTreinoDataV2:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', JSON.stringify({
    routines:[
      {id:901,name:'Ficha A',archived:false,exercises:[]},
      {id:902,name:'Ficha B',archived:false,exercises:[]},
      {id:903,name:'Ficha C',archived:false,exercises:[]},
      {id:904,name:'Ficha arquivada',archived:true,exercises:[]}
    ],
    sessions,activities:[],activityCatalog:[],exercises:[],weights:{}
  })), {sessions});
  await page.reload();
  await page.getByRole('button',{name:/Academia/}).click();
  const list=page.locator('#routines');
  const cards=list.locator('.routineCard');
  const names=()=>cards.locator('.grow b').allTextContents();
  await expect.poll(names).toEqual(['Ficha A','Ficha B','Ficha C']);
  const grip=cards.nth(1).locator('.routineCardGrip');
  const target=cards.nth(0);
  await list.scrollIntoViewIfNeeded();
  await expect(grip).toBeInViewport();
  const from=await grip.boundingBox(),to=await target.boundingBox();
  await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
  await page.mouse.down();
  await page.mouse.move(from.x+from.width/2,from.y+from.height/2-8,{steps:3});
  await expect(page.locator('.routineCardGhost')).toHaveCount(1);
  await page.mouse.move(to.x+to.width/2,to.y+to.height*0.25,{steps:12});
  await page.mouse.up();
  await expect.poll(names).toEqual(['Ficha B','Ficha A','Ficha C']);
  await expect(page.locator('.routineCardGhost')).toHaveCount(0);
  await expect(page.locator('.routineCardDragging')).toHaveCount(0);
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('meuTreinoDataV2:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')));
  expect(stored.routines.map(r=>r.id)).toEqual([902,901,903,904]);
  expect(stored.routines[3].archived).toBe(true);
  expect(stored.sessions).toHaveLength(1);
  expect(stored.sessions[0].id).toBe(sessions[0].id);
  expect(stored.sessions[0].routineId).toBe(sessions[0].routineId);
  expect(stored.sessions[0].startedAt).toBe(sessions[0].startedAt);
  expect(stored.sessions[0].date).toBe(sessions[0].startedAt);
});

test('ordem das fichas também pode ser alterada pelo teclado', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', JSON.stringify({
    routines:[
      {id:921,name:'Ficha A',archived:false,exercises:[]},
      {id:922,name:'Ficha B',archived:false,exercises:[]},
      {id:923,name:'Ficha C',archived:false,exercises:[]}
    ],
    sessions:[],activities:[],activityCatalog:[],exercises:[],weights:{}
  })));
  await page.reload();
  await page.getByRole('button',{name:/Academia/}).click();
  const cards=page.locator('#routines .routineCard');
  await cards.nth(2).locator('.routineCardGrip').press('ArrowUp');
  await expect(cards.locator('.grow b')).toHaveText(['Ficha A','Ficha C','Ficha B']);
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('meuTreinoDataV2:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')));
  expect(stored.routines.map(r=>r.id)).toEqual([921,923,922]);
});

test('primeira abertura sem sessão mostra página inicial de acesso em vez do aplicativo', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.removeItem('meu-treino-auth-v1');
    localStorage.removeItem('meuTreinoCloudLastUserV1');
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [{ id: 12, name: 'Ficha com rascunho', archived: false, exercises: [{ id: 13, name: 'Supino' }] }],
      sessions: [], activities: [], activityCatalog: [],
      exercises: [{ id: 13, name: 'Supino', notes: '' }], weights: {}
    }));
    localStorage.setItem('meuTreinoWorkoutDraftV1', JSON.stringify({
      workout: {
        id: 14, routineId: 12, routineName: 'Ficha com rascunho',
        startedAt: '2026-12-11T12:00:00.000Z',
        exercises: [{ exerciseId: 13, name: 'Supino', sets: [{ weight: 20, reps: 8 }] }]
      },
      refMode: 'exercise'
    }));
  });
  await page.reload();
  await expect(page.locator('#page-login')).toBeVisible();
  await expect(page.locator('#cloudLoginStatus')).not.toContainText('Entre na sua conta para acessar seus treinos.');
  await expect(page.locator('#page-login .loginLogo')).toBeVisible();
  await expect(page.locator('#cloudEmail')).toBeVisible();
  await expect(page.locator('#cloudPassword')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Primeiro acesso? Criar conta' })).toBeDisabled();
  await expect(page.locator('header')).toBeHidden();
  await expect(page.locator('#page-login')).not.toContainText('Entrar ou criar uma conta');
  await expect(page.locator('#page-home')).toBeHidden();
  await expect(page.locator('#appNavigation')).toBeHidden();
  await expect(page.locator('#settingsBtn')).toBeHidden();
  await expect(page.locator('#appDialog[open]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('meuTreinoWorkoutDraftV1'))).not.toBeNull();
});

test('ações de diálogo e folha: par lado a lado em metades iguais, em toda superfície', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'layout mobile');
  // Abre cada diálogo/folha existente nas fontes do app e mede todo par de
  // botões de ação lado a lado: mesma largura, mesma altura, mesmo topo.
  const surfaces = await page.evaluate(() => [
    ...[...document.querySelectorAll('dialog[id]')].map(e => e.id),
    ...[...document.querySelectorAll('.sheetOverlay[id]')].map(e => e.id)
  ]);
  expect(surfaces.length).toBeGreaterThan(0);
  const failures = [];
  let pairs = 0;
  for (const id of surfaces) {
    await page.evaluate(surfaceId => {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      document.querySelectorAll('.sheetOverlay').forEach(e => e.classList.add('hidden'));
      const el = document.getElementById(surfaceId);
      if (el.tagName === 'DIALOG') { try { el.showModal(); } catch {} }
      else el.classList.remove('hidden');
    }, id);
    await waitForLayout(page);
    const found = await page.evaluate(surfaceId => {
      const root = document.getElementById(surfaceId);
      const out = [];
      for (const parent of root.querySelectorAll('*')) {
        const kids = [...parent.children].filter(e => e.tagName === 'BUTTON' && e.getBoundingClientRect().width > 0);
        if (kids.length !== 2) continue;
        const [a, b] = kids.map(e => e.getBoundingClientRect());
        if (Math.abs(a.top - b.top) > 1) continue;
        if (a.width < 80 || b.width < 80) continue;
        out.push({ surface: surfaceId, a: [a.width, a.height], b: [b.width, b.height],
          names: kids.map(e => e.textContent.trim().slice(0, 24)) });
      }
      return out;
    }, id);
    pairs += found.length;
    for (const f of found) {
      if (Math.abs(f.a[0] - f.b[0]) > 1 || Math.abs(f.a[1] - f.b[1]) > 1) failures.push(f);
    }
  }
  expect(pairs, 'nenhum par de ações medido').toBeGreaterThan(0);
  expect(failures, JSON.stringify(failures)).toEqual([]);
});

test('login e cadastro cabem na tela sem rolagem em alturas diferentes', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'layout mobile');
  await page.evaluate(() => { localStorage.removeItem('meu-treino-auth-v1'); });
  for (const height of [740, 804, 915]) {
    await page.setViewportSize({ width: 412, height });
    await page.reload();
    await expect(page.locator('#page-login')).toBeVisible();
    await expect(page.locator('#page-login')).not.toContainText('Entre com sua conta usando seu e-mail e senha.');
    const login = await page.evaluate(() => ({
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
      bodyOverflow: getComputedStyle(document.body).overflow,
      panelBottom: document.querySelector('.loginPanel').getBoundingClientRect().bottom,
      introBottom: document.querySelector('.loginIntro').getBoundingClientRect().bottom,
      panelTop: document.querySelector('.loginPanel').getBoundingClientRect().top
    }));
    expect(login.scrollH).toBeLessThanOrEqual(login.innerH + 1);
    expect(login.bodyOverflow).toBe('hidden');
    expect(login.panelBottom).toBeLessThanOrEqual(height);
    expect(login.panelTop - login.introBottom).toBeGreaterThanOrEqual(24);
    await page.evaluate(() => { document.getElementById('cloudSignUpBtn').disabled = false; });
    await page.locator('#cloudSignUpBtn').click();
    await expect(page.locator('#cloudPasswordConfirm')).toBeVisible();
    await expect(page.locator('#page-login')).not.toContainText('Preencha e confirme sua senha para criar a conta.');
    const signup = await page.evaluate(() => ({
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
      panelBottom: document.querySelector('.loginPanel').getBoundingClientRect().bottom
    }));
    expect(signup.scrollH).toBeLessThanOrEqual(signup.innerH + 1);
    expect(signup.panelBottom).toBeLessThanOrEqual(height);
  }
});

test('primeiro acesso foca e-mail, orientação é neutra e esqueci senha é link discreto', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'layout mobile');
  await page.evaluate(() => { localStorage.removeItem('meu-treino-auth-v1'); });
  await page.reload();
  await expect(page.locator('#page-login')).toBeVisible();
  await page.evaluate(() => { ['cloudSignUpBtn','cloudResetPasswordBtn'].forEach(id => { document.getElementById(id).disabled = false; }); });
  const resetBg = await page.locator('#cloudResetPasswordBtn').evaluate(el => getComputedStyle(el).backgroundColor);
  expect(['rgba(0, 0, 0, 0)', 'transparent']).toContain(resetBg);
  await page.locator('#cloudResetPasswordBtn').click();
  const status = page.locator('#cloudLoginStatus');
  await expect(status).toContainText('Informe o e-mail da sua conta para receber o link.');
  await expect(status).toHaveAttribute('data-state', 'info');
  const colors = await status.evaluate(el => ({ color: getComputedStyle(el).color, border: getComputedStyle(el).borderColor, danger: getComputedStyle(document.documentElement).getPropertyValue('--danger').trim() }));
  await page.evaluate(() => { document.getElementById('cloudSignUpBtn').disabled = false; });
  await page.locator('#cloudSignUpBtn').click();
  await expect(page.locator('#cloudPasswordConfirm')).toBeVisible();
  await expect(page.locator('#cloudEmail')).toBeFocused();
  await page.evaluate(() => { document.getElementById('cloudSignInBtn').disabled = false; });
  await page.locator('#cloudSignInBtn').click();
  await expect(page.locator('#cloudPasswordConfirm')).toBeHidden();
  await expect(page.locator('#cloudEmail')).toBeFocused();
});

test('abertura com sessão salva não pisca a tela de login', async ({ page }) => {
  await page.route('**/assets/js/cloud-sync.js*', async route => {
    await new Promise(resolve => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#bootScreen')).toBeVisible();
  await expect(page.locator('#page-login')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  await expect(page.locator('#bootScreen')).toBeHidden();
  await expect(page.locator('#page-login')).toBeHidden();
});

test('configurações têm voltar no título e retornam à página de origem de cada aba', async ({ page }) => {
  const settingsButton = page.locator('#settingsBtn');
  await expect(settingsButton).toBeVisible();
  const gear = settingsButton.locator('svg');
  await expect(gear.locator('path')).toHaveCount(1);
  await expect(gear.locator('circle')).toHaveAttribute('r', '3');

  for (const [tab, pageId] of [['#tab-home', '#page-home'], ['#tab-exercises', '#page-exercises'], ['#tab-activities', '#page-activities'], ['#tab-weight', '#page-weight']]) {
    await page.locator(tab).click();
    await expect(page.locator(pageId)).toBeVisible();
    await settingsButton.click();
    await expect(page.locator('#page-settings')).toBeVisible();
    await page.locator('#page-settings').getByRole('button', { name: 'Voltar para a página anterior' }).click();
    await expect(page.locator(pageId)).toBeVisible();
    await expect(page.locator('#page-settings')).toBeHidden();
  }
});

test('tocar em um dia do calendário abre resumo das sessões e atividades sem nova aba', async ({ page }) => {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  const key = [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
  await page.evaluate(({ key }) => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [{ id: 1, name: 'Ficha A', archived: false, exercises: [{ id: 2, name: 'Supino' }] }],
    sessions: [{ id: 3, routineId: 1, routineName: 'Ficha A', startedAt: key+'T10:30:00', exercises: [{ exerciseId: 2, name: 'Supino reto', sets: [{ weight: 20, reps: 10 }, { weight: 22, reps: 8 }] }] }],
    activities: [{ id: 4, type: 'Corrida', date: key, duration: 35, distance: 5, calories: 300, notes: 'Ritmo leve' }, { id: 5, type: 'Tênis', date: key, duration: 60, distance: 0, calories: 0, notes: '' }],
    activityCatalog: [], exercises: [{ id: 2, name: 'Supino', notes: '' }], weights: {}
  })), { key });
  await page.reload();
  const popupCountBefore = await page.evaluate(() => window.length);
  await page.locator('#trainingDays .dayCell[aria-label^="'+key+'"]').click();
  const dialog = page.locator('#daySummaryDialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Ficha A');
  await expect(dialog).toContainText('Supino reto');
  await expect(dialog).toContainText('2 séries');
  await expect(dialog).toContainText('Corrida');
  await expect(dialog).toContainText('35 min · 5 km · 300 kcal');
  await expect(dialog).toContainText('Ritmo leve');
  await expect(dialog).toContainText('60 min');
  expect(await dialog.textContent()).not.toMatch(/(^|\D)0 (km|kcal)/);
  await expect.poll(() => page.evaluate(() => window.length)).toBe(popupCountBefore);
  await dialog.getByRole('button', { name: 'Fechar resumo' }).click();
  await expect(dialog).not.toBeVisible();
  await page.evaluate(() => openActivityActions(5));
  await expect(page.locator('#actionSheet')).toContainText('Sem detalhes opcionais.');
  expect(await page.locator('#actionSheet').textContent()).not.toMatch(/(^|\D)0 (km|kcal)/);
});

test('preenche date em sessões antigas usando startedAt e preserva os demais dados', async ({ page }) => {
  const startedAt = '2026-12-10T22:00:00.000Z';
  const legacyDate = '2026-12-09T18:30:00.000Z';
  await page.evaluate(({ startedAt, legacyDate }) => {
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [{ id: 901, name: 'Ficha legada', archived: false, exercises: [{ id: 902, name: 'Supino' }] }],
      sessions: [
        { id: 903, routineId: 901, routineName: 'Ficha legada', startedAt, exercises: [{ exerciseId: 902, name: 'Supino', sets: [{ weight: 20, reps: 10 }] }] },
        { id: 904, routineId: 901, routineName: 'Ficha legada', date: legacyDate, exercises: [{ exerciseId: 902, name: 'Supino', sets: [{ weight: 25, reps: 8 }] }] }
      ],
      activities: [], exercises: [{ id: 902, name: 'Supino', notes: '' }], weights: {}
    }));
  }, { startedAt, legacyDate });
  await page.reload();

  const sessions = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')).sessions);
  expect(sessions[0].date).toBe(startedAt);
  expect(sessions[1].startedAt).toBe(legacyDate);
  expect(sessions[1].date).toBe(legacyDate);
  expect(sessions[0].exercises[0].sets[0]).toEqual({ weight: 20, reps: 10 });
  expect(sessions[1].exercises[0].sets[0]).toEqual({ weight: 25, reps: 8 });
});

test('dia sem registros também abre resumo vazio e datas futuras não são clicáveis', async ({ page }) => {
  await page.reload();
  const emptyDay = page.locator('#trainingDays .dayCell:not(.future)').first();
  await emptyDay.click();
  await expect(page.locator('#daySummaryDialog')).toContainText('Nenhuma atividade registrada neste dia.');
  await page.locator('#daySummaryDialog').getByRole('button', { name: 'Fechar resumo' }).click();
  const futureCells = page.locator('#trainingDays .dayCell.future');
  const expectedFutureDays = 6 - new Date().getDay();
  await expect(futureCells).toHaveCount(expectedFutureDays);
  if (expectedFutureDays > 0) await expect(futureCells.first()).toBeDisabled();
});

test('carrega a tela inicial e navega entre as áreas principais', async ({ page }) => {
  await expect(page.locator('body > header')).toHaveCount(1);
  await expect(page.locator('body > main')).toHaveCount(1);
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({ routines: [], sessions: [], activities: [], exercises: [{ id: 1, name: 'Supino' }], weights: {} })));
  await page.reload();
  await expect(page.locator('#catalogCount')).toHaveText('1');
  await expect(page.locator('#page-home').getByText('Últimas 3 semanas')).toBeVisible();
  await expect(page.locator('.dayWeekdays span')).toHaveText(['D', 'S', 'T', 'Q', 'Q', 'S', 'S']);
  await expect(page.locator('#trainingDays .dayCell')).toHaveCount(21);
  await expect(page.getByText('Mais recente à direita e abaixo os dias anteriores.')).toHaveCount(0);
  await expect(page.locator('#homeOnboarding')).toBeVisible();
  await page.getByRole('button', { name: /Academia/ }).click();
  await expect(page.getByRole('heading', { name: 'Academia' })).toBeVisible();
  await expect(page.locator('#routines')).toBeVisible();
  await expect(page.locator('#activityHistoryPeriodBtn')).toContainText('Últimos 30 dias');
  await page.getByRole('button', { name: /Peso/ }).click();
  await expect(page.getByRole('heading', { name: 'Peso' })).toBeVisible();
  await page.getByRole('button', { name: /Academia/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Academia' })).toBeVisible();
});

test('calendário inicial mostra três semanas alinhadas aos dias da semana', async ({ page }) => {
  const cells = page.locator('#trainingDays .dayCell');
  await expect(cells).toHaveCount(21);
  const alignment = await page.evaluate(() => {
    const heads = [...document.querySelectorAll('.dayWeekdays > *')];
    const cells = [...document.querySelectorAll('#trainingDays .dayCell')];
    return cells.map((cell, i) => {
      const c = cell.getBoundingClientRect(), h = heads[i % 7].getBoundingClientRect();
      return Math.abs((c.left + c.width / 2) - (h.left + h.width / 2));
    });
  });
  expect(Math.max(...alignment)).toBeLessThanOrEqual(1);
  const todayIndex = await cells.evaluateAll(nodes => nodes.findIndex(node => node.classList.contains('today')));
  expect(todayIndex).toBeGreaterThanOrEqual(14);
  expect(todayIndex).toBeLessThan(21);
});

test('favicon e manifesto usam o novo ícone da marca', async ({ page }) => {
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /meu-treino-logo\.svg/);
  const manifestResponse = await page.request.get(new URL('./manifest.webmanifest', page.url()).toString());
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = await manifestResponse.json();
  expect(manifest.icons.some(icon => /meu-treino-logo\.svg/.test(icon.src) && icon.sizes === 'any' && icon.type === 'image/svg+xml')).toBeTruthy();
  const iconResponse = await page.request.get(new URL('./assets/img/meu-treino-logo.svg', page.url()).toString());
  expect(iconResponse.ok()).toBeTruthy();
  expect(await iconResponse.text()).toContain('<svg');
});


test('usa diálogos internos no lugar de prompt, confirm e alert do navegador', async ({ page }) => {
  const nativeDialogs = [];
  page.on('dialog', async dialog => {
    nativeDialogs.push({ type: dialog.type(), message: dialog.message() });
    await dialog.dismiss();
  });

  await page.getByRole('button', { name: /Academia/ }).click();
  await page.getByRole('button', { name: /Criar ficha/ }).click();
  const promptDialog = page.locator('#appDialog');
  await expect(promptDialog).toBeVisible();
  await expect(promptDialog).toContainText('Nome da ficha');
  await expect(promptDialog.getByRole('heading', { name: 'Criar ficha' })).toBeVisible();
  await promptDialog.locator('#appDialogInput').fill('Ficha Modal');
  await promptDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('#routines')).not.toContainText('Ficha Modal');

  await page.getByRole('button', { name: /Criar ficha/ }).click();
  await submitAppPrompt(page, 'Ficha Modal');
  await expect(page.locator('#routineTitle')).toHaveText('Ficha Modal');

  const source = await (await page.request.get(new URL('./assets/js/app.js', page.url()).toString())).text();
  expect(source).not.toMatch(/\b(?:prompt|confirm|alert)\s*\(/);
  expect(nativeDialogs).toEqual([]);
});

test('cria uma ficha e cadastra um exercício no catálogo', async ({ page }) => {
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.getByRole('button', { name: /Criar ficha/ }).click();
  await submitAppPrompt(page, 'Ficha Playwright');
  await expect(page.getByRole('heading', { name: 'Ficha Playwright' })).toBeVisible();

  await page.locator('#tab-exercises').click();
  await page.getByRole('button', { name: /Catálogo de exercícios/ }).click();
  await page.getByRole('button', { name: /Cadastrar exercício/ }).click();
  await expect(page.locator('#appDialogConfirm')).toHaveText('Continuar');
  await submitAppPrompt(page, 'Exercício Playwright');
  await expect(page.locator('#appDialogConfirm')).toHaveText('Salvar');
  await submitAppPrompt(page, '');
  await expect(page.locator('#catalogList').getByText('Exercício Playwright')).toBeVisible();

  await page.getByRole('button', { name: /Academia/ }).first().click();
  await page.locator('#routines .routineCard').first().click();
  await page.getByRole('button', { name: /Adicionar exercício/ }).click();
  await page.locator('#exercisePickerField').click();
  await page.locator('#exercisePickerSearch').fill('Exercício Playwright');
  await page.locator('.sheetItem', { hasText: 'Exercício Playwright' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.locator('#routineExercises')).toContainText('Exercício Playwright');

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.routines).toHaveLength(1);
  expect(stored.exercises.some(item => item.name === 'Exercício Playwright')).toBeTruthy();
  expect(stored.routines[0].exercises.some(item => item.name === 'Exercício Playwright')).toBeTruthy();
});

test('registra uma atividade e um peso, mantendo os dados após recarregar', async ({ page }) => {
  await page.locator('#tab-activities').click();
  await page.locator('#tab-activities').click();
  await page.getByRole('button', { name: /Catálogo de atividades/ }).click();
  await page.getByRole('button', { name: /Cadastrar atividade/ }).click();
  await submitAppPrompt(page, 'Corrida');
  await page.locator('#tab-activities').click();
  await page.locator('#activityType').selectOption({ label: 'Corrida' });
  await page.locator('#activityDuration').fill('35');
  await page.locator('#activityOptional summary').click();
  await page.locator('#activityDistance').fill('5');
  await page.getByRole('button', { name: 'Salvar atividade' }).click();
  await expect(page.locator('#activityHistory')).toContainText('Corrida');

  await page.getByRole('button', { name: /Peso/ }).click();
  await page.locator('#weightValue').fill('78.5');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.locator('#weightList')).toContainText('78,5 kg');

  await page.reload();
  await page.getByRole('button', { name: /Peso/ }).click();
  await expect(page.locator('#weightList')).toContainText('78,5 kg');
  await page.getByRole('button', { name: /Academia/ }).first().click();
  await expect(page.locator('#activityHistory')).toContainText('Corrida');
});

 
test('restaura backup antigo e reconstrói o catálogo de exercícios', async ({ page }) => {
  await page.locator('#settingsBtn').click();
  await expect(page.locator('#page-settings')).toBeVisible();
  const legacyBackup = {
    routines: [{
      id: 101,
      name: 'Ficha antiga',
      exercises: [{ id: 201, name: 'Agachamento', notes: 'Manter a coluna neutra' }]
    }],
    sessions: []
  };

  await page.locator('#backupFile').setInputFiles({
    name: 'backup-antigo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(legacyBackup))
  });
  await confirmAppDialog(page);

  await expect(page.locator('#catalogCount')).toHaveText('1');
  await expect(page.locator('#routines')).toContainText('Ficha antiga');
  await page.getByRole('button', { name: /Peso/ }).click();
  await expect(page.locator('#weightList')).toContainText('Nenhum peso registrado.');
});

test('exibe observações cadastradas no catálogo durante o treino', async ({ page }) => {
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.evaluate(() => {
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [{
        id: 1,
        name: 'Treino de teste',
        exercises: [{ id: 10, name: 'Agachamento' }]
      }],
      sessions: [],
      activities: [],
      exercises: [{ id: 10, name: 'Agachamento', notes: 'Manter a coluna neutra' }],
      weights: {}
    }));
  });
  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.locator('#routines .routineCard').first().click();
  await page.getByRole('button', { name: /Iniciar treino/ }).click();
  await expect(page.locator('#workoutExercises')).toContainText('Manter a coluna neutra');
});

test('aba Peso: gráfico cabe sem rolagem e histórico tem rolagem própria', async ({ page }) => {
  await page.evaluate(() => {
    const weights = {};
    for (let i = 0; i < 30; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      weights[d.toISOString().slice(0, 10)] = 70 + (i % 5) * 0.4;
    }
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [], sessions: [], activities: [], exercises: [], weights
    }));
  });
  await page.reload();
  await page.getByRole('button', { name: /Peso/ }).click();
  await expect(page.locator('#weightChart .weightPlotScroll svg')).toBeVisible();
  const layout = await page.evaluate(() => {
    const chart = document.querySelector('#weightChart').getBoundingClientRect();
    const legend = document.querySelector('#page-weight .weightLegend').getBoundingClientRect();
    const tabs = document.querySelector('.tabs').getBoundingClientRect();
    const list = document.querySelector('#weightList');
    return {
      chartBottom: chart.bottom, legendBottom: legend.bottom, tabsTop: tabs.top,
      listClient: list.clientHeight, listScroll: list.scrollHeight,
      overflowY: getComputedStyle(list).overflowY, overscroll: getComputedStyle(list).overscrollBehaviorY
    };
  });
  if ((page.viewportSize()?.width || 9999) <= 600) {
    expect(layout.legendBottom).toBeLessThanOrEqual(layout.tabsTop + 1);
  }
  expect(layout.overflowY).toBe('auto');
  expect(layout.listScroll).toBeGreaterThan(layout.listClient);
});

test('menu mostra três ações rápidas sem rolagem extra e abre os fluxos corretos', async ({ page }) => {
  await expect(page.locator('.quickAction')).toHaveCount(3);
  const fitsAboveTabs = await page.evaluate(() => {
    if (window.innerWidth > 600) return true;
    const actions = document.querySelector('.quickActions').getBoundingClientRect();
    const tabs = document.querySelector('.tabs').getBoundingClientRect();
    return actions.bottom <= tabs.top;
  });
  expect(fitsAboveTabs).toBeTruthy();

  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [{ id: 11, name: 'Ficha rápida', exercises: [{ id: 21, name: 'Agachamento' }] }],
    sessions: [], activities: [], exercises: [{ id: 21, name: 'Agachamento', notes: '' }], weights: {}
  })));
  await page.reload();
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('meuTreinoDataV2'));
    data.routines.push({ id: 12, name: 'Ficha B', exercises: [{ id: 22, name: 'Remada' }] });
    data.exercises.push({ id: 22, name: 'Remada', notes: '' });
    localStorage.setItem('meuTreinoDataV2', JSON.stringify(data));
  });
  await page.reload();
  await page.locator('#quickStartWorkoutBtn').click();
  const picker = page.locator('#workoutPickerDialog');
  await expect(picker).toBeVisible();
  await expect(picker.getByRole('button', { name: /Ficha rápida/ })).toBeVisible();
  await expect(picker.getByRole('button', { name: /Ficha B/ })).toBeVisible();
  await expect(picker.getByText('Escolha sua ficha')).toBeVisible();
  await picker.getByRole('button', { name: /Ficha B/ }).click();
  await expect(page.locator('#page-workout')).toBeVisible();
  await expect(page.locator('#workoutTitle')).toHaveText('Ficha B');
  await expect(picker).not.toBeVisible();

  await page.locator('#tab-home').click();
  await page.locator('#quickActivityBtn').click();
  await expect(page.locator('#quickActivityDialog')).toBeVisible();
  await expect(page.locator('#page-home')).toBeVisible();
  await page.locator('#quickActivityOptional summary').click();
  const activityGaps = await page.evaluate(() => {
    const gap = (a, b) => Math.round(document.querySelector(b).getBoundingClientRect().top - document.querySelector(a).getBoundingClientRect().bottom);
    const buttons = [...document.querySelectorAll('#quickActivityDialog .quickFormActions button')];
    return {
      titleToForm: gap('#quickActivityDialog .workoutPickerHeader', '#quickActivityDialog .activityForm'),
      typeToDate: gap('#quickActivityType', '#quickActivityDialog .grid2'),
      dateToDetails: gap('#quickActivityDialog .grid2', '#quickActivityOptional'),
      summaryToFields: gap('#quickActivityOptional summary', '#quickActivityOptional .grid2'),
      fieldsToNotes: Math.round(document.querySelector('#quickActivityNotes').parentElement.getBoundingClientRect().top - document.querySelector('#quickActivityOptional .grid2').getBoundingClientRect().bottom),
      formToActions: gap('#quickActivityDialog .activityForm', '#quickActivityDialog .quickFormActions'),
      buttons: Math.round(buttons[1].getBoundingClientRect().left - buttons[0].getBoundingClientRect().right)
    };
  });
  expect(activityGaps).toEqual({ titleToForm: 12, typeToDate: 12, dateToDetails: 12, summaryToFields: 12, fieldsToNotes: 12, formToActions: 12, buttons: 12 });
  await page.locator('#quickActivityDialog').getByRole('button', { name: 'Voltar' }).click();

  await page.locator('#quickWeightBtn').click();
  await expect(page.locator('#quickWeightDialog')).toBeVisible();
  await expect(page.locator('#page-home')).toBeVisible();
  await expect(page.locator('#quickWeightValue')).toHaveValue('');
  await expect(page.locator('#quickWeightValue')).not.toBeFocused();
  await page.locator('#quickWeightValue').click();
  await expect(page.locator('#quickWeightValue')).toBeFocused();
});

test('menu adapta o gráfico ao espaço livre e mantém as três Quick Actions visíveis', async ({ page }) => {
  await page.evaluate(() => {
    const dateAt = offset => {
      const date = new Date();
      date.setDate(date.getDate()-offset);
      return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
    };
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [], sessions: [], activities: [], exercises: [],
      weights: { [dateAt(5)]: 71.6, [dateAt(0)]: 71.2 }
    }));
  });

  // Em uma tela compacta, prioriza manter as ações rápidas acima da navegação.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.reload();
  let layout = await page.evaluate(() => {
    const actions = document.querySelector('.quickActions').getBoundingClientRect();
    const tabs = document.querySelector('.tabs').getBoundingClientRect();
    return {
      actionsBottom: actions.bottom,
      tabsTop: tabs.top,
      chartHeight: document.querySelector('#dashboardWeightChart .weightPlotScroll svg').getBoundingClientRect().height
    };
  });
  await expect(page.locator('#quickStartWorkoutBtn')).toBeVisible();
  await expect(page.locator('#quickActivityBtn')).toBeVisible();
  await expect(page.locator('#quickWeightBtn')).toBeVisible();
  expect(layout.actionsBottom).toBeLessThanOrEqual(layout.tabsTop);

  // Em uma WebView Android, a área útil pode ser menor que a altura física da tela.
  // O gráfico deve aproveitar esse viewport real sem deixar um vão excessivo abaixo das ações.
  await page.setViewportSize({ width: 393, height: 804 });
  await page.reload();
  layout = await page.evaluate(() => {
    const actions = document.querySelector('.quickActions').getBoundingClientRect();
    const tabs = document.querySelector('.tabs').getBoundingClientRect();
    return {
      actionsBottom: actions.bottom,
      tabsTop: tabs.top,
      chartHeight: document.querySelector('#dashboardWeightChart .weightPlotScroll svg').getBoundingClientRect().height
    };
  });
  await expect(page.locator('#quickStartWorkoutBtn')).toBeVisible();
  await expect(page.locator('#quickActivityBtn')).toBeVisible();
  await expect(page.locator('#quickWeightBtn')).toBeVisible();
  expect(layout.tabsTop-layout.actionsBottom).toBeGreaterThanOrEqual(8);
  expect(layout.tabsTop-layout.actionsBottom).toBeLessThanOrEqual(32);

  // Em uma tela mais alta, o gráfico mantém o limite superior e a folga equilibrada.
  await page.setViewportSize({ width: 393, height: 853 });
  await page.reload();
  layout = await page.evaluate(() => {
    const actions = document.querySelector('.quickActions').getBoundingClientRect();
    const tabs = document.querySelector('.tabs').getBoundingClientRect();
    return {
      actionsBottom: actions.bottom,
      tabsTop: tabs.top,
      chartHeight: document.querySelector('#dashboardWeightChart .weightPlotScroll svg').getBoundingClientRect().height
    };
  });
  await expect(page.locator('#quickStartWorkoutBtn')).toBeVisible();
  await expect(page.locator('#quickActivityBtn')).toBeVisible();
  await expect(page.locator('#quickWeightBtn')).toBeVisible();
  expect(layout.actionsBottom).toBeLessThanOrEqual(layout.tabsTop);
  expect(layout.tabsTop-layout.actionsBottom).toBeGreaterThanOrEqual(8);
  expect(layout.tabsTop-layout.actionsBottom).toBeLessThanOrEqual(32);
});

test('catálogo de atividades migra histórico antigo e permite cadastrar novas modalidades', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [], sessions: [],
      activities: [{ id: 41, type: 'Patins', date: '2026-12-10', duration: 35, distance: 4.2, calories: null, notes: 'Passeio' }],
      exercises: [], weights: {}
    }));
  });
  await page.reload();
  await page.locator('#tab-activities').click();
  await expect(page.locator('#activityCatalogCount')).not.toHaveText('0');
  await expect(page.locator('#activityHistory')).toContainText('Patins');

  await page.locator('#tab-activities').click();
  await page.getByRole('button', { name: /Catálogo de atividades/ }).click();
  await expect(page.locator('#page-activity-catalog')).toBeVisible();
  await expect(page.locator('#activityCatalogList')).toContainText('Patins');
  await page.getByRole('button', { name: /Cadastrar atividade/ }).click();
  await submitAppPrompt(page, 'Escalada indoor');
  await expect(page.locator('#activityCatalogList')).toContainText('Escalada indoor');

  await page.locator('#tab-activities').click();
  await page.locator('#activityType').selectOption({ label: 'Escalada indoor' });
  await page.locator('#activityDuration').fill('50');
  await page.locator('#activityOptional summary').click();
  await page.locator('#activityDistance').fill('2');
  await page.getByRole('button', { name: 'Salvar atividade' }).click();
  await expect(page.locator('#activityHistory')).toContainText('Escalada indoor');

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.activityCatalog.some(item => item.name === 'Escalada indoor')).toBeTruthy();
  expect(stored.activities.some(item => item.type === 'Patins')).toBeTruthy();
  expect(stored.activities.some(item => item.type === 'Escalada indoor')).toBeTruthy();
});
test('excluir atividade do catálogo funciona com ID da interface e preserva registros históricos', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [], sessions: [],
    activities: [{ id: 61, type: 'Patins', date: '2026-12-10', duration: 30, distance: 3, calories: null, notes: '' }],
    activityCatalog: [{ id: 7001, name: 'Patins' }, { id: 7002, name: 'Escalada indoor' }],
    exercises: [], weights: {}
  })));
  await page.reload();
  await page.locator('#tab-activities').click();
  await page.locator('#tab-activities').click();
  await page.getByRole('button', { name: /Catálogo de atividades/ }).click();

  const unusedRow = page.locator('#activityCatalogList [data-activity-catalog-id="7002"]');
  await unusedRow.getByRole('button', { name: /Ações da atividade/ }).click();
  await page.locator('#actionSheet').getByRole('button', { name: 'Excluir atividade' }).click();
  await confirmAppDialog(page);
  await expect(page.locator('#activityCatalogList')).not.toContainText('Escalada indoor');

  const usedRow = page.locator('#activityCatalogList [data-activity-catalog-id="7001"]');
  await usedRow.getByRole('button', { name: /Ações da atividade/ }).click();
  await page.locator('#actionSheet').getByRole('button', { name: 'Excluir atividade' }).click();
  const usageAlert = page.locator('#appDialog');
  await expect(usageAlert).toBeVisible();
  await expect(usageAlert).toContainText('aparece em 1 registro');
  await usageAlert.getByRole('button', { name: 'Entendi' }).click();
  await expect(page.locator('#activityCatalogList')).toContainText('Patins');

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.activityCatalog.some(item => item.name === 'Escalada indoor')).toBeFalsy();
  expect(stored.activityCatalog.some(item => item.name === 'Patins')).toBeTruthy();
  expect(stored.activities).toHaveLength(1);
  expect(stored.activities[0].type).toBe('Patins');
});

test('renomear modalidade preserva histórico e não recria o nome antigo ao recarregar', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [], sessions: [],
    activities: [{ id: 51, type: 'Corrida', date: '2026-12-09', duration: 25, distance: 3, calories: 200, notes: 'Leve' }],
    exercises: [], weights: {}
  })));
  await page.reload();
  await page.locator('#tab-activities').click();
  await page.locator('#tab-activities').click();
  await page.getByRole('button', { name: /Catálogo de atividades/ }).click();
  const runningRow = page.locator('#activityCatalogList .catalogRow').filter({ hasText: 'Corrida' }).first();
  await runningRow.getByRole('button', { name: /Ações da atividade/ }).click();
  await page.locator('#actionSheet').getByRole('button', { name: 'Editar atividade' }).click();
  await submitAppPrompt(page, 'Corrida leve');
  let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.activities[0]).toMatchObject({ type: 'Corrida leve', duration: 25, distance: 3, calories: 200, notes: 'Leve' });
  await page.reload();
  await page.locator('#tab-activities').click();
  await page.locator('#tab-activities').click();
  await page.getByRole('button', { name: /Catálogo de atividades/ }).click();
  const catalogNames = await page.locator('#activityCatalogList .catalogRow b').allTextContents();
  expect(catalogNames).toContain('Corrida leve');
  expect(catalogNames).not.toContain('Corrida');
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.activities[0].type).toBe('Corrida leve');
});

test('treino mantém recorde compacto, séries anteriores e seletor dos dois modos', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [
      { id: 701, name: 'Ficha A', archived: false, exercises: [{ id: 702, name: 'Supino reto' }] },
      { id: 704, name: 'Ficha B', archived: false, exercises: [{ id: 702, name: 'Supino reto' }] }
    ],
    sessions: [
      {
        id: 703, routineId: 701, routineName: 'Ficha A', startedAt: '2026-12-10T12:00:00.000Z',
        exercises: [{ exerciseId: 702, name: 'Supino reto', sets: [{ weight: 20, reps: 10 }, { weight: 25, reps: 8 }, { weight: 22, reps: 9 }] }]
      },
      {
        id: 705, routineId: 704, routineName: 'Ficha B', startedAt: '2026-12-11T12:00:00.000Z',
        exercises: [{ exerciseId: 702, name: 'Supino reto', sets: [{ weight: 18, reps: 12 }, { weight: 19, reps: 10 }, { weight: 20, reps: 8 }] }]
      }
    ],
    activities: [], activityCatalog: [],
    exercises: [{ id: 702, name: 'Supino reto', notes: '' }, { id: 706, name: 'Remada curvada', notes: '' }],
    weights: {}
  })));
  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.locator('#routines [data-routine-id="701"]').click();
  await page.getByRole('button', { name: /Adicionar exercício/ }).click();
  await expect(page.locator('#pendingSetCount')).toHaveText('3 séries');
  await page.locator('#addExercisePopup').getByRole('button', { name: 'Voltar' }).click();
  await expect(page.locator('#routineSetCount-0')).toHaveText('3 séries');
  await page.getByRole('button', { name: 'Aumentar séries de Supino reto' }).click();
  await expect(page.locator('#routineSetCount-0')).toHaveText('4 séries');
  await page.getByRole('button', { name: /Adicionar exercício/ }).click();
  await page.locator('#exercisePickerField').click();
  await expect(page.locator('#exercisePicker .searchIcon svg')).toBeVisible();
  await expect(page.locator('#exercisePickerSearch')).toHaveAttribute('placeholder', 'Buscar exercício');
  await expect.poll(() => page.evaluate(() => document.activeElement?.id), { timeout: 500 }).not.toBe('exercisePickerSearch');
  await page.locator('#exercisePickerSearch').click();
  await expect(page.locator('#exercisePickerSearch')).toBeFocused();
  await page.locator('#exercisePicker').getByRole('button', { name: 'Voltar' }).click();
  await page.locator('#addExercisePopup').getByRole('button', { name: 'Voltar' }).click();

  await page.locator('#page-routine').getByRole('button', { name: /Iniciar treino/ }).click();
  await expect(page.locator('#workoutExercises input[placeholder="kg"]')).toHaveCount(4);
  await page.locator('#workoutExercises input[placeholder="kg"]').first().fill('30');
  const editAboveFinish = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('#page-workout button')];
    const edit = buttons.find(b => b.textContent.trim() === 'Editar').getBoundingClientRect();
    const finish = buttons.find(b => b.textContent.trim() === 'Finalizar treino').getBoundingClientRect();
    return edit.bottom <= finish.top;
  });
  expect(editAboveFinish).toBeTruthy();
  await page.getByRole('button', { name: 'Editar ficha' }).click();
  await expect(page.locator('#routineStartBtn')).toBeVisible();
  await page.getByRole('button', { name: 'Aumentar séries de Supino reto' }).click();
  await page.getByRole('button', { name: /Adicionar exercício/ }).click();
  await page.locator('#exercisePickerField').click();
  await page.locator('#exercisePicker').getByRole('button', { name: 'Remada curvada' }).click();
  await page.getByRole('button', { name: 'Diminuir séries', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await page.locator('#routineStartBtn').click();
  await page.locator('#workoutViewList').click();
  await expect(page.locator('#workoutExercises .workoutExerciseCard')).toHaveCount(2);
  await expect(page.locator('#workoutExercises .workoutExerciseCard').first().locator('input[placeholder="kg"]')).toHaveCount(5);
  await expect(page.locator('#workoutExercises .workoutExerciseCard').first().locator('input[placeholder="kg"]').first()).toHaveValue('30');
  await expect(page.locator('#workoutExercises .workoutExerciseCard').nth(1)).toContainText('Remada curvada');
  await expect(page.locator('#workoutExercises .workoutExerciseCard').nth(1).locator('input[placeholder="kg"]')).toHaveCount(2);

  const card = page.locator('#workoutExercises .workoutExerciseCard').first();
  await expect(card).toContainText('Maior carga registrada');
  await expect(card).toContainText('25 kg');
  await expect(card).toContainText('10/12/2026');
  await expect(card).not.toContainText('Treinos registrados');
  await expect(card).not.toContainText('Último desempenho');
  await expect(card).not.toContainText('Volume anterior');
  await expect(card).not.toContainText('Último registro');

  await expect(page.locator('#refModeExercise')).toHaveAttribute('aria-checked', 'true');
  await expect(card.locator('.sethead span')).toHaveText(['Série', 'Anterior', 'Hoje · kg', 'Hoje · reps']);
  const centers = await card.evaluate(el => {
    const textCenter = node => { const r = document.createRange(); r.selectNodeContents(node); const b = r.getBoundingClientRect(); return b.left + b.width / 2; };
    return { header: textCenter(el.querySelector('.sethead span')), number: textCenter(el.querySelector('.setnum b')) };
  });
  expect(Math.abs(centers.number - centers.header)).toBeLessThanOrEqual(0.5);
  await expect(card.locator('.previousSessionDate')).toHaveText('Data do treino anterior: 11/12/2026');
  await expect(card.locator('.sethead')).toContainText('Hoje · kg');
  await expect(card.locator('.sethead')).toContainText('Hoje · reps');
  await expect(card.locator('.reference')).toHaveCount(5);
  await expect(card.locator('.reference').nth(0)).toContainText('18 kg');
  await expect(card.locator('.reference').nth(0)).toContainText('12 reps');

  await page.locator('#referenceModeToggle').click();
  await page.locator('#refModeRoutine').click();
  await expect(page.locator('#refModeRoutine')).toHaveAttribute('aria-checked', 'true');
  await expect(card.locator('.reference').nth(0)).toContainText('20 kg');
  await expect(card.locator('.reference').nth(0)).toContainText('10 reps');
  await expect(card.locator('.previousSessionDate')).toHaveText('Data do treino anterior: 10/12/2026');
  const draft = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoWorkoutDraftV1')));
  expect(draft.refMode).toBe('routine');

  await page.locator('#referenceModeToggle').click();
  await page.locator('#refModeExercise').click();
  await expect(page.locator('#refModeExercise')).toHaveAttribute('aria-checked', 'true');
  await expect(card.locator('.reference').nth(0)).toContainText('18 kg');
  await expect(card.locator('.previousSessionDate')).toHaveText('Data do treino anterior: 11/12/2026');
  await expect(card.locator('input[placeholder="kg"]')).toHaveCount(5);
  await expect(card.locator('input[placeholder="reps"]')).toHaveCount(5);
});

test('histórico do exercício abre durante o treino e mostra data, ficha e séries sem alterar o rascunho', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [
      { id: 701, name: 'Ficha A', archived: false, exercises: [{ id: 702, name: 'Supino reto' }] },
      { id: 704, name: 'Ficha B', archived: false, exercises: [{ id: 702, name: 'Supino reto' }] }
    ],
    sessions: [
      {
        id: 703, routineId: 701, routineName: 'Ficha A', startedAt: '2026-12-10T12:00:00.000Z',
        exercises: [{ exerciseId: 702, name: 'Supino reto', sets: [{ weight: 20, reps: 10 }, { weight: 25, reps: 8 }] }]
      },
      {
        id: 705, routineId: 704, routineName: 'Ficha B', startedAt: '2026-12-11T12:00:00.000Z',
        exercises: [{ exerciseId: 702, name: 'Supino reto', sets: [{ weight: 18, reps: 12 }, { weight: 19, reps: 10 }, { weight: 20, reps: 8 }] }]
      }
    ],
    activities: [], activityCatalog: [],
    exercises: [{ id: 702, name: 'Supino reto', notes: '' }],
    weights: {}
  })));
  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.locator('#routines [data-routine-id="701"]').click();
  await page.locator('#page-routine').getByRole('button', { name: /Iniciar treino/ }).click();

  const card = page.locator('#workoutExercises .workoutExerciseCard').first();
  const historyButton = card.getByRole('button', { name: /histórico/i });
  await expect(historyButton).toBeVisible();
  await card.locator('input[placeholder="kg"]').first().fill('32');
  await card.locator('input[placeholder="reps"]').first().fill('9');
  const draftBefore = await page.evaluate(() => localStorage.getItem('meuTreinoWorkoutDraftV1'));

  await historyButton.click();
  const dialog = page.locator('#exerciseHistoryDialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#exerciseHistoryTitle')).toHaveText('Histórico · Supino reto');
  await expect(dialog).not.toContainText('Treinos anteriores, fichas e séries registradas.');
  await expect(dialog.locator('.pickerClose')).toHaveCount(0);
  const records = dialog.locator('.exerciseHistorySession');
  await expect(records).toHaveCount(2);
  await expect(records.nth(0)).toContainText('11/12/2026');
  await expect(records.nth(0)).toContainText('Ficha B');
  await expect(records.nth(0)).toContainText('Série 1');
  await expect(records.nth(0)).toContainText('18 kg × 12 reps');
  await expect(records.nth(0)).toContainText('Série 3');
  await expect(records.nth(0)).toContainText('20 kg × 8 reps');
  await expect(records.nth(1)).toContainText('10/12/2026');
  await expect(records.nth(1)).toContainText('Ficha A');
  await expect(records.nth(1)).toContainText('25 kg × 8 reps');

  await expect(card.locator('input[placeholder="kg"]').first()).toHaveValue('32');
  await expect(card.locator('input[placeholder="reps"]').first()).toHaveValue('9');
  const draftAfter = await page.evaluate(() => localStorage.getItem('meuTreinoWorkoutDraftV1'));
  expect(draftAfter).toBe(draftBefore);
  await expect(records.nth(0).locator('.exerciseHistoryRoutine')).toHaveText('Ficha B');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await historyButton.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const sessions = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')).sessions);
  expect(sessions).toHaveLength(2);
});

test('referência do último treino da ficha aceita IDs numéricos salvos como texto', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [{ id: 901, name: 'Ficha A', archived: false, exercises: [{ id: 903, name: 'Supino' }] }],
    sessions: [{
      id: 902, routineId: '901', routineName: 'Ficha A', startedAt: '2026-12-10T12:00:00.000Z',
      exercises: [{ exerciseId: 903, name: 'Supino', sets: [{ weight: 35, reps: 10 }] }]
    }],
    activities: [], activityCatalog: [], exercises: [{ id: 903, name: 'Supino', notes: '' }], weights: {}
  })));
  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.locator('#routines [data-routine-id="901"]').click();
  await page.locator('#page-routine').getByRole('button', { name: /Iniciar treino/ }).click();

  const card = page.locator('#workoutExercises .workoutExerciseCard').first();
  await expect(page.locator('#refModeExercise')).toHaveAttribute('aria-checked', 'true');
  await page.locator('#referenceModeToggle').click();
  await page.locator('#refModeRoutine').click();
  await expect(page.locator('#refModeRoutine')).toHaveAttribute('aria-checked', 'true');
  await expect(card.locator('.sethead span')).toHaveText(['Série', 'Anterior', 'Hoje · kg', 'Hoje · reps']);
  await expect(card.locator('.reference').first()).toContainText('35 kg');
  await expect(card.locator('.reference').first()).toContainText('10 reps');
  await expect(card.locator('.sethead span')).toHaveText(['Série', 'Anterior', 'Hoje · kg', 'Hoje · reps']);
  await expect(card.locator('.previousSessionDate')).toHaveText('Data do treino anterior: 10/12/2026');
  const headerCell = card.locator('.sethead span').nth(1);
  const referenceCell = card.locator('.setrow .reference').first();
});

test('botão de tema usa ícones Lucide de sol e lua e alterna o tema', async ({ page }) => {
  const button = page.locator('#themeBtn');
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute('aria-label', 'Ativar modo escuro');
  await expect(button.locator('[data-theme-icon="light"]')).toBeVisible();
  await expect(button.locator('[data-theme-icon="dark"]')).toBeHidden();
  const lightSize = await button.locator('[data-theme-icon="light"]').evaluate(el => {
    const box = el.getBoundingClientRect();
    return { width: box.width, height: box.height };
  });

  await button.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(button).toHaveAttribute('aria-label', 'Ativar modo claro');
  await expect(button.locator('[data-theme-icon="dark"]')).toBeVisible();
  await expect(button.locator('[data-theme-icon="light"]')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('meuTreinoTheme'))).toBe('dark');

  await button.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(button).toHaveAttribute('aria-label', 'Ativar modo escuro');
  expect(await page.evaluate(() => localStorage.getItem('meuTreinoTheme'))).toBe('light');
});


test('substitui treino em andamento pelos dois caminhos sem usar confirmação nativa', async ({ page }) => {
  const nativeDialogs = [];
  page.on('dialog', async dialog => {
    nativeDialogs.push({ type: dialog.type(), message: dialog.message() });
    await dialog.dismiss();
  });
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [
      { id: 801, name: 'Ficha A', archived: false, exercises: [{ id: 811, name: 'Supino reto', notes: '' }] },
      { id: 802, name: 'Ficha B', archived: false, exercises: [{ id: 812, name: 'Agachamento', notes: '' }] }
    ],
    sessions: [],
    activities: [],
    activityCatalog: [],
    exercises: [
      { id: 811, name: 'Supino reto', notes: '' },
      { id: 812, name: 'Agachamento', notes: '' }
    ],
    weights: {}
  })));
  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();

  // Primeiro entrypoint: iniciar pela tela da ficha A.
  await page.locator('#routines [data-routine-id="801"]').click();
  await page.locator('#page-routine').getByRole('button', { name: /Iniciar treino/ }).click();
  await expect(page.locator('#page-workout')).toBeVisible();
  await expect(page.locator('#workoutTitle')).toHaveText('Ficha A');

  // Segundo entrypoint: tentar iniciar a ficha B pelo atalho do Menu.
  await page.locator('#tab-home').click();
  await page.locator('#quickStartWorkoutBtn').click();
  await page.locator('#workoutPickerDialog [data-routine-id="802"]').click();
  const replaceDialog = page.locator('#replaceWorkoutDialog');
  await expect(replaceDialog).toBeVisible();
  await expect(replaceDialog).toContainText('Ficha A');
  await expect(replaceDialog).toContainText('Ficha B');

  // Cancelar mantém o rascunho original e retorna ao treino atual.
  await replaceDialog.getByRole('button', { name: /Manter treino atual/ }).click();
  await expect(replaceDialog).not.toBeVisible();
  await expect(page.locator('#page-workout')).toBeVisible();
  await expect(page.locator('#workoutTitle')).toHaveText('Ficha A');
  let draft = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoWorkoutDraftV1')));
  expect(draft.workout.routineId).toBe(801);

  // Confirmar a substituição pelo atalho inicia a ficha B, sem perder o fluxo.
  await page.locator('#tab-home').click();
  await page.locator('#quickStartWorkoutBtn').click();
  await page.locator('#workoutPickerDialog [data-routine-id="802"]').click();
  await expect(replaceDialog).toBeVisible();
  await replaceDialog.getByRole('button', { name: /Descartar e iniciar novo/ }).click();
  await expect(page.locator('#page-workout')).toBeVisible();
  await expect(page.locator('#workoutTitle')).toHaveText('Ficha B');
  draft = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoWorkoutDraftV1')));
  expect(draft.workout.routineId).toBe(802);

  // Terceiro início: substituir pela ação dentro da tela de outra ficha.
  await page.locator('#tab-exercises').click();
  await page.locator('#routines [data-routine-id="801"]').click();
  await page.locator('#page-routine').getByRole('button', { name: /Iniciar treino/ }).click();
  await expect(replaceDialog).toBeVisible();
  await expect(replaceDialog).toContainText('Ficha B');
  await expect(replaceDialog).toContainText('Ficha A');
  await replaceDialog.getByRole('button', { name: /Descartar e iniciar novo/ }).click();
  await expect(page.locator('#page-workout')).toBeVisible();
  await expect(page.locator('#workoutTitle')).toHaveText('Ficha A');

  draft = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoWorkoutDraftV1')));
  expect(draft.workout.routineId).toBe(801);
  const sessions = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')).sessions);
  expect(sessions).toHaveLength(0);
  expect(nativeDialogs).toEqual([]);
});



test('cancelar treino exige confirmação e descarta somente o rascunho ativo', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [{ id: 91, name: 'Ficha para cancelar', archived: false, exercises: [{ id: 92, name: 'Supino' }] }],
    sessions: [{ id: 90, routineId: 91, routineName: 'Ficha para cancelar', startedAt: new Date(Date.now() - 86400000).toISOString(), exercises: [{ exerciseId: 92, name: 'Supino', sets: [{ weight: 10, reps: 10 }] }] }],
    activities: [], exercises: [{ id: 92, name: 'Supino', notes: '' }], weights: {}
  })));
  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.locator('#routines [data-routine-id="91"]').click();
  await page.locator('#page-routine').getByRole('button', { name: /Iniciar treino/ }).click();
  await page.locator('#workoutExercises input[placeholder="kg"]').first().fill('25');
  await page.locator('#page-workout').getByRole('button', { name: 'Cancelar treino' }).click();
  const dialog = page.locator('#cancelWorkoutDialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Continuar treino' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('#page-workout')).toBeVisible();
  await page.locator('#page-workout').getByRole('button', { name: 'Cancelar treino' }).click();
  await dialog.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(page.locator('#page-routine')).toBeVisible();
  const state = await page.evaluate(() => ({ draft: localStorage.getItem('meuTreinoWorkoutDraftV1'), sessions: JSON.parse(localStorage.getItem('meuTreinoDataV2')).sessions }));
  expect(state.draft).toBeNull();
  expect(state.sessions).toHaveLength(1);
  expect(state.sessions[0].id).toBe(90);
});

test('aceita vírgula e ponto decimal em peso corporal e cargas, inclusive ao editar histórico', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [{ id: 1, name: 'Ficha decimal', archived: false, exercises: [{ id: 2, name: 'Supino' }] }],
    sessions: [{ id: 3, routineId: 1, routineName: 'Ficha decimal', startedAt: new Date(Date.now() - 86400000).toISOString(), exercises: [{ exerciseId: 2, name: 'Supino', sets: [{ weight: 20.5, reps: 10 }] }] }], activities: [], exercises: [{ id: 2, name: 'Supino', notes: '' }], weights: {}
  })));
  await page.reload();

  await page.getByRole('button', { name: /Peso/ }).click();
  const date = await page.locator('#weightDate').inputValue();
  await page.locator('#weightValue').fill('78,5');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.weights[date]).toBe(78.5);
  await expect(page.locator('#weightValue')).toHaveValue('');
  await expect(page.locator('#weightValue')).not.toBeFocused();
  await page.locator('#weightValue').fill('79');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.locator('#appDialog')).toContainText('Sobrescrever peso já registrado?');
  await page.locator('#appDialog').getByRole('button', { name: 'Cancelar' }).click();
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.weights[date]).toBe(78.5);
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await page.locator('#appDialog').getByRole('button', { name: 'Sobrescrever' }).click();
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.weights[date]).toBe(79);
  await expect(page.locator('#weightValue')).toHaveValue('');
  await page.locator('#tab-home').click();
  await page.locator('#quickWeightBtn').click();
  await expect(page.locator('#quickWeightValue')).toHaveValue('');
  await expect(page.locator('#quickWeightValue')).not.toBeFocused();
  await page.locator('#quickWeightValue').fill('80');
  await page.locator('#quickWeightDialog').getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.locator('#appDialog')).toContainText('Sobrescrever peso já registrado?');
  await page.locator('#appDialog').getByRole('button', { name: 'Cancelar' }).click();
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.weights[date]).toBe(79);
  await page.locator('#quickWeightDialog').getByRole('button', { name: 'Salvar peso' }).click();
  await page.locator('#appDialog').getByRole('button', { name: 'Sobrescrever' }).click();
  await expect(page.locator('#quickWeightDialog')).toBeHidden();
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.weights[date]).toBe(80);

  await page.getByRole('button', { name: /Academia/ }).click();
  await page.locator('#routines [data-routine-id="1"]').click();
  await page.locator('#page-routine').getByRole('button', { name: /Iniciar treino/ }).click();
  await expect(page.locator('#workoutExercises .reference').first()).toContainText('20,5 kg');
  const loads = page.locator('#workoutExercises input[placeholder="kg"]');
  await loads.nth(0).fill('22,5');
  await page.locator('#workoutExercises input[placeholder="reps"]').nth(0).fill('8');
  await loads.nth(1).fill('30.75');
  await page.locator('#workoutExercises input[placeholder="reps"]').nth(1).fill('6');
  await page.locator('#page-workout').getByRole('button', { name: 'Finalizar treino' }).first().click();
  await expect(page.locator('#appDialog')).toBeVisible();
  await page.getByRole('button', { name: 'Finalizar', exact: true }).click();

  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  const createdSession = stored.sessions.find(session => session.id !== 3);
  expect(createdSession.date).toBe(createdSession.startedAt);
  expect(createdSession.exercises[0].sets.map(set => set.weight)).toEqual([22.5, 30.75]);
  await page.locator('#routineHistory').getByRole('button', { name: /Detalhes do treino de/ }).first().click();
  await page.locator('#actionSheet').getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Carga em kg').nth(0).fill('24,75');
  await page.getByRole('button', { name: 'Salvar alterações' }).first().click();
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.sessions.find(session => session.id !== 3).exercises[0].sets[0].weight).toBe(24.75);
  await page.locator('#routineHistory').getByRole('button', { name: /Detalhes do treino de/ }).first().click();
  const [report] = await Promise.all([
    page.waitForEvent('popup'),
    page.locator('#actionSheet').getByRole('button', { name: 'Relatório' }).click()
  ]);
  await expect(report.locator('body')).toContainText('24,75 kg');
});

test('atalho do treino em andamento aparece no topo da capa e em Exercícios', async ({ page }) => {
  const startedAt = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  await page.evaluate(({ startedAt }) => {
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [{ id: 71, name: 'Ficha recuperável', archived: false, exercises: [{ id: 72, name: 'Supino' }] }],
      sessions: [], activities: [], exercises: [{ id: 72, name: 'Supino', notes: '' }], weights: {}
    }));
    localStorage.setItem('meuTreinoWorkoutDraftV1', JSON.stringify({
      workout: {
        id: 73, routineId: 71, routineName: 'Ficha recuperável', startedAt,
        exercises: [{ exerciseId: 72, name: 'Supino', notes: '', sets: [{ weight: '20', reps: '8' }, { weight: '', reps: '' }, { weight: '', reps: '' }] }]
      },
      refMode: 'exercise'
    }));
  }, { startedAt });
  await page.reload();
  await preserveSavedWorkoutDraft(page);

  const coverShortcut = page.locator('#activeWorkoutShortcut');
  await expect(coverShortcut).toBeVisible();
  await expect(coverShortcut).toContainText('Ficha recuperável');
  const coverOrder = await page.evaluate(() => {
    const shortcut = document.querySelector('#activeWorkoutShortcut');
    const weeklySummary = document.querySelector('#trainingDays').closest('.panel');
    return Boolean(shortcut.compareDocumentPosition(weeklySummary) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(coverOrder).toBeTruthy();

  await page.getByRole('button', { name: /Academia/ }).click();
  const shortcut = page.locator('#activeWorkoutShortcutExercises');
  await expect(shortcut).toBeVisible();
  await expect(shortcut).toContainText('Ficha recuperável');
  await expect(page.locator('#routines')).toBeVisible();
  const order = await page.evaluate(() => {
    const shortcutPanel = document.querySelector('#activeWorkoutShortcutExercises');
    const routines = document.querySelector('#routines');
    return Boolean(shortcutPanel.compareDocumentPosition(routines) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order).toBeTruthy();

  await shortcut.getByRole('button', { name: 'Continuar treino' }).click();
  await expect(page.locator('#page-workout')).toBeVisible();
  await expect(page.locator('#workoutTitle')).toHaveText('Ficha recuperável');
  await expect(page.locator('#workoutExercises input[placeholder="kg"]').first()).toHaveValue('20');
});

test('configurações oferecem conta e sincronização sem afetar backup ou dados locais', async ({ page }) => {
  const original = {
    routines: [{ id: 501, name: 'Ficha preservada', archived: false, exercises: [{ id: 502, name: 'Supino' }] }],
    sessions: [{ id: 503, routineId: 501, routineName: 'Ficha preservada', startedAt: new Date().toISOString(), exercises: [{ exerciseId: 502, name: 'Supino', sets: [{ weight: 20, reps: 10 }] }] }],
    activities: [{ id: 504, type: 'Caminhada', date: new Date().toISOString().slice(0, 10), duration: 20, distance: null, calories: null, notes: '' }],
    exercises: [{ id: 502, name: 'Supino', notes: '' }],
    activityCatalog: [{ id: 505, name: 'Caminhada' }],
    weights: { '2026-12-11': 72.5 }
  };
  await page.evaluate(data => localStorage.setItem('meuTreinoDataV2', JSON.stringify(data)), original);
  await page.reload();

  await page.locator('#settingsBtn').click();
  const cloudPanel = page.locator('#cloudAccountPanel');
  await expect(cloudPanel).toBeVisible();
  await expect(cloudPanel.locator('#cloudAccountStatus')).toBeVisible();
  await expect(cloudPanel.locator('#cloudAccountStatus')).not.toBeEmpty();
  await expect(cloudPanel.locator('#cloudSignedIn')).toBeVisible();
  await expect(cloudPanel.locator('#cloudUserEmail')).toHaveText('qa@meutreino.test');
  await expect(cloudPanel).toContainText('Sair da conta');
  await expect(page.locator('#backupFile')).toHaveCount(1);
  await expect(page.locator('#page-settings .dataLinks')).toBeVisible();

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.routines[0].id).toBe(501);
  expect(stored.sessions[0].id).toBe(503);
  expect(stored.activities[0].id).toBe(504);
  expect(stored.exercises[0].id).toBe(502);
  expect(stored.weights['2026-12-11']).toBe(72.5);
});

test('corrige no Supabase sessões antigas sem date sem criar conflito de sincronização', async ({ page }) => {
  const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const startedAt = '2026-12-10T22:00:00.000Z';
  const payload = {
    routines: [{ id: 1001, name: 'Ficha sincronizada', archived: false, exercises: [{ id: 1002, name: 'Supino' }] }],
    sessions: [{ id: 1003, routineId: 1001, routineName: 'Ficha sincronizada', startedAt, exercises: [{ exerciseId: 1002, name: 'Supino', sets: [{ weight: 20, reps: 10 }] }] }],
    activities: [],
    activityCatalog: [{ id: 1004, name: 'Caminhada', createdAt: '2026-12-01T00:00:00.000Z' }],
    exercises: [{ id: 1002, name: 'Supino', notes: '', createdAt: '2026-12-01T00:00:00.000Z' }],
    weights: {}
  };
  const remoteRow = {
    user_id: userId,
    payload,
    format_version: 1,
    revision: 1,
    updated_at: '2026-12-11T00:00:00.000Z'
  };

  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: `
      (() => {
        const clone = value => JSON.parse(JSON.stringify(value));
        const state = { row: ${JSON.stringify(remoteRow)}, updates: [], activityCalls: [] };
        window.__cloudSyncMock = state;
        window.supabase = {
          createClient() {
            return {
              auth: {
                onAuthStateChange() {},
                async getSession() {
                  return { data: { session: { user: { id: ${JSON.stringify(userId)} } } }, error: null };
                }
              },
              rpc(name) {
                state.activityCalls.push(name);
                return Promise.resolve({ data: '2026-12-12T00:00:00.000Z', error: null });
              },
              from() {
                return {
                  select() {
                    const query = {
                      eq() { return query; },
                      async maybeSingle() { return { data: clone(state.row), error: null }; }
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
                        if (state.row.revision !== this.expectedRevision) return { data: null, error: null };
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

  await page.evaluate(({ userId, payload }) => {
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: userId } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userId);
    localStorage.setItem('meuTreinoDataV2:' + userId, JSON.stringify(payload));
  }, { userId, payload });

  await page.reload();
  await page.waitForFunction(() => window.MeutreinoCloud?.status?.includes('Sincronização automática concluída'));
  await expect.poll(() => page.evaluate(() => window.__cloudSyncMock.activityCalls.length)).toBe(1);
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => page.evaluate(() => window.__cloudSyncMock.activityCalls.length)).toBe(1);
  await page.evaluate(userId => {
    localStorage.setItem('meuTreinoActivityLastAttemptV1:' + userId, String(Date.now() - (7 * 60 * 60 * 1000)));
    document.dispatchEvent(new Event('visibilitychange'));
  }, userId);
  await expect.poll(() => page.evaluate(() => window.__cloudSyncMock.activityCalls.length)).toBe(2);

  await page.locator('#settingsBtn').click();
  const syncStatus = page.locator('#cloudAccountStatus');
  await expect(syncStatus).toHaveAttribute('data-state', 'success');
  await expect(syncStatus).toHaveText('Sincronização automática ativa');

  const state = await page.evaluate(() => window.__cloudSyncMock);
  expect(state.updates).toHaveLength(1);
  expect(state.row.revision).toBe(2);
  expect(state.row.payload.sessions[0].date).toBe(startedAt);
  expect(state.row.payload.sessions[0].startedAt).toBe(startedAt);
  expect(state.row.payload.sessions[0].exercises[0].sets[0]).toEqual({ weight: 20, reps: 10 });
});

test('recupera dados locais na nuvem automaticamente sem confirmação de primeiro envio', async ({ page }) => {
  const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const startedAt = '2026-12-10T22:00:00.000Z';
  const payload = {
    routines: [{ id: 1101, name: 'Ficha local', archived: false, exercises: [{ id: 1102, name: 'Supino' }] }],
    sessions: [{ id: 1103, routineId: 1101, routineName: 'Ficha local', startedAt, exercises: [{ exerciseId: 1102, name: 'Supino', sets: [{ weight: 30, reps: 8 }] }] }],
    activities: [],
    activityCatalog: [],
    exercises: [{ id: 1102, name: 'Supino', notes: '' }],
    weights: { '2026-12-10': 75 }
  };

  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: `
      (() => {
        const clone = value => JSON.parse(JSON.stringify(value));
        const state = { row: null, insertions: [] };
        window.__cloudRecoveryMock = state;
        window.supabase = {
          createClient() {
            return {
              auth: {
                onAuthStateChange() {},
                async getSession() {
                  return { data: { session: { user: { id: ${JSON.stringify(userId)} } } }, error: null };
                }
              },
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
                        state.row = {
                          ...clone(values),
                          revision: 1,
                          updated_at: '2026-12-12T00:00:00.000Z'
                        };
                        return {
                          data: {
                            user_id: state.row.user_id,
                            payload: clone(state.row.payload),
                            revision: state.row.revision,
                            updated_at: state.row.updated_at
                          },
                          error: null
                        };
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

  await page.evaluate(({ userId, payload }) => {
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: userId } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userId);
    localStorage.setItem('meuTreinoDataV2:' + userId, JSON.stringify(payload));
  }, { userId, payload });

  await page.reload();
  await page.waitForFunction(() => window.MeutreinoCloud?.status?.includes('Dados locais recuperados na nuvem'));

  const state = await page.evaluate(() => window.__cloudRecoveryMock);
  expect(state.insertions).toHaveLength(1);
  expect(state.row.user_id).toBe(userId);
  expect(state.row.revision).toBe(1);
  expect(state.row.payload.sessions[0].date).toBe(startedAt);
  expect(state.row.payload.sessions[0].exercises[0].sets[0]).toEqual({ weight: 30, reps: 8 });
  expect(state.row.payload.weights['2026-12-10']).toBe(75);

  const safetyBackup = await page.evaluate(id => JSON.parse(localStorage.getItem('meuTreinoCloudSafetyBackupV1:' + id)), userId);
  expect(safetyBackup.data.sessions[0].id).toBe(1103);
  expect(safetyBackup.data.weights['2026-12-10']).toBe(75);
  await expect(page.locator('#appDialog[open]')).toHaveCount(0);
});

test('cadastro permite visualizar senhas e exige confirmação idêntica antes de enviar', async ({ page }) => {
  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: `
      window.supabase = {
        createClient() {
          return {
            auth: {
              onAuthStateChange() {},
              async getSession() { return { data: { session: null }, error: null }; },
              async signInWithPassword() { return { data: {}, error: { message: 'Invalid login credentials' } }; },
              async signUp() { return { data: { session: null }, error: null }; }
            }
          };
        }
      };
    `
  }));
  await page.evaluate(() => {
    localStorage.removeItem('meu-treino-auth-v1');
    localStorage.removeItem('meuTreinoCloudLastUserV1');
  });
  await page.reload();
  await expect(page.locator('#page-login')).toBeVisible();
  const panel = page.locator('#page-login');
  await expect(panel.locator('#cloudAuthForm')).toBeVisible();

  await panel.locator('#cloudEmail').fill('cadastro@exemplo.com');
  const password = panel.locator('#cloudPassword');
  const confirmation = panel.locator('#cloudPasswordConfirm');
  await expect(confirmation).toBeHidden();
  await password.fill('SenhaSegura123');

  await panel.locator('#cloudPasswordToggle').click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(panel.locator('#cloudPasswordToggle')).toHaveAttribute('aria-pressed', 'true');
  await panel.locator('#cloudPasswordToggle').click();
  await expect(password).toHaveAttribute('type', 'password');

  await panel.locator('#cloudSignUpBtn').click();
  await expect(confirmation).toBeVisible();
  await expect(panel.locator('#cloudSignUpBtn')).toHaveText('Cadastrar');
  await confirmation.fill('SenhaDiferente123');
  await panel.locator('#cloudPasswordConfirmToggle').click();
  await expect(confirmation).toHaveAttribute('type', 'text');
  await panel.locator('#cloudPasswordConfirmToggle').click();
  await expect(confirmation).toHaveAttribute('type', 'password');
  await panel.locator('#cloudSignUpBtn').click();
  await expect(panel.locator('#cloudLoginStatus')).toContainText('As senhas não coincidem');

  await confirmation.fill('SenhaSegura123');
  await panel.locator('#cloudSignInBtn').click();
  await expect(panel.locator('#cloudPasswordConfirmField')).toBeHidden();
  await expect(panel.locator('#cloudSignInBtn')).toHaveText('Entrar');
});


test('login limpo: sync que termina após sair não vaza contagens para a tela de login', async ({ page }) => {
  await page.route('**/turnstile/v0/api.js*', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: `window.turnstile={render(){return 'widget-1';},execute(){},reset(){}};` }));
  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({
    status: 200, contentType: 'application/javascript',
    body: `
      window.__authListener=null; window.__resolveRemote=null;
      window.supabase={createClient(){return{
        auth:{
          onAuthStateChange(cb){window.__authListener=cb;},
          async getSession(){return{data:{session:{user:{id:'usuario-teste-login-limpo',email:'a@exemplo.com'}}},error:null};}
        },
        from(){const q={select(){return q;},eq(){return q;},maybeSingle(){return new Promise(resolve=>{window.__resolveRemote=()=>resolve({data:{user_id:'usuario-teste-login-limpo',payload:{routines:[{id:1,name:'A',exercises:[]}],sessions:[],activities:[],weights:{}},revision:1,updated_at:new Date().toISOString()},error:null});});}};return q;}
      };}};
    `
  }));
  await page.evaluate(() => {
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: 'usuario-teste-login-limpo', email: 'a@exemplo.com' } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', 'usuario-teste-login-limpo');
  });
  await page.reload();
  await expect(page.locator('#page-home')).toBeVisible();
  await page.waitForFunction(() => typeof window.__resolveRemote === 'function');
  await page.evaluate(() => window.__authListener('SIGNED_OUT', null));
  await expect(page.locator('#page-login')).toBeVisible();
  await page.evaluate(() => window.__resolveRemote());
  await page.waitForTimeout(150);
  await expect(page.locator('#cloudLoginStatus')).toBeHidden();
  await expect(page.locator('#cloudLoginStatus')).not.toContainText('Sincronização automática');
  await expect(page.locator('#cloudLoginStatus')).not.toContainText('fichas');
});

test('login rápido: CAPTCHA pré-aquece ao preencher, token é consumido uma vez e erro de CAPTCHA tenta de novo com token fresco', async ({ page }) => {
  await page.route('**/turnstile/v0/api.js*', route => route.fulfill({
    status: 200, contentType: 'application/javascript',
    body: `let cb,n=0;window.__captchaExecutions=0;window.turnstile={render(el,opts){cb=opts.callback;return 'widget-1';},execute(){window.__captchaExecutions++;const token='token-'+(++n);setTimeout(()=>cb(token),250);},reset(){}};`
  }));
  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({
    status: 200, contentType: 'application/javascript',
    body: `
      window.__authCalls=[];
      window.supabase={createClient(){return{
        auth:{
          onAuthStateChange(){},
          async getSession(){return{data:{session:null},error:null};},
          async signInWithPassword(args){
            window.__authCalls.push(args.options?.captchaToken);
            if(window.__authCalls.length===1)return{data:{},error:{code:'captcha_failed',message:'captcha protection: request disallowed (timeout-or-duplicate)'}};
            return{data:{user:{id:'usuario-login-rapido',email:args.email},session:{user:{id:'usuario-login-rapido',email:args.email}}},error:null};
          }
        },
        from(){return{select(){return{eq(){return{maybeSingle:async()=>({data:null,error:null})};}};},insert(){return{select(){return{single:async()=>({data:{revision:1},error:null})};}};}};}
      };}};
    `
  }));
  await page.evaluate(() => { localStorage.removeItem('meu-treino-auth-v1'); localStorage.removeItem('meuTreinoCloudLastUserV1'); });
  await page.reload();
  await expect(page.locator('#page-login')).toBeVisible();
  expect(await page.evaluate(() => window.__captchaExecutions)).toBe(0);
  await page.locator('#cloudEmail').fill('rapido@exemplo.com');
  await page.locator('#cloudPassword').fill('SenhaSegura123');
  await expect.poll(() => page.evaluate(() => window.__captchaExecutions)).toBe(1);
  await page.waitForTimeout(350);
  const started = Date.now();
  await page.locator('#cloudSignInBtn').click();
  await expect(page.locator('#page-home')).toBeVisible();
  const elapsed = Date.now() - started;
  expect(elapsed).toBeLessThan(800);
  expect(await page.evaluate(() => window.__authCalls)).toEqual(['token-1', 'token-2']);
  expect(await page.evaluate(() => window.__captchaExecutions)).toBe(2);
});

test('CAPTCHA Turnstile invisível pré-aquece ao preencher e envia token e envia token no login, cadastro e recuperação', async ({ page }) => {
  await page.route('**/turnstile/v0/api.js*', route => route.fulfill({
    status: 200, contentType: 'application/javascript',
    body: `let cb;window.__captchaOpts=null;window.__captchaExecutions=0;window.turnstile={render(el,opts){cb=opts.callback;window.__captchaOpts=opts;return 'widget-1';},execute(){window.__captchaExecutions++;setTimeout(()=>cb('token-teste'),10);},reset(){}};`
  }));
  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({
    status: 200, contentType: 'application/javascript',
    body: `
      window.__authCalls=[];
      window.supabase={createClient(){return{auth:{
        onAuthStateChange(){},
        async getSession(){return{data:{session:null},error:null};},
        async signInWithPassword(args){window.__authCalls.push(['signIn',args.options?.captchaToken]);return{data:{},error:{message:'Invalid login credentials'}};},
        async signUp(args){window.__authCalls.push(['signUp',args.options?.captchaToken]);return{data:{session:null},error:null};},
        async resetPasswordForEmail(email,opts){window.__authCalls.push(['reset',opts?.captchaToken]);return{error:null};}
      }};}};
    `
  }));
  await page.evaluate(() => { localStorage.removeItem('meu-treino-auth-v1'); localStorage.removeItem('meuTreinoCloudLastUserV1'); });
  await page.reload();
  await expect(page.locator('#page-login')).toBeVisible();
  await expect(page.locator('#cloudCaptcha')).toBeEmpty();
  expect(await page.locator('#cloudCaptcha').evaluate(el => el.getBoundingClientRect().height)).toBe(0);
  expect(await page.evaluate(() => window.__captchaExecutions)).toBe(0);
  const captchaOpts = await page.evaluate(() => ({ size: window.__captchaOpts.size, execution: window.__captchaOpts.execution, appearance: window.__captchaOpts.appearance }));
  expect(captchaOpts).toEqual({ size: 'invisible', execution: 'execute', appearance: 'interaction-only' });
  const forgotBox = await page.locator('#cloudResetPasswordBtn').boundingBox();
  const passwordBox = await page.locator('#cloudPassword').boundingBox();
  expect(forgotBox.y).toBeGreaterThanOrEqual(passwordBox.y + passwordBox.height);
  expect(Math.abs(forgotBox.x - passwordBox.x)).toBeLessThanOrEqual(2);
  const panel = page.locator('#page-login');
  await panel.locator('#cloudEmail').fill('captcha@exemplo.com');
  await panel.locator('#cloudPassword').fill('SenhaSegura123');
  await panel.locator('#cloudSignInBtn').click();
  await expect.poll(() => page.evaluate(() => window.__authCalls)).toContainEqual(['signIn', 'token-teste']);
  await panel.locator('#cloudResetPasswordBtn').click();
  await expect.poll(() => page.evaluate(() => window.__authCalls)).toContainEqual(['reset', 'token-teste']);
  await panel.locator('#cloudSignUpBtn').click();
  await panel.locator('#cloudPasswordConfirm').fill('SenhaSegura123');
  await panel.locator('#cloudSignUpBtn').click();
  await expect.poll(() => page.evaluate(() => window.__authCalls)).toContainEqual(['signUp', 'token-teste']);
  expect(await page.evaluate(() => window.__captchaExecutions)).toBe(3);
});

test('login mostra estado ocupado imediato, erro em largura total e cadastro existente sem enumerar', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'layout mobile');
  await page.route('**/turnstile/v0/api.js*', route => route.fulfill({
    status: 200, contentType: 'application/javascript',
    body: `let cb;window.turnstile={render(el,opts){cb=opts.callback;return 'widget-1';},execute(){setTimeout(()=>cb('token-teste'),250);},reset(){}};`
  }));
  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({
    status: 200, contentType: 'application/javascript',
    body: `
      window.supabase={createClient(){return{auth:{
        onAuthStateChange(){},
        async getSession(){return{data:{session:null},error:null};},
        async signInWithPassword(){await new Promise(r=>setTimeout(r,300));return{data:{},error:{message:'Invalid login credentials'}};},
        async signUp(){await new Promise(r=>setTimeout(r,300));return{data:{session:null,user:{identities:[]}},error:null};}
      }};}};
    `
  }));
  await page.evaluate(() => { localStorage.removeItem('meu-treino-auth-v1'); localStorage.removeItem('meuTreinoCloudLastUserV1'); });
  for (const height of [740, 804, 915]) {
    await page.setViewportSize({ width: 412, height });
    await page.reload();
    const panel = page.locator('#page-login');
    await panel.locator('#cloudEmail').fill('existente@exemplo.com');
    await panel.locator('#cloudPassword').fill('SenhaErrada123');
    await panel.locator('#cloudSignInBtn').click();
    await expect(panel.locator('#cloudSignInBtn')).toHaveText('Entrando…');
    await expect(panel.locator('#cloudSignInBtn')).toBeDisabled();
    await expect(panel.locator('#cloudLoginStatus')).toContainText('E-mail ou senha incorretos.');
    await expect(panel.locator('#cloudSignInBtn')).toHaveText('Entrar');
    await expect(panel.locator('#cloudSignInBtn')).toBeEnabled();
    const boxes = await panel.evaluate(el => {
      const status = el.querySelector('#cloudLoginStatus').getBoundingClientRect();
      const email = el.querySelector('#cloudEmail').getBoundingClientRect();
      return { statusLeft: status.left, statusRight: status.right, emailLeft: email.left, emailRight: email.right,
        scrollH: document.documentElement.scrollHeight, innerH: window.innerHeight,
        panelBottom: el.querySelector('.loginPanel').getBoundingClientRect().bottom };
    });
    expect(Math.abs(boxes.statusLeft - boxes.emailLeft)).toBeLessThanOrEqual(1);
    expect(Math.abs(boxes.statusRight - boxes.emailRight)).toBeLessThanOrEqual(1);
    expect(boxes.scrollH).toBeLessThanOrEqual(boxes.innerH + 1);
    expect(boxes.panelBottom).toBeLessThanOrEqual(height);
  }
  await page.locator('#cloudSignUpBtn').click();
  await page.locator('#cloudPasswordConfirm').fill('SenhaErrada123');
  await page.locator('#cloudSignUpBtn').click();
  await expect(page.locator('#cloudSignUpBtn')).toHaveText('Cadastrando…');
  await expect(page.locator('#cloudSignUpBtn')).toBeDisabled();
  await expect(page.locator('#cloudLoginStatus')).toContainText('Se este e-mail já tiver uma conta, entre com sua senha ou use “Esqueci minha senha”.');
  await expect(page.locator('#cloudLoginStatus')).not.toContainText('Conta criada');
  await expect(page.locator('#cloudSignUpBtn')).toHaveText('Primeiro acesso? Criar conta');
});

test('login estilo Instagram: sem card, sem toggle e botão Google', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'layout mobile');
  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({
    status: 200, contentType: 'application/javascript',
    body: `
      window.__authCalls=[];
      window.supabase={createClient(url,key,opts){window.__authStorage=opts.auth.storage;return{auth:{
        onAuthStateChange(){},
        async getSession(){return{data:{session:null},error:null};},
        async signInWithPassword(){return{data:{},error:{message:'Invalid login credentials'}};},
        async signInWithOAuth(args){window.__authCalls.push(['google',args.provider,args.options.redirectTo]);return{data:{},error:null};}
      }};}};
    `
  }));
  await page.evaluate(() => { localStorage.removeItem('meu-treino-auth-v1'); });
  await page.reload();
  await expect(page.locator('#page-login')).toBeVisible();
  await expect(page.locator('#cloudGoogleBtn')).toContainText('Continuar com Google');
  await expect(page.locator('.authDivider')).toContainText('ou');
  const spacing = await page.evaluate(() => {
    const rect = sel => document.querySelector(sel).getBoundingClientRect();
    const primary = rect('#cloudSignInBtn'), divider = rect('.authDivider'), google = rect('#cloudGoogleBtn');
    const forgot = rect('#cloudResetPasswordBtn'), password = rect('#cloudPassword');
    return { before: divider.top - primary.bottom, after: google.top - divider.bottom, forgotLeft: forgot.left, passwordLeft: password.left };
  });
  expect(Math.abs(spacing.before - spacing.after)).toBeLessThanOrEqual(1);
  expect(Math.abs(spacing.forgotLeft - spacing.passwordLeft)).toBeLessThanOrEqual(2);
  // sessão sempre mantida no aparelho
  await page.locator('#cloudGoogleBtn').click();
  await expect.poll(() => page.evaluate(() => window.__authCalls)).toContainEqual(['google', 'google', expect.stringContaining('http')]);
  const storageCheck = await page.evaluate(() => {
    window.__authStorage.setItem('meu-treino-auth-v1', '{"user":{"id":"x"}}');
    return { persisted: localStorage.getItem('meu-treino-auth-v1'), stored: window.__authStorage.getItem('meu-treino-auth-v1') };
  });
  expect(storageCheck.persisted).toContain('"id":"x"');
  expect(storageCheck.stored).toContain('"id":"x"');
});

test('permite excluir um registro antigo de peso e atualiza os dois gráficos', async ({ page }) => {
  const day = new Date();
  day.setDate(day.getDate()-45);
  const oldDate = [day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
  await page.evaluate(({ oldDate }) => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [], sessions: [], activities: [], exercises: [],
    weights: { [oldDate]: 81.2 }
  })), { oldDate });
  await page.reload();
  await page.getByRole('button', { name: /Peso/ }).click();
  await page.locator('#weightHistoryPeriodBtn').click();
  await page.locator('#weightHistoryPeriodMenu').getByRole('option',{name:/Desde o primeiro registro/}).click();
  const row = page.locator('[data-weight-date="'+oldDate+'"]');
  await expect(row).toContainText('81,2 kg');
  await row.click();
  await page.locator('#actionSheet').getByRole('button', { name: 'Excluir registro' }).click();
  await expect(page.locator('.toastAction')).toHaveText('Desfazer');
  await expect(row).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')).weights);
  expect(saved[oldDate]).toBeUndefined();
  await expect(page.locator('#dashboardWeightChart')).toContainText('Registre seu primeiro peso');
});

test('gráfico de peso desenha um ponto por dia, repete os dias sem registro e conecta todos', async ({ page }) => {
  const expectedRecentDates = await page.evaluate(() => {
    const dateAt = offset => {
      const date = new Date();
      date.setDate(date.getDate()-offset);
      return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
    };
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [], sessions: [], activities: [], exercises: [],
      weights: { [dateAt(52)]: 82, [dateAt(5)]: 81.4, [dateAt(0)]: 80.5 }
    }));
    return Array.from({ length: 6 }, (_, index) => dateAt(5-index));
  });
  await page.reload();
  const dashboard = page.locator('#dashboardWeightChart');
  await expect(dashboard.locator('svg path')).toHaveCount(1);
  const dashboardPath = await dashboard.locator('svg path').getAttribute('d');
  expect(dashboardPath).toMatch(/^M/);
  const points = await dashboard.locator('svg circle.chartPoint').evaluateAll(nodes => nodes.map(node => ({
    date: node.getAttribute('data-date'),
    recorded: node.getAttribute('data-recorded'),
    fill: node.getAttribute('fill'),
    stroke: node.getAttribute('stroke')
  })));
  expect(points).toHaveLength(53);
  expect(points.slice(-6).map(point => point.date)).toEqual(expectedRecentDates);
  expect(points.slice(-6).map(point => point.recorded)).toEqual(['true','false','false','false','false','true']);
  expect(points.slice(-6).filter(point => point.fill === 'var(--panel)')).toHaveLength(4);
  expect(points.slice(-6).every(point => point.stroke === 'var(--accent)')).toBeTruthy();
  await expect(page.locator('#page-home .weightLegend')).toContainText('Peso registrado');
  await expect(page.locator('#page-home .weightLegend')).toContainText('Sem registro');

  const dashboardColors = await dashboard.evaluate(box => ({
    line: getComputedStyle(box.querySelector('path')).stroke,
    marker: getComputedStyle(box.querySelector('svg circle[data-recorded="true"]')).fill,
    width: box.querySelector('.weightPlotScroll').scrollWidth,
    clientWidth: box.querySelector('.weightPlotScroll').clientWidth,
    scrollLeft: box.querySelector('.weightPlotScroll').scrollLeft,
    axisVisible: (()=>{const a=box.querySelector('.weightYAxis').getBoundingClientRect();const b=box.getBoundingClientRect();return a.left>=b.left-1&&a.right<b.right})()
  }));
  expect(dashboardColors.marker).toBe(dashboardColors.line);
  expect(dashboardColors.width).toBeGreaterThan(dashboardColors.clientWidth);
  expect(dashboardColors.scrollLeft).toBeGreaterThan(0);
  expect(dashboardColors.axisVisible).toBeTruthy();

  await page.getByRole('button', { name: /Peso/ }).click();
  const weightPage = page.locator('#weightChart');
  await expect(weightPage.locator('svg path')).toHaveCount(1);
  await expect(weightPage.locator('svg circle.chartPoint')).toHaveCount(53);
  const pageColors = await weightPage.evaluate(box => ({
    line: getComputedStyle(box.querySelector('path')).stroke,
    marker: getComputedStyle(box.querySelector('svg circle[data-recorded="true"]')).fill
  }));
  expect(pageColors.marker).toBe(pageColors.line);
  await expect(page.locator('#page-weight .weightLegend')).toContainText('Sem registro');
}); 

test('folha de seleção fecha no voltar e no Esc sem trocar de página', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [{ id: 301, name: 'Ficha A', archived: false, exercises: [{ id: 311, name: 'Supino' }] }],
    sessions: [], activities: [], activityCatalog: [],
    exercises: [{ id: 311, name: 'Supino', notes: '' }, { id: 312, name: 'Remada', notes: '' }],
    weights: {}
  })));
  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.locator('#routines [data-routine-id="301"]').click();
  await expect(page.locator('#page-routine')).toBeVisible();
  await page.getByRole('button', { name: /Adicionar exercício/ }).click();
  await page.locator('#exercisePickerField').click();
  await expect(page.locator('#exercisePicker')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#exercisePicker')).toBeHidden();
  await expect(page.locator('#page-routine')).toBeVisible();
  await page.locator('#exercisePickerField').click();
  await expect(page.locator('#exercisePicker')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#exercisePicker')).toBeHidden();
  await expect(page.locator('#page-routine')).toBeVisible();
  await expect(page.locator('#page-workout button', { hasText: 'Finalizar treino' })).toHaveCount(1);
  await expect(page.locator('#activityFormPanel')).toHaveJSProperty('tagName', 'DIV');
});

test('peso pode ser salvo offline na data atual, mas não em data futura', async ({ page }) => {
  await page.context().setOffline(true);
  await page.getByRole('button', { name: /Peso/ }).click();
  const dates = await page.evaluate(() => {
    const dateAt = offset => {
      const date = new Date();
      date.setDate(date.getDate()+offset);
      return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
    };
    return { today: dateAt(0), tomorrow: dateAt(1) };
  });
  const dateInput = page.locator('#weightDate');
  await expect(dateInput).toHaveAttribute('max', dates.today);
  await dateInput.fill(dates.today);
  await page.locator('#weightValue').fill('70,4');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.locator('#weightList')).toContainText('70,4 kg');
  await expect(page.locator('#weightChart svg circle.chartPoint')).toHaveCount(1);

  await dateInput.evaluate((input, futureDate) => { input.value = futureDate; }, dates.tomorrow);
  await page.locator('#weightValue').fill('70,2');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.locator('.toast').last()).toContainText('Não é possível registrar peso em uma data futura');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(saved.weights[dates.today]).toBe(70.4);
  expect(saved.weights[dates.tomorrow]).toBeUndefined();
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.context().setOffline(false)]);
  await page.getByRole('button', { name: /Peso/ }).click();
  await expect(page.locator('#weightList')).toContainText('70,4 kg');
});

test('histórico de atividades limita a altura, inicia nos últimos 30 dias e permite ver todo o período', async ({ page }) => {
  await page.evaluate(() => {
    const dateAt = offset => {
      const date = new Date();
      date.setDate(date.getDate()-offset);
      return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
    };
    const activities = Array.from({ length: 45 }, (_, index) => ({
      id: 9000+index, type: 'Caminhada '+index, date: dateAt(index), duration: 30,
      distance: null, calories: null, notes: ''
    }));
    activities.push({ id: 9100, type: 'Caminhada antiga', date: dateAt(70), duration: 30, distance: null, calories: null, notes: '' });
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [], sessions: [], activities, exercises: [], weights: {}
    }));
  });
  await page.reload();
  await page.locator('#tab-activities').click();
  const history = page.locator('#activityHistory');
  await expect(page.locator('#activityCount')).toHaveText('30 de 46 atividades');
  await expect(history).toContainText('Caminhada 0');
  await expect(history).not.toContainText('Caminhada antiga');
  const dimensions = await history.evaluate(el => ({height:el.clientHeight,scrollHeight:el.scrollHeight,overflow:getComputedStyle(el).overflowY}));
  expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.height);
  await page.locator('#activityHistoryPeriodBtn').click();
  await page.locator('#activityHistoryPeriodMenu').getByRole('option', { name: /Desde o primeiro registro/ }).click();
  await expect(page.locator('#activityHistoryPeriodSummary')).toHaveText('Desde o primeiro registro');
  await expect(page.locator('#activityCount')).toHaveText('46 atividades');
  await expect(history).toContainText('Caminhada antiga');
});

test('histórico da ficha tem filtro por período e área de rolagem fixa', async ({ page }) => {
  await page.evaluate(() => {
    const dateAt = offset => {
      const date = new Date();
      date.setDate(date.getDate()-offset);
      return date.toISOString();
    };
    const routine = { id: 9200, name: 'Ficha com histórico longo', archived: false, exercises: [] };
    const sessions = Array.from({ length: 42 }, (_, index) => ({
      id: 9300+index, routineId: routine.id, routineName: routine.name, startedAt: dateAt(index),
      exercises: []
    }));
    sessions.push({ id: 9400, routineId: routine.id, routineName: routine.name, startedAt: dateAt(80), exercises: [] });
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [routine], sessions, activities: [], exercises: [], weights: {}
    }));
  });
  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.locator('#routines .routineCard').first().click();
  await expect(page.locator('#routineSessionCount')).toHaveText('30 de 43 treinos');
  const history = page.locator('#routineHistory');
  const dimensions = await history.evaluate(el => ({height:el.clientHeight,scrollHeight:el.scrollHeight,overflow:getComputedStyle(el).overflowY}));
  expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.height);
  await page.locator('#routineHistoryPeriodBtn').click();
  await page.locator('#routineHistoryPeriodMenu').getByRole('option', { name: /Desde o primeiro registro/ }).click();
  await expect(page.locator('#routineHistoryPeriodSummary')).toHaveText('Desde o primeiro registro');
  await expect(page.locator('#routineSessionCount')).toHaveText('43 treinos');
});

test('treino abre em Card por padrão, alterna Card e Lista e respeita a preferência salva', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines:[{id:1101,name:'Ficha A - Superiores',archived:false,exercises:[
      {id:1102,name:'Crucifixo Inclinado',setCount:3},{id:1103,name:'Supino Inclinado com Halteres',setCount:3},{id:1104,name:'Remada',setCount:3},{id:1106,name:'Puxada',setCount:3},{id:1107,name:'Desenvolvimento',setCount:3},{id:1108,name:'Elevação Lateral',setCount:3},{id:1109,name:'Tríceps Corda',setCount:3},{id:1110,name:'Rosca Direta',setCount:3}]}],
    sessions:[{id:1105,routineId:1101,routineName:'Ficha A - Superiores',startedAt:new Date(Date.now()-86400000).toISOString(),exercises:[{exerciseId:1102,name:'Crucifixo Inclinado',sets:[{weight:18,reps:10},{weight:20,reps:10},{weight:22,reps:10}]}]}],
    activities:[],activityCatalog:[],
    exercises:[{id:1102,name:'Crucifixo Inclinado',notes:'30°'},{id:1103,name:'Supino Inclinado com Halteres',notes:'30°'},{id:1104,name:'Remada',notes:''},{id:1106,name:'Puxada',notes:''},{id:1107,name:'Desenvolvimento',notes:''},{id:1108,name:'Elevação Lateral',notes:''},{id:1109,name:'Tríceps Corda',notes:''},{id:1110,name:'Rosca Direta',notes:''}],weights:{}
  })));
  await page.reload();
  await page.getByRole('button',{name:/Academia/}).click();
  await page.locator('#routines [data-routine-id="1101"]').click();
  await page.locator('#page-routine').getByRole('button',{name:/Iniciar treino/}).click();
  await expect(page.locator('#workoutExercises .workoutExerciseCard')).toHaveCount(1);
  await expect(page.locator('#workoutViewCard')).toHaveAttribute('aria-checked','true');
  await expect(page.locator('#workoutViewList')).toHaveAttribute('aria-checked','false');
  const switchOrder=await page.evaluate(()=>{const card=document.querySelector('#workoutViewCard').getBoundingClientRect();const list=document.querySelector('#workoutViewList').getBoundingClientRect();return {cardLeft:card.left,listLeft:list.left,cardTop:card.top,listTop:list.top}});
  expect(switchOrder.cardLeft).toBeLessThan(switchOrder.listLeft);
  expect(Math.abs(switchOrder.cardTop-switchOrder.listTop)).toBeLessThanOrEqual(1);
  await page.locator('#workoutViewList').click();
  await expect(page.locator('#workoutExercises .workoutExerciseCard')).toHaveCount(8);
  const pattern=async()=>page.evaluate(()=>{const r=el=>el.getBoundingClientRect();const sw=r(document.querySelector('.workoutViewSwitch'));const compare=r(document.querySelector('#referenceModeToggle'));const badge=document.querySelector('#workoutExercises .workoutPositionBadge');const buttons=[...document.querySelectorAll('#page-workout .workoutFinishEnd button')];const cancel=r(buttons.find(b=>b.textContent.trim()==='Cancelar treino'));const finish=r(buttons.find(b=>b.textContent.trim()==='Finalizar treino'));return {controlsTop:Math.abs(sw.top-compare.top),controlsSide:compare.left-sw.right,badge:badge?.textContent.trim(),badgeBg:badge?getComputedStyle(badge).backgroundColor:'',badgeColor:badge?getComputedStyle(badge).color:'',cancelLeft:cancel.left,finishLeft:finish.left,actionsTop:Math.abs(cancel.top-finish.top),widthDiff:Math.abs(cancel.width-finish.width)}});
  if(page.viewportSize().width<=600){const listPattern=await pattern();expect(listPattern.controlsTop).toBeLessThanOrEqual(1);expect(listPattern.controlsSide).toBeGreaterThanOrEqual(11);expect(listPattern.badge).toBe('1/8');expect(listPattern.badgeBg).toBe('rgb(104, 116, 130)');expect(listPattern.badgeColor).toBe('rgb(255, 255, 255)');expect(listPattern.cancelLeft).toBeLessThan(listPattern.finishLeft);expect(listPattern.actionsTop).toBeLessThanOrEqual(1);expect(listPattern.widthDiff).toBeLessThanOrEqual(1);await expect(page.locator('#workoutExercises .workoutPositionBadge')).toHaveText(['1/8','2/8','3/8','4/8','5/8','6/8','7/8','8/8'])}
  const topMeta=await page.evaluate(()=>{const meta=document.querySelector('.workoutTopMeta');const range=document.createRange();range.selectNodeContents(meta);return {text:meta.textContent.trim().replace(/\s+/g,' '),lines:new Set([...range.getClientRects()].filter(r=>r.width>0).map(r=>Math.round(r.top))).size,height:meta.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(meta).lineHeight)}});
  expect(topMeta.text).toMatch(/^Início (seg|ter|qua|qui|sex|sáb|dom), \d{2}\/\d{2} às \d{2}:\d{2} · Rascunho salvo \d{2}:\d{2}$/);
  expect(topMeta.lines,'topo opção A em uma linha '+JSON.stringify(topMeta)).toBe(1);
  expect(topMeta.height).toBeLessThanOrEqual(topMeta.lineHeight+1);
  const topGeometry=async()=>page.evaluate(()=>{const selectors=['#page-workout .pageTitleRow','#workoutStart','#draftStatus','.workoutControls','#workoutViewList','#workoutViewCard','#referenceModeToggle'];return Object.fromEntries(selectors.map(selector=>{const el=document.querySelector(selector);const r=el.getBoundingClientRect();return [selector,{x:r.x,y:r.y,width:r.width,height:r.height,fontSize:getComputedStyle(el).fontSize,lineHeight:getComputedStyle(el).lineHeight}]}))});
  const listTop=page.viewportSize().width<=600?await topGeometry():null;
  await expect(page.locator('.exerciseDoneCheck')).toHaveCount(0);
  const firstCardInputs=page.locator('#workoutExercises .workoutExerciseCard').first().locator('.setrow input');
  for(let i=0;i<await firstCardInputs.count();i++)await firstCardInputs.nth(i).fill(i%2?'10':'20');
  await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.querySelector('#workoutExercises .workoutPositionBadge')).backgroundColor)).toBe('rgb(22, 132, 91)');
  const nameTopGap=()=>page.evaluate(()=>{const card=document.querySelector('#workoutExercises .workoutExerciseCard');const name=card.querySelector('.workoutExercisePickerLabel,.workoutExerciseHeading b');return name.getBoundingClientRect().top-card.getBoundingClientRect().top});
  const listNameTopGap=await nameTopGap();
  const order=await page.evaluate(()=>{const c=document.querySelector('#referenceModeToggle').getBoundingClientRect();const e=document.querySelector('#workoutExercises').getBoundingClientRect();return c.bottom<=e.top});
  expect(order).toBeTruthy();
  await expect(page.locator('#referenceModePanel')).toBeHidden();
  await page.locator('#workoutViewCard').click();
  await expect(page.locator('#workoutExercises .workoutExerciseCard')).toHaveCount(1);
  const cardNameTopGap=await nameTopGap();
  expect(Math.abs(cardNameTopGap-listNameTopGap),'distância nome→borda superior Lista '+listNameTopGap+' Card '+cardNameTopGap).toBeLessThanOrEqual(0.5);
  await expect(page.locator('.exerciseDoneCheck')).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.querySelector('#workoutExercises .workoutPositionBadge')).backgroundColor)).toBe('rgb(22, 132, 91)');
  if(listTop){const cardTop=await topGeometry();for(const [selector,before] of Object.entries(listTop)){const after=cardTop[selector];for(const key of ['x','y','width','height'])expect(Math.abs(after[key]-before[key]),selector+' '+key+' Lista '+JSON.stringify(before)+' Card '+JSON.stringify(after)).toBeLessThanOrEqual(0.5);expect(after.fontSize,selector+' fontSize').toBe(before.fontSize);expect(after.lineHeight,selector+' lineHeight').toBe(before.lineHeight)}}
  const syncDrag=await page.evaluate(()=>{const note=document.querySelector('#workoutExercises .workoutExerciseCard .note');const card=note.closest('.workoutExerciseCard');const r=note.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;note.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:41,button:0,clientX:x,clientY:y}));note.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:41,clientX:x-30,clientY:y}));const transform=card.style.transform;note.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:41,clientX:x-30,clientY:y}));return transform});
  expect(syncDrag,'arrasto acompanha o dedo no mesmo frame, sem esperar rAF').toContain('translate3d(-30px');
  await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
  const realBadge=page.locator('#workoutExercises .workoutExerciseCard:not(.workoutCardPreview) .workoutPositionBadge');
  const dragBox=await page.locator('#workoutExercises .workoutExerciseCard:not(.workoutCardPreview) .note').boundingBox();
  await page.mouse.move(dragBox.x+dragBox.width/2,dragBox.y+dragBox.height/2);
  await page.mouse.down();
  await page.mouse.move(dragBox.x+dragBox.width/2-160,dragBox.y+dragBox.height/2,{steps:16});
  await page.mouse.up();
  expect(await page.locator('#workoutExercises .workoutCardPreview .workoutPositionBadge').textContent(),'vizinho entra na mesma animação, sem saída e entrada em série').toBe('2/8');
  await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
  await expect(realBadge).toHaveText('2/8');
  await dragBy(page,page.locator('#workoutExercises .workoutExerciseCard:not(.workoutCardPreview) .note'),160,0);
  await expect(realBadge).toHaveText('1/8');
  await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
  const inputBox=await page.locator('#workoutExercises .workoutExerciseCard:not(.workoutCardPreview) .setrow input').first().boundingBox();
  await page.mouse.move(inputBox.x+inputBox.width/2,inputBox.y+inputBox.height/2);
  await page.mouse.down();
  await page.mouse.move(inputBox.x+inputBox.width/2-160,inputBox.y+inputBox.height/2,{steps:12});
  await page.mouse.up();
  await expect(realBadge,'arrastar a partir do campo também troca de exercício').toHaveText('2/8');
  await expect(page.locator('#workoutExercises')).toContainText('30°');
  await expect(page.locator('#workoutExercises')).toContainText('Maior carga registrada');
  await expect(page.locator('#workoutExercisePicker')).toHaveValue('1');
  await expect(page.locator('#workoutCardFirst')).toBeEnabled();
  await page.locator('#workoutCardPrev').click();
  await expect(realBadge).toHaveText('1/8');
  await expect(page.locator('#workoutCardFirst')).toBeDisabled();
  await page.locator('#workoutCardNext').click();
  await expect(page.locator('#workoutExercises')).toContainText('Supino Inclinado com Halteres');
  if(page.viewportSize().width<=600){const nameFit=await page.evaluate(()=>{const label=document.querySelector('.workoutExercisePickerLabel');if(!label)return null;const r=label.getBoundingClientRect();return {text:label.textContent.trim(),height:r.height,scrollWidth:label.scrollWidth,clientWidth:label.clientWidth,scrollHeight:label.scrollHeight,clientHeight:label.clientHeight}});expect(nameFit).not.toBeNull();expect(nameFit.text).toBe('Supino Inclinado com Halteres');expect(nameFit.height).toBeGreaterThan(34);expect(nameFit.scrollWidth).toBeLessThanOrEqual(nameFit.clientWidth+1);expect(nameFit.scrollHeight).toBeLessThanOrEqual(nameFit.clientHeight+1)}
  await page.locator('#workoutExercisePicker').selectOption('2');
  await expect(page.locator('#workoutExercises')).toContainText('Remada');
  await expect(page.locator('#workoutCardNext')).toBeEnabled();
  await page.locator('#workoutCardFirst').click();
  await expect(page.locator('#workoutExercises')).toContainText('Crucifixo Inclinado');
  await page.locator('#workoutCardLast').click();
  await expect(page.locator('#workoutExercises')).toContainText('Rosca Direta');
  await expect(page.locator('#workoutCardNext')).toBeDisabled();
  await page.locator('#workoutCardPrev').click();
  await expect(page.locator('#workoutExercises')).toContainText('Tríceps Corda');
  await page.locator('#workoutCardFirst').click();
  expect(await page.evaluate(()=>localStorage.getItem('meuTreinoWorkoutView'))).toBe('card');
  const cancelCard=page.locator('#page-workout .workoutCancelEnd');
  await expect(cancelCard).toBeVisible();
  await expect(cancelCard).toHaveText('Cancelar treino');
  if(page.viewportSize().width<=600){
    const cardPattern=await pattern();expect(cardPattern.controlsTop).toBeLessThanOrEqual(1);expect(cardPattern.badge).toBe('1/8');expect(cardPattern.cancelLeft).toBeLessThan(cardPattern.finishLeft);expect(cardPattern.actionsTop).toBeLessThanOrEqual(1);expect(cardPattern.widthDiff).toBeLessThanOrEqual(1);
    for(const height of [893,914,844,804,740]){
      await page.setViewportSize({width:412,height});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const fit=await page.evaluate(()=>{const card=document.querySelector('#workoutExercises .workoutExerciseCard');const rows=[...card.querySelectorAll('.setrow')];const cardRect=card.getBoundingClientRect();const buttons=[...document.querySelectorAll('#page-workout .workoutFinishEnd button')];const cancel=buttons.find(b=>b.textContent.trim()==='Cancelar treino').getBoundingClientRect();const tabs=document.querySelector('#appNavigation').getBoundingClientRect();return {cardTop:cardRect.top,cardBottom:cardRect.bottom,rowBottoms:rows.map(r=>r.getBoundingClientRect().bottom),rows:rows.length,rowsInside:rows.every(row=>{const r=row.getBoundingClientRect();return r.top>=cardRect.top-1&&r.bottom<=cardRect.bottom+1}),cardClient:card.clientHeight,cardScroll:card.scrollHeight,overflowY:getComputedStyle(card).overflowY,cancelBottom:cancel.bottom,tabsTop:tabs.top,pageHeight:document.documentElement.scrollHeight,viewportHeight:innerHeight}});
      expect(fit.rows,height+'px').toBe(3);
      expect(fit.rowsInside,height+'px '+JSON.stringify(fit)).toBeTruthy();
      expect(fit.cardScroll,height+'px').toBeLessThanOrEqual(fit.cardClient+1);
      expect(fit.overflowY,height+'px').not.toBe('auto');
      expect(fit.cancelBottom,height+'px').toBeLessThanOrEqual(fit.tabsTop+1);
      expect(fit.pageHeight,height+'px').toBeLessThanOrEqual(fit.viewportHeight+1);
    }
    await page.setViewportSize({width:412,height:893});
  }
  await cancelCard.click();
  await expect(page.locator('#cancelWorkoutDialog')).toBeVisible();
  await page.locator('#cancelWorkoutDialog').getByRole('button',{name:'Continuar treino'}).click();
  await expect(page.locator('#cancelWorkoutDialog')).toBeHidden();
  await page.locator('#workoutViewList').click();
  await expect(page.locator('#workoutExercises .workoutExerciseCard')).toHaveCount(8);
  expect(await page.evaluate(()=>localStorage.getItem('meuTreinoWorkoutView'))).toBe('list');
  await page.reload();
  const resumeDialog=page.locator('#appDialog');
  await expect(resumeDialog).toBeVisible();
  await resumeDialog.getByRole('button',{name:'Retomar treino'}).click();
  await expect(page.locator('#workoutExercises .workoutExerciseCard')).toHaveCount(8);
  await expect(page.locator('#workoutViewList')).toHaveAttribute('aria-checked','true');
  await expect(page.locator('#workoutViewCard')).toHaveAttribute('aria-checked','false');
});

test('Card com muitas séries mantém página e botões fixos e rola só as séries', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines:[{id:1201,name:'Ficha A',archived:false,exercises:[{id:1202,name:'Crucifixo Inclinado',setCount:10}]}],
    sessions:[],activities:[],activityCatalog:[],
    exercises:[{id:1202,name:'Crucifixo Inclinado',notes:'30°'}],weights:{}
  })));
  await page.reload();
  await page.getByRole('button',{name:/Academia/}).click();
  await page.locator('#routines [data-routine-id="1201"]').click();
  await page.locator('#page-routine').getByRole('button',{name:/Iniciar treino/}).click();
  await expect(page.locator('#workoutExercises .setrow')).toHaveCount(10);
  const before=await page.evaluate(()=>{
    const scroller=document.querySelector('.workoutExerciseCard:not(.workoutCardPreview) .workoutSetsScroll');
    const head=document.querySelector('#workoutExercises .sethead').getBoundingClientRect();
    const nav=document.querySelector('#workoutCardNav').getBoundingClientRect();
    const actions=document.querySelector('.workoutFinishEnd').getBoundingClientRect();
    const tabs=document.querySelector('#appNavigation').getBoundingClientRect();
    return {hasScroller:!!scroller,scrollHeight:scroller?.scrollHeight||0,clientHeight:scroller?.clientHeight||0,headTop:head.top,navTop:nav.top,actionsBottom:actions.bottom,tabsTop:tabs.top,pageHeight:document.documentElement.scrollHeight,viewportHeight:innerHeight,scrollY};
  });
  expect(before.hasScroller).toBeTruthy();
  expect(before.scrollHeight).toBeGreaterThan(before.clientHeight);
  expect(before.actionsBottom).toBeLessThanOrEqual(before.tabsTop+1);
  expect(before.pageHeight).toBeLessThanOrEqual(before.viewportHeight+1);
  const after=await page.evaluate(()=>{
    const scroller=document.querySelector('.workoutSetsScroll');
    scroller.scrollTop=scroller.scrollHeight;
    const head=document.querySelector('#workoutExercises .sethead').getBoundingClientRect();
    const nav=document.querySelector('#workoutCardNav').getBoundingClientRect();
    const last=[...document.querySelectorAll('#workoutExercises .setrow')].at(-1).getBoundingClientRect();
    const card=document.querySelector('#workoutExercises .workoutExerciseCard').getBoundingClientRect();
    return {scrollTop:scroller.scrollTop,headTop:head.top,navTop:nav.top,lastBottom:last.bottom,cardBottom:card.bottom,scrollY};
  });
  expect(after.scrollTop).toBeGreaterThan(0);
  expect(Math.abs(after.headTop-before.headTop)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(after.navTop-before.navTop)).toBeLessThanOrEqual(0.5);
  expect(after.lastBottom).toBeLessThanOrEqual(after.cardBottom+1);
  expect(after.scrollY).toBe(before.scrollY);
});


test('Card preenche séries, fixa altura a partir de cinco e campo dinâmico de 52px', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines:[{id:1301,name:'Ficha A',archived:false,exercises:[
      {id:1302,name:'Três séries',setCount:3},{id:1303,name:'Quatro séries',setCount:4},{id:1304,name:'Cinco séries',setCount:5}]}],
    sessions:[{id:1305,routineId:1301,routineName:'Ficha A',startedAt:new Date(Date.now()-86400000).toISOString(),exercises:[
      {exerciseId:1302,name:'Três séries',sets:[{weight:18,reps:10},{weight:20,reps:10},{weight:22,reps:10}]},
      {exerciseId:1303,name:'Quatro séries',sets:[{weight:18,reps:10},{weight:20,reps:10},{weight:22,reps:10},{weight:24,reps:10}]},
      {exerciseId:1304,name:'Cinco séries',sets:[{weight:18,reps:10},{weight:20,reps:10},{weight:22,reps:10},{weight:24,reps:10},{weight:26,reps:10}]}]}],
    activities:[],activityCatalog:[],
    exercises:[{id:1302,name:'Três séries',notes:'30°'},{id:1303,name:'Quatro séries',notes:'30°'},{id:1304,name:'Cinco séries',notes:'30°'}],weights:{}
  })));
  await page.reload();
  await page.getByRole('button',{name:/Academia/}).click();
  await page.locator('#routines [data-routine-id="1301"]').click();
  await page.locator('#page-routine').getByRole('button',{name:/Iniciar treino/}).click();
  await expect(page.locator('#workoutExercises .setrow')).toHaveCount(3);
  const measure=()=>page.evaluate(()=>{
    const scroller=document.querySelector('.workoutSetsScroll');
    const rows=[...scroller.querySelectorAll('.setrow')];
    const sr=scroller.getBoundingClientRect();
    return {count:rows.length,clientHeight:scroller.clientHeight,scrollHeight:scroller.scrollHeight,
      rowHeights:rows.map(r=>r.getBoundingClientRect().height),
      inputHeights:rows.map(r=>r.querySelector('input').getBoundingClientRect().height),
      centerDiffs:rows.map(r=>{const row=r.getBoundingClientRect();return [...r.children].map(el=>{const b=el.getBoundingClientRect();return Math.abs((b.top+b.height/2)-(row.top+row.height/2))})}),
      firstTop:rows[0].getBoundingClientRect().top-sr.top,
      lastBottomGap:sr.bottom-rows.at(-1).getBoundingClientRect().bottom,
      touchActions:[...document.querySelectorAll('#workoutExercises .workoutExerciseCard:not(.workoutCardPreview), #workoutExercises .workoutExerciseCard:not(.workoutCardPreview) *')]
        .map(el=>getComputedStyle(el).touchAction)};
  });
  if(page.viewportSize().width<=600){
    await page.setViewportSize({width:412,height:893});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const three=await measure();
    expect(three.scrollHeight,'3 séries sem rolagem '+JSON.stringify(three)).toBeLessThanOrEqual(three.clientHeight+1);
    expect(Math.abs(three.firstTop),'3 séries começam no topo da área').toBeLessThanOrEqual(1);
    expect(Math.abs(three.lastBottomGap),'3 séries preenchem até o fim da área '+JSON.stringify(three)).toBeLessThanOrEqual(1);
    expect(Math.min(...three.rowHeights),'linha de 3 séries cresce').toBeGreaterThan(56);
    expect(three.inputHeights,'campo na opção C de 52px').toEqual([52,52,52]);
    expect(Math.max(...three.centerDiffs.flat()),'conteúdo centralizado verticalmente na linha '+JSON.stringify(three.centerDiffs)).toBeLessThanOrEqual(1);
    expect(new Set(three.touchActions),'card inteiro mantém rolagem vertical nativa e arrasto lateral').toEqual(new Set(['pan-y']));
    await page.locator('#workoutCardNext').click();
    await expect(page.locator('#workoutExercises .setrow')).toHaveCount(4);
    const four=await measure();
    expect(four.scrollHeight,'4 séries cabem sem rolagem '+JSON.stringify(four)).toBeLessThanOrEqual(four.clientHeight+1);
    expect(Math.abs(four.lastBottomGap),'4 séries preenchem a área').toBeLessThanOrEqual(1);
    expect(Math.min(...four.rowHeights),'linha de 4 séries não fica abaixo do piso').toBeGreaterThanOrEqual(48);
    expect(four.inputHeights,'campo de 4 séries mantém 52px').toEqual([52,52,52,52]);
    expect(Math.max(...four.centerDiffs.flat()),'conteúdo de 4 séries centralizado').toBeLessThanOrEqual(1);
    await page.locator('#workoutCardNext').click();
    await expect(page.locator('#workoutExercises .setrow')).toHaveCount(5);
    const five=await measure();
    expect(five.scrollHeight,'5 séries rolam dentro do card').toBeGreaterThan(five.clientHeight);
    expect(Math.abs(five.rowHeights[0]-four.rowHeights[0]),'5+ fixa a altura da linha de 4').toBeLessThanOrEqual(1);
    expect(Math.min(...five.rowHeights)).toBeGreaterThanOrEqual(48);
    expect(five.inputHeights,'campo de 5 séries mantém 52px').toEqual([52,52,52,52,52]);
    expect(Math.max(...five.centerDiffs.flat()),'conteúdo de 5 séries centralizado').toBeLessThanOrEqual(1);
    await page.locator('#workoutCardPrev').click();
    await expect(page.locator('#workoutExercises .setrow')).toHaveCount(4);
    await page.setViewportSize({width:384,height:752});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const deviceFour=await measure();
    expect(deviceFour.scrollHeight,'4 séries no aparelho no piso da linha '+JSON.stringify(deviceFour)).toBe(192);
    for(const rowHeight of deviceFour.rowHeights)expect(Math.abs(rowHeight-48),'linha do aparelho em 48px').toBeLessThanOrEqual(1);
    expect(deviceFour.inputHeights,'4 séries no aparelho campo de 36px').toEqual([36,36,36,36]);
    await page.locator('#workoutCardPrev').click();
    await expect(page.locator('#workoutExercises .setrow')).toHaveCount(3);
    const deviceThree=await measure();
    for(let i=0;i<3;i++)expect(Math.abs(deviceThree.inputHeights[i]-Math.min(52,deviceThree.rowHeights[i]-12)),'3 séries no aparelho segue clamp(36,linha-12,52) '+JSON.stringify(deviceThree)).toBeLessThanOrEqual(1);
    await page.locator('#workoutCardNext').click();
    await page.locator('#workoutCardNext').click();
    await expect(page.locator('#workoutExercises .setrow')).toHaveCount(5);
    const deviceFive=await measure();
    expect(deviceFive.inputHeights,'5 séries no aparelho segue 36px').toEqual([36,36,36,36,36]);
    await page.locator('#workoutCardPrev').click();
    await expect(page.locator('#workoutExercises .setrow')).toHaveCount(4);
    await page.setViewportSize({width:412,height:780});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const shortFour=await measure();
    expect(shortFour.scrollHeight,'4 séries em tela curta cabem sem rolagem '+JSON.stringify(shortFour)).toBeLessThanOrEqual(shortFour.clientHeight+1);
    expect(Math.min(...shortFour.rowHeights),'linha curta fica entre o piso e o campo cheio').toBeGreaterThanOrEqual(48);
    expect(Math.max(...shortFour.rowHeights),'linha curta fica abaixo de 56px').toBeLessThan(56);
    for(let i=0;i<shortFour.rowHeights.length;i++){
      expect(Math.abs(shortFour.inputHeights[i]-(shortFour.rowHeights[i]-12)),'campo encolhe com a linha mantendo 6px em cima e embaixo '+JSON.stringify(shortFour)).toBeLessThanOrEqual(1);
    }
    expect(Math.max(...shortFour.centerDiffs.flat()),'conteúdo curto centralizado').toBeLessThanOrEqual(1);
    await page.setViewportSize({width:412,height:760});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const floorFour=await measure();
    expect(floorFour.scrollHeight,'abaixo do piso as séries rolam dentro do card '+JSON.stringify(floorFour)).toBeGreaterThan(floorFour.clientHeight);
    for(const rowHeight of floorFour.rowHeights)expect(Math.abs(rowHeight-48),'linha no piso de 48px').toBeLessThanOrEqual(1);
    expect(floorFour.inputHeights,'campo no piso de 36px').toEqual([36,36,36,36]);
    expect(Math.max(...floorFour.centerDiffs.flat()),'conteúdo no piso centralizado').toBeLessThanOrEqual(1);
  }
});


test('destaque azul de foco só na Lista, não no Card', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem('meuTreinoTheme','light');
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines:[{id:1501,name:'Ficha A',archived:false,exercises:[
        {id:1502,name:'Crucifixo Inclinado',setCount:3},{id:1503,name:'Supino',setCount:3}]}],
      sessions:[{id:1505,routineId:1501,routineName:'Ficha A',startedAt:new Date(Date.now()-86400000).toISOString(),exercises:[
        {exerciseId:1502,name:'Crucifixo Inclinado',sets:[{weight:18,reps:10},{weight:20,reps:10},{weight:22,reps:10}]}]}],
      activities:[],activityCatalog:[],
      exercises:[{id:1502,name:'Crucifixo Inclinado',notes:'30°'},{id:1503,name:'Supino',notes:''}],weights:{}
    }));
  });
  await page.reload();
  await page.getByRole('button',{name:/Academia/}).click();
  await page.locator('#routines [data-routine-id="1501"]').click();
  await page.locator('#page-routine').getByRole('button',{name:/Iniciar treino/}).click();
  await expect(page.locator('#page-workout')).toHaveClass(/workoutCardMode/);
  const styles=()=>page.evaluate(()=>{
    const card=document.querySelector('#workoutExercises .workoutExerciseCard:not(.workoutCardPreview)');
    const cs=getComputedStyle(card),record=getComputedStyle(card.querySelector('.workoutRecord'));
    const input=card.querySelector('.setrow input'),is=getComputedStyle(input);
    return {cardBg:cs.backgroundColor,cardBorder:cs.borderTopColor,cardShadow:cs.boxShadow,
      recordBg:record.backgroundColor,inputOutline:is.outlineStyle+' '+is.outlineWidth+' '+is.outlineColor,
      focused:document.activeElement===input};
  });
  await page.locator('#workoutExercises .workoutExerciseCard:not(.workoutCardPreview) .setrow input').first().click();
  await page.evaluate(()=>new Promise(r=>setTimeout(r,250)));
  const cardMode=await styles();
  expect(cardMode.focused,'campo focado no Card').toBe(true);
  expect(cardMode.cardBg,'Card focado sem fundo azul').toBe('rgb(255, 255, 255)');
  expect(cardMode.cardBorder,'Card focado sem borda azul').toBe('rgb(227, 232, 237)');
  expect(cardMode.cardShadow,'Card focado sem anel azul').not.toContain('rgb(40, 103, 232)');
  expect(cardMode.recordBg,'recorde no Card volta ao fundo suave padrão').toBe('rgb(234, 240, 255)');
  expect(cardMode.inputOutline,'foco do próprio campo continua visível').toContain('solid');
  await page.locator('#workoutViewList').click();
  await expect(page.locator('#page-workout')).not.toHaveClass(/workoutCardMode/);
  await page.locator('#workoutExercises .workoutExerciseCard .setrow input').first().click();
  await page.evaluate(()=>new Promise(r=>setTimeout(r,250)));
  const listMode=await styles();
  expect(listMode.focused,'campo focado na Lista').toBe(true);
  expect(listMode.cardBg,'Lista mantém fundo azul suave no exercício focado').toBe('rgb(234, 240, 255)');
  expect(listMode.cardBorder,'Lista mantém borda azul no exercício focado').toBe('rgb(40, 103, 232)');
  expect(listMode.cardShadow,'Lista mantém anel azul no exercício focado').toContain('rgb(40, 103, 232)');
  expect(listMode.recordBg,'recorde na Lista focada fica branco sobre o azul').toBe('rgb(255, 255, 255)');
});

test('Card arrasta por toque de qualquer ponto, com vizinho visível e taps preservados', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'gesto de polegar é do layout mobile');
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines:[{id:1401,name:'Ficha A',archived:false,exercises:[
      {id:1402,name:'Três séries',setCount:3},{id:1403,name:'Quatro séries',setCount:4},{id:1404,name:'Cinco séries',setCount:5}]}],
    sessions:[{id:1405,routineId:1401,routineName:'Ficha A',startedAt:new Date(Date.now()-86400000).toISOString(),exercises:[
      {exerciseId:1402,name:'Três séries',sets:[{weight:18,reps:10},{weight:20,reps:10},{weight:22,reps:10}]},
      {exerciseId:1403,name:'Quatro séries',sets:[{weight:18,reps:10},{weight:20,reps:10},{weight:22,reps:10},{weight:24,reps:10}]},
      {exerciseId:1404,name:'Cinco séries',sets:[{weight:18,reps:10},{weight:20,reps:10},{weight:22,reps:10},{weight:24,reps:10},{weight:26,reps:10}]}]}],
    activities:[],activityCatalog:[],
    exercises:[{id:1402,name:'Três séries',notes:'30°'},{id:1403,name:'Quatro séries',notes:'30°'},{id:1404,name:'Cinco séries',notes:'30°'}],weights:{}
  })));
  await page.reload();
  await page.setViewportSize({width:412,height:893});
  await page.getByRole('button',{name:/Academia/}).click();
  await page.locator('#routines [data-routine-id="1401"]').click();
  await page.locator('#page-routine').getByRole('button',{name:/Iniciar treino/}).click();
  const card=page.locator('#workoutExercises .workoutExerciseCard:not(.workoutCardPreview)');
  const badge=card.locator('.workoutPositionBadge');
  await expect(badge).toHaveText('1/3');
  const center=async(locator,fx=.5,fy=.5)=>{const b=await locator.boundingBox();return{x:b.x+b.width*fx,y:b.y+b.height*fy}};
  const settle=()=>page.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))));
  const goTo=async(index)=>{
    const current=Number((await badge.textContent()).split('/')[0])-1;
    for(let i=current;i<index;i++)await page.locator('#workoutCardNext').click();
    for(let i=current;i>index;i--)await page.locator('#workoutCardPrev').click();
    await expect(badge).toHaveText((index+1)+'/3');
    await settle();
  };

  // Tap no campo edita; swipe a partir do mesmo campo troca sem focar e sem perder o digitado.
  const kg=card.locator('.setrow').first().locator('input').nth(0);
  const kgPoint=await center(kg);
  await page.touchscreen.tap(kgPoint.x,kgPoint.y);
  await expect(kg).toBeFocused();
  await page.keyboard.type('25');
  await expect(kg).toHaveValue('25');
  let midDrag=null;
  await touchDrag(page,await center(kg),-160,35,{arc:18,onMove:async()=>{
    midDrag=await page.evaluate(()=>{
      const current=document.querySelector('#workoutExercises .workoutExerciseCard:not(.workoutCardPreview)');
      const preview=document.querySelector('#workoutExercises .workoutCardPreview');
      const cr=current.getBoundingClientRect();
      const pr=preview?.getBoundingClientRect();
      return {currentLeft:cr.left,currentTransform:getComputedStyle(current).transform,
        previewBadge:preview?.querySelector('.workoutPositionBadge')?.textContent||null,
        previewLeft:pr?.left??null,gap:pr?pr.left-cr.right:null,
        previewAriaHidden:preview?.getAttribute('aria-hidden')||null,
        previewInert:preview?preview.inert:null,
        duplicateIds:[...document.querySelectorAll('#workoutExercisePicker')].length};
    });
  }});
  await settle();
  expect.soft(midDrag,'vizinho visível durante o arrasto').not.toBeNull();
  expect.soft(midDrag?.previewBadge,'preview é o próximo exercício').toBe('2/3');
  expect.soft(midDrag?.previewLeft,'preview entra pelo lado certo').toBeGreaterThan(midDrag?.currentLeft);
  expect.soft(Math.abs((midDrag?.gap??99)-12),'gap entre cards é o parâmetro de 12px').toBeLessThanOrEqual(2);
  expect.soft(midDrag?.previewAriaHidden).toBe('true');
  expect.soft(midDrag?.previewInert).toBe(true);
  expect.soft(midDrag?.duplicateIds,'preview sem ID duplicado').toBe(1);
  expect.soft(await badge.textContent(),'arrasto diagonal a partir do campo kg troca de exercício').toBe('2/3');
  expect.soft(await page.evaluate(()=>document.activeElement?.tagName),'swipe no campo não deixa foco/teclado').not.toBe('INPUT');
  await goTo(0);
  await expect(kg,'dado digitado preservado após swipe').toHaveValue('25');

  // Todos os pontos do card iniciam o gesto, em arco diagonal de polegar.
  const starts=[
    ['reps',0,-160,()=>center(card.locator('.setrow').first().locator('input').nth(1))],
    ['título/select',0,-160,()=>center(card.locator('#workoutExercisePicker'))],
    ['botão histórico',0,-160,()=>center(card.locator('.workoutExerciseHistoryButton'))],
    ['recorde',0,-160,()=>center(card.locator('.workoutRecord'))],
    ['referência',1,160,()=>center(card.locator('.reference').first())],
    ['cabeçalho',0,-160,()=>center(card.locator('.sethead'))],
    ['data anterior',0,-160,()=>center(card.locator('.previousSessionDate'))],
    ['badge',1,160,()=>center(badge)],
    ['nota',1,160,()=>center(card.locator('.note'),.12,.5)],
    ['área vazia inferior',1,160,()=>center(card,.18,.985)],
  ];
  for(const [name,from,dx,point] of starts){
    await goTo(from);
    await touchDrag(page,await point(),dx,35,{arc:18});
    await settle();
    expect.soft(await badge.textContent(),'arrasto diagonal a partir de '+name).toBe(dx<0?'2/3':'1/3');
    const sideEffects=await page.evaluate(()=>({
      active:document.activeElement?.id||document.activeElement?.tagName,
      historyOpen:document.getElementById('exerciseHistoryDialog').open,
      previewLeft:!!document.querySelector('.workoutCardPreview')
    }));
    expect.soft(sideEffects.historyOpen,'swipe em '+name+' não abre histórico').toBe(false);
    expect.soft(sideEffects.active,'swipe em '+name+' não foca controle').not.toBe('workoutExercisePicker');
    expect.soft(sideEffects.previewLeft,'preview removido após '+name).toBe(false);
  }

  // Taps preservados: título foca o seletor e histórico abre o diálogo.
  await goTo(0);
  await card.locator('#workoutExercisePicker').tap();
  await expect(card.locator('#workoutExercisePicker')).toBeFocused();
  await page.keyboard.press('Escape');
  await card.locator('.workoutExerciseHistoryButton').tap();
  await expect(page.locator('#exerciseHistoryDialog')).toBeVisible();
  await page.locator('#exerciseHistoryDialog').getByRole('button',{name:'Fechar'}).click();

  // Curto e lento cancela; flick curto troca; pontas resistem sem trocar.
  await touchDrag(page,await center(card.locator('.workoutRecord')),-35,8,{steps:20,stepDelay:15});
  await settle();
  await expect(badge,'arrasto curto lento volta').toHaveText('1/3');
  await touchDrag(page,await center(card.locator('.workoutRecord')),160,20,{arc:10});
  await settle();
  await expect(badge,'primeiro exercício resiste e não troca').toHaveText('1/3');
  await touchDrag(page,await center(card.locator('.workoutRecord')),-42,6,{steps:3});
  await settle();
  await expect(badge,'flick curto troca').toHaveText('2/3');
  await goTo(2);
  await touchDrag(page,await center(card.locator('.workoutRecord')),-160,20,{arc:10});
  await settle();
  await expect(badge,'último exercício resiste e não troca').toHaveText('3/3');

  // Vertical claro rola as séries de 5+ e não troca de exercício.
  const beforeScroll=await page.evaluate(()=>document.querySelector('.workoutSetsScroll').scrollTop);
  await touchDrag(page,await center(card.locator('.setrow').first().locator('input').nth(0)),10,-170,{steps:18});
  await settle();
  const afterScroll=await page.evaluate(()=>document.querySelector('.workoutSetsScroll').scrollTop);
  expect(afterScroll,'rolagem vertical das séries preservada').toBeGreaterThan(beforeScroll);
  await expect(badge,'vertical não troca de exercício').toHaveText('3/3');

  // Movimento reduzido: troca sem animação pendurada.
  await page.emulateMedia({reducedMotion:'reduce'});
  await touchDrag(page,await center(card.locator('.workoutRecord')),160,15,{arc:8});
  await expect(badge,'reduced motion troca sem travar').toHaveText('2/3');
  expect(await page.evaluate(()=>document.getAnimations().length),'sem animação residual').toBe(0);
});

test('todas as listas de histórico têm o mesmo filtro de período com três opções', async ({ page }) => {
  const filters=await page.evaluate(()=>[...document.querySelectorAll('.historyFilters')].map(wrapper=>({
    id:wrapper.id,
    options:[...wrapper.querySelectorAll('.historyPeriodMenu [data-range]')].map(button=>button.textContent.replace('✓','').trim())
  })));
  expect(filters.map(filter=>filter.id).sort()).toEqual(['activityHistoryFilters','exerciseHistoryFilters','routineHistoryFilters','weightHistoryFilters']);
  for(const filter of filters)expect(filter.options).toEqual(['Últimos 30 dias','Desde o primeiro registro','Escolher datas']);

  await page.evaluate(()=>{
    const day=offset=>{const d=new Date();d.setDate(d.getDate()-offset);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
    localStorage.setItem('meuTreinoDataV2',JSON.stringify({
      routines:[{id:1201,name:'Ficha A',archived:false,exercises:[{id:1202,name:'Supino'}]}],
      sessions:[
        {id:1203,routineId:1201,routineName:'Ficha A',startedAt:new Date().toISOString(),exercises:[{exerciseId:1202,name:'Supino',sets:[{weight:20,reps:10}]}]},
        {id:1204,routineId:1201,routineName:'Ficha A',startedAt:new Date(Date.now()-70*86400000).toISOString(),exercises:[{exerciseId:1202,name:'Supino',sets:[{weight:10,reps:10}]}]}
      ],
      activities:[],activityCatalog:[],exercises:[{id:1202,name:'Supino',notes:''}],
      weights:{[day(0)]:80,[day(70)]:90}
    }));
  });
  await page.reload();
  await page.locator('#tab-weight').click();
  await expect(page.locator('#weightList')).toContainText('80,0 kg');
  await expect(page.locator('#weightList')).not.toContainText('90,0 kg');
  await page.locator('#weightHistoryPeriodBtn').click();
  await page.locator('#weightHistoryPeriodMenu').getByRole('option',{name:/Desde o primeiro registro/}).click();
  await expect(page.locator('#weightList')).toContainText('90,0 kg');

  await page.getByRole('button',{name:/Academia/}).click();
  await page.locator('#routines [data-routine-id="1201"]').click();
  await page.locator('#page-routine').getByRole('button',{name:/Iniciar treino/}).click();
  await page.locator('#workoutExercises .workoutExerciseHistoryButton').click();
  const dialog=page.locator('#exerciseHistoryDialog');
  await expect(dialog.locator('.exerciseHistorySession')).toHaveCount(1);
  await dialog.locator('#exerciseHistoryPeriodBtn').click();
  await dialog.locator('#exerciseHistoryPeriodMenu').getByRole('option',{name:/Desde o primeiro registro/}).click();
  await expect(dialog.locator('.exerciseHistorySession')).toHaveCount(2);
});

test.describe('PWA offline com service worker', () => {
  test.use({ serviceWorkers: 'allow' });
  test('abre no dispositivo sem internet com sessão persistida e mantém os dados locais acessíveis', async ({ page }) => {
  const userId = '5b3c5ed1-7e5d-4b7a-8d0b-0b0a01234567';
  await page.evaluate(({ userId }) => {
    const payload = {
      routines: [{ id: 9501, name: 'Treino acessível offline', archived: false, exercises: [{ id: 9502, name: 'Agachamento' }] }],
      sessions: [], activities: [], activityCatalog: [], exercises: [{ id: 9502, name: 'Agachamento', notes: '' }], weights: {}
    };
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = 'e30.' + btoa(JSON.stringify({ sub: userId, exp })).replace(/=/g, '') + '.assinatura-de-teste';
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({
      access_token: token, refresh_token: 'refresh-de-teste', token_type: 'bearer',
      expires_in: 3600, expires_at: exp,
      user: { id: userId, email: 'offline@meutreino.test', aud: 'authenticated', role: 'authenticated' }
    }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userId);
    localStorage.setItem('meuTreinoDataV2:'+userId, JSON.stringify(payload));
  }, { userId });
  await page.reload();
  await expect(page.locator('#page-home')).toBeVisible();
  await page.getByRole('button', { name: /Academia/ }).click();
  await expect(page.locator('#routines')).toContainText('Treino acessível offline');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.locator('#page-home')).toBeVisible();
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.locator('#page-home')).toBeVisible();
  await page.getByRole('button', { name: /Academia/ }).click();
  await expect(page.locator('#routines')).toContainText('Treino acessível offline');
  await expect(page.locator('#page-login')).toBeHidden();
  });
});

test('preserva os dados locais da conta autenticada quando o SDK local está indisponível', async ({ page }) => {
  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  const userId = '9afcb8ed-3b1d-4a5f-9c80-12f0dc6aa001';
  await page.evaluate(({ userId }) => {
    const scoped = {
      routines: [{ id: 601, name: 'Ficha offline da conta', archived: false, exercises: [{ id: 602, name: 'Agachamento' }] }],
      sessions: [], activities: [], exercises: [{ id: 602, name: 'Agachamento', notes: '' }], weights: {}
    };
    const other = {
      routines: [{ id: 701, name: 'Dados de outra conta', archived: false, exercises: [] }],
      sessions: [], activities: [], exercises: [], weights: {}
    };
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: userId } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userId);
    localStorage.setItem('meuTreinoDataV2:' + userId, JSON.stringify(scoped));
    localStorage.setItem('meuTreinoDataV2', JSON.stringify(other));
  }, { userId });

  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();
  await expect(page.locator('#routines')).toContainText('Ficha offline da conta');
  await expect(page.locator('#routines')).not.toContainText('Dados de outra conta');

  const stored = await page.evaluate(({ userId }) => ({
    scoped: JSON.parse(localStorage.getItem('meuTreinoDataV2:' + userId)),
    base: JSON.parse(localStorage.getItem('meuTreinoDataV2'))
  }), { userId });
  expect(stored.scoped.routines[0].id).toBe(601);
  expect(stored.base.routines[0].name).toBe('Dados de outra conta');
});

test('sair da conta retorna à página inicial e preserva os dados da conta', async ({ page }) => {
  const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const payload = {
    routines: [{ id: 7701, name: 'Ficha que deve permanecer', archived: false, exercises: [] }],
    sessions: [],
    activities: [],
    activityCatalog: [],
    exercises: [],
    weights: {}
  };
  await page.route(SUPABASE_VENDOR_ROUTE, route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: `
      (() => {
        const userId = ${JSON.stringify(userId)};
        const payload = ${JSON.stringify(payload)};
        let authListener = null;
        window.supabase = {
          createClient() {
            return {
              auth: {
                onAuthStateChange(callback) { authListener = callback; },
                async getSession() {
                  return { data: { session: { user: { id: userId, email: 'qa@meutreino.test' } } }, error: null };
                },
                async signOut() {
                  localStorage.removeItem('meu-treino-auth-v1');
                  authListener?.('SIGNED_OUT', null);
                  return { error: null };
                }
              },
              from() {
                return {
                  select() {
                    const query = {
                      eq() { return query; },
                      async maybeSingle() {
                        return {
                          data: { user_id: userId, payload, format_version: 1, revision: 1, updated_at: '2026-12-11T00:00:00.000Z' },
                          error: null
                        };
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
  await page.evaluate(({ userId, payload }) => {
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: userId, email: 'qa@meutreino.test' } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userId);
    localStorage.setItem('meuTreinoDataV2:' + userId, JSON.stringify(payload));
  }, { userId, payload });
  await page.reload();
  await expect(page.locator('#page-home')).toBeVisible();
  await page.locator('#settingsBtn').click();
  await page.locator('#cloudAccountPanel').getByRole('button', { name: 'Sair da conta' }).click();
  await confirmAppDialog(page);

  await expect(page.locator('#page-login')).toBeVisible();
  await expect(page.locator('#page-home')).toBeHidden();
  await expect(page.locator('#appNavigation')).toBeHidden();
  await expect(page.locator('#settingsBtn')).toBeHidden();
  await expect(page.locator('#cloudAuthForm')).toBeVisible();
  const saved = await page.evaluate(id => JSON.parse(localStorage.getItem('meuTreinoDataV2:' + id)), userId);
  expect(saved.routines[0].id).toBe(7701);
  expect(saved.routines[0].name).toBe('Ficha que deve permanecer');
});

test('menu permite retomar o mesmo treino sem criar uma sessão duplicada', async ({ page }) => {
  const startedAt = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  await page.evaluate(({ startedAt }) => {
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [{ id: 11, name: 'Ficha em andamento', archived: false, exercises: [{ id: 12, name: 'Supino' }] }],
      sessions: [], activities: [], exercises: [{ id: 12, name: 'Supino', notes: '' }], weights: {}
    }));
    localStorage.setItem('meuTreinoWorkoutDraftV1', JSON.stringify({
      workout: {
        id: 13, routineId: 11, routineName: 'Ficha em andamento', startedAt,
        exercises: [{ exerciseId: 12, name: 'Supino', notes: '', sets: [{ weight: '20,5', reps: '8' }, { weight: '', reps: '' }, { weight: '', reps: '' }] }]
      },
      refMode: 'exercise'
    }));
  }, { startedAt });
  await page.reload();
  await preserveSavedWorkoutDraft(page);

  const shortcut = page.locator('#activeWorkoutShortcut');
  await expect(shortcut).toBeVisible();
  await expect(shortcut).toContainText('Ficha em andamento');
  await shortcut.getByRole('button', { name: 'Continuar treino' }).click();
  await expect(page.locator('#page-workout')).toBeVisible();
  await expect(page.locator('#workoutTitle')).toHaveText('Ficha em andamento');
  await expect(page.locator('#workoutExercises input[placeholder="kg"]').first()).toHaveValue('20,5');

  await page.locator('#tab-home').click();
  await expect(shortcut).toBeVisible();
  await shortcut.getByRole('button', { name: 'Continuar treino' }).click();
  await page.locator('#page-workout').getByRole('button', { name: 'Finalizar treino' }).first().click();
  await expect(page.locator('#appDialog')).toBeVisible();
  await page.getByRole('button', { name: 'Finalizar', exact: true }).click();
  await page.locator('#tab-home').click();
  await expect(shortcut).toBeHidden();
  const saved = await page.evaluate(() => ({
    sessions: JSON.parse(localStorage.getItem('meuTreinoDataV2')).sessions,
    draft: localStorage.getItem('meuTreinoWorkoutDraftV1')
  }));
  expect(saved.sessions).toHaveLength(1);
  expect(saved.sessions[0].id).toBe(13);
  expect(saved.draft).toBeNull();
});

test('gráfico por exercício rola horizontalmente sem deslocar o eixo Y', async ({ page }) => {
  await page.evaluate(() => {
    const routineA = { id: 21, name: 'Ficha A', archived: false, exercises: [{ id: 22, name: 'Supino' }] };
    const routineB = { id: 23, name: 'Ficha B', archived: false, exercises: [{ id: 22, name: 'Supino' }] };
    const sessions = Array.from({ length: 20 }, (_, index) => ({
      id: 24+index,
      routineId: index%2 ? routineB.id : routineA.id,
      routineName: index%2 ? routineB.name : routineA.name,
      startedAt: new Date(Date.now()-(19-index)*86400000).toISOString(),
      exercises: [{
        exerciseId: 22,
        name: 'Supino',
        sets: [
          { weight: 20+index, reps: 10 },
          { weight: 15+index, reps: 8 },
          { weight: 12+index, reps: 6 }
        ]
      }]
    }));
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [routineA, routineB],
      sessions, activities: [], exercises: [{ id: 22, name: 'Supino', notes: '' }], weights: {}
    }));
  });
  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.locator('#routines [data-routine-id="21"]').click();
  await expect(page.locator('#page-routine #exerciseChart')).toHaveCount(0);
  await page.locator('#page-routine').getByRole('button', { name: 'Voltar para exercícios' }).click();
  await page.getByRole('button', { name: /Desempenho Geral/ }).click();
  await expect(page.getByRole('heading', { name: 'Desempenho Geral' })).toBeVisible();
  await expect(page.locator('#exerciseChart svg[role="img"]')).toBeVisible();
  await expect(page.locator('#evolutionExercise option')).toHaveCount(1);

  const axis = page.locator('#exerciseChart .exerciseYAxis');
  const plot = page.locator('#exerciseChart .exercisePlotScroll');
  await expect(axis.locator('text')).toHaveCount(3);
  const dimensions = await plot.evaluate(el => ({ width: el.clientWidth, scrollWidth: el.scrollWidth }));
  expect(dimensions.scrollWidth).toBeGreaterThan(dimensions.width);
  const axisLeftBefore = await axis.evaluate(el => el.getBoundingClientRect().left);
  await plot.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await expect.poll(() => plot.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  const axisLeftAfter = await axis.evaluate(el => el.getBoundingClientRect().left);
  expect(Math.abs(axisLeftAfter-axisLeftBefore)).toBeLessThan(1);
  await expect(axis).toBeVisible();
  await expect(axis.locator('text')).toHaveCount(3);
});

test('ações das fichas ficam recolhidas até tocar em Ações', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [{ id: 31, name: 'Ficha visual', archived: false, exercises: [] }],
    sessions: [], activities: [], exercises: [], weights: {}
  })));
  await page.reload();
  await page.getByRole('button', { name: /Academia/ }).click();

  const card = page.locator('#routines [data-routine-id="31"]');
  const toggle = card.getByRole('button', { name: /Ações da ficha/ });
  await expect(toggle).toBeVisible();
  await expect(page.locator('#actionSheet')).toBeHidden();
  await expect(card.getByRole('button', { name: 'Excluir ficha' })).toHaveCount(0);
  await toggle.click();
  const sheet = page.locator('#actionSheet');
  await expect(sheet.getByRole('button', { name: 'Duplicar ficha' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Arquivar ficha' })).toBeVisible();
  const remove = sheet.getByRole('button', { name: 'Excluir ficha' });
  await expect(remove).toBeVisible();
  await sheet.getByRole('button', { name: 'Voltar' }).click();
  await expect(sheet).toBeHidden();
});

test('inicialização tolera dado local corrompido e preserva cópia do conteúdo inválido', async ({ page }) => {
  const key = 'meuTreinoDataV2:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  await page.evaluate(storageKey => localStorage.setItem(storageKey, '{json-quebrado'), key);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  const preserved = await page.evaluate(storageKey => localStorage.getItem(storageKey + ':corrompido'), key);
  expect(preserved).toBe('{json-quebrado');
});

test('conflito local x nuvem permite carregar a versão remota preservando cópia local', async ({ page }) => {
  const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const local = cloudPayload('Ficha local', 80);
  const remote = cloudPayload('Ficha da nuvem', 79);
  await installCloudMock(page, { userId, remotePayload: remote, revision: 3 });
  await page.evaluate(({ userId, local }) => {
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: userId } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userId);
    localStorage.setItem('meuTreinoDataV2:' + userId, JSON.stringify(local));
    localStorage.removeItem('meuTreinoCloudMetaV1:' + userId);
  }, { userId, local });
  await page.reload();
  await page.locator('#settingsBtn').click();
  await expect(page.locator('#cloudConflictActions')).toBeVisible();
  await page.getByRole('button', { name: 'Carregar versão da nuvem' }).click();
  await confirmAppDialog(page);
  await expect.poll(() => page.evaluate(() => db.routines[0].name)).toBe('Ficha da nuvem');
  const safety = await page.evaluate(id => JSON.parse(localStorage.getItem('meuTreinoCloudSafetyBackupV1:' + id)), userId);
  expect(safety.data.routines[0].name).toBe('Ficha local');
  const state = await page.evaluate(() => window.__cloudMock);
  expect(state.updates).toHaveLength(0);
  expect(state.row.revision).toBe(3);
});

test('conflito local x nuvem permite substituir a versão remota com confirmação', async ({ page }) => {
  const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const local = cloudPayload('Ficha local', 80);
  const remote = cloudPayload('Ficha da nuvem', 79);
  await installCloudMock(page, { userId, remotePayload: remote, revision: 3 });
  await page.evaluate(({ userId, local }) => {
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: userId } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userId);
    localStorage.setItem('meuTreinoDataV2:' + userId, JSON.stringify(local));
    localStorage.removeItem('meuTreinoCloudMetaV1:' + userId);
  }, { userId, local });
  await page.reload();
  await page.locator('#settingsBtn').click();
  await expect(page.locator('#cloudConflictActions')).toBeVisible();
  await page.getByRole('button', { name: 'Substituir dados da nuvem pela versão deste aparelho' }).click();
  await confirmAppDialog(page);
  await expect.poll(() => page.evaluate(() => window.__cloudMock.row.revision)).toBe(4);
  const state = await page.evaluate(() => window.__cloudMock);
  expect(state.row.payload.routines[0].name).toBe('Ficha local');
  await expect.poll(() => page.evaluate(id => localStorage.getItem('meuTreinoCloudPendingV1:' + id), userId)).toBeNull();
});

test('alteração offline fica pendente e sincroniza quando a conexão volta', async ({ page, context }) => {
  const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const payload = cloudPayload('Ficha sincronizada', 80);
  await installCloudMock(page, { userId, remotePayload: payload, revision: 2 });
  await page.evaluate(({ userId, payload }) => {
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: userId } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userId);
    localStorage.setItem('meuTreinoDataV2:' + userId, JSON.stringify(payload));
  }, { userId, payload });
  await page.reload();
  await page.waitForFunction(() => window.MeutreinoCloud?.status?.includes('Sincronização automática ativa'));
  await context.setOffline(true);
  await page.evaluate(() => {
    db.weights['2026-12-17'] = 79.5;
    saveDB();
  });
  await expect.poll(() => page.evaluate(id => localStorage.getItem('meuTreinoCloudPendingV1:' + id), userId)).toBe('1');
  expect(await page.evaluate(() => window.__cloudMock.updates.length)).toBe(0);
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => page.evaluate(() => window.__cloudMock.row.revision)).toBe(3);
  const state = await page.evaluate(() => window.__cloudMock);
  expect(state.row.payload.weights['2026-12-17']).toBe(79.5);
  await expect.poll(() => page.evaluate(id => localStorage.getItem('meuTreinoCloudPendingV1:' + id), userId)).toBeNull();
});

test('troca de conta no mesmo aparelho não mistura dados nem rascunho', async ({ page }) => {
  const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const payloadA = cloudPayload('Ficha da conta A', 80);
  const payloadB = cloudPayload('Ficha da conta B', 70);
  await installCloudMock(page, { userId: userB, remotePayload: payloadB, revision: 1 });
  await page.evaluate(({ userA, userB, payloadA }) => {
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: userB } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userA);
    localStorage.setItem('meuTreinoDataV2:' + userA, JSON.stringify(payloadA));
    localStorage.setItem('meuTreinoWorkoutDraftV1:' + userA, JSON.stringify({ routineName: 'Rascunho A' }));
    localStorage.setItem('meuTreinoWorkoutDraftV1', JSON.stringify({ routineName: 'Rascunho legado A' }));
    localStorage.removeItem('meuTreinoDataV2:' + userB);
    localStorage.removeItem('meuTreinoWorkoutDraftV1:' + userB);
  }, { userA, userB, payloadA });
  await page.reload();
  await expect.poll(() => page.evaluate(() => db.routines[0]?.name)).toBe('Ficha da conta B');
  const stored = await page.evaluate(({ userA, userB }) => ({
    a: JSON.parse(localStorage.getItem('meuTreinoDataV2:' + userA)),
    b: JSON.parse(localStorage.getItem('meuTreinoDataV2:' + userB)),
    draftA: localStorage.getItem('meuTreinoWorkoutDraftV1:' + userA),
    draftB: localStorage.getItem('meuTreinoWorkoutDraftV1:' + userB)
  }), { userA, userB });
  expect(stored.a.routines[0].name).toBe('Ficha da conta A');
  expect(stored.b.routines[0].name).toBe('Ficha da conta B');
  expect(stored.draftA).toContain('Rascunho A');
  expect(stored.draftB).toBeNull();
});

test('configurações mostram a versão do app', async ({ page }) => {
  await page.locator('#settingsBtn').click();
  await expect(page.locator('#appVersion')).toBeVisible();
  await expect(page.locator("#appVersion")).toHaveText(/Versão \d+\.\d+\.\d+/);
});

test('CSP presente e SDK servido localmente sem CDN', async ({ page }) => {
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  const scripts = await page.locator('script[src]').evaluateAll(nodes => nodes.map(node => node.getAttribute('src')));
  expect(scripts.some(src => /assets\/vendor\/supabase-[\d.]+\.js/.test(src))).toBe(true);
  expect(scripts.every(src => !src.startsWith('http'))).toBe(true);
});

test('exclusão gera versão no histórico e restauração recupera os dados', async ({ page }) => {
  await page.evaluate(() => {
    db = normalizeImportedBackup({
      routines: [{ id: 3101, name: 'Ficha histórica', exercises: [{ id: 3102, name: 'Supino' }] }],
      sessions: [{ id: 3103, routineId: 3101, routineName: 'Ficha histórica', startedAt: '2026-12-17T10:00:00.000Z', exercises: [{ exerciseId: 3102, name: 'Supino', sets: [{ weight: 20, reps: 10 }] }] }],
      activities: [], activityCatalog: [], exercises: [{ id: 3102, name: 'Supino', notes: '' }], weights: {}
    });
    saveDB(); renderRoutines();
  });
  await page.evaluate(() => { void deleteSession(3103); });
  await confirmAppDialog(page);
  await expect.poll(() => page.evaluate(() => db.sessions.length)).toBe(0);
  const history = await page.evaluate(() => readHistory().map(item => item.reason));
  expect(history).toContain('Antes de excluir um treino do histórico');
  await page.evaluate(() => { const item = readHistory()[0]; void restoreHistorySnapshot(item.id); });
  await confirmAppDialog(page);
  await expect.poll(() => page.evaluate(() => db.sessions.length)).toBe(1);
});

test('abrir Peso volta a data para hoje', async ({ page }) => {
  await page.locator('#tab-weight').click();
  await page.locator('#weightDate').fill('2026-01-05');
  await page.locator('#tab-home').click();
  await page.locator('#tab-weight').click();
  const today = await page.evaluate(() => localDate());
  await expect(page.locator('#weightDate')).toHaveValue(today);
});

test('gráfico de peso mostra o rótulo do último dia e scrollbar só ao rolar', async ({ page }) => {
  await page.evaluate(() => {
    const today = localDate();
    const yesterday = localDate(new Date(Date.now() - 86400000));
    const twoDaysAgo = localDate(new Date(Date.now() - 172800000));
    db.weights = { [twoDaysAgo]: 71.9, [yesterday]: 71.6, [today]: 71.1 };
    for (let i = 3; i < 90; i++) db.weights[localDate(new Date(Date.now() - i * 86400000))] = 72 + i / 100;
    saveDB(); renderTrainingDays(); drawChart('dashboardWeightChart');
  });
  const chart = page.locator('#dashboardWeightChart');
  const labels = await chart.locator('svg text').allTextContents();
  const todayLabel = await page.evaluate(() => { const d = localDate(); return d.slice(8) + '/' + d.slice(5, 7); });
  expect(labels).toContain(todayLabel);
  const yesterdayLabel = await page.evaluate(() => { const d = localDate(new Date(Date.now() - 86400000)); return d.slice(8) + '/' + d.slice(5, 7); });
  expect(labels[labels.length - 1]).toBe(todayLabel);
  const plot = chart.locator('.weightPlotScroll');
  await expect.poll(() => plot.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  await plot.evaluate(el => { el.scrollLeft -= 20; el.dispatchEvent(new Event('scroll', { bubbles: true })); });
  await plot.evaluate(el => { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); el.scrollLeft -= 20; el.dispatchEvent(new Event('scroll', { bubbles: true })); });
});

test('tocar num ponto do gráfico mostra o valor e tocar fora fecha', async ({ page }) => {
  await page.evaluate(() => {
    const today = localDate();
    const yesterday = localDate(new Date(Date.now() - 86400000));
    db.weights = { [yesterday]: 71.6, [today]: 71.1 };
    saveDB(); renderTrainingDays(); drawChart('dashboardWeightChart');
  });
  const chart = page.locator('#dashboardWeightChart');
  await chart.locator('.chartHit').last().click({ force: true });
  await expect(chart.locator('.chartTooltip')).toBeVisible();
  await expect(chart.locator('.chartTooltip')).toContainText('71,1 kg');
  await page.locator('#page-home h2.pageTitle').click();
  await expect(chart.locator('.chartTooltip')).toHaveCount(0);
});

test('configurações mostram privacidade, termos e exclusão de conta', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => showPage('settings'));
  await expect(page.getByRole('link', { name: 'Privacidade' })).toHaveAttribute('href', './privacidade.html');
  await expect(page.getByRole('link', { name: 'Termos de Uso' })).toHaveAttribute('href', './termos.html');
  await expect(page.getByRole('button', { name: 'Excluir minha conta', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Baixar uma cópia dos meus dados' })).toBeVisible();
});

test('exclusão de conta chama o RPC e limpa a conta', async ({ page }) => {
  const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const payload = cloudPayload('Ficha excluir', 80);
  await installCloudMock(page, { userId, remotePayload: payload, revision: 1 });
  await page.goto('/');
  await page.evaluate(({ userId, payload }) => {
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: userId } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userId);
    localStorage.setItem('meuTreinoDataV2:' + userId, JSON.stringify(payload));
  }, { userId, payload });
  await page.reload();
  await page.locator('#settingsBtn').click();
  await page.getByRole('button', { name: 'Excluir minha conta', exact: true }).click();
  await confirmAppDialog(page);
  await submitAppPrompt(page, 'EXCLUIR');
  await expect(page.locator('#appDialogInput')).toHaveAttribute('type', 'password');
  await submitAppPrompt(page, 'senha-certa');
  await expect(page.locator('#appDialog')).toContainText('Conta excluída');
  const rpcCalls = await page.evaluate(() => window.__cloudMock.rpcCalls || []);
  expect(rpcCalls).toContain('delete_own_account');
  await page.locator('#appDialogConfirm').click();
  await expect(page.getByRole('button', { name: 'Apagar dados deste aparelho' })).toHaveCount(0);
});

test('exclusão de conta com senha errada não chama o RPC', async ({ page }) => {
  const userId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const payload = cloudPayload('Ficha manter', 80);
  await installCloudMock(page, { userId, remotePayload: payload, revision: 1 });
  await page.goto('/');
  await page.evaluate(({ userId, payload }) => {
    localStorage.setItem('meu-treino-auth-v1', JSON.stringify({ user: { id: userId } }));
    localStorage.setItem('meuTreinoCloudLastUserV1', userId);
    localStorage.setItem('meuTreinoDataV2:' + userId, JSON.stringify(payload));
  }, { userId, payload });
  await page.reload();
  await page.locator('#settingsBtn').click();
  await page.getByRole('button', { name: 'Excluir minha conta', exact: true }).click();
  await confirmAppDialog(page);
  await submitAppPrompt(page, 'EXCLUIR');
  await submitAppPrompt(page, 'senha-errada');
  await expect(page.locator('#appDialog')).toContainText('Senha incorreta');
  const rpcCalls = await page.evaluate(() => window.__cloudMock.rpcCalls || []);
  expect(rpcCalls).not.toContain('delete_own_account');
});

test('calendário completo filtra por ano e mês a partir do primeiro registro', async ({ page }) => {
  const year = new Date().getFullYear();
  await page.evaluate((year) => {
    db.sessions = [{ id: 8801, routineId: 1, routineName: 'Ficha A', startedAt: new Date(year, 0, 10, 18, 30).toISOString(), exercises: [] }];
    db.activities = [{ id: 8802, type: 'Corrida', date: year + '-02-11' }];
    db.weights = { [year + '-03-12']: 72 };
    saveDB(); renderTrainingDays();
  }, year);
  await expect(page.getByText('Dias com academia, cardio ou esportes.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Calendário completo' }).click();
  await expect(page.locator('#page-calendar')).toBeVisible();
  await expect(page.locator('#calendarYearSummary')).toHaveText(String(year));
  await expect(page.locator('#calendarMonthSummary')).toHaveText('Todos');
  const titles = page.locator('.calendarMonthTitle');
  await expect(titles.first()).toContainText(String(year));
  const countBefore = await titles.count();
  expect(countBefore).toBeGreaterThanOrEqual(3);
  await page.locator('#calendarMonthBtn').click();
  await page.locator('#calendarMonthFilters .calendarOption', { hasText: 'Janeiro' }).click();
  await expect(titles).toHaveCount(countBefore - 1);
  await page.locator('#calendarMonthFilters .calendarOption', { hasText: 'Janeiro' }).click();
  await expect(titles).toHaveCount(countBefore);
});

test('treino destaca o exercício focado, mostra progresso e menu vazio guia o primeiro passo', async ({ page }) => {
  await expect(page.locator('#homeOnboarding')).toBeVisible();
  await expect(page.locator('#dashboardWeightLegend')).toBeHidden();
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({
    routines: [{ id: 41, name: 'Ficha foco', archived: false, exercises: [{ id: 411, name: 'Supino' }, { id: 412, name: 'Crucifixo' }] }],
    sessions: [], activities: [], activityCatalog: [],
    exercises: [{ id: 411, name: 'Supino', notes: '' }, { id: 412, name: 'Crucifixo', notes: '' }], weights: {}
  })));
  await page.reload();
  await expect(page.locator('#homeOnboarding')).toBeHidden();
  await page.getByRole('button', { name: /Academia/ }).click();
  await page.locator('#routines [data-routine-id="41"]').click();
  await page.locator('#page-routine').getByRole('button', { name: /Iniciar treino/ }).click();
  await page.locator('#workoutViewList').click();
  const cards = page.locator('#workoutExercises .workoutExerciseCard');
  await expect(page.locator('#workoutProgress')).toHaveCount(0);
  const firstInput = cards.nth(0).locator('input[placeholder="kg"]').first();
  await firstInput.click();
  await firstInput.fill('20');
  await expect(page.locator('#workoutProgress')).toHaveCount(0);
  await cards.nth(1).locator('input[placeholder="kg"]').first().click();
});

async function seedVisualPattern(page) {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.evaluate(() => {
    const today = localDate();
    const yesterday = localDate(new Date(Date.now() - 86400000));
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [
        { id: 6101, name: 'Ficha padrão', archived: false, exercises: [{ id: 6102, name: 'Supino' }] },
        { id: 6103, name: 'Ficha arquivada', archived: true, exercises: [] }
      ],
      sessions: [{ id: 6105, routineId: 6101, routineName: 'Ficha padrão', date: new Date().toISOString(), startedAt: new Date().toISOString(), exercises: [{ exerciseId: 6102, name: 'Supino', sets: [{ weight: 40, reps: 8 }] }] }],
      activities: [], activityCatalog: [{ id: 6104, name: 'Corrida' }],
      exercises: [{ id: 6102, name: 'Supino', notes: '' }],
      weights: { [yesterday]: 71, [today]: 71 }
    }));
  });
  await page.reload();
}

test('gráfico do Menu mostra ticks e rótulos do eixo Y com uma casa decimal', async ({ page }) => {
  await seedVisualPattern(page);

  await expect(page.locator('#page-home .sectionLink')).toContainText('Ver tudo');
  await expect(page.locator('#dashboardWeightChart .chartXTick').first()).toBeAttached();
  expect(await page.locator('#dashboardWeightChart .chartXTick.major').count()).toBeGreaterThan(0);
  const yLabels = await page.locator('#dashboardWeightChart .weightYAxis text').allTextContents();
  expect(yLabels.length).toBeGreaterThan(0);
  expect(yLabels.every(label => /^\d+,\d$/.test(label))).toBeTruthy();

});

test('ficha arquivada restaura e histórico abre folha de ações', async ({ page }) => {
  await seedVisualPattern(page);
  await page.locator('#tab-exercises').click();
  await page.locator('#archivedRoutines summary').click();
  await expect(page.locator('#archivedRoutines .archivedRow')).toContainText('Ficha arquivada');
  await page.locator('#archivedRoutines').getByRole('button', { name: /Ações da ficha arquivada/ }).click();
  await page.locator('#actionSheet').getByRole('button', { name: 'Restaurar ficha' }).click();
  await expect(page.locator('#routines')).toContainText('Ficha arquivada');
  await expect(page.locator('#archivedRoutines .archivedRow')).toHaveCount(0);

  await page.locator('#routines [data-routine-id="6101"]').click();
  const historyRow = page.locator('#routineHistory .historyRowButton').first();
  await expect(historyRow).toBeVisible();
  await historyRow.click();
  await expect(page.locator('#actionSheet')).toBeVisible();
  await expect(page.locator('#actionSheet .sessionSheetMeta')).toContainText('·');
  await page.locator('#actionSheet').getByRole('button', { name: 'Voltar' }).click();
});

test('treino: editar discreto no título, ações em metades iguais e histórico tocável', async ({ page }) => {
  await seedVisualPattern(page);
  await page.locator('#tab-exercises').click();
  await page.locator('#routines [data-routine-id="6101"]').click();
  await page.locator('#page-routine').getByRole('button', { name: /Iniciar treino/ }).click();
  const layout = await page.evaluate(() => {
    const title = document.querySelector('#page-workout .pageTitleRow').getBoundingClientRect();
    const edit = document.querySelector('.workoutEditBtn').getBoundingClientRect();
    const panel = document.querySelector('#referenceModeToggle').getBoundingClientRect();
    const history = document.querySelector('.workoutExerciseHistoryButton').getBoundingClientRect();
    const cancel = document.querySelector('.workoutCancelEnd').getBoundingClientRect();
    const finishEnd = [...document.querySelectorAll('#page-workout button')].filter(b => b.textContent.trim() === 'Finalizar treino').at(-1).getBoundingClientRect();
    return { editInsideTitle: edit.top >= title.top && edit.bottom <= title.bottom && edit.left >= title.left && edit.right <= title.right,
      finishHalfWidth: Math.abs(finishEnd.width - cancel.width) <= 1 && Math.abs(finishEnd.top - cancel.top) <= 1 && cancel.left < finishEnd.left,
      historyTarget: history.width >= 36 && history.height >= 36,
      cancelLeftOfFinish: cancel.right < finishEnd.left };
  });
  expect(layout).toEqual({ editInsideTitle: true, finishHalfWidth: true, historyTarget: true, cancelLeftOfFinish: true });
  await expect(page.locator('.workoutExerciseHistoryButton').first()).toHaveAttribute('aria-label', /Ver histórico de/);
});

test('catálogos separam cadastrar de buscar, rolam no card e usam folha de ações', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.evaluate(() => {
    const exercises = Array.from({ length: 24 }, (_, index) => ({ id: 6200 + index, name: 'Exercício ' + String(index + 1).padStart(2, '0'), notes: '' }));
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [{ id: 6250, name: 'Ficha catálogo', archived: false, exercises: [{ id: 6200, name: 'Exercício 01' }] }],
      sessions: [], activities: [], activityCatalog: [{ id: 6260, name: 'Corrida' }],
      exercises, weights: {}
    }));
  });
  await page.reload();
  await page.locator('#tab-exercises').click();
  await page.getByRole('button', { name: /Catálogo de exercícios/ }).click();
  const catalogLayout = await page.evaluate(() => {
    const create = [...document.querySelectorAll('#page-catalog button')].find(b => b.textContent.includes('Cadastrar exercício')).getBoundingClientRect();
    const search = document.querySelector('#catalogSearch').getBoundingClientRect();
    const list = document.querySelector('#catalogList');
    return { createAboveSearch: create.bottom <= search.top, overflow: getComputedStyle(list).overflowY, scrollHeight: list.scrollHeight, clientHeight: list.clientHeight };
  });
  expect(catalogLayout.createAboveSearch).toBeTruthy();
  expect(catalogLayout.overflow).toBe('auto');
  expect(catalogLayout.scrollHeight).toBeGreaterThan(catalogLayout.clientHeight);
  const searchTopBefore = await page.locator('#catalogSearch').evaluate(el => el.getBoundingClientRect().top);
  await page.locator('#catalogList').evaluate(el => { el.scrollTop = el.scrollHeight; });
  const searchTopAfter = await page.locator('#catalogSearch').evaluate(el => el.getBoundingClientRect().top);
  expect(Math.abs(searchTopAfter - searchTopBefore)).toBeLessThanOrEqual(1);
  await page.locator('#catalogList').evaluate(el => { el.scrollTop = 0; });
  await page.locator('#catalogList .catalogRow').first().getByRole('button', { name: /Ações do exercício/ }).click();
  await expect(page.locator('#actionSheet').getByRole('button', { name: 'Editar exercício' })).toBeVisible();
  await expect(page.locator('#actionSheet').getByRole('button', { name: 'Excluir exercício' })).toBeVisible();
  await page.locator('#actionSheet').getByRole('button', { name: 'Voltar' }).click();

  await page.locator('#tab-exercises').click();
  await page.locator('#routines [data-routine-id="6250"]').click();
  await page.locator('#routineExercises').getByRole('button', { name: /Remover Exercício 01/ }).click();
  await expect(page.locator('#appDialog')).toContainText('Remover exercício da ficha?');
  await confirmAppDialog(page);
  await expect(page.locator('#routineExercises')).not.toContainText('Exercício 01');
  await page.locator('.toastAction').click();
  await expect(page.locator('#routineExercises')).toContainText('Exercício 01');

  // Mesmo padrão no catálogo de atividades: cadastrar separado de buscar,
  // lista rolando dentro do card e folha de ações na linha.
  await page.evaluate(() => {
    db.activityCatalog = Array.from({ length: 24 }, (_, i) => ({ id: 6300 + i, name: 'Atividade ' + String(i + 1).padStart(2, '0') }));
    saveDB(); renderActivityCatalog();
  });
  await page.locator('#tab-activities').click();
  await page.getByRole('button', { name: /Catálogo de atividades/ }).click();
  const activityLayout = await page.evaluate(() => {
    const pageEl = document.querySelector('#page-activity-catalog');
    const create = [...pageEl.querySelectorAll('button')].find(b => b.textContent.includes('Cadastrar atividade')).getBoundingClientRect();
    const search = pageEl.querySelector('input[type="search"], input[placeholder*="Buscar"]').getBoundingClientRect();
    const list = pageEl.querySelector('.catalogList, [id$="CatalogList"], ul, .panel > div');
    const scrollable = [...pageEl.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 4 && getComputedStyle(e).overflowY === 'auto');
    return { createAboveSearch: create.bottom <= search.top, hasScrollableList: Boolean(scrollable) };
  });
  expect(activityLayout).toEqual({ createAboveSearch: true, hasScrollableList: true });
  await page.locator('#page-activity-catalog').getByRole('button', { name: /Ações da atividade/ }).first().click();
  await expect(page.locator('#actionSheet').getByRole('button', { name: 'Editar atividade' })).toBeVisible();
  await page.locator('#actionSheet').getByRole('button', { name: 'Voltar' }).click();
});

test('tabelas abrem detalhes na linha, mantêm cabeçalho fixo e folha arrasta para fechar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.evaluate(() => {
    const dateAt = offset => localDate(new Date(Date.now() - offset * 86400000));
    const activities = Array.from({ length: 18 }, (_, index) => ({
      id: 6300 + index, type: 'Corrida ' + index, date: dateAt(index), duration: 30,
      distance: index === 0 ? 5 : null, calories: index === 0 ? 300 : null, notes: index === 0 ? 'Leve' : ''
    }));
    const weights = {};
    for (let index = 0; index < 18; index++) weights[dateAt(index)] = index === 0 ? 71 : 71 + index / 10;
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [{ id: 6350, name: 'Ficha folha', archived: false, exercises: [] }],
      sessions: [], activities, activityCatalog: [{ id: 6360, name: 'Corrida' }],
      exercises: [], weights
    }));
  });
  await page.reload();
  await page.locator('#tab-activities').click();
  const firstActivity = page.locator('#activityHistory .tableRowButton').first();
  await expect(firstActivity).not.toContainText('5 km');
  await expect(firstActivity).not.toContainText('300 kcal');
  await firstActivity.click();
  await expect(page.locator('#actionSheet')).toContainText('5 km · 300 kcal · Leve');
  const handle = await page.locator('#actionSheet .sheetHandle').boundingBox();
  expect(handle.height).toBeGreaterThanOrEqual(24);
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + 40, { steps: 8 });
  await waitForLayout(page);
  const midTransform = await page.locator('#actionSheet').evaluate(el => el.style.transform);
  await page.mouse.up();
  await waitForLayout(page);
  await expect(page.locator('#actionSheet')).toBeVisible();
  const sheetTitle = await page.locator('#actionSheetTitle').boundingBox();
  await page.mouse.move(sheetTitle.x + 30, sheetTitle.y + sheetTitle.height / 2);
  await page.mouse.down();
  await page.mouse.move(sheetTitle.x + 30, sheetTitle.y + sheetTitle.height / 2 + 130, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator('#actionSheet')).toBeHidden();

  const activitySticky = await page.evaluate(() => {
    const box = document.querySelector('#activityHistory');
    box.scrollTop = box.scrollHeight;
    const head = box.querySelector('.tableHead').getBoundingClientRect();
    const rect = box.getBoundingClientRect();
    return { diff: Math.abs(head.top - rect.top), position: getComputedStyle(box.querySelector('.tableHead')).position };
  });
  expect(activitySticky.diff).toBeLessThanOrEqual(2);

  await page.locator('#activityHistoryPeriodBtn').click();
  await page.locator('#activityHistoryPeriodMenu').getByRole('option', { name: /Escolher datas/ }).click();
  await expect(page.locator('#activityHistoryFilters .historyDateFields')).toBeVisible();
  const periodOrder = await page.evaluate(() => {
    const button = document.querySelector('#activityHistoryPeriodBtn').getBoundingClientRect();
    const fields = document.querySelector('#activityHistoryFilters .historyDateFields').getBoundingClientRect();
    return fields.top > button.bottom;
  });
  expect(periodOrder).toBeTruthy();

  await page.locator('#tab-weight').click();
  await expect(page.locator('#weightList .tableRowButton').first()).toContainText('71,0 kg');
  const weightSticky = await page.evaluate(() => {
    const box = document.querySelector('#weightList');
    box.scrollTop = box.scrollHeight;
    const head = box.querySelector('.tableHead').getBoundingClientRect();
    const rect = box.getBoundingClientRect();
    return { diff: Math.abs(head.top - rect.top), position: getComputedStyle(box.querySelector('.tableHead')).position };
  });
  expect(weightSticky.diff).toBeLessThanOrEqual(2);
});

test('ações rápidas salvam por pop-up e editar treino só seleciona exercício cadastrado', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.evaluate(() => {
    const yesterday = new Date(Date.now() - 86400000).toISOString();
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [{ id: 6401, name: 'Ficha edição', archived: false, exercises: [{ id: 6402, name: 'Supino' }] }],
      sessions: [{ id: 6403, routineId: 6401, routineName: 'Ficha edição', startedAt: yesterday, exercises: [{ exerciseId: 6402, name: 'Supino', sets: [{ weight: 20, reps: 10 }] }] }],
      activities: [], activityCatalog: [{ id: 6404, name: 'Corrida' }],
      exercises: [{ id: 6402, name: 'Supino', notes: '' }, { id: 6405, name: 'Remada', notes: '' }],
      weights: {}
    }));
  });
  await page.reload();
  await page.locator('#quickActivityBtn').click();
  await expect(page.locator('#quickActivityDialog')).toBeVisible();
  await page.locator('#quickActivityDuration').fill('25');
  await page.locator('#quickActivityDialog').getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.locator('#quickActivityDialog')).toBeHidden();

  await page.locator('#quickWeightBtn').click();
  await expect(page.locator('#quickWeightDialog .pickerClose')).toHaveCount(0);
  await page.locator('#quickWeightValue').fill('71');
  await page.locator('#quickWeightDialog').getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.locator('#quickWeightDialog')).toBeHidden();
  let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.activities).toHaveLength(1);
  expect(stored.activities[0]).toMatchObject({ type: 'Corrida', duration: 25 });
  expect(Object.values(stored.weights)).toContain(71);

  await page.locator('#tab-exercises').click();
  await page.locator('#routines [data-routine-id="6401"]').click();
  await page.locator('#routineHistory').getByRole('button', { name: /Detalhes do treino de/ }).first().click();
  await page.locator('#actionSheet').getByRole('button', { name: 'Editar' }).click();
  await expect(page.locator('#editSessionExercises input[aria-label="Nome do exercício"]')).toHaveCount(0);
  await page.locator('#editSessionExercises .pickerField').first().click();
  await page.locator('.sheetItem', { hasText: 'Remada' }).click();
  await expect(page.locator('#editSessionExercises')).toContainText('Remada');
  await page.getByRole('button', { name: '+ Adicionar exercício' }).click();
  await page.locator('.sheetItem', { hasText: 'Supino' }).click();
  await expect(page.locator('#editSessionExercises .pickerField')).toHaveCount(2);
  await page.getByRole('button', { name: 'Salvar alterações' }).first().click();
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.sessions[0].exercises.map(exercise => exercise.name)).toEqual(['Remada', 'Supino']);
  expect(stored.sessions[0].exercises.map(exercise => exercise.exerciseId)).toEqual([6405, 6402]);
});



test('terceira ficha inteira na Academia', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'padrão mobile');
  await page.evaluate(() => {
    db.routines = [1,2,3,4].map(i => ({id:900+i,name:'Ficha '+i,exercises:[{id:1,name:'Supino',setCount:3}]}));
    renderRoutines(); showPage('exercises'); window.scrollTo(0,0);
  });
  await waitForLayout(page);
  const third = await page.evaluate(() => {
    const card = document.querySelectorAll('.routineCard')[2].getBoundingClientRect();
    const tabs = document.querySelector('.tabs').getBoundingClientRect();
    return { cardBottom: card.bottom, tabsTop: tabs.top };
  });
  expect(third.cardBottom).toBeLessThanOrEqual(third.tabsTop + 1);
});

test('atividades fechado sem buraco e histórico visível', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'padrão mobile');
  await page.evaluate(() => { showPage('activities'); document.getElementById('activityOptional').open = true; });
  await waitForLayout(page);
  await page.evaluate(() => { document.getElementById('activityOptional').open = false; window.scrollTo(0,0); });
  await waitForLayout(page);
  const m = await page.evaluate(() => {
    const form = document.getElementById('activityFormPanel').getBoundingClientRect();
    const save = document.getElementById('saveActivityBtn').getBoundingClientRect();
    const hist = document.getElementById('activityHistory').closest('.panel').getBoundingClientRect();
    const tabsTop = document.querySelector('.tabs').getBoundingClientRect().top;
    return { innerGap: Math.round(form.bottom - save.bottom), histTop: Math.round(hist.top), tabsTop: Math.round(tabsTop) };
  });
  expect(m.innerGap).toBe(15); // respiro interno do card, sem buraco além dele
  expect(m.histTop).toBeLessThan(m.tabsTop);
});

test('título de página e de card sempre na mesma posição, voltar dentro do card', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'padrão mobile');
  await page.evaluate(() => {
    db.routines = [1,2,3].map(i => ({id:920+i,name:'Ficha '+i,exercises:[{id:1,name:'Supino',setCount:3}]}));
    db.weights = {'2026-12-29':70.7};
    renderRoutines(); renderWeight();
  });
  // Enumera as páginas das fontes do app; página nova entra junto.
  const pages = await page.evaluate(() => [...document.querySelectorAll('section[id^="page-"]')].map(e => e.id.replace('page-','')));
  expect(pages.length).toBeGreaterThan(0);
  const failures = [];
  const titleOffsets = [];
  for (const pg of pages) {
    await page.evaluate(p => { showPage(p); window.scrollTo(0,0); }, pg);
    await waitForLayout(page);
    const found = await page.evaluate(() => {
      const sec = document.querySelector('section:not(.hidden)');
      if (!sec) return { offsets: [], backs: [] };
      const offsets = [...sec.querySelectorAll(':scope > .panel')]
        .filter(p => p.getBoundingClientRect().height > 0)
        .map(p => {
          const title = p.querySelector(':scope > b, :scope > h3, :scope > .panelTitle, :scope > div > b');
          return title ? Math.round(title.getBoundingClientRect().top - p.getBoundingClientRect().top) : null;
        }).filter(v => v !== null);
      const backs = [...sec.querySelectorAll('.pageTitleRow')].map(row => {
        const r = row.getBoundingClientRect();
        const back = row.querySelector('.backBtn');
        const title = row.querySelector('.pageTitle');
        const inside = el => { if (!el) return true; const b = el.getBoundingClientRect();
          return b.left >= r.left - 1 && b.right <= r.right + 1 && b.top >= r.top - 1 && b.bottom <= r.bottom + 1; };
        return { backInside: inside(back), titleInside: inside(title),
          centerDiff: back && title ? Math.abs((back.getBoundingClientRect().top + back.getBoundingClientRect().height/2) - (title.getBoundingClientRect().top + title.getBoundingClientRect().height/2)) : 0 };
      });
      return { offsets, backs };
    });
    titleOffsets.push(...found.offsets);
    for (const b of found.backs) {
      if (!b.backInside || !b.titleInside || b.centerDiff > 2) failures.push({ page: pg, ...b });
    }
  }
  expect(titleOffsets.length).toBeGreaterThan(0);
  expect([...new Set(titleOffsets)], JSON.stringify(titleOffsets)).toEqual([15]);
  expect(failures, JSON.stringify(failures)).toEqual([]);
});

test('nenhum bloco visível sobrepõe outro em nenhuma superfície enumerada', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'padrão mobile');
  await page.setViewportSize({ width: 412, height: 893 });
  await page.evaluate(() => {
    const exercises = Array.from({length:8},(_,i)=>({id:i+1,name:'Exercício '+(i+1),notes:'30°',setCount:3}));
    db = {routines:[{id:1,name:'Ficha A - Superiores',archived:false,exercises}],
      sessions:[{id:9,routineId:1,routineName:'Ficha A - Superiores',startedAt:new Date(Date.now()-86400000).toISOString(),exercises:exercises.map(e=>({exerciseId:e.id,name:e.name,sets:[{weight:18,reps:10},{weight:20,reps:10},{weight:22,reps:10}]}))}],
      activities:[{id:5,type:'Corrida',date:'2026-12-30',duration:20,distance:0,calories:0,notes:''}],
      activityCatalog:[{id:5,name:'Corrida',category:'Cardio e esporte'}],exercises,weights:{'2026-12-30':70.5}};
    currentRoutine = db.routines[0];
    workout = {routineId:1,routineName:'Ficha A - Superiores',startedAt:new Date().toISOString(),exercises:exercises.map(e=>({exerciseId:e.id,name:e.name,notes:'30°',sets:[{weight:'',reps:''},{weight:'',reps:''},{weight:'',reps:''}]}))};
    editingSession = JSON.parse(JSON.stringify(db.sessions[0]));
    renderRoutines(); renderWorkout(); renderEditedSession(); renderWeight(); renderTrainingDays(); renderFullCalendar();
  });
  const surfaces = await page.evaluate(() => [...document.querySelectorAll('section[id^="page-"]')].map(e=>e.id));
  expect(surfaces.length).toBeGreaterThan(0);
  const failures = [];
  for (const surface of surfaces) {
    for (const mode of surface === 'page-workout' ? ['list','card'] : [null]) {
      const found = await page.evaluate(({surface,mode}) => {
        document.querySelectorAll('section[id^="page-"]').forEach(e=>e.classList.toggle('hidden',e.id!==surface));
        if (mode) { workoutView = mode; renderWorkout(); }
        window.scrollTo(0,0);
        const name = e => (e.id?'#'+e.id:'')+(typeof e.className==='string'&&e.className?'.'+e.className.split(' ').join('.'):'')+'<'+e.tagName.toLowerCase()+'>';
        const visible = e => { const r=e.getBoundingClientRect(),s=getComputedStyle(e); return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&s.position!=='absolute'&&s.position!=='fixed'&&!e.closest('svg'); };
        const out=[];
        const root=document.getElementById(surface);
        for (const parent of [root,...root.querySelectorAll('*')]) {
          if (parent.closest('svg')) continue;
          const kids=[...parent.children].filter(visible);
          for (let i=0;i<kids.length;i++) for (let j=i+1;j<kids.length;j++) {
            const a=kids[i].getBoundingClientRect(),b=kids[j].getBoundingClientRect();
            const overlapX=Math.min(a.right,b.right)-Math.max(a.left,b.left);
            const overlapY=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
            if (overlapX>Math.min(a.width,b.width)*0.5&&overlapY>1) out.push({surface,mode,parent:name(parent),a:name(kids[i]),b:name(kids[j]),overlapY:Math.round(overlapY*10)/10});
          }
        }
        return out;
      }, {surface,mode});
      failures.push(...found);
    }
  }
  console.log('SOBREPOSIÇÕES ('+failures.length+'): '+JSON.stringify(failures));
  expect(failures, JSON.stringify(failures)).toEqual([]);
});

test('espaçamento geral do app inteiro segue o parâmetro único', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'padrão mobile');
  await page.setViewportSize({ width: 412, height: 915 });
  // Dado fictício rico para toda superfície renderizar conteúdo real.
  await page.evaluate(() => {
    const exercises = [1,2,3].map(i => ({id:i,name:'Exercício '+i,notes:'Nota '+i,setCount:3}));
    db = {
      routines:[{id:1,name:'Ficha A',archived:false,exercises},{id:2,name:'Ficha B',archived:false,exercises}],
      sessions:[{id:9,routineId:1,routineName:'Ficha A',startedAt:new Date().toISOString(),exercises:exercises.map(e=>({exerciseId:e.id,name:e.name,sets:[{weight:18,reps:10},{weight:20,reps:10}]}))}],
      activities:[{id:5,type:'Corrida',date:'2026-12-30',duration:20,distance:0,calories:0,notes:''}],
      activityCatalog:[{id:5,name:'Corrida',category:'Cardio e esporte'}],
      exercises, weights:{'2026-12-29':70.7,'2026-12-30':70.5}
    };
    currentRoutine = db.routines[0];
    workout = {routineId:1,routineName:'Ficha A',startedAt:new Date().toISOString(),exercises:exercises.map(e=>({exerciseId:e.id,name:e.name,notes:'',sets:[{weight:'',reps:''},{weight:'',reps:''}]}))};
    editingSession = JSON.parse(JSON.stringify(db.sessions[0]));
    renderRoutines(); renderWorkout(); renderEditedSession(); renderWeight(); renderTrainingDays(); renderFullCalendar();
  });
  // Enumeração automática das fontes do app: páginas, diálogos e folhas
  // existentes no DOM. Nenhuma tela, diálogo ou elemento nomeado no teste;
  // superfície nova entra nas fontes do app e entra aqui junto.
  const surfaces = await page.evaluate(() => ({
    pages:[...document.querySelectorAll('section[id^="page-"]')].map(e=>e.id),
    dialogs:[...document.querySelectorAll('dialog[id]')].map(e=>e.id),
    sheets:[...document.querySelectorAll('.sheetOverlay[id]')].map(e=>e.id)
  }));
  const allSurfaces = [...surfaces.pages, ...surfaces.dialogs, ...surfaces.sheets];
  console.log('SUPERFÍCIES ENUMERADAS ('+allSurfaces.length+'): '+allSurfaces.join(', '));
  expect(allSurfaces.length).toBeGreaterThan(0);

  const measure = rootId => page.evaluate(id => {
    const root = document.getElementById(id);
    const failures = [];
    const visible = e => {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      return r.height > 0 && r.width > 0 && s.display !== 'none' && s.visibility !== 'hidden'
        && s.position !== 'absolute' && s.position !== 'fixed';
    };
    const name = e => (e.id ? '#'+e.id : '') + (typeof e.className === 'string' && e.className ? '.'+e.className.split(' ').join('.') : '') + '<'+e.tagName.toLowerCase()+'>';
    for (const parent of [root, ...root.querySelectorAll('*')]) {
      if (parent.closest('svg')) continue;
      const pcs = getComputedStyle(parent);
      if (pcs.display === 'flex' && pcs.flexDirection.startsWith('row')) continue;
      const kids = [...parent.children].filter(visible);
      const parentRect = parent.getBoundingClientRect();
      const contentWidth = parentRect.width - parseFloat(pcs.paddingLeft) - parseFloat(pcs.paddingRight);
      for (let i = 1; i < kids.length; i++) {
        const prev = kids[i-1], next = kids[i];
        const a = prev.getBoundingClientRect(), b = next.getBoundingClientRect();
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        if (overlapX < Math.min(a.width, b.width) * 0.5) continue;
        const gap = b.top - a.bottom;
        if (gap < -1 || gap > 80) continue;
        // Exceções só por tipo de respiro interno, nunca por tela ou elemento.
        if (prev.tagName === 'svg' || next.tagName === 'svg') continue;
        const internal = max => {
          if (gap < -0.6 || gap > max + 0.6) failures.push({surface:id,parent:name(parent),prev:name(prev),next:name(next),gap:Math.round(gap*10)/10,expected:'0-'+max});
        };
        // Rótulo para campo.
        if (prev.tagName === 'LABEL' && ['INPUT','SELECT','TEXTAREA','BUTTON'].includes(next.tagName)) {
          if (Math.abs(gap - 5) > 0.6) failures.push({surface:id,parent:name(parent),prev:name(prev),next:name(next),gap:Math.round(gap*10)/10,expected:5});
          continue;
        }
        // Pilha de texto: título, apoio e metadados sem controle dentro.
        const textOnly = e => !['BUTTON','INPUT','SELECT','TEXTAREA','A'].includes(e.tagName) && !e.querySelector('button,input,select,textarea,a,svg,canvas') && e.getBoundingClientRect().height <= 72;
        if (textOnly(prev) && textOnly(next)) { internal(12); continue; }
        // Cabeçalho de marca (logo + nome) para o formulário.
        if (prev.querySelector('img') && prev.querySelector('h1,h2')) { internal(32); continue; }
        // Linha de lista/tabela repetida sem cara de card, linha de tabela
        // com várias colunas e grade de células são respiro interno do
        // componente; card com borda e raio é bloco e segue os 12px.
        const cardLike = e => { const s = getComputedStyle(e); return parseFloat(s.borderTopLeftRadius) >= 8 && parseFloat(s.borderTopWidth) > 0; };
        const repeatedRow = prev.tagName === next.tagName && !cardLike(prev) && ((typeof prev.className === 'string' && prev.className.split(' ').some(c => c && next.classList?.contains(c))) || parent.closest('[role="listbox"],[role="menu"]'));
        const tableRow = e => getComputedStyle(e).display === 'grid' && e.children.length >= 3;
        const cellGrid = e => getComputedStyle(e).display === 'grid' && e.children.length > 7;
        if (repeatedRow || tableRow(prev) || tableRow(next) || cellGrid(prev) || cellGrid(next)) { internal(12); continue; }
        // Dentro de botão é respiro interno do componente.
        if (parent.tagName === 'BUTTON') { internal(12); continue; }
        // Gráfico e sua legenda/controles são um componente só.
        if (parent.querySelector(':scope svg, :scope canvas')) { internal(12); continue; }
        // Linha de link discreto logo abaixo de campo.
        if (next.querySelectorAll('button,a').length === 1 && next.getBoundingClientRect().height <= 48 && prev.querySelector('input,select,textarea')) { internal(12); continue; }
        const block = a.width >= contentWidth * 0.85 && b.width >= contentWidth * 0.85;
        if (block) {
          if (Math.abs(gap - 12) > 0.6) failures.push({surface:id,parent:name(parent),prev:name(prev),next:name(next),gap:Math.round(gap*10)/10,expected:12});
        } else {
          const scale = [0,2,3,4,5,6,7,8,9,10,12];
          if (!scale.some(v => Math.abs(gap - v) <= 0.6)) failures.push({surface:id,parent:name(parent),prev:name(prev),next:name(next),gap:Math.round(gap*10)/10,expected:'escala interna'});
        }
      }
    }
    return failures;
  }, rootId);

  const failures = [];
  for (const id of surfaces.pages) {
    await page.evaluate(pageId => {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      showPage(pageId.replace('page-',''));
      window.scrollTo(0,0);
      // Menus fechados também medem: abre todo controle expansível da página.
      document.getElementById(pageId).querySelectorAll('[aria-expanded="false"]').forEach(e => e.click());
    }, id);
    await waitForLayout(page);
    failures.push(...await measure(id));
  }
  for (const id of surfaces.dialogs) {
    await page.evaluate(dialogId => {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      const el = document.getElementById(dialogId);
      try { el.showModal(); } catch {}
    }, id);
    await waitForLayout(page);
    failures.push(...await measure(id));
  }
  for (const id of surfaces.sheets) {
    await page.evaluate(sheetId => {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      document.querySelectorAll('.sheetOverlay').forEach(e => e.classList.add('hidden'));
      const el = document.getElementById(sheetId);
      el.classList.remove('hidden');
    }, id);
    await waitForLayout(page);
    failures.push(...await measure(id));
  }
  expect(failures, 'espaçamentos fora do parâmetro:\n'+failures.map(f=>JSON.stringify(f)).join('\n')).toEqual([]);
});

test('bloquear e voltar não reabre teclado nem muda a posição do treino', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'padrão mobile');
  await page.setViewportSize({ width: 412, height: 740 });
  await page.evaluate(() => {
    db.routines = [{id:950,name:'Ficha foco',exercises:[1,2,3].map(i=>({id:i,name:'Exercício '+i,setCount:3}))}];
    db.exercises = [1,2,3].map(i=>({id:i,name:'Exercício '+i,notes:''}));
    currentRoutine = db.routines[0];
    workout = {routineId:950,routineName:'Ficha foco',startedAt:new Date().toISOString(),
      exercises:[1,2,3].map(i=>({exerciseId:i,name:'Exercício '+i,notes:'',sets:[{weight:'',reps:''},{weight:'',reps:''},{weight:'',reps:''}]}))};
    workoutView='list'; renderWorkout(); showPage('workout');
  });
  await waitForLayout(page);
  const input = page.locator('#workoutExercises input[placeholder="kg"]').nth(3);
  await input.focus();
  await page.evaluate(() => window.scrollTo(0, 200));
  await waitForLayout(page);
  const before = await page.evaluate(() => ({ y: scrollY, top: document.querySelectorAll('.workoutExerciseCard')[1].getBoundingClientRect().top }));
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    window.visualViewport?.dispatchEvent(new Event('resize'));
  });
  await waitForLayout(page);
  const after = await page.evaluate(() => ({ y: scrollY, top: document.querySelectorAll('.workoutExerciseCard')[1].getBoundingClientRect().top,
    focused: document.activeElement?.placeholder || document.activeElement?.tagName }));
  expect(after.focused).not.toBe('kg');
  expect(after.y).toBe(before.y);
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(0.5);
});

test('acessibilidade genérica: nome acessível, alvo de toque e foco visível em todas as páginas', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'padrão mobile');
  const pages = await page.evaluate(() => [...document.querySelectorAll('section[id^="page-"]')].map(e => e.id.replace('page-','')));
  expect(pages.length).toBeGreaterThan(0);
  for (const pg of pages) {
    await page.evaluate(p => { showPage(p); window.scrollTo(0, 0); }, pg);
    await waitForLayout(page);
    const problems = await page.evaluate(() => {
      const visible = el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
      };
      const issues = [];
      for (const el of document.querySelectorAll('section:not(.hidden) button, .tabs button, header button')) {
        if (!visible(el)) continue;
        const name = (el.getAttribute('aria-label') || el.textContent || '').trim();
        const r = el.getBoundingClientRect();
        if (!name) issues.push('botão sem nome acessível');
        // .sectionLink é exceção documentada de espaçamento WCAG 2.5.8
        // (opções visuais rejeitadas por Guilherme); piso dela é 24px.
        const inCellGrid = el.parentElement && getComputedStyle(el.parentElement).display === 'grid' && el.parentElement.children.length > 7;
        const floor = el.classList.contains('sectionLink') ? 20 : inCellGrid ? 24 : 40;
        if (r.height < floor || r.width < 24) issues.push('alvo abaixo do padrão: ' + name.slice(0, 24) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      }
      return issues;
    });
    expect(problems, pg).toEqual([]);
  }
  await page.evaluate(() => showPage('home'));
  await page.keyboard.press('Tab');
  const focusOutline = await page.evaluate(() => {
    const el = document.activeElement;
    const style = getComputedStyle(el);
    return { outline: style.outlineStyle, shadow: style.boxShadow };
  });
  expect(focusOutline.outline !== 'none' || focusOutline.shadow !== 'none').toBeTruthy();
});

test('modo escuro persiste ao recarregar e mantém o espaçamento padrão', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'padrão mobile');
  await page.evaluate(() => localStorage.setItem('meuTreinoTheme', 'dark'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  await page.evaluate(() => { showPage('weight'); window.scrollTo(0, 0); });
  await waitForLayout(page);
  const gap = await page.evaluate(() => {
    const sec = document.querySelector('section:not(.hidden)');
    const kids = [...sec.children].filter(e => e.getBoundingClientRect().height > 0);
    return Math.round(kids[1].getBoundingClientRect().top - kids[0].getBoundingClientRect().bottom);
  });
  expect(gap).toBe(12);
});

test('edge cases: limites recusam absurdos sem salvar', async ({ page }) => {
  await seedData(page, {
    routines: [{ id: 1, name: 'A', archived: false, exercises: [{ id: 2, name: 'Supino', setCount: 3 }] }],
    sessions: [], activities: [], activityCatalog: [{ id: 3, name: 'Corrida' }],
    exercises: [{ id: 2, name: 'Supino', notes: '' }], weights: {}
  });
  await page.locator('#tab-weight').click();
  await page.locator('#weightValue').fill('1.000');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.locator('.toast')).toContainText('1 a 1.000 kg');
  await page.locator('#weightDate').fill('2999-12-31');
  await page.locator('#weightValue').fill('80');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.locator('.toast').last()).toContainText('data futura');
  await page.locator('#tab-activities').click();
  await page.locator('#activityType').selectOption('Corrida');
  await page.locator('#activityDate').fill('2026-02-31').catch(() => {});
  await page.evaluate(() => { document.getElementById('activityDate').value = '2999-12-31'; });
  await page.locator('#activityDuration').fill('1.5');
  await page.locator('#activityOptional summary').click();
  await page.locator('#activityDistance').fill('-5');
  await page.locator('#activityCalories').fill('-100');
  await page.getByRole('button', { name: 'Salvar atividade' }).click();
  await expect(page.locator('.toast').last()).toContainText('sem futuro');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.weights).toEqual({});
  expect(stored.activities).toEqual([]);
});

test('edge cases: gráfico de peso longo é amostrado e local inválido abre', async ({ page }) => {
  const today = await page.evaluate(() => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  });
  await seedData(page, {
    routines: [null, { id: 1, name: 'A', exercises: [null] }],
    sessions: [{ id: 2, startedAt: '2026-01-01T10:00:00.000Z' }],
    activities: [], exercises: [], weights: { '1900-01-01': 80, [today]: 81 }
  });
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  const points = await page.locator('#dashboardWeightChart circle.chartPoint').count();
  expect(points).toBeLessThanOrEqual(367);
  await page.locator('#tab-weight').click();
  await expect(page.locator('#weightChart circle.chartPoint').first()).toBeVisible();
  expect(await page.locator('#weightChart circle.chartPoint').count()).toBeLessThanOrEqual(367);
});

test('edge cases: texto no máximo não estoura largura nem espaçamento', async ({ page }) => {
  test.skip(page.viewportSize().width > 600, 'padrão mobile');
  const routineName = 'Ficha '.repeat(10).trim();
  const exerciseName = 'Exercício '.repeat(8).trim();
  await seedData(page, {
    routines: [{ id: 1, name: routineName, archived: false, exercises: [{ id: 2, name: exerciseName, setCount: 3 }] }],
    sessions: [], activities: [{ id: 4, type: 'Corrida', date: '2026-12-30', duration: 30, distance: 5, calories: 300, notes: 'nota '.repeat(200).trim() }],
    activityCatalog: [{ id: 3, name: 'Corrida' }],
    exercises: [{ id: 2, name: exerciseName, notes: 'configuração '.repeat(38).trim() }],
    weights: {}
  });
  for (const tab of ['#tab-exercises', '#tab-activities']) {
    await page.locator(tab).click();
    await waitForLayout(page);
    const metrics = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      gaps: [...document.querySelectorAll('section:not(.hidden) > *')]
        .filter(el => el.getBoundingClientRect().height > 0)
        .map((el, index, list) => index + 1 < list.length ? Math.round(list[index + 1].getBoundingClientRect().top - el.getBoundingClientRect().bottom) : null)
        .filter(gap => gap !== null)
    }));
    expect(metrics.overflow).toBeLessThanOrEqual(0);
    expect(metrics.gaps.every(gap => Math.abs(gap - 12) <= 1)).toBeTruthy();
  }
});
