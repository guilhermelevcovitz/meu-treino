const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('service worker')) {
      pageErrors.push(message.text());
    }
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  page.__pageErrors = pageErrors;
});

test('carrega a tela inicial e navega entre as áreas principais', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('meuTreinoDataV2', JSON.stringify({ routines: [], sessions: [], activities: [], exercises: [{ id: 1, name: 'Supino' }], weights: {} })));
  await page.reload();
  await expect(page.locator('#catalogCount')).toHaveText('1');
  await expect(page.locator('#page-home').getByText('Últimos 30 dias')).toBeVisible();
  await expect(page.locator('#dashboardWeightChart')).toBeVisible();
  await page.getByRole('button', { name: /Exercícios/ }).click();
  await expect(page.getByRole('heading', { name: 'Exercícios' })).toBeVisible();
  await expect(page.locator('#routines')).toBeVisible();
  await expect(page.locator('#page-exercises').getByText('Últimos 30 dias')).toHaveCount(0);
  await page.getByRole('button', { name: /Peso/ }).click();
  await expect(page.getByRole('heading', { name: 'Controle de peso' })).toBeVisible();
  await page.getByRole('button', { name: /Exercícios/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Exercícios' })).toBeVisible();
});

test('cria uma ficha e cadastra um exercício no catálogo', async ({ page }) => {
  await page.getByRole('button', { name: /Exercícios/ }).click();
  page.once('dialog', dialog => dialog.accept('Ficha Playwright'));
  await page.getByRole('button', { name: /Criar ficha/ }).click();
  await expect(page.getByRole('heading', { name: 'Ficha Playwright' })).toBeVisible();

  await page.getByRole('button', { name: 'Gerenciar catálogo' }).click();
  page.once('dialog', dialog => dialog.accept('Exercício Playwright'));
  await page.getByRole('button', { name: /Cadastrar exercício/ }).click();
  await expect(page.locator('#catalogList').getByText('Exercício Playwright')).toBeVisible();

  await page.getByRole('button', { name: /Exercícios/ }).first().click();
  await page.locator('#routines').getByRole('button', { name: 'Abrir' }).click();
  await page.locator('#exerciseCatalogSelect').selectOption({ label: 'Exercício Playwright' });
  await page.getByRole('button', { name: /Adicionar à ficha/ }).click();
  await expect(page.locator('#routineExercises')).toContainText('Exercício Playwright');

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('meuTreinoDataV2')));
  expect(stored.routines).toHaveLength(1);
  expect(stored.exercises.some(item => item.name === 'Exercício Playwright')).toBeTruthy();
  expect(stored.routines[0].exercises.some(item => item.name === 'Exercício Playwright')).toBeTruthy();
});

test('registra uma atividade e um peso, mantendo os dados após recarregar', async ({ page }) => {
  await page.getByRole('button', { name: /Exercícios/ }).click();
  await page.locator('#activityDuration').fill('35');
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
  await page.getByRole('button', { name: /Exercícios/ }).first().click();
  await expect(page.locator('#activityHistory')).toContainText('Corrida');
});

test('não apresenta erros JavaScript durante a navegação básica', async ({ page }) => {
  await page.getByRole('button', { name: /Peso/ }).click();
  await page.getByRole('button', { name: /Exercícios/ }).first().click();
  expect(page.__pageErrors).toEqual([]);
});

 
test('mostra a contagem do catálogo imediatamente após abrir o app', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [],
      sessions: [],
      activities: [],
      exercises: [{ id: 1, name: 'Agachamento', notes: 'Manter a coluna neutra' }],
      weights: {}
    }));
  });
  await page.reload();
  await expect(page.locator('#catalogCount')).toHaveText('1');
});

test('restaura backup antigo e reconstrói o catálogo de exercícios', async ({ page }) => {
  await page.getByRole('button', { name: /Exercícios/ }).click();
  page.once('dialog', dialog => dialog.accept());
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

  await expect(page.locator('#catalogCount')).toHaveText('1');
  await expect(page.locator('#routines')).toContainText('Ficha antiga');
  await page.getByRole('button', { name: /Peso/ }).click();
  await expect(page.locator('#weightList')).toContainText('Nenhum peso registrado.');
});

test('exibe observações cadastradas no catálogo durante o treino', async ({ page }) => {
  await page.getByRole('button', { name: /Exercícios/ }).click();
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
  await page.locator('#routines').getByRole('button', { name: 'Abrir' }).click();
  await page.getByRole('button', { name: /Iniciar treino/ }).click();
  await expect(page.locator('#workoutExercises')).toContainText('Manter a coluna neutra');
});

test('menu inicial reúne dias ativos e gráfico de peso; exercícios fica em aba própria', async ({ page }) => {
  await page.evaluate(() => {
    const now = new Date();
    const date = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    localStorage.setItem('meuTreinoDataV2', JSON.stringify({
      routines: [], sessions: [], activities: [], exercises: [], weights: { [date]: 78.4 }
    }));
  });
  await page.reload();
  await expect(page.locator('#page-home')).toBeVisible();
  await expect(page.locator('#trainingDays')).toBeVisible();
  await expect(page.locator('#dashboardWeightChart svg')).toBeVisible();
  await expect(page.locator('.tabs button')).toHaveCount(3);
  await page.getByRole('button', { name: /Exercícios/ }).click();
  await expect(page.locator('#page-exercises')).toBeVisible();
  await expect(page.locator('#page-exercises #trainingDays')).toHaveCount(0);
  await expect(page.locator('#page-exercises #weightChart')).toHaveCount(0);
  await page.getByRole('button', { name: /Peso/ }).click();
  await expect(page.locator('#weightChart svg')).toBeVisible();
});

test('exibe a marca no cabeçalho e diferencia título de página dos subtítulos', async ({ page }) => {
  const logo = page.locator('header .brandLogo');
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute('src', './assets/img/meu-treino-logo.svg');
  await page.getByRole('button', { name: /Exercícios/ }).click();
  const title = page.locator('#page-exercises h2.pageTitle');
  const subtitle = page.locator('#page-exercises h3').first();
  await expect(title).toHaveText('Exercícios');
  await expect(subtitle).toHaveText('Academia');
  const sizes = await page.evaluate(() => ({
    title: parseFloat(getComputedStyle(document.querySelector('#page-exercises h2.pageTitle')).fontSize),
    subtitle: parseFloat(getComputedStyle(document.querySelector('#page-exercises h3')).fontSize)
  }));
  expect(sizes.title).toBeGreaterThan(sizes.subtitle);
});
