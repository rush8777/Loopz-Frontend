// One observer controls all card animations; no timers, layout reads or animation libraries.
export function mountCapabilityCards(root,win=window){
  if(root.dataset.cardsMounted==="true")return;
  root.dataset.cardsMounted="true";
  const cards=Array.from(root.querySelectorAll("[data-capability-card]"));
  const motion=win.matchMedia("(prefers-reduced-motion: reduce)");
  const visible=new Set();
  const sync=()=>{for(const card of cards)card.dataset.running=String(visible.has(card)&&!motion.matches&&!win.document.hidden);};
  const observer="IntersectionObserver" in win?new win.IntersectionObserver(entries=>{
    for(const entry of entries){
      if(entry.isIntersecting&&entry.intersectionRatio>=.15)visible.add(entry.target);
      else visible.delete(entry.target);
    }
    sync();
  },{threshold:[0,.15]}):null;
  if(observer)for(const card of cards)observer.observe(card);
  // Without IntersectionObserver, leave the fully rendered static scenes.
  motion.addEventListener("change",sync);
  win.document.addEventListener("visibilitychange",sync);
  sync();
}
