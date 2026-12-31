/* Gráficos: evolução de carga, peso e rótulos de valor */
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
  if(rows.length>365){const step=Math.ceil(rows.length/365);const sampled=rows.filter((_,index)=>index%step===0||index===rows.length-1);rows.length=0;rows.push(...sampled)}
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


/* Único respiro inferior do app: --space-bottom, lido do parâmetro.
   Nenhum número de espaçamento solto no código do gráfico. */
function spaceBottom(){
  const styles=getComputedStyle(document.documentElement);const value=parseFloat(styles.getPropertyValue('--space-bottom'))||parseFloat(styles.getPropertyValue('--space-block'));
  return Number.isFinite(value)&&value>0?value:0;
}
function weightChartTargetHeight(box,currentH){
  const panel=box.closest('.panel');
  const tabs=document.querySelector('.tabs');
  if(!panel||!tabs||panel.getBoundingClientRect().height===0)return null;
  const panelBottomDoc=panel.getBoundingClientRect().bottom+window.scrollY;
  const desiredBottomDoc=tabs.getBoundingClientRect().top-spaceBottom();
  return Math.max(0,Math.round((currentH+desiredBottomDoc-panelBottomDoc)*10)/10);
}
let weightChartSettleFrame=0;
function scheduleWeightChartSettle(){
  if(weightChartSettleFrame)return;
  weightChartSettleFrame=requestAnimationFrame(()=>{
    weightChartSettleFrame=0;
    const page=document.getElementById('page-weight');
    const box=document.getElementById('weightChart');
    if(!page||page.classList.contains('hidden')||!box||window.innerWidth>600)return;
    const currentH=box.getBoundingClientRect().height;
    const target=weightChartTargetHeight(box,currentH);
    if(target&&Math.abs(target-currentH)>0.5)drawChart('weightChart',target);
  });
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
  // Intervalo longo é amostrado: no máximo ~366 pontos, sempre com o
  // primeiro e o último dia. Um ano digitado errado não trava a tela.
  const step=Math.max(1,Math.ceil(dayCount/366));
  const indexes=[];
  for(let index=0;index<dayCount;index+=step)indexes.push(index);
  if(indexes[indexes.length-1]!==dayCount-1)indexes.push(dayCount-1);
  const days=indexes.map(index=>{
    const day=new Date(start);
    day.setDate(start.getDate()+index);
    return localDate(day);
  });
  let previous=null,recordedIndex=0;
  const values=days.map(day=>{
    let recorded=false;
    while(recordedIndex<recordedDates.length&&recordedDates[recordedIndex]<=day){
      previous=Number(db.weights[recordedDates[recordedIndex]]);
      recorded=recordedDates[recordedIndex]===day;
      recordedIndex++;
    }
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
  const widthAvailable=Math.max(200,(box.clientWidth||360)-42);
  const viewportH=window.innerHeight;
  let weightH=230;
  if(containerId==='weightChart'&&window.innerWidth<=600){
    // Altura calculada só do layout real desta tela, sem estimativa:
    // o painel de Evolução termina exatamente --space-bottom acima do
    // topo da navegação inferior. A navegação é fixa, então o topo dela
    // em coordenadas da tela é também o alvo em coordenadas do documento
    // com a página no início, esteja a rolagem onde estiver.
    const target=weightChartTargetHeight(box,box.getBoundingClientRect().height);
    if(target)weightH=target;
  }
  const H=forcedH||(containerId==='dashboardWeightChart'?(window.innerWidth<=600?Math.round(Math.max(52,Math.min(300,52+(viewportH-740)*.75))):148):weightH);
  const L=6,R=12,T=H<90?10:18,B=H<90?24:34;
  const dayStep=Math.max(8,Math.min(20,(widthAvailable-L-R)/30));
  const W=Math.max(widthAvailable,L+(days.length-1)*dayStep+R);
  const x=index=>days.length===1?(W+L-R)/2:L+index*(W-L-R)/Math.max(1,days.length-1);
  const y=value=>T+(max-value)*(H-T-B)/(max-min||1);
  const points=values.map((item,index)=>item.value===null?null:[x(index),y(item.value)]);
  const connectedPath=points.map((point,index)=>point?(index?'L':'M')+point[0].toFixed(1)+' '+point[1].toFixed(1):'').filter(Boolean).join(' ');
  const circles=values.map((item,index)=>{
    if(item.value===null)return '';
    const fill=item.recorded?'var(--accent)':'var(--panel)';
    const description=item.recorded?formatOneDecimal(item.value)+' kg':'sem registro; repete o peso anterior de '+formatOneDecimal(item.value)+' kg';
    const tooltip=item.date.slice(8)+'/'+item.date.slice(5,7)+' · '+formatOneDecimal(item.value)+' kg'+(item.recorded?'':' (sem registro)');
    return '<circle class="chartPoint" data-date="'+item.date+'" data-recorded="'+String(item.recorded)+'" data-tooltip="'+tooltip+'" cx="'+x(index)+'" cy="'+y(item.value)+'" r="'+(item.recorded?2.8:2.5)+'" fill="'+fill+'" stroke="var(--accent)" stroke-width="1.1"></circle><circle class="chartHit" data-tooltip="'+tooltip+'" cx="'+x(index)+'" cy="'+y(item.value)+'" r="16" fill="transparent"></circle>';
  }).join('');
  const ticks=H<90?[min,max]:[min,(min+max)/2,max];
  const grid=ticks.map(value=>'<line x1="0" x2="'+W+'" y1="'+y(value)+'" y2="'+y(value)+'" stroke="var(--line)"/>').join('');
  const yAxis=ticks.map(value=>'<text x="35" y="'+(y(value)+4)+'" text-anchor="end" fill="var(--muted)" font-size="11">'+formatOneDecimal(value)+'</text>').join('');
  const pxPerDay=days.length>1?(W-L-R)/(days.length-1):0;
  const labelIndexes=MeuTreinoCore.chartLabelIndexes(days.length,pxPerDay);
  const labeled=new Set(labelIndexes);
  const xAxisLine='<line x1="0" x2="'+W+'" y1="'+(H-24)+'" y2="'+(H-24)+'" stroke="var(--line)" stroke-width="1"/>';
  const xTicks=days.map((day,index)=>{const major=labeled.has(index);return '<line class="chartXTick'+(major?' major':'')+'" x1="'+x(index)+'" x2="'+x(index)+'" y1="'+(H-24)+'" y2="'+(H-(major?20:21.5))+'" stroke="var(--muted)" stroke-opacity="'+(major?'.55':'.3')+'" stroke-width="'+(major?1:.8)+'"/>'}).join('');
  const labels=labelIndexes.map(index=>{const anchor=index===0?'start':index===days.length-1?'end':'middle';const lx=index===0?x(index)-2:index===days.length-1?x(index)+2:x(index);return '<text x="'+lx+'" y="'+(H-4)+'" text-anchor="'+anchor+'" fill="var(--muted)" font-size="10" font-weight="600">'+days[index].slice(8)+'/'+days[index].slice(5,7)+'</text>'}).join('');
  box.innerHTML='<div class="weightChartLayout"><svg class="weightYAxis" width="42" height="'+H+'" viewBox="0 0 42 '+H+'" aria-hidden="true">'+yAxis+'</svg><div class="chartWrap weightPlotScroll"><svg width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Evolução do peso; role horizontalmente para ver registros anteriores"><title>Evolução do peso</title>'+grid+xAxisLine+xTicks+'<path d="'+connectedPath+'" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>'+circles+labels+'</svg></div></div>';
  const plot=box.querySelector('.weightPlotScroll');if(plot)plot.scrollLeft=plot.scrollWidth;
  // Conferência pós-desenho da aba Peso: se algo assentou depois do cálculo
  // (fonte, safe-area, barra do sistema, rolagem), o próximo frame mede de
  // novo contra o topo real da navegação e corrige só se saiu do respiro.
  if(containerId==='weightChart'&&window.innerWidth<=600)scheduleWeightChartSettle();
  // Ajuste fino: o gráfico absorve o espaço livre para as ações rápidas
  // terminarem perto da navegação, sem sobra grande nem rolagem.
  if(containerId==='dashboardWeightChart'&&window.innerWidth<=600&&!forcedH){
    const actions=document.querySelector('.quickActions');
    const tabs=document.querySelector('.tabs');
    if(actions&&tabs){
      const gap=tabs.getBoundingClientRect().top-actions.getBoundingClientRect().bottom;
      const banner=document.querySelector('#activeWorkoutShortcut');const minH=banner&&!banner.classList.contains('hidden')?96:44;const target=Math.round(Math.max(minH,Math.min(340,H+gap-spaceBottom())));
      if(Math.abs(target-H)>1)drawChart(containerId,target);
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
const chartScrollSelector='.chartWrap,.exercisePlotScroll,.weightPlotScroll';
function markChartUserScroll(event){
  const el=event.target.closest?.(chartScrollSelector);
  if(el)el.__userScrollUntil=Date.now()+1200;
}
['pointerdown','touchstart','wheel','keydown'].forEach(type=>document.addEventListener(type,markChartUserScroll,true));
document.addEventListener('scroll',event=>{
  const el=event.target;
  if(!(el instanceof Element)||!el.matches(chartScrollSelector))return;
  if(Date.now()>(el.__userScrollUntil||0))return;
  el.__userScrollUntil=Date.now()+700;
  el.classList.add('is-scrolling');
  clearTimeout(el.__scrollbarTimer);
  el.__scrollbarTimer=setTimeout(()=>el.classList.remove('is-scrolling'),700);
},true);

/* A tela de cada aparelho manda: qualquer mudança tardia de altura útil,
   cabeçalho, formulário ou navegação recalcula o gráfico do Peso a partir
   do layout real, sem depender de navegar de novo para a aba. */
function redrawVisibleWeightChart(){
  if(window.innerWidth>600)return;
  const weight=document.getElementById('page-weight');
  if(weight&&!weight.classList.contains('hidden'))drawChart('weightChart');
  const home=document.getElementById('page-home');
  if(home&&!home.classList.contains('hidden'))drawChart('dashboardWeightChart');
}
window.addEventListener('resize',redrawVisibleWeightChart);
window.addEventListener('orientationchange',()=>requestAnimationFrame(redrawVisibleWeightChart));
window.visualViewport?.addEventListener('resize',scheduleWeightChartSettle);
document.fonts?.ready.then(scheduleWeightChartSettle).catch(()=>{});
document.fonts?.addEventListener?.('loadingdone',scheduleWeightChartSettle);
if('ResizeObserver' in window){
  const weightLayoutObserver=new ResizeObserver(scheduleWeightChartSettle);
  [document.querySelector('header'),document.querySelector('.tabs'),
   document.querySelector('#page-weight>h2'),
   document.querySelector('#page-weight>.panel')]
    .filter(Boolean).forEach(el=>{
      // border-box: padding/safe-area tardios mudam a altura total sem
      // mudar a caixa de conteúdo, e é a altura total que desloca o gráfico.
      try{weightLayoutObserver.observe(el,{box:'border-box'})}
      catch{weightLayoutObserver.observe(el)}
    });
}
