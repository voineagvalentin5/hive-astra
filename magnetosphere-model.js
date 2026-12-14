/* Hive Astra · magnetosphere model (pure math, no DOM).
   UMD wrapper and superposition-of-sources field sampling adapted from Hive Academy's
   science/matter/electromagnetism/em-core.js (electric()/wire()), extended to magnetic dipoles.
   - Magnetopause: Shue et al. (1998), J. Geophys. Res. 103, 17691. Inputs: live n (cm^-3), v (km/s), Bz GSM (nT).
   - Bow shock stand-off: Farris & Russell (1994) style relation with the fast magnetosonic Mach number (approximate).
   - Field: tilted dipole + Chapman–Ferraro image dipole (dayside compression) + a tail current-sheet term (night-side stretching).
   These are model estimates for an illustration, not measurements. Distances in Earth radii (Re). X toward the Sun, Z north. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MagModel=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const B0=31000,D2R=Math.PI/180;
const pressure=(n,v)=>1.6726e-6*n*v*v; // dynamic pressure, nPa (protons)
function shue(n,v,bz){const Dp=pressure(n,v);const r0=(10.22+1.29*Math.tanh(0.184*(bz+8.14)))*Math.pow(Dp,-1/6.6);const alpha=(0.58-0.007*bz)*(1+0.024*Math.log(Dp));return {Dp,r0,alpha}}
const rShue=(r0,alpha,th)=>r0*Math.pow(2/(1+Math.cos(Math.min(th,3.0))),alpha);
function bowShock(r0,n,v,bt,T){
  const vA=bt>0&&n>0?21.8*bt/Math.sqrt(n):0;              // Alfvén speed, km/s
  const cs=T>0?Math.sqrt((5/3)*1.380649e-23*2*T/1.6726e-27)/1000:0; // sound speed (Te≈Tp), km/s
  const ms=Math.hypot(vA,cs),M=ms>0?v/ms:null;
  if(!M||M<=1.2)return {Rbs:r0*1.3,M,approx:true};
  const g=5/3,k=((g-1)*M*M+2)/((g+1)*(M*M-1));return {Rbs:r0*(1+1.1*k),M,approx:false};
}
// Sun direction (low-precision almanac) and dipole tilt angle psi: + means north magnetic pole leans toward the Sun.
function tilt(d,poleLat=80.8,poleLon=-72.7){
  const n=d.getTime()/864e5+2440587.5-2451545.0;
  const L=(280.46+0.9856474*n)*D2R,g=(357.528+0.9856003*n)*D2R;
  const lam=L+(1.915*Math.sin(g)+0.02*Math.sin(2*g))*D2R,eps=(23.439-4e-7*n)*D2R;
  const dec=Math.asin(Math.sin(eps)*Math.sin(lam)),ra=Math.atan2(Math.cos(eps)*Math.sin(lam),Math.cos(lam));
  const gmst=((280.46061837+360.98564736629*n)%360)*D2R,lonS=ra-gmst;
  const S=[Math.cos(dec)*Math.cos(lonS),Math.cos(dec)*Math.sin(lonS),Math.sin(dec)];
  const pl=poleLat*D2R,pn=poleLon*D2R,Dm=[Math.cos(pl)*Math.cos(pn),Math.cos(pl)*Math.sin(pn),Math.sin(pl)];
  return {psi:Math.asin(Dm[0]*S[0]+Dm[1]*S[1]+Dm[2]*S[2]),dec};
}
function dip(x,z,mx,mz){const r2=x*x+z*z,r=Math.sqrt(r2),r5=r2*r2*r,md=mx*x+mz*z;return [B0*(3*md*x-mx*r2)/r5,B0*(3*md*z-mz*r2)/r5]}
// P = {psi, r0, BT (nT), D (Re)}
function field(X,Z,P){
  const mx=-Math.sin(P.psi),mz=-Math.cos(P.psi);
  const a=dip(X,Z,mx,mz),b=dip(X-2*P.r0,Z,-mx,mz);       // Earth + Chapman–Ferraro image
  let bx=a[0]+b[0],bz=a[1]+b[1];
  if(X<-3){const s=Math.min(1,(-3-X)/7),S=s*s*(3-2*s),RH=8,zns=X>-RH?-X*Math.tan(P.psi):RH*Math.tan(P.psi);bx+=P.BT*S*Math.tanh((Z-zns)/P.D)}
  return [bx,bz];
}
function inside(X,Z,P){const r=Math.hypot(X,Z);return r<=rShue(P.r0,P.alpha,Math.atan2(Math.abs(Z),X))}
// trace a field line from (X,Z); dir=+1 along B, -1 against. Returns {pts, closed}
function trace(X,Z,dir,P){
  const pts=[[X,Z]];let closed=false;
  for(let i=0;i<2500;i++){
    const r=Math.hypot(X,Z),h=Math.min(.6,.035*r+.01);
    let f=field(X,Z,P),m=Math.hypot(f[0],f[1]);if(!m)break;
    const hx=X+dir*f[0]/m*h/2,hz=Z+dir*f[1]/m*h/2;f=field(hx,hz,P);m=Math.hypot(f[0],f[1]);if(!m)break;
    X+=dir*f[0]/m*h;Z+=dir*f[1]/m*h;pts.push([X,Z]);
    if(Math.hypot(X,Z)<1){closed=true;break}
    if(X<-80||X>40||Math.abs(Z)>45||!inside(X,Z,P))break;
  }
  return {pts,closed};
}
// footpoint on the surface: magnetic latitude lam (deg), side +1 day / -1 night, hemi +1 north / -1 south
function foot(lam,side,hemi,psi){const c=(90-lam)*D2R;const phi=hemi>0?psi+side*c:psi+Math.PI-side*c;return [Math.sin(phi)*1.002,Math.cos(phi)*1.002]}
// pure dipole line of shell L in the magnetic frame, rotated by psi; stretch>1 stretches the night side
function dipoleLine(L,side,psi,lamMax,stretch=1,n=48){const out=[];for(let i=0;i<=n;i++){const lam=-lamMax+2*lamMax*i/n,r=L*Math.cos(lam)**2;if(r<1)continue;const xm=side*r*Math.cos(lam)*(side<0?stretch:1),zm=r*Math.sin(lam);out.push([xm*Math.cos(psi)+zm*Math.sin(psi),-xm*Math.sin(psi)+zm*Math.cos(psi)])}return out}
return {B0,pressure,shue,rShue,bowShock,tilt,field,inside,trace,foot,dipoleLine};
});
