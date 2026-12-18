/* Persistência local, migração e modelo de dados */
const KEY='meuTreinoDataV2',THEME='meuTreinoTheme',DRAFT_KEY='meuTreinoWorkoutDraftV1';
function getCachedCloudUserId(){try{const session=JSON.parse(localStorage.getItem('meu-treino-auth-v1')||'null');const id=session?.user?.id;return typeof id==='string'&&id.length>=20?id:null}catch{return null}}
const CACHED_ACCOUNT_ID=getCachedCloudUserId();
const CLOUD_LAST_USER_KEY='meuTreinoCloudLastUserV1';
const CACHED_ACCOUNT_CAN_ADOPT_LEGACY=!localStorage.getItem(CLOUD_LAST_USER_KEY)||localStorage.getItem(CLOUD_LAST_USER_KEY)===CACHED_ACCOUNT_ID;
const INITIAL_DATA_KEY=CACHED_ACCOUNT_ID?KEY+':'+CACHED_ACCOUNT_ID:KEY;
const INITIAL_LEGACY_KEY=CACHED_ACCOUNT_ID&&CACHED_ACCOUNT_CAN_ADOPT_LEGACY?KEY:null;

function parseStoredData(raw,storageKey){if(!raw)return null;try{const parsed=JSON.parse(raw);return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:null}catch{try{localStorage.setItem(storageKey+':corrompido',raw)}catch{}return null}}
let db=parseStoredData(localStorage.getItem(INITIAL_DATA_KEY),INITIAL_DATA_KEY)||(INITIAL_LEGACY_KEY?parseStoredData(localStorage.getItem(INITIAL_LEGACY_KEY),INITIAL_LEGACY_KEY):null);
if(!db){let old=parseStoredData(localStorage.getItem('meuTreinoDataV1'),'meuTreinoDataV1');db={routines:Array.isArray(old?.routines)?old.routines:[],sessions:Array.isArray(old?.sessions)?old.sessions:[],activities:[],weights:{}}}
db.routines=Array.isArray(db.routines)?db.routines:[];
db.sessions=Array.isArray(db.sessions)?db.sessions:[];
db.weights=db.weights&&typeof db.weights==='object'&&!Array.isArray(db.weights)?db.weights:{};
db.activities=Array.isArray(db.activities)?db.activities:[];
db.exercises=Array.isArray(db.exercises)?db.exercises:[];
const DEFAULT_ACTIVITY_CATALOG=['Corrida','Caminhada','Bicicleta','Natação','Elíptico','Escada','Remo','Tênis','Beach tennis','Futebol'];
function normalizeActivityCatalog(catalog,activityRecords=[]){
  const result=[],seen=new Set();
  const add=entry=>{
    const name=String(typeof entry==='string'?entry:entry?.name||'').trim();
    if(!name)return;
    const key=name.toLocaleLowerCase('pt-BR');
    if(seen.has(key))return;
    seen.add(key);
    const source=entry&&typeof entry==='object'?entry:{};
    result.push({id:Number.isSafeInteger(Number(source.id))&&Number(source.id)>0?Number(source.id):Date.now()+result.length,name,createdAt:source.createdAt||new Date().toISOString()});
  };
  if(Array.isArray(catalog))catalog.forEach(add);
  else DEFAULT_ACTIVITY_CATALOG.forEach(add);
  (Array.isArray(activityRecords)?activityRecords:[]).forEach(item=>add(item?.type));
  return result;
}
db.activityCatalog=normalizeActivityCatalog(db.activityCatalog,db.activities);
let legacyExerciseIds={};
const exerciseKey=name=>String(name||'').trim().toLocaleLowerCase('pt-BR');
const catalogByName=new Map(db.exercises.map(e=>[exerciseKey(e.name),e]));
db.routines.forEach(r=>{r.exercises=r.exercises||[];r.exercises.forEach(e=>{if(!e.id)e.id=Date.now()+Math.floor(Math.random()*100000);if(!e.notes)e.notes='';let key=exerciseKey(e.name),global=catalogByName.get(key);if(!global){global={id:e.id,name:String(e.name||'').trim(),notes:e.notes||'',createdAt:new Date().toISOString()};db.exercises.push(global);catalogByName.set(key,global)}else if(!global.notes&&e.notes){global.notes=e.notes}legacyExerciseIds[e.id]=global.id;e.id=global.id;delete e.notes;delete e.favorite})});
db.exercises.forEach(e=>{if(!e.id)e.id=Date.now()+Math.floor(Math.random()*100000);e.name=String(e.name||'').trim()});
db.sessions.forEach(s=>{s.exercises.forEach(e=>{let r=db.routines.find(r=>r.id===s.routineId)||db.routines.find(r=>r.name===s.routineName);let match=r?.exercises.find(x=>exerciseKey(x.name)===exerciseKey(e.name));if(e.exerciseId&&legacyExerciseIds[e.exerciseId])e.exerciseId=legacyExerciseIds[e.exerciseId];if(match)e.exerciseId=match.id;else if(!e.exerciseId){let global=catalogByName.get(exerciseKey(e.name));if(global)e.exerciseId=global.id}});if(!s.routineId){let r=db.routines.find(x=>x.name===s.routineName);if(r)s.routineId=r.id}if(!s.startedAt)s.startedAt=s.date||new Date(Number(s.id)||Date.now()).toISOString();s.date=s.startedAt});
let currentRoutine=null,workout=null;
function saveDB(){const serialized=JSON.stringify(db),hasActiveCachedAccount=CACHED_ACCOUNT_ID&&localStorage.getItem(CLOUD_LAST_USER_KEY)===CACHED_ACCOUNT_ID,storageKey=window.MeutreinoCloud?.dataKey?.()||(hasActiveCachedAccount?KEY+':'+CACHED_ACCOUNT_ID:KEY);localStorage.setItem(storageKey,serialized);window.MeutreinoCloud?.queueSave?.()}
const {parseDecimalInput,formatDecimalInput,esc,localDate,dateLabel,stampLabel}=window.MeuTreinoCore;
function workoutDraftStorageKey(){return window.MeutreinoCloud?.draftKey?.()||(CACHED_ACCOUNT_ID?DRAFT_KEY+':'+CACHED_ACCOUNT_ID:DRAFT_KEY)}
function toast(t){let e=document.createElement('div');e.className='toast';e.textContent=t;document.body.append(e);setTimeout(()=>e.remove(),1800)}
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
/* Navegação e fichas de treino */
let currentPage='login';
function showPage(p,fromPopState=false){
  const target=document.getElementById('page-'+p);
  if(!target)return;
  const changed=p!==currentPage;
  if(changed&&!fromPopState)history.pushState({meuTreinoPage:p},'',location.href);
  currentPage=p;
  const settingsButton=document.getElementById('settingsBtn');
  if(settingsButton){settingsButton.classList.toggle('hidden',p==='login');if(p==='settings')settingsButton.setAttribute('aria-current','page');else settingsButton.removeAttribute('aria-current')}
  document.getElementById('appNavigation')?.classList.toggle('hidden',p==='login');
  ['login','home','exercises','routine','workout','weight','analysis','edit-session','catalog','activity-catalog','settings'].forEach(name=>{
    const section=document.getElementById('page-'+name);
    if(section)section.classList.toggle('hidden',name!==p);
  });
  document.getElementById('tab-home').classList.toggle('active',p==='home');
  document.getElementById('tab-exercises').classList.toggle('active',['exercises','routine','workout','analysis','edit-session','catalog','activity-catalog'].includes(p));
  document.getElementById('tab-weight').classList.toggle('active',p==='weight');

  if(p==='home'){
    renderTrainingDays();
    drawChart('dashboardWeightChart');
    renderActiveWorkoutShortcut();
  }else if(p==='exercises'){
    renderActiveWorkoutShortcut();
    renderRoutines();
    renderCatalogCount();
  }else if(p==='routine'){
    renderRoutine();
  }else if(p==='catalog'){
    renderCatalog();
  }else if(p==='activity-catalog'){
    renderActivityCatalog();
  }else if(p==='weight'){
    setToday();
    renderWeight();
  }else if(p==='analysis'){
    renderAnalysis();
  }

  if(changed&&!fromPopState)window.scrollTo({top:0,behavior:'instant'});
}
history.replaceState({meuTreinoPage:'login'},'',location.href);
window.addEventListener('popstate',event=>{
  const previous=event.state&&event.state.meuTreinoPage;
  const authenticated=Boolean(window.MeutreinoCloud?.user);
  if(!authenticated){
    showPage('login',true);
    history.replaceState({meuTreinoPage:'login'},'',location.href);
    return;
  }
  showPage(previous==='login'?'home':(previous||'home'),true);
});
async function createRoutine(){const n=await appPrompt('Criar ficha',{label:'Nome da ficha',placeholder:'Ex.: Treino A'});if(!n?.trim())return;let r={id:Date.now(),name:n.trim(),exercises:[],archived:false};db.routines.push(r);saveDB();openRoutine(r.id)}
function renderCatalogCount(){let el=document.getElementById('catalogCount');if(el)el.textContent=db.exercises.length}
function renderRoutines(){let el=document.getElementById('routines'),active=db.routines.filter(r=>!r.archived),arch=db.routines.filter(r=>r.archived);if(!active.length){el.innerHTML='<div class="empty">Nenhuma ficha ativa. Toque em “Criar ficha”.</div>'}else{el.innerHTML=active.map(r=>`<div class="panel routineCard" data-routine-id="${r.id}"><div class="row"><span class="routineCardGrip" role="button" tabindex="0" aria-label="Reordenar ficha ${esc(r.name)}" title="Segure e arraste para mudar a ordem" onpointerdown="startRoutineDrag(event,${r.id})" onkeydown="moveRoutineByKeyboard(event,${r.id})"><span aria-hidden="true">⠿</span></span><div class="grow"><b>${esc(r.name)}</b><div class="muted small">${r.exercises.length} exercício(s) · ${db.sessions.filter(s=>s.routineId===r.id).length} treino(s)</div></div><button onclick="openRoutine(${r.id})">Abrir</button></div><div class="row top routineActionsToggleRow"><button type="button" class="secondary routineActionsToggle" id="routineActionsToggle-${r.id}" aria-expanded="false" aria-controls="routineActions-${r.id}" onclick="toggleRoutineActions(${r.id})">Ações</button></div><div class="row top routineActions hidden" id="routineActions-${r.id}"><button class="secondary" onclick="duplicateRoutine(${r.id})">Duplicar</button><button class="secondary" onclick="archiveRoutine(${r.id})">Arquivar</button><button class="danger" onclick="deleteRoutine(${r.id})">Excluir</button></div></div>`).join('')}let ae=document.getElementById('archivedRoutines');ae.innerHTML=arch.length?`<div class="panel"><b>Fichas arquivadas (${arch.length})</b>${arch.map(r=>`<div class="item"><div class="row"><span class="grow">${esc(r.name)}</span><button class="secondary" onclick="restoreRoutine(${r.id})">Restaurar</button></div><div class="row top routineActions"><button class="danger" onclick="deleteRoutine(${r.id})">Excluir</button></div></div>`).join('')}</div>`:'';}
let routineCardDrag=null;
function moveRoutineByKeyboard(event,id){
  if(!['ArrowUp','ArrowDown'].includes(event.key))return;
  event.preventDefault();
  const active=db.routines.filter(r=>!r.archived),from=active.findIndex(r=>r.id===id);
  const to=from+(event.key==='ArrowUp'?-1:1);
  if(from<0||to<0||to>=active.length)return;
  const [routine]=active.splice(from,1);
  active.splice(to,0,routine);
  db.routines=[...active,...db.routines.filter(r=>r.archived)];
  saveDB();renderRoutines();
  document.querySelector('#routines [data-routine-id="'+id+'"] .routineCardGrip')?.focus();
}
function animateRoutineCardReflow(list,before){
  [...list.querySelectorAll('.routineCard')].forEach(node=>{
    const previous=before.get(node);
    if(!previous)return;
    const next=node.getBoundingClientRect(),delta=previous.top-next.top;
    if(Math.abs(delta)<1)return;
    node.animate([{transform:'translateY('+delta+'px)'},{transform:'translateY(0)'}],{duration:230,easing:'cubic-bezier(.2,.75,.25,1)'});
  });
}
function startRoutineDrag(event,id){
  if(event.button!==undefined&&event.button!==0||routineCardDrag)return;
  const handle=event.currentTarget,item=handle.closest('.routineCard'),list=document.getElementById('routines');
  if(!item||!list||item.parentElement!==list)return;
  event.preventDefault();
  const rect=item.getBoundingClientRect(),ghost=item.cloneNode(true);
  ghost.classList.add('routineCardGhost');
  ghost.setAttribute('aria-hidden','true');
  ghost.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  Object.assign(ghost.style,{width:rect.width+'px',left:rect.left+'px',top:rect.top+'px',height:rect.height+'px'});
  document.body.appendChild(ghost);
  item.classList.add('routineCardDragging');
  try{handle.setPointerCapture(event.pointerId)}catch{}
  routineCardDrag={item,ghost,list,pointerId:event.pointerId,startY:event.clientY,moved:false,originalOrder:[...list.querySelectorAll('.routineCard')].map(node=>Number(node.dataset.routineId))};
  const drag=routineCardDrag;
  const move=e=>{
    if(!routineCardDrag||e.pointerId!==drag.pointerId)return;
    const delta=e.clientY-drag.startY;
    if(Math.abs(delta)>4)drag.moved=true;
    drag.ghost.style.transform='translate3d(0,'+delta+'px,0) scale(1.025)';
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.routineCard');
    if(target&&target!==drag.item&&target.parentElement===drag.list){
      const bounds=target.getBoundingClientRect(),before=e.clientY<bounds.top+bounds.height/2;
      const shouldMove=before?drag.item.nextElementSibling!==target:target.nextElementSibling!==drag.item;
      if(shouldMove){
        const positions=new Map([...drag.list.querySelectorAll('.routineCard')].filter(node=>node!==drag.item).map(node=>[node,node.getBoundingClientRect()]));
        if(before)drag.list.insertBefore(drag.item,target);
        else drag.list.insertBefore(drag.item,target.nextElementSibling);
        animateRoutineCardReflow(drag.list,positions);
      }
    }
    const edge=72;
    if(e.clientY<edge)window.scrollBy({top:-Math.max(5,(edge-e.clientY)*.22),behavior:'auto'});
    else if(e.clientY>window.innerHeight-edge)window.scrollBy({top:Math.max(5,(e.clientY-(window.innerHeight-edge))*.22),behavior:'auto'});
  };
  const cleanup=()=>{
    document.removeEventListener('pointermove',move);
    document.removeEventListener('pointerup',finish);
    document.removeEventListener('pointercancel',cancel);
    try{if(handle.hasPointerCapture(drag.pointerId))handle.releasePointerCapture(drag.pointerId)}catch{}
    drag.ghost.remove();
    drag.item.classList.remove('routineCardDragging');
    routineCardDrag=null;
  };
  const finish=e=>{
    if(e&&e.pointerId!==drag.pointerId)return;
    const finalIds=[...drag.list.querySelectorAll('.routineCard')].map(node=>Number(node.dataset.routineId));
    const changed=finalIds.some((routineId,index)=>routineId!==drag.originalOrder[index]);
    cleanup();
    if(changed){
      const byId=new Map(db.routines.filter(r=>!r.archived).map(r=>[Number(r.id),r]));
      const active=finalIds.map(routineId=>byId.get(routineId)).filter(Boolean);
      db.routines=[...active,...db.routines.filter(r=>r.archived)];
      saveDB();renderRoutines();
      toast('Ordem das fichas atualizada');
    }
    if(drag.moved&&navigator.vibrate)navigator.vibrate(12);
  };
  const cancel=e=>{
    if(e&&e.pointerId!==drag.pointerId)return;
    const byId=new Map([...drag.list.querySelectorAll('.routineCard')].map(node=>[Number(node.dataset.routineId),node]));
    drag.originalOrder.forEach(routineId=>{const node=byId.get(routineId);if(node)drag.list.appendChild(node)});
    cleanup();
  };
  document.addEventListener('pointermove',move,{passive:true});
  document.addEventListener('pointerup',finish);
  document.addEventListener('pointercancel',cancel);
}
function duplicateRoutine(id){let src=db.routines.find(r=>r.id===id);if(!src)return;let copy=JSON.parse(JSON.stringify(src));copy.id=Date.now();copy.name=src.name+' (cópia)';copy.archived=false;copy.exercises=copy.exercises.map((e,i)=>({...e,id:Date.now()+i+1}));db.routines.push(copy);saveDB();renderRoutines();toast('Ficha duplicada')}
function toggleRoutineActions(id){const actions=document.getElementById('routineActions-'+id),toggle=document.getElementById('routineActionsToggle-'+id);if(!actions||!toggle)return;const expanded=!actions.classList.toggle('hidden');toggle.setAttribute('aria-expanded',String(expanded))}
async function archiveRoutine(id){let r=db.routines.find(x=>x.id===id);if(!r||!await appConfirm('Arquivar ficha?',{message:'O histórico de treinos desta ficha será preservado.',confirmText:'Arquivar'}))return;r.archived=true;saveDB();renderRoutines()}
function restoreRoutine(id){let r=db.routines.find(x=>x.id===id);if(r){r.archived=false;saveDB();renderRoutines()}}
async function deleteRoutine(id){let r=db.routines.find(x=>x.id===id);if(!r)return;let count=db.sessions.filter(s=>s.routineId===id).length;let detail=count?`Também serão excluídos ${count} treino(s) do histórico desta ficha.`:'Esta ficha não tem treinos registrados.';if(!await appConfirm('Excluir ficha definitivamente?',{message:`Excluir “${r.name}”? ${detail} Esta ação não pode ser desfeita.`,confirmText:'Excluir',tone:'danger'}))return;recordHistorySnapshot('Antes de excluir a ficha '+r.name);db.routines=db.routines.filter(x=>x.id!==id);db.sessions=db.sessions.filter(s=>s.routineId!==id);if(currentRoutine?.id===id){currentRoutine=null;showPage('exercises')}saveDB();renderRoutines();toast('Ficha excluída')}
function renderTrainingDays(){const today=new Date();today.setHours(12,0,0,0);const start=new Date(today);start.setDate(today.getDate()-today.getDay()-14);const gymDates=new Set(db.sessions.map(s=>localDate(new Date(s.startedAt))));const activityDates=new Set((db.activities||[]).map(a=>a.date));const days=[];for(let i=0;i<21;i++){const d=new Date(start);d.setDate(start.getDate()+i);const future=d>today,key=localDate(d),gym=!future&&gymDates.has(key),other=!future&&activityDates.has(key);days.push({key,day:d.getDate(),gym,other,today:key===localDate(today),future})}document.getElementById('daysTrainedCount').textContent=days.filter(d=>d.gym||d.other).length+' dias';document.getElementById('trainingDays').innerHTML=days.map(d=>{const cls=d.gym&&d.other?'bothActivities':d.gym?'trained':d.other?'otherActivity':'';const label=d.gym&&d.other?'academia e cardio/esporte':d.gym?'academia':d.other?'cardio/esporte':'sem atividade';return `<button type="button" class="dayCell ${cls} ${d.today?'today':''} ${d.future?'future':''}" title="${d.key} · ${d.future?'data futura':label}" aria-label="${d.key} · ${label}" onclick="openDaySummary('${d.key}')" ${d.future?'disabled':''}>${d.day}</button>`}).join('')}
function openDaySummary(date){
  const dialog=document.getElementById('daySummaryDialog');
  const title=document.getElementById('daySummaryTitle');
  const content=document.getElementById('daySummaryContent');
  if(!dialog||!title||!content)return;
  const day=new Date(date+'T12:00:00');
  title.textContent=day.toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'long'});
  const sessions=db.sessions.filter(s=>localDate(new Date(s.startedAt))===date).sort((a,b)=>a.startedAt.localeCompare(b.startedAt));
  const activities=(db.activities||[]).filter(a=>a.date===date).sort((a,b)=>(a.id||0)-(b.id||0));
  const parts=[];
  sessions.forEach(session=>{
    const completed=session.exercises.filter(ex=>ex.sets&&ex.sets.length);
    parts.push(`<article class="daySummaryEntry"><div class="daySummaryEntryHead"><b>Academia · ${esc(session.routineName||'Treino')}</b><span class="pill">${completed.length} exercício(s)</span></div><div class="muted small">${new Date(session.startedAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</div>${completed.length?'<ul>'+completed.map(ex=>'<li>'+esc(ex.name)+' · '+ex.sets.length+' série(s)</li>').join('')+'</ul>':'<div class="muted small top">Sem exercícios registrados.</div>'}</article>`);
  });
  activities.forEach(activity=>{
    const details=[activity.duration?activity.duration+' min':null,activity.distance!==null&&activity.distance!==undefined?activity.distance+' km':null,activity.calories!==null&&activity.calories!==undefined?activity.calories+' kcal':null].filter(Boolean).join(' · ');
    parts.push(`<article class="daySummaryEntry"><div class="daySummaryEntryHead"><b>${esc(activity.type)}</b><span class="pill">Cardio / esporte</span></div>${details?'<div class="muted small">'+esc(details)+'</div>':''}${activity.notes?'<div class="note">'+esc(activity.notes)+'</div>':''}</article>`);
  });
  content.innerHTML=parts.length?parts.join(''):'<div class="empty">Nenhuma atividade registrada neste dia.</div>';
  dialog.showModal();
}
function openRoutine(id){currentRoutine=db.routines.find(r=>r.id===id);showPage('routine')}
async function editRoutineName(){let n=await appPrompt('Renomear ficha',{label:'Nome da ficha',value:currentRoutine.name});if(n?.trim()){currentRoutine.name=n.trim();saveDB();renderRoutine()}}
let routineExerciseDrag=null;
function renderRoutine(){
  if(!currentRoutine)return;
  document.getElementById('routineTitle').textContent=currentRoutine.name;
  const exercises=document.getElementById('routineExercises');
  exercises.innerHTML=currentRoutine.exercises.length
    ?currentRoutine.exercises.map((exercise,index)=>'<div class="item routineExerciseItem" data-exercise-id="'+esc(exercise.id)+'"><div class="row"><span class="routineExerciseGrip" role="button" tabindex="0" aria-label="Reordenar '+esc(exercise.name)+'" title="Segure e arraste para mudar a ordem" onpointerdown="startRoutineExerciseDrag(event)" onkeydown="moveRoutineExerciseByKeyboard(event,'+index+')"><span aria-hidden="true">⠿</span></span><span class="grow routineExerciseName"><b>'+esc(exercise.name)+'</b></span><span class="routineExercisePosition">'+(index+1)+'</span><button class="danger" aria-label="Remover '+esc(exercise.name)+'" onclick="removeRoutineExercise('+index+')">×</button></div></div>').join('')
    :'<div class="empty">Selecione exercícios do catálogo para montar esta ficha.</div>';
  renderRoutineCatalogOptions();
  renderRoutineHistory();
}
function moveRoutineExerciseByKeyboard(event,index){
  if(!['ArrowUp','ArrowDown'].includes(event.key))return;
  event.preventDefault();
  const to=index+(event.key==='ArrowUp'?-1:1);
  if(to<0||to>=currentRoutine.exercises.length)return;
  const [exercise]=currentRoutine.exercises.splice(index,1);
  currentRoutine.exercises.splice(to,0,exercise);
  saveDB();renderRoutine();
  document.querySelectorAll('.routineExerciseGrip')[to]?.focus();
}
function animateRoutineExerciseReflow(list,before){
  [...list.querySelectorAll('.routineExerciseItem')].forEach(node=>{
    const previous=before.get(node);
    if(!previous)return;
    const next=node.getBoundingClientRect(),delta=previous.top-next.top;
    if(Math.abs(delta)<1)return;
    node.animate([{transform:'translateY('+delta+'px)'},{transform:'translateY(0)'}],{duration:230,easing:'cubic-bezier(.2,.75,.25,1)'});
  });
}
function startRoutineExerciseDrag(event){
  if(event.button!==undefined&&event.button!==0||!currentRoutine||routineExerciseDrag)return;
  const handle=event.currentTarget,item=handle.closest('.routineExerciseItem'),list=item?.parentElement;
  if(!item||!list)return;
  event.preventDefault();
  const rect=item.getBoundingClientRect(),ghost=item.cloneNode(true);
  ghost.classList.add('routineExerciseGhost');
  Object.assign(ghost.style,{width:rect.width+'px',left:rect.left+'px',top:rect.top+'px',height:rect.height+'px'});
  document.body.appendChild(ghost);
  item.classList.add('routineExerciseDragging');
  try{handle.setPointerCapture(event.pointerId)}catch{}
  routineExerciseDrag={item,ghost,list,pointerId:event.pointerId,startY:event.clientY,lastY:event.clientY,moved:false,originalOrder:currentRoutine.exercises.map(ex=>ex.id)};
  const drag=routineExerciseDrag;
  const move=e=>{
    if(!routineExerciseDrag||e.pointerId!==drag.pointerId)return;
    const delta=e.clientY-drag.startY;
    if(Math.abs(delta)>4)drag.moved=true;
    drag.lastY=e.clientY;
    drag.ghost.style.transform='translate3d(0,'+delta+'px,0) scale(1.025)';
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.routineExerciseItem');
    if(target&&target!==drag.item&&target.parentElement===drag.list){
      const bounds=target.getBoundingClientRect(),before=e.clientY<bounds.top+bounds.height/2;
      const shouldMove=before?drag.item.nextElementSibling!==target:target.nextElementSibling!==drag.item;
      if(shouldMove){
        const positions=new Map([...drag.list.querySelectorAll('.routineExerciseItem')].filter(node=>node!==drag.item).map(node=>[node,node.getBoundingClientRect()]));
        if(before)drag.list.insertBefore(drag.item,target);
        else drag.list.insertBefore(drag.item,target.nextElementSibling);
        animateRoutineExerciseReflow(drag.list,positions);
      }
    }
    const edge=72;
    if(e.clientY<edge)window.scrollBy({top:-Math.max(5,(edge-e.clientY)*.22),behavior:'auto'});
    else if(e.clientY>window.innerHeight-edge)window.scrollBy({top:Math.max(5,(e.clientY-(window.innerHeight-edge))*.22),behavior:'auto'});
  };
  const cleanup=()=>{
    document.removeEventListener('pointermove',move);
    document.removeEventListener('pointerup',finish);
    document.removeEventListener('pointercancel',cancel);
    try{if(handle.hasPointerCapture(drag.pointerId))handle.releasePointerCapture(drag.pointerId)}catch{}
    drag.ghost.remove();
    drag.item.classList.remove('routineExerciseDragging');
    routineExerciseDrag=null;
  };
  const finish=e=>{
    if(e&&e.pointerId!==drag.pointerId)return;
    const finalIds=[...drag.list.querySelectorAll('.routineExerciseItem')].map(node=>Number(node.dataset.exerciseId));
    const changed=finalIds.some((id,index)=>id!==drag.originalOrder[index]);
    cleanup();
    if(changed){
      const byId=new Map(currentRoutine.exercises.map(ex=>[Number(ex.id),ex]));
      currentRoutine.exercises=finalIds.map(id=>byId.get(id)).filter(Boolean);
      saveDB();
      [...drag.list.querySelectorAll('.routineExerciseItem')].forEach((node,index)=>{
        node.querySelector('.routineExercisePosition').textContent=index+1;
        node.querySelector('.routineExerciseGrip').setAttribute('aria-label','Reordenar '+currentRoutine.exercises[index].name);
      });
      toast('Ordem dos exercícios atualizada');
    }
    if(drag.moved&&navigator.vibrate)navigator.vibrate(12);
  };
  const cancel=e=>{
    if(e&&e.pointerId!==drag.pointerId)return;
    const byId=new Map([...drag.list.querySelectorAll('.routineExerciseItem')].map(node=>[Number(node.dataset.exerciseId),node]));
    drag.originalOrder.forEach(id=>{const node=byId.get(Number(id));if(node)drag.list.appendChild(node)});
    cleanup();
  };
  document.addEventListener('pointermove',move,{passive:true});
  document.addEventListener('pointerup',finish);
  document.addEventListener('pointercancel',cancel);
}
function renderRoutineHistory(){
  if(!currentRoutine)return;
  const all=db.sessions
    .filter(session=>session.routineId===currentRoutine.id)
    .sort((a,b)=>(b.startedAt||b.date||'').localeCompare(a.startedAt||a.date||''));
  const range=initializeHistoryRange('routine');
  const list=range.invalid?[]:all.filter(session=>historyDateMatches(session.startedAt||session.date,range));
  const count=document.getElementById('routineSessionCount');
  count.textContent=list.length===all.length?all.length+(all.length===1?' treino':' treinos'):list.length+' de '+all.length+' treinos';
  const box=document.getElementById('routineHistory');
  box.innerHTML=range.invalid
    ?'<div class="empty">A data inicial deve ser anterior à data final.</div>'
    :list.length?list.map(session=>'<div class="item"><div class="row"><b class="grow">'+esc(session.routineName)+'</b><span class="pill">'+session.exercises.filter(exercise=>exercise.sets&&exercise.sets.length).length+' realizados</span></div><div class="dateMeta">'+esc(stampLabel(session.startedAt||session.date))+'</div><div class="row top"><button class="secondary" onclick="viewSession('+session.id+')">Relatório</button><button class="secondary grow" onclick="editSession('+session.id+')">Editar</button><button class="danger" onclick="deleteSession('+session.id+')">Excluir</button></div></div>').join('')
    :all.length?'<div class="empty">Nenhum treino no período selecionado. Ajuste as datas ou exiba todo o período.</div>':'<div class="empty">Ainda não há treinos registrados nesta ficha.</div>';
  box.scrollTop=0;
}
function initializeHistoryRange(scope){
  const wrapper=document.getElementById(scope+'HistoryFilters');
  const start=document.getElementById(scope+'HistoryStart');
  const end=document.getElementById(scope+'HistoryEnd');
  if(!wrapper||!start||!end)return {start:'',end:'',invalid:false};
  if(wrapper.dataset.initialized!=='true'){
    const today=localDate();
    const from=new Date(today+'T12:00:00');
    from.setDate(from.getDate()-29);
    start.value=localDate(from);
    end.value=today;
    wrapper.dataset.initialized='true';
  }
  return {start:start.value,end:end.value,invalid:Boolean(start.value&&end.value&&start.value>end.value)};
}
function historyDateMatches(value,range){
  if(!value)return false;
  let day=String(value).slice(0,10);
  if(String(value).includes('T')){
    const parsed=new Date(value);
    if(!Number.isNaN(parsed.getTime()))day=localDate(parsed);
  }
  return (!range.start||day>=range.start)&&(!range.end||day<=range.end);
}
function setHistoryRange(scope,preset){
  const start=document.getElementById(scope+'HistoryStart');
  const end=document.getElementById(scope+'HistoryEnd');
  const wrapper=document.getElementById(scope+'HistoryFilters');
  if(!start||!end||!wrapper)return;
  if(preset==='all'){
    start.value='';
    end.value='';
  }else{
    const today=localDate();
    const from=new Date(today+'T12:00:00');
    from.setDate(from.getDate()-29);
    start.value=localDate(from);
    end.value=today;
  }
  wrapper.dataset.initialized='true';
  if(scope==='activity')renderActivityHistory();
  else renderRoutineHistory();
}
/* Catálogo global de exercícios */
async function createCatalogExercise(){let n=await appPrompt('Cadastrar exercício',{label:'Nome do exercício'});if(!n?.trim())return;let name=n.trim();if(db.exercises.some(e=>exerciseKey(e.name)===exerciseKey(name))){toast('Este exercício já existe no catálogo');return}db.exercises.push({id:Date.now(),name,notes:'',createdAt:new Date().toISOString()});saveDB();renderCatalog();renderCatalogCount();if(currentRoutine)renderRoutine();toast('Exercício cadastrado no catálogo')}
async function editCatalogExercise(id){let e=db.exercises.find(x=>x.id===id);if(!e)return;let n=await appPrompt('Editar exercício',{label:'Nome do exercício',value:e.name});if(n===null)return;if(!n.trim()){await appAlert('Nome inválido','O nome do exercício não pode ficar vazio.');return}let name=n.trim();if(db.exercises.some(x=>x.id!==id&&exerciseKey(x.name)===exerciseKey(name))){toast('Já existe um exercício com esse nome');return}let notes=await appPrompt('Editar observações',{label:'Observações / configurações do exercício',value:e.notes||'',multiline:true,confirmText:'Salvar'});if(notes===null)return;let old=e.name;e.name=name;e.notes=notes.trim();db.routines.forEach(r=>r.exercises.forEach(x=>{if(x.id===id)x.name=name}));db.sessions.forEach(s=>s.exercises.forEach(x=>{if(x.exerciseId===id||(!x.exerciseId&&exerciseKey(x.name)===exerciseKey(old))){x.name=name;x.exerciseId=id}}));saveDB();renderCatalog();renderCatalogCount();if(currentRoutine)renderRoutine();toast('Exercício atualizado no catálogo e nas fichas')}
async function deleteCatalogExercise(id){let e=db.exercises.find(x=>x.id===id);if(!e)return;let used=db.routines.some(r=>r.exercises.some(x=>x.id===id))||db.sessions.some(s=>s.exercises.some(x=>x.exerciseId===id));if(used){await appAlert('Exercício em uso','Este exercício já está em uma ficha ou no histórico. Remova-o das fichas antes de excluir do catálogo. O histórico será preservado.');return}if(!await appConfirm('Excluir exercício do catálogo?',{message:`Excluir ${e.name} do catálogo?`,confirmText:'Excluir',tone:'danger'}))return;recordHistorySnapshot('Antes de excluir o exercício '+e.name);db.exercises=db.exercises.filter(x=>x.id!==id);saveDB();renderCatalog();renderCatalogCount();toast('Exercício excluído')}
function renderCatalog(){let list=document.getElementById('catalogList');if(!list)return;let q=exerciseKey(document.getElementById('catalogSearch')?.value||''),items=db.exercises.filter(e=>exerciseKey(e.name).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));let count=document.getElementById('catalogPageCount');if(count)count.textContent=items.length+' de '+db.exercises.length+' exercícios';list.innerHTML=items.length?items.map(e=>`<div class="item"><div class="row"><span class="grow"><b>${esc(e.name)}</b></span><button class="secondary" onclick="editCatalogExercise(${e.id})">Editar</button><button class="danger" onclick="deleteCatalogExercise(${e.id})">Excluir</button></div>${e.notes?`<div class="note">${esc(e.notes)}</div>`:''}</div>`).join(''):'<div class="empty">Nenhum exercício encontrado. Cadastre um novo.</div>'}
function renderRoutineCatalogOptions(){let select=document.getElementById('exerciseCatalogSelect');if(!select||!currentRoutine)return;let q=exerciseKey(document.getElementById('exerciseCatalogSearch')?.value||''),used=new Set(currentRoutine.exercises.map(e=>e.id)),items=db.exercises.filter(e=>!used.has(e.id)&&exerciseKey(e.name).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));select.innerHTML=items.length?items.map(e=>`<option value="${e.id}">${esc(e.name)}</option>`).join(''):'<option value="">Nenhum exercício disponível</option>';select.disabled=!items.length}

function renderAnalysisExerciseOptions(){
  const select=document.getElementById('evolutionExercise');
  if(!select)return;
  const previous=select.value;
  const available=db.exercises
    .filter(ex=>db.sessions.some(session=>session.exercises?.some(entry=>exerciseMatches(entry,ex)&&entry.sets?.length)))
    .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  select.innerHTML=available.map(ex=>`<option value="${esc(ex.id)}">${esc(ex.name)}</option>`).join('');
  if(available.some(ex=>String(ex.id)===previous))select.value=previous;
  else if(available.length)select.value=String(available[0].id);
}
function drawExerciseChart(){
  const select=document.getElementById('evolutionExercise');
  const box=document.getElementById('exerciseChart');
  if(!select||!box)return;
  const ex=db.exercises.find(item=>String(item.id)===String(select.value));
  if(!ex){box.innerHTML='<div class="empty">Ainda não há histórico de exercícios para exibir.</div>';return}
  const mode=document.getElementById('evolutionMode')?.value||'all';
  const sessions=db.sessions
    .filter(session=>session.exercises?.some(entry=>exerciseMatches(entry,ex)&&entry.sets?.length))
    .sort((a,b)=>a.startedAt.localeCompare(b.startedAt));
  const rows=[];
  sessions.forEach(session=>{
    const entry=session.exercises.find(item=>exerciseMatches(item,ex));
    if(!entry)return;
    const vals=[0,1,2].map(i=>{
      const set=entry.sets?.[i];
      return set&&Number(set.weight)>0?Number(set.weight):null;
    });
    const reps=[0,1,2].map(i=>Number(entry.sets?.[i]?.reps)||0);
    let avg=null;
    if(vals.some(value=>value!==null)){
      const pairs=vals.map((value,index)=>[value,reps[index]]).filter(pair=>pair[0]!==null);
      avg=mode==='weighted'
        ?pairs.reduce((sum,pair)=>sum+pair[0]*pair[1],0)/(pairs.reduce((sum,pair)=>sum+pair[1],0)||pairs.length)
        :pairs.reduce((sum,pair)=>sum+pair[0],0)/pairs.length;
    }
    rows.push({date:new Date(session.startedAt).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'}),vals,avg});
  });
  if(!rows.length){box.innerHTML='<div class="empty">Ainda não há registros deste exercício.</div>';return}
  const series=mode==='all'?[0,1,2]:mode==='avg'||mode==='weighted'?['avg']:[Number(mode)-1];
  const all=rows.flatMap(row=>series.map(key=>key==='avg'?row.avg:row.vals[key])).filter(value=>value!==null&&value!==undefined);
  if(!all.length){box.innerHTML='<div class="empty">Não há cargas preenchidas para este exercício.</div>';return}
  let min=Math.min(...all),max=Math.max(...all),pad=Math.max((max-min)*.18,.5);
  min=Math.max(0,min-pad);max+=pad;
  const H=250,axisWidth=48,L=10,R=16,T=18,B=42;
  const viewportWidth=Math.max(220,(box.clientWidth||640)-axisWidth);
  const dayStep=64;
  const W=Math.max(viewportWidth,L+(rows.length-1)*dayStep+R);
  const x=index=>rows.length===1?W/2:L+index*(W-L-R)/Math.max(1,rows.length-1);
  const y=value=>T+(max-value)*(H-T-B)/(max-min||1);
  const colors=['#2867e8','#16845b','#d97706'];
  const paths=series.map((key,index)=>{
    const points=rows.map((row,i)=>{
      const value=key==='avg'?row.avg:row.vals[key];
      return value==null?null:[x(i),y(value)];
    }).filter(Boolean);
    return points.length?'<polyline fill="none" stroke="'+colors[index]+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="'+points.map(point=>point.join(',')).join(' ')+'"/>':'';
  }).join('');
  const dots=series.map((key,index)=>rows.map((row,i)=>{
    const value=key==='avg'?row.avg:row.vals[key];
    return value==null?'':'<circle class="chartPoint" data-tooltip="'+row.date+' · '+formatDecimalInput(value.toFixed(1))+' kg" cx="'+x(i)+'" cy="'+y(value)+'" r="4" fill="'+colors[index]+'"></circle><circle class="chartHit" data-tooltip="'+row.date+' · '+formatDecimalInput(value.toFixed(1))+' kg" cx="'+x(i)+'" cy="'+y(value)+'" r="16" fill="transparent"></circle>';
  }).join('')).join('');
  const tickValues=[min,(min+max)/2,max];
  const yAxis=tickValues.map(value=>'<line x1="40" x2="47" y1="'+y(value)+'" y2="'+y(value)+'" stroke="var(--muted)"/><text x="37" y="'+(y(value)+4)+'" text-anchor="end" font-size="11" fill="var(--muted)">'+formatDecimalInput(value.toFixed(1))+'</text>').join('');
  const grid=tickValues.map(value=>'<line x1="0" x2="'+W+'" y1="'+y(value)+'" y2="'+y(value)+'" stroke="var(--line)"/>').join('');
  const labels=rows.map((row,index)=>'<text x="'+x(index)+'" y="'+(H-13)+'" text-anchor="middle" font-size="10" fill="var(--muted)">'+row.date+'</text>').join('');
  const legend=series.map((key,index)=>'<span class="chartLegendLine"><i style="background:'+colors[index]+'"></i>'+(key==='avg'?(mode==='weighted'?'Média ponderada':'Média simples'):'Série '+(key+1))+'</span>').join('');
  box.innerHTML='<div class="chartControls">'+legend+'</div><div class="exerciseChartLayout"><svg class="exerciseYAxis" width="'+axisWidth+'" height="'+H+'" viewBox="0 0 '+axisWidth+' '+H+'" aria-hidden="true">'+yAxis+'</svg><div class="exercisePlotScroll" role="region" tabindex="0" aria-label="Gráfico de cargas; role horizontalmente para consultar treinos anteriores"><svg width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Evolução das cargas de '+esc(ex.name)+'">'+grid+paths+dots+labels+'</svg></div></div><div class="note">Cargas em kg. Cada ponto representa um treino em que o exercício foi registrado.</div>';
  const plot=box.querySelector('.exercisePlotScroll');
  if(plot)plot.scrollLeft=plot.scrollWidth;
}

async function deleteSession(id){if(!await appConfirm('Excluir treino do histórico?',{message:'Esta ação não pode ser desfeita.',confirmText:'Excluir',tone:'danger'}))return;recordHistorySnapshot('Antes de excluir um treino do histórico');db.sessions=db.sessions.filter(s=>s.id!==id);saveDB();renderRoutine();renderRoutines();toast('Treino excluído')}
function addRoutineExercise(){let id=Number(document.getElementById('exerciseCatalogSelect')?.value);let source=db.exercises.find(e=>e.id===id);if(!source){toast('Selecione um exercício do catálogo');return}if(currentRoutine.exercises.some(e=>e.id===source.id)){toast('Esse exercício já está nesta ficha');return}currentRoutine.exercises.push({id:source.id,name:source.name});saveDB();renderRoutine();toast('Exercício adicionado à ficha')}
async function removeRoutineExercise(i){if(!await appConfirm('Remover exercício da ficha?',{message:'O exercício continuará no catálogo e o histórico será mantido.',confirmText:'Remover',tone:'danger'}))return;currentRoutine.exercises.splice(i,1);saveDB();renderRoutine()}
/* Registro de treinos e histórico por exercício */
let refMode='exercise';
function exerciseMatches(entry,ex){return (entry.exerciseId&&entry.exerciseId===ex.id)||exerciseKey(entry.name)===exerciseKey(ex.name)}
function exerciseHistory(ex){let sessions=db.sessions.filter(s=>s.exercises?.some(e=>exerciseMatches(e,ex))).sort((a,b)=>b.startedAt.localeCompare(a.startedAt));let history=sessions.map(session=>({session,entry:session.exercises.find(e=>exerciseMatches(e,ex))})).filter(x=>x.entry?.sets?.length);let previous=history[0]||null;let best=0,bestSession=null,totalSessions=history.length;history.forEach(({session,entry})=>(entry.sets||[]).forEach(set=>{let w=Number(set.weight)||0;if(w>best){best=w;bestSession=session}}));let previousVolume=previous?(previous.entry.sets||[]).reduce((sum,set)=>sum+(Number(set.weight)||0)*(Number(set.reps)||0),0):0;return {previous,best,bestSession,totalSessions,previousVolume}}

function openExerciseHistory(exerciseIndex){
  if(!workout)return;
  const activeExercise=workout.exercises[exerciseIndex];
  if(!activeExercise)return;
  const exercise=currentRoutine?.exercises.find(item=>String(item.id)===String(activeExercise.exerciseId))||activeExercise;
  const records=db.sessions
    .map(session=>({session,entry:session.exercises?.find(item=>exerciseMatches(item,exercise))}))
    .filter(item=>item.entry&&Array.isArray(item.entry.sets)&&item.entry.sets.length)
    .sort((a,b)=>String(b.session.startedAt||b.session.date||'').localeCompare(String(a.session.startedAt||a.session.date||'')));
  const dialog=document.getElementById('exerciseHistoryDialog');
  const title=document.getElementById('exerciseHistoryTitle');
  const content=document.getElementById('exerciseHistoryContent');
  if(!dialog||!title||!content)return;
  title.textContent='Histórico · '+activeExercise.name;
  content.innerHTML=records.length?records.map(({session,entry})=>{
    const date=session.startedAt||session.date;
    const routineName=session.routineName||db.routines.find(item=>String(item.id)===String(session.routineId))?.name||'Ficha removida';
    const sets=entry.sets.map((set,index)=>{
      const weight=formatDecimalInput(set.weight??0)||'0';
      const reps=String(set.reps??0);
      return '<div class="exerciseHistorySet"><span>Série '+(index+1)+'</span><strong>'+esc(weight)+' kg × '+esc(reps)+' reps</strong></div>';
    }).join('');
    return '<article class="exerciseHistorySession"><div class="exerciseHistorySessionHead"><strong class="exerciseHistoryDate">'+esc(date?stampLabel(date):'Data não informada')+'</strong><span class="exerciseHistoryRoutine">Ficha: '+esc(routineName)+'</span></div>'+sets+'</article>';
  }).join(''):'<div class="empty">Ainda não há histórico registrado para este exercício.</div>';
  dialog.showModal();
}
function sessionMatchesRoutine(session,routine){
  if(!session||!routine)return false;
  if(session.routineId!==undefined&&session.routineId!==null&&session.routineId!=='')return String(session.routineId)===String(routine.id);
  return exerciseKey(session.routineName)===exerciseKey(routine.name);
}
function previousExercise(ex){
  const sessions=db.sessions
    .filter(session=>refMode!=='routine'||sessionMatchesRoutine(session,currentRoutine))
    .sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
  for(const session of sessions){
    const entry=session.exercises?.find(item=>exerciseMatches(item,ex));
    if(entry&&Array.isArray(entry.sets)&&entry.sets.length)return {entry,session};
  }
  return null;
}
function persistWorkoutDraft(){if(!workout)return;try{localStorage.setItem(workoutDraftStorageKey(),JSON.stringify({workout,refMode,savedAt:new Date().toISOString()}));let el=document.getElementById('draftStatus');if(el)el.textContent='Rascunho salvo automaticamente · '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});renderActiveWorkoutShortcut()}catch(e){let el=document.getElementById('draftStatus');if(el)el.textContent='Não foi possível salvar automaticamente. Verifique o espaço disponível no aparelho.'}}
function clearWorkoutDraft(){localStorage.removeItem(workoutDraftStorageKey())}
let workoutPickerReturnFocus=null;
function quickStartWorkout(){
  const activeRoutines=db.routines.filter(r=>!r.archived);
  if(!activeRoutines.length){
    showPage('exercises');
    toast('Crie uma ficha para iniciar um treino');
    return;
  }
  openWorkoutPicker(activeRoutines);
}
function openWorkoutPicker(routines){
  const dialog=document.getElementById('workoutPickerDialog');
  const list=document.getElementById('workoutPickerList');
  if(!dialog||!list)return;
  workoutPickerReturnFocus=document.activeElement;
  list.innerHTML=routines.map(r=>{
    const sessions=db.sessions.filter(s=>s.routineId===r.id).length;
    return `<button type="button" class="routineChoice" data-routine-id="${esc(r.id)}">
      <span class="routineChoiceIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4M7 8v8M17 8v8M20 10v4M7 12h10"/></g></svg></span>
      <span class="routineChoiceText"><strong>${esc(r.name)}</strong><small>${(r.exercises||[]).length} exercício(s) · ${sessions} treino(s)</small></span>
      <svg class="routineChoiceArrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>`;
  }).join('');
  dialog.showModal();
  list.querySelector('.routineChoice')?.focus();
}
function closeWorkoutPicker(){
  const dialog=document.getElementById('workoutPickerDialog');
  if(dialog?.open)dialog.close();
}
function selectWorkoutRoutine(routineId){
  const selected=db.routines.find(r=>String(r.id)===String(routineId)&&!r.archived);
  closeWorkoutPicker();
  if(!selected){toast('Esta ficha não está mais disponível');return}
  if(!Array.isArray(selected.exercises)||!selected.exercises.length){
    currentRoutine=selected;
    showPage('routine');
    toast('Adicione exercícios à ficha antes de iniciar');
    return;
  }
  beginWorkout(selected);
}
document.getElementById('workoutPickerList').addEventListener('click',event=>{
  const choice=event.target.closest('[data-routine-id]');
  if(choice)selectWorkoutRoutine(choice.dataset.routineId);
});
document.getElementById('workoutPickerDialog').addEventListener('click',event=>{
  if(event.target===event.currentTarget)closeWorkoutPicker();
});
document.getElementById('workoutPickerDialog').addEventListener('close',()=>{
  const target=workoutPickerReturnFocus;
  workoutPickerReturnFocus=null;
  if(target?.isConnected&&!document.querySelector('dialog[open]'))target.focus({preventScroll:true});
});
function quickRegisterActivity(){
  showPage('exercises');
  document.getElementById('activityFormPanel')?.scrollIntoView({behavior:'smooth',block:'start'});
}
function quickRegisterWeight(){
  showPage('weight');
  document.getElementById('weightValue')?.focus({preventScroll:true});
}
let pendingWorkoutRoutine=null;
let workoutDraftResumePromptHandled=false;
function readSavedWorkoutDraft(){
  const raw=localStorage.getItem(workoutDraftStorageKey());
  if(!raw)return null;
  try{
    const draft=JSON.parse(raw);
    if(!draft?.workout||!Array.isArray(draft.workout.exercises))throw new Error('Rascunho inválido');
    const routine=db.routines.find(item=>String(item.id)===String(draft.workout.routineId));
    if(!routine){clearWorkoutDraft();return null}
    return {draft,routine};
  }catch(error){
    clearWorkoutDraft();
    return null;
  }
}
function renderActiveWorkoutShortcut(){
  let active=workout;
  if(!active){
    const saved=readSavedWorkoutDraft();
    active=saved?.draft?.workout||null;
  }
  document.querySelectorAll('[data-active-workout-shortcut]').forEach(panel=>{
    panel.classList.toggle('hidden',!active);
    if(!active)return;
    const name=panel.querySelector('.activeWorkoutName');
    if(name)name.textContent=(active.routineName||'Treino')+' · iniciado em '+new Date(active.startedAt).toLocaleDateString('pt-BR');
  });
}
function resumeActiveWorkout(){
  if(!workout){
    const saved=readSavedWorkoutDraft();
    if(!saved){renderActiveWorkoutShortcut();toast('Não há treino em andamento');return}
    workout=saved.draft.workout;
    currentRoutine=saved.routine;
    refMode=saved.draft.refMode||'exercise';
  }
  document.getElementById('workoutTitle').textContent=workout.routineName;
  document.getElementById('workoutStart').textContent='Início: '+stampLabel(workout.startedAt);
  renderWorkout();
  showPage('workout');
  toast('Treino recuperado');
}
function beginWorkout(routineToStart=null){
  const targetRoutine=routineToStart||currentRoutine;
  if(!targetRoutine||!Array.isArray(targetRoutine.exercises)||!targetRoutine.exercises.length){
    toast('Adicione exercícios à ficha primeiro');
    return;
  }
  if(!workout){
    workoutDraftResumePromptHandled=true;
    const saved=readSavedWorkoutDraft();
    if(saved){
      workout=saved.draft.workout;
      currentRoutine=saved.routine;
      refMode=saved.draft.refMode||'exercise';
    }
  }
  if(workout){
    openReplaceWorkoutDialog(targetRoutine);
    return;
  }
  startWorkoutNow(targetRoutine);
}
function openReplaceWorkoutDialog(targetRoutine){
  const dialog=document.getElementById('replaceWorkoutDialog');
  if(!dialog)return;
  pendingWorkoutRoutine=targetRoutine;
  document.getElementById('replaceWorkoutCurrentName').textContent=workout?.routineName||'Treino em andamento';
  document.getElementById('replaceWorkoutNextName').textContent=targetRoutine.name;
  dialog.showModal();
  document.getElementById('cancelReplaceWorkoutBtn')?.focus();
}
function cancelReplaceWorkout(){
  pendingWorkoutRoutine=null;
  const dialog=document.getElementById('replaceWorkoutDialog');
  if(dialog?.open)dialog.close();
  if(workout&&currentRoutine){
    document.getElementById('workoutTitle').textContent=workout.routineName;
    document.getElementById('workoutStart').textContent='Início: '+stampLabel(workout.startedAt);
    showPage('workout');
    renderWorkout();
  }
}
function confirmReplaceWorkout(){
  const targetRoutine=pendingWorkoutRoutine;
  pendingWorkoutRoutine=null;
  const dialog=document.getElementById('replaceWorkoutDialog');
  if(dialog?.open)dialog.close();
  if(!targetRoutine)return;
  const latestRoutine=db.routines.find(item=>String(item.id)===String(targetRoutine.id)&&!item.archived);
  if(!latestRoutine){toast('Esta ficha não está mais disponível');return}
  startWorkoutNow(latestRoutine);
}
function startWorkoutNow(targetRoutine){
  currentRoutine=targetRoutine;
  workout={
    id:Date.now(),
    routineId:currentRoutine.id,
    routineName:currentRoutine.name,
    startedAt:new Date().toISOString(),
    exercises:currentRoutine.exercises.map(exercise=>({
      exerciseId:exercise.id,
      name:exercise.name,
      notes:db.exercises.find(catalogExercise=>String(catalogExercise.id)===String(exercise.id))?.notes||exercise.notes||'',
      sets:[0,1,2].map(()=>({weight:'',reps:''}))
    }))
  };
  refMode='exercise';
  document.getElementById('workoutTitle').textContent=currentRoutine.name;
  document.getElementById('workoutStart').textContent='Início: '+stampLabel(workout.startedAt);
  persistWorkoutDraft();
  showPage('workout');
  try{
    renderWorkout();
  }catch(error){
    console.error('Falha ao montar o novo treino:',error);
    document.getElementById('workoutExercises').innerHTML='<div class="empty">O treino foi iniciado e o rascunho foi salvo, mas houve um erro ao exibir os exercícios. Volte a esta tela ou reabra o aplicativo para recuperar o treino.</div>';
    toast('Treino iniciado; houve um erro ao exibir os exercícios');
  }
}
function resetWorkoutDraftResumePrompt(){workoutDraftResumePromptHandled=false}
async function resumeWorkoutDraft(){
  if(!window.MeutreinoCloud?.user||workoutDraftResumePromptHandled||workout)return;
  workoutDraftResumePromptHandled=true;
  const saved=readSavedWorkoutDraft();
  if(!saved)return;
  const {draft,routine}=saved;
  const shouldResume=await appConfirm('Treino não finalizado',{message:'Existe um treino não finalizado de '+draft.workout.routineName+' iniciado em '+stampLabel(draft.workout.startedAt)+'. Deseja continuar de onde parou?',confirmText:'Retomar treino',cancelText:'Agora não'});
  if(shouldResume){
    workout=draft.workout;
    currentRoutine=routine;
    refMode=draft.refMode||'exercise';
    document.getElementById('workoutTitle').textContent=workout.routineName;
    document.getElementById('workoutStart').textContent='Início: '+stampLabel(workout.startedAt);
    renderWorkout();
    showPage('workout');
    toast('Treino recuperado');
  }else if(await appConfirm('Descartar rascunho?',{message:'Deseja descartar definitivamente o treino não finalizado?',confirmText:'Descartar treino',cancelText:'Manter rascunho',tone:'danger'})){
    clearWorkoutDraft();
  }
}
function renderWorkout(){
  const toggle=document.getElementById('referenceToggle');
  if(toggle)toggle.checked=refMode==='exercise';
  const el=document.getElementById('workoutExercises');
  el.innerHTML=workout.exercises.map((e,i)=>{
    const ex=currentRoutine.exercises.find(x=>x.id===e.exerciseId)||e;
    const previous=previousExercise(ex);
    const previousSets=previous?.entry?.sets||[];
    const history=exerciseHistory(ex);
    const recordValue=history.best?history.best.toLocaleString('pt-BR')+' kg':'—';
    const recordDate=history.bestSession?new Date(history.bestSession.startedAt).toLocaleDateString('pt-BR'):'sem registro';
    return `<div class="panel workoutExerciseCard">
      <div class="workoutExerciseHeading"><b>${esc(e.name)}</b><button type="button" class="secondary workoutExerciseHistoryButton" onclick="openExerciseHistory(${i})" aria-label="Ver histórico de ${esc(e.name)}">Histórico</button></div>
      ${e.notes?`<div class="note">${esc(e.notes)}</div>`:''}
      <div class="workoutRecord">
        <span class="workoutRecordLabel">Maior carga registrada</span>
        <strong>${recordValue}</strong>
        <span class="workoutRecordDate">${esc(recordDate)}</span>
      </div>
      <div class="sethead"><span>Série</span><span>Anterior</span><span>Hoje · kg</span><span>Hoje · reps</span></div>
      ${e.sets.map((set,j)=>{
        const prior=previousSets[j];
        const priorDisplay=prior?`<strong>${esc(formatDecimalInput(prior.weight)||'—')} kg</strong>${esc(prior.reps??'—')} reps`:'—';
        return `<div class="setrow">
          <span class="setnum">${j+1}</span>
          <div class="reference">${priorDisplay}</div>
          <input type="text" inputmode="decimal" autocomplete="off" placeholder="kg" value="${esc(set.weight)}" oninput="workout.exercises[${i}].sets[${j}].weight=this.value;persistWorkoutDraft()">
          <input type="number" min="0" step="1" placeholder="reps" value="${esc(set.reps)}" oninput="workout.exercises[${i}].sets[${j}].reps=this.value;persistWorkoutDraft()">
        </div>`;
      }).join('')}
      ${previous?'<div class="previousSessionDate">Data do treino anterior: '+new Date(previous.session.startedAt).toLocaleDateString('pt-BR')+'</div>':''}
    </div>`;
  }).join('');
}
function openCancelWorkoutDialog(){if(!workout)return;const dialog=document.getElementById('cancelWorkoutDialog');if(dialog&&!dialog.open)dialog.showModal()}
function closeCancelWorkoutDialog(){const dialog=document.getElementById('cancelWorkoutDialog');if(dialog?.open)dialog.close()}
function confirmCancelWorkout(){if(!workout)return;closeCancelWorkoutDialog();clearWorkoutDraft();workout=null;renderActiveWorkoutShortcut();toast('Treino cancelado. Nenhum registro foi salvo.');showPage('routine')}
function saveWorkout(){
  if(!workout)return;
  let invalid=false;
  const entries=workout.exercises.map(exercise=>({
    exerciseId:exercise.exerciseId,
    name:exercise.name,
    sets:exercise.sets.map(set=>{
      const weightRaw=String(set.weight??'').trim(),repsRaw=String(set.reps??'').trim();
      const weight=weightRaw===''?0:parseDecimalInput(weightRaw);
      const reps=repsRaw===''?0:Number(repsRaw);
      if((weightRaw!==''&&(!Number.isFinite(weight)||weight<0))||(repsRaw!==''&&(!Number.isInteger(reps)||reps<0)))invalid=true;
      return {weight:weightRaw===''?0:weight,reps:repsRaw===''?0:reps};
    }).filter((set,index)=>String(exercise.sets[index].weight??'').trim()!==''||String(exercise.sets[index].reps??'').trim()!=='')
  }));
  if(invalid){toast('Confira as cargas e repetições informadas');return}
  if(!entries.some(entry=>entry.sets.length)){toast('Preencha pelo menos uma série');return}
  db.sessions.push({id:workout.id,routineId:workout.routineId,routineName:workout.routineName,startedAt:workout.startedAt,date:workout.startedAt,exercises:entries});
  saveDB();clearWorkoutDraft();workout=null;renderActiveWorkoutShortcut();toast('Treino finalizado e salvo');showPage('routine');
}
let editingSession=null;
/* Edição e relatórios de sessões */
function editSession(id){let s=db.sessions.find(x=>x.id===id);if(!s)return;editingSession=JSON.parse(JSON.stringify(s));let d=new Date(s.startedAt);document.getElementById('editSessionDate').value=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);renderEditedSession();showPage('edit-session')}
function renderEditedSession(){let el=document.getElementById('editSessionExercises');if(!editingSession)return;el.innerHTML=editingSession.exercises.map((e,i)=>`<div class="panel"><div class="row"><input class="grow" aria-label="Nome do exercício" value="${esc(e.name)}" onchange="editingSession.exercises[${i}].name=this.value"><button class="danger" onclick="removeEditedExercise(${i})">Remover</button></div>${(e.sets||[]).map((z,j)=>`<div class="setrow" style="grid-template-columns:32px 1fr 1fr 34px"><span class="setnum">${j+1}</span><input type="text" inputmode="decimal" autocomplete="off" aria-label="Carga em kg" placeholder="kg" value="${esc(z.weight??'')}" onchange="editingSession.exercises[${i}].sets[${j}].weight=this.value"><input type="number" min="0" step="1" aria-label="Repetições" placeholder="reps" value="${esc(z.reps??'')}" onchange="editingSession.exercises[${i}].sets[${j}].reps=this.value"><button class="ghost" onclick="removeEditedSet(${i},${j})">×</button></div>`).join('')}<button class="secondary full top" onclick="addEditedSet(${i})">＋ Adicionar série</button></div>`).join('')}
function addEditedSet(i){editingSession.exercises[i].sets=editingSession.exercises[i].sets||[];editingSession.exercises[i].sets.push({weight:'',reps:''});renderEditedSession()}
function removeEditedSet(i,j){editingSession.exercises[i].sets.splice(j,1);renderEditedSession()}
async function removeEditedExercise(i){if(!await appConfirm('Remover exercício deste treino?',{confirmText:'Remover',tone:'danger'}))return;editingSession.exercises.splice(i,1);renderEditedSession()}
async function addEditedExercise(){let n=await appPrompt('Adicionar exercício ao treino',{label:'Nome do exercício'});if(!n?.trim())return;editingSession.exercises.push({name:n.trim(),sets:[{weight:'',reps:''},{weight:'',reps:''},{weight:'',reps:''}]});renderEditedSession()}
async function cancelEditSession(){if(!await appConfirm('Descartar alterações?',{message:'As alterações não salvas deste treino serão perdidas.',confirmText:'Descartar',tone:'danger'}))return;editingSession=null;showPage('routine')}
function saveEditedSession(){
  if(!editingSession)return;
  const value=document.getElementById('editSessionDate').value;
  if(!value){toast('Informe a data do treino');return}
  const date=new Date(value);
  if(Number.isNaN(date.getTime())){toast('Data inválida');return}
  const original=db.sessions.find(session=>session.id===editingSession.id);
  if(!original)return;
  let invalid=false;
  const exercises=editingSession.exercises.map(exercise=>({
    ...exercise,
    name:String(exercise.name||'').trim(),
    sets:(exercise.sets||[]).map(set=>{
      const weightRaw=String(set.weight??'').trim(),repsRaw=String(set.reps??'').trim();
      const weight=weightRaw===''?0:parseDecimalInput(weightRaw),reps=repsRaw===''?0:Number(repsRaw);
      if((weightRaw!==''&&(!Number.isFinite(weight)||weight<0))||(repsRaw!==''&&(!Number.isInteger(reps)||reps<0)))invalid=true;
      return {weight:weightRaw===''?0:weight,reps:repsRaw===''?0:reps};
    }).filter(set=>set.weight>0||set.reps>0)
  })).filter(exercise=>exercise.name);
  if(invalid){toast('Confira as cargas e repetições informadas');return}
  editingSession.startedAt=date.toISOString();
  editingSession.date=editingSession.startedAt;
  editingSession.exercises=exercises;
  Object.assign(original,editingSession);saveDB();editingSession=null;renderRoutine();renderRoutines();toast('Treino atualizado');showPage('routine');
}
async function viewSession(id){let s=db.sessions.find(x=>x.id===id);if(!s)return;let lines=s.exercises.map(e=>e.name+': '+(e.sets&&e.sets.length?e.sets.map(x=>formatDecimalInput(x.weight)+'kg x '+x.reps).join(', '):'Não realizado')).join('\n');let w=window.open('','_blank');if(w){let details=s.exercises.map(e=>'<div style="padding:12px 0;border-bottom:1px solid #e5e7eb"><b style="font-size:16px">'+esc(e.name)+'</b>'+(e.sets&&e.sets.length?e.sets.map((x,i)=>`<div style="display:flex;justify-content:space-between;padding:5px 0;color:#475569"><span>Série ${i+1}</span><b style="color:#111827">${formatDecimalInput(x.weight)} kg × ${x.reps} reps</b></div>`).join(''):'<div style="margin-top:7px;color:#b45309;font-size:13px">Não realizado — nenhuma série preenchida</div>')+'</div>').join('');w.document.write('<meta name="viewport" content="width=device-width"><title>Relatório do treino</title><body style="font:15px system-ui;background:#f3f5f8;color:#17202a;padding:18px"><main style="max-width:620px;margin:auto;background:white;border-radius:16px;padding:20px"><div style="color:#2867e8;font-size:12px;font-weight:700">RELATÓRIO DO TREINO</div>'+`<h2 style="margin:6px 0">${esc(s.routineName)}</h2><p style="color:#64748b;margin-top:0">${esc(stampLabel(s.startedAt))}</p><div style="background:#eef3ff;border-radius:10px;padding:10px;margin:14px 0">${s.exercises.filter(e=>e.sets?.length).length} de ${s.exercises.length} exercícios realizados</div>${details}`+'</main></body>');w.document.close()}else await appAlert('Relatório do treino',s.routineName+' — '+stampLabel(s.startedAt)+'\n'+lines+'\n\nPermita pop-ups para abrir o relatório em outra aba.')}
/* Indicadores e análise de desempenho */
function renderAnalysis(){let now=new Date(),cut=new Date(now);cut.setDate(cut.getDate()-29);let recent=db.sessions.filter(s=>new Date(s.startedAt)>=cut);let activeDays=new Set(recent.map(s=>localDate(new Date(s.startedAt)))).size;let volume=recent.reduce((a,s)=>a+s.exercises.reduce((b,e)=>b+(e.sets||[]).reduce((c,z)=>c+(Number(z.weight)||0)*(Number(z.reps)||0),0),0),0);let totalSets=recent.reduce((a,s)=>a+s.exercises.reduce((b,e)=>b+(e.sets||[]).length,0),0);document.getElementById('analysisMetrics').innerHTML=`<div class="metric"><strong>${recent.length}</strong><span>Treinos · 30 dias</span></div><div class="metric"><strong>${activeDays}</strong><span>Dias ativos</span></div><div class="metric"><strong>${totalSets}</strong><span>Séries registradas</span></div><div class="metric"><strong>${Math.round(volume).toLocaleString('pt-BR')}</strong><span>Volume (kg × reps)</span></div>`;let weeks=[];for(let i=7;i>=0;i--){let end=new Date();end.setHours(23,59,59,999);end.setDate(end.getDate()-i*7);let start=new Date(end);start.setDate(start.getDate()-6);let ss=db.sessions.filter(s=>new Date(s.startedAt)>=start&&new Date(s.startedAt)<=end);let v=ss.reduce((a,s)=>a+s.exercises.reduce((b,e)=>b+(e.sets||[]).reduce((c,z)=>c+(Number(z.weight)||0)*(Number(z.reps)||0),0),0),0);weeks.push({label:start.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'}),value:v})}let max=Math.max(1,...weeks.map(w=>w.value));document.getElementById('weeklyVolume').innerHTML=`<div style="display:flex;align-items:end;gap:6px;height:150px">${weeks.map(w=>`<div style="flex:1;text-align:center"><div title="${Math.round(w.value)} kg × reps" style="height:${Math.max(3,w.value/max*112)}px;background:var(--accent);border-radius:6px 6px 0 0"></div><div class="muted" style="font-size:10px;margin-top:5px">${w.label}</div></div>`).join('')}</div>`;let byRoutine=db.routines.map(r=>({name:r.name,count:db.sessions.filter(s=>s.routineId===r.id&&new Date(s.startedAt)>=cut).length})).sort((a,b)=>b.count-a.count);document.getElementById('routineAnalysis').innerHTML=byRoutine.length?byRoutine.map(r=>`<div class="item row"><span class="grow">${esc(r.name)}</span><b>${r.count} treino(s)</b></div>`).join(''):'<div class="empty">Sem fichas cadastradas.</div>';let counts={};recent.forEach(s=>s.exercises.forEach(e=>{if(e.sets?.length)counts[e.name]=(counts[e.name]||0)+1}));let top=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,8);document.getElementById('exerciseAnalysis').innerHTML=top.length?top.map(([n,c])=>`<div class="item row"><span class="grow">${esc(n)}</span><b>${c} treino(s)</b></div>`).join(''):'<div class="empty">Ainda não há exercícios registrados nos últimos 30 dias.</div>';renderAnalysisExerciseOptions();drawExerciseChart();}
/* Atividades físicas, backup e restauração */
let editingActivityId=null;
function renderActivityTypeOptions(selectedName=''){
  const select=document.getElementById('activityType');
  if(!select)return;
  const selectedKey=exerciseKey(selectedName);
  const catalog=[...db.activityCatalog].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  select.innerHTML='<option value="">Selecione uma atividade do catálogo</option>'+catalog.map(item=>`<option value="${esc(item.name)}">${esc(item.name)}</option>`).join('');
  const selected=catalog.find(item=>exerciseKey(item.name)===selectedKey);
  select.value=selected?selected.name:'';
}
function renderActivityCatalogCount(){
  const counter=document.getElementById('activityCatalogCount');
  if(counter)counter.textContent=db.activityCatalog.length;
}
function addActivityCatalogItem(){
  const input=document.getElementById('activityCatalogName');
  const name=input.value.trim();
  if(!name){toast('Informe o nome da atividade');input.focus();return}
  if(db.activityCatalog.some(item=>exerciseKey(item.name)===exerciseKey(name))){
    toast('Esta atividade já existe no catálogo');
    input.focus();
    return;
  }
  db.activityCatalog.push({id:Date.now(),name,createdAt:new Date().toISOString()});
  saveDB();
  input.value='';
  renderActivityCatalog();
  renderActivityCatalogCount();
  renderActivityTypeOptions(name);
  toast('Atividade adicionada ao catálogo');
  input.focus();
}
async function editActivityCatalogItem(id){
  const item=db.activityCatalog.find(entry=>String(entry.id)===String(id));
  if(!item)return;
  const nextName=await appPrompt('Editar atividade',{label:'Nome da atividade',value:item.name});
  if(nextName===null)return;
  const name=nextName.trim();
  if(!name){await appAlert('Nome inválido','O nome da atividade não pode ficar vazio.');return}
  if(db.activityCatalog.some(entry=>String(entry.id)!==String(id)&&exerciseKey(entry.name)===exerciseKey(name))){
    toast('Já existe uma atividade com esse nome');
    return;
  }
  const oldKey=exerciseKey(item.name);
  db.activities.forEach(activity=>{
    if(exerciseKey(activity.type)===oldKey)activity.type=name;
  });
  item.name=name;
  saveDB();
  renderActivityCatalog();
  renderActivityCatalogCount();
  renderActivityTypeOptions(name);
  renderActivityHistory();
  toast('Atividade atualizada no catálogo e no histórico');
}
async function deleteActivityCatalogItem(id){
  const item=db.activityCatalog.find(entry=>String(entry.id)===String(id));
  if(!item)return;
  const uses=db.activities.filter(activity=>exerciseKey(activity.type)===exerciseKey(item.name)).length;
  if(uses){
    await appAlert('Atividade em uso','Esta atividade aparece em '+uses+' registro(s) do histórico. O catálogo não pode removê-la enquanto esses registros existirem.');
    return;
  }
  if(!await appConfirm('Excluir atividade do catálogo?',{message:'Excluir '+item.name+' do catálogo?',confirmText:'Excluir',tone:'danger'}))return;
  db.activityCatalog=db.activityCatalog.filter(entry=>String(entry.id)!==String(id));
  saveDB();
  renderActivityCatalog();
  renderActivityCatalogCount();
  renderActivityTypeOptions();
  toast('Atividade excluída do catálogo');
}
function renderActivityCatalog(){
  const list=document.getElementById('activityCatalogList');
  if(!list)return;
  const query=exerciseKey(document.getElementById('activityCatalogSearch')?.value||'');
  const items=db.activityCatalog.filter(item=>exerciseKey(item.name).includes(query)).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  const counter=document.getElementById('activityCatalogPageCount');
  if(counter)counter.textContent=items.length+' de '+db.activityCatalog.length+' atividades';
  list.innerHTML=items.length?items.map(item=>{
    const uses=db.activities.filter(activity=>exerciseKey(activity.type)===exerciseKey(item.name)).length;
    return `<div class="item" data-activity-catalog-id="${esc(item.id)}"><div class="row"><span class="grow"><b>${esc(item.name)}</b></span><span class="pill">${uses} registro(s)</span></div><div class="row top"><button class="secondary grow" onclick="editActivityCatalogItem(this.closest('[data-activity-catalog-id]').dataset.activityCatalogId)">Editar</button><button class="danger" onclick="deleteActivityCatalogItem(this.closest('[data-activity-catalog-id]').dataset.activityCatalogId)">Excluir</button></div></div>`;
  }).join(''):'<div class="empty">Nenhuma atividade encontrada. Cadastre uma atividade acima.</div>';
}
function resetActivityForm(){
  editingActivityId=null;
  document.getElementById('activityFormTitle').textContent='Registrar atividade';
  document.getElementById('saveActivityBtn').textContent='Salvar atividade';
  document.getElementById('cancelActivityEdit').classList.add('hidden');
  renderActivityTypeOptions('Corrida');
  document.getElementById('activityDate').value=localDate();
  document.getElementById('activityDuration').value='';
  document.getElementById('activityDistance').value='';
  document.getElementById('activityCalories').value='';
  document.getElementById('activityNotes').value='';
}
function saveActivity(){
  const wasEditing=!!editingActivityId;
  const type=document.getElementById('activityType').value;
  const date=document.getElementById('activityDate').value;
  const duration=Number(document.getElementById('activityDuration').value);
  const distance=document.getElementById('activityDistance').value;
  const calories=document.getElementById('activityCalories').value;
  if(!type||!db.activityCatalog.some(item=>exerciseKey(item.name)===exerciseKey(type))){
    toast('Selecione uma atividade do catálogo');
    return;
  }
  if(!date){toast('Informe a data');return}
  if(!Number.isFinite(duration)||duration<=0){toast('Informe a duração em minutos');return}
  const item={
    id:editingActivityId||Date.now(),
    type,
    date,
    duration,
    distance:distance===''?null:Number(distance),
    calories:calories===''?null:Number(calories),
    notes:document.getElementById('activityNotes').value.trim()
  };
  if(editingActivityId){
    const index=db.activities.findIndex(activity=>activity.id===editingActivityId);
    if(index>=0)db.activities[index]=item;
  }else{
    db.activities.push(item);
  }
  saveDB();
  renderActivityHistory();
  renderTrainingDays();
  resetActivityForm();
  toast(wasEditing?'Atividade atualizada':'Atividade registrada');
}
function editActivity(id){
  const activity=db.activities.find(item=>item.id===id);
  if(!activity)return;
  editingActivityId=id;
  renderActivityTypeOptions(activity.type);
  document.getElementById('activityDate').value=activity.date;
  document.getElementById('activityDuration').value=activity.duration;
  document.getElementById('activityDistance').value=activity.distance??'';
  document.getElementById('activityCalories').value=activity.calories??'';
  document.getElementById('activityNotes').value=activity.notes||'';
  document.getElementById('activityFormTitle').textContent='Editar atividade';
  document.getElementById('saveActivityBtn').textContent='Salvar alterações';
  document.getElementById('cancelActivityEdit').classList.remove('hidden');
  document.getElementById('activityFormTitle').scrollIntoView({behavior:'smooth',block:'center'});
}
function cancelActivityEdit(){resetActivityForm()}
async function deleteActivity(id){if(!await appConfirm('Excluir atividade do histórico?',{confirmText:'Excluir',tone:'danger'}))return;recordHistorySnapshot('Antes de excluir uma atividade');db.activities=db.activities.filter(a=>a.id!==id);saveDB();renderActivityHistory();renderTrainingDays();if(editingActivityId===id)resetActivityForm();toast('Atividade excluída')}
function renderActivityHistory(){
  const all=[...(db.activities||[])].sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
  const range=initializeHistoryRange('activity');
  const list=range.invalid?[]:all.filter(activity=>historyDateMatches(activity.date,range));
  document.getElementById('activityCount').textContent=list.length===all.length
    ?all.length+' atividade(s)'
    :list.length+' de '+all.length+' atividades';
  const box=document.getElementById('activityHistory');
  box.innerHTML=range.invalid
    ?'<div class="empty">A data inicial deve ser anterior à data final.</div>'
    :list.length?list.map(activity=>'<div class="item"><div class="row"><b class="grow">'+esc(activity.type)+'</b><span class="pill">'+activity.duration+' min</span></div><div class="dateMeta">'+esc(dateLabel(activity.date))+(activity.distance!==null&&activity.distance!==undefined?' · '+activity.distance+' km':'')+(activity.calories!==null&&activity.calories!==undefined?' · '+activity.calories+' kcal':'')+'</div>'+(activity.notes?'<div class="note">'+esc(activity.notes)+'</div>':'')+'<div class="row top"><button class="secondary grow" onclick="editActivity('+activity.id+')">Editar</button><button class="danger" onclick="deleteActivity('+activity.id+')">Excluir</button></div></div>').join('')
    :all.length?'<div class="empty">Nenhuma atividade no período selecionado. Ajuste as datas ou exiba todo o período.</div>':'<div class="empty">Nenhuma atividade registrada ainda.</div>';
  box.scrollTop=0;
}

/* Histórico local de versões (lixeira recuperável) */
const HISTORY_KEY='meuTreinoHistoryV1';
const HISTORY_LIMIT=10;
function historyStorageKey(){const userId=window.MeutreinoCloud?.user?.id||getCachedCloudUserId();return userId?HISTORY_KEY+':'+userId:HISTORY_KEY}
function readHistory(){try{const list=JSON.parse(localStorage.getItem(historyStorageKey())||'[]');return Array.isArray(list)?list:[]}catch{return[]}}
function recordHistorySnapshot(reason){
  try{
    const list=readHistory();
    list.unshift({id:Date.now(),at:new Date().toISOString(),reason:String(reason||'Cópia automática'),data:JSON.parse(JSON.stringify(db))});
    let trimmed=list.slice(0,HISTORY_LIMIT);
    while(trimmed.length){
      try{localStorage.setItem(historyStorageKey(),JSON.stringify(trimmed));break}
      catch{trimmed=trimmed.slice(0,-1)}
    }
  }catch{}
  renderHistory();
}
function renderHistory(){
  const box=document.getElementById('historyList');
  if(!box)return;
  const list=readHistory();
  box.innerHTML=list.length?list.map(item=>'<div class="item"><div class="row"><div class="grow"><b>'+esc(item.reason)+'</b><div class="muted small">'+esc(new Date(item.at).toLocaleString('pt-BR'))+'</div></div><button type="button" class="secondary" onclick="restoreHistorySnapshot('+Number(item.id)+')">Restaurar</button><button type="button" class="danger" onclick="deleteHistorySnapshot('+Number(item.id)+')">Apagar</button></div></div>').join('')
    :'<div class="empty">Nenhuma versão guardada ainda. Exclusões e restaurações de backup geram uma cópia aqui.</div>';
}
async function restoreHistorySnapshot(id){
  const item=readHistory().find(entry=>entry.id===id);
  if(!item)return;
  if(!await appConfirm('Restaurar esta versão?',{message:'Os dados atuais serão substituídos pela versão de '+new Date(item.at).toLocaleString('pt-BR')+'. Uma cópia dos dados atuais também será guardada no histórico.',confirmText:'Restaurar',tone:'danger'}))return;
  recordHistorySnapshot('Antes de restaurar versão do histórico');
  currentRoutine=null;workout=null;clearWorkoutDraft();
  db=normalizeImportedBackup(JSON.parse(JSON.stringify(item.data)));
  saveDB();renderRoutines();renderHistory();renderCatalogCount();renderActivityCatalog();renderActivityCatalogCount();renderActivityTypeOptions();renderActivityHistory();renderTrainingDays();renderWeight();drawChart('dashboardWeightChart');renderHistory();
  toast('Versão restaurada');
}
function deleteHistorySnapshot(id){
  localStorage.setItem(historyStorageKey(),JSON.stringify(readHistory().filter(entry=>entry.id!==id)));
  renderHistory();
}

function exportBackup(){let payload={app:'Meu Treino',version:3,exportedAt:new Date().toISOString(),data:db};let blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});let url=URL.createObjectURL(blob);let a=document.createElement('a');a.href=url;a.download='meu-treino-backup-'+localDate()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Cópia de segurança baixada')}
function normalizeImportedBackup(data){
  if(!data||typeof data!=='object'||Array.isArray(data)||!Array.isArray(data.routines)||!Array.isArray(data.sessions))throw new Error('Formato de backup inválido');
  let nextId=Date.now();
  const makeId=()=>nextId++;
  // IDs e números vindos de backup/nuvem são interpolados em handlers e
  // atributos: só inteiros seguros e números finitos atravessam a fronteira.
  const safeId=value=>{const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:makeId();};
  const safeNumber=(value,fallback=null)=>{const n=Number(value);return Number.isFinite(n)?n:fallback;};
  const imported={
    ...data,
    routines:data.routines.map(r=>{
      if(!r||typeof r!=='object'||Array.isArray(r))throw new Error('Ficha inválida no backup');
      return {...r,id:safeId(r.id),name:String(r.name||''),exercises:Array.isArray(r.exercises)?r.exercises:[]};
    }),
    sessions:data.sessions.map(s=>{
      if(!s||typeof s!=='object'||Array.isArray(s))throw new Error('Treino inválido no backup');
      return {...s,id:safeId(s.id),routineId:s.routineId==null?s.routineId:safeId(s.routineId),exercises:Array.isArray(s.exercises)?s.exercises:[]};
    }),
    activities:(Array.isArray(data.activities)?data.activities:[]).filter(a=>a&&typeof a==='object'&&!Array.isArray(a)).map(a=>({...a,id:safeId(a.id),type:String(a.type||''),date:String(a.date||''),duration:safeNumber(a.duration,0),distance:safeNumber(a.distance),calories:safeNumber(a.calories)})),
    activityCatalog:normalizeActivityCatalog(data.activityCatalog,Array.isArray(data.activities)?data.activities:[]),
    exercises:Array.isArray(data.exercises)?data.exercises:[],
    weights:Object.fromEntries(Object.entries(data.weights&&typeof data.weights==='object'&&!Array.isArray(data.weights)?data.weights:{}).filter(([date,value])=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Number(value))).map(([date,value])=>[date,Number(value)]))
  };
  const catalog=new Map();
  const ensureCatalogExercise=entry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry)||!String(entry.name||'').trim())throw new Error('Exercício inválido no backup');
    const name=String(entry.name).trim(),key=exerciseKey(name);
    let global=catalog.get(key);
    if(!global){
      global={id:safeId(entry.id),name,notes:String(entry.notes||''),createdAt:entry.createdAt||new Date().toISOString()};
      catalog.set(key,global);
      imported.exercises.push(global);
    }else if(!global.notes&&entry.notes){
      global.notes=String(entry.notes);
    }
    return global;
  };
  imported.exercises=imported.exercises.filter(e=>e&&typeof e==='object'&&!Array.isArray(e)&&String(e.name||'').trim());
  const originalExercises=imported.exercises;
  imported.exercises=[];
  originalExercises.forEach(ensureCatalogExercise);
  imported.routines.forEach(r=>{
    r.exercises=r.exercises.map(entry=>{
      const global=ensureCatalogExercise(entry),item={...entry,id:global.id,name:global.name};
      delete item.notes;
      delete item.favorite;
      return item;
    });
  });
  imported.sessions.forEach(s=>{
    const routine=imported.routines.find(r=>r.id===s.routineId)||imported.routines.find(r=>r.name===s.routineName);
    s.exercises=s.exercises.map(entry=>{
      const global=ensureCatalogExercise(entry),item={...entry,exerciseId:global.id,name:global.name,sets:(Array.isArray(entry.sets)?entry.sets:[]).map(set=>({weight:safeNumber(set?.weight,0),reps:safeNumber(set?.reps,0)}))};
      return item;
    });
    if(!s.routineId&&routine)s.routineId=routine.id;
    if(!s.startedAt)s.startedAt=s.date||new Date(Number(s.id)||Date.now()).toISOString();
    s.date=s.startedAt;
  });
  return imported;
}
function importBackup(ev){
  let file=ev.target.files?.[0];
  if(!file)return;
  let reader=new FileReader();
  reader.onload=async()=>{
    try{
      let obj=JSON.parse(reader.result),importedData=normalizeImportedBackup(obj?.data||obj);
      if(!await appConfirm('Restaurar backup?',{message:'Restaurar este backup substituirá os dados atuais. Deseja continuar?',confirmText:'Restaurar',tone:'danger'}))return;
      recordHistorySnapshot('Antes de restaurar um backup');
      currentRoutine=null;
      workout=null;
      clearWorkoutDraft();
      db=importedData;
      saveDB();
      renderRoutines();
      renderCatalogCount();
      renderActivityCatalog();
      renderActivityCatalogCount();
      renderActivityTypeOptions();
      renderActivityHistory();
      renderTrainingDays();

      toast('Backup restaurado');
    }catch(e){
      await appAlert('Falha ao restaurar backup','Não foi possível restaurar: arquivo inválido ou incompatível.');
    }
  };
  reader.onerror=()=>{void appAlert('Falha ao ler arquivo','Não foi possível ler o arquivo de backup.')};
  reader.readAsText(file);
  ev.target.value='';
}
/* Controle de peso */
function setToday(){
  const date=document.getElementById('weightDate');
  date.max=localDate();
  date.value=localDate();
  loadWeightDate();
}
function loadWeightDate(){
  const date=document.getElementById('weightDate').value;
  document.getElementById('weightValue').value=db.weights[date]===undefined?'':formatDecimalInput(db.weights[date]);
}
async function saveWeight(){
  const date=document.getElementById('weightDate').value;
  const value=document.getElementById('weightValue').value;
  if(!date){toast('Escolha uma data');return}
  if(date>localDate()){
    toast('Não é possível registrar peso em uma data futura');
    return;
  }
  if(value===''){
    if(db.weights[date]!==undefined&&await appConfirm('Apagar registro de peso?',{message:'O registro desta data será removido.',confirmText:'Apagar',tone:'danger'})){recordHistorySnapshot('Antes de excluir o peso de '+dateLabel(date));delete db.weights[date];}
    else return;
  }else{
    const parsed=parseDecimalInput(value);
    if(!Number.isFinite(parsed)||parsed<=0){toast('Informe um peso válido');return}
    db.weights[date]=parsed;
  }
  saveDB();
  renderWeight();
  drawChart('dashboardWeightChart');
  toast(value===''?'Registro de peso apagado':'Peso salvo');
}
async function deleteWeight(date){
  if(db.weights[date]===undefined)return;
  if(!await appConfirm('Excluir registro de peso?',{message:'O peso de '+dateLabel(date)+' será removido do histórico.',confirmText:'Excluir',tone:'danger'}))return;
  recordHistorySnapshot('Antes de excluir o peso de '+dateLabel(date));delete db.weights[date];
  saveDB();
  loadWeightDate();
  renderWeight();
  drawChart('dashboardWeightChart');
  toast('Registro de peso excluído');
}
function renderWeight(){
  const date=document.getElementById('weightDate');
  date.max=localDate();
  if(!date.value)date.value=localDate();
  loadWeightDate();
  const list=Object.entries(db.weights).sort((a,b)=>b[0].localeCompare(a[0]));
  document.getElementById('weightList').innerHTML=list.length
    ?list.map(([day,value])=>'<div class="item row" data-weight-date="'+day+'"><div class="grow"><b>'+Number(value).toLocaleString('pt-BR')+' kg</b><div class="dateMeta">'+esc(dateLabel(day))+'</div></div><button class="secondary" onclick="editWeight(\''+day+'\')">Editar</button><button class="danger weightDelete" onclick="deleteWeight(\''+day+'\')">Excluir</button></div>').join('')
    :'<div class="empty">Nenhum peso registrado.</div>';
  drawChart();
}
function editWeight(date){
  document.getElementById('weightDate').value=date;
  loadWeightDate();
  window.scrollTo({top:0,behavior:'smooth'});
}
function drawChart(containerId='weightChart',forcedH){
  const box=document.getElementById(containerId);
  if(!box)return;
  const today=localDate();
  const recordedDates=Object.keys(db.weights||{})
    .filter(day=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&day<=today&&Number.isFinite(Number(db.weights[day]))&&Number(db.weights[day])>0)
    .sort();
  if(!recordedDates.length){
    box.innerHTML='<div class="empty">Registre seu primeiro peso para visualizar o gráfico.</div>';
    box.scrollLeft=0;
    return;
  }
  const start=new Date(recordedDates[0]+'T12:00:00');
  const end=new Date(today+'T12:00:00');
  const dayCount=Math.max(1,Math.round((Date.UTC(end.getFullYear(),end.getMonth(),end.getDate())-Date.UTC(start.getFullYear(),start.getMonth(),start.getDate()))/86400000)+1);
  const days=[];
  for(let index=0;index<dayCount;index++){
    const day=new Date(start);
    day.setDate(start.getDate()+index);
    days.push(localDate(day));
  }
  let previous=null;
  const values=days.map(day=>{
    const recorded=Object.prototype.hasOwnProperty.call(db.weights,day)&&Number.isFinite(Number(db.weights[day]))&&Number(db.weights[day])>0;
    if(recorded)previous=Number(db.weights[day]);
    return {date:day,value:previous,recorded};
  });
  const known=values.filter(item=>item.value!==null&&Number.isFinite(item.value));
  if(!known.length){
    box.innerHTML='<div class="empty">Registre seu primeiro peso para visualizar o gráfico.</div>';
    box.scrollLeft=0;
    return;
  }
  let min=Math.min(...known.map(item=>item.value));
  let max=Math.max(...known.map(item=>item.value));
  const padding=Math.max((max-min)*.2,.8);
  min=Math.max(0,min-padding);
  max+=padding;
  const widthAvailable=box.clientWidth||360;
  const viewportH=Math.max(window.innerHeight,window.visualViewport?window.visualViewport.height:0);
  const H=forcedH||(containerId==='dashboardWeightChart'?(window.innerWidth<=600?Math.round(Math.max(52,Math.min(150,52+(viewportH-740)*.75))):148):230);
  const L=42,R=12,T=H<90?10:18,B=H<90?24:34;
  const dayStep=Math.max(8,Math.min(20,(widthAvailable-L-R)/30));
  const W=Math.max(widthAvailable,L+(days.length-1)*dayStep+R);
  const x=index=>days.length===1?(W+L-R)/2:L+index*(W-L-R)/Math.max(1,days.length-1);
  const y=value=>T+(max-value)*(H-T-B)/(max-min||1);
  const points=values.map((item,index)=>item.value===null?null:[x(index),y(item.value)]);
  const connectedPath=points.map((point,index)=>point?(index?'L':'M')+point[0].toFixed(1)+' '+point[1].toFixed(1):'').filter(Boolean).join(' ');
  const circles=values.map((item,index)=>{
    if(item.value===null)return '';
    const fill=item.recorded?'var(--accent)':'var(--panel)';
    const description=item.recorded?formatDecimalInput(item.value)+' kg':'sem registro; repete o peso anterior de '+formatDecimalInput(item.value)+' kg';
    const tooltip=item.date.slice(8)+'/'+item.date.slice(5,7)+' · '+formatDecimalInput(item.value)+' kg'+(item.recorded?'':' (sem registro)');
    return '<circle class="chartPoint" data-date="'+item.date+'" data-recorded="'+String(item.recorded)+'" data-tooltip="'+tooltip+'" cx="'+x(index)+'" cy="'+y(item.value)+'" r="'+(item.recorded?2.8:2.5)+'" fill="'+fill+'" stroke="var(--accent)" stroke-width="1.1"></circle><circle class="chartHit" data-tooltip="'+tooltip+'" cx="'+x(index)+'" cy="'+y(item.value)+'" r="16" fill="transparent"></circle>';
  }).join('');
  const ticks=H<90?[min,max]:[min,(min+max)/2,max];
  const grid=ticks.map(value=>'<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(value)+'" y2="'+y(value)+'" stroke="var(--line)"/><text x="'+(L-7)+'" y="'+(y(value)+4)+'" text-anchor="end" fill="var(--muted)" font-size="11">'+formatDecimalInput(value.toFixed(1))+'</text>').join('');
  const pxPerDay=days.length>1?(W-L-R)/(days.length-1):0;
  const labelIndexes=MeuTreinoCore.chartLabelIndexes(days.length,pxPerDay);
  const labels=labelIndexes.map(index=>'<text x="'+x(index)+'" y="'+(H-9)+'" text-anchor="middle" fill="var(--muted)" font-size="10">'+days[index].slice(8)+'/'+days[index].slice(5,7)+'</text>').join('');
  box.innerHTML='<svg width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Evolução do peso, com um ponto por dia; role horizontalmente para ver registros anteriores"><title>Evolução do peso</title>'+grid+'<path d="'+connectedPath+'" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>'+circles+labels+'</svg>';
  box.scrollLeft=box.scrollWidth;
  // Ajuste fino: o gráfico absorve o espaço livre para as ações rápidas
  // terminarem perto da navegação, sem sobra grande nem rolagem.
  if(containerId==='dashboardWeightChart'&&window.innerWidth<=600&&!forcedH){
    const actions=document.querySelector('.quickActions');
    const tabs=document.querySelector('.tabs');
    if(actions&&tabs){
      const gap=tabs.getBoundingClientRect().top-actions.getBoundingClientRect().bottom;
      const target=Math.round(Math.max(52,Math.min(190,H+gap-16)));
      if(Math.abs(target-H)>8)drawChart(containerId,target);
    }
  }
}function hideChartTooltip(container){
  container?.querySelector('.chartTooltip')?.remove();
  container?.querySelectorAll('.chartPoint.selected').forEach(point=>point.classList.remove('selected'));
}
function showChartTooltip(hit){
  const container=hit.closest('.chartWrap,.exercisePlotScroll');
  if(!container)return;
  hideChartTooltip(container);
  const tooltip=document.createElement('div');
  tooltip.className='chartTooltip';
  tooltip.textContent=hit.dataset.tooltip;
  const cx=Number(hit.getAttribute('cx')),cy=Number(hit.getAttribute('cy'));
  tooltip.style.left=cx+'px';
  tooltip.style.top=(cy<56?cy+18:cy-14)+'px';
  tooltip.style.transform=cy<56?'translate(-50%,0)':'translate(-50%,-100%)';
  container.appendChild(tooltip);
  const point=hit.previousElementSibling;
  if(point?.classList.contains('chartPoint'))point.classList.add('selected');
  // Mantém o rótulo dentro da área visível do gráfico.
  const tipRect=tooltip.getBoundingClientRect(),boxRect=container.getBoundingClientRect();
  if(tipRect.left<boxRect.left+4)tooltip.style.left=(cx+boxRect.left+4-tipRect.left)+'px';
  if(tipRect.right>boxRect.right-4)tooltip.style.left=(cx-(tipRect.right-boxRect.right+4))+'px';
}
document.addEventListener('pointerover',event=>{
  if(event.pointerType!=='mouse')return;
  const hit=event.target.closest?.('.chartHit');
  if(hit)showChartTooltip(hit);
});
document.addEventListener('pointerout',event=>{
  if(event.pointerType!=='mouse')return;
  const hit=event.target.closest?.('.chartHit');
  if(hit)hideChartTooltip(hit.closest('.chartWrap,.exercisePlotScroll'));
});
document.addEventListener('click',event=>{
  const hit=event.target.closest?.('.chartHit');
  if(hit){showChartTooltip(hit);return}
  document.querySelectorAll('.chartWrap,.exercisePlotScroll').forEach(hideChartTooltip);
});
window.addEventListener('pagehide',persistWorkoutDraft);
document.addEventListener('scroll',event=>{
  const el=event.target;
  if(!(el instanceof Element)||!el.matches('.chartWrap,.exercisePlotScroll'))return;
  el.classList.add('is-scrolling');
  clearTimeout(el.__scrollbarTimer);
  el.__scrollbarTimer=setTimeout(()=>el.classList.remove('is-scrolling'),700);
},true);
document.getElementById('weightDate').addEventListener('change',loadWeightDate);
function syncThemeButton(){
  const button=document.getElementById('themeBtn');
  const isDark=document.documentElement.dataset.theme==='dark';
  const nextTheme=isDark?'light':'dark';
  button.setAttribute('aria-label','Ativar modo '+(nextTheme==='dark'?'escuro':'claro'));
  button.title='Ativar modo '+(nextTheme==='dark'?'escuro':'claro');
}
document.getElementById('themeBtn').onclick=()=>{
  const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
  document.documentElement.dataset.theme=theme;
  localStorage.setItem(THEME,theme);
  syncThemeButton();
};
document.documentElement.dataset.theme=localStorage.getItem(THEME)||'light';
syncThemeButton();document.getElementById('weightDate').max=localDate();document.getElementById('weightDate').value=localDate();saveDB();renderRoutines();renderCatalogCount();renderActivityCatalog();renderActivityCatalogCount();renderActivityTypeOptions();renderTrainingDays();drawChart('dashboardWeightChart');resetActivityForm();renderActivityHistory();renderActiveWorkoutShortcut();setTimeout(()=>{Promise.resolve(window.MeutreinoCloud?.ready).catch(error=>console.error('Falha ao inicializar sincronização:',error)).then(()=>{if(window.MeutreinoCloud?.user)resumeWorkoutDraft()})},250);
if ('serviceWorker' in navigator) {
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
      .then(registration=>registration?.update?.())
      .catch(err=>console.error('Falha ao registrar modo offline:',err));
  });
}
