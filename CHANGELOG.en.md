# Changes

English translation of [CHANGELOG.md](CHANGELOG.md) (Czech, authoritative). Every completed change is described in one sentence from the user's point of view. Newest first.

## Unreleased

Nothing yet.

### 1.6.0 – More documents in tabs (M16)

- One window can have up to 10 documents open in tabs. The Open button, Ctrl+O and dragging add a document as a new tab; several files dragged at once all open, each in its own.
- A click, Ctrl+Tab and Ctrl+Shift+Tab switch between tabs; the cross, Ctrl+W or the middle mouse button closes them. With unsaved changes the program asks first.
- When you come back to a document, its place, zoom, selected pages, Undo/Redo history, search and unfinished hiding of data are as you left them.
- A file that is already open isn't opened twice: the program shows its tab.
- A PDF or an image opened from File Explorer is added as a tab to the window of the running program and the window comes forward; before, another window opened. When the program is busy, for example recognising text, the file waits and opens afterwards.
- Closing a window with unsaved changes asks about one document after another (Save / Don't save / Cancel); before, the window could only be closed without saving. Cancel leaves everything open.
- When the document changes while searching (an edit of text, a turned page, Undo…), the found places stay highlighted, the count is corrected and the page doesn't move; before, the highlights disappeared. After a found word is corrected, Enter goes to the next one and skips none.
- While you type in a line, a paragraph or a new text, a double-click selects the whole word and a triple-click the whole line or paragraph; before, nothing was selected.
- A double-click anywhere in the program (on a page, in form fields and in search) selects just the word, without the space after it. It does so even when it hits the end of the last letter; before, only the space or the full stop after the word was selected.

### 1.5.0 – Editing a whole paragraph (M5)

- A double-click in the "Edit text" mode edits the whole paragraph, not just a line: the text wraps by itself while you type, and after confirming (Ctrl+Enter or a click elsewhere) it flows into rows with the same font, alignment and indent. Words the change doesn't concern keep their look, for example bold.
- Alt and a double-click edit just one line, as before. Headings, addresses and table cells are still edited line by line.
- When a paragraph grows over the text or picture below it or over the edge of the page, the program tells you; what is below doesn't move.
- When a single line is rewritten to text that doesn't fit on the page, the program tells you that its end can't be seen.
- An added text with more lines is edited whole by a double-click: lines can be rewritten, added and deleted, and the font, colour, underline and place stay. Alt and a double-click edit just one line of it.
- Text added on a turned page can be edited by a double-click too; before, it could only be moved or deleted.
- Fixed: a double-click on an added text lying over a text of the document opens the added text, not the original one.
- Fixed: characters that none of the program's fonts has (such as → or ✓) were written empty and without a word when text was edited or added. Now the program says which ones they are, doesn't change the document and leaves the typed text in the field to be corrected.
- Fixed: a character like ≤ or → could disappear from an edited line when another typed character needed a substitute font; now it stays in its original font.
- After a line is edited, the words the change doesn't concern keep exactly their look: small capitals, shapes of digits, distances of letters and the spaces of a justified line.
- Fixed: a line with a separate space of another size before it got larger or smaller after an edit.
- Fixed: a page with thousands of pieces of text of zero size delayed text editing by several seconds.
- The program runs on Electron 45.8.3 with more security fixes for the built-in browser.

### 1.4.0 – Filling in forms, a clearer way to hide data and security fixes (M22, M23)

- Forms with fillable fields can be filled in right in the program: just click a field and type, tick a box or choose from a list. After saving, the data are also seen in other programs.
- Fields to fill in have a light colour on the screen and the required ones a red border; the colour can be turned off in "⋯ → Highlight form fields".
- Undo and Redo go through the filled-in fields one by one and show where it happened.
- The Tab key goes to the next field of the form and Shift+Tab to the previous one, also on another page; the space bar ticks a box.
- Totals and other usual calculations in a form (product, average, lowest and highest value) are done by the program itself, and numbers are shown with the currency and decimals the form asks for.
- For your security the program deliberately never runs scripts inside documents. When a form needs them for a calculation or a check, the program tells you and the result can be filled in by hand.
- After a click on a button in a form or on a place for a digital signature, the program says what to do with it.
- When only Adobe Reader can show a form, the program says so right after opening it.
- A filled-in form can be saved as a locked copy ("⋯ → Save locked copy…"): the data in it are ordinary text of the page and it has no fields or scripts. The open form stays as it was and can still be filled in.
- The welcome screen also mentions filling in forms.
- The "Hide personal data" panel is simpler and clearer: every item has one row with an icon, its label and the number of places, and the top of the panel says how much will be hidden. Similar forms, renaming the label and the individual places appear after a click on the row.
- Hidden data have a colour by what they are, in the panel and on the page: names purple, companies green, other data blue and similar forms to check orange.
- Data divided into two lines have just one black box with the label in the saved copy; no empty black box is left in the other line.
- A click on a marked place on the page shows its item in the panel, and a click on an eye in the panel shows the place in the document.
- The program runs on the updated Electron 45.8.2 with security fixes for the built-in browser; the build and test tools are updated too.
- Fixed: "Hide personal data" didn't see filled-in values in forms that leave drawing them to the reader; they couldn't be hidden and were missing in the copy.
- Fixed: when an added text lay over a placed signature, the Delete key deleted the signature instead of the selected text.
- Fixed: after changing the language, the labels of data already in the list stayed in the previous one (e.g. [JMÉNO 1] instead of [NAME 1]).

### 1.3.0 – Hiding personal data, document properties, filled-in fields and comments (M19–M21)

- New "⋯ → Hide personal data…": mark a name, company, address or other data and the program finds all its places in the document, also a Czech name in another grammatical case or the surname alone. It saves a copy with labels (e.g. [NAME 1]) instead of the data, for example to give it to an AI model. The open document doesn't change.
- The program itself suggests birth numbers, company and tax IDs, account numbers (also IBAN), phone numbers and emails to hide, even when written in different ways or divided into two lines; just untick what should stay visible.
- Mark a signature, stamp, logo or part of a scan with a rectangle (by mouse or keyboard). In the copy the place is black in the picture itself, and what was under it isn't in the file.
- For a scan the program first offers to recognize the text; then it finds the data in it and blacks them out in the picture too.
- A page from which the data can't be cut out reliably is turned into a picture in the copy, with text that can still be searched and copied, and the program says which page it is.
- The text of the document with labels instead of the data can also be copied to the clipboard.
- The copy without the data is read again before saving; if any of the data were still in it, the program doesn't save it and says why.
- New "⋯ → Document properties…" (Ctrl+D): the title, author, subject and keywords can be changed; it also shows the program the document was made in, dates, the number of pages, the size and the PDF version.
- New "Remove hidden data…" in the document properties: shows what descriptive data, attachments and scripts the PDF contains and removes them all at once, for example before sending it to a stranger. Undo brings them back.
- "Remove hidden data" also deletes the data inside JPG photos, such as when and where they were taken and the type of camera. The photo itself doesn't change.
- Extracted and split files keep the title, author and other descriptive data of the original document.
- Filled-in form fields, ticked boxes and comments (highlights, text on the page, drawings, stamps, notes) are now shown on the page just like in Adobe Reader; before, only the page thumbnail showed them. They are read-only.
- Moving the mouse over a note icon or commented text shows the author and the text of the comment.
- Double-clicking a form field or the text of a comment in the Edit text mode says that it can be changed in Adobe Reader.
- When you add text or a signature where a form field is, the program warns that the field may cover it.
- The start screen also mentions hiding personal data.
- Fixed: in a scan with recognized text some words lay over each other, so they couldn't be selected precisely.
- Fixed: a click to add text or a signature right after Undo or another edit was sometimes lost.
- Fixed: after deleting a page, the name of a layer used only by that page stayed hidden in the file.
- Fixed: in PDFs from some programs (e.g. some invoices) a rewritten line ended up in the wrong place, covered other text, or Adobe Reader said "An error exists on this page" when opening the file.

### 1.2.5 – Privacy, more precise text editing and protection of unfinished work

- Fixed: text still being typed into a field was not saved, and closing the program didn't ask about it. Save, Save as and Ctrl+S now confirm the typed text first and then save; when closing or opening another file, the program asks.
- Fixed: extracted and split PDFs could contain hidden copies of pages you didn't choose (when a link led to them) and the data from their forms. Files created in an older version are fixed only by extracting or splitting the original document again.
- Fixed: after deleting a page, the data filled in its form fields stayed in the saved file.
- Fixed: links between pages (e.g. in a table of contents) led to the wrong page after extracting, splitting or inserting a PDF.
- Fixed: in some documents a moved or inserted page could change its size, rotation and font.
- Fixed: after rewriting a line, the old text could stay in the file in a hidden description used for copying and reading aloud.
- Fixed: when saving or another action failed unexpectedly, the program said nothing; now it shows the error.
- Fixed: opening another file during a long edit skipped the question about unsaved changes, and the old document could be shown over the new one.
- Fixed: a document with an extremely long list of data could not be saved.
- Fixed: after rewriting a bold or regular part of a line, the rest of the line moved and texts could overlap; the text around now stays in place.
- Fixed: in PDFs from some programs (e.g. LaTeX) the words in the field were joined without spaces and were written that way.
- Fixed: neighbouring cells of a table with lines were edited as one line and part of the text could disappear; now every cell is edited separately.
- Fixed: a coloured part of a line changed its colour after rewriting; parts of different colours are now edited separately, like bold ones.
- Fixed: in some documents the rewritten line moved a little.
- Fixed: text drawn twice (an imitation of a bold font) was rewritten only once and the old text stayed visible under the new one.
- Fixed: small capitals and titles with spaces between letters keep their look after rewriting, and Greek letters in the Symbol font no longer appear as Latin ones in the field.
- Fixed: in some fonts a different character could be drawn instead of one the font lacks; now the substitute font is used.
- Fixed: after deleting a page, and in extracted or split PDFs, images, fonts and descriptions of other pages could stay hidden in some documents. Files created in an older version are fixed only by editing the original document again.
- Fixed: pressing Delete twice quickly deleted other pages besides the selected ones.
- Fixed: a file that can't be read (e.g. held by another program) was skipped silently when opening or inserting; now the program says which one it is and processes the others.
- Fixed: a deleted page takes its bookmark with it; before, the bookmark's name stayed in the file. A bookmark that has other pages under it stays.
- Fixed: in a PDF that lists the same page twice, deleting or moving one of them made the other unreadable.
- Fixed: a PDF/A document (the format for archiving) could not be saved with a password. The program now warns first that with a password it stops being PDF/A, and saves it after you agree.
- Fixed: after rewriting a line, the old text could stay in a hidden description around an inserted part of the page (e.g. in PDFs from PowerPoint).
- Fixed: a small PDF made on purpose to draw its content over and over froze the program window.
- Fixed: a signature placed on a page just being deleted ended up on the next one; now it stays at the cursor and another click places it.
- Fixed: after Undo, the frame of the selected signature stayed where the signature no longer was.
- Fixed: Ctrl+Z and other shortcuts also worked under an open dialog (e.g. Split) and took effect after it closed.
- Fixed: after an unexpected error while adding text, another click no longer opened a field.
- Fixed: a file with a very long name (from about 214 characters) could not be saved.
- Fixed: a layer switched off in a PDF (e.g. an internal note or another language version) became visible after extracting, splitting or inserting a page. Now it stays switched off and its text isn't offered for editing. Files created in an older version are fixed only by extracting, splitting or inserting from the original document again.
- Fixed: rewriting a line changed the look of its lighter (transparent), narrowed or raised parts; they are now edited separately.
- Fixed: closing the window during text recognition, splitting or other work didn't ask and the result was lost; now the program asks.
- Fixed: after deleting, moving or inserting pages, the document's own page numbers (e.g. i, ii, A-1, shown by Adobe Reader and others) belonged to different pages.
- Fixed: in long documents full of text, the window froze for a moment after opening and after every edit.
- Fixed: an inserted link or comment could be read aloud with a description from another place in the document.
- When a part of an added text ends up outside the page, the program says so.
- Undo takes less memory with large files: up to 20 MB it still remembers at least 50 steps, with larger ones fewer (about 10 with 100 MB).
- When the program window crashes, the program says so and offers to reload it; before, it stayed empty. A saved file is better protected against a power failure.
- The message about scanned text points to “Recognize text” instead of claiming the program can't do it.
- Added text takes its size and colour from the text next to it rather than from a heading above.
- Extracted and split files no longer contain the name of the library used or the creation date, and the password entered when opening a file doesn't stay in the closed dialog.

### 1.2.4 – Safer saving with a password and other fixes

- Fixed: when saving with a password, links and notes stopped working in some documents and their text could be read from the file even without the password. Text and images on pages were always protected. Files saved with a password in an older version are fixed only by saving again from the original document.
- Fixed: a password-protected file lost its title, author and other document details after opening and saving.
- Fixed: text can also be rewritten in fonts with another unusual form of the character table and on pages with an unusually written small image.
- Fixed: going to another page right after an edit could jump back to the original place in long documents.
- Fixed: in some documents added text, a signature and recognised text were placed elsewhere and in a different size (the page left its zoom or shift “switched on”).
- Fixed: rewriting text refused pages with certain small images written directly in the page content, and lines in fonts with an unusually written character table.
- Fixed: with damaged documents, editing text could end with an unexpected error; now the program says that the page can't be read.

### 1.2.3 – Saved files without hidden content and other fixes

- Fixed: after rewriting a line the original text stayed hidden in the saved file, and after deleting a page its content did too; PDF tools could extract them. The saved file now contains only what the document really uses.
- Fixed: after rewriting a line on a page with a placed signature the signature could no longer be moved or deleted.
- Fixed: Home, End and Ctrl+Z while typing added text jumped to the first or last page, or undid the previous change of the document; now they work in the field.
- Fixed: recognised text on a rotated page lay across the words, so search showed the wrong place.
- Fixed: the question when closing with unsaved changes and the title of the Open dialog were in the language of Windows, not the language chosen in the program.

### 1.2.2 – Fixes of the view

- Fixed: with narrow and wide pages the view moved back by itself after scrolling sideways, so the right part of a wide page couldn't be viewed (a bug of version 1.2.1).
- Fixed: “Page fit” (Ctrl+0) sometimes fitted a neighbouring page instead of the one whose number is at the top.
- Fixed: after making the window smaller the page number at the top could show a page that was no longer visible.

### 1.2.1 – Fixes of the view and of typing into a line

- Fixed: with pages of different widths (e.g. photos of various sizes) “Page width” sometimes enlarged the view several times – after choosing it, after resizing the window and after page edits.
- Fixed: in the “Edit text” mode the “⋯” menu didn't fit into a window narrower than about 1240 points. In a narrower window the version number is hidden (it is in “⋯ → About”) and the button labels disappear a little sooner.
- Fixed: resizing the window or zooming while typing into a line reported “The action failed”; now the typed text is saved.
- Fixed: double-clicking another line right after editing the previous one opened a field that disappeared at once.
- Fixed: after Undo or a zoom change the page number at the top sometimes didn't match the page in the window.
- Fixed: End or a click on a thumbnail right after a page edit could cause an error message.
- Fixed: after rotating a page or Undo in a document with pages of different sizes the view sometimes jumped to another page or showed an empty grey window.

### 1.2.0 – Images to PDF (M17)

- JPG and PNG photos and scans can be inserted into a document as new pages (Insert → From image…, also by right-clicking a thumbnail) or turned into a new PDF (Open, Ctrl+O, dragging into the window, “Open with” in File Explorer); A4 pages or pages the size of the image, large photos are scaled down to print quality and phone photos are turned the right way up.
- With pages of different widths (e.g. photos in portrait and landscape) “Page width” fits the widest page: the zoom no longer jumps after rotating a page or resizing the window, nothing overflows the window and the view doesn’t flicker.
- Pages in the document have a visible edge and a wider gap, so photos without margins and white pages no longer blend into one.
- The start page lists the newer features too: adding text, PDFs from photos and images, and placing a signature.
- Fixed: when several pages are visible at once (e.g. photos of different sizes), the page number and the selected thumbnail follow the scrolling correctly, up to the last page.
- Fixed: the End key or a jump to a page right after opening a long document was sometimes lost and the document stayed on the first page.

### 1.1.1 – Library maintenance

- The program runs on the updated Electron 45.6.1 with security fixes for the built-in browser; the build and test tools are updated too (security fixes in the development server).

### 1.1.0 – Adding text (M18)

- New text can be added to a PDF, for example a name and address in a form: in “Edit text” mode press **Add text**, click a place on the page, type (Enter = new line) and press Ctrl+Enter or click outside the field; the text is written into the page as ordinary text.
- The field for new text has a format bar: font (sans serif, serif, or a document font that has all the typed characters), size, colour, bold (Ctrl+B), italic (Ctrl+I) and underline (Ctrl+U), which follows the new length of the text after it is corrected by double-clicking and disappears with deleted text; font and size are boxes with an arrow and the same-looking list; the default font, size and colour are taken from the nearest text on the page.
- Text the program can’t edit (a Type3 font, where every letter is a drawing — e.g. a PDF “printed” from a browser) is outlined in red with an explanation in “Edit text” mode, instead of nothing happening.
- In “Edit text” mode added text can be moved by dragging (Esc while dragging cancels the move) and, after clicking it, deleted with Delete — also after saving and reopening the document.

### 1.0.1 – Version label fix

- Fixed: the Microsoft Store version wrongly showed “(rozpracovaná)” (work in progress) next to the version number (in the toolbar and in “⋯ → About”).

### 1.0.0 – Public release (M15)

- First public release: source code on GitHub under GPL-3.0-or-later (publisher Hrabatko) and a Microsoft Store package with its own icon, tiles and “Open with” for PDFs.
- The internal names of the settings and signature storage changed (the Store version starts with clean data): a work-in-progress version starts with the default theme, language and no saved signatures after updating.
- New menu item “⋯ → About”: version, publisher, the program's license (GPL-3.0-or-later) and the licenses of the libraries, fonts and data it uses.
- Fixed: dragging a page thumbnail over the document shortly after opening it or after an edit no longer shows the message “The action failed”.

### 0.12.1 – Unsaved changes (M14)

- The Save button is grey while there is nothing to save and turns blue after a change; Ctrl+S without changes does nothing (Save as always works).

### 0.12.0 – Windows program (M13)

- The installer `Pentimento PDF X.Y.Z.msi` (built by `sestavit-instalator.cmd`) installs the program for the current user only, without administrator rights: shortcuts in the Start menu and on the desktop, “Open with” for PDFs in File Explorer (the default PDF program does not change) and uninstalling in Settings → Apps, which keeps signatures and settings. It also passes Windows Smart App Control.
- Installing from Chrome as an app has been removed (the “Install as app…” menu item is gone); the program installer replaces it.
- When a file action fails (e.g. a dialog does not open), the app reports it instead of silently doing nothing.
- In the program, files are opened and saved through Windows dialogs; Ctrl+S saves back without asking for permission, and drag and drop, Save as, Extract and Split into a folder work too. Starting the program again with a file opens it in a new window.
- `spustit.cmd` opens Pentimento PDF as a standalone program — without Chrome and without a server window (work-in-progress version).

### 0.11.0 – Installation (M12)

- The installed app appears in File Explorer under “Open with” for PDF files; each file opens in its own window and Ctrl+S saves it back.
- The installed app offers a new version with the notice “Version … is available – Load” (asking about unsaved changes first); a work-in-progress version has the mark “(in progress)” next to its number, also in the toolbar.
- New app icon and the option to install Pentimento PDF from Chrome as an app (menu “⋯ → Install as app…”): its own window, a Start menu icon, and running without `spustit.cmd` and without the internet.

### 0.10.1 – Pentimento PDF and small fixes

- Splitting and notifications use the correct plural forms (“1 soubor”, “3 soubory”, “5 souborů”, “Dokument má 3 stránky”), in English too (“1 file”).
- When dragging a signature, the signature image moves together with its frame.
- Editing text, placing signatures and recognising text are somewhat faster in large documents.
- The app is now called **Pentimento PDF** (window title, toolbar and README); saved signatures, theme and language are kept.

### 0.10.0 – Signature (M11)

- Preparing signatures: the Sign button turns a photo or scan of a signature into a signature without the paper background and lets you name it; the app remembers up to 10 signatures on this computer only, and they can be renamed and deleted. The chosen signature is placed by clicking on a page; until saving it can be moved, resized and deleted (also with Undo/Redo); on saving it becomes a fixed part of the page.

### 0.9.0 – English (M10)

- The app speaks English: the language follows Windows and can be switched in the “⋯” menu (Čeština / English / Follow system); the whole interface including dialogs and messages is translated, percentages are written without a space in English (“125%”) and extracted pages get the name `…_pages_2-4.pdf`.

### 0.8.0 – Appearance (M9)

- Fixed: when scrolling through the document, the selection in the thumbnail panel follows the current page (previously the first page stayed selected and page actions affected it); pages selected by hand stay selected.
- New Windows 11 look (colours, font, buttons, dialogs) and a dark mode that switches on automatically according to Windows settings.
- Messages appear as notifications at the bottom right (information disappears by itself, errors stay), and without an open document there is a start screen with an Open button and an overview of features.
- New toolbar with grouped icons; less frequent actions (Save as, Split, Password…, zoom options) and the theme choice Light / Dark / Follow system are in the “⋯” menu. The toolbar fits narrower windows; a protected document shows a lock icon in the toolbar.

### 0.7.0 – Searching scans (M8)

- Invisible text (typically recognised text of a scan) cannot be edited in “Edit text” mode, and the app explains why — the edit would change only the searchable text, not what is visible.
- Text recognition shows its progress and can be cancelled.
- The “Recognise text” button recognises text on scanned pages without text (Czech, English, without the internet) and adds an invisible text layer, so the scan can be searched (Ctrl+F) and other programs find the text too; for documents without scans the button is inactive and explains why.

### 0.6.0 – Undo/Redo shows the change (M7)

- Fixed: the “Page width” and “Whole page” zoom adapt immediately when the window is resized (like Adobe Reader), not only after editing text.
- Undo and Redo show what changed: the document scrolls to the affected line or page and briefly highlights it in yellow; for passwords the app announces what was undone.

### 0.5.0 – Text in embedded objects (M6)

- The app starts with a double click on `spustit.cmd`: it opens in Chrome in its own window, without a terminal and without typing an address.
- Project documentation tidied up: fixed formatting, ticked criteria of the finished specifications 003 and 004; quality checks pass again.
- The project has a local version history (git): every verified step is saved as a version and you can return to any of them; nothing is sent anywhere.
- Text inside embedded page objects (typically PowerPoint slides with diagrams) can be edited like other text; when the same object repeats (e.g. on several pages), only the place being edited changes.
- When the new text is longer than the space of the page object it lies in, the app warns that part of the text may not be visible.
- Fixed: after editing text and after Undo/Redo, the view jumped to the top of the page and the edited line could disappear from view; now it stays exactly in place.
- Fixed: in PDFs from PowerPoint, newly used letters (e.g. “Z”, “K”) could be drawn on top of each other after editing; the app now uses a fallback font in that case.

### 0.4.0 – Rewriting text, stage 1 (M4)

- “Edit text” mode: double-clicking a line turns it into a field right on the page; Enter or a click outside confirms, Esc cancels.
- The old text is really removed from the file and the new one is written in the same place with the same font, size and colour; search and copy find only the new text.
- When the document's font lacks a character, the line is written with a similar fallback font (Noto Sans / Noto Serif) and the app says so.
- The app recognises lines that cannot be edited and says why; text edits can be undone, and a password-protected document is saved with the same password.
- Fixed: in PDFs from the Windows print driver a letter could disappear after editing (the font didn't actually contain it); the app now checks the glyph in the font and otherwise uses a fallback font.
- In PDFs from PowerPoint a whole line is edited, not single words; text in an embedded page object (e.g. a diagram from a slide) is outlined in red and the app says it can't be edited yet.
- Double-clicking a scan or another image in “Edit text” mode explains that text in an image cannot be edited (that would need text recognition, which the app didn't do at that time).

### 0.3.0 – Password (M3)

- The Password… button locks a document with an opening password (AES-256, at least 6 characters), changes or removes it; the change is saved with Ctrl+S and can be undone.
- A password-protected document is saved with the same password after editing; files from Extract and Split get the same password.
- The “🔒 Password protected” button shows that the document will be saved with a password.

### 0.2.0 – Pages and files (M2)

- A panel with page thumbnails on the left; pages are selected with click, Ctrl+click, Shift+click and Ctrl+A.
- Pages can be rotated, deleted, reordered by dragging, inserted from another PDF and extracted to a new file — with buttons above the panel and with the right mouse button.
- Edits can be undone and redone (Ctrl+Z, Ctrl+Y), at least 50 steps.
- Ctrl+S saves to the original file, Ctrl+Shift+S under a new name; unsaved changes are marked with an asterisk in the title and the app asks about them before opening another file.
- A warning before saving a signed document (the signature will stop being valid) and a password-protected document (for now it is saved without the password).
- Merging files: insert another PDF into the open one and save it as a new file.
- Splitting a document after every page, every N pages or by ranges into a chosen folder.

### 0.1.0 – Viewing (M1)

- A PDF opens with the Open button (Ctrl+O) or by dragging it from File Explorer; there is always one document in the window and its name is in the tab title.
- Pages scroll smoothly with the wheel and keys; the “3 / 12” indicator can jump to a given page.
- Zoom with buttons, Ctrl+plus/minus, Ctrl+wheel (10–800 %) and the options Whole page, Page width, 100 %.
- Text can be selected and copied; Ctrl+F searches the document (case-insensitive, accent-sensitive).
- A password-protected PDF opens after entering the password; a damaged file or a file that isn't a PDF shows a clear error in Czech.
- Files never leave the computer (no network requests outside the app).

### 0.0.1 – Foundation (M0)

- An empty app starts in Chrome (`npm.cmd run dev`) and shows its name and version; quality checks and tests run with one command (`npm.cmd run verify`).
- Technologies chosen: an app in Chrome, TypeScript, pdf.js and @cantoo/pdf-lib.

- Project template created: rules for Claude Code, specifications and documentation.
