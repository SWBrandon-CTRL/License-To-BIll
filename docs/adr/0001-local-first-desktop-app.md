---
status: accepted
---

# Local-First Cross-Platform Desktop App

License to Bill is built as a standalone desktop application (Electron + React/TypeScript) targeting both Windows (`.exe`) and Chromebook/Linux (`.deb`), with all billing data stored locally on each machine and no cloud backend or user accounts. We chose this over a browser-only or cloud-hosted web app because private-practice financial data stays private and offline-capable, zero ongoing hosting costs are incurred, and the app sits natively in the OS launcher with its own icon. Moving data between Windows and a Chromebook uses explicit JSON Backup/Restore files rather than cloud sync.

## Considered Options

- **Standalone local-first desktop app for Windows & Chromebook/Linux (chosen)**: Native desktop/launcher icons, full offline use, private local storage, built-in PDF generation, and portable JSON Backup/Restore between devices.
- **Local web app / PWA**: Lighter packaging, but relies on browser profiles/storage and feels less like a native desktop tool.
- **Cloud-hosted web app**: Enables automatic multi-device sync, but adds hosting, authentication, and third-party data storage overhead unnecessary for a single practitioner.
