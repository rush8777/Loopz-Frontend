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
  const tracks=Array.from(section.querySelectorAll("[data-adoption-track]"));
  const copies=Array.from(section.querySelectorAll("[data-adoption-copy]"));
  const visuals=Array.from(section.querySelectorAll("[data-adoption-visual]"));
  if(!copies.length||copies.length!==visuals.length||copies.length!==tracks.length||!win.matchMedia)return;
  const media=win.matchMedia(ADOPTION_DESKTOP_QUERY);
  let enabled=false,nearby=true,frame=0,readyFrame=0,active=-1;
  const setActive=(el,on)=>{
    el.dataset.active=String(on);
    el.inert=!on;
    if(on)el.removeAttribute("aria-hidden");else el.setAttribute("aria-hidden","true");
  };
  const update=()=>{
    frame=0;
    if(!enabled||!nearby)return;
    const anchor=win.innerHeight*.52;
    const next=activeSceneIndex(tracks.map(el=>el.getBoundingClientRect()),anchor);
    if(next===active)return;
    const previous=active;
    section.dataset.scrollDirection=previous>=0&&next<previous?"up":"down";
    active=next;
    copies.forEach((el,i)=>{
      el.dataset.exiting=String(i===previous);
      setActive(el,i===active);
    });
    visuals.forEach((el,i)=>setActive(el,i===active));
  };
  const requestUpdate=()=>{
    if(enabled&&nearby&&!frame)frame=win.requestAnimationFrame(update);
  };
  const sync=()=>{
    enabled=media.matches;
    if(readyFrame)win.cancelAnimationFrame(readyFrame);
    readyFrame=0;
    section.removeAttribute("data-scroll-ready");
    if(enabled){
      section.setAttribute("data-scroll-enhanced","");
      active=-1;nearby=true;update();
      // Flush the initial state before enabling scene transitions.
      section.getBoundingClientRect();
      readyFrame=win.requestAnimationFrame(()=>{
        readyFrame=0;
        if(enabled)section.setAttribute("data-scroll-ready","");
      });
    }else{
      section.removeAttribute("data-scroll-enhanced");
      if(frame)win.cancelAnimationFrame(frame);
      frame=0;active=-1;
      [...copies,...visuals].forEach(el=>{
        el.inert=false;
        el.removeAttribute("aria-hidden");
        delete el.dataset.exiting;
      });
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
