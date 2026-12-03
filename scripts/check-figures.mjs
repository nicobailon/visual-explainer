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

assert.deepEqual(renderPage(page(`${fig("a")}<a href="#c"></a>`)).errors, ['line 2 <a>: href="#c" names no numbered <figure>']);
assert.deepEqual(renderPage(page(`<details><summary>More</summary>\n${fig("a")}`)).errors, ["line 2 <details>: never closed; add </details>"]);
assert.deepEqual(renderPage(page(`${fig("a")}\n</figure><p>ok</p>`)).errors, ["line 3 </figure>: closes nothing; remove it"]);
assert.deepEqual(renderPage(page(fig("a")).replace("</main>", "</main>\n<script>let x = 1;")).errors, ["line 4 <script>: never closed; add </script>"]);

// a page with 4+ sections (each with an h2) and no <nav> gets the section nav before <main>; ids it lacks are added, existing ones kept
const secs = (n) => page(Array.from({ length: n }, (_, i) => `<section${i === 1 ? ' id="keep"' : ""}><h2>Step ${i + 1}</h2><p>x</p></section>`).join(""));
const nav4 = renderPage(secs(4)).html;
assert.match(nav4, /<nav class="ve-toc" aria-label="Sections"><div><a href="#s1">Step 1<\/a><a href="#keep">Step 2<\/a><a href="#s3">Step 3<\/a><a href="#s4">Step 4<\/a><\/div><span class="pos"><\/span><\/nav>\n<main>/);
assert.match(nav4, /<section id="s1">/);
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
// a section that already has an empty id="" has it filled, not a second id attribute appended (browsers keep the first)
const emptyId = renderPage(page(`<section id=""><h2>One</h2></section>` + Array.from({ length: 3 }, (_, i) => `<section><h2>S${i}</h2></section>`).join(""))).html;
assert.match(emptyId, /<section id="s1">/);
assert.doesNotMatch(emptyId, /id="" id=/);

console.log("Figure check passed");
