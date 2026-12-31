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
const S={speed:null,dens:null,kp:null,xr:null,bz:null,bt:null,temp:null,windHist:null,bzHist:null,test:null};
const EXAMPLE={bz:-7.5,speed:560,dens:7.2}; // labeled example only; never used unless the visitor asks
let southHold=false,exampleOn=false,gustLift=false,reconT0=0;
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
function liveBzReady(){return exampleOn||S.bz!=null}
function bzMean(){
  if(exampleOn)return EXAMPLE.bz;
  const H=S.bzHist;if(H&&H.length){const last=H.slice(-8);return last.reduce((s,p)=>s+p.v,0)/last.length}
  return S.bz;
}
function southward(){
  if(!liveBzReady()){southHold=false;return false}
  const m=bzMean();if(m==null){southHold=false;return false}
  // Display choice only: recent Bz must stay southward before the drawing opens, and must leave that band before it closes, so near-zero values do not flicker.
  if(m<=-1.2)southHold=true;
  else if(m>=-0.3)southHold=false;
  return southHold;
}
function driveBz(){return exampleOn?EXAMPLE.bz:S.bz}
function driveSpeed(){return exampleOn?EXAMPLE.speed:(S.speed??400)}
// Southward motional electric field used here: E = v_sw * max(0, -Bz), in km/s·nT.
// Kan and Lee, 1979, Geophys. Res. Lett. 6, 577, doi:10.1029/GL006i007p00577, relate the reconnection electric field to magnetospheric energy coupling.
// This page uses the southward product above. It does not apply a published storm threshold.
function couplingER(){const bz=driveBz();if(bz==null&&!exampleOn)return 0;return Math.max(0,driveSpeed())*Math.max(0,-(driveBz()??0))}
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
  P=[];gyro=[];
  sizeWindBuf();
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
  const nx=MD.noseS[0],gx=ctx.createRadialGradient(nx,E0.y,2,nx,E0.y,(MD.noseS[0]-MD.bsNoseS[0])*3+20);const k=MD.live?cl(.22+(MD.Dp||1)*.12,.22,.7):.22;
  gx.addColorStop(0,A(255,225,160,.18*k));gx.addColorStop(.5,A(255,190,100,.06*k));gx.addColorStop(1,A(255,190,100,0));ctx.fillStyle=gx;ctx.beginPath();ctx.arc(nx,E0.y,(MD.noseS[0]-MD.bsNoseS[0])*3+20,0,TAU);ctx.fill();
  // The bow shock is named on its step. Elsewhere the wind itself shows the turn, so the outline does not lead.
  if(hl(1)){
    ctx.lineWidth=mob?1:1.3;ctx.strokeStyle=A(255,211,107,.28);ctx.stroke(MD.bsPathT);ctx.stroke(MD.bsPathB);
    ctx.setLineDash([4,8]);ctx.lineDashOffset=dash;ctx.lineWidth=1.1;ctx.strokeStyle=A(255,222,150,.42);ctx.stroke(MD.bsPathT);ctx.stroke(MD.bsPathB);ctx.setLineDash([]);
  }
  // magnetopause stays a thin guide so the wind remains the brighter part of the scene
  ctx.lineWidth=mob?.4:.7;ctx.strokeStyle=A(120,175,255,(mob?.004:.01)+.08*hl(2));ctx.stroke(MD.mpPathT);ctx.stroke(MD.mpPathB);
  ctx.lineWidth=(mob?.35:.5)+hl(2);ctx.strokeStyle=A(165,210,255,(mob?.045:.08)+.12*hl(2));ctx.stroke(MD.mpPathT);ctx.stroke(MD.mpPathB);
}
function drawField(t){
  // tail lobes faint fill
  const tg=ctx.createLinearGradient(E0.x+Rp,0,W,0);tg.addColorStop(0,A(130,180,255,0));tg.addColorStop(.3,A(130,180,255,.07+.06*hl(4)));tg.addColorStop(1,A(130,180,255,0));
  ctx.save();ctx.fillStyle=tg;const p=new Path2D();MD.mpN.forEach((q,i)=>{const s=toS(q[0],q[1]);i?p.lineTo(s[0],s[1]):p.moveTo(s[0],s[1])});[...MD.mpN].reverse().forEach(q=>{const s=toS(q[0],-q[1]);p.lineTo(s[0],s[1])});p.closePath();ctx.fill(p);ctx.restore();
  for(const l of MD.linePaths){
    let a=l.closed?(l.side>0?(mob?.2:.32):(mob?.2:.3)):(mob?.14:.2);const boost=(l.closed?0:hl(4)*.25)+(l.side<0?hl(4)*.15:0);
    if(southward()&&l.closed&&l.side>0)a*=.04;
    if(southward())a*=.72;
    ctx.lineWidth=l.closed?(mob?1.05:1.25):1;ctx.strokeStyle=A(165,210,255,a+boost);ctx.stroke(l.p)}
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
  const lift=(S.windHist&&S.windHist.length)?' Rises and dips are drawn stronger than the raw change, so a gust can be seen moving.':'';
  if(S.test){el.innerHTML=`<b>TEST VALUES</b> · ${TEST[S.test].label} wind at ${S.speed} km/s and ${S.dens} p/cm³. These numbers are not live. The glowing streams are an illustration.${lift}`;hero.dataset.windtest=S.test;
    const hw=document.getElementById('heroWind'),hs=document.getElementById('heroWindSub');if(hw)hw.textContent=S.speed+' km/s';if(hs)hs.textContent=`${S.dens} p/cm³ · TEST VALUES, not live`;
    return}
  delete hero.dataset.windtest;
  if(S.speed==null){el.textContent='The solar-wind feed is unavailable, so this scene shows a typical shape and is labeled as not live.';return}
  const m=travelMin(S.speed),mins=m<90?Math.round(m)+' minutes':(m/60).toFixed(1)+' hours';
  el.textContent=`This wind takes about ${mins} to reach Earth after the L1 sensors measure it. From the L1 marker to Earth, each part of the stream uses the measured speed and density for that place and time, so a rise or dip can travel toward Earth.${lift} Wind between the Sun and L1 is not measured in this feed, so that stretch is a smooth illustration.`;
}
function smoothstep(a,b,x){const t=cl((x-a)/Math.max(b-a,1e-6),0,1);return t*t*(3-2*t)}
function shieldHalf(x){
  if(!MD)return 0;
  const xi=Math.round(cl(x-(Ex-E0.x),0,W-1));
  return MD.hMP[xi]||0;
}
function flowPoint(u, seed, o){
  const x0=Math.max(-8,sun.x+sun.r*.18), x1=W+56, x=lerp(x0,x1,u);
  // Plasma leaves the Sun in a spreading fan. Each wisp keeps its own uneven path.
  const spread=(.16+.84*Math.pow(u,.7))*H*(mob?.54:.46);
  const drift=RM.matches?0:T*.00016;
  const wob=Math.sin(seed*11.1+u*2.8+drift)*H*.24+Math.sin(seed*3.7+u*1.35+drift*1.6)*H*.16+Math.sin(seed*19.4+u*4.4+drift*.7)*H*.09;
  let y=E0.y+(seed*2-1)*spread+wob*(.55+.45*u);
  o.sheath=false;o.defl=0;o.slow=1;
  if(MD){
    const nose=MD.bsNoseS[0]+(Ex-E0.x);
    const mp=shieldHalf(x);
    // Slow and thicken in the sheath, then slide around the magnetopause. Each lane keeps its own clearance.
    const sheath=smoothstep(nose-Rp*3.4, nose+Rp*.4, x);
    const flank=smoothstep(nose-Rp*.6, Ex+Rp*1.6, x);
    if(sheath>.01){
      const side=y>=Ey?1:-1;
      let gap=Math.abs(y-Ey);
      const room=Math.max(mp, Rp*1.05)+Rp*(.42+1.15*Math.abs(seed-.5));
      if(gap<room){
        // Ease outward. Each wisp keeps its own clearance, so the turn does not collapse into two rails.
        const push=.46*Math.max(sheath*.4, flank)*Math.pow(1-gap/room, 1.35);
        const ny=Ey+side*lerp(gap, room, push);
        o.defl=Math.abs(ny-y); y=ny; gap=Math.abs(y-Ey);
        o.sheath=push>.05;
        o.slow=1-.32*push;
      }else if(flank>.05){
        y=Ey+side*(gap+flank*Rp*.12*Math.sin(seed*8+u*3));
      }
    }
  }
  o.x=x;o.y=y;return o;
}
function gustAt(x, baseSp, baseDn){
  const loc=windAtX(x), sp=cl(loc.speed,200,1000), dn=cl(loc.dens??baseDn,.4,40);
  const rawS=(sp-baseSp)/Math.max(baseSp,1), rawD=(dn-baseDn)/Math.max(baseDn,.4);
  const lift=2.6; // drawn stronger than the measured change; the caption says so
  if(Math.abs(rawS)>.015||Math.abs(rawD)>.04)gustLift=true;
  return {sp,dens:dn,measured:loc.measured,kS:1+lift*rawS,kD:1+lift*.7*rawD};
}
function windTint(fast){
  // Slow wind stays amber. Fast wind runs longer and lighter, and stays short of white.
  return [Math.round(214+28*fast), Math.round(126+78*fast), Math.round(26+78*fast)];
}
function makeWisp(rgb){
  const c=document.createElement('canvas');c.width=160;c.height=80;
  const g=c.getContext('2d'),grd=g.createRadialGradient(80,40,1,80,40,74);
  grd.addColorStop(0,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',.95)');
  grd.addColorStop(.28,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',.48)');
  grd.addColorStop(.62,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',.16)');
  grd.addColorStop(1,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',0)');
  g.fillStyle=grd;g.beginPath();g.ellipse(80,40,74,30,0,0,TAU);g.fill();
  return c;
}
function makeStreak(rgb){
  const c=document.createElement('canvas');c.width=192;c.height=40;
  const g=c.getContext('2d');
  const grd=g.createLinearGradient(0,20,192,20);
  grd.addColorStop(0,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',0)');
  grd.addColorStop(.22,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',.18)');
  grd.addColorStop(.62,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',.72)');
  grd.addColorStop(.86,'rgba('+Math.min(255,rgb[0]+16)+','+Math.min(255,rgb[1]+18)+','+Math.min(255,rgb[2]+12)+',.95)');
  grd.addColorStop(1,'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',0)');
  g.fillStyle=grd;g.beginPath();g.ellipse(96,20,92,16,0,0,TAU);g.fill();
  return c;
}
const WISP=[makeWisp([214,128,28]),makeWisp([232,168,58]),makeWisp([240,196,92])];
const STREAK=[makeStreak([214,128,28]),makeStreak([236,176,64]),makeStreak([246,214,120])];
function wispSprite(fast){return fast<.34?WISP[0]:fast<.7?WISP[1]:WISP[2]}
function streakSprite(fast){return fast<.34?STREAK[0]:fast<.7?STREAK[1]:STREAK[2]}
function laneSeed(i,n){
  // Uneven lanes. Spacing changes along the fan so the streams do not line up as rails.
  const u=(i+.5)/n;
  return cl(u+Math.sin(i*2.73)*.16+Math.sin(i*1.17+1.4)*.09,.05,.95);
}
function sampleLane(seed, steps, o){
  const pts=[], driftT=RM.matches?0:T*.00012;
  for(let s=0;s<=steps;s++){
    const u=s/steps;
    const lane=cl(seed+Math.sin(seed*9.4+u*2.2+driftT)*.11+Math.sin(seed*3.3+u*1.1+driftT*1.4)*.07,.02,.98);
    flowPoint(u, lane, o);
    pts.push({x:o.x,y:o.y,sheath:!!o.sheath,slow:o.slow||1,u});
  }
  return pts;
}
function alongLane(pts,u){
  const f=cl(u,0,.999)*(pts.length-1), i=Math.min(pts.length-2,Math.floor(f)), k=f-i;
  const a=pts[i], b=pts[i+1];
  return {x:lerp(a.x,b.x,k), y:lerp(a.y,b.y,k), ang:Math.atan2(b.y-a.y,b.x-a.x), sheath:a.sheath||b.sheath, slow:lerp(a.slow,b.slow,k)};
}
const windBuf=document.createElement('canvas'), windTmp=document.createElement('canvas');
const windCtx=windBuf.getContext('2d'), windTmpCtx=windTmp.getContext('2d');
let windScale=.55;
function sizeWindBuf(){
  windScale=mob?.68:.5;
  const bw=Math.max(2,Math.round(W*windScale)), bh=Math.max(2,Math.round(H*windScale));
  if(windBuf.width!==bw||windBuf.height!==bh){windBuf.width=bw;windBuf.height=bh;windTmp.width=bw;windTmp.height=bh}
}
function paintBlob(g, x, y, ang, len, wid, fast, a, soft){
  if(a<=.012||len<2)return;
  const s=windScale;
  g.save();
  g.translate(x*s, y*s);
  g.rotate(ang);
  g.globalAlpha=Math.min(soft?.72:.86, a);
  g.drawImage(soft?wispSprite(fast):streakSprite(fast), -len*s*.5, -wid*s*.5, len*s, wid*s);
  g.restore();
}
function drawWind(dt){
  const live=S.speed!=null, baseSp=live?cl(S.speed,200,1000):400, dens0=S.dens??4;
  const fast0=cl((baseSp-280)/520,0,1), thick0=cl(dens0/12,.32,1.55);
  const o={}, base=live?1:.62;
  // Fast and dense wind is drawn fuller, then held back so filaments stay separate and never wash to white.
  const load=1+Math.max(0,thick0-.9)*.45+Math.max(0,fast0-.6)*.18;
  const phone=mob?1.35:1.15;
  const focus=exampleOn||step===3;
  gustLift=false;
  sizeWindBuf();
  const g=windTmpCtx;
  g.setTransform(1,0,0,1,0,0);
  g.clearRect(0,0,windTmp.width,windTmp.height);
  g.globalCompositeOperation='source-over';
  g.globalAlpha=1;
  const clock=RM.matches?0:T/1000;
  // Soft overlapping wisps follow each curved path. Brightness travels with the flow, so the stream reads as plasma rather than a rail.
  const streams=Math.round((mob?16:18)*(.96+.16*Math.min(thick0,1.4)));
  const steps=mob?30:38;
  for(let i=0;i<streams;i++){
    const seed=laneSeed(i, streams);
    const pts=sampleLane(seed, steps, o);
    const depth=.5+.5*((i*5)%7)/6;
    const pace=(.05+.13*fast0)*(.62+.55*((i*5)%4)/3);
    const travel=RM.matches?(i*.31):(clock*pace+i*.37);
    const stride=2;
    for(let s=0;s<pts.length-1;s+=stride){
      const p=pts[s], q=pts[Math.min(pts.length-1,s+stride)];
      const u=(p.u+q.u)*.5;
      const loc=gustAt((p.x+q.x)*.5, baseSp, dens0);
      const f=cl((loc.sp-280)/520,0,1), th=cl(loc.dens/12,.28,1.55);
      const gust=cl((loc.kS+loc.kD)/2,.78,1.28);
      const fade=Math.min(1,u*3.2)*Math.min(1,(1.06-u)*2.1);
      // Keep the dim part of the stream visible, and shift each lane's crest so the bright spots do not line up as bars.
      const wave=.58+.42*Math.pow(.5+.5*Math.sin((u-travel)*Math.PI*2*(1.7+seed*1.4)+seed*6),1.15);
      const sheath=(p.sheath||q.sheath)?1.14:1;
      const ang=Math.atan2(q.y-p.y,q.x-p.x);
      const span=Math.hypot(q.x-p.x,q.y-p.y);
      const len=Math.max(span*1.7,(mob?26:30)*(.9+.5*f))*sheath;
      const wid=(mob?18:19)*(.85+.5*th)*sheath*(.86+.22*depth)*(.94+.16*wave);
      const a=base*phone*depth*(mob?.36:.3)*(.62+.38*wave)*(.68+.32*f)*(.7+.3*th)*gust*fade/load*(exampleOn?.34:focus?.62:1);
      const nx=-Math.sin(ang), ny=Math.cos(ang);
      const drift=RM.matches?0:clock*.28;
      const side=Math.sin(seed*13+u*5+drift)*(mob?2.2:3.1);
      const x=(p.x+q.x)*.5+nx*side, y=(p.y+q.y)*.5+ny*side;
      paintBlob(g, x, y, ang, len, wid, f, a, wave<.78);
    }
  }
  windCtx.setTransform(1,0,0,1,0,0);
  windCtx.clearRect(0,0,windBuf.width,windBuf.height);
  windCtx.filter=mob?'blur(1.15px)':'blur(1.25px)';
  windCtx.drawImage(windTmp,0,0);
  windCtx.filter='none';
  ctx.save();
  // Light adds, so the streams glow. The cap keeps fast, dense wind from washing to white.
  ctx.globalCompositeOperation='lighter';
  const cap=fast0>.72&&thick0>1.15?.7:.9;
  ctx.globalAlpha=cap;
  ctx.drawImage(windBuf,0,0,W,H);
  ctx.globalAlpha=1;
  if(MD){
    const cavity=ctx.createRadialGradient(Ex,Ey,Rp*1.02,Ex,Ey,Rp*(mob?1.7:2.0));
    cavity.addColorStop(0,'rgba(4,7,14,.22)');
    cavity.addColorStop(.7,'rgba(4,7,14,.06)');
    cavity.addColorStop(1,'rgba(4,7,14,0)');
    ctx.fillStyle=cavity;ctx.beginPath();ctx.arc(Ex,Ey,Rp*(mob?1.7:2.0),0,TAU);ctx.fill();
  }
  ctx.restore();
  if(gustLift!==drawWind.noted){drawWind.noted=gustLift;windNote()}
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
  ctx.lineWidth=1.1;
  for(let i=0;i<n;i++){
    const ph=((RM.matches?.5:t/1000/period)+i/n)%1;
    const nose=MD?MD.noseS[0]+(Ex-E0.x):W;
    const x=lerp(sun.x+sun.r*.9, south?nose-4:W+20, ph); if(x>W)continue;
    const xi=Math.round(x-(Ex-E0.x)); const h=MD&&xi>=0&&xi<=W?MD.hMP[xi]:0;
    const fade=Math.min(1,ph*6)*Math.min(1,(1-ph)*6)*(.2+.8*hl(0)+.25*hl(3));
    ctx.strokeStyle=A(255,211,107,.28*fade); ctx.beginPath();
    for(let k=0;k<=40;k++){const y0=lerp(-10,H+10,k/40),dy=y0-Ey;let y=y0,xx=x;if(h>0){const g=1/(1+(dy/(1.6*h))**2);y=Ey+Math.sign(dy||1)*Math.sqrt(dy*dy+h*h*g);xx=x-(h*g*.25)}k?ctx.lineTo(xx,y):ctx.moveTo(xx,y)}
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
      strokeModel(quadPts([x,2.7],[Math.min(x,r0+.02),0],[x,-2.7],18),A(255,220,120,1),lw+.85);
      softGlow(nx,ny,glow*(.28+.62*u)*(focus?1:.82),[255,211,107]);
      continue;
    }
    if(ph<.32){
      const u=ease((ph-.14)/.18);
      for(const hemi of[1,-1]){
        const pole=polePoint(hemi,psi);
        const tip=[lerp(r0,pole[0],u),lerp(0,pole[1],u)];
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
        const tip=[lerp(pole[0],Xx,e),lerp(pole[1],hemi*lobe,e)];
        strokeModel(tailLine(hemi,tip,psi,false),A(242,169,0,.9+.08*hl(3)),lw);
      }
      continue;
    }
    if(ph<.80){
      const e=ease((ph-.64)/.16);
      for(const hemi of[1,-1]){
        const tip=[Xx,hemi*lerp(lobe,.04,e)];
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
  ctx.globalCompositeOperation='source-over';
  ctx.save();ctx.translate(Ex-E0.x,Ey-E0.y);drawBoundaries(t);ctx.restore();
  drawWind(dt);
  ctx.save();ctx.translate(Ex-E0.x,Ey-E0.y);drawField(t);drawBelts(t);ctx.restore();
  drawIMF(t);drawDungey(t);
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
   case 4:return southward()?'The wind stretches Earth’s field into a long magnetotail. In this illustration, open lines pinch and reconnect there, a closed line snaps back toward Earth, and a plasmoid heads down the tail. Tail reconnection is not measured by this feed, and the timing is shortened for viewing.':'The wind stretches Earth’s field into a long magnetotail. With Bz not southward, the drawing keeps Earth’s dayside lines closed.';
   case 5:return 'Charged particles spiral along field lines into the auroral ovals. The Van Allen belts hold trapped particles closer in.'+(kp!=null?' Kp now: '+fmt(kp,2)+'.':'');
  }
}
function reconStepText(){
  if(exampleOn)return 'EXAMPLE · NOT LIVE. This shows southward reconnection: dayside lines break and join, open lines sweep over the poles, then the tail snaps a closed line back toward Earth. Bz in the example is not the live reading.';
  if(S.bz==null)return 'The direction of the Sun’s field (Bz) is unavailable right now, so no live reconnection is shown.';
  const m=bzMean(), shown=m==null?S.bz:m;
  if(southward())return 'Measured Bz is southward ('+(shown>0?'+':'')+fmt(shown,1)+' nT). In this illustration the Sun’s field meets Earth’s on the dayside, the lines break and join, and the open lines peel back over the poles. The place and shape of the break are a model drawing, not a measurement. The pace follows speed times southward Bz, the southward part of the solar-wind electric field. Kan and Lee 1979 relate that reconnection field to energy coupling. No storm threshold is applied.';
  if(S.bz<0)return 'Live Bz is only slightly southward right now ('+fmt(S.bz,1)+' nT), so the drawing keeps Earth’s field closed until the recent field stays southward. You can show a labeled example.';
  return 'Live Bz is not southward right now ('+(S.bz>0?'+':'')+fmt(S.bz,1)+' nT), so the drawing keeps Earth’s field closed and the wind slides around the shield. You can show a labeled example.';
}
function syncExampleButton(){
  const host=document.getElementById('heroSteps');if(!host)return;
  let btn=document.getElementById('heroExample');
  const need=step===3&&!exampleOn&&!southward();
  if(!need){if(btn)btn.hidden=true;return}
  if(!btn){btn=document.createElement('button');btn.type='button';btn.id='heroExample';btn.textContent='Show example';btn.addEventListener('click',()=>setExample(true));host.parentElement.appendChild(btn)}
  btn.hidden=false;btn.textContent=S.bz==null?'Show example':'Show example';
}
function reconPhaseName(ph){
  return ph<.14?'Dayside lines meet':ph<.32?'Lines break and join':ph<.64?'Open lines sweep over the poles':ph<.80?'Tail lines pinch':'Closed line snaps back';
}
function syncExampleBanner(){
  const el=document.getElementById('heroExampleBanner');if(!el)return;
  if(!exampleOn){el.hidden=true;return}
  el.hidden=false;
  el.textContent='EXAMPLE · NOT LIVE · '+reconPhaseName(reconPhase(performance.now()));
}
function setExample(on){
  exampleOn=!!on;userStep=true;step=3;
  if(exampleOn){southHold=true;reconT0=performance.now()}
  else southHold=false;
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
function setStep(k,user){step=k;stepAt=performance.now();if(user)userStep=true;if(k!==3&&exampleOn){exampleOn=false;southHold=false;const stop=document.getElementById('heroExampleStop');if(stop)stop.hidden=true}const host=document.getElementById('heroSteps');if(!host)return;host.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===k)));const on=host.querySelector('button[aria-pressed="true"]');if(on&&on.scrollIntoView)on.scrollIntoView({inline:'nearest',block:'nearest'});const p=document.getElementById('heroStepText');if(p){p.textContent=stepText(k);p.setAttribute('aria-live',user?'polite':'off')}syncExampleButton();if(RM.matches&&W)render(performance.now(),16)}
(function buildSteps(){const host=document.getElementById('heroSteps');if(!host)return;host.innerHTML=STEPS.map((s,i)=>'<button type="button" aria-pressed="'+(i===0)+'" data-k="'+i+'"><b>'+(i+1)+'</b> '+s+'</button>').join('');host.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>setStep(+b.dataset.k,true)))})();

function kick(){if(!raf&&visible()){if(RM.matches){if(W||layout())render(performance.now(),16)}else raf=requestAnimationFrame(frame)}}
new ResizeObserver(()=>{if(layout()){kick();if(RM.matches)render(performance.now(),16)}}).observe(stage);
new IntersectionObserver(()=>kick()).observe(hero);
new MutationObserver(kick).observe(panel,{attributes:true,attributeFilter:['class']});
document.addEventListener('visibilitychange',kick);let sc=0;addEventListener('scroll',()=>{if(!sc)sc=setTimeout(()=>{sc=0;kick()},120)},{passive:true});
RM.addEventListener?.('change',()=>{if(RM.matches){px=py=tpx=tpy=0}kick()});
hero.addEventListener('pointermove',e=>{if(RM.matches)return;const r=hero.getBoundingClientRect();tpx=((e.clientX-r.left)/r.width-.5)*2;tpy=((e.clientY-r.top)/r.height-.5)*2});
hero.addEventListener('pointerleave',()=>{tpx=tpy=0});
window.HiveHero={state:S,travelMin,TEST,windAtX,couplingER,southward,setExample,get example(){return exampleOn},get phase(){return reconPhase(performance.now())},get model(){return MD?{live:MD.live,r0:MD.r0,alpha:MD.alpha,Dp:MD.Dp,Rbs:MD.Rbs,bowApprox:MD.bsApprox,mach:MD.Mach,psiDeg:MD.psi/D2R,decDeg:MD.dec/D2R,south:southward(),example:exampleOn,bz:S.bz,at:MD.at.toISOString(),lines:MD.lines.length}:null},
  update(o){if(S.test&&TEST[S.test]){const t=TEST[S.test];o={...o,speed:t.speed,dens:t.dens,windHist:null,test:S.test}}Object.assign(S,o);if(!exampleOn)southward();if(W){MD=buildModel();screenGeometry();gyro=gyro.filter(g=>g.kind==='belt')}setStep(step,userStep);windNote();if(RM.matches&&W)render(performance.now(),16);else kick()}};
(function(){const q=new URLSearchParams(location.search).get('windtest');if(q&&TEST[q]){S.test=q;S.speed=TEST[q].speed;S.dens=TEST[q].dens}})();
setStep(0,false);
if(layout())kick();
})();
