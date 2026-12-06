import assert from "node:assert/strict";
import { renderPage } from "../plugins/visual-explainer/kit/render.mjs";
import { cells } from "../plugins/visual-explainer/kit/html.mjs";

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

console.log("Figure check passed");
