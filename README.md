# MetaClean

MetaClean is a privacy-focused web app for inspecting and removing metadata from images and PDF files. All processing happens locally in the browser, so files are never uploaded to a server.

![MetaClean interface](./metaclean-preview.png)

## Features

- Drag-and-drop file selection
- Metadata inspection before removal
- Before-and-after comparison
- Batch processing for multiple files
- Individual file downloads
- ZIP download for all processed files
- Automatic Japanese and English UI based on browser language
- Fully client-side processing
- No image recompression for supported image formats

## Supported Formats

| Format | Inspected metadata | Removed metadata |
| --- | --- | --- |
| JPEG | EXIF, XMP, IPTC, and related tags | EXIF, XMP, IPTC, comments, and other APP metadata segments |
| PNG | EXIF and textual metadata | `eXIf`, `tEXt`, `zTXt`, `iTXt`, and `tIME` chunks |
| WebP | EXIF and XMP metadata | `EXIF` and `XMP` chunks |
| PDF | Document information | Document information dictionary and XMP metadata |

Color profiles and structural image data are preserved where possible because removing them may affect appearance or file validity.

## Privacy

MetaClean does not upload, transmit, or store selected files. Parsing, metadata removal, and ZIP generation are performed entirely in the browser.

The application does not require an API, backend server, account, or external processing service.

## Getting Started

### Requirements

- Node.js 20 or later
- npm

### Development

```bash
npm install
npm run dev
```

Open the local URL shown by Vite in your browser.

### Production Build

```bash
npm run build
```

The production files are generated in `dist/`.

To preview the production build locally:

```bash
npm run preview
```

## GitHub Pages

The repository includes a GitHub Actions workflow that builds and deploys the `main` branch to GitHub Pages.

The published site is available at:

<https://ytmknd.github.io/MetaClean/>

The Pages build uses the `/MetaClean/` base path:

```bash
npm run build:pages
```

In the GitHub repository, open **Settings > Pages** and set **Build and deployment > Source** to **GitHub Actions**. Future pushes to `main` will deploy automatically.

## Testing

The end-to-end test verifies automatic language selection, PNG and PDF metadata removal, before-and-after comparison, and ZIP downloads.

```bash
python scripts/e2e_test.py
```

The test requires Python packages used by the local test environment, including Playwright, Pillow, ReportLab, and pypdf.

## Important Notes

- Always verify processed files before sharing them when privacy is critical.
- Rewriting a PDF may invalidate an existing digital signature.
- Encrypted or malformed PDF files may not be processable.
- Browser memory limits apply when processing large files or large batches.
- Metadata formats vary between applications and devices; uncommon or proprietary metadata may not be detected.

## Technology

- [Vite](https://vite.dev/)
- [exifr](https://github.com/MikeKovarik/exifr)
- [pdf-lib](https://pdf-lib.js.org/)
- [fflate](https://github.com/101arrowz/fflate)

## License

This project is licensed under the [MIT License](./LICENSE).
