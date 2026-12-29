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
    field.autocomplete=options.autocomplete||'off';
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
  return '<button type="button" class="sheetAction' + (danger ? ' dangerText' : '') + '" onclick="closeActionSheet();' + onclick + '">' + label + '</button>';
}
document.addEventListener('click', event => {
  const dialog = document.getElementById('actionSheet');
  if (dialog && dialog.open && event.target === dialog) closeActionSheet();
});

/* Folha com alça arrasta de verdade: puxar para baixo além do limiar fecha;
   soltar antes volta para o lugar. Vale para a folha de ações e para o
   seletor de exercício, que compartilham o mesmo padrão visual. */
function makeSheetDraggable(sheet, handle, close) {
  if (!sheet || !handle || handle.dataset.dragReady) return;
  handle.dataset.dragReady = 'true';
  let startY = null, deltaY = 0, pointerId = null;
  handle.addEventListener('pointerdown', event => {
    if (event.button !== undefined && event.button !== 0) return;
    startY = event.clientY; deltaY = 0; pointerId = event.pointerId;
    sheet.classList.add('sheetDragging');
    try { handle.setPointerCapture(pointerId); } catch {}
  });
  handle.addEventListener('pointermove', event => {
    if (startY === null || event.pointerId !== pointerId) return;
    deltaY = Math.max(0, event.clientY - startY);
    sheet.style.transform = 'translateY(' + deltaY + 'px)';
  });
  const finish = event => {
    if (startY === null || (event && event.pointerId !== pointerId)) return;
    const shouldClose = deltaY > 72;
    startY = null; pointerId = null;
    sheet.classList.remove('sheetDragging');
    if (shouldClose) {
      sheet.style.transform = '';
      close();
    } else {
      sheet.style.transform = '';
    }
    deltaY = 0;
  };
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
}
document.addEventListener('DOMContentLoaded', () => {
  const actionSheet = document.getElementById('actionSheet');
  if (actionSheet) {
    makeSheetDraggable(actionSheet, actionSheet.querySelector('.sheetHandle'), closeActionSheet);
    makeSheetDraggable(actionSheet, document.getElementById('actionSheetTitle'), closeActionSheet);
  }
  const picker = document.getElementById('exercisePicker');
  const pickerSheet = picker?.querySelector('.sheet');
  if (pickerSheet) {
    makeSheetDraggable(pickerSheet, pickerSheet.querySelector('.sheetHandle'), () => closeExercisePicker());
    makeSheetDraggable(pickerSheet, pickerSheet.querySelector('.sheetHeader'), () => closeExercisePicker());
  }
});
