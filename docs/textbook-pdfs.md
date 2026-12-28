# Local textbook PDF mappings

The [PDF catalog](../data/textbooks.json) identifies the seven local PDF printings
used by the reader. Pages are counted from 1 in the file, including front matter.
The mappings use chapter and section headings in those files. Use the exact
filename from the catalog because another scan can have different page numbering.

| Edition | Location evidence |
| --- | --- |
| 1st (1990), English scan | Contents at PDF pages 7–9. Each PDF page is a two-page spread. Chapter 1 starts on PDF page 17 (printed pp. 2–3), and §8.1 starts on PDF page 217 (printed pp. 402–403). |
| 2nd (1996) | Chapter opening pages and chapter contents in the assembled PDF. Chapter 5 starts on PDF page 388 (printed p. 372), and Appendix A starts on PDF page 900. |
| 3rd (2002), v2 scan | Chapter and appendix bookmarks and the corresponding page headings. Chapter 3 starts on PDF page 168 (printed p. 166). The selected file goes from Chapter 8 directly to Appendix C. |
| 4th (2006) | Contents at PDF page 12 and corresponding chapter and appendix openings. Chapter 2 starts on PDF page 94 (printed p. 65), and Appendix A starts on PDF page 454. |
| 5th (2011) | Contents at PDF page 12 and headings in the PDF that includes the supplemental appendices. Chapter 2 starts on PDF page 100 (printed p. 71), and Appendix D starts on PDF page 737. |
| 6th (2017) | Contents at PDF page 13 and the chapter and appendix bookmarks and headings. Chapter 3 starts on PDF page 199 (printed p. 167), and Chapter 7 starts on PDF page 571. |
| 7th (2027 copyright), Elsevier | Section numbers in `scripts/build_textbook_map.py`, turned into pages through the PDF bookmarks. Appendices D-M are in the same file. |

Mapped examples open a relevant textbook topic, such as Amdahl's Law,
set-associative caches, or branch prediction. In editions 1–6 several examples share a
reading and others use their chapter's opening page; those page numbers are kept in
[`data/textbook-pages.json`](../data/textbook-pages.json). A `null` entry
indicates that the catalog has no corresponding reading in that PDF. After
changing either source, or adding an example, run
`uv run scripts/build_textbook_map.py`, which rewrites `data/textbooks.json`.
The viewer is shared with the other companions; fix it in
`reverse-distill-computer-textbooks/tools/book-viewer` and reinstall.
