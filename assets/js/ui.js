function toast(t,actionLabel,action){let e=document.createElement('div');e.className='toast';let span=document.createElement('span');span.textContent=t;e.append(span);if(actionLabel&&action){let b=document.createElement('button');b.type='button';b.className='toastAction';b.textContent=actionLabel;b.onclick=()=>{e.remove();action()};e.append(b)}document.body.append(e);setTimeout(()=>e.remove(),action?6000:1800)}
/* Diálogos internos para manter entradas e confirmações no visual do app */
const appDialogQueue=[];
let activeAppDialogFinish=null;
function showAppDialog(options={}){
  return new Promise(resolve=>{
    appDialogQueue.push({options,resolve});
    openNextAppDialog();
  });
}
function openNextAppDialog(){
  if(activeAppDialogFinish||!appDialogQueue.length)return;
  const request=appDialogQueue.shift();
  const {options}=request;
  const dialog=document.getElementById('appDialog');
  const title=document.getElementById('appDialogTitle');
  const message=document.getElementById('appDialogMessage');
  const form=document.getElementById('appDialogForm');
  const fieldWrap=document.getElementById('appDialogField');
  const cancelButton=document.getElementById('appDialogCancel');
  const confirmButton=document.getElementById('appDialogConfirm');
  const mode=options.mode||'alert';
  if(!dialog||!title||!message||!form||!fieldWrap||!cancelButton||!confirmButton){
    request.resolve(mode==='prompt'?null:false);
    Promise.resolve().then(openNextAppDialog);
    return;
  }
  title.textContent=options.title||'Meu Treino';
  message.textContent=options.message||'';
  message.classList.toggle('hidden',!options.message);
  fieldWrap.replaceChildren();
  let field=null;
  if(mode==='prompt'){
    const label=document.createElement('label');
    label.htmlFor='appDialogInput';
    label.textContent=options.label||'Digite um valor';
    field=options.multiline?document.createElement('textarea'):document.createElement('input');
    field.id='appDialogInput';
    field.className='appDialogControl';
    if(!options.multiline)field.type=options.inputType==='password'?'password':'text';
    else field.rows=5;
    field.autocomplete=options.autocomplete||'off';if(options.maxLength)field.maxLength=options.maxLength;
    field.value=String(options.value??'');
    field.setAttribute('aria-label',label.textContent);
    if(options.placeholder)field.placeholder=options.placeholder;
    fieldWrap.append(label,field);
    fieldWrap.classList.remove('hidden');
  }else{
    fieldWrap.classList.add('hidden');
  }
  cancelButton.textContent=options.cancelText||'Cancelar';
  cancelButton.classList.toggle('hidden',mode==='alert');
  confirmButton.textContent=options.confirmText||(mode==='alert'?'Entendi':mode==='prompt'?'Salvar':'Confirmar');
  confirmButton.className=options.tone==='danger'?'danger':'';
  const finish=result=>{
    if(activeAppDialogFinish!==finish)return;
    activeAppDialogFinish=null;
    dialog.close();
    request.resolve(result);
    Promise.resolve().then(openNextAppDialog);
  };
  activeAppDialogFinish=finish;
  form.onsubmit=event=>{
    event.preventDefault();
    finish(mode==='prompt'?field.value:true);
  };
  cancelButton.onclick=()=>finish(mode==='prompt'?null:false);
  dialog.oncancel=event=>{
    event.preventDefault();
    finish(mode==='prompt'?null:false);
  };
  dialog.showModal();
  if(field){
    field.focus();
    field.select?.();
  }else{
    confirmButton.focus();
  }
}
function appPrompt(title,options={}){
  return showAppDialog({mode:'prompt',title,...options,confirmText:options.confirmText||'Salvar'});
}
function appConfirm(title,options={}){
  return showAppDialog({mode:'confirm',title,...options,confirmText:options.confirmText||'Confirmar',cancelText:options.cancelText||'Cancelar'});
}
function appAlert(title,message=''){
  return showAppDialog({mode:'alert',title,message,confirmText:'Entendi'});
}

/* Folha de ações (padrão Spotify/Instagram/Material): título do item +
   linhas leves de 52px, destrutivo por último em vermelho. */
function openActionSheet(title, bodyHtml) {
  const dialog = document.getElementById('actionSheet');
  if (!dialog) return;
  dialog.style.transform = '';
  document.getElementById('actionSheetTitle').textContent = title;
  document.getElementById('actionSheetBody').innerHTML = bodyHtml;
  if (!dialog.open) dialog.showModal();
}
function closeActionSheet() {
  const dialog = document.getElementById('actionSheet');
  if (dialog && dialog.open) dialog.close();
}
function sheetAction(label, onclick, danger) {
  const safeLabel=String(label).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');return '<button type="button" class="sheetAction' + (danger ? ' dangerText' : '') + '" data-onclick="closeActionSheet();' + onclick + '">' + safeLabel + '</button>';
}
document.addEventListener('click', event => {
  const dialog = document.getElementById('actionSheet');
  if (dialog && dialog.open && event.target === dialog) closeActionSheet();
});

/* Folha com alça arrasta de verdade e fluido: acompanha o dedo quadro a
   quadro (rAF), fecha por distância ou velocidade com animação de saída e
   volta suave se soltar antes. A zona de arraste é a alça (alta, não só o
   tracinho) mais o título/cabeçalho; no toque, touch-action:none nessas
   zonas impede a rolagem do navegador de roubar o gesto. Vale para a folha
   de ações e para o seletor de exercício, mesmo padrão visual. */
function makeSheetDraggable(sheet, zones, close) {
  if (!sheet || sheet.dataset.dragReady) return;
  const targets = (Array.isArray(zones) ? zones : [zones]).filter(Boolean);
  if (!targets.length) return;
  sheet.dataset.dragReady = 'true';
  let startY = null, deltaY = 0, pointerId = null, frame = 0;
  let lastY = 0, lastTime = 0, velocity = 0, moved = false;
  const apply = () => {
    frame = 0;
    sheet.style.transform = deltaY > 0 ? 'translateY(' + deltaY + 'px)' : '';
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(apply); };
  const onMove = event => {
    if (startY === null || event.pointerId !== pointerId) return;
    const now = performance.now();
    if (now > lastTime) velocity = (event.clientY - lastY) / (now - lastTime);
    lastY = event.clientY; lastTime = now;
    deltaY = Math.max(0, event.clientY - startY);
    if (deltaY > 6) moved = true;
    schedule();
  };
  const finish = event => {
    if (startY === null || (event && event.pointerId !== pointerId)) return;
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', finish);
    document.removeEventListener('pointercancel', finish);
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    const shouldClose = deltaY > 72 || (deltaY > 24 && velocity > 0.45);
    const wasDrag = moved;
    startY = null; pointerId = null; moved = false;
    sheet.classList.remove('sheetDragging');
    if (wasDrag) {
      const suppress = clickEvent => { clickEvent.stopPropagation(); clickEvent.preventDefault(); };
      document.addEventListener('click', suppress, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', suppress, { capture: true }), 350);
    }
    if (shouldClose) {
      sheet.style.transform = 'translateY(' + (sheet.offsetHeight + 24) + 'px)';
      setTimeout(() => { sheet.style.transform = ''; close(); }, 210);
    } else {
      sheet.style.transform = '';
    }
    deltaY = 0; velocity = 0;
  };
  targets.forEach(zone => {
    zone.addEventListener('pointerdown', event => {
      if (event.button !== undefined && event.button !== 0) return;
      if (event.target.closest('button, input, select, textarea, a')) return;
      startY = event.clientY; deltaY = 0; pointerId = event.pointerId;
      lastY = event.clientY; lastTime = performance.now(); velocity = 0; moved = false;
      sheet.classList.add('sheetDragging');
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', finish);
      document.addEventListener('pointercancel', finish);
      event.preventDefault();
    });
  });
}
document.addEventListener('DOMContentLoaded', () => {
  const actionSheet = document.getElementById('actionSheet');
  if (actionSheet) {
    makeSheetDraggable(actionSheet, [actionSheet.querySelector('.sheetHandle'), document.getElementById('actionSheetTitle')], closeActionSheet);
  }
  const picker = document.getElementById('exercisePicker');
  const pickerSheet = picker?.querySelector('.sheet');
  if (pickerSheet) {
    makeSheetDraggable(pickerSheet, [pickerSheet.querySelector('.sheetHandle'), pickerSheet.querySelector('.sheetHeader')], () => closeExercisePicker());
  }
});

/* Delegação de eventos: substitui handlers inline para permitir CSP sem
   'unsafe-inline'. Só executa chamadas simples a funções globais com
   argumentos literais, event ou this; qualquer outra coisa é ignorada. */
function runDelegated(code, el, event) {
  const statements = String(code).split(';').map(s => s.trim()).filter(Boolean);
  for (const stmt of statements) {
    const ifMatch = stmt.match(/^if\((.+)\)\s*(.+)$/);
    if (ifMatch) {
      const cond = ifMatch[1];
      let ok = false;
      if (cond === "event.key==='Enter'&&event.target===this") ok = event.key === 'Enter' && event.target === el;
      else if (cond.startsWith("!event.target.closest(")) {
        const sel = cond.match(/closest\('([^']+)'\)/)?.[1];
        ok = sel ? !event.target.closest(sel) : false;
      } else if (cond === 'event.target===this') ok = event.target === el;
      if (ok) runDelegated(ifMatch[2], el, event);
      continue;
    }
    const assign = stmt.match(/^(workout|editingSession)\.exercises\[(\d+)\]\.sets\[(\d+)\]\.(weight|reps)=this\.value$/);
    if (assign) {
      const root = window[assign[1]] || (assign[1] === 'workout' ? (typeof workout !== 'undefined' ? workout : null) : (typeof editingSession !== 'undefined' ? editingSession : null));
      if (root) root.exercises[+assign[2]].sets[+assign[3]][assign[4]] = el.value;
      continue;
    }
    const closeMatch = stmt.match(/^document\.getElementById\('([^']+)'\)\.close\(\)$/);
    if (closeMatch) { document.getElementById(closeMatch[1])?.close(); continue; }
    const call = stmt.match(/^([A-Za-z_$][\w$]*)\((.*)\)$/s);
    if (!call) continue;
    const fn = window[call[1]];
    if (typeof fn !== 'function') continue;
    const rawArgs = call[2].trim();
    const args = [];
    if (rawArgs) {
      const parts = rawArgs.startsWith('{') ? [rawArgs] : (rawArgs.match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|[^,]+/g) || []);
      for (const part of parts) {
        const a = part.trim();
        if (a === 'event') args.push(event);
        else if (a === 'this') args.push(el);
        else if (/^-?\d+(\.\d+)?$/.test(a)) args.push(Number(a));
        else if (/^'.*'$/.test(a) || /^".*"$/.test(a)) args.push(a.slice(1, -1).replace(/\\'/g, "'").replace(/\\"/g, '"'));
        else if (a.startsWith("this.closest(")) { const m=a.match(/closest\('([^']+)'\)\.dataset\.(\w+)/); args.push(m ? el.closest(m[1])?.dataset[m[2]] : undefined); }
        else if (a.startsWith('{')) { const obj={}; for (const kv of a.slice(1,-1).split(',')) { const [k,v]=kv.split(':').map(x=>x.trim()); obj[k]=/^'.*'$/.test(v)?v.slice(1,-1):Number(v); } args.push(obj); }
        else if (a === 'true') args.push(true);
        else if (a === 'false') args.push(false);
        else args.push(undefined);
      }
    }
    fn.call(el, ...args);
  }
}
for (const type of ['click', 'change', 'input', 'keydown', 'pointerdown']) {
  document.addEventListener(type, event => {
    const el = event.target.closest?.('[data-on' + type + ']');
    if (el) runDelegated(el.getAttribute('data-on' + type), el, event);
  });
}
