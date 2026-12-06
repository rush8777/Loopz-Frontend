export const ADOPTION_DESKTOP_QUERY = "(min-width: 900px) and (min-height: 650px) and (prefers-reduced-motion: no-preference)";

// Select the nearest scene center; handles forward and reverse scrolling and fast jumps.
export function activeSceneIndex(rects, anchor) {
  let selected=0, distance=Infinity;
  rects.forEach((rect,index)=>{
    const d=Math.abs((rect.top+rect.bottom)/2-anchor);
    if(d<distance){selected=index;distance=d;}
  });
  return selected;
}

export function mountAdoptionScroll(section, win=window) {
  if(section.dataset.adoptionMounted)return;
  section.dataset.adoptionMounted="true";
  const copies=Array.from(section.querySelectorAll("[data-adoption-copy]"));
  const visuals=Array.from(section.querySelectorAll("[data-adoption-visual]"));
  if(!copies.length||copies.length!==visuals.length||!win.matchMedia)return;
  const media=win.matchMedia(ADOPTION_DESKTOP_QUERY);
  let enabled=false,nearby=true,frame=0,active=-1;
  const update=()=>{
    frame=0;
    if(!enabled||!nearby)return;
    const anchor=win.innerHeight*.52;
    const next=activeSceneIndex(copies.map(el=>el.getBoundingClientRect()),anchor);
    if(next===active)return;
    active=next;
    visuals.forEach((el,i)=>el.dataset.active=String(i===active));
  };
  const requestUpdate=()=>{
    if(enabled&&nearby&&!frame)frame=win.requestAnimationFrame(update);
  };
  const sync=()=>{
    enabled=media.matches;
    if(enabled){
      section.setAttribute("data-scroll-enhanced","");
      active=-1;nearby=true;update();
    }else{
      section.removeAttribute("data-scroll-enhanced");
      if(frame)win.cancelAnimationFrame(frame);
      frame=0;active=-1;
    }
  };
  if("IntersectionObserver" in win){
    const observer=new win.IntersectionObserver(entries=>{
      nearby=entries.some(entry=>entry.isIntersecting);
      if(nearby)requestUpdate();
    },{rootMargin:"100px 0px"});
    observer.observe(section);
  }
  win.addEventListener("scroll",requestUpdate,{passive:true});
  win.addEventListener("resize",requestUpdate,{passive:true});
  media.addEventListener("change",sync);
  sync();
}
