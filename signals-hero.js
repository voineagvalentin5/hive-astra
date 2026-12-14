/* Hive Astra · Live Signals hero: Sun to Earth solar-wind flow (canvas).
   Drawing is an ILLUSTRATION (not to scale). It is driven only by live numbers passed to HiveHero.update():
   wind speed + density (particle speed and count, magnetopause stand-off), Kp (aurora size/glow, polar funnel),
   Bz (polar funnel strength), X-ray flux (corona brightness, CME pulses). Missing value => no pretend data. */
(()=>{
'use strict';
const stage=document.getElementById('heroStage'),cv=document.getElementById('heroCanvas'),hero=document.getElementById('sunEarthHero'),panel=document.getElementById('signalsPanel');
if(!stage||!cv||!hero)return;
const ctx=cv.getContext('2d');
const RM=matchMedia('(prefers-reduced-motion: reduce)');
const sunEl=stage.querySelector('.hero-sun'),earthEl=stage.querySelector('.hero-earth');
const S={speed:null,dens:null,kp:null,xr:null,bz:null};
const rnd=Math.random,TAU=Math.PI*2,cl=(v,a,b)=>Math.max(a,Math.min(b,v));
let W=0,H=0,dpr=1,mob=false,sun={x:0,y:0,r:1},earth={x:0,y:0,r:1},l1x=0;
let P=[],FN=[],stars=[],cmes=[],raf=0,last=0,T=0,px=0,py=0,tpx=0,tpy=0,corona=.55,nextCme=0,pulse=0;
const ray=document.createElement('canvas');ray.width=256;ray.height=48;
(function(){const g=ray.getContext('2d'),gr=g.createLinearGradient(0,0,256,0);gr.addColorStop(0,'rgba(255,205,100,.9)');gr.addColorStop(.35,'rgba(242,169,0,.35)');gr.addColorStop(1,'rgba(200,118,0,0)');g.fillStyle=gr;g.beginPath();g.moveTo(0,24-22);g.lineTo(256,24-2);g.lineTo(256,24+2);g.lineTo(0,24+22);g.closePath();g.fill()})();
let inView=true;
const onScreen=()=>{const r=hero.getBoundingClientRect();return r.width>0&&r.bottom>0&&r.top<innerHeight};
const visible=()=>panel&&!panel.classList.contains('hidden')&&!document.hidden&&onScreen();

/* ---- geometry ---- */
function layout(){
  const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return false;
  W=w;H=h;dpr=Math.min(window.devicePixelRatio||1,1.5);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);cv.style.width=W+'px';cv.style.height=H+'px';
  mob=W<640;
  const Rs=H*(mob?.5:.53),Re=H*(mob?.165:.2);
  sun={x:Rs*(mob?-.1:.1),y:H/2,r:Rs};earth={x:W-Re*(mob?1.5:2.0)-(mob?6:14),y:H/2,r:Re};
  const nose=earth.x-Re*2.3;l1x=sun.x+sun.r+(nose-(sun.x+sun.r))*.74;
  hero.style.setProperty('--l1x',Math.round(l1x)+'px');
  const D=sun.r/.435;Object.assign(sunEl.style,{width:D+'px',height:D+'px',left:(sun.x-D/2)+'px',top:(sun.y-D/2)+'px'});
  const E=Re*2;Object.assign(earthEl.style,{width:E+'px',height:E+'px',left:(earth.x-Re)+'px',top:(earth.y-Re)+'px'});
  stars=[];const n=Math.round(W*H/2400);for(let i=0;i<n;i++){const x=rnd()*W,y=rnd()*H;if(Math.hypot(x-sun.x,y-sun.y)<sun.r*1.02||Math.hypot(x-earth.x,y-earth.y)<Re*1.05)continue;stars.push({x,y,r:rnd()*1.1+.25,p:rnd()*TAU,s:.4+rnd()*1.2,z:rnd()})}
  const N=mob?210:500;P=Array.from({length:N},()=>spawn({},true));
  FN=Array.from({length:70},()=>({s:rnd(),side:rnd()<.5?-1:1,k:.8+rnd()*.5,j:rnd()}));
  cmes=[];nextCme=T+3000;
  return true;
}
function spawn(p,init){
  const thMax=Math.asin(cl((H*.5+H*.06)/sun.r,0,.93));
  const u=rnd()*2-1,th=u*thMax*.97,r0=sun.r*(.9+.08*rnd());
  const x0=sun.x+Math.cos(th)*r0,y0=sun.y+Math.sin(th)*r0;
  const lane=u*.82+(rnd()-.5)*.3;let ty=earth.y+lane*H*.58;
  if(Math.abs(ty-earth.y)<16)ty=earth.y+(ty>=earth.y?1:-1)*16;
  const xe=W+30,dx=xe-x0;
  p.x0=x0;p.y0=y0;p.x1=x0+Math.cos(th)*dx*.3;p.y1=y0+Math.sin(th)*dx*.3;p.x2=x0+dx*.6;p.y2=ty;p.x3=xe;p.y3=ty;
  p.bend=-(rnd()*.4+.8)*H*.07;p.k=.85+rnd()*.3;p.side=ty>=earth.y?1:-1;p.w=.55+rnd()*.45;p.s=init?rnd():0;p.i=P.length;return p;
}
/* shape of the bow shock / magnetopause at standoff R: half-height as a function of dx from Earth's centre */
const hOf=(dx,R)=>dx<-R*1.05?0:dx<0?R*Math.sqrt(Math.max(0,1-(dx/(R*1.05))**2)):R*(1+Math.min(dx,R*5)*.07);
let Rm=1,Rb=1,pres=1,Ex=0,Ey=0;
function shape(){
  const v=S.speed??400,n=S.dens??4;pres=cl((n*v*v)/(4*400*400),.25,6);
  Rm=earth.r*cl(1.55*Math.pow(pres,-1/6),1.2,1.95);Rb=Rm*1.32;
}
const pt=(p,s,o)=>{const m=1-s,a=m*m*m,b=3*m*m*s,c=3*m*s*s,d=s*s*s;let x=a*p.x0+b*p.x1+c*p.x2+d*p.x3,y=a*p.y0+b*p.y1+c*p.y2+d*p.y3;y+=p.bend*6.75*s*(1-s)*(1-s);
  const dx=x-Ex,dy=y-Ey,h=hOf(dx,Rb);o.defl=0;
  if(h>0){const g=1/(1+(dy/(3*h))**2),ay=Math.abs(dy),ny=Ey+p.side*Math.sqrt(ay*ay+h*h*g);o.defl=Math.abs(ny-y);y=ny}
  o.x=x;o.y=y;return o};

/* ---- drawing ---- */
const A=(r,g,b,a)=>'rgba('+r+','+g+','+b+','+a.toFixed(3)+')';
function drawStars(t){for(const s of stars){const a=(RM.matches?.5:.3+.5*(.5+.5*Math.sin(t*.001*s.s+s.p)))*(.35+.65*s.z);ctx.fillStyle=A(255,244,220,a);ctx.beginPath();ctx.arc(s.x+px*(2+s.z*5),s.y+py*(1+s.z*3),s.r,0,TAU);ctx.fill()}}
function drawSun(t){
  const sx=sun.x-px*4,sy=sun.y-py*3,R=sun.r,I=corona;
  const g=ctx.createRadialGradient(sx,sy,R*.9,sx,sy,R*2.3);
  g.addColorStop(0,A(255,205,100,.55*I));g.addColorStop(.12,A(242,169,0,.34*I));g.addColorStop(.4,A(200,118,0,.12*I));g.addColorStop(1,A(200,118,0,0));
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(sx,sy,R*2.3,0,TAU);ctx.fill();
  // soft animated rays
  const n=mob?22:38;
  for(let i=0;i<n;i++){const a=-1.75+3.5*(i/(n-1))+Math.sin(i*12.9)*.03;const ph=i*1.7,len=R*(.45+.5*(.5+.5*Math.sin(t*.0006+ph)))*(.7+.5*I);const al=(.16+.16*(.5+.5*Math.sin(t*.0009+ph*1.3)))*(.5+.6*I);
    ctx.save();ctx.translate(sx,sy);ctx.rotate(a);ctx.globalAlpha=cl(al,0,.6);ctx.drawImage(ray,R*.93,-R*.05*(1+(i%3)*.5),len,R*.1*(1+(i%3)*.5));ctx.restore()}
  ctx.globalAlpha=1;
}
function drawGuides(){
  ctx.lineWidth=1;const n=mob?7:11;
  for(let i=0;i<n;i++){const u=(i/(n-1))*2-1;const p={};const th=u*Math.asin(cl((H*.5+H*.06)/sun.r,0,.93))*.97;
    const x0=sun.x+Math.cos(th)*sun.r,y0=sun.y+Math.sin(th)*sun.r,ty0=earth.y+u*.82*H*.58,ty=Math.abs(ty0-earth.y)<16?earth.y+(i%2?16:-16):ty0,xe=W+30,dx=xe-x0;
    Object.assign(p,{x0,y0,x1:x0+Math.cos(th)*dx*.3,y1:y0+Math.sin(th)*dx*.3,x2:x0+dx*.6,y2:ty,x3:xe,y3:ty,bend:-H*.07,side:ty>=earth.y?1:-1});
    const o={};ctx.beginPath();for(let k=0;k<=60;k++){pt(p,k/60,o);k?ctx.lineTo(o.x,o.y):ctx.moveTo(o.x,o.y)}
    const g=ctx.createLinearGradient(x0,0,xe,0);g.addColorStop(0,A(255,211,107,.0));g.addColorStop(.2,A(255,211,107,.22));g.addColorStop(.8,A(255,211,107,.14));g.addColorStop(1,A(255,211,107,0));ctx.strokeStyle=g;ctx.stroke()}
}
function curve(R,dir,len,steps){const pts=[],n1=Math.round(steps*.6),n2=steps-n1;for(let k=0;k<=n1;k++){const dx=-R*1.05*(1-k/n1);pts.push([Ex+dx,Ey+dir*hOf(dx,R)])}for(let k=1;k<=n2;k++){const dx=len*(k/n2);pts.push([Ex+dx,Ey+dir*hOf(dx,R)])}return pts}
function stroke(pts,close){ctx.beginPath();pts.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));if(close)ctx.closePath();ctx.stroke()}
function drawMagneto(t){
  const Re=earth.r,tail=W-Ex;
  // magnetotail cone
  const top=[],bot=[];for(let k=0;k<=30;k++){const dx=(tail)*(k/30);const h=Rm*(1+.07*Math.min(dx,Rm*5)/Rm);top.push([Ex+dx,Ey-h]);bot.push([Ex+dx,Ey+h])}
  const tg=ctx.createLinearGradient(Ex,0,W,0);{const e=cl(Re*1.15/(W-Ex),0,.5);tg.addColorStop(0,A(130,180,255,0));tg.addColorStop(e,A(130,180,255,.11));tg.addColorStop(.6,A(130,180,255,.06));tg.addColorStop(1,A(130,180,255,0))}
  ctx.save();ctx.beginPath();ctx.rect(0,0,W,H);ctx.arc(Ex,Ey,Re*1.02,0,TAU);ctx.clip('evenodd');ctx.fillStyle=tg;ctx.beginPath();top.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));bot.reverse().forEach(q=>ctx.lineTo(q[0],q[1]));ctx.closePath();ctx.fill();ctx.restore();
  // tail field lines + plasma sheet
  ctx.lineWidth=1.1;ctx.setLineDash([4,7]);ctx.lineDashOffset=RM.matches?0:-(t*.012)%11;
  for(const sg of[-1,1])for(const f of[.85,1.2]){ctx.strokeStyle=A(150,200,255,.34);ctx.beginPath();ctx.moveTo(Ex+Re*.12,Ey+sg*Re*.96);ctx.bezierCurveTo(Ex+Rb*1.4,Ey+sg*Rm*1.15*f,Ex+tail*.45,Ey+sg*Rm*1.3*f,W+20,Ey+sg*Rm*1.2*f);ctx.stroke()}
  ctx.strokeStyle=A(150,200,255,.3);ctx.beginPath();ctx.moveTo(Ex+Re,Ey);ctx.lineTo(W+20,Ey);ctx.stroke();ctx.setLineDash([]);
  // dipole loops
  ctx.lineWidth=1;for(const L of[1.5,2.1]){for(const side of[-1,1]){ctx.strokeStyle=A(150,200,255,side<0?.2:.26);ctx.beginPath();for(let k=0;k<=40;k++){const lam=-1.1+2.2*(k/40),r=Re*L*Math.cos(lam)**2;if(r<Re*.98)continue;const stretch=side>0?1.45:.8;const x=Ex+side*r*Math.cos(lam)*stretch,y=Ey+r*Math.sin(lam);ctx.lineTo(x,y)}ctx.stroke()}}
  // compression glow at the nose (brighter when the wind pushes harder)
  const gx=Ex-Rb,gg=ctx.createRadialGradient(gx,Ey,2,gx,Ey,Rb*1.1);const k=cl(.3+pres*.35,.3,1);gg.addColorStop(0,A(255,230,170,.42*k));gg.addColorStop(.5,A(255,200,110,.14*k));gg.addColorStop(1,A(255,200,110,0));
  ctx.fillStyle=gg;ctx.beginPath();ctx.arc(gx,Ey,Rb*1.1,0,TAU);ctx.fill();
  // bow shock (dashed honey) and magnetopause (blue)
  const bs=[curve(Rb,-1,Re*7,70),curve(Rb,1,Re*7,70)];
  ctx.lineWidth=7;ctx.strokeStyle=A(255,211,107,.07);bs.forEach(c=>stroke(c));
  ctx.lineWidth=1.6;ctx.setLineDash([6,5]);ctx.lineDashOffset=RM.matches?0:-(t*.02)%11;ctx.strokeStyle=A(255,222,150,.7);bs.forEach(c=>stroke(c));ctx.setLineDash([]);
  const mp=[curve(Rm,-1,Re*5,60),curve(Rm,1,Re*5,60)];
  ctx.lineWidth=8;ctx.strokeStyle=A(120,175,255,.10);mp.forEach(c=>stroke(c));ctx.lineWidth=1.8;ctx.strokeStyle=A(165,210,255,.85);mp.forEach(c=>stroke(c));
  if(!mob){ctx.font='600 9.5px Inter, sans-serif';ctx.letterSpacing='1.6px';ctx.fillStyle=A(255,222,150,.7);ctx.textAlign='right';ctx.fillText('BOW SHOCK',Ex-Rb*1.0-6,Ey-Rb*.62);ctx.fillStyle=A(165,210,255,.8);ctx.fillText('MAGNETOPAUSE',Ex-Rm*.5-4,Ey+Rm*1.0+16);ctx.fillStyle=A(150,200,255,.6);ctx.textAlign='left';ctx.fillText('MAGNETOTAIL',Math.min(W-92,Ex+Rb*2.2),Ey-Rm*1.2-8);ctx.letterSpacing='0px'}
}
function drawL1(){
  ctx.save();ctx.setLineDash([3,6]);ctx.strokeStyle=A(255,211,107,.35);ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(l1x,H*.1);ctx.lineTo(l1x,H*.9);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle=A(255,211,107,.9);ctx.beginPath();ctx.arc(l1x,H*.5,3.2,0,TAU);ctx.fill();ctx.strokeStyle=A(255,211,107,.5);ctx.beginPath();ctx.arc(l1x,H*.5,7,0,TAU);ctx.stroke();
  ctx.font='600 9.5px Inter, sans-serif';ctx.letterSpacing='1.6px';ctx.fillStyle=A(255,211,107,.75);ctx.textAlign='center';ctx.fillText(mob?'L1':'L1 · WIND SENSORS',l1x,H-16);ctx.letterSpacing='0px';ctx.restore();
}
function drawParticles(dt){
  const v=S.speed,live=v!=null,sp=live?cl(v,200,1000):400;
  const act=Math.floor(P.length*cl(.5+(S.dens??4)/20,.5,1));
  const rate=(sp/400)/(mob?4.6:7)*dt/1000,ds=(sp/400)*(mob?.05:.04)+.012;
  const buckets=[[[],[],[],[]],[[],[],[],[]]],o={},o2={};
  const base=live?1:.35;
  for(let i=0;i<act;i++){const p=P[i];if(!RM.matches){p.s+=rate*p.k;if(p.s>=1)spawn(p,false)}
    const s=p.s;pt(p,s,o);const a=Math.min(1,s/.07)*Math.min(1,(1-s)/.08)*p.w*base;if(a<=.02)continue;
    pt(p,Math.max(0,s-ds),o2);
    const hot=o.defl>3?1:0,boost=1+Math.min(1,o.defl/(Rb*.5)),al=Math.min(1,a*boost);
    buckets[hot][Math.min(3,Math.floor(al*4))].push(o2.x,o2.y,o.x,o.y)}
  ctx.lineCap='round';ctx.lineWidth=mob?1.5:1.9;
  for(let h=0;h<2;h++)for(let b=0;b<4;b++){const a=buckets[h][b];if(!a.length)continue;ctx.strokeStyle=h?A(255,240,205,(b+1)/4.2):A(255,208,105,(b+1.1)/4.4);ctx.beginPath();for(let k=0;k<a.length;k+=4){ctx.moveTo(a[k],a[k+1]);ctx.lineTo(a[k+2],a[k+3])}ctx.stroke()}
  ctx.lineCap='butt';
}
function drawFunnel(dt){
  const kp=S.kp??0,bzf=S.bz!=null&&S.bz<0?1+cl(-S.bz/10,0,1):1,n=Math.min(FN.length,Math.floor((8+kp*6)*bzf)),Re=earth.r;
  ctx.lineWidth=1.8;ctx.lineCap='round';
  for(let i=0;i<n;i++){const f=FN[i];if(!RM.matches){f.s+=dt/1000*.5*f.k;if(f.s>=1){f.s=0;f.side=rnd()<.5?-1:1;f.k=.8+rnd()*.5;f.j=rnd()}}
    const sg=f.side,sx=Ex-Rb*(.45+.25*f.j),sy=Ey+sg*hOf(-Rb*(.45+.25*f.j),Rb),ex=Ex+Re*(f.j-.5)*.5,ey=Ey+sg*Re*.93;
    const b=(s)=>{const m=1-s;return[m*m*m*sx+3*m*m*s*(sx+Rb*.1)+3*m*s*s*(ex-Re*.3)+s*s*s*ex,m*m*m*sy+3*m*m*s*(sy+sg*Rb*.05)+3*m*s*s*(Ey+sg*(Re+Rm*.55))+s*s*s*ey]};
    const s=f.s,p1=b(s),p0=b(Math.max(0,s-.07));const a=Math.min(1,s/.12)*Math.min(1,(1-s)/.1);
    ctx.strokeStyle=A(190,255,215,.85*a);ctx.beginPath();ctx.moveTo(p0[0],p0[1]);ctx.lineTo(p1[0],p1[1]);ctx.stroke();
    if(s>.92)pulse=Math.min(1,pulse+.02)}
  ctx.lineCap='butt';pulse*=.96;
}
function drawAurora(t){
  const kp=S.kp;if(kp==null)return;const I=.04+.96*Math.pow(cl(kp/9,0,1),.8),Re=earth.r;if(kp<.4)return;
  for(const sg of[-1,1]){
    const rx=Re*(.32+kp*.048),ry=rx*.3,cy=Ey+sg*Re*(.86-.01*kp);
    ctx.save();ctx.beginPath();ctx.arc(Ex,Ey,Re*1.16,0,TAU);ctx.clip();
    const gg=ctx.createRadialGradient(Ex,cy,2,Ex,cy,rx*1.7);gg.addColorStop(0,A(120,255,170,.32*I*(sg<0?1:.7)));gg.addColorStop(1,A(120,255,170,0));ctx.fillStyle=gg;ctx.beginPath();ctx.arc(Ex,cy,rx*1.7,0,TAU);ctx.fill();
    // curtains
    const nC=mob?18:30;for(let i=0;i<nC;i++){const a=Math.PI+Math.PI*(i/(nC-1));const fl=.55+.45*Math.sin(t*.003*(1+(i%4)*.3)+i*1.9+(RM.matches?0:0));
      const x=Ex+Math.cos(a)*rx;const yy=cy+(sg<0?-1:1)*Math.abs(Math.sin(a))*ry;const len=(5+16*I)*(.6+.8*fl);
      const gr=ctx.createLinearGradient(x,yy,x,yy+sg*len);gr.addColorStop(0,A(140,255,185,.7*I*fl));gr.addColorStop(1,A(140,255,185,0));ctx.strokeStyle=gr;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,yy);ctx.lineTo(x,yy+sg*len);ctx.stroke()}
    ctx.lineWidth=2.4+I*2.2;ctx.strokeStyle=A(150,255,190,(.35+.5*I)*(sg<0?1:.75)*(1+.25*pulse));ctx.shadowColor=A(110,255,170,.9);ctx.shadowBlur=14*I;
    ctx.globalAlpha=.3;ctx.beginPath();ctx.ellipse(Ex,cy,rx,ry,0,0,TAU);ctx.stroke();ctx.globalAlpha=1;ctx.beginPath();ctx.ellipse(Ex,cy,rx,ry,0,sg<0?Math.PI:0,sg<0?TAU:Math.PI);ctx.stroke();
    if(kp>=7){ctx.strokeStyle=A(255,110,170,.35);ctx.beginPath();ctx.ellipse(Ex,cy-sg*5,rx*.95,ry*.95,0,0,TAU);ctx.stroke()}
    ctx.restore()}
  // atmosphere rim
  const rg=ctx.createRadialGradient(Ex,Ey,Re*.98,Ex,Ey,Re*1.22);rg.addColorStop(0,A(130,190,255,.35));rg.addColorStop(1,A(130,190,255,0));ctx.fillStyle=rg;ctx.beginPath();ctx.arc(Ex,Ey,Re*1.22,0,TAU);ctx.fill();
}
function drawCme(dt){
  for(let i=cmes.length-1;i>=0;i--){const c=cmes[i];c.r+=c.v*dt/1000;const life=(c.r-sun.r)/(earth.x-earth.r*2.4-sun.r);if(life>=1){cmes.splice(i,1);continue}
    const al=cl(Math.min(1,life*6)*(1-life),0,1),sx=sun.x,sy=sun.y;
    ctx.lineCap='round';for(const[w,a] of[[34,.06],[16,.12],[5,.3]]){ctx.lineWidth=w;ctx.strokeStyle=A(255,190,80,a*al*c.m);ctx.beginPath();ctx.arc(sx,sy,c.r,c.a-c.w,c.a+c.w);ctx.stroke()}ctx.lineCap='butt'}
}
function frame(now){
  raf=0;if(!visible()){last=0;return}
  const dt=last?Math.min(60,now-last):16;last=now;T=now;
  // smooth targets
  const x=S.xr,tgt=x==null?.55:x>=1e-4?1.4:x>=1e-5?1.05:x>=1e-6?.78:.55;corona+=(tgt-corona)*Math.min(1,dt/600);
  px+=(tpx-px)*.06;py+=(tpy-py)*.06;
  const act=(S.xr!=null&&S.xr>=1e-5)||(S.kp!=null&&S.kp>=5);
  if(act&&T>nextCme&&!RM.matches){const big=S.xr!=null&&S.xr>=1e-4;cmes.push({r:sun.r*1.02,v:H*(.28+rnd()*.12),a:(rnd()-.5)*1.3,w:.35+rnd()*.3,m:big?1.4:1});nextCme=T+(big?4000:7000)+rnd()*5000}
  render(now,dt);
  raf=requestAnimationFrame(frame);
}
function render(t,dt){
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  Ex=earth.x+px*5;Ey=earth.y+py*3;shape();
  earthEl.style.transform='translate('+(px*5).toFixed(1)+'px,'+(py*3).toFixed(1)+'px)';sunEl.style.transform='translate('+(-px*4).toFixed(1)+'px,'+(-py*3).toFixed(1)+'px)';
  ctx.globalCompositeOperation='source-over';drawStars(t);
  ctx.globalCompositeOperation='lighter';
  drawSun(t);drawGuides();drawMagneto(t);drawCme(dt);drawParticles(dt);drawFunnel(dt);drawAurora(t);
  ctx.globalCompositeOperation='source-over';drawL1();
  if(S.speed==null){ctx.font='600 10px Inter, sans-serif';ctx.letterSpacing='1.4px';ctx.fillStyle=A(236,232,223,.75);ctx.textAlign='center';ctx.fillText('SOLAR WIND FEED UNAVAILABLE · ILLUSTRATION ONLY',W*.5,22);ctx.letterSpacing='0px'}
}
function kick(){if(!raf&&visible()){if(RM.matches){if(W||layout())render(performance.now(),16)}else raf=requestAnimationFrame(frame)}}
/* ---- wiring ---- */
const ro=new ResizeObserver(()=>{if(layout())kick(),RM.matches&&render(performance.now(),16)});ro.observe(stage);
new IntersectionObserver(es=>{inView=es[0].isIntersecting;kick()}).observe(hero);
new MutationObserver(kick).observe(panel,{attributes:true,attributeFilter:['class']});
document.addEventListener('visibilitychange',kick);let sc=0;addEventListener('scroll',()=>{if(!sc)sc=setTimeout(()=>{sc=0;kick()},120)},{passive:true});
RM.addEventListener?.('change',()=>{if(RM.matches){px=py=tpx=tpy=0}kick()});
hero.addEventListener('pointermove',e=>{if(RM.matches)return;const r=hero.getBoundingClientRect();tpx=((e.clientX-r.left)/r.width-.5)*2;tpy=((e.clientY-r.top)/r.height-.5)*2});
hero.addEventListener('pointerleave',()=>{tpx=tpy=0});
window.HiveHero={state:S,update(o){Object.assign(S,o);if(RM.matches&&W)render(performance.now(),16);else kick()}};
if(layout())kick();
})();
