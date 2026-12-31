/* Hive Astra · Flare chances today. Reads data/flare/forecast.json (tools/bake_flare.py, daily) and record.json (tools/flare_train.py):
   our experimental forecast, NOAA's, what then happened, and how both did on every day since 2020. Photos: NASA/SDO, through data/sdo. */
(()=>{
'use strict';
const box=document.getElementById('flareOdds');if(!box)return;
const $=q=>box.querySelector(q),$$=q=>box.querySelectorAll(q),SHOW=30,DAY=864e5,rad=Math.PI/180;
const KIND=[['C','small',1,'C flares have little effect on Earth.'],['M','medium',10,'M flares can briefly weaken long-distance radio on the daylight side of Earth.'],['X','large',100,'X flares can black out long-distance radio on the daylight side of Earth for about an hour.']],LOOK={'0171':['Loops','Hot gas along magnetic loops. Flares start in the bright spots.'],HMIB:['Magnetic map','White and black are opposite magnetic poles. Flares need both, close together.'],HMIIC:['Sunspots','The Sun in ordinary light, colored. Dark spots are cooler and strongly magnetic.']};
const pct=v=>v==null?'—':v<.01?'<1%':v>=.995?'>99%':Math.round(v*100)+'%',came=v=>Math.round(v*100)+'%',cap=s=>s[0].toUpperCase()+s.slice(1),a_=k=>(k==='C'?'a ':'an ')+k+' flare';
const when=(d,o)=>new Date(d).toLocaleString('en-US',o),day=d=>when(d+'T00:00Z',{timeZone:'UTC',month:'short',day:'numeric'}),et=(t,o={})=>when(t,{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',...o})+' ET';
const later=(d,n)=>new Date(+new Date(d+'T00:00Z')+n*DAY).toISOString().slice(0,10),orMore=n=>n&&n.map((_,k)=>1-n.slice(k).reduce((q,v)=>q*(1-v),1));   // NOAA gives C, M and X apart; this makes them "or bigger", like ours
const size=v=>{const [l,s]=v>=100?['X',100]:v>=10?['M',10]:v>=1?['C',1]:v>=.1?['B',.1]:['A',.01];return l+(v/s).toFixed(1)};
let J,REC,log=[],now={},shots={},kind=0,pick=null,look='0171',tab='month',shown=null;
const RM=matchMedia('(prefers-reduced-motion: reduce)');
let clip=null,clipOn=false,clipWant=false,clipRaf=0,clipWatch=0,clipPaused=false,events=[],regionsX={},regionsByDay={},clipNear=false,shownMedia=null,frameHooked=false,seekGen=0;

// ---------- today ----------
const utc=()=>new Date().toISOString().slice(0,10);
function row(){                                                            // today's forecast or, until the daily job has saved it, what the last one said about today
  const d=utc(),r=log.find(x=>x.d===d),k=Math.round((new Date(d)-new Date(now.d))/DAY),n=now.next;if(r&&r.d===now.d)return{...r,ahead:0};
  return k>0&&n.ours[k-1]?{d,ours:n.ours[k-1],noaa:n.noaa[k-1],raw:n.raw[k-1],ahead:k}:{...log.find(x=>x.d===now.d),ahead:0};
}
function flaresToday(d){const f=window.HiveSignals&&window.HiveSignals.F.flares;if(!Array.isArray(f))return null;const o=[];f.forEach(e=>{const m=/^([ABCMX])([\d.]+)$/.exec(e.max_class||'');if(m&&String(e.max_time).startsWith(d))o.push([{A:.01,B:.1,C:1,M:10,X:100}[m[1]]*m[2],e.max_time])});return o}
function odds(){
  const r=row(),fresh=r.d===utc(),m=r.ours[1],seen=fresh?flaresToday(r.d):null;window.HiveFlares={d:r.d,ours:r.ours,noaa:r.noaa,pct};      // also for the full-screen Sun and the VR panel
  const edge=when(r.d+'T00:00Z',{timeZone:'America/New_York',hour:'numeric'});
  $('.fo-day').textContent=fresh?`TODAY · ${day(r.d).toUpperCase()} UTC (${edge} TO ${edge} ET)${r.ahead?` · FROM THE FORECAST OF ${day(now.d).toUpperCase()}`:''}`:`NO FORECAST YET FOR TODAY · SHOWING ${day(r.d).toUpperCase()} (UTC)`;
  const mood=m<.05?'A very quiet':m<.15?'A quiet':m<.4?'A restless':m<.7?'An active':'A stormy';
  $('.fo-lead').innerHTML=`<b>${mood} Sun${fresh?' today':''}.</b> ${m<.01?'Fewer than 1 day in 100 like this brings':m<.4?`About 1 day in ${Math.round(1/m)} like this brings`:`About ${Math.round(m*10)} days in 10 like this bring`} a medium (M) flare.`;
  $('.fo-rows').innerHTML=KIND.map(([k,name,min],i)=>{const bar=(who,p)=>`<div class="fo-bar ${who}"><i style="width:${p==null?0:Math.max(p*100,.6)}%"></i></div><b>${pct(p)}</b>`,hit=seen&&seen.filter(e=>e[0]>=min).sort((a,b)=>b[0]-a[0])[0];
    return `<div class="fo-row${i===kind?' on':''}"><span class="fo-kind"><strong>${k}</strong>${cap(name)}</span><div class="fo-pair"><small>Astra</small>${bar('ours',r.ours[i])}<small>NOAA</small>${bar('noaa',r.noaa&&r.noaa[i])}</div><span class="fo-so${hit?' yes':''}">${!seen?'':hit?`<b>✓ Had one</b>${size(hit[0])} at ${et(hit[1])}`:'None so far'}</span></div>`}).join('');
  const said=r.raw&&r.raw.map(pct);$('.fo-what').textContent=`${KIND[kind][3]} The bars show the chance of at least one flare that size or bigger, and each letter is ten times stronger than the one before.${said?` NOAA gives C, M and X separately (${said[0]}, ${said[1]} and ${said[2]}); here they are added up to match.`:''}`;
  const n=now.next,get=who=>[r[who],...n[who].slice(r.ahead)].map(v=>v&&v[kind]),cols=get('ours').map((_,i)=>later(r.d,i));
  $('.fo-next').innerHTML=`<h4>${cols.length>1?`Next ${cols.length===3?'three':'two'} days`:'Today'}, ${KIND[kind][0]} or bigger</h4><table><thead><tr><th></th>${cols.map((d,i)=>`<th>${i||!fresh?when(d+'T00:00Z',{timeZone:'UTC',weekday:'short'})+' '+(+d.slice(8)):'Today'}</th>`).join('')}</tr></thead><tbody>${[['ours','Astra'],['noaa','NOAA']].map(([w,name])=>`<tr class="${w}"><th scope="row">${name}</th>${get(w).map(v=>`<td>${pct(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const [g,below]=now.glow,L=now.last.M,ago=L&&Math.max(0,Math.round((new Date(r.d+'T00:00Z')-new Date(L[0]))/DAY)),N=now.regions.length,spotted=now.regions.filter(q=>q.area).length,F=[
    [`X-ray glow ${size(g*1e6)}`,below<.5?`Dimmer than on ${Math.round((1-below)*100)}% of days in the past year`:`Brighter than on ${Math.round(below*100)}% of days in the past year`],
    L?[`Last M flare ${ago<1?'yesterday':ago===1?'1 day ago':ago+' days ago'}`,`${size(L[1])} on ${when(L[0],{timeZone:'UTC',month:'short',day:'numeric'})}`]:['No M flare lately','None in the past year'],
    [`${N||'No'} sunspot group${N===1?'':'s'} facing us`,!N?'Nothing to watch':spotted===N?`Likeliest to flare: ${now.regions[0].n}`:`${spotted||'None'} of them still show${spotted===1?'s':''} spots`]];
  $('.fo-facts').innerHTML=`<h4>What the forecast sees</h4><ul>${F.map(([a,b])=>`<li><b>${a}</b><span>${b}</span></li>`).join('')}</ul>`;
}

// ---------- the Sun, with every sunspot group's own chance ----------
function tilt(t){const n=t/DAY-10957.5,g=(357.528+.9856003*n)*rad,l=280.46+.9856474*n+1.915*Math.sin(g)+.02*Math.sin(2*g),node=73.6667+1.3958333*(n+54787)/36525;return Math.asin(Math.sin((l-node)*rad)*Math.sin(7.25*rad))}   // the Sun's north pole leans toward or away from us by up to 7 degrees
function place(q,t){const s=Math.sin(q.lat*rad)**2,day=q.day||now.d,turn=(14.38-1.95*s-2.17*s*s-.9856)*(t-new Date(day+'T00:00Z'))/DAY,lon=(q.lon+turn)*rad,lat=q.lat*rad,b=tilt(t),z=Math.sin(lat)*Math.sin(b)+Math.cos(lat)*Math.cos(b)*Math.cos(lon);return z<.02?null:[Math.cos(lat)*Math.sin(lon),Math.sin(lat)*Math.cos(b)-Math.cos(lat)*Math.sin(b)*Math.cos(lon)]}
const RIM=.39;                                                              // the Sun's radius on the card, as a share of its width
const hale=s=>{const m=/^([NS])(\d{1,2})([EW])(\d{1,2})$/.exec(String(s||'').trim());return m?{lat:(m[1]==='N'?1:-1)*+m[2],lon:(m[3]==='W'?1:-1)*+m[4]}:null};
function clipSample(v,c){
  const dur=(v&&v.duration)||(c&&c.duration)||0,t=v&&Number.isFinite(v.currentTime)?v.currentTime:0;
  const fade=(c&&c.fade)||0,cross=!!(dur&&t>=dur-fade-1e-3);
  // Same clock as the fireworks replay: each still has its own minute, the film runs at `rate` stills a second,
  // and the published clip starts after the loop fade, so video time t is read at source time t + fade.
  if(c&&Array.isArray(c.minutes)&&c.minutes.length&&c.day){
    const m=c.minutes,rate=c.rate||10,x=Math.max(0,(t+fade)*rate),i=Math.min(Math.floor(x),m.length-1),n=i+1<m.length?m[i+1]:m[i];
    const minute=m[i]+(n-m[i])*Math.min(x-i,1);
    return {utc:Date.parse(c.day+'T00:00Z')+minute*6e4,crossfade:cross,mapped:true,minute};
  }
  return {utc:+new Date(c&&c.from||0),crossfade:cross,mapped:false};
}
function clipTime(v,c){return clipSample(v,c).utc}
function clipVideoAt(utc,c){
  if(!c||!Array.isArray(c.minutes)||!c.minutes.length||!c.day)return 0;
  const q=(+utc-Date.parse(c.day+'T00:00Z'))/6e4,m=c.minutes,rate=c.rate||10,fade=c.fade||0;
  let i=m.findIndex(v=>v>q);if(i<0)i=m.length;if(!i)return 0;
  const a=m[i-1],b=i<m.length?m[i]:a+1;
  return Math.max(0,(i-1+Math.min((q-a)/Math.max(b-a,1e-6),1))/rate-fade);
}
function regionAt(n,t){
  const day=new Date(t).toISOString().slice(0,10),hist=regionsByDay[day]&&regionsByDay[day][n];
  if(hist)return {n,lat:hist.lat,lon:hist.lon,day,ours:[0,0,0]};
  const q=now.regions.find(r=>r.n===n);if(q)return q;const x=regionsX[n];if(!x)return null;return {n,lat:x.lat,lon:x.lon,ours:[0,0,0]}
}
function flarePlace(e,t){if(e.loc){const h=hale(e.loc);if(h)return place(h,t)}if(e.region){const q=regionAt(e.region,e.begin||e.t||t);if(q)return place(q,t)}return null}
function clipCaption(t,cross){
  const el=$('.fo-when');if(!el)return;
  if(cross){el.textContent='Looping · clock hidden while the ends blend';el.dateTime='';el.classList.add('loop');return}
  el.classList.remove('loop');
  const day=when(t,{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}),hm=when(t,{timeZone:'UTC',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  el.textContent=`${day} · ${hm} UTC`;el.dateTime=new Date(t).toISOString();
}
function flareNote(){
  const el=$('.fo-flare-note');if(!clip){el.hidden=true;return}
  const a=+new Date(clip.from),b=+new Date(clip.to),inWin=events.filter(e=>e.t>=a&&e.t<=b);
  const lost=inWin.filter(e=>!e.loc&&!e.region),placed=inWin.filter(e=>e.loc||e.region);
  let txt='';
  if(!inWin.length)txt='No flares were reported in this footage window, so nothing lights up.';
  else{
    if(placed.length)txt=`${placed.length} flare${placed.length===1?'':'s'} in this footage ${placed.length===1?'has':'have'} a reported place or sunspot group, and ${placed.length===1?'lights':'light'} up from the recorded start. The glow stays for a short while after the start so it can be seen on this sped-up day. The clock follows the NASA time of each still.`;
    if(lost.length)txt+=(txt?' ':'')+`${lost.length} flare${lost.length===1?'':'s'} in this window ${lost.length===1?'has':'have'} no reported location, so ${lost.length===1?'it is':'they are'} named here and not drawn on the Sun: ${lost.map(e=>`${e.cls} at ${et(e.t,{month:'short',day:'numeric'})}`).join(', ')}.`;
  }
  el.hidden=!txt;el.textContent=txt;
}
function flareGlow(e,t){
  const start=e.begin||e.t;if(t<start)return 0;                       // never before the recorded start
  const peak=e.t||start,end=e.end||peak;
  const hold=Math.max(end,start+40*60e3),fade=hold+20*60e3;         // held after the start so a short flare can be seen on the sped-up day; never before the start
  if(t>fade)return 0;
  if(t<=peak)return .4+.6*(t-start)/Math.max(peak-start,1);
  if(t<=hold)return 1;
  return Math.max(0,1-(t-hold)/Math.max(fade-hold,1));
}
function markBoxes(W){
  const boxes=[];
  $('.fo-marks').querySelectorAll('.fo-mark').forEach(b=>{
    const x=parseFloat(b.style.left)/100*W,y=parseFloat(b.style.top)/100*W,d=parseFloat(b.querySelector('i')?.style.width)||28;
    boxes.push({x,y,w:d+8,h:d+8});
    const sp=b.querySelector('span'),m=sp&&/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(sp.style.transform||'');
    if(m)boxes.push({x:x+ +m[1],y:y+ +m[2],w:54,h:26});
  });
  return boxes;
}
function hitsBox(x,y,w,h,boxes){return boxes.some(b=>Math.abs(b.x-x)<(b.w+w)/2&&Math.abs(b.y-y)<(b.h+h)/2)}
function leaderHits(x,y,lx,ly,boxes){
  for(let i=1;i<=8;i++){const t=i/10;if(hitsBox(x+(lx-x)*t,y+(ly-y)*t,18,18,boxes))return true}
  return false;
}
function placeBurstLabel(x,y,W,boxes,text){
  const lw=Math.min(W-20, Math.max(108, (text||'').length*7.1+16)), lh=22, pad=8, foot=34;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const inward=x<W/2?1:-1;
  const cand=[];
  // Prefer a spot toward the middle of the disk, clear of the circle, the percent badge, and the rim.
  for(const dist of [86,104,70,122,64]){
    cand.push([inward*dist,-36],[inward*dist,36],[inward*dist,-58],[inward*(dist-10),58],[0,-dist],[inward*40,-dist],[inward*40,dist]);
  }
  cand.push([W*.5-x, W*.18-y],[W*.5-x, W*.78-y],[W*.34-x, W*.28-y],[W*.66-x, W*.28-y],[W*.34-x, W*.7-y],[W*.66-x, W*.7-y]);
  let best=null,bestScore=1e9;
  const clear=(lx,ly)=>!hitsBox(lx,ly,lw+14,lh+12,boxes)&&!leaderHits(x,y,lx,ly,boxes)&&Math.hypot(lx-x,ly-y)>=62;
  for(const [dx,dy] of cand){
    const lx=clamp(x+dx,pad+lw/2,W-pad-lw/2), ly=clamp(y+dy,pad+lh/2,W-foot-lh/2);
    if(Math.hypot(lx-x,ly-y)<62)continue;
    const hit=!clear(lx,ly);
    const rim=Math.hypot(lx-W/2, ly-W/2);
    const score=(hit?1000:0)+rim*.15+Math.abs(ly-W*.22)*.2;
    if(score<bestScore){bestScore=score;best={lx,ly,lw,lh}}
    if(!hit)return {lx,ly,lw,lh};
  }
  for(let gy=pad+lh; gy<W-foot-lh; gy+=16){
    for(const gx of [W*.32, W*.5, W*.68, W*.4, W*.6]){
      const lx=clamp(gx,pad+lw/2,W-pad-lw/2), ly=clamp(gy,pad+lh/2,W-foot-lh/2);
      if(clear(lx,ly))return {lx,ly,lw,lh};
    }
  }
  return best||{lx:clamp(W*.5,pad+lw/2,W-pad-lw/2), ly:clamp(y<W*.5?W*.22:W*.74,pad+lh/2,W-foot-lh/2), lw, lh};
}
function paintBurst(t,opt){
  const host=$('.fo-burst'),W=$('.fo-disk').clientWidth||400;if(!clipOn||!clip){host.hidden=true;host.innerHTML='';return}
  if(opt&&opt.crossfade){host.hidden=true;host.innerHTML='';return}
  const a=+new Date(clip.from),b=+new Date(clip.to);
  const hit=events.filter(e=>{const start=e.begin||e.t;return start>=a&&start<=b&&flareGlow(e,t)>0&&(e.loc||e.region)}).map(e=>{const xy=flarePlace(e,t);return xy&&{e,xy,g:flareGlow(e,t)}}).filter(Boolean);
  host.hidden=!hit.length;if(!hit.length){host.innerHTML='';return}
  const boxes=markBoxes(W),bits=[];
  hit.forEach(({e,xy,g})=>{
    const x=(.5+RIM*xy[0])*W,y=(.5-RIM*xy[1])*W;
    const whenTxt=when(e.begin||e.t,{timeZone:'UTC',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    const lab=placeBurstLabel(x,y,W,boxes,`${e.cls} · ${whenTxt} UTC`);
    boxes.push({x,y,w:62,h:62},{x:lab.lx,y:lab.ly,w:lab.lw,h:lab.lh});
    bits.push(`<i style="left:${(x/W*100).toFixed(2)}%;top:${(y/W*100).toFixed(2)}%;opacity:${g.toFixed(2)}"></i>`);
    bits.push(`<svg class="fo-lead" viewBox="0 0 ${W} ${W}" aria-hidden="true"><line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${lab.lx.toFixed(1)}" y2="${lab.ly.toFixed(1)}"/></svg>`);
    bits.push(`<b style="left:${(lab.lx/W*100).toFixed(2)}%;top:${(lab.ly/W*100).toFixed(2)}%;opacity:${Math.max(.55,g).toFixed(2)}">${e.cls} · ${whenTxt} UTC</b>`);
  });
  host.innerHTML=bits.join('');
}
function sun(){
  const s=shots[look],img=$('.fo-disk img'),vid=$('.fo-clip');$$('[data-look]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.look===look));
  const wantClip=look==='0171'&&clip;
  if(!s&&!wantClip){img.removeAttribute('src');$('.fo-cap').textContent='The Sun photo could not be loaded.';$('.fo-marks').innerHTML='';stopClip();return}
  if(s&&shown!==s){shown=s;const own='data/sdo/'+s.file+'?t='+encodeURIComponent(s.obs),big=s.source.replace('_512_','_1024_');img.style.transform=`scale(${(RIM/s.radius).toFixed(4)})`;img.alt=`The Sun: ${LOOK[look][0].toLowerCase()}, NASA SDO`;img.src=own;
  const hi=new Image();hi.referrerPolicy='no-referrer';hi.onload=()=>{if(shots[look]===s&&!clipOn)img.src=big};hi.src=big}                    // the same photo at twice the size, straight from NASA
  if(wantClip){armClip();const sample=clipOn?clipSample(vid,clip):clipSample({currentTime:0,duration:clip.duration},clip);const t=sample.utc;
    $('.fo-cap').innerHTML=`${LOOK[look][1]} <span>NASA/SDO AIA 171 Å footage, ${when(clip.from,{timeZone:'UTC',month:'short',day:'numeric'})} UTC. One real day, sped up. In-between frames are smoothed. The clock follows the NASA time of each still. Credit: NASA/SDO and the AIA, EVE, and HMI science teams.</span>`;
    marks(t);clipCaption(t,sample.crossfade);flareNote();paintBurst(t,{crossfade:sample.crossfade});return}
  stopClip();
  if(!s)return;
  const t=+new Date(s.obs);$('.fo-cap').innerHTML=`${LOOK[look][1]} <span>NASA/SDO photo, ${et(t,{month:'short',day:'numeric'})}.</span>`;marks(t);$('.fo-flare-note').hidden=true;
}
function marks(t){
  const host=$('.fo-marks'),W=host.clientWidth||400,used=[];
  host.innerHTML=now.regions.map((q,i)=>{const xy=place(q,t);if(!xy)return'';const p=q.ours[kind],d=20+34*Math.sqrt(p),x=(.5+RIM*xy[0])*W,y=(.5-RIM*xy[1])*W,text=pct(p),w=Math.max(38,text.length*8+14),h=20;
    // Keep the whole percent label inside the disk frame. A spot near the left limb cannot hang its label off the edge.
    const spots=[[0,d/2+13],[0,-d/2-13],[d/2+24,0],[-d/2-24,0],[d/2+24,d/2+13],[-d/2-24,d/2+13],[d/2+24,-d/2-13],[-d/2-24,-d/2-13]];
    const inside=([a,b])=>{const lx=x+a,ly=y+b;return lx-w/2>=3&&lx+w/2<=W-3&&ly-h/2>=3&&ly+h/2<=W-3};
    const free=([a,b])=>!used.some(u=>Math.abs(u[0]-x-a)<w&&Math.abs(u[1]-y-b)<h);
    let at=spots.find(s=>inside(s)&&free(s))||spots.find(inside);
    if(!at){const a=Math.max(w/2+3-x,Math.min(W-3-w/2-x,0)),b=Math.max(h/2+3-y,Math.min(W-3-h/2-y,d/2+13));at=[a,b]}
    used.push([x+at[0],y+at[1]]);
    return `<button type="button" class="fo-mark" data-n="${q.n}" aria-pressed="${q.n===pick}" aria-label="Sunspot group ${q.n}: ${pct(p)} chance of ${a_(KIND[kind][0])} or bigger" style="left:${(x/W*100).toFixed(2)}%;top:${(y/W*100).toFixed(2)}%"><i style="width:${d.toFixed(0)}px;height:${d.toFixed(0)}px"></i><span style="transform:translate(-50%,-50%) translate(${at[0].toFixed(0)}px,${at[1].toFixed(0)}px)">${text}</span></button>`}).join('');
}
function stopClip(){const vid=$('.fo-clip'),bar=$('.fo-clipbar');clipOn=false;if(clipRaf){cancelAnimationFrame(clipRaf);clipRaf=0}if(clipWatch){clearInterval(clipWatch);clipWatch=0}if(vid){vid.pause();vid.hidden=true}if(bar)bar.hidden=true;$('.fo-burst').hidden=true}
function paintClipAt(mediaTime){
  const vid=$('.fo-clip');if(!vid||!clip)return;
  const sample=clipSample({currentTime:mediaTime,duration:vid.duration||clip.duration},clip),t=sample.utc;
  marks(t);clipCaption(t,sample.crossfade);paintBurst(t,{crossfade:sample.crossfade});
}
function presentedTime(vid){
  const ct=vid.currentTime||0;
  // A stalled or leftover frame callback must not freeze or rewind the clock.
  if(shownMedia==null||!Number.isFinite(shownMedia))return ct;
  // One video frame is several minutes of this sped-up day, so a stamp from the previous frame is already the wrong clock.
  // A callback from before a seek can name that earlier frame. Keep the presented stamp only when it is the frame now showing.
  if(Math.abs(shownMedia-ct)>0.55/24)return ct;
  return shownMedia;
}
function hookFrames(vid){
  if(!vid||!vid.requestVideoFrameCallback)return;
  if(frameHooked)return;
  frameHooked=true;
  const gen=seekGen;
  const step=(now,meta)=>{
    if(gen!==seekGen)return;
    shownMedia=meta.mediaTime;
    if(clipOn)paintClipAt(shownMedia);
    if(vid.requestVideoFrameCallback)vid.requestVideoFrameCallback(step);
  };
  vid.requestVideoFrameCallback(step);
}
function tickClip(){
  if(!clipOn)return;const vid=$('.fo-clip');if(!vid)return;
  hookFrames(vid);
  // The caption follows the frame on screen. currentTime can name the next frame before that frame is shown.
  paintClipAt(presentedTime(vid));
  if(clipRaf)return;
  const step=()=>{clipRaf=0;if(!clipOn)return;const v=$('.fo-clip');if(!v)return;paintClipAt(presentedTime(v));if(!v.paused&&!document.hidden)clipRaf=requestAnimationFrame(step)};
  clipRaf=requestAnimationFrame(step);
}
function playClip(){const vid=$('.fo-clip');if(!clip||look!=='0171'||clipPaused||document.hidden||!clipNear)return;vid.play().then(()=>tickClip()).catch(()=>{})}
function armClip(){
  const vid=$('.fo-clip'),img=$('.fo-disk img'),bar=$('.fo-clipbar'),btn=$('.fo-pause');
  if(!clip)return;bar.hidden=false;btn.textContent=clipPaused||RM.matches?'Play':'Pause';btn.setAttribute('aria-pressed',clipPaused||RM.matches?'false':'true');
  if(vid.dataset.src!==clip.src){vid.dataset.src=clip.src;vid.src=clip.src;vid.poster=clip.still||'';vid.hidden=true;vid.load()}
  const show=()=>{if(look!=='0171'||!clip)return;vid.hidden=false;vid.style.transform=`scale(${(RIM/clip.radius).toFixed(4)})`;img.style.visibility='hidden';clipOn=true;if(RM.matches||clipPaused){vid.pause();tickClip()}else playClip()};
  vid.onseeking=()=>{shownMedia=null;seekGen++;frameHooked=false};
  vid.onseeked=()=>{if(!clipOn)return;shownMedia=null;paintClipAt(vid.currentTime);hookFrames(vid)};
  vid.ontimeupdate=()=>{if(clipOn)paintClipAt(presentedTime(vid))};
  if(vid.readyState>=2)show();else{vid.onloadeddata=show;vid.oncanplay=show}
}
async function loadClip(){
  const tryOne=async(base,q='')=>{const man=await read(base+'sun.json'+q);if(!man||!man.from||!man.to)throw 0;return {...man,src:base+'sun_0171.mp4'+q,still:base+'sun_0171.webp'+q}};
  const local=await tryOne('data/sunclip/').catch(()=>null);
  // jsDelivr caches a GitHub branch for 12 hours at the CDN. The fetch revalidates, so a browser does not keep the 7-day copy. A daily query also separates one day's URL from the next.
  const dayKey=new Date().toISOString().slice(0,10);
  // The footage branch is published only after this preview is merged. Asking jsDelivr before that branch exists logs a 404.
  const published=location.hostname==='astra.codex-hive.com'||location.hostname==='voineagvalentin5.github.io';
  const remote=published?await tryOne('https://cdn.jsdelivr.net/gh/voineagvalentin5/hive-astra@footage/data/sunclip/','?d='+dayKey).catch(()=>null):null;
  clip=[remote,local].filter(Boolean).sort((a,b)=>+new Date(b.to)-+new Date(a.to))[0]||null;
  if(clip&&look==='0171'&&clipNear)sun();
}
function parseEvents(raw,goes){
  const out=[],seen=new Set();
  (Array.isArray(raw)?raw:[]).forEach(x=>{
    if(x.type!=='XRA'&&x.type!=='FLA')return;
    const cls=x.type==='XRA'?x.particulars1:(x.particulars1==='SF'?'Hα':x.particulars1);if(!cls)return;
    if(x.type==='XRA'&&!/^[BCMX]/.test(cls))return;
    const t=+new Date(String(x.max_datetime||x.begin_datetime).replace(' ','T')+'Z');if(!t)return;
    const begin=x.begin_datetime?+new Date(String(x.begin_datetime).replace(' ','T')+'Z'):t,end=x.end_datetime?+new Date(String(x.end_datetime).replace(' ','T')+'Z'):null;
    const loc=(x.location||'').trim(),region=x.region?+x.region%10000:null,key=cls+'@'+Math.round(t/6e4);
    if(seen.has(key)){const p=out.find(e=>e.key===key);if(p){if(!p.loc&&loc)p.loc=loc;if(!p.region&&region)p.region=region;if(begin&&(!p.begin||begin<p.begin))p.begin=begin;if(end&&(!p.end||end>p.end))p.end=end}return}
    seen.add(key);out.push({key,cls,t,begin:begin||t,end,loc:loc||null,region});
  });
  (Array.isArray(goes)?goes:[]).forEach(x=>{
    const cls=x.max_class;if(!cls||!/^[BCMX]/.test(cls))return;const t=+new Date(x.max_time);if(!t)return;
    const begin=x.begin_time?+new Date(x.begin_time):t,end=x.end_time?+new Date(x.end_time):null;
    const key=cls+'@'+Math.round(t/6e4);if(seen.has(key)){const p=out.find(e=>e.key===key);if(p){if(begin&&(!p.begin||begin<p.begin))p.begin=begin;if(end&&(!p.end||end>p.end))p.end=end}return}
    seen.add(key);out.push({key,cls,t,begin:begin||t,end,loc:null,region:null});
  });
  return out.sort((a,b)=>a.t-b.t);
}
function stopClip(){const vid=$('.fo-clip'),bar=$('.fo-clipbar');clipOn=false;if(clipRaf){cancelAnimationFrame(clipRaf);clipRaf=0}if(clipWatch){clearInterval(clipWatch);clipWatch=0}if(vid){vid.pause();vid.hidden=true}if(bar)bar.hidden=true;$('.fo-burst').hidden=true}
function paintClipAt(mediaTime){
  const vid=$('.fo-clip');if(!vid||!clip)return;
  const sample=clipSample({currentTime:mediaTime,duration:vid.duration||clip.duration},clip),t=sample.utc;
  marks(t);clipCaption(t,sample.crossfade);paintBurst(t,{crossfade:sample.crossfade});
}
function presentedTime(vid){
  const ct=vid.currentTime||0;
  // A stalled or leftover frame callback must not freeze or rewind the clock.
  if(shownMedia==null||!Number.isFinite(shownMedia))return ct;
  // One video frame is several minutes of this sped-up day, so a stamp from the previous frame is already the wrong clock.
  // A callback from before a seek can name that earlier frame. Keep the presented stamp only when it is the frame now showing.
  if(Math.abs(shownMedia-ct)>0.55/24)return ct;
  return shownMedia;
}
function hookFrames(vid){
  if(!vid||!vid.requestVideoFrameCallback)return;
  if(frameHooked)return;
  frameHooked=true;
  const gen=seekGen;
  const step=(now,meta)=>{
    if(gen!==seekGen)return;
    shownMedia=meta.mediaTime;
    if(clipOn)paintClipAt(shownMedia);
    if(vid.requestVideoFrameCallback)vid.requestVideoFrameCallback(step);
  };
  vid.requestVideoFrameCallback(step);
}
function tickClip(){
  if(!clipOn)return;const vid=$('.fo-clip');if(!vid)return;
  hookFrames(vid);
  // The caption follows the frame on screen. currentTime can name the next frame before that frame is shown.
  paintClipAt(presentedTime(vid));
  if(clipRaf)return;
  const step=()=>{clipRaf=0;if(!clipOn)return;const v=$('.fo-clip');if(!v)return;paintClipAt(presentedTime(v));if(!v.paused&&!document.hidden)clipRaf=requestAnimationFrame(step)};
  clipRaf=requestAnimationFrame(step);
}
function playClip(){const vid=$('.fo-clip');if(!clip||look!=='0171'||clipPaused||document.hidden||!clipNear)return;vid.play().then(()=>tickClip()).catch(()=>{})}
function armClip(){
  const vid=$('.fo-clip'),img=$('.fo-disk img'),bar=$('.fo-clipbar'),btn=$('.fo-pause');
  if(!clip)return;bar.hidden=false;btn.textContent=clipPaused||RM.matches?'Play':'Pause';btn.setAttribute('aria-pressed',clipPaused||RM.matches?'false':'true');
  if(vid.dataset.src!==clip.src){vid.dataset.src=clip.src;vid.src=clip.src;vid.poster=clip.still||'';vid.hidden=true;vid.load()}
  const show=()=>{if(look!=='0171'||!clip)return;vid.hidden=false;vid.style.transform=`scale(${(RIM/clip.radius).toFixed(4)})`;img.style.visibility='hidden';clipOn=true;if(RM.matches||clipPaused){vid.pause();tickClip()}else playClip()};
  vid.onseeking=()=>{shownMedia=null;seekGen++;frameHooked=false};
  vid.onseeked=()=>{if(!clipOn)return;shownMedia=null;paintClipAt(vid.currentTime);hookFrames(vid)};
  vid.ontimeupdate=()=>{if(clipOn)paintClipAt(presentedTime(vid))};
  if(vid.readyState>=2)show();else{vid.onloadeddata=show;vid.oncanplay=show}
}
async function loadClip(){
  const tryOne=async(base,q='')=>{const man=await read(base+'sun.json'+q);if(!man||!man.from||!man.to)throw 0;return {...man,src:base+'sun_0171.mp4'+q,still:base+'sun_0171.webp'+q}};
  const local=await tryOne('data/sunclip/').catch(()=>null);
  // jsDelivr caches a GitHub branch for 12 hours at the CDN. The fetch revalidates, so a browser does not keep the 7-day copy. A daily query also separates one day's URL from the next.
  const dayKey=new Date().toISOString().slice(0,10);
  // The footage branch is published only after this preview is merged. Asking jsDelivr before that branch exists logs a 404.
  const published=location.hostname==='astra.codex-hive.com'||location.hostname==='voineagvalentin5.github.io';
  const remote=published?await tryOne('https://cdn.jsdelivr.net/gh/voineagvalentin5/hive-astra@footage/data/sunclip/','?d='+dayKey).catch(()=>null):null;
  clip=[remote,local].filter(Boolean).sort((a,b)=>+new Date(b.to)-+new Date(a.to))[0]||null;
  if(clip&&look==='0171'&&clipNear)sun();
}
function parseEvents(raw,goes){
  const out=[],seen=new Set();
  (Array.isArray(raw)?raw:[]).forEach(x=>{
    if(x.type!=='XRA'&&x.type!=='FLA')return;
    const cls=x.type==='XRA'?x.particulars1:(x.particulars1==='SF'?'Hα':x.particulars1);if(!cls)return;
    if(x.type==='XRA'&&!/^[BCMX]/.test(cls))return;
    const t=+new Date(String(x.max_datetime||x.begin_datetime).replace(' ','T')+'Z');if(!t)return;
    const begin=x.begin_datetime?+new Date(String(x.begin_datetime).replace(' ','T')+'Z'):t,end=x.end_datetime?+new Date(String(x.end_datetime).replace(' ','T')+'Z'):null;
    const loc=(x.location||'').trim(),region=x.region?+x.region%10000:null,key=cls+'@'+Math.round(t/6e4);
    if(seen.has(key)){const p=out.find(e=>e.key===key);if(p){if(!p.loc&&loc)p.loc=loc;if(!p.region&&region)p.region=region;if(begin&&(!p.begin||begin<p.begin))p.begin=begin;if(end&&(!p.end||end>p.end))p.end=end}return}
    seen.add(key);out.push({key,cls,t,begin:begin||t,end,loc:loc||null,region});
  });
  (Array.isArray(goes)?goes:[]).forEach(x=>{
    const cls=x.max_class;if(!cls||!/^[BCMX]/.test(cls))return;const t=+new Date(x.max_time);if(!t)return;
    const begin=x.begin_time?+new Date(x.begin_time):t,end=x.end_time?+new Date(x.end_time):null;
    const key=cls+'@'+Math.round(t/6e4);if(seen.has(key)){const p=out.find(e=>e.key===key);if(p){if(begin&&(!p.begin||begin<p.begin))p.begin=begin;if(end&&(!p.end||end>p.end))p.end=end}return}
    seen.add(key);out.push({key,cls,t,begin:begin||t,end,loc:null,region:null});
  });
  return out.sort((a,b)=>a.t-b.t);
}
const KNOT={'':'No spots left, only a magnetic patch',Alpha:'One pole: the calmest kind',Beta:'Two opposite poles: the ordinary kind','Beta-Gamma':'Mixed-up poles: more likely to flare',Delta:'Opposite poles squeezed into one spot: the most dangerous kind'};
function group(){
  const q=now.regions.find(r=>r.n===pick)||now.regions[0],el=$('.fo-group');$$('.fo-mark').forEach(b=>b.setAttribute('aria-pressed',q&&+b.dataset.n===q.n));$$('[data-g]').forEach(b=>b.setAttribute('aria-pressed',q&&+b.dataset.g===q.n));
  if(!q){el.innerHTML='<h4>No sunspot groups facing us today</h4>';return}
  const s=shots[look],gone=s&&!place(q,+new Date(s.obs)),e=q.area/42,mag=q.mag.includes('Delta')?'Delta':q.mag,made=q.made.reduce((s,v)=>s+v,0)?`${q.made[0]} flare${q.made[0]===1?'':'s'} of size C or bigger in the past two weeks${q.made[1]?`, ${q.made[1]} of them M or bigger`:''}`:'No C flares in the past two weeks';
  el.innerHTML=`<h4>Group ${q.n}</h4><ul><li>${q.area?`${q.spots} spot${q.spots===1?'':'s'}, covering about ${e<.95?'the area of '+['a quarter of','half of','three quarters of'][Math.min(2,Math.max(0,Math.round(e*4)-1))]:e<1.5?'the area of':Math.round(e)+' times the area of'} Earth's face`:'Its spots have faded'}${gone?', and it has turned out of view':''}</li><li>${KNOT[mag]||KNOT.Beta}</li><li>${made}</li></ul>
  <table><thead><tr><th></th>${KIND.map(k=>`<th>${k[0]}</th>`).join('')}</tr></thead><tbody><tr class="ours"><th scope="row">Astra</th>${q.ours.map(v=>`<td>${pct(v)}</td>`).join('')}</tr><tr class="noaa"><th scope="row">NOAA</th>${(q.noaa||[null,null,null]).map(v=>`<td>${pct(v)}</td>`).join('')}</tr></tbody></table>`;
}
function groups(){$('.fo-list').innerHTML=now.regions.slice(0,14).map(q=>`<button type="button" data-g="${q.n}">${q.n}<b>${pct(q.ours[kind])}</b></button>`).join('')}

// ---------- how good is it? ----------
const frame=(W,H,label,inner)=>`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}">${inner}</svg>`;
function month(){
  const rows=log.slice(-SHOW),k=KIND[kind][0],W=Math.max($('.fo-chart').clientWidth,260),H=210,L=44,B=22,T=8,step=(W-L-6)/rows.length,x=i=>L+step*(i+.5),y=v=>T+(H-T-B)*(1-v),theirs=r=>r.noaa&&r.noaa[kind];
  const line=(who,get)=>{let on=false,p='';rows.forEach((r,i)=>{const v=get(r);if(v==null){on=false;return}p+=`${on?'L':'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;on=true});return `<path class="${who}" d="${p}"/>`};
  $('.fo-chart svg').outerHTML=frame(W,H,`Daily chance of ${k} flares from Astra and NOAA, with the days that had one shaded`,rows.map((r,i)=>r.got&&r.got[kind]?`<rect class="hit" x="${(x(i)-step/2+1).toFixed(1)}" y="${T}" width="${Math.max(step-2,1).toFixed(1)}" height="${H-T-B}" rx="2"/>`:'').join('')
    +[0,.5,1].map(v=>`<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end">${v*100}%</text>`).join('')+line('noaa',theirs)+line('ours',r=>r.ours[kind])
    +`<text x="${L}" y="${H-3}">${day(rows[0].d)}</text><text x="${W-2}" y="${H-3}" text-anchor="end">${day(rows[rows.length-1].d)}</text><line class="cur" y1="${T}" y2="${H-B}" visibility="hidden"/>`);
  const done=rows.filter(r=>r.got&&r.noaa),hits=done.filter(r=>r.got[kind]).length,miss=f=>done.reduce((s,r)=>s+(f(r)-r.got[kind])**2,0)/done.length,a=miss(r=>r.ours[kind]),b=miss(theirs),after=rows.some(r=>r.after),live=log.find(r=>!r.after);
  $('.fo-score').innerHTML=!done.length?'No finished days to score yet.':`${!hits?`No ${k} flares on these days, so there is little to compare.`:Math.abs(a-b)<.1*Math.max(a,b)?'<b>About level</b> this month.':a<b?'<b>Astra was closer</b> this month.':'<b>NOAA was closer</b> this month.'} ${hits} of ${done.length} days had ${a_(k)} or bigger. Error score, lower is better: Astra <b>${a.toFixed(3)}</b>, NOAA <b>${b.toFixed(3)}</b>.`;
  $('.fo-note').innerHTML=`One month is too short to judge by. The longer record is under <button type="button" data-span="long">Since 2020</button>.${after?` Days marked * were worked out afterwards, from what was known before each day began.${live?` Since ${day(live.d)} the forecast is saved early each day.`:''}`:''}`;
  $('.fo-table table').innerHTML=`<thead><tr><th>Day (UTC)</th><th>Astra</th><th>NOAA</th><th>${k} flare?</th></tr></thead><tbody>${[...rows].reverse().map(r=>`<tr><td>${day(r.d)}${r.after?' *':''}</td><td>${pct(r.ours[kind])}</td><td>${pct(theirs(r))}</td><td>${r.got?(r.got[kind]?'Yes':'No'):'Not over yet'}</td></tr>`).join('')}</tbody>`;
  tips((mx)=>{const i=Math.min(Math.max(Math.floor((mx-L)/step),0),rows.length-1),r=rows[i];return[x(i),`<strong>${day(r.d)}</strong><br>Astra ${pct(r.ours[kind])} · NOAA ${pct(theirs(r))}<br>${r.got?(r.got[kind]?`Had ${a_(k)}`:`No ${k} flare`):'Not over yet'}`]},true);
}
function long(){
  const k=KIND[kind][0],s=REC&&REC.scores[k+'1'];if(!s){$('.fo-chart svg').outerHTML='<svg></svg>';$('.fo-score').textContent='The long record could not be loaded.';$('.fo-note').textContent='';return}
  const W=Math.max($('.fo-chart').clientWidth,260),H=250,L=44,B=40,T=8,x=v=>L+(W-L-14)*v,y=v=>T+(H-T-B)*(1-v),r=n=>Math.max(4,Math.min(13,Math.sqrt(n)*.42)),dots=(who,b)=>b.map(([p,g,n])=>`<circle class="${who}" cx="${x(p).toFixed(1)}" cy="${y(g).toFixed(1)}" r="${r(n).toFixed(1)}"/>`).join('');
  $('.fo-chart svg').outerHTML=frame(W,H,`When a forecast gave a chance of ${k} flares, how often one came. Points near the diagonal are honest percentages.`,[0,.5,1].map(v=>`<line class="grid" x1="${L}" x2="${W-14}" y1="${y(v)}" y2="${y(v)}"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end">${v*100}%</text><text x="${x(v)}" y="${H-B+18}" text-anchor="${v===1?'end':v?'middle':'start'}">${v*100}%</text>`).join('')
    +`<line class="ideal" x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}"/>`+dots('noaa',s.noaa_bins)+dots('ours',s.bins)+`<text x="${(L+W-14)/2}" y="${H-3}" text-anchor="middle">Chance the forecast gave</text>`);
  const less=v=>Math.round((1-v/s.noaa)*100);
  $('.fo-score').innerHTML=`<b>${less(s.ours)}% less error than NOAA</b> on ${s.days.toLocaleString('en-US')} days since 2020, for ${k} flares or bigger. On the dashed line, a chance of 30% comes true 30% of the time. Bigger dots are more days.`;
  $('.fo-note').innerHTML=`Worked out afterwards from the archives. Each year was forecast by a version that had learned only from the years before it. NOAA sends its forecast about two hours before the day starts; held to that same moment, Astra's lead is <b>${less(s.early)}%</b>.${kind?'':' NOAA does not archive a whole-Sun C chance, so it is put together here from its forecast for each sunspot group.'}`;
  const name=([p,g,n],who)=>`<tr><td>${who}</td><td>${pct(p)}</td><td>${came(g)}</td><td>${n}</td></tr>`;$('.fo-table table').innerHTML=`<thead><tr><th></th><th>Chance given</th><th>Came true</th><th>Days</th></tr></thead><tbody>${s.bins.map(b=>name(b,'Astra')).join('')}${s.noaa_bins.map(b=>name(b,'NOAA')).join('')}</tbody>`;
  const all=[...s.bins.map(b=>['Astra',...b]),...s.noaa_bins.map(b=>['NOAA',...b])];tips((mx,my)=>{const b=all.map(q=>[Math.hypot(x(q[1])-mx,y(q[2])-my),q]).sort((u,v)=>u[0]-v[0])[0];return b[0]>34?null:[x(b[1][1]),`<strong>${b[1][0]} said about ${pct(b[1][1])}</strong><br>It happened ${came(b[1][2])} of the time<br>${b[1][3]} days`]},false);
}
function tips(find,line){
  const svg=$('.fo-chart svg'),tip=$('.fo-tip'),cur=svg.querySelector('.cur'),W=svg.getBoundingClientRect().width,off=()=>{tip.hidden=true;cur&&cur.setAttribute('visibility','hidden')};off();
  svg.onpointermove=svg.onpointerdown=e=>{const b=svg.getBoundingClientRect(),h=find(e.clientX-b.left,e.clientY-b.top);if(!h)return off();if(line){cur.setAttribute('x1',h[0]);cur.setAttribute('x2',h[0]);cur.setAttribute('visibility','visible')}tip.innerHTML=h[1];tip.hidden=false;tip.style.left=Math.min(Math.max(h[0]-90,0),W-190)+'px'};svg.onpointerleave=off;
}
function record(){$$('.fo-tabs [data-span]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.span===tab));$('.lg-hit').hidden=tab!=='month';$('.fo-h').textContent=tab==='month'?`${KIND[kind][0]} or bigger: the chance each day`:`${KIND[kind][0]} or bigger: do the percentages come true?`;(tab==='month'?month:long)()}
function all(){$$('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.kind===kind));odds();sun();groups();group();record()}

box.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(b.classList.contains('fo-pause')){const vid=$('.fo-clip');if(vid.paused){clipPaused=false;playClip();b.textContent='Pause';b.setAttribute('aria-pressed','true')}else{vid.pause();clipPaused=true;b.textContent='Play';b.setAttribute('aria-pressed','false');tickClip()}return}if(d.kind){kind=+d.kind;all()}else if(d.look){look=d.look;sun()}else if(d.span){tab=d.span;record()}else if(d.n||d.g){pick=+(d.n||d.g);group()}});
box.addEventListener('pointerover',e=>{const b=e.pointerType==='mouse'&&e.target.closest('.fo-mark');if(b&&+b.dataset.n!==pick){pick=+b.dataset.n;group()}});
window.addEventListener('astra:signals',()=>{if(!J)return;odds();const g=window.HiveSignals&&window.HiveSignals.F.flares;if(g){events=parseEvents(events._raw||[],g);flareNote()}});
// #flares opens this card from anywhere, #fireworks the replay below it (storm.js). The page grows while its feeds load, so the panel is held in place until it settles or the visitor moves.
function open(){
  const hash=location.hash,el=document.getElementById({'#flares':'flareOdds','#fireworks':'fireworks'}[hash]);if(!el)return;const a=window.__astra3d;if(a&&a.imm&&a.imm.active)a.imm.exit();document.querySelector('.tab[data-tab="signals"]').click();
  if(location.hash!==hash)history.replaceState(null,'',hash);
  const nav=document.querySelector('.bc'),top=(nav?nav.getBoundingClientRect().height:52)+10;el.style.scrollMarginTop=top+'px';
  const go=()=>el.scrollIntoView({block:'start',behavior:'instant'}),grow=new ResizeObserver(go),moves=['wheel','touchstart','pointerdown','keydown'],stop=()=>{grow.disconnect();clearTimeout(end);moves.forEach(t=>removeEventListener(t,stop,true))},end=setTimeout(stop,9000);
  moves.forEach(t=>addEventListener(t,stop,{capture:true,passive:true}));go();setTimeout(()=>{go();grow.observe(document.body)},300);
}
window.addEventListener('hashchange',open);setTimeout(open,0);
const read=f=>fetch(f,{cache:'no-cache'}).then(r=>{if(!r.ok)throw 0;return r.json()});
const near=()=>{const r=box.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight+240};
new IntersectionObserver(es=>{clipNear=es.some(e=>e.isIntersecting);if(clipNear){clipWant=true;if(!clip)loadClip();else if(look==='0171')sun()}else{$('.fo-clip')?.pause();if(clipRaf){cancelAnimationFrame(clipRaf);clipRaf=0}if(clipWatch){clearInterval(clipWatch);clipWatch=0}}},{rootMargin:'240px'}).observe(box);
document.addEventListener('visibilitychange',()=>{if(document.hidden){$('.fo-clip')?.pause();if(clipRaf){cancelAnimationFrame(clipRaf);clipRaf=0}if(clipWatch){clearInterval(clipWatch);clipWatch=0}}else if(clipOn&&!clipPaused)playClip()});
RM.addEventListener?.('change',()=>{if(look==='0171')sun()});
Promise.all([read('data/flare/forecast.json'),read('data/flare/record.json').catch(()=>null),read('data/sdo/manifest.json').catch(()=>null),read('https://services.swpc.noaa.gov/json/edited_events.json').catch(()=>null),read('https://services.swpc.noaa.gov/json/solar_regions.json').catch(()=>null)]).then(([j,r,m,ev,rg])=>{
  J=j;REC=r;log=j.log;now=j.today;log.forEach(q=>{q.raw=q.noaa;q.noaa=orMore(q.noaa)});now.next.raw=now.next.noaa;now.next.noaa=now.next.raw.map(orMore);now.regions.forEach(q=>q.noaa=orMore(q.noaa));shots=m?m.filters:{};pick=now.regions.length?now.regions[0].n:null;kind=log[log.length-1].ours[0]>.9?1:0;       // when small flares are near certain, start on medium ones
  if(Array.isArray(rg)){const last=rg.reduce((a,x)=>x.observed_date>a?x.observed_date:a,'');rg.forEach(x=>{const n=+x.region%10000,row={lat:+x.latitude,lon:-Number(x.longitude)};(regionsByDay[x.observed_date]||(regionsByDay[x.observed_date]={}))[n]=row;if(x.observed_date===last)regionsX[n]=row})}
  events=parseEvents(ev,window.HiveSignals&&window.HiveSignals.F.flares);events._raw=ev;
  all();
  $('.fo-stamp').textContent='Updated '+et(j.updated,{month:'short',day:'numeric'});
  window.HiveSunClip={place,clipTime,clipSample,clipVideoAt,hale,flarePlace,flareGlow,get clip(){return clip},get events(){return events},get regions(){return now.regions},marksAt:t=>{marks(t);paintBurst(t);clipCaption(t);return [...$('.fo-marks').querySelectorAll('.fo-mark')].map(b=>({n:+b.dataset.n,left:b.style.left,top:b.style.top}))},tickClip};
  let w=0;new ResizeObserver(()=>{const n=$('.fo-chart').clientWidth;if(n&&n!==w){w=n;record();const tt=clipOn?clipTime($('.fo-clip'),clip):shots[look]&&+new Date(shots[look].obs);if(tt)marks(tt);group()}}).observe($('.fo-chart'));
  if(near()){clipNear=true;loadClip()}
}).catch(()=>{box.classList.add('off');$('.fo-day').textContent='FORECAST UNAVAILABLE';$('.fo-lead').textContent='The forecast file could not be loaded.'});
})();
