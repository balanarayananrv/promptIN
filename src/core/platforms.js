(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Platforms = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PLATFORMS = {
    gemini: {
      id: 'gemini',
      name: 'Gemini',
      url: 'https://gemini.google.com/app',
      hostPatterns: ['https://gemini.google.com/*'],
      supports: {
        text: true,
        image: true,
        pdf: true,
        doc: true,
        sheet: true,
        media: true,
        file: true
      },
      note: 'Supports text, images, PDFs, docs, sheets, audio & video.'
    },
    chatgpt: {
      id: 'chatgpt',
      name: 'ChatGPT',
      url: 'https://chatgpt.com/',
      hostPatterns: ['https://chatgpt.com/*', 'https://chat.openai.com/*'],
      supports: {
        text: true,
        image: true,
        pdf: true,
        doc: true,
        sheet: true,
        media: false,
        file: true
      },
      note: 'Supports text, images, PDFs, docs & spreadsheets (audio/video files not supported).'
    },
    claude: {
      id: 'claude',
      name: 'Claude',
      url: 'https://claude.ai/new',
      hostPatterns: ['https://claude.ai/*'],
      supports: {
        text: true,
        image: true,
        pdf: true,
        doc: true,
        sheet: true,
        media: false,
        file: true
      },
      note: 'Supports text, images, PDFs, docs & CSVs (audio/video files not supported).'
    },
    grok: {
      id: 'grok',
      name: 'Grok',
      url: 'https://grok.com/',
      hostPatterns: ['https://grok.com/*', 'https://x.com/i/grok*'],
      supports: {
        text: true,
        image: true,
        pdf: true,
        doc: true,
        sheet: false,
        media: false,
        file: true
      },
      note: 'Supports text, images, PDFs & docs (spreadsheets/audio/video not supported).'
    },
    text_only: {
      id: 'text_only',
      name: 'Text-Only Mode',
      url: '',
      hostPatterns: [],
      supports: {
        text: true,
        image: false,
        pdf: false,
        doc: false,
        sheet: false,
        media: false,
        file: false
      },
      note: 'Text-only conversation mode — file attachments are disabled.'
    }
  };

  function detectPlatformFromUrl(url) {
    const u = String(url || '').toLowerCase();
    if (u.startsWith('https://gemini.google.com')) return PLATFORMS.gemini;
    if (u.startsWith('https://chatgpt.com') || u.startsWith('https://chat.openai.com')) return PLATFORMS.chatgpt;
    if (u.startsWith('https://claude.ai')) return PLATFORMS.claude;
    if (u.startsWith('https://grok.com') || u.startsWith('https://x.com/i/grok')) return PLATFORMS.grok;
    return null;
  }

  function isAttachmentSupported(platform, mediaKind) {
    const p = platform || PLATFORMS.gemini;
    const kind = mediaKind || 'file';
    if (!p.supports) return true;
    return Boolean(p.supports[kind]);
  }

  return {
    PLATFORMS,
    detectPlatformFromUrl,
    isAttachmentSupported
  };
}));
