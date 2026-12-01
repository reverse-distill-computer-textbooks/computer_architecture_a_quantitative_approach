import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const [catalog, wording, template] = await Promise.all([
  read("data/index.json").then(JSON.parse),
  read("data/reader-ui.json").then(JSON.parse),
  read("templates/index.html")
]);
const escape = value => String(value).replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
const fallback = [...catalog.resources, ...catalog.groups.map(group => ({
  path: group.path + "/README.md",
  title: group.title
}))];
const links = fallback.map(({ path, title }) => `<li><a href="${escape(path)}">${escape(title)}</a></li>`);
const values = { ...wording, title: catalog.title, description: catalog.description };
const html = template.replace(/\r\n/g, "\n").replace(/\{\{(\w+)\}\}/g, (_, key) => {
  if (key === "fallbackLinks") return `<ul>${links.join("")}</ul>`;
  if (typeof values[key] !== "string") throw new Error(`Missing reader text: ${key}`);
  return escape(values[key]);
});

const output = new URL("index.html", root);
if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8")).replace(/\r\n/g, "\n") !== html) {
    throw new Error("index.html is stale; run node scripts/render-index.mjs");
  }
  console.log("index.html matches its template and JSON data");
} else {
  await writeFile(output, html);
  console.log("Generated index.html");
}
