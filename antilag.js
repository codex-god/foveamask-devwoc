/* antilag.js 1.1: one rAF scheduler, adaptive quality tiers, offscreen/hidden pause. No deps. */
((w,d)=>{
'use strict';
if(w.antilag)return;
var M=Math,QE='antilag:quality',H=d.documentElement,P=w.performance,now=()=>P.now(),
on=(e,f)=>w.addEventListener(e,f),each=(a,f)=>Array.prototype.forEach.call(a,f),
mq=w.matchMedia?w.matchMedia('(prefers-reduced-motion: reduce)'):null,
RANK={low:0,medium:1,high:2},NAME=['low','medium','high'],DPR={low:1,medium:1.5,high:2},
BUDGET=10,DOWN=25,UP=18,WIN=90,
loops=[],ring=new Float32Array(WIN),ri=0,rn=0,ema=16.7,p95=16.7,last=0,raf=0,frames=0,
tier,ceil,forced=null,switched=0,warm=0,hidden=d.hidden,reduced=!!(mq&&mq.matches),
seen=0,vids=[],IO=w.IntersectionObserver,RO=w.ResizeObserver;

function initTier(){
var n=navigator,c=n.connection,cores=n.hardwareConcurrency||4,mem=n.deviceMemory||8;
ceil=(c&&c.saveData)||cores<=2||mem<=2?'low':cores<=4||mem<=4?'medium':'high';
forced=(/[?&]quality=(high|medium|low)\b/.exec(location.search)||[])[1]||null;
return forced||ceil;
}
function emit(n,x){try{w.dispatchEvent(new CustomEvent(n,{detail:x}));}catch(e){}}
function setTier(t,why){
if(!(t in RANK)||t===tier)return;
var prev=tier;tier=t;switched=now();rn=ri=0;ema=16.7;
H.setAttribute('data-quality',t);
emit(QE,{tier:t,prev:prev,reason:why,ema:ema,p95:p95});
}
function calcP95(){
if(rn<10)return ema;
var a=Array.prototype.slice.call(ring,0,rn).sort((x,y)=>x-y);
return a[M.min(rn-1,M.floor(rn*0.95))];
}
function adapt(){
p95=calcP95();
if(forced||rn<30)return;
var since=now()-switched,r=RANK[tier];
if((p95>DOWN||ema>22)&&since>1000&&r>0)setTier(NAME[r-1],'slow');
else if(p95<UP&&ema<17.5&&since>4000&&r<RANK[ceil])setTier(NAME[r+1],'fast');
}

function schedule(){if(!raf&&!hidden)raf=w.requestAnimationFrame(frame);}
function ok(L){return !L.dead&&!L.paused&&L.vis&&RANK[tier]>=RANK[L.minTier];}
function frame(t){
raf=0;
var dt=last?t-last:0;last=t;
if(dt>0&&dt<250){ema+=(dt-ema)*0.1;ring[ri]=dt;ri=(ri+1)%WIN;if(rn<WIN)rn++;}
if(++frames%30===0)adapt();
var start=now(),live=0,dead=0;
for(var i=0;i<loops.length;i++){
var L=loops[i];
if(L.dead){dead++;continue;}
if(!ok(L))continue;
if(reduced&&!L.essential){if(L.drawn)continue;}else live++;
if(L.skip>0){L.skip--;continue;}
if(L.fps&&L.t&&t-L.t<1000/L.fps-2)continue;
if(L.pri>0&&now()-start>BUDGET&&++L.late%4)continue;
var a=now(),ldt=L.t?M.min(t-L.t,100):16.7;
L.t=t;L.drawn=1;
try{if(L.fn(ldt,t,tier)===false)L.dead=true;}catch(e){L.dead=true;report(e);}
L.cost+=(now()-a-L.cost)*0.2;
if(L.cost>L.budget)L.skip=M.min(3,M.floor(L.cost/L.budget));
}
if(dead)loops=loops.filter(x=>!x.dead);
if(live||seen>0||t<warm)schedule();else last=0;
}
function report(e){setTimeout(()=>{throw e;});}

var loopIO=IO&&new IO(es=>{
es.forEach(e=>{each(e.target.__alLoops||[],L=>{L.vis=e.isIntersecting;L.t=0;});});
schedule();
},{rootMargin:'100px'});

function loop(fn,o){
o=o||{};
var L={fn:fn,pri:o.priority==null?1:o.priority,budget:o.budget||4,fps:o.fps||0,el:o.el,essential:!!o.essential,
minTier:o.minTier||'low',name:o.name||'',vis:true,t:0,cost:0,skip:0,late:0};
if(L.el&&loopIO){L.vis=false;(L.el.__alLoops=L.el.__alLoops||[]).push(L);loopIO.observe(L.el);}
loops.push(L);
loops.sort((a,b)=>a.pri-b.pri);
schedule();
return{
stop:()=>{L.dead=true;},
pause:()=>{L.paused=true;},
resume:()=>{L.paused=false;L.t=0;schedule();},
stats:()=>{return{name:L.name,cost:L.cost,late:L.late,running:ok(L)};}
};
}

var animIO=IO&&new IO(es=>{
es.forEach(e=>{
var el=e.target,was=!el.hasAttribute('data-offscreen');
el.toggleAttribute('data-offscreen',!e.isIntersecting);
if(was!==e.isIntersecting)seen+=e.isIntersecting?1:-1;
});
if(seen<0)seen=0;
schedule();
},{rootMargin:'100px'});
function observe(el){
if(!animIO||el.__alAnim)return;
el.__alAnim=1;el.setAttribute('data-offscreen','');animIO.observe(el);
}

function canvas(el,o){
o=o||{};
var st={el:el,dpr:1,width:0,height:0};
function fit(cw,ch){
if(cw!=null){st.width=cw;st.height=ch;}
var r=M.min(w.devicePixelRatio||1,DPR[tier],o.maxDpr||3),
W=M.max(1,M.round(st.width*r)),Hh=M.max(1,M.round(st.height*r));
if(W!==el.width||Hh!==el.height){el.width=W;el.height=Hh;loops.forEach(L=>{L.drawn=0;});schedule();}
st.dpr=r;
if(o.onResize)o.onResize(st);
}
function measure(){var b=el.getBoundingClientRect();fit(b.width,b.height);}
var ro=RO&&new RO(es=>{var b=es[es.length-1].contentRect;fit(b.width,b.height);});
if(ro)ro.observe(el);else measure();
function onQ(){fit();}
on(QE,onQ);
st.fit=measure;
st.stop=()=>{if(ro)ro.disconnect();w.removeEventListener(QE,onQ);};
return st;
}

function video(v,o){
if(v.__al)return v.__al;
o=o||{};
var want=o.autoplay!=null?!!o.autoplay:(v.autoplay||v.hasAttribute('data-autoplay')),
decor=o.decor!=null?!!o.decor:v.getAttribute('data-anim')==='decor',vis=!IO,by=0,user=0,ours=0;
v.autoplay=false;v.muted=true;v.playsInline=true;
if(v.preload!=='none')v.preload='metadata';
v.addEventListener('play',()=>{if(now()-ours>300)user=1;});
v.addEventListener('pause',()=>{if(now()-ours>300){want=false;by=0;user=0;}});
function update(){
ours=now();
if(!(vis&&!hidden&&!(decor&&tier==='low'))){if(!v.paused){v.pause();by=1;}return;}
if(reduced&&want&&!user){if(!v.paused)v.pause();return;}
if(v.paused&&(want||by)){by=0;var p=v.play();if(p&&p.catch)p.catch(e=>0);}
}
if(IO)new IO(es=>{vis=es[es.length-1].isIntersecting;update();},{rootMargin:'50px'}).observe(v);
on(QE,update);
v.__al={update:update};
vids.push(v.__al);update();
return v.__al;
}

var q=[],queued=0,ric=w.requestIdleCallback?w.requestIdleCallback.bind(w):cb=>{
return setTimeout(()=>{cb({timeRemaining:()=>0});},50);};
function idle(fn,timeout){q.push(fn);if(!queued){queued=1;ric(drain,{timeout:timeout||2000});}}
function drain(dl){
queued=0;
do{var f=q.shift();try{f();}catch(e){report(e);}}while(q.length&&dl.timeRemaining()>4);
if(q.length){queued=1;ric(drain,{timeout:2000});}
}

var SEL='[data-anim],video[autoplay],video[data-autoplay]',pend=[];
function one(el){if(el.tagName==='VIDEO')video(el);else observe(el);}
function scan(root){
root=root||d;
if(!root.querySelectorAll)return;
if(root.matches&&root.matches(SEL))one(root);
each(root.querySelectorAll(SEL),one);
}
function flush(){var a=pend;pend=[];a.forEach(n=>{if(n.isConnected)scan(n);});}
function onVis(){
hidden=d.hidden;
H.toggleAttribute('data-anim-off',hidden);
if(!hidden){last=0;schedule();}
vids.forEach(x=>{x.update();});
}
function onMotion(){
reduced=!!(mq&&mq.matches);
H.toggleAttribute('data-reduced-motion',reduced);
loops.forEach(L=>{L.drawn=0;});
vids.forEach(x=>{x.update();});
emit('antilag:motion',{reduced:reduced});
schedule();
}
function stats(){
return{tier:tier,ceil:ceil,forced:forced,ema:M.round(ema*10)/10,p95:M.round(calcP95()*10)/10,frames:frames,
loops:loops.length,running:loops.filter(L=>ok(L)&&(!reduced||L.essential)).length,
visibleAnims:seen,videos:vids.length,reduced:reduced};
}

var css=d.createElement('style');
css.textContent='html[data-anim-off] [data-anim],[data-anim][data-offscreen]{animation-play-state:paused!important}'+
'html[data-quality=low] [data-anim=decor]{animation:none!important}'+
'@media (prefers-reduced-motion:reduce){[data-anim]{animation:none!important;transition:none!important}}';
(d.head||H).appendChild(css);
tier=initTier();
H.setAttribute('data-quality',tier);
H.toggleAttribute('data-reduced-motion',reduced);
d.addEventListener('visibilitychange',onVis);
if(mq&&mq.addEventListener)mq.addEventListener('change',onMotion);
function boot(){
scan(d);warm=now()+3000;schedule();
if(w.MutationObserver&&d.body)new MutationObserver(ms=>{
ms.forEach(m=>{each(m.addedNodes,n=>{if(n.nodeType===1&&pend.push(n)===1)idle(flush);});});
}).observe(d.body,{childList:true,subtree:true});
}
if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',boot);else boot();

w.antilag={version:'1.1',loop:loop,canvas:canvas,video:video,idle:idle,observe:observe,scan:scan,stats:stats,
quality:()=>tier,reducedMotion:()=>reduced,
setQuality:t=>{if(t&&!(t in RANK))return;forced=t||null;setTier(t||(RANK[tier]>RANK[ceil]?ceil:tier),t?'forced':'auto');}};
})(window,document);
