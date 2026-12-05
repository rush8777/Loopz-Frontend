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
      "Connect the sample source to finish."
    ],
    "done": "Your sample source is connected. You can now see activity from it."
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
      "Send the sample invitation."
    ],
    "done": "Invitation sent in this demo. Your teammate appears in the workspace."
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
      "Choose a rating and send your feedback."
    ],
    "done": "Feedback recorded in the demo. Thanks for helping improve setup."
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
export function mount(root,missionData){
  let s=initial(), timer=0, raf=0, visible=false, auto=false, started=false, interacted=false, resizeObserver;
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  const desktop=window.matchMedia("(min-width: 800px) and (pointer: fine)");
  const $=q=>root.querySelector(q), $$=q=>Array.from(root.querySelectorAll(q));
  const stage=$("[data-stage]"), cursor=$("[data-visitor]"), geo=$("[data-agent]");
  const show=(q,value)=>{const el=$(q);if(el)el.hidden=!value;};
  const write=(q,value)=>{const el=$(q);if(el&&el.textContent!==value)el.textContent=value;};
  function stop(){auto=false;window.clearTimeout(timer);timer=0;write("[data-play-label]","Watch demo");$("[data-play]").setAttribute("aria-pressed","false");}
  function position(){
    const selector=target(s,missionData);
    $$("[data-highlight]").forEach(el=>el.removeAttribute("data-highlight"));
    if(!selector){geo.hidden=true;return;}
    const el=$$("[data-action]").find(el=>el.dataset.action===selector&&!el.closest("[hidden]"));
    if(!el){geo.hidden=true;return;}
    el.setAttribute("data-highlight","");
    if(!desktop.matches||reduced.matches||!visible){geo.hidden=true;return;}
    const r=el.getBoundingClientRect(), b=stage.getBoundingClientRect();
    const x=Math.max(4,Math.min(b.width-64,r.right-b.left-12)),y=Math.max(4,Math.min(b.height-30,r.bottom-b.top-4));
    geo.style.transform="translate("+x+"px,"+y+"px)";
    geo.hidden=false;
  }
  function render(){
    const m=missionData[s.mission];
    $$("[data-mission]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.mission===s.mission)));
    $$("[data-page]").forEach(el=>el.hidden=el.dataset.page!==s.page);
    $$("[data-nav]").forEach(el=>{if(el.dataset.nav===s.page)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current");});
    $$("[data-dialog]").forEach(el=>el.hidden=el.dataset.dialog!==s.dialog);
    show("[data-dialog-layer]",!!s.dialog);
    const dialogLayer=$("[data-dialog-layer]");const background=$("[data-workspace]");background.inert=!!s.dialog;
    if(dialogLayer)dialogLayer.setAttribute("aria-hidden",String(!s.dialog));
    write("[data-question]",m.question);
    write("[data-answer]",s.done?m.done:s.guide?m.instructions[s.step]:"I can take you there. Follow the cue or explore the workspace yourself.");
    write("[data-progress]",s.done?"Complete":s.guide?"Step "+(s.step+1)+" of 3":"Ready to guide");
    write("[data-goal]",m.title);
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
    const old=s.dialog;
    s=transition(s,action,missionData);render();
    if(manual&&action==="guide"){const next=$("[data-action]").find(el=>el.dataset.action===target(s,missionData)&&!el.closest("[hidden]"));next?.focus({preventScroll:true});}
    if(manual&&s.dialog!==old){
      if(s.dialog){const panel=$("[data-dialog='"+s.dialog+"']");panel?.querySelector("button")?.focus({preventScroll:true});}
      else {const el=s.done?$("[data-play]"):$("[data-action]").find(e=>e.dataset.action===missionData[s.mission].steps[1]&&!e.closest("[hidden]"));el?.focus({preventScroll:true});}
    }
  }
  function schedule(delay=1450){
    window.clearTimeout(timer);
    if(!auto||!visible||document.hidden||reduced.matches)return;
    timer=window.setTimeout(()=>{
      if(!auto||!visible||document.hidden)return;
      if(s.done){stop();return;}
      const action=s.guide?target(s,missionData):"guide";
      if(action)apply(action,false);
      schedule(s.done?1400:1550);
    },delay);
  }
  function play(){
    if(reduced.matches){apply("reset",false);apply("guide",false);return;}
    stop();s=initial(s.mission);auto=true;render();write("[data-play-label]","Pause demo");$("[data-play]").setAttribute("aria-pressed","true");schedule(650);
  }
  root.addEventListener("click",e=>{
    const el=e.target.closest("button");if(!el||!root.contains(el))return;
    interacted=true;
    if(el.hasAttribute("data-play")){if(auto)stop();else play();return;}
    stop();if(el.dataset.action)apply(el.dataset.action,true);
  });
  root.addEventListener("pointerdown",e=>{if(!e.target.closest("[data-play]")){interacted=true;stop();}});
  root.addEventListener("keydown",e=>{
    interacted=true;if(!e.target.closest("[data-play]")||e.key==="Tab")stop();
    if(e.key==="Escape"&&s.dialog){e.preventDefault();apply("close",true);}
  });
  stage.addEventListener("pointermove",e=>{
    if(e.pointerType!=="mouse"||!desktop.matches||reduced.matches||!visible)return;
    const x=e.clientX,y=e.clientY;window.cancelAnimationFrame(raf);
    raf=window.requestAnimationFrame(()=>{const b=stage.getBoundingClientRect();cursor.style.transform="translate("+Math.min(b.width-54,Math.max(0,x-b.left))+"px,"+Math.min(b.height-24,Math.max(0,y-b.top))+"px)";cursor.hidden=false;});
  },{passive:true});
  stage.addEventListener("pointerleave",()=>{window.cancelAnimationFrame(raf);cursor.hidden=true;});
  const onVisibility=()=>{if(document.hidden){window.clearTimeout(timer);cursor.hidden=true;}else if(auto)schedule();position();};
  document.addEventListener("visibilitychange",onVisibility);
  if("IntersectionObserver" in window){const observer=new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting;position();
    if(!visible){window.clearTimeout(timer);cursor.hidden=true;return;}
    if(!started&&!interacted&&desktop.matches&&!reduced.matches){started=true;play();}
    else if(auto)schedule();
  },{threshold:.25});observer.observe(root);}else{visible=true;}
  if("ResizeObserver" in window){resizeObserver=new ResizeObserver(position);resizeObserver.observe(stage);}
  reduced.addEventListener("change",()=>{if(reduced.matches){stop();cursor.hidden=true;}position();});
  desktop.addEventListener("change",()=>{cursor.hidden=true;if(!desktop.matches)stop();position();});
  render();
  root.dataset.ready="true";
}
