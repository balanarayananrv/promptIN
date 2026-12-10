(function () {
  'use strict';

  if (window.__promptInContentLoaded) {
    return;
  }
  window.__promptInContentLoaded = true;

  function getPlatformId() {
    const host = (window.location.hostname || '').toLowerCase();
    if (host.includes('gemini.google.com')) return 'gemini';
    if (host.includes('chatgpt.com') || host.includes('chat.openai.com')) return 'chatgpt';
    if (host.includes('claude.ai')) return 'claude';
    if (host.includes('grok.com') || host.includes('x.com')) return 'grok';
    return 'unknown';
  }

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function findPromptEditor() {
    const platform = getPlatformId();
    const byPlatform = {
      gemini: [
        'rich-textarea div.ql-editor[contenteditable="true"]',
        'div.ql-editor[contenteditable="true"][role="textbox"]',
        'div[role="textbox"][contenteditable="true"]',
        'rich-textarea [contenteditable="true"]'
      ],
      chatgpt: [
        'div#prompt-textarea[contenteditable="true"]',
        'textarea#prompt-textarea',
        'div.ProseMirror[contenteditable="true"]',
        'div[role="textbox"][contenteditable="true"]'
      ],
      claude: [
        'div.ProseMirror[contenteditable="true"]',
        'fieldset div[contenteditable="true"]',
        'div[role="textbox"][contenteditable="true"]'
      ],
      grok: [
        'textarea[aria-label*="Ask" i]',
        'textarea[placeholder*="Ask" i]',
        'div[role="textbox"][contenteditable="true"]',
        'form textarea',
        'textarea'
      ]
    };

    const selectors = [
      ...(byPlatform[platform] || []),
      'div[role="textbox"][contenteditable="true"]',
      'div[contenteditable="true"]',
      'textarea'
    ];

    for (const sel of selectors) {
      const candidates = Array.from(document.querySelectorAll(sel));
      const visible = candidates.find(isVisible);
      if (visible) return visible;
    }
    return null;
  }

  function isNonSendControl(btn) {
    const label = (
      (btn.getAttribute('aria-label') || '') + ' ' +
      (btn.getAttribute('title') || '') + ' ' +
      (btn.getAttribute('mattooltip') || '') + ' ' +
      (btn.getAttribute('data-testid') || '') + ' ' +
      (btn.getAttribute('data-test-id') || '') + ' ' +
      (btn.textContent || '')
    ).toLowerCase();

    return (
      label.includes('stop') ||
      label.includes('microphone') ||
      label.includes('voice') ||
      label.includes('dictate') ||
      label.includes('speech') ||
      label.includes('upload') ||
      label.includes('add file') ||
      label.includes('attach') ||
      label.includes('plus') ||
      label.includes('menu') ||
      label.includes('model') ||
      label.includes('tools') ||
      label.includes('canvas') ||
      label.includes('think') ||
      label.includes('deepsearch') ||
      label.includes('search the web') ||
      label.includes('reason')
    );
  }

  function findSendButton(editor) {
    const platform = getPlatformId();
    const byPlatform = {
      gemini: [
        'button[aria-label*="Send message" i]',
        'button[aria-label="Send" i]',
        'button[data-test-id="send-button"]',
        'button.send-button',
        '.send-button-container button'
      ],
      chatgpt: [
        'button[data-testid="send-button"]',
        'button[aria-label*="Send prompt" i]',
        'button[aria-label*="Send message" i]',
        'form button[type="submit"]'
      ],
      claude: [
        'button[aria-label*="Send message" i]',
        'button[aria-label="Send Message" i]',
        'fieldset button[type="button"]'
      ],
      grok: [
        'button[aria-label*="Submit" i]',
        'button[aria-label*="Send" i]',
        'form button[type="submit"]'
      ]
    };

    const selectors = [
      ...(byPlatform[platform] || []),
      'button[data-testid="send-button"]',
      'button[data-test-id="send-button"]',
      'button[aria-label*="Send" i]',
      'button[aria-label*="Submit" i]',
      'button[type="submit"]'
    ];

    for (const sel of selectors) {
      const candidates = Array.from(document.querySelectorAll(sel));
      for (const btn of candidates) {
        if (!isVisible(btn) || isNonSendControl(btn)) continue;
        return btn;
      }
    }

    const icons = Array.from(document.querySelectorAll('mat-icon, .material-symbols-outlined, .google-symbols'));
    for (const icon of icons) {
      const iconName = (icon.getAttribute('fonticon') || icon.textContent || '').trim().toLowerCase();
      if (iconName !== 'send' && iconName !== 'arrow_upward' && iconName !== 'north') continue;
      const btn = icon.closest('button');
      if (btn && isVisible(btn) && !isNonSendControl(btn)) {
        return btn;
      }
    }

    const composer = editor
      ? editor.closest('input-area-v2, .input-area, fieldset, form, .text-input-field, main') || editor.parentElement?.parentElement
      : null;

    if (composer) {
      const btns = Array.from(composer.querySelectorAll('button')).filter((b) => isVisible(b) && !isNonSendControl(b));
      if (btns.length > 0) {
        btns.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right);
        return btns[0];
      }
    }

    return null;
  }

  function isButtonEnabled(btn) {
    if (!btn) return false;
    if (btn.disabled) return false;
    const ariaDisabled = btn.getAttribute('aria-disabled');
    if (ariaDisabled === 'true') return false;
    return true;
  }

  function setEditorText(editor, text) {
    editor.focus();

    if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
      const proto = editor.tagName === 'TEXTAREA'
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(editor, text);
      } else {
        editor.value = text;
      }
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      editor.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    selection.removeAllRanges();
    selection.addRange(range);

    let inserted = false;
    try {
      document.execCommand('selectAll', false, null);
      inserted = document.execCommand('insertText', false, text);
    } catch (_) {
      inserted = false;
    }

    if (!inserted || !editor.innerText || editor.innerText.trim().length === 0) {
      editor.innerHTML = '';
      const lines = text.split('\n');
      for (const line of lines) {
        const p = document.createElement('p');
        if (line.length === 0) {
          p.appendChild(document.createElement('br'));
        } else {
          p.textContent = line;
        }
        editor.appendChild(p);
      }
      editor.dispatchEvent(new InputEvent('input', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: text
      }));
      editor.dispatchEvent(new Event('change', { bubbles: true }));
    }

    try {
      const endRange = document.createRange();
      endRange.selectNodeContents(editor);
      endRange.collapse(false);
      selection.removeAllRanges();
      selection.addRange(endRange);
    } catch (_) {
    }

    return true;
  }

  function dataUrlToFile(item) {
    const parts = String(item.dataUrl || '').split(',');
    const header = parts[0] || '';
    const base64 = parts[1] || '';
    const mimeMatch = header.match(/data:([^;]+)/);
    const mime = item.type || (mimeMatch ? mimeMatch[1] : 'application/octet-stream');
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], item.name || 'attachment', {
      type: mime,
      lastModified: item.lastModified || Date.now()
    });
  }

  function findComposerFileInput(editor, preferMultiple) {
    const isValid = (el) => {
      const idClass = ((el.id || '') + ' ' + (el.className || '')).toLowerCase();
      if (idClass.includes('avatar') || idClass.includes('profile')) return false;
      if (el.closest('[role="dialog"], mat-dialog-container, aside, nav')) return false;
      return true;
    };
    const pickBest = (list) => {
      const valid = list.filter(isValid);
      if (valid.length === 0) return null;
      if (preferMultiple) {
        return valid.find((el) => el.multiple) || valid[0];
      }
      return valid[0];
    };

    const composer = editor
      ? editor.closest('input-area-v2, .input-area, fieldset, form, main')
      : null;
    if (composer) {
      const match = pickBest(Array.from(composer.querySelectorAll('input[type="file"]')));
      if (match) return { input: match, insideComposer: true };
    }
    const fallback = pickBest(Array.from(document.querySelectorAll('input[type="file"]')));
    return fallback ? { input: fallback, insideComposer: false } : null;
  }

  function findSingleDropTarget(editor) {
    const selectors = [
      '[xap-dropzone]',
      '.dropzone',
      'input-area-v2',
      '.input-area',
      'rich-textarea',
      'fieldset',
      'form'
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return editor || null;
  }

  function countComposerAttachments() {
    return document.querySelectorAll(
      [
        'input-area-v2 img',
        '.input-area img',
        'form img',
        'fieldset img',
        'form [style*="background-image"]',
        '.file-preview-container',
        '[data-test-id*="file"]',
        '[data-testid*="file"]',
        '[data-testid*="attachment"]',
        'button[aria-label*="Remove file" i]',
        'button[aria-label*="Remove image" i]',
        '.uploader-file-preview',
        '.attachment-chip',
        'mat-chip'
      ].join(', ')
    ).length;
  }

  async function attachFilesToComposer(editor, filePayloads) {
    if (!Array.isArray(filePayloads) || filePayloads.length === 0) {
      return { attached: false, count: 0 };
    }

    const dt = new DataTransfer();
    for (const payload of filePayloads) {
      dt.items.add(dataUrlToFile(payload));
    }

    const beforeCount = countComposerAttachments();

    const foundInput = findComposerFileInput(editor, filePayloads.length > 1);
    if (foundInput && foundInput.input) {
      try {
        foundInput.input.files = dt.files;
        foundInput.input.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 850));
        if (foundInput.insideComposer || countComposerAttachments() > beforeCount) {
          return { attached: true, count: dt.files.length };
        }
      } catch (_) {
      }
    }

    const dropTarget = findSingleDropTarget(editor);
    if (dropTarget) {
      try {
        for (const evName of ['dragenter', 'dragover', 'drop']) {
          const ev = new DragEvent(evName, {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt
          });
          dropTarget.dispatchEvent(ev);
        }
        await new Promise((r) => setTimeout(r, 850));
        if (countComposerAttachments() > beforeCount) {
          return { attached: true, count: dt.files.length };
        }
      } catch (_) {
      }
    }

    if (editor && countComposerAttachments() === beforeCount) {
      try {
        editor.focus();
        const pasteEv = new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData: dt
        });
        editor.dispatchEvent(pasteEv);
        await new Promise((r) => setTimeout(r, 650));
        if (countComposerAttachments() > beforeCount) {
          return { attached: true, count: dt.files.length };
        }
      } catch (_) {
      }
    }

    return { attached: false, count: dt.files.length };
  }

  function waitForEnabledSendButton(editor, timeoutMs) {
    return new Promise((resolve) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const btn = findSendButton(editor);
        if (btn && isButtonEnabled(btn)) {
          clearInterval(timer);
          resolve(btn);
          return;
        }
        if (Date.now() - start >= timeoutMs) {
          clearInterval(timer);
          resolve(null);
        }
      }, 90);
    });
  }

  async function handleInjectPrompt(promptText, autoSubmit, files) {
    const platform = getPlatformId();
    const editor = findPromptEditor();
    if (!editor) {
      return {
        ok: false,
        platform,
        error: 'Could not find the chat input box on this page. Reload the AI chat tab and try again.'
      };
    }

    let fileResult = { attached: false, count: 0 };
    if (Array.isArray(files) && files.length > 0) {
      fileResult = await attachFilesToComposer(editor, files);
    }

    setEditorText(editor, promptText);

    if (!autoSubmit) {
      return {
        ok: true,
        platform,
        submitted: false,
        filesAttached: fileResult.attached,
        fileCount: fileResult.count
      };
    }

    const waitBudget = fileResult.count > 0 ? 5000 : 1400;
    const sendBtn = await waitForEnabledSendButton(editor, waitBudget);
    if (sendBtn) {
      sendBtn.click();
      return {
        ok: true,
        platform,
        submitted: true,
        filesAttached: fileResult.attached,
        fileCount: fileResult.count
      };
    }

    editor.focus();
    const enterOpts = {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true
    };
    editor.dispatchEvent(new KeyboardEvent('keydown', enterOpts));
    editor.dispatchEvent(new KeyboardEvent('keyup', enterOpts));

    return {
      ok: true,
      platform,
      submitted: false,
      filesAttached: fileResult.attached,
      fileCount: fileResult.count,
      reason: 'Prompt filled — press Enter if it has not submitted.'
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return;

    if (message.type === 'PING_PLATFORM') {
      const editor = findPromptEditor();
      sendResponse({
        ok: true,
        platform: getPlatformId(),
        ready: Boolean(editor)
      });
      return true;
    }

    if (message.type === 'INJECT_PROMPT') {
      handleInjectPrompt(
        String(message.prompt || ''),
        Boolean(message.autoSubmit),
        message.files || []
      )
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err?.message || 'Injection failed' }));
      return true;
    }
  });
})();
