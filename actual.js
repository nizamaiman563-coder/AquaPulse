// Actual hardware dashboard: read-only, no simulated samples, no hardware writes.
(() => {
'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const data=window.AQUAPULSE_DATA;
const style=document.createElement('style');style.textContent=`
.kpi .spark{display:none}.kpi-top{gap:10px}.kpi-orb{width:48px;height:48px}.kpi-orb svg{width:32px;height:32px}.kpi-name{white-space:normal;font-size:15px;line-height:1.15}.kpi-value{font-size:clamp(18px,2vw,28px);letter-spacing:-.5px}.kpi-desc{white-space:normal;font-size:11px;line-height:1.3;margin-top:12px}.mix-layout{gap:10px}.donut{width:126px;height:126px}.donut-inner{width:88px;height:88px}.mix-legend{min-width:0;width:auto;flex:1;font-size:11px}.mix-row{grid-template-columns:10px minmax(0,1fr) 44px;gap:6px;white-space:normal}.mix-row .dot{width:10px;height:10px}.live-stats{overflow-wrap:anywhere}.sidebar-foot{margin-top:90px}
`;document.head.append(style);
const rows=data.rows, last=rows.at(-1), fresh=data.fresh;
const value=last||{};
const fmt=(n,d=1)=>Number.isFinite(n)?n.toFixed(d):'—';
const duration=n=>Number.isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'—';
const put=(id,t)=>$('#'+id).textContent=t;
const time=t=>new Date(t).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour12:false});
const groups={NORMAL:'normal',LOW_FLOW:'low',LOW_TANK_LEVEL:'high',SENSOR_FAULT:'sensor',READY:'idle',STARTING:'idle',LOW_FLOW_PENDING:'idle'};
const colors={normal:'#0ee6c8',low:'#ffbf55',high:'#ff3980',sensor:'#b15ef3',idle:'#7796b3'};
const labels={NORMAL:'Normal operation',LOW_FLOW:'Low flow trip',LOW_TANK_LEVEL:'Low tank level trip',SENSOR_FAULT:'Ultrasonic sensor fault',READY:'Standby / ready',STARTING:'Startup stabilization',LOW_FLOW_PENDING:'Low flow pending'};
$('.side-label').textContent='HARDWARE MONITORING';
$$('.filter-label,.select-wrap').forEach(e=>e.classList.add('hidden'));
$('.nav').classList.add('hidden'); // page selector is above the iframe, survives refresh
$('.badge-sim .badge').textContent='ACTUAL HARDWARE';
$('.badge-sim .badge').style.borderColor='#159a89';
$('.badge-sim .badge').style.background='#123e42';
$('.badge-sim .badge').style.color='#9df5e7';
$('.sidebar-foot').textContent='Read-only telemetry. Pump and valve are controller commands, not confirmed positions. Local ESP32 protection operates independently.';
$('#liveToggle').classList.add('hidden');
put('liveIndicator',fresh?'LIVE · HARDWARE':last?'OFFLINE · STALE':'WAITING FOR DATA');
$('#liveDot').classList.toggle('paused',!fresh);
put('liveElapsed',last?time(last.timestamp):'—');
put('liveNote',data.note+' · Malaysia time');
put('simulationFootnote',fresh?'ACTUAL TELEMETRY • COMMANDS ONLY • NO REMOTE ACTUATION':'DATA UNAVAILABLE OR STALE • EQUIPMENT STATE UNKNOWN');
put('pipelineSubtitle',fresh?'(actual hardware · commanded states)':'(offline / waiting)');
$('.kpi:first-child .kpi-name').textContent='Metered volume';
put('volumeVal',fmt(value.volume_l,3)+(last?' L':''));
put('volumeDesc','Cumulative flow since boot'+(last&&!fresh?' (stale)':''));
put('levelName','Tank water level');put('levelVal',fmt(value.level)+(Number.isFinite(value.level)?' %':''));
put('levelDesc',last?'Latest sample'+(fresh?'':' (stale)'):'No hardware sample');
put('uptimeVal',fmt(value.normal_pct)+(last?'%':''));
put('normalDesc','Normal time since boot'+(last&&!fresh?' (stale)':''));
put('isolationVal',duration(value.isolation_s));put('isolationDesc','Closed command since boot (m:s)'+(last&&!fresh?' (stale)':''));
const level=fresh?value.level:null;
$('#tankWater').style.height=(Number.isFinite(level)?level:0)+'%';
$('#tankWater').style.background=Number.isFinite(level)&&level<=20?'linear-gradient(0deg,#c45529,#ffbe65)':'linear-gradient(0deg,#087dc4,#24e7d0)';
put('tankPercent',Number.isFinite(level)?fmt(level,0)+'%':'—');
put('pipeLevel',Number.isFinite(level)?fmt(level)+'%':'NO DATA');
put('flowReading',fresh?fmt(value.flow,2)+' L/min':'NO DATA');
put('pumpLabel',fresh?(value.valve_command==='OPEN'?'RUN CMD':'STOP CMD'):'UNKNOWN');
put('valveLabel',fresh?value.valve_command+' CMD':'UNKNOWN');
for(const id of ['pumpLabel','valveLabel']) $('#'+id).className='node-sub '+(fresh&&value.valve_command==='OPEN'?'good':'warn');
$$('.pipe-chevron').forEach(e=>e.style.opacity=fresh&&value.flow>0?'1':'.15');
document.body.classList.toggle('tank-paused',!fresh);
// Operating mix is a distribution of received samples, not exact time in each state.
const counts={normal:0,low:0,high:0,sensor:0,idle:0};
for(const r of rows) counts[groups[r.state]||'idle']++;
const pct=k=>rows.length?100*counts[k]/rows.length:0;
$('.mix-card .card-title').lastChild.textContent=' Operating mix (samples)';
const idle=document.createElement('div');idle.className='mix-row';idle.innerHTML='<span class="dot" style="background:#7796b3"></span><span>Standby / pending</span><span class="percentage" id="mixIdle">—</span>';$('.mix-legend').append(idle);$('.mix-legend').style.gap='8px';
for(const [id,k] of [['mixNormal','normal'],['mixLow','low'],['mixHigh','high'],['mixSensor','sensor'],['mixIdle','idle']]) put(id,rows.length?fmt(pct(k))+'%':'—');
put('operationDonutValue',String(rows.length));$('.donut-inner small').textContent='SAMPLES';
let acc=0;const stops=Object.keys(counts).map(k=>{let a=acc;acc+=pct(k);return `${colors[k]} ${a}% ${acc}%`;});$('#donut').style.background=rows.length?'conic-gradient('+stops.join(',')+')':'#29445d';
// Observed state transitions only; no fabricated event times.
const events=[];for(let i=0;i<rows.length;i++){const r=rows[i],prev=rows[i-1];if(!prev||r.state!==prev.state||r.valve_command!==prev.valve_command) events.push(r);}
const body=$('#eventsBody');body.replaceChildren();
for(const r of events.slice(-4).reverse()){const tr=document.createElement('tr');for(const v of [time(r.timestamp),labels[r.state],r.valve_command+' CMD']){const td=document.createElement('td');td.textContent=v;tr.append(td);}body.append(tr);}
if(!events.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=3;td.textContent='Waiting for telemetry';tr.append(td);body.append(tr);}
// Analysis: show actual cumulative counter snapshots (no assumed continuity over reboots).
$('#analysisPage .subpage-head p').textContent='Actual received samples. Cumulative counters reset when the ESP32 reboots.';
$('#analysisPage .analysis-card:first-child .card-title').lastChild.textContent=' Metered volume snapshots';
$$('#analysisPage .stat-explainer').forEach((e,i)=>{if(i===0)e.textContent='Share of valid received tank readings above 20%.';if(i===2)e.textContent='Closed-command duration since controller boot, not measured valve feedback.';});
const bars=$('#volumeBars');bars.replaceChildren();
const chunks=rows.slice(-7).map(b=>({t:time(b.timestamp),v:b.volume_l}));
const max=Math.max(.001,...chunks.map(c=>c.v));
for(const c of chunks){const row=document.createElement('div');row.className='barline';row.innerHTML='<span></span><div class="bar-track"><div class="bar-fill"></div></div><strong></strong>';row.children[0].textContent=c.t;row.querySelector('.bar-fill').style.width=100*c.v/max+'%';row.children[2].textContent=fmt(c.v,3)+' L';bars.append(row);}
if(!chunks.length)bars.textContent='Waiting for counter readings.';
const validLevels=rows.filter(r=>Number.isFinite(r.level));put('complianceStat',validLevels.length?fmt(100*validLevels.filter(r=>r.level>20).length/validLevels.length)+'%':'—');
put('isolationStat',duration(value.isolation_s)+(last?' m:s':''));
put('summaryText',last?`${fresh?'LIVE':'STALE'} · ${labels[value.state]} · Distance ${fmt(value.distance_cm,2)} cm · ${rows.length} received samples. Last update ${time(value.timestamp)} MYT. Metered recirculating water is not necessarily delivered water.`:'No hardware data received.');
$('#labPage .subpage-head p').textContent='Actual hardware status only. Fault injection is available exclusively in Simulation mode.';
$$('[data-fault]').forEach(b=>b.disabled=true);
$('#labPage .action-buttons').classList.add('hidden');
$('#labPage .lab-card p').textContent='No online start, stop or fault injection. Test faults locally under supervision.';
put('scenarioStatus',fresh?labels[value.state]:'OFFLINE / WAITING');put('scenarioDetails',fresh?'Pump and valve: '+value.valve_command+' command (no position or motor feedback).':'Do not infer actual equipment position from stale telemetry.');
$$('#labPage .small-muted').forEach(e=>e.textContent='ESP32 executes protection locally, independently of this dashboard.');
function draw(id,key){
 const canvas=$('#'+id),holder=canvas.parentElement;const r=holder.getBoundingClientRect();if(r.width<40||r.height<40)return;
 const W=r.width,H=r.height,dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=W*dpr;canvas.height=H*dpr;const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);const l=52,t=12,b=30,rr=18,w=W-l-rr,h=H-t-b;
 const vals=rows.map(x=>x[key]).filter(Number.isFinite),top=key==='level'?100:Math.max(10,Math.ceil(Math.max(0,...vals)/5)*5);
 const end=last?Date.parse(last.timestamp):Date.now(),start=rows.length>1?Date.parse(rows[0].timestamp):end-1000,span=Math.max(1000,end-start);
 const X=r=>l+(Date.parse(r.timestamp)-start)/span*w,Y=v=>t+h*(1-v/top);
 ctx.font='11px Segoe UI';ctx.textAlign='right';ctx.fillStyle='#bcd7ee';
 for(let i=0;i<=4;i++){let v=top*i/4,y=Y(v);ctx.strokeStyle='#1a3f5b';ctx.beginPath();ctx.moveTo(l,y);ctx.lineTo(W-rr,y);ctx.stroke();ctx.fillText(fmt(v,0),l-8,y+3);}
 ctx.textAlign='center';for(let i=0;i<=3;i++){let x=l+i*w/3;ctx.fillText(time(new Date(start+i*span/3).toISOString()),x,H-7);}
 if(key==='level'){ctx.strokeStyle='#ff3980';ctx.setLineDash([6,5]);ctx.beginPath();ctx.moveTo(l,Y(20));ctx.lineTo(W-rr,Y(20));ctx.stroke();ctx.setLineDash([]);}
 const gap=data.cloud?60:10;ctx.strokeStyle=key==='level'?'#aa55f3':'#0ee6c8';ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=2;
 let prev=null;for(const r of rows){if(!Number.isFinite(r[key])){prev=null;continue;}const x=X(r),y=Y(r[key]);if(prev&&Date.parse(r.timestamp)-Date.parse(prev.timestamp)<=gap*1000){ctx.beginPath();ctx.moveTo(X(prev),Y(prev[key]));ctx.lineTo(x,y);ctx.stroke();}ctx.beginPath();ctx.arc(x,y,2,0,Math.PI*2);ctx.fill();prev=r;}
 if(!vals.length){ctx.fillStyle='#98c0e6';ctx.fillText('No valid readings',W/2,H/2);}
}
function renderCharts(){draw('flowChart','flow');draw('levelChart','level');}
$$('.page').forEach(e=>e.classList.add('hidden'));
$('#'+({overview:'overviewPage',analysis:'analysisPage',lab:'labPage'}[data.page]||'overviewPage')).classList.remove('hidden');
$('#flowChart').setAttribute('aria-label','Actual measured flow rate');$('#levelChart').setAttribute('aria-label','Actual measured tank level');
requestAnimationFrame(renderCharts);window.addEventListener('resize',renderCharts);
})();
