/* Hive Astra · Live Signals "mission control" layer (preview).
   Reads the data observatory.js already fetched (window.HiveSignals / window.HiveISS). Adds nothing that is not a live feed
   or a plain calculation from one: gauges, status strip, magnetosphere + aurora ring that follow Kp and wind speed,
   ISS ground track, aurora-chance band, count-up numbers. Missing feed => "—" and "Feed unavailable", never a guess. */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
const RM=matchMedia('(prefers-reduced-motion: reduce)');
const reduce=()=>RM.matches;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,dp=0)=>Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:dp,maximumFractionDigits:dp}):'—';
const T=s=>{if(!s)return null;s=String(s).trim().replace(' ','T');if(!/Z$|[+-]\d\d:?\d\d$/.test(s))s+='Z';const d=new Date(s);return isNaN(d)?null:d};
const COL={ok:'#7fd6a4',honey:'#F2A900',amber:'#C87600',bad:'#ff6b5a',dim:'#6f6a61'};
const place=()=>window.HiveAstraObserver?window.HiveAstraObserver.get():{name:'Your sky',lat:40,lon:-100,src:'default'};
const panel=$('signalsPanel');
if(!panel)return;
const visible=()=>!panel.classList.contains('hidden')&&!document.hidden;

/* ---------- count-up numbers ---------- */
const prev=new WeakMap();
function countText(el,text){
  if(!el)return;const m=/^(-?[\d,]*\.?\d+)(.*)$/.exec(String(text).trim());
  if(!m||reduce()){el.textContent=text;return}
  const dp=(m[1].split('.')[1]||'').length,to=parseFloat(m[1].replace(/,/g,'')),from=prev.get(el)??0,tail=m[2];prev.set(el,to);
  if(from===to){el.textContent=text;return}
  const t0=performance.now(),dur=1100;
  const f=n=>n.toLocaleString('en-US',{minimumFractionDigits:dp,maximumFractionDigits:dp});
  const step=t=>{const k=Math.min(1,(t-t0)/dur),e=1-Math.pow(1-k,3);el.textContent=f(from+(to-from)*e)+tail;if(k<1)requestAnimationFrame(step);else el.textContent=text};
  requestAnimationFrame(step);
}

/* ---------- starfield (canvas, pauses when hidden, static if reduced motion) ---------- */
(function stars(){
  const cv=$('obsStars');if(!cv)return;const ctx=cv.getContext('2d');let W=0,H=0,S=[],raf=0,last=0,shoot=null,nextShoot=performance.now()+6000;
  const dpr=Math.min(window.devicePixelRatio||1,1.5);
  function size(){W=panel.clientWidth;H=panel.clientHeight;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);cv.style.width=W+'px';cv.style.height=H+'px';
    const n=Math.min(240,Math.round(W*H/9000));S=Array.from({length:n},()=>({x:Math.random()*W,y:Math.random()*H,r:Math.random()*1.1+.3,p:Math.random()*6.28,s:.4+Math.random()*1.4,g:Math.random()<.22}));draw(0)}
  function draw(t){ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
    for(const s of S){const a=reduce()?.55:.35+.45*(.5+.5*Math.sin(t/1000*s.s+s.p));ctx.fillStyle=s.g?'rgba(255,211,107,'+a+')':'rgba(255,255,255,'+(a*.8)+')';ctx.beginPath();ctx.arc(s.x,s.y,s.r,0,6.283);ctx.fill()}
    if(shoot){const k=(t-shoot.t0)/shoot.d;if(k>=1)shoot=null;else{const x=shoot.x+shoot.dx*k,y=shoot.y+shoot.dy*k;const g=ctx.createLinearGradient(x,y,x-shoot.dx*.12,y-shoot.dy*.12);g.addColorStop(0,'rgba(255,230,160,'+(1-k)+')');g.addColorStop(1,'rgba(255,230,160,0)');ctx.strokeStyle=g;ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-shoot.dx*.12,y-shoot.dy*.12);ctx.stroke()}}}
  function loop(t){raf=0;if(!visible()||reduce())return;if(t-last>40){last=t;if(!shoot&&t>nextShoot){shoot={t0:t,d:900,x:Math.random()*W*.6,y:Math.random()*Math.min(H,500)*.5,dx:260+Math.random()*120,dy:90+Math.random()*60};nextShoot=t+9000+Math.random()*9000}draw(t)}raf=requestAnimationFrame(loop)}
  const kick=()=>{if(!raf&&visible()&&!reduce())raf=requestAnimationFrame(loop)};
  new ResizeObserver(()=>{if(panel.clientWidth&&(Math.abs(panel.clientWidth-W)>2||Math.abs(panel.clientHeight-H)>40))size()}).observe(panel);
  new MutationObserver(kick).observe(panel,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',kick);RM.addEventListener?.('change',()=>{draw(performance.now());kick()});
  size();kick();
})();

/* ---------- gauges ---------- */
const GAUGES=[
 {id:'wind',label:'Solar wind speed',unit:'km/s',min:200,max:1000,lo:'200',hi:'1000',
  zones:[[200,400,'ok','Calm'],[400,500,'honey','Brisk'],[500,700,'amber','Fast'],[700,1000,'bad','Very fast']]},
 {id:'den',label:'Wind density',unit:'p/cm³',min:0,max:30,lo:'0',hi:'30',
  zones:[[0,10,'ok','Light'],[10,20,'honey','Elevated'],[20,30,'amber','Dense']]},
 {id:'bz',label:'Bz (GSM)',unit:'nT',min:-20,max:20,lo:'−20',hi:'+20',mid:true,
  zones:[[-20,-10,'bad','Strong south'],[-10,-5,'amber','Southward'],[-5,-2,'honey','Slight south'],[-2,20,'ok','Calm']]},
 {id:'kp',label:'Planetary Kp',unit:'/ 9',min:0,max:9,lo:'0',hi:'9',
  zones:[[0,4,'ok','Quiet'],[4,5,'honey','Active'],[5,7,'amber','Storm'],[7,9,'bad','Strong storm']]},
 {id:'xr',label:'Solar X-ray flux',unit:'class',min:-8,max:-3,lo:'A',hi:'X',log:true,
  zones:[[-8,-6,'ok','Calm (A–B)'],[-6,-5,'honey','C-class'],[-5,-4,'amber','M-class'],[-4,-3,'bad','X-class']]}
];
const pt=(r,a)=>[100+r*Math.sin(a*Math.PI/180),100-r*Math.cos(a*Math.PI/180)];
const ang=t=>-120+240*t;
function arcPath(t1,t2,r){const a1=ang(t1),a2=ang(t2),[x1,y1]=pt(r,a1),[x2,y2]=pt(r,a2);const sweep=a2>=a1?1:0;const large=Math.abs(a2-a1)>180?1:0;return 'M'+x1.toFixed(2)+','+y1.toFixed(2)+'A'+r+','+r+' 0 '+large+' '+sweep+' '+x2.toFixed(2)+','+y2.toFixed(2)}
function buildGauges(){
  const host=$('gauges');if(!host)return;
  host.innerHTML=GAUGES.map(g=>{
    const tz=v=>(g.log?v-g.min:v-g.min)/(g.max-g.min);
    const zoneArcs=g.zones.map(([a,b,c])=>'<path d="'+arcPath(tz(a),tz(b),86)+'" stroke="'+COL[c]+'" class="g-zone"/>').join('');
    const [lx,ly]=pt(86,-120),[hx,hy]=pt(86,120);
    const base=g.mid?.5:0;
    return '<article class="gauge" id="g-'+g.id+'" data-level="none" aria-live="off">'+
     '<header><span>'+esc(g.label)+'</span><i class="g-lvl">—</i></header>'+
     '<div class="g-dial"><svg viewBox="0 0 200 150" role="img" aria-label="'+esc(g.label)+' gauge: waiting for data">'+
      zoneArcs+
      '<path d="'+arcPath(0,1,72)+'" class="g-track"/>'+
      (g.mid?'<path d="'+arcPath(.5,1,72)+'" class="g-val g-pos" pathLength="100"/><path d="'+arcPath(.5,0,72)+'" class="g-val g-neg" pathLength="100"/><line x1="100" y1="22" x2="100" y2="30" class="g-mid"/>':'<path d="'+arcPath(0,1,72)+'" class="g-val" pathLength="100"/>')+
      '<g class="g-needle" style="transform:rotate(-120deg)"><path d="M100,100 L98,100 L100,38 L102,100Z"/></g><circle cx="100" cy="100" r="6" class="g-hub"/>'+
      '<text x="'+(lx-2)+'" y="'+(ly+14)+'" class="g-end" text-anchor="middle">'+g.lo+'</text><text x="'+(hx+2)+'" y="'+(hy+14)+'" class="g-end" text-anchor="middle">'+g.hi+'</text></svg>'+
      '<div class="g-read"><b>—</b><small>'+esc(g.unit)+'</small></div></div>'+
     '<p class="g-say">Waiting for the live feed…</p></article>';
  }).join('');
}
function setGauge(id,{value,text,unit,tv,level,color,say,live}){
  const el=$('g-'+id);if(!el)return;const g=GAUGES.find(x=>x.id===id);
  const needle=el.querySelector('.g-needle'),readB=el.querySelector('.g-read b'),lvl=el.querySelector('.g-lvl'),sayEl=el.querySelector('.g-say'),svg=el.querySelector('svg');
  if(!live){el.dataset.level='none';el.style.setProperty('--gc',COL.dim);readB.textContent='—';lvl.textContent='Feed unavailable';sayEl.textContent='This reading is unavailable right now, so nothing is shown instead of a guess.';
    needle.style.transform='rotate(-120deg)';el.querySelectorAll('.g-val').forEach(p=>p.style.strokeDasharray='0 100');svg.setAttribute('aria-label',g.label+': feed unavailable');return}
  el.dataset.level=color;el.style.setProperty('--gc',COL[color]);
  const t=Math.max(0,Math.min(1,tv));needle.style.transform='rotate('+ang(t)+'deg)';
  if(g.mid){const pos=el.querySelector('.g-pos'),neg=el.querySelector('.g-neg');const d=Math.abs(t-.5)*2*50;pos.style.strokeDasharray=(t>.5?d:0)+' 100';neg.style.strokeDasharray=(t<.5?d:0)+' 100'}
  else el.querySelector('.g-val').style.strokeDasharray=(t*100)+' 100';
  if(unit!=null)el.querySelector('.g-read small').textContent=unit;
  if(/^-?[\d.,]+$/.test(text))countText(readB,text);else readB.textContent=text;
  lvl.textContent=level;sayEl.textContent=say;svg.setAttribute('aria-label',g.label+': '+text+' '+(unit||'')+', '+level);
}
const clamp01=(v,a,b)=>(v-a)/(b-a);
const zoneOf=(g,v)=>{for(const[a,b,c,n]of g.zones)if(v<b)return{c,n};const l=g.zones[g.zones.length-1];return{c:l[2],n:l[3]}};
function xclass(f){if(!Number.isFinite(f)||f<=0)return null;for(const[l,b]of [['X',1e-4],['M',1e-5],['C',1e-6],['B',1e-7],['A',1e-8]])if(f>=b)return l+(f/b).toFixed(1);return'<A1.0'}
const latest=(arr,pred,key)=>Array.isArray(arr)?arr.filter(pred).sort((a,b)=>T(b[key||'time_tag'])-T(a[key||'time_tag']))[0]:null;

let SIG=null;
function readings(){
  const F=SIG?.F||{};const R={};
  const w=latest(F.wind,r=>r.active!==false&&Number.isFinite(r.proton_speed));
  const m=latest(F.mag,r=>r.active!==false&&Number.isFinite(r.bz_gsm));
  R.wind=w?{v:w.proton_speed,temp:Number.isFinite(w.proton_temperature)?w.proton_temperature:null,t:T(w.time_tag)}:null;
  R.den=w&&Number.isFinite(w.proton_density)?{v:w.proton_density,t:T(w.time_tag)}:null;
  R.bz=m?{v:m.bz_gsm,by:Number.isFinite(m.by_gsm)?m.by_gsm:null,bt:m.bt,t:T(m.time_tag)}:null;
  let kp=null;
  if(Array.isArray(F.kp1m)){const o=F.kp1m.filter(x=>Number.isFinite(x.estimated_kp)).sort((a,b)=>T(a.time_tag)-T(b.time_tag));if(o.length){const l=o[o.length-1];kp={v:l.estimated_kp,t:T(l.time_tag),est:true}}}
  if(!kp&&Array.isArray(F.kp3)){const o=F.kp3.map(x=>({t:T(x.time_tag),v:Number(x.Kp??x.kp)})).filter(p=>p.t&&Number.isFinite(p.v));if(o.length)kp={v:o[o.length-1].v,t:o[o.length-1].t,est:false}}
  R.kp=kp;
  let xr=null;if(Array.isArray(F.xr)){const L=F.xr.filter(r=>r.energy==='0.1-0.8nm'&&Number.isFinite(r.flux)&&r.flux>0).sort((a,b)=>T(a.time_tag)-T(b.time_tag));if(L.length){const l=L[L.length-1];xr={v:l.flux,t:T(l.time_tag)}}}
  R.xr=xr;
  const sc=F.scales&&F.scales['0']?F.scales['0']:null;
  R.scales=sc?{G:Number(sc.G?.Scale)||0,S:Number(sc.S?.Scale)||0,R:Number(sc.R?.Scale)||0}:null;
  return R;
}
const kpWord=k=>k>=9?'Extreme storm (G5)':k>=8?'Severe storm (G4)':k>=7?'Strong storm (G3)':k>=6?'Moderate storm (G2)':k>=5?'Minor storm (G1)':k>=4?'Active':'Quiet';
function renderGauges(R){
  const gd=id=>GAUGES.find(g=>g.id===id);
  // wind
  if(R.wind){const g=gd('wind'),z=zoneOf(g,R.wind.v);const v=R.wind.v;
    setGauge('wind',{live:1,text:num(v),unit:'km/s',tv:clamp01(v,g.min,g.max),level:z.n,color:z.c,
     say:v>=700?'Very fast wind is pushing hard on Earth’s magnetic shield. Aurora watchers, take note.':v>=500?'A fast stream is sweeping past Earth, which can stir up the northern and southern lights.':v>=350?'A typical breeze from the Sun. Earth’s magnetic shield is relaxed.':'A slow, gentle solar breeze.'})}
  else setGauge('wind',{live:0});
  if(R.den){const g=gd('den'),z=zoneOf(g,R.den.v),v=R.den.v;
    setGauge('den',{live:1,text:num(v,1),unit:'p/cm³',tv:clamp01(v,g.min,g.max),level:z.n,color:z.c,
     say:v>=20?'A dense cloud of particles is arriving, so the solar wind pushes with extra weight.':v>=10?'A little busier than usual, with more particles per cubic centimeter.':'Only a light sprinkle of particles. A gentle touch on Earth.'})}
  else setGauge('den',{live:0});
  if(R.bz){const g=gd('bz'),v=R.bz.v,z=zoneOf(g,v);
    setGauge('bz',{live:1,text:(v>0?'+':'')+num(v,1),unit:'nT',tv:clamp01(v,g.min,g.max),level:z.n,color:z.c,
     say:v<=-10?'Strongly southward. Earth’s magnetic door is wide open, and the energy pours in. Aurora chances climb.':v<=-5?'Southward Bz lets solar wind energy slip in, which is the classic ingredient for aurora.':v<0?'Slightly southward. A small crack in Earth’s shield, with no big effect yet.':'Northward. Earth’s magnetic shield stays snug and the sky stays calm.'})}
  else setGauge('bz',{live:0});
  if(R.kp){const g=gd('kp'),v=R.kp.v,z=zoneOf(g,v);
    setGauge('kp',{live:1,text:num(v,2),unit:'/ 9',tv:clamp01(v,g.min,g.max),level:kpWord(v),color:z.c,
     say:v>=7?'A strong geomagnetic storm. Aurora can reach far toward the equator.':v>=5?'A geomagnetic storm is underway. Aurora is possible at mid-latitudes.':v>=4?'Earth’s field is a little unsettled. Aurora stays mostly near the poles.':'Earth’s magnetic field is calm. Quiet skies at every latitude.'})}
  else setGauge('kp',{live:0});
  if(R.xr){const g=gd('xr'),v=R.xr.v,z=zoneOf(g,Math.log10(v)),cls=xclass(v);const L=cls[0];
    setGauge('xr',{live:1,text:cls,unit:'now',tv:clamp01(Math.log10(v),g.min,g.max),level:z.n,color:z.c,
     say:L==='X'?'A major flare. Radio blackouts on Earth’s sunlit side are likely (NOAA R3 or higher).':L==='M'?'A moderate flare. Brief radio blackouts are possible on the sunlit side of Earth.':L==='C'?'Small flares are popping, and they have no effect on daily life on Earth.':'A calm Sun with only faint X-ray output. No flare effects expected.'})}
  else setGauge('xr',{live:0});
}

/* ---------- status strip ---------- */
function renderSummary(R){
  const st=$('mcStatus'),sm=$('mcSummary'),strip=$('mcStrip');if(!st)return;
  const parts=[];let level='quiet',word='ALL QUIET';
  const sc=R.scales;const smax=sc?Math.max(sc.G,sc.S,sc.R):0;
  const active=(R.kp&&R.kp.v>=4)||(R.xr&&R.xr.v>=1e-5)||(R.bz&&R.bz.v<=-10);
  if(smax>=1){level='storm';word='STORM LEVEL '+(sc.G>=sc.S&&sc.G>=sc.R?'G'+sc.G:sc.S>=sc.R?'S'+sc.S:'R'+sc.R)}
  else if(active){level='active';word='ACTIVE · WORTH WATCHING'}
  if(!R.wind&&!R.kp&&!R.xr&&!R.scales){level='none';word='UNAVAILABLE'}
  strip.dataset.level=level;st.textContent=word;
  if(level==='none'){sm.textContent='The live feeds did not respond just now. Hive Astra shows a dash instead of a guess, and will try again on the next refresh.';return}
  if(R.wind)parts.push('solar wind is '+(R.wind.v>=500?'fast':R.wind.v>=350?'typical':'slow')+' at '+num(R.wind.v)+' km/s');
  if(R.kp)parts.push('Earth’s magnetic field is '+kpWord(R.kp.v).toLowerCase().replace(/ \(g\d\)/,'')+' (Kp '+num(R.kp.v,2)+')');
  if(R.xr)parts.push('the Sun’s X-rays sit at '+xclass(R.xr.v));
  const lead=parts.length?parts.join(', ').replace(/^./,c=>c.toUpperCase())+'. ':'';
  const tail=level==='quiet'?'Calm conditions, and a lovely time to look up.':level==='active'?'Conditions are livelier than usual. Check the aurora band below.':'A storm is in progress. Aurora chances and radio effects are elevated.';
  sm.textContent=lead+tail;
}
function renderStrip(){
  const feeds=$('mcFeeds'),dot=$('mcDot');if(!feeds)return;
  if(!SIG){feeds.textContent='—';return}
  const st=SIG.status,ok=Object.values(st).filter(s=>s.ok).length,n=Object.keys(st).length;
  feeds.textContent=ok+' / '+n+' live';dot.className='mc-dot '+(ok===n?'ok':ok?'part':'bad');
}
function tick(){
  const now=new Date();const c=$('mcClock');
  if(c)c.textContent=now.toISOString().slice(11,19)+' UTC · '+now.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  if(!SIG)return;
  const ago=Math.max(0,Math.round((Date.now()-SIG.fetchedAt)/1000));
  const a=$('mcAgo');if(a)a.textContent=ago<90?ago+'s ago':Math.round(ago/60)+' min ago';
  const newest=(SIG.stamps||[]).filter(x=>x&&+x<=Date.now()+60e3).sort((x,y)=>y-x)[0];
  const f=$('mcFresh');if(f)f.textContent=newest?(()=>{const m=Math.max(0,Math.round((Date.now()-newest)/60000));return (m<1?'under a minute':m+' min')+' old'})():'—';
  const nx=$('mcNext');if(nx){const left=Math.round((SIG.startedAt+300000-Date.now())/1000);nx.textContent=left>0?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'refreshing…'}
}
setInterval(()=>{if(visible())tick()},1000);

/* ---------- hero: Kp + wind drive the aurora ring and magnetosphere ---------- */
function renderHero(R){
  const hero=$('sunEarthHero');if(!hero)return;
  const kp=R.kp?R.kp.v:null;
  hero.dataset.kp=kp==null?'none':kp>=7?'high':kp>=5?'storm':kp>=4?'active':'quiet';
  const magRows=Array.isArray(SIG?.F?.mag)?SIG.F.mag.filter(r=>r.active!==false&&Number.isFinite(r.bz_gsm)).map(r=>({t:+T(r.time_tag),v:r.bz_gsm,by:Number.isFinite(r.by_gsm)?r.by_gsm:null})).filter(p=>p.t).sort((a,b)=>a.t-b.t):null;
  const bzHist=magRows?magRows.slice(-180):null;
  const byHist=magRows?magRows.filter(p=>p.by!=null).map(p=>({t:p.t,v:p.by})).slice(-180):null;
  const windHist=Array.isArray(SIG?.F?.wind)?SIG.F.wind.filter(r=>r.active!==false&&Number.isFinite(r.proton_speed)).map(r=>({t:+T(r.time_tag),v:r.proton_speed,n:r.proton_density})).filter(p=>p.t).sort((a,b)=>a.t-b.t).slice(-180):null;
  if(window.HiveHero)window.HiveHero.update({speed:R.wind?R.wind.v:null,dens:R.den?R.den.v:null,temp:R.wind?R.wind.temp:null,kp,xr:R.xr?R.xr.v:null,bz:R.bz?R.bz.v:null,by:R.bz&&R.bz.by!=null?R.bz.by:null,bt:R.bz&&Number.isFinite(R.bz.bt)?R.bz.bt:null,bzHist,byHist,windHist,magAt:R.bz&&R.bz.t?+R.bz.t:null,windAt:R.wind&&R.wind.t?+R.wind.t:null});
}

/* ---------- aurora-chance band ---------- */
function renderBand(R){
  const svg=$('auroraBand');if(!svg)return;const F=SIG?.F||{};const d=F.aur;
  const say=$('bandSay'),big=$('bandHere'),stamp=$('bandStamp');
  if(!d||!Array.isArray(d.coordinates)){svg.innerHTML='';$('bandEmpty').classList.remove('gone');$('bandEmpty').textContent='Aurora model unavailable.';big.textContent='—';say.textContent='NOAA’s aurora model feed is unavailable right now, so no forecast is shown.';stamp.textContent='OVATION feed unavailable';return}
  $('bandEmpty').classList.add('gone');
  const P=place(),south=P.lat<0,lon=Math.round((P.lon+360)%360)%360,lat0=Math.round(P.lat);
  const col=new Map();for(const[x,y,v]of d.coordinates){if(x===lon&&(south?y<=0:y>=0))col.set(y,v)}
  const lats=[];for(let l=30;l<=90;l++)lats.push(south?-l:l);
  const W=640,H=100,ml=14,mr=14,bw=(W-ml-mr)/lats.length;
  let g='<defs><linearGradient id="bandFade" x1="0" x2="1"><stop offset="0" stop-color="#0b0b0c" stop-opacity=".0"/><stop offset="1" stop-color="#0b0b0c" stop-opacity="0"/></linearGradient></defs>';
  const colr=v=>{const k=Math.min(1,v/60);const r=Math.round(24+(127-24)*k),gg=Math.round(36+(255-36)*k),b=Math.round(40+(170-40)*k);return 'rgb('+r+','+gg+','+b+')'};
  const y0=14,hh=44;
  lats.forEach((l,i)=>{const v=col.get(l)??0;const x=ml+i*bw;const op=.18+.82*Math.min(1,v/35);g+='<rect x="'+x.toFixed(2)+'" y="'+y0+'" width="'+(bw+.4).toFixed(2)+'" height="'+hh+'" fill="'+colr(v)+'" opacity="'+op.toFixed(2)+'" class="band-cell" style="animation-delay:'+(i*14)+'ms"/>'});
  g+='<rect x="'+ml+'" y="'+y0+'" width="'+(W-ml-mr)+'" height="'+hh+'" fill="none" stroke="rgba(255,255,255,.12)" rx="6"/>';
  [30,45,60,75,90].forEach(l=>{const i=l-30;const x=ml+i*bw+(l===90?-bw:0);g+='<line x1="'+x+'" x2="'+x+'" y1="'+(y0+hh)+'" y2="'+(y0+hh+5)+'" stroke="#6f6a61"/><text x="'+x+'" y="'+(y0+hh+18)+'" class="ax" text-anchor="middle">'+l+'°'+(south?'S':'N')+'</text>'});
  g+='<text x="'+ml+'" y="'+(H-2)+'" class="ax">equator side</text><text x="'+(W-mr)+'" y="'+(H-2)+'" class="ax" text-anchor="end">pole</text>';
  const al=Math.abs(lat0);let here=col.get(lat0);if(here==null&&Math.abs(lat0)<30)here=null;
  if(al>=30&&al<=90){const x=ml+(al-30+.5)*bw;g+='<path d="M'+x+','+(y0-2)+' l-6,-11 h12z" fill="#F2A900"/><text x="'+x+'" y="'+(y0-16)+'" text-anchor="'+(x>W-60?'end':x<60?'start':'middle')+'" font-size="11" font-weight="700" fill="#ffd36b">YOU · '+al+'°'+(south?'S':'N')+'</text>'}
  svg.innerHTML=g;
  const hereV=col.get(lat0);
  let reach=null;for(const l of lats){if((col.get(l)??0)>=10){reach=Math.abs(l);break}}
  let peak={v:-1,l:null};for(const[l,v]of col)if(v>peak.v)peak={v,l};
  countText(big,hereV==null?'—':hereV+'%');if(hereV==null)big.textContent='—';
  const where=window.HiveAstraObserver?window.HiveAstraObserver.short(P):'your sky';
  $('bandWhere').textContent=where;
  let s;
  if(hereV==null)s='Your location is outside the band shown here.';
  else if(hereV>=40)s='Great chance. If the sky is clear and dark, step outside and look '+(south?'south':'north')+'.';
  else if(hereV>=10)s='A good chance of seeing the lights on a clear, dark night. Look '+(south?'south':'north')+' toward the horizon.';
  else if(hereV>=1)s='A faint chance for now. Aurora is more likely closer to the pole, and conditions can change within the hour.';
  else s='Quiet tonight at your latitude. The glow is staying near the pole, and the model updates often.';
  if(reach!=null)s+=' Along your longitude, the model gives at least 10% chance as far from the pole as '+reach+'°'+(south?'S':'N')+'.';
  say.textContent=s;
  const ft=T(d['Forecast Time']),ot=T(d['Observation Time']);
  stamp.textContent='Model run '+(ot?ot.toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}):'—')+(ft?' · forecast for '+ft.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZoneName:'short'}):'');
}

/* ---------- ISS mini-map ---------- */
let issTrail=[],issTrack={past:[],future:[]},issLast=null,trackAt=0,trackBusy=false;
const wrapLon=l=>((l+540)%360)-180;
const mx=l=>wrapLon(l)+180,my=l=>90-l;
function pathFrom(pts){let d='',prevLon=null;for(const p of pts){const x=mx(p.lon),y=my(p.lat);if(prevLon!=null&&Math.abs(wrapLon(p.lon)-prevLon)>180)d+='M'+x.toFixed(2)+','+y.toFixed(2);else d+=(d?'L':'M')+x.toFixed(2)+','+y.toFixed(2);prevLon=wrapLon(p.lon)}return d}
function nightPoly(slat,slon){
  if(!Number.isFinite(slat)||!Number.isFinite(slon))return'';
  const dl=Math.abs(slat)<.05?.05:slat,pts=[];
  for(let lon=-180;lon<=180;lon+=3){const H=(lon-slon)*Math.PI/180;const lt=Math.atan(-Math.cos(H)/Math.tan(dl*Math.PI/180))*180/Math.PI;pts.push([lon+180,90-lt])}
  const edge=dl>0?180:0;
  return 'M'+pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join('L')+'L360,'+edge+'L0,'+edge+'Z';
}
const dist=(a,b,c,d)=>{const R=6371,r=Math.PI/180,dl=(d-b)*r;const x=Math.sin(a*r)*Math.sin(c*r)+Math.cos(a*r)*Math.cos(c*r)*Math.cos(dl);return R*Math.acos(Math.max(-1,Math.min(1,x)))};
function renderISS(){
  const svg=$('issMap');if(!svg)return;const I=window.HiveISS;const P=place();
  if(!I){svg.innerHTML='';$('issEmpty').classList.remove('gone');$('issEmpty').textContent='ISS position feed unavailable right now.';['issLat','issLon','issAltR','issSpd','issDist'].forEach(i=>$(i).textContent='—');$('issSay').textContent='The ISS position feed did not respond, so no position is shown.';$('issStamp').textContent='Feed unavailable';return}
  $('issEmpty').classList.add('gone');
  let g='<image href="assets/textures/earth.webp" x="0" y="0" width="360" height="180" class="iss-earth" preserveAspectRatio="none"/>';
  g+='<path d="'+nightPoly(I.solar_lat,I.solar_lon)+'" class="iss-night"/>';
  for(let l=-60;l<=60;l+=30)g+='<line x1="0" x2="360" y1="'+(90-l)+'" y2="'+(90-l)+'" class="iss-grid"/>';
  for(let l=-120;l<=120;l+=60)g+='<line y1="0" y2="180" x1="'+(l+180)+'" x2="'+(l+180)+'" class="iss-grid"/>';
  if(issTrack.past.length>1)g+='<path d="'+pathFrom(issTrack.past.concat([{lat:I.lat,lon:I.lon}]))+'" class="iss-past"/>';
  if(issTrack.future.length>1)g+='<path d="'+pathFrom([{lat:I.lat,lon:I.lon}].concat(issTrack.future))+'" class="iss-future"/>';
  if(Number.isFinite(P.lat)&&Number.isFinite(P.lon))g+='<g transform="translate('+mx(P.lon)+','+my(P.lat)+')"><circle r="2.4" class="iss-you"/><circle r="5" class="iss-you-ring"/></g>';
  const x=mx(I.lon),y=my(I.lat);
  g+='<g transform="translate('+x.toFixed(2)+','+y.toFixed(2)+')" class="iss-mark"><circle r="9" class="iss-halo"/><circle r="3.4" class="iss-dot"/><text y="-8" text-anchor="middle" class="iss-lbl">ISS</text></g>';
  svg.innerHTML=g;
  const la=I.lat,lo=I.lon;
  $('issLat').textContent=Math.abs(la).toFixed(1)+'°'+(la>=0?'N':'S');$('issLon').textContent=Math.abs(lo).toFixed(1)+'°'+(lo>=0?'E':'W');
  countText($('issAltR'),num(I.alt)+' km');countText($('issSpd'),num(I.vel)+' km/h');
  const sunSide=(I)=>Number.isFinite(I.solar_lat)?dist(I.lat,I.lon,I.solar_lat,I.solar_lon)<9800:true;
  const dk=Number.isFinite(P.lat)?dist(la,lo,P.lat,P.lon):null;$('issDist').textContent=dk==null?'—':num(Math.round(dk/10)*10)+' km';
  $('issSay').textContent='The ISS is over Earth’s '+(sunSide(I)?'day':'night')+' side right now, circling the planet about every 90 minutes.'+(dk!=null?(dk<1200?' It’s close to you. Look up if it’s dark and clear!':' It is about '+num(Math.round(dk/10)*10)+' km from you.'):'');
  $('issStamp').textContent='Position '+new Date(I.t*1000).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'})+' · path calculated from orbital elements · night shading from the Sun’s position, wheretheiss.at';
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function fetchTrack(){
  if(trackBusy)return;trackBusy=true;
  try{
    const now=Math.floor(Date.now()/1000);const mk=a=>a.join(',');
    const past=[],fut=[];for(let i=9;i>=0;i--)past.push(now-i*300);for(let i=1;i<=10;i++)fut.push(now+i*540);
    const url=ts=>'https://api.wheretheiss.at/v1/satellites/25544/positions?units=kilometers&timestamps='+mk(ts);
    const a=await fetch(url(past),{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()});
    await sleep(1200);
    const b=await fetch(url(fut),{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()});
    issTrack={past:a.map(p=>({lat:p.latitude,lon:p.longitude})),future:b.map(p=>({lat:p.latitude,lon:p.longitude}))};trackAt=Date.now();
    renderISS();
  }catch(e){/* track is optional; the live position still shows */}
  trackBusy=false;
}

/* ---------- wiring ---------- */
function onSignals(){
  SIG=window.HiveSignals;if(!SIG)return;
  const R=readings();
  try{renderGauges(R)}catch(e){console.error('gauges',e)}
  try{renderSummary(R)}catch(e){console.error('summary',e)}
  try{renderHero(R)}catch(e){console.error('hero',e)}
  try{renderBand(R)}catch(e){console.error('band',e)}
  renderStrip();tick();
  // count-up for the existing big numbers
  ['heroWind','heroKp'].forEach(i=>{const e=$(i);if(e&&e.textContent&&e.textContent!=='—')countText(e,e.textContent)});
  document.querySelectorAll('#statWind .stat-val b,#statKp .stat-val b,#statProton .stat-val b').forEach(e=>{if(e.textContent&&e.textContent!=='—')countText(e,e.textContent)});
}
function onISS(){
  const I=window.HiveISS;
  if(I){issTrail.push({lat:I.lat,lon:I.lon});if(issTrail.length>40)issTrail.shift();
    if(!trackBusy&&Date.now()-trackAt>10*60e3)fetchTrack()}
  renderISS();
}
buildGauges();
window.addEventListener('astra:signals',onSignals);
window.addEventListener('astra:iss',onISS);
window.addEventListener('astra:observer',()=>{try{renderBand(readings());renderISS()}catch(e){}});
if(window.HiveSignals)onSignals();
if(window.HiveISS!==undefined)onISS();
})();
