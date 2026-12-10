(function () {
  'use strict';

  const PLATFORM_CAPS = {
    gemini: { name: 'Gemini', supports: { image: true, pdf: true, doc: true, sheet: true, media: true, file: true } },
    chatgpt: { name: 'ChatGPT', supports: { image: true, pdf: true, doc: true, sheet: true, media: false, file: true } },
    claude: { name: 'Claude', supports: { image: true, pdf: true, doc: true, sheet: true, media: false, file: true } },
    grok: { name: 'Grok', supports: { image: true, pdf: true, doc: true, sheet: false, media: false, file: true } },
    text_only: { name: 'Text-Only Mode', supports: { image: false, pdf: false, doc: false, sheet: false, media: false, file: false } }
  };

  const DEMO_PROMPTS = {
    seo: `Write a clear, structured response based on the details below.\n\n### INPUT DETAILS:\n- Topic: [Insert Topic, e.g., Product Launch Announcement]\n- Target Audience: [Insert Audience, e.g., Small business owners]\n- Tone & Style: {{Tone | e.g., Concise, helpful, and professional}}\n\n### INSTRUCTIONS:\nKeep the output practical, accurate, and tailored to the details above.`,
    swap: `Use image 1 as the style and scene reference, and image 2 is the person to change.\n\n### DETAILS:\n- Outfit / Scene Edit: {{Outfit Edit | Keep background from image 1}}\n- Aspect Ratio: {{Aspect Ratio | e.g., 4:5 portrait}}`,
    pdf: `You are a document intelligence assistant. The attached PDF is your primary source of truth.\n\nTarget Section: {{Target Section | Full Document or Chapters 1-3}}\nOutput Format: {{Output Format | Executive summary + action checklist}}\nSource File: {{pdf: Book}}\n\nRespond strictly based on the attached document.`
  };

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
      .map((w) => (/^(pdf|csv|ui|seo|id)$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
      .join(' ');
  }

  function inferKind(s) {
    const t = String(s || '').toLowerCase();
    if (/\b(image|img|photo|pic|picture|screenshot|portrait)\b/.test(t)) return 'image';
    if (/\bpdf\b/.test(t)) return 'pdf';
    if (/\b(csv|excel|spreadsheet|sheet)\b/.test(t)) return 'sheet';
    if (/\b(video|audio)\b/.test(t)) return 'media';
    if (/\b(doc|document|book|resume|cv)\b/.test(t)) return 'doc';
    return 'file';
  }

  function inferFamily(kind) {
    if (kind === 'pdf' || kind === 'doc') return 'doc_family';
    if (kind === 'image') return 'image_family';
    if (kind === 'sheet') return 'sheet_family';
    if (kind === 'media') return 'media_family';
    return 'generic_family';
  }

  function parseDemoPrompt(template) {
    const text = String(template || '');
    const spans = [];
    const fields = [];
    const fieldMap = new Map();
    const attachments = [];
    const attachMap = new Map();
    const coveredFamilies = new Set();

    const overlaps = (start, end) => spans.some((s) => start < s.end && end > s.start);

    function addField(key, label, hint, start, end) {
      if (overlaps(start, end)) return;
      spans.push({ start, end, key, kind: 'text' });
      if (!fieldMap.has(key)) {
        const f = { key, label: label.trim(), hint: hint.trim(), count: 1 };
        fieldMap.set(key, f);
        fields.push(f);
      } else {
        fieldMap.get(key).count += 1;
      }
    }

    function addAttach(key, label, hint, mediaHint, start, end, isProse) {
      if (typeof start === 'number' && typeof end === 'number') {
        if (overlaps(start, end)) return;
        spans.push({ start, end, key, kind: 'file' });
      }
      const mediaKind = inferKind(label + ' ' + mediaHint + ' ' + hint);
      const family = inferFamily(mediaKind);
      if (!attachMap.has(key)) {
        const a = { key, label: label.trim(), hint: hint.trim() || 'Upload file', mediaKind, family, explicitSpan: typeof start === 'number', count: 1 };
        attachMap.set(key, a);
        attachments.push(a);
        coveredFamilies.add(family);
      } else if (!isProse && typeof start === 'number') {
        attachMap.get(key).count += 1;
      }
    }

    const mustacheRegex = /\{\{([^{}\n]+?)\}\}/g;
    let m;
    while ((m = mustacheRegex.exec(text)) !== null) {
      const inner = m[1].trim();
      if (!inner) continue;
      const pipe = inner.indexOf('|');
      const main = pipe !== -1 ? inner.slice(0, pipe).trim() : inner;
      const hint = pipe !== -1 ? inner.slice(pipe + 1).trim() : '';
      const colon = main.match(/^([a-zA-Z]+)\s*:\s*(.+)$/);
      if (colon && EXPLICIT_FILE_TYPES.has(colon[1].toLowerCase())) {
        addAttach('file_' + normalizeKey(colon[2]), colon[2].trim(), hint || ('Upload ' + colon[1]), colon[1], m.index, m.index + m[0].length, false);
      } else {
        addField(normalizeKey(main), main, hint || ('Enter ' + main), m.index, m.index + m[0].length);
      }
    }

    const lines = text.split('\n');
    let offset = 0;
    for (const line of lines) {
      const kv = line.match(/^(\s*(?:[-*•]|\d+[.)])?\s*)([^:\n\[\]{}]{2,64}?)\s*:\s*(\[([^\[\]\n]+)\])\s*$/);
      if (kv) {
        const start = offset + line.indexOf(kv[3]);
        addField(normalizeKey(kv[2]), kv[2].trim(), kv[4].trim(), start, start + kv[3].length);
      }
      offset += line.length + 1;
    }

    const numRegex = /\b(image|img|photo|picture|screenshot|pdf|document|doc|video|audio)\s*#?\s*(\d+)\b/gi;
    while ((m = numRegex.exec(text)) !== null) {
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 55).split(/[\n.;!?]/)[0];
      const hint = after.replace(/^[\s,:\-]+/, '').replace(/^(?:is|as)\s+(?:a|an|the)?\s*/i, '').split(/\s+and\s+/i)[0].trim();
      const label = toTitleCase(m[1]) + ' ' + m[2];
      addAttach('file_' + normalizeKey(label), label, hint || ('Upload ' + label), m[1], null, null, true);
    }

    const hasExplicit = attachments.some((a) => a.explicitSpan);
    const attRegex = /\b(?:attached|uploaded|provided)\s+(pdf|document|doc|file|image|photo|screenshot)\b/gi;
    while ((m = attRegex.exec(text)) !== null) {
      const kind = inferKind(m[1]);
      const fam = inferFamily(kind);
      if ((hasExplicit && (coveredFamilies.has(fam) || fam === 'generic_family')) || coveredFamilies.has(fam)) {
        continue;
      }
      const label = 'Attached ' + toTitleCase(m[1]);
      addAttach('file_' + normalizeKey(label), label, 'Upload ' + m[1], m[1], null, null, true);
    }

    const errors = [];
    for (const f of fields) {
      if (f.count > 1) errors.push(`Duplicate field "${f.label}" (${f.count}×)`);
    }
    for (const a of attachments) {
      if (a.count > 1) errors.push(`Duplicate file slot "${a.label}" (${a.count}×)`);
    }

    return { fields, attachments, errors, spans };
  }

  function renderDemoOutput(template, values, spans) {
    const sorted = spans.slice().sort((a, b) => b.start - a.start);
    let out = template;
    for (const span of sorted) {
      const val = span.kind === 'text' ? (values[span.key] || '').trim() : '';
      let before = out.slice(0, span.start);
      const after = out.slice(span.end);
      if (!val && (after === '' || after[0] === '\n')) {
        before = before.replace(/[ \t]+$/, '');
      }
      out = before + val + after;
    }
    return out;
  }

  const els = {
    presets: document.getElementById('demoPresets'),
    platform: document.getElementById('demoPlatformSelect'),
    input: document.getElementById('demoPromptInput'),
    badge: document.getElementById('demoMetaBadge'),
    errorBox: document.getElementById('demoErrorBox'),
    progress: document.getElementById('demoProgressText'),
    fields: document.getElementById('demoFieldsList'),
    attachWrap: document.getElementById('demoAttachWrap'),
    attachList: document.getElementById('demoAttachList'),
    output: document.getElementById('demoRenderedOutput')
  };

  let values = {};

  function updateDemo() {
    const template = els.input.value;
    const parsed = parseDemoPrompt(template);
    const plat = PLATFORM_CAPS[els.platform.value] || PLATFORM_CAPS.gemini;

    const parts = [];
    if (parsed.fields.length) parts.push(`${parsed.fields.length} fields`);
    if (parsed.attachments.length) parts.push(`${parsed.attachments.length} files`);
    if (parsed.errors.length) parts.push(`${parsed.errors.length} errors`);
    els.badge.textContent = parts.join(' · ') || '0 detected';
    els.badge.classList.toggle('has-error', parsed.errors.length > 0);

    if (parsed.errors.length > 0) {
      els.errorBox.textContent = parsed.errors.join(' | ');
      els.errorBox.classList.remove('hidden');
    } else {
      els.errorBox.classList.add('hidden');
    }

    els.fields.innerHTML = '';
    for (const f of parsed.fields) {
      const row = document.createElement('div');
      row.className = 'demo-field-row';
      const lbl = document.createElement('label');
      lbl.textContent = f.label;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.placeholder = f.hint;
      inp.value = values[f.key] || '';
      inp.addEventListener('input', () => {
        values[f.key] = inp.value;
        refreshProgressAndOutput(template, parsed);
      });
      row.appendChild(lbl);
      row.appendChild(inp);
      els.fields.appendChild(row);
    }

    if (parsed.attachments.length > 0) {
      els.attachWrap.classList.remove('hidden');
      els.attachList.innerHTML = '';
      for (const a of parsed.attachments) {
        const supported = Boolean(plat.supports[a.mediaKind]);
        const slot = document.createElement('div');
        slot.className = 'demo-slot' + (supported ? '' : ' unsupported');
        slot.innerHTML = `<div><strong>${a.label}</strong><small>${a.hint}</small></div><span class="demo-slot-tag">${supported ? a.mediaKind.toUpperCase() : 'Unsupported on ' + plat.name}</span>`;
        els.attachList.appendChild(slot);
      }
    } else {
      els.attachWrap.classList.add('hidden');
    }

    refreshProgressAndOutput(template, parsed);
  }

  function refreshProgressAndOutput(template, parsed) {
    const filled = parsed.fields.filter((f) => (values[f.key] || '').trim().length > 0).length;
    els.progress.textContent = `${filled} / ${parsed.fields.length} filled`;
    els.output.textContent = renderDemoOutput(template, values, parsed.spans);
  }

  els.presets.addEventListener('click', (e) => {
    const btn = e.target.closest('.demo-preset-btn');
    if (!btn) return;
    for (const b of els.presets.querySelectorAll('.demo-preset-btn')) {
      b.classList.toggle('active', b === btn);
    }
    values = {};
    els.input.value = DEMO_PROMPTS[btn.dataset.preset] || DEMO_PROMPTS.seo;
    updateDemo();
  });

  els.input.addEventListener('input', updateDemo);
  els.platform.addEventListener('change', updateDemo);

  els.input.value = DEMO_PROMPTS.seo;
  updateDemo();
})();
