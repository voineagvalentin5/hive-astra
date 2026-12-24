/* Hive Astra · Flare chances today. Reads data/flare/forecast.json (tools/bake_flare.py): our experimental forecast, NOAA's, and what then happened. */
(()=>{
'use strict';
const box=document.getElementById('flareOdds');if(!box)return;
const $=q=>box.querySelector(q),SHOW=30,KIND=[['C','Small'],['M','Medium'],['X','Large']];
const pct=v=>v==null?'—':v>0&&v<.01?'<1%':Math.round(v*100)+'%';
const day=d=>new Date(d+'T00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'});
let log=[],kind=0;
function odds(){
  const now=new Date().toISOString().slice(0,10),r=log.find(x=>x.d===now),last=log[log.length-1];
  $('.fo-day').textContent=r?`TODAY · ${day(now).toUpperCase()} (UTC)`:`NO FORECAST YET FOR TODAY · SHOWING ${day(last.d).toUpperCase()} (UTC)`;
  $('.fo-rows').innerHTML=KIND.map(([k,name],i)=>{const v=r||last,bar=(who,p)=>`<div class="fo-bar ${who}"><i style="width:${p==null?0:Math.max(p*100,.6)}%"></i></div><b>${pct(p)}</b>`;
    return `<div class="fo-row"><span class="fo-kind"><strong>${k}</strong>${name}</span><div class="fo-pair"><small>Astra</small>${bar('ours',v.ours[i])}<small>NOAA</small>${bar('noaa',v.noaa&&v.noaa[i])}</div></div>`}).join('');
}
function record(){
  const rows=log.slice(-SHOW),k=KIND[kind][0],W=Math.max($('.fo-chart').clientWidth,260),H=170,L=40,B=20,T=8,step=(W-L-6)/rows.length,x=i=>L+step*(i+.5),y=v=>T+(H-T-B)*(1-v);
  const line=(who,get)=>{let on=false,p='';rows.forEach((r,i)=>{const v=get(r);if(v==null){on=false;return}p+=`${on?'L':'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;on=true});return `<path class="${who}" d="${p}"/>`};
  $('.fo-chart svg').outerHTML=`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Daily chance of ${k}-class flares from Astra and NOAA, with the days that had one shaded">`
    +rows.map((r,i)=>r.got&&r.got[kind]?`<rect class="hit" x="${(x(i)-step/2+1).toFixed(1)}" y="${T}" width="${Math.max(step-2,1).toFixed(1)}" height="${H-T-B}" rx="2"/>`:'').join('')
    +[0,.5,1].map(v=>`<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end">${v*100}%</text>`).join('')
    +line('noaa',r=>r.noaa&&r.noaa[kind])+line('ours',r=>r.ours[kind])
    +`<text x="${L}" y="${H-3}">${day(rows[0].d)}</text><text x="${W-2}" y="${H-3}" text-anchor="end">${day(rows[rows.length-1].d)}</text><line class="cur" y1="${T}" y2="${H-B}" visibility="hidden"/></svg>`;
  const done=rows.filter(r=>r.got&&r.noaa),hits=done.filter(r=>r.got[kind]).length,miss=f=>done.reduce((s,r)=>s+(f(r)-r.got[kind])**2,0)/done.length,a=miss(r=>r.ours[kind]),b=miss(r=>r.noaa[kind]);
  const lead=!hits?`No ${k} flares on these days, so there is nothing to compare yet.`:Math.abs(a-b)<.1*Math.max(a,b)?'The two are about level.':a<b?'<b>Astra</b> is closer so far.':'<b>NOAA</b> is closer so far.';
  $('.fo-score').innerHTML=done.length?`${lead} ${hits} of ${done.length} days had one. Error score, lower is better: Astra <b>${a.toFixed(3)}</b>, NOAA <b>${b.toFixed(3)}</b>.`:'No finished days to score yet.';
  $('.fo-table tbody').innerHTML=[...rows].reverse().map(r=>`<tr><td>${day(r.d)}${r.after?' *':''}</td><td>${pct(r.ours[kind])}</td><td>${pct(r.noaa&&r.noaa[kind])}</td><td>${r.got?(r.got[kind]?'Yes':'No'):'Not over yet'}</td></tr>`).join('');
  const svg=$('.fo-chart svg'),tip=$('.fo-tip'),cur=svg.querySelector('.cur');
  svg.onpointermove=e=>{const i=Math.min(Math.max(Math.floor((e.clientX-svg.getBoundingClientRect().left-L)/step),0),rows.length-1),r=rows[i];cur.setAttribute('x1',x(i));cur.setAttribute('x2',x(i));cur.setAttribute('visibility','visible');
    tip.innerHTML=`<strong>${day(r.d)}</strong><br>Astra ${pct(r.ours[kind])} · NOAA ${pct(r.noaa&&r.noaa[kind])}<br>${r.got?(r.got[kind]?`Had a ${k} flare`:`No ${k} flare`):'Not over yet'}`;tip.hidden=false;tip.style.left=Math.min(Math.max(x(i)-75,0),W-165)+'px'};
  svg.onpointerleave=()=>{tip.hidden=true;cur.setAttribute('visibility','hidden')};
}
box.querySelectorAll('[data-kind]').forEach(b=>b.addEventListener('click',()=>{kind=+b.dataset.kind;box.querySelectorAll('[data-kind]').forEach(o=>o.setAttribute('aria-pressed',o===b));record()}));
fetch('data/flare/forecast.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{
  log=j.log;const live=log.find(r=>!r.after);odds();record();
  $('.fo-note').textContent=log.slice(-SHOW).some(r=>r.after)?`* Astra's number was worked out afterwards, using only flares from before that day.${live?` Since ${day(live.d)} it is saved early each day.`:''}`:'';
  $('.fo-stamp').textContent=`Updated ${new Date(j.updated).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})}`;
  let w=0;new ResizeObserver(()=>{const n=$('.fo-chart').clientWidth;if(n&&n!==w){w=n;record()}}).observe($('.fo-chart'));
}).catch(()=>{$('.fo-day').textContent='FORECAST UNAVAILABLE';$('.fo-rows').textContent='The forecast file could not be loaded.';$('.fo-score').textContent='';});
})();
