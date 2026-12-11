export const missions = {
  "connect": {
    "title": "Connect a data source",
    "question": "How do I connect my first data source?",
    "page": "sources",
    "steps": [
      "nav-sources",
      "connect",
      "confirm-source"
    ],
    "instructions": [
      "Open Data sources in the workspace.",
      "Choose Connect source to start the setup.",
      "Click Continue to connect the sample source."
    ],
    "done": "All set. Your sample source is connected."
  },
  "invite": {
    "title": "Invite a teammate",
    "question": "How can I invite a teammate to this workspace?",
    "page": "team",
    "steps": [
      "nav-team",
      "invite",
      "confirm-invite"
    ],
    "instructions": [
      "Open Team in the workspace.",
      "Choose Invite teammate.",
      "Click Continue to send the sample invitation."
    ],
    "done": "Done. Your sample invitation is ready."
  },
  "feedback": {
    "title": "Share feedback",
    "question": "Where can I tell you how setup went?",
    "page": "overview",
    "steps": [
      "nav-overview",
      "feedback",
      "confirm-feedback"
    ],
    "instructions": [
      "Return to Overview.",
      "Open the quick feedback card.",
      "Choose a rating, then click Continue."
    ],
    "done": "Thank you! Your feedback is recorded."
  }
};
export function initial(mission="connect"){return {mission,page:"home",step:0,dialog:null,guide:false,rating:0,done:false};}
export function transition(s,action,missionData){
  const m=missionData[s.mission];
  if(action==="guide")return {...s,guide:true};
  if(action==="reset")return initial(s.mission);
  if(action.startsWith("mission:")&&Object.hasOwn(missionData,action.slice(8)))return initial(action.slice(8));
  if(action==="close")return {...s,dialog:null,step:Math.min(s.step,1),rating:0};
  if(action.startsWith("rating:")&&s.dialog==="feedback"){const rating=Number(action.slice(7));return rating>=1&&rating<=5?{...s,rating}:s;}
  if(action.startsWith("nav-")){
    const page=action.slice(4);if(!["home","overview","sources","team"].includes(page))return s;
    return {...s,page,dialog:null,step:s.done?3:page===m.page?Math.max(1,s.step===2?1:s.step):0};
  }
  const open={connect:["sources","source","connect"],invite:["team","invite","invite"],feedback:["overview","feedback","feedback"]}[action];
  if(open&&s.page===open[0]&&open[2]!==s.mission)return {...initial(open[2]),page:s.page,guide:s.guide,dialog:open[1],step:2};
  if(s.done)return s;
  if(open&&s.page===open[0]&&action===m.steps[1])return {...s,dialog:open[1],step:2};
  if(action===m.steps[2]&&s.step===2&&s.dialog&&(s.dialog!=="feedback"||s.rating>0))return {...s,dialog:null,step:3,done:true};
  return s;
}
export function target(s,missionData){if(!s.guide||s.done)return null;const m=missionData[s.mission];return s.step===2&&s.dialog==="feedback"&&!s.rating?"rating:5":m.steps[s.step];}

// Keep the real cursor hotspot intact; only its attached label may flip.
export function visitorPlacement(x,y,width,height,labelWidth=41,labelHeight=22,pointerWidth=31,pointerHeight=34){
  const offsetX=Math.round(pointerWidth*.73),offsetY=Math.round(pointerHeight*.68);
  return {x,y,labelX:x+offsetX+labelWidth>width-4?-labelWidth-5:offsetX,labelY:y+offsetY+labelHeight>height-4?-labelHeight-5:offsetY};
}
// Prefer space next to the target, without covering it or the status chip.
export function calloutPlacement(targetRect,stageWidth,stageHeight,bubbleWidth,bubbleHeight,obstacles=[],pointerWidth=31,pointerHeight=34){
  const pad=10,gap=14;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(Math.max(lo,hi),v));
  const w=bubbleWidth,h=bubbleHeight,t=targetRect;
  const x=clamp(t.right-3,2,stageWidth-pointerWidth),y=clamp(t.bottom-3,2,stageHeight-pointerHeight);
  const candidates=[
    [t.right+gap,t.bottom+gap],[t.left-w-gap,t.bottom+gap],
    [t.right+gap,t.top-h-gap],[t.left-w-gap,t.top-h-gap],
    [t.left,t.bottom+gap],[t.left,t.top-h-gap],
    [t.right+gap,t.top],[t.left-w-gap,t.top]
  ];
  const area=(r,q)=>Math.max(0,Math.min(r.right,q.right)-Math.max(r.left,q.left))*Math.max(0,Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top));
  let best=null,score=Infinity;
  for(const [rawX,rawY] of candidates){
    const bx=clamp(rawX,pad,stageWidth-w-pad),by=clamp(rawY,pad,stageHeight-h-pad);
    const rect={left:bx,top:by,right:bx+w,bottom:by+h};
    const cost=area(rect,t)*100+obstacles.reduce((sum,o)=>sum+area(rect,o)*3,0)+Math.abs(bx-rawX)+Math.abs(by-rawY)+Math.hypot(bx-x,by-y)*.05;
    if(cost<score){best={x,y,bubbleX:bx-x,bubbleY:by-y};score=cost;}
  }
  return best;
}
export function instructionFor(s,missionData){
  const action=target(s,missionData);
  const copy={
    "nav-sources":"Open Data sources to find your integrations.",
    "connect":"Click Connect source to add your first integration.",
    "confirm-source":"Click Continue to finish connecting your source.",
    "nav-team":"Open Team to manage your workspace members.",
    "invite":"Click Invite teammate to add a team member.",
    "confirm-invite":"Click Continue to send the sample invitation.",
    "nav-overview":"Open Overview to find the feedback option.",
    "feedback":"Click Give feedback to open the survey.",
    "rating:5":"Choose a rating to tell us how setup went.",
    "confirm-feedback":"Click Continue to submit your rating."
  };
  return action?copy[action]||missionData[s.mission].instructions[s.step]||"Follow the highlighted action.":"";
}


// Card identity remains stable across the mock pages, allowing actual FLIP reordering.
export function cardOrder(s){
  // Card 0 is the result card; it moves into the first slot only after Continue.
  return s.done?[0,1,2,3,4,5]:[1,2,0,3,4,5];
}
export function shouldShuffle(previous,next,action){
  return !previous.done&&next.done&&previous.mission===next.mission&&
    previous.page===next.page&&["confirm-source","confirm-invite","confirm-feedback"].includes(action);
}

export const DEMO_REPLAY_DELAY = 4000;
// The only automatic action is resetting a completed demonstration.
export function nextDemoAction(s){
  return s.done?"reset":null;
}
export function demoDelay(s){
  return s.done?DEMO_REPLAY_DELAY:null;
}
export function guidedState(s){
  return {...s,guide:true};
}

export const GEO_STATIC_AVATAR="/images/geo-blob/static.webp";
export const GEO_THINKING_AVATAR="/images/geo-blob/thinking.webp";
export function heroAvatarSource({visible,documentHidden,reducedMotion,guiding,done,failed=false}){
  return visible&&!documentHidden&&!reducedMotion&&guiding&&!done&&!failed
    ?GEO_THINKING_AVATAR:GEO_STATIC_AVATAR;
}

export function mount(root,missionData){
  let s=guidedState(initial()), timer=0, raf=0, visible=false;
  const cardAnimations=new Set();
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  const desktop=window.matchMedia("(min-width: 800px) and (hover: hover) and (pointer: fine)");
  const $=q=>root.querySelector(q), $$=q=>Array.from(root.querySelectorAll(q));
  const stage=$("[data-stage]"), cursor=$("[data-visitor]"), geo=$("[data-agent]");
  // One shared cached animated asset; keep the static fallback for inactive states.
  const avatars=$$("[data-geo-avatar]");
  let animationFailed=false;
  function syncAvatars(){
    const src=heroAvatarSource({visible,documentHidden:document.hidden,reducedMotion:reduced.matches,guiding:s.guide,done:s.done,failed:animationFailed});
    avatars.forEach(img=>{
      const desired=img.closest("[hidden]")?GEO_STATIC_AVATAR:src;
      if(img.getAttribute("src")!==desired)img.setAttribute("src",desired);
    });
  }
  avatars.forEach(img=>{
    const loaded=()=>{if(img.naturalWidth>0)img.dataset.loaded="true";};
    const error=()=>{
      if(img.getAttribute("src")===GEO_THINKING_AVATAR){
        animationFailed=true;syncAvatars();
      }else delete img.dataset.loaded;
    };
    img.addEventListener("load",loaded);
    img.addEventListener("error",error);
    if(img.complete){if(img.naturalWidth>0)loaded();else error();}
  });
  function visibleCards(){return $$("[data-page]:not([hidden]) [data-card-index]");}
  function cancelCards(){for(const animation of cardAnimations)animation.cancel();cardAnimations.clear();}
  function snapshotCards(){
    if(reduced.matches||!visible||document.hidden)return null;
    return new Map(visibleCards().map(card=>[card.dataset.cardIndex,card.getBoundingClientRect()]));
  }
  function animateCards(before){
    cancelCards();
    if(!before||reduced.matches||!visible||document.hidden)return;
    const cards=visibleCards();
    const positions=cards.map(card=>({card,old:before.get(card.dataset.cardIndex),next:card.getBoundingClientRect()}));
    for(const {card,old,next} of positions){
      if(!old||typeof card.animate!=="function")continue;
      const dx=old.left-next.left,dy=old.top-next.top;
      if(Math.abs(dx)+Math.abs(dy)<1)continue;
      const animation=card.animate([{transform:"translate("+dx+"px,"+dy+"px) scale(.985)",opacity:.86},{transform:"translate(0,0) scale(1)",opacity:1}],{duration:540,delay:Math.min(Number(card.dataset.cardIndex)*24,100),easing:"cubic-bezier(.22,.75,.22,1)",fill:"both"});
      cardAnimations.add(animation);
      animation.onfinish=()=>{cardAnimations.delete(animation);animation.cancel();};
      animation.oncancel=()=>cardAnimations.delete(animation);
    }
  }
  const show=(q,value)=>{const el=$(q);if(el)el.hidden=!value;};
  const write=(q,value)=>{const el=$(q);if(el&&el.textContent!==value)el.textContent=value;};
  function stop(){window.clearTimeout(timer);timer=0;}
  function clearCursor(){
    window.cancelAnimationFrame(raf);raf=0;cursor.hidden=true;delete stage.dataset.customCursor;
  }
  const localRect=(r,b)=>({left:r.left-b.left,top:r.top-b.top,right:r.right-b.left,bottom:r.bottom-b.top});
  function position(){
    const selector=target(s,missionData);
    $$("[data-highlight]").forEach(el=>el.removeAttribute("data-highlight"));
    if(!selector){geo.hidden=true;syncAvatars();return;}
    const el=$$("[data-action]").find(el=>el.dataset.action===selector&&!el.closest("[hidden]"));
    if(!el){geo.hidden=true;syncAvatars();return;}
    el.setAttribute("data-highlight","");
    if(!visible||document.hidden){geo.hidden=true;syncAvatars();return;}
    const r=el.getBoundingClientRect(), b=stage.getBoundingClientRect();
    const bubble=$("[data-agent-callout]");
    write("[data-agent-message]",instructionFor(s,missionData));
    geo.style.setProperty("--stage-width",b.width+"px");
    geo.hidden=false;
    syncAvatars();
    const panel=$(s.mission==="connect"?"[data-geo-chip]":"[data-chat-panel]");
    const obstacles=panel&&!panel.hidden?[localRect(panel.getBoundingClientRect(),b)]:[];
    const p=calloutPlacement(localRect(r,b),b.width,b.height,bubble.offsetWidth,bubble.offsetHeight,obstacles,geo.offsetWidth,geo.offsetHeight);
    geo.style.setProperty("--bubble-x",p.bubbleX+"px");
    geo.style.setProperty("--bubble-y",p.bubbleY+"px");
    geo.style.transform="translate("+p.x+"px,"+p.y+"px)";
  }
  function render(){
    const m=missionData[s.mission];
    $$("[data-mission]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.mission===s.mission)));
    $$("[data-page]").forEach(el=>el.hidden=el.dataset.page!==s.page);
    const order=cardOrder(s);
    visibleCards().forEach(card=>card.style.order=String(order.indexOf(Number(card.dataset.cardIndex))));
    $$("[data-nav]").forEach(el=>{if(el.dataset.nav===s.page)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current");});
    $$("[data-dialog]").forEach(el=>el.hidden=el.dataset.dialog!==s.dialog);
    show("[data-dialog-layer]",!!s.dialog);
    const dialogLayer=$("[data-dialog-layer]");const background=$("[data-workspace]");background.inert=!!s.dialog;
    if(dialogLayer)dialogLayer.setAttribute("aria-hidden",String(!s.dialog));
    write("[data-question]",m.question);
    write("[data-answer]",s.done?m.done:s.guide?m.instructions[s.step]:"Of course. I’ll show you where to go.");
    write("[data-progress]",s.done?"Complete":s.guide?"Step "+(s.step+1)+" of 3":"Ready to guide");
    root.dataset.mission=s.mission;
    root.dataset.completed=String(s.done);
    const intelligent=s.mission==="connect";
    show("[data-geo-chip]",intelligent);
    show("[data-chat-panel]",!intelligent);
    const chip=$("[data-geo-chip]");
    chip.dataset.state=s.done?"done":s.guide?"working":"ready";
    write("[data-chip-message]",s.done?"Source connected":s.guide?"Geo is working":"Geo is ready");
    write("[data-chip-instruction]",s.done?m.done:instructionFor(s,missionData));
    show("[data-chip-guide]",!s.guide&&!s.done);
    show("[data-guide]",!s.guide&&!s.done);
    show("[data-finished]",s.done);
    show("[data-source-result]",s.done&&s.mission==="connect");
    show("[data-invite-result]",s.done&&s.mission==="invite");
    show("[data-feedback-result]",s.done&&s.mission==="feedback");
    write("[data-source-count]",s.done&&s.mission==="connect"?"1":"0");
    write("[data-source-status]",s.done&&s.mission==="connect"?"Sample source connected":"Ready to connect");
    write("[data-member-status]",s.done&&s.mission==="invite"?"1 sample invitation pending":"Your sample team");
    ["connect","invite","feedback"].forEach(action=>{const el=$("[data-action='"+action+"']");el.disabled=s.done&&s.mission===action;});
    $$("[data-rating]").forEach(el=>el.setAttribute("aria-pressed",String(Number(el.dataset.rating)===s.rating)));
    $("[data-action='confirm-feedback']").disabled=!s.rating;
    $$("[data-step-dot]").forEach((el,i)=>el.dataset.state=s.done||i<s.step?"complete":s.guide&&i===s.step?"active":"waiting");
    position();
  }
  function apply(action,manual){
    // A timer must never navigate, open a dialog, pick a rating, or confirm a task.
    if(!manual&&(action!=="reset"||!s.done))return;
    const old=s.dialog,previous=s;
    let next=transition(s,action,missionData);
    if(action==="reset"||action.startsWith("mission:"))next=guidedState(next);
    const shuffle=shouldShuffle(previous,next,action),before=shuffle?snapshotCards():null;
    if(shuffle||previous.page!==next.page||previous.mission!==next.mission||action==="reset"||action.startsWith("mission:"))cancelCards();
    s=next;render();
    if(shuffle)animateCards(before);
    if(manual&&action==="guide"){const next=$$("[data-action]").find(el=>el.dataset.action===target(s,missionData)&&!el.closest("[hidden]"));next?.focus({preventScroll:true});}
    if(manual&&s.dialog!==old){
      if(s.dialog){const panel=$("[data-dialog='"+s.dialog+"']");panel?.querySelector("button")?.focus({preventScroll:true});}
      else {const el=s.done?$("[data-action='mission:"+s.mission+"']"):$$("[data-action]").find(e=>e.dataset.action===missionData[s.mission].steps[1]&&!e.closest("[hidden]"));el?.focus({preventScroll:true});}
    }
  }
  function schedule(){
    stop();
    const delay=demoDelay(s);
    if(delay===null||!visible||document.hidden||reduced.matches)return;
    timer=window.setTimeout(()=>{
      timer=0;
      if(!visible||document.hidden||reduced.matches||!s.done)return;
      const action=nextDemoAction(s);
      if(action==="reset")apply(action,false);
    },delay);
  }
  root.addEventListener("click",e=>{
    const el=e.target.closest("button");if(!el||!root.contains(el)||el.disabled)return;
    const action=el.dataset.action;if(!action)return;
    stop();
    apply(action,true);
    if(s.done)schedule();
  });
  root.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&s.dialog){e.preventDefault();stop();apply("close",true);}
  });
  function trackPointer(e){
    if(e.pointerType!=="mouse"||!desktop.matches||reduced.matches||!visible||document.hidden){clearCursor();return;}
    const clientX=e.clientX,clientY=e.clientY;
    const paint=()=>{
      raf=0;
      if(!desktop.matches||reduced.matches||!visible||document.hidden){clearCursor();return;}
      const b=stage.getBoundingClientRect(),x=clientX-b.left,y=clientY-b.top;
      if(x<0||y<0||x>b.width||y>b.height){clearCursor();return;}
      cursor.hidden=false;
      const label=cursor.querySelector("b");
      const p=visitorPlacement(x,y,b.width,b.height,label.offsetWidth,label.offsetHeight,cursor.offsetWidth,cursor.offsetHeight);
      cursor.style.transform="translate("+p.x+"px,"+p.y+"px)";
      cursor.style.setProperty("--label-x",p.labelX+"px");
      cursor.style.setProperty("--label-y",p.labelY+"px");
      stage.dataset.customCursor="true";
    };
    window.cancelAnimationFrame(raf);
    if(cursor.hidden)paint();else raf=window.requestAnimationFrame(paint);
  }
  stage.addEventListener("pointerenter",trackPointer,{passive:true});
  stage.addEventListener("pointermove",trackPointer,{passive:true});
  stage.addEventListener("pointerleave",clearCursor);
  stage.addEventListener("pointercancel",clearCursor);
  window.addEventListener("blur",clearCursor);
  window.addEventListener("scroll",clearCursor,{passive:true,capture:true});
  const onVisibility=()=>{if(document.hidden){stop();clearCursor();cancelCards();}else schedule();position();};
  document.addEventListener("visibilitychange",onVisibility);
  if("IntersectionObserver" in window){const observer=new IntersectionObserver(entries=>{
    visible=entries[0].intersectionRatio>=.25;position();
    if(!visible){stop();clearCursor();cancelCards();return;}
    schedule();
  },{threshold:.25});observer.observe(root);}else{visible=true;}
  if("ResizeObserver" in window){const resizeObserver=new ResizeObserver(()=>{clearCursor();cancelCards();position();});resizeObserver.observe(stage);}
  reduced.addEventListener("change",()=>{if(reduced.matches){stop();clearCursor();cancelCards();}else schedule();position();});
  desktop.addEventListener("change",()=>{clearCursor();position();});
  render();
  root.dataset.ready="true";
}
