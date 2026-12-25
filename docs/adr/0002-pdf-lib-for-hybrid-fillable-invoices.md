---
status: accepted
---

# Programmatic PDF Generation with `pdf-lib` for Hybrid Signatures

Exported invoice PDFs are generated programmatically with `pdf-lib` rather than Electron's `webContents.printToPDF()`. Although HTML-to-PDF rendering is simpler for styling, Chromium's `printToPDF()` cannot emit interactive PDF AcroForm fields. Using `pdf-lib` lets a single exported PDF render print-ready signature lines for wet-signing while layering transparent, clickable fillable signature and date fields at exact coordinates for electronic signing—and keeps PDF generation deterministic and unit-testable outside Electron.
