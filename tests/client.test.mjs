// Run: node --test tests/*.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
await import("../src/client.js");
const { textsOf, pair, textAt, putText } = globalThis.inlineBlocks;

const blocks = [
	{ _type: "hero", _key: "a", headline: "Hello  there", url: "/contact", cta: "Learn more", body: [{ _type: "block", children: [{ text: "rich" }] }] },
	{ _type: "faq", _key: "b", cta: "Learn more", items: [{ q: "Why?", a: "One.\n\nTwo." }, { q: "Same", a: "Same" }] },
];
const places = (...texts) => texts.map((text) => ({ text }));

test("lists texts, not links, types or rich text", () => {
	assert.deepEqual(textsOf(blocks).map((t) => t.text), ["Hello  there", "Learn more", "Learn more", "Why?", "One.\n\nTwo.", "Same", "Same"]);
});
test("pairs a text shown once, whatever the spacing", () => {
	const pairs = pair(textsOf(blocks), places("Hello there", "One.Two."));
	assert.deepEqual(pairs.map((p) => p.ref.path), [["headline"], ["items", 0, "a"]]);
});
test("a repeated text pairs in block order only when every copy shows", () => {
	assert.deepEqual(pair(textsOf(blocks), places("Learn more", "Learn more")).map((p) => p.ref.key), ["a", "b"]);
	assert.equal(pair(textsOf(blocks), places("Learn more")).length, 0);
	assert.equal(pair(textsOf(blocks), places("Learn more", "Learn more", "Learn more")).length, 0);
});
test("a text repeated inside one block is left to the admin", () => {
	assert.equal(pair(textsOf(blocks), places("Same", "Same")).length, 0);
});
test("replaces one text and nothing else", () => {
	const ref = { key: "b", path: ["items", 0, "a"] };
	const next = putText(blocks, ref, "New");
	assert.equal(textAt(next, ref), "New");
	assert.equal(textAt(blocks, ref), "One.\n\nTwo.");
	assert.deepEqual(putText(next, ref, "One.\n\nTwo."), blocks);
	assert.equal(textAt(blocks, { key: "gone", path: ["x", "y"] }), undefined);
});
