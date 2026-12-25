/* Hive Astra · The Sun's own fireworks: a real day of flares, replayed. The footage (NASA/SDO) and the X-rays GOES measured run on one clock.
   Everything comes from v4/video/sun_storm.json and sun_storm_day.mp4 (tools/bake_sunvideo.py --flares); what the forecasts said is in data/flare/record.json. */
(()=>{
'use strict';
const box=document.getElementById('fireworks');if(!box)return;
const $=q=>box.querySelector(q),DEG=Math.PI/180,LAST=1439,SIZE={C:0,M:100,X:200},SAY={C:'small',M:'medium',X:'large'};
const val=k=>SIZE[k[0]]+100*Math.log10(+k.slice(1)),name=v=>{const k=v>=200?'X':v>=100?'M':v>=0?'C':'B';return k+(10**((v-(k==='B'?-100:SIZE[k]))/100)).toFixed(1)};
const hm=m=>{const q=Math.min(Math.max(Math.round(m),0),LAST);return String(Math.floor(q/60)).padStart(2,'0')+':'+String(q%60).padStart(2,'0')};
const wrap=$('.st-sq'),film=$('video'),go=$('.st-go'),dial=$('.st-chart');
let J=null,F=[],now=0,scale='log',tilt=0,tick=0,W=0,X,Y,began=false;
const stamp=m=>new Date(Date.parse(J.day+'T00:00Z')+Math.min(Math.max(Math.round(m),0),LAST)*6e4),et=m=>stamp(m).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'})+' ET',peakOf=f=>f.k[0]==='X'?1:0;

// ---------- one clock: seconds of film <-> minute of the day (the film shows J.rate stills a second, and J.minutes says when each was taken) ----------
function minuteAt(t){const m=J.minutes,x=t*J.rate,i=Math.min(Math.floor(x),m.length-1),n=i+1<m.length?m[i+1]:LAST;return m[i]+(n-m[i])*Math.min(x-i,1)}
function timeOf(q){const m=J.minutes;let i=m.findIndex(v=>v>q);if(i<0)i=m.length;if(!i)return 0;const a=m[i-1],b=i<m.length?m[i]:LAST+1;return(i-1+Math.min((q-a)/(b-a),1))/J.rate}
const xray=m=>J.xray[Math.min(Math.floor(m/2),719)];

// ---------- the picture: a ring and a name on every flare as it goes off ----------
function spot(f,m){const la=f.lat*DEG,lo=(f.lon+(13.39-1.95*Math.sin(la)**2)*m/1440)*DEG,x=Math.cos(la)*Math.sin(lo),y=Math.sin(la)*Math.cos(tilt)-Math.cos(la)*Math.sin(tilt)*Math.cos(lo),z=Math.sin(la)*Math.sin(tilt)+Math.cos(la)*Math.cos(tilt)*Math.cos(lo),r=Math.hypot(x,y),k=z<0?1/r:1;return[50+100*J.radius*x*k,50-100*J.radius*y*k]}
function live(m){const by=new Map();for(const f of F)if(f.lat!=null&&m>=f.m-9&&m<f.m+80)by.set(f.reg,f);return[...by.values()]}
function tags(){
  const on=live(now),want=on.map(f=>f.i).join();const host=$('.st-tags');
  if(host.dataset.on!==want){host.dataset.on=want;host.innerHTML=on.map(f=>`<div class="st-tag${peakOf(f)?' big':''}"><svg viewBox="-12 -12 24 24" aria-hidden="true"><path d="M0-10 8.7-5V5L0 10-8.7 5V-5Z"/></svg><span><b>${f.k}</b>${hm(f.m)}</span></div>`).join('')}
  on.forEach((f,i)=>{const [x,y]=spot(f,now),e=host.children[i];e.style.left=x.toFixed(2)+'%';e.style.top=y.toFixed(2)+'%';e.classList.toggle('left',x>74);e.classList.toggle('right',x<26)});
  return on;
}

// ---------- the X-ray record ----------
function chart(){
  W=Math.max(dial.clientWidth,260);const H=W<480?230:Math.min(Math.round(W*.6),350),L=34,B=24,T=16,top=scale==='log'?240:1.5;X=m=>L+(W-L-4)*m/1440;Y=v=>H-B-(H-B-T)*(scale==='log'?Math.min(Math.max(v,0),240)/240:Math.max(10**((v-200)/100),0)/top);
  const pts=[];J.xray.forEach((v,i)=>v!=null&&pts.push(X(i*2+1).toFixed(1)+' '+Y(v).toFixed(1)));const line='M'+pts.join('L'),area=`${line}L${X(1439).toFixed(1)} ${H-B}L${X(1).toFixed(1)} ${H-B}Z`,big=F.find(peakOf);
  const label=scale==='log'?[[50,'C'],[150,'M'],[222,'X']]:[[100,'M1'],[200,'X1']];
  $('.st-chart svg').outerHTML=`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><defs><linearGradient id="stFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb347" stop-opacity=".5"/><stop offset="1" stop-color="#ffb347" stop-opacity=".04"/></linearGradient><clipPath id="stPast"><rect x="0" y="0" width="0" height="${H}"/></clipPath></defs>`
    +[100,200].map(v=>`<line class="grid" x1="${L}" x2="${W-4}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`).join('')+label.map(([v,t])=>`<text class="cls" x="${L-9}" y="${(Y(v)+5).toFixed(1)}" text-anchor="end">${t}</text>`).join('')
    +`<path class="area dim" d="${area}"/><path class="line dim" d="${line}"/><g clip-path="url(#stPast)"><path class="area" d="${area}"/><path class="line" d="${line}"/></g>`
    +F.map(f=>`<circle data-i="${f.i}" cx="${X(f.m).toFixed(1)}" cy="${(Y(f.v)-7).toFixed(1)}" r="${peakOf(f)?4.5:3}"/>`).join('')+(big?`<text class="top" x="${(X(big.m)-10).toFixed(1)}" y="${(Y(big.v)-2).toFixed(1)}" text-anchor="end">${big.k}</text>`:'')
    +[0,6,12,18,24].map(h=>`<text x="${X(h*60).toFixed(1)}" y="${H-5}" text-anchor="${h?h===24?'end':'middle':'start'}">${String(h).padStart(2,'0')}:00</text>`).join('')+`<line class="cur" y1="${T-6}" y2="${H-B}"/><circle class="dot" r="5"/></svg>`;
  box.querySelectorAll('[data-scale]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.scale===scale));$('.st-scale').textContent=scale==='log'?'Each line is ten times stronger than the one below it. Times are UTC.':'The same record without that squeeze: one large flare towers over all the medium ones. Times are UTC.';
}
function show(){
  const v=xray(now),x=X(now),on=tags(),svg=$('.st-chart svg'),cur=svg.querySelector('.cur'),dot=svg.querySelector('.dot'),f=on.sort((a,b)=>b.v-a.v)[0]||F.find(q=>now>=q.m-9&&now<q.m+45);
  svg.querySelector('#stPast rect').setAttribute('width',Math.max(x,0));cur.setAttribute('x1',x);cur.setAttribute('x2',x);dot.setAttribute('cx',x);dot.setAttribute('cy',Y(v??0));svg.querySelectorAll('[data-i]').forEach(c=>c.classList.toggle('on',!!f&&+c.dataset.i===f.i));
  $('.st-time').innerHTML=`<b>${hm(now)} UTC</b> ${et(now)}`;$('.st-class').innerHTML=`X-rays <b>${v==null?'—':name(v)}</b>`;
  $('.st-say').innerHTML=!began?'Press play to run the whole day in half a minute, or drag across the chart.':f?`<b>${f.k}, a ${SAY[f.k[0]]} flare</b> at ${hm(f.m)} UTC${f.reg?`, from sunspot group ${f.reg}${f.lon<-70?', just coming around the edge':f.lon>58?', near the right edge':''}`:''}.`:'Between flares.';
  dial.setAttribute('aria-valuenow',Math.round(now));dial.setAttribute('aria-valuetext',`${hm(now)} UTC, X-rays at class ${v==null?'unknown':name(v)}${f?`, ${f.k} flare`:''}`);
}

// ---------- playing and scrubbing ----------
function ready(){if(film.src)return;film.src='v4/video/sun_storm_day.mp4';film.load()}
function loop(){cancelAnimationFrame(tick);const step=()=>{if(film.paused&&!film.seeking)return;if(!film.seeking)now=minuteAt(film.currentTime);show();tick=requestAnimationFrame(step)};step()}
function seek(m,hold){ready();began=true;wrap.classList.add('small');now=Math.min(Math.max(m,0),LAST);const t=timeOf(now),put=()=>{film.currentTime=Math.min(t,(film.duration||t+1)-.04)};if(film.readyState>=1)put();else film.addEventListener('loadedmetadata',put,{once:true});if(hold)film.pause();show()}
function play(){ready();began=true;if(film.ended||now>=LAST-2)film.currentTime=0;film.play().catch(()=>{$('.st-say').textContent='The film could not be played here. The chart still works.'})}
const face=()=>{const on=!film.paused&&!film.ended;wrap.classList.toggle('small',began&&!film.ended);go.classList.toggle('on',on);go.setAttribute('aria-label',on?'Pause':film.ended?'Play again':'Play the day')};
film.addEventListener('loadeddata',()=>box.classList.add('film'));film.addEventListener('play',()=>{face();loop()});film.addEventListener('pause',face);film.addEventListener('ended',()=>{now=LAST;face();show()});
film.addEventListener('error',()=>{if(film.src){box.classList.remove('film');$('.st-say').textContent='The film could not be loaded. The chart still works.'}});
go.addEventListener('click',()=>film.paused||film.ended?play():film.pause());
film.addEventListener('click',()=>film.paused?play():film.pause());
const big=$('.st-full');document.addEventListener('fullscreenchange',()=>big.setAttribute('aria-label',document.fullscreenElement?'Leave full screen':'Full screen'));if(!document.fullscreenEnabled)big.hidden=true;big.addEventListener('click',()=>document.fullscreenElement?document.exitFullscreen():$('.st-view').requestFullscreen().catch(()=>{}));
let drag=false,was=false;const at=e=>{const b=dial.getBoundingClientRect();seek((e.clientX-b.left-34)/(W-38)*1440,true)};
dial.addEventListener('pointerdown',e=>{if(e.button)return;was=!film.paused;drag=true;dial.setPointerCapture(e.pointerId);at(e)});dial.addEventListener('pointermove',e=>drag&&at(e));
const drop=()=>{if(drag&&was)film.play().catch(()=>{});drag=false};dial.addEventListener('pointerup',drop);dial.addEventListener('pointercancel',drop);
dial.addEventListener('keydown',e=>{const n=F.find(f=>f.m>now+1),p=[...F].reverse().find(f=>f.m<now-1),to={ArrowRight:now+10,ArrowUp:now+10,ArrowLeft:now-10,ArrowDown:now-10,PageUp:n?n.m:LAST,PageDown:p?p.m:0,Home:0,End:LAST}[e.key];if(to!=null){e.preventDefault();seek(to,true)}else if(e.key===' '||e.key==='Enter'){e.preventDefault();go.click()}});
box.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.scale){scale=b.dataset.scale;chart();show()}else if(b.dataset.at){seek(Math.max(+b.dataset.at-4,0));film.play().catch(()=>{});$('.st-view').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}});

// ---------- start: only when the panel comes near the screen ----------
const read=f=>fetch(f,{cache:'no-cache'}).then(r=>{if(!r.ok)throw 0;return r.json()}),pct=v=>v>=.995?'>99%':v<.01?'<1%':Math.round(v*100)+'%';
function start(){
  Promise.all([read('v4/video/sun_storm.json'),read('data/flare/record.json').catch(()=>null)]).then(([j,r])=>{
    J=j;F=j.flares.map(([m,k,reg,lat,lon],i)=>({i,m,k,reg,lat,lon,v:val(k)}));now=minuteAt(j.still);const n=Date.parse(j.day+'T12:00Z')/864e5-10957.5,g=(357.528+.9856003*n)*DEG,l=280.46+.9856474*n+1.915*Math.sin(g)+.02*Math.sin(2*g),node=73.6667+1.3958333*(n+54787)/36525;tilt=Math.asin(Math.sin((l-node)*DEG)*Math.sin(7.25*DEG));
    chart();show();let w=W;new ResizeObserver(()=>{const c=dial.clientWidth;if(c&&c!==w){w=c;chart();show()}}).observe(dial);
    $('.st-list').innerHTML=`<thead><tr><th>Peak (UTC)</th><th>Eastern</th><th>Class</th><th>From group</th><th></th></tr></thead><tbody>${F.map(f=>`<tr><td>${hm(f.m)}</td><td>${et(f.m)}</td><td><b>${f.k}</b></td><td>${f.reg||'Not known'}</td><td><button type="button" data-at="${f.m}" aria-label="Watch the ${f.k} flare at ${hm(f.m)} UTC">Watch</button></td></tr>`).join('')}</tbody>`;
    const q=r&&r.replay;if(q&&q.d===j.day)$('.st-odds').innerHTML=[['M',1],['X',2]].map(([k,i])=>`<div class="st-odd"><strong>${k}</strong><div class="fo-pair"><small>Astra</small><div class="fo-bar ours"><i style="width:${q.ours[i]*100}%"></i></div><b>${pct(q.ours[i])}</b><small>NOAA</small><div class="fo-bar noaa"><i style="width:${q.noaa[i]*100}%"></i></div><b>${pct(q.noaa[i])}</b></div></div>`).join('');else $('.st-fore').hidden=true;
  }).catch(()=>{box.classList.add('off');$('.st-say').textContent='The replay could not be loaded.'});
}
new IntersectionObserver((e,o)=>{if(e.some(q=>q.isIntersecting)){o.disconnect();start()}},{rootMargin:'600px'}).observe(box);
})();
