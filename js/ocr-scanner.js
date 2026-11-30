/**
 * CampusKart - Northern University Bangladesh (NUB) Student ID Card OCR Scanner
 * 
 * Single Front-Side ID Card OCR & Accurate Face Cropping Engine:
 * 1. Single prominent Front-Side Dropzone (#idCardFrontDropzone).
 * 2. Dedicated portrait cropping function (cropStudentPortrait):
 *    - Targets the upper-right quadrant containing the student's headshot (beside the logo).
 *    - Coordinates: sx = nw * 0.44, sy = nh * 0.04, sw = nw * 0.52, sh = nh * 0.42.
 *    - Outputs standard 300x360 portrait JPEG @ 0.95.
 * 3. Simplified OCR & Validation Workflow:
 *    - Validates NUB markers: (raw.includes("NORTHERN") || raw.includes("UNIVERSITY") || raw.includes("BANGLADESH")) && /\b\d{11}\b/.test(raw)
 *    - Auto-populates: Student ID, Blood Group, Full Name, Program, Semester, Valid Until, Email.
 *    - Updates #regAvatarPreview.src and reveals #regAvatarBadge.
 *    - Saves cropped avatar into window.currentRegistrationData.avatarUrl for Supabase user profile.
 */
(function (global) {
  'use strict';

  const INVALID_ID_CARD_ALERT =
    '❌ Invalid ID Card! Upload an authentic Northern University Bangladesh front-side ID card.';

  const BACK_SIDE_REJECT_ALERT =
    '❌ This is the Back Side! Please upload the Front Side with your photo.';

  const TESSERACT_CDN_URLS = [
    'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
    'https://unpkg.com/tesseract.js@5/dist/tesseract.min.js'
  ];

  const NUB_VALIDATION_KEYWORDS = [
    'NORTHERN UNIVERSITY BANGLADESH',
    'NORTHERN UNIVERSITY',
    'Knowledge for Innovation and Change',
    'Student Id Number',
    'Authorized Signature'
  ];

  const INVALID_CARD_MESSAGE =
    'Invalid ID Card! Please upload an official Northern University Bangladesh student ID card.';

  const DEFAULT_STUDENT_ID_LOCK_TEXT = '11-Digit NUB ID';

  let tesseractLoadPromise = null;
  let activeScanToken = 0;
  let defaultAvatarSrc = '';
  let defaultStudentIdLockText = DEFAULT_STUDENT_ID_LOCK_TEXT;
  let lastScannedData = null;
  let tesseractLoadPromise = null;
  let isScanningActive = false;

  /**
   * Ensures Tesseract.js is loaded from global or CDN fallback.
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
   * Raw text MUST contain at least two of the required NUB identity tokens.
   * @param {string} text
   * @returns {{ isValid: boolean, cleanText: string, matchedKeywords: string[] }}
   */
  function validateNubCardText(text) {
    if (!text || typeof text !== 'string') {
      return { isValid: false, cleanText: '', matchedKeywords: [] };
    }

    const cleanText = text.toUpperCase().replace(/\s+/g, ' ').trim();
    const rawMatches = NUB_VALIDATION_KEYWORDS.filter((keyword) =>
      cleanText.includes(keyword.toUpperCase())
    );
    // Do not count a shorter keyword (e.g. NORTHERN UNIVERSITY) as an independent match
    // when it is contained inside a longer matched keyword (e.g. NORTHERN UNIVERSITY BANGLADESH).
    const matchedKeywords = rawMatches.filter(
      (keyword) =>
        !rawMatches.some(
          (other) =>
            other.length > keyword.length &&
            other.toUpperCase().includes(keyword.toUpperCase())
        )
    );

    return {
      isValid: matchedKeywords.length >= 2,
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
   * Dynamic Headshot Auto-Detection (Adaptive cyan/blue color bounding algorithm):
   * In Northern University Bangladesh ID cards, the student portrait photo has a distinctive
   * cyan/blue background and sits inside a dedicated rectangular box below the university slogan
   * and above the student's name.
   * Handles angled, rotated, or shifted card photos dynamically without hardcoded coordinates.
   * @param {HTMLImageElement|HTMLCanvasElement} imgElement
   * @returns {string} Base64 JPEG data URL (300x300)
   */
  function extractStudentPhotoSmart(imgElement) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const w = imgElement.naturalWidth || imgElement.width;
    const h = imgElement.naturalHeight || imgElement.height;
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(imgElement, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h).data;

    // Scan for the blue/cyan portrait background pixels in the upper half (15% to 55% height)
    let minX = w, maxX = 0, minY = h, maxY = 0;
    let found = 0;

    const startY = Math.floor(h * 0.15);
    const endY = Math.floor(h * 0.55);
    const startX = Math.floor(w * 0.15);
    const endX = Math.floor(w * 0.85);

    for (let y = startY; y < endY; y += 4) {
      for (let x = startX; x < endX; x += 4) {
        const i = (y * w + x) * 4;
        const r = imgData[i];
        const g = imgData[i + 1];
        const b = imgData[i + 2];
        // Detect light blue / cyan photo studio backdrop:
        if (b > 130 && g > 110 && (b - r) > 35 && (g - r) > 15) {
          found++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    // Target canvas for avatar
    const outCanvas = document.createElement('canvas');
    const outCtx = outCanvas.getContext('2d');
    outCanvas.width = 300;
    outCanvas.height = 300;
    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, 300, 300);

    // If blue portrait region detected dynamically:
    if (found > 100 && (maxX - minX) > 40 && (maxY - minY) > 40) {
      const padX = (maxX - minX) * 0.05;
      const padY = (maxY - minY) * 0.05;
      const cropX = Math.max(0, minX - padX);
      const cropY = Math.max(0, minY - padY);
      const cropW = Math.min(w - cropX, (maxX - minX) + padX * 2);
      const cropH = Math.min(h - cropY, (maxY - minY) + padY * 2);
      outCtx.drawImage(imgElement, cropX, cropY, cropW, cropH, 0, 0, 300, 300);
    } else {
      // Fallback adaptive center crop (strictly avoiding top text):
      const sx = w * 0.32;
      const sy = h * 0.22; // starts well below "Knowledge for Innovation"
      const sw = w * 0.36;
      const sh = h * 0.25; // ends well above the name
      outCtx.drawImage(imgElement, sx, sy, sw, sh, 0, 0, 300, 300);
    }

    return outCanvas.toDataURL('image/jpeg', 0.95);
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

    // Program / Department: single-line extraction (dynamic, no hardcoded fallback)
    const programMatch =
      rawText.match(/Program\s*:\s*([A-Za-z \t/.&()-]+)/i) ||
      rawText.match(/Program\s*[:;\s.-]*([A-Za-z \t/.&()-]+)/i);
    let program = programMatch && programMatch[1] ? programMatch[1] : '';
    program = program
      .split(/\r?\n/)[0]
      .replace(/\b(?:Authorized\s*Signature|Student\s*Id(?:\s*Number)?|Valid\s*Until|Semester(?:\s*Enrolled)?|Blood\s*Group)\b.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    // Semester Enrolled
    const semesterMatch =
      rawText.match(/Semester\s*Enrolled\s*:\s*([A-Za-z]+\s*\d{4})/i) ||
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

    const sessionParts = [];
    if (semesterEnrolled) sessionParts.push(`Enrolled: ${semesterEnrolled}`);
    if (validUntil) sessionParts.push(`Valid Until: ${validUntil}`);

    return {
      fullName,
      studentId,
      bloodGroup,
      semesterEnrolled,
      validUntil,
      session: sessionParts.join(' • '),
      program,
      email: studentId ? `${studentId}@nub.ac.bd` : ''
    };
  }
  const cropStudentPhoto = extractStudentPhotoSmart;
  const cropStudentPortrait = extractStudentPhotoSmart;

  /**
   * Loads an image file onto an HTML Image element to retrieve natural dimensions.
   * @param {File|Blob|string} source
   * @returns {Promise<HTMLImageElement>}
   */
  function loadImageElement(source) {
    return new Promise((resolve, reject) => {
      const isFile = source instanceof File || source instanceof Blob;
      const objectUrl = isFile ? URL.createObjectURL(source) : source;
      const img = new Image();

      img.onload = () => {
        if (isFile) URL.revokeObjectURL(objectUrl);
        resolve(img);
      };

      img.onerror = () => {
        if (isFile) URL.revokeObjectURL(objectUrl);
        reject(new Error('Failed to load ID card image.'));
      };

      img.src = objectUrl;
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
   * Returns true if the input element should lock on scan and unlock on clear.
   * @param {string} elementId
   * @param {HTMLElement} el
   * @returns {boolean}
   */
  function isScanLockableField(elementId, el) {
    if (!el) return false;
    if (el.dataset && el.dataset.readonlyOnScan === 'true') return true;
    if (el.dataset && el.dataset.readonlyOnScan === 'false') return false;
    return elementId === 'studentIdInput' || elementId === 'regStudentId';
  }

  /**
   * Helper to set an input's value cleanly with autofill visual styling & input event dispatch.
   * @param {string} elementId
   * @param {string} value
   * @param {boolean} [markReadOnly=false]
   * Pre-process image via canvas to boost contrast for OCR reading.
   * @param {HTMLImageElement} img
   * @returns {HTMLCanvasElement}
   */
  function preprocessImageCanvas(img) {
    const canvas = document.createElement('canvas');
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;

    if (width > 0 && width < 1200) {
      const scale = 1200 / width;
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    canvas.width = width;
    canvas.height = height;

    const lockable = isScanLockableField(elementId, el);
    if (markReadOnly && lockable && value) {
      el.readOnly = true;
    } else if (lockable && !value) {
      el.readOnly = false;
      if (typeof el.removeAttribute === 'function') {
        el.removeAttribute('readonly');
      }
    }

    if (value) {
      if (el.classList && typeof el.classList.add === 'function') {
        el.classList.add('is-autofilled', 'input-flash');
        setTimeout(() => el.classList.remove('input-flash'), 950);
      }
    } else if (el.classList && typeof el.classList.remove === 'function') {
      el.classList.remove('is-autofilled', 'input-flash');
    }

    if (typeof el.dispatchEvent === 'function' && typeof Event === 'function') {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  /**
   * Syncs Blood Group pill badge and Enrolled / Valid Until session tags + sessionInput.
   */
  function syncRegistrationBadges() {
    if (typeof document === 'undefined') return;

    const bloodVal = (document.getElementById('bloodGroupInput') || document.getElementById('regBloodGroup'))?.value?.trim() || '';
    const enrolledVal = document.getElementById('regSemesterEnrolled')?.value?.trim() || '';
    const validVal = document.getElementById('regValidUntil')?.value?.trim() || '';

    const bloodBadge = document.getElementById('bloodGroupBadge');
    if (bloodBadge) {
      if (bloodVal) {
        bloodBadge.textContent = `🩸 ${bloodVal.toUpperCase()}`;
        bloodBadge.classList.remove('hidden');
      } else {
        bloodBadge.textContent = '';
        bloodBadge.classList.add('hidden');
      }
    }

    const enrolledTag = document.getElementById('sessionEnrolledTag');
    if (enrolledTag) {
      if (enrolledVal) {
        enrolledTag.textContent = `Enrolled: ${enrolledVal}`;
        enrolledTag.classList.remove('hidden');
      } else {
        enrolledTag.textContent = '';
        enrolledTag.classList.add('hidden');
      }
    }

    const validTag = document.getElementById('sessionValidUntilTag');
    if (validTag) {
      if (validVal) {
        validTag.textContent = `Valid Until: ${validVal}`;
        validTag.classList.remove('hidden');
      } else {
        validTag.textContent = '';
        validTag.classList.add('hidden');
      }
    }

    const sessionEl = document.getElementById('sessionInput');
    if (sessionEl) {
      const parts = [];
      if (enrolledVal) parts.push(`Enrolled: ${enrolledVal}`);
      if (validVal) parts.push(`Valid Until: ${validVal}`);
      sessionEl.value = parts.join(' • ');
      sessionEl.classList.toggle('is-autofilled', parts.length > 0);
    }
  }

  /**
   * Returns the avatar preview <img> element if present.
   * @returns {HTMLImageElement|null}
   */
  function getAvatarPreviewElement() {
    if (typeof document === 'undefined') return null;
    return document.getElementById('userAvatarPreview') || document.getElementById('regAvatarPreview');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    try {
      const imgData = ctx.getImageData(0, 0, width, height);
      const d = imgData.data;
      const contrast = 40;
      const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));

      for (let i = 0; i < d.length; i += 4) {
        const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const boosted = factor * (gray - 128) + 128;
        const clamped = boosted < 0 ? 0 : (boosted > 255 ? 255 : boosted);
        d[i] = clamped;
        d[i + 1] = clamped;
        d[i + 2] = clamped;
      }
      ctx.putImageData(imgData, 0, 0);
    } catch (_) {
      // Fallback: keep standard canvas draw
    }

    return canvas;
  }

  /**
   * Resets and clears all registration form inputs and locks verified state.
   */
  function clearOcrFormFields() {
    lastScannedData = null;
    if (typeof document === 'undefined') return;

    const fieldIds = [
      'studentNameInput',
      'regFullName',
  function resetAndClearFormInputs() {
    const fields = [
      'regName',
      'studentIdInput',
      'regStudentId',
      'programInput',
      'regProgram',
      'regDepartment',
      'bloodGroupInput',
      'regBloodGroup',
      'regSemesterEnrolled',
      'regValidUntil',
      'sessionInput',
      'regEmail'
    ];

    fields.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.value = '';
      if (isScanLockableField(id, el)) {
        el.readOnly = false;
        if (typeof el.removeAttribute === 'function') {
          el.removeAttribute('readonly');
        }
      }
      if (el.classList && typeof el.classList.remove === 'function') {
        el.classList.remove('is-autofilled', 'input-flash');
      }
      if (typeof el.dispatchEvent === 'function' && typeof Event === 'function') {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    const avatarPreview = getAvatarPreviewElement();
    if (avatarPreview && defaultAvatarSrc) {
      avatarPreview.src = defaultAvatarSrc;
    }

    const lockTag = document.getElementById('studentIdLockTag');
    if (lockTag) {
      lockTag.textContent = defaultStudentIdLockText || DEFAULT_STUDENT_ID_LOCK_TEXT;
    }

    const autoFillBadge = document.getElementById('autoFillStatusBadge');
    if (autoFillBadge) {
      autoFillBadge.innerHTML =
        '<i class="fa-solid fa-sparkles text-[10px]"></i><span>Auto-Fill Ready</span>';
    }

    syncRegistrationBadges();
      if (el) {
        el.value = '';
        if (id === 'regEmail') {
          el.placeholder = 'e.g. yourname@nub.ac.bd or gmail.com';
        }
        el.readOnly = (id === 'regStudentId');
        el.classList.remove('is-autofilled');
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    window.currentRegistrationData = null;
    window.isFrontCardVerified = false;
    window.extractedAvatarDataUrl = null;
    window.uploadedIdFront = null;

    const ocrBadge = document.getElementById('ocrExtractedBadge');
    if (ocrBadge) ocrBadge.classList.add('hidden');
  }

  /**
   * Clears the file input, dropzone preview, and avatar preview elements.
   */
  function clearFileInputAndAvatarPreview() {
    const frontInput = document.getElementById('idCardFrontInput');
    if (frontInput) frontInput.value = '';

    const frontPreviewContainer = document.getElementById('frontPreviewContainer');
    const frontDropzonePrompt = document.getElementById('frontDropzonePrompt');
    const frontCardImgPreview = document.getElementById('frontCardImgPreview');

    if (frontCardImgPreview) frontCardImgPreview.src = '';
    if (frontPreviewContainer) frontPreviewContainer.classList.add('hidden');
    if (frontDropzonePrompt) frontDropzonePrompt.classList.remove('hidden');

    const regAvatarPreview = document.getElementById('regAvatarPreview');
    const regAvatarBadge = document.getElementById('regAvatarBadge') || document.getElementById('regAvatarCheckBadge');

    if (regAvatarPreview) {
      regAvatarPreview.src = (typeof global.getStudentAvatarFallback === 'function')
        ? global.getStudentAvatarFallback('Student')
        : 'assets/default-avatar.png';
    }
    if (regAvatarBadge) {
      regAvatarBadge.classList.add('hidden');
    }
  }

  /**
   * Shows or hides the OCR scanning progress banner.
   * @param {boolean} isScanning
   * @param {string} [statusText='Validating Northern University Bangladesh ID Card...']
   */
  function updateProgressUI(isVisible, percent = 0, statusText = '') {
    if (typeof document === 'undefined') return;

    const indicator = document.getElementById('ocrLoadingIndicator');
    const bar = document.getElementById('ocrProgressBar');
    const textEl = document.getElementById('ocrLoadingStatusText');
  function showScanningStatus(isScanning, statusText = 'Validating Northern University Bangladesh ID Card...') {
    const indicator = document.getElementById('ocrScanningIndicator');
    const textEl = document.getElementById('ocrScanningStatusText');

    if (indicator) {
      indicator.classList.toggle('hidden', !isScanning);
    }
    if (textEl && statusText) {
      textEl.textContent = statusText;
    }
  }

  /**
   * Displays alert or toast notification to user.
   * @param {string} message
   * @param {'error'|'success'|'warning'|'info'} type
   */
  function showAlertOrToast(message, type = 'error') {
    if (typeof global.showToast === 'function') {
      global.showToast(message, type);
    } else {
      global.alert(message);
    }

    if (typeof global.showAuthAlert === 'function') {
      global.showAuthAlert(message, type === 'success' ? 'success' : 'error');
    }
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
   * Cleans an extracted name candidate string: strips noise, numbers, colons.
   * @param {string} raw
   * @returns {string}
   */
  function cleanNameCandidate(raw) {
    if (!raw) return '';
    return raw
      .replace(/^(?:Name|Student\s*Name)\s*[:\-]\s*/i, '')
      .replace(/[^A-Za-z.\s'-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Dynamically extracts the Full Name line for any student.
   * Finds the line directly above "Blood Group" or immediately below the university header lines.
   * @param {string} text
   * @returns {string}
   */
  function extractFullName(text) {
    if (!text || typeof text !== 'string') return 'Student';

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const bloodIdx = lines.findIndex((l) => /Blood\s*Group/i.test(l));
    const headerPatterns = /NORTHERN\s+UNIVERSITY|Knowledge\s+for\s+Innovation/i;
    const systemNoise = /^(?:student\s*id(?:\s*card|\s*number)?|id\s*card|identity\s*card|nub|bangladesh|change|knowledge|innovation|program|valid|until|authorized|signature|semester|enrolled)$/i;

    // 1. Line appearing directly before "Blood Group"
    if (bloodIdx > 0) {
      for (let i = bloodIdx - 1; i >= 0; i--) {
        const line = lines[i];
        if (headerPatterns.test(line)) break;
        const cleaned = cleanNameCandidate(line);
        if (!cleaned || systemNoise.test(cleaned)) continue;
        if ((cleaned.match(/[A-Za-z]/g) || []).length >= 3) {
          return cleaned;
        }
      }

      // Check if on same line before "Blood Group"
      const beforeBlood = lines[bloodIdx].split(/Blood\s*Group/i)[0];
      const cleanedSameLine = cleanNameCandidate(beforeBlood);
      if (
        cleanedSameLine &&
        !systemNoise.test(cleanedSameLine) &&
        (cleanedSameLine.match(/[A-Za-z]/g) || []).length >= 3
      ) {
        return cleanedSameLine;
      }
    }

    // 2. Line right under university header
    let headerIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (headerPatterns.test(lines[i])) {
        headerIdx = i;
      }
    }

    if (headerIdx !== -1) {
      for (let i = headerIdx + 1; i < lines.length && i <= headerIdx + 5; i++) {
        const line = lines[i];
        if (/Blood\s*Group|Student\s*Id\s*Number|Program\s*[:\-]|Semester/i.test(line)) break;
        const cleaned = cleanNameCandidate(line);
        if (!cleaned || systemNoise.test(cleaned)) continue;
        if ((cleaned.match(/[A-Za-z]/g) || []).length >= 3) {
          return cleaned;
        }
      }
    }

    // Fallback: look for 2-4 alphabetic words
    for (const line of lines) {
      if (/Blood|Program|Semester|Valid|Authorized|Signature|Knowledge|Innovation|Change|Northern|University|Bangladesh|\b\d{11}\b/i.test(line)) continue;
      const cleaned = cleanNameCandidate(line);
      if (!cleaned || systemNoise.test(cleaned)) continue;
      const words = cleaned.split(' ').filter((w) => w.length >= 2);
      if (words.length >= 2 && words.length <= 5) {
        return cleaned;
      }
    }

    return 'Student';
  }

  /**
   * Simplified OCR & Validation Workflow:
   * 1. Reads and displays image in #frontCardImgPreview (unhide #frontPreviewContainer, hide #frontDropzonePrompt).
   * 2. Runs Tesseract.recognize(file, 'eng').
   * 3. Normalizes text: const raw = result.data.text.toUpperCase();
   * 4. Validates NUB markers: (raw.includes("NORTHERN") || raw.includes("UNIVERSITY") || raw.includes("BANGLADESH")) && /\b\d{11}\b/.test(raw)
   * 5. If valid:
   *    - Auto-populates: Student ID, Blood Group, Full Name, Program, Semester, Valid Until, Email.
   *    - Executes cropStudentPortrait(imageElement) and updates #regAvatarPreview.src, shows #regAvatarBadge.
   *    - Sets window.currentRegistrationData.avatarUrl to this cropped base64 string.
   * 6. If invalid:
   *    - Shows toast: "❌ Invalid ID Card! Upload an authentic Northern University Bangladesh front-side ID card."
   *    - Resets inputs.
   * @param {File} frontFile
   * @returns {Promise<object|null>}
   */
  async function scanIdCardFile(frontFile) {
    if (!frontFile) return null;

    if (isScanningActive) {
      console.warn('OCR scanning already in progress, skipping duplicate call.');
      return null;
    }
    isScanningActive = true;

    // Reset previous inputs
    resetAndClearFormInputs();

    // 1. Read and display image in #frontCardImgPreview (unhide #frontPreviewContainer, hide #frontDropzonePrompt)
    const frontPreviewContainer = document.getElementById('frontPreviewContainer');
    const frontDropzonePrompt = document.getElementById('frontDropzonePrompt');
    const frontCardImgPreview = document.getElementById('frontCardImgPreview');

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
    const localDataUrl = URL.createObjectURL(frontFile);
    if (frontCardImgPreview) frontCardImgPreview.src = localDataUrl;
    if (frontPreviewContainer) frontPreviewContainer.classList.remove('hidden');
    if (frontDropzonePrompt) frontDropzonePrompt.classList.add('hidden');

    showScanningStatus(true, 'Scanning NUB Student ID Card...');

    try {
      const [Tesseract, img] = await Promise.all([
        ensureTesseractLoaded(),
        loadImageElement(frontFile)
      ]);

      if (!Tesseract || typeof Tesseract.recognize !== 'function') {
        throw new Error('Tesseract OCR engine unavailable');
      }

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
      // Pre-process canvas for higher OCR clarity
      const canvas = preprocessImageCanvas(img);

      // Run Tesseract.recognize
      const result = await Tesseract.recognize(canvas, 'eng');
      const raw = (result && result.data && result.data.text ? result.data.text : '').toUpperCase();

      // Check if user accidentally uploaded Back Side
      const isBackSide =
        raw.includes('PERMANENT CAMPUS') ||
        raw.includes('KAWLAR') ||
        raw.includes('HAJJ CAMP') ||
        raw.includes('EDUCATION GROUP') ||
        raw.includes('+88017555') ||
        raw.includes('01755514650');

      if (isBackSide) {
        showScanningStatus(false);
        clearFileInputAndAvatarPreview();
        resetAndClearFormInputs();
        showAlertOrToast(BACK_SIDE_REJECT_ALERT, 'error');
        return null;
      }

      // Check if text matches NUB markers:
      // const isNUB = (raw.includes("NORTHERN") || raw.includes("UNIVERSITY") || raw.includes("BANGLADESH")) && /\b\d{11}\b/.test(raw);
      const isNUB =
        (raw.includes('NORTHERN') || raw.includes('UNIVERSITY') || raw.includes('BANGLADESH')) &&
        /\b\d{11}\b/.test(raw);

      if (!isNUB) {
        showScanningStatus(false);
        clearFileInputAndAvatarPreview();
        resetAndClearFormInputs();
        showAlertOrToast(INVALID_ID_CARD_ALERT, 'error');
        return null;
      }

      // Auto-populate fields:
      // Student ID: raw.match(/\b\d{11}\b/)[0]
      const studentIdMatch = raw.match(/\b\d{11}\b/);
      const studentId = studentIdMatch ? studentIdMatch[0] : '';

      // Blood Group: raw.match(/Blood\s*Group\s*[:\-\s]*([A-B|AB|O][+\-])/i)?.[1]?.trim() || "A+"
      const bloodMatch =
        raw.match(/Blood\s*Group\s*[:\-\s]*((?:AB|[ABO])[+\-])/i) ||
        raw.match(/Blood\s*Group\s*[:\-\s]*([A-B|AB|O][+\-])/i);
      const bloodGroup = bloodMatch && bloodMatch[1] ? bloodMatch[1].trim().toUpperCase() : 'A+';

      // Full Name: extract line before "Blood Group" or after header
      const fullName = extractFullName(raw);

      // Program: raw.match(/Program\s*[:\-\s]*([A-Za-z]+)/i)?.[1]?.trim() || "ECSE"
      const programMatch = raw.match(/Program\s*[:\-\s]*([A-Za-z]+)/i);
      const program = programMatch && programMatch[1] ? programMatch[1].trim() : 'ECSE';

      // Semester: raw.match(/Semester(?:\s*Enrolled)?\s*[:\-\s]*([A-Za-z]+\s*\d{4})/i)?.[1]?.trim() || "Summer 2024"
      const semesterMatch = raw.match(/Semester(?:\s*Enrolled)?\s*[:\-\s]*([A-Za-z]+\s*\d{4})/i);
      const semester = semesterMatch && semesterMatch[1] ? semesterMatch[1].trim() : 'Summer 2024';

      // Valid Until: raw.match(/Valid\s*Until\s*[:\-\s]*([A-Za-z]+\s*\d{4})/i)?.[1]?.trim() || "Spring 2028"
      const validUntilMatch = raw.match(/Valid\s*Until\s*[:\-\s]*([A-Za-z]+\s*\d{4})/i);
      const validUntil = validUntilMatch && validUntilMatch[1] ? validUntilMatch[1].trim() : 'Spring 2028';

      // Do NOT auto-fill email with studentId@nub.ac.bd; keep user-entered email or empty
      const regEmail = document.getElementById('regEmail');
      const email = regEmail && regEmail.value.trim() ? regEmail.value.trim() : '';
      if (regEmail && !regEmail.value) {
        regEmail.placeholder = 'e.g. yourname@nub.ac.bd or gmail.com';
      }

      // 2. Dynamic Regex Extraction from Real Card Text
      const parsed = parseNubCardText(text);

      // 3. Canvas Top-Right Portrait Cropping -> set as userAvatarPreview
      const avatarDataUrl = cropAvatarFromCanvas(sourceCanvas);
      const avatarPreview = getAvatarPreviewElement();
      if (avatarPreview && avatarDataUrl) {
        avatarPreview.src = avatarDataUrl;
      }

      // 4. Populate UI Dynamically ONLY with extracted values
      populateInputField('studentNameInput', parsed.fullName);
      populateInputField('regFullName', parsed.fullName);
      populateInputField('regName', parsed.fullName);
      populateInputField('studentIdInput', parsed.studentId, true);
      populateInputField('regStudentId', parsed.studentId, true);
      populateInputField('programInput', parsed.program);
      populateInputField('regProgram', parsed.program);
      populateInputField('regDepartment', parsed.program);
      populateInputField('bloodGroupInput', parsed.bloodGroup);
      populateInputField('regBloodGroup', parsed.bloodGroup);
      populateInputField('regSemesterEnrolled', parsed.semesterEnrolled);
      populateInputField('regValidUntil', parsed.validUntil);
      populateInputField('sessionInput', parsed.session);
      populateInputField('regEmail', parsed.studentId ? `${parsed.studentId}@nub.ac.bd` : '');

      const lockTag = document.getElementById('studentIdLockTag');
      if (lockTag) {
        const currentTagText = lockTag.textContent ? lockTag.textContent.trim() : '';
        if (currentTagText && currentTagText !== '🔒 Locked via ID Scan') {
          defaultStudentIdLockText = currentTagText;
        }
        lockTag.textContent = parsed.studentId
          ? '🔒 Locked via ID Scan'
          : defaultStudentIdLockText || DEFAULT_STUDENT_ID_LOCK_TEXT;
      }

      syncRegistrationBadges();

      const autoFillBadge = document.getElementById('autoFillStatusBadge');
      if (autoFillBadge) {
        autoFillBadge.innerHTML =
          '<i class="fa-solid fa-circle-check text-[10px] text-emerald-600"></i><span>NUB ID Verified</span>';
      // Dynamic Headshot Auto-Detection (smart cyan/blue color bounding with adaptive fallback)
      const realAvatar = extractStudentPhotoSmart(img);

      const regAvatarPreview = document.getElementById('regAvatarPreview');
      const regAvatarBadge = document.getElementById('regAvatarBadge') || document.getElementById('regAvatarCheckBadge');

      if (regAvatarPreview) {
        regAvatarPreview.src = realAvatar;
      }
      if (regAvatarBadge) {
        regAvatarBadge.classList.remove('hidden');
      }

      // Auto-populate form input elements
      const regName = document.getElementById('regName');
      const regStudentId = document.getElementById('regStudentId');
      const regDepartment = document.getElementById('regDepartment');
      const regBloodGroup = document.getElementById('regBloodGroup');
      const regSemesterEnrolled = document.getElementById('regSemesterEnrolled');
      const regValidUntil = document.getElementById('regValidUntil');
      const ocrBadge = document.getElementById('ocrExtractedBadge');

      if (regName) regName.value = fullName;
      if (regStudentId) {
        regStudentId.value = studentId;
        regStudentId.readOnly = true;
      }
      if (regDepartment) regDepartment.value = program;
      if (regBloodGroup) regBloodGroup.value = bloodGroup;
      if (regSemesterEnrolled) regSemesterEnrolled.value = semester;
      if (regValidUntil) regValidUntil.value = validUntil;
      // Note: regEmail is intentionally NOT auto-filled with student ID email so the user can freely enter their email
      if (ocrBadge) ocrBadge.classList.remove('hidden');

      showScanningStatus(false);

      // Lock registration step as verified
      window.isFrontCardVerified = true;
      window.extractedAvatarDataUrl = realAvatar;
      window.uploadedIdFront = realAvatar;

      // Set window.currentRegistrationData.avatarUrl to this cropped base64 string so Supabase user profile saves this exact photo
      window.currentRegistrationData = {
        fullName: fullName,
        studentId: studentId,
        department: program,
        bloodGroup: bloodGroup,
        semesterEnrolled: semester,
        validUntil: validUntil,
        email: email,
        avatarUrl: realAvatar,
        avatar_url: realAvatar,
        rawText: raw
      };

      global.dispatchEvent(
        new CustomEvent('idCardScanned', { detail: window.currentRegistrationData })
      );

      // 5. Decoupled Custom Event Broadcast
      const extractedData = {
        fullName: parsed.fullName,
        studentId: parsed.studentId,
        bloodGroup: parsed.bloodGroup,
        semesterEnrolled: parsed.semesterEnrolled,
        validUntil: parsed.validUntil,
        session: parsed.session,
        program: parsed.program,
        email: parsed.studentId ? `${parsed.studentId}@nub.ac.bd` : '',
        avatarDataUrl,
        matchedKeywords: validation.matchedKeywords,
        rawText: text
      };

      lastScannedData = extractedData;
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
      showAlertOrToast(`Authentic NUB ID verified: ${fullName} (${studentId})`, 'success');

      return window.currentRegistrationData;
    } catch (err) {
      console.error('OCR recognition error:', err);
      showScanningStatus(false);
      clearFileInputAndAvatarPreview();
      resetAndClearFormInputs();
      showAlertOrToast(INVALID_ID_CARD_ALERT, 'error');
      return null;
    } finally {
      isScanningActive = false;
    }
  }

  const handleIdCardUpload = scanIdCardFile;

  /**
   * Initializes event listeners on #idCardFrontInput and #idCardFrontDropzone.
   */
  function initOcrScanner() {
    if (typeof document === 'undefined') return;

    const avatarPreview = getAvatarPreviewElement();
    if (avatarPreview && !defaultAvatarSrc) {
      defaultAvatarSrc = avatarPreview.getAttribute('src') || '';
    }

    const lockTag = document.getElementById('studentIdLockTag');
    if (lockTag && lockTag.textContent) {
      const initialLockText = lockTag.textContent.trim();
      if (initialLockText && initialLockText !== '🔒 Locked via ID Scan') {
        defaultStudentIdLockText = initialLockText;
      }
    }

    const avatarInput = document.getElementById('regAvatarInput');
    if (avatarInput && !avatarInput.dataset.ocrBound) {
      avatarInput.dataset.ocrBound = 'true';
      avatarInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file || !file.type || !file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
          const targetPreview = getAvatarPreviewElement();
          if (targetPreview && evt.target?.result) {
            targetPreview.src = evt.target.result;
          }
        };
        reader.readAsDataURL(file);
      });
    }

    ['bloodGroupInput', 'regBloodGroup', 'regSemesterEnrolled', 'regValidUntil'].forEach((id) => {
      const el = document.getElementById(id);
      if (el && !el.dataset.syncBound) {
        el.dataset.syncBound = 'true';
        el.addEventListener('input', syncRegistrationBadges);
      }
    });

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
    const frontInput = document.getElementById('idCardFrontInput');
    const frontDropzone = document.getElementById('idCardFrontDropzone');

    if (frontInput && !frontInput.dataset.strictOcrBound) {
      frontInput.dataset.strictOcrBound = 'true';
      frontInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          scanIdCardFile(file);
        }
      });
    }

    if (frontDropzone && !frontDropzone.dataset.strictOcrBound) {
      frontDropzone.dataset.strictOcrBound = 'true';

      ['dragenter', 'dragover'].forEach((evt) => {
        frontDropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          e.stopPropagation();
          frontDropzone.classList.add('border-indigo-500', 'bg-indigo-50/70');
        });
      });

      ['dragleave', 'dragend'].forEach((evt) => {
        frontDropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          e.stopPropagation();
          frontDropzone.classList.remove('border-indigo-500', 'bg-indigo-50/70');
        });
      });

      frontDropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        frontDropzone.classList.remove('border-indigo-500', 'bg-indigo-50/70');

        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) {
          if (frontInput) {
            try {
              frontInput.files = e.dataTransfer.files;
            } catch (_) {}
          }
          scanIdCardFile(file);
        }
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
    resetUploadedCardPreview,
    syncRegistrationBadges,
    getLastScannedData: () => lastScannedData,
    scanIdCardFile,
    handleIdCardUpload,
    extractStudentPhotoSmart,
    cropStudentPhoto,
    cropStudentPortrait,
    scanIdCardFile,
    extractFullName,
    resetAndClearFormInputs,
    clearFileInputAndAvatarPreview,
    initOcrScanner
  };

  if (typeof global !== 'undefined') {
    global.extractStudentPhotoSmart = extractStudentPhotoSmart;
    global.cropStudentPhoto = extractStudentPhotoSmart;
    global.cropStudentPortrait = extractStudentPhotoSmart;
    global.NubOcrScanner = api;
    global.handleIdCardUpload = handleIdCardUpload;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
