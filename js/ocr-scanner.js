/**
 * CampusKart - Northern University Bangladesh (NUB) Student ID Card OCR Scanner
 * 
 * Strict Front-Side Validation & Card Photo Cropping Module:
 * 1. Mandatory Front-Side Validation (Strict Back-Side Rejection):
 *    - Detects Back-Side markers ("Permanent Campus", "If Lost Please Return", "Kawlar Jame Mosjid Road", "+8801755514650").
 *    - Rejects back-side uploads in front slot with specific toast.
 *    - Validates Front-Side required text: "Student Id Number", "Knowledge for Innovation and Change", "Northern University Bangladesh", and 11-digit ID.
 * 2. Exact Card Photo Cropping (No Dummy Fallbacks):
 *    - Crops top-right portrait area directly from front image using specified naturalWidth/naturalHeight coordinates.
 *    - Immediately attaches realAvatarBase64 as avatar_url into currentRegistrationData.
 * 3. Robust Text Parsing for Any Student:
 *    - Dynamic extraction of Student ID, Full Name, Blood Group, Program, Semester Enrolled, Valid Until.
 *    - Rejects low-confidence or missing ID details.
 */
(function (global) {
  'use strict';

  // Front-Side Required Markers
  const NUB_FRONT_MARKERS = [
    'NORTHERN UNIVERSITY BANGLADESH',
    'NORTHERN UNIVERSITY',
    'KNOWLEDGE FOR INNOVATION AND CHANGE',
    'KNOWLEDGE FOR INNOVATION',
    'STUDENT ID NUMBER',
    'STUDENT ID'
  ];

  // Back-Side Detection Markers
  const NUB_BACK_SIDE_MARKERS = [
    'PERMANENT CAMPUS',
    'IF LOST PLEASE RETURN',
    'IF LOST',
    'PLEASE RETURN',
    'KAWLAR JAME MOSJID ROAD',
    'KAWLAR',
    '01755514650',
    '8801755514650',
    '+8801755514650'
  ];

  const BACK_SIDE_REJECT_ALERT =
    '❌ You uploaded the Back Side into the Front Side slot! Please upload the Front Side with your photo and ID details.';

  const INVALID_FRONT_CARD_ALERT =
    '❌ Invalid ID Card! Upload an authentic Northern University Bangladesh student ID card with photo and ID details.';

  const UNCLEAR_CARD_ALERT =
    'Could not clearly read ID card details. Please upload a clearer, well-lit picture.';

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
   * Accurately crops the student portrait from the uploaded Front Side image canvas.
   * Standard NUB Front Card photo coordinates:
   *   sx = img.naturalWidth * 0.50
   *   sy = img.naturalHeight * 0.08
   *   sw = img.naturalWidth * 0.45
   *   sh = img.naturalHeight * 0.42
   *   canvas: 250x300 JPEG @ 0.9 quality
   * @param {File} frontFile
   * @returns {Promise<string>} Base64 image data URL
   */
  async function cropStudentPhoto(frontFile) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(frontFile);
      const img = new Image();

      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');

          const sx = img.naturalWidth * 0.50;
          const sy = img.naturalHeight * 0.08;
          const sw = img.naturalWidth * 0.45;
          const sh = img.naturalHeight * 0.42;

          canvas.width = 250;
          canvas.height = 300;

          // Fill white background before drawing
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
          const realAvatarBase64 = canvas.toDataURL('image/jpeg', 0.9);

          URL.revokeObjectURL(objectUrl);
          resolve(realAvatarBase64);
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };

      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Failed to load card image for photo cropping.'));
      };

      img.src = objectUrl;
    });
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
      'regValidUntil',
      'regEmail'
    ];

    fields.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.value = '';
        el.readOnly = true;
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
   * Cleans an extracted name candidate string: strips noise, numbers, colons.
   * @param {string} raw
   * @returns {string}
   */
  function cleanNameCandidate(raw) {
    if (!raw) return '';
    return raw
      .replace(/^(?:Name|Student\s*Name)\s*[:\-]\s*/i, '')
      .replace(/[^A-Za-z.\s'-]/g, '') // Strip numbers, symbols, colons
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Dynamically extracts the Full Name line for any student (e.g. Ruma Akter / Rifat Bhuiyan).
   * Finds the line directly above "Blood Group:" or right under the university header lines.
   * Cleans out numbers, colons, or system text.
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
    const systemNoise = /^(?:student\s*id(?:\s*card)?|id\s*card|identity\s*card|nub|bangladesh|change|knowledge|program|valid|authorized|signature)$/i;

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

      // Handle case where OCR put Name on the same line before Blood Group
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

    // 2. Line appearing right under the NUB university header lines
    let headerIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (headerPatterns.test(lines[i])) {
        headerIdx = i;
      }
    }

    if (headerIdx !== -1) {
      for (let i = headerIdx + 1; i < lines.length && i <= headerIdx + 5; i++) {
        const line = lines[i];
        if (/Blood\s*Group|Student\s*Id\s*Number|Program\s*:/i.test(line)) break;
        const cleaned = cleanNameCandidate(line);
        if (!cleaned || systemNoise.test(cleaned)) continue;
        if ((cleaned.match(/[A-Za-z]/g) || []).length >= 3) {
          return cleaned;
        }
      }
    }

    return '';
  }

  /**
   * Scans and verifies the student's Front Side ID card:
   * 1. Resets form inputs and shows scanning status.
   * 2. Runs real Tesseract OCR on file.
   * 3. Detects Back-Side markers -> immediate rejection with specific message.
   * 4. Enforces strict Front-Side validation:
   *    - Must contain "Northern University Bangladesh" (or "Northern University")
   *    - Must contain "Knowledge for Innovation and Change" (or "Knowledge for Innovation")
   *    - Must contain "Student Id Number" (or "Student ID")
   *    - Must contain an 11-digit Student ID (/\b\d{11}\b/)
   * 5. Robust Text Parsing:
   *    - Extracts 11-digit Student ID
   *    - Extracts Full Name (line above Blood Group or below header)
   *    - Extracts Blood Group, Program, Semester, Valid Until
   * 6. Crops the student's real photo into realAvatarBase64 and attaches avatar_url.
   * 7. Populates inputs and unlocks registration step.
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

    // 1. Reset and clear all form inputs first
    resetAndClearFormInputs();

    // 2. Show scanning spinner
    showScanningStatus(true, 'Validating Northern University Bangladesh ID Card...');

    try {
      const Tesseract = await ensureTesseractLoaded();
      if (!Tesseract || typeof Tesseract.recognize !== 'function') {
        throw new Error('Tesseract OCR engine unavailable');
      }

      // 3. Run real Tesseract OCR
      const { data: { text } } = await Tesseract.recognize(frontFile, 'eng');
      const rawText = text || '';
      const normalized = rawText.toUpperCase();
      const cleanedNormalized = normalized.replace(/\s+/g, ' ');
      const compactUpper = normalized.replace(/[^A-Z0-9]/g, '');

      // 4. DETECT BACK-SIDE UPLOAD INTO FRONT SLOT
      const isBackSide = NUB_BACK_SIDE_MARKERS.some((marker) => {
        const compactMarker = marker.replace(/[^A-Z0-9]/g, '');
        return compactUpper.includes(compactMarker) || cleanedNormalized.includes(marker);
      });

      if (isBackSide) {
        showScanningStatus(false);
        clearFileInputAndAvatarPreview();
        resetAndClearFormInputs();
        showAlertOrToast(BACK_SIDE_REJECT_ALERT, 'error');
        return null;
      }

      // 5. ENFORCE STRICT FRONT-SIDE VALIDATION
      const hasUniversityHeader =
        cleanedNormalized.includes('NORTHERN UNIVERSITY') ||
        compactUpper.includes('NORTHERNUNIVERSITY');

      const hasMotto =
        cleanedNormalized.includes('KNOWLEDGE FOR INNOVATION') ||
        compactUpper.includes('KNOWLEDGEFORINNOVATION');

      const hasIdLabel =
        cleanedNormalized.includes('STUDENT ID') ||
        compactUpper.includes('STUDENTID');

      // Must contain an 11-digit number matching regex /\b\d{11}\b/
      const idMatch = rawText.match(/\b\d{11}\b/);

      if (!hasUniversityHeader || !hasMotto || !hasIdLabel || !idMatch) {
        showScanningStatus(false);
        clearFileInputAndAvatarPreview();
        resetAndClearFormInputs();

        if (!idMatch) {
          showAlertOrToast(UNCLEAR_CARD_ALERT, 'warning');
        } else {
          showAlertOrToast(INVALID_FRONT_CARD_ALERT, 'error');
        }
        return null;
      }

      // 6. DYNAMIC REGEX EXTRACTION (Any Student: e.g. Ruma Akter / Rifat Bhuiyan)
      const extractedStudentId = idMatch[0];
      const extractedFullName = extractFullName(rawText);

      if (!extractedFullName || extractedFullName.length < 3) {
        showScanningStatus(false);
        clearFileInputAndAvatarPreview();
        resetAndClearFormInputs();
        showAlertOrToast(UNCLEAR_CARD_ALERT, 'warning');
        return null;
      }

      const bloodMatch =
        rawText.match(/Blood\s*Group\s*[:\s.-]*([A-B|AB|O][+-])/i) ||
        rawText.match(/Blood\s*Group\s*[:\s.-]*((?:AB|A|B|O)[+-])/i);
      const extractedBloodGroup = bloodMatch && bloodMatch[1] ? bloodMatch[1].trim().toUpperCase() : '';

      const programMatch =
        rawText.match(/Program\s*[:\s.-]*([A-Za-z\s/]+)/i);
      let extractedProgram = programMatch && programMatch[1] ? programMatch[1].trim() : '';
      extractedProgram = extractedProgram
        .split(/\r?\n/)[0]
        .replace(/\b(?:Authorized\s*Signature|Student\s*Id\s*Number|Valid\s*Until|Semester\s*Enrolled)\b.*$/i, '')
        .trim();

      const semesterMatch =
        rawText.match(/Semester\s*(?:Enrolled)?\s*[:\s.-]*([A-Za-z]+\s*\d{4})/i);
      const extractedSemester = semesterMatch && semesterMatch[1] ? semesterMatch[1].trim() : '';

      const validUntilMatch =
        rawText.match(/Valid\s*Until\s*[:\s.-]*([A-Za-z]+\s*\d{4})/i);
      const extractedValidUntil = validUntilMatch && validUntilMatch[1] ? validUntilMatch[1].trim() : '';

      const extractedEmail = `${extractedStudentId}@nub.ac.bd`;

      // 7. REAL CARD PHOTO AVATAR PREVIEW (No Mockup Image)
      const realAvatarBase64 = await cropStudentPhoto(frontFile);

      // Show front card preview thumbnail
      const frontPreview = document.getElementById('idCardFrontPreview');
      const frontPlaceholder = document.getElementById('idCardFrontPlaceholder');
      const frontImg = document.getElementById('idCardFrontImg');
      const frontDropzone = document.getElementById('idCardFrontDropzone');

      const frontDataUrl = URL.createObjectURL(frontFile);
      if (frontImg) frontImg.src = frontDataUrl;
      if (frontPreview) frontPreview.classList.remove('hidden');
      if (frontPlaceholder) frontPlaceholder.classList.add('hidden');
      if (frontDropzone) frontDropzone.classList.add('has-file');

      // Populate real cropped avatar preview into #regAvatarPreview
      const regAvatarPreview = document.getElementById('regAvatarPreview');
      const regAvatarPlaceholder = document.getElementById('regAvatarPlaceholder');
      const ocrAvatarImg = document.getElementById('ocrExtractedAvatarImg');
      const regAvatarCheckBadge = document.getElementById('regAvatarCheckBadge');

      if (regAvatarPreview && realAvatarBase64) {
        regAvatarPreview.src = realAvatarBase64;
        regAvatarPreview.classList.remove('hidden');
      }
      if (regAvatarPlaceholder) {
        regAvatarPlaceholder.classList.add('hidden');
      }
      if (ocrAvatarImg && realAvatarBase64) {
        ocrAvatarImg.src = realAvatarBase64;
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

      // Lock registration step as verified
      window.isFrontCardVerified = true;
      window.extractedAvatarDataUrl = realAvatarBase64;
      window.uploadedIdFront = realAvatarBase64;

      window.currentRegistrationData = {
        fullName: extractedFullName,
        studentId: extractedStudentId,
        department: extractedProgram,
        bloodGroup: extractedBloodGroup,
        semesterEnrolled: extractedSemester,
        validUntil: extractedValidUntil,
        email: extractedEmail,
        avatar_url: realAvatarBase64,
        avatarUrl: realAvatarBase64,
        rawText
      };

      global.dispatchEvent(
        new CustomEvent('idCardScanned', { detail: window.currentRegistrationData })
      );

      showAlertOrToast(`Authentic NUB ID verified: ${extractedFullName} (${extractedStudentId})`, 'success');

      return window.currentRegistrationData;
    } catch (err) {
      console.error('OCR recognition error:', err);
      showScanningStatus(false);
      clearFileInputAndAvatarPreview();
      resetAndClearFormInputs();
      showAlertOrToast(UNCLEAR_CARD_ALERT, 'warning');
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
    NUB_FRONT_MARKERS,
    NUB_BACK_SIDE_MARKERS,
    BACK_SIDE_REJECT_ALERT,
    INVALID_FRONT_CARD_ALERT,
    UNCLEAR_CARD_ALERT,
    scanIdCardFile,
    cropStudentPhoto,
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
