/* Persistência local, migração e modelo de dados */
const {normalizeActivityCatalog,normalizeImportedBackup,normalizeStoredData,exerciseKey,LIMITS,cleanText,textLength,truncateText,validText,validNumber,isValidDateString}=window.MeuTreinoCore;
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
db=normalizeStoredData(db);
let currentRoutine=null,workout=null;
let quotaWarned=false;
function pruneLocalHistory(){try{Object.keys(localStorage).filter(k=>k.startsWith('meuTreinoHistoryV1')).forEach(k=>{try{const list=JSON.parse(localStorage.getItem(k)||'[]');if(Array.isArray(list)&&list.length>3)localStorage.setItem(k,JSON.stringify(list.slice(0,3)))}catch{}})}catch{}}
function safeSetItem(key,value){try{localStorage.setItem(key,value);return true}catch{pruneLocalHistory();try{localStorage.setItem(key,value);return true}catch{if(!quotaWarned){quotaWarned=true;try{toast('Espaço local cheio: baixe uma cópia em Configurações.')}catch{}}return false}}}
function saveDB(){const serialized=JSON.stringify(db),hasActiveCachedAccount=CACHED_ACCOUNT_ID&&localStorage.getItem(CLOUD_LAST_USER_KEY)===CACHED_ACCOUNT_ID,storageKey=window.MeutreinoCloud?.dataKey?.()||(hasActiveCachedAccount?KEY+':'+CACHED_ACCOUNT_ID:KEY);safeSetItem(storageKey,serialized);window.MeutreinoCloud?.queueSave?.()}
const {parseDecimalInput,formatDecimalInput,formatOneDecimal,plural,esc,localDate,dateLabel,stampLabel,shortStampLabel,workoutTopMetaLabel}=window.MeuTreinoCore;
function validNameInput(value,max,label){const name=validText(value,max);if(!name)toast(label+' deve ter de 1 a '+max+' caracteres');return name}
async function confirmOldDate(date){return date>=LIMITS.confirmBeforeDate||await appConfirm('Data muito antiga?',{message:'Confira o ano informado antes de salvar.',confirmText:'Salvar assim mesmo'})}
function workoutDraftStorageKey(){return window.MeutreinoCloud?.draftKey?.()||(CACHED_ACCOUNT_ID?DRAFT_KEY+':'+CACHED_ACCOUNT_ID:DRAFT_KEY)}
/* Navegação e fichas de treino */
let currentPage='login';
let settingsReturnPage='home';
function showPage(p,fromPopState=false){
  document.body.classList.remove('auth-pending');
  document.getElementById('exercisePicker')?.classList.add('hidden');
  const target=document.getElementById('page-'+p);
  if(!target)return;
  const changed=p!==currentPage;
  if(p==='settings'&&currentPage!=='settings'&&currentPage!=='login')settingsReturnPage=currentPage;
  if(changed&&!fromPopState)history.pushState({meuTreinoPage:p},'',location.href);
  currentPage=p;
  const settingsButton=document.getElementById('settingsBtn');
  if(settingsButton){settingsButton.classList.toggle('hidden',p==='login');if(p==='settings')settingsButton.setAttribute('aria-current','page');else settingsButton.removeAttribute('aria-current')}
  document.getElementById('appNavigation')?.classList.toggle('hidden',p==='login');
  document.querySelector('header')?.classList.toggle('hidden',p==='login');document.body.classList.toggle('login-active',p==='login');
  ['login','home','calendar','exercises','routine','workout','weight','analysis','edit-session','catalog','activity-catalog','activities','settings'].forEach(name=>{
    const section=document.getElementById('page-'+name);
    if(section)section.classList.toggle('hidden',name!==p);
  });
  document.getElementById('tab-home').classList.toggle('active',p==='home'||p==='calendar');
  document.getElementById('tab-exercises').classList.toggle('active',['exercises','routine','workout','analysis','edit-session','catalog'].includes(p));
  document.getElementById('tab-activities').classList.toggle('active',['activities','activity-catalog'].includes(p));
  document.getElementById('tab-weight').classList.toggle('active',p==='weight');

  if(p==='home'){
    renderTrainingDays();
    drawChart('dashboardWeightChart');
    renderActiveWorkoutShortcut();
  }else if(p==='calendar'){
    renderFullCalendar();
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

  if(changed)window.scrollTo({top:0,behavior:'instant'});
}
function settingsBack(){const target=settingsReturnPage||'home';showPage(target,true);history.replaceState({meuTreinoPage:target},'',location.href)}
/* Parâmetros de chrome medidos da tela real de cada aparelho: cabeçalho e
   navegação viram --header-height/--tabs-height, e as telas que fecham a
   página (Peso, catálogos, Academia) derivam a altura só desses parâmetros
   e dos espaçamentos únicos, sem medida solta por tela. */
function syncChromeHeights(){
  const header=document.querySelector('header');
  const tabs=document.querySelector('.tabs');
  if(header&&header.getBoundingClientRect().height>0)document.documentElement.style.setProperty('--header-height',header.getBoundingClientRect().height+'px');
  if(tabs&&tabs.getBoundingClientRect().height>0)document.documentElement.style.setProperty('--tabs-height',tabs.getBoundingClientRect().height+'px');
}
syncChromeHeights();
if('ResizeObserver' in window){
  const chromeObserver=new ResizeObserver(syncChromeHeights);
  [document.querySelector('header'),document.querySelector('.tabs')].filter(Boolean).forEach(el=>{
    try{chromeObserver.observe(el,{box:'border-box'})}catch{chromeObserver.observe(el)}
  });
}
/* Bloquear o celular ou sair e voltar com campo focado faz o Android
   reabrir o teclado e revelar o campo, mudando a posição do card.
   Tirar o foco ao ocultar impede a reabertura automática: ao voltar,
   a tela está exatamente onde estava, sem teclado e sem salto. */
function blurWorkoutFieldOnHide(){
  const field=document.activeElement;
  if(field&&field.matches?.('#page-workout input'))field.blur();
}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden')blurWorkoutFieldOnHide();
});
window.addEventListener('pagehide',blurWorkoutFieldOnHide);
history.replaceState({meuTreinoPage:'login'},'',location.href);
window.addEventListener('popstate',event=>{
  const picker=document.getElementById('exercisePicker');
  if(picker&&!picker.classList.contains('hidden')){picker.classList.add('hidden');return}
  const previous=event.state&&event.state.meuTreinoPage;
  const authenticated=Boolean(window.MeutreinoCloud?.user);
  if(!authenticated){
    showPage('login',true);
    history.replaceState({meuTreinoPage:'login'},'',location.href);
    return;
  }
  showPage(previous==='login'?'home':(previous||'home'),true);
});
async function createRoutine(){if(db.routines.length>=LIMITS.routines){toast('Limite de fichas atingido');return}const n=await appPrompt('Criar ficha',{label:'Nome da ficha',placeholder:'Ex.: Treino A',maxLength:LIMITS.routineName});if(n===null)return;const name=validNameInput(n,LIMITS.routineName,'O nome da ficha');if(!name)return;if(db.routines.some(r=>exerciseKey(r.name)===exerciseKey(name))){toast('Já existe uma ficha com esse nome');return}let r={id:Date.now(),name,exercises:[],archived:false};db.routines.push(r);saveDB();openRoutine(r.id)}
function renderCatalogCount(){let el=document.getElementById('catalogCount');if(el)el.textContent=db.exercises.length}
function renderRoutines(){let el=document.getElementById('routines'),active=db.routines.filter(r=>!r.archived),arch=db.routines.filter(r=>r.archived);if(!active.length){el.innerHTML='<div class="panel emptyState"><b>Crie sua primeira ficha</b><div class="muted small top">Monte uma ficha com seus exercícios para iniciar treinos e acompanhar cargas.</div></div>'}else{el.innerHTML=active.map(r=>`<div class="panel routineCard" data-routine-id="${r.id}" role="button" tabindex="0" aria-label="Abrir ficha ${esc(r.name)}" data-onclick="if(!event.target.closest('button,.routineCardGrip'))openRoutine(${r.id})" data-onkeydown="if(event.key==='Enter'&&event.target===this)openRoutine(${r.id})"><div class="row"><span class="routineCardGrip" role="button" tabindex="0" aria-label="Reordenar ficha ${esc(r.name)}" title="Segure e arraste para mudar a ordem" data-onpointerdown="startRoutineDrag(event,${r.id})" data-onkeydown="moveRoutineByKeyboard(event,${r.id})"><span aria-hidden="true">⠿</span></span><div class="grow"><b>${esc(r.name)}</b><div class="muted small">${plural(r.exercises.length,'exercício','exercícios')} · ${plural(db.sessions.filter(s=>s.routineId===r.id).length,'treino','treinos')}</div></div><button type="button" class="dotsBtn" aria-label="Ações da ficha ${esc(r.name)}" data-onclick="openRoutineActions(${r.id})">${dotsIcon}</button></div></div>`).join('')}let ae=document.getElementById('archivedRoutines');ae.innerHTML=arch.length?`<details class="archivedDetails"><summary>Fichas arquivadas · ${arch.length}</summary>${arch.map(r=>`<div class="catalogRow archivedRow"><span class="grow catalogRowName">${esc(r.name)}</span><button type="button" class="dotsBtn" aria-label="Ações da ficha arquivada ${esc(r.name)}" data-onclick="openArchivedRoutineActions(${r.id})">${dotsIcon}</button></div>`).join('')}</details>`:'';}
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
function animateListReflow(list,itemSelector,before){
  [...list.querySelectorAll(itemSelector)].forEach(node=>{
    const previous=before.get(node);
    if(!previous)return;
    const next=node.getBoundingClientRect(),delta=previous.top-next.top;
    if(Math.abs(delta)<1)return;
    node.animate([{transform:'translateY('+delta+'px)'},{transform:'translateY(0)'}],{duration:230,easing:'cubic-bezier(.2,.75,.25,1)'});
  });
}
function startListDrag(event,config){
  if(event.button!==undefined&&event.button!==0||config.isActive())return;
  const handle=this,item=handle.closest(config.itemSelector),list=item?config.getList(item):null;
  if(!item||!list||(config.requireParent&&item.parentElement!==list))return;
  event.preventDefault();
  const rect=item.getBoundingClientRect(),ghost=item.cloneNode(true);
  ghost.classList.add(config.ghostClass);
  if(config.cleanGhost){
    ghost.setAttribute('aria-hidden','true');
    ghost.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  }
  Object.assign(ghost.style,{width:rect.width+'px',left:rect.left+'px',top:rect.top+'px',height:rect.height+'px'});
  document.body.appendChild(ghost);
  item.classList.add(config.draggingClass);
  try{handle.setPointerCapture(event.pointerId)}catch{}
  const drag={item,ghost,list,pointerId:event.pointerId,startY:event.clientY,lastY:event.clientY,moved:false,originalOrder:config.originalOrder(list)};
  config.setActive(drag);
  const move=e=>{
    if(!config.isActive()||e.pointerId!==drag.pointerId)return;
    const delta=e.clientY-drag.startY;
    if(Math.abs(delta)>4)drag.moved=true;
    drag.lastY=e.clientY;
    drag.ghost.style.transform='translate3d(0,'+delta+'px,0) scale(1.025)';
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest(config.itemSelector);
    if(target&&target!==drag.item&&target.parentElement===drag.list){
      const bounds=target.getBoundingClientRect(),before=e.clientY<bounds.top+bounds.height/2;
      const shouldMove=before?drag.item.nextElementSibling!==target:target.nextElementSibling!==drag.item;
      if(shouldMove){
        const positions=new Map([...drag.list.querySelectorAll(config.itemSelector)].filter(node=>node!==drag.item).map(node=>[node,node.getBoundingClientRect()]));
        if(before)drag.list.insertBefore(drag.item,target);
        else drag.list.insertBefore(drag.item,target.nextElementSibling);
        animateListReflow(drag.list,config.itemSelector,positions);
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
    drag.item.classList.remove(config.draggingClass);
    config.setActive(null);
  };
  const finish=e=>{
    if(e&&e.pointerId!==drag.pointerId)return;
    const finalIds=[...drag.list.querySelectorAll(config.itemSelector)].map(config.idOf);
    const changed=finalIds.some((id,index)=>id!==drag.originalOrder[index]);
    cleanup();
    if(changed)config.onFinish(finalIds);
    if(drag.moved&&navigator.vibrate)navigator.vibrate(12);
  };
  const cancel=e=>{
    if(e&&e.pointerId!==drag.pointerId)return;
    const byId=new Map([...drag.list.querySelectorAll(config.itemSelector)].map(node=>[config.idOf(node),node]));
    drag.originalOrder.forEach(id=>{const node=byId.get(Number(id));if(node)drag.list.appendChild(node)});
    cleanup();
  };
  document.addEventListener('pointermove',move,{passive:true});
  document.addEventListener('pointerup',finish);
  document.addEventListener('pointercancel',cancel);
}
function startRoutineDrag(event,id){
  startListDrag.call(this,event,{
    itemSelector:'.routineCard',ghostClass:'routineCardGhost',draggingClass:'routineCardDragging',cleanGhost:true,requireParent:true,
    isActive:()=>routineCardDrag,setActive:drag=>{routineCardDrag=drag},
    getList:()=>document.getElementById('routines'),
    idOf:node=>Number(node.dataset.routineId),
    originalOrder:list=>[...list.querySelectorAll('.routineCard')].map(node=>Number(node.dataset.routineId)),
    onFinish:finalIds=>{
      const byId=new Map(db.routines.filter(r=>!r.archived).map(r=>[Number(r.id),r]));
      const active=finalIds.map(routineId=>byId.get(routineId)).filter(Boolean);
      db.routines=[...active,...db.routines.filter(r=>r.archived)];
      saveDB();renderRoutines();
      toast('Ordem das fichas atualizada');
    }
  });
}
function duplicateRoutine(id){let src=db.routines.find(r=>r.id===id);if(!src)return;if(db.routines.length>=LIMITS.routines){toast('Limite de fichas atingido');return}let copy=JSON.parse(JSON.stringify(src));copy.id=Date.now();let suffix=' (cópia)',base=truncateText(src.name,LIMITS.routineName-suffix.length);copy.name=base+suffix;let n=2;while(db.routines.some(r=>exerciseKey(r.name)===exerciseKey(copy.name))){suffix=' (cópia '+n+++')';copy.name=truncateText(src.name,LIMITS.routineName-suffix.length)+suffix}copy.archived=false;db.routines.push(copy);saveDB();renderRoutines();toast('Ficha duplicada')}
const dotsIcon='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
function openArchivedRoutineActions(id){const r=db.routines.find(x=>x.id===id);if(!r)return;openActionSheet(r.name,sheetAction('Restaurar ficha','restoreRoutine('+id+')')+'<div class="sheetDivider"></div>'+sheetAction('Excluir ficha','deleteRoutine('+id+')',true))}
function openRoutineActions(id){const r=db.routines.find(x=>x.id===id);if(!r)return;openActionSheet(r.name,sheetAction('Duplicar ficha','duplicateRoutine('+id+')')+sheetAction('Arquivar ficha','archiveRoutine('+id+')')+'<div class="sheetDivider"></div>'+sheetAction('Excluir ficha','deleteRoutine('+id+')',true))}
async function archiveRoutine(id){let r=db.routines.find(x=>x.id===id);if(!r||!await appConfirm('Arquivar ficha?',{message:'O histórico de treinos desta ficha será preservado.',confirmText:'Arquivar'}))return;r.archived=true;saveDB();renderRoutines()}
function restoreRoutine(id){let r=db.routines.find(x=>x.id===id);if(r){r.archived=false;saveDB();renderRoutines()}}
async function deleteRoutine(id){let r=db.routines.find(x=>x.id===id);if(!r)return;let count=db.sessions.filter(s=>s.routineId===id).length;let detail=count?`Também serão excluídos ${plural(count,'treino','treinos')} do histórico desta ficha.`:'Esta ficha não tem treinos registrados.';if(!await appConfirm('Excluir ficha definitivamente?',{message:`Excluir “${r.name}”? ${detail} Esta ação não pode ser desfeita.`,confirmText:'Excluir',tone:'danger'}))return;recordHistorySnapshot('Antes de excluir a ficha '+r.name);db.routines=db.routines.filter(x=>x.id!==id);db.sessions=db.sessions.filter(s=>s.routineId!==id);if(currentRoutine?.id===id){currentRoutine=null;showPage('exercises')}saveDB();renderRoutines();toast('Ficha excluída')}
function renderTrainingDays(){const today=new Date();today.setHours(12,0,0,0);const start=new Date(today);start.setDate(today.getDate()-today.getDay()-14);const gymDates=new Set(db.sessions.map(s=>localDate(new Date(s.startedAt))));const activityDates=new Set((db.activities||[]).map(a=>a.date));const days=[];for(let i=0;i<21;i++){const d=new Date(start);d.setDate(start.getDate()+i);const future=d>today,key=localDate(d),gym=!future&&gymDates.has(key),other=!future&&activityDates.has(key);days.push({key,day:d.getDate(),gym,other,today:key===localDate(today),future})}document.getElementById('daysTrainedCount').textContent=days.filter(d=>d.gym||d.other).length+' dias';const onboarding=document.getElementById('homeOnboarding');const isEmptyHome=!(db.routines.length||db.sessions.length||(db.activities||[]).length||Object.keys(db.weights||{}).length);if(onboarding)onboarding.classList.toggle('hidden',!isEmptyHome);document.querySelector('.dashboardWeightPanel')?.classList.toggle('hidden',isEmptyHome);const wLegend=document.getElementById('dashboardWeightLegend');if(wLegend)wLegend.classList.toggle('hidden',!Object.keys(db.weights||{}).length);document.getElementById('trainingDays').innerHTML=days.map(d=>{const cls=d.gym&&d.other?'bothActivities':d.gym?'trained':d.other?'otherActivity':'';const label=d.gym&&d.other?'academia e cardio/esporte':d.gym?'academia':d.other?'cardio/esporte':'sem atividade';return `<button type="button" class="dayCell ${cls} ${d.today?'today':''} ${d.future?'future':''}" title="${d.key} · ${d.future?'data futura':label}" aria-label="${d.key} · ${label}" data-onclick="openDaySummary('${d.key}')" ${d.future?'disabled':''}>${d.day}</button>`}).join('')}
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
    parts.push(`<article class="daySummaryEntry"><div class="daySummaryEntryHead"><b>Academia · ${esc(session.routineName||'Treino')}</b><span class="pill">${plural(completed.length,'exercício','exercícios')}</span></div><div class="muted small">${new Date(session.startedAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</div>${completed.length?'<ul>'+completed.map(ex=>'<li>'+esc(ex.name)+' · '+plural(ex.sets.length,'série','séries')+'</li>').join('')+'</ul>':'<div class="muted small top">Sem exercícios registrados.</div>'}</article>`);
  });
  activities.forEach(activity=>{
    const details=[activity.duration?activity.duration+' min':null,activity.distance>0?activity.distance+' km':null,activity.calories>0?activity.calories+' kcal':null].filter(Boolean).join(' · ');
    parts.push(`<article class="daySummaryEntry"><div class="daySummaryEntryHead"><b>${esc(activity.type)}</b><span class="pill">Cardio / esporte</span></div>${details?'<div class="muted small">'+esc(details)+'</div>':''}${activity.notes?'<div class="note">'+esc(activity.notes)+'</div>':''}</article>`);
  });
  content.innerHTML=parts.length?parts.join(''):'<div class="empty">Nenhuma atividade registrada neste dia.</div>';
  dialog.showModal();
}
function openRoutine(id){editingRoutineFromWorkout=false;currentRoutine=db.routines.find(r=>r.id===id);showPage('routine')}
async function editRoutineName(){let n=await appPrompt('Renomear ficha',{label:'Nome da ficha',value:currentRoutine.name,maxLength:LIMITS.routineName});if(n===null)return;const name=validNameInput(n,LIMITS.routineName,'O nome da ficha');if(!name)return;if(db.routines.some(r=>r.id!==currentRoutine.id&&exerciseKey(r.name)===exerciseKey(name))){toast('Já existe uma ficha com esse nome');return}currentRoutine.name=name;saveDB();renderRoutine()}
function normalizeSetCount(value){const n=Math.round(Number(value));return Number.isFinite(n)?Math.min(10,Math.max(1,n)):3}
let pendingRoutineSetCount=3;
function changePendingSetCount(delta){pendingRoutineSetCount=normalizeSetCount(pendingRoutineSetCount+delta);const el=document.getElementById('pendingSetCount');if(el)el.textContent=plural(pendingRoutineSetCount,'série','séries')}
function changeRoutineSetCount(index,delta){const exercise=currentRoutine?.exercises[index];if(!exercise)return;exercise.setCount=normalizeSetCount(normalizeSetCount(exercise.setCount)+delta);saveDB();const el=document.getElementById('routineSetCount-'+index);if(el)el.textContent=plural(exercise.setCount,'série','séries')}
let routineExerciseDrag=null;
let editingRoutineFromWorkout=false;
function routineBack(){if(editingRoutineFromWorkout){saveRoutineEditsToWorkout();return}showPage('exercises')}
function editRoutineFromWorkout(){if(!workout)return;const routine=db.routines.find(r=>String(r.id)===String(workout.routineId));if(routine)currentRoutine=routine;editingRoutineFromWorkout=true;renderRoutine();showPage('routine')}
function saveRoutineEditsToWorkout(){
  if(!workout||!currentRoutine){editingRoutineFromWorkout=false;showPage('workout');return}
  const previous=new Map(workout.exercises.map(entry=>[String(entry.exerciseId),entry]));
  workout.routineName=currentRoutine.name;
  workout.exercises=currentRoutine.exercises.map(exercise=>{
    const existing=previous.get(String(exercise.id));
    const target=normalizeSetCount(exercise.setCount);
    const sets=existing?existing.sets.map(set=>({...set})):[];
    while(sets.length<target)sets.push({weight:'',reps:''});
    while(sets.length>target&&String(sets[sets.length-1].weight??'').trim()===''&&String(sets[sets.length-1].reps??'').trim()==='')sets.pop();
    return {exerciseId:exercise.id,name:exercise.name,notes:db.exercises.find(c=>String(c.id)===String(exercise.id))?.notes||exercise.notes||'',sets};
  });
  editingRoutineFromWorkout=false;
  document.getElementById('workoutTitle').textContent=workout.routineName;
  persistWorkoutDraft();renderWorkout();showPage('workout');toast('Ficha atualizada no treino');
}
function renderRoutine(){
  if(!currentRoutine)return;
  document.getElementById('routineTitle').textContent=currentRoutine.name;
  const startBtn=document.getElementById('routineStartBtn');
  if(startBtn){if(editingRoutineFromWorkout){startBtn.textContent='Salvar e voltar ao treino';startBtn.onclick=saveRoutineEditsToWorkout}else{const active=workout||readSavedWorkoutDraft()?.draft?.workout;startBtn.textContent=active&&String(active.routineId)===String(currentRoutine.id)?'▶ Continuar treino':'▶ Iniciar treino';startBtn.onclick=()=>beginWorkout()}}
  const backBtn=document.getElementById('routineBackBtn');if(backBtn)backBtn.setAttribute('aria-label',editingRoutineFromWorkout?'Salvar e voltar ao treino':'Voltar para exercícios');
  const exercises=document.getElementById('routineExercises');
  exercises.innerHTML=currentRoutine.exercises.length
    ?currentRoutine.exercises.map((exercise,index)=>'<div class="item routineExerciseItem" data-exercise-id="'+esc(exercise.id)+'"><div class="row"><span class="routineExerciseGrip" role="button" tabindex="0" aria-label="Reordenar '+esc(exercise.name)+'" title="Segure e arraste para mudar a ordem" data-onpointerdown="startRoutineExerciseDrag(event)" data-onkeydown="moveRoutineExerciseByKeyboard(event,'+index+')"><span aria-hidden="true">⠿</span></span><span class="grow routineExerciseMain"><span class="routineExerciseName"><b>'+esc(exercise.name)+'</b></span><span class="stepper stepperCompact" role="group" aria-label="Séries de '+esc(exercise.name)+'"><button type="button" aria-label="Diminuir séries de '+esc(exercise.name)+'" data-onclick="changeRoutineSetCount('+index+',-1)">−</button><span id="routineSetCount-'+index+'">'+plural(normalizeSetCount(exercise.setCount),'série','séries')+'</span><button type="button" aria-label="Aumentar séries de '+esc(exercise.name)+'" data-onclick="changeRoutineSetCount('+index+',1)">+</button></span></span><button type="button" class="removeBtn" aria-label="Remover '+esc(exercise.name)+'" data-onclick="removeRoutineExercise('+index+')">×</button></div></div>').join('')
    :'<div class="empty">Selecione exercícios do catálogo para montar esta ficha.</div>';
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
function startRoutineExerciseDrag(event){
  if(!currentRoutine)return;
  startListDrag.call(this,event,{
    itemSelector:'.routineExerciseItem',ghostClass:'routineExerciseGhost',draggingClass:'routineExerciseDragging',
    isActive:()=>routineExerciseDrag,setActive:drag=>{routineExerciseDrag=drag},
    getList:item=>item.parentElement,
    idOf:node=>Number(node.dataset.exerciseId),
    originalOrder:()=>currentRoutine.exercises.map(ex=>ex.id),
    onFinish:finalIds=>{
      const byId=new Map(currentRoutine.exercises.map(ex=>[Number(ex.id),ex]));
      currentRoutine.exercises=finalIds.map(id=>byId.get(id)).filter(Boolean);
      saveDB();
      renderRoutine();
      toast('Ordem dos exercícios atualizada');
    }
  });
}
function openWeightActions(day){const label=day.split('-').reverse().join('/');openActionSheet('Peso de '+label,sheetAction('Editar registro',"editWeight('"+day+"')")+'<div class="sheetDivider"></div>'+sheetAction('Excluir registro',"deleteWeight('"+day+"')",true))}
function openSessionDetails(id){const session=db.sessions.find(item=>item.id===id);if(!session)return;const done=session.exercises.filter(exercise=>exercise.sets&&exercise.sets.length);const meta='<div class="sessionSheetMeta"><span class="muted small">'+esc(shortStampLabel(session.startedAt||session.date))+'</span><span class="pill">'+done.length+' de '+plural(session.exercises.length,'exercício realizado','exercícios realizados')+'</span></div>';const list=done.length?'<ul class="historyExerciseList sessionSheetList">'+done.map(exercise=>'<li>'+esc(exercise.name)+' · '+plural(exercise.sets.length,'série','séries')+'</li>').join('')+'</ul>':'<div class="muted small">Sem exercícios registrados.</div>';openActionSheet(session.routineName,meta+list+'<div class="sheetDivider"></div>'+sheetAction('Relatório','viewSession('+session.id+')')+sheetAction('Editar','editSession('+session.id+')')+sheetAction('Excluir','deleteSession('+session.id+')',true))}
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
    :list.length?list.map(session=>{const when=new Date(session.startedAt||session.date);const pad=n=>String(n).padStart(2,'0');const dateText=Number.isNaN(when.getTime())?String(session.date||''):pad(when.getDate())+'/'+pad(when.getMonth()+1)+'/'+when.getFullYear();return '<div class="item historyItem"><button type="button" class="tableRowButton historyRowButton" aria-label="Detalhes do treino de '+esc(dateText)+'" data-onclick="openSessionDetails('+session.id+')"><span>'+esc(dateText)+'</span><span class="tableChevron" aria-hidden="true">›</span></button></div>'}).join('')
    :all.length?'<div class="empty">Nenhum treino no período selecionado. Ajuste as datas ou exiba desde o primeiro registro.</div>':'<div class="empty">Ainda não há treinos registrados nesta ficha.</div>';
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
function historyPeriodLabel(preset){
  return preset==='all'?'Desde o primeiro registro':preset==='custom'?'Escolher datas':'Últimos 30 dias';
}
function updateHistoryPeriodUI(scope,preset){
  const wrapper=document.getElementById(scope+'HistoryFilters');
  if(!wrapper)return;
  wrapper.querySelectorAll('.historyPeriodMenu [data-range]').forEach(btn=>btn.setAttribute('aria-selected',String(btn.dataset.range===preset)));
  const summary=document.getElementById(scope+'HistoryPeriodSummary');
  if(summary){
    if(preset==='custom'){
      const start=document.getElementById(scope+'HistoryStart')?.value;
      const end=document.getElementById(scope+'HistoryEnd')?.value;
      const fmt=value=>value?value.split('-').reverse().join('/'):'';
      summary.textContent=start&&end?fmt(start)+' a '+fmt(end):'Escolher datas';
    }else{
      summary.textContent=historyPeriodLabel(preset);
    }
  }
  const fields=wrapper.querySelector('.historyDateFields');
  if(fields)fields.classList.toggle('hidden',preset!=='custom');
}
function closeHistoryPeriodMenus(exceptScope=null){
  ['activity','routine','weight','exercise'].forEach(scope=>{
    if(scope===exceptScope)return;
    document.getElementById(scope+'HistoryPeriodMenu')?.classList.add('hidden');
    document.getElementById(scope+'HistoryPeriodBtn')?.setAttribute('aria-expanded','false');
  });
}
function toggleHistoryPeriodMenu(scope){
  const menu=document.getElementById(scope+'HistoryPeriodMenu');
  const button=document.getElementById(scope+'HistoryPeriodBtn');
  if(!menu||!button)return;
  const opening=menu.classList.contains('hidden');
  closeHistoryPeriodMenus(scope);
  menu.classList.toggle('hidden',!opening);
  button.setAttribute('aria-expanded',String(opening));
}
document.addEventListener('click',event=>{
  if(!event.target.closest('.historyPeriod'))closeHistoryPeriodMenus();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape')closeHistoryPeriodMenus();
});
function setHistoryRange(scope,preset){
  const start=document.getElementById(scope+'HistoryStart');
  const end=document.getElementById(scope+'HistoryEnd');
  const wrapper=document.getElementById(scope+'HistoryFilters');
  if(!start||!end||!wrapper)return;
  if(preset==='all'){start.value='';end.value='';}
  else if(preset==='30'){const today=localDate();const from=new Date(today+'T12:00:00');from.setDate(from.getDate()-29);start.value=localDate(from);end.value=today;}
  else if(!start.value||!end.value){const today=localDate();const from=new Date(today+'T12:00:00');from.setDate(from.getDate()-29);start.value=localDate(from);end.value=today;}
  wrapper.dataset.initialized='true';
  wrapper.dataset.range=preset;
  updateHistoryPeriodUI(scope,preset);
  closeHistoryPeriodMenus();
  renderHistoryScope(scope);
}
function renderHistoryScope(scope){if(scope==='activity')renderActivityHistory();else if(scope==='routine')renderRoutineHistory();else if(scope==='weight')renderWeight();else if(scope==='exercise')renderExerciseHistoryList()}
function historyCustomChanged(scope){
  const wrapper=document.getElementById(scope+'HistoryFilters');
  if(wrapper)wrapper.dataset.range='custom';
  updateHistoryPeriodUI(scope,'custom');
  renderHistoryScope(scope);
}
/* Catálogo global de exercícios */
async function createCatalogExercise(){let n=await appPrompt('Cadastrar exercício',{label:'Nome do exercício',confirmText:'Continuar',maxLength:LIMITS.exerciseName});if(n===null)return;if(!n.trim()){await appAlert('Nome inválido','O nome do exercício não pode ficar vazio.');return}let name=validNameInput(n,LIMITS.exerciseName,'O nome do exercício');if(!name)return;if(db.exercises.length>=LIMITS.exercises){toast('Limite de exercícios atingido');return}if(db.exercises.some(e=>exerciseKey(e.name)===exerciseKey(name))){toast('Este exercício já existe no catálogo');return}let notes=await appPrompt('Observações do exercício',{label:'Observações / configurações (opcional)',multiline:true,confirmText:'Salvar',maxLength:LIMITS.exerciseNotes});if(notes===null)return;db.exercises.push({id:Date.now(),name,notes:cleanText(notes,{multiline:true}),createdAt:new Date().toISOString()});saveDB();renderCatalog();renderCatalogCount();if(currentRoutine)renderRoutine();toast('Exercício cadastrado no catálogo')}
async function editCatalogExercise(id){let e=db.exercises.find(x=>x.id===id);if(!e)return;let n=await appPrompt('Editar exercício',{label:'Nome do exercício',value:e.name,confirmText:'Continuar',maxLength:LIMITS.exerciseName});if(n===null)return;if(!n.trim()){await appAlert('Nome inválido','O nome do exercício não pode ficar vazio.');return}let name=validNameInput(n,LIMITS.exerciseName,'O nome do exercício');if(!name)return;if(db.exercises.some(x=>x.id!==id&&exerciseKey(x.name)===exerciseKey(name))){toast('Já existe um exercício com esse nome');return}let notes=await appPrompt('Editar observações',{label:'Observações / configurações do exercício',value:e.notes||'',multiline:true,confirmText:'Salvar',maxLength:LIMITS.exerciseNotes});if(notes===null)return;let old=e.name;e.name=name;e.notes=cleanText(notes,{multiline:true});db.routines.forEach(r=>r.exercises.forEach(x=>{if(x.id===id)x.name=name}));db.sessions.forEach(s=>s.exercises.forEach(x=>{if(x.exerciseId===id||(!x.exerciseId&&exerciseKey(x.name)===exerciseKey(old))){x.name=name;x.exerciseId=id}}));saveDB();renderCatalog();renderCatalogCount();if(currentRoutine)renderRoutine();toast('Exercício atualizado no catálogo e nas fichas')}
async function deleteCatalogExercise(id){let e=db.exercises.find(x=>x.id===id);if(!e)return;let used=db.routines.some(r=>r.exercises.some(x=>x.id===id))||db.sessions.some(s=>s.exercises.some(x=>x.exerciseId===id));if(used){await appAlert('Exercício em uso','Este exercício já está em uma ficha ou no histórico. Remova-o das fichas antes de excluir do catálogo. O histórico será preservado.');return}if(!await appConfirm('Excluir exercício do catálogo?',{message:'Excluir “'+e.name+'” do catálogo?',confirmText:'Excluir',tone:'danger'}))return;recordHistorySnapshot('Antes de excluir o exercício '+e.name);const index=db.exercises.findIndex(x=>x.id===id);db.exercises=db.exercises.filter(x=>x.id!==id);saveDB();renderCatalog();renderCatalogCount();toast('Exercício excluído','Desfazer',()=>{db.exercises.splice(Math.min(index,db.exercises.length),0,e);saveDB();renderCatalog();renderCatalogCount()})}
function renderCatalog(){let list=document.getElementById('catalogList');if(!list)return;let q=exerciseKey(document.getElementById('catalogSearch')?.value||''),items=db.exercises.filter(e=>exerciseKey(e.name).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));let count=document.getElementById('catalogPageCount');if(count)count.textContent=items.length+' de '+db.exercises.length+' exercícios';list.innerHTML=items.length?items.map(e=>`<div class="catalogRow"><span class="grow catalogRowName"><b>${esc(e.name)}</b>${e.notes?`<small>${esc(e.notes)}</small>`:''}</span><button type="button" class="dotsBtn" aria-label="Ações do exercício ${esc(e.name)}" data-onclick="openCatalogExerciseActions(${e.id})">${dotsIcon}</button></div>`).join(''):'<div class="empty">Nenhum exercício encontrado. Cadastre um novo.</div>'}

function openCatalogExerciseActions(id){const e=db.exercises.find(x=>x.id===id);if(!e)return;openActionSheet(e.name,(e.notes?'<p class="sheetText">'+esc(e.notes)+'</p>':'')+sheetAction('Editar exercício','editCatalogExercise('+id+')')+'<div class="sheetDivider"></div>'+sheetAction('Excluir exercício','deleteCatalogExercise('+id+')',true))}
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
async function deleteSession(id){if(!await appConfirm('Excluir treino do histórico?',{message:'Esta ação não pode ser desfeita.',confirmText:'Excluir',tone:'danger'}))return;recordHistorySnapshot('Antes de excluir um treino do histórico');db.sessions=db.sessions.filter(s=>s.id!==id);saveDB();renderRoutine();renderRoutines();toast('Treino excluído')}
let selectedCatalogExerciseId=null;
let exercisePickerContext={mode:'routine'};
function openExercisePicker(context={mode:'routine'}){exercisePickerContext=context;const picker=document.getElementById('exercisePicker');const sheet=picker?.querySelector('.sheet');if(sheet)sheet.style.transform='';if(picker.classList.contains('hidden'))history.pushState({meuTreinoPage:currentPage,meuTreinoSheet:true},'',location.href);picker.classList.remove('hidden');let q=document.getElementById('exercisePickerSearch');q.value='';renderExercisePickerList()}
function closeExercisePicker(){const picker=document.getElementById('exercisePicker');if(picker.classList.contains('hidden'))return;if(history.state?.meuTreinoSheet){history.back();return}picker.classList.add('hidden')}
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeExercisePicker()});
function renderExercisePickerList(){let list=document.getElementById('exercisePickerList');if(!list)return;let q=exerciseKey(document.getElementById('exercisePickerSearch')?.value||'');let used=new Set();let currentId=null;if(exercisePickerContext.mode==='routine'&&currentRoutine)used=new Set(currentRoutine.exercises.map(e=>e.id));else if(exercisePickerContext.mode==='edit-add'&&editingSession)used=new Set(editingSession.exercises.map(e=>e.exerciseId));else if(exercisePickerContext.mode==='edit-replace'&&editingSession){used=new Set(editingSession.exercises.map((e,index)=>index===exercisePickerContext.index?null:e.exerciseId));currentId=editingSession.exercises[exercisePickerContext.index]?.exerciseId}let items=db.exercises.filter(e=>!used.has(e.id)&&exerciseKey(e.name).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));list.innerHTML=items.length?items.map(e=>`<button type="button" class="sheetItem" data-onclick="selectCatalogExercise(${e.id})"><span>${esc(e.name)}</span>${e.id===currentId||(exercisePickerContext.mode==='routine'&&e.id===selectedCatalogExerciseId)?'<span aria-hidden="true">✓</span>':''}</button>`).join(''):'<p class="muted">Nenhum exercício encontrado no catálogo.</p>'}
function selectCatalogExercise(id){let source=db.exercises.find(e=>e.id===id);if(!source)return;if(exercisePickerContext.mode==='edit-replace'&&editingSession){const entry=editingSession.exercises[exercisePickerContext.index];if(entry){entry.exerciseId=source.id;entry.name=source.name}closeExercisePicker();renderEditedSession();return}if(exercisePickerContext.mode==='edit-add'&&editingSession){editingSession.exercises.push({exerciseId:source.id,name:source.name,sets:[{weight:'',reps:''},{weight:'',reps:''},{weight:'',reps:''}]});closeExercisePicker();renderEditedSession();return}selectedCatalogExerciseId=id;let label=document.getElementById('exercisePickerLabel');label.textContent=source.name;label.classList.remove('muted');closeExercisePicker()}
function openAddExercisePopup(){selectedCatalogExerciseId=null;pendingRoutineSetCount=3;changePendingSetCount(0);const label=document.getElementById('exercisePickerLabel');label.textContent='Selecione um exercício';label.classList.add('muted');document.getElementById('addExercisePopup').classList.remove('hidden')}
function closeAddExercisePopup(){document.getElementById('addExercisePopup').classList.add('hidden')}
function confirmAddRoutineExercise(){if(!db.exercises.find(e=>e.id===selectedCatalogExerciseId)){toast('Selecione um exercício do catálogo');return}addRoutineExercise();closeAddExercisePopup()}
function addRoutineExercise(){let source=db.exercises.find(e=>e.id===selectedCatalogExerciseId);if(!source){toast('Selecione um exercício do catálogo');openExercisePicker();return}if(currentRoutine.exercises.some(e=>e.id===source.id)){toast('Esse exercício já está nesta ficha');return}if(currentRoutine.exercises.length>=LIMITS.exercisesPerRoutine){toast('Limite de exercícios por ficha atingido');return}currentRoutine.exercises.push({id:source.id,name:source.name,setCount:pendingRoutineSetCount});selectedCatalogExerciseId=null;pendingRoutineSetCount=3;changePendingSetCount(0);let label=document.getElementById('exercisePickerLabel');label.textContent='Selecione um exercício';label.classList.add('muted');saveDB();renderRoutine();toast('Exercício adicionado à ficha')}
async function removeRoutineExercise(i){const removed=currentRoutine.exercises[i];if(!removed)return;if(!await appConfirm('Remover exercício da ficha?',{message:'Remover “'+removed.name+'” desta ficha? O exercício continua no catálogo.',confirmText:'Remover',tone:'danger'}))return;const index=currentRoutine.exercises.indexOf(removed);if(index<0)return;currentRoutine.exercises.splice(index,1);saveDB();renderRoutine();toast('Exercício removido da ficha','Desfazer',()=>{currentRoutine.exercises.splice(Math.min(index,currentRoutine.exercises.length),0,removed);saveDB();renderRoutine()})}
/* Registro de treinos e histórico por exercício */
let refMode='exercise';
let workoutView=localStorage.getItem('meuTreinoWorkoutView')==='list'?'list':'card';
let workoutCardIndex=0;
let referenceModeOpen=false;
function setWorkoutView(view){workoutView=view==='card'?'card':'list';localStorage.setItem('meuTreinoWorkoutView',workoutView);renderWorkout()}
function setWorkoutCardIndex(index){if(!workout)return;const value=index&&typeof index==='object'?index.value:index;workoutCardIndex=Math.max(0,Math.min(workout.exercises.length-1,Number(value)||0));renderWorkout()}
function goWorkoutCardLast(){if(workout)setWorkoutCardIndex(workout.exercises.length-1)}
function moveWorkoutCard(delta){setWorkoutCardIndex(workoutCardIndex+delta)}
/* Arrasto lateral no Card: o card inteiro é a superfície do gesto,
   inclusive campos, título e botão. Toque curto continua sendo tap
   (editar/abrir); só movimento horizontal claro assume o gesto, captura
   o ponteiro e suprime o clique resultante. Movimento vertical claro
   desiste e a rolagem das séries segue nativa via touch-action:pan-y.
   O exercício vizinho entra como preview inerte ao lado, movendo junto
   com o dedo, sem fundo vazio nem salto na troca. */
let workoutCardSwipe=null;
let workoutCardSettling=null;
let workoutCardClickSuppressor=null;
function clearWorkoutCardClickSuppressor(){
  if(!workoutCardClickSuppressor)return;
  document.removeEventListener('click',workoutCardClickSuppressor.handler,{capture:true});
  clearTimeout(workoutCardClickSuppressor.timer);
  workoutCardClickSuppressor=null;
}
function suppressWorkoutCardClick(x,y,pointerId){
  clearWorkoutCardClickSuppressor();
  const endedAt=performance.now();
  const handler=event=>{
    const samePointer=event.pointerId===undefined||event.pointerId===pointerId;
    if(samePointer&&performance.now()-endedAt<500&&Math.hypot(event.clientX-x,event.clientY-y)<32){
      event.stopPropagation();event.preventDefault();
    }
    clearWorkoutCardClickSuppressor();
  };
  workoutCardClickSuppressor={handler,timer:setTimeout(clearWorkoutCardClickSuppressor,550)};
  document.addEventListener('click',handler,{capture:true});
}
function workoutCardPreviewX(swipe){
  return swipe.previewDirection*(swipe.width+swipe.gap)+swipe.dx;
}
function positionWorkoutCardSwipe(swipe){
  swipe.card.style.transform='translate3d('+swipe.dx+'px,0,0)';
  if(swipe.preview)swipe.preview.style.transform='translate3d('+workoutCardPreviewX(swipe)+'px,0,0)';
}
function syncWorkoutCardPreview(swipe){
  const direction=swipe.dx<0?1:-1;
  if(swipe.preview&&swipe.previewDirection===direction)return;
  swipe.preview?.remove();swipe.preview=null;swipe.previewDirection=direction;
  const index=workoutCardIndex+direction;
  if(index<0||index>=workout.exercises.length)return;
  swipe.card.parentElement.insertAdjacentHTML('beforeend',workoutExerciseCardHTML(workout.exercises[index],index,true));
  swipe.preview=swipe.card.parentElement.lastElementChild;
  swipe.preview.inert=true;
}
function cleanupWorkoutCardSwipe(swipe){
  swipe.preview?.remove();
  swipe.card.style.transform='';
  swipe.card.classList.remove('workoutCardDragging');
}
function finalizeWorkoutCardSettling(){
  const settling=workoutCardSettling;
  if(!settling)return;
  workoutCardSettling=null;
  settling.animations.forEach(animation=>animation.cancel());
  if(settling.shouldMove){
    workoutCardIndex+=settling.direction;
    renderWorkout();
    if(navigator.vibrate)navigator.vibrate(12);
  }else{
    cleanupWorkoutCardSwipe(settling.swipe);
  }
}
document.addEventListener('pointerdown',event=>{
  if(workoutView!=='card'||!workout||workoutCardSwipe||(event.button!==undefined&&event.button!==0))return;
  clearWorkoutCardClickSuppressor();
  if(workoutCardSettling)finalizeWorkoutCardSettling();
  const card=event.target.closest?.('#page-workout.workoutCardMode .workoutExerciseCard:not(.workoutCardPreview)')
    ||document.elementFromPoint(event.clientX,event.clientY)?.closest?.('#page-workout.workoutCardMode .workoutExerciseCard:not(.workoutCardPreview)');
  if(!card)return;
  card.classList.add('workoutCardDragging');
  workoutCardSwipe={card,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,dx:0,locked:false,
    lastX:event.clientX,lastTime:event.timeStamp||performance.now(),velocity:0,preview:null,previewDirection:0,
    width:card.offsetWidth,gap:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-block'))||12};
});
document.addEventListener('pointermove',event=>{
  const swipe=workoutCardSwipe;
  if(!swipe||event.pointerId!==swipe.pointerId)return;
  const points=event.getCoalescedEvents?event.getCoalescedEvents():[];
  const point=points.length?points[points.length-1]:event;
  const dx=point.clientX-swipe.startX,dy=point.clientY-swipe.startY;
  if(!swipe.locked){
    if(Math.abs(dy)>=16&&Math.abs(dy)>Math.abs(dx)*1.25){
      swipe.card.classList.remove('workoutCardDragging');workoutCardSwipe=null;return;
    }
    if(Math.abs(dx)<12||Math.abs(dx)<=Math.abs(dy))return;
    swipe.locked=true;
    try{swipe.card.setPointerCapture(event.pointerId)}catch{}
    if(document.activeElement&&swipe.card.contains(document.activeElement))document.activeElement.blur();
  }
  const now=point.timeStamp||performance.now();
  if(now>swipe.lastTime){
    const instant=(point.clientX-swipe.lastX)/(now-swipe.lastTime);
    swipe.velocity=swipe.velocity?swipe.velocity*.65+instant*.35:instant;
  }
  swipe.lastX=point.clientX;swipe.lastTime=now;
  const atEdge=(dx<0&&workoutCardIndex>=workout.exercises.length-1)||(dx>0&&workoutCardIndex<=0);
  swipe.dx=atEdge?dx*.35:dx;
  syncWorkoutCardPreview(swipe);
  positionWorkoutCardSwipe(swipe);
},{passive:true});
function finishWorkoutCardSwipe(event,cancelled=false){
  const swipe=workoutCardSwipe;
  if(!swipe||(event&&event.pointerId!==swipe.pointerId))return;
  workoutCardSwipe=null;
  if(!swipe.locked){swipe.card.classList.remove('workoutCardDragging');return}
  suppressWorkoutCardClick(event?.clientX??swipe.lastX,event?.clientY??swipe.startY,swipe.pointerId);
  const direction=swipe.dx<0?1:-1;
  const canMove=direction>0?workoutCardIndex<workout.exercises.length-1:workoutCardIndex>0;
  const projected=swipe.dx+swipe.velocity*180;
  const shouldMove=!cancelled&&canMove&&(Math.abs(swipe.dx)>64||(Math.abs(swipe.dx)>24&&Math.abs(projected)>64&&Math.sign(projected)===Math.sign(swipe.dx)));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduced){
    workoutCardSettling={swipe,direction,shouldMove,animations:[]};
    finalizeWorkoutCardSettling();
    return;
  }
  const easing='cubic-bezier(.2,.75,.25,1)';
  const targetCurrent=shouldMove?-direction*(swipe.width+swipe.gap):0;
  const distance=Math.abs(targetCurrent-swipe.dx);
  const speed=Math.max(Math.abs(swipe.velocity),1.35);
  const duration=Math.max(140,Math.min(230,distance/speed));
  const animations=[swipe.card.animate(
    [{transform:'translate3d('+swipe.dx+'px,0,0)'},{transform:'translate3d('+targetCurrent+'px,0,0)'}],
    {duration,easing,fill:'forwards'})];
  if(swipe.preview){
    const targetPreview=shouldMove?0:direction*(swipe.width+swipe.gap);
    animations.push(swipe.preview.animate(
      [{transform:'translate3d('+workoutCardPreviewX(swipe)+'px,0,0)'},{transform:'translate3d('+targetPreview+'px,0,0)'}],
      {duration,easing,fill:'forwards'}));
  }
  const settling={swipe,direction,shouldMove,animations};
  workoutCardSettling=settling;
  Promise.all(animations.map(animation=>animation.finished.catch(()=>{}))).then(()=>{
    if(workoutCardSettling===settling)finalizeWorkoutCardSettling();
  });
}
document.addEventListener('pointerup',finishWorkoutCardSwipe);
document.addEventListener('pointercancel',event=>finishWorkoutCardSwipe(event,true));
function toggleReferenceMode(){referenceModeOpen=!referenceModeOpen;renderWorkout()}
function exerciseMatches(entry,ex){return (entry.exerciseId&&entry.exerciseId===ex.id)||exerciseKey(entry.name)===exerciseKey(ex.name)}
function exerciseHistory(ex){let sessions=db.sessions.filter(s=>s.exercises?.some(e=>exerciseMatches(e,ex))).sort((a,b)=>b.startedAt.localeCompare(a.startedAt));let history=sessions.map(session=>({session,entry:session.exercises.find(e=>exerciseMatches(e,ex))})).filter(x=>x.entry?.sets?.length);let previous=history[0]||null;let best=0,bestSession=null,totalSessions=history.length;history.forEach(({session,entry})=>(entry.sets||[]).forEach(set=>{let w=Number(set.weight)||0;if(w>best){best=w;bestSession=session}}));let previousVolume=previous?(previous.entry.sets||[]).reduce((sum,set)=>sum+(Number(set.weight)||0)*(Number(set.reps)||0),0):0;return {previous,best,bestSession,totalSessions,previousVolume}}

let exerciseHistoryRecords=[];
function openExerciseHistory(exerciseIndex){
  if(!workout)return;
  const activeExercise=workout.exercises[exerciseIndex];
  if(!activeExercise)return;
  const exercise=currentRoutine?.exercises.find(item=>String(item.id)===String(activeExercise.exerciseId))||activeExercise;
  exerciseHistoryRecords=db.sessions
    .map(session=>({session,entry:session.exercises?.find(item=>exerciseMatches(item,exercise))}))
    .filter(item=>item.entry&&Array.isArray(item.entry.sets)&&item.entry.sets.length)
    .sort((a,b)=>String(b.session.startedAt||b.session.date||'').localeCompare(String(a.session.startedAt||a.session.date||'')));
  const dialog=document.getElementById('exerciseHistoryDialog');
  const title=document.getElementById('exerciseHistoryTitle');
  if(!dialog||!title)return;
  title.textContent='Histórico · '+activeExercise.name;
  renderExerciseHistoryList();
  dialog.showModal();
}
function renderExerciseHistoryList(){
  const content=document.getElementById('exerciseHistoryContent');
  if(!content)return;
  const range=initializeHistoryRange('exercise');
  const records=range.invalid?[]:exerciseHistoryRecords.filter(({session})=>historyDateMatches(session.startedAt||session.date,range));
  content.innerHTML=range.invalid?'<div class="empty">A data inicial deve ser anterior à data final.</div>':records.length?records.map(({session,entry})=>{
    const date=session.startedAt||session.date;
    const routineName=session.routineName||db.routines.find(item=>String(item.id)===String(session.routineId))?.name||'Ficha removida';
    const sets=entry.sets.map((set,index)=>{
      const weight=formatDecimalInput(set.weight??0)||'0';
      const reps=String(set.reps??0);
      return '<div class="exerciseHistorySet"><span>Série '+(index+1)+'</span><strong>'+esc(weight)+' kg × '+esc(reps)+' reps</strong></div>';
    }).join('');
    return '<article class="exerciseHistorySession"><div class="exerciseHistorySessionHead"><strong class="exerciseHistoryDate">'+esc(date?stampLabel(date):'Data não informada')+'</strong><span class="exerciseHistoryRoutine">'+esc(routineName)+'</span></div>'+sets+'</article>';
  }).join(''):exerciseHistoryRecords.length?'<div class="empty">Nenhum registro no período selecionado. Ajuste as datas ou exiba desde o primeiro registro.</div>':'<div class="empty">Ainda não há histórico registrado para este exercício.</div>';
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
let workoutDraftSavedAt=null;
let workoutDraftSaveError=false;
function renderWorkoutTopMeta(){
  const meta=document.querySelector('.workoutTopMeta');
  if(!meta||!workout)return;
  const start=document.getElementById('workoutStart');const draft=document.getElementById('draftStatus');if(start)start.textContent=workoutDraftSaveError?'Não foi possível salvar o rascunho neste aparelho.':workoutTopMetaLabel(workout.startedAt,workoutDraftSavedAt||workout.startedAt);if(draft)draft.textContent='';
}
function persistWorkoutDraft(){if(!workout)return;try{const savedAt=new Date();localStorage.setItem(workoutDraftStorageKey(),JSON.stringify({workout,refMode,savedAt:savedAt.toISOString()}));workoutDraftSavedAt=savedAt;workoutDraftSaveError=false;renderWorkoutTopMeta();renderActiveWorkoutShortcut()}catch(e){workoutDraftSaveError=true;renderWorkoutTopMeta()}}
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
      <span class="routineChoiceText"><strong>${esc(r.name)}</strong><small>${plural((r.exercises||[]).length,'exercício','exercícios')} · ${plural(sessions,'treino','treinos')}</small></span>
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
  const dialog=document.getElementById('quickActivityDialog');
  if(!dialog)return;
  renderActivityTypeOptions('Corrida','quickActivityType');
  document.getElementById('quickActivityDate').value=localDate();
  document.getElementById('quickActivityDuration').value='';
  document.getElementById('quickActivityDistance').value='';
  document.getElementById('quickActivityCalories').value='';
  document.getElementById('quickActivityNotes').value='';
  const optional=document.getElementById('quickActivityOptional');
  if(optional)optional.open=false;
  dialog.showModal();
  document.getElementById('quickActivityType')?.focus();
}
function closeQuickActivity(){
  const dialog=document.getElementById('quickActivityDialog');
  if(dialog?.open)dialog.close();
}
async function saveQuickActivity(){
  const saved=await saveActivityData({
    type:document.getElementById('quickActivityType').value,
    date:document.getElementById('quickActivityDate').value,
    duration:document.getElementById('quickActivityDuration').value,
    distance:document.getElementById('quickActivityDistance').value,
    calories:document.getElementById('quickActivityCalories').value,
    notes:document.getElementById('quickActivityNotes').value
  });
  if(!saved)return;
  closeQuickActivity();
  toast('Atividade registrada');
}
function quickRegisterWeight(){
  const dialog=document.getElementById('quickWeightDialog');
  if(!dialog)return;
  const date=document.getElementById('quickWeightDate');
  date.max=localDate();
  date.value=localDate();
  document.getElementById('quickWeightValue').value='';
  dialog.showModal();
}
function closeQuickWeight(){
  const dialog=document.getElementById('quickWeightDialog');
  if(dialog?.open)dialog.close();
}
async function saveQuickWeight(){
  const saved=await saveWeightData(
    document.getElementById('quickWeightDate').value,
    document.getElementById('quickWeightValue').value
  );
  if(!saved)return;
  closeQuickWeight();
}
let pendingWorkoutRoutine=null;
let workoutDraftResumePromptHandled=false;
function readSavedWorkoutDraft(){
  const raw=localStorage.getItem(workoutDraftStorageKey());
  if(!raw)return null;
  try{
    const draft=JSON.parse(raw);
    if(!draft?.workout||!Array.isArray(draft.workout.exercises)||draft.workout.exercises.length>LIMITS.exercisesPerRoutine)throw new Error('Rascunho inválido');
    draft.workout.routineName=truncateText(cleanText(draft.workout.routineName),LIMITS.routineName);
    draft.workout.exercises.forEach(exercise=>{exercise.name=truncateText(cleanText(exercise.name),LIMITS.exerciseName);exercise.notes=truncateText(cleanText(exercise.notes,{multiline:true}),LIMITS.exerciseNotes);exercise.sets=(Array.isArray(exercise.sets)?exercise.sets:[]).slice(0,LIMITS.setsPerExercise).map(set=>({weight:String(set?.weight??'').slice(0,8),reps:String(set?.reps??'').slice(0,4)}))});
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
    if(name){const started=new Date(active.startedAt);name.textContent=(active.routineName||'Treino')+' · iniciado em '+started.toLocaleDateString('pt-BR')+' às '+started.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}
  });
}
function resumeActiveWorkout(){
  if(!workout){
    const saved=readSavedWorkoutDraft();
    if(!saved){renderActiveWorkoutShortcut();toast('Não há treino em andamento');return}
    workout=saved.draft.workout;
    workoutDraftSavedAt=saved.draft.savedAt||workout.startedAt;workoutDraftSaveError=false;
    currentRoutine=saved.routine;
    refMode=saved.draft.refMode||'exercise';
  }
  document.getElementById('workoutTitle').textContent=workout.routineName;
  renderWorkoutTopMeta();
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
      workoutDraftSavedAt=saved.draft.savedAt||workout.startedAt;workoutDraftSaveError=false;
      currentRoutine=saved.routine;
      refMode=saved.draft.refMode||'exercise';
    }
  }
  if(workout){
    if(String(workout.routineId)===String(targetRoutine.id)){resumeActiveWorkout();return}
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
    renderWorkoutTopMeta();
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
      sets:Array.from({length:normalizeSetCount(exercise.setCount)},()=>({weight:'',reps:''}))
    }))
  };
  refMode='exercise';
  workoutCardIndex=0;workoutDraftSavedAt=null;workoutDraftSaveError=false;
  document.getElementById('workoutTitle').textContent=currentRoutine.name;
  renderWorkoutTopMeta();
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
    workoutDraftSavedAt=draft.savedAt||workout.startedAt;workoutDraftSaveError=false;
    currentRoutine=routine;
    refMode=draft.refMode||'exercise';
    workoutCardIndex=0;
    document.getElementById('workoutTitle').textContent=workout.routineName;
    renderWorkoutTopMeta();
    renderWorkout();
    showPage('workout');
    toast('Treino recuperado');
  }else if(await appConfirm('Descartar rascunho?',{message:'Deseja descartar definitivamente o treino não finalizado?',confirmText:'Descartar treino',cancelText:'Manter rascunho',tone:'danger'})){
    clearWorkoutDraft();
  }
}
function setReferenceMode(mode){refMode=mode;referenceModeOpen=false;persistWorkoutDraft();renderWorkout()}
function updateWorkoutProgress(){const el=document.getElementById('workoutProgress');if(!el||!workout)return;const doneExercises=workout.exercises.filter(e=>e.sets.some(z=>String(z.weight).trim()!==''||String(z.reps).trim()!=='')).length;const doneSets=workout.exercises.reduce((a,e)=>a+e.sets.filter(z=>String(z.weight).trim()!==''||String(z.reps).trim()!=='').length,0);el.textContent=doneExercises+' de '+plural(workout.exercises.length,'exercício','exercícios')+' · '+plural(doneSets,'série','séries')}
function workoutExerciseCardHTML(e,i,preview=false){
  const ex=currentRoutine.exercises.find(x=>x.id===e.exerciseId)||e;
  const previous=previousExercise(ex);
  const previousSets=previous?.entry?.sets||[];
  const history=exerciseHistory(ex);
  const recordValue=history.best?history.best.toLocaleString('pt-BR')+' kg':'—';
  const recordDate=history.bestSession?new Date(history.bestSession.startedAt).toLocaleDateString('pt-BR'):'sem registro';
  const allDone=e.sets.length&&e.sets.every(set=>String(set.weight??'').trim()!==''&&String(set.reps??'').trim()!=='');
  const heading=workoutView==='card'
    ? `<span class="workoutPositionBadge${allDone?' done':''}" aria-label="Exercício ${i+1} de ${workout.exercises.length}${allDone?', concluído':', não concluído'}">${i+1}/${workout.exercises.length}</span><label class="workoutExercisePickerWrap"><span class="workoutExercisePickerLabel" aria-hidden="true">${esc(e.name)}</span><select ${preview?'tabindex="-1"':'id="workoutExercisePicker" data-onchange="setWorkoutCardIndex(this)"'} class="workoutExercisePicker" aria-label="Escolher exercício">${workout.exercises.map((exercise,index)=>`<option value="${index}"${index===i?' selected':''}>${esc(exercise.name)}</option>`).join('')}</select><span class="workoutExercisePickerChevron" aria-hidden="true">▾</span></label>`
    : `<span class="workoutPositionBadge${allDone?' done':''}" aria-label="Exercício ${i+1} de ${workout.exercises.length}${allDone?', concluído':', não concluído'}">${i+1}/${workout.exercises.length}</span><b>${esc(e.name)}</b>`;
  return `<div class="panel workoutExerciseCard${preview?' workoutCardPreview':''}"${preview?' aria-hidden="true" inert':''}>
    <div class="workoutExerciseHeading">${heading}<button type="button" class="workoutExerciseHistoryButton" ${preview?'tabindex="-1"':`data-onclick="openExerciseHistory(${i})"`} aria-label="Ver histórico de ${esc(e.name)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg></button></div>
    ${e.notes?`<div class="note">${esc(e.notes)}</div>`:''}
    <div class="workoutRecord">
      <span class="workoutRecordLabel">Maior carga registrada</span>
      <strong>${recordValue}</strong>
      <span class="workoutRecordDate">${esc(recordDate)}</span>
    </div>
    <div class="sethead"><span>Série</span><span>Anterior</span><span>Hoje · kg</span><span>Hoje · reps</span></div>
    <div class="workoutSetsScroll" style="--workout-set-rows:${Math.min(e.sets.length,4)}">
    ${e.sets.map((set,j)=>{
      const prior=previousSets[j];
      const priorDisplay=prior?`<strong>${esc(formatDecimalInput(prior.weight)||'—')} kg</strong>${esc(prior.reps??'—')} reps`:'—';
      return `<div class="setrow">
        <span class="setnum"><span aria-hidden="true">Série</span><b>${j+1}</b></span>
        <div class="reference">${priorDisplay}</div>
        <input type="text" inputmode="decimal" autocomplete="off" maxlength="8" placeholder="kg" value="${esc(set.weight)}" ${preview?'readonly tabindex="-1"':`data-oninput="workout.exercises[${i}].sets[${j}].weight=this.value;persistWorkoutDraft();updateWorkoutProgress();updateExerciseDone(this)"`}>
        <input type="number" min="0" max="1000" step="1" placeholder="reps" value="${esc(set.reps)}" ${preview?'readonly tabindex="-1"':`data-oninput="workout.exercises[${i}].sets[${j}].reps=this.value;persistWorkoutDraft();updateWorkoutProgress();updateExerciseDone(this)"`}>
      </div>`;
    }).join('')}
    </div>
    ${previous?'<div class="previousSessionDate">Data do treino anterior: '+new Date(previous.session.startedAt).toLocaleDateString('pt-BR')+'</div>':''}
  </div>`;
}
function renderWorkout(){
  if(!workout)return;
  renderWorkoutTopMeta();
  workoutCardIndex=Math.max(0,Math.min(workout.exercises.length-1,workoutCardIndex));
  const page=document.getElementById('page-workout');
  page.classList.toggle('workoutCardMode',workoutView==='card');
  document.getElementById('workoutViewList')?.setAttribute('aria-checked',String(workoutView==='list'));
  document.getElementById('workoutViewCard')?.setAttribute('aria-checked',String(workoutView==='card'));
  const segRoutine=document.getElementById('refModeRoutine'),segExercise=document.getElementById('refModeExercise');
  if(segRoutine)segRoutine.setAttribute('aria-checked',String(refMode==='routine'));
  if(segExercise)segExercise.setAttribute('aria-checked',String(refMode==='exercise'));
  const summary=document.getElementById('referenceModeSummary');
  if(summary)summary.textContent=refMode==='routine'?'Último da ficha':'Último do exercício';
  document.getElementById('referenceModePanel')?.classList.toggle('hidden',!referenceModeOpen);
  document.getElementById('referenceModeToggle')?.setAttribute('aria-expanded',String(referenceModeOpen));
  const nav=document.getElementById('workoutCardNav');
  nav?.classList.toggle('hidden',workoutView!=='card');
  const first=document.getElementById('workoutCardFirst'),prev=document.getElementById('workoutCardPrev'),next=document.getElementById('workoutCardNext'),last=document.getElementById('workoutCardLast');
  if(first)first.disabled=workoutCardIndex===0;
  if(prev)prev.disabled=workoutCardIndex===0;
  if(next)next.disabled=workoutCardIndex>=workout.exercises.length-1;
  if(last)last.disabled=workoutCardIndex>=workout.exercises.length-1;
  updateWorkoutProgress();
  const el=document.getElementById('workoutExercises');
  const visible=workoutView==='card'?workout.exercises.map((exercise,index)=>[exercise,index]).filter(([,index])=>index===workoutCardIndex):workout.exercises.map((exercise,index)=>[exercise,index]);
  el.innerHTML=visible.map(([e,i])=>workoutExerciseCardHTML(e,i)).join('');
}
function updateExerciseDone(input){const card=input.closest('.workoutExerciseCard');if(!card)return;const done=[...card.querySelectorAll('.setrow')].every(row=>[...row.querySelectorAll('input')].every(field=>field.value.trim()!==''));const badge=card.querySelector('.workoutPositionBadge');badge?.classList.toggle('done',done);if(badge)badge.setAttribute('aria-label',badge.getAttribute('aria-label').replace(/, (não )?concluído$/,done?', concluído':', não concluído'))}
function openCancelWorkoutDialog(){if(!workout)return;const dialog=document.getElementById('cancelWorkoutDialog');if(dialog&&!dialog.open)dialog.showModal()}
function closeCancelWorkoutDialog(){const dialog=document.getElementById('cancelWorkoutDialog');if(dialog?.open)dialog.close()}
function confirmCancelWorkout(){if(!workout)return;closeCancelWorkoutDialog();clearWorkoutDraft();workout=null;renderActiveWorkoutShortcut();toast('Treino cancelado. Nenhum registro foi salvo.');showPage('routine')}
function openReferenceInfo(){openActionSheet('Comparar séries com','<p class="sheetText"><b>Último da ficha</b> mostra as séries da última vez que você fez esta ficha inteira.</p><p class="sheetText"><b>Último do exercício</b> mostra as séries mais recentes de cada exercício, mesmo que tenham sido em outra ficha.</p>')}
async function confirmFinishWorkout(){if(!workout)return;const sets=workout.exercises.reduce((sum,exercise)=>sum+exercise.sets.filter(set=>String(set.weight??'').trim()!==''||String(set.reps??'').trim()!=='').length,0);const exercises=workout.exercises.filter(exercise=>exercise.sets.some(set=>String(set.weight??'').trim()!==''||String(set.reps??'').trim()!=='')).length;if(!sets){toast('Preencha pelo menos uma série');return}if(!await appConfirm('Finalizar treino?',{message:exercises+' de '+plural(workout.exercises.length,'exercício','exercícios')+' · '+plural(sets,'série registrada','séries registradas')+' em '+workout.routineName+'.',confirmText:'Finalizar',cancelText:'Continuar treino'}))return;saveWorkout()}
function saveWorkout(){
  if(!workout)return;
  let invalid=false;
  const entries=workout.exercises.map(exercise=>({
    exerciseId:exercise.exerciseId,
    name:exercise.name,
    sets:exercise.sets.map(set=>{
      const weightRaw=String(set.weight??'').trim(),repsRaw=String(set.reps??'').trim();
      const weight=weightRaw===''?0:validNumber(weightRaw,{min:0,max:LIMITS.loadKg,decimals:3});
      const reps=repsRaw===''?0:validNumber(repsRaw,{min:0,max:LIMITS.reps,integer:true});
      if((weightRaw!==''&&weight===null)||(repsRaw!==''&&reps===null))invalid=true;
      return {weight:weightRaw===''?0:weight,reps:repsRaw===''?0:reps};
    }).filter((set,index)=>String(exercise.sets[index].weight??'').trim()!==''||String(exercise.sets[index].reps??'').trim()!=='')
  }));
  if(invalid){toast('Carga até 2.000 kg e repetições até 1.000, sem valores ambíguos como 1.000');return}
  if(!entries.some(entry=>entry.sets.length)){toast('Preencha pelo menos uma série');return}
  db.sessions.push({id:workout.id,routineId:workout.routineId,routineName:workout.routineName,startedAt:workout.startedAt,date:workout.startedAt,exercises:entries});
  saveDB();clearWorkoutDraft();workout=null;renderActiveWorkoutShortcut();toast('Treino finalizado e salvo');showPage('routine');
}
let editingSession=null;
/* Edição e relatórios de sessões */
function editSession(id){let s=db.sessions.find(x=>x.id===id);if(!s)return;editingSession=JSON.parse(JSON.stringify(s));let d=new Date(s.startedAt);document.getElementById('editSessionDate').value=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);renderEditedSession();showPage('edit-session')}
const trashIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>';
function renderEditedSession(){
  const el=document.getElementById('editSessionExercises');
  if(!editingSession)return;
  el.innerHTML=editingSession.exercises.map((e,i)=>`<div class="panel editedExercisePanel">
    <div class="row"><button type="button" class="pickerField grow" aria-label="Exercício selecionado: ${esc(e.name)}. Toque para trocar por outro do catálogo" data-onclick="openExercisePicker({mode:'edit-replace',index:${i}})"><span>${esc(e.name)}</span><span aria-hidden="true">▾</span></button><button type="button" class="removeBtn" aria-label="Remover exercício ${esc(e.name)}" data-onclick="removeEditedExercise(${i})">${trashIcon}</button></div>
    <div class="editedSets">
      <div class="sethead editedSetHead"><span>Série</span><span>Carga</span><span>Repetições</span><span aria-hidden="true"></span></div>
      ${(e.sets||[]).map((z,j)=>`<div class="setrow editedSetRow"><span class="setnum"><span aria-hidden="true">Série</span><b>${j+1}</b></span><input type="text" inputmode="decimal" autocomplete="off" maxlength="8" aria-label="Carga em kg" placeholder="kg" value="${esc(z.weight??'')}" data-onchange="editingSession.exercises[${i}].sets[${j}].weight=this.value"><input type="number" min="0" max="1000" step="1" aria-label="Repetições" placeholder="reps" value="${esc(z.reps??'')}" data-onchange="editingSession.exercises[${i}].sets[${j}].reps=this.value"><button type="button" class="removeBtn" aria-label="Remover série ${j+1}" data-onclick="removeEditedSet(${i},${j})">×</button></div>`).join('')}
    </div>
    <button class="secondary full top" data-onclick="addEditedSet(${i})">+ Adicionar série</button>
  </div>`).join('');
}
function addEditedSet(i){editingSession.exercises[i].sets=editingSession.exercises[i].sets||[];if(editingSession.exercises[i].sets.length>=LIMITS.setsPerExercise){toast('Limite de séries por exercício atingido');return}editingSession.exercises[i].sets.push({weight:'',reps:''});renderEditedSession()}
function removeEditedSet(i,j){editingSession.exercises[i].sets.splice(j,1);renderEditedSession()}
async function removeEditedExercise(i){if(!await appConfirm('Remover exercício deste treino?',{confirmText:'Remover',tone:'danger'}))return;editingSession.exercises.splice(i,1);renderEditedSession()}
function addEditedExercise(){if(!editingSession)return;openExercisePicker({mode:'edit-add'})}
async function cancelEditSession(){if(!await appConfirm('Descartar alterações?',{message:'As alterações não salvas deste treino serão perdidas.',confirmText:'Descartar',tone:'danger'}))return;editingSession=null;showPage('routine')}
async function saveEditedSession(){
  if(!editingSession)return;
  const value=document.getElementById('editSessionDate').value;
  if(!value){toast('Informe a data do treino');return}
  const date=new Date(value);
  if(Number.isNaN(date.getTime())||date.getTime()>Date.now()+86400000||localDate(date)<LIMITS.minDate){toast('Informe uma data válida, sem futuro');return}if(!await confirmOldDate(localDate(date)))return
  const original=db.sessions.find(session=>session.id===editingSession.id);
  if(!original)return;
  let invalid=false;
  const exercises=editingSession.exercises.map(exercise=>{
    const catalogExercise=db.exercises.find(item=>String(item.id)===String(exercise.exerciseId))||db.exercises.find(item=>exerciseKey(item.name)===exerciseKey(exercise.name));
    return {
    ...exercise,
    exerciseId:catalogExercise?.id,
    name:catalogExercise?catalogExercise.name:'',
    sets:(exercise.sets||[]).map(set=>{
      const weightRaw=String(set.weight??'').trim(),repsRaw=String(set.reps??'').trim();
      const weight=weightRaw===''?0:validNumber(weightRaw,{min:0,max:LIMITS.loadKg,decimals:3}),reps=repsRaw===''?0:validNumber(repsRaw,{min:0,max:LIMITS.reps,integer:true});
      if((weightRaw!==''&&weight===null)||(repsRaw!==''&&reps===null))invalid=true;
      return {weight:weightRaw===''?0:weight,reps:repsRaw===''?0:reps};
    }).filter(set=>set.weight>0||set.reps>0)
    };
  }).filter(exercise=>exercise.name);
  if(invalid){toast('Carga até 2.000 kg e repetições até 1.000, sem valores ambíguos como 1.000');return}
  editingSession.startedAt=date.toISOString();
  editingSession.date=editingSession.startedAt;
  editingSession.exercises=exercises;
  Object.assign(original,editingSession);saveDB();editingSession=null;renderRoutine();renderRoutines();toast('Treino atualizado');showPage('routine');
}
async function viewSession(id){let s=db.sessions.find(x=>x.id===id);if(!s)return;let lines=s.exercises.map(e=>e.name+': '+(e.sets&&e.sets.length?e.sets.map(x=>formatDecimalInput(x.weight)+'kg x '+x.reps).join(', '):'Não realizado')).join('\n');let w=window.open('','_blank');if(w){let details=s.exercises.map(e=>'<div style="padding:12px 0;border-bottom:1px solid #e5e7eb"><b style="font-size:16px">'+esc(e.name)+'</b>'+(e.sets&&e.sets.length?e.sets.map((x,i)=>`<div style="display:flex;justify-content:space-between;padding:5px 0;color:#475569"><span>Série ${i+1}</span><b style="color:#111827">${formatDecimalInput(x.weight)} kg × ${x.reps} reps</b></div>`).join(''):'<div style="margin-top:7px;color:#b45309;font-size:13px">Não realizado — nenhuma série preenchida</div>')+'</div>').join('');w.document.write('<meta name="viewport" content="width=device-width"><title>Relatório do treino</title><body style="font:15px system-ui;background:#f3f5f8;color:#17202a;padding:18px"><main style="max-width:620px;margin:auto;background:white;border-radius:16px;padding:20px"><div style="color:#2867e8;font-size:12px;font-weight:700">RELATÓRIO DO TREINO</div>'+`<h2 style="margin:6px 0">${esc(s.routineName)}</h2><p style="color:#64748b;margin-top:0">${esc(stampLabel(s.startedAt))}</p><div style="background:#eef3ff;border-radius:10px;padding:10px;margin:14px 0">${s.exercises.filter(e=>e.sets?.length).length} de ${s.exercises.length} exercícios realizados</div>${details}`+'</main></body>');w.document.close()}else await appAlert('Relatório do treino',s.routineName+' — '+stampLabel(s.startedAt)+'\n'+lines+'\n\nPermita pop-ups para abrir o relatório em outra aba.')}
/* Indicadores e análise de desempenho */
function renderAnalysis(){
  const now=new Date(),cut=new Date(now);cut.setDate(cut.getDate()-29);cut.setHours(0,0,0,0);
  const prevCut=new Date(cut);prevCut.setDate(prevCut.getDate()-30);
  const inRange=(s,a,b)=>{const d=new Date(s.startedAt);return d>=a&&d<b};
  const tomorrow=new Date(now.getTime()+86400000);
  const recent=db.sessions.filter(s=>inRange(s,cut,tomorrow));
  const previous=db.sessions.filter(s=>inRange(s,prevCut,cut));
  const stats=list=>({count:list.length,days:new Set(list.map(s=>localDate(new Date(s.startedAt)))).size,sets:list.reduce((a,s)=>a+s.exercises.reduce((b,e)=>b+(e.sets||[]).length,0),0),volume:list.reduce((a,s)=>a+s.exercises.reduce((b,e)=>b+(e.sets||[]).reduce((c,z)=>c+(Number(z.weight)||0)*(Number(z.reps)||0),0),0),0)});
  const cur=stats(recent),prev=stats(previous);
  const delta=(a,b)=>{if(!b)return a?'novo':'sem comparação';const pct=Math.round((a-b)/b*100);return (pct>0?'▲ ':pct<0?'▼ ':'')+Math.abs(pct)+'% vs. 30 dias anteriores'};
  const metric=(value,label,a,b)=>`<div class="metric"><strong>${value}</strong><span>${label}</span><small class="metricDelta">${delta(a,b)}</small></div>`;
  document.getElementById('analysisMetrics').innerHTML=metric(cur.count,'Treinos · 30 dias',cur.count,prev.count)+metric(cur.days,'Dias ativos',cur.days,prev.days)+metric(cur.sets,'Séries registradas',cur.sets,prev.sets)+metric(Math.round(cur.volume).toLocaleString('pt-BR'),'Volume (kg × reps)',cur.volume,prev.volume);
  const weeks=[];
  for(let i=7;i>=0;i--){const end=new Date();end.setHours(23,59,59,999);end.setDate(end.getDate()-i*7);const start=new Date(end);start.setDate(start.getDate()-6);const v=stats(db.sessions.filter(s=>inRange(s,start,new Date(end.getTime()+1)))).volume;weeks.push({label:start.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'}),value:v})}
  const max=Math.max(1,...weeks.map(w=>w.value));
  document.getElementById('weeklyVolume').innerHTML=`<div class="weeklyBars">${weeks.map(w=>`<button type="button" class="weeklyBar" aria-label="Semana de ${w.label}: ${Math.round(w.value).toLocaleString('pt-BR')} kg × reps" data-onclick="document.getElementById('weeklyVolumeValue').textContent='Semana de ${w.label}: ${Math.round(w.value).toLocaleString('pt-BR')} kg × reps'"><span class="weeklyBarFill" style="height:${Math.max(3,w.value/max*112)}px"></span><span class="weeklyBarLabel">${w.label}</span></button>`).join('')}</div><div class="muted small top" id="weeklyVolumeValue" aria-live="polite">Toque em uma barra para ver o volume da semana.</div>`;
  const byRoutine=db.routines.map(r=>({name:r.name,count:db.sessions.filter(s=>s.routineId===r.id&&inRange(s,cut,tomorrow)).length})).sort((a,b)=>b.count-a.count);
  document.getElementById('routineAnalysis').innerHTML=byRoutine.length?byRoutine.map(r=>`<div class="item row"><span class="grow">${esc(r.name)}</span><b>${plural(r.count,'treino','treinos')}</b></div>`).join(''):'<div class="empty">Sem fichas cadastradas.</div>';
  const counts={};recent.forEach(s=>s.exercises.forEach(e=>{if(e.sets?.length)counts[e.name]=(counts[e.name]||0)+1}));
  const top=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,8);
  document.getElementById('exerciseAnalysis').innerHTML=top.length?top.map(([n,c])=>`<div class="item row"><span class="grow">${esc(n)}</span><b>${plural(c,'treino','treinos')}</b></div>`).join(''):'<div class="empty">Ainda não há exercícios registrados nos últimos 30 dias.</div>';
  renderAnalysisExerciseOptions();drawExerciseChart();
}
/* Controle de peso */
function setToday(){
  const date=document.getElementById('weightDate');
  date.max=localDate();
  date.value=localDate();
  loadWeightDate();
}
function loadWeightDate(){
  document.getElementById('weightValue').value='';
}
async function saveWeightData(date,value){
  if(!isValidDateString(date)){toast(date>localDate()?'Não é possível registrar peso em uma data futura':'Escolha uma data válida, sem futuro');return false}
  if(!await confirmOldDate(date))return false;
  if(value===''){toast('Informe um peso de 1 a 1.000 kg, com uma casa decimal');return false}
  const parsed=validNumber(value,{min:1,max:LIMITS.bodyWeightKg,decimals:1});
  if(parsed===null){toast('Informe um peso de 1 a 1.000 kg, com uma casa decimal');return false}
  if(db.weights[date]!==undefined&&!await appConfirm('Sobrescrever peso já registrado?',{message:'Já existe '+formatOneDecimal(db.weights[date])+' kg em '+dateLabel(date)+'. Sobrescrever por '+formatOneDecimal(parsed)+' kg?',confirmText:'Sobrescrever'}))return false;
  db.weights[date]=parsed;
  saveDB();
  renderWeight();
  drawChart('dashboardWeightChart');
  renderTrainingDays();
  toast('Peso salvo');
  return true;
}
async function saveWeight(){
  await saveWeightData(
    document.getElementById('weightDate').value,
    document.getElementById('weightValue').value
  );
}
function deleteWeight(date){
  if(db.weights[date]===undefined)return;
  const removed=db.weights[date];
  recordHistorySnapshot('Antes de excluir o peso de '+dateLabel(date));delete db.weights[date];
  saveDB();loadWeightDate();renderWeight();drawChart('dashboardWeightChart');
  toast('Registro de peso excluído','Desfazer',()=>{db.weights[date]=removed;saveDB();loadWeightDate();renderWeight();drawChart('dashboardWeightChart')});
}
function renderWeight(){
  const date=document.getElementById('weightDate');
  date.max=localDate();
  if(!date.value)date.value=localDate();
  loadWeightDate();
  const all=Object.entries(db.weights).sort((a,b)=>b[0].localeCompare(a[0]));
  const range=initializeHistoryRange('weight');
  const list=range.invalid?[]:all.filter(([day])=>historyDateMatches(day,range));
  const count=document.getElementById('weightCount');
  if(count)count.textContent=list.length===all.length?all.length+(all.length===1?' registro':' registros'):list.length+' de '+all.length+' registros';
  document.getElementById('weightList').innerHTML=range.invalid?'<div class="empty">A data inicial deve ser anterior à data final.</div>':list.length
    ?'<div class="tableHead weightTableGrid" aria-hidden="true"><span>Data</span><span class="tableHeadRight">Peso</span><span></span></div>'+list.map(([day,value])=>'<button type="button" class="tableRow weightTableGrid tableRowButton" data-weight-date="'+day+'" aria-label="Detalhes do peso de '+esc(day.split('-').reverse().join('/'))+': '+formatOneDecimal(value)+' kg" data-onclick="openWeightActions(\''+day+'\')"><span>'+esc(day.split('-').reverse().join('/'))+'</span><b>'+formatOneDecimal(value)+' kg</b><span class="tableChevron" aria-hidden="true">›</span></button>').join('')
    :all.length?'<div class="empty">Nenhum peso no período selecionado. Ajuste as datas ou exiba desde o primeiro registro.</div>':'<div class="empty">Nenhum peso registrado.</div>';
  drawChart();requestAnimationFrame(()=>drawChart());
}
function editWeight(date){
  document.getElementById('weightDate').value=date;
  loadWeightDate();
  window.scrollTo({top:0,behavior:'smooth'});
}
window.addEventListener('pagehide',persistWorkoutDraft);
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
      .then(registration=>{
        registration?.addEventListener?.('updatefound',()=>{
          const worker=registration.installing;
          worker?.addEventListener?.('statechange',()=>{
            if(worker.state==='installed'&&navigator.serviceWorker.controller)toast('Nova versão disponível: feche e abra o app para atualizar.');
          });
        });
        return registration?.update?.();
      })
      .catch(err=>console.error('Falha ao registrar modo offline:',err));
  });
}

/* Calendário completo: blocos por mês, filtros de ano/mês com multiseleção */
let calendarYears=null;
let calendarMonths=null;
function calendarFirstRecordDate(){
  const dates=[];
  (db.sessions||[]).forEach(s=>{if(s.startedAt)dates.push(localDate(new Date(s.startedAt)))});
  (db.activities||[]).forEach(a=>{if(a.date)dates.push(a.date)});
  Object.keys(db.weights||{}).forEach(d=>dates.push(d));
  dates.sort();
  return dates[0]||localDate();
}
function toggleCalendarFilter(kind,value){
  const set=kind==='year'?calendarYears:calendarMonths;
  if(set.has(value))set.delete(value);else set.add(value);
  renderFullCalendar();
}
function toggleCalendarDropdown(kind){
  const yearBox=document.getElementById('calendarYearFilters');
  const monthBox=document.getElementById('calendarMonthFilters');
  const target=kind==='year'?yearBox:monthBox;
  const other=kind==='year'?monthBox:yearBox;
  const opening=target.classList.contains('hidden');
  other.classList.add('hidden');
  target.classList.toggle('hidden',!opening);
  document.getElementById('calendarYearBtn').setAttribute('aria-expanded',String(kind==='year'&&opening));
  document.getElementById('calendarMonthBtn').setAttribute('aria-expanded',String(kind==='month'&&opening));
}
function renderFullCalendar(){
  const today=new Date();today.setHours(12,0,0,0);
  const first=calendarFirstRecordDate();
  const firstYear=Number(first.slice(0,4));
  const currentYear=today.getFullYear();
  if(!calendarYears)calendarYears=new Set([currentYear]);
  if(!calendarMonths)calendarMonths=new Set([0,1,2,3,4,5,6,7,8,9,10,11]);
  const years=[];for(let y=firstYear;y<=currentYear;y++)years.push(y);
  document.getElementById('calendarYearFilters').innerHTML=years.map(y=>`<label class="calendarOption"><input type="checkbox" ${calendarYears.has(y)?'checked':''} data-onchange="toggleCalendarFilter('year',${y})"> ${y}</label>`).join('');
  const monthNames=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  document.getElementById('calendarMonthFilters').innerHTML=monthNames.map((name,m)=>`<label class="calendarOption"><input type="checkbox" ${calendarMonths.has(m)?'checked':''} data-onchange="toggleCalendarFilter('month',${m})"> ${name}</label>`).join('');
  const selectedYears=[...calendarYears].sort((a,b)=>a-b);
  document.getElementById('calendarYearSummary').textContent=selectedYears.length?selectedYears.join(', '):'nenhum';
  const shortMonths=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  const selectedMonths=[...calendarMonths].sort((a,b)=>a-b);
  document.getElementById('calendarMonthSummary').textContent=selectedMonths.length===12?'Todos':selectedMonths.length?selectedMonths.map(m=>shortMonths[m]).join(', '):'nenhum';
  const gymDates=new Set(db.sessions.map(s=>localDate(new Date(s.startedAt))));
  const activityDates=new Set((db.activities||[]).map(a=>a.date));
  const blocks=[];
  [...calendarYears].sort((a,b)=>b-a).forEach(year=>{
    [...calendarMonths].sort((a,b)=>b-a).forEach(month=>{
      if(year===currentYear&&month>today.getMonth())return;
      if(year===firstYear&&month<Number(first.slice(5,7))-1)return;
      const firstDay=new Date(year,month,1,12);
      const daysInMonth=new Date(year,month+1,0).getDate();
      const cells=[];
      for(let i=0;i<firstDay.getDay();i++)cells.push('<span></span>');
      let activeDays=0;
      for(let day=1;day<=daysInMonth;day++){
        const d=new Date(year,month,day,12);
        const key=localDate(d);
        const future=d>today;
        const beforeStart=key<first;
        const gym=!future&&gymDates.has(key);
        const other=!future&&activityDates.has(key);
        if(gym||other)activeDays++;
        const cls=gym&&other?'bothActivities':gym?'trained':other?'otherActivity':'';
        const label=gym&&other?'academia e cardio/esporte':gym?'academia':other?'cardio/esporte':'sem atividade';
        cells.push(`<button type="button" class="dayCell ${cls} ${key===localDate(today)?'today':''} ${future?'future':''}" title="${key} · ${future?'data futura':label}" aria-label="${key} · ${label}" data-onclick="openDaySummary('${key}')" ${future||beforeStart?'disabled':''}>${day}</button>`);
      }
      const rawTitle=firstDay.toLocaleDateString('pt-BR',{month:'long',year:'numeric'});const title=rawTitle.charAt(0).toUpperCase()+rawTitle.slice(1);
      blocks.push(`<div class="panel top calendarMonth"><div class="row"><b class="grow calendarMonthTitle">${esc(title)}</b><span class="pill">${activeDays} ${activeDays===1?'dia':'dias'}</span></div><div class="dayWeekdays" aria-hidden="true"><span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span></div><div class="dayGrid">${cells.join('')}</div></div>`);
    });
  });
  document.getElementById('calendarMonths').innerHTML=blocks.length?blocks.join(''):'<div class="empty top">Selecione ao menos um ano e um mês para ver o calendário.</div>';
}
