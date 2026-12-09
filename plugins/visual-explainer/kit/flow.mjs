// <ve-flow>: boxes on a grid and arrows between them. The layout is computed here, so no coordinates are written by hand.
// Plans and ordinary pages share it; ctx says how a part links to the rest of its page:
//   ref(k)              attributes for a box or arrow (plans: claim refs; pages: data-ref and data-s as written)
//   callout(k, x, y)    marks drawn over a box (plans: one numbered callout per claim)
//   page                pages: an arrow with data-s also gets a replay token, and the drawing keeps its labels between 12 px and 1.3× as rendered
//   root, models        a <script type="text/plain" model> child is walked from root's code (models: false refuses it; references/machines.md)
// A <ve-region> holds the <ve-node>s of one part of the model's state and draws as a dashed boundary around them.
import { cells, esc, hasClass, kids, textOf } from "./html.mjs";
import { drawAuto, drawModel } from "./machine.mjs";

const GY0 = 56, PAD = 16, TCH = 124 / 14, CH = 8.72, LANE = 24; // LANE is the distance between two arrows that run side by side // per cell: a 17-unit title, and 14-unit mono text: a sub line or an arrow label (Geist Mono, measured 0.623 em)
const RX = 14, RT = 30; // a region's padding beside and below its nodes, and above them, where its label sits; two regions in adjacent rows keep GY − RX − RT apart
const inPair = (s, i) => /[\uDC00-\uDFFF]/.test(s[i] ?? ""); // a cut at i would split an emoji (a UTF-16 surrogate pair)
export const ifAttrs = (k, cls = "") => `${k.attrs["data-if"] ? ` data-if="${esc(k.attrs["data-if"])}"` : ""}${cls || k.ifOff ? ` class="${cls}${k.ifOff ? `${cls ? " " : ""}is-if-off` : ""}"` : ""}`;
const flags = (k, base) => [base, ...["key", "new", "gone", "hot", "async", "breaks", "may-break", "bug-path"].filter((f) => f in k.attrs).map((f) => `is-${f}`)].join(" ");

export function expandFlow(n, { errors, warnings, where, ref, callout = () => "", page = false, root = process.cwd(), models = true }) {
  // plans keep three columns near the 560×340 hero; a page has room for longer arrow labels between columns
  // On a page the renderer sizes the boxes: the widest text sets one box width for the drawing (140-220 units), a long
  // title wraps to two lines (the boxes then grow to 84 high), and the longest label on a column-crossing arrow sets the gap.
  const nodeKs = kids(n).flatMap((k) => (k.name === "ve-node" ? [k] : k.name === "ve-region" ? kids(k).filter((c) => c.name === "ve-node") : []));
  const titleOf = (k) => k.children.filter((c) => c.name !== "small").map(textOf).join("").trim().replace(/[ \t\n\r]+/g, " ");
  const subsOf = (k) => [...(k.attrs.sub ? [k.attrs.sub] : []), ...kids(k).filter((s) => s.name === "small").map((s) => textOf(s).trim())];
  // a box line breaks anywhere only at the widest box (220), so the box grows before a word is cut; a label may always
  const split = (t, w, ch = TCH, any = w >= 220) => {
    // a bold title (wide capitals) keeps 12 clear of each side, so an arrow end beside it never touches it; mono text keeps 8
    const m = ch === TCH ? 24 : 16;
    if (cells(t) * ch <= w - m) return [t];
    // break at a space, or after / _ . - · , ) into the two most even lines
    const pick = (cs) => cs.map((i) => [t.slice(0, i).trim(), t.slice(i).trim()]).filter(([a, b]) => a && b).sort((p, q) => Math.max(cells(p[0]), cells(p[1])) - Math.max(cells(q[0]), cells(q[1])))[0];
    const all = [...Array(t.length).keys()].slice(1).filter((i) => !inPair(t, i)), cuts = [...t.matchAll(/[ /_.\-·,)]/g)].map((m) => m.index + (m[0] === " " ? 0 : 1));
    const best = pick(cuts.length ? cuts : any ? all : []) ?? [t];
    const fit = (s) => cells(s) * ch <= w - m;
    if (!any || best.every(fit)) return best;
    // at the widest box, text two such lines cannot hold takes as many lines as it needs (the box grows taller), and only a
    // piece wider than the box breaks inside a word: "settings.json" is never cut where a line break would do
    const out = [""];
    for (let p of t.split(/(?<=[ /_.\-·,)])/)) {
      if (out.at(-1).trim() && !fit((out.at(-1) + p).trim())) out.push("");
      while (!fit(p.trim())) { let i = p.length - 1; while (i > 1 && (!fit(p.slice(0, i)) || inPair(p, i))) i--; out[out.length - 1] += p.slice(0, i); out.push(""); p = p.slice(i); }
      out[out.length - 1] += p;
    }
    return out.map((l) => l.trim()).filter(Boolean);
  };
  const fits = (w) => nodeKs.every((k) => split(titleOf(k), w).every((l) => cells(l) * TCH <= w - 24) && subsOf(k).every((s) => split(s, w, CH).every((l) => cells(l) * CH <= w - 16)));
  let W = 140; while (page && W < 220 && !fits(W)) W += 4;
  // a second title line adds 20 units, a second sub line 18
  const H = page ? 64 + Math.max(0, ...nodeKs.map((k) => (split(titleOf(k), W).length - 1) * 20 + Math.max(0, ...subsOf(k).map((s) => split(s, W, CH).length - 1)) * 18)) : 64;
  const colOf = new Map(nodeKs.map((k) => [k.attrs.id, Number((k.attrs.at || "").trim().split(/[\s,]+/)[0])]));
  // an arrow label is one line per "\n" (stacked arrows), and a line wider than 200 units wraps once, like a box title
  const labelLines = (s) => (page ? s.split("\n") : [s]).flatMap((x) => (page && cells(x) * CH > 200 ? split(x, 216, CH, true) : [x])), labelW = (s) => Math.max(...labelLines(s).map((x) => cells(x) * CH));
  const boxes = new Map(), edges = [], scripts = [], regions = new Map(), before = errors.length;
  const place = (k, region) => {
    const m = (k.attrs.at || "").match(/^(\d+(?:\.5)?)[\s,]+(\d+(?:\.5)?)$/);
    if (!k.attrs.id || !m) errors.push(`${where(k)}: needs id="name" and at="column row", for example at="2 1"`);
    else if (boxes.has(k.attrs.id)) errors.push(`${where(k)}: id="${k.attrs.id}" is used twice`);
    else { boxes.set(k.attrs.id, { k, c: m[1] - 1, r: m[2] - 1 }); region?.ids.push(k.attrs.id); }
  };
  for (const k of kids(n)) {
    if (k.name === "ve-node") place(k);
    else if (k.name === "ve-region") {
      const g = { k, ids: [] };
      if (!k.attrs.id || regions.has(k.attrs.id)) errors.push(`${where(k)}: needs its own id="part", the part of state() it draws`);
      else regions.set(k.attrs.id, g);
      for (const c of kids(k)) if (c.name === "ve-node") place(c, g); else errors.push(`${where(c)}: only <ve-node> belongs in <ve-region>`);
      if (!kids(k).some((c) => c.name === "ve-node")) errors.push(`${where(k)}: a <ve-region> holds the <ve-node>s of its part; this one has none`);
    } else if (k.name === "ve-edge") edges.push(k);
    else if (k.name === "script" && "model" in k.attrs) { if (scripts.length) errors.push(`${where(k)}: one model per <ve-flow>`); scripts.push(k); }
    else errors.push(`${where(k)}: only <ve-node>, <ve-region>, <ve-edge>, and one <script type="text/plain" model> belong in <ve-flow>`);
  }
  // auto: the whole walk, laid out by Pele; render.mjs draws the Mermaid this leaves on n.auto
  if ("auto" in n.attrs) {
    // a plan has no Pele step to draw it, so it would be an empty exhibit
    if (!page) errors.push(`${where(n)}: auto draws only on a page; in a plan, place the states by hand with <ve-node>`);
    else if (boxes.size || regions.size || edges.length) errors.push(`${where(n)}: auto draws the whole walk; remove the nodes, or drop auto`);
    else if (!scripts.length) errors.push(`${where(n)}: auto draws the walk of one <script type="text/plain" model>; add it`);
    else if (!n.attrs.label) errors.push(`${where(n)}: add label="…", one sentence a screen reader can read instead of the picture`);
    else if (errors.length === before) {
      const a = drawAuto(scripts[0], { root, models, where });
      if (a.errors) errors.push(...a.errors);
      else { n.auto = a; n.machine = { line: a.line }; }
    }
    return "";
  }
  for (const [id, { k }] of regions) if (boxes.has(id)) errors.push(`${where(k)}: id="${id}" is also a <ve-node>; an arrow could not tell them apart`);
  for (const e of edges) for (const end of ["from", "to"]) if (!boxes.has(e.attrs[end])) errors.push(`${where(e)}: ${end}="${e.attrs[end] ?? ""}" names no <ve-node>`);
  if (!n.attrs.label) warnings.push(`${where(n)}: add label="…", one sentence a screen reader can read instead of the picture`);
  if (!boxes.size) { errors.push(`${where(n)}: needs at least one <ve-node>`); return ""; }
  // a model draws the arrows and sets the steps: the walk replaces what an author would write by hand
  // (after a node or region error the drawing is incomplete, and the walk would only repeat it as "not drawn")
  if (scripts.length && errors.length === before) {
    for (const e of edges) errors.push(`${where(e)}: a flow with a model draws its arrows from the walk; remove this <ve-edge>`);
    for (const { k } of boxes.values()) if ("data-s" in k.attrs) errors.push(`${where(k)}: a flow with a model takes its steps from the walk; remove data-s`);
    const m = drawModel(scripts[0], new Map([...boxes].map(([id, b]) => [id, b.k])), { root, models, where, regions });
    if (m.errors) { errors.push(...m.errors); return ""; }
    for (const [id, attrs] of m.nodes) Object.assign(boxes.get(id).k.attrs, attrs);
    edges.splice(0, edges.length, ...m.edges);
    n.machine = m;
  }
  // the gaps wait for a model's arrows, which replace the written ones, so their labels size them too; then the boxes take their places
  // boxes with more than one labeled arrow out: their turning arrows put the label on their own last leg
  const fanned = new Set(edges.filter((e) => e.attrs.label).map((e) => e.attrs.from).filter((f, i, all) => all.indexOf(f) !== i));
  // a label beside a vertical arrow sits between two rows: on a page that gap grows to hold its lines
  // and so does one beside the last leg of a fanning turn, which also runs down half its start box, and a turning arrow's,
  // which steps across in the gap between rows when both turns are blocked
  const legRoom = (e) => (colOf.get(e.attrs.from) === colOf.get(e.attrs.to) ? 0 : boxes.get(e.attrs.from)?.r === boxes.get(e.attrs.to)?.r ? null : fanned.has(e.attrs.from) ? H / 2 : 0);
  const GY = page ? Math.max(GY0, ...edges.filter((e) => e.attrs.label && legRoom(e) !== null).map((e) => labelLines(e.attrs.label).length * 17 + 22 - legRoom(e))) : GY0;
  // the gap holds the widest label of an arrow across it, and a label beside a vertical arrow (8 right of the line, 16 clear of the next column)
  const need = Math.max(0, ...edges.filter((e) => e.attrs.label).map((e) => (colOf.get(e.attrs.from) !== colOf.get(e.attrs.to) ? labelW(e.attrs.label) + 16 : labelW(e.attrs.label) + 24 - W / 2)));
  // the gap may grow past 200 while the columns still fit the figure column (984 px at labels shrunk to 12/14)
  const ncol = Math.max(1, ...[...colOf.values()].filter(Boolean)), room = ncol > 1 ? (984 * 14 / 12 - 2 * PAD - ncol * W) / (ncol - 1) : 200;
  const GX = page ? Math.max(124, Math.min(Math.max(200, room), Math.ceil(need))) : 84;
  for (const b of boxes.values()) Object.assign(b, { x: PAD + b.c * (W + GX), y: PAD + b.r * (H + GY) });
  // the box (other than its ends) that a path of [x1, y1, x2, y2] segments runs under, if any
  const under = (segs, a, b) => [...boxes.values()].find((o) => o !== a && o !== b && segs.some(([sx, sy, ex, ey]) => Math.max(sx, ex) > o.x + 1 && Math.min(sx, ex) < o.x + W - 1 && Math.max(sy, ey) > o.y + 1 && Math.min(sy, ey) < o.y + H - 1));
  const toks = [];
  const lifts = new Map(); // region id → the sides its lifted arrows already leave from
  const rowLegs = []; // [y, x from, x to] of arrows already run along a gap between rows, which another may not share
  const shares = (y, x1, x2) => rowLegs.some(([v, l, r]) => v === y && l < Math.max(x1, x2) && r > Math.min(x1, x2));
  const zLegs = []; // [x, y from, y to, pair, from, to] of arrows already run down a gap between columns, likewise
  const width = Math.max(...[...boxes.values()].map((b) => b.x)) + W + PAD, height = Math.max(...[...boxes.values()].map((b) => b.y)) + H + PAD;
  const rects = new Map([...regions].filter(([, g]) => g.ids.length).map(([id, g]) => {
    const bs = g.ids.map((i) => boxes.get(i)), x = Math.min(...bs.map((b) => b.x)) - RX, y = Math.min(...bs.map((b) => b.y)) - RT;
    // a band is at least as wide as its label (14-unit mono caps, .08 em apart, 12 in from its left side)
    return [id, { k: g.k, ids: g.ids, x, y, w: Math.max(Math.max(...bs.map((b) => b.x)) + W + RX - x, cells(g.k.attrs.label || id) * (CH + 1.12) + 24), h: Math.max(...bs.map((b) => b.y)) + H + RX - y }];
  }));
  // a label beside a vertical arrow can reach past the outer boxes; the drawing widens to hold it
  let lo = 0, hi = Math.max(width, ...[...rects.values()].map((r) => r.x + r.w + 4)), top = 0, bot = height;
  const edgeSvg = edges.filter((e) => (boxes.has(e.attrs.from) || rects.has(e.attrs.from)) && boxes.has(e.attrs.to) && e.attrs.from !== e.attrs.to).map((e) => {
    const a = boxes.get(e.attrs.from) ?? rects.get(e.attrs.from), b = boxes.get(e.attrs.to), lift = !boxes.has(e.attrs.from);
    let side = 0;
    if (lift) {
      // a lifted arrow comes back in along its node's row, so it leaves from a side with no other node of the region in that row,
      // and not one another lifted arrow of the region already uses
      const used = lifts.get(e.attrs.from) ?? new Set(), between = (s) => a.ids.find((id) => boxes.get(id) !== b && boxes.get(id).y === b.y && (s < 0 ? boxes.get(id).x < b.x : boxes.get(id).x > b.x));
      const clear = [-1, 1].filter((s) => !between(s));
      side = clear.find((s) => !used.has(s)) ?? clear[0] ?? -1;
      if (!clear.length) warnings.push(`${where(e)}: the arrow "${e.attrs.label}" lifted to ${e.attrs.to} would run under ${between(-1)}; put ${e.attrs.to} at the end of its row in region "${e.attrs.from}"`);
      else if (used.has(side)) warnings.push(`${where(e)}: two lifted arrows leave region "${e.attrs.from}" on its ${side < 0 ? "left" : "right"}; put ${e.attrs.to} at the other end of its row`);
      lifts.set(e.attrs.from, used.add(side));
    }
    // arrows between the same two boxes (either way) run side by side, 24 apart (closer when more would reach past the box), instead of on top of each other
    const twins = edges.filter((t) => (t.attrs.from === e.attrs.from && t.attrs.to === e.attrs.to) || (t.attrs.from === e.attrs.to && t.attrs.to === e.attrs.from));
    // a pair written both ways keeps the side its ids give it; more twins spread in write order
    const pair = [e.attrs.from, e.attrs.to].sort().join(">");
    const off = twins.length === 2 && twins[0].attrs.from !== twins[1].attrs.from ? (e.attrs.from < e.attrs.to ? -LANE / 2 : LANE / 2) : twins.length > 1 ? (twins.indexOf(e) - (twins.length - 1) / 2) * Math.min(LANE, (H - 16) / (twins.length - 1)) : 0;
    const [ax, ay, bx, by] = [a.x + W / 2, a.y + H / 2, b.x + W / 2, b.y + H / 2];
    const x1 = bx > ax ? a.x + W : a.x, y2 = by > ay ? b.y : b.y + H;
    // a twin group is placed as one block: how far its outermost arrow sits from its middle
    const twinSpan = twins.length > 1 ? Math.min(LANE / 2 * (twins.length - 1), (H - 16) / 2) : 0;
    // a line another arrow with no end in common runs down here, within one lane of where this one would go
    const zClashes = (cx) => zLegs.some(([x, t, u, k, f, o]) => k !== pair && f !== e.attrs.from && o !== e.attrs.to && t < Math.max(ay, by) && u > Math.min(ay, by) && Math.abs(x - cx) < twinSpan + LANE - 0.5);
    let d, mx, my, segs, lw = 0, vertical = false;
    if (lift) {
      // a step every other node of a region takes to one of them: out of the region's side and back in to that node
      const out = Math.abs(a.y + a.h / 2 - by) < 20 ? a.y + a.h - 8 : a.y + a.h / 2, edge = side < 0 ? a.x : a.x + a.w;
      d = `M${edge} ${out}H${edge + side * 32}V${by}H${side < 0 ? b.x : b.x + W}`; mx = edge + side * 32; my = (out + by) / 2; vertical = true;
    }
    else if (ay === by) { const x2 = bx > ax ? b.x : b.x + W; // an arrow past an empty cell keeps its label (and ✕) in the first gap, clear of the row turning arrows use
      const far = Math.abs(x2 - x1) > GX + 1; segs = [[x1, ay, x2, ay]]; lw = far ? GX : Math.abs(x2 - x1); d = `M${x1} ${ay + off}H${x2}`; mx = far ? x1 + Math.sign(x2 - x1) * GX / 2 : (x1 + x2) / 2; my = ay + off;
      // a straight arrow that would run under a box hops over its row, through the gap above it (below it, when another arrow already
      // runs above and none below, the drawing growing past the last row)
      const dn = shares(a.y - GY / 2, ax, bx) && !shares(a.y + H + GY / 2, ax, bx);
      const yj = (dn ? a.y + H + GY / 2 : a.y - GY / 2) + off, ye = dn ? H : 0;
      if (page && under(segs, a, b)) { rowLegs.push([yj - off, Math.min(ax, bx), Math.max(ax, bx)]); segs = [[ax, yj, bx, yj]]; lw = Math.abs(bx - ax); d = `M${ax + off} ${a.y + ye}V${yj}H${bx + off}V${b.y + ye}`; mx = (ax + bx) / 2; my = yj; top = Math.min(top, yj - 30); bot = Math.max(bot, yj + PAD); }
    }
    else if (ax === bx) { const y1 = by > ay ? a.y + H : a.y; segs = [[ax, y1, ax, y2]]; d = `M${ax + off} ${y1}V${y2}`; mx = ax + off; my = Math.abs(y2 - y1) > GY + 1 ? y1 + Math.sign(y2 - y1) * GY / 2 : (y1 + y2) / 2; vertical = true;
      // and a straight vertical one hops beside its column, through the gap on the right
      // its two legs into the gap count too: a wide label beside the column can push the hop past the next box
      if (page && under(segs, a, b)) {
        // it runs, its outermost twin too, right of every label beside the other vertical arrows of its column, then takes the first lane inside the gap that no
        // arrow runs down and no box hides, right of the middle first, left only down to those labels: a warning that asks for the boxes
        // to be moved reads worse than that
        const beside = edges.filter((t) => t !== e && t.attrs.label && colOf.get(t.attrs.from) === colOf.get(t.attrs.to) && colOf.get(t.attrs.from) === colOf.get(e.attrs.from)).map((t) => labelW(t.attrs.label));
        const clear = ax + 20 + Math.max(0, ...beside) + twinSpan, mid = Math.max(a.x + W + GX / 2, clear);
        const laneClear = (x) => !zClashes(x) && !under([[a.x + W, ay, x, ay], [x, ay, x, by], [x, by, b.x + W, by]], a, b);
        const lanes = [mid];
        for (let s = LANE; mid + s < a.x + W + GX; s += LANE) lanes.push(mid + s);
        for (let s = LANE; mid - s > a.x + W && mid - s >= clear; s += LANE) lanes.push(mid - s);
        let cx = lanes.find(laneClear) ?? mid;
        // no lane in the gap is clear of both: from the middle, step right to the first lane no arrow runs down, under a box or past the
        // gap, so no two lines overlap and the box warning says what is left
        if (!laneClear(cx)) { cx = mid; while (zClashes(cx)) cx += LANE; }
        const xj = cx + off;
        zLegs.push([xj, Math.min(ay, by), Math.max(ay, by), pair, e.attrs.from, e.attrs.to]); segs = [[a.x + W, ay, xj, ay], [xj, ay, xj, by], [xj, by, b.x + W, by]]; d = `M${a.x + W} ${ay + off}H${xj}V${by + off}H${b.x + W}`; mx = xj; my = (ay + by) / 2; hi = Math.max(hi, xj + 8);
      }
    }
    else {
      // today's turn (along the start's row, then into the end's column) unless it runs under a box and the other turn does not
      const y1 = by > ay ? a.y + H : a.y, x2 = bx > ax ? b.x : b.x + W, blocked = under([[x1, ay, bx, ay], [bx, ay, bx, y2]], a, b);
      // when both turns run under a box, the arrow steps across in the empty gap beside the end's column
      const zr = (g) => [[x1, ay, g, ay], [g, ay, g, by], [g, by, x2, by]], gaps = bx > ax ? [b.x - GX / 2, a.x + W + GX / 2] : [b.x + W + GX / 2, a.x - GX / 2];
      // arrows with one end in common may share the gap line, like a fan; others may not
      const zFree = (g) => !under(zr(g), a, b) && !zClashes(g);
      const xg = gaps.find(zFree) ?? gaps[0], zs = zr(xg);
      // and when that is blocked too, on a page, it steps out into the empty gap between rows, runs across it, and into the end's column
      const yr = (g) => [[ax, y1, ax, g], [ax, g, bx, g], [bx, g, bx, y2]], yg = page && blocked && !zFree(xg) ? (by > ay ? [a.y + H + GY / 2, b.y - GY / 2] : [a.y - GY / 2, b.y + H + GY / 2]).find((g) => !under(yr(g), a, b) && !shares(g, ax, bx)) : undefined;
      if (blocked && !under([[ax, y1, ax, by], [ax, by, x2, by]], a, b)) { segs = [[ax, y1, ax, by], [ax, by, x2, by]]; lw = Math.abs(x2 - ax); d = `M${ax + off} ${y1}V${by + off}H${x2}`; mx = (ax + x2) / 2; my = by + off; }
      // its label sits in the first gap after the start's row, never beside a box of a row it passes (midway when its box fans out, so the fan's labels do not stack)
      else if (blocked && zFree(xg)) { zLegs.push([xg + off, Math.min(ay, by), Math.max(ay, by), pair, e.attrs.from, e.attrs.to]); segs = zs; d = `M${x1} ${ay + off}H${xg + off}V${by + off}H${x2}`;
        mx = xg + off; my = !fanned.has(e.attrs.from) && Math.abs(by - ay) > H + GY + 1 ? ay + Math.sign(by - ay) * (H + GY) / 2 : (ay + by) / 2; vertical = true; }
      else if (yg !== undefined) { rowLegs.push([yg, Math.min(ax, bx), Math.max(ax, bx)]); segs = yr(yg); lw = Math.abs(bx - ax); d = `M${ax + off} ${y1}V${yg + off}H${bx + off}V${y2}`; mx = (ax + bx) / 2; my = yg + off; }
      else {
        segs = [[x1, ay, bx, ay], [bx, ay, bx, y2]]; d = `M${x1} ${ay + off}H${bx + off}V${y2}`;
        if (fanned.has(e.attrs.from)) { mx = bx + off; my = (ay + y2) / 2; vertical = true; } else { lw = Math.abs(bx - x1); mx = (x1 + bx) / 2; my = ay + off; }
      }
    }
    // an arrow under a box reads as passing through it, and no label shows it: say so
    const z = segs && under(segs, a, b);
    if (z) warnings.push(`${where(e)}: the arrow from ${e.attrs.from} to ${e.attrs.to} runs under box ${z.k.attrs.id}; move that box out of its way`);
    const r = ref(e);
    // an arrow that appears at a step draws in; one drawn from the start (step 0) just lights
    const draw = page && e.attrs["data-s"] && !/^\s*0\b/.test(e.attrs["data-s"]) ? ' pathLength="1"' : "";
    if (page && e.attrs["data-s"]) toks.push(`<circle class="ve-tok" data-s="${esc(e.attrs["data-s"])}" r="5" style="offset-path: path('${d}')"/>`);
    const lines = e.attrs.label ? labelLines(e.attrs.label) : [], room = lw - 8, need = e.attrs.label ? labelW(e.attrs.label) : 0, squeeze = page && !vertical && lines.length === 1 && room > 0 && need > room && need <= room * 1.25 ? ` textLength="${room}" lengthAdjust="spacingAndGlyphs"` : "";
    if (page && e.attrs.label && !vertical && need > room) warnings.push(`${where(e)}: label="${e.attrs.label}" is wider than the arrow it sits on; shorten it`);
    // of two vertical arrows side by side, the left one's label goes on its left, so the labels never cross the other arrow
    // shortcut: a hop pushed right keeps its label on the right, so a long label can still reach into the next column's box; the gap only holds a label beside the column's own axis, so revisit when the hop lane and the label side are sized together
    const left = lift ? side < 0 : vertical && off < 0, lx = vertical ? (left ? mx - 8 : mx + 8) : mx;
    if (vertical && e.attrs.label) { const span = need + 4; if (left) lo = Math.min(lo, lx - span); else hi = Math.max(hi, lx + span); }
    // more lines stack upward above an arrow, downward below it, and centered beside a vertical one
    const y0 = vertical ? my + 5 - (17 * (lines.length - 1)) / 2 : off > 0 ? my + 17 : my - 9 - 17 * (lines.length - 1);
    if (lines.length > 1) top = Math.min(top, y0 - 16);
    // the drawing grows to hold a label below its arrow (baseline, then descent and halo)
    if (lines.length) bot = Math.max(bot, y0 + 17 * (lines.length - 1) + 6);
    const label = !e.attrs.label ? "" : lines.length === 1 ? `<text class="ve-el${vertical ? (left ? " l" : " r") : ""}"${r}${squeeze} x="${lx}" y="${y0}">${esc(lines[0])}</text>`
      : `<text class="ve-el${vertical ? (left ? " l" : " r") : ""}"${r}>${lines.map((s, i) => `<tspan x="${lx}" y="${y0 + 17 * i}">${esc(s)}</tspan>`).join("")}</text>`;
    // labels and ✕ marks are drawn after every arrow, so their halo sits on any line that crosses them
    const marks = label + ("gone" in e.attrs ? `<text class="ve-x" x="${mx}" y="${my}">✕</text>` : "");
    return [`<g${ifAttrs(e)}><path class="${flags(e, "ve-e")}"${r}${draw} d="${d}"/></g>`, marks && `<g${ifAttrs(e)}>${marks}</g>`];
  });
  const nodeSvg = [], callouts = [];
  for (const { k, x, y } of boxes.values()) {
    const db = k.attrs.shape === "db", subs = kids(k).filter((s) => s.name === "small");
    if (k.attrs.sub) subs.unshift({ attrs: {}, children: [{ text: esc(k.attrs.sub) }] });
    const title = k.children.filter((c) => c.name !== "small").map(textOf).join("").trim();
    const lines = page ? split(titleOf(k), W) : [title];
    if (!page) for (const [t, max] of [[title, 14], ...subs.map((s) => [textOf(s).trim(), 16])].map(([t, max]) => [t.replace(/[ \t\n\r]+/g, " "), max]))
      if (cells(t) > max) warnings.push(`${where(k)}: "${t}" is ${cells(t)} characters wide; a box ${max === 14 ? "title" : "sub line"} fits about ${max}, so shorten it and put a long name or path in the prose`);
    const subLines = (s) => (page ? split(textOf(s).trim(), W, CH) : [textOf(s).trim()]), sl = Math.max(1, ...subs.map((s) => subLines(s).length));
    if (page) for (const [t, n] of [[titleOf(k), lines.length], ...subs.map((s) => [textOf(s).trim(), subLines(s).length])])
      if (n > 2) warnings.push(`${where(k)}: "${t}" takes ${n} lines in its box; shorten it and put a long name or path in the prose`);
    const ty = H / 2 - ((lines.length - 1) * 19 + (subs.length ? 21 + (sl - 1) * 17 : 0)) / 2 + (subs.length ? 3.5 : 0) + (db ? 6 : 0);
    const shape = db ? `<path class="sh" d="M0 8V${H - 8}A${W / 2} 8 0 0 0 ${W} ${H - 8}V8"/><ellipse class="sh lid" cx="${W / 2}" cy="8" rx="${W / 2}" ry="8"/>` : `<rect class="sh" width="${W}" height="${H}" rx="6"/>`;
    // <small data-if="…"> lets one box show a different line under each answer
    const subSvg = subs.flatMap((s) => subLines(s).map((t, j) => `<text${ifAttrs(s, hasClass(s, "is-if-off") ? "sub is-if-off" : "sub")} x="${W / 2}" y="${ty + 19 * (lines.length - 1) + 21 + 17 * j}">${esc(t)}</text>`)).join("");
    nodeSvg.push(`<g${ifAttrs(k, flags(k, "ve-n"))}${ref(k)} transform="translate(${x} ${y})">${shape}${lines.map((l, i) => `<text x="${W / 2}" y="${ty + 19 * i}">${esc(l)}</text>`).join("")}${subSvg}</g>`);
    callouts.push(callout(k, x, y));
  }
  const x0 = Math.floor(lo), w = Math.ceil(hi) - x0;
  const y0 = Math.min(0, top, ...[...rects.values()].map((r) => r.y - 4));
  // a band's name goes with the arrow labels, after every arrow, so its halo sits on a line that crosses it
  const regionSvg = [...rects].map(([id, r]) => [`<rect class="ve-bnd" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="8"/>`, `<text class="ve-bnd-t" x="${r.x + 12}" y="${r.y + 20}">${esc(r.k.attrs.label || id)}</text>`]);
  // tokens sit between the arrows and the boxes, so a token enters a box and leaves from the far side
  // on a page, 14-unit labels stay at 12 px or more on narrow screens, and a small drawing does not grow past 1.3×
  const min = Math.ceil((w * 12) / 14), size = page ? ` ve-flow" style="--min: ${min}px; --max: ${Math.round(w * 1.3)}px` : "";
  // a page column holds 984 px at 1280 px (5 boxes in a row need 1053), so a wider drawing scrolls sideways in its frame
  // shortcut: measured on the default layout; beside the side section nav the column is narrower, so a drawing just under 984 px still scrolls there unwarned
  if (page && min > 984) warnings.push(`${where(n)}: the drawing needs ${min} px to keep labels at 12 px, wider than a page column (984 px at 1280 px), so it scrolls sideways; keep at most 4 columns, for example by running it top-down (swap the two numbers of each at="column row"), and keep labels beside vertical arrows short`);
  return `<div class="frame"><svg class="ve-svg${size}" viewBox="${x0} ${y0} ${w} ${bot - y0}" role="img" aria-label="${esc(n.attrs.label || "")}">${regionSvg.map((g) => g[0]).join("")}${edgeSvg.map((g) => g[0]).join("")}${regionSvg.map((g) => g[1]).join("")}${edgeSvg.map((g) => g[1]).join("")}${toks.join("")}${nodeSvg.join("")}${callouts.join("")}</svg></div>${n.machine?.proof ?? ""}`;
}
