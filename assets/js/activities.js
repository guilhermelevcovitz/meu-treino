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
    await appAlert('Atividade em uso','Esta atividade aparece em '+plural(uses,'registro','registros')+' do histórico. O catálogo não pode removê-la enquanto esses registros existirem.');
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
    return `<div class="item" data-activity-catalog-id="${esc(item.id)}"><div class="row"><span class="grow"><b>${esc(item.name)}</b></span><span class="pill">${plural(uses,'registro','registros')}</span></div><div class="row top"><button class="secondary grow" onclick="editActivityCatalogItem(this.closest('[data-activity-catalog-id]').dataset.activityCatalogId)">Editar</button><button class="danger" onclick="deleteActivityCatalogItem(this.closest('[data-activity-catalog-id]').dataset.activityCatalogId)">Excluir</button></div></div>`;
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
  document.getElementById('activityNotes').value=activity.notes||'';const opt=document.getElementById('activityOptional');if(opt)opt.open=Boolean(activity.distance??activity.calories??activity.notes);
  document.getElementById('activityFormTitle').textContent='Editar atividade';
  document.getElementById('saveActivityBtn').textContent='Salvar alterações';
  document.getElementById('cancelActivityEdit').classList.remove('hidden');
  document.getElementById('activityFormTitle').scrollIntoView({behavior:'smooth',block:'center'});
}
function cancelActivityEdit(){resetActivityForm()}
function deleteActivity(id){const index=db.activities.findIndex(a=>a.id===id);if(index<0)return;const removed=db.activities[index];recordHistorySnapshot('Antes de excluir uma atividade');db.activities=db.activities.filter(a=>a.id!==id);saveDB();renderActivityHistory();renderTrainingDays();if(editingActivityId===id)resetActivityForm();toast('Atividade excluída','Desfazer',()=>{db.activities.splice(Math.min(index,db.activities.length),0,removed);saveDB();renderActivityHistory();renderTrainingDays()})}
function renderActivityHistory(){
  const all=[...(db.activities||[])].sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
  const range=initializeHistoryRange('activity');
  const list=range.invalid?[]:all.filter(activity=>historyDateMatches(activity.date,range));
  document.getElementById('activityCount').textContent=list.length===all.length
    ?plural(all.length,'atividade','atividades')
    :list.length+' de '+all.length+' atividades';
  const box=document.getElementById('activityHistory');
  box.innerHTML=range.invalid
    ?'<div class="empty">A data inicial deve ser anterior à data final.</div>'
    :list.length?'<div class="tableHead activityTableGrid" aria-hidden="true"><span>Data</span><span>Atividade</span><span>Duração</span><span></span></div>'+list.map(activity=>'<div class="tableRow activityTableGrid"><span>'+esc(activity.date.split('-').reverse().join('/'))+'</span><span class="tableMain"><b>'+esc(activity.type)+'</b>'+((activity.distance!==null&&activity.distance!==undefined)||(activity.calories!==null&&activity.calories!==undefined)||activity.notes?'<small>'+esc([activity.distance!==null&&activity.distance!==undefined?activity.distance+' km':null,activity.calories!==null&&activity.calories!==undefined?activity.calories+' kcal':null,activity.notes||null].filter(Boolean).join(' · '))+'</small>':'')+'</span><span>'+activity.duration+' min</span><button type="button" class="dotsBtn" aria-label="Ações de '+esc(activity.type)+' em '+esc(activity.date.split('-').reverse().join('/'))+'" onclick="openActivityActions('+activity.id+')">'+dotsIcon+'</button></div>').join('')
    :all.length?'<div class="empty">Nenhuma atividade no período selecionado. Ajuste as datas ou exiba todo o período.</div>':'<div class="empty">Nenhuma atividade registrada ainda.</div>';
  box.scrollTop=0;
}


function openActivityActions(id){const activity=db.activities.find(item=>item.id===id);if(!activity)return;const details=[activity.distance!==null&&activity.distance!==undefined?activity.distance+' km':null,activity.calories!==null&&activity.calories!==undefined?activity.calories+' kcal':null,activity.notes||null].filter(Boolean);openActionSheet(activity.type+' · '+activity.date.split('-').reverse().join('/'),(details.length?'<p class="sheetText">'+esc(details.join(' · '))+'</p>':'<p class="sheetText muted">Sem detalhes opcionais.</p>')+sheetAction('Editar atividade','editActivity('+id+')')+'<div class="sheetDivider"></div>'+sheetAction('Excluir atividade','deleteActivity('+id+')',true))}
