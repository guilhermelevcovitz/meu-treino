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

async function wipeLocalData(){
  if(!await appConfirm('Apagar dados deste aparelho?',{message:'Fichas, treinos, peso, rascunho e histórico local serão apagados deste aparelho. Os dados da nuvem não são afetados e voltam ao entrar na conta.',confirmText:'Apagar deste aparelho',tone:'danger'}))return;
  Object.keys(localStorage).filter(key=>key.startsWith('meuTreino')).forEach(key=>localStorage.removeItem(key));
  toast('Dados locais apagados. Recarregando…');
  setTimeout(()=>location.reload(),600);
}
