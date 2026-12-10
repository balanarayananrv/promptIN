(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PromptParser = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const EXPLICIT_FILE_TYPES = new Set([
    'file', 'image', 'img', 'photo', 'pic', 'picture',
    'screenshot', 'pdf', 'doc', 'document', 'attachment',
    'audio', 'video', 'csv', 'sheet', 'spreadsheet'
  ]);

  function normalizeKey(label) {
    return String(label || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'field';
  }

  function toTitleCase(str) {
    return String(str || '')
      .trim()
      .replace(/\s+/g, ' ')
      .split(' ')
      .map(function (w) {
        if (!w) return '';
        if (/^(pdf|csv|ui|seo|id)$/i.test(w)) return w.toUpperCase();
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      })
      .join(' ');
  }

  function inferAcceptFilter(labelOrHint) {
    const s = String(labelOrHint || '').toLowerCase();
    if (/\b(image|img|photo|pic|picture|screenshot|portrait|banner|logo)\b/.test(s)) {
      return 'image/*';
    }
    if (/\bpdf\b/.test(s)) {
      return '.pdf,application/pdf';
    }
    if (/\b(csv|excel|spreadsheet|sheet)\b/.test(s)) {
      return '.csv,.xlsx,.xls,text/csv';
    }
    if (/\b(audio|mp3|wav|voice)\b/.test(s)) {
      return 'audio/*';
    }
    if (/\b(video|mp4|mov|clip)\b/.test(s)) {
      return 'video/*';
    }
    return '';
  }

  function inferAttachmentKind(labelOrHint) {
    const s = String(labelOrHint || '').toLowerCase();
    if (/\b(image|img|photo|pic|picture|screenshot|portrait|banner|logo)\b/.test(s)) return 'image';
    if (/\bpdf\b/.test(s)) return 'pdf';
    if (/\b(csv|excel|spreadsheet|sheet)\b/.test(s)) return 'sheet';
    if (/\b(video|audio)\b/.test(s)) return 'media';
    if (/\b(doc|document|book|resume|cv|txt|text|code)\b/.test(s)) return 'doc';
    return 'file';
  }

  function inferMediaFamily(mediaKind) {
    if (mediaKind === 'pdf' || mediaKind === 'doc') return 'doc_family';
    if (mediaKind === 'image') return 'image_family';
    if (mediaKind === 'sheet') return 'sheet_family';
    if (mediaKind === 'media') return 'media_family';
    return 'generic_family';
  }

  function extractHintAndSample(rawInner) {
    const text = rawInner.trim();
    const egMatch = text.match(/\be\.g\.?,?\s*(.+)$/i);
    if (egMatch) {
      const sampleList = egMatch[1].trim();
      const firstSample = sampleList.split('/')[0].trim();
      return {
        hint: text,
        sample: firstSample
      };
    }
    return {
      hint: text,
      sample: ''
    };
  }

  function deriveLabelFromBracket(rawInner) {
    let text = rawInner.trim();
    const beforeEg = text.split(/\s*,?\s*\be\.g\.?\b/i)[0].trim();
    if (beforeEg) {
      text = beforeEg;
    }
    text = text.replace(/^(?:insert|enter|your|specify|add|provide|attach|upload|drop|select)\s+/i, '').trim();
    return text || rawInner.trim();
  }

  function cleanContextHint(clause) {
    if (!clause) return '';
    let s = clause
      .trim()
      .replace(/^[,:\-–—]+\s*/, '')
      .replace(/^(?:which\s+is|that\s+is|is|are|as|for|to\s+be|shows|contains)\s+/i, '')
      .replace(/^(?:a|an|the|my|our|your)\s+/i, '')
      .trim();

    s = s.split(/(?:\s*,\s*|\s+)(?:and\s+)?(?:(?:image|img|photo|pic|picture|screenshot|figure|file|pdf|document|doc|video|audio|slide)\s*#?\s*\d+|(?:attached|uploaded|provided)\s+(?:pdf|doc|document|image|photo|screenshot|file))/i)[0].trim();
    s = s.split(/\s+(?:and\s+(?:use|make|create|put|replace)|where|so\s+that|then)\b/i)[0].trim();
    s = s.replace(/[.,;:!?]+$/, '').trim();
    if (s.length > 48) {
      s = s.slice(0, 45).trim() + '...';
    }
    if (!s) return '';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function overlapsExisting(spans, start, end) {
    for (let i = 0; i < spans.length; i++) {
      const s = spans[i];
      if (start < s.end && end > s.start) {
        return true;
      }
    }
    return false;
  }

  function isExplicitFileIndicator(label, innerHint) {
    const l = String(label || '').trim().toLowerCase();
    const h = String(innerHint || '').trim().toLowerCase();
    if (/^(?:attach|upload|drop|select\s+file|choose\s+(?:file|image|pdf))\b/.test(h)) {
      return true;
    }
    if (/^(?:image|img|photo|pic|picture|screenshot|pdf|file|attachment)\s*\d*$/.test(l)) {
      return true;
    }
    return false;
  }

  function parsePrompt(template) {
    const text = String(template || '');
    const spans = [];
    const fieldMap = new Map();
    const fields = [];
    const attachMap = new Map();
    const attachments = [];
    const coveredFamilies = new Set();

    function registerTextField(key, label, hint, sample, start, end, raw) {
      if (overlapsExisting(spans, start, end)) return;
      spans.push({ start, end, key, raw, kind: 'text' });

      if (!fieldMap.has(key)) {
        const field = {
          key,
          label: label.trim(),
          hint: (hint || '').trim(),
          sample: (sample || '').trim(),
          count: 1,
          isDuplicate: false
        };
        fieldMap.set(key, field);
        fields.push(field);
      } else {
        const existing = fieldMap.get(key);
        existing.count += 1;
        existing.isDuplicate = true;
        if (!existing.hint && hint) existing.hint = hint.trim();
        if (!existing.sample && sample) existing.sample = sample.trim();
      }
    }

    function registerAttachment(key, label, hint, mediaHint, start, end, raw, isNaturalProse) {
      if (typeof start === 'number' && typeof end === 'number') {
        if (overlapsExisting(spans, start, end)) return;
        spans.push({ start, end, key, raw, kind: 'file' });
      }

      const fullSearch = (label + ' ' + (mediaHint || '') + ' ' + (hint || '')).trim();
      const mediaKind = inferAttachmentKind(fullSearch);
      const family = inferMediaFamily(mediaKind);

      if (!attachMap.has(key)) {
        const slot = {
          key,
          label: label.trim(),
          hint: (hint || '').trim() || 'Upload file',
          accept: inferAcceptFilter(fullSearch),
          mediaKind,
          family,
          explicitSpan: typeof start === 'number',
          count: 1,
          isDuplicate: false
        };
        attachMap.set(key, slot);
        attachments.push(slot);
        coveredFamilies.add(family);
      } else {
        const existing = attachMap.get(key);
        if (!isNaturalProse && typeof start === 'number') {
          existing.count += 1;
          existing.isDuplicate = true;
        }
        if ((!existing.hint || existing.hint === 'Upload file') && hint) {
          existing.hint = hint.trim();
        }
      }
    }

    const mustacheRegex = /\{\{([^{}\n]+?)\}\}/g;
    let match;
    while ((match = mustacheRegex.exec(text)) !== null) {
      const raw = match[0];
      const inner = match[1].trim();
      if (!inner) continue;

      let mainPart = inner;
      let hintPart = '';
      const pipeIdx = inner.indexOf('|');
      if (pipeIdx !== -1) {
        mainPart = inner.slice(0, pipeIdx).trim();
        hintPart = inner.slice(pipeIdx + 1).trim();
      }

      const colonMatch = mainPart.match(/^([a-zA-Z]+)\s*:\s*(.+)$/);
      if (colonMatch && EXPLICIT_FILE_TYPES.has(colonMatch[1].toLowerCase())) {
        const typePrefix = colonMatch[1].toLowerCase();
        const label = colonMatch[2].trim();
        const key = 'file_' + normalizeKey(label);
        registerAttachment(
          key,
          label,
          hintPart || ('Upload ' + typePrefix),
          typePrefix + ' ' + label,
          match.index,
          match.index + raw.length,
          raw,
          false
        );
        continue;
      }

      const extracted = extractHintAndSample(hintPart);
      const key = normalizeKey(mainPart);
      registerTextField(
        key,
        mainPart,
        extracted.hint || ('Enter ' + mainPart),
        extracted.sample,
        match.index,
        match.index + raw.length,
        raw
      );
    }

    const lines = text.split('\n');
    let lineOffset = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      const kvMatch = line.match(/^(\s*(?:[-*•]|\d+[.)])?\s*)([^:\n\[\]{}]{2,64}?)\s*:\s*(\[([^\[\]\n]+)\])\s*$/);
      if (kvMatch) {
        const prefixLen = kvMatch[1].length;
        const label = kvMatch[2].trim();
        const fullBracket = kvMatch[3];
        const inner = kvMatch[4];
        const bracketLocalStart = line.indexOf(fullBracket, prefixLen + kvMatch[2].length);
        if (bracketLocalStart !== -1) {
          const absStart = lineOffset + bracketLocalStart;
          const absEnd = absStart + fullBracket.length;
          const { hint, sample } = extractHintAndSample(inner);

          if (isExplicitFileIndicator(label, inner)) {
            const key = 'file_' + normalizeKey(label);
            registerAttachment(key, label, hint, label + ' ' + inner, absStart, absEnd, fullBracket, false);
          } else {
            const key = normalizeKey(label);
            registerTextField(key, label, hint, sample, absStart, absEnd, fullBracket);
          }
        }
      }

      const bracketRegex = /\[([^\[\]\n]{1,120})\]/g;
      while ((match = bracketRegex.exec(line)) !== null) {
        const raw = match[0];
        const inner = match[1].trim();
        const localStart = match.index;
        const localEnd = localStart + raw.length;
        const absStart = lineOffset + localStart;
        const absEnd = lineOffset + localEnd;

        if (!inner) continue;
        if (line[localEnd] === '(') continue;
        if (overlapsExisting(spans, absStart, absEnd)) continue;

        const isExplicitFileAction = /^(?:attach|upload|drop|select\s+file|choose\s+(?:file|image|pdf))\b/i.test(inner);
        const isExplicitTextAction = /^(?:insert|enter|your|specify|add|provide)\b/i.test(inner);
        const isExampleLine = /\be\.g\.?,/i.test(line) || /^\s*(?:[-*•]\s*)?Title\s+\d+/i.test(line);

        if (!isExplicitFileAction && !isExplicitTextAction && isExampleLine) {
          continue;
        }

        const label = deriveLabelFromBracket(inner);
        const { hint, sample } = extractHintAndSample(inner);

        if (isExplicitFileAction) {
          const key = 'file_' + normalizeKey(label);
          registerAttachment(key, label, hint, inner, absStart, absEnd, raw, false);
        } else {
          const key = normalizeKey(label);
          registerTextField(key, label, hint, sample, absStart, absEnd, raw);
        }
      }

      lineOffset += line.length + 1;
    }

    const numberedRegex = /\b(image|img|photo|picture|pic|screenshot|figure|file|pdf|document|doc|video|audio|slide)\s*#?\s*(\d+)\b/gi;
    while ((match = numberedRegex.exec(text)) !== null) {
      const noun = match[1];
      const num = match[2];
      const afterStart = match.index + match[0].length;
      const sliceAfter = text.slice(afterStart, afterStart + 70);
      const sentencePart = sliceAfter.split(/[\n.;!?]/)[0] || '';
      const label = toTitleCase(noun) + ' ' + num;
      const key = 'file_' + normalizeKey(label);
      const hint = cleanContextHint(sentencePart) || ('Upload ' + label);
      registerAttachment(key, label, hint, noun, null, null, null, true);
    }

    const hasExplicitSlot = attachments.some(function (a) { return a.explicitSpan; });
    const attachedRegex = /\b(?:attached|uploaded|provided)\s+((?:screenshot\/image|image\/screenshot|pdf|document|doc|file|image|photo|picture|screenshot|resume|cv|book|csv|spreadsheet|excel|sheet|presentation|slides|audio|video|chart|diagram))\b/gi;
    while ((match = attachedRegex.exec(text)) !== null) {
      const rawNoun = match[1];
      const mediaKind = inferAttachmentKind(rawNoun);
      const family = inferMediaFamily(mediaKind);

      if (hasExplicitSlot && (coveredFamilies.has(family) || family === 'generic_family')) {
        continue;
      }
      if (coveredFamilies.has(family)) {
        continue;
      }

      const afterStart = match.index + match[0].length;
      const sliceAfter = text.slice(afterStart, afterStart + 70);
      const sentencePart = sliceAfter.split(/[\n.;!?]/)[0] || '';
      const prettyNoun = rawNoun.includes('/')
        ? rawNoun.split('/').map(toTitleCase).join('/')
        : toTitleCase(rawNoun);
      const label = 'Attached ' + prettyNoun;
      const key = 'file_' + normalizeKey(label);
      const hint = cleanContextHint(sentencePart) || ('Upload ' + prettyNoun);
      registerAttachment(key, label, hint, rawNoun, null, null, null, true);
    }

    const errors = [];
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (f.count > 1) {
        errors.push({
          type: 'duplicate_field',
          key: f.key,
          label: f.label,
          count: f.count,
          message: 'Duplicate input field "' + f.label + '" (' + f.count + '×) — remove or rename the duplicate.'
        });
      }
    }
    for (let i = 0; i < attachments.length; i++) {
      const a = attachments[i];
      if (a.count > 1) {
        errors.push({
          type: 'duplicate_file',
          key: a.key,
          label: a.label,
          count: a.count,
          message: 'Duplicate file slot "' + a.label + '" (' + a.count + '×) — keep only one.'
        });
      }
    }

    return { fields, attachments, errors, spans };
  }

  function renderPrompt(template, values, fileValues) {
    const text = String(template || '');
    const parsed = parsePrompt(text);
    const valMap = values || {};
    const fMap = fileValues || {};

    const sortedSpans = parsed.spans.slice().sort(function (a, b) {
      return b.start - a.start;
    });

    let result = text;
    for (let i = 0; i < sortedSpans.length; i++) {
      const span = sortedSpans[i];
      let replacement = '';

      if (span.kind === 'file') {
        const attached = fMap[span.key];
        if (attached && attached.name) {
          replacement = '[Attached: ' + attached.name + ']';
        }
      } else {
        const rawVal = valMap[span.key];
        if (typeof rawVal === 'string' && rawVal.trim().length > 0) {
          replacement = rawVal.trim();
        }
      }

      let before = result.slice(0, span.start);
      let after = result.slice(span.end);

      if (replacement === '') {
        if (after === '' || after[0] === '\n' || after[0] === '\r') {
          before = before.replace(/[ \t]+$/, '');
        } else if (before.endsWith(' ') && (after.startsWith(' ') || /^[,.;!?)]/.test(after))) {
          if (after.startsWith(' ')) {
            after = after.slice(1);
          } else {
            before = before.slice(0, -1);
          }
        }
      }

      result = before + replacement + after;
    }

    return result;
  }

  return {
    parsePrompt,
    renderPrompt,
    normalizeKey
  };
}));
