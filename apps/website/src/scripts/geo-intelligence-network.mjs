export const inputs = [
  {id:"documentation",title:"Documentation",description:"Product knowledge"},
  {id:"interface",title:"Interface map",description:"Buttons · controls"},
  {id:"navigation",title:"Navigation",description:"Pages · routes"},
  {id:"walkthrough",title:"Published walkthroughs",description:"Verified steps"},
  {id:"screen",title:"Screen context",description:"With user permission"}
];
export const outputs = [
  {id:"answers",title:"Instant answers",description:"Contextual support"},
  {id:"highlight",title:"Live highlighting",description:"Show me where"},
  {id:"journeys",title:"Guided journeys",description:"Across verified pages"},
  {id:"guidance",title:"Step-by-step help",description:"Interactive guidance"}
];
export function networkPaths(items, side) {
  return items.map((item,index)=>{
    const y=(index+.5)*400/items.length;
    const d=side==="in"
      ? `M 252 ${y} C 340 ${y}, 330 200, 416 200`
      : `M 584 200 C 670 200, 660 ${y}, 748 ${y}`;
    return {...item,d,delay: side==="in"?index*.38:1.3+index*.44};
  });
}
export function mountNetwork(root,win=window) {
  if(root.dataset.mounted)return;
  root.dataset.mounted="true";
  const motion=win.matchMedia("(prefers-reduced-motion: reduce)");
  let visible=false,avatarFailed=false;
  const avatar=root.querySelector?.("[data-network-avatar]");
  const setAvatar=running=>{
    if(!avatar)return;
    const src=running&&!avatarFailed?avatar.dataset.idleSrc:avatar.dataset.staticSrc;
    if(src&&avatar.getAttribute("src")!==src)avatar.setAttribute("src",src);
  };
  avatar?.addEventListener("error",()=>{
    if(avatar.getAttribute("src")!==avatar.dataset.idleSrc)return;
    avatarFailed=true;
    setAvatar(false);
  });
  const sync=()=>{
    const running=visible&&!motion.matches&&!win.document.hidden;
    root.dataset.running=String(running);
    setAvatar(running);
  };
  if("IntersectionObserver" in win){
    const observer=new win.IntersectionObserver(entries=>{
      visible=entries.some(entry=>entry.isIntersecting);
      if(visible)root.dataset.entered="true";
      sync();
    },{threshold:.1});
    observer.observe(root);
  } else {
    root.dataset.entered="true";
  }
  motion.addEventListener("change",sync);
  win.document.addEventListener("visibilitychange",sync);
  root.addEventListener("pointerover",e=>{
    const card=e.target.closest?.("[data-network-node]");
    if(card&&root.contains(card))root.dataset.highlight=card.dataset.networkNode;
  });
  root.addEventListener("pointerout",e=>{
    const card=e.target.closest?.("[data-network-node]");
    if(card&&!card.contains(e.relatedTarget))delete root.dataset.highlight;
  });
  // No fake links or focusable decorations: all labels remain readable HTML.
  sync();
}
