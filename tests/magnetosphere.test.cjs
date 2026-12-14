const M=require('../magnetosphere-model.js');
const s=M.shue(4.1,409,-0.3);console.log('shue',s.r0.toFixed(2),s.alpha.toFixed(3),s.Dp.toFixed(3));
// published sanity: Dp=2 nPa, Bz=0 -> r0 ~ 10.2-10.3
const s2=M.shue(Math.sqrt(1),1,0);const Dp2=2;const r02=(10.22+1.29*Math.tanh(0.184*8.14))*Math.pow(Dp2,-1/6.6);console.log('Dp2 Bz0 r0',r02.toFixed(2));
console.log('bow',JSON.stringify(M.bowShock(s.r0,4.1,409,8,1e5)));
const t=M.tilt(new Date());console.log('psi deg',(t.psi*180/Math.PI).toFixed(1),'dec',(t.dec*180/Math.PI).toFixed(1));
const P={psi:t.psi,r0:s.r0,alpha:s.alpha,BT:22,D:2.5};
for(const lam of [60,65,70,75,79]){for(const side of [1,-1]){const f=M.foot(lam,side,1,t.psi);const tr=M.trace(f[0],f[1],-1,P);const last=tr.pts[tr.pts.length-1];const maxr=Math.max(...tr.pts.map(p=>Math.hypot(p[0],p[1])));console.log(lam,side>0?'day':'night',tr.closed?'closed':'open',tr.pts.length,'maxr',maxr.toFixed(1),'end',last.map(v=>v.toFixed(1)).join(','))}}
