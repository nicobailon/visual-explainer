import assert from "node:assert/strict";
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

assert.deepEqual(renderPage(page(`${fig("a")}<a href="#c"></a>`)).errors, ['line 2 <a>: href="#c" names no numbered <figure>']);
assert.deepEqual(renderPage(page(`<details><summary>More</summary>\n${fig("a")}`)).errors, ["line 2 <details>: never closed; add </details>"]);
assert.deepEqual(renderPage(page(`${fig("a")}\n</figure><p>ok</p>`)).errors, ["line 3 </figure>: closes nothing; remove it"]);
assert.deepEqual(renderPage(page(fig("a")).replace("</main>", "</main>\n<script>let x = 1;")).errors, ["line 4 <script>: never closed; add </script>"]);

console.log("Figure check passed");
