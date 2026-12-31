/* Hive Astra · Live Signals hero: Earth's magnetosphere, driven by live NOAA numbers (canvas).
   Physics comes from magnetosphere-model.js (Shue 1998 magnetopause, bow-shock estimate, tilted dipole + image dipole + tail sheet).
   Drawing is an ILLUSTRATION: distances from Earth are log-scaled and Earth is enlarged, so it is not to scale.
   Step-through text adapted from the Hive Astra "Sun to aurora" lesson (lessons.js swJourney). */
(()=>{
'use strict';
const stage=document.getElementById('heroStage'),cv=document.getElementById('heroCanvas'),hero=document.getElementById('sunEarthHero'),panel=document.getElementById('signalsPanel');
const M=window.MagModel;
if(!stage||!cv||!hero||!M)return;
const ctx=cv.getContext('2d');
const RM=matchMedia('(prefers-reduced-motion: reduce)');
const sunEl=stage.querySelector('.hero-sun'),earthEl=stage.querySelector('.hero-earth');
const S={speed:null,dens:null,kp:null,xr:null,bz:null,by:null,bt:null,temp:null,bzHist:null,byHist:null,windHist:null,magAt:null,windAt:null};
const EXAMPLE={bz:-7.5,by:-2.4,speed:560,dens:7.2}; // labeled southward example only
const EXAMPLE_N={bz:6.8,by:3.6,speed:520,dens:5.4}; // labeled northward example only
let southHold=false,northHold=false,exampleOn=false,exampleKind='south',reconT0=0,gustLift=false;
const L1_KM=1.5e6; // L1 monitors sit about 1.5 million km sunward of Earth
const RE_KM=6371;
const travelMin=v=>Number.isFinite(v)&&v>0?L1_KM/v/60:null;
// L1 to the bow shock: 1.5 million km minus the model bow-shock standoff.
function shockTravelMin(speed,rbs){
  if(!Number.isFinite(speed)||speed<=0)return null;
  const stand=(Number.isFinite(rbs)?rbs:15)*RE_KM;
  return Math.max(0,L1_KM-stand)/speed/60;
}
function histNear(hist,when,slack=4*60e3){
  if(!hist||!hist.length||!Number.isFinite(when))return null;
  let best=hist[0],bd=Math.abs(hist[0].t-when);
  for(let i=1;i<hist.length;i++){const d=Math.abs(hist[i].t-when);if(d<bd){best=hist[i];bd=d}}
  return bd<=slack?best:null;
}
function arrivalState(){
  // Before this change, reconnection used the newest L1 Bz as soon as the page received it.
  // The drawing now waits for the L1 sample whose travel time has reached the bow shock.
  if(exampleOn)return {example:true,covered:true,delayMin:0,when:null,bz:exampleKind==='north'?EXAMPLE_N.bz:EXAMPLE.bz,by:exampleKind==='north'?EXAMPLE_N.by:EXAMPLE.by,speed:exampleKind==='north'?EXAMPLE_N.speed:EXAMPLE.speed,dens:exampleKind==='north'?EXAMPLE_N.dens:EXAMPLE.dens};
  const speed=S.speed, delay=shockTravelMin(speed, MD&&MD.Rbs);
  if(delay==null||S.magAt==null)return {example:false,covered:false,delayMin:delay,when:null,bz:null,by:null,speed,dens:S.dens};
  const when=S.magAt-delay*60e3;
  const mag=histNear(S.bzHist, when);
  const bys=histNear(S.byHist, when);
  const wind=histNear(S.windHist, S.windAt!=null?S.windAt-delay*60e3:when);
  return {example:false,covered:!!mag,delayMin:delay,when:mag?mag.t:when,bz:mag?mag.v:null,by:bys?bys.v:null,speed:wind?wind.v:speed,dens:wind&&wind.n!=null?wind.n:S.dens};
}
const rnd=Math.random,TAU=Math.PI*2,D2R=Math.PI/180,cl=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t,ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
const A=(r,g,b,a)=>'rgba('+r+','+g+','+b+','+Math.max(0,a).toFixed(3)+')';
let W=0,H=0,dpr=1,mob=false,sun={x:0,y:0,r:1},E0={x:0,y:0},Rp=40,C=1.5,Ex=0,Ey=0,l1x=0;
let P=[],stars=[],gyro=[],raf=0,last=0,T=0,px=0,py=0,tpx=0,tpy=0,corona=.55,pulse=0,step=0,stepAt=0,userStep=false,nextInject=0;
let MD=null; // model + cached geometry
const ray=document.createElement('canvas');ray.width=256;ray.height=48;
(function(){const g=ray.getContext('2d'),gr=g.createLinearGradient(0,0,256,0);gr.addColorStop(0,'rgba(255,205,100,.9)');gr.addColorStop(.35,'rgba(242,169,0,.35)');gr.addColorStop(1,'rgba(200,118,0,0)');g.fillStyle=gr;g.beginPath();g.moveTo(0,2);g.lineTo(256,22);g.lineTo(256,26);g.lineTo(0,46);g.closePath();g.fill()})();
const onScreen=()=>{const r=hero.getBoundingClientRect();return r.width>0&&r.bottom>0&&r.top<innerHeight};
const visible=()=>panel&&!panel.classList.contains('hidden')&&!document.hidden&&onScreen();

/* ---- log-radial mapping (Earth enlarged, distances compressed) ---- */
const rmap=r=>r<=1?Rp*r:Rp*Math.pow(r,C);
const toS=(X,Z)=>{const r=Math.hypot(X,Z)||1e-6,k=rmap(r)/r;return [E0.x-X*k,E0.y-Z*k]};
function pathOf(pts){const p=new Path2D();pts.forEach((q,i)=>{const s=toS(q[0],q[1]);i?p.lineTo(s[0],s[1]):p.moveTo(s[0],s[1])});return p}

/* ---- live model ---- */
function liveBzReady(){return exampleOn||S.bz!=null}
function bzMean(){
  if(exampleOn)return exampleKind==='north'?EXAMPLE_N.bz:EXAMPLE.bz;
  const A=arrivalState();
  if(!A.covered||A.bz==null)return null;
  const H=S.bzHist;if(H&&H.length&&A.when!=null){
    const win=H.filter(p=>Math.abs(p.t-A.when)<=8*60e3);
    if(win.length)return win.reduce((s,p)=>s+p.v,0)/win.length;
  }
  return A.bz;
}
function southward(){
  if(!liveBzReady()){southHold=false;return false}
  const m=bzMean();if(m==null){southHold=false;return false}
  // Display choice only: recent arriving Bz must stay southward before the drawing opens, and must leave that band before it closes, so near-zero values do not flicker.
  if(m<=-1.2){southHold=true;northHold=false}
  else if(m>=-0.3)southHold=false;
  return southHold;
}
function northward(){
  if(!liveBzReady()||southward()){northHold=false;return false}
  const m=bzMean();if(m==null){northHold=false;return false}
  // Northward hold uses the same quiet band: open at or above +1.2 nT, close at or below +0.3 nT.
  if(m>=1.2){northHold=true;southHold=false}
  else if(m<=0.3)northHold=false;
  return northHold;
}
function driveBz(){const A=arrivalState();return A.bz}
function driveBy(){const A=arrivalState();return A.by}
function driveSpeed(){const A=arrivalState();return A.speed??S.speed??400}
function byTilt(){const by=driveBy();return by==null?0:cl(by/10,-1,1)}
// Southward motional electric field used here: E = v_sw * max(0, -Bz), in km/s·nT.
// Kan and Lee, 1979, Geophys. Res. Lett. 6, 577, doi:10.1029/GL006i007p00577, relate the reconnection electric field to magnetospheric energy coupling.
// This page uses the southward product above. It does not apply a published storm threshold.
function couplingER(){const bz=driveBz();if(bz==null)return 0;return Math.max(0,driveSpeed())*Math.max(0,-bz)}
// Northward pace uses speed times northward Bz. Dungey 1963 placed northward reconnection poleward of the cusps.
function couplingNorth(){const bz=driveBz();if(bz==null)return 0;return Math.max(0,driveSpeed())*Math.max(0,bz)}
function buildModel(){
  const live=S.speed!=null&&S.dens!=null;
  const bz=S.bz!=null?S.bz:0;
  const south=liveBzReady()&&southward();
  const sh=live?M.shue(S.dens,S.speed,bz):{r0:10.5,alpha:.58,Dp:null};
  const bs=live?M.bowShock(sh.r0,S.dens,S.speed,S.bt||0,S.temp||0):{Rbs:sh.r0*1.3,approx:true};
  const tl=M.tilt(new Date());
  const kp=S.kp??1;
  const Pm={psi:tl.psi,r0:sh.r0,alpha:sh.alpha,BT:18+(bz<0?Math.min(14,-bz*1.5):0)+kp*1.5,D:cl(3-kp*.18,1.4,3)};
  const md={live,bzLive:S.bz!=null,south,north:S.bz!=null&&!south,r0:sh.r0,alpha:sh.alpha,Dp:sh.Dp,Rbs:bs.Rbs,bsApprox:bs.approx,Mach:bs.M,psi:tl.psi,dec:tl.dec,P:Pm,at:new Date()};
  // magnetopause + bow shock curves (model coords)
  const mpN=[],bsN=[];for(let i=0;i<=90;i++){const th=i/90*2.75;const r1=M.rShue(md.r0,md.alpha,th),r2=md.Rbs*Math.pow(2/(1+Math.cos(th)),.75);mpN.push([r1*Math.cos(th),r1*Math.sin(th)]);bsN.push([r2*Math.cos(th),r2*Math.sin(th)])}
  md.mpN=mpN;md.bsN=bsN;
  // field lines
  const lines=[];
  const lats=mob?{d:[60,66,71,75,78],n:[60,65,69,72,75,78]}:{d:[58,62,66,69.5,72.5,75,77.5,80],n:[58,62,65.5,68.5,71,73,75,77,79.5]};
  for(const hemi of[1,-1])for(const side of[1,-1])for(const lam of(side>0?lats.d:lats.n)){
    const f=M.foot(lam,side,hemi,md.psi),tr=M.trace(f[0],f[1],hemi>0?-1:1,Pm);
    if(tr.closed&&hemi<0)continue; // closed lines already drawn from the north
    lines.push({pts:tr.pts,closed:tr.closed,lam,side,hemi})}
  md.lines=lines;
  return md;
}
function screenGeometry(){
  if(!MD)return;
  MD.mpPathT=pathOf(MD.mpN);MD.mpPathB=pathOf(MD.mpN.map(p=>[p[0],-p[1]]));
  MD.bsPathT=pathOf(MD.bsN);MD.bsPathB=pathOf(MD.bsN.map(p=>[p[0],-p[1]]));
  MD.linePaths=MD.lines.map(l=>({p:pathOf(l.pts),closed:l.closed,lam:l.lam,side:l.side,scr:l.pts.map(q=>toS(q[0],q[1]))}));
  // obstacle half-height tables in screen x (relative to E0.y): magnetopause and bow shock
  const tab=(pts)=>{const t=new Float32Array(W+2);const sp=pts.map(q=>toS(q[0],q[1]));let nose=sp[0][0];for(let x=0;x<=W+1;x++){if(x<nose){t[x]=0;continue}let h=0;for(let i=1;i<sp.length;i++){const a=sp[i-1],b=sp[i];if((a[0]-x)*(b[0]-x)<=0&&a[0]!==b[0]){const k=(x-a[0])/(b[0]-a[0]);h=Math.max(h,E0.y-lerp(a[1],b[1],k))}}if(!h&&x>nose)h=t[x-1];t[x]=h}return t};
  MD.hMP=tab(MD.mpN);MD.hBS=tab(MD.bsN);
  // Van Allen belts (pure tilted dipole, |lat| < 35°)
  const belt=(L1,L2)=>{const lm=35*D2R,out=[];for(const side of[1,-1]){const a=M.dipoleLine(L2,side,MD.psi,lm,1,36),b=M.dipoleLine(L1,side,MD.psi,lm,1,36).reverse();out.push(pathOf(a.concat(b)))}return out};
  MD.inner=belt(1.25,2.2);MD.outer=belt(3.2,6.0);
  MD.innerLine=[M.dipoleLine(1.7,1,MD.psi,34*D2R,1,60),M.dipoleLine(1.7,-1,MD.psi,34*D2R,1,60)].map(a=>a.map(q=>toS(q[0],q[1])));
  MD.outerLine=[M.dipoleLine(4.4,1,MD.psi,40*D2R,1,60),M.dipoleLine(4.4,-1,MD.psi,40*D2R,1,60)].map(a=>a.map(q=>toS(q[0],q[1])));
  // auroral field line: night-side closed line nearest the oval latitude
  const latA=67-1.8*(S.kp??1);let best=null;for(const l of MD.linePaths)if(l.closed&&l.side<0&&(!best||Math.abs(l.lam-latA)<Math.abs(best.lam-latA)))best=l;
  MD.auroraLine=best?best.scr:null;
  const sx=toS(MD.r0,0);MD.noseS=sx;MD.bsNoseS=toS(MD.Rbs,0);
  writeReadout();
}
function writeReadout(){
  const v=document.getElementById('heroMp'),s=document.getElementById('heroMpSub');if(!v||!MD)return;
  if(!MD.live){v.textContent='—';s.textContent='Needs live solar-wind density and speed';return}
  v.textContent='≈ '+MD.r0.toFixed(1)+' Rₑ';
  const t=MD.at.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  s.textContent='Model estimate (Shue et al. 1998) · bow shock ≈ '+MD.Rbs.toFixed(1)+' Rₑ · '+t;
  hero.dataset.mpRe=MD.r0.toFixed(2);
}

/* ---- layout ---- */
function layout(){
  const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return false;
  W=w;H=h;dpr=Math.min(window.devicePixelRatio||1,1.5);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);cv.style.width=W+'px';cv.style.height=H+'px';
  mob=W<640;
  Rp=Math.round(H*(mob?.078:.082));C=.62;
  E0={x:Math.round(W*(mob?.6:.57)),y:Math.round(H*.5)};
  const Rs=H*(mob?.34:.36);sun={x:-Rs*(mob?.35:.25),y:H/2,r:Rs};
  const D=sun.r/.435;Object.assign(sunEl.style,{width:D+'px',height:D+'px',left:(sun.x-D/2)+'px',top:(sun.y-D/2)+'px'});
  const Ed=Rp*2;Object.assign(earthEl.style,{width:Ed+'px',height:Ed+'px',left:(E0.x-Rp)+'px',top:(E0.y-Rp)+'px'});
  stars=[];const n=Math.round(W*H/2600);for(let i=0;i<n;i++){const x=rnd()*W,y=rnd()*H;if(Math.hypot(x-sun.x,y-sun.y)<sun.r*1.02||Math.hypot(x-E0.x,y-E0.y)<Rp*1.05)continue;stars.push({x,y,r:rnd()*1.1+.25,p:rnd()*TAU,s:.4+rnd()*1.2,z:rnd()})}
  MD=buildModel();screenGeometry();
  const bsx=MD.bsNoseS[0];l1x=Math.round(sun.x+sun.r+(bsx-(sun.x+sun.r))*.45);hero.style.setProperty('--l1x',l1x+'px');
  const N=mob?170:380;P=Array.from({length:N},()=>spawn({},true));gyro=[];
  return true;
}
function spawn(p,init){
  const thMax=Math.asin(cl((H*.5+H*.05)/sun.r,0,.95)),u=rnd()*2-1,th=u*thMax*.97,r0=sun.r*(.92+.06*rnd());
  const x0=sun.x+Math.cos(th)*r0,y0=sun.y+Math.sin(th)*r0;let ty=E0.y+(u*.85+(rnd()-.5)*.3)*H*.6;
  if(Math.abs(ty-E0.y)<6)ty=E0.y+(ty>=E0.y?6:-6);
  const xe=W+30,dx=xe-x0;
  Object.assign(p,{x0,y0,x1:x0+Math.cos(th)*dx*.25,y1:y0+Math.sin(th)*dx*.25,x2:x0+dx*.5,y2:ty,x3:xe,y3:ty,k:.85+rnd()*.3,side:ty>=E0.y?1:-1,w:.5+rnd()*.5,s:init?rnd():0,j:rnd()*TAU});return p;
}
// solar-wind position: bezier, then flows around the magnetopause (vertical push using the live boundary table)
function swPos(p,s,o){const m=1-s,a=m*m*m,b=3*m*m*s,c=3*m*s*s,d=s*s*s;let x=a*p.x0+b*p.x1+c*p.x2+d*p.x3,y=a*p.y0+b*p.y1+c*p.y2+d*p.y3;
  const xi=Math.round(x-(Ex-E0.x));o.sheath=false;
  if(MD&&xi>=0&&xi<=W){const h=MD.hMP[xi],hb=MD.hBS[xi],dy=y-Ey;
    if(h>0){const g=1/(1+(dy/(2.2*h))**2),ay=Math.abs(dy),ny=Ey+p.side*Math.sqrt(ay*ay+h*h*g);o.defl=Math.abs(ny-y);y=ny}else o.defl=0;
    if(hb>0&&Math.abs(y-Ey)<hb*1.02)o.sheath=true}else o.defl=0;
  o.x=x;o.y=y;return o}

/* ---- drawing ---- */
function drawStars(t){for(const s of stars){const a=(RM.matches?.5:.3+.5*(.5+.5*Math.sin(t*.001*s.s+s.p)))*(.35+.65*s.z);ctx.fillStyle=A(255,244,220,a);ctx.beginPath();ctx.arc(s.x+px*(2+s.z*5),s.y+py*(1+s.z*3),s.r,0,TAU);ctx.fill()}}
function drawSun(t){
  const sx=sun.x-px*3,sy=sun.y-py*2,R=sun.r,I=corona;
  const g=ctx.createRadialGradient(sx,sy,R*.9,sx,sy,R*2.2);g.addColorStop(0,A(255,205,100,.55*I));g.addColorStop(.12,A(242,169,0,.32*I));g.addColorStop(.4,A(200,118,0,.1*I));g.addColorStop(1,A(200,118,0,0));
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(sx,sy,R*2.2,0,TAU);ctx.fill();
  const n=mob?18:30;for(let i=0;i<n;i++){const a=-1.6+3.2*(i/(n-1)),ph=i*1.7,len=R*(.4+.45*(.5+.5*Math.sin(t*.0006+ph)))*(.7+.5*I),al=(.15+.15*(.5+.5*Math.sin(t*.0009+ph*1.3)))*(.5+.6*I);
    ctx.save();ctx.translate(sx,sy);ctx.rotate(a);ctx.globalAlpha=cl(al,0,.6);ctx.drawImage(ray,R*.93,-R*.05*(1+(i%3)*.5),len,R*.1*(1+(i%3)*.5));ctx.restore()}
  ctx.globalAlpha=1;
}
const hl=k=>step===k?1:0; // highlight for the step-through
function drawBoundaries(t){
  const dash=RM.matches?0:-(t*.02)%14;
  // magnetosheath glow between bow shock and magnetopause (dayside)
  const nx=MD.noseS[0],gx=ctx.createRadialGradient(nx,E0.y,2,nx,E0.y,(MD.noseS[0]-MD.bsNoseS[0])*3+20);const k=MD.live?cl(.35+(MD.Dp||1)*.25,.35,1.2):.3;
  gx.addColorStop(0,A(255,225,160,.32*k));gx.addColorStop(.5,A(255,190,100,.1*k));gx.addColorStop(1,A(255,190,100,0));ctx.fillStyle=gx;ctx.beginPath();ctx.arc(nx,E0.y,(MD.noseS[0]-MD.bsNoseS[0])*3+20,0,TAU);ctx.fill();
  // bow shock
  ctx.lineWidth=8;ctx.strokeStyle=A(255,211,107,.06+.1*hl(1));ctx.stroke(MD.bsPathT);ctx.stroke(MD.bsPathB);
  ctx.setLineDash([6,6]);ctx.lineDashOffset=dash;ctx.lineWidth=1.5+hl(1);ctx.strokeStyle=A(255,222,150,.62+.3*hl(1));ctx.stroke(MD.bsPathT);ctx.stroke(MD.bsPathB);ctx.setLineDash([]);
  // magnetopause
  ctx.lineWidth=9;ctx.strokeStyle=A(120,175,255,.09+.12*hl(2));ctx.stroke(MD.mpPathT);ctx.stroke(MD.mpPathB);
  ctx.lineWidth=1.8+hl(2);ctx.strokeStyle=A(165,210,255,.8+.2*hl(2));ctx.stroke(MD.mpPathT);ctx.stroke(MD.mpPathB);
}
function drawField(t){
  // tail lobes faint fill
  const tg=ctx.createLinearGradient(E0.x+Rp,0,W,0);tg.addColorStop(0,A(130,180,255,0));tg.addColorStop(.3,A(130,180,255,.07+.06*hl(4)));tg.addColorStop(1,A(130,180,255,0));
  ctx.save();ctx.fillStyle=tg;const p=new Path2D();MD.mpN.forEach((q,i)=>{const s=toS(q[0],q[1]);i?p.lineTo(s[0],s[1]):p.moveTo(s[0],s[1])});[...MD.mpN].reverse().forEach(q=>{const s=toS(q[0],-q[1]);p.lineTo(s[0],s[1])});p.closePath();ctx.fill(p);ctx.restore();
  for(const l of MD.linePaths){
    let a=l.closed?(l.side>0?(mob?.2:.32):(mob?.2:.3)):(mob?.14:.2);const boost=(l.closed?0:hl(4)*.25)+(l.side<0?hl(4)*.15:0);
    if(southward()&&l.closed&&l.side>0)a*=.04;
    if(southward())a*=.72;
    ctx.lineWidth=l.closed?1.25:1;ctx.strokeStyle=A(165,210,255,a+boost);ctx.stroke(l.p)}
}
function drawBelts(t){
  const b=.75+.25*hl(5)+(RM.matches?0:.08*Math.sin(t*.0012));
  ctx.fillStyle=A(200,118,0,.22*b);MD.inner.forEach(p=>ctx.fill(p));
  ctx.fillStyle=A(242,169,0,.13*b);MD.outer.forEach(p=>ctx.fill(p));
}
function drawAxes(){
  const L=Rp*1.55;
  const ax=(ang,dash,col,lab)=>{const dx=Math.sin(ang),dz=Math.cos(ang);ctx.setLineDash(dash);ctx.strokeStyle=col;ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(Ex+dx*L,Ey-dz*L);ctx.lineTo(Ex-dx*L,Ey+dz*L);ctx.stroke();ctx.setLineDash([]);
    if(!mob&&lab){ctx.font='600 9px Inter, sans-serif';ctx.letterSpacing='1.2px';ctx.fillStyle=col;ctx.textAlign='center';ctx.fillText(lab,Ex+dx*(L+10)*-1+0,Ey-dz*(L+10)-0)}};
  // screen: X toward Sun is LEFT, so a positive tilt leans left
  ax(-MD.dec,[3,4],A(236,232,223,.45),'SPIN AXIS');
  ax(-MD.psi,[],A(255,211,107,.8),null);
  if(!mob){const dx=Math.sin(-MD.psi),dz=Math.cos(-MD.psi);ctx.font='600 9px Inter, sans-serif';ctx.letterSpacing='1.2px';ctx.fillStyle=A(255,211,107,.85);ctx.textAlign='center';ctx.fillText('MAGNETIC AXIS',Ex-dx*(L+12),Ey+dz*(L+14));ctx.letterSpacing='0px'}
}
function shade(){ // night side of Earth (Sun is to the left)
  ctx.save();ctx.beginPath();ctx.arc(Ex,Ey,Rp*1.005,0,TAU);ctx.clip();const g=ctx.createLinearGradient(Ex-Rp*.15,0,Ex+Rp,0);g.addColorStop(0,'rgba(4,6,12,0)');g.addColorStop(.35,'rgba(4,6,12,.55)');g.addColorStop(1,'rgba(4,6,12,.8)');ctx.fillStyle=g;ctx.fillRect(Ex-Rp,Ey-Rp,Rp*2,Rp*2);ctx.restore();
  const rg=ctx.createRadialGradient(Ex,Ey,Rp*.98,Ex,Ey,Rp*1.25);rg.addColorStop(0,A(130,190,255,.4));rg.addColorStop(1,A(130,190,255,0));ctx.fillStyle=rg;ctx.beginPath();ctx.arc(Ex,Ey,Rp*1.25,0,TAU);ctx.fill();
}
function drawAurora(t){
  const kp=S.kp;if(kp==null)return;const I=cl(.12+.88*Math.pow(kp/9,.7),0,1)*(1+.6*pulse+.3*hl(5));
  const lat=(67-1.8*kp)*D2R,c=Math.PI/2-lat;
  for(const hemi of[1,-1]){
    const ang=-MD.psi+(hemi<0?Math.PI:0),dx=Math.sin(ang),dz=Math.cos(ang);
    const cx=Ex+dx*Rp*Math.cos(c),cy=Ey-dz*Rp*Math.cos(c),rx=Rp*Math.sin(c),ry=rx*.28;
    ctx.save();ctx.translate(cx,cy);ctx.rotate(Math.atan2(dx,dz)*-1+0);ctx.rotate(0);
    ctx.rotate(0);
    const gg=ctx.createRadialGradient(0,0,1,0,0,rx*1.5);gg.addColorStop(0,A(120,255,170,.25*I));gg.addColorStop(1,A(120,255,170,0));ctx.fillStyle=gg;ctx.beginPath();ctx.ellipse(0,0,rx*1.5,ry*2.4,0,0,TAU);ctx.fill();
    ctx.lineWidth=2+2.2*I;ctx.strokeStyle=A(150,255,190,.3+.55*I);ctx.shadowColor=A(110,255,170,.9);ctx.shadowBlur=12*I;ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,TAU);ctx.stroke();
    if(kp>=7){ctx.strokeStyle=A(255,110,170,.35);ctx.beginPath();ctx.ellipse(0,-3*hemi,rx*.95,ry*.95,0,0,TAU);ctx.stroke()}
    ctx.restore()}
}
const puff=document.createElement('canvas');puff.width=puff.height=64;
(function(){const g=puff.getContext('2d'),grd=g.createRadialGradient(32,32,1,32,32,30);grd.addColorStop(0,'rgba(255,255,245,.95)');grd.addColorStop(.28,'rgba(255,220,140,.55)');grd.addColorStop(.62,'rgba(242,169,0,.18)');grd.addColorStop(1,'rgba(200,118,0,0)');g.fillStyle=grd;g.fillRect(0,0,64,64)})();
function smoothstep(a,b,x){const t=cl((x-a)/Math.max(b-a,1e-6),0,1);return t*t*(3-2*t)}
function windAtX(x){
  const live=S.speed!=null, fallback={speed:live?S.speed:400,dens:S.dens??4,measured:false};
  if(!live)return fallback;
  if(x<l1x-4)return {speed:S.speed,dens:S.dens??4,measured:false};
  const earth=E0.x-Rp, span=Math.max(earth-l1x,1), f=cl((x-l1x)/span,0,1);
  const delay=(travelMin(S.speed)||40)*60e3, when=(S.windAt||Date.now())-f*delay, hit=histNear(S.windHist, when, 8*60e3);
  if(!hit)return {speed:S.speed,dens:S.dens??4,measured:true};
  if(Math.abs((hit.v-S.speed)/Math.max(S.speed,1))>.015||Math.abs(((hit.n??S.dens??4)-(S.dens??4))/Math.max(S.dens??4,.4))>.04)gustLift=true;
  return {speed:hit.v,dens:hit.n??S.dens??4,measured:true};
}
function windTint(fast){
  return [Math.round(214+30*fast), Math.round(128+86*fast), Math.round(28+92*fast)];
}
function makeMote(rgb){
  const c=document.createElement('canvas');c.width=48;c.height=48;
  const g=c.getContext('2d'), grd=g.createRadialGradient(24,24,1,24,24,22);
  grd.addColorStop(0,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',.95)');
  grd.addColorStop(.35,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',.38)');
  grd.addColorStop(1,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',0)');
  g.fillStyle=grd;g.beginPath();g.arc(24,24,22,0,TAU);g.fill();
  // Slight grain so the haze is not a flat wash.
  for(let i=0;i<18;i++){g.fillStyle='rgba(255,244,220,'+(0.04+rnd()*.08)+')';g.fillRect(8+rnd()*32,8+rnd()*32,1.2,1.2)}
  return c;
}
const MOTES=[makeMote([214,128,28]),makeMote([232,176,64]),makeMote([244,214,140])];
function moteSprite(fast){return fast<.34?MOTES[0]:fast<.7?MOTES[1]:MOTES[2]}
function hazePoint(u, lane, wob, o){
  // Flow leaves the Sun and spreads. It does not funnel into Earth's nose.
  const x0=sun.x+sun.r*.62, x1=W+48, x=lerp(x0,x1,u);
  const fan=lane*2-1;
  const spread=lerp(sun.r*.5, H*(mob?.62:.56), Math.pow(u,.68));
  let y=E0.y+fan*spread+wob;
  o.sheath=0;o.slow=1;
  if(MD){
    const nose=MD.bsNoseS[0]+(Ex-E0.x);
    const bs=MD.hBS?MD.hBS[Math.round(cl(x-(Ex-E0.x),0,W-1))]||0:0;
    const mp=MD.hMP?MD.hMP[Math.round(cl(x-(Ex-E0.x),0,W-1))]||0:0;
    const pile=smoothstep(nose-Rp*1.8, nose+Rp*.4, x)*(1-smoothstep(nose+Rp*1.6, nose+Rp*4.2, x));
    if(bs>0 && Math.abs(y-Ey)<bs*1.15){o.sheath=Math.max(o.sheath, pile||.35); o.slow=1-.28*o.sheath}
    if(mp>0){
      const side=fan>=0?1:-1;
      const room=mp+Rp*(.55+1.05*Math.abs(fan))+H*.03;
      const gap=Math.abs(y-Ey);
      const bend=smoothstep(nose-Rp*.4, E0.x+Rp*2.2, x);
      if(gap<room && bend>0){
        y=Ey+side*lerp(gap, room, bend);
        o.sheath=Math.max(o.sheath, bend*.8);
      }
    }
    const dx=x-Ex, dy=y-Ey;
    if(Math.hypot(dx,dy)<Rp*1.2){
      const side=fan>=0?1:-1;
      y=Ey+side*Math.sqrt(Math.max(0,(Rp*1.2)*(Rp*1.2)-dx*dx));
    }
  }
  o.x=x;o.y=y;return o;
}
function drawWind(dt){
  const live=S.speed!=null, baseSp=live?cl(S.speed,200,1000):400, dens0=S.dens??4;
  const fast0=cl((baseSp-280)/520,0,1), thick0=cl(dens0/12,.28,1.6);
  const n=Math.round((mob?340:500)*(.82+.32*Math.min(thick0,1.4))*(live?1:.75));
  const o={}, clock=RM.matches?0:T/1000;
  const cap=fast0>.75&&thick0>1.2?.55:.78;
  gustLift=false;
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  // Soft cloud under the motes, so the haze stays visible on a phone.
  const clouds=mob?64:88;
  for(let i=0;i<clouds;i++){
    const lane=(i+.5)/clouds;
    const u=RM.matches?((i*.17)%1):((clock*(.03+.06*fast0)+i*.11)%1);
    hazePoint(u, lane, Math.sin(i+clock*.1)*H*.02, o);
    const loc=windAtX(o.x), f=cl((loc.speed-280)/520,0,1);
    const rgb=windTint(f);
    const size=(mob?40:46)*(.86+.18*thick0)*(1+o.sheath*.35);
    ctx.globalAlpha=Math.min(.38, cap*(live?.3:.14)*(1+o.sheath*.65));
    ctx.drawImage(moteSprite(f), o.x-size/2, o.y-size/2, size, size);
  }
  for(let i=0;i<n;i++){
    const lane=((i*0.6180339887)%1);
    const wob=Math.sin(i*1.7+clock*.15)*H*.018;
    const pace=(.035+.09*fast0)*(.75+.4*((i*3)%5)/4);
    let u=RM.matches?((i*0.37)%1):((clock*pace+i*.173)%1);
    hazePoint(u, lane, wob, o);
    const loc=windAtX(o.x);
    const f=cl((loc.speed-280)/520,0,1), th=cl(loc.dens/12,.25,1.6);
    const lift=loc.measured?cl(1+1.8*((loc.speed-baseSp)/Math.max(baseSp,1))+.6*((loc.dens-dens0)/Math.max(dens0,.4)),.75,1.35):1;
    const fade=Math.min(1,u*5)*Math.min(1,(1.05-u)*2.2);
    const pile=1+o.sheath*.85;
    const a=cap*(live?.78:.4)*(.58+.42*f)*(.64+.36*th)*lift*fade*pile*(exampleOn?.55:1);
    if(a<.03)continue;
    const rgb=windTint(f);
    const size=(mob?14:13)*(.88+.28*th)*(.94+.16*f)*(1+o.sheath*.4);
    ctx.globalAlpha=Math.min(.88, Math.max(a, (live?.28:.12)*fade));
    if(f>.55 && !RM.matches){
      const back=Math.max(0,u-(.012+.02*f));
      const p={}; hazePoint(back, lane, wob, p);
      ctx.strokeStyle=A(rgb[0],rgb[1],rgb[2],Math.min(.28,a*.7));
      ctx.lineWidth=Math.max(1,size*.18);
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(o.x,o.y);ctx.stroke();
    }
    ctx.drawImage(moteSprite(f), o.x-size/2, o.y-size/2, size, size);
  }
  // Fine grain so the cloud stays textured without becoming threads.
  const grains=mob?90:140;
  for(let i=0;i<grains;i++){
    const lane=((i*0.7548776662)%1);
    const u=RM.matches?((i*.23)%1):((clock*(.04+.07*fast0)+i*.19)%1);
    hazePoint(u, lane, Math.sin(i*2.1+clock*.2)*H*.012, o);
    const loc=windAtX(o.x), f=cl((loc.speed-280)/520,0,1);
    const rgb=windTint(f);
    ctx.globalAlpha=Math.min(.34, cap*(live?.22:.12)*(1+o.sheath*.6));
    ctx.fillStyle=A(rgb[0],rgb[1],rgb[2],1);
    ctx.fillRect(o.x, o.y, 1.3, 1.3);
  }
  ctx.restore();
  if(gustLift!==drawWind.noted){drawWind.noted=gustLift;windNote()}
}
function windNote(){
  const el=document.getElementById('heroWindNote');if(!el)return;
  const A=arrivalState();
  const when=A.when?new Date(A.when).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'UTC'})+' UTC':'';
  const delay=A.delayMin!=null?Math.round(A.delayMin)+' minutes':'an unknown time';
  const arrive=A.example?'The example is not a live arrival.':A.covered?`Wind measured at L1 at ${when} is now reaching the bow shock, about ${delay} after that measurement.`:`The delayed L1 sample now reaching the bow shock is not in the loaded history, so the reconnection drawing stays quiet.`;
  const lift=gustLift?' Rises and dips are drawn stronger than the raw change, so a gust can be seen moving.':'';
  if(S.speed==null){el.textContent='The solar-wind feed is unavailable, so this scene shows a typical haze and is labeled as not live. '+arrive;return}
  el.textContent=`${arrive} From the L1 marker to Earth, each part of the haze uses the measured speed and density for that place and time.${lift} Wind between the Sun and L1 is not measured in this feed, so that stretch is a smooth illustration. The haze is an illustration, not a photograph of the plasma.`;
}
function mpZ(X){const a=MD.mpN;for(let i=1;i<a.length;i++){if((a[i-1][0]-X)*(a[i][0]-X)<=0){const k=(X-a[i-1][0])/((a[i][0]-a[i-1][0])||1);return lerp(a[i-1][1],a[i][1],k)}}return a[a.length-1][1]}
function curve(pts,col,w){
  if(!pts||pts.length<2)return;
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.strokeStyle=col.replace(/[\d.]+\)$/,'0.12)');ctx.lineWidth=w+1.5;
  ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);
  for(let i=1;i<pts.length-1;i++){const mx=(pts[i][0]+pts[i+1][0])/2,my=(pts[i][1]+pts[i+1][1])/2;ctx.quadraticCurveTo(pts[i][0],pts[i][1],mx,my)}
  ctx.lineTo(pts[pts.length-1][0],pts[pts.length-1][1]);ctx.stroke();
  ctx.strokeStyle=col;ctx.lineWidth=Math.max(1.05,w*.68);
  ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);
  for(let i=1;i<pts.length-1;i++){const mx=(pts[i][0]+pts[i+1][0])/2,my=(pts[i][1]+pts[i+1][1])/2;ctx.quadraticCurveTo(pts[i][0],pts[i][1],mx,my)}
  ctx.lineTo(pts[pts.length-1][0],pts[pts.length-1][1]);ctx.stroke();
}
function bez(a,b,c,d,n=18){const out=[];for(let i=0;i<=n;i++){const t=i/n,u=1-t;out.push([u*u*u*a[0]+3*u*u*t*b[0]+3*u*t*t*c[0]+t*t*t*d[0],u*u*u*a[1]+3*u*u*t*b[1]+3*u*t*t*c[1]+t*t*t*d[1]])}return out}
// IMF lines carried by the wind, draped over the magnetopause. Adapted from the live drawIMF.
// Southward lines stay visible up to the nose, where drawDungey joins them to Earth's field.
function drawIMF(t){
  if(!liveBzReady()&&!exampleOn)return;
  const bz=driveBz();if(bz==null)return;
  const sp=cl(driveSpeed(),200,1000),period=(mob?9:13)*400/sp,n=mob?4:6,up=bz>=0,south=southward();
  const tilt=byTilt();
  ctx.lineWidth=1.1;
  for(let i=0;i<n;i++){
    const ph=((RM.matches?.5:t/1000/period)+i/n)%1;
    const nose=MD?MD.noseS[0]+(Ex-E0.x):W;
    const x=lerp(sun.x+sun.r*.9, south?nose-4:W+20, ph); if(x>W)continue;
    const xi=Math.round(x-(Ex-E0.x)); const h=MD&&xi>=0&&xi<=W?MD.hMP[xi]:0;
    const fade=Math.min(1,ph*6)*Math.min(1,(1-ph)*6)*(.2+.8*hl(0)+.25*hl(3));
    ctx.strokeStyle=A(255,211,107,.28*fade); ctx.beginPath();
    for(let k=0;k<=40;k++){const y0=lerp(-10,H+10,k/40),dy=y0-Ey;let y=y0,xx=x;if(h>0){const g=1/(1+(dy/(1.6*h))**2);y=Ey+Math.sign(dy||1)*Math.sqrt(dy*dy+h*h*g);xx=x-(h*g*.25)}y+=tilt*10*(k/40-.5);k?ctx.lineTo(xx,y):ctx.moveTo(xx,y)}
    ctx.stroke();
    if(fade>.2){ctx.fillStyle=A(255,211,107,.6*fade);for(const yy of[H*.12,H*.88]){ctx.beginPath();if(up){ctx.moveTo(x-4,yy+3);ctx.lineTo(x,yy-3);ctx.lineTo(x+4,yy+3)}else{ctx.moveTo(x-4,yy-3);ctx.lineTo(x,yy+3);ctx.lineTo(x+4,yy-3)}ctx.fill()}}
  }
}
// Dungey cycle, extended from the live drawing: dayside reconnection, open lines over the poles, tail reconnection, snap back.
// The place and shape are an illustration. Bz is measured. Timing is shortened for viewing.
function softGlow(x,y,k,col){if(k<=0)return;const r=12+20*k;const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,A(255,244,210,.5*k));g.addColorStop(.5,A(col[0],col[1],col[2],.2*k));g.addColorStop(1,A(col[0],col[1],col[2],0));ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill()}
function strokeModel(pts,col,w){if(!pts||pts.length<2)return;ctx.strokeStyle=col;ctx.lineWidth=w;ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();pts.forEach((q,i)=>{const s=toS(q[0],q[1]);i?ctx.lineTo(s[0]+(Ex-E0.x),s[1]+(Ey-E0.y)):ctx.moveTo(s[0]+(Ex-E0.x),s[1]+(Ey-E0.y))});ctx.stroke();ctx.lineCap='butt'}
function screenX(X,Z){return toS(X,Z)[0]+(Ex-E0.x)}
function screenY(X,Z){return toS(X,Z)[1]+(Ey-E0.y)}
function quadPts(a,b,c,n=16){const out=[];for(let i=0;i<=n;i++){const t=i/n,u=1-t;out.push([u*u*a[0]+2*u*t*b[0]+t*t*c[0],u*u*a[1]+2*u*t*b[1]+t*t*c[1]])}return out}
function chainPts(a,b){return a.concat(b.slice(1))}
function outsidePt(p,minR){const r=Math.hypot(p[0],p[1])||1e-6;if(r>=minR)return p;const k=minR/r;return [p[0]*k,p[1]*k]}
function keepOutside(pts,minR=1.22){return pts.map(p=>outsidePt(p,minR))}
function inFrame(X,Z){const x=screenX(X,Z),y=screenY(X,Z);return x>14&&x<W-14&&y>16&&y<H-16}
function tailSite(){ // keep the tail pinch and the snap-back inside a 390 px frame
  let X=mob?-15:-22;
  const limit=W-(mob?16:20);
  while(X<-6.2&&screenX(X,0)>limit)X+=.3;
  return X;
}
function lobeHeight(X){
  let z=Math.min(Math.max(mpZ(Math.min(X,-1.4))*.58,1.8),mob?3.6:5.2);
  for(let i=0;i<12&&(!inFrame(X,z)||!inFrame(X,-z));i++)z*=.88;
  return Math.max(1.35,z);
}
function polePoint(hemi,psi){
  const ff=M.foot(86,-1,hemi,psi);
  return outsidePt([ff[0]*2.15,ff[1]*2.15],2.05);
}
function daysideClosed(r0,psi){
  const L=Math.max(4.2,r0*.94),lamMax=Math.acos(Math.sqrt(1/Math.max(L,1.2)))*.995;
  return M.dipoleLine(L,1,psi,lamMax,1,42);
}
function cuspFoot(hemi,travel,psi){
  const u=cl(travel,0,1);
  const lat=u<.5?lerp(73,89,u/.5):lerp(89,78,(u-.5)/.5);
  return M.foot(lat,u<.5?1:-1,hemi,psi);
}
function openLine(hemi,tip,travel,psi){
  const ff=cuspFoot(hemi,travel,psi);
  // Bow the middle away from Earth so the joined line peels over the pole instead of cutting across the disk.
  const mid=outsidePt([(ff[0]+tip[0])*.42+(tip[0]>0?2.1:-1.1),hemi*Math.max(1.85,(Math.abs(ff[1])+Math.abs(tip[1]))*.78)],1.55);
  return keepOutside(quadPts(outsidePt(ff,1.02),mid,outsidePt(tip,1.35),20),1.2);
}
function tailLine(hemi,tip,psi,pinch){
  const ff=M.foot(76,-1,hemi,psi),over=polePoint(hemi,psi);
  const tipZ=Math.abs(tip[1]);
  // During the pinch the shoulder follows the tip down, so north and south lines can meet.
  const lift=hemi*Math.max(Math.abs(over[1])*1.15,tipZ*1.05,pinch?Math.max(tipZ,.45):2.1);
  const mid=outsidePt([lerp(over[0],tip[0],.48),lift],pinch?1.15:1.7);
  const shoulderZ=pinch?Math.max(tipZ,.18):Math.max(tipZ,1.5);
  const shoulder=outsidePt([lerp(mid[0],tip[0],.55),hemi*shoulderZ],pinch?1.02:1.45);
  return keepOutside(chainPts(quadPts(outsidePt(ff,1.02),over,mid,14),quadPts(mid,shoulder,tip,14)),pinch?1.04:1.2);
}
function snapLoop(L,psi,stretch){
  let pts=[],guard=0,useL=L,useS=stretch;
  const build=()=>{const lam=Math.acos(Math.sqrt(1/Math.max(useL,1.05)))*.999;pts=M.dipoleLine(useL,-1,psi,lam,useS,46)};
  build();
  while(guard++<14&&pts.some(q=>!inFrame(q[0],q[1]))){useS=Math.max(1,useS*.9);useL=Math.max(3.1,useL*.95);build()}
  return pts;
}
function reconPeriod(){
  const bz=Math.max(0,-(driveBz()??0)),sp=cl(driveSpeed(),250,900);
  return cl(16/((Math.max(bz,.4)/5)*(sp/400)),8,22); // faster when speed times southward Bz is stronger; shortened for viewing
}
function reconClock(t){return exampleOn?Math.max(0,t-reconT0):t}
function reconPhase(t){
  return RM.matches?.46:((reconClock(t)/1000)/reconPeriod())%1; // reduced motion holds a still of open lines
}
function drawDungey(t){
  if(!MD||!liveBzReady())return;
  if(!southward())return; // closed lines and the draped wind field stay as the live scene draws them
  const period=reconPeriod();
  const nT=exampleOn?1:(mob?1:2),psi=MD.psi,r0=MD.r0,Xx=tailSite(),focus=exampleOn||step===3,glow=cl(.35+couplingER()/4800,.35,1);
  const nose=toS(r0,0),nx=nose[0]+(Ex-E0.x),ny=nose[1]+(Ey-E0.y);
  const lw=(mob?2.35:1.85)+hl(3)+(focus?.4:0);
  const lobe=lobeHeight(Xx);
  for(let k=0;k<nT;k++){
    const ph=RM.matches?(.42+k*.16):((reconClock(t)/1000)/period+k/nT)%1;
    // Dayside meet and break stay continuous: the incoming line reaches the nose, both lines open, and the joined ends travel over the poles.
    if(ph<.14){
      const u=ease(ph/.14);
      strokeModel(keepOutside(daysideClosed(r0,psi),1.05),A(186,226,255,.96),lw);
      const x=lerp(r0+5.4,r0+.12,u);
      const tilt=byTilt()*1.7;
      strokeModel(quadPts([x,2.7+tilt],[Math.min(x,r0+.02),tilt*.35],[x,-2.7+tilt],18),A(255,220,120,1),lw+.85);
      softGlow(nx,ny,glow*(.28+.62*u)*(focus?1:.82),[255,211,107]);
      continue;
    }
    if(ph<.32){
      const u=ease((ph-.14)/.18);
      for(const hemi of[1,-1]){
        const pole=polePoint(hemi,psi);
        const tip=[lerp(r0,pole[0],u),lerp(0,pole[1],u)+byTilt()*hemi*.9];
        strokeModel(openLine(hemi,tip,u,psi),A(186,226,255,.96),lw);
        const join=keepOutside(quadPts([r0+1.55,hemi*2.35],[lerp(r0+.4,tip[0],.4),hemi*Math.max(1.7,Math.abs(tip[1])*.72)],outsidePt(tip,1.35),16),1.2);
        strokeModel(join,A(255,211,107,.98),lw+.12);
        softGlow(screenX(tip[0],tip[1]),screenY(tip[0],tip[1]),glow*(.35+.45*(1-u))*(focus?1:.8),[255,211,107]);
      }
      continue;
    }
    if(ph<.64){
      const e=(ph-.32)/.32;
      for(const hemi of[1,-1]){
        const pole=polePoint(hemi,psi);
        const tip=[lerp(pole[0],Xx,e),lerp(pole[1],hemi*lobe,e)+byTilt()*hemi*.85];
        strokeModel(tailLine(hemi,tip,psi,false),A(242,169,0,.9+.08*hl(3)),lw);
      }
      continue;
    }
    if(ph<.80){
      const e=ease((ph-.64)/.16);
      for(const hemi of[1,-1]){
        const tip=[Xx,hemi*lerp(lobe,.04,e)+byTilt()*hemi*.35*(1-e)];
        strokeModel(tailLine(hemi,tip,psi,true),A(242,169,0,.92+.08*hl(4)),lw);
      }
      if(e>.2)softGlow(screenX(Xx,0),screenY(Xx,0),glow*(.25+.75*e),[165,210,255]);
      continue;
    }
    const e=ease((ph-.80)/.20);
    const L=Math.max(3.6,lerp(Math.min(-Xx+1.4,8.2),5.2,e)),st=lerp(1.35,1.08,e);
    strokeModel(keepOutside(snapLoop(L,psi,st),1.18),A(190,230,255,.98*(1-e*.12)),lw+.35);
    let plasm=Xx-lerp(.3,1.6,e);
    while(plasm>-2&&screenX(plasm,0)>W-18)plasm+=.3;
    softGlow(screenX(plasm,0),screenY(plasm,0),.5*glow*(1-e*.25),[242,169,0]);
    if(ph>.80&&!injected[k]){injected[k]=1;inject(12,true);pulse=Math.min(1,pulse+.45)}
    if(ph<.80)injected[k]=0;
  }
}
function lobePeriod(){
  const bz=Math.max(0,driveBz()??0), sp=cl(driveSpeed(),250,900);
  return cl(18/((Math.max(bz,.4)/5)*(sp/400)),9,24); // faster when speed times northward Bz is stronger; shortened for viewing
}
function lobeSite(hemi){
  // High latitude, tailward of the cusp. The magnetopause flank is too tall for this compressed frame,
  // so the meeting is placed poleward of the cusp and kept inside the canvas. The place is an illustration.
  const X=-4.1;
  const cusp=M.foot(72,1,hemi,MD.psi);
  let Z=hemi*(Math.abs(cusp[1])+2.35+byTilt()*hemi*.22);
  const margin=mob?34:28;
  for(let n=0;n<18;n++){
    const y=screenY(X,Z);
    if(y>margin&&y<H-margin&&screenX(X,Z)>18&&screenX(X,Z)<W-18)break;
    Z*=.92;
  }
  return [X,Z];
}
function lobeOpenLine(hemi, tip, psi){
  const foot=outsidePt(M.foot(80,-1,hemi,psi),1.06);
  const over=polePoint(hemi,psi);
  // Bow the line tailward so it leaves the polar cap and meets the site behind the cusp, instead of climbing the terminator.
  const crest=outsidePt([Math.min(over[0], tip[0])-.35, hemi*Math.max(Math.abs(over[1])+1.15, Math.abs(tip[1])*.78)], 1.7);
  const shoulder=outsidePt([lerp(crest[0], tip[0], .55), hemi*Math.max(Math.abs(tip[1])*.92, 2.4)], 1.45);
  return keepOutside(chainPts(quadPts(foot, over, crest, 14), quadPts(crest, shoulder, tip, 12)), 1.12);
}
function drawLobes(t){
  // Northward IMF: Dungey 1963, lobe reconnection poleward and tailward of the cusps. Dayside stays closed.
  if(!MD||!northward())return;
  const psi=MD.psi, focus=exampleOn||step===3, glow=cl(.34+couplingNorth()/5200,.34,1);
  const lw=(mob?2.2:1.75)+hl(3)+(focus?.35:0);
  const period=lobePeriod();
  const ph=RM.matches?.42:((reconClock(t)/1000)/period)%1;
  strokeModel(keepOutside(daysideClosed(MD.r0,psi),1.05),A(186,226,255,.94),lw);
  for(const hemi of[1,-1]){
    const site=lobeSite(hemi);
    const cusp=outsidePt(M.foot(74,1,hemi,psi),1.08);
    if(ph<.34){
      const u=ease(ph/.34);
      strokeModel(lobeOpenLine(hemi, site, psi), A(186,226,255,.94), lw);
      // Short draped IMF segment, local to the site so the log scale does not throw a bar across the frame.
      const start=[lerp(site[0]+4.6, site[0]+.15, u), site[1]+hemi*lerp(1.7,.06,u)];
      strokeModel(quadPts(start, [site[0]+1.6, site[1]+hemi*.7], site, 18), A(255,220,120,.96), lw+.4);
      softGlow(screenX(site[0], site[1]), screenY(site[0], site[1]), glow*(.28+.72*u)*(focus?1:.82), [255,211,107]);
    }else if(ph<.7){
      const u=ease((ph-.34)/.36);
      // Gentle sunward convection of the newly joined line, toward the cusp. The pace is shortened for viewing.
      const end=[lerp(site[0], cusp[0], u*.72), lerp(site[1], cusp[1], u*.72)];
      strokeModel(lobeOpenLine(hemi, end, psi), A(255,211,107,.94), lw);
      softGlow(screenX(end[0], end[1]), screenY(end[0], end[1]), glow*(.55-.2*u), [255,211,107]);
    }else{
      const u=ease((ph-.7)/.3);
      strokeModel(lobeOpenLine(hemi, site, psi), A(186,226,255,.7*(1-u*.45)), lw*.9);
    }
  }
}
const injected=[0,0,0];
/* gyrating particles: spiral along field lines (belt bounce + auroral precipitation) */
function polyAt(pl,s){const n=pl.length-1,f=cl(s,0,1)*n,i=Math.min(n-1,Math.floor(f)),k=f-i,a=pl[i],b=pl[i+1];return [lerp(a[0],b[0],k),lerp(a[1],b[1],k),b[0]-a[0],b[1]-a[1]]}
function inject(n,burst){if(!MD||!MD.auroraLine)return;for(let i=0;i<n;i++){const toN=rnd()<.5;gyro.push({kind:'aur',s:.5+(rnd()-.5)*.12,dir:toN?-1:1,v:(.16+rnd()*.12),ph:rnd()*TAU,life:1,b:burst})}}
function seedBelts(){if(!MD)return;for(let i=gyro.filter(g=>g.kind==='belt').length;i<(mob?10:18);i++){const inner=rnd()<.4;gyro.push({kind:'belt',inner,side:rnd()<.5?0:1,ph:rnd()*TAU,bp:rnd()*TAU,bw:.6+rnd()*.5,drift:rnd()*TAU})}}
function drawGyro(dt,t){
  if(!MD)return;seedBelts();
  const kp=S.kp??0;if(!RM.matches&&!exampleOn&&t>nextInject){inject(southward()?3:1,false);nextInject=t+cl(2600-kp*230,600,2600)}
  const ox=Ex-E0.x,oy=Ey-E0.y;ctx.lineCap='round';
  for(let i=gyro.length-1;i>=0;i--){const g=gyro[i];let pl,s,amp,col;
    if(g.kind==='belt'){pl=(g.inner?MD.innerLine:MD.outerLine)[g.side];if(!RM.matches){g.bp+=dt/1000*g.bw*2.2;g.drift+=dt/1000*.35}s=.5+.36*Math.sin(g.bp);amp=(g.inner?1.6:2.6)*(.45+.55*Math.cos((s-.5)*Math.PI));col=g.inner?[255,170,60]:[255,214,120];
      var alpha=.35+.45*(.5+.5*Math.sin(g.drift))}
    else{pl=MD.auroraLine;if(!pl){gyro.splice(i,1);continue}if(!RM.matches)g.s+=g.dir*g.v*dt/1000;s=g.s;if(s<=0.005||s>=.995){gyro.splice(i,1);pulse=Math.min(1,pulse+(g.b?.12:.06));continue}const toEnd=g.dir<0?s:1-s;amp=3.2*Math.pow(cl(toEnd*2,0,1),1.5)+.4;col=[170,255,205];var alpha=.9}
    if(!RM.matches)g.ph+=dt/1000*(g.kind==='belt'?18:26);
    const tr=[];for(let k=0;k<7;k++){const ss=g.kind==='belt'?.5+.36*Math.sin(g.bp-k*.05):cl(s-g.dir*k*.006,0,1);const q=polyAt(pl,ss),L=Math.hypot(q[2],q[3])||1,nx=-q[3]/L,ny=q[2]/L,o=amp*Math.sin(g.ph-k*.55);tr.push([q[0]+nx*o+ox,q[1]+ny*o+oy])}
    for(let k=1;k<tr.length;k++){ctx.strokeStyle=A(col[0],col[1],col[2],alpha*(1-k/tr.length));ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(tr[k-1][0],tr[k-1][1]);ctx.lineTo(tr[k][0],tr[k][1]);ctx.stroke()}
    ctx.fillStyle=A(255,255,240,alpha);ctx.beginPath();ctx.arc(tr[0][0],tr[0][1],1.5,0,TAU);ctx.fill()}
  ctx.lineCap='butt';pulse*=Math.pow(.97,dt/16);
}
function drawL1(){ctx.save();ctx.setLineDash([3,6]);ctx.strokeStyle=A(255,211,107,.32);ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(l1x,H*.1);ctx.lineTo(l1x,H*.9);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle=A(255,211,107,.9);ctx.beginPath();ctx.arc(l1x,H*.5,3,0,TAU);ctx.fill();ctx.strokeStyle=A(255,211,107,.45);ctx.beginPath();ctx.arc(l1x,H*.5,7,0,TAU);ctx.stroke();ctx.restore()}
function labels(){
  if(mob)return;ctx.font='600 9.5px Inter, sans-serif';ctx.letterSpacing='1.5px';
  const lab=(txt,x,y,col,al,align='center')=>{ctx.textAlign=align;ctx.fillStyle=A(col[0],col[1],col[2],al);ctx.fillText(txt,x,y)};
  const bs=toS(MD.Rbs*.72,MD.Rbs*.95),mp=toS(MD.r0*.55,-MD.r0*1.15),ox=Ex-E0.x,oy=Ey-E0.y;
  lab('BOW SHOCK',bs[0]+ox-4,bs[1]+oy,[255,222,150],.75+.25*hl(1),'right');
  lab('MAGNETOPAUSE',mp[0]+ox-6,mp[1]+oy+12,[165,210,255],.8+.2*hl(2),'right');
  const tl=toS(-30,mpZ(-30)*.55);lab('MAGNETOTAIL',Math.min(W-60,tl[0]+ox),tl[1]+oy-6,[150,200,255],.65+.3*hl(4));
  const vb=toS(-3.6,-3.4);lab('VAN ALLEN BELTS',vb[0]+ox+8,vb[1]+oy+26,[242,169,0],.75+.25*hl(5),'left');
  lab('L1 · WIND SENSORS',l1x,H-14,[255,211,107],.7);
  ctx.textAlign='left';ctx.fillStyle=A(236,232,223,.55);ctx.fillText('NOT TO SCALE · EARTH ENLARGED, DISTANCES COMPRESSED',14,20);
  if(southward()){const s=toS(MD.r0,0);lab(exampleOn?'EXAMPLE RECONNECTION':'DAYSIDE RECONNECTION',s[0]+ox,s[1]+oy-Rp*1.1-8,[255,211,107],.55+.4*hl(3))}
  if(northward()){lab(exampleOn?'EXAMPLE LOBE RECONNECTION':'LOBE RECONNECTION',E0.x+ox+Rp*1.6,E0.y+oy-Rp*2.4,[255,211,107],.55+.4*hl(3))}
  ctx.letterSpacing='0px';
}
function frame(now){
  raf=0;if(!visible()){last=0;return}
  const dt=last?Math.min(60,now-last):16;last=now;T=now;
  const x=S.xr,tgt=x==null?.55:x>=1e-4?1.4:x>=1e-5?1.05:x>=1e-6?.78:.55;corona+=(tgt-corona)*Math.min(1,dt/600);
  px+=(tpx-px)*.06;py+=(tpy-py)*.06;
  if(!userStep&&!RM.matches&&now-stepAt>5200){setStep((step+1)%6,false)}
  render(now,dt);raf=requestAnimationFrame(frame);
}
function render(t,dt){
  if(!MD)return;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  Ex=E0.x+px*4;Ey=E0.y+py*2.5;
  earthEl.style.transform='translate('+(px*4).toFixed(1)+'px,'+(py*2.5).toFixed(1)+'px)';sunEl.style.transform='translate('+(-px*3).toFixed(1)+'px,'+(-py*2).toFixed(1)+'px)';
  ctx.globalCompositeOperation='source-over';drawStars(t);
  ctx.globalCompositeOperation='lighter';drawSun(t);
  ctx.save();ctx.translate(Ex-E0.x,Ey-E0.y);drawBoundaries(t);ctx.restore();
  drawWind(dt);
  ctx.save();ctx.translate(Ex-E0.x,Ey-E0.y);drawField(t);drawBelts(t);ctx.restore();
  drawIMF(t);drawDungey(t);drawLobes(t);
  ctx.globalCompositeOperation='source-over';shade();ctx.globalCompositeOperation='lighter';
  drawAurora(t);drawGyro(dt,t);
  ctx.globalCompositeOperation='source-over';drawAxes();drawL1();labels();
  syncExampleBanner();
  if(!MD.live){ctx.font='600 10px Inter, sans-serif';ctx.letterSpacing='1.4px';ctx.fillStyle=A(236,232,223,.8);ctx.textAlign='center';ctx.fillText('SOLAR WIND FEED UNAVAILABLE · TYPICAL SHAPE, NOT LIVE',W*.5,H-34);ctx.letterSpacing='0px'}
}
/* ---- step-through ---- */
const STEPS=['Solar wind','Bow shock','Magnetopause','Reconnection','Magnetotail','Aurora'];
const fmt=(v,d=0)=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d}):'—';
function stepText(k){
  const v=S.speed,bz=S.bz,kp=S.kp;
  switch(k){
   case 0:return v!=null?'The Sun’s wind arrives at '+fmt(v)+' km/s, carrying its own magnetic field'+(bz!=null?' (Bz '+(bz>0?'+':'')+fmt(bz,1)+' nT)':'')+'.':'The solar wind streams out from the Sun, carrying its own magnetic field.';
   case 1:return MD&&MD.live?'The wind slows suddenly at the bow shock, about '+fmt(MD.Rbs,1)+' Earth radii out (model estimate).':'The wind slows suddenly at the bow shock, well ahead of Earth.';
   case 2:return MD&&MD.live?'Earth’s field holds its ground at the magnetopause, about '+fmt(MD.r0,1)+' Earth radii toward the Sun (Shue 1998 model, from live density, speed and Bz).':'Earth’s field holds its ground at the magnetopause.';
   case 3:return reconStepText();
   case 4:return southward()?'The wind stretches Earth’s field into a long magnetotail. In this illustration, open lines pinch and reconnect there, a closed line snaps back toward Earth, and a plasmoid heads down the tail. Tail reconnection is not measured by this feed, and the timing is shortened for viewing.':northward()?'With northward Bz the dayside stays closed. In this illustration, lobe reconnection happens poleward of the cusps, and the joined lines drift gently sunward. The place and timing are not measured here.':'The wind stretches Earth’s field into a long magnetotail. Near zero Bz the drawing stays in the quiet draped state.';
   case 5:return 'Charged particles spiral along field lines into the auroral ovals. The Van Allen belts hold trapped particles closer in.'+(kp!=null?' Kp now: '+fmt(kp,2)+'.':'');
  }
}
function reconStepText(){
  if(exampleOn&&exampleKind==='north')return 'EXAMPLE · NOT LIVE. This shows northward lobe reconnection: the dayside stays closed, draped field meets Earth’s lobe field poleward of the cusps, and the joined lines drift gently sunward. Bz in the example is not the live reading. Dungey 1963 described this northward case.';
  if(exampleOn)return 'EXAMPLE · NOT LIVE. This shows southward reconnection: dayside lines break and join, open lines sweep over the poles, then the tail snaps a closed line back toward Earth. Bz in the example is not the live reading.';
  if(S.bz==null)return 'The direction of the Sun’s field (Bz) is unavailable right now, so no live reconnection is shown.';
  const A=arrivalState();
  if(!A.covered)return 'The L1 reading now reaching the bow shock is not in the loaded history, so no delayed reconnection state is shown. You can show a labeled example.';
  const m=bzMean(), shown=m==null?A.bz:m;
  const by=driveBy(), byTxt=by==null?'':' By is '+(by>0?'+':'')+fmt(by,1)+' nT. This is a 2D side view, so By is shown only as a tilt of the reconnection line and a small skew of the open-line sweep.';
  const when=A.when?new Date(A.when).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'UTC'})+' UTC':'';
  const delay=' This uses the L1 field measured at '+when+', now reaching the bow shock after about '+Math.round(A.delayMin)+' minutes.';
  if(southward())return 'Arriving Bz is southward ('+(shown>0?'+':'')+fmt(shown,1)+' nT). In this illustration the Sun’s field meets Earth’s on the dayside, the lines break and join, and the open lines peel back over the poles. The place and shape of the break are a model drawing, not a measurement. The pace follows speed times southward Bz. Kan and Lee 1979 relate that reconnection field to energy coupling. No storm threshold is applied.'+byTxt+delay;
  if(northward())return 'Arriving Bz is northward ('+(shown>0?'+':'')+fmt(shown,1)+' nT). The dayside stays closed. In this illustration, draped IMF meets Earth’s lobe field poleward of the cusps, in both hemispheres, and the joined lines drift gently sunward. Dungey 1963 described reconnection at high latitude for northward IMF. The pace follows speed times northward Bz. The place and timing are a drawing, not a measurement.'+byTxt+delay;
  return 'Arriving Bz is near zero ('+(shown>0?'+':'')+fmt(shown,1)+' nT), so the drawing stays in the quiet draped state. You can show a labeled southward or northward example.'+delay;
}
function syncExampleButton(){
  const host=document.getElementById('heroSteps');if(!host)return;
  let btn=document.getElementById('heroExample');
  let northBtn=document.getElementById('heroExampleNorth');
  const needSouth=step===3&&!exampleOn&&!southward();
  const needNorth=step===3&&!exampleOn&&!northward();
  if(!btn){btn=document.createElement('button');btn.type='button';btn.id='heroExample';btn.addEventListener('click',()=>setExample(true,'south'));host.parentElement.appendChild(btn)}
  if(!northBtn){northBtn=document.createElement('button');northBtn.type='button';northBtn.id='heroExampleNorth';northBtn.addEventListener('click',()=>setExample(true,'north'));host.parentElement.appendChild(northBtn)}
  btn.hidden=!needSouth;btn.textContent='Show southward example';
  northBtn.hidden=!needNorth;northBtn.textContent='Show northward example';
}
function reconPhaseName(ph){
  if(exampleOn&&exampleKind==='north')return ph<.28?'Lobe lines meet':ph<.62?'Joined lines drift sunward':'Lobe site fades';
  return ph<.14?'Dayside lines meet':ph<.32?'Lines break and join':ph<.64?'Open lines sweep over the poles':ph<.80?'Tail lines pinch':'Closed line snaps back';
}
function syncExampleBanner(){
  const el=document.getElementById('heroExampleBanner');if(!el)return;
  if(!exampleOn){el.hidden=true;return}
  el.hidden=false;
  const ph=exampleOn&&exampleKind==='north'?(RM.matches?.4:((reconClock(performance.now())/1000)/lobePeriod())%1):reconPhase(performance.now());
  el.textContent='EXAMPLE · NOT LIVE · '+reconPhaseName(ph);
}
function setExample(on, kind){
  exampleOn=!!on;exampleKind=kind==='north'?'north':'south';userStep=true;step=3;
  if(exampleOn){southHold=exampleKind==='south';northHold=exampleKind==='north';reconT0=performance.now()}
  else{southHold=false;northHold=false}
  if(W){MD=buildModel();screenGeometry()}
  setStep(3,true);
  const p=document.getElementById('heroStepText');if(p&&exampleOn)p.textContent=reconStepText();
  let stop=document.getElementById('heroExampleStop');
  if(exampleOn){
    if(!stop){stop=document.createElement('button');stop.type='button';stop.id='heroExampleStop';stop.textContent='Return to live values';stop.addEventListener('click',()=>setExample(false));document.getElementById('heroSteps')?.parentElement.appendChild(stop)}
    stop.hidden=false;
  }else if(stop)stop.hidden=true;
  syncExampleButton();
  syncExampleBanner();
  if(RM.matches&&W)render(performance.now(),16);else kick();
}
function setStep(k,user){step=k;stepAt=performance.now();if(user)userStep=true;if(k!==3&&exampleOn){exampleOn=false;southHold=false;northHold=false;const stop=document.getElementById('heroExampleStop');if(stop)stop.hidden=true}const host=document.getElementById('heroSteps');if(!host)return;host.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===k)));const on=host.querySelector('button[aria-pressed="true"]');if(on&&on.scrollIntoView)on.scrollIntoView({inline:'nearest',block:'nearest'});const p=document.getElementById('heroStepText');if(p){p.textContent=stepText(k);p.setAttribute('aria-live',user?'polite':'off')}syncExampleButton();if(RM.matches&&W)render(performance.now(),16)}
(function buildSteps(){const host=document.getElementById('heroSteps');if(!host)return;host.innerHTML=STEPS.map((s,i)=>'<button type="button" aria-pressed="'+(i===0)+'" data-k="'+i+'"><b>'+(i+1)+'</b> '+s+'</button>').join('');host.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>setStep(+b.dataset.k,true)))})();

function kick(){if(!raf&&visible()){if(RM.matches){if(W||layout())render(performance.now(),16)}else raf=requestAnimationFrame(frame)}}
new ResizeObserver(()=>{if(layout()){kick();if(RM.matches)render(performance.now(),16)}}).observe(stage);
new IntersectionObserver(()=>kick()).observe(hero);
new MutationObserver(kick).observe(panel,{attributes:true,attributeFilter:['class']});
document.addEventListener('visibilitychange',kick);let sc=0;addEventListener('scroll',()=>{if(!sc)sc=setTimeout(()=>{sc=0;kick()},120)},{passive:true});
RM.addEventListener?.('change',()=>{if(RM.matches){px=py=tpx=tpy=0}kick()});
hero.addEventListener('pointermove',e=>{if(RM.matches)return;const r=hero.getBoundingClientRect();tpx=((e.clientX-r.left)/r.width-.5)*2;tpy=((e.clientY-r.top)/r.height-.5)*2});
hero.addEventListener('pointerleave',()=>{tpx=tpy=0});
window.HiveHero={state:S,travelMin,shockTravelMin,arrivalState,couplingER,couplingNorth,southward,northward,setExample,get example(){return exampleOn},get exampleKind(){return exampleOn?exampleKind:null},get phase(){return reconPhase(performance.now())},get model(){return MD?{live:MD.live,r0:MD.r0,alpha:MD.alpha,Dp:MD.Dp,Rbs:MD.Rbs,bowApprox:MD.bsApprox,mach:MD.Mach,psiDeg:MD.psi/D2R,decDeg:MD.dec/D2R,south:southward(),north:northward(),example:exampleOn,bz:S.bz,by:S.by,at:MD.at.toISOString(),lines:MD.lines.length}:null},
  update(o){Object.assign(S,o);if(!exampleOn){southward();northward()}if(W){MD=buildModel();screenGeometry();gyro=gyro.filter(g=>g.kind==='belt')}setStep(step,userStep);windNote();if(RM.matches&&W)render(performance.now(),16);else kick()}};
setStep(0,false);
if(layout()){windNote();kick()}
})();
