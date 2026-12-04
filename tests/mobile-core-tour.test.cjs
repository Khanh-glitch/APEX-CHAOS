const testNode=require('node:test');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
function test(R){
 const check=(x,m)=>{if(!x)throw Error(m)};let n=0;const ok=(x,m)=>{check(x,m);n++};
 const a=R.create(123),b=R.create(123);R.xp(a,300);R.xp(b,300);ok(a.level===3&&a.pending===2,'xp overflow');ok(JSON.stringify(R.offer(a))===JSON.stringify(R.offer(b)),'seeded choices');ok(R.offer(a).length===3,'3 choices');ok(R.choose(a,'not-offered')===null,'invalid rejected');const id=a.offer[0].id;ok(R.choose(a,id)!==null&&a.owned.has(id),'choice accepted');ok(R.choose(a,id)===null,'double click rejected');
 const e=R.create(9);e.owned.add('double');e.pending=1;ok(R.offer(e).some(c=>c.id==='kinetic'),'fusion offered');ok(R.choose(e,'kinetic').some(v=>v.id==='pinball'),'pinball');e.owned.add('amp');e.pending=1;ok(R.offer(e).some(c=>c.id==='echo'),'chain offered');ok(R.choose(e,'echo').some(v=>v.id==='reactor'),'reactor');
 const c=R.create(10);c.stage=1;c.phase='roulette';ok(!R.accept(c,true),'no invisible challenge');const o=R.roulette(c);ok(R.roulette(c)===o,'one roll');ok(R.accept(c,true)&&c.challenge===o.id,'accept');c.stage=2;c.challenge='crowd';ok(R.roster(c).length===4,'cap');c.stage=4;ok(R.roster(c).length===2&&R.roster(c)[1].kind==='hunter','rival');c.stage=0;const actors=R.roster(c);ok(R.outcome(actors)==='playing','not fake clear');actors[1].hp=0;ok(R.outcome(actors)==='playing','all enemies');actors[2].hp=0;ok(R.outcome(actors)==='clear','actual KO');actors[0].hp=0;ok(R.outcome(actors)==='lose','simultaneous loss');R.xp(c,1e6);ok(c.level===9&&c.pending===8,'cap');ok(R.weapons.length===6&&R.cards.length===8&&R.evolutions.length===2,'scope');return n
}
testNode('Tour progression, fusion, deterministic offers, roster and outcome rules',()=>{const window={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/game/core/apexMobileTourRuntime.js'),'utf8'),{window});test(window.APEX_MOBILE_TOUR.rules)});
