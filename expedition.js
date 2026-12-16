/* Hive Astra field journal. Uses the existing body, lesson and mission selectors. */
(() => {
'use strict';
const id=s=>document.getElementById(s), q=s=>document.querySelector(s);
const app=window.HiveAstraApp,G=window.AstraGlobe;
if(!app)return;
const dialog=id('axDialog'),content=id('axBody'),trail=id('axTrail');
const body=k=>app.DATA.find(b=>b.id===k),diam=b=>parseFloat(b.diam.replaceAll(',',''))*(b.diam.includes('M')?1e6:1);
function open(title,html){
 content.innerHTML='<span class="ax-tag">Hive Astra · Field journal</span><h2 id="axTitle">'+title+'</h2>'+html;
 if(!dialog.open)dialog.showModal();dialog.scrollTop=0;id('axClose').focus();
}
id('axClose').onclick=()=>dialog.close();
dialog.addEventListener('click',e=>{if(e.target===dialog&&e.clientX<dialog.getBoundingClientRect().left)dialog.close()});
function jump(el){el.scrollIntoView({block:'start',behavior:'instant'});el.tabIndex=-1;el.focus({preventScroll:true})}
function tab(k){q('.tab[data-tab="'+k+'"]').click();scrollTo({top:0,behavior:'instant'})}
function fly(k){tab('explore');let v=window.HiveAstra3D;if(v&&v.mode!=='orrery')v.setMode('orrery');id('bodySearch').value='';app.selectBody(k);if(k==='sun'&&v)v.focus(k,false,true)}
function mission(k){tab('missions');q('.m-filters [data-f="all"]').click();q('#missionList [data-id="'+k+'"]')?.click();jump(id('missionDetail'))}
function lesson(k){tab('learn');window.HiveAstraLessons.open(k)}
const texture=b=>'url("assets/textures/'+b.id+'.webp")';
function decorate(){
 let all=id('bodyList').querySelectorAll('[data-body]');
 all.forEach(el=>{el.querySelector('.planet-thumb').style.backgroundImage=texture(body(el.dataset.body))});
 if(!all.length)id('bodyList').textContent='No match. Try Mars or Moon.';
}
new MutationObserver(()=>{if(id('bodyList').firstElementChild||!id('bodyList').textContent)decorate()}).observe(id('bodyList'),{childList:true});decorate();
function update(){
 let b=body(app.state.selected);id('axName').textContent=b.name;id('axInspect').textContent='Inspect '+b.short;
 id('axFact').textContent=b.kind+'  ·  '+b.diam+' across';
 let el=q('#bodyList .selected');if(el){let strip=id('bodyList');strip.scrollLeft=el.offsetLeft-strip.offsetLeft-(strip.clientWidth-el.offsetWidth)/2}
}
window.addEventListener('astra:select',update);update();
id('axInspect').onclick=()=>jump(id('inspectorPanel'));id('axBack').onclick=()=>jump(id('scenePanel'));
const mode=()=>id('scenePanel').classList.toggle('ax-sky',!!q('[data-mode="sky"].active'));
new MutationObserver(mode).observe(id('scenePanel'),{childList:true,attributes:true,attributeFilter:['class'],subtree:true});mode();
let small=matchMedia('(max-width:840px)');
function layout(){if(small.matches)q('.head-right').prepend(id('axJournal'));else q('.top-tabs').append(id('axJournal'))}
layout();small.addEventListener('change',layout);
// Register once. Redraw only an open comparison if its initial textures arrived late.
G?.onReady(()=>{if(dialog.open)id('axAgainst')?.onchange?.()});
function compare(){
 const a=body(app.state.selected),opts=app.DATA.filter(b=>b!==a).map(b=>'<option value="'+b.id+'" '+(b.id===(a.id==='earth'?'moon':'earth')?'selected':'')+'>'+b.name+'</option>').join('');
 open('Compare diameters','<label>Compare '+a.name+' with<select id="axAgainst">'+opts+'</select></label><div class="ax-pair" id="axPair"></div><p id="axRatio" aria-live="polite"></p><small>Disks share one scale using Astra’s rounded reference diameters. Rings and orbital distances are excluded. Very small disks can be less than one pixel wide.</small><div class="ax-related"><button class="ax-btn ax-gold" id="axFly">Visit</button><button class="ax-btn" id="axScale">Science of scale</button></div>');
 const draw=()=>{
 const b=body(id('axAgainst').value),max=Math.max(diam(a),diam(b)),min=Math.min(diam(a),diam(b));
 const [big,little]=diam(a)>diam(b)?[a,b]:[b,a];id('axPair').replaceChildren();
 for(let ob of [a,b]){
 // Snapshot a private render before drawing the next body, including on deferred canvas backends.
 let fig=document.createElement('div'),c=document.createElement('div'),d=400*diam(ob)/max;
 c.className='ax-disk';c.style.cssText='width:100%;aspect-ratio:1;display:grid;place-items:center';
 const tex=G?.textures[ob.id],disk=document.createElement(tex?'img':'span');
 disk.style.cssText='display:block;aspect-ratio:1;width:'+(100*d/420)+'%;height:auto;border-radius:50%';
 if(tex){
   disk.alt='';disk.src=G.render(360,{tex,isolated:true,spin:.4,ambient:.26,light:[-.35,.3,.88]}).toDataURL('image/png');
 }else disk.style.backgroundColor=ob.color;
 c.append(disk);
 fig.append(c,ob.name,document.createElement('br'),ob.diam);id('axPair').append(fig)
 }
 id('axRatio').textContent=big.short+' has about '+(max/min).toFixed(2)+' times the diameter of '+little.name.replace(/^The /,'the ')+'.';
 id('axFly').textContent='Visit '+b.name.replace(/^The /,'the ');id('axFly').onclick=()=>{dialog.close();fly(b.id)}
 };
 id('axAgainst').onchange=draw;draw();id('axScale').onclick=()=>{dialog.close();lesson('science-of-scale')}
}
id('axCompare').onclick=compare;
function linkRow(parent,links){
 const row=document.createElement('div');row.className='ax-related';
 links.forEach(([title,fn])=>{let b=document.createElement('button');b.className='ax-btn';b.textContent=title;b.onclick=fn;row.append(b)});
 parent.append(row)
}
linkRow(id('heroSteps').parentElement,[['Visit the Sun',()=>fly('sun')],['Parker Solar Probe',()=>mission('parker')],['Space weather lesson',()=>lesson('space-weather')]]);
const targets={artemis2:'moon',parker:'sun',imap:'earth',sdo:'sun',webb:'earth',clipper:'jupiter',psyche:'mars',perseverance:'mars'};
function connect(){
 const m=q('#missionList [aria-selected="true"]')?.dataset.id,k=targets[m];if(!k)return;
 const links=[[m==='psyche'?'Explore the Mars flyby planet':'Explore '+body(k).name.replace(/^The /,'the '),()=>fly(k)],['Planetary exploration lesson',()=>lesson('planetary-exploration')]];
 if(['parker','sdo','imap'].includes(m))links.push(['See solar signals',()=>tab('signals')]);
 let top=q('#missionDetail .md-top');if(top)linkRow(top.lastElementChild,links)
}
new MutationObserver(connect).observe(id('missionDetail'),{childList:true});connect();
const types=[['Computed positions','Astra calculates where the planets should be for the selected date. On the orbital map, sizes are enlarged and distances compressed.','Explore Earth',()=>fly('earth')],['Recorded signals','An instrument measures a quantity at a specific time. Check both the source and the sample time before calling a reading current.','Read signals',()=>tab('signals')],['Illustrated paths','The mission map shows relationships. It does not track spacecraft coordinates. Check mission details for the source of each claim.','Inspect a mission',()=>mission('clipper')]];
types.forEach(([title,copy,action,fn])=>{let card=document.createElement('article');card.className='ax-entry';card.innerHTML='<strong>'+title+'</strong><p>'+copy+'</p>';linkRow(card,[[action,fn]]);id('axMethods').append(card)});
// Draw the actual subject of each guide with local textures and explanatory diagrams.
function covers(){document.querySelectorAll('.lesson-card').forEach((card,i)=>{
 let k=card.querySelector('.card-icon');if(!k||k.querySelector('svg'))return;
 const circle=(x,y,r,col)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+col+'"/>';
 const line=(p,col='#ffda86')=>'<path fill="none" stroke="'+col+'" stroke-width="2" d="'+p+'"/>';
 const sphere=(name,x,y,r)=>'<image x="'+(x-r)+'" y="'+(y-r)+'" width="'+2*r+'" height="'+2*r+'" preserveAspectRatio="xMidYMid slice" href="assets/textures/'+name+'.webp" clip-path="url(#axClip'+i+name+')"/><clipPath id="axClip'+i+name+'">'+circle(x,y,r,'white')+'</clipPath>'+circle(x,y,r,'url(#axShadow'+i+')');
 let svg='<svg viewBox="0 0 360 150" preserveAspectRatio="xMidYMid slice"><radialGradient id="axShadow'+i+'" cx=".24" cy=".28" r=".77"><stop stop-color="#071322" stop-opacity="0"/><stop offset=".65" stop-opacity=".15"/><stop offset="1" stop-color="#010815" stop-opacity=".93"/></radialGradient>';
 for(let j=0;j<94;j++)svg+=circle((43*j+3*j*j)%361,(j*73+j*j)%151,j%4===0?1:.55,'#afcdec');
 if(i===0){for(let j=1;j<5;j++)svg+='<ellipse cx="180" cy="74" rx="'+j*44+'" ry="'+j*16+'" stroke="#7d9dc3" fill="none" transform="rotate(-13 180 74)"/>';svg+=sphere('sun',180,74,26)+sphere('earth',266,54,12)+sphere('mars',62,123,9)}
 if(i===1){for(let j=-3;j<=3;j++)svg+=line('M60 '+(76+9*j)+' Q230 '+(80+14*j)+' 256 '+(72+20*j),'#ffb555');svg+=sphere('sun',34,75,81)+sphere('earth',280,75,34)+line('M338 10 Q188 50 244 111 T358 135','#79ebff')}
 if(i===2)svg+=sphere('jupiter',120,75,70)+sphere('earth',235,75,6.38)+line('M52 75h136M52 70v10M188 70v10');
 if(i===3){for(let y=30;y<150;y+=25)svg+=line('M30 '+y+'h300','#253953');svg+=line('M30 113l44-5 15-22 9 19 42-6 24-8 9-61 17 49 26 9 31 12 27-32 9 25 38 4','#68ddff')+circle(173,30,5,'#ffcc74')}
 if(i===4)svg+=sphere('earth',213,119,82)+line('M10 112 Q145 -50 350 76')+circle(100,42,9,'#d9b18a');
 if(i===5)svg+='<image href="assets/missions/perseverance.webp" x="0" y="0" width="360" height="150" preserveAspectRatio="xMidYMid slice"/>';
 k.innerHTML=svg+'</svg>'
})}
new MutationObserver(covers).observe(id('lessonGrid'),{childList:true});covers();
if(window.MagModel){
 const lab=document.createElement('details');lab.id='axLab';
 lab.innerHTML='<summary>Experiment with solar wind</summary><div class="ax-lab-grid"><svg viewBox="0 0 400 246" role="img" aria-label="Modeled magnetopause, sunlight from left"><path d="M0 123H400M210 0V246" stroke="#314860"/><path id="axCurve" fill="#26d7ff18" stroke="#64d9fc" stroke-width="2.5"/><circle r="8" cx="210" cy="123" fill="#58a5e6"/><g font-size="13" fill="#cedcea"><text x="16" y="109">Solar wind</text><text x="192" y="151">Earth</text></g><path stroke="#ffd18d" d="M18 123h58l-8 -6m8 6-8 6" fill="none"/></svg><div><p>Model · Try doubling the wind speed. Does Earth’s magnetic boundary move closer or farther away?</p><label>Speed <b></b><input type="range" min="250" max="900" value="400" step="10"></label><label>Proton density <b></b><input type="range" min="1" max="25" value="5"></label><label>North–south field Bz <b></b><input type="range" min="-16" max="16" value="0"></label><output aria-live="polite"></output><p>Shue et al. (1998). Illustrative inputs independent of the feeds above. Distance is from Earth’s center toward the Sun.</p><button class="ax-btn">Reset experiment</button></div></div>';
 id('sunEarthHero').after(lab);
 const controls=Array.from(lab.querySelectorAll('input'));
 function model(){
 const [v,n,b]=controls.map((el,i)=>{el.previousElementSibling.textContent=el.value+[' km/s',' cm⁻³',' nT'][i];return +el.value});
 const {Dp,r0,alpha}=MagModel.shue(n,v,b);
 lab.querySelector('output').textContent=Dp.toFixed(2)+' nPa · '+r0.toFixed(2)+' Earth radii';
 let d='';for(let j=-100;j<=100;j++){const t=j*.023,r=8*MagModel.rShue(r0,alpha,Math.abs(t));d+=(j===-100?'M':'L')+(210-r*Math.cos(t))+','+(123+r*Math.sin(t))}
 id('axCurve').setAttribute('d',d)
 }
 lab.oninput=model;lab.querySelector('button').onclick=()=>{controls.forEach(el=>el.value=el.defaultValue);model()};model()
}
const flights=document.createElement('details');flights.id='axFlights';flights.innerHTML='<summary>Compare two missions</summary><div class="ax-pair"></div>';
q('#missionsPanel .obs-head').after(flights);
const missions=Array.from(id('missionList').querySelectorAll('button[data-id]')).map(el=>({id:el.dataset.id,img:el.querySelector('img').getAttribute('src'),name:el.querySelector('.ml-name')?.textContent||el.dataset.id}));
const focus={artemis2:'Crewed flight around the Moon',imap:'Mapping the heliosphere from near L1',webb:'Infrared astronomy near L2',parker:'Sampling the Sun’s corona',sdo:'Observing the Sun from Earth orbit',clipper:'Investigating Europa through planned flybys',perseverance:'Investigating rocks at Jezero Crater',psyche:'Exploring a metal-rich asteroid'};
for(let i=0;i<2;i++){
 const col=document.createElement('div');
 col.innerHTML='<select aria-label="Mission '+(i+1)+'">'+missions.map(m=>'<option value="'+m.id+'">'+m.name+'</option>').join('')+'</select><img alt=""><h3></h3><p></p><button class="ax-btn">Open mission</button>';
 flights.lastElementChild.append(col);
 const pick=col.querySelector('select');
 pick.value=i?'perseverance':'artemis2';
 pick.onchange=()=>{const m=missions.find(m=>m.id===pick.value);if(!m)return;col.querySelector('img').src=m.img;col.querySelector('h3').textContent=m.name;col.querySelector('p').textContent=focus[m.id];col.querySelector('button').onclick=()=>mission(m.id)};
 pick.onchange()
}

const tours=[
 ['Follow the sunlight','Connect the Sun, a spacecraft, and the observations reaching Earth.',[
 ['Explore','sun','Which object supplies the solar wind?','The Sun','The Moon',0,'The Sun’s outer atmosphere releases charged particles.'],
 ['Missions','parker','Open Parker’s overview. Where does it sample solar conditions?','In the corona','On Earth’s surface',0,'Parker measures conditions close to the Sun.'],
 ['Signals',null,'If a feed is unavailable, what can you conclude?','Activity is zero','The reading is missing',1,'A missing reading cannot establish quiet conditions.'],
 ['Academy','space-weather','Which arrives first after simultaneous release?','Sunlight','Solar wind',0,'Light travels faster than particles in the solar wind.'],
 ['About',null,'Which is a measurement?','An instrument reading','A drawn orbit',0,'The recorded instrument sample is evidence. A drawn orbit represents a calculation.']
 ]],
 ['A journey of scale','Compare Earth and its Moon, then investigate a lunar mission.',[
 ['Explore','earth','Use Compare sizes. Roughly how many Moon diameters span Earth?','About two','About four',1,'12,742 divided by 3,475 is about 3.67.'],
 ['Explore','moon','What does the Moon’s listed 384,400 km measure?','Distance from Earth','Distance from the Sun',0,'The Moon orbits Earth. Its listed distance uses Earth as the reference.'],
 ['Missions','artemis2','Which flight path describes Artemis II?','Lunar flyby','Mars landing',0,'The mission directory identifies a crewed lunar flyby.'],
 ['Academy','science-of-scale','Why make planets larger on an orbital map?','To show extra mass','To keep them visible',1,'At their true sizes many planets would be smaller than a pixel.'],
 ['About',null,'Which display preserves relative diameters?','Compare sizes','The orbit map',0,'The comparison uses one diameter scale for both objects.']
 ]]
];
let log={};try{log=JSON.parse(localStorage.getItem('astra-field-v1'))||{}}catch{}
function journal(){
 open('Choose an expedition',tours.map(([name,desc,list],i)=>'<article class="ax-entry"><strong>'+name+'</strong><p>'+desc+'</p><button class="ax-btn ax-gold" data-route="'+i+'">'+(log[i]>=list.length?'Replay':log[i]?'Continue':'Begin')+' · '+(log[i]||0)+' / '+list.length+'</button></article>').join('')+'<p>Progress stays in this browser. These investigations work even when agency feeds are unavailable.</p>');
 content.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>{dialog.close();let i=+b.dataset.route;step(i,(log[i]||0)%tours[i][2].length)})
}
id('axJournal').onclick=journal;
document.querySelectorAll('.tab').forEach(btn=>btn.addEventListener('click',()=>{trail.hidden=true;btn.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})}));
function step(i,j){
 const [title,,list]=tours[i],[area,target,prompt,a,b,right,why]=list[j];
 if(area==='Explore')fly(target);else if(area==='Missions')mission(target);else tab(area==='Academy'?'learn':area.toLowerCase());
 trail.hidden=false;trail.innerHTML='<div><strong class="ax-tag">'+title+' · '+(j+1)+' / '+list.length+' · '+area+'</strong>'+prompt+'<div role="status"></div></div><button>'+a+'</button><button>'+b+'</button><button aria-label="Pause expedition">×</button>';
 let [first,second,exit]=trail.querySelectorAll('button'),note=trail.querySelector('[role=status]');
 exit.onclick=()=>{trail.hidden=true;id('axJournal').focus()};
 if(area==='Academy'||area==='Missions'){
 let visit=document.createElement('button');visit.textContent=area==='Academy'?'Open guide':'Review mission';visit.onclick=()=>area==='Academy'?lesson(target):mission(target);trail.insertBefore(visit,first)
 }
 ;[first,second].forEach((el,k)=>el.onclick=()=>{
 if(k!==right){note.textContent='Try again. '+why;return}
 log[i]=j+1;try{localStorage.setItem('astra-field-v1',JSON.stringify(log))}catch{}
 note.textContent=why;el.className='correct';[first,second][1-k].remove();el.textContent=j+1===list.length?'Finish expedition':'Next stop';el.onclick=()=>{if(j+1<list.length)step(i,j+1);else{trail.hidden=true;journal()}};el.focus()
 });
 jump(trail)
}
})();
