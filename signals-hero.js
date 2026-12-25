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
const S={speed:null,dens:null,kp:null,xr:null,bz:null,bt:null,temp:null,windHist:null,test:null};
const L1_KM=1.5e6; // L1 monitors sit about 1.5 million km sunward of Earth
const travelMin=v=>Number.isFinite(v)&&v>0?L1_KM/v/60:null;
const TEST={slow:{speed:320,dens:2.1,label:'slow and thin'},typical:{speed:450,dens:6.2,label:'typical'},fast:{speed:760,dens:18,label:'fast and dense'}};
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
function buildModel(){
  const live=S.speed!=null&&S.dens!=null;
  const bz=S.bz!=null?S.bz:0;
  const sh=live?M.shue(S.dens,S.speed,bz):{r0:10.5,alpha:.58,Dp:null};
  const bs=live?M.bowShock(sh.r0,S.dens,S.speed,S.bt||0,S.temp||0):{Rbs:sh.r0*1.3,approx:true};
  const tl=M.tilt(new Date());
  const kp=S.kp??1;
  const Pm={psi:tl.psi,r0:sh.r0,alpha:sh.alpha,BT:18+(bz<0?Math.min(14,-bz*1.5):0)+kp*1.5,D:cl(3-kp*.18,1.4,3)};
  const md={live,bzLive:S.bz!=null,south:S.bz!=null&&S.bz<-0.5,north:S.bz!=null&&S.bz>=-0.5,r0:sh.r0,alpha:sh.alpha,Dp:sh.Dp,Rbs:bs.Rbs,bsApprox:bs.approx,Mach:bs.M,psi:tl.psi,dec:tl.dec,P:Pm,at:new Date()};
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
  writeReadout();windNote();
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
  const N=mob?240:460;P=Array.from({length:N},()=>spawn({},true));gyro=[];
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
  // magnetopause: quieter on a phone so the wind stays the star of the scene
  ctx.lineWidth=mob?2.2:9;ctx.strokeStyle=A(120,175,255,(mob?.025:.09)+.12*hl(2));ctx.stroke(MD.mpPathT);ctx.stroke(MD.mpPathB);
  ctx.lineWidth=(mob?.7:1.8)+hl(2);ctx.strokeStyle=A(165,210,255,(mob?.22:.8)+.2*hl(2));ctx.stroke(MD.mpPathT);ctx.stroke(MD.mpPathB);
}
function drawField(t){
  // tail lobes faint fill
  const tg=ctx.createLinearGradient(E0.x+Rp,0,W,0);tg.addColorStop(0,A(130,180,255,0));tg.addColorStop(.3,A(130,180,255,.07+.06*hl(4)));tg.addColorStop(1,A(130,180,255,0));
  ctx.save();ctx.fillStyle=tg;const p=new Path2D();MD.mpN.forEach((q,i)=>{const s=toS(q[0],q[1]);i?p.lineTo(s[0],s[1]):p.moveTo(s[0],s[1])});[...MD.mpN].reverse().forEach(q=>{const s=toS(q[0],-q[1]);p.lineTo(s[0],s[1])});p.closePath();ctx.fill(p);ctx.restore();
  for(const l of MD.linePaths){
    const a=l.closed?(l.side>0?.55:.5):.3;const boost=(l.closed?0:hl(4)*.25)+(l.side<0?hl(4)*.15:0);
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
function histAt(ms){
  const H=S.windHist;if(!H||!H.length)return null;
  let best=H[0],bd=Math.abs(H[0].t-ms);for(let i=1;i<H.length;i++){const d=Math.abs(H[i].t-ms);if(d<bd){best=H[i];bd=d}}
  return bd<8*60e3?best:null;
}
function windAtX(x){
  const live=S.speed!=null,fallback={speed:live?S.speed:400,dens:S.dens??4,measured:false,live};
  if(!live)return fallback;
  if(x<l1x-4)return {speed:S.speed,dens:S.dens??4,measured:false,live:true}; // Sun to L1 is not in this feed
  const earth=E0.x-Rp,span=Math.max(earth-l1x,1),f=cl((x-l1x)/span,0,1);
  const delay=(travelMin(S.speed)||40)*60e3,when=Date.now()-f*delay,hit=histAt(when);
  if(!hit)return {speed:S.speed,dens:S.dens??4,measured:true,live:true};
  return {speed:hit.v,dens:hit.n??S.dens??4,measured:true,live:true};
}
function windNote(){
  const el=document.getElementById('heroWindNote');if(!el)return;
  if(S.test){el.innerHTML=`<b>TEST VALUES</b> · ${TEST[S.test].label} wind at ${S.speed} km/s and ${S.dens} p/cm³. These numbers are not live.`;hero.dataset.windtest=S.test;
    const hw=document.getElementById('heroWind'),hs=document.getElementById('heroWindSub');if(hw)hw.textContent=S.speed+' km/s';if(hs)hs.textContent=`${S.dens} p/cm³ · TEST VALUES, not live`;
    return}
  delete hero.dataset.windtest;
  if(S.speed==null){el.textContent='The solar-wind feed is unavailable, so this scene shows a typical shape and is labeled as not live.';return}
  const m=travelMin(S.speed),mins=m<90?Math.round(m)+' minutes':(m/60).toFixed(1)+' hours';
  el.textContent=`This wind takes about ${mins} to reach Earth after the L1 sensors measure it. Real rises and dips from the last hour travel from the L1 marker toward Earth. Wind between the Sun and L1 is not measured in this feed, so that stretch is a smooth illustration.`;
}
function streamPoint(u, yOff, o){
  const x0=sun.x+sun.r*.92, x1=W+24, x=lerp(x0,x1,u);
  let y=E0.y+yOff*(.35+.65*u);
  const xi=Math.round(x-(Ex-E0.x));
  o.sheath=false;o.defl=0;
  if(MD&&xi>=0&&xi<=W){
    const h=MD.hMP[xi], hb=MD.hBS[xi], dy=y-Ey;
    if(h>0){const g=1/(1+(dy/(2.15*h))**2), ay=Math.abs(dy), side=yOff>=0?1:-1; const ny=Ey+side*Math.sqrt(ay*ay+h*h*g); o.defl=Math.abs(ny-y); y=ny}
    if(hb>0&&Math.abs(y-Ey)<hb*1.08)o.sheath=true;
  }
  o.x=x;o.y=y;return o;
}
function drawWind(dt){
  const live=S.speed!=null, baseSp=live?cl(S.speed,200,1000):400, dens0=S.dens??4;
  const fast0=cl((baseSp-280)/520,0,1), thick0=cl(dens0/16,.32,1.7);
  const n=Math.round((mob?9:14)*(.75+.45*thick0));
  const o={}, base=live?1:.4;
  ctx.globalCompositeOperation='lighter';
  ctx.lineCap='round';ctx.lineJoin='round';
  for(let i=0;i<n;i++){
    const yOff=((i+.5)/n-.5)*H*(mob?.78:.86);
    const pts=[];
    for(let k=0;k<=48;k++){streamPoint(k/48,yOff,o);pts.push({x:o.x,y:o.y,sheath:o.sheath})}
    const locMid=windAtX(pts[24].x), sp=cl(locMid.speed,200,1000), dn=cl(locMid.dens??dens0,.4,40);
    const fast=cl((sp-280)/520,0,1), thick=cl(dn/16,.32,1.7);
    const r=Math.round(200+55*fast), g=Math.round(130+110*fast), b=Math.round(20+200*fast);
    const w=(mob?8:11)*thick*(.85+.25*fast);
    // soft body of the stream; keep fast dense wind bright without washing the scene out
    ctx.beginPath();pts.forEach((p,k)=>k?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
    ctx.strokeStyle=A(r,g,b,.045*base*(.7+.5*hl(0)));ctx.lineWidth=w*2.5;ctx.stroke();
    ctx.strokeStyle=A(r,g,b,.11*base*(.7+.35*fast));ctx.lineWidth=w*1.2;ctx.stroke();
    ctx.strokeStyle=A(Math.min(255,r+25),Math.min(255,g+25),Math.min(255,b+15),.20*base*(.45+.55*fast));ctx.lineWidth=Math.max(1.4,w*.28);ctx.stroke();
    // traveling brightness so the flow reads as moving wind
    if(!RM.matches){
      const phase=((T/1000)*(sp/420)+i*.17)%1;
      ctx.beginPath();
      let started=false;
      pts.forEach(p=>{
        const u=(p.x-(sun.x+sun.r*.92))/Math.max(W-(sun.x+sun.r*.92),1);
        const d=Math.abs(((u-phase+1.5)%1)-.5);
        if(d<.09){started?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);started=true}else started=false;
      });
      ctx.strokeStyle=A(255,245,220,.34*base*(.5+.6*fast));ctx.lineWidth=w*.7;ctx.stroke();
    }
    // pile-up and brighten in the sheath
    const sheath=pts.filter(p=>p.sheath);if(sheath.length){const mid=sheath[Math.floor(sheath.length/2)];ctx.globalAlpha=.16*base*Math.min(thick,1.15);ctx.drawImage(puff,mid.x-w*2.2,mid.y-w*2.2,w*4.4,w*4.4)}
    ctx.globalAlpha=1;
  }
  // a few soft packets riding the same streams, longer and whiter when the wind is fast
  const act=Math.floor(P.length*cl(.5+dens0/20,.5,1));
  const rate=(baseSp/400)/(mob?4.2:6.4)*dt/1000;
  for(let i=0;i<act;i++){const p=P[i];
    if(!RM.matches){swPos(p,p.s,o);const loc=windAtX(o.x);p.s+=rate*p.k*(cl(loc.speed,200,1000)/baseSp)*(o.sheath?.5:1);if(p.s>=1)spawn(p,false)}
    swPos(p,p.s,o);
    const loc=windAtX(o.x),sp=cl(loc.speed,200,1000),dn=cl(loc.dens??dens0,.4,40);
    const fast=cl((sp-280)/520,0,1), thick=cl(dn/16,.3,1.6);
    const fade=Math.min(1,p.s/.06)*Math.min(1,(1-p.s)/.08)*base;
    if(fade<=.04)continue;
    const pile=o.sheath?1.7:1, len=(mob?16:22)+fast*(mob?18:30), wid=(mob?8:11)*thick*pile;
    const ang=Math.atan2(o.y-(p._py??o.y), (o.x-(p._px??o.x-1))||1);p._px=o.x;p._py=o.y;
    ctx.save();ctx.translate(o.x,o.y);ctx.rotate(ang);ctx.globalAlpha=Math.min(.85,fade*(.28+.5*fast)*pile);
    ctx.drawImage(puff,-len*.7,-wid*.5,len,wid);ctx.restore();
  }
  ctx.globalAlpha=1;ctx.lineCap='butt';ctx.globalCompositeOperation='source-over';
}
// IMF lines carried by the wind, draped over the magnetopause; chevrons show the live Bz direction
function drawIMF(t){
  if(S.bz==null)return;const sp=cl(S.speed??400,200,1000),period=(mob?9:13)*400/sp,n=mob?4:6,up=S.bz>=0;
  ctx.lineWidth=1.1;
  for(let i=0;i<n;i++){const ph=((RM.matches?.5:t/1000/period)+i/n)%1;const x=lerp(sun.x+sun.r*.9,W+20,ph);if(x>W)continue;
    const xi=Math.round(x-(Ex-E0.x));const h=MD&&xi>=0&&xi<=W?MD.hMP[xi]:0;
    const fade=Math.min(1,ph*6)*Math.min(1,(1-ph)*6)*(.5+.5*hl(0)+.3*hl(3));
    // with southward Bz, lines that reach the nose reconnect (they fade into the Dungey cycle drawn below)
    const nose=MD?MD.noseS[0]:W;const recon=MD&&MD.south&&x>nose-6?Math.max(0,1-(x-nose+6)/30):1;
    ctx.strokeStyle=A(255,211,107,.24*fade*recon);ctx.beginPath();
    for(let k=0;k<=40;k++){const y0=lerp(-10,H+10,k/40),dy=y0-Ey;let y=y0,xx=x;if(h>0){const g=1/(1+(dy/(1.6*h))**2);y=Ey+Math.sign(dy||1)*Math.sqrt(dy*dy+h*h*g);xx=x-(h*g*.25)}k?ctx.lineTo(xx,y):ctx.moveTo(xx,y)}ctx.stroke();
    if(fade*recon>.2){ctx.fillStyle=A(255,211,107,.6*fade*recon);for(const yy of[H*.12,H*.88]){ctx.beginPath();if(up){ctx.moveTo(x-4,yy+3);ctx.lineTo(x,yy-3);ctx.lineTo(x+4,yy+3)}else{ctx.moveTo(x-4,yy-3);ctx.lineTo(x,yy+3);ctx.lineTo(x+4,yy-3)}ctx.fill()}}}
}
// Dungey cycle (southward Bz): dayside reconnection -> open lines over the poles -> tail reconnection -> snap back
function catmull(pts,n=10){const out=[];for(let i=0;i<pts.length-1;i++){const p0=pts[Math.max(0,i-1)],p1=pts[i],p2=pts[i+1],p3=pts[Math.min(pts.length-1,i+2)];for(let k=0;k<n;k++){const t=k/n,t2=t*t,t3=t2*t;out.push([.5*((2*p1[0])+(-p0[0]+p2[0])*t+(2*p0[0]-5*p1[0]+4*p2[0]-p3[0])*t2+(-p0[0]+3*p1[0]-3*p2[0]+p3[0])*t3),.5*((2*p1[1])+(-p0[1]+p2[1])*t+(2*p0[1]-5*p1[1]+4*p2[1]-p3[1])*t2+(-p0[1]+3*p1[1]-3*p2[1]+p3[1])*t3)])}}out.push(pts[pts.length-1]);return out}
function mpZ(X){const a=MD.mpN;for(let i=1;i<a.length;i++){if((a[i-1][0]-X)*(a[i][0]-X)<=0){const k=(X-a[i-1][0])/((a[i][0]-a[i-1][0])||1);return lerp(a[i-1][1],a[i][1],k)}}return a[a.length-1][1]}
function flash(x,y,k,col){if(k<=0)return;const r=6+26*(1-k);const g=ctx.createRadialGradient(x,y,0,x,y,r*1.8);g.addColorStop(0,A(255,255,235,.9*k));g.addColorStop(.4,A(col[0],col[1],col[2],.5*k));g.addColorStop(1,A(col[0],col[1],col[2],0));ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r*1.8,0,TAU);ctx.fill();ctx.strokeStyle=A(255,240,200,.7*k);ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.stroke()}
function strokeModel(pts,col,w){ctx.strokeStyle=col;ctx.lineWidth=w;ctx.beginPath();pts.forEach((q,i)=>{const s=toS(q[0],q[1]);i?ctx.lineTo(s[0]+(Ex-E0.x),s[1]+(Ey-E0.y)):ctx.moveTo(s[0]+(Ex-E0.x),s[1]+(Ey-E0.y))});ctx.stroke()}
function drawDungey(t){
  if(!MD||!MD.south)return;
  const bz=-S.bz,sp=cl(S.speed??400,250,900),period=cl(16/((bz/5)*(sp/400)),7,22),nT=3,psi=MD.psi,r0=MD.r0,Xx=-24;
  for(let k=0;k<nT;k++){const ph=((RM.matches?(.4+k*.21):t/1000/period+k/nT))%1;
    const tubeA=.75;
    if(ph<.2){const e=ph/.2;if(e>.75){const s=toS(r0,0);flash(s[0]+(Ex-E0.x),s[1]+(Ey-E0.y),(1-e)*4*(.6+.4*hl(3)),[255,211,107])}continue}
    if(ph<.62){const e=ease((ph-.2)/.42);
      for(const hemi of[1,-1]){const f=M.foot(lerp(77,84,e),lerp(1,-1,e)>0?1:-1,hemi,psi);const footLat=lerp(77,86,e),side=e<.45?1:-1;const ff=M.foot(side>0?lerp(77,89,e/.45):lerp(89,80,(e-.45)/.55),side,hemi,psi);
        const Xt=lerp(r0*.6,-45,e),zl=mpZ(Xt)*.62;
        const a2=[ff[0]*2.2,ff[1]*2.2],mx=(a2[0]+Xt)/2,mz=Math.min(mpZ(mx)*.9,(Math.abs(a2[1])+zl)/2*1.2);const pts=[ff,a2,[mx,hemi*mz],[Xt,hemi*zl],[Xt-3,hemi*(mpZ(Xt-3)+2)],[Xt-10,hemi*(mpZ(Xt-10)+7)]];
        strokeModel(catmull(pts,8),A(242,169,0,(.55+.35*hl(3))*Math.min(1,(1-e)*4+.2)),1.6+hl(3))}continue}
    if(ph<.74){const e=(ph-.62)/.12;
      for(const hemi of[1,-1]){const ff=M.foot(80,-1,hemi,psi);const zl=lerp(mpZ(-45)*.62,.4,e);const pts=[ff,[ff[0]*2.4,ff[1]*2.4],[-8,hemi*lerp(mpZ(-8)*.7,mpZ(-8)*.45,e)],[Xx,hemi*zl],[-45,hemi*lerp(mpZ(-45)*.62,.2,e)]];strokeModel(catmull(pts,8),A(242,169,0,.7+.25*hl(4)),1.6+hl(4))}
      if(e>.7){const z=-Xx*Math.tan(psi)*0+(8*Math.tan(psi));const s=toS(Xx,z);flash(s[0]+(Ex-E0.x),s[1]+(Ey-E0.y),(1-e)*3.3,[165,210,255])}
      continue}
    const e=ease((ph-.74)/.26);const L=lerp(-Xx,7,e),st=lerp(1.6,1,e);
    const pts=M.dipoleLine(L,-1,psi,Math.acos(Math.sqrt(1/L))*.999,st,50);
    strokeModel(pts,A(190,230,255,.85*(1-e*.7)),1.7);
    if(ph>.74&&!injected[k]){injected[k]=1;inject(12,true)}
    if(ph<.74)injected[k]=0}
}
const injected=[0,0,0];
/* gyrating particles: spiral along field lines (belt bounce + auroral precipitation) */
function polyAt(pl,s){const n=pl.length-1,f=cl(s,0,1)*n,i=Math.min(n-1,Math.floor(f)),k=f-i,a=pl[i],b=pl[i+1];return [lerp(a[0],b[0],k),lerp(a[1],b[1],k),b[0]-a[0],b[1]-a[1]]}
function inject(n,burst){if(!MD||!MD.auroraLine)return;for(let i=0;i<n;i++){const toN=rnd()<.5;gyro.push({kind:'aur',s:.5+(rnd()-.5)*.12,dir:toN?-1:1,v:(.16+rnd()*.12),ph:rnd()*TAU,life:1,b:burst})}}
function seedBelts(){if(!MD)return;for(let i=gyro.filter(g=>g.kind==='belt').length;i<(mob?10:18);i++){const inner=rnd()<.4;gyro.push({kind:'belt',inner,side:rnd()<.5?0:1,ph:rnd()*TAU,bp:rnd()*TAU,bw:.6+rnd()*.5,drift:rnd()*TAU})}}
function drawGyro(dt,t){
  if(!MD)return;seedBelts();
  const kp=S.kp??0;if(!RM.matches&&t>nextInject){inject(MD.south?3:1,false);nextInject=t+cl(2600-kp*230,600,2600)}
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
  if(MD.south){const s=toS(MD.r0,0);lab('DAYSIDE RECONNECTION',s[0]+ox,s[1]+oy-Rp*1.1-8,[255,211,107],.55+.4*hl(3))}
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
  ctx.save();ctx.translate(Ex-E0.x,Ey-E0.y);drawBoundaries(t);drawField(t);drawBelts(t);ctx.restore();
  drawIMF(t);drawWind(dt);drawDungey(t);
  ctx.globalCompositeOperation='source-over';shade();ctx.globalCompositeOperation='lighter';
  drawAurora(t);drawGyro(dt,t);
  ctx.globalCompositeOperation='source-over';drawAxes();drawL1();labels();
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
   case 3:return bz==null?'The direction of the Sun’s field (Bz) is unavailable right now.':bz<-0.5?'Bz points south, so the Sun’s field links up with Earth’s on the dayside, and the joined field lines peel back over the poles.':'Bz points north, so the shield stays mostly closed and calm, and the wind slides around it.';
   case 4:return 'The wind stretches Earth’s field into a long magnetotail. There, field lines reconnect and snap back toward Earth.';
   case 5:return 'Charged particles spiral along field lines into the auroral ovals. The Van Allen belts hold trapped particles closer in.'+(kp!=null?' Kp now: '+fmt(kp,2)+'.':'');
  }
}
function setStep(k,user){step=k;stepAt=performance.now();if(user)userStep=true;const host=document.getElementById('heroSteps');if(!host)return;host.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===k)));const p=document.getElementById('heroStepText');if(p){p.textContent=stepText(k);p.setAttribute('aria-live',user?'polite':'off')}if(RM.matches&&W)render(performance.now(),16)}
(function buildSteps(){const host=document.getElementById('heroSteps');if(!host)return;host.innerHTML=STEPS.map((s,i)=>'<button type="button" aria-pressed="'+(i===0)+'" data-k="'+i+'"><b>'+(i+1)+'</b> '+s+'</button>').join('');host.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>setStep(+b.dataset.k,true)))})();

function kick(){if(!raf&&visible()){if(RM.matches){if(W||layout())render(performance.now(),16)}else raf=requestAnimationFrame(frame)}}
new ResizeObserver(()=>{if(layout()){kick();if(RM.matches)render(performance.now(),16)}}).observe(stage);
new IntersectionObserver(()=>kick()).observe(hero);
new MutationObserver(kick).observe(panel,{attributes:true,attributeFilter:['class']});
document.addEventListener('visibilitychange',kick);let sc=0;addEventListener('scroll',()=>{if(!sc)sc=setTimeout(()=>{sc=0;kick()},120)},{passive:true});
RM.addEventListener?.('change',()=>{if(RM.matches){px=py=tpx=tpy=0}kick()});
hero.addEventListener('pointermove',e=>{if(RM.matches)return;const r=hero.getBoundingClientRect();tpx=((e.clientX-r.left)/r.width-.5)*2;tpy=((e.clientY-r.top)/r.height-.5)*2});
hero.addEventListener('pointerleave',()=>{tpx=tpy=0});
window.HiveHero={state:S,travelMin,TEST,windAtX,get model(){return MD?{live:MD.live,r0:MD.r0,alpha:MD.alpha,Dp:MD.Dp,Rbs:MD.Rbs,bowApprox:MD.bsApprox,mach:MD.Mach,psiDeg:MD.psi/D2R,decDeg:MD.dec/D2R,south:MD.south,at:MD.at.toISOString(),lines:MD.lines.length}:null},
  update(o){if(S.test&&TEST[S.test]){const t=TEST[S.test];o={...o,speed:t.speed,dens:t.dens,windHist:null,test:S.test}}Object.assign(S,o);if(W){MD=buildModel();screenGeometry();gyro=gyro.filter(g=>g.kind==='belt')}setStep(step,userStep);windNote();if(RM.matches&&W)render(performance.now(),16);else kick()}};
(function(){const q=new URLSearchParams(location.search).get('windtest');if(q&&TEST[q]){S.test=q;S.speed=TEST[q].speed;S.dens=TEST[q].dens}})();
setStep(0,false);
if(layout())kick();
})();
