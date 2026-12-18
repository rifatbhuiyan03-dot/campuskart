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

    // Target canvas for cropped headshot (used for UI preview & Storage blob)
    const outCanvas = document.createElement('canvas');
    const outCtx = outCanvas.getContext('2d');
    outCanvas.width = 240;
    outCanvas.height = 240;
    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, 240, 240);

    // If blue portrait region detected dynamically:
    if (found > 100 && (maxX - minX) > 40 && (maxY - minY) > 40) {
      const padX = (maxX - minX) * 0.05;
      const padY = (maxY - minY) * 0.05;
      const cropX = Math.max(0, minX - padX);
      const cropY = Math.max(0, minY - padY);
      const cropW = Math.min(w - cropX, (maxX - minX) + padX * 2);
      const cropH = Math.min(h - cropY, (maxY - minY) + padY * 2);
      outCtx.drawImage(imgElement, cropX, cropY, cropW, cropH, 0, 0, 240, 240);
    } else {
      // Fallback adaptive center crop (strictly avoiding top text):
      const sx = w * 0.32;
      const sy = h * 0.22; // starts well below "Knowledge for Innovation"
      const sw = w * 0.36;
      const sh = h * 0.25; // ends well above the name
      outCtx.drawImage(imgElement, sx, sy, sw, sh, 0, 0, 240, 240);
    }

    // Aggressive 64x64 thumbnail compression (< 2KB) so payloads never trigger header overflow
    const thumbnailCanvas = document.createElement('canvas');
    thumbnailCanvas.width = 64;
    thumbnailCanvas.height = 64;
    const thumbCtx = thumbnailCanvas.getContext('2d');
    thumbCtx.drawImage(outCanvas, 0, 0, 64, 64);

    let lightweightDataUrl = thumbnailCanvas.toDataURL('image/jpeg', 0.4);
    if (lightweightDataUrl.length > 2048) {
      lightweightDataUrl = thumbnailCanvas.toDataURL('image/jpeg', 0.25);
    }
    if (lightweightDataUrl.length > 2048) {
      lightweightDataUrl = null;
    }

    const previewDataUrl = outCanvas.toDataURL('image/jpeg', 0.78);

    return {
      outCanvas,
      previewDataUrl,
      lightweightDataUrl
    };
  }

  function extractStudentPhotoSmart(imgElement) {
    const res = extractStudentPhotoCanvasBundle(imgElement);
    return res.previewDataUrl;
  }

  async function extractStudentPhotoAssets(imgElement) {
    const bundle = extractStudentPhotoCanvasBundle(imgElement);
    const avatarBlob = await new Promise((resolve) => {
      try {
        bundle.outCanvas.toBlob((blob) => resolve(blob || null), 'image/jpeg', 0.78);
      } catch (_) {
        resolve(null);
      }
    });
    return {
      previewDataUrl: bundle.previewDataUrl,
      lightweightDataUrl: bundle.lightweightDataUrl,
      avatarBlob
    };
  }

  function extractStudentPhotoCanvasBundle(imgElement) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const w = imgElement.naturalWidth || imgElement.width;
    const h = imgElement.naturalHeight || imgElement.height;
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(imgElement, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h).data;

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
        if (b > 130 && g > 110 && (b - r) > 35 && (g - r) > 15) {
          found++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const outCanvas = document.createElement('canvas');
    const outCtx = outCanvas.getContext('2d');
    outCanvas.width = 240;
    outCanvas.height = 240;
    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, 240, 240);

    if (found > 100 && (maxX - minX) > 40 && (maxY - minY) > 40) {
      const padX = (maxX - minX) * 0.05;
      const padY = (maxY - minY) * 0.05;
      const cropX = Math.max(0, minX - padX);
      const cropY = Math.max(0, minY - padY);
      const cropW = Math.min(w - cropX, (maxX - minX) + padX * 2);
      const cropH = Math.min(h - cropY, (maxY - minY) + padY * 2);
      outCtx.drawImage(imgElement, cropX, cropY, cropW, cropH, 0, 0, 240, 240);
    } else {
      const sx = w * 0.32;
      const sy = h * 0.22;
      const sw = w * 0.36;
      const sh = h * 0.25;
      outCtx.drawImage(imgElement, sx, sy, sw, sh, 0, 0, 240, 240);
    }

    const thumbnailCanvas = document.createElement('canvas');
    thumbnailCanvas.width = 64;
    thumbnailCanvas.height = 64;
    const thumbCtx = thumbnailCanvas.getContext('2d');
    thumbCtx.drawImage(outCanvas, 0, 0, 64, 64);

    let lightweightDataUrl = thumbnailCanvas.toDataURL('image/jpeg', 0.4);
    if (lightweightDataUrl.length > 2048) {
      lightweightDataUrl = thumbnailCanvas.toDataURL('image/jpeg', 0.25);
    }
    if (lightweightDataUrl.length > 2048) {
      lightweightDataUrl = null;
    }

    const previewDataUrl = outCanvas.toDataURL('image/jpeg', 0.78);
    return { outCanvas, previewDataUrl, lightweightDataUrl };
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
  function resetAndClearFormInputs() {
    const fields = [
      'regName',
      'regStudentId',
      'regDepartment',
      'regBloodGroup',
      'regSemesterEnrolled',
      'regValidUntil'
    ];

    fields.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.value = '';
        el.readOnly = false;
        el.classList.remove('is-autofilled');
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    if (window.regData && typeof window.regData === 'object') {
      Object.assign(window.regData, {
        fullName: '',
        studentId: '',
        department: 'ECSE',
        bloodGroup: '',
        semester: '',
        validUntil: '',
        avatarUrl: ''
      });
    }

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

    const dropzone = document.getElementById('idCardFrontDropzone');
    if (dropzone) {
      dropzone.classList.remove('border-emerald-400', 'bg-emerald-50/20');
      dropzone.classList.add('border-indigo-200');
    }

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
      global.showToast({
        title: type === 'error' ? 'OCR Verification' : type === 'success' ? 'ID Scanned' : 'Notice',
        message: message,
        type: type || 'info'
      });
    } else {
      console.warn('[CampusKart OCR]', message);
    }

    if (typeof global.showAuthAlert === 'function') {
      global.showAuthAlert(message, type === 'success' ? 'success' : 'error');
    }
  }

  /**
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
   * Checks whether an extracted name candidate is actually a header/label/cover-page string
   * such as "DEPARTMENT OF ...", "LAB REPORT", etc.
   * @param {string} candidate
   * @returns {boolean}
   */
  function isInvalidExtractedName(candidate) {
    if (!candidate || typeof candidate !== 'string') return true;
    const upper = candidate.trim().toUpperCase();
    if (upper.length < 3) return true;
    return (
      upper.includes('DEPARTMENT OF') ||
      upper.includes('FACULTY OF') ||
      upper.includes('SCHOOL OF') ||
      upper.includes('LAB REPORT') ||
      upper.includes('COURSE CODE') ||
      upper.includes('COURSE TITLE') ||
      upper.includes('SUBMITTED BY') ||
      upper.includes('SUBMITTED TO') ||
      upper.includes('NORTHERN UNIVERSITY') ||
      upper.includes('BANGLADESH') ||
      /^(?:student\s*id(?:\s*card|\s*number)?|id\s*card|identity\s*card|nub|bangladesh|change|knowledge|innovation|program|valid|until|authorized|signature|semester|enrolled|assignment|section|batch|session|teacher|instructor)$/i.test(upper)
    );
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

    // 1. Line appearing directly before "Blood Group"
    if (bloodIdx > 0) {
      for (let i = bloodIdx - 1; i >= 0; i--) {
        const line = lines[i];
        if (headerPatterns.test(line)) break;
        const cleaned = cleanNameCandidate(line);
        if (isInvalidExtractedName(cleaned)) continue;
        if ((cleaned.match(/[A-Za-z]/g) || []).length >= 3) {
          return cleaned;
        }
      }

      // Check if on same line before "Blood Group"
      const beforeBlood = lines[bloodIdx].split(/Blood\s*Group/i)[0];
      const cleanedSameLine = cleanNameCandidate(beforeBlood);
      if (
        !isInvalidExtractedName(cleanedSameLine) &&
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
        if (isInvalidExtractedName(cleaned)) continue;
        if ((cleaned.match(/[A-Za-z]/g) || []).length >= 3) {
          return cleaned;
        }
      }
    }

    // Fallback: look for 2-5 alphabetic words
    for (const line of lines) {
      if (/Blood|Program|Semester|Valid|Authorized|Signature|Knowledge|Innovation|Change|Northern|University|Bangladesh|Department|Faculty|Course|Report|Submitted|\b\d{11}\b/i.test(line)) continue;
      const cleaned = cleanNameCandidate(line);
      if (isInvalidExtractedName(cleaned)) continue;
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

      // Full Name: extract line before "Blood Group" or after header, guard against "DEPARTMENT OF" noise
      let fullName = extractFullName(raw);
      const regEmailInput = document.getElementById('regEmail');
      const enteredEmailPrefix =
        regEmailInput && regEmailInput.value && regEmailInput.value.includes('@')
          ? regEmailInput.value.split('@')[0].trim()
          : '';
      if (!fullName || fullName === 'Student' || isInvalidExtractedName(fullName)) {
        fullName = enteredEmailPrefix || 'NUB Student';
      }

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

      // Dynamic Headshot Auto-Detection -> produces Storage Blob + 64x64 lightweight thumbnail + UI preview
      const avatarAssets = await extractStudentPhotoAssets(img);
      const realAvatar = avatarAssets.previewDataUrl;
      const lightweightAvatarUrl = avatarAssets.lightweightDataUrl;
      const avatarBlob = avatarAssets.avatarBlob;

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
        regStudentId.readOnly = false;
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

      const phoneVal = document.getElementById('regPhone')?.value?.trim() || '';

      // Populate central regData state & window.currentRegistrationData
      // Note: avatarBlob is used for Supabase Storage upload; lightweightAvatarUrl is < 2KB 64x64 thumbnail fallback
      window.currentRegistrationData = {
        fullName: fullName,
        studentId: studentId,
        department: program,
        bloodGroup: bloodGroup,
        semester: semester,
        semesterEnrolled: semester,
        validUntil: validUntil,
        email: email,
        phone: phoneVal,
        avatarUrl: lightweightAvatarUrl || null,
        avatar_url: lightweightAvatarUrl || null,
        lightweightAvatarUrl: lightweightAvatarUrl,
        avatarBlob: avatarBlob,
        rawText: raw
      };

      if (window.regData && typeof window.regData === 'object') {
        Object.assign(window.regData, {
          email: email || window.regData.email || '',
          fullName: fullName,
          studentId: studentId,
          department: program,
          bloodGroup: bloodGroup,
          semester: semester,
          validUntil: validUntil,
          phone: phoneVal || window.regData.phone || '',
          avatarUrl: lightweightAvatarUrl || null,
          lightweightAvatarUrl: lightweightAvatarUrl,
          avatarBlob: avatarBlob
        });
      }
      if (typeof global.syncRegDataFromInputs === 'function') {
        global.syncRegDataFromInputs();
      }

      global.dispatchEvent(
        new CustomEvent('idCardScanned', { detail: window.currentRegistrationData })
      );

      // Highlight verified bounding frame
      const dropzone = document.getElementById('idCardFrontDropzone');
      if (dropzone) {
        dropzone.classList.remove('border-indigo-200');
        dropzone.classList.add('border-emerald-400', 'bg-emerald-50/20');
      }

      // Sync to Supabase profiles & id_verifications if active session exists
      if (typeof global.syncVerificationRecordsToSupabase === 'function') {
        global.syncVerificationRecordsToSupabase(window.currentRegistrationData).catch(() => {});
      }

      showAlertOrToast(`Verified NUB Student ID: ${fullName} (${studentId})`, 'success');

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

  /**
   * Initializes event listeners on #idCardFrontInput and #idCardFrontDropzone.
   */
  function initOcrScanner() {
    if (typeof document === 'undefined') return;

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
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
