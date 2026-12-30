# Inline block editing for EmDash

Click a text inside a page block, type, and it is saved as a draft. No trip to the admin.

EmDash's visual editing covers titles, rich text and images. A click inside a `blocks` field (hero, features, pricing, FAQ...) opens the admin instead. This plugin lets you edit those texts on the page too.

Made by [Hyphio](https://hyphio.com), EmDash publishing on Cloudflare.

## Use

1. Sign in and turn on **Edit mode** in the EmDash toolbar.
2. Click a text in a block and type. Press Enter or click elsewhere to save, Escape to cancel.
3. Press **Publish** in the toolbar when you are happy with it.

Texts stored with line breaks keep Enter for a new line: click elsewhere to save those.

## Install

This is a native plugin: it adds a script to the page, which sandboxed registry plugins may not do. It is not on npm yet. Pack it in your site's folder and install the file (commit the `.tgz`, so your deploys find it):

```sh
git clone https://github.com/Hyphio/emdash-plugin-inline-blocks
npm pack ./emdash-plugin-inline-blocks
npm install ./emdash-plugin-inline-blocks-0.1.0.tgz
```

```js
// astro.config.mjs
import inlineBlocks from "emdash-plugin-inline-blocks";

emdash({ plugins: [inlineBlocks()] });
```

Your theme needs two things, which EmDash themes usually have:

- `{...page.edit.<field>}` on the element around the blocks.
- `<EmDashBodyEnd>` in the layout.

Blocks need no change. The plugin matches the texts on the page to the stored ones.

## Limits

- Text only. Images, links, icons, and adding, removing or moving blocks stay in the admin.
- An empty text is not on the page, so fill it in from the admin.
- A text opens the admin, as before, when the match is not certain: the theme changes the words, or the same text appears twice in one block.
- Rich text inside a block stays in the admin.

## Safety

- Visitors get nothing: the script is added only for a signed-in editor in edit mode.
- Saving uses EmDash's own content API and permissions.
- If somebody changed the same text since you opened the page, yours is not saved over it, and you are told.

## Develop

```sh
npm test
npm run build
```

Tested with EmDash 1.8.0.
