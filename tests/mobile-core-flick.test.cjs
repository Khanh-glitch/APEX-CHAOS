const test=require('node:test');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/game/core/apexMobileFlickRuntime.js'),'utf8');
function exercise(install){
  const check=(v,m)=>{if(!v)throw Error(m)};
  class Target{constructor(){this.l=new Map()}addEventListener(k,f){if(!this.l.has(k))this.l.set(k,new Set());this.l.get(k).add(f)}removeEventListener(k,f){this.l.get(k)?.delete(f)}fire(k,e={}){for(const f of this.l.get(k)||[])f(e)}count(){return [...this.l.values()].reduce((s,v)=>s+v.size,0)}}
  const w=new Target(),d=new Target(),c=new Target(),css=new Map([['touch-action',['pan-y','']]]);
  c.style={getPropertyValue:k=>css.get(k)?.[0]||'',getPropertyPriority:k=>css.get(k)?.[1]||'',setProperty:(k,v,p)=>css.set(k,[v,p]),removeProperty:k=>css.delete(k)};
  let now=0;w.location={search:'?apexMobileCore=flick'};w.document=d;w.performance={now:()=>now};w.gameState='ARSENAL';d.hidden=false;
  const state={active:true,battleMode:'BOT',time:0};w.APEX_ARSENAL={state};
  const b={x:220,y:500,hp:1000,data:{},dir:{x:1,y:0},hardCC(){return !!this.cc},hasStatus(k){return !!this[k]},setDir(x,y){this.dir={x,y}}};
  install(w);const f=w.APEX_MOBILE_FLICK,other={...b},p=(x,y)=>({pointerId:1,clientX:x,clientY:y,pointerType:'touch',isPrimary:true,preventDefault(){}});
  const swipe=(dx,dy,ms=100)=>{c.fire('pointerdown',p(40,40));now+=ms;c.fire('pointerup',p(40+dx,40+dy))};
  check(f.begin(state,b,c)&&c.count()===4,'start/bounded listeners');
  swipe(3,2);check(!f.beforeMove(b,true),'tap');swipe(0,40,500);check(!f.beforeMove(b,true),'hold');
  swipe(0,40);check(!f.beforeMove(other,true),'opponent');check(f.beforeMove(b,true)&&b.dir.y===1&&f.snapshot().charges===0,'heading and spend');
  state.time=.5;b.y=510;check(!f.onWall(b,'bottom',true),'edge exploit');b.y=800;check(!f.onWall(b,'bottom',false),'forced motion');
  check(f.onWall(b,'bottom',true)&&f.snapshot().charges===1,'valid recharge');
  swipe(40,0);b.cc=true;check(!f.beforeMove(b,false)&&f.snapshot().charges===1,'CC no cost');b.cc=false;
  swipe(40,0);w.fire('blur');check(!f.beforeMove(b,true),'blur');
  c.fire('pointerdown',p(40,40));c.fire('pointercancel',p(40,40));c.fire('pointerup',p(80,40));check(!f.beforeMove(b,true),'cancel');
  w.__apexBattlePaused=true;swipe(40,0);check(!f.beforeMove(b,true),'pause');w.__apexBattlePaused=false;
  f.end();check(c.count()===0&&w.count()===0&&d.count()===0&&css.get('touch-action')[0]==='pan-y'&&!css.has('pointer-events'),'cleanup');
  state.battleMode='LOCAL';check(!f.begin(state,b,c),'Local');state.battleMode='BOT';w.location.search='';check(!f.begin(state,b,c),'default');
  w.location.search='?apexMobileCore=flick';state.questMultiActor=true;check(!f.begin(state,b,c),'Quest');state.questMultiActor=false;
  check(f.begin(state,b,c)&&f.begin(state,b,c)&&c.count()===4,'rematch');f.end();
  return 'PASS: gesture, charge, wall travel, CC, pause, cancel, blur, teardown, mode isolation, rematch';
}
test('Flick controller acceptance and lifecycle',()=>{exercise(w=>vm.runInNewContext(source,{window:w}));});
