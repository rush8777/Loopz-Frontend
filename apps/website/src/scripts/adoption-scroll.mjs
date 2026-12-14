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

export function delayedSceneIndex(rects, anchor, previous) {
  if(!rects.length)return 0;
  if(previous<0)return activeSceneIndex(rects,anchor);
  const nearest=activeSceneIndex(rects,anchor);
  if(Math.abs(nearest-previous)>1)return nearest;
  if(previous<rects.length-1){
    const current=rects[previous];
    const next=rects[previous+1];
    const currentHeight=current.height??(current.bottom-current.top);
    if(anchor>=next.top-currentHeight*.15)return previous+1;
  }
  if(previous>0){
    const previousTrack=rects[previous-1];
    const previousHeight=previousTrack.height??(previousTrack.bottom-previousTrack.top);
    if(anchor<=previousTrack.bottom-previousHeight*.15)return previous-1;
  }
  return previous;
}

export function shouldPlayScene({inViewport,documentHidden,enhanced,active,index,reducedMotion}){
  return inViewport&&!documentHidden&&(!enhanced||active===index)&&!reducedMotion;
}

export function mountAdoptionScroll(section, win=window) {
  if(section.dataset.adoptionMounted)return;
  section.dataset.adoptionMounted="true";
  const tracks=Array.from(section.querySelectorAll("[data-adoption-track]"));
  const copies=Array.from(section.querySelectorAll("[data-adoption-copy]"));
  const visuals=Array.from(section.querySelectorAll("[data-adoption-visual]"));
  if(!copies.length||copies.length!==visuals.length||copies.length!==tracks.length||!win.matchMedia)return;
  const media=win.matchMedia(ADOPTION_DESKTOP_QUERY);
  const reduced=win.matchMedia("(prefers-reduced-motion: reduce)");
  const videos=visuals.map(el=>el.querySelector?.("[data-adoption-video]")||null);
  videos.forEach(video=>{if(video){video.muted=true;video.controls=reduced.matches;}});
  let enabled=false,nearby=true,frame=0,readyFrame=0,active=-1;
  const setActive=(el,on)=>{
    el.dataset.active=String(on);
    el.inert=!on;
    if(on)el.removeAttribute("aria-hidden");else el.setAttribute("aria-hidden","true");
  };
  const pauseVideos=()=>videos.forEach(video=>{if(video&&!video.paused)video.pause();});
  const syncVideos=()=>{
    videos.forEach((video,index)=>{
      if(!video)return;
      const rect=visuals[index].getBoundingClientRect();
      const overlap=Math.min(rect.bottom,win.innerHeight)-Math.max(rect.top,0);
      const inViewport=nearby&&overlap>=Math.min(rect.height*.2,80)&&overlap>0;
      const documentHidden=!!win.document?.hidden;
      const shouldPlay=shouldPlayScene({inViewport,documentHidden,enhanced:enabled,active,index,reducedMotion:reduced.matches});
      if(!inViewport||documentHidden||(enabled&&active!==index)){
        if(!video.paused)video.pause();
        return;
      }
      if(shouldPlay&&video.paused&&!video.controls){
        Promise.resolve(video.play()).catch(error=>{
          if(error?.name!=="AbortError")video.controls=true;
        });
      }
    });
  };
  const syncBackground=()=>{
    if(!enabled){
      section.style?.removeProperty("--adoption-progress");
      section.style?.removeProperty("--adoption-background");
      return;
    }
    const secondTrack=tracks[1];
    if(!secondTrack){
      section.style?.setProperty("--adoption-progress","0");
      return;
    }
    const rect=secondTrack.getBoundingClientRect();
    const start=win.innerHeight*.48;
    const end=win.innerHeight*.14;
    const progress=Math.max(0,Math.min(1,(start-rect.top)/(start-end)));
    section.style?.setProperty("--adoption-progress",progress.toFixed(4));
  };
  const update=()=>{
    frame=0;
    if(!nearby){pauseVideos();return;}
    if(!enabled){syncVideos();return;}
    const anchor=win.innerHeight*.52;
    const rects=tracks.map(el=>el.getBoundingClientRect());
    const next=delayedSceneIndex(rects,anchor,active);
    syncBackground();
    if(next===active){syncVideos();return;}
    const previous=active;
    section.dataset.scrollDirection=previous>=0&&next<previous?"up":"down";
    active=next;
    copies.forEach((el,i)=>{
      el.dataset.exiting=String(i===previous);
      setActive(el,i===active);
    });
    visuals.forEach((el,i)=>setActive(el,i===active));
    syncVideos();
  };
  const requestUpdate=()=>{
    if(nearby&&!frame)frame=win.requestAnimationFrame(update);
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
      syncVideos();
    }
  };
  if("IntersectionObserver" in win){
    const observer=new win.IntersectionObserver(entries=>{
      nearby=entries.some(entry=>entry.isIntersecting);
      if(nearby)requestUpdate();else pauseVideos();
    },{rootMargin:"100px 0px"});
    observer.observe(section);
  }
  win.addEventListener("scroll",requestUpdate,{passive:true});
  win.addEventListener("resize",requestUpdate,{passive:true});
  media.addEventListener("change",sync);
  reduced.addEventListener("change",()=>{
    pauseVideos();
    videos.forEach(video=>{if(video)video.controls=reduced.matches;});
    requestUpdate();
  });
  win.document?.addEventListener("visibilitychange",()=>{
    if(win.document.hidden)pauseVideos();else requestUpdate();
  });
  sync();
}
