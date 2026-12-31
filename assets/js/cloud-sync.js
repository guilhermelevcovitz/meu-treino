/* Supabase Auth + sincronização privada do Meu Treino.
   A cópia local continua sendo a fonte responsiva; gravações remotas usam revision otimista. */
(() => {
  'use strict';
  const safeSetItem=(k,v)=>{try{return window.safeSetItem?window.safeSetItem(k,v):(localStorage.setItem(k,v),true)}catch{return false}};
  // Lógica pura de sincronização vive no núcleo testável (core.js).
  const {
    sameSyncData: sameData,
    emptyTrainingData,
    hasTrainingRecords: hasRecords,
    trainingDataSummary: summary,
    parseCachedSessionUserId,
    decideCloudSync,
    normalizeRemoteSessionDates,
    shouldRecordUserActivity,
    friendlyCloudError: friendlyError
  } = window.MeuTreinoCore;

  // Produção é o padrão. QAS só em ambiente local com ?env=qas explícito:
  // nunca há override em produção.
  const IS_LOCAL = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const USE_QAS = IS_LOCAL && new URLSearchParams(window.location.search).get('env') === 'qas';
  const SUPABASE_URL = USE_QAS ? 'https://thigngjkmpyulfaujguk.supabase.co' : 'https://vqeyhoectwpkycmnkxix.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = USE_QAS ? 'sb_publishable_2QMPLW6hhT50uCnWt7OAPw_TRgZd5Gf' : 'sb_publishable_GFWnt7sA9Vw3r02KT5b0Og_MUVW8HYt';
  const TABLE = 'user_training_data';
  const DATA_KEY = 'meuTreinoDataV2';
  const DRAFT_KEY = 'meuTreinoWorkoutDraftV1';
  const LAST_USER_KEY = 'meuTreinoCloudLastUserV1';
  const META_PREFIX = 'meuTreinoCloudMetaV1:';
  const PENDING_PREFIX = 'meuTreinoCloudPendingV1:';
  const ACTIVITY_LAST_PREFIX = 'meuTreinoActivityLastAttemptV1:';
  const ACTIVITY_INTERVAL_MS = 6 * 60 * 60 * 1000;
  const SAFETY_BACKUP_PREFIX = 'meuTreinoCloudSafetyBackupV1:';
  const REDIRECT_URL = window.location.origin + window.location.pathname;
  const NATIVE_REDIRECT_URL = 'br.com.meutreino.app://auth-callback';
  const isNativeApp = () => Boolean(window.Capacitor?.isNativePlatform?.());
  // Sessão sempre mantida no aparelho, como antes do toggle removido.
  const authStorage = {
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => safeSetItem(key, value),
    removeItem: key => { try { localStorage.removeItem(key); } catch {} }
  };

  let client = null;
  let currentUser = null;
  let currentRevision = null;
  let cloudReady = false;
  let cloudStatus = '';
  let statusKind = 'info';
  let conflictRemote = null;
  let syncTimer = null;
  let syncPromise = null;
  let syncRequestedAgain = false;
  let activationPromise = null;
  let initializedUserId = null;
  let readyPromise = Promise.resolve();
  let signUpMode = false;
  let authBusyAction = null;
  let authBusyLabel = '';
  // Turnstile invisível: nenhuma caixa na tela. A validação só é disparada
  // ao tocar em Entrar, Cadastrar ou recuperar senha; se o sistema
  // desconfiar, o próprio widget apresenta o desafio nesse momento.
  const TURNSTILE_SITE_KEY = '0x4AAAAAAHJouMjDYuGQHx_B';
  let captchaToken = null;
  let captchaWidgetId = null;
  let captchaWaiters = [];
  let captchaLoading = false;
  let captchaReadyWaiters = [];

  function setCaptchaToken(token) {
    captchaToken = token || null;
    const waiters = captchaWaiters;
    captchaWaiters = [];
    waiters.forEach(resolve => resolve(captchaToken));
  }

  function resolveCaptchaReady() {
    const waiters = captchaReadyWaiters;
    captchaReadyWaiters = [];
    waiters.forEach(resolve => resolve(captchaWidgetId !== null));
  }

  function initCaptcha() {
    const container = document.getElementById('cloudCaptcha');
    if (!container || captchaWidgetId !== null) return;
    const render = () => {
      if (!window.turnstile || captchaWidgetId !== null) return resolveCaptchaReady();
      try {
        captchaWidgetId = window.turnstile.render(container, {
          sitekey: TURNSTILE_SITE_KEY,
          size: 'invisible',
          execution: 'execute',
          appearance: 'interaction-only',
          theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
          callback: token => setCaptchaToken(token),
          'expired-callback': () => setCaptchaToken(null),
          'error-callback': () => setCaptchaToken(null)
        });
      } catch { captchaWidgetId = null; }
      resolveCaptchaReady();
    };
    if (window.turnstile) return render();
    if (captchaLoading) return;
    captchaLoading = true;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = render;
    script.onerror = () => { captchaLoading = false; resolveCaptchaReady(); };
    document.head.appendChild(script);
  }

  async function getCaptchaToken() {
    initCaptcha();
    if (captchaWidgetId === null) {
      await Promise.race([
        new Promise(resolve => captchaReadyWaiters.push(resolve)),
        new Promise(resolve => setTimeout(resolve, 4000))
      ]);
    }
    if (captchaWidgetId === null || !window.turnstile) return null;
    setCaptchaToken(null);
    const tokenPromise = new Promise(resolve => captchaWaiters.push(resolve));
    try { window.turnstile.execute(captchaWidgetId); } catch { return null; }
    return Promise.race([
      tokenPromise,
      new Promise(resolve => setTimeout(() => resolve(captchaToken), 8000))
    ]);
  }

  function resetCaptcha() {
    setCaptchaToken(null);
    try { if (window.turnstile && captchaWidgetId !== null) window.turnstile.reset(captchaWidgetId); } catch {}
  }

  const CAPTCHA_FAIL_MESSAGE = 'Não foi possível concluir a verificação de segurança. Tente novamente.';

  const scopedDataKey = userId => DATA_KEY + ':' + userId;
  const scopedDraftKey = userId => DRAFT_KEY + ':' + userId;
  const metaKey = userId => META_PREFIX + userId;
  const pendingKey = userId => PENDING_PREFIX + userId;
  const clone = value => JSON.parse(JSON.stringify(value));
  const readJson = (key, fallback = null) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };
  const emptyData = () => emptyTrainingData();

  function cachedSessionUserId() {
    try {
      return parseCachedSessionUserId(localStorage.getItem('meu-treino-auth-v1'));
    } catch {
      return null;
    }
  }

  function dataKey() {
    const userId = currentUser?.id || cachedSessionUserId();
    return userId ? scopedDataKey(userId) : DATA_KEY;
  }

  function draftKey() {
    const userId = currentUser?.id || cachedSessionUserId();
    return userId ? scopedDraftKey(userId) : DRAFT_KEY;
  }

  function setStatus(message, kind = 'info') {
    cloudStatus = message;
    statusKind = kind;
    renderPanel();
  }

  function renderPanel() {
    const statusIds = ['cloudAccountStatus', 'cloudLoginStatus'];
    const authForm = document.getElementById('cloudAuthForm');
    const signedIn = document.getElementById('cloudSignedIn');
    const userLabel = document.getElementById('cloudUserEmail');
    const conflictActions = document.getElementById('cloudConflictActions');
    const retryButton = document.getElementById('cloudRetryButton');
    const sdkUnavailable = !client;
    statusIds.forEach(id => {
      const status = document.getElementById(id);
      if (!status) return;
      const displayStatus = id === 'cloudAccountStatus' && currentUser && statusKind === 'success'
        ? 'Sincronização automática ativa'
        : cloudStatus;
      status.textContent = displayStatus;
      status.dataset.state = statusKind;
      status.classList.toggle('hidden', !displayStatus);
    });
    if (authForm) authForm.classList.toggle('hidden', Boolean(currentUser));
    if (signedIn) signedIn.classList.toggle('hidden', !currentUser);
    if (userLabel) userLabel.textContent = currentUser ? (currentUser.email || 'Conta autenticada') : '';
    if (conflictActions) conflictActions.classList.toggle('hidden', !conflictRemote);
    const unavailable = document.getElementById('cloudSdkUnavailable');
    if (unavailable) unavailable.classList.toggle('hidden', !sdkUnavailable || Boolean(currentUser));
    if (retryButton) retryButton.classList.toggle('hidden', !currentUser || !client || statusKind !== 'warning' || Boolean(conflictRemote));
    const signIn = document.getElementById('cloudSignInBtn');
    const signUp = document.getElementById('cloudSignUpBtn');
    const reset = document.getElementById('cloudResetPasswordBtn');
    const confirmField = document.getElementById('cloudPasswordConfirmField');
    if (confirmField) confirmField.classList.toggle('hidden', !signUpMode);
    const busy = Boolean(authBusyAction);
    if (signIn) {
      signIn.disabled = sdkUnavailable || busy;
      signIn.textContent = authBusyAction === 'cloudSignInBtn' ? authBusyLabel : (signUpMode ? 'Já tenho conta' : 'Entrar');
      signIn.className = signUpMode ? 'authLink' : 'authPrimary';
      signIn.setAttribute('aria-busy', String(authBusyAction === 'cloudSignInBtn'));
    }
    if (signUp) {
      signUp.disabled = sdkUnavailable || busy;
      signUp.textContent = authBusyAction === 'cloudSignUpBtn' ? authBusyLabel : (signUpMode ? 'Cadastrar' : 'Primeiro acesso? Criar conta');
      signUp.className = signUpMode ? 'authPrimary' : 'authLink';
      signUp.setAttribute('aria-busy', String(authBusyAction === 'cloudSignUpBtn'));
    }
    if (reset) {
      reset.disabled = sdkUnavailable || busy;
      reset.textContent = authBusyAction === 'cloudResetPasswordBtn' ? authBusyLabel : 'Esqueci minha senha';
      reset.classList.toggle('hidden', signUpMode);
    }
    const google = document.getElementById('cloudGoogleBtn');
    if (google) google.disabled = sdkUnavailable || busy;
    if (!currentUser) initCaptcha();
  }

  function renderRestoredData() {
    try {
      if (typeof renderRoutines === 'function') renderRoutines();
      if (typeof renderCatalogCount === 'function') renderCatalogCount();
      if (typeof renderActivityCatalog === 'function') renderActivityCatalog();
      if (typeof renderActivityCatalogCount === 'function') renderActivityCatalogCount();
      if (typeof renderActivityTypeOptions === 'function') renderActivityTypeOptions();
      if (typeof renderActivityHistory === 'function') renderActivityHistory();
      if (typeof renderTrainingDays === 'function') renderTrainingDays();
      if (typeof renderActiveWorkoutShortcut === 'function') renderActiveWorkoutShortcut();
      if (typeof drawChart === 'function') drawChart('dashboardWeightChart');
      if (typeof renderWeight === 'function' && document.getElementById('page-weight')?.classList.contains('hidden') === false) renderWeight();
    } catch (error) {
      console.error('Falha ao atualizar a interface após sincronização:', error);
    }
  }

  function applyPayload(payload) {
    if (typeof normalizeImportedBackup !== 'function') throw new Error('O normalizador de dados do aplicativo não está disponível.');
    const normalized = normalizeImportedBackup(payload);
    if (typeof currentRoutine !== 'undefined') currentRoutine = null;
    if (typeof workout !== 'undefined') workout = null;
    db = normalized;
    safeSetItem(dataKey(), JSON.stringify(db));
    renderRestoredData();
  }

  function storeMeta(payload, revision) {
    if (!currentUser) return;
    safeSetItem(metaKey(currentUser.id), JSON.stringify({
      revision: Number(revision),
      payload: clone(payload),
      syncedAt: new Date().toISOString()
    }));
    localStorage.removeItem(pendingKey(currentUser.id));
  }

  function storeSafetyBackup(payload) {
    if (!currentUser) return;
    const backup = {
      app: 'Meu Treino',
      version: 3,
      exportedAt: new Date().toISOString(),
      data: clone(payload)
    };
    safeSetItem(SAFETY_BACKUP_PREFIX + currentUser.id, JSON.stringify(backup));
  }

  async function fetchRemoteRow() {
    if (!currentUser) return null;
    const result = await client
      .from(TABLE)
      .select('user_id,payload,format_version,revision,updated_at')
      .eq('user_id', currentUser.id)
      .maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return null;

    const row = result.data;
    const { payload, needsNormalization } = normalizeRemoteSessionDates(row.payload);

    return { ...row, payload, needsNormalization };
  }

  function normalizePayload(payload) {
    if (typeof normalizeImportedBackup !== 'function') return clone(payload);
    return normalizeImportedBackup(payload);
  }

  async function insertRemote(payload) {
    const result = await client
      .from(TABLE)
      .insert({
        user_id: currentUser.id,
        payload: clone(payload),
        format_version: 1,
        revision: 1
      })
      .select('user_id,payload,revision,updated_at')
      .single();
    if (result.error) {
      if (result.error.code === '23505') {
        const latest = await fetchRemoteRow();
        if (latest) {
          enterConflict(latest, 'Outra sessão criou os dados desta conta ao mesmo tempo.');
          return false;
        }
      }
      throw result.error;
    }
    currentRevision = Number(result.data.revision);
    cloudReady = true;
    conflictRemote = null;
    storeMeta(payload, currentRevision);
    setStatus('Dados enviados e conferidos na nuvem. ' + summary(payload), 'success');
    return true;
  }

  async function loadRemoteIntoDevice(remote, localPayload = null) {
    if (localPayload && hasRecords(localPayload) && !sameData(localPayload, remote.payload)) {
      storeSafetyBackup(localPayload);
    }
    applyPayload(remote.payload);
    currentRevision = Number(remote.revision);
    cloudReady = true;
    conflictRemote = null;
    storeMeta(db, currentRevision);
    setStatus('Sincronização automática ativa. ' + summary(db), 'success');

    if (remote.needsNormalization) {
      safeSetItem(pendingKey(currentUser.id), '1');
      setStatus('Atualizando o formato das datas na nuvem…', 'info');
      await syncNow();
    }
  }

  function enterConflict(remote, message) {
    conflictRemote = remote || null;
    cloudReady = false;
    currentRevision = Number(remote?.revision ?? currentRevision ?? 0) || null;
    safeSetItem(pendingKey(currentUser.id), '1');
    if (!remote) {
      setStatus((message || 'O registro remoto não foi encontrado.') + ' Seus dados locais foram mantidos. Verifique a conexão e tente novamente para reiniciar a conferência.', 'warning');
      return;
    }
    setStatus((message || 'Há alterações diferentes neste aparelho e na nuvem.') + ' Seus dados locais foram mantidos. Escolha qual versão deseja conservar.', 'warning');
    renderPanel();
  }

  async function recordUserActivity() {
    if (!currentUser || !client || typeof client.rpc !== 'function' || !navigator.onLine) return false;

    const storageKey = ACTIVITY_LAST_PREFIX + currentUser.id;
    const now = Date.now();
    if (!shouldRecordUserActivity(localStorage.getItem(storageKey), now, ACTIVITY_INTERVAL_MS)) {
      return false;
    }

    // Throttle local evita chamadas redundantes; a função SQL aplica o mesmo limite
    // no servidor para cobrir múltiplos dispositivos e abas simultâneas.
    safeSetItem(storageKey, String(now));
    try {
      const { error } = await client.rpc('record_user_activity');
      if (error) throw error;
      return true;
    } catch {
      // Telemetria de uso nunca pode bloquear o treino ou a sincronização.
      if (localStorage.getItem(storageKey) === String(now)) localStorage.removeItem(storageKey);
      return false;
    }
  }

  async function activateUser(user, force = false) {
    if (!user || !user.id) return;
    if (!force && initializedUserId === user.id && cloudReady) return;
    if (activationPromise && initializedUserId === user.id) return activationPromise;

    const previousUserId = localStorage.getItem(LAST_USER_KEY);
    const key = scopedDataKey(user.id);
    const hadScopedData = localStorage.getItem(key) !== null;
    const scopedData = readJson(key);
    const canAdoptLegacy = !previousUserId || previousUserId === user.id;
    let localPayload = hadScopedData ? scopedData : (canAdoptLegacy ? clone(db) : null);

    currentUser = user;
    initializedUserId = user.id;
    void recordUserActivity();
    if (typeof showPage === 'function') showPage('home');
    currentRevision = null;
    cloudReady = false;
    conflictRemote = null;

    if (localPayload) {
      localPayload = normalizePayload(localPayload);
      db = localPayload;
      safeSetItem(key, JSON.stringify(db));
    } else {
      db = emptyData();
      safeSetItem(key, JSON.stringify(db));
    }

    const legacyDraft = localStorage.getItem(DRAFT_KEY);
    const accountDraftKey = scopedDraftKey(user.id);
    if (!localStorage.getItem(accountDraftKey) && legacyDraft && canAdoptLegacy) {
      safeSetItem(accountDraftKey, legacyDraft);
    }
    if (legacyDraft && canAdoptLegacy) localStorage.removeItem(DRAFT_KEY);
    safeSetItem(LAST_USER_KEY, user.id);
    renderRestoredData();
    setStatus('Conta autenticada. Conferindo os dados salvos na nuvem…', 'info');

    activationPromise = (async () => {
      try {
        const remote = await fetchRemoteRow();
        const meta = readJson(metaKey(user.id));

        if (!remote) {
          const hasLocalRecords = hasRecords(db);
          if (hasLocalRecords) storeSafetyBackup(db);

          const inserted = await insertRemote(db);
          if (inserted && hasLocalRecords) {
            setStatus('Dados locais recuperados na nuvem. ' + summary(db), 'success');
          }
          return;
        }

        currentRevision = Number(remote.revision);
        const normalizedRemote = normalizePayload(remote.payload);
        const decision = decideCloudSync({
          localPayload,
          remotePayload: normalizedRemote,
          metaPayload: meta?.payload || null
        });
        if (decision === 'load-remote-local') {
          await loadRemoteIntoDevice(remote, localPayload);
        } else if (decision === 'load-remote') {
          await loadRemoteIntoDevice(remote);
        } else if (decision === 'push-local') {
          cloudReady = true;
          conflictRemote = null;
          safeSetItem(pendingKey(user.id), '1');
          setStatus('Há alterações locais aguardando envio. Verificando revisão remota…', 'info');
          await syncNow();
        } else if (decision === 'conflict-no-meta') {
          enterConflict(remote, 'Encontramos dados locais e dados diferentes na nuvem.');
        } else {
          enterConflict(remote);
        }
      } catch (error) {
        cloudReady = false;
        setStatus('Não foi possível consultar a nuvem. Seus dados continuam salvos neste aparelho. ' + friendlyError(error), 'warning');
      } finally {
        activationPromise = null;
        renderPanel();
        if (currentUser?.id === user.id && typeof resumeWorkoutDraft === 'function') {
          setTimeout(() => resumeWorkoutDraft(), 250);
        }
      }
    })();
    return activationPromise;
  }

  async function syncNow() {
    if (!currentUser || !cloudReady || !navigator.onLine) {
      if (currentUser && !navigator.onLine) setStatus('Sem conexão. Alterações mantidas neste aparelho e aguardando sincronização.', 'warning');
      return false;
    }
    if (syncPromise) {
      syncRequestedAgain = true;
      return syncPromise;
    }

    syncPromise = (async () => {
      const payload = clone(db);
      const expectedRevision = currentRevision;
      try {
        if (expectedRevision === null) {
          const inserted = await insertRemote(payload);
          return Boolean(inserted);
        }
        const nextRevision = expectedRevision + 1;
        const response = await client
          .from(TABLE)
          .update({
            payload,
            format_version: 1,
            revision: nextRevision,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', currentUser.id)
          .eq('revision', expectedRevision)
          .select('revision,payload,updated_at')
          .maybeSingle();
        if (response.error) throw response.error;
        if (!response.data) {
          const latest = await fetchRemoteRow();
          enterConflict(latest, 'A versão na nuvem mudou antes de salvar esta alteração.');
          return false;
        }
        currentRevision = Number(response.data.revision);
        cloudReady = true;
        storeMeta(payload, currentRevision);
        setStatus('Sincronização automática concluída. ' + summary(payload), 'success');
        return true;
      } catch (error) {
        setStatus('Não foi possível sincronizar agora. A cópia local foi preservada. ' + friendlyError(error), 'warning');
        return false;
      } finally {
        syncPromise = null;
        if (syncRequestedAgain) {
          syncRequestedAgain = false;
          Promise.resolve().then(() => syncNow());
        }
      }
    })();
    return syncPromise;
  }

  function queueSave() {
    if (!currentUser) return;
    safeSetItem(pendingKey(currentUser.id), '1');
    if (!cloudReady) {
      if (!conflictRemote) setStatus('Alterações salvas neste aparelho. Aguardando conexão com a nuvem.', 'warning');
      return;
    }
    setStatus('Alterações salvas neste aparelho. Sincronizando…', 'info');
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => { void syncNow(); }, 650);
  }

  async function resolveUseRemote() {
    if (!conflictRemote) return;
    const remote = conflictRemote;
    const ok = await appConfirm('Carregar dados da nuvem?', {
      message: 'Os dados locais atuais serão mantidos em uma cópia de segurança neste aparelho. A tela passará a usar a versão remota.',
      confirmText: 'Carregar versão da nuvem',
      cancelText: 'Cancelar'
    });
    if (!ok) return;
    const localPayload = clone(db);
    storeSafetyBackup(localPayload);
    await loadRemoteIntoDevice(remote, localPayload);
  }

  async function resolveUseLocal() {
    if (!conflictRemote) return;
    const remote = conflictRemote;
    const ok = await appConfirm('Substituir dados da nuvem?', {
      message: 'A versão remota atual será substituída pelos dados deste aparelho. Uma cópia de segurança local será preservada. Esta ação não pode ser desfeita na nuvem.',
      confirmText: 'Substituir dados remotos',
      cancelText: 'Cancelar',
      tone: 'danger'
    });
    if (!ok) return;
    storeSafetyBackup(db);
    currentRevision = Number(remote.revision);
    conflictRemote = null;
    cloudReady = true;
    safeSetItem(pendingKey(currentUser.id), '1');
    setStatus('Enviando a versão local após sua confirmação…', 'info');
    await syncNow();
  }

  function togglePasswordVisibility(inputId, button) {
    const input = document.getElementById(inputId);
    if (!input || !button) return;
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    button.setAttribute('aria-pressed', String(visible));
    button.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
    button.querySelector('.passwordEyeShow')?.classList.toggle('hidden', visible);
    button.querySelector('.passwordEyeHide')?.classList.toggle('hidden', !visible);
  }

  async function signUp() {
    if (!signUpMode) {
      signUpMode = true;
      renderPanel();
      setStatus('', 'info');
      document.getElementById('cloudEmail')?.focus();
      return;
    }
    if (!client) return setStatus('O serviço de acesso não está disponível. Verifique sua conexão e tente novamente.', 'warning');
    const email = document.getElementById('cloudEmail')?.value.trim();
    const password = document.getElementById('cloudPassword')?.value || '';
    const confirmation = document.getElementById('cloudPasswordConfirm')?.value || '';
    if (!email || !password || !confirmation) return setStatus('Informe e-mail e preencha os dois campos de senha.', 'info');
    if (email.length > 254) return setStatus('E-mail muito longo.', 'info');
    if (password.length < 8 || password.length > 128) return setStatus('Use uma senha de 8 a 128 caracteres.', 'info');
    if (password !== confirmation) return setStatus('As senhas não coincidem. Confira os dois campos.', 'info');
    toggleBusy(true, 'cloudSignUpBtn', 'Cadastrando…');
    try {
      const token = await getCaptchaToken();
      if (!token) return setStatus(CAPTCHA_FAIL_MESSAGE, 'info');
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: REDIRECT_URL, captchaToken: token || undefined }
      });
      if (error) throw error;
      if (data.session) {
        await activateUser(data.session.user);
      } else if (Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
        // Resposta anti-enumeração do Supabase para e-mail já cadastrado:
        // orientar sem confirmar a existência da conta para terceiros.
        signUpMode = false;
        renderPanel();
        setStatus('Se este e-mail já tiver uma conta, entre com sua senha ou use “Esqueci minha senha”.', 'info');
      } else {
        signUpMode = false;
        renderPanel();
        setStatus('Conta criada. Confirme seu e-mail pelo link enviado e depois entre com sua senha.', 'success');
      }
    } catch (error) {
      setStatus(friendlyError(error), 'warning');
    } finally {
      toggleBusy(false);
      resetCaptcha();
    }
  }

  async function signIn() {
    if (signUpMode) {
      signUpMode = false;
      renderPanel();
      setStatus('', 'info');
      document.getElementById('cloudEmail')?.focus();
      return;
    }
    if (!client) return setStatus('O serviço de acesso não está disponível. Verifique sua conexão e tente novamente.', 'warning');
    renderPanel();
    const email = document.getElementById('cloudEmail')?.value.trim();
    const password = document.getElementById('cloudPassword')?.value || '';
    if (!email || !password) return setStatus('Informe e-mail e senha.', 'info');
    if (email.length > 254 || password.length > 128) return setStatus('E-mail ou senha acima do limite.', 'info');
    toggleBusy(true, 'cloudSignInBtn', 'Entrando…');
    try {
      const token = await getCaptchaToken();
      if (!token) return setStatus(CAPTCHA_FAIL_MESSAGE, 'info');
      const { data, error } = await client.auth.signInWithPassword({ email, password, options: { captchaToken: token || undefined } });
      if (error) throw error;
      await activateUser(data.user || data.session.user);
    } catch (error) {
      setStatus(friendlyError(error), 'warning');
    } finally {
      toggleBusy(false);
      resetCaptcha();
    }
  }

  async function signInWithGoogle() {
    if (!client) return setStatus('O serviço de acesso não está disponível. Verifique sua conexão e tente novamente.', 'warning');
    toggleBusy(true, 'cloudGoogleBtn');
    try {
      const native = isNativeApp();
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: native ? NATIVE_REDIRECT_URL : REDIRECT_URL,
          skipBrowserRedirect: native
        }
      });
      if (error) throw error;
      if (native && data?.url) {
        const browser = window.Capacitor?.Plugins?.Browser;
        if (browser?.open) await browser.open({ url: data.url });
        else window.location.href = data.url;
      }
    } catch (error) {
      setStatus(friendlyError(error), 'warning');
    } finally {
      toggleBusy(false);
    }
  }

  function initNativeAuthDeepLink() {
    const app = window.Capacitor?.Plugins?.App;
    if (!app?.addListener) return;
    app.addListener('appUrlOpen', async ({ url }) => {
      if (!url || !url.startsWith(NATIVE_REDIRECT_URL)) return;
      try { await window.Capacitor?.Plugins?.Browser?.close(); } catch {}
      try {
        const code = new URL(url).searchParams.get('code');
        if (!code || !client) return;
        const { data, error } = await client.auth.exchangeCodeForSession(code);
        if (error) throw error;
        if (data?.user || data?.session?.user) await activateUser(data.user || data.session.user);
      } catch (error) {
        setStatus(friendlyError(error), 'warning');
      }
    });
  }

  async function resetPassword() {
    const email = document.getElementById('cloudEmail')?.value.trim();
    if (!email) return setStatus('Informe o e-mail da sua conta para receber o link.', 'info');
    if (!client) return setStatus('O serviço de acesso não está disponível. Verifique sua conexão e tente novamente.', 'warning');
    toggleBusy(true, 'cloudResetPasswordBtn', 'Enviando…');
    try {
      const token = await getCaptchaToken();
      if (!token) return setStatus(CAPTCHA_FAIL_MESSAGE, 'info');
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: REDIRECT_URL, captchaToken: token || undefined });
      if (error) throw error;
      setStatus('Enviamos um link para redefinir sua senha. Confira a caixa de entrada.', 'success');
    } catch (error) {
      setStatus(friendlyError(error), 'warning');
    } finally {
      toggleBusy(false);
      resetCaptcha();
    }
  }

  async function changeRecoveredPassword() {
    const password = await appPrompt('Definir nova senha', {
      label: 'Nova senha (mínimo de 8 caracteres)',
      placeholder: 'Nova senha',
      value: '',
      inputType: 'password',
      autocomplete: 'new-password',
      maxLength: 128
    });
    if (password === null) return;
    if (password.length < 8) {
      setStatus('A senha deve ter pelo menos 8 caracteres.', 'info');
      return;
    }
    const { error } = await client.auth.updateUser({ password });
    if (error) setStatus(friendlyError(error), 'warning');
    else setStatus('Senha atualizada.', 'success');
  }

  function toggleBusy(busy, actionId = null, label = '') {
    authBusyAction = busy ? actionId : null;
    authBusyLabel = busy ? label : '';
    renderPanel();
  }

  async function signOut() {
    if (!currentUser) return;
    const ok = await appConfirm('Sair da conta?', {
      confirmText: 'Sair',
      cancelText: 'Cancelar'
    });
    if (!ok) return;
    safeSetItem(scopedDataKey(currentUser.id), JSON.stringify(db));
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      clearActiveUserView();
    } catch (error) {
      setStatus('Não foi possível sair da conta. ' + friendlyError(error), 'warning');
    }
  }

  function clearActiveUserView() {
    currentUser = null;
    currentRevision = null;
    cloudReady = false;
    conflictRemote = null;
    initializedUserId = null;
    db = emptyData();
    if (typeof currentRoutine !== 'undefined') currentRoutine = null;
    if (typeof workout !== 'undefined') workout = null;
    if (typeof resetWorkoutDraftResumePrompt === 'function') resetWorkoutDraftResumePrompt();
    safeSetItem(DATA_KEY, JSON.stringify(db));
    localStorage.removeItem(DRAFT_KEY);
    renderRestoredData();
    signUpMode = false;
    if (typeof showPage === 'function') showPage('login');
    setStatus('', 'info');
  }


  async function deleteAccount() {
    if (!currentUser || !client) {
      await appAlert('Entre na sua conta', 'Para excluir a conta e os dados da nuvem, entre primeiro com seu e-mail e senha.');
      return;
    }
    const ok = await appConfirm('Excluir conta definitivamente?', {
      message: 'Sua conta e todos os dados da nuvem serão apagados sem possibilidade de recuperação. Baixe uma cópia antes, se quiser guardar seu histórico.',
      confirmText: 'Excluir minha conta',
      tone: 'danger'
    });
    if (!ok) return;
    const typed = await appPrompt('Confirme a exclusão', { label: 'Digite EXCLUIR para confirmar', confirmText: 'Excluir definitivamente', maxLength: 7 });
    if (typed !== 'EXCLUIR') { toast('Exclusão cancelada'); return; }
    const password = await appPrompt('Confirme sua senha', { label: 'Senha atual', confirmText: 'Excluir definitivamente', tone: 'danger', inputType: 'password', autocomplete: 'current-password', maxLength: 128 });
    if (!password) { toast('Exclusão cancelada'); return; }
    const { error: authError } = await client.auth.signInWithPassword({ email: currentUser.email, password });
    if (authError) {
      await appAlert('Senha incorreta', 'A senha não confere. Nenhum dado foi apagado.');
      return;
    }
    const userId = currentUser.id;
    const { error } = await client.rpc('delete_own_account');
    if (error) {
      await appAlert('Não foi possível excluir agora', 'A exclusão no servidor ainda não está ativa ou falhou: ' + friendlyError(error) + ' Nenhum dado foi apagado.');
      return;
    }
    Object.keys(localStorage).filter(key => key.startsWith('meuTreino') && key.includes(userId)).forEach(key => localStorage.removeItem(key));
    try { await client.auth.signOut(); } catch {}
    clearActiveUserView();
    await appAlert('Conta excluída', 'Sua conta e seus dados da nuvem foram apagados.');
  }

  async function retryConnection() {
    if (!client) return;
    const { data, error } = await client.auth.getSession();
    if (error) return setStatus(friendlyError(error), 'warning');
    if (data.session?.user) await activateUser(data.session.user, true);
    else clearActiveUserView();
  }

  function handleAuthEvent(event, session) {
    if (session?.user) {
      setTimeout(() => {
        void activateUser(session.user);
        if (event === 'PASSWORD_RECOVERY') setTimeout(() => { void changeRecoveredPassword(); }, 400);
      }, 0);
    } else if (event === 'SIGNED_OUT') {
      setTimeout(clearActiveUserView, 0);
    }
  }

  function cachedSessionUser() {
    const session = readJson('meu-treino-auth-v1');
    return session?.user?.id ? session.user : null;
  }

  function restoreCachedUserOffline(user) {
    currentUser = user;
    initializedUserId = user.id;
    currentRevision = null;
    cloudReady = false;
    conflictRemote = null;
    const localPayload = readJson(scopedDataKey(user.id));
    if (localPayload) {
      db = normalizePayload(localPayload);
      safeSetItem(scopedDataKey(user.id), JSON.stringify(db));
      safeSetItem(LAST_USER_KEY, user.id);
    } else if (hasRecords(db)) {
      db = normalizePayload(db);
      safeSetItem(scopedDataKey(user.id), JSON.stringify(db));
      safeSetItem(LAST_USER_KEY, user.id);
    }
    renderRestoredData();
    if (typeof showPage === 'function') showPage('home');
    setStatus('Sem conexão com o serviço de sincronização. Seus dados locais continuam disponíveis neste aparelho.', 'warning');
  }

  async function initialize() {
    if (client) return;
    try {
      if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        const cachedUser = cachedSessionUser();
        if (cachedUser) restoreCachedUserOffline(cachedUser);
        else {
          if (typeof showPage === 'function') showPage('login');
          setStatus('Não foi possível carregar o serviço de acesso. Confira sua conexão e recarregue o aplicativo.', 'warning');
        }
        return;
      }
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
          storageKey: 'meu-treino-auth-v1',
          storage: authStorage
        }
      });
      client.auth.onAuthStateChange(handleAuthEvent);
      initNativeAuthDeepLink();
      const sessionResult = await Promise.race([
        client.auth.getSession(),
        new Promise(resolve => setTimeout(() => resolve(null), 3000))
      ]);
      if (!sessionResult) throw new Error('Tempo esgotado ao confirmar a sessão.');
      const { data, error } = sessionResult;
      if (error) throw error;
      if (data.session?.user) await activateUser(data.session.user);
      else {
        if (typeof showPage === 'function') showPage('login');
        setStatus('', 'info');
      }
    } catch (error) {
      const cachedUser = cachedSessionUser();
      if (cachedUser) restoreCachedUserOffline(cachedUser);
      else {
        if (typeof showPage === 'function') showPage('login');
        setStatus('Não foi possível iniciar o acesso. ' + friendlyError(error), 'warning');
      }
    } finally {
      document.body.classList.remove('auth-pending');
      renderPanel();
    }
  }

  window.MeutreinoCloud = {
    dataKey,
    draftKey,
    queueSave,
    syncNow,
    signUp,
    signIn,
    signOut,
    deleteAccount,
    resetPassword,
    signInWithGoogle,
    resolveUseRemote,
    resolveUseLocal,
    retryConnection,
    get ready() { return readyPromise; },
    get user() { return currentUser; },
    get revision() { return currentRevision; },
    get status() { return cloudStatus; }
  };

  const handleAppVisible = () => {
    if (document.visibilityState === 'visible') void recordUserActivity();
  };

  document.addEventListener('visibilitychange', handleAppVisible);
  window.addEventListener('pageshow', handleAppVisible);

  window.addEventListener('online', () => {
    if (!currentUser) return;
    if (client) void retryConnection();
    else window.location.reload();
  });

  window.addEventListener('supabase-sdk-ready', () => {
    if (!client) readyPromise = initialize();
  });

  readyPromise = initialize();
  window.cloudTogglePassword = togglePasswordVisibility;
  window.cloudSignUp = signUp;
  window.cloudSignIn = signIn;
  window.cloudSignOut = signOut;
  window.cloudDeleteAccount = deleteAccount;
  window.cloudResetPassword = resetPassword;
  window.cloudSignInGoogle = signInWithGoogle;
  window.cloudSyncNow = async () => {
    if (!currentUser) return setStatus('Entre na sua conta antes de sincronizar.', 'warning');
    if (!navigator.onLine) return setStatus('Sem conexão. Seus dados continuam salvos neste aparelho.', 'warning');
    if (!cloudReady) await retryConnection();
    if (cloudReady) return syncNow();
    return false;
  };
  window.cloudUseRemote = resolveUseRemote;
  window.cloudUseLocal = resolveUseLocal;
  window.cloudRetryConnection = retryConnection;
})();