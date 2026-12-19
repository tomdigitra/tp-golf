'use strict';
const $=id=>document.getElementById(id), defaults={blue:[200,170,150,160,140],white:[200,170,150,160,140],red:[140,130,110,120,110]};
const keys=['blue','white','red'],labels=['블루','화이트','레드'], names=['드라이버','우드','하이브리드 최소','하이브리드 최대','아이언 상한'];
let hole=0,tee='white',unit='m',tab=0,showLabels=true,profiles=structuredClone(defaults),reviewNotes={},current;
try{let a=JSON.parse(localStorage.getItem(TP.key('sab-review-clubs')));if(a&&keys.every(k=>valid(a[k])))profiles=a;let v=localStorage.getItem(TP.key('sab-review-tee'));if(keys.includes(v))tee=v;let n=Number(localStorage.getItem(TP.key('sab-review-hole')));if(n>=0&&n<18&&Number.isInteger(n))hole=n;reviewNotes=JSON.parse(localStorage.getItem(TP.key('sab-review-notes')))||{}}catch{}
function save(k,v){try{localStorage.setItem(TP.key('sab-review-'+k),v);return true}catch{return false}}
function valid(a){return Array.isArray(a)&&a.length===5&&a.every((v,i)=>Number.isInteger(v)&&v>=(i<2?40:i===4?2:1)&&v<=450)&&a[2]<=a[3]}
const D=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),add=(a,b)=>[a[0]+b[0],a[1]+b[1]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],mul=(a,k)=>[a[0]*k,a[1]*k],dist=v=>Math.round(v*(unit==='yd'?1.0936133:1)),fmt=v=>dist(v)+unit;
function pathLen(r){return r.slice(1).reduce((s,b,i)=>s+D(r[i],b),0)}
function pointAt(r,m){let t=Math.max(0,m);for(let i=1;i<r.length;i++){let d=D(r[i],r[i-1]);if(t<=d)return add(r[i-1],mul(sub(r[i],r[i-1]),t/(d||1)));t-=d}return r.at(-1)}
function projection(p,r){let best={d:Infinity,s:0},s=0;for(let i=1;i<r.length;i++){let a=r[i-1],v=sub(r[i],a),d=D(r[i],a),w=sub(p,a),u=Math.min(1,Math.max(0,(w[0]*v[0]+w[1]*v[1])/(d*d||1))),q=add(a,mul(v,u)),e=D(p,q);if(e<best.d)best={d:e,s:s+u*d};s+=d}return best}
function inside([x,y],ring){let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [a,b]=ring[i],[u,v]=ring[j];if((b>y)!==(v>y)&&x<(u-a)*(y-b)/(v-b)+a)c=!c}return c}
function inshape(p,poly){return poly.rings.reduce((v,r)=>v!==inside(p,r),false)&&(!poly.clip||poly.clip.reduce((v,r)=>v!==inside(p,r),false))}
function ringDist(p,r){return projection(p,[...r,r[0]]).d}
function shapeDist(p,poly){return inshape(p,poly)?0:Math.min(...poly.rings.map(r=>ringDist(p,r)))}
function extent(p,poly){return [shapeDist(p,poly),Math.max(...poly.rings.flat().map(x=>D(x,p)))]}
function center(r){const n=r.length-1||1;return r.slice(0,n).reduce((s,p)=>add(s,mul(p,1/n)),[0,0])}
function range(p,poly){const e=extent(p,poly);return fmt(e[0])+'–'+fmt(e[1])}
function clubsFor(t){const [d,w,l,h,i]=profiles[t],a=[{club:'드라이버',d},{club:'우드',d:w}];for(let v=h;v>=l;v-=5)a.push({club:'하이브리드',d:v});if(!a.some(x=>x.club==='하이브리드'&&x.d===l))a.push({club:'하이브리드',d:l});const max=t==='red'?i:i-1;for(let v=max;v>=Math.max(50,max-40);v-=5)a.push({club:'아이언',d:v});return a}
// Par 5: use the original TP strategy (two-on when reachable; otherwise
// a central, bunker-aware lay-up with a preferred 50–80 m approach).
const par5Points=new Map();
function par5Plan(h,aim,fair,sand){
  const [,wood,low,high,limit]=profiles[tee],iron=limit-(tee==='red'?0:1),G=h.greenCenter;
  const clubAt=(d,finish=false)=>{
    if(d<=iron)return d<=55?'어프로치':'아이언';
    if(d>=low-(finish?4:0)&&d<=high)return '하이브리드';
    if(d>=wood-(finish?5:3)&&d<=wood)return '우드';
    return null;
  };
  const clearance=p=>Math.min(100,...sand.map(b=>shapeDist(p,b)));
  const edgeAt=p=>Math.max(0,...fair.filter(f=>inshape(p,f)).map(f=>Math.min(...f.rings.map(r=>ringDist(p,r)),...(f.clip||[]).map(r=>ringDist(p,r)))));
  const route=h.route,L=pathLen(route);let points=par5Points.get(h.n);if(!points){points=[];
  // Sample only the current hole's mapped fairway, perpendicular to the hole route.
  for(let station=0;station<L;station+=2){
    const base=pointAt(route,station),v=sub(pointAt(route,Math.min(L,station+3)),pointAt(route,Math.max(0,station-3))),len=Math.hypot(...v)||1,u=[-v[1]/len,v[0]/len];
    for(let offset=-46;offset<=46;offset+=2){
      let p=add(base,mul(u,offset)),edge=edgeAt(p);if(edge<3)continue;
      let near=clearance(p);if(near<5)continue;
      points.push({p,edge,near,station:projection(p,route).s,remaining:D(p,G),offset});
    }
  }
  par5Points.set(h.n,points);}
  let from=aim.p, remaining=D(from,G),shots=[{...aim,remaining}], max=Math.max(wood,high,iron);
  for(let i=0;i<6&&remaining>1;i++){
    let fin=clubAt(remaining,true);
    if(fin){
      shots.push({club:fin,d:remaining,p:G,remaining:0,green:true,verified:true});remaining=0;break;
    }
    let best=null,station=projection(from,route).s;
    for(let a of points){
      let d=D(from,a.p),club=clubAt(d);
      if(!club||d<Math.min(35,remaining-2)||a.station<station+15||a.remaining>remaining-12)continue;
      // As in the Royal Melbourne planner, favour a safe centre, then 50–80 m
      // remaining. Unsafe edges/bunkers cost more than a distance preference.
      let gap=Math.max(0,50-a.remaining,a.remaining-80);
      let score=Math.abs(a.offset)*.65+Math.max(0,22-a.near)*3+Math.max(0,15-a.edge)*4
        +(a.near<10?3000:a.near<15?300:0)+(a.edge<6?300:0)
        +(gap?110:0)+gap*2+Math.abs(a.remaining-65)*.45
        +(a.remaining>max?60+Math.max(0,a.remaining-max)*.7:0);
      if(!best||score<best.score)best={...a,club,d,score,verified:true,green:false};
    }
    if(!best){
      // No mapped safe point in range: do not call an arbitrary point a safe lay-up.
      const step=Math.min(max,Math.max(1,remaining-1)),p=pointAt(route,Math.min(L,station+step));
      if(!Number.isFinite(step)||D(from,p)<1||D(p,G)>=remaining-1)break;
      const d=D(from,p),club=clubAt(d);if(!club)break;
      best={p,club,d,remaining:D(p,G),verified:false,green:false,edge:0,near:clearance(p)};
    }
    shots.push(best);from=best.p;remaining=best.remaining;
  }
  return {shots,remaining};
}
function evaluate(h){
  let L=pathLen(h.route),shift=(h.card.blue-h.card[tee]),T=pointAt(h.route,shift),G=h.greenCenter,green=h.polys.find(p=>p.id===h.green.osm_way_id),sand=h.polys.filter(p=>p.k==='bunker'),fair=h.polys.filter(p=>p.k==='fairway'),bunk=h.bunkers.map(b=>{let poly=h.polys.find(p=>p.id===b.osm_way_id);return {...b,poly,range:extent(T,poly),mid:center(poly.rings[0])}}),clubs=clubsFor(tee),card=h.card[tee],maxIron=profiles[tee][4]-(tee==='red'?0:1),aim=null;
  if(h.par===3){
    let choices=[...clubs];if(card<=maxIron)choices.push({club:'아이언',d:card});let c=choices.sort((a,b)=>Math.abs(a.d-card)-Math.abs(b.d-card))[0];aim={...c,p:G,verified:true,first:card,remaining:0,green:true,reach:c.d>=card-7};
  }else{
    // Compare total-distance landing candidates on mapped fairway, not carry.
    let best=null;
    for(let c of clubs){if(c.d>card-12||c.d<45)continue;
     let base=pointAt(h.route,shift+c.d),v=sub(base,T),angle=Math.atan2(v[1],v[0]);
     for(let j=-32;j<=32;j+=4){let a=angle+j*Math.PI/180,p=add(T,[Math.cos(a)*c.d,Math.sin(a)*c.d]);
      let ff=fair.filter(f=>inshape(p,f));if(!ff.length)continue;
      let edge=Math.max(...ff.map(f=>Math.min(...f.rings.map(r=>ringDist(p,r)),...(f.clip||[]).map(r=>ringDist(p,r))))),near=Math.min(...sand.map(s=>shapeDist(p,s)),100);
      if(edge<2||near<5)continue;
      let proj=projection(p,h.route),remaining=Math.max(0,L-proj.s+proj.d*.3),along=Math.max(0,proj.s-shift),score=Math.min(edge,18)*2.2+Math.min(near,25)*1.6+c.d*.17-Math.abs(j)*.45-(near<13?(13-near)*3:0)-(edge<8?(8-edge)*3:0);
      if(!best||score>best.score)best={...c,p,near,edge,verified:true,score,first:c.d,remaining,along};}}
    if(!best){let c=clubs.filter(c=>c.d<=card-20).sort((a,b)=>b.d-a.d)[0]||{club:'조절 샷',d:Math.max(30,card-30)},p=pointAt(h.route,shift+c.d);
     best={...c,p,verified:false,near:Math.min(...sand.map(s=>shapeDist(p,s)),100),first:c.d,remaining:Math.max(0,L-shift-c.d)};}
    aim=best;
  }
  let shots=[{club:aim.club,d:aim.d}],r=aim.remaining,unplanned=0;
  if(h.par===5){const plan=par5Plan(h,aim,fair,sand);shots=plan.shots;unplanned=plan.remaining;aim.remaining=shots[0].remaining;}else{
  // Remaining distance is measured route estimate, choose non-forced planning distances.
  for(let i=0;i<5&&r>4;i++){if(r<=maxIron+5){shots.push({club:'아이언/웨지',d:Math.min(r,maxIron)});r=0;break}let [drv,wood,low,high]=profiles[tee];if(r>=low-4&&r<=high+4){shots.push({club:'하이브리드',d:Math.min(high,Math.max(low,r))});r=0;break}if(Math.abs(r-wood)<=5){shots.push({club:'우드',d:wood});r=0;break}
   let options=clubs.filter(x=>x.club!=='드라이버'&&x.d<r-35).sort((a,b)=>b.d-a.d);
   let c=options[0];if(!c){if(r<=maxIron+10){shots.push({club:'거리 조절',d:r});r=0;break}c={club:'아이언',d:Math.min(maxIron,Math.max(25,r-60))}}
   shots.push(c);r-=c.d;
  }
  }
  const front=D(T,h.greenFront),back=D(T,h.greenBack),mid=D(T,G);
  // Find candidate bunkers intersecting the direct tee-to-target line; this is not a carry estimate.
  let target=aim.p, span=D(T,target), crosses=[];
  for(let b of bunk){let hit=false;for(let distance=4;distance<Math.min(span,aim.d)-1;distance+=2){let p=add(T,mul(sub(target,T),distance/Math.max(span,1)));if(inshape(p,b.poly)){hit=true;break}}if(hit)crosses.push(b)}
  return {h,T,G,green,sand,fair,bunk,aim,shots,card,front,mid,back,shift,L,crosses,unplanned};
}
// Closest points between the two polygon boundaries, including segment intersections.
function closestBoundary(a,b){
  const snap=(p,x,y)=>{const v=sub(y,x),d=v[0]*v[0]+v[1]*v[1];return add(x,mul(v,d?Math.max(0,Math.min(1,((p[0]-x[0])*v[0]+(p[1]-x[1])*v[1])/d)):0))};
  const cross=(u,v)=>u[0]*v[1]-u[1]*v[0];
  let best={d:Infinity};
  function consider(g,b){const d=D(g,b);if(d<best.d)best={d,g,b}}
  for(const ar of a.rings)for(const br of b.rings)for(let i=0;i<ar.length;i++)for(let j=0;j<br.length;j++){
    let p=ar[i],q=ar[(i+1)%ar.length],r=br[j],t=br[(j+1)%br.length],v=sub(q,p),w=sub(t,r),z=sub(r,p),den=cross(v,w);
    if(Math.abs(den)>1e-9){let x=cross(z,w)/den,y=cross(z,v)/den;if(x>=0&&x<=1&&y>=0&&y<=1){let k=add(p,mul(v,x));return {d:0,g:k,b:k}}}
    consider(p,snap(p,r,t));consider(q,snap(q,r,t));consider(snap(r,p,q),r);consider(snap(t,p,q),t);
  }
  return best;
}
const greenCache=new Map();
function greenMeasurements(c){
  const h=c.h;if(greenCache.has(h.n))return greenCache.get(h.n);
  const v=sub(h.route.at(-1),h.route.at(-2)),l=Math.hypot(...v)||1,u=[v[0]/l,v[1]/l];
  const project=p=>{const d=sub(p,c.G);return [d[0]*u[1]-d[1]*u[0],d[0]*u[0]+d[1]*u[1]]};
  const points=c.green.rings.flat().map(project);
  const minX=Math.min(...points.map(p=>p[0])),maxX=Math.max(...points.map(p=>p[0])),minY=Math.min(...points.map(p=>p[1])),maxY=Math.max(...points.map(p=>p[1]));
  const near=c.bunk.map(b=>({...b,gap:closestBoundary(c.green,b.poly)})).filter(b=>b.gap.d<=25);
  const result={project,minX,maxX,minY,maxY,width:maxX-minX,length:maxY-minY,near};
  greenCache.set(h.n,result);return result;
}
function gapFmt(d){return d<.5?'1'+unit+' 미만':fmt(d)}
function paintGreen(canvas){
  if(!current||!canvas||canvas.clientWidth<1||canvas.clientHeight<1)return;
  const c=current,m=greenMeasurements(c),w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
  const polys=[...m.near.map(b=>b.poly),c.green],points=polys.flatMap(p=>p.rings.flat()).map(m.project);
  const xl=Math.min(...points.map(p=>p[0])),xr=Math.max(...points.map(p=>p[0])),yl=Math.min(...points.map(p=>p[1])),yr=Math.max(...points.map(p=>p[1]));
  const left=m.near.length?65:24,right=m.near.length?95:45,top=50,bottom=47;
  const scale=Math.min((w-left-right)/(xr-xl||1),(h-top-bottom)/(yr-yl||1)),midX=(xl+xr)/2,midY=(yl+yr)/2;
  const screen=([x,y])=>[left+(w-left-right)/2+(x-midX)*scale,top+(h-top-bottom)/2-(y-midY)*scale],px=p=>screen(m.project(p));
  const line=(a,b,col,width=1,dash=[])=>{ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=col;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([])};
  const label=(x,y,t,col='#174c38',align='center',size=13)=>{ctx.font='700 '+size+'px system-ui';ctx.textAlign=align;ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=3;ctx.strokeStyle='#f7f8ed';ctx.strokeText(t,x,y);ctx.fillStyle=col;ctx.fillText(t,x,y)};
  const dot=(p,col)=>{ctx.beginPath();ctx.arc(...p,3,0,Math.PI*2);ctx.fillStyle=col;ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.stroke()};
  ctx.fillStyle='#edf0df';ctx.fillRect(0,0,w,h);
  for(const p of polys){ctx.beginPath();for(const ring of p.rings){ctx.moveTo(...px(ring[0]));for(const q of ring.slice(1))ctx.lineTo(...px(q));ctx.closePath()}ctx.fillStyle=p.k==='green'?'#5b9b68':'#e6c789';ctx.strokeStyle=p.k==='green'?'#377a49':'#bb965b';ctx.lineWidth=1.1;ctx.fill('evenodd');ctx.stroke()}
  // Width/depth are projections along the approach axis; dimension lines sit outside the shapes.
  const gx0=screen([m.minX,m.maxY])[0],gx1=screen([m.maxX,m.maxY])[0],gy0=screen([m.maxX,m.maxY])[1],gy1=screen([m.maxX,m.minY])[1],dim='#175441';
  for(const x of [gx0,gx1]){line([x,32],[x,gy0-2],'#769682',.8,[3,4]);line([x,27],[x,37],dim,1.6)}
  line([gx0,32],[gx1,32],dim,1.8);label((gx0+gx1)/2,17,'폭 '+fmt(m.width),dim,'center',14);
  const dx=w-23;for(const y of [gy0,gy1]){line([gx1+2,y],[dx,y],'#769682',.8,[3,4]);line([dx-5,y],[dx+5,y],dim,1.6)}
  line([dx,gy0],[dx,gy1],dim,1.8);ctx.save();ctx.translate(dx+12,(gy0+gy1)/2);ctx.rotate(-Math.PI/2);label(0,0,'길이 '+fmt(m.length),dim,'center',14);ctx.restore();
  // Exact minimum-distance segment; label in a side column, connected to its bunker endpoint.
  let sides=[[],[]];
  for(const b of m.near){const g=px(b.gap.g),q=px(b.gap.b),mid=[(g[0]+q[0])/2,(g[1]+q[1])/2];line(g,q,'#8a431c',2.5);dot(g,'#8a431c');dot(q,'#8a431c');sides[mid[0]<left+(w-left-right)/2?0:1].push({b,g,q,mid})}
  sides.forEach((arr,i)=>{arr.sort((a,b)=>a.mid[1]-b.mid[1]);let y=top-13;for(const o of arr){o.y=Math.max(o.mid[1],y+31);y=o.y}if(arr.length&&arr.at(-1).y>h-bottom+10){const delta=arr.at(-1).y-(h-bottom+10);arr.forEach(o=>o.y-=delta)}const x=i?w-45:8,align=i?'right':'left',lead=i?x-48:x+48;
    for(const o of arr){line(o.q,[lead,o.y],'#986b39',.9,[3,3]);label(x,o.y-7,o.b.map_label,'#804816',align,12);label(x,o.y+8,gapFmt(o.b.gap.d),'#804816',align,13)}
  });
  const base=[left+(w-left-right)/2,h-17];line([base[0],base[1]+4],[base[0],base[1]-9],'#174d7b',1.8);line([base[0]-4,base[1]-4],[base[0],base[1]-9],'#174d7b',1.8);line([base[0]+4,base[1]-4],[base[0],base[1]-9],'#174d7b',1.8);label(base[0]+9,base[1],'공략 방향','#174d7b','left',12);
  line([10,h-10],[10+10*scale,h-10],'#2c4632',2);label(10+5*scale,h-22,fmt(10),'#2c4632','center',11);
}
function paintCanvas(canvas,greenOnly=false){if(greenOnly)return paintGreen(canvas);if(!canvas||canvas.clientWidth<1||canvas.clientHeight<1||!current)return;const c=current, h=c.h,w=canvas.clientWidth,ht=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.round(w*dpr);canvas.height=Math.round(ht*dpr);const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,ht);
  const active=h.polys.filter(p=>p.active),margin=greenOnly?35:17;
  let focus=greenOnly?[...c.green.rings.flat(),h.greenFront,h.greenBack]:[...h.route,c.T,c.G,c.aim.p,...active.flatMap(p=>p.rings.flat())];
  if(greenOnly){const near=h.polys.filter(p=>p.k==='bunker'&&shapeDist(c.G,p)<35);let v=sub(h.greenFront,c.G),d=Math.hypot(...v)||1;focus.push(add(h.greenFront,mul(v,12/d)),...near.flatMap(p=>p.rings.flat()))}
  let xl=Math.min(...focus.map(p=>p[0])),xr=Math.max(...focus.map(p=>p[0])),yl=Math.min(...focus.map(p=>p[1])),yr=Math.max(...focus.map(p=>p[1]));
  if(!greenOnly){xl-=15;xr+=15;yl-=9;yr+=13;const centerX=(xl+xr)/2;if(xr-xl<105){xl=centerX-52.5;xr=centerX+52.5}}
  let gutter=!greenOnly&&showLabels?Math.min(89,w*.25):17;let scale=Math.min((w-2*gutter)/(xr-xl||1),(ht-2*margin)/(yr-yl||1)),mx=(xl+xr)/2,my=(yl+yr)/2,px=p=>[w/2+(p[0]-mx)*scale,ht/2-(p[1]-my)*scale];
  ctx.fillStyle='#edf0df';ctx.fillRect(0,0,w,ht);
  const pal={fairway:['#b4ca99','#9bb785'],bunker:['#e6c789','#bb965b'],tee:['#8eb18b','#658962'],green:['#5b9b68','#377a49']};
  const muted={fairway:['#c0cfae','#aab99c'],bunker:['#e8d9b7','#ceb68a'],tee:['#a8bda3','#8aa588'],green:['#9ab39a','#799978']};
  function drawRings(rings){ctx.beginPath();for(let r of rings){let p=px(r[0]);ctx.moveTo(...p);for(let q of r.slice(1))ctx.lineTo(...px(q));ctx.closePath()}}
  function polyStroke(poly){let col=pal[poly.k];ctx.save();if(poly.clip){drawRings(poly.clip);ctx.clip('evenodd')}drawRings(poly.rings);ctx.fillStyle=col[0];ctx.fill('evenodd');ctx.strokeStyle=col[1];ctx.lineWidth=.8;ctx.stroke();ctx.restore()}
  for(let k of ['fairway','bunker','tee','green'])for(let p of h.polys.filter(p=>p.k===k))polyStroke(p);
  function line(a,b,col,width,dash=[]){ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=col;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([])}
  function dot(p,color,s=5){ctx.beginPath();ctx.arc(...p,s,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=1.5;ctx.stroke()}
  function label(p,txt,col='#163e32',align='center',size=12){ctx.font='700 '+size+'px system-ui';ctx.textAlign=align;ctx.textBaseline='middle';ctx.lineJoin='round';ctx.strokeStyle='#fffef5';ctx.lineWidth=3;ctx.strokeText(txt,...p);ctx.fillStyle=col;ctx.fillText(txt,...p)}
  let T=px(c.T),G=px(c.G),A=px(c.aim.p);
  if(!greenOnly){
    ctx.beginPath();h.route.forEach((p,i)=>i?ctx.lineTo(...px(p)):ctx.moveTo(...px(p)));ctx.strokeStyle='#355e7b88';ctx.lineWidth=1.5;ctx.setLineDash([5,5]);ctx.stroke();ctx.setLineDash([]);
    if(h.par===5){
      let from=T;const nums=['①','②','③','④','⑤','⑥','⑦'],colors=['#d25925','#7746a4','#23624b'];
      for(let i=0;i<c.shots.length;i++){
        let shot=c.shots[i],p=px(shot.p),color=colors[Math.min(i,2)];
        line(from,p,color,i<2?2.6:1.9,[7,4]);if(!shot.green)dot(p,shot.verified?color:'#b88331',6);
        // Put the shot distance beside its line, not over the bunker labels.
        let pos=shot.green?[(from[0]+p[0])/2,(from[1]+p[1])/2]:p;
        const right=pos[0]<w/2;
        label([pos[0]+(right?8:-8),pos[1]+(shot.green?0:-14)],(nums[i]||i+1)+' '+fmt(shot.d),color,right?'left':'right',13);
        if(i===1&&!shot.green)label([pos[0]+(right?8:-8),pos[1]+12],'남음 '+fmt(shot.remaining),color,right?'left':'right',11);
        from=p;
      }
    }else if(h.par!==3){line(T,A,'#d25925',2.6,[8,4]);line(A,G,'#23624b',1.7,[5,4]);dot(A,c.aim.verified?'#d25925':'#b88331',6);label([A[0]+8,A[1]-14],'① '+fmt(c.aim.first),'#9e3c14','left',13);label([(A[0]+G[0])/2+5,(A[1]+G[1])/2],'잔여 ≈'+fmt(c.aim.remaining),'#1e5a44','left',11)}
    else{line(T,G,'#d25925',2.4,[7,4]);label([(T[0]+G[0])/2+8,(T[1]+G[1])/2],fmt(c.card)+' 공략','#9e3c14','left',13)}
    dot(T,'#174d7b',6);label([T[0]+9,T[1]+12],'T','#174d7b','left',14);dot(G,'#24673a',5);label([G[0]+8,G[1]-13],'G ≈'+fmt(c.mid),'#1a6033','left',12);
    // Candidate bunker labels with a side column and repulsion in screen coordinates.
    if(showLabels){let left=[],right=[];for(let b of c.bunk){let p=px(b.mid),side=p[0]<w/2?'l':'r';(side==='l'?left:right).push({p,b});}
      const drawSide=(arr,leftSide)=>{arr.sort((a,b)=>a.p[1]-b.p[1]);let last=margin-13;for(let o of arr){o.y=Math.max(o.p[1],last+23);last=o.y}if(arr.length&&arr.at(-1).y>ht-margin){let delta=arr.at(-1).y-(ht-margin);arr.forEach(o=>o.y-=delta)}for(let o of arr){let x=leftSide?8:w-8,edge=leftSide?Math.max(x+60,gutter-6):Math.min(x-60,w-gutter+6);line(o.p,[edge,o.y],'#8e672f',.9);dot(o.p,'#a66621',3.5);label([x,o.y-5],o.b.map_label,'#804a17',leftSide?'left':'right',12);label([x,o.y+8],dist(o.b.range[0])+'–'+dist(o.b.range[1])+unit,'#804a17',leftSide?'left':'right',12)}};
      drawSide(left,true);drawSide(right,false);
    }else for(let b of c.bunk){let p=px(b.mid);dot(p,'#a66621',3);label([p[0]+5,p[1]-8],b.map_label,'#804a17','left',10)}
  }else{
    let front=px(h.greenFront),back=px(h.greenBack);line(front,back,'#fff8d4',1.3,[4,3]);dot(G,'#1d653d',6);dot(front,'#174d7b',4);dot(back,'#174d7b',4);label([G[0]+8,G[1]-8],'중앙','#164e34','left',12);label([front[0]+8,front[1]+13],'앞','#174d7b','left',12);label([back[0]+8,back[1]-13],'뒤','#174d7b','left',12);let v=sub(G,front),d=Math.hypot(...v)||1;let s=add(front,mul(v,-Math.min(24,d*.8)/d));line(s,front,'#174d7b',2);label([s[0],Math.min(s[1]+12,ht-15)],'공략 방향','#174d7b','center',12);for(let b of c.bunk.filter(b=>D(b.mid,c.G)<45)){let p=px(b.mid);if(p[0]>8&&p[0]<w-8&&p[1]>8&&p[1]<ht-8)label(p,b.map_label,'#80531d','center',11)}
  }
  let bar=greenOnly?10:20,len=bar*scale,x=15,y=ht-13;line([x,y],[x+len,y],'#2c4632',2.5);label([x+len/2,y-9],fmt(bar),'#2c4632','center',10);
}
function render(){
 current=evaluate(HOLES[hole]);let c=current,h=c.h,a=c.aim; $('tee').value=tee;$('holeBtn').textContent='Hole '+h.n;$('parLabel').textContent='Par '+h.par;$('cardDistance').textContent=fmt(c.card);$('unit').textContent=unit;$('page').textContent=h.n+' / 18 · SI '+h.si;$('prev').disabled=hole===0;$('next').disabled=hole===17;
 $('mini').innerHTML=h.par===3?'<strong>'+a.club+' '+fmt(a.d)+'</strong> · 그린 중앙 목표':h.par===5?'<strong>'+a.club+' '+fmt(a.first)+'</strong> · '+(c.unplanned>1?'공략 참고':c.shots.length+'온 계획')+' · '+(c.shots[1]?.green?'② 거리상 투온 가능':c.shots[1]?'② '+c.shots[1].club+' '+fmt(c.shots[1].d)+' / 남음 '+fmt(c.shots[1].remaining):'다음 목표 미확인'): '<strong>'+a.club+' '+fmt(a.first)+'</strong> · 남은 경로 ≈ '+fmt(a.remaining);
 $('secondLegend').hidden=h.par!==5||!c.shots[1]||c.shots[1].green;
 let msgs=[];if(tee!=='blue')msgs.push('티 위치 추정');if(Math.abs(h.delta)>5)msgs.push('지도·Blue 카드 차이 '+fmt(Math.abs(h.delta)));if(!a.verified)msgs.push('안전 착지 미확인');if(h.par===3&&!a.reach)msgs.push('설정 거리 부족 · 중앙까지 캐리 확인');if(h.par!==3&&a.near<18)msgs.push('목표 인접 벙커 약 '+fmt(a.near));if(h.par===5&&c.shots.slice(1).some(s=>!s.verified))msgs.push('일부 착지점 미확인');if(h.par===5&&c.unplanned>1)msgs.push('추가 샷 필요');if(c.crosses.length)msgs.push('공략선 '+c.crosses.map(b=>b.map_label).join(', ')+' 통과 · 캐리 확인');$('watch').textContent=msgs.join(' · ');
 $('mapFoot').textContent='카드 '+fmt(c.card)+' · 지도상 '+fmt(c.L-c.shift)+' · '+c.bunk.length+'개 벙커 후보 · 실측 아님'+(h.sharedWith?' · 공유 페어웨이('+h.sharedWith+'번) 표시 분리':'');
 $('routePlan').innerHTML='<h3>클럽 거리 기반 공략</h3><p>'+ (h.par===3?'그린을 목표로 입력 거리와 가장 가까운 클럽 예시입니다.':a.verified?'지도상 페어웨이·벙커 여유를 비교한 티샷 추천 후보입니다.':'페어웨이 안전 착지점을 확인하지 못해 경로상 참고 목표를 표시합니다.')+'</p><div class="steps">'+c.shots.map((x,i)=>'<div><small>'+ (i+1)+'번째 샷</small><strong>'+x.club+'</strong>'+fmt(x.d)+'</div>').join('')+'</div>'+(c.crosses.length?'<p style="color:#8a471d;font-weight:700">공략선상 '+c.crosses.map(b=>b.map_label+' '+fmt(b.range[0])+'–'+fmt(b.range[1])).join(', ')+' · 벙커를 넘길 실제 캐리 확인</p>':'')+'<small class="details">총거리(런 포함) 기준. 샷 수와 남은 거리는 참고용이며 고저차·바람·캐리 미반영.</small>';
 if(h.par===5){
   const q=c.shots[1],status=c.unplanned>1?'추가 샷 필요':c.shots.length+'온 계획';
   const description=q?.green?'거리상 투온 가능. 그린 앞 장애물을 넘길 실제 캐리를 확인하세요.':q?(q.verified?'② 페어웨이 레이업':'② 착지 미확인 · 현장에서 안전한 구역 선택')+' · '+q.club+' '+fmt(q.d)+' → '+fmt(q.remaining)+' 남음'+(q.remaining>=50&&q.remaining<=80?' (50~80m 목표 충족)':q.remaining>80?' (안전성과 설정 거리 고려)':' (안전한 착지 우선)'):'세컨드샷 후보를 확인하지 못했습니다.';
   $('routePlan').innerHTML='<h3>'+status+' · '+labels[keys.indexOf(tee)]+'</h3><p>'+description+'</p><div class="steps">'+c.shots.map((x,i)=>'<div><small>'+ (i+1)+'번째 샷</small><strong>'+x.club+'</strong>'+fmt(x.d)+'<br><small>'+(x.green?'그린 중앙':'남음 '+fmt(x.remaining))+'</small></div>').join('')+'</div>'+(q&&!q.green&&q.verified?'<p class="details">② 목표의 가장자리 여유 약 '+fmt(q.edge)+' · 벙커 여유 약 '+fmt(q.near)+'</p>':'')+(c.unplanned>1?'<p class="details">추가로 약 '+fmt(c.unplanned)+'가 남습니다.</p>':'')+(c.crosses.length?'<p style="color:#8a471d;font-weight:700">티샷 공략선상 '+c.crosses.map(b=>b.map_label).join(', ')+' · 실제 캐리 확인</p>':'')+'<small class="details">각 샷의 지도상 직선거리와 예상 잔여거리입니다. 총거리(런 포함) 기준이며 고저차·바람·캐리는 미반영. 실제 공 위치에서 다시 판단하세요.</small>';
 }
 $('teeTip').textContent=h.notes[0];$('holeTip').textContent=h.notes[1];$('greenTip').textContent=h.notes[2];
 $('distTable').innerHTML='<thead><tr><th>지점</th><th>방향</th><th>가까운 끝 / 위치</th><th>먼 끝</th></tr></thead><tbody>'+[
 ['그린 앞','—',fmt(c.front),'—'],['그린 중앙','—',fmt(c.mid),'—'],['그린 뒤','—',fmt(c.back),'—'],...c.bunk.map(b=>['<span class="bid">'+b.map_label+'</span> 벙커',({left:'좌측',right:'우측',center:'중앙'})[b.side],fmt(b.range[0]),fmt(b.range[1])])].map(row=>'<tr>'+row.map(s=>'<td>'+s+'</td>').join('')+'</tr>').join('')+'</tbody>';
 const gm=greenMeasurements(c);
 $('greenHead').textContent='그린 폭 '+fmt(gm.width)+' · 길이 '+fmt(gm.length);
 $('greenDist').innerHTML=gm.near.length?gm.near.map(b=>'<div><span>'+b.map_label+' 벙커 → 그린 경계</span><b>'+gapFmt(b.gap.d)+'</b></div>').join(''):'<div class="noGreenBunker">그린 경계 25m 이내에 지도상 벙커 없음</div>';
 $('reviewNote').value=reviewNotes[h.n]||'';$('noteState').textContent='현재 브라우저에 홀별로 저장됩니다.';$('hideLabels').textContent=showLabels?'거리 숨기기':'거리 보기';
 requestAnimationFrame(()=>{paintCanvas($('map'));paintCanvas($('green'),true);if($('big').open)paintCanvas($('bigMap'))});
}
function go(n){hole=Math.max(0,Math.min(17,n));save('hole',String(hole));render();window.scrollTo(0,0)}
function setTab(i){tab=i;document.querySelectorAll('[data-tab]').forEach(b=>{let active=Number(b.dataset.tab)===i;b.classList.toggle('on',active);b.setAttribute('aria-selected',String(active))});for(let j=0;j<3;j++)$('panel'+j).hidden=j!==i;render()}
function fillClubs(values){$('fields').innerHTML='<span>평소 총거리</span>'+labels.map(x=>'<strong>'+x+'</strong>').join('')+names.map((n,i)=>'<span>'+n+'</span>'+keys.map(k=>'<input id="c-'+k+'-'+i+'" aria-label="'+k+' '+n+'" type="number" inputmode="numeric" min="'+(i<2?40:i===4?2:1)+'" max="450" step="1" required value="'+values[k][i]+'">').join('')).join('');$('issue').textContent=''}
function fillCard(){let html='<thead><tr><th>홀</th><th>Par</th><th>Blue</th><th>White</th><th>Red</th><th>SI</th></tr></thead><tbody>';let totals=[0,0,0,0];let nine=[0,0,0,0];for(let h of HOLES){let v=[h.par,h.card.blue,h.card.white,h.card.red];v.forEach((x,i)=>{nine[i]+=x;totals[i]+=x});html+='<tr data-n="'+h.n+'"><td>'+h.n+'</td><td>'+h.par+'</td>'+keys.map(k=>'<td>'+dist(h.card[k])+'</td>').join('')+'<td>'+h.si+'</td></tr>';if(h.n===9||h.n===18){html+='<tr class="sum"><td>'+(h.n===9?'OUT':'IN')+'</td><td>'+nine[0]+'</td>'+nine.slice(1).map(x=>'<td>'+dist(x)+'</td>').join('')+'<td></td></tr>';nine=[0,0,0,0]}}html+='<tr class="sum"><td>TOTAL</td><td>'+totals[0]+'</td>'+totals.slice(1).map(x=>'<td>'+dist(x)+'</td>').join('')+'<td></td></tr></tbody>';$('scorecard').innerHTML=html;$('scorecard').querySelectorAll('[data-n]').forEach(tr=>tr.onclick=()=>{$('courseCard').close();setTab(0);go(Number(tr.dataset.n)-1)})}
$('tee').onchange=e=>{tee=e.target.value;save('tee',tee);render()};$('unit').onclick=()=>{unit=unit==='m'?'yd':'m';render()};$('prev').onclick=()=>go(hole-1);$('next').onclick=()=>go(hole+1);document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>setTab(Number(b.dataset.tab)));document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('holeBtn').onclick=()=>{$('holeGrid').innerHTML=HOLES.map((h,i)=>'<button class="'+(i===hole?'on':'')+'" data-hole="'+i+'">'+h.n+'</button>').join('');$('holeGrid').querySelectorAll('[data-hole]').forEach(b=>b.onclick=()=>{$('holeDialog').close();go(Number(b.dataset.hole))});$('holeDialog').showModal()};
$('clubBtn').onclick=()=>{fillClubs(profiles);$('settings').showModal()};$('reset').onclick=()=>fillClubs(defaults);$('clubForm').onsubmit=e=>{e.preventDefault();const v=Object.fromEntries(keys.map(k=>[k,names.map((_,i)=>Number($('c-'+k+'-'+i).value))]));if(!keys.every(k=>valid(v[k]))){$('issue').textContent='하이브리드 최소·최대 및 거리 입력값을 확인하세요.';return}profiles=v;save('clubs',JSON.stringify(v));TP.syncClubs();$('settings').close();render()};
$('cardBtn').onclick=()=>{fillCard();$('courseCard').showModal()};$('infoBtn').onclick=()=>$('info').showModal();$('hideLabels').onclick=()=>{showLabels=!showLabels;render()};function enlarge(){$('bigTitle').textContent='Hole '+current.h.n+' · 공략도 확대';$('big').showModal();requestAnimationFrame(()=>paintCanvas($('bigMap')))}$('bigBtn').onclick=enlarge;$('map').onclick=enlarge;
$('reviewNote').oninput=()=>{reviewNotes[hole+1]=$('reviewNote').value;$('noteState').textContent=save('notes',JSON.stringify(reviewNotes))?'검토 메모 저장됨':'이 브라우저는 저장 공간을 사용할 수 없습니다.'};
window.addEventListener('resize',()=>{paintCanvas($('map'));paintCanvas($('green'),true);if($('big').open)paintCanvas($('bigMap'))});
render();
