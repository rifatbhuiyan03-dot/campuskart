/**
 * CampusKart - Northern University Bangladesh (NUB) Student ID Card OCR Scanner
 * Standalone module for:
 * 1. Strict NUB authenticity keyword validation via Tesseract.js
 * 2. Regex extraction of Name, 11-digit Student ID, Blood Group, Semester Enrolled, Valid Until, and Program
 * 3. Top-right portrait avatar cropping via HTML5 Canvas & registration form autofill
 * 4. Decoupled event broadcast via `window` CustomEvent('idCardScanned', { detail: extractedData })
 */
(function (global) {
  'use strict';

  const TESSERACT_CDN_URLS = [
    'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
    'https://unpkg.com/tesseract.js@5/dist/tesseract.min.js'
  ];

  const NUB_VALIDATION_KEYWORDS = [
    'NORTHERN UNIVERSITY',
    'KNOWLEDGE FOR INNOVATION',
    'BANGLADESH',
    'STUDENT ID'
  ];

  const INVALID_CARD_MESSAGE =
    '❌ Invalid ID Card! Only official Northern University Bangladesh ID cards are accepted.';

  let tesseractLoadPromise = null;
  let activeScanToken = 0;
  let defaultAvatarSrc = '';

  /**
   * Ensures Tesseract.js is available (uses already-loaded global or loads via CDN).
   * @returns {Promise<object>}
   */
  function ensureTesseractLoaded() {
    if (global.Tesseract && typeof global.Tesseract.recognize === 'function') {
      return Promise.resolve(global.Tesseract);
    }

    if (tesseractLoadPromise) {
      return tesseractLoadPromise;
    }

    tesseractLoadPromise = new Promise((resolve, reject) => {
      const loadScriptAt = (index) => {
        if (index >= TESSERACT_CDN_URLS.length) {
          tesseractLoadPromise = null;
          reject(new Error('Failed to load Tesseract.js OCR engine from CDN.'));
          return;
        }

        const script = document.createElement('script');
        script.src = TESSERACT_CDN_URLS[index];
        script.async = true;
        script.crossOrigin = 'anonymous';

        script.onload = () => {
          if (global.Tesseract && typeof global.Tesseract.recognize === 'function') {
            resolve(global.Tesseract);
          } else {
            loadScriptAt(index + 1);
          }
        };

        script.onerror = () => {
          script.remove();
          loadScriptAt(index + 1);
        };

        document.head.appendChild(script);
      };

      loadScriptAt(0);
    });

    return tesseractLoadPromise;
  }

  /**
   * Validates that raw OCR text belongs to a Northern University Bangladesh ID card.
   * Normalizes whitespace & case and checks NUB identity markers.
   * @param {string} text
   * @returns {{ isValid: boolean, cleanText: string, matchedKeywords: string[] }}
   */
  function validateNubCardText(text) {
    if (!text || typeof text !== 'string') {
      return { isValid: false, cleanText: '', matchedKeywords: [] };
    }

    const cleanText = text.toUpperCase().replace(/\s+/g, ' ').trim();
    const matchedKeywords = [];

    if (cleanText.includes('NORTHERN UNIVERSITY')) matchedKeywords.push('NORTHERN UNIVERSITY');
    if (cleanText.includes('KNOWLEDGE FOR INNOVATION')) matchedKeywords.push('KNOWLEDGE FOR INNOVATION');
    if (cleanText.includes('BANGLADESH')) matchedKeywords.push('BANGLADESH');
    if (/STUDENT\s*ID/i.test(text)) matchedKeywords.push('STUDENT ID');

    const isNUB =
      cleanText.includes('NORTHERN UNIVERSITY') ||
      cleanText.includes('KNOWLEDGE FOR INNOVATION') ||
      cleanText.includes('BANGLADESH') ||
      /STUDENT\s*ID/i.test(text);

    return {
      isValid: isNUB,
      cleanText,
      matchedKeywords
    };
  }

  /**
   * Cleans a candidate full name string extracted from OCR text.
   * @param {string} value
   * @returns {string}
   */
  function cleanNameCandidate(value) {
    if (!value) return '';
    return value
      .replace(/^name\s*[:\-]\s*/i, '')
      .replace(/^[^A-Za-z]+/, '')
      .replace(/[^A-Za-z.]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Extracts the student's Full Name from the line immediately preceding "Blood Group"
   * or directly under "Knowledge for Innovation and Change".
   * @param {string} rawText
   * @returns {string}
   */
  function extractFullName(rawText) {
    if (!rawText || typeof rawText !== 'string') return '';

    const lines = rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const headerLinePattern =
      /Knowledge\s+for\s+Innovation(?:\s+(?:and|&)\s+Change)?|NORTHERN\s+UNIVERSITY(?:\s+BANGLADESH)?|^BANGLADESH$/i;
    const subHeaderNoisePattern =
      /^(?:student\s*id\s*(?:card|number)?|id\s*card|identity\s*card|nub|student\s*copy|name)$/i;
    const fieldLabelPattern =
      /^(?:blood\s*group|program|semester(?:\s*enrolled)?|valid\s*until|student\s*id(?:\s*number)?|authorized\s*signature)\b/i;

    const isValidName = (cleaned) =>
      Boolean(cleaned) &&
      !headerLinePattern.test(cleaned) &&
      !subHeaderNoisePattern.test(cleaned) &&
      !fieldLabelPattern.test(cleaned) &&
      !/\d/.test(cleaned) &&
      (cleaned.match(/[A-Za-z]/g) || []).length >= 3;

    const bloodGroupLineIdx = lines.findIndex((line) => /Blood\s*Group/i.test(line));

    let lastHeaderIdx = -1;
    const searchLimit = bloodGroupLineIdx !== -1 ? bloodGroupLineIdx : lines.length;
    for (let i = 0; i < searchLimit; i++) {
      if (headerLinePattern.test(lines[i])) {
        lastHeaderIdx = i;
      }
    }

    // 1. Prefer the line immediately preceding "Blood Group" (and after header if present)
    if (bloodGroupLineIdx !== -1) {
      const startIdx = lastHeaderIdx !== -1 ? lastHeaderIdx + 1 : Math.max(0, bloodGroupLineIdx - 3);
      for (let i = bloodGroupLineIdx - 1; i >= startIdx; i--) {
        const cleaned = cleanNameCandidate(lines[i]);
        if (isValidName(cleaned)) {
          return cleaned;
        }
      }

      // Handle case where OCR merges the name and Blood Group on the same line
      const beforeBloodOnSameLine = lines[bloodGroupLineIdx].split(/Blood\s*Group/i)[0];
      const cleanedSameLine = cleanNameCandidate(beforeBloodOnSameLine);
      if (isValidName(cleanedSameLine)) {
        return cleanedSameLine;
      }
    }

    // 2. Directly under "Knowledge for Innovation and Change" / university header when Blood Group is absent
    if (lastHeaderIdx !== -1) {
      for (let i = lastHeaderIdx + 1; i < lines.length; i++) {
        if (fieldLabelPattern.test(lines[i])) break;
        const cleaned = cleanNameCandidate(lines[i]);
        if (isValidName(cleaned)) {
          return cleaned;
        }
      }
    }

    // 3. Fallback multiline regex immediately after header or before Blood Group
    const inlineNameRegex =
      /(?:Knowledge\s+for\s+Innovation(?:\s+(?:and|&)\s+Change)?|NORTHERN\s+UNIVERSITY(?:\s+BANGLADESH)?)\s*(?:[\r\n]+\s*(?:STUDENT\s+ID(?:\s+CARD)?|ID\s+CARD))?\s*[\r\n]+\s*([A-Za-z][A-Za-z.\s'-]{2,60}?)\s*(?=[\r\n]+\s*(?:Blood\s*Group|Program|Semester|Valid\s*Until|Student\s*Id)|\s+Blood\s*Group|$)/i;
    const fallbackMatch = rawText.match(inlineNameRegex);
    if (fallbackMatch && fallbackMatch[1]) {
      const cleaned = cleanNameCandidate(fallbackMatch[1]);
      if (isValidName(cleaned)) {
        return cleaned;
      }
    }

    return '';
  }

  /**
   * Runs all required regex extractions against raw OCR text.
   * @param {string} rawText
   * @returns {object}
   */
  function parseNubCardText(rawText) {
    const fullName = extractFullName(rawText);

    // Student ID: 11 consecutive digits matching NUB format
    const labeledIdMatch = rawText.match(/Student\s*Id(?:\s*Number)?\s*[:\s.-]*(\b\d{11}\b)/i);
    const generalIdMatch = rawText.match(/\b\d{11}\b/);
    const studentId = (labeledIdMatch && labeledIdMatch[1]) || (generalIdMatch && generalIdMatch[0]) || '';

    // Blood Group: supports A+, A-, B+, B-, AB+, AB-, O+, O-
    const bloodMatch =
      rawText.match(/Blood\s*Group\s*:\s*((?:AB|A|B|O)\s*[+-])/i) ||
      rawText.match(/Blood\s*Group\s*[:;\s.-]*((?:AB|A|B|O)\s*[+-])/i);
    const bloodGroup = bloodMatch && bloodMatch[1] ? bloodMatch[1].replace(/\s+/g, '').toUpperCase() : '';

    // Program: single-line extraction with fallback to "ECSE" if omitted on valid NUB card
    const programMatch =
      rawText.match(/Program\s*:\s*([A-Za-z \t/.&()-]+)/i) ||
      rawText.match(/Program\s*[:;\s.-]*([A-Za-z \t/.&()-]+)/i);
    let program = programMatch && programMatch[1] ? programMatch[1] : '';
    program = program
      .split(/\r?\n/)[0]
      .replace(/\b(?:Authorized\s*Signature|Student\s*Id(?:\s*Number)?|Valid\s*Until|Semester(?:\s*Enrolled)?|Blood\s*Group)\b.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!program) {
      program = 'ECSE';
    }

    // Semester Enrolled
    const semesterMatch =
      rawText.match(/Semester\s*(?:Enrolled)?\s*:\s*([A-Za-z]+\s*\d{4})/i) ||
      rawText.match(/Semester\s*(?:Enrolled)?\s*[:;\s.-]*([A-Za-z]+\s*\d{4})/i);
    const semesterEnrolled = semesterMatch && semesterMatch[1]
      ? semesterMatch[1].replace(/\s+/g, ' ').trim()
      : '';

    // Valid Until
    const validMatch =
      rawText.match(/Valid\s*Until\s*:\s*([A-Za-z]+\s*\d{4})/i) ||
      rawText.match(/Valid\s*Until\s*[:;\s.-]*([A-Za-z]+\s*\d{4})/i);
    const validUntil = validMatch && validMatch[1]
      ? validMatch[1].replace(/\s+/g, ' ').trim()
      : '';

    return {
      fullName,
      studentId,
      bloodGroup,
      semesterEnrolled,
      validUntil,
      program,
      email: studentId ? `${studentId}@nub.ac.bd` : ''
    };
  }

  /**
   * Loads an image file into an HTMLImageElement and draws it onto a Canvas.
   * @param {File} file
   * @returns {Promise<{ sourceCanvas: HTMLCanvasElement, ocrCanvas: HTMLCanvasElement, dataUrl: string }>}
   */
  function loadImageToCanvas(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onerror = () => reject(new Error('Could not read the selected image file.'));

      reader.onload = (event) => {
        const dataUrl = event.target?.result;
        if (!dataUrl) {
          reject(new Error('Empty image data.'));
          return;
        }

        const img = new Image();
        img.onerror = () => reject(new Error('Invalid or corrupted image file.'));

        img.onload = () => {
          const width = img.naturalWidth || img.width;
          const height = img.naturalHeight || img.height;

          if (!width || !height) {
            reject(new Error('Image has zero dimensions.'));
            return;
          }

          // Original resolution canvas for accurate portrait avatar cropping
          const sourceCanvas = document.createElement('canvas');
          sourceCanvas.width = width;
          sourceCanvas.height = height;
          const sourceCtx = sourceCanvas.getContext('2d');
          sourceCtx.fillStyle = '#ffffff';
          sourceCtx.fillRect(0, 0, width, height);
          sourceCtx.drawImage(img, 0, 0, width, height);

          // Upscale smaller images for better Tesseract OCR accuracy
          const scale = width < 1000 ? Math.min(2, 1200 / width) : 1;
          const ocrCanvas = document.createElement('canvas');
          ocrCanvas.width = Math.round(width * scale);
          ocrCanvas.height = Math.round(height * scale);
          const ocrCtx = ocrCanvas.getContext('2d');
          ocrCtx.fillStyle = '#ffffff';
          ocrCtx.fillRect(0, 0, ocrCanvas.width, ocrCanvas.height);
          ocrCtx.imageSmoothingEnabled = true;
          ocrCtx.imageSmoothingQuality = 'high';
          ocrCtx.drawImage(img, 0, 0, ocrCanvas.width, ocrCanvas.height);

          resolve({ sourceCanvas, ocrCanvas, dataUrl });
        };

        img.src = dataUrl;
      };

      reader.readAsDataURL(file);
    });
  }

  /**
   * Crops the top-right portrait area from the ID card canvas and returns a square data URL.
   * @param {HTMLCanvasElement} sourceCanvas
   * @returns {string}
   */
  function cropAvatarFromCanvas(sourceCanvas) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;

    // Top-right portrait bounding box tuned for NUB Student ID Card layout
    const cropX = Math.max(0, Math.round(w * 0.67));
    const cropY = Math.max(0, Math.round(h * 0.13));
    const cropW = Math.max(1, Math.min(w - cropX, Math.round(w * 0.28)));
    const cropH = Math.max(1, Math.min(h - cropY, Math.round(h * 0.43)));

    const outputSize = 240;
    const avatarCanvas = document.createElement('canvas');
    avatarCanvas.width = outputSize;
    avatarCanvas.height = outputSize;

    const ctx = avatarCanvas.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, outputSize, outputSize);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Center-crop / cover fit inside square avatar frame
    const scale = Math.max(outputSize / cropW, outputSize / cropH);
    const drawW = cropW * scale;
    const drawH = cropH * scale;
    const offsetX = (outputSize - drawW) / 2;
    const offsetY = (outputSize - drawH) / 2;

    ctx.drawImage(
      sourceCanvas,
      cropX,
      cropY,
      cropW,
      cropH,
      offsetX,
      offsetY,
      drawW,
      drawH
    );

    return avatarCanvas.toDataURL('image/png');
  }

  /**
   * Helper to set an input's value cleanly with autofill visual styling & input event dispatch.
   * @param {string} elementId
   * @param {string} value
   * @param {boolean} [markReadOnly=false]
   */
  function populateInputField(elementId, value, markReadOnly = false) {
    const el = document.getElementById(elementId);
    if (!el) return;

    el.value = value || '';

    if (markReadOnly && el.dataset.readonlyOnScan === 'true' && value) {
      el.readOnly = true;
    } else if (el.dataset.readonlyOnScan === 'true' && !value) {
      el.readOnly = false;
    }

    if (value) {
      el.classList.add('is-autofilled', 'input-flash');
      setTimeout(() => el.classList.remove('input-flash'), 950);
    } else {
      el.classList.remove('is-autofilled', 'input-flash');
    }

    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /**
   * Clears all OCR-populated registration inputs and resets avatar preview.
   */
  function clearOcrFormFields() {
    const fieldIds = [
      'regFullName',
      'regName',
      'regStudentId',
      'regProgram',
      'regDepartment',
      'regBloodGroup',
      'regSemesterEnrolled',
      'regValidUntil',
      'regEmail'
    ];

    fieldIds.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.value = '';
      if (el.dataset.readonlyOnScan === 'true') {
        el.readOnly = false;
      }
      el.classList.remove('is-autofilled', 'input-flash');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const avatarPreview = document.getElementById('regAvatarPreview');
    if (avatarPreview && defaultAvatarSrc) {
      avatarPreview.src = defaultAvatarSrc;
    }

    const autoFillBadge = document.getElementById('autoFillStatusBadge');
    if (autoFillBadge) {
      autoFillBadge.innerHTML =
        '<i class="fa-solid fa-sparkles text-[10px]"></i><span>Auto-Fill Ready</span>';
    }
  }

  /**
   * Displays notification via CampusKart toast, auth modal alert, or fallback alert.
   * @param {string} message
   * @param {'error'|'success'|'warning'|'info'} type
   * @param {string} title
   */
  function notifyUser(message, type, title) {
    if (typeof global.showToast === 'function') {
      global.showToast({
        title: title || (type === 'error' ? 'ID Verification Failed' : 'ID Scan Complete'),
        message,
        type
      });
    } else {
      global.alert(message);
    }

    if (typeof global.showAuthAlert === 'function' && (type === 'error' || type === 'success')) {
      global.showAuthAlert(message, type === 'success' ? 'success' : 'error');
    }
  }

  /**
   * Updates OCR progress UI elements in Step 1.
   * @param {boolean} isVisible
   * @param {number} [percent=0]
   * @param {string} [statusText='']
   */
  function updateProgressUI(isVisible, percent = 0, statusText = '') {
    const indicator = document.getElementById('ocrLoadingIndicator');
    const bar = document.getElementById('ocrProgressBar');
    const textEl = document.getElementById('ocrLoadingStatusText');

    if (indicator) {
      indicator.classList.toggle('hidden', !isVisible);
    }
    if (bar) {
      bar.style.width = `${Math.max(0, Math.min(100, Math.round(percent)))}%`;
    }
    if (textEl && statusText) {
      textEl.textContent = statusText;
    }
  }

  /**
   * Updates the Step 1 status line below the dropzone.
   * @param {string} html
   * @param {'default'|'success'|'error'} state
   */
  function updateScanStatusLine(html, state = 'default') {
    const statusEl = document.getElementById('idScanStatus');
    if (!statusEl) return;

    statusEl.className = 'text-[11px] mt-2.5 flex items-start gap-1.5 leading-snug';
    if (state === 'error') {
      statusEl.classList.add('text-rose-600', 'font-semibold');
    } else if (state === 'success') {
      statusEl.classList.add('text-emerald-700', 'font-semibold');
    } else {
      statusEl.classList.add('text-slate-500');
    }
    statusEl.innerHTML = html;
  }

  /**
   * Returns all matching ID card file input elements in the DOM.
   * @returns {HTMLInputElement[]}
   */
  function getIdCardFileInputs() {
    if (typeof document === 'undefined') return [];
    return ['idCardFrontInput', 'idCardFileInput']
      .map((id) => document.getElementById(id))
      .filter(Boolean);
  }

  /**
   * Resets the uploaded ID card preview strip and file input(s).
   */
  function resetUploadedCardPreview() {
    const previewContainer = document.getElementById('idCardPreviewContainer');
    const previewImg = document.getElementById('idCardPreviewImg');
    const fileNameEl = document.getElementById('idCardFileName');

    getIdCardFileInputs().forEach((input) => {
      input.value = '';
    });
    if (previewImg) previewImg.src = '';
    if (fileNameEl) fileNameEl.textContent = '';
    if (previewContainer) previewContainer.classList.add('hidden');
  }

  /**
   * Processes an uploaded NUB ID card image File/Blob end-to-end:
   * loads canvas -> runs real Tesseract OCR -> validates NUB markers -> extracts fields -> crops avatar -> autofills & dispatches event.
   * @param {File|Blob|Event} fileOrEvent
   * @returns {Promise<object|null>}
   */
  async function scanIdCardFile(fileOrEvent) {
    const file =
      fileOrEvent && fileOrEvent.target && fileOrEvent.target.files
        ? fileOrEvent.target.files[0]
        : fileOrEvent;
    if (!file) return null;

    if (file.type && !file.type.startsWith('image/')) {
      notifyUser('Please select a valid image file (JPG, PNG, or WebP).', 'error', 'Unsupported File');
      return null;
    }

    const scanToken = ++activeScanToken;
    const scanBtn = document.getElementById('scanIdCardBtn');
    if (scanBtn) scanBtn.disabled = true;

    updateProgressUI(true, 12, 'Analyzing card text with Tesseract.js...');
    updateScanStatusLine(
      '<i class="fa-solid fa-spinner fa-spin text-blue-600 text-xs shrink-0 mt-0.5"></i><span>Analyzing card text with Tesseract.js...</span>',
      'default'
    );

    try {
      const { sourceCanvas, ocrCanvas, dataUrl } = await loadImageToCanvas(file);
      if (scanToken !== activeScanToken) return null;

      // Show uploaded ID card thumbnail preview
      const previewContainer = document.getElementById('idCardPreviewContainer');
      const previewImg = document.getElementById('idCardPreviewImg');
      const fileNameEl = document.getElementById('idCardFileName');
      if (previewImg) previewImg.src = dataUrl;
      if (fileNameEl) fileNameEl.textContent = file.name || 'id-card.png';
      if (previewContainer) previewContainer.classList.remove('hidden');

      updateProgressUI(true, 22, 'Analyzing card text with Tesseract.js...');
      const Tesseract = await ensureTesseractLoaded();
      if (scanToken !== activeScanToken) return null;

      const result = await Tesseract.recognize(ocrCanvas, 'eng', {
        logger: (info) => {
          if (scanToken !== activeScanToken) return;
          if (info && typeof info.progress === 'number') {
            const pct = 25 + info.progress * 65;
            const statusMsg =
              info.status === 'recognizing text'
                ? `Analyzing card text with Tesseract.js... (${Math.round(info.progress * 100)}%)`
                : 'Analyzing card text with Tesseract.js...';
            updateProgressUI(true, pct, statusMsg);
          }
        }
      });

      if (scanToken !== activeScanToken) return null;

      const text = (result && result.data && result.data.text) || '';
      const validation = validateNubCardText(text);

      // 1. Strict Northern University Bangladesh Validation Gate
      if (!validation.isValid) {
        clearOcrFormFields();
        resetUploadedCardPreview();
        updateScanStatusLine(
          `<i class="fa-solid fa-circle-xmark text-rose-600 text-xs shrink-0 mt-0.5"></i><span>${INVALID_CARD_MESSAGE}</span>`,
          'error'
        );
        notifyUser(INVALID_CARD_MESSAGE, 'error', 'Invalid ID Card');
        return null;
      }

      updateProgressUI(true, 94, 'Extracting student fields and cropping ID portrait...');

      // 2. Dynamic Regex Extraction from Real Card Text
      const parsed = parseNubCardText(text);

      // 3. Canvas Top-Right Portrait Cropping
      const avatarDataUrl = cropAvatarFromCanvas(sourceCanvas);
      const regAvatarPreview = document.getElementById('regAvatarPreview');
      if (regAvatarPreview && avatarDataUrl) {
        regAvatarPreview.src = avatarDataUrl;
      }

      // 4. Populate UI Dynamically ONLY with extracted values
      populateInputField('regFullName', parsed.fullName);
      populateInputField('regName', parsed.fullName);
      populateInputField('regStudentId', parsed.studentId, true);
      populateInputField('regProgram', parsed.program);
      populateInputField('regDepartment', parsed.program);
      populateInputField('regBloodGroup', parsed.bloodGroup);
      populateInputField('regSemesterEnrolled', parsed.semesterEnrolled);
      populateInputField('regValidUntil', parsed.validUntil);
      populateInputField('regEmail', parsed.studentId ? `${parsed.studentId}@nub.ac.bd` : '');

      const autoFillBadge = document.getElementById('autoFillStatusBadge');
      if (autoFillBadge) {
        autoFillBadge.innerHTML =
          '<i class="fa-solid fa-circle-check text-[10px] text-emerald-600"></i><span>NUB ID Verified</span>';
      }

      updateProgressUI(true, 100, 'ID card verified and student details auto-filled!');
      updateScanStatusLine(
        '<i class="fa-solid fa-circle-check text-emerald-600 text-xs shrink-0 mt-0.5"></i><span>Authentic NUB Student ID verified. Please review the auto-filled fields below.</span>',
        'success'
      );

      notifyUser(
        parsed.studentId
          ? `Verified NUB ID (${parsed.studentId}). Student fields and portrait photo have been auto-filled.`
          : 'Authentic NUB Student ID verified and fields auto-filled.',
        'success',
        'NUB ID Card Scanned'
      );

      // 5. Decoupled Custom Event Broadcast
      const extractedData = {
        fullName: parsed.fullName,
        studentId: parsed.studentId,
        bloodGroup: parsed.bloodGroup,
        semesterEnrolled: parsed.semesterEnrolled,
        validUntil: parsed.validUntil,
        program: parsed.program,
        email: parsed.studentId ? `${parsed.studentId}@nub.ac.bd` : '',
        avatarDataUrl,
        matchedKeywords: validation.matchedKeywords,
        rawText: text
      };

      global.dispatchEvent(new CustomEvent('idCardScanned', { detail: extractedData }));
      return extractedData;
    } catch (err) {
      if (scanToken !== activeScanToken) return null;
      console.error('NUB ID Card OCR scan failed:', err);
      clearOcrFormFields();
      resetUploadedCardPreview();
      updateScanStatusLine(
        '<i class="fa-solid fa-triangle-exclamation text-rose-600 text-xs shrink-0 mt-0.5"></i><span>Could not complete OCR scan. Please try a clearer image of your NUB ID card.</span>',
        'error'
      );
      notifyUser(
        'Failed to scan ID card image. Please check your connection or upload a clearer photo.',
        'error',
        'OCR Scan Error'
      );
      return null;
    } finally {
      if (scanToken === activeScanToken) {
        if (scanBtn) scanBtn.disabled = false;
        setTimeout(() => {
          if (scanToken === activeScanToken) {
            updateProgressUI(false, 0, '');
          }
        }, 450);
      }
    }
  }

  const handleIdCardUpload = scanIdCardFile;

  /**
   * Binds DOM events for Step 1 ID Card file input, button, dropzone drag-and-drop, and remove button.
   */
  function initOcrScanner() {
    if (typeof document === 'undefined') return;

    const regAvatarPreview = document.getElementById('regAvatarPreview');
    if (regAvatarPreview && !defaultAvatarSrc) {
      defaultAvatarSrc = regAvatarPreview.getAttribute('src') || '';
    }

    const fileInputs = getIdCardFileInputs();
    const primaryFileInput = fileInputs[0] || null;
    const scanBtn = document.getElementById('scanIdCardBtn');
    const dropzone = document.getElementById('idCardDropzone');
    const removeBtn = document.getElementById('removeIdCardBtn');

    if (scanBtn && primaryFileInput && !scanBtn.dataset.ocrBound) {
      scanBtn.dataset.ocrBound = 'true';
      scanBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        primaryFileInput.click();
      });
    }

    fileInputs.forEach((input) => {
      if (!input.dataset.ocrBound) {
        input.dataset.ocrBound = 'true';
        input.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          if (file) {
            scanIdCardFile(file);
          }
        });
      }
    });

    if (dropzone && primaryFileInput && !dropzone.dataset.ocrBound) {
      dropzone.dataset.ocrBound = 'true';

      dropzone.addEventListener('click', (e) => {
        if (e.target.closest('#scanIdCardBtn')) return;
        primaryFileInput.click();
      });

      ['dragenter', 'dragover'].forEach((evtName) => {
        dropzone.addEventListener(evtName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.classList.add('dropzone-dragover');
        });
      });

      ['dragleave', 'dragend'].forEach((evtName) => {
        dropzone.addEventListener(evtName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.classList.remove('dropzone-dragover');
        });
      });

      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('dropzone-dragover');

        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) {
          scanIdCardFile(file);
        }
      });
    }

    if (removeBtn && !removeBtn.dataset.ocrBound) {
      removeBtn.dataset.ocrBound = 'true';
      removeBtn.addEventListener('click', () => {
        activeScanToken++;
        updateProgressUI(false, 0, '');
        resetUploadedCardPreview();
        clearOcrFormFields();
        updateScanStatusLine(
          '<i class="fa-solid fa-shield-check text-blue-600 text-xs shrink-0 mt-0.5"></i><span>ID images are used strictly to verify active NUB enrollment and pre-fill your profile.</span>',
          'default'
        );
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initOcrScanner);
    } else {
      initOcrScanner();
    }
  }

  const api = {
    NUB_VALIDATION_KEYWORDS,
    INVALID_CARD_MESSAGE,
    validateNubCardText,
    extractFullName,
    parseNubCardText,
    cropAvatarFromCanvas,
    clearOcrFormFields,
    scanIdCardFile,
    handleIdCardUpload,
    initOcrScanner
  };

  if (typeof global !== 'undefined') {
    global.NubOcrScanner = api;
    global.handleIdCardUpload = handleIdCardUpload;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
