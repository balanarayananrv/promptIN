(function () {
  'use strict';

  const STORAGE_KEY = 'promptInState_v5';
  const MAX_TOTAL_ATTACHMENT_BYTES = 25 * 1024 * 1024;
  const CONTENT_SCRIPT_PATH = 'src/content/injector.js';

  const { PLATFORMS, detectPlatformFromUrl, isAttachmentSupported } = window.Platforms;
  const { parsePrompt, renderPrompt } = window.PromptParser;
  const { DEFAULT_PRESETS } = window.DefaultPresets;

  const els = {
    brandSub: document.getElementById('brandSub'),
    platformDropdown: document.getElementById('platformDropdown'),
    platformTrigger: document.getElementById('platformTrigger'),
    platformMenu: document.getElementById('platformMenu'),
    statusDot: document.getElementById('statusDot'),
    statusText: document.getElementById('statusText'),
    helpToggleBtn: document.getElementById('helpToggleBtn'),
    helpCard: document.getElementById('helpCard'),
    helpCloseBtn: document.getElementById('helpCloseBtn'),
    repoClickGoLink: document.getElementById('repoClickGoLink'),
    presetDropdown: document.getElementById('presetDropdown'),
    presetTrigger: document.getElementById('presetTrigger'),
    presetValueLabel: document.getElementById('presetValueLabel'),
    presetMenu: document.getElementById('presetMenu'),
    newPresetBtn: document.getElementById('newPresetBtn'),
    dupPresetBtn: document.getElementById('dupPresetBtn'),
    delPresetBtn: document.getElementById('delPresetBtn'),
    inlineDialog: document.getElementById('inlineDialog'),
    dialogTitle: document.getElementById('dialogTitle'),
    dialogInput: document.getElementById('dialogInput'),
    dialogCancelBtn: document.getElementById('dialogCancelBtn'),
    dialogConfirmBtn: document.getElementById('dialogConfirmBtn'),
    tabFill: document.getElementById('tabFill'),
    tabEdit: document.getElementById('tabEdit'),
    tabFieldCount: document.getElementById('tabFieldCount'),
    tabErrorCount: document.getElementById('tabErrorCount'),
    fillView: document.getElementById('fillView'),
    editView: document.getElementById('editView'),
    fillFooter: document.getElementById('fillFooter'),
    fillErrorBanner: document.getElementById('fillErrorBanner'),
    fillErrorTitle: document.getElementById('fillErrorTitle'),
    fillErrorList: document.getElementById('fillErrorList'),
    fixErrorsBtn: document.getElementById('fixErrorsBtn'),
    fillProgress: document.getElementById('fillProgress'),
    segmentedTrack: document.getElementById('segmentedTrack'),
    fillSampleBtn: document.getElementById('fillSampleBtn'),
    clearFieldsBtn: document.getElementById('clearFieldsBtn'),
    fieldsContainer: document.getElementById('fieldsContainer'),
    attachSection: document.getElementById('attachSection'),
    attachSectionCount: document.getElementById('attachSectionCount'),
    platformAttachNote: document.getElementById('platformAttachNote'),
    attachmentsContainer: document.getElementById('attachmentsContainer'),
    emptyFieldsMsg: document.getElementById('emptyFieldsMsg'),
    promptPreview: document.getElementById('promptPreview'),
    promptCharCount: document.getElementById('promptCharCount'),
    presetNameInput: document.getElementById('presetNameInput'),
    promptEditor: document.getElementById('promptEditor'),
    editorErrorBanner: document.getElementById('editorErrorBanner'),
    editorErrorTitle: document.getElementById('editorErrorTitle'),
    editorErrorList: document.getElementById('editorErrorList'),
    editorFieldStatus: document.getElementById('editorFieldStatus'),
    detectedChips: document.getElementById('detectedChips'),
    resetDefaultBtn: document.getElementById('resetDefaultBtn'),
    saveState: document.getElementById('saveState'),
    toastMsg: document.getElementById('toastMsg'),
    sendGeminiBtn: document.getElementById('sendGeminiBtn'),
    sendBtnLabel: document.getElementById('sendBtnLabel'),
    fillOnlyBtn: document.getElementById('fillOnlyBtn'),
    copyPromptBtn: document.getElementById('copyPromptBtn')
  };

  let state = {
    presets: [],
    activePresetId: '',
    valuesByPreset: {},
    preferredPlatformId: 'auto'
  };

  let activePlatform = PLATFORMS.gemini;
  let activeTabReady = false;
  let openPlatformTabs = {};

  const filesByPreset = {};
  let pendingDialogAction = null;
  let saveTimer = null;
  let toastTimer = null;

  function clonePresets(list) {
    return list.map((p) => ({ id: p.id, name: p.name, prompt: p.prompt }));
  }

  function getActivePreset() {
    return state.presets.find((p) => p.id === state.activePresetId) || state.presets[0];
  }

  function getActiveValues() {
    const preset = getActivePreset();
    if (!preset) return {};
    if (!state.valuesByPreset[preset.id]) {
      state.valuesByPreset[preset.id] = {};
    }
    return state.valuesByPreset[preset.id];
  }

  function getActiveFiles() {
    const preset = getActivePreset();
    if (!preset) return {};
    if (!filesByPreset[preset.id]) {
      filesByPreset[preset.id] = {};
    }
    return filesByPreset[preset.id];
  }

  async function loadState() {
    return new Promise((resolve) => {
      chrome.storage.local.get([STORAGE_KEY], (res) => {
        const saved = res && res[STORAGE_KEY];

        if (saved && Array.isArray(saved.presets) && saved.presets.length > 0) {
          state = {
            presets: saved.presets,
            activePresetId: saved.activePresetId || saved.presets[0].id,
            valuesByPreset: saved.valuesByPreset || {},
            preferredPlatformId: saved.preferredPlatformId || 'auto'
          };
        } else {
          state = {
            presets: clonePresets(DEFAULT_PRESETS),
            activePresetId: DEFAULT_PRESETS[0].id,
            valuesByPreset: {},
            preferredPlatformId: 'auto'
          };
        }
        resolve();
      });
    });
  }

  function persistState(immediate = false) {
    els.saveState.textContent = 'Saving...';
    if (saveTimer) clearTimeout(saveTimer);
    const delay = immediate ? 0 : 250;
    saveTimer = setTimeout(() => {
      chrome.storage.local.set({ [STORAGE_KEY]: state }, () => {
        els.saveState.textContent = 'Saved';
      });
    }, delay);
  }

  function showToast(message, type = 'success') {
    if (toastTimer) clearTimeout(toastTimer);
    els.toastMsg.textContent = message;
    els.toastMsg.className = 'toast' + (type === 'error' ? ' error' : type === 'warn' ? ' warn' : '');
    toastTimer = setTimeout(() => {
      els.toastMsg.classList.add('hidden');
    }, 3600);
  }

  function autoResizeTextarea(el) {
    const baseHeight = 30;
    if (!el) return;
    if (!el.value) {
      el.style.height = baseHeight + 'px';
      return;
    }
    el.style.height = baseHeight + 'px';
    el.style.height = Math.min(Math.max(el.scrollHeight, baseHeight), 96) + 'px';
  }

  function resizeAllFieldInputs() {
    const inputs = els.fieldsContainer.querySelectorAll('.field-input');
    for (const input of inputs) {
      autoResizeTextarea(input);
    }
  }

  function formatDisplayLabel(label) {
    return String(label || '').replace(/\/(?=\S)/g, '/\u200B');
  }

  function getIconSvgForField(label) {
    const s = String(label || '').toLowerCase();
    if (/property|type|home|house|villa|plot|flat|building|product/.test(s)) {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 10.5L12 3l9 7.5"></path><path d="M5 9.5V20h14V9.5"></path><path d="M9 20v-6h6v6"></path></svg>';
    }
    if (/location|city|area|place|address|zone|region/.test(s)) {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>';
    }
    if (/landmark|road|highway|station|commute|near|surround/.test(s)) {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 19L8 5"></path><path d="M20 19L16 5"></path><line x1="12" y1="6" x2="12" y2="9"></line><line x1="12" y1="12" x2="12" y2="15"></line><line x1="12" y1="18" x2="12" y2="20"></line></svg>';
    }
    if (/audience|buyer|target|customer|user|family|intent/.test(s)) {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>';
    }
    if (/selling|feature|highlight|benefit|point|usp|offer/.test(s)) {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
    }
    if (/price|cost|emi|budget|range|rate|loan|amount/.test(s)) {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><ellipse cx="12" cy="6" rx="8" ry="3"></ellipse><path d="M4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6"></path><path d="M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"></path></svg>';
    }
    if (/language|tone|style|voice|format|ratio/.test(s)) {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>';
    }
    return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>';
  }

  function getIconSvgForAttachment(mediaKind) {
    if (mediaKind === 'image') {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>';
    }
    if (mediaKind === 'pdf' || mediaKind === 'doc') {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';
    }
    return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>';
  }

  function closeAllMenus() {
    els.presetMenu.classList.add('hidden');
    els.presetTrigger.setAttribute('aria-expanded', 'false');
    els.platformMenu.classList.add('hidden');
    els.platformTrigger.setAttribute('aria-expanded', 'false');
  }

  function renderPresetMenu() {
    const active = getActivePreset();
    els.presetValueLabel.textContent = active ? active.name : 'Select preset';
    els.delPresetBtn.disabled = state.presets.length <= 1;

    els.presetMenu.innerHTML = '';
    for (const preset of state.presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'custom-option' + (preset.id === state.activePresetId ? ' selected' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(preset.id === state.activePresetId));

      const main = document.createElement('div');
      main.className = 'option-main';
      const title = document.createElement('div');
      title.className = 'option-title';
      title.textContent = preset.name;
      main.appendChild(title);

      btn.appendChild(main);

      if (preset.id === state.activePresetId) {
        const check = document.createElement('span');
        check.className = 'option-check';
        check.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="20 6 9 17 4 12"></polyline></svg>';
        btn.appendChild(check);
      }

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.activePresetId = preset.id;
        persistState(true);
        closeAllMenus();
        renderPresetMenu();
        renderFillView();
        renderEditView();
      });

      els.presetMenu.appendChild(btn);
    }
  }

  function renderPlatformMenu() {
    els.platformMenu.innerHTML = '';
    const ordered = ['gemini', 'chatgpt', 'claude', 'grok', 'text_only'];

    for (const pid of ordered) {
      const plat = PLATFORMS[pid];
      const isSelected = activePlatform && activePlatform.id === pid;
      const isOpen = Boolean(openPlatformTabs[pid]);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'custom-option' + (isSelected ? ' selected' : '');
      btn.setAttribute('role', 'option');

      const main = document.createElement('div');
      main.className = 'option-main';

      const title = document.createElement('div');
      title.className = 'option-title';
      title.textContent = plat.name;

      const sub = document.createElement('div');
      sub.className = 'option-sub';
      sub.textContent = pid === 'text_only'
        ? 'No file attachments'
        : (plat.supports.media ? 'Text, Images, PDF, Audio/Video' : plat.supports.sheet ? 'Text, Images, PDF, Sheets' : 'Text, Images, PDF, Docs');

      main.appendChild(title);
      main.appendChild(sub);

      const badge = document.createElement('span');
      if (pid === 'text_only') {
        badge.className = 'option-pill open-link';
        badge.textContent = isSelected ? 'Active' : 'Mode';
      } else if (isOpen) {
        badge.className = 'option-pill';
        badge.textContent = 'Open';
      } else {
        badge.className = 'option-pill open-link';
        badge.textContent = 'Launch';
      }

      btn.appendChild(main);
      btn.appendChild(badge);

      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        closeAllMenus();
        if (pid === 'text_only') {
          state.preferredPlatformId = 'text_only';
          persistState(true);
          activePlatform = PLATFORMS.text_only;
          activeTabReady = true;
          updatePlatformUI();
          renderFillView();
          return;
        }

        state.preferredPlatformId = pid;
        persistState(true);

        const existingTab = openPlatformTabs[pid];
        if (existingTab) {
          await chrome.tabs.update(existingTab.id, { active: true });
        } else if (plat.url) {
          await chrome.tabs.create({ url: plat.url, active: true });
        }
        await refreshPlatformStatus();
        renderFillView();
      });

      els.platformMenu.appendChild(btn);
    }
  }

  function updatePlatformUI() {
    const plat = activePlatform || PLATFORMS.gemini;
    const isTextOnly = plat.id === 'text_only';
    const hasOpenTab = Boolean(openPlatformTabs[plat.id]);

    els.statusDot.classList.toggle('connected', isTextOnly || (hasOpenTab && activeTabReady));

    if (isTextOnly) {
      els.statusText.textContent = 'Text-Only';
      els.brandSub.textContent = 'Text-only conversation mode';
      els.sendBtnLabel.textContent = 'Copy Prompt';
      els.fillOnlyBtn.classList.add('hidden');
    } else {
      els.statusText.textContent = hasOpenTab
        ? (activeTabReady ? `${plat.name} Ready` : `${plat.name} Loading`)
        : `Open ${plat.name}`;
      els.brandSub.textContent = `Connected target: ${plat.name}`;
      els.sendBtnLabel.textContent = `Send to ${plat.name}`;
      els.fillOnlyBtn.classList.remove('hidden');
    }

    renderPlatformMenu();
  }

  async function sendMessageWithAutoInject(tabId, payload) {
    try {
      return await chrome.tabs.sendMessage(tabId, payload);
    } catch (_err) {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: [CONTENT_SCRIPT_PATH]
      });
      return await chrome.tabs.sendMessage(tabId, payload);
    }
  }

  async function refreshPlatformStatus() {
    try {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      openPlatformTabs = {};
      let activeTabPlatform = null;

      for (const tab of tabs) {
        const detected = detectPlatformFromUrl(tab.url);
        if (detected) {
          if (!openPlatformTabs[detected.id] || tab.active) {
            openPlatformTabs[detected.id] = tab;
          }
          if (tab.active) {
            activeTabPlatform = detected;
          }
        }
      }

      if (state.preferredPlatformId === 'text_only') {
        activePlatform = PLATFORMS.text_only;
        activeTabReady = true;
        updatePlatformUI();
        return;
      }

      if (activeTabPlatform) {
        activePlatform = activeTabPlatform;
        state.preferredPlatformId = activeTabPlatform.id;
      } else if (state.preferredPlatformId !== 'auto' && PLATFORMS[state.preferredPlatformId]) {
        activePlatform = PLATFORMS[state.preferredPlatformId];
      } else {
        const firstOpenId = Object.keys(openPlatformTabs)[0];
        activePlatform = firstOpenId ? PLATFORMS[firstOpenId] : PLATFORMS.gemini;
      }

      const targetTab = openPlatformTabs[activePlatform.id];
      if (targetTab) {
        try {
          const ping = await sendMessageWithAutoInject(targetTab.id, { type: 'PING_PLATFORM' });
          activeTabReady = Boolean(ping && ping.ready);
        } catch (_) {
          activeTabReady = false;
        }
      } else {
        activeTabReady = false;
      }

      updatePlatformUI();
    } catch (_) {
      updatePlatformUI();
    }
  }

  function renderSegmentedProgress(totalCount, filledCount) {
    els.segmentedTrack.innerHTML = '';
    for (let i = 0; i < totalCount; i++) {
      const seg = document.createElement('span');
      seg.className = 'seg-bar' + (i < filledCount ? ' filled' : '');
      els.segmentedTrack.appendChild(seg);
    }
  }

  function renderErrorsState(parsed) {
    const errors = parsed.errors || [];
    const errCount = errors.length;

    els.tabErrorCount.textContent = String(errCount);
    els.tabErrorCount.classList.toggle('hidden', errCount === 0);

    if (errCount > 0) {
      els.editorErrorBanner.classList.remove('hidden');
      els.editorErrorTitle.textContent = `${errCount} Duplicate Field ${errCount === 1 ? 'Error' : 'Errors'} — not allowed`;
      els.editorErrorList.innerHTML = '';
      for (const err of errors) {
        const li = document.createElement('li');
        li.textContent = err.message;
        els.editorErrorList.appendChild(li);
      }

      els.fillErrorBanner.classList.remove('hidden');
      els.fillErrorTitle.textContent = `${errCount} Duplicate ${errCount === 1 ? 'Field' : 'Fields'} in Prompt`;
      els.fillErrorList.innerHTML = '';
      for (const err of errors) {
        const li = document.createElement('li');
        li.textContent = err.message;
        els.fillErrorList.appendChild(li);
      }
    } else {
      els.editorErrorBanner.classList.add('hidden');
      els.fillErrorBanner.classList.add('hidden');
    }

    els.sendGeminiBtn.disabled = errCount > 0;
    els.fillOnlyBtn.disabled = errCount > 0;
  }

  function renderPreviewAndProgress(preset, parsed) {
    const { fields, attachments } = parsed;
    const values = getActiveValues();
    const fileValues = getActiveFiles();
    const plat = activePlatform || PLATFORMS.gemini;

    const supportedAttachments = attachments.filter((a) => isAttachmentSupported(plat, a.mediaKind));
    const filledFields = fields.filter((f) => (values[f.key] || '').trim().length > 0).length;
    const attachedCount = supportedAttachments.filter((a) => Boolean(fileValues[a.key])).length;

    const totalRequirements = fields.length + supportedAttachments.length;
    const totalDone = filledFields + attachedCount;

    if (supportedAttachments.length > 0 && fields.length > 0) {
      els.fillProgress.textContent = `${filledFields}/${fields.length} fields · ${attachedCount}/${supportedAttachments.length} files`;
    } else if (supportedAttachments.length > 0) {
      els.fillProgress.textContent = `${attachedCount} / ${supportedAttachments.length} files`;
    } else {
      els.fillProgress.textContent = `${filledFields} / ${fields.length} filled`;
    }

    els.tabFieldCount.textContent = String(fields.length + attachments.length);
    renderSegmentedProgress(totalRequirements, totalDone);

    const hasSamples = fields.some((f) => Boolean(f.sample));
    els.fillSampleBtn.classList.toggle('hidden', !hasSamples);

    const activeSupportedFiles = {};
    for (const slot of supportedAttachments) {
      if (fileValues[slot.key]) {
        activeSupportedFiles[slot.key] = fileValues[slot.key];
      }
    }

    const finalText = renderPrompt(preset.prompt, values, activeSupportedFiles);
    els.promptPreview.textContent = finalText;
    els.promptCharCount.textContent = `${finalText.length} chars`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function getFileExtension(name) {
    const parts = String(name || '').split('.');
    if (parts.length > 1) return parts.pop().slice(0, 5);
    return 'FILE';
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
      reader.readAsDataURL(file);
    });
  }

  async function assignFileToSlot(preset, parsed, slot, file) {
    if (!file) return;
    const fileValues = getActiveFiles();
    const currentTotal = Object.entries(fileValues).reduce((sum, [k, f]) => {
      if (k === slot.key || !f) return sum;
      return sum + (f.size || 0);
    }, 0);

    if (currentTotal + file.size > MAX_TOTAL_ATTACHMENT_BYTES) {
      showToast('Total attached files exceed 25 MB limit.', 'warn');
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      fileValues[slot.key] = {
        slotKey: slot.key,
        slotLabel: slot.label,
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: file.size,
        lastModified: file.lastModified || Date.now(),
        dataUrl
      };
      renderAttachmentsSection(preset, parsed);
      renderPreviewAndProgress(preset, parsed);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderAttachmentsSection(preset, parsed) {
    const { attachments } = parsed;
    if (attachments.length === 0) {
      els.attachSection.classList.add('hidden');
      els.attachmentsContainer.innerHTML = '';
      return;
    }

    const plat = activePlatform || PLATFORMS.gemini;
    const fileValues = getActiveFiles();
    const unsupportedSlots = attachments.filter((a) => !isAttachmentSupported(plat, a.mediaKind));
    const supportedSlots = attachments.filter((a) => isAttachmentSupported(plat, a.mediaKind));
    const attachedCount = supportedSlots.filter((a) => Boolean(fileValues[a.key])).length;

    els.attachSection.classList.remove('hidden');
    els.attachSectionCount.textContent = `${attachedCount} / ${supportedSlots.length} attached`;

    if (plat.id === 'text_only') {
      els.platformAttachNote.textContent = `${plat.name}: text-only conversation — file uploads are disabled.`;
      els.platformAttachNote.classList.remove('hidden');
    } else if (unsupportedSlots.length > 0) {
      els.platformAttachNote.textContent = `${plat.name} does not accept ${unsupportedSlots.map((s) => s.label).join(', ')} (${plat.note})`;
      els.platformAttachNote.classList.remove('hidden');
    } else {
      els.platformAttachNote.classList.add('hidden');
    }

    els.attachmentsContainer.innerHTML = '';

    for (const slot of attachments) {
      const supported = isAttachmentSupported(plat, slot.mediaKind);
      const attached = supported ? fileValues[slot.key] : null;
      const card = document.createElement('div');
      card.className = 'attach-slot-card' + (attached ? ' has-file' : '') + (!supported ? ' unsupported' : '');

      const info = document.createElement('div');
      info.className = 'slot-info';

      const iconBox = document.createElement('span');
      iconBox.className = 'field-icon-box';
      iconBox.innerHTML = getIconSvgForAttachment(slot.mediaKind);

      const textWrap = document.createElement('div');
      textWrap.className = 'slot-text';

      const title = document.createElement('div');
      title.className = 'slot-label';
      title.textContent = slot.label;

      if (!supported) {
        const warnPill = document.createElement('span');
        warnPill.className = 'slot-warn-pill';
        warnPill.textContent = plat.id === 'text_only' ? 'Text-only' : `Unsupported on ${plat.name}`;
        title.appendChild(warnPill);
      }

      textWrap.appendChild(title);

      if (attached) {
        const pill = document.createElement('div');
        pill.className = 'slot-file-pill';

        if (attached.type && attached.type.startsWith('image/') && attached.dataUrl) {
          const thumb = document.createElement('img');
          thumb.className = 'slot-thumb';
          thumb.src = attached.dataUrl;
          thumb.alt = attached.name;
          pill.appendChild(thumb);
        } else {
          const ext = document.createElement('span');
          ext.className = 'file-ext';
          ext.textContent = getFileExtension(attached.name);
          pill.appendChild(ext);
        }

        const fname = document.createElement('span');
        fname.className = 'file-name';
        fname.textContent = attached.name;
        fname.title = attached.name;

        const fsize = document.createElement('span');
        fsize.className = 'file-size';
        fsize.textContent = formatBytes(attached.size);

        pill.appendChild(fname);
        pill.appendChild(fsize);
        textWrap.appendChild(pill);
      } else {
        const hint = document.createElement('div');
        hint.className = 'slot-hint';
        hint.textContent = slot.hint;
        hint.title = slot.hint;
        textWrap.appendChild(hint);
      }

      info.appendChild(iconBox);
      info.appendChild(textWrap);

      const actions = document.createElement('div');
      actions.className = 'slot-actions';

      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.hidden = true;
      if (slot.accept) fileInput.accept = slot.accept;

      fileInput.addEventListener('change', () => {
        if (fileInput.files && fileInput.files[0]) {
          assignFileToSlot(preset, parsed, slot, fileInput.files[0]);
          fileInput.value = '';
        }
      });

      const uploadBtn = document.createElement('button');
      uploadBtn.type = 'button';
      uploadBtn.className = 'chip-action-btn' + (attached ? '' : ' strong');
      uploadBtn.textContent = attached ? 'Replace' : '+ Upload';
      uploadBtn.disabled = !supported;
      uploadBtn.addEventListener('click', () => fileInput.click());

      actions.appendChild(fileInput);
      actions.appendChild(uploadBtn);

      if (attached) {
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'slot-remove-btn';
        removeBtn.textContent = '×';
        removeBtn.title = 'Remove file';
        removeBtn.addEventListener('click', () => {
          delete fileValues[slot.key];
          renderAttachmentsSection(preset, parsed);
          renderPreviewAndProgress(preset, parsed);
        });
        actions.appendChild(removeBtn);
      }

      if (supported) {
        ['dragenter', 'dragover'].forEach((evName) => {
          card.addEventListener(evName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            card.classList.add('drag-over');
          });
        });
        ['dragleave', 'drop'].forEach((evName) => {
          card.addEventListener(evName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            card.classList.remove('drag-over');
          });
        });
        card.addEventListener('drop', (e) => {
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
            assignFileToSlot(preset, parsed, slot, e.dataTransfer.files[0]);
          }
        });
      }

      card.appendChild(info);
      card.appendChild(actions);
      els.attachmentsContainer.appendChild(card);
    }
  }

  function renderFillView() {
    const preset = getActivePreset();
    if (!preset) return;

    const parsed = parsePrompt(preset.prompt);
    const { fields, attachments } = parsed;
    const values = getActiveValues();

    renderErrorsState(parsed);
    els.fieldsContainer.innerHTML = '';

    if (fields.length === 0 && attachments.length === 0) {
      els.emptyFieldsMsg.classList.remove('hidden');
    } else {
      els.emptyFieldsMsg.classList.add('hidden');
    }

    for (const field of fields) {
      const card = document.createElement('div');
      card.className = 'field-card' + (field.isDuplicate ? ' is-duplicate' : '');

      const left = document.createElement('div');
      left.className = 'field-left';

      const iconBox = document.createElement('span');
      iconBox.className = 'field-icon-box';
      iconBox.innerHTML = getIconSvgForField(field.label);

      const label = document.createElement('label');
      label.className = 'field-label';
      label.textContent = formatDisplayLabel(field.label);
      label.htmlFor = `field_${field.key}`;

      left.appendChild(iconBox);
      left.appendChild(label);

      const inputWrap = document.createElement('div');
      inputWrap.className = 'field-input-wrap';

      const input = document.createElement('textarea');
      input.id = `field_${field.key}`;
      input.className = 'field-input';
      input.rows = 1;
      input.placeholder = field.hint || `Enter ${field.label}`;
      input.value = values[field.key] || '';

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'clear-one-btn';
      clearBtn.textContent = '×';
      clearBtn.title = 'Clear field';
      clearBtn.classList.toggle('hidden', !input.value);

      input.addEventListener('input', () => {
        values[field.key] = input.value;
        clearBtn.classList.toggle('hidden', !input.value);
        autoResizeTextarea(input);
        renderPreviewAndProgress(preset, parsed);
        persistState();
      });

      clearBtn.addEventListener('click', () => {
        input.value = '';
        values[field.key] = '';
        clearBtn.classList.add('hidden');
        autoResizeTextarea(input);
        renderPreviewAndProgress(preset, parsed);
        persistState();
        input.focus();
      });

      inputWrap.appendChild(input);
      inputWrap.appendChild(clearBtn);

      card.appendChild(left);
      card.appendChild(inputWrap);
      els.fieldsContainer.appendChild(card);
      requestAnimationFrame(() => autoResizeTextarea(input));
    }

    renderAttachmentsSection(preset, parsed);
    renderPreviewAndProgress(preset, parsed);
  }

  function renderEditorMeta(promptText) {
    const parsed = parsePrompt(promptText);
    const { fields, attachments, errors } = parsed;

    renderErrorsState(parsed);

    const parts = [];
    if (fields.length > 0) parts.push(`${fields.length} ${fields.length === 1 ? 'field' : 'fields'}`);
    if (attachments.length > 0) parts.push(`${attachments.length} ${attachments.length === 1 ? 'file' : 'files'}`);
    if (errors.length > 0) parts.push(`${errors.length} ${errors.length === 1 ? 'error' : 'errors'}`);

    els.editorFieldStatus.textContent = parts.length > 0 ? parts.join(' · ') : '0 detected';
    els.editorFieldStatus.classList.toggle('has-error', errors.length > 0);
    els.tabFieldCount.textContent = String(fields.length + attachments.length);

    els.detectedChips.innerHTML = '';
    for (const f of fields) {
      const chip = document.createElement('span');
      chip.className = 'field-chip' + (f.isDuplicate ? ' is-error' : '');
      chip.textContent = f.isDuplicate ? `${f.label} (×${f.count})` : f.label;
      els.detectedChips.appendChild(chip);
    }
    for (const a of attachments) {
      const chip = document.createElement('span');
      chip.className = 'field-chip is-file' + (a.isDuplicate ? ' is-error' : '');
      chip.textContent = a.isDuplicate ? `📎 ${a.label} (×${a.count})` : `📎 ${a.label}`;
      chip.title = a.hint;
      els.detectedChips.appendChild(chip);
    }
  }

  function renderEditView() {
    const preset = getActivePreset();
    if (!preset) return;

    els.presetNameInput.value = preset.name;
    els.promptEditor.value = preset.prompt;
    const hasDefault = DEFAULT_PRESETS.some((d) => d.id === preset.id);
    els.resetDefaultBtn.classList.toggle('hidden', !hasDefault);
    renderEditorMeta(preset.prompt);
  }

  function switchTab(mode) {
    const isFill = mode === 'fill';
    els.tabFill.classList.toggle('active', isFill);
    els.tabEdit.classList.toggle('active', !isFill);
    els.tabFill.setAttribute('aria-selected', String(isFill));
    els.tabEdit.setAttribute('aria-selected', String(!isFill));

    els.fillView.classList.toggle('hidden', !isFill);
    els.fillFooter.classList.toggle('hidden', !isFill);
    els.editView.classList.toggle('hidden', isFill);

    if (isFill) {
      renderFillView();
    } else {
      renderEditView();
    }
  }

  function openDialog(mode) {
    pendingDialogAction = mode;
    if (mode === 'new') {
      els.dialogTitle.textContent = 'Create New Prompt Preset';
      els.dialogInput.classList.remove('hidden');
      els.dialogInput.value = '';
      els.dialogConfirmBtn.textContent = 'Create';
      els.inlineDialog.classList.remove('hidden');
      els.dialogInput.focus();
    } else if (mode === 'delete') {
      const preset = getActivePreset();
      els.dialogTitle.textContent = `Delete "${preset.name}"?`;
      els.dialogInput.classList.add('hidden');
      els.dialogConfirmBtn.textContent = 'Delete';
      els.inlineDialog.classList.remove('hidden');
    }
  }

  function closeDialog() {
    pendingDialogAction = null;
    els.inlineDialog.classList.add('hidden');
  }

  function confirmDialog() {
    if (pendingDialogAction === 'new') {
      const name = els.dialogInput.value.trim() || `Custom Prompt ${state.presets.length + 1}`;
      const newPreset = {
        id: 'custom_' + Date.now(),
        name,
        prompt: `Act as an expert assistant.\n\n### INPUT DETAILS:\n- Topic: [Insert Topic, e.g., Product Launch]\n- Target Audience: [Insert Audience]\n- Key Points: {{Key Points | Main highlights}}\n\n### INSTRUCTIONS:\nProvide a clear, actionable output based on the details above.`
      };
      state.presets.push(newPreset);
      state.activePresetId = newPreset.id;
      persistState(true);
      renderPresetMenu();
      renderFillView();
      renderEditView();
      switchTab('edit');
      closeDialog();
    } else if (pendingDialogAction === 'delete') {
      if (state.presets.length <= 1) {
        closeDialog();
        return;
      }
      const deletedId = state.activePresetId;
      state.presets = state.presets.filter((p) => p.id !== deletedId);
      delete state.valuesByPreset[deletedId];
      delete filesByPreset[deletedId];
      state.activePresetId = state.presets[0].id;
      persistState(true);
      renderPresetMenu();
      renderFillView();
      renderEditView();
      closeDialog();
    }
  }

  async function dispatchToPlatform(autoSubmit) {
    const preset = getActivePreset();
    if (!preset) return;

    const parsed = parsePrompt(preset.prompt);
    if (parsed.errors.length > 0) {
      showToast('Fix duplicate input fields in Edit Prompt first.', 'error');
      return;
    }

    const plat = activePlatform || PLATFORMS.gemini;
    const values = getActiveValues();
    const fileValues = getActiveFiles();
    const supportedSlots = parsed.attachments.filter((a) => isAttachmentSupported(plat, a.mediaKind));

    const activeSupportedFiles = {};
    const orderedFiles = [];
    for (const slot of supportedSlots) {
      const f = fileValues[slot.key];
      if (f) {
        activeSupportedFiles[slot.key] = f;
        orderedFiles.push({
          name: f.name,
          type: f.type,
          lastModified: f.lastModified,
          dataUrl: f.dataUrl
        });
      }
    }

    const finalPrompt = renderPrompt(preset.prompt, values, activeSupportedFiles);

    if (plat.id === 'text_only') {
      try {
        await navigator.clipboard.writeText(finalPrompt);
        showToast('Copied text-only prompt to clipboard!', 'success');
      } catch (_) {
        showToast('Clipboard copy failed.', 'error');
      }
      return;
    }

    els.sendGeminiBtn.disabled = true;
    els.fillOnlyBtn.disabled = true;

    try {
      const tab = openPlatformTabs[plat.id];
      if (!tab) {
        if (plat.url) {
          await chrome.tabs.create({ url: plat.url, active: true });
          showToast(`Opened ${plat.name} in a new tab. Click Send once it loads.`, 'warn');
        }
        return;
      }

      if (!tab.active) {
        await chrome.tabs.update(tab.id, { active: true });
      }

      const res = await sendMessageWithAutoInject(tab.id, {
        type: 'INJECT_PROMPT',
        prompt: finalPrompt,
        autoSubmit,
        files: orderedFiles
      });

      if (!res || !res.ok) {
        showToast(res?.error || `Could not insert prompt into ${plat.name}.`, 'error');
        return;
      }

      const fileNote = orderedFiles.length > 0
        ? (res.filesAttached ? ` + ${orderedFiles.length} file(s)` : ` (drag files to ${plat.name} if upload blocked)`)
        : '';

      if (autoSubmit && res.submitted) {
        showToast(`Sent to ${plat.name}${fileNote}!`, 'success');
      } else if (autoSubmit && !res.submitted) {
        showToast(res.reason || `Filled in ${plat.name}${fileNote} — press Enter to send.`, 'warn');
      } else {
        showToast(`Prompt filled in ${plat.name}${fileNote}.`, 'success');
      }

      refreshPlatformStatus();
    } catch (err) {
      showToast(err?.message || `Failed to communicate with ${plat.name} tab.`, 'error');
    } finally {
      const latestParsed = parsePrompt(preset.prompt);
      const hasErr = latestParsed.errors.length > 0;
      els.sendGeminiBtn.disabled = hasErr;
      els.fillOnlyBtn.disabled = hasErr;
    }
  }

  function bindEvents() {
    els.platformTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = els.platformMenu.classList.contains('hidden');
      closeAllMenus();
      if (willOpen) {
        els.platformMenu.classList.remove('hidden');
        els.platformTrigger.setAttribute('aria-expanded', 'true');
      }
    });

    els.presetTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = els.presetMenu.classList.contains('hidden');
      closeAllMenus();
      if (willOpen) {
        els.presetMenu.classList.remove('hidden');
        els.presetTrigger.setAttribute('aria-expanded', 'true');
      }
    });

    document.addEventListener('click', () => closeAllMenus());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllMenus();
    });

    els.helpToggleBtn.addEventListener('click', () => {
      els.helpCard.classList.toggle('hidden');
    });

    els.helpCloseBtn.addEventListener('click', () => {
      els.helpCard.classList.add('hidden');
    });

    if (els.repoClickGoLink) {
      els.repoClickGoLink.addEventListener('click', (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: els.repoClickGoLink.href, active: true });
      });
    }

    els.fixErrorsBtn.addEventListener('click', () => switchTab('edit'));

    els.newPresetBtn.addEventListener('click', () => openDialog('new'));
    els.delPresetBtn.addEventListener('click', () => openDialog('delete'));

    els.dupPresetBtn.addEventListener('click', () => {
      const current = getActivePreset();
      if (!current) return;
      const copy = {
        id: 'custom_' + Date.now(),
        name: `${current.name} (Copy)`,
        prompt: current.prompt
      };
      state.presets.push(copy);
      state.activePresetId = copy.id;
      persistState(true);
      renderPresetMenu();
      renderFillView();
      renderEditView();
      showToast('Cloned prompt preset.', 'success');
    });

    els.dialogCancelBtn.addEventListener('click', closeDialog);
    els.dialogConfirmBtn.addEventListener('click', confirmDialog);
    els.dialogInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') confirmDialog();
      if (e.key === 'Escape') closeDialog();
    });

    els.tabFill.addEventListener('click', () => switchTab('fill'));
    els.tabEdit.addEventListener('click', () => switchTab('edit'));

    els.fillSampleBtn.addEventListener('click', () => {
      const preset = getActivePreset();
      if (!preset) return;
      const { fields } = parsePrompt(preset.prompt);
      const values = getActiveValues();
      for (const f of fields) {
        if (f.sample) {
          values[f.key] = f.sample;
        }
      }
      persistState(true);
      renderFillView();
    });

    els.clearFieldsBtn.addEventListener('click', () => {
      const preset = getActivePreset();
      if (!preset) return;
      state.valuesByPreset[preset.id] = {};
      filesByPreset[preset.id] = {};
      persistState(true);
      renderFillView();
    });

    els.presetNameInput.addEventListener('input', () => {
      const preset = getActivePreset();
      if (!preset) return;
      preset.name = els.presetNameInput.value || 'Untitled Preset';
      renderPresetMenu();
      persistState();
    });

    els.promptEditor.addEventListener('input', () => {
      const preset = getActivePreset();
      if (!preset) return;
      preset.prompt = els.promptEditor.value;
      renderEditorMeta(preset.prompt);
      persistState();
    });

    els.resetDefaultBtn.addEventListener('click', () => {
      const preset = getActivePreset();
      if (!preset) return;
      const def = DEFAULT_PRESETS.find((d) => d.id === preset.id);
      if (!def) return;
      preset.name = def.name;
      preset.prompt = def.prompt;
      persistState(true);
      renderPresetMenu();
      renderEditView();
      renderFillView();
    });

    els.sendGeminiBtn.addEventListener('click', () => dispatchToPlatform(true));
    els.fillOnlyBtn.addEventListener('click', () => dispatchToPlatform(false));

    els.copyPromptBtn.addEventListener('click', async () => {
      const preset = getActivePreset();
      if (!preset) return;
      const parsed = parsePrompt(preset.prompt);
      const plat = activePlatform || PLATFORMS.gemini;
      const fileValues = getActiveFiles();
      const supportedFiles = {};
      for (const s of parsed.attachments) {
        if (isAttachmentSupported(plat, s.mediaKind) && fileValues[s.key]) {
          supportedFiles[s.key] = fileValues[s.key];
        }
      }
      const text = renderPrompt(preset.prompt, getActiveValues(), supportedFiles);
      try {
        await navigator.clipboard.writeText(text);
        showToast('Copied rendered prompt to clipboard!', 'success');
      } catch (_) {
        showToast('Clipboard copy failed.', 'error');
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => resizeAllFieldInputs());
      ro.observe(els.fieldsContainer);
    }
    window.addEventListener('resize', resizeAllFieldInputs);

    chrome.tabs.onActivated.addListener(() => {
      refreshPlatformStatus().then(() => renderFillView());
    });
    chrome.tabs.onUpdated.addListener((_tabId, info) => {
      if (info.status === 'complete' || info.url) {
        refreshPlatformStatus().then(() => renderFillView());
      }
    });
  }

  async function init() {
    await loadState();
    await refreshPlatformStatus();
    renderPresetMenu();
    renderFillView();
    renderEditView();
    bindEvents();
  }

  init();
})();
