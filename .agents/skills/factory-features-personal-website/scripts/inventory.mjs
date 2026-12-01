// @ts-check
import { readdirSync } from 'node:fs';
import { posix } from 'node:path';

/** @typedef {import('../../factory-feature-map/scripts/inventory.js').InventoryItem<'route'>} Route */
/** @type {Route[]} */
const items = [];

/** @param {string} directory @param {string} prefix */
function visit(directory, prefix) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.includes('[')) continue;
    const source = posix.join(directory, entry.name);
    if (entry.isDirectory()) {
      visit(source, posix.join(prefix, entry.name));
      continue;
    }
    const page = /^(.+)\.(astro|md|mdx)$/.exec(entry.name);
    if (!page) continue;
    const route = page[1] === 'index' ? prefix : posix.join(prefix, page[1]);
    items.push({ id: 'route:' + route, kind: 'route', source });
  }
}

visit('src/pages', '/');
console.log(JSON.stringify({ items: items.sort((a, b) => a.id.localeCompare(b.id)) }));
