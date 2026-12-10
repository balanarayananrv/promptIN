<div align="center">
  <img src="icons/icon128.png" alt="promptIN logo" width="96" height="96" />
  <h1>PromptIN</h1>
  <p><strong>Dynamic Prompt Builder &amp; Smart Attachment Sender for Web Chat Platforms</strong></p>

  <p>
    <a href="https://github.com/balanarayananrv/promptIN#key-features">Features</a>
    ·
    <a href="https://github.com/balanarayananrv/promptIN/releases/latest">Download v1.3.0</a>
    ·
    <a href="#installation">Install Guide</a>
    ·
    <a href="#how-to-write-dynamic-prompts">Syntax Guide</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Chrome-Extension-11141c?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Extension" />
    <img src="https://img.shields.io/badge/Version-1.3.0-f4f6fb?style=flat-square" alt="Version 1.3.0" />
    <img src="https://img.shields.io/badge/License-MIT-11141c?style=flat-square" alt="MIT License" />
  </p>
</div>

---

**promptIN** is a Chrome Side Panel extension that turns any reusable prompt template into a structured, interactive form. Edit your prompt once, fill only the details you need, attach prompt-specific files, and send directly to **Gemini**, **ChatGPT**, **Claude**, or **Grok** — with zero API keys required.

---

## Key Features

- **Dynamic Field Extraction** — Automatically turns placeholders (`- Label: [hint]`, `{{Field}}`, `{{Field | hint}}`, `[Insert ...]`) into clean, compact inputs.
- **Prompt-Driven File Slots** — Detects file requirements directly from your prompt (`{{pdf: Book}}`, `{{image: Reference}}`, or natural phrasing like *"image 1 is reference, image 2 is person"* and *"attached PDF is a book"*) with automatic deduplication.
- **Multi-Platform & Capability-Aware** — Auto-detects your open chat tab (**Gemini**, **ChatGPT**, **Claude**, **Grok**) or switches to **Text-Only Mode**, flagging unsupported file types per platform.
- **Clean Empty-Field Handling** — Fields left blank stay empty in the final prompt instead of sending placeholder hints.
- **Duplicate Field Protection** — Flags duplicate input names immediately in **Edit Prompt** so every submission stays clean.
- **Preset Library** — Save, clone, edit, and switch between custom presets stored locally in Chrome.

---

## Supported Platforms

| Platform | Text | Images | PDF & Docs | Spreadsheets | Audio / Video |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Gemini** (`gemini.google.com`) | Yes | Yes | Yes | Yes | Yes |
| **ChatGPT** (`chatgpt.com`) | Yes | Yes | Yes | Yes | Video |
| **Claude** (`claude.ai`) | Yes | Yes | Yes | Yes | — |
| **Grok** (`grok.com` / `x.com`) | Yes | Yes | Yes | — | — |
| **Text-Only Mode** | Yes | — | — | — | — |

---

## Installation

1. Download the latest release ZIP from [**Releases**](https://github.com/balanarayananrv/promptIN/releases/latest).
2. Extract the archive so `manifest.json` is inside the extracted folder.
3. Open Chrome and go to `chrome://extensions`.
4. Enable **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the extracted folder.
6. Pin **promptIN** from the Chrome Extensions menu and open it beside any supported chat tab.

---

## How to Write Dynamic Prompts

### Text Input Fields
- **Key-value lines:** `- Topic: [Insert Topic, e.g., Product Launch Announcement]`
- **Inline tokens:** `{{Topic}}` or `{{Topic | Enter your topic}}`
- **Action brackets:** `[Insert City]` or `[Target Audience]`

> Each field name must be unique within a prompt. Example placeholders on `e.g.,` lines are preserved automatically.

### Dynamic File Slots
- **Explicit tags:** `{{pdf: Book}}`, `{{image: Style Reference}}`, `[Attach Resume]`
- **Natural phrasing:** `Use image 1 as reference and image 2 as subject`, or `The attached PDF is a book`

For a quick printable guide, see [HOW_TO_USE.txt](HOW_TO_USE.txt).

---

## About & License

**promptIN** — *a charsware build*  
Repository: https://github.com/balanarayananrv/promptIN

Released under the [MIT License](LICENSE).
