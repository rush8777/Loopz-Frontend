
// Keep these selectors limited to landing-page marketing content, never mockup internals.
export const TEXT_SELECTOR = [
  ".hero-description",
  ".advice-copy h2", ".advice-copy > p:not(.advice-kicker)",
  ".capabilities-intro h2", ".capabilities-intro > p:not(.section-kicker)",
  ".capability-copy h3", ".capability-description",
  ".story-introduction h2", ".story-introduction-bottom > p",
  ".geo-network-intro h2", ".geo-network-intro > p:last-child", ".network-steps h3", ".network-steps p",
  ".platform-heading h2", ".platform-heading > p",
  ".platform-group-copy h3", ".platform-group-copy > p",
  ".cta-content h2", ".cta-content > p:not(.final-kicker)"
].join(",");
export const BLOCK_SELECTOR = [
  ".hero-actions",
  ".advice-kicker",
  ".capabilities-intro .section-kicker", ".capability-step", ".capability-points", ".capability-link", ".capability-figure",
  ".story-kicker", ".story-link", ".story-step", ".geo-network-kicker", ".network-step-number",
  ".platform-kicker", ".experience-mockup", ".platform-group-copy > a",
  ".final-kicker", ".cta-content .cta-button",
  ".site-footer .footer-brand", ".site-footer .footer-column", ".site-footer .footer-bottom"
].join(",");

export function tokenize(text) {
  // Preserve all whitespace, punctuation, and original text.
  return text.match(/\s+|\S+/gu) || [];
}
export function wordDelay(index, heading) {
  return Math.min(index * (heading ? 60 : 19), heading ? 540 : 420);
}

export function mountScrollReveal(doc = document, win = window) {
  const media = win.matchMedia("(prefers-reduced-motion: reduce)");
  if (!("IntersectionObserver" in win) || !("animate" in win.Element.prototype)) return;

  const textTargets = new Set(doc.querySelectorAll(TEXT_SELECTOR));
  const targets = [...new Set([...textTargets, ...doc.querySelectorAll(BLOCK_SELECTOR)])]
    .filter(el => !el.closest("[data-geo-lab], [hidden], [aria-hidden='true']") && el.getClientRects().length);
  // Mockup containers may themselves be aria-hidden; they are intentionally visual-only.
  for (const el of doc.querySelectorAll(".experience-mockup")) {
    if (el.getClientRects().length && !targets.includes(el)) targets.push(el);
  }
  const remaining = new Set();
  const running = new Map();
  const easing = "cubic-bezier(.22,1,.36,1)";

  function clearPending(el) {
    el.removeAttribute("data-scroll-reveal-pending");
    remaining.delete(el);
    observer.unobserve(el);
  }

  function reveal(el, immediate = false) {
    if (!remaining.has(el)) return;
    clearPending(el);
    if (immediate || media.matches) return;
    const animations = [];
    const cleanup = [];
    const finish = () => {
      running.delete(el);
      for (const [span, text] of cleanup) {
        if (el.contains(span)) span.replaceWith(doc.createTextNode(text));
      }
    };
    if (textTargets.has(el)) {
      const heading = /^H[1-6]$/.test(el.tagName);
      const walker = doc.createTreeWalker(el, win.NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.nodeValue?.trim() && !node.parentElement?.closest("svg, [aria-hidden='true'], script, style")) nodes.push(node);
      }
      let index = 0;
      for (const node of nodes) {
        const fragment = doc.createDocumentFragment();
        for (const part of tokenize(node.nodeValue || "")) {
          if (/^\s+$/u.test(part)) { fragment.append(doc.createTextNode(part)); continue; }
          const span = doc.createElement("span");
          span.className = "landing-reveal-word";
          span.textContent = part;
          fragment.append(span);
          cleanup.push([span, part]);
          animations.push([span, wordDelay(index++, heading)]);
        }
        node.replaceWith(fragment);
      }
      const effects = animations.map(([span, delay]) => span.animate(
        [{opacity:0,transform:"translateY(.38em)"},{opacity:1,transform:"translateY(0)"}],
        {duration:heading?620:450,delay,easing,fill:"backwards"}
      ));
      if (!effects.length) { finish(); return; }
      running.set(el, {effects,finish});
      Promise.allSettled(effects.map(effect => effect.finished)).then(() => {
        if (running.has(el)) finish();
      });
    } else {
      // Individual translate leaves existing component transforms and hover styles intact.
      const effect = el.animate([{opacity:0,translate:"0 12px"},{opacity:1,translate:"0 0"}],
        {duration:520,easing,fill:"backwards"});
      running.set(el,{effects:[effect],finish});
      effect.finished.then(finish,finish);
    }
  }

  const observer = new win.IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) reveal(entry.target);
  }, {rootMargin:"0px 0px -6% 0px",threshold:0});

  function start() {
    if (media.matches) return;
    const height = win.innerHeight;
    for (const el of targets) {
      if (el.dataset.scrollRevealSeen || !el.isConnected) continue;
      el.dataset.scrollRevealSeen = "true";
      const rect = el.getBoundingClientRect();
      // Don't hide content above the viewport on scroll restoration or hash navigation.
      if (rect.bottom <= 0) continue;
      remaining.add(el);
      el.setAttribute("data-scroll-reveal-pending","");
      if (rect.top < height && rect.bottom > 0) reveal(el);
      else observer.observe(el);
    }
  }

  doc.addEventListener("focusin", event => {
    for (const el of [...remaining]) if (el.contains(event.target)) reveal(el,true);
    for (const [el, entry] of [...running]) {
      if (el.contains(event.target)) { entry.effects.forEach(effect=>effect.cancel()); entry.finish(); }
    }
  });
  media.addEventListener("change", () => {
    if (!media.matches) return;
    for (const el of [...remaining]) reveal(el,true);
    for (const entry of [...running.values()]) {
      entry.effects.forEach(effect=>effect.cancel());entry.finish();
    }
  });
  // The content remains visible if JS is unavailable or motion is unsupported.
  start();
}
