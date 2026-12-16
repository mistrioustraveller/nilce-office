# Nilce Office

A free, open-source office suite for Windows with AI built in.

| App | What the AI does | Status |
| --- | --- | --- |
| **Nilce Docs** (Word-style) | Grammar and spelling fixes, rewriting in different styles, translation. Fonts, sizes, colors, tables, images, WordArt, find and replace, print. Save as .docx, .pdf, .html, .txt, .md, .rtf. | Available |
| **Nilce Slides** (PowerPoint-style) | Create a whole presentation from a topic, AI layouts and themes, AI images. Open and save .pptx, export PDF, present full screen. | Available |
| **Nilce Sheets** (Excel-style) | Writes and explains formulas. Open and save .xlsx. | Available |

## Download

Get the latest `Nilce-Office-Setup-x.y.z.exe` from the [Releases page](https://github.com/mistrioustraveller/nilce-office/releases) and run it.

> Windows may show a SmartScreen warning because the installer is not code-signed yet. Click **More info**, then **Run anyway**.

## File menu

The **File** button works like the Office File tab: New, Open (with recent files), Save, **Save As** (pick the folder, the file name and the file type), Export (PDF, other file types, slide pictures), Print and Share. Shortcuts: Ctrl+S, Ctrl+Shift+S, Ctrl+O, Ctrl+N, Ctrl+P.

| App | Save as |
| --- | --- |
| Docs | .docx, .pdf, .odt, .rtf, .html, .txt, .md |
| Sheets | .xlsx, .csv, .tsv, .html, .pdf |
| Slides | .pptx, .pdf, PNG pictures |

## AI images

Images are created from a text description in Slides (picture boxes) and in Docs (**AI image** button). By default Nilce uses the free [Pollinations](https://pollinations.ai) service: no key, pictures up to 768 px with a small logo, about one image every 45 seconds, and the description you type is sent to that service. For fully offline use, run [Stable Diffusion WebUI](https://github.com/AUTOMATIC1111/stable-diffusion-webui) with `--api` and select it in **AI settings**.

## Sign and share

One **Sign and share** button works in every app. It creates a PDF with a real digital signature (documents), or saves the file with a signature file (.docx, .xlsx), and can open an email draft with the signed file attached in your mail program (Outlook, Thunderbird, Windows Mail). The certificate is created on your PC for free, so it is a personal signature, not one issued by a public authority.

## Free AI

Nilce never requires a paid service. By default it uses [Ollama](https://ollama.com/download), which runs AI models for free on your own PC:

```
ollama pull llama3.2
```

If you prefer, you can enter your own key for an online service (any OpenAI-compatible API, or Anthropic Claude) under **AI settings**. Keys are stored only on your PC.

## Develop

Requires Node.js 22.

```
npm install
npm start        # build and run the app
npm test         # run the tests
npm run dist     # build the Windows installer into dist/
```

## Release a new version

1. Update `version` in `package.json` and push to `main`.
2. GitHub Actions builds the installer and publishes it on the Releases page (you can also run it by hand from the Actions tab).

## License

[MIT](LICENSE)


## What is new in 0.8.0
- **Free AI that works out of the box**: Settings has a one-click download of a free local model (Qwen 2.5, Apache-2.0) that runs offline; Ollama and free online services remain as fallbacks. Errors are shown in Spanish.
- **Right-click menus**: pictures (size, align, alt text, replace, flip, border, delete), tables (rows/columns), text (cut/copy/paste, formatting, AI) and slide elements.
- **Redesigned interface**: top app bar with colored app tabs, icon toolbars, Home screen with recent files, status bar with zoom, light/dark theme.

## What is new in 0.9.0
- **Page layout in Docs**: paper size (Letter, A4, Legal), orientation, margins, header, footer and page numbers; applied to the editor, printing, PDF and Word export.
- **Charts** (bars, lines, pie) from a small data table, in Docs and Slides.

## What is new in 0.9.1
- Keyboard shortcuts for every app (press F1 for the list): app switching (Alt+1..4), formatting, headings, lists, links, page layout, charts, AI actions, slide editing and presenting (F5).

## What is new in 0.10.0
- The AI text tools never answer like a chatbot: each action returns only the edited text and invalid answers are retried. New tools: summarize, continue writing, three versions to choose from, and a free instruction box.

## What is new in 0.11.0
- Open more formats: .doc, .odt, .rtf, .txt, .md, .html, PDF (text layer) and CSV/TSV.
- Electronic signature: draw, type or use a picture of your signature; place it in a document with the date, or sign any PDF (position, pages, date, optional digital certificate).

## What is new in 0.12.0
- **PDF tab**: view PDFs (pages, thumbnails, zoom, search, text selection) and edit them: add text, highlight, draw, rectangles, cover content, place a signature, rotate/delete/reorder/insert pages, merge PDFs, convert the text to an editable document, save and print.

## What is new in 0.13.0
- **Creative presentations**: the AI plans the story first and then writes each slide one by one. New layouts (cover with photo, section, quote, big numbers, picture left, full photo, closing) and themes, with varied rhythm.
- **Pictures**: after creating a deck, the empty picture boxes fill automatically with free web photos (Openverse / Wikimedia Commons, credit saved in the speaker notes) or AI images (Pollinations, anonymous tier may show a small watermark), with designed art as a last resort. Also available in Docs ("Find web photos") and per slide.
- For better text in presentations, download the "Mejor calidad" AI in Settings (slower, needs more RAM). Prompts and image searches are sent to those free third-party services.
