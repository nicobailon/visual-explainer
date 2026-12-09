// One block scope, so the kit's names never clash with a page's own script.
{
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Linked highlighting: hovering any [data-ref], or focusing a prose term or button, lights every element that shares a ref.
// Hover wins while it lasts; when it ends, the focused element's selection comes back.
const linked = [...document.querySelectorAll('[data-ref]')], refs = (el) => el.dataset.ref.split(' ');
let hovered = null, focused = null;
const paint = () => {
  const keys = (hovered || focused)?.dataset.ref.split(' ') ?? [];
  for (const t of linked) t.classList.toggle('is-lit', refs(t).some((k) => keys.includes(k)));
  for (const svg of document.querySelectorAll('svg')) svg.classList.toggle('has-lit', !!svg.querySelector('.is-lit'));
};
for (const el of linked) {
  el.addEventListener('pointerenter', () => { hovered = el; paint(); });
  el.addEventListener('pointerleave', () => { hovered = null; paint(); });
  el.addEventListener('focus', () => { focused = el; paint(); });
  el.addEventListener('blur', () => { focused = null; paint(); });
}

// Stepper / scene player. Range and Play are optional: a plain stepper needs only data-go buttons.
for (const root of document.querySelectorAll('.ve-steps')) {
  const parts = [...root.querySelectorAll('[data-s]')], caps = [...root.querySelectorAll('.ve-cap li')];
  const range = root.querySelector('input[type=range]'), play = root.querySelector('[data-play]');
  const n = caps.length; let i = 0, timer = null;
  if (range) range.max = n - 1;
  const show = (k) => {
    i = Math.max(0, Math.min(n - 1, k));
    root.classList.remove('is-still');
    // data-s lists the steps a part takes part in: it appears at the first ("0" = from the start) and is .now on each.
    for (const el of parts) { const s = el.dataset.s.trim().split(' ').map(Number); el.classList.toggle('on', s[0] <= i + 1); el.classList.toggle('now', s.includes(i + 1)); }
    caps.forEach((c, j) => c.hidden = j !== i);
    root.classList.toggle('is-full', i === n - 1);
    root.dispatchEvent(new Event('ve:step'));
    if (range) range.value = i;
  };
  const stop = () => { clearInterval(timer); timer = null; if (play) play.textContent = 'Play'; };
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) { stop(); show(i + +b.dataset.go); } });
  range?.addEventListener('input', () => { stop(); show(+range.value); });
  play?.addEventListener('click', () => {
    if (timer) return stop();
    if (i === n - 1) show(0);
    play.textContent = 'Pause';
    timer = setInterval(() => (i < n - 1 ? show(i + 1) : stop()), 3500);
  });
  show(n - 1); // open on the full picture; Play replays from step 1
  root.classList.add('is-still'); // same task as show(), so the last token never starts until the reader steps
  addEventListener('beforeprint', () => { show(n - 1); root.classList.add('is-still'); }); // print shows the end state
}

// Section nav: the link of the section that has reached the line 20% down the screen gets aria-current, and .pos counts it. A .sub
// link is a subsection of the link before it that is not .sub: once its heading reaches the line it is marked too, and it is not
// counted. Positions are read on scroll, since a jump to a link can carry a heading past the line without ever crossing it.
for (const nav of document.querySelectorAll('.ve-toc')) {
  const links = [...nav.querySelectorAll('a[href^="#"]')], pos = nav.querySelector('.pos');
  const targets = links.map((a) => {
    let id = a.hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* a raw % in an id stays as written */ }
    const t = document.getElementById(id);
    if (!t) console.error(`the section nav links to ${a.hash}, but no element has that id`);
    return t;
  });
  if (targets.includes(null)) continue;
  const section = links.map((a, j) => (a.classList.contains('sub') ? links.findLastIndex((b, k) => k < j && !b.classList.contains('sub')) : j));
  if (section.includes(-1)) { console.error('the section nav starts with a .sub link; put its section first'); continue; }
  const tops = links.filter((a, j) => section[j] === j);
  // the URL is written only after the reader scrolls: written on load, it would replace the #hash the browser is about to scroll to
  let shown = -1, queued = false, write = false;
  const mark = () => {
    queued = false;
    // a heading with no box (display: none) reports a zero rectangle, which would read as reached
    const line = innerHeight * 0.2, reached = targets.map((t) => t.getClientRects().length > 0 && t.getBoundingClientRect().top <= line);
    const i = reached.findLastIndex((r, j) => r && section[j] === j);
    if (i < 0) return;
    const sub = reached.findLastIndex((r, j) => r && j !== i && section[j] === i);
    const cur = sub >= 0 ? sub : i;
    if (cur === shown) return; // Safari limits replaceState calls, so only a change writes
    shown = cur;
    links.forEach((a, j) => (j === i || j === cur ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    if (pos) pos.textContent = `${tops.indexOf(links[i]) + 1} / ${tops.length}`;
    if (write) try { history.replaceState(null, '', links[cur].hash); } catch {} // some browsers throw on file:// pages
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(mark); } };
  addEventListener('scroll', () => { write = true; queue(); }, { passive: true });
  addEventListener('resize', queue); // the line moves with the window's height
  new ResizeObserver(queue).observe(document.body); // headings move when the layout or the content changes size
  mark();
}

if (!still) {
  // Flow dots: each path[data-flow] spawns a dot every data-every ms; the ratio of intervals is the real traffic split.
  // Runs only while the figure is on screen and, inside a stepper, only on the full picture.
  for (const svg of document.querySelectorAll('svg:has([data-flow])')) {
    const layer = svg.querySelector('.ve-dots'), steps = svg.closest('.ve-steps');
    const routes = [...svg.querySelectorAll('[data-flow]')].map((p) => ({ p, len: p.getTotalLength(), every: +p.dataset.every, next: 0 }));
    let dots = [], visible = false, running = false;
    const live = () => visible && (!steps || steps.classList.contains('is-full'));
    const tick = (t) => {
      if (!live()) { running = false; for (const d of dots) d.c.remove(); dots = []; return; }
      for (const r of routes) if (t >= r.next) {
        r.next = t + r.every;
        const c = document.createElementNS(svg.namespaceURI, 'circle');
        c.setAttribute('r', 4); c.setAttribute('class', r.p.dataset.flow); layer.append(c);
        dots.push({ c, r, t0: t });
      }
      dots = dots.filter((d) => {
        const s = (t - d.t0) * .3; // 300 units per second
        if (s > d.r.len) { d.c.remove(); return false; }
        const pt = d.r.p.getPointAtLength(s);
        d.c.setAttribute('cx', pt.x); d.c.setAttribute('cy', pt.y);
        return true;
      });
      requestAnimationFrame(tick);
    };
    const start = () => { if (!running && live()) { running = true; requestAnimationFrame(tick); } };
    steps?.addEventListener('ve:step', start);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; start(); }).observe(svg);
  }

  // Entrance: each block rises in once; numbers count up and bars grow as it arrives.
  // Without JS, in print, or under reduced motion, everything shows its final state.
  document.documentElement.classList.add('js-motion');
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target); e.target.classList.add('in');
      for (const el of e.target.querySelectorAll('[data-count]')) {
        const end = +el.dataset.count, dp = (el.dataset.count.split('.')[1] || '').length, t0 = performance.now();
        const step = (t) => {
          const k = Math.min(1, (t - t0) / 900);
          el.textContent = (end * (1 - (1 - k) ** 3)).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }
  }, { rootMargin: '0px 0px -10% 0px' });
  for (const el of document.querySelectorAll('main > *')) io.observe(el);
}

// reader replies (kit/reply.js, inlined before this); a page opened raw has none
window.veReply?.page();

// Last statement: kit/look.mjs reads this to tell that the whole script ran.
document.documentElement.dataset.veKit = "ready";
}
