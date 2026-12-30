// EmDash Inline Blocks: edit the text of a page's blocks on the page itself. EmDash's own visual editing covers titles,
// rich text and images; a click in a `blocks` field opens the admin. This native plugin adds one script in edit mode only.
import { definePlugin, getRequestContext } from "emdash";
import client from "./client.js?raw";

export function createPlugin() {
	return definePlugin({
		id: "inline-blocks",
		version: "0.1.0",
		capabilities: ["hooks.page-fragments:register"],
		hooks: {
			// editMode is true only for a signed-in editor who turned editing on: visitors get nothing.
			"page:fragments": async () =>
				getRequestContext()?.editMode ? [{ kind: "inline-script" as const, placement: "body:end" as const, code: client, key: "inline-blocks" }] : null,
		},
	});
}

export default createPlugin;
