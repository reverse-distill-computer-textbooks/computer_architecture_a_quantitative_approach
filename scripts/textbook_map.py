"""Shared helpers for a companion's scripts/build_textbook_map.py (copy kept beside it).

Source: reverse-distill-computer-textbooks/tools/book-viewer/textbook_map.py.
Returns locations only (PDF or DjVu page, EPUB file#id, HTML heading id), never book text.
The readers assume the outline shapes noted on each one; check verify() output for a new book.
"""
import html
import json
import re
import sys
import unicodedata
import zipfile
from pathlib import Path

from pypdf import PdfReader

def plain(markup):
    return html.unescape(re.sub(r"<[^>]+>", "", markup)).strip()


def slug(text):
    """Same as slug() in index.html."""
    text = unicodedata.normalize("NFKD", text).lower()
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", text))


def read_pdf(path, skip=()):
    """{chapter number or appendix letter: [start page, section pages...]}

    skip: outline titles below a chapter that are not numbered sections.
    """
    reader = PdfReader(path)
    chapters, current = {}, None
    for item in reader.outline:
        if isinstance(item, list):
            if current:
                chapters[current] += [
                    reader.get_destination_page_number(s) + 1
                    for s in item
                    if not isinstance(s, list) and s.title not in ("Summary", *skip)
                ]
            continue
        match = re.match(r"(?:Chapter (\d+)|Appendix ([A-G])):", item.title)
        current = match and (match[1] or match[2])
        if current:
            chapters[current] = [reader.get_destination_page_number(item) + 1]
    return chapters


def read_epub(path):
    """Same shape as read_pdf, with "file#id" targets."""
    chapters = {}
    with zipfile.ZipFile(path) as book:
        toc = book.read("OPS/toc.xhtml").decode()
    for href, label in re.findall(r'href="([^"]+)"[^>]*>(.*?)</a>', toc, re.S):
        match = re.match(r"(c|b)(\d\d)\.xhtml(#h1-.*)?$", href)
        if not match:
            continue
        kind, number, section = match.groups()
        key = str(int(number)) if kind == "c" else "ABCDE"[int(number) - 1] if int(number) <= 5 else None
        if key is None:
            continue
        if not section:
            chapters.setdefault(key, [href])  # the landmarks list repeats chapters
        elif plain(label) != "Summary" and href not in chapters[key]:
            chapters[key].append(href)
    return chapters


def read_html(path):
    """{"4" or "4.1": heading id}"""
    source = path.read_text(encoding="utf-8")
    return {
        number: ident
        for ident, number in re.findall(r'<h1 id="(\d+)">([\d.]+?)\.? ', source)
    }


UI = {
    "viewer": "Original textbook", "edition": "Edition", "previous": "Previous", "next": "Next",
    "show": "Show original", "hide": "Hide original",
    "showBrowse": "Show browse", "hideBrowse": "Hide browse",
    "loading": "Loading textbook…", "failed": "Could not display this textbook page.",
    "unmapped": "This edition has no matching section.",
}


def write(root, editions, sections):
    """Write data/textbooks.json, then print every mapping with the heading it lands on."""
    out = root / "data" / "textbooks.json"
    out.parent.mkdir(exist_ok=True)
    data = {"ui": UI, "editions": editions, "sections": sections}
    out.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    broken = verify(root / "textbooks", editions, sections)
    print(f"{out}: {len(sections)} documents, {sum(map(len, sections.values()))} entries, {broken} broken",
          file=sys.stderr)
    if broken:
        raise SystemExit(1)


def verify(books, editions, sections):
    """Print "note anchor | heading in each edition" and count targets that do not exist."""
    sys.stdout.reconfigure(encoding="utf-8")
    lookups = [_titles(books / e["file"], e["type"]) for e in editions]
    broken = 0
    for doc, entries in sections.items():
        for anchor, targets in entries.items():
            cells = []
            for lookup, target in zip(lookups, targets):
                title = "-" if target is None else lookup(target)
                broken += title is None
                cells.append(f"BROKEN {target}" if title is None else title[:40])
            print(doc, anchor[:30], *cells, sep=" | ")
    return broken


def djvu_pages(path):
    """Page count of a single-file DjVu: its FORM:DJVU chunks, which leave out shared dictionaries."""
    data = path.read_bytes()
    if data[:8] != b"AT&TFORM":
        raise ValueError(f"{path} is not a DjVu file")
    if data[12:16] == b"DJVU":
        return 1
    at, pages = 16, 0
    while at + 12 <= len(data):
        size = int.from_bytes(data[at + 4:at + 8], "big")
        pages += data[at:at + 4] == b"FORM" and data[at + 8:at + 12] == b"DJVU"
        at += 8 + size + size % 2
    return pages


def _titles(path, kind):
    """A function from a target to the text found there, or None if it is missing."""
    if kind == "pdf":
        reader = PdfReader(path)
        return lambda page: f"p. {page}" if 1 <= page <= len(reader.pages) else None
    if kind == "djvu":
        count = djvu_pages(path)
        return lambda page: f"p. {page}" if 1 <= page <= count else None
    heading = r'<h[1-6][^>]*\bid="%s"[^>]*>(.*?)</h[1-6]>'
    if kind == "html":
        source = path.read_text(encoding="utf-8")

        def lookup(ident):
            found = re.search(heading % re.escape(ident), source, re.S)
            return " ".join(plain(found[1]).split()) if found else None
        return lookup

    def lookup(ref):
        name, _, ident = ref.partition("#")
        with zipfile.ZipFile(path) as book:
            member = next((n for n in book.namelist() if n == name or n.endswith("/" + name)), None)
            if not member:
                return None
            source = book.read(member).decode("utf-8")
        found = re.search(heading % re.escape(ident) if ident else r"<title>(.*?)</title>", source, re.S)
        return " ".join(plain(found[1]).split()) if found else None
    return lookup
