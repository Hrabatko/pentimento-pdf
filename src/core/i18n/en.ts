// Anglické texty rozhraní (specifikace 011). Typ vynutí přesně stejné
// klíče jako cs.ts — chybějící i přebytečný překlad je chyba typové kontroly.
import type { MessageKey } from "./cs.ts";

export const EN: Readonly<Record<MessageKey, string>> = {
	// Toolbar
	"app.version": "version {version}",
	"app.versionDev": "{version} (in progress)",
	"program.closeUnsaved":
		"The window has unsaved changes or unfinished work. Close it without saving?",
	"program.closeWithoutSaving": "Close without saving",
	"program.crashed": "The program window stopped working.",
	"program.crashedDetail":
		"Changes since the last save are lost. The file on the disk stays as it was last saved.",
	"program.reload": "Reload",
	"program.closeWindow": "Close the window",
	"error.unexpected": "The action failed: {detail}",
	"toolbar.label": "Tools",
	"toolbar.open": "Open",
	"toolbar.open.title": "Open a PDF or images (Ctrl+O)",
	"toolbar.save": "Save",
	"toolbar.save.title": "Save to the original file (Ctrl+S)",
	"toolbar.save.nothing": "No changes to save",
	"toolbar.undo": "Undo",
	"toolbar.undo.title": "Undo (Ctrl+Z)",
	"toolbar.redo": "Redo",
	"toolbar.redo.title": "Redo (Ctrl+Y)",
	"toolbar.thumbnails": "Thumbnails",
	"toolbar.thumbnails.title": "Show or hide page thumbnails",
	"toolbar.pageNumber": "Page number",
	"toolbar.pageNumber.title": "Type a page number and press Enter",
	"toolbar.zoomOut": "Zoom out",
	"toolbar.zoomOut.title": "Zoom out (Ctrl+minus)",
	"toolbar.zoom": "Zoom",
	"toolbar.zoomIn": "Zoom in",
	"toolbar.zoomIn.title": "Zoom in (Ctrl+plus)",
	"toolbar.lock": "Password protected",
	"toolbar.lock.title":
		"The document will be saved with a password. Click to change or remove it.",
	"toolbar.editText": "Edit text",
	"toolbar.addText": "Add text",
	"toolbar.addText.title":
		"Click a place on the page and type the text (Ctrl+Enter adds it, Esc cancels)",
	"toolbar.editText.title":
		"Text editing mode: double-click edits a paragraph, with Alt only a line (Esc turns it off)",
	"toolbar.ocr": "Recognize text",
	"toolbar.find": "Find",
	"toolbar.find.title": "Find in document (Ctrl+F)",
	"toolbar.more": "More options",

	// "⋯" menu
	"menu.saveAs": "Save as…",
	"menu.lockedCopy": "Save locked copy…",
	"menu.split": "Split",
	"menu.password": "Password…",
	"menu.properties": "Document properties…",
	"menu.pageFit": "Page fit",
	"menu.pageWidth": "Page width",
	"menu.actualSize": "100%",
	"menu.highlightFields": "Highlight form fields",
	"menu.theme": "Appearance",
	"menu.theme.light": "Light",
	"menu.theme.dark": "Dark",
	"menu.theme.system": "System default",
	"menu.language": "Language",
	"menu.language.system": "System default",

	// Find
	"find.input": "Find in document",
	"find.previous": "Previous match",
	"find.previous.title": "Previous (Shift+Enter)",
	"find.next": "Next match",
	"find.next.title": "Next (Enter)",
	"find.close": "Close find",
	"find.close.title": "Close (Esc)",

	// Messages and progress
	"message.close": "Close message",
	"message.close.title": "Close",
	"common.cancel": "Cancel",
	"common.close": "Close",
	"menu.about": "About",
	"about.title": "About",
	"about.version": "version {version}",
	"about.publisher": "Publisher: {publisher}",
	"about.description":
		"A free Windows program for editing PDFs. Your files never leave your computer: the program sends nothing and collects no data.",
	"about.scripts":
		"The program deliberately never runs scripts inside documents, for your security.",
	"about.license":
		"Free software under the GNU GPL version 3 or later ({license}). It comes with absolutely no warranty.",
	"about.showLicense": "Program license",
	"about.showThirdParty": "Third-party licenses",

	// Thumbnail panel and context menu
	"pages.panel": "Page thumbnails",
	"pages.tools": "Page tools",
	"pages.list": "Pages",
	"pages.rotateLeft": "Rotate left",
	"pages.rotateLeft.title": "Rotate selected pages left",
	"pages.rotateRight": "Rotate right",
	"pages.rotateRight.title": "Rotate selected pages right",
	"pages.delete": "Delete",
	"pages.delete.title": "Delete selected pages (Delete)",
	"pages.insert": "Insert",
	"pages.insert.title": "Insert pages from another PDF or from images",
	"pages.extract": "Extract",
	"pages.extract.title": "Save selected pages as a new file",
	"pages.menu.insert": "Insert from PDF…",
	"pages.menu.insertImages": "Insert from image…",
	"pages.insertMenu.pdf": "From PDF…",
	"pages.insertMenu.images": "From image…",
	"pages.menu.extract": "Extract to a new file…",

	// Document and welcome screen
	"document.label": "Document",
	"welcome.title": "Open a PDF or images",
	"welcome.text": "Drag them here, or choose them with the button.",
	"welcome.open": "Open file…",
	"welcome.feature.editText": "Edit existing text right in the PDF",
	"welcome.feature.addText": "Fill in forms and add new text",
	"welcome.feature.images": "Make a PDF from photos and images",
	"welcome.feature.signature": "Place your signature",
	"welcome.feature.hide": "Hide personal data",
	"welcome.feature.pages": "Edit pages, merge and split files",
	"welcome.feature.password": "Password-protect a file",
	"welcome.feature.ocr": "Search in scanned documents",
	"welcome.note": "Your files never leave your computer.",
	"drop.hint": "Drop the PDF file or images",

	// Dialog: password to open
	"passwordDialog.title": "The document is password protected",
	"passwordDialog.reason": "Enter the password to open the document.",
	"passwordDialog.input": "Password",
	"passwordDialog.open": "Open",

	// Dialog: question
	"choiceDialog.title": "Question",

	// Dialog: file password
	"securityDialog.title": "Set password",
	"securityDialog.newPassword": "New password",
	"securityDialog.repeatPassword": "Repeat password",
	"securityDialog.set": "Set password",
	"securityDialog.remove": "Remove password",

	// Dialog: insert pages
	"insertDialog.title": "Insert pages",
	"insertDialog.files": "Inserting:",
	"insertDialog.position": "Where to insert",
	"insertDialog.before": "Before the selected page",
	"insertDialog.after": "After the selected page",
	"insertDialog.start": "At the beginning",
	"insertDialog.end": "At the end",
	"insertDialog.confirm": "Insert",
	"imagesDialog.titleInsert": "Insert images",
	"imagesDialog.titleNew": "PDF from images",
	"imagesDialog.files": "Images:",
	"imagesDialog.pageSize": "Page size",
	"imagesDialog.a4": "A4 (the image fits with margins)",
	"imagesDialog.image": "Same as the image (no margins)",
	"imagesDialog.keepQuality": "Keep the original quality (larger file)",
	"imagesDialog.confirmInsert": "Insert",
	"imagesDialog.confirmNew": "Create PDF",
	"images.progress": "Processing images… {current} of {total}",
	"images.unsupported":
		"“{file}”: This file is not a JPG or PNG image and can't be inserted.",
	"images.corrupted": "“{file}”: The image is damaged and can't be read.",
	"images.heic":
		"“{file}”: HEIC photos from an iPhone aren't supported. On the iPhone choose Settings → Camera → Formats → “Most Compatible”, or send the photo as a JPG.",
	"images.none": "None of the selected images could be read.",

	// Dialog: split
	"splitDialog.title": "Split document",
	// Plural forms: English has no "few", it repeats "other".
	"splitDialog.pageCount.one": "The document has {count} page.",
	"splitDialog.pageCount.few": "The document has {count} pages.",
	"splitDialog.pageCount.other": "The document has {count} pages.",
	"splitDialog.mode": "How to split",
	"splitDialog.each": "After every page",
	"splitDialog.everyBefore": "Every",
	"splitDialog.everyAfter.one": "page",
	"splitDialog.everyAfter.few": "pages",
	"splitDialog.everyAfter.other": "pages",
	"splitDialog.everyInput": "Pages per file",
	"splitDialog.ranges": "By ranges",
	"splitDialog.rangesInput": "Page ranges",
	"splitDialog.rangesPlaceholder": "e.g. 1-3, 4-10, 12",
	"splitDialog.confirm": "Choose folder and split",

	// Common
	"common.join": "{first} {second}",
	"common.list": "{first}, {second}",
	"common.ok": "OK",
	"common.save": "Save",
	"common.dontSave": "Don't save",

	// Opening a file
	"load.notPdf": "“{file}”: This file is not a PDF. Please choose a PDF file.",
	"load.notPdfOrImage":
		"“{file}”: This file is not a PDF or an image. Please choose a PDF, JPG or PNG file.",
	"load.corrupted": "“{file}”: The PDF file is damaged and can't be opened.",
	"load.readFailed":
		"“{file}”: The file couldn't be read from disk. Check that it exists and isn't open in another program.",
	"load.unknown": "“{file}”: The file couldn't be opened.",

	// Tabs (015)
	"tabs.label": "Open documents",
	"tabs.close": "Close {file}",
	"tabs.close.title": "Close (Ctrl+W)",
	"tabs.limit":
		"You can have at most {count} documents open at once. Close one of them first.",
	"tabs.notOpened": "Not opened: {files}.",
	"tabs.busy":
		"The app is working with this document. Wait until it finishes, or cancel it.",
	"tabs.opensLater": "The other file will open when this work is finished.",
	"tabs.target.title": "The file is open in another tab",
	"tabs.target.open":
		"“{file}” is open in another tab. Save the document under a different name, or close that tab first.",

	// Editing and saving
	"edit.allPages":
		"You can't delete all pages. The document must have at least one page.",
	"edit.noPages": "No pages are selected.",
	"edit.passwordRequired":
		"The document is password protected and can't be edited without the password.",
	"edit.failed":
		"The change couldn't be made: the document has a structure the app can't edit. The document is unchanged.",
	"edit.viewOnly":
		"This document can only be viewed: the app can't edit its pages.",
	"write.permissionDenied":
		"Can't write to “{file}”: Chrome wasn't given permission.",
	"write.failed":
		"“{file}” can't be overwritten. It may be open in another program or read-only.",
	"unsaved.title": "Unsaved changes",
	"unsaved.text": "“{file}” has unsaved changes. Do you want to save them?",
	"saveFailed.title": "The file can't be saved",
	"saveFailed.text": "{error} Do you want to save it under a different name?",
	"signed.title": "The document is digitally signed",
	"signed.text":
		"Editing the document will invalidate its digital signature. Do you still want to save it?",
	"extract.saved": "Pages {pages} were saved to “{file}”.",
	"extract.savedOne": "Page {pages} was saved to “{file}”.",

	// Password
	"password.tooShort": "The password must have at least {min} characters.",
	"password.mismatch": "The passwords don't match.",
	"passwordDialog.reasonFile":
		"“{file}”: Enter the password to open the document.",
	"passwordDialog.incorrect": "The password is incorrect. Try again.",
	"passwordDialog.incorrectFile":
		"“{file}”: The password is incorrect. Try again.",
	"securityDialog.titleProtected": "The document is password protected",
	"securityDialog.textSet":
		"The document will then open only with this password. The password is applied when you save.",
	"securityDialog.textChange":
		"You can change the password (enter a new one) or remove it. The change is applied when you save.",
	"securityDialog.change": "Change password",
	"pdfa.title": "With a password the file will no longer be PDF/A",
	"pdfa.text":
		"The document is in the PDF/A format for long-term archiving, which doesn't allow passwords. With a password it will be saved as an ordinary PDF; its pages won't change.",
	"pdfa.continue": "Continue",
	"passwordUndo.set":
		"Undone: setting the password — the document will be saved without a password.",
	"passwordRedo.set":
		"Redone: password set — the document will be saved with a password.",
	"passwordUndo.remove":
		"Undone: removing the password — the document will be saved with a password.",
	"passwordRedo.remove":
		"Redone: password removed — the document will be saved without a password.",
	"passwordUndo.change":
		"Undone: password change — the document will be saved with the previous password.",
	"passwordRedo.change":
		"Redone: password changed — the document will be saved with the new password.",

	// Document properties and hidden data (021)
	"properties.title": "Document properties",
	"properties.documentTitle": "Title",
	"properties.author": "Author",
	"properties.subject": "Subject",
	"properties.keywords": "Keywords",
	"properties.file": "File",
	"properties.creator": "Application",
	"properties.producer": "PDF producer",
	"properties.created": "Created",
	"properties.modified": "Modified",
	"properties.pages": "Number of pages",
	"properties.size": "File size",
	"properties.version": "PDF version",
	"properties.password": "Password protected",
	"properties.yes": "Yes",
	"properties.no": "No",
	"properties.missing": "—",
	"properties.clean": "Remove hidden data…",
	"propertiesUndo.change": "Undone: change of document properties.",
	"propertiesRedo.change": "Redone: document properties changed.",
	"propertiesUndo.clean":
		"Undone: removing hidden data — the document has them again.",
	"propertiesRedo.clean": "Redone: hidden data removed.",
	"hidden.title": "Remove hidden data",
	"hidden.text": "Besides its pages, the document contains:",
	"hidden.none":
		"The document has no descriptive data, attachments or scripts. There is nothing to remove.",
	"hidden.properties": "Descriptive data: {items}",
	"hidden.attachments.one": "{count} attachment: {files}",
	"hidden.attachments.few": "{count} attachments: {files}",
	"hidden.attachments.other": "{count} attachments: {files}",
	"hidden.scripts": "Scripts (JavaScript)",
	"hidden.item.title": "title",
	"hidden.item.author": "author",
	"hidden.item.subject": "subject",
	"hidden.item.keywords": "keywords",
	"hidden.item.creator": "application",
	"hidden.item.producer": "PDF producer",
	"hidden.item.created": "creation date",
	"hidden.item.modified": "modification date",
	"hidden.item.more": "other data",
	"hidden.file": "“{file}”",
	"hidden.unnamedFile": "unnamed file",
	"hidden.note":
		"Text, images, pages, comments, filled-in fields, links to pages and the password will stay.",
	"hidden.pdfa":
		"The document will no longer be PDF/A (a format for long-term archiving); its pages will not change.",
	"hidden.confirm": "Remove",
	"hidden.removed": "Removed: {items}.",
	"hidden.removed.properties": "descriptive data",
	"hidden.removed.files.one": "{count} attachment",
	"hidden.removed.files.few": "{count} attachments",
	"hidden.removed.files.other": "{count} attachments",
	"hidden.removed.scripts": "scripts",

	// Split
	"ranges.empty": "Enter at least one page or range, e.g. 1-3, 5.",
	"ranges.invalid": "“{part}” is not a page number or range (e.g. 4-10).",
	"ranges.outOfDocument": "“{part}”: the document has pages 1 to {count}.",
	"ranges.reversed": "“{part}”: the start of the range is after its end.",
	"split.everyInvalid": "Enter the number of pages per file (1 or more).",
	"split.preview.one": "This creates {count} file: {ranges}.",
	"split.preview.few": "This creates {count} files: {ranges}.",
	"split.preview.other": "This creates {count} files: {ranges}.",
	"split.previewShort.one": "This creates {count} file.",
	"split.previewShort.few": "This creates {count} files.",
	"split.previewShort.other": "This creates {count} files.",
	"split.previewMissing.one":
		"Page {pages} is not in any range and won't be in any file.",
	"split.previewMissing.few":
		"Pages {pages} are not in any range and won't be in any file.",
	"split.previewMissing.other":
		"Pages {pages} are not in any range and won't be in any file.",
	"split.exists.title": "File already exists",
	"split.exists.text": "The folder “{folder}” already contains “{file}”.",
	"split.exists.overwrite": "Replace",
	"split.exists.skip": "Skip",
	"split.exists.overwriteAll": "Replace all",
	"split.progress": "Saving {current} of {total}",
	"split.saved.one": "Saved {count} file to the folder “{folder}”.",
	"split.saved.few": "Saved {count} files to the folder “{folder}”.",
	"split.saved.other": "Saved {count} files to the folder “{folder}”.",
	"split.skipped": "Skipped: {files}.",
	"split.failed": "Couldn't save: {files}.",
	"split.cancelled": "Splitting was cancelled.",

	// Text editing
	"textEdit.notEditable": "This text can't be edited: {reason}.",
	"textEdit.pageNotReadable":
		"Text on this page can't be edited: the page content has a format the app doesn't understand.",
	"textEdit.noSuchLine": "There is no editable text here.",
	"textEdit.nestedObject":
		"This text is in a nested page object that the app can't read (it is damaged, circular or nested too deeply). That's why it can't be edited.",
	"textEdit.image":
		"This is an image (e.g. a scan or a logo). Text in an image isn't stored as text, so it can't be edited. On a scanned page, “Recognize text” makes it possible to search and copy it.",
	"textEdit.field":
		"This form field can't be filled in: it is read-only, for a signature, or a button.",
	"textEdit.comment":
		"This is a comment on the document. It can be edited in Adobe Reader.",
	"textEdit.failed": "The edit couldn't be made; the document is unchanged.",
	"textEdit.missingCharacters":
		"The app can't write these characters into the document: {characters}. Correct the text in the field, or press Esc to cancel the edit.",
	"textEdit.fallbackFont":
		"The edited line uses a substitute font (Noto) because the document's font is missing a character. It may look slightly different.",
	"textEdit.fallbackWords":
		"Words with characters the document's font lacks use a substitute font (Noto). They may look slightly different.",
	"textEdit.mayOverlap":
		"The paragraph is longer now and may overlap what is below it or run off the page. Shorten it, or use Undo.",
	"textEdit.paragraphNotEditable":
		"This paragraph can't be edited as a whole: {reason}. Alt and a double-click edit a single line.",
	"textEdit.noSuchParagraph":
		"The paragraph is no longer on the page; nothing was changed.",
	"textEdit.mayBeClipped":
		"The new text is longer than the space the document has for it (e.g. a table cell); part of it may not be visible. Shorten it, or use Undo.",
	"textEdit.offPage":
		"The new text doesn't fit on the page and its end can't be seen. Shorten it, or use Undo.",
	"textEdit.hint": "Double-click to edit",
	"textEdit.hintParagraph":
		"Double-click to edit the paragraph, with Alt only the line",
	"textEdit.hintParagraphNotEditable":
		"The paragraph can't be edited as a whole: {reason}. Alt and a double-click edit the line.",
	"textEdit.hintNotEditable": "Can't be edited: {reason}",
	"textEdit.hintNested":
		"Can't be edited: a nested page object that the app can't read",
	"textEdit.hintField": "Can't be edited: form field",
	"textEdit.hintComment": "Can't be edited: comment",
	"textEdit.input": "Edit text line",
	"textEdit.paragraphInput": "Edit paragraph",
	"addText.empty": "Empty text is not added.",
	"addText.offPage":
		"Part of the added text is outside the page and can't be seen. Drag it back onto the page, or use Undo.",
	"addText.underField":
		"There is a form field here that may cover the added text. Move the text elsewhere, or use Undo.",
	"addText.hintAddedLines":
		"Drag to move, click to select (Delete removes it), double-click to edit, with Alt only the line",
	"addText.hintAdded":
		"Drag to move, click to select (Delete removes it), double-click to edit",
	"addText.editInput": "Edit added text (Enter = new line, Ctrl+Enter = save)",
	"addText.bar": "Format of the new text",
	"addText.font": "Font",
	"addText.fontList": "Choose a font from the list",
	"addText.fontSans": "Sans serif (Noto Sans)",
	"addText.fontSerif": "Serif (Noto Serif)",
	"addText.fontUnavailable": "The font lacks some of the typed characters",
	"addText.size": "Font size (points)",
	"addText.sizeList": "Choose a size from the list",
	"addText.colorCustom": "Other colour…",
	"addText.color.black": "Black",
	"addText.color.darkBlue": "Dark blue",
	"addText.color.blue": "Blue",
	"addText.color.red": "Red",
	"addText.color.green": "Green",
	"addText.bold": "Bold (Ctrl+B)",
	"addText.italic": "Italic (Ctrl+I)",
	"addText.underline": "Underline (Ctrl+U)",
	"addText.styleFromFont": "Bold and italic don't change with a document font",
	"addText.fontLacksCharacters":
		"The chosen document font lacks some of the typed characters; choose another font.",
	"addText.input": "New text (Enter = new line, Ctrl+Enter = add)",
	"reason.invisible":
		"the text is invisible (typically recognized text of a scan) — editing it would only change the text used for searching and copying, not what you see on the page",
	"reason.fontMissing": "the line's font is missing from the page resources",
	"reason.undecodable": "the line contains characters the app can't read",
	"reason.skewed": "slanted or rotated text",
	"reason.type3": "Type3 font (characters drawn as shapes)",
	"reason.unknownFontType": "unknown font type {type}",
	"reason.verticalFont": "vertical font",
	"reason.fontEncoding": "font encoding {encoding}",
	"reason.customFontEncoding": "custom font encoding",
	"reason.noToUnicode": "font without a character map (ToUnicode)",
	"reason.nestedCopy": "the nested object can't be copied safely",
	"reason.unterminated": "unterminated text object",
	"reason.mixedLook":
		"its parts differ in transparency, layer or the area they are visible in",

	// Text recognition
	"ocr.noScans":
		"The document has no scanned pages without text — there's nothing to recognize.",
	"ocr.done":
		"Text recognized ({pages}). You can now search it (Ctrl+F) and copy it. The recognized text is invisible and only used for searching — it can't be edited (the scan stays an image).",
	"ocr.nothingRecognized":
		"No text could be recognized on the scanned pages; the document is unchanged.",
	"ocr.writeFailed":
		"The recognized text couldn't be written; the document is unchanged.",
	"ocr.checking":
		"Still checking whether the document contains scanned pages; try again in a moment.",
	"ocr.progress": "Recognizing text: page {current} of {total}",
	"ocr.progressDetail": "{label} ({percent})",
	"ocr.cancelled": "Text recognition was cancelled; the document is unchanged.",
	"ocr.failed": "Text recognition failed; the document is unchanged.",
	"ocr.title.notEditable": "The document can't be edited.",
	"ocr.title.checking": "Checking whether the document contains scanned pages…",
	"ocr.title.ready":
		"Recognize text in the scanned pages ({pages}) so you can search and copy it. The recognized text is invisible and can't be edited.",

	// Find and thumbnails
	"find.notFound": "Not found",
	"find.count": "{current} of {total}",
	"thumbnails.page": "Page {number}",

	// Suggested file names (extracting pages)
	"fileName.pages": "pages",

	// Signature (012)
	"toolbar.sign": "Sign",
	"toolbar.sign.title": "Insert a signature into the document",
	"signatureMenu.label": "Signatures",
	"signatureMenu.add": "Add signature…",
	"signatureMenu.rename": "Rename signature {name}",
	"signatureMenu.delete": "Delete signature {name}",
	"signatureMenu.full":
		"You can save at most {max} signatures. Delete one before adding a new one.",
	"signatureDialog.title": "Add signature",
	"signatureDialog.text":
		"Choose a photo or scan of a signature on light paper (PNG or JPG). The light background is removed and the signature is saved only on this computer.",
	"signatureDialog.pick": "Choose image…",
	"signatureDialog.preview": "Signature preview",
	"signatureDialog.noImage": "No image chosen yet.",
	"signatureDialog.name": "Name",
	"signatureDialog.namePlaceholder": "e.g. John Smith",
	"signatureDialog.save": "Save signature",
	"renameDialog.title": "Rename signature",
	"renameDialog.save": "Rename",
	"signature.nameRequired": "Enter a name for the signature.",
	"signature.nameTooLong": "The name can have at most {max} characters.",
	"signature.nameTaken": "A signature named “{name}” already exists.",
	"signature.notImage": "“{file}”: This file is not a PNG or JPG image.",
	"signature.tooLarge": "“{file}”: The file is too large for a signature.",
	"signature.unreadable": "“{file}”: The image is damaged and can't be read.",
	"signature.empty":
		"No signature was found in the image: nothing was left after removing the light background. Choose a photo of a dark signature on light paper.",
	"signature.saved": "The signature “{name}” is saved on this computer.",
	"signature.underField":
		"There is a form field here that may cover the signature. Move the signature elsewhere, or use Undo.",
	"signature.deleteTitle": "Delete signature",
	"signature.deleteText":
		"Delete the signature “{name}”? It will be removed from this computer and can't be restored.",
	"signature.storageFailed":
		"Signatures couldn't be saved or loaded in the browser storage.",
	"signature.invalidStored":
		"A saved signature is damaged and can't be used; the other signatures work.",
	"common.delete": "Delete",

	// Skrytí citlivých údajů (027, vzhled 028)
	"menu.hide": "Hide personal data…",
	"hide.title": "Hide personal data",
	"hide.close": "Close the panel",
	"hide.total.one": "{count} item will be hidden · {places}",
	"hide.total.few": "{count} items will be hidden · {places}",
	"hide.total.other": "{count} items will be hidden · {places}",
	"hide.total.withAreas": "{items} · {areas}",
	"hide.total.onlyAreas": "{areas} will be blacked out",
	"hide.total.areas.one": "{count} rectangle",
	"hide.total.areas.few": "{count} rectangles",
	"hide.total.areas.other": "{count} rectangles",
	"hide.total.nothing": "Nothing will be hidden yet",
	"hide.text": "Text to hide",
	"hide.text.placeholder": "Add text",
	"hide.hint":
		"Select text on the page with the mouse, or type it here. The program finds its other occurrences too.",
	"hide.kind": "What it is",
	"hide.kind.person": "Name",
	"hide.kind.company": "Company",
	"hide.kind.address": "Address",
	"hide.kind.data": "Other",
	"hide.label.person": "NAME",
	"hide.label.company": "COMPANY",
	"hide.label.address": "ADDRESS",
	"hide.label.data": "DATA",
	"hide.label.birthNumber": "BIRTH NUMBER",
	"hide.label.companyId": "COMPANY ID",
	"hide.label.taxId": "TAX ID",
	"hide.label.account": "ACCOUNT",
	"hide.label.phone": "PHONE",
	"hide.label.email": "EMAIL",
	"hide.add": "Add",
	"hide.area": "Rectangle",
	"hide.area.hint":
		"Mark a rectangle on the page: a signature, stamp, logo or part of a scan",
	"hide.area.mouse":
		"Drag the mouse over the place that should be black. Esc cancels it.",
	"hide.area.keyboard":
		"Arrows move the rectangle, with Shift they resize it. Enter adds it, Esc cancels it.",
	"hide.area.frame":
		"A rectangle on the page. Arrows move it, with Shift they resize it, Enter adds it, Esc cancels it.",
	"hide.areas": "Rectangles",
	"hide.area.name": "Rectangle {number}",
	"hide.area.hidden": "Black out rectangle {number} on page {page}",
	"hide.area.remove": "Remove rectangle {number}",
	"hide.scans":
		"Scans without text: {pages}. The program can find data in them once it recognizes the text. It adds the text to the document, which can be undone.",
	"hide.scans.recognize": "Recognize text",
	"hide.list": "Added",
	"hide.empty":
		"The program can't recognize names, companies and addresses by itself. Add them, for example by selecting them on the page.",
	"hide.reading": "Searching the document…",
	"hide.reading.cancel": "Cancel the search",
	"hide.reading.cancelled":
		"The search was cancelled; the list isn't complete.",
	"hide.reading.again": "Search the document",
	"hide.suggested": "Found by the program",
	"hide.suggested.none":
		"The program found no birth number, company ID, tax ID, account number, phone number or email.",
	"hide.suggested.more": "Show more suggestions",
	"hide.tooShort": "The text is too short.",
	"hide.notFound":
		"There is no such text in the document. Only whole words are searched for.",
	"hide.item.hidden": "Hide {text}",
	"hide.item.label": "Label for {text}",
	"hide.item.label.title": "Label in the copy",
	"hide.item.willHide": "Will be hidden. Click to leave it visible.",
	"hide.item.willStay": "Will stay visible. Click to hide it.",
	"hide.item.check": "{count} to check",
	"hide.item.remove": "Remove from the list: {text}",
	"hide.item.remove.title": "Remove from the list",
	"hide.item.repeated": "Another item has the same label.",
	"hide.item.similar": "Similar forms – please check",
	"hide.item.places.one": "{count} place",
	"hide.item.places.few": "{count} places",
	"hide.item.places.other": "{count} places",
	"hide.item.places.title": "Places in the document",
	"hide.item.partly.one": "{hidden} of {count} place",
	"hide.item.partly.few": "{hidden} of {count} places",
	"hide.item.partly.other": "{hidden} of {count} places",
	"hide.form": "{text} ({count}×)",
	"hide.place.page": "Page {page}",
	"hide.place.hidden": "Hide on page {page}: {text}",
	"hide.place.more": "Show more",
	"hide.save": "Save a copy…",
	"hide.copy": "Copy text",
	"hide.progress": "Creating and checking the copy: {percent}",
	"hide.saved": "The copy “{file}” is saved. The open document hasn't changed.",
	"hide.pictures":
		"The data could be reliably removed only by turning a page into a picture with text. Pages: {pages}",
	"hide.copied":
		"The text of the document with the labels is in the clipboard.",
	"hide.copied.withoutText": "Pages without text: {pages}.",
	"hide.page": "Page {page}",
	"hide.fileName": "without personal data",
	"hide.summary.title": "Copy without personal data",
	"hide.summary.items.one": "{count} item will be hidden {places}.",
	"hide.summary.items.few": "{count} items will be hidden {places}.",
	"hide.summary.items.other": "{count} items will be hidden {places}.",
	"hide.summary.places.one": "in {count} place",
	"hide.summary.places.few": "in {count} places",
	"hide.summary.places.other": "in {count} places",
	"hide.summary.warnings": "Please check",
	"hide.summary.visible.one": "{count} place stays visible: {texts}",
	"hide.summary.visible.few": "{count} places stay visible: {texts}",
	"hide.summary.visible.other": "{count} places stay visible: {texts}",
	"hide.summary.areas.one": "{count} rectangle will be blacked out.",
	"hide.summary.areas.few": "{count} rectangles will be blacked out.",
	"hide.summary.areas.other": "{count} rectangles will be blacked out.",
	"hide.summary.withoutText":
		"Pages without text (scans) couldn't be searched: {pages}",
	"hide.summary.unreadable":
		"Pages the program can't read will be turned into pictures and only then searched for the data. Check them in the copy: {pages}",
	"hide.summary.recognized":
		"The text of a scan is only recognized, so the program may have missed something. Pages: {pages}",
	"hide.summary.samePicture":
		"The picture under your rectangle is elsewhere too and will stay visible there. Pages: {pages}",
	"hide.summary.unknownText":
		"Some text can't be read, and so not searched either, on pages: {pages}",
	"hide.summary.pictures":
		"The program doesn't see into pictures; they stay as they are on pages: {pages}",
	"hide.summary.onlySuggested":
		"You haven't added any name, company or address. The program can't recognize them by itself and they stay visible.",
	"hide.summary.leftOut": "The copy won't contain",
	"hide.summary.comments.one": "{count} comment",
	"hide.summary.comments.few": "{count} comments",
	"hide.summary.comments.other": "{count} comments",
	"hide.summary.signatures":
		"the digital signature (it contains a name and wouldn't be valid after the change)",
	"hide.summary.password": "the password – anyone can open the copy",
	"hide.summary.properties": "descriptive data, attachments and scripts",
	"hide.summary.note":
		"The program may not have found everything. Go through the copy before you pass it on.",
	"hide.close.title": "Discard the marked data?",
	"hide.close.text":
		"No copy has been made from the marked data yet. The program forgets them when you close this; the document stays unchanged.",
	"hide.close.discard": "Discard",
	"copy.original.title": "The original file can't be overwritten",
	"hide.original.text":
		"“{file}” is the open document with the real data. Save the copy under another name.",
	"copy.original.again": "Choose another name",
	"hide.error.load":
		"The document couldn't be read for hiding data. No copy was made.",
	"hide.error.save":
		"The copy couldn't be created. The document stays unchanged.",
	"hide.error.label":
		"The label “{label}” contains some of the hidden data. Rename it.",
	"hide.error.unreadable":
		"The content of some pages can't be read, so the data can't be reliably removed from them. No copy was made. Pages: {pages}",
	"hide.error.stillThere":
		"Some of the data would stay in the copy on page {page}, so no copy was made.",
	"hide.error.stillInFile":
		"The program couldn't verify that none of the data stayed in the copy, so no copy was made.",
	"hide.error.clipboard":
		"The text couldn't be put into the clipboard. Try again.",

	// Filling in forms (026)
	"form.openList": "Open the list",
	"form.password":
		"Anyone could read a password in the file, so the app doesn't write it into the form.",
	"form.missingCharacters":
		"The app can't write these characters into the field: {characters}. The field keeps its previous value.",
	"form.notNumber":
		"This field takes a number. The field keeps its previous value.",
	"form.scripts":
		"Some calculations or checks in this form are done by a script. For your security the app doesn't run scripts from documents, so please fill in or check the results yourself.",
	"form.scriptButton":
		"This button runs a script. For your security the app doesn't run scripts from documents.",
	"form.button":
		"Buttons in the form do nothing here: they don't send or clear it. Save the filled-in form and send it yourself, for example by e-mail.",
	"form.signature":
		"To sign with a certificate, use the free Adobe Reader. To add a picture of your signature, use the “Sign” button.",
	"form.locked.fileName": "locked",
	"form.locked.original":
		"“{file}” is the open form, which can still be filled in. Save the locked copy under another name.",
	"form.locked.saved":
		"The locked copy “{file}” is saved: the data in it are ordinary text. The open document hasn't changed.",
	"form.locked.signed":
		"A digital signature can't be carried over to a copy; it stays only in the original document.",
	"form.needsAdobe":
		"Only Adobe Reader can show and fill in this form. The document has just a page asking you to open it there.",
};
