"use strict";
// Shows the reader's own copy of the textbook (PDF, DjVu, EPUB or single-file HTML) beside the notes.
// Editions and the section mapping come from data/textbooks.json; files from the ignored textbooks/ folder.
window.textbook = (() => {
  const $ = id => document.getElementById(id);
  const layout = document.querySelector(".layout");
  const panel = $("textbook"), picker = $("edition"), previous = $("previous-page"), next = $("next-page");
  const counter = $("page-number"), status = $("textbook-status"), viewport = $("textbook-viewport");
  const sheet = $("textbook-sheet"), toggle = $("toggle-textbook"), browse = $("toggle-browse");
  const vendor = new URL("vendor/pdfjs/", document.currentScript.src);
  const decoder = new URL("vendor/djvu/djvu.js", document.currentScript.src);
  const books = new Map();
  let catalog, editions = [], doc = "", anchor = "", target, position, total = 0, revision = 0, renderTask, width;

  const bookURL = edition => new URL("textbooks/" + edition.file, location.href);
  async function download(edition) {
    const response = await fetch(bookURL(edition));
    if (!response.ok) throw new Error(response.status);
    return response;
  }

  // Each opener returns { count, locate(target) -> index, show(index, target) }.
  const openers = {
    async pdf(edition) {
      // A separate copy per book: PDF.js keeps the page count in a static shared by all its documents.
      const pdfjs = await import(new URL("build/pdf.min.mjs?" + encodeURIComponent(edition.file), vendor));
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("build/pdf.worker.min.mjs", vendor).href;
      const pdf = await pdfjs.getDocument({
        url: bookURL(edition).href,
        disableAutoFetch: true,
        disableStream: true,
        // Some books make PDF.js read most of the file; 64 KB pieces take thousands of requests.
        rangeChunkSize: 1 << 20,
        standardFontDataUrl: new URL("standard_fonts/", vendor).href,
        wasmUrl: new URL("wasm/", vendor).href
      }).promise;
      return {
        count: pdf.numPages,
        locate: page => page - 1,
        async show(index, _target, current) {
          const page = await pdf.getPage(index + 1);
          if (!current()) return;
          const canvas = document.createElement("canvas");
          const natural = page.getViewport({ scale: 1 });
          const scale = Math.min(viewport.clientWidth * Math.min(devicePixelRatio || 1, 2), 4096) / natural.width;
          const size = page.getViewport({ scale });
          canvas.width = Math.ceil(size.width);
          canvas.height = Math.ceil(size.height);
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `${edition.label} · ${index + 1}`);
          renderTask?.cancel();
          renderTask = page.render({ canvas, viewport: size });
          await renderTask.promise;
          if (!current()) return;
          sheet.replaceChildren(canvas);
          viewport.scrollTop = 0;
        }
      };
    },

    async djvu(edition) {
      await loadDjVu();
      const data = await (await download(edition)).arrayBuffer();
      const worker = new DjVu.Worker();
      await worker.createDocument(data);
      return {
        count: await worker.doc.getPagesQuantity().run(),
        locate: page => page - 1,
        async show(index, _target, current) {
          const image = await worker.doc.getPage(index + 1).getImageData().run();
          if (!current()) return;
          // Scans are far wider than the pane; shrink them smoothly so thin strokes survive.
          const wide = Math.min(Math.round(viewport.clientWidth * Math.min(devicePixelRatio || 1, 2)), image.width);
          const bitmap = await createImageBitmap(image, {
            resizeWidth: wide, resizeHeight: Math.round(image.height * wide / image.width), resizeQuality: "high"
          });
          if (!current()) return;
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `${edition.label} · ${index + 1}`);
          canvas.getContext("2d").drawImage(bitmap, 0, 0);
          bitmap.close();
          sheet.replaceChildren(canvas);
          viewport.scrollTop = 0;
        }
      };
    },

    async epub(edition) {
      const zip = readZip(await (await download(edition)).arrayBuffer());
      const container = parseXML(await zip.text("META-INF/container.xml"));
      const opfPath = container.querySelector("rootfile").getAttribute("full-path");
      const opf = parseXML(await zip.text(opfPath));
      const base = new URL(opfPath, "epub://book/");
      const items = new Map([...opf.querySelectorAll("manifest > item")].map(item =>
        [item.getAttribute("id"), new URL(item.getAttribute("href"), base)]));
      const spine = [...opf.querySelectorAll("spine > itemref")].map(ref => items.get(ref.getAttribute("idref")));
      const name = url => decodeURIComponent(url.pathname.slice(1));
      const blobs = new Map();
      async function imageURL(url) {
        const file = name(url);
        if (!blobs.has(file)) {
          const type = file.endsWith(".svg") ? "image/svg+xml" : file.endsWith(".jpg") ? "image/jpeg" : "image/png";
          blobs.set(file, URL.createObjectURL(new Blob([await zip.bytes(file)], { type })));
        }
        return blobs.get(file);
      }
      return {
        count: spine.length,
        locate: ref => spine.findIndex(url => url.pathname.endsWith("/" + ref.split("#")[0])),
        async show(index, ref, current) {
          const url = spine[index];
          const page = new DOMParser().parseFromString(await zip.text(name(url)), "text/html");
          let css = "";
          for (const sheetLink of page.querySelectorAll('link[rel="stylesheet"]')) {
            css += await zip.text(name(new URL(sheetLink.getAttribute("href"), url)));
          }
          for (const image of page.querySelectorAll("img[src]")) {
            image.src = await imageURL(new URL(image.getAttribute("src"), url));
          }
          if (!current()) return;
          frame(css, page.body.innerHTML, ref?.split("#")[1]);
        }
      };
    },

    async html(edition) {
      const page = new DOMParser().parseFromString(await (await download(edition)).text(), "text/html");
      const css = [...page.querySelectorAll("style")].map(style => style.textContent).join("\n") +
        "\nh1{page-break-before:auto;margin-top:.5em}";
      // The book is one long file; show one section at a time: each <h1>, or each <h1 id="14"> if numbered.
      const parts = [[]];
      const numbered = [...page.querySelectorAll("body > h1[id]")].some(h => /^\d+$/.test(h.id));
      for (const node of page.body.childNodes) {
        if (node.nodeName === "H1" && (!numbered || /^\d+$/.test(node.id))) parts.push([]);
        parts[parts.length - 1].push(node);
      }
      const holders = parts.map(nodes => {
        const holder = document.createElement("template").content.ownerDocument.createElement("div");
        holder.append(...nodes.map(node => node.cloneNode(true)));
        return holder;
      }).filter(holder => holder.textContent.trim());
      const find = id => holders.findIndex(holder => holder.querySelector(`[id="${CSS.escape(id)}"]`));
      return {
        count: holders.length,
        locate: find,
        async show(index, id) {
          frame(css, holders[index].innerHTML, id);
        }
      };
    }
  };

  // DjVu.js is a classic script that defines a global, fetched only when a DjVu edition is opened.
  let djvuScript;
  function loadDjVu() {
    return djvuScript ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = decoder.href;
      script.onload = resolve;
      script.onerror = () => {
        djvuScript = undefined;
        reject(new Error("could not load the DjVu decoder"));
      };
      document.head.append(script);
    });
  }

  // Book markup goes into a frame that cannot run scripts, under its own restrictive policy.
  function frame(css, body, id) {
    const view = document.createElement("iframe");
    view.title = catalog.ui.viewer;
    view.sandbox = "allow-same-origin allow-popups";
    const content = new DOMParser().parseFromString(body, "text/html");
    for (const a of content.querySelectorAll("a[href]")) {
      if (/^https?:/.test(a.getAttribute("href"))) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
      else a.removeAttribute("href");
    }
    view.addEventListener("load", () => {
      if (id) view.contentDocument.getElementById(id)?.scrollIntoView();
    });
    view.srcdoc = '<!doctype html><meta charset="utf-8">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob: https://doc.rust-lang.org; style-src \'unsafe-inline\'">' +
      `<style>${css}\nbody{background:#fff;color:#1a1a1a;margin:1rem}img{max-width:100%;height:auto}pre{white-space:pre-wrap}</style>` +
      content.body.innerHTML;
    sheet.replaceChildren(view);
    viewport.scrollTop = 0;
  }

  const parseXML = text => new DOMParser().parseFromString(text, "application/xml");

  // Minimal ZIP reader for EPUB: stored and deflated entries, no ZIP64.
  function readZip(buffer) {
    const view = new DataView(buffer), decoder = new TextDecoder(), entries = new Map();
    let end = buffer.byteLength - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error("not a zip file");
    let at = view.getUint32(end + 16, true);
    for (let i = view.getUint16(end + 10, true); i > 0; i--) {
      const nameLength = view.getUint16(at + 28, true);
      entries.set(decoder.decode(new Uint8Array(buffer, at + 46, nameLength)), {
        method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), header: view.getUint32(at + 42, true)
      });
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    async function bytes(file) {
      const entry = entries.get(file);
      if (!entry) throw new Error("missing " + file);
      const start = entry.header + 30 + view.getUint16(entry.header + 26, true) + view.getUint16(entry.header + 28, true);
      const data = new Uint8Array(buffer, start, entry.size);
      if (entry.method === 0) return data;
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    return { bytes, text: async file => decoder.decode(await bytes(file)) };
  }

  function open(edition) {
    if (!books.has(edition.file)) {
      books.set(edition.file, openers[edition.type](edition).catch(error => {
        books.delete(edition.file);
        throw error;
      }));
    }
    return books.get(edition.file);
  }

  const say = text => { status.textContent = text; status.hidden = !text; };
  function clear() {
    sheet.replaceChildren();
    counter.textContent = "";
    previous.disabled = next.disabled = true;
  }

  // Renders the mapped target, or the part at "index" after Previous or Next.
  async function render(index) {
    const request = ++revision, current = () => request === revision;
    renderTask?.cancel();
    if (panel.hidden) return;
    if (index === undefined && !target) {
      clear();
      say(catalog.ui.unmapped);
      return;
    }
    say(catalog.ui.loading);
    try {
      const book = await open(editions[picker.selectedIndex]);
      if (!current()) return;
      const at = index ?? book.locate(target);
      if (at < 0 || at >= book.count) throw new Error("no such place");
      await book.show(at, index === undefined ? target : undefined, current);
      if (!current()) return;
      position = at;
      total = book.count;
      width = viewport.clientWidth;
      counter.textContent = `${at + 1} / ${total}`;
      previous.disabled = at <= 0;
      next.disabled = at >= total - 1;
      say("");
    } catch (error) {
      if (!current()) return;
      console.warn(error);
      clear();
      say(catalog.ui.failed);
    }
  }

  function follow(nextDoc, nextAnchor, force = false) {
    const changed = nextDoc !== doc;
    doc = nextDoc;
    anchor = nextAnchor;
    if (!editions.length) return;
    const map = catalog.sections[doc] ?? {};
    const mapped = (map[anchor] ?? map[""])?.[editions[picker.selectedIndex].index] ?? null;
    if (!force && !changed && mapped === target) return;
    target = mapped;
    render();
  }

  function setOpen(open) {
    panel.hidden = !open;
    layout.classList.toggle("has-textbook", open);
    if (!open) layout.classList.remove("browse-hidden");
    browse.hidden = !open;
    browse.setAttribute("aria-expanded", String(!layout.classList.contains("browse-hidden")));
    toggle.setAttribute("aria-expanded", String(open));
    if (open) { clear(); follow(doc, anchor, true); }
  }

  async function init() {
    try {
      const response = await fetch("data/textbooks.json");
      if (!response.ok) return;
      catalog = await response.json();
    } catch {
      return;
    }
    // Offer only the editions present in the local textbooks/ folder.
    const present = await Promise.all(catalog.editions.map(async (edition, index) => {
      try {
        const response = await fetch(bookURL(edition), { method: "HEAD" });
        if (!response.ok) return null;
        const type = response.headers.get("content-type") ?? "";
        const right = edition.type === "pdf" ? type.startsWith("application/pdf")
          : edition.type === "html" ? true : !type.startsWith("text/html");
        return right ? { ...edition, index } : null;
      } catch {
        return null;
      }
    }));
    editions = present.filter(Boolean);
    if (!editions.length) return;
    panel.setAttribute("aria-label", catalog.ui.viewer);
    picker.setAttribute("aria-label", catalog.ui.edition);
    previous.textContent = catalog.ui.previous;
    next.textContent = catalog.ui.next;
    for (const [button, show, hide] of [[toggle, "show", "hide"], [browse, "showBrowse", "hideBrowse"]]) {
      button.querySelector(".show-label").textContent = catalog.ui[show];
      button.querySelector(".hide-label").textContent = catalog.ui[hide];
    }
    picker.replaceChildren(...editions.map(edition => new Option(edition.label)));
    picker.selectedIndex = editions.length - 1;
    toggle.hidden = false;
    follow(doc, anchor, true);
  }

  picker.addEventListener("change", () => { clear(); follow(doc, anchor, true); });
  previous.addEventListener("click", () => render(position - 1));
  next.addEventListener("click", () => render(position + 1));
  toggle.addEventListener("click", () => setOpen(panel.hidden));
  browse.addEventListener("click", () => {
    const hidden = layout.classList.toggle("browse-hidden");
    browse.setAttribute("aria-expanded", String(!hidden));
  });
  const header = document.querySelector("header");
  if (header) new ResizeObserver(() =>
    document.documentElement.style.setProperty("--header", header.offsetHeight + "px")).observe(header);
  // A PDF or DjVu page is a fixed-size canvas, so redraw it when the pane is resized.
  new ResizeObserver(() => {
    if (!panel.hidden && sheet.querySelector("canvas") && viewport.clientWidth !== width) render(position);
  }).observe(viewport);

  return { init, follow };
})();
