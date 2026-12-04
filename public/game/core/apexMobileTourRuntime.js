/* Mobile Core P2 — native chapter director. No independent RAF, physics or weapon executor. */
(function install(root,R){
 'use strict';
 if(root.APEX_MOBILE_TOUR)return;
 const key='apex.mobile-core.tour.v1';let run=null,hud=null,modal=null,serial=0;
 const requested=()=>/(?:^\?|&)apexMobileCore=tour(?:&|$)/.test(root.location.search);
 const active=()=>!!(run?.state&&run.state===root.APEX_ARSENAL?.state&&run.state.active&&run.state.mobileTour);
 const paused=()=>active()&&run.phase!=='playing';
 const has=id=>!!run?.owned.has(id), evo=id=>!!run?.evolved.has(id);
 const css=(el,o)=>Object.assign(el.style,o);
 function profile(){try{const p=JSON.parse(root.localStorage.getItem(key)||'{}');return{attempts:Math.max(0,Number(p.attempts)||0),clears:Math.max(0,Number(p.clears)||0),bestStage:Math.max(0,Math.min(5,Number(p.bestStage)||0)),discoveries:Array.isArray(p.discoveries)?p.discoveries.filter(id=>R.evolutions.some(e=>e.id===id)):[]}}catch(_){return{attempts:0,clears:0,bestStage:0,discoveries:[]}}}
 function persist(won){if(!run||run.recorded)return;run.recorded=true;const p=profile();p.attempts++;if(won)p.clears++;p.bestStage=Math.max(p.bestStage,run.completed);p.discoveries=[...new Set(p.discoveries.concat([...run.evolved]))];try{root.localStorage.setItem(key,JSON.stringify(p))}catch(_){}}
 function dismiss(){modal?.remove();modal=null;root.APEX_MOBILE_FLICK?.clearInput()}
 function close(){if(run&&!run.recorded&&run.started)persist(false);dismiss();hud?.remove();hud=null;run=null}
 function mount(){if(hud)return;hud=root.document.createElement('div');hud.id='apex-mobile-tour-hud';css(hud,{position:'fixed',top:'max(4px, env(safe-area-inset-top))',left:'50%',transform:'translateX(-50%)',zIndex:'2147482000',background:'#251d38ee',color:'#fff4db',border:'1px solid #58d5bc',borderRadius:'10px',font:'bold 12px/1.35 system-ui,sans-serif',padding:'5px 10px',textAlign:'center',maxWidth:'94vw',pointerEvents:'none',whiteSpace:'pre-line'});root.document.body.appendChild(hud)}
 function showHUD(force=false){if(!run||!hud)return;const t=run.state?.time||0;if(!force&&t>=run.lastHud&&t-run.lastHud<.18)return;run.lastHud=t;const f=root.APEX_MOBILE_FLICK?.snapshot();hud.textContent=`TOUR 01 · ${run.stage+1}/5 · ${R.stages[run.stage].name}\nLV ${run.level} · ${run.level===9?'MAX':Math.floor(run.xp)+'/'+R.threshold(run.level)+' XP'} · ${run.kills} KO${f?' · FLICK '+f.charges+'/'+f.capacity:''}${run.armed?' · CHARGED':''}${run.evolved.size?' · '+[...run.evolved].map(id=>R.evolutions.find(e=>e.id===id).name).join(' + '):''}`}
 function panel(title,body,buttons){
  dismiss();const owner=run,d=root.document;modal=d.createElement('div');modal.id='apex-mobile-tour-panel';modal.setAttribute('role','dialog');modal.setAttribute('aria-label',title);modal.setAttribute('aria-modal','true');css(modal,{position:'fixed',inset:'0',zIndex:'2147483000',display:'grid',placeItems:'center',background:'#211a32d9',padding:'16px',boxSizing:'border-box',touchAction:'manipulation'});
  const box=d.createElement('section');css(box,{width:'min(440px, 100%)',maxHeight:'88vh',overflowY:'auto',boxSizing:'border-box',padding:'20px',borderRadius:'22px',background:'#fff1d9',color:'#2b223d',font:'600 15px/1.45 system-ui,sans-serif'});
  const h=d.createElement('h2');h.textContent=title;css(h,{margin:'0 0 10px',fontSize:'25px',fontWeight:'900'});box.appendChild(h);
  const p=d.createElement('p');p.textContent=body;css(p,{margin:'0 0 14px',whiteSpace:'pre-line'});box.appendChild(p);
  buttons.forEach(([label,desc,fn],i)=>{const b=d.createElement('button');b.type='button';const strong=d.createElement('strong');strong.textContent=label;b.appendChild(strong);if(desc){const small=d.createElement('small');small.textContent=desc;css(small,{display:'block',marginTop:'3px',fontWeight:'500',fontSize:'13px'});b.appendChild(small)}css(b,{display:'block',width:'100%',minHeight:'48px',padding:'11px 14px',marginTop:'8px',border:'2px solid #292039',borderRadius:'12px',background:['#ffd45a','#64dec3','#f7a7ce'][i%3],color:'#292039',textAlign:'left',font:'inherit',cursor:'pointer',touchAction:'manipulation'});b.addEventListener('click',e=>{e.stopPropagation();if(run!==owner||!modal?.contains(b)||b.disabled)return;b.disabled=true;fn()});box.appendChild(b)});
  modal.appendChild(box);d.body.appendChild(modal);showHUD(true)
 }
 function exitHome(){root.APEX_GOLD?.exitBattle?.();root.APEX_GOLD_SHELL_NAVIGATE?.('home');close()}
 function admit(token){return requested()&&!!run&&run.token===token&&run.phase==='starting'&&root.__apexGoldBattleHosted===true}
 const roster=token=>admit(token)?R.roster(run):null;
 function build(){
  if(!active())return;const p=run.player;p.baseSpeed=run.baseSpeed*(has('speed')?1.15:1);
  const max=1000+(has('vital')?200:0),diff=Math.max(0,max-p.maxHp);p.maxHp=max;p.hp=Math.min(max,p.hp+diff);run.maxHp=max;run.hp=p.hp;if(p.__hrRefHp!==undefined)p.__hrRefHp=max;
  const ct=root.APEX_HERO_REWORK?.byCombatant?.(p);for(const slot of ['A1','A2']){const k=ct?.skills?.[slot];if(!k||!Number.isFinite(k.cfg?.cooldown))continue;const base=k.__tourBaseCooldown??k.cfg.cooldown;k.__tourBaseCooldown=base;const next=base*(has('reset')?.75:1);if(k.cfg.cooldown!==next){k.cdLeft=Math.max(0,k.cdLeft*(next/Math.max(.001,k.cfg.cooldown)));k.cfg={...k.cfg,cooldown:next}}}
  root.APEX_MOBILE_FLICK?.setCapacity(has('double')?2:1)
 }
 function attach(state,bodies){if(!run||!state.mobileTour||run.phase!=='starting'||!bodies?.length)return false;run.state=state;run.actors=bodies;run.player=bodies[0];run.baseSpeed=run.player.baseSpeed;run.player.hp=Math.max(1,Math.min(run.hp,run.player.maxHp));run.pulses=[];run.killed=new Set();run.echoAt=0;run.armed=false;run.lastHud=-Infinity;if(run.stage===2&&run.challenge==='rush')for(const e of bodies.slice(1))e.baseSpeed*=1.18;return true}
 function afterInstall(){if(!active()||run.phase!=='starting')return;build();run.started=true;run.phase='playing';dismiss();mount();showHUD(true)}
 function startStage(){if(!run)return false;run.phase='starting';run.state=null;root.__apexArsenalBattleProfile='BOT';let ok=false;try{ok=root.startArsenalBattleMode?.('ROBOT','HUNTER',{mobileTour:run.token})===true}catch(err){root.console?.error?.('[mobile-tour] stage start failed',err)}if(!ok||!active()||run.phase!=='playing'){run.phase='error';if(root.APEX_ARSENAL?.state?.mobileTour)root.APEX_ARSENAL.state.over='TOUR_ERROR';panel('TOUR START FAILED','Native battle did not reach READY.',[['BACK TO HOME','',exitHome]]);return false}return true}
 function start(seed){if(!requested()||root.__apexGoldBattleHosted!==true)return false;close();run=R.create(Number.isFinite(seed)?seed:Math.floor(Math.random()*4294967296));run.token=++serial;run.completed=0;mount();return startStage()}
 function weapon(rng){if(!active())return null;const pool=R.weapons.filter(id=>root.APEX_ARSENAL_CONFIG?.isGun?.(id));if(!pool.length)return null;return pool[Math.min(pool.length-1,Math.floor((typeof rng==='function'?rng():run.random())*pool.length))]}
 function onFlick(b){if(active()&&run.phase==='playing'&&b===run.player&&has('kinetic'))run.armed=true}
 function nearest(b,range,omit){return run.actors.filter(a=>a.questTeam==='HOSTILE'&&a.hp>0&&a!==omit&&Math.hypot(a.x-b.x,a.y-b.y)<=range).sort((a,c)=>Math.hypot(a.x-b.x,a.y-b.y)-Math.hypot(c.x-b.x,c.y-b.y)||a.id-c.id)}
 function onBounce(b){if(!active()||run.phase!=='playing'||b!==run.player||!evo('pinball'))return;const t=nearest(b,270,null)[0];if(t&&run.pulses.length<6)run.pulses.push({target:t,amount:50,kind:'pinball'})}
 function modifyDamage(amount,source,target,label){if(!active()||run.phase!=='playing')return amount;const gun=String(label||'').startsWith('arsenal-');if(source===run.player&&target?.questTeam==='HOSTILE'&&gun){if(has('amp'))amount*=1.3;if(run.armed&&has('kinetic'))amount*=1.5}if(target===run.player&&source!==run.player){if(has('guard'))amount*=.8;if(run.stage===2&&run.challenge==='heavy'&&source?.questTeam==='HOSTILE')amount*=1.25}return amount}
 function onDamage(v,s,label,dealt){if(!active()||run.phase!=='playing'||s!==run.player||v?.questTeam!=='HOSTILE'||!(dealt>0))return;run.damage+=dealt;R.xp(run,dealt*.18);if(!String(label||'').startsWith('arsenal-'))return;if(run.armed)run.armed=false;if(!has('echo')||run.state.time<run.echoAt)return;run.echoAt=run.state.time+.7;const react=evo('reactor'),targets=nearest(v,react?420:310,v).slice(0,react?2:1);if(!targets.length&&v.hp>0)targets.push(v);targets.forEach((target,i)=>{if(run.pulses.length<6)run.pulses.push({target,amount:Math.min(react?90:55,dealt*(react?(i?.35:.6):.45)),kind:'echo'})})}
 function flush(){for(const e of run.pulses.splice(0,6)){if(run.player.hp<=0)break;if(e.target.hp<=0||!run.actors.includes(e.target)||!(e.amount>0))continue;const before=e.target.hp;e.target.takeDamage(e.amount,run.player,'tour-evolution-'+e.kind,false);if(e.target.hp<before)root.spawnShockwave?.(e.target.x,e.target.y,e.kind==='pinball'?'#5ee2c0':'#ff83bd',135)}}
 function nextStage(){if(!active())return;run.hp=Math.min(run.maxHp,run.player.hp+Math.round(run.maxHp*.12));run.stage++;startStage()}
 function result(won){run.phase=won?'win':'lose';run.state.over=won?'TOUR_CLEAR':'TOUR_KO';persist(won);panel(won?'CHAPTER CLEAR!':'NEWBOT DOWN',`Level ${run.level} · ${run.kills} KOs · ${Math.round(run.damage)} damage\n${run.evolved.size?[...run.evolved].map(id=>R.evolutions.find(e=>e.id===id).name).join(' + '):'No evolution discovered'}\nBest stage: ${profile().bestStage}/5`,[['NEW RUN','Start from level 1 with a fresh seed.',()=>start()],['BACK TO HOME','',exitHome]])}
 function intermission(){run.phase='intermission';if(run.stage===1){run.phase='roulette';const c=R.roulette(run);panel('CHAOS ROULETTE',`${c.name}\n${c.desc}\nA standard room is always available.`,[['ACCEPT CHALLENGE','Bonus 100 XP on clear.',()=>{R.accept(run,true);nextStage()}],['STANDARD ROOM','No extra risk.',()=>{R.accept(run,false);nextStage()}]]);return}panel('STAGE CLEAR',`Level ${run.level} · ${Math.ceil(run.player.hp)}/${run.maxHp} HP\nNext: ${R.stages[run.stage+1].name}. Recover 12% max HP between rooms.`,[['NEXT STAGE','Keep build and HP.',nextStage],['BACK TO HOME','End this run.',exitHome]])}
 function resume(){if(run.pending&&R.offer(run).length){upgrade();return}if(run.clearPending){run.clearPending=false;intermission();return}run.phase='playing';dismiss();showHUD(true)}
 function upgrade(){const offer=R.offer(run);if(!offer.length){resume();return}run.phase='upgrade';panel('LEVEL UP · '+run.level,`Choose a power. ${run.pending>1?run.pending+' choices waiting.':''}`,offer.map(c=>[c.name,c.desc,()=>{const unlocked=R.choose(run,c.id);if(!unlocked)return;build();if(unlocked.length){run.phase='evolution';panel(unlocked[0].name+' UNLOCKED!',unlocked.map(e=>`${e.name}: ${e.desc}`).join('\n'),[['CONTINUE','',resume]])}else resume()}]))}
 function afterFrame(dt){if(!active()||run.phase!=='playing')return;run.totalTime+=Math.max(0,dt||0);flush();for(const e of run.actors.slice(1))if(e.hp<=0&&!run.killed.has(e)){run.killed.add(e);run.kills++;R.xp(run,60)}run.hp=run.player.hp;const o=R.outcome(run.actors);if(o==='lose'){result(false);return}if(o==='clear'){run.completed=run.stage+1;run.state.over='TOUR_STAGE_CLEAR';if(run.stage===4){result(true);return}if(run.stage===2&&run.challenge)R.xp(run,100);run.clearPending=true}if(run.pending&&R.offer(run).length){upgrade();return}if(run.clearPending){run.clearPending=false;intermission();return}showHUD()}
 function snapshot(){return run?{seed:run.seed,phase:run.phase,stage:run.stage+1,level:run.level,xp:run.xp,hp:run.player?.hp??run.hp,kills:run.kills,damage:run.damage,owned:[...run.owned],evolved:[...run.evolved],challenge:run.challenge,completed:run.completed,seconds:run.totalTime}:null}
 root.APEX_MOBILE_TOUR=Object.freeze({requested,active,paused,start,close,admit,roster,attach,afterInstall,weapon,onFlick,onBounce,modifyDamage,onDamage,afterFrame,snapshot,profile,rules:R});root.apexMobileTourRuntime='ready'
})(window, (function rules(){
 const cards=[
 ['double','DOUBLE FLICK','Hold two Flick charges.'],
 ['kinetic','KINETIC CHARGE','Flick powers the next accepted gun hit (+50%).'],
 ['amp','AMPLIFIER','Gun damage +30%.'],
 ['echo','ECHO SHOT','Gun hits release a secondary pulse every 0.7s.'],
 ['guard','GUARD CORE','Take 20% less damage.'],
 ['vital','VITAL CORE','+200 max HP; restore the extra HP.'],
 ['reset','QUICK RESET','A1/A2 cooldowns 25% shorter.'],
 ['speed','SPRINT','Movement speed +15%.']
 ].map(([id,name,desc])=>({id,name,desc}));
 const evolutions=[{id:'pinball',name:'PINBALL DRIVE',requires:['double','kinetic'],desc:'A recharge bounce sends a 50 HP pulse to a nearby enemy.'},{id:'reactor',name:'CHAIN REACTOR',requires:['amp','echo'],desc:'Echo chains to up to two additional targets.'}];
 const challenges=[{id:'rush',name:'SPEED FREAKS',desc:'Enemies move 18% faster.'},{id:'heavy',name:'HEAVY HITTERS',desc:'Enemies deal 25% more damage.'},{id:'crowd',name:'CROWD SURF',desc:'One extra scout.'}];
 const stages=[{name:'WARM UP',enemies:[['scout',190],['scout',190]]},{name:'POWER UP',enemies:[['scout',220],['reaver',250]]},{name:'CHAOS ROOM',enemies:[['scout',200],['sentinel',260]]},{name:'EVOLUTION',enemies:[['scout',190],['reaver',240],['sentinel',240]]},{name:'HUNTER RIVAL',enemies:[['hunter',1050]]}];
 const weapons=['PISTOL','GLOCK_17','SMG','SHOTGUN','AK_47','SNIPER'];
 const threshold=l=>85+20*(l-1);
 function random(seed){let x=(seed>>>0)||0x12345678;return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return(x>>>0)/4294967296}}
 function sample(pool,n,rng){const a=pool.slice(),out=[];while(a.length&&out.length<n)out.push(a.splice(Math.floor(rng()*a.length),1)[0]);return out}
 function create(seed){return{seed:seed>>>0,random:random(seed),stage:0,level:1,xp:0,hp:1000,maxHp:1000,kills:0,damage:0,owned:new Set(),evolved:new Set(),pending:0,offer:[],challenge:null,challengeOffer:null,phase:'starting',totalTime:0}}
 function xp(r,n){if(!Number.isFinite(n)||n<=0)return;r.xp+=n;while(r.level<9&&r.xp>=threshold(r.level)){r.xp-=threshold(r.level);r.level++;r.pending++}if(r.level===9)r.xp=0}
 function offer(r){if(r.offer.length)return r.offer;if(!r.pending)return[];const pool=cards.filter(c=>!r.owned.has(c.id));if(!pool.length){r.pending=0;return[]}const follow=pool.filter(c=>evolutions.some(e=>e.requires.includes(c.id)&&e.requires.some(k=>r.owned.has(k))));const first=sample(follow,1,r.random);r.offer=first.concat(sample(pool.filter(c=>!first.includes(c)),3-first.length,r.random));return r.offer}
 function choose(r,id){if(!r.pending||!r.offer.some(c=>c.id===id)||r.owned.has(id))return null;r.owned.add(id);r.pending--;r.offer=[];const out=[];for(const e of evolutions)if(!r.evolved.has(e.id)&&e.requires.every(k=>r.owned.has(k))){r.evolved.add(e.id);out.push(e)}return out}
 function roulette(r){if(!r.challengeOffer)r.challengeOffer=sample(challenges,1,r.random)[0];return r.challengeOffer}
 function accept(r,yes){if(r.stage!==1||r.phase!=='roulette'||!r.challengeOffer)return false;r.challenge=yes?r.challengeOffer.id:null;return true}
 function roster(r){const def=stages[r.stage];if(!def)return[];const enemies=def.enemies.map(e=>e.slice());if(r.stage===2&&r.challenge==='crowd')enemies.push(['scout',190]);const pos=enemies.length===1?[[790,500]]:enemies.length===2?[[775,285],[775,715]]:[[755,230],[800,500],[755,770]];return[{questId:'NEWBOT',questTeam:'ALLY',hp:r.maxHp,x:215,y:500,kind:'newbot'},...enemies.map(([kind,hp],i)=>({questId:kind==='hunter'?'HUNTER':`TOUR-${r.stage+1}-${i+1}`,questTeam:'HOSTILE',hp,x:pos[i][0],y:pos[i][1],kind}))]}
 function outcome(a){if(!a[0]||a[0].hp<=0)return'lose';const enemies=a.filter(e=>e.questTeam==='HOSTILE');return enemies.length&&enemies.every(e=>e.hp<=0)?'clear':'playing'}
 return Object.freeze({cards,evolutions,challenges,stages,weapons,threshold,create,xp,offer,choose,roulette,accept,roster,outcome})
})());
