// Writes dist/: the plugin with the browser script inside it, so a site needs no bundler setting to load it.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const write = (path, text) => writeFileSync(new URL(`../dist/${path}`, import.meta.url), text);
const { version } = JSON.parse(read("package.json"));
const source = read("src/plugin.ts");
const line = 'import client from "./client.js?raw";';
if (!source.includes(line) || !source.includes(`version: "${version}"`)) throw new Error("src/plugin.ts: the client import or the version does not match package.json");

mkdirSync(new URL("../dist/", import.meta.url), { recursive: true });
write("plugin.mjs", stripTypeScriptTypes(source.replace(line, () => `const client = ${JSON.stringify(read("src/client.js"))};`)));
write(
	"index.mjs",
	`export default function inlineBlocks() {
	return {
		id: "inline-blocks",
		displayName: "Inline block editing",
		description: "Edit the text of blocks right on the page.",
		version: "${version}",
		format: "native",
		entrypoint: "emdash-plugin-inline-blocks/plugin",
		capabilities: ["hooks.page-fragments:register"],
	};
}
`,
);
write("index.d.mts", 'import type { PluginDescriptor } from "emdash";\nexport default function inlineBlocks(): PluginDescriptor;\n');
