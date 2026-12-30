// Browser side of EmDash Inline Blocks: click a text of a block, type, leave it to save a draft. Loaded only in EmDash's
// edit mode. Progress goes to EmDash's own toolbar through the events its rich-text editor uses, so its Saved badge and
// Publish button work. No theme change needed: texts on the page are matched to the stored blocks (see `pair`).
(() => {
	const MARK = "data-inline-block";
	const LINK = /^(https?:|mailto:|tel:|\/|#)\S*$/i;
	const squash = (text) => text.replace(/\s+/g, "");

	/** Every text of the blocks in stored order: [{ key, path, text }]. Rich text is left to the admin. */
	function textsOf(blocks) {
		const found = [];
		const walk = (key, node, path) => {
			if (typeof node === "string") {
				if (squash(node) && !LINK.test(node.trim())) found.push({ key, path, text: node });
			} else if (Array.isArray(node)) {
				if (!node.some((item) => item && item._type === "block")) node.forEach((item, index) => walk(key, item, [...path, index]));
			} else if (node && typeof node === "object") {
				for (const [name, value] of Object.entries(node)) if (!name.startsWith("_")) walk(key, value, [...path, name]);
			}
		};
		for (const block of blocks) if (block && block._key) walk(block._key, block, []);
		return found;
	}

	/**
	 * Pairs stored texts with the places on the page that show them. `places` is [{ text, ... }] in page order. A text is
	 * paired only when that is certain: it shows exactly as often as it is stored, and a repeated one sits in different
	 * blocks (blocks show in stored order). Anything else still opens the admin, as without this plugin.
	 */
	function pair(texts, places) {
		const group = (list) => {
			const groups = new Map();
			for (const item of list) {
				const id = squash(item.text);
				groups.set(id, [...(groups.get(id) || []), item]);
			}
			return groups;
		};
		const shown = group(places);
		const pairs = [];
		for (const [id, stored] of group(texts)) {
			const at = shown.get(id);
			if (!at || at.length !== stored.length || new Set(stored.map((item) => item.key)).size !== stored.length) continue;
			stored.forEach((ref, index) => pairs.push({ ref, place: at[index] }));
		}
		return pairs;
	}

	const textAt = (blocks, ref) =>
		ref.path.reduce((node, step) => (node === null || node === undefined ? undefined : node[step]), blocks.find((block) => block && block._key === ref.key));

	/** A copy of the blocks with that one text replaced; everything else as stored. */
	function putText(blocks, ref, text) {
		const copy = structuredClone(blocks);
		textAt(copy, { key: ref.key, path: ref.path.slice(0, -1) })[ref.path[ref.path.length - 1]] = text;
		return copy;
	}

	if (typeof document === "undefined") {
		globalThis.inlineBlocks = { textsOf, pair, textAt, putText };
		return;
	}
	if (window.__inlineBlocks) return;
	window.__inlineBlocks = true;

	const CHANGED = document.documentElement.lang.startsWith("vi")
		? "Phần này vừa được sửa ở nơi khác nên chưa lưu. Hãy chép lại chữ bạn vừa gõ rồi tải lại trang."
		: "This text was just changed elsewhere, so it was not saved. Copy what you typed, then reload the page.";
	const HEADERS = { "Content-Type": "application/json", "X-EmDash-Request": "1" };
	const tell = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
	const urlOf = (entry) => `/_emdash/api/content/${encodeURIComponent(entry.collection)}/${encodeURIComponent(entry.id)}`;
	const read = async (url) => {
		const response = await fetch(url, { credentials: "same-origin", headers: HEADERS, cache: "no-store" });
		if (!response.ok) throw new Error(`${url}: ${response.status}`);
		const body = await response.json();
		return body.data || body;
	};

	const marks = new Map(); // element -> { entry, ref, failed }
	let editing = null;
	let queue = Promise.resolve(); // one save at a time: each writes the whole blocks field

	/** The places of a container that show text: single text nodes, and elements made only of paragraphs, line breaks or
	 *  plain spans (themes that wrap each line of a text in one; `split`). */
	function placesIn(container) {
		const places = [];
		const mine = (element) => element.closest("[data-emdash-ref]") === container && !element.closest("script,style,noscript,svg,select,textarea,astro-island");
		const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			if (node.nodeType === Node.TEXT_NODE) {
				if (node.data.trim() && mine(node.parentElement)) places.push({ text: node.data, node });
			} else if (node.children.length && mine(node) && [...node.children].every((child) => child.tagName === "BR" || (!child.children.length && (child.tagName === "P" || child.tagName === "SPAN")))) {
				const parts = [...node.childNodes].filter((child) => child.textContent.trim());
				if (parts.length > 1) places.push({ text: node.textContent, node, split: [...node.children].some((child) => child.tagName === "SPAN") });
			}
		}
		return places;
	}

	async function markField(container, entry) {
		const blocks = (await read(urlOf(entry))).item?.data?.[entry.field];
		if (!Array.isArray(blocks)) return;
		for (const { ref, place } of pair(textsOf(blocks), placesIn(container))) {
			// Spans that are not the lines of one text are styling: joining them would lose it.
			if (place.split && !ref.text.includes("\n")) continue;
			let element = place.node;
			if (element.nodeType === Node.TEXT_NODE) {
				element = place.node.parentElement;
				// A text beside an icon gets its own element, so the icon stays out of the edit.
				if (element === container || [...element.childNodes].some((child) => child !== place.node && (child.nodeType === Node.ELEMENT_NODE || child.textContent.trim()))) {
					element = document.createElement("span");
					place.node.replaceWith(element);
					element.append(place.node);
				}
			}
			element.setAttribute(MARK, "");
			marks.set(element, { entry, ref, shape: shapeOf(element) });
		}
	}

	async function markPage() {
		const containers = [...document.querySelectorAll("[data-emdash-ref]")]
			.map((container) => ({ container, entry: JSON.parse(container.getAttribute("data-emdash-ref")) }))
			.filter(({ entry }) => entry.field);
		if (!containers.length) return;
		const { collections = {} } = await read("/_emdash/api/manifest");
		await Promise.all(
			containers
				.filter(({ entry }) => collections[entry.collection]?.fields?.[entry.field]?.kind === "blocks")
				.map(({ container, entry }) => markField(container, entry).catch((error) => console.error("inline blocks:", error))),
		);
	}

	/** Reads the newest draft, changes that text only, and writes on the condition that nobody wrote since. */
	async function save({ entry, ref }, next) {
		for (let attempt = 0; attempt < 3; attempt++) {
			const { item, _rev } = await read(urlOf(entry));
			const blocks = item?.data?.[entry.field];
			if (!Array.isArray(blocks) || !_rev) return "error";
			// Moved, removed or edited since this page was drawn: never write over it.
			if (textAt(blocks, ref) !== ref.text) return "changed";
			const response = await fetch(urlOf(entry), {
				method: "PUT",
				credentials: "same-origin",
				headers: HEADERS,
				body: JSON.stringify({ data: { [entry.field]: putText(blocks, ref, next) }, _rev }),
			});
			if (response.ok) return "saved";
			if (response.status !== 409) return "error";
		}
		return "error";
	}

	/** Several lines only where the stored text has them. */
	const isLong = (ref) => ref.text.includes("\n");

	/** How the theme draws the lines of a text, so a saved one looks the same before the next reload. */
	function shapeOf(element) {
		const child = (name) => element.querySelector(`:scope > ${name}`);
		if (element.querySelector("p")) return { tag: "p" };
		if (child("span")) return { tag: "span", className: child("span").className };
		return child("br") ? { tag: "br" } : null;
	}

	function show(element, text, shape) {
		const lines = text.split(shape?.tag === "p" ? /\n\s*\n/ : "\n").map((part) => part.trim()).filter(Boolean);
		if (!shape || (shape.tag !== "p" && lines.length < 2 && shape.tag !== "span")) {
			element.textContent = text;
			return;
		}
		element.replaceChildren(
			...lines.flatMap((line, index) => {
				if (shape.tag === "br") return index ? [document.createElement("br"), line] : [line];
				const node = document.createElement(shape.tag);
				if (shape.className) node.className = shape.className;
				node.textContent = line;
				return index && shape.tag === "span" ? [" ", node] : [node];
			}),
		);
	}

	function start(element, x, y) {
		if (editing === element) return;
		if (editing) editing.blur();
		const mark = marks.get(element);
		const { ref } = mark;
		const long = isLong(ref);
		// The page's own elements for the stored text, put back as they were when nothing changes.
		if (mark.failed === undefined) mark.nodes = [...element.childNodes];
		const restore = () => element.replaceChildren(...mark.nodes);
		editing = element;
		// Words of a save that failed are kept, so leaving the text tries again.
		element.textContent = mark.failed ?? ref.text;
		delete mark.failed;
		element.removeAttribute("data-inline-failed");
		if (long) element.style.whiteSpace = "pre-wrap";
		element.contentEditable = "plaintext-only";
		element.focus();
		const at = document.caretPositionFromPoint?.(x, y);
		if (at && element.contains(at.offsetNode)) getSelection().collapse(at.offsetNode, at.offset);

		let cancelled = false;
		const typed = () => (long ? element.innerText : element.textContent.replace(/\s*\n\s*/g, " ")).trim();
		const onInput = () => tell("emdash:save", { state: typed() === ref.text.trim() ? "idle" : "unsaved" });
		const onKeyDown = (event) => {
			event.stopPropagation(); // not to the page's own shortcuts
			if (event.isComposing) return; // Vietnamese, Chinese... input methods use Enter and Escape themselves
			if (event.key === "Escape") cancelled = true;
			if (event.key === "Escape" || (event.key === "Enter" && !long)) {
				event.preventDefault();
				element.blur();
			}
		};
		const onKeyUp = (event) => {
			event.stopPropagation();
			if (event.key === " ") event.preventDefault(); // a space in a <summary> or button would press it
		};
		const onBlur = () => {
			element.removeEventListener("input", onInput);
			element.removeEventListener("keydown", onKeyDown);
			element.removeEventListener("keyup", onKeyUp);
			const next = typed();
			element.removeAttribute("contenteditable");
			element.style.whiteSpace = "";
			editing = null;
			if (cancelled || next === ref.text.trim()) {
				restore();
				tell("emdash:save", { state: "idle" });
				return;
			}
			show(element, next, mark.shape);
			tell("emdash:save", { state: "saving" });
			const done = queue.then(async () => {
				const result = await save(mark, next).catch(() => "error");
				if (result === "saved") {
					mark.ref = { ...ref, text: next };
					tell("emdash:save", { state: "saved" });
					tell("emdash:content-changed", { collection: mark.entry.collection, id: mark.entry.id });
					return;
				}
				tell("emdash:save", { state: "error" });
				if (!next) return restore(); // most likely a required text: put it back
				mark.failed = next;
				element.setAttribute("data-inline-failed", "");
				if (result === "changed") alert(CHANGED);
			});
			queue = done;
			tell("emdash:save-pending", { done }); // the toolbar holds Publish until this settles
		};
		element.addEventListener("input", onInput);
		element.addEventListener("keydown", onKeyDown);
		element.addEventListener("keyup", onKeyUp);
		element.addEventListener("blur", onBlur, { once: true });
	}

	// Clicking beside a text being edited only ends the edit: that click must not open the admin or follow a link.
	let ending = false;
	window.addEventListener("pointerdown", (event) => (ending = Boolean(editing && event.target instanceof Node && !editing.contains(event.target))), true);

	// On window, before EmDash's own listener on document: that one opens the admin for any click in a blocks field.
	window.addEventListener(
		"click",
		(event) => {
			const target = event.target instanceof Element ? event.target : null;
			const element = target?.closest(`[${MARK}]`);
			if (element) {
				event.preventDefault();
				event.stopPropagation();
				start(element, event.clientX, event.clientY);
			} else if (ending && target?.closest("[data-emdash-ref]")) {
				event.preventDefault();
				event.stopPropagation();
			} else if (target?.closest("summary")?.querySelector(`[${MARK}]`)) {
				event.stopPropagation(); // the rest of a question still opens it, to reach the answer
			}
		},
		true,
	);
	window.addEventListener("beforeunload", (event) => {
		if (editing || [...marks.values()].some((mark) => mark.failed)) event.preventDefault();
	});

	const style = document.createElement("style");
	style.textContent = `[${MARK}]{cursor:text;border-radius:4px;outline-offset:4px}[${MARK}]:hover{outline:2px dashed #4f46e5}[${MARK}][contenteditable]{outline:2px solid #4f46e5}[data-inline-failed]{outline:2px solid #dc2626}`;
	document.head.append(style);
	markPage().catch((error) => console.error("inline blocks:", error));
})();
