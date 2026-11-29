/**
 * CampusKart - Northern University Bangladesh (NUB) Student ID Card OCR Scanner
 * 
 * Strict Real OCR Extraction Module:
 * 1. Strict NUB ID Card Verification & Non-ID Rejection:
 *    - Validates presence of official NUB markers (minimum 2):
 *      ["NORTHERN UNIVERSITY BANGLADESH", "NORTHERN UNIVERSITY", "KNOWLEDGE FOR INNOVATION", "STUDENT ID NUMBER", "AUTHORIZED SIGNATURE"]
 *    - AND strict 11-digit Student ID match (/\b\d{11}\b/).
 *    - Strict rejection on non-matching images (selfies, random documents, non-NUB cards).
 * 2. Dynamic Regex Extraction directly from real card text:
 *    - Student ID, Blood Group, Program / Department, Semester Enrolled, Valid Until, Full Name, Institutional Email.
 * 3. Real Card Photo Avatar Preview:
 *    - Crops portrait avatar directly from uploaded card canvas into #regAvatarPreview (no stock images).
 */
(function (global) {
  'use strict';

  const NUB_OFFICIAL_MARKERS = [
    'NORTHERN UNIVERSITY BANGLADESH',
    'NORTHERN UNIVERSITY',
    'KNOWLEDGE FOR INNOVATION',
    'STUDENT ID NUMBER',
    'AUTHORIZED SIGNATURE'
  ];

  const INVALID_CARD_ALERT =
    '❌ Invalid ID Card! Upload an authentic Northern University Bangladesh student ID card.';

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
   * Loads an image file onto an HTML5 canvas for cropping and returns the data URL.
   * @param {File} file
   * @returns {Promise<{ sourceCanvas: HTMLCanvasElement, dataUrl: string }>}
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

          const sourceCanvas = document.createElement('canvas');
          sourceCanvas.width = width;
          sourceCanvas.height = height;
          const sourceCtx = sourceCanvas.getContext('2d');
          sourceCtx.fillStyle = '#ffffff';
          sourceCtx.fillRect(0, 0, width, height);
          sourceCtx.drawImage(img, 0, 0, width, height);

          resolve({ sourceCanvas, dataUrl });
        };

        img.src = dataUrl;
      };

      reader.readAsDataURL(file);
    });
  }

  /**
   * Crops the student portrait area from the uploaded NUB ID card canvas.
   * Generates a square avatar data URL directly from the card.
   * @param {HTMLCanvasElement} sourceCanvas
   * @returns {string}
   */
  function cropAvatarFromCanvas(sourceCanvas) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;

    // Top-right portrait coordinates for official NUB Student ID card layout
    const cropX = Math.max(0, Math.round(w * 0.65));
    const cropY = Math.max(0, Math.round(h * 0.12));
    const cropW = Math.max(1, Math.min(w - cropX, Math.round(w * 0.30)));
    const cropH = Math.max(1, Math.min(h - cropY, Math.round(h * 0.45)));

    const outputSize = 240;
    const avatarCanvas = document.createElement('canvas');
    avatarCanvas.width = outputSize;
    avatarCanvas.height = outputSize;

    const ctx = avatarCanvas.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, outputSize, outputSize);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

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
   * Resets and clears all registration form inputs and stored student state.
   */
  function resetAndClearFormInputs() {
    const fields = [
      'regName',
      'regStudentId',
      'regDepartment',
      'regBloodGroup',
      'regSemesterEnrolled',
      'regValidUntil',
      'regEmail'
    ];

    fields.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.value = '';
        el.readOnly = false;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    window.currentRegistrationData = null;

    const ocrBadge = document.getElementById('ocrExtractedBadge');
    if (ocrBadge) ocrBadge.classList.add('hidden');
  }

  /**
   * Clears the file input, dropzone preview, and avatar preview elements.
   */
  function clearFileInputAndAvatarPreview() {
    const frontInput = document.getElementById('idCardFrontInput');
    if (frontInput) frontInput.value = '';

    const frontPreview = document.getElementById('idCardFrontPreview');
    const frontPlaceholder = document.getElementById('idCardFrontPlaceholder');
    const frontImg = document.getElementById('idCardFrontImg');
    const frontDropzone = document.getElementById('idCardFrontDropzone');

    if (frontImg) frontImg.src = '';
    if (frontPreview) frontPreview.classList.add('hidden');
    if (frontPlaceholder) frontPlaceholder.classList.remove('hidden');
    if (frontDropzone) frontDropzone.classList.remove('has-file');

    const regAvatarPreview = document.getElementById('regAvatarPreview');
    const regAvatarPlaceholder = document.getElementById('regAvatarPlaceholder');
    const ocrAvatarImg = document.getElementById('ocrExtractedAvatarImg');
    const regAvatarCheckBadge = document.getElementById('regAvatarCheckBadge');

    if (regAvatarPreview) {
      regAvatarPreview.src = '';
      regAvatarPreview.classList.add('hidden');
    }
    if (regAvatarPlaceholder) {
      regAvatarPlaceholder.classList.remove('hidden');
    }
    if (ocrAvatarImg) {
      ocrAvatarImg.src = '';
      ocrAvatarImg.classList.add('hidden');
    }
    if (regAvatarCheckBadge) {
      regAvatarCheckBadge.classList.add('hidden');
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
      global.showToast(message, type);
    } else {
      global.alert(message);
    }

    if (typeof global.showAuthAlert === 'function') {
      global.showAuthAlert(message, type === 'success' ? 'success' : 'error');
    }
  }

  /**
   * Cleans an extracted name candidate string.
   * @param {string} raw
   * @returns {string}
   */
  function cleanNameCandidate(raw) {
    if (!raw) return '';
    return raw
      .replace(/^Name\s*[:\-]\s*/i, '')
      .replace(/^[^A-Za-z]+/, '')
      .replace(/[^A-Za-z.]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Dynamically extracts the Full Name line appearing directly before "Blood Group"
   * or under the NUB university header.
   * @param {string} text
   * @returns {string}
   */
  function extractFullName(text) {
    if (!text || typeof text !== 'string') return '';

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const bloodIdx = lines.findIndex((l) => /Blood\s*Group/i.test(l));
    const headerPatterns = /NORTHERN\s+UNIVERSITY|Knowledge\s+for\s+Innovation/i;
    const noisePattern = /^(?:student\s*id(?:\s*card)?|id\s*card|identity\s*card|nub|bangladesh|change|knowledge)$/i;

    // 1. Line appearing directly before "Blood Group"
    if (bloodIdx > 0) {
      for (let i = bloodIdx - 1; i >= 0; i--) {
        const line = lines[i];
        if (headerPatterns.test(line)) break;
        const cleaned = cleanNameCandidate(line);
        if (!cleaned || noisePattern.test(cleaned) || /\d/.test(cleaned)) continue;
        if ((cleaned.match(/[A-Za-z]/g) || []).length >= 3) {
          return cleaned;
        }
      }

      // Handle case where OCR puts Name on the same line before Blood Group
      const beforeBlood = lines[bloodIdx].split(/Blood\s*Group/i)[0];
      const cleanedSameLine = cleanNameCandidate(beforeBlood);
      if (
        cleanedSameLine &&
        !noisePattern.test(cleanedSameLine) &&
        !/\d/.test(cleanedSameLine) &&
        (cleanedSameLine.match(/[A-Za-z]/g) || []).length >= 3
      ) {
        return cleanedSameLine;
      }
    }

    // 2. Line appearing under the NUB university header
    let headerIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (headerPatterns.test(lines[i])) {
        headerIdx = i;
      }
    }

    if (headerIdx !== -1) {
      for (let i = headerIdx + 1; i < lines.length && i <= headerIdx + 5; i++) {
        const line = lines[i];
        if (/Blood\s*Group|Student\s*ID\s*Number|Program\s*:/i.test(line)) break;
        const cleaned = cleanNameCandidate(line);
        if (!cleaned || noisePattern.test(cleaned) || /\d/.test(cleaned)) continue;
        if ((cleaned.match(/[A-Za-z]/g) || []).length >= 3) {
          return cleaned;
        }
      }
    }

    return '';
  }

  /**
   * Core scan & verification function:
   * 1. Resets and clears all form inputs first.
   * 2. Shows scanning status: "Validating Northern University Bangladesh ID Card...".
   * 3. Runs real Tesseract OCR on file: const { data: { text } } = await Tesseract.recognize(file, 'eng');
   * 4. Converts text to uppercase: const normalized = text.toUpperCase();
   * 5. Enforces strict validation:
   *    - Must contain at least TWO official markers:
   *      ["NORTHERN UNIVERSITY BANGLADESH", "NORTHERN UNIVERSITY", "KNOWLEDGE FOR INNOVATION", "STUDENT ID NUMBER", "AUTHORIZED SIGNATURE"]
   *    - AND must contain an 11-digit number matching /\b\d{11}\b/.
   *    - If checks fail: abort execution, do NOT populate fields, show alert/toast, clear file input & avatar preview, return early.
   * 6. Dynamic Regex Extraction:
   *    - Student ID: text.match(/\b\d{11}\b/)[0]
   *    - Blood Group: text.match(/Blood\s*Group\s*:\s*([A-B|AB|O][+-])/i)?.[1]?.trim() || ""
   *    - Program / Department: text.match(/Program\s*:\s*([A-Za-z\s/]+)/i)?.[1]?.trim() || ""
   *    - Semester Enrolled: text.match(/Semester\s*(?:Enrolled)?\s*:\s*([A-Za-z]+\s*\d{4})/i)?.[1]?.trim() || ""
   *    - Valid Until: text.match(/Valid\s*Until\s*:\s*([A-Za-z]+\s*\d{4})/i)?.[1]?.trim() || ""
   *    - Full Name: extracted line before Blood Group or under NUB header
   *    - Institutional Email: `${extractedStudentId}@nub.ac.bd`
   * 7. Real Card Photo Avatar Preview:
   *    - Crop portrait from canvas into #regAvatarPreview (no stock image).
   * @param {File} file
   * @returns {Promise<object|null>}
   */
  async function scanIdCardFile(file) {
    if (!file) return null;

    if (isScanningActive) {
      console.warn('OCR scanning already in progress, skipping duplicate call.');
      return null;
    }
    isScanningActive = true;

    // 1. Reset and clear all form inputs first
    resetAndClearFormInputs();

    // 2. Show a spinner or scanning status: "Validating Northern University Bangladesh ID Card..."
    showScanningStatus(true, 'Validating Northern University Bangladesh ID Card...');

    try {
      const Tesseract = await ensureTesseractLoaded();
      if (!Tesseract || typeof Tesseract.recognize !== 'function') {
        throw new Error('Tesseract OCR engine unavailable');
      }

      // 3. Run real Tesseract OCR
      const { data: { text } } = await Tesseract.recognize(file, 'eng');

      // 4. Convert text to uppercase: const normalized = text.toUpperCase();
      const rawText = text || '';
      const normalized = rawText.toUpperCase();
      const cleanedNormalized = normalized.replace(/\s+/g, ' ');

      // 5. Enforce Strict Validation:
      // Check if the card contains official markers. The text MUST contain at least TWO of:
      // ["NORTHERN UNIVERSITY BANGLADESH", "NORTHERN UNIVERSITY", "KNOWLEDGE FOR INNOVATION", "STUDENT ID NUMBER", "AUTHORIZED SIGNATURE"]
      let markerCount = 0;
      for (const marker of NUB_OFFICIAL_MARKERS) {
        if (cleanedNormalized.includes(marker)) {
          markerCount++;
        }
      }

      // AND it must contain an 11-digit number matching regex /\b\d{11}\b/
      const idMatch = rawText.match(/\b\d{11}\b/);

      // IF ANY OF THESE CHECKS FAIL (e.g. random selfie, landscape, random paper, non-NUB card):
      if (markerCount < 2 || !idMatch) {
        // Immediately abort execution
        // Do NOT populate any field
        showScanningStatus(false);
        clearFileInputAndAvatarPreview();
        resetAndClearFormInputs();

        // Show an alert or toast: "❌ Invalid ID Card! Upload an authentic Northern University Bangladesh student ID card."
        showAlertOrToast(INVALID_CARD_ALERT, 'error');

        // Return early
        return null;
      }

      // 6. Dynamic Regex Extraction (Only from Real Card Text):
      const extractedStudentId = (rawText.match(/\b\d{11}\b/) || [])[0] || idMatch[0];

      const extractedBloodGroup = (
        rawText.match(/Blood\s*Group\s*:\s*([A-B|AB|O][+-])/i)?.[1] ||
        rawText.match(/Blood\s*Group\s*[:\s.-]*((?:AB|A|B|O)[+-])/i)?.[1] ||
        ""
      ).trim().toUpperCase();

      const rawProgram = (rawText.match(/Program\s*:\s*([A-Za-z\s/]+)/i)?.[1] || "").trim();
      const extractedProgram = rawProgram
        .split(/\r?\n/)[0]
        .replace(/\b(?:Authorized\s*Signature|Student\s*Id\s*Number|Valid\s*Until|Semester\s*Enrolled)\b.*$/i, '')
        .trim();

      const extractedSemester = (
        rawText.match(/Semester\s*(?:Enrolled)?\s*:\s*([A-Za-z]+\s*\d{4})/i)?.[1] ||
        rawText.match(/Semester\s*Enrolled\s*[:\s.-]*([A-Za-z]+\s*\d{4})/i)?.[1] ||
        ""
      ).trim();

      const extractedValidUntil = (
        rawText.match(/Valid\s*Until\s*:\s*([A-Za-z]+\s*\d{4})/i)?.[1] ||
        rawText.match(/Valid\s*Until\s*[:\s.-]*([A-Za-z]+\s*\d{4})/i)?.[1] ||
        ""
      ).trim();

      const extractedFullName = extractFullName(rawText);
      const extractedEmail = `${extractedStudentId}@nub.ac.bd`;

      // 7. Real Card Photo Avatar Preview:
      // When an authentic card is detected, crop the avatar image area from the uploaded canvas/image directly into #regAvatarPreview.
      // Do not display any pre-saved stock image.
      const { sourceCanvas, dataUrl } = await loadImageToCanvas(file);
      const avatarDataUrl = cropAvatarFromCanvas(sourceCanvas);

      // Show front card preview thumbnail
      const frontPreview = document.getElementById('idCardFrontPreview');
      const frontPlaceholder = document.getElementById('idCardFrontPlaceholder');
      const frontImg = document.getElementById('idCardFrontImg');
      const frontDropzone = document.getElementById('idCardFrontDropzone');

      if (frontImg) frontImg.src = dataUrl;
      if (frontPreview) frontPreview.classList.remove('hidden');
      if (frontPlaceholder) frontPlaceholder.classList.add('hidden');
      if (frontDropzone) frontDropzone.classList.add('has-file');

      // Populate real cropped avatar preview (no stock image)
      const regAvatarPreview = document.getElementById('regAvatarPreview');
      const regAvatarPlaceholder = document.getElementById('regAvatarPlaceholder');
      const ocrAvatarImg = document.getElementById('ocrExtractedAvatarImg');
      const regAvatarCheckBadge = document.getElementById('regAvatarCheckBadge');

      if (regAvatarPreview && avatarDataUrl) {
        regAvatarPreview.src = avatarDataUrl;
        regAvatarPreview.classList.remove('hidden');
      }
      if (regAvatarPlaceholder) {
        regAvatarPlaceholder.classList.add('hidden');
      }
      if (ocrAvatarImg && avatarDataUrl) {
        ocrAvatarImg.src = avatarDataUrl;
        ocrAvatarImg.classList.remove('hidden');
      }
      if (regAvatarCheckBadge) {
        regAvatarCheckBadge.classList.remove('hidden');
      }

      // Populate form inputs
      const regName = document.getElementById('regName');
      const regStudentId = document.getElementById('regStudentId');
      const regDepartment = document.getElementById('regDepartment');
      const regBloodGroup = document.getElementById('regBloodGroup');
      const regSemesterEnrolled = document.getElementById('regSemesterEnrolled');
      const regValidUntil = document.getElementById('regValidUntil');
      const regEmail = document.getElementById('regEmail');

      if (regName) regName.value = extractedFullName;
      if (regStudentId) {
        regStudentId.value = extractedStudentId;
        regStudentId.readOnly = true;
      }
      if (regDepartment) regDepartment.value = extractedProgram;
      if (regBloodGroup) regBloodGroup.value = extractedBloodGroup;
      if (regSemesterEnrolled) regSemesterEnrolled.value = extractedSemester;
      if (regValidUntil) regValidUntil.value = extractedValidUntil;
      if (regEmail) regEmail.value = extractedEmail;

      const ocrBadge = document.getElementById('ocrExtractedBadge');
      if (ocrBadge) ocrBadge.classList.remove('hidden');

      showScanningStatus(false);

      window.currentRegistrationData = {
        fullName: extractedFullName,
        studentId: extractedStudentId,
        department: extractedProgram,
        bloodGroup: extractedBloodGroup,
        semesterEnrolled: extractedSemester,
        validUntil: extractedValidUntil,
        email: extractedEmail,
        avatarUrl: avatarDataUrl,
        rawText
      };

      global.dispatchEvent(
        new CustomEvent('idCardScanned', { detail: window.currentRegistrationData })
      );

      showAlertOrToast(`Authentic NUB ID verified: ${extractedStudentId}`, 'success');

      return window.currentRegistrationData;
    } catch (err) {
      console.error('OCR recognition error:', err);
      showScanningStatus(false);
      clearFileInputAndAvatarPreview();
      resetAndClearFormInputs();
      showAlertOrToast(INVALID_CARD_ALERT, 'error');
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
          frontDropzone.classList.add('dropzone-dragover', 'ring-2', 'ring-indigo-500');
        });
      });

      ['dragleave', 'dragend'].forEach((evt) => {
        frontDropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          e.stopPropagation();
          frontDropzone.classList.remove('dropzone-dragover', 'ring-2', 'ring-indigo-500');
        });
      });

      frontDropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        frontDropzone.classList.remove('dropzone-dragover', 'ring-2', 'ring-indigo-500');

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
    NUB_OFFICIAL_MARKERS,
    INVALID_CARD_ALERT,
    scanIdCardFile,
    cropAvatarFromCanvas,
    extractFullName,
    resetAndClearFormInputs,
    clearFileInputAndAvatarPreview,
    initOcrScanner
  };

  if (typeof global !== 'undefined') {
    global.NubOcrScanner = api;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
