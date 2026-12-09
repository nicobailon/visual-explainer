import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expandFlow } from "../plugins/visual-explainer/kit/flow.mjs";
import { cells, find, parseHtml } from "../plugins/visual-explainer/kit/html.mjs";
import { renderPage } from "../plugins/visual-explainer/kit/render.mjs";

// references/kit.md: the render numbers each .fig-n in page order, fills links to a figure, and stops on tags that never close.
const page = (body) => `<!doctype html><html lang="en"><head><title>t</title><link rel="stylesheet" href="kit.css" data-ve-kit></head><body><main>\n${body}\n</main></body></html>`;
const fig = (id, n = "") => `<figure id="${id}"><figcaption><span class="fig-n">${n}</span>claim</figcaption></figure>`;

const numbered = renderPage(page(`${fig("a", "Fig. 7")}<figure><figcaption><span class="fig-n">Key</span>k</figcaption></figure>${fig("b")}<p>See <a href="#b"></a> and <a href="#a">Fig. 9</a>.</p>`));
assert.deepEqual(numbered.errors, []);
assert.deepEqual([...numbered.html.matchAll(/<span class="fig-n">([^<]*)<\/span>/g)].map((m) => m[1]), ["Fig. 1", "Key", "Fig. 2"]);
assert.match(numbered.html, /See <a href="#b">Fig\. 2<\/a> and <a href="#a">Fig\. 1<\/a>/);
assert.equal(renderPage(numbered.html).html, numbered.html);

// arrow labels and ✕ marks come after every arrow, so their halo sits on a line that crosses them
const layered = renderPage(page(`<figure><ve-flow label="l"><ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="2 1">B</ve-node><ve-node id="c" at="2 2">C</ve-node><ve-edge from="a" to="b" label="first"/><ve-edge from="a" to="c" label="second" gone/></ve-flow></figure>`)).html;
assert.ok(layered.lastIndexOf('<path class="ve-e') < layered.indexOf('class="ve-el') && layered.indexOf('class="ve-el') < layered.indexOf('class="ve-x'));
// a band's name is drawn after every arrow too
const banded = renderPage(page(`<figure><ve-flow label="l"><ve-region id="g" label="group"><ve-node id="a" at="1 1">A</ve-node></ve-region><ve-node id="b" at="2 1">B</ve-node><ve-edge from="b" to="a"/></ve-flow></figure>`)).html;
assert.ok(banded.lastIndexOf('<path class="ve-e') < banded.indexOf('class="ve-bnd-t') && banded.lastIndexOf('class="ve-bnd"') < banded.indexOf('<path class="ve-e'));

// a <ve-flow> arrow avoids boxes: a turn takes the other corner or crosses in an empty gap, a straight arrow hops over its row; with every way blocked it warns
const route = (nodes, edges = "") => renderPage(page(`<figure><ve-flow label="l">${nodes}${edges}</ve-flow></figure>`));
const tree = route('<ve-node id="p" at="1 2">P</ve-node><ve-node id="a" at="2 1">A</ve-node><ve-node id="b" at="2 2">B</ve-node>', '<ve-edge from="p" to="a"/><ve-edge from="p" to="b"/>');
assert.deepEqual(tree.warnings, []);
assert.match(tree.html, /d="M86 136V48H280"/); // up out of P, then right into A, clear of B
const block = route('<ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="2 2">B</ve-node><ve-node id="c" at="2 1">C</ve-node><ve-node id="d" at="1 2">D</ve-node>', '<ve-edge from="a" to="b"/>');
assert.deepEqual(block.warnings, []);
assert.match(block.html, /d="M156 48H218V168H280"/); // both turns blocked: across in the empty gap beside B's column
const shut = route('<ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="3 2">B</ve-node><ve-node id="c" at="3 1">C</ve-node><ve-node id="d" at="1 2">D</ve-node><ve-node id="e" at="1.5 1.5">E</ve-node><ve-node id="f" at="2.5 1.5">F</ve-node>', '<ve-edge from="a" to="b"/>');
assert.match(shut.warnings.join(), /the arrow from a to b runs under box c; move that box out of its way/);
const hop = route('<ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="2 1">B</ve-node><ve-node id="c" at="3 1">C</ve-node>', '<ve-edge from="a" to="c"/>');
assert.deepEqual(hop.warnings, []);
assert.match(hop.html, /d="M86 16V-12H614V16"/); // a straight arrow past B hops over its row
// a hop's legs into the gap count, so a wide label beside the column that pushes it past box d warns; a second hop over one row
// takes the gap below, past the last row too; four twins stay inside their boxes
const wide = route('<ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="1 3">B</ve-node><ve-node id="c" at="1 2">C</ve-node><ve-node id="d" at="2 1">D</ve-node><ve-node id="e" at="1 4">E</ve-node>', `<ve-edge from="a" to="b"/><ve-edge from="a" to="b"/><ve-edge from="c" to="e" label="abcdefghij abcdefghij abcdefghij abcdefghij"/>`);
assert.match(wide.warnings.join(), /from a to b runs under box d/);
const row4 = (edges) => route('<ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="2 1">B</ve-node><ve-node id="c" at="3 1">C</ve-node><ve-node id="d" at="4 1">D</ve-node>', edges);
assert.match(row4('<ve-edge from="a" to="c"/><ve-edge from="b" to="d"/>').html, /viewBox="0 -42 964 166"[\s\S]*d="M86 16V-12H614V16"[\s\S]*d="M350 80V108H878V80"/);
assert.deepEqual([...route('<ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="2 1">B</ve-node>', '<ve-edge from="a" to="b"/>'.repeat(4)).html.matchAll(/d="M156 ([\d.]+)H280"/g)].map((m) => +m[1]), [24, 40, 56, 72]);
// a label below a hop past the last row stays inside the drawing
const twoLow = route('<ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="2 1">B</ve-node><ve-node id="c" at="3 1">C</ve-node>', '<ve-edge from="a" to="c" label="first"/><ve-edge from="a" to="c" label="second"/>').html;
const [, lowY, , lowH] = twoLow.match(/ve-flow"[^>]*viewBox="([^"]+)"/)[1].split(" ").map(Number);
assert.ok(+twoLow.match(/<text class="ve-el"[^>]* y="([\d.]+)">second</)[1] + 6 <= lowY + lowH);

// an arrow two columns over whose turns and column-gap steps all run under boxes crosses in the empty gap between rows; two such arrows never share one gap
const rowGap = (extra = "") => renderPage(page(`<figure><ve-flow label="l"><ve-node id="a" at="1 1">A</ve-node><ve-node id="m" at="2 1">M</ve-node><ve-node id="n" at="2 2">N</ve-node><ve-node id="b" at="3 2">B</ve-node><ve-edge from="a" to="b" label="go"/>${extra}</ve-flow></figure>`));
const rg = rowGap();
assert.deepEqual(rg.warnings, []);
assert.match(rg.html, /<path class="ve-e" d="M[\d.]+ [\d.]+V[\d.]+H[\d.]+V[\d.]+"\/>/);
assert.match(rowGap(`<ve-node id="c" at="1 2">C</ve-node><ve-node id="d" at="3 1">D</ve-node><ve-edge from="c" to="d"/>`).warnings.join(), /from c to d runs under box/);
// a stepped-across arrow's label of many lines grows the gap between rows, so it stays clear of the end box
const tall = route('<ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="2 2">B</ve-node><ve-node id="c" at="2 1">C</ve-node><ve-node id="d" at="1 2">D</ve-node>', `<ve-edge from="a" to="b" label="${Array(5).fill("request retries").join("\\n")}"/>`).html;
assert.ok(Math.max(...[...tall.matchAll(/<tspan[^>]* y="([\d.]+)"/g)].map((m) => +m[1])) + 6 <= +tall.match(/class="ve-n[^"]*"[^>]*transform="translate\([\d.]+ ([\d.]+)\)"[^>]*>(?:(?!<\/g>)[\s\S])*?>B</)[1]);

// a turning arrow's label sits in the first gap after its start row, not beside a box of a row it passes; two arrows with no end
// in common never share one gap line (the later one warns); a pair written both ways keeps the sides its ids give
const nodes = (s) => s.split(" ").map((p) => { const [id, c, r] = p.split(":"); return `<ve-node id="${id}" at="${c} ${r}">${id}</ve-node>`; }).join("");
assert.match(route(nodes("a:1:1 b:3:3 c:3:2 d:1:2") + '<ve-edge from="a" to="b" label="a very long label here"/>').html, /<text class="ve-el r" x="[\d.]+" y="113">/);
assert.match(route(nodes("a:1:1 b:2:3 c:2:2 d:1:2 e:1:3 f:2:1") + '<ve-edge from="a" to="b"/><ve-edge from="e" to="f"/>').warnings.join(), /from e to f runs under box/);
assert.match(route(nodes("a:1:2 m:2:2 c:3:2 d:1:1 e:3:1 f:2:1") + '<ve-edge from="a" to="c"/><ve-edge from="d" to="c"/>').warnings.join(), /from d to c runs under box/);
assert.match(route(nodes("a:1:1 b:2:1") + '<ve-edge from="b" to="a"/><ve-edge from="a" to="b"/>').html, /d="M280 60H156"[\s\S]*d="M156 36H280"/);

// two vertical hops beside one column never share a line, in either order, and a line taken in one column never moves a hop in another
const twoHops = route(nodes("a:1:1 c:1:2 b:1:3 d:1:4"), '<ve-edge from="a" to="b"/><ve-edge from="c" to="d"/>');
assert.deepEqual(twoHops.warnings, []);
assert.match(twoHops.html, /d="M156 48H218V288H156"[\s\S]*d="M156 168H242V408H156"/);
const crossColumn = route(nodes("a1:1:1 m1:1:2 b1:1:3 a2:2:1 m2:2:2 b2:2:3"), '<ve-edge from="a2" to="b2"/><ve-edge from="a1" to="b1"/>');
assert.deepEqual(crossColumn.warnings, []);
assert.match(crossColumn.html, /d="M420 48H482V288H420"[\s\S]*d="M156 48H218V288H156"/);
// a twin group keeps its own width clear: three hops between the same two boxes take three lanes right of the one already used
const twinHops = route(nodes("a:1:1 c:1:2 b:1:3 d:1:4"), '<ve-edge from="a" to="b"/>' + '<ve-edge from="c" to="d"/>'.repeat(3));
assert.deepEqual(twinHops.warnings, []);
assert.match(twinHops.html, /d="M156 144H242V384H156"[\s\S]*d="M156 168H266V408H156"[\s\S]*d="M156 192H290V432H156"/);
// the line a route records is the one it draws, so a later hop clears a twin route and a later route clears a twin hop
const routeThenHop = route(nodes("a:1:1 m:2:1 c:1:2 t:1:3 b:2:3 d:1:4"), '<ve-edge from="a" to="b"/><ve-edge from="b" to="a"/><ve-edge from="c" to="d"/><ve-edge from="d" to="c"/>');
assert.deepEqual(routeThenHop.warnings, []);
assert.match(routeThenHop.html, /d="M156 156H254V396H156"[\s\S]*d="M156 420H278V180H156"/);
const hopThenRoute = route(nodes("a:1:1 m:2:1 c:1:2 t:1:3 b:2:3 d:1:4"), '<ve-edge from="c" to="d"/><ve-edge from="d" to="c"/><ve-edge from="a" to="b"/><ve-edge from="b" to="a"/>');
assert.match(hopThenRoute.warnings.join(), /from b to a runs under box c/);
assert.match(hopThenRoute.html, /d="M156 156H206V396H156"[\s\S]*d="M156 420H230V180H156"[\s\S]*d="M74 80V96H338V256"/);
// a label that pushes a hop off the column axis still counts: the later route steps across a row gap instead of landing beside it
const labelledHop = route(nodes("a:1:1 m:2:1 c:1:2 t:1:3 b:2:3 d:1:4"), '<ve-edge from="c" to="d" label="abcdefghij abcdefghij"/><ve-edge from="a" to="b"/>');
assert.deepEqual(labelledHop.warnings, []);
assert.match(labelledHop.html, /d="M156 168H225V408H156"[\s\S]*d="M86 80V108H364V256"/);
// a lane inside the gap that no arrow runs down and no box hides is taken before stepping past the gap: four hops beside one column
// land at 218, 242, 266 and 194, the last one clear of the box x that sits past the gap
const crowded = route(nodes("a:1:1 b:1:2 c:1:3 d:1:4 e:1:5 f:1:6 g:1:7 h:1:8 x:2:5"), '<ve-edge from="a" to="e"/><ve-edge from="b" to="f"/><ve-edge from="c" to="g"/><ve-edge from="d" to="h"/>');
assert.deepEqual(crowded.warnings, []);
assert.match(crowded.html, /d="M156 48H218V528H156"[\s\S]*d="M156 168H242V648H156"[\s\S]*d="M156 288H266V768H156"[\s\S]*d="M156 408H194V888H156"/);
// a hop looks left only down to the labels beside its column that it clears: the third hop keeps right of d to e's label
const labelFloor = route(nodes("a:1:1 b:1:2 c:1:3 d:1:4 e:1:5 f:1:6 g:1:7 h:1:8"), '<ve-edge from="a" to="g"/><ve-edge from="b" to="h"/><ve-edge from="c" to="f"/><ve-edge from="d" to="e" label="abcdefghijklmnop"/>');
assert.deepEqual(labelFloor.warnings, []);
assert.match(labelFloor.html, /d="M156 48H245.52V768H156"[\s\S]*d="M156 168H269.52V888H156"[\s\S]*d="M156 288H293.52V648H156"/);
// and its outermost twin keeps right of that label too: three arrows between a and d land at 245.52, 269.52 and 293.52
const twinFloor = route(nodes("a:1:1 b:1:2 c:1:3 d:1:4"), '<ve-edge from="a" to="d"/><ve-edge from="a" to="d"/><ve-edge from="a" to="d"/><ve-edge from="b" to="c" label="abcdefghijklmnop"/>');
assert.deepEqual(twinFloor.warnings, []);
assert.match(twinFloor.html, /d="M156 24H245\.5\d*V384H156"[\s\S]*d="M156 48H269.52V408H156"[\s\S]*d="M156 72H293.52V432H156"/);
// every unrelated hop beside one column takes the next lane right, however many there are
const threeHops = route(nodes("a:1:1 b:1:2 c:1:3 d:1:4 e:1:5 f:1:6"), '<ve-edge from="a" to="d"/><ve-edge from="b" to="e"/><ve-edge from="c" to="f"/>');
assert.deepEqual(threeHops.warnings, []);
assert.match(threeHops.html, /d="M156 48H218V408H156"[\s\S]*d="M156 168H242V528H156"[\s\S]*d="M156 288H266V648H156"/);

// on a page a <ve-flow> box grows to its text (140-220 units); text past two lines at 220 wraps on and warns, and a word is cut only when it alone is wider than the box
const box = (t, sub = "") => renderPage(page(`<figure><ve-flow label="l"><ve-node id="a" at="1 1"${sub && ` sub="${sub}"`}>${t}</ve-node></ve-flow></figure>`)).warnings;
assert.deepEqual(box("abcdefghijklmn", "deleteProject()1"), []);
assert.deepEqual(box("세션 토큰 갱신"), []);
assert.deepEqual(box("Auth\n          service"), []);
assert.deepEqual(box("abcdefghijklmno", "토큰 저장소 위치 확인"), []);
const cut = renderPage(page(`<figure><ve-flow label="l"><ve-node id="a" at="1 1">explain.sh : ~/.claude/settings.json 의 language 읽기</ve-node></ve-flow></figure>`));
assert.match(cut.warnings.join(), /takes 3 lines in its box/); assert.match(cut.html, />[^<]*settings\.json[^<]*<\/text>/);

// a <ve-flow> wider than a page column (5 boxes in a row) warns, and its layout stays as written; a long label beside a vertical arrow wraps, so 4 still fit
const flow = (n) => renderPage(page(`<figure><ve-flow label="l">${[...Array(n)].map((_, i) => `<ve-node id="n${i}" at="${i + 1} 1">N</ve-node>`).join("")}</ve-flow></figure>`));
assert.deepEqual(flow(4).warnings, []);
assert.match(flow(5).warnings.join(), /needs 1053 px to keep labels at 12 px, wider than a page column/);
assert.match(flow(5).html, /ve-flow"[^>]*viewBox="\S+ \S+ 1228 96"/);
assert.deepEqual(renderPage(page(`<figure><ve-flow label="l"><ve-node id="a" at="4 1">A</ve-node><ve-node id="b" at="4 2">B</ve-node><ve-edge from="a" to="b" label="retries with exponential backoff later"/></ve-flow></figure>`)).warnings, []);

// on a plan a box keeps 140×64: a title past about 14 characters or a sub line past about 16 warns, and the box stays as written
const plan = (t, sub = "") => { const warnings = [], f = find(parseHtml(`<ve-flow label="l"><ve-node id="a" at="1 1"${sub && ` sub="${sub}"`}>${t}</ve-node></ve-flow>`), (x) => x.name === "ve-flow")[0]; return [warnings, expandFlow(f, { errors: [], warnings, where: (k) => `<${k.name}>`, ref: () => "" })]; };
assert.deepEqual(plan("abcdefghijklmn", "deleteProject()1")[0], []);
assert.match(plan("abcdefghijklmno")[0].join(), /"abcdefghijklmno" is 15 characters wide; a box title fits about 14/);
assert.match(plan("API", "토큰 저장소 위치 확인")[0].join(), /"토큰 저장소 위치 확인" is 21 characters wide; a box sub line fits about 16/);
assert.match(plan("abcdefghijklmno")[1], /<rect class="sh" width="140" height="64" rx="6"\/>/);
// a cut never splits an emoji, a word is cut only at the widest box, a label below its arrow stays inside the drawing,
// and a model's arrow labels size the gaps too (upstream's player fixture warned that two labels were wider than their arrow)
const emoji = renderPage(page(`<figure><ve-flow label="l"><ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="2 1">B</ve-node><ve-edge from="a" to="b" label="aaaaaaaaaaaaa🚀bbbbbbbbbbbbb"/></ve-flow></figure>`)).html;
assert.doesNotMatch(emoji, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
assert.match(renderPage(page('<figure><ve-flow label="l"><ve-node id="a" at="1 1">Authentication</ve-node></ve-flow></figure>')).html, />Authentication<\/text>/);
const below = renderPage(page(`<figure><ve-flow label="l"><ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="2 1">B</ve-node><ve-edge from="a" to="b" label="x"/><ve-edge from="a" to="b" label="word word word word word word word word word word word word word word word word word word"/></ve-flow></figure>`)).html;
const [, vy, , vh] = below.match(/ve-flow"[^>]*viewBox="([^"]+)"/)[1].split(" ").map(Number);
assert.ok(Math.max(...[...below.matchAll(/<tspan x="[\d.]+" y="([\d.]+)"/g)].map((m) => +m[1])) + 6 <= vy + vh);
const machines = new URL("fixtures/machines/", import.meta.url).pathname;
assert.deepEqual(renderPage(readFileSync(machines + "player.src.html", "utf8"), { root: machines + "repo" }).warnings, []);
// a long label on the last leg of a fanning turn stays above the box it points to
const diag = renderPage(page(`<figure><ve-flow label="l"><ve-node id="a" at="1 1">A</ve-node><ve-node id="b" at="2 2">B</ve-node><ve-node id="c" at="3 2">C</ve-node><ve-edge from="a" to="b" label="word word word word word word word word word word word word word word word word word word word word word word word word"/><ve-edge from="a" to="c" label="go"/></ve-flow></figure>`)).html;
assert.ok(Math.max(...[...diag.matchAll(/<tspan x="[\d.]+" y="([\d.]+)"/g)].map((m) => +m[1])) + 6 <= +diag.match(/translate\([\d.]+ ([\d.]+)\)"><rect[^>]*\/><text[^>]*>B</)[1]);

assert.deepEqual(renderPage(page(`${fig("a")}<a href="#c"></a>`)).errors, ['line 2 <a>: href="#c" names no numbered <figure>']);
assert.deepEqual(renderPage(page(`<details><summary>More</summary>\n${fig("a")}`)).errors, ["line 2 <details>: never closed; add </details>"]);
// a closing tag that closes nothing is dropped (a browser drops it too) with a warning, and the page is still written
const stray = renderPage(page(`${fig("a")}\n</figure><p>ok</p>`));
assert.deepEqual([stray.errors, stray.warnings], [[], ["line 3 </figure>: closes nothing, so it was dropped; remove it"]]);
assert.match(stray.html, /<\/figure>\n<p>ok<\/p>/);
// dropped before the tags read their text, so a chart label does not keep it
const inBar = renderPage(page(`<ve-bars max="9" label="Reads"><ve-bar value="1">hit</span></ve-bar></ve-bars>`));
assert.deepEqual([inBar.errors.length, /hit<\/span>/.test(inBar.html)], [0, false]);
assert.deepEqual(renderPage(page(fig("a")).replace("</main>", "</main>\n<script>let x = 1;")).errors, ["line 4 <script>: never closed; add </script>"]);

// charts with the same max share one scale: their columns fit the widest label and value of the group (9 and 6 cells at least), so the bars line up
const bars = (rows, max = "100", unit = "") => `<ve-bars label="l" max="${max}"${unit && ` unit="${unit}"`}>${rows.map(([t, v]) => `<ve-bar value="${v}">${t}</ve-bar>`).join("")}</ve-bars>`;
const barX = (r) => [...r.html.matchAll(/<svg class="ve-bars"[\s\S]*?<rect[^>]* x="([\d.]+)"/g)].map((m) => +m[1]);
const lone = renderPage(page(bars([["hit", 3], ["miss", 9]])));
assert.deepEqual([lone.errors, barX(lone)], [[], [84]]);
const pair = renderPage(page(bars([["Gemini high", 52.5]], "100", "pt") + bars([["DS", 3]]) + bars([["overlap 하한", 8]], "20")));
assert.deepEqual([pair.errors, pair.warnings, barX(pair)], [[], [], [100, 100, 108]]);
assert.match(renderPage(page(bars([["a label that reads like a whole sentence", 1]]))).warnings.join(), /longer than 24 characters/);
// a max below a value on its scale warns once and the shared scale runs to that value; a negative value draws left of a zero line
const over = renderPage(page(bars([["a", 12]], "10") + bars([["b", 5]], "10")));
assert.deepEqual([over.errors, over.warnings.length, [...over.html.matchAll(/<rect x="84" y="5" width="([\d.]+)"/g)].map((m) => +m[1])], [[], 1, [100, 41.67]]);
const signed = renderPage(page(`<ve-bars label="l"><ve-bar value="3">up</ve-bar><ve-bar value="-1.5">down</ve-bar></ve-bars>`));
assert.deepEqual(signed.errors, []);
assert.match(signed.html, /<path class="ann" d="M122.67 0V52"\/><text y="12">up<\/text><rect x="122.67" y="5" width="77.33"[^>]*\/><text x="208" y="12">3<\/text><text y="40">down<\/text><rect class="neg" x="84" y="33" width="38.67"[^>]*\/><text x="76" y="40" text-anchor="end">-1.5<\/text>/);
// a <ve-stack> label is kept inside the drawing by its real width, a wide (CJK) character taking two
assert.match(renderPage(page('<figure><ve-stack label="l"><ve-bar value="97">A</ve-bar><ve-bar value="3">잘림 확인 건수</ve-bar></ve-stack></figure>')).html, /<text x="736" y="62">잘림 확인 건수 3<\/text>/);
// a wide character, an arrow, or a symbol takes two cells
assert.deepEqual(["✅", "⚠", "★", "a"].map(cells), [2, 2, 2, 1]);
// max="100" and max="100.0" are one scale
assert.deepEqual(barX(renderPage(page(bars([["Gemini high", 1]], "100") + bars([["DS", 1]], "100.0")))), [100, 100]);

// a page with 4+ sections (each with an h2) and no <nav> gets the section nav before <main>; ids it lacks are added, existing ones kept
const secs = (n) => page(Array.from({ length: n }, (_, i) => `<section${i === 1 ? ' id="keep"' : ""}><h2>Step ${i + 1}</h2><p>x</p></section>`).join(""));
const nav4 = renderPage(secs(4)).html;
assert.match(nav4, /<nav class="ve-toc" aria-label="Sections"><div><a href="#s1">Step 1<\/a><a href="#keep">Step 2<\/a><a href="#s3">Step 3<\/a><a href="#s4">Step 4<\/a><\/div><span class="pos"><\/span><\/nav>\n<main>/);
assert.match(nav4, /<section id="s1">/);
// inside a wrapper the nav goes before <main> in that wrapper, so kit.css finds it with body:has(.ve-toc), not body > .ve-toc
assert.match(renderPage(secs(4).replace("<main>", '<div class="wrap"><main>').replace("</main>", "</main></div>")).html, /<div class="wrap"><nav class="ve-toc"/);
// a long h2 is cut to 28 cells for the one-line bar, and a section's eyebrow is read when every section has a distinct short one
const brow = (lab) => page(Array.from({ length: 4 }, (_, i) => `<section><div class="sec-head"><p class="ve-label">${lab(i)}</p><h2>A long claim number ${i + 1} about this section</h2></div></section>`).join(""));
assert.match(renderPage(brow((i) => ["Cause", "Fix", "Cost", "Open"][i])).html, /<div><a href="#s1">Cause<\/a><a href="#s2">Fix<\/a><a href="#s3">Cost<\/a><a href="#s4">Open<\/a><\/div>/);
assert.match(renderPage(brow(() => "Same")).html, /<a href="#s1">A long claim number 1…<\/a>/);
assert.doesNotMatch(renderPage(secs(3)).html, /<nav class="ve-toc"/);
assert.equal((renderPage(secs(5).replace("<main>", '<nav class="mine"></nav><main>')).html.match(/<nav/g) || []).length, 1);
// only top-level sections are linked, and a section's h2 is its own, not one of a section inside it
const outer = page(`<section><h2>Outer</h2><section><h2>Inner</h2></section></section>` + Array.from({ length: 3 }, (_, i) => `<section><h2>S${i}</h2></section>`).join(""));
assert.equal(renderPage(outer).html.match(/<nav[\s\S]*?<\/nav>/)[0].match(/<a /g).length, 4);
// a % or a space in an id is encoded for the URL (kit.js decodes it), or the link throws or lands on the wrong id
const enc = renderPage(page(Array.from({ length: 4 }, (_, i) => `<section id="${["cpu-95%", "a b", "x", "y"][i]}"><h2>S${i}</h2></section>`).join("")));
assert.deepEqual(enc.errors, []);
assert.match(enc.html, /<a href="#cpu-95%25">/);
assert.match(enc.html, /<a href="#a%20b">/);
// a section that already has an empty id="" (in any case, as HTML attribute names are) has it filled, not a second id attribute appended (browsers keep the first)
for (const attr of ["id", "ID"]) {
  const emptyId = renderPage(page(`<section ${attr}=""><h2>One</h2></section>` + Array.from({ length: 3 }, (_, i) => `<section><h2>S${i}</h2></section>`).join(""))).html;
  assert.match(emptyId, /<section id="s1">/);
  assert.doesNotMatch(emptyId, /id="" id=/i);
}

console.log("Figure check passed");
