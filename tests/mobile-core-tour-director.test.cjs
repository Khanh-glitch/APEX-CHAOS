// Controller integration: simulated native Fighter damage/actor callbacks; not a browser or engine physics test.
const test=require('node:test');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/game/core/apexMobileTourRuntime.js'),'utf8');
function exerciseDirector(install) {
 const assert=(v,m)=>{if(!v)throw Error(m)};
 class Node {
   constructor(tag){this.tag=tag;this.style={};this.children=[];this.parent=null;this.textContent='';this.events={};this.disabled=false}
   appendChild(n){this.children.push(n);n.parent=this;return n}
   remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null}
   contains(n){return n===this||this.children.some(x=>x.contains(n))}
   setAttribute(k,v){this[k]=v}
   addEventListener(k,f){this.events[k]=f}
   click(){this.events.click?.({stopPropagation(){}})}
 }
 const document={body:new Node("body"),createElement:t=>new Node(t)},storage=new Map();
 const root={document,location:{search:"?apexMobileCore=tour"},__apexGoldBattleHosted:true,APEX_ARSENAL:{state:null},console:{error(){throw Error("native start failure")}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},APEX_ARSENAL_CONFIG:{isGun:()=>true},APEX_MOBILE_FLICK:{clearInput(){},setCapacity(n){this.cap=n},snapshot(){return{charges:this.cap||1,capacity:this.cap||1}}},APEX_HERO_REWORK:{byCombatant:p=>p.ct},spawnShockwave(){this.shocks=(this.shocks||0)+1}};
 let actors=[],starts=0,hitEvents=0,rolls=0;install(root);
 const T=root.APEX_MOBILE_TOUR;
 root.startArsenalBattleMode=(a,b,opts)=>{
   assert(a==="ROBOT"&&b==="HUNTER"&&T.admit(opts.mobileTour),"admission");
   const roster=T.roster(opts.mobileTour);
   root.APEX_ARSENAL.state={active:true,mobileTour:true,time:0,battleMode:"BOT"};
   actors=roster.map((a,i)=>({...a,id:i+1,maxHp:a.hp,baseSpeed:520,ct:{skills:{A1:{cfg:{cooldown:10},cdLeft:0},A2:{cfg:{cooldown:10},cdLeft:0}}},takeDamage(amount,source,label){const before=this.hp;this.hp=Math.max(0,this.hp-T.modifyDamage(amount,source,this,label));const actual=before-this.hp;T.onDamage(this,source,label,actual);hitEvents++;}}));
   assert(T.attach(root.APEX_ARSENAL.state,actors),"attach");T.afterInstall();starts++;return true;
 };
 const nodes=n=>[n,...n.children.flatMap(nodes)];
 const buttons=()=>nodes(document.body).filter(n=>n.tag==="button");
 const choose=(preferred=[])=>{const btn=buttons().find(n=>preferred.includes(n.children[0]?.textContent))||buttons()[0];assert(btn,"button exists");if(btn.children[0]?.textContent==="SPIN THE WHEEL")rolls++;btn.click()};
 const advance=(dt=.25)=>{root.APEX_ARSENAL.state.time+=dt;T.afterFrame(dt)};
 const priorities=["DOUBLE FLICK","KINETIC CHARGE","AMPLIFIER","ECHO SHOT","CONTINUE","SPIN THE WHEEL","ACCEPT CHALLENGE","NEXT STAGE"];
 assert(T.start(123)&&T.snapshot().stage===1&&!T.paused(),"launch");
 assert(T.weapon(()=>0)==="PISTOL"&&T.weapon(()=>.999)==="SNIPER","six gun selection");
 actors[0].hp=650;
 actors[1].takeDamage(190,actors[0],"arsenal-pistol");advance();
 assert(T.snapshot().kills===1&&T.snapshot().level>=2&&T.paused(),"one KO grants XP and pauses");
 let guard=0;while(T.snapshot().phase==="upgrade"||T.snapshot().phase==="evolution"){choose(priorities);assert(++guard<20,"upgrade bounded")}
 assert(T.snapshot().phase==="playing"&&T.snapshot().stage===1,"one foe remains");
 for(let stage=1;stage<=5;stage++){
   assert(T.snapshot().stage===stage,"stage index");
   for(const enemy of actors.slice(1))if(enemy.hp>0)enemy.takeDamage(1e5,actors[0],"arsenal-pistol");
   advance();
   let loops=0;
   while(["upgrade","evolution","intermission","roulette"].includes(T.snapshot().phase)){
      assert(++loops<20,"bounded stage modal");choose(priorities);
   }
   if(stage===1){const max=actors[0].maxHp;assert(T.snapshot().stage===2&&T.snapshot().hp===(max===1200?994:770),"HP carry + 12% recovery");}
 }
 assert(T.snapshot().phase==="win"&&T.snapshot().completed===5&&T.profile().clears===1&&starts===5,"full 5-stage lifecycle");
 assert(rolls===1&&T.snapshot().challenge,"one optional roll");
 assert(T.profile().discoveries.length===2,"both evolutions persist");
 const count=T.profile().attempts;
 T.afterFrame(100);assert(T.profile().attempts===count,"result idempotent");
 choose(["NEW RUN"]);assert(T.snapshot().stage===1&&T.snapshot().level===1&&T.snapshot().owned.length===0,"restart clean");
 actors[0].hp=0;advance();assert(T.snapshot().phase==="lose"&&T.profile().attempts===2&&T.profile().clears===1,"KO persists loss");
 T.close();assert(!T.active()&&document.body.children.length===0&&T.profile().attempts===2,"close clean");
 root.location.search="";assert(!T.start(2),"query off");
 return {starts,hitEvents,rolls,profile:T.profile()};
}
test('Tour director: all 5 encounters, level-up, optional Roulette, both evolutions, HP carry, persistence, restart, exit',()=>exerciseDirector(window=>vm.runInNewContext(source,{window})));
