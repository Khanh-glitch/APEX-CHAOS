/* APEX Mobile Core P1: opt-in native locomotion; no independent frame loop. */
(function installMobileFlick(root) {
  'use strict';
  if (root.APEX_MOBILE_FLICK) return;
  const RULES=Object.freeze({minSwipePx:18,maxGestureMs:450,minTravel:130,minRechargeSec:.18,maxCharges:1});
  let live=null;
  const enabled=()=>/(?:^\?|&)apexMobileCore=(?:flick|tour|1)(?:&|$)/.test(root.location.search);
  const active=(m=live)=>!!(m&&m.state===root.APEX_ARSENAL?.state&&m.state.active&&!m.state.over&&
    !m.state.labMode&&(!m.state.questMultiActor||m.state.mobileTour)&&m.state.battleMode==='BOT'&&
    root.gameState==='ARSENAL'&&!root.__apexBattlePaused&&!root.APEX_MOBILE_TOUR?.paused()&&!root.document.hidden&&m.body.hp>0&&!m.body.withdrawn);
  const blocked=f=>!!(f.data?.positionLocked||f.data?.__hrHoldBody||f.hardCC?.()||
    f.hasStatus?.('push')||f.hasStatus?.('root')||root.APEX_HERO_REWORK?.AIL?.StatusResolver?.has?.(f,'ROOT'));
  function release(m){
    if(!m?.gesture)return;const id=m.gesture.id;m.gesture=null;
    try{if(m.canvas.hasPointerCapture?.(id))m.canvas.releasePointerCapture(id)}catch(_){}
  }
  function clearInput(m=live){if(m){release(m);m.pending=null}}
  function end(){
    const m=live;if(!m)return;live=null;clearInput(m);
    for(const [node,type,fn] of m.listeners)node.removeEventListener(type,fn);
    for(const [k,v,p] of m.styles){if(v)m.canvas.style.setProperty(k,v,p);else m.canvas.style.removeProperty(k)}
  }
  function begin(state,body,canvas){
    end();if(!enabled()||!state||!body||!canvas||state.battleMode!=='BOT'||state.labMode||
      (state.questMultiActor&&!state.mobileTour))return false;
    const m=live={state,body,canvas,charges:1,capacity:1,gesture:null,pending:null,spentAt:-Infinity,spentX:0,spentY:0,casts:0,recharges:0,rejected:0,listeners:[],styles:[]};
    for(const k of ['touch-action','pointer-events']){
      m.styles.push([k,canvas.style.getPropertyValue(k),canvas.style.getPropertyPriority(k)]);
      canvas.style.setProperty(k,k==='touch-action'?'none':'auto','important');
    }
    function on(node,type,fn){node.addEventListener(type,fn);m.listeners.push([node,type,fn])}
    on(canvas,'pointerdown',e=>{
      if(!active(m)||blocked(body)||!m.charges||m.pending||m.gesture||e.isPrimary===false||(e.pointerType==='mouse'&&e.button!==0))return;
      e.preventDefault();m.gesture={id:e.pointerId,x:e.clientX,y:e.clientY,at:root.performance.now()};
      try{canvas.setPointerCapture?.(e.pointerId)}catch(_){}
    });
    on(canvas,'pointerup',e=>{
      const g=m.gesture;if(!g||g.id!==e.pointerId)return;
      e.preventDefault();release(m);
      if(!active(m)||blocked(body)||!m.charges||root.performance.now()-g.at>RULES.maxGestureMs)return;
      const dx=e.clientX-g.x,dy=e.clientY-g.y,d=Math.hypot(dx,dy);
      if(Number.isFinite(d)&&d>=RULES.minSwipePx)m.pending={x:dx/d,y:dy/d};
    });
    for(const type of ['pointercancel','lostpointercapture'])on(canvas,type,e=>{if(m.gesture?.id===e.pointerId)clearInput(m)});
    on(root,'blur',()=>clearInput(m));
    on(root.document,'visibilitychange',()=>{if(root.document.hidden)clearInput(m)});
    return true;
  }
  // Consume at the native locomotion boundary, after hero movement decisions.
  function beforeMove(body,ordinaryAllowed){
    const m=live;if(!m||m.body!==body)return false;
    if(!active(m)||!ordinaryAllowed||blocked(body)){if(m.pending)m.rejected++;clearInput(m);return false}
    const p=m.pending;if(!p)return false;m.pending=null;
    if(!m.charges){m.rejected++;return false}
    body.setDir(p.x,p.y);m.charges--;m.casts++;
    m.spentAt=Number(m.state.time)||0;m.spentX=body.x;m.spentY=body.y;
    root.APEX_MOBILE_TOUR?.onFlick(body);
    return true;
  }
  // Genuine wall response + meaningful displacement, not repeated edge contact.
  function onWall(body,side,ordinaryAllowed){
    const m=live;if(!m||m.body!==body||!active(m)||!ordinaryAllowed||blocked(body)||
      !side||body.data?.wallInteractionBlocked||m.charges>=m.capacity)return false;
    if((Number(m.state.time)||0)-m.spentAt<RULES.minRechargeSec||Math.hypot(body.x-m.spentX,body.y-m.spentY)<RULES.minTravel)return false;
    m.charges=m.capacity;m.recharges++;root.APEX_MOBILE_TOUR?.onBounce(body);return true;
  }
  function setCapacity(n){
    const m=live;if(!m||!m.state.mobileTour)return false;
    const next=Math.max(1,Math.min(2,Math.floor(Number(n)||1)));
    m.charges=Math.min(next,m.charges+Math.max(0,next-m.capacity));m.capacity=next;return true;
  }
  function drawHUD(c){
    const m=live;if(!active(m)||!c)return;
    const w=c.canvas.width,h=c.canvas.height,s=w/1000,x=18*s,y=h-68*s;
    c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';c.filter='none';
    c.fillStyle='#241d35';c.fillRect(x,y,370*s,50*s);c.fillStyle=m.charges?'#65eed0':'#f7ce5a';
    c.font=`bold ${25*s}px system-ui,sans-serif`;c.textAlign='left';c.textBaseline='middle';
    c.fillText(m.charges?`FLICK ${m.charges}/${m.capacity} · SWIPE`:'FLICK · BOUNCE TO RECHARGE',x+10*s,y+25*s,350*s);c.restore();
  }
  const snapshot=()=>live?Object.freeze({charges:live.charges,capacity:live.capacity,casts:live.casts,recharges:live.recharges,rejected:live.rejected,pending:!!live.pending}):null;
  root.APEX_MOBILE_FLICK=Object.freeze({begin,end,beforeMove,onWall,clearInput,drawHUD,setCapacity,snapshot,rules:RULES});
  root.apexMobileFlickRuntime='ready';
})(window);
