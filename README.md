# Pentimento PDF

**Česky:** [README.cs.md](README.cs.md)

_Pentimento_ is a painting term for a place where the artist painted over the picture — just as this program rewrites text in a PDF.

A free Windows program for the PDF edits that the free Adobe Reader can't do: hide personal data before you share a document or give it to an AI, rewrite and add text, make PDFs from images, work with pages, merge and split files, lock a file with a password. It works offline — **your files never leave your computer.**

**[Install from the Microsoft Store](https://apps.microsoft.com/detail/9NP5BND7MLFS)** — free, no ads.

| Mark what to hide                                                                                           | The copy has labels instead of the data                                                                                      |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| ![An agreement with marked data and the Hide personal data panel with a list](docs/images/en-hide-data.png) | ![A copy of the agreement with labels such as NAME 1 instead of names, numbers and contacts](docs/images/en-hidden-copy.png) |
| **Rewrite text right in the PDF**                                                                           | **Turn photos into a PDF**                                                                                                   |
| ![A quote with a whole paragraph being rewritten](docs/images/en-edit-text.png)                             | ![A PDF made from three photographed receipts](docs/images/en-images.png)                                                    |

The documents in the pictures are made up.

## What it can do

- **Hide personal data:** save a copy with labels (e.g. [NAME 1]) instead of names, account numbers, phone numbers and other data, or copy the text with the labels, for example for an AI model. The program suggests birth numbers, company IDs, accounts, phone numbers and emails; you mark names, companies and addresses and the program finds their other places. Black out a signature, a logo or part of a scan with a rectangle.
- **Rewrite existing text** in a PDF, by lines or whole paragraphs — the old text is really removed and the new one is written in the same font, size and colour. The text of a paragraph flows into rows by itself. It also works inside embedded objects (e.g. PDFs exported from PowerPoint).
- **Add new text**, for example your name and address in a form without fields — choose the font, size and colour, move it by dragging or delete it.
- **Fill in forms:** click a field and type, tick a box or choose from a list. The program does the usual calculations (sum, product, average) itself, and the saved form can still be changed in Adobe Reader. A finished form can also be saved as a locked copy, where the data are ordinary text.
- **Images to PDF:** turn photos and scans (JPG, PNG) into a new PDF, or insert them into an open document.
- **Pages:** rotate, delete, reorder by drag and drop, insert pages from another PDF, extract pages to a new file.
- **Merge and split** files (after every page, every N pages or by page ranges).
- **Password:** lock a document with a password (AES-256), change or remove it.
- **Tabs:** have up to 10 documents open in one window and switch between them; each remembers its place, zoom and Undo/Redo history.
- **Document properties:** change the title, author and keywords; remove descriptive data, attachments and scripts with one button.
- **Signature image:** turn a photo of your signature into a signature without the paper background and place it on a page.
- **Scanned documents:** recognise text (Czech and English, offline) so you can search and copy text in scans.
- Undo and redo show where the change happened; light and dark mode following Windows; Czech and English interface.

## What it can't do

- Text in a scan can't be rewritten (a scan is a picture; recognised text is only for searching and copying).
- Slanted text and text rotated differently from the page. When a paragraph grows, what is below it doesn't move; the program warns about the overlap.
- Writing comments and certificate-based digital signatures — use the free Adobe Reader for those. Comments that are already in the document are shown.
- Scripts in forms: the program deliberately never runs them, for your security. When a form needs one for a calculation or a check, the program tells you and you fill in or check the result yourself.
- Forms that only Adobe Reader can show (dynamic XFA, mostly large official forms) — the program tells you when you open one.

## Install

Install Pentimento PDF from the **Microsoft Store**: <https://apps.microsoft.com/detail/9NP5BND7MLFS> (or search for “Pentimento PDF” in the Microsoft Store app). It's free. The Store version is signed by Microsoft, installs without warnings and updates automatically.

After installing, you can open a PDF from File Explorer with **right-click → Open with → Pentimento PDF**. Your default PDF program doesn't change.

## Privacy and security

The program sends nothing anywhere and collects no data: no accounts, no telemetry, no network connections. Your documents, settings and saved signatures stay on your computer. Details: [PRIVACY.md](PRIVACY.md).

The program never runs scripts inside documents. This is deliberate: a script is a common way for a PDF to do something you don't know about. It doesn't replace an antivirus.

## Report a problem

Found a bug? Please report it in this repository's **Issues** — see [CONTRIBUTING.md](CONTRIBUTING.md). **Never attach confidential documents**; describe the problem or create a test PDF without personal data.

## License

Pentimento PDF is free software under the **GNU General Public License, version 3 or later** ([LICENSE](LICENSE)), © Hrabatko. It comes with absolutely no warranty. Anyone who distributes a modified version must publish its source code under the same license.

The program contains libraries, fonts and data under their own licenses (MIT, Apache-2.0, SIL Open Font License 1.1); their texts are in the program under **⋯ → About → Third-party licenses**.

## For developers

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (English). The project's working documentation — requirements, decisions and test checklists — is in Czech.

Changes: [CHANGELOG.en.md](CHANGELOG.en.md) · [CHANGELOG.md](CHANGELOG.md) (Czech)
