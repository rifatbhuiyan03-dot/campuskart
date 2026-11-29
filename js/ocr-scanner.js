/**
 * CampusKart - Northern University Bangladesh (NUB) Student ID Card OCR Scanner
 * 
 * High-Accuracy OCR & Face Cropping Engine:
 * 1. Pre-process Image via Canvas for Accurate OCR:
 *    - Loads image on offscreen canvas.
 *    - Converts to grayscale & applies contrast boost before Tesseract.js.
 * 2. Flexible & Robust Front-Side NUB Card Validation:
 *    - At least TWO flexible university tokens (Northern, University, Bangladesh, Innovation, Change, Student, Blood, Signature).
 *    - 11-digit NUB Student ID (4\d{10} or \d{11}).
 *    - Strict rejection of Back Side in Front Slot with exact toast.
 * 3. Back-Side Verification (Optional Slot):
 *    - Validates "Northern Education Group", "NEG", "Kawlar", or "+880".
 *    - Marks back slot as "✓ Back Verified".
 * 4. Accurate Face Cropping from NUB Front Card:
 *    - Dynamic 300x360 canvas from natural dimensions (sx=0.48, sy=0.05, sw=0.48, sh=0.42).
 *    - Automatically sets #regAvatarPreview and window.currentRegistrationData.avatarUrl.
 * 5. Dynamic Field Extraction:
 *    - Student ID, Blood Group, Semester, Valid Until, Program, Full Name, Institutional Email.
 */
(function (global) {
  'use strict';

  // Front-Side Flexible University Tokens (At least 2 must match)
  const UNIVERSITY_TOKENS = [
    /NORTHERN/i,
    /UNIVERSITY/i,
    /BANGLADESH/i,
    /INNOVATION/i,
    /CHANGE/i,
    /STUDENT/i,
    /BLOOD/i,
    /SIGNATURE/i
  ];

  // Back-Side Detection Markers
  const BACK_SIDE_PATTERNS = [
    /PERMANENT\s*CAMPUS/i,
    /KAWLAR/i,
    /HAJJ\s*CAMP/i,
    /EDUCATION\s*GROUP/i,
    /\+?88017555/i,
    /01755514650/i
  ];

  // Back-Side Verification Markers (Optional slot verification)
  const BACK_SIDE_VERIFY_PATTERNS = [
    /NORTHERN\s*EDUCATION\s*GROUP/i,
    /\bNEG\b/i,
    /KAWLAR/i,
    /\+?880/i,
    /PERMANENT\s*CAMPUS/i,
    /IF\s*LOST/i
  ];

  const BACK_SIDE_IN_FRONT_ALERT =
    '❌ This is the Back Side! Please upload the Front Side with your photo.';

  const INVALID_ID_CARD_ALERT =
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
   * Pre-process image via offscreen canvas for accurate OCR:
   * 1. Loads image into offscreen canvas.
   * 2. Upscales small mobile captures (<1200px width) for sharpness.
   * 3. Converts pixels to grayscale using standard luminance weights.
   * 4. Applies a contrast boost to clarify faded print ("NORTHERN UNIVE E", digits, etc.).
   * @param {File|Blob} file
   * @returns {Promise<{ canvas: HTMLCanvasElement, dataUrl: string, img: HTMLImageElement }>}
   */
  async function preprocessImageForOcr(file) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();

      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;

          // Upscale if below 1200px width so faded or small text is captured crisply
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

          const imgData = ctx.getImageData(0, 0, width, height);
          const d = imgData.data;

          // Contrast boost factor
          const contrast = 45; // slight contrast boost
          const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));

          for (let i = 0; i < d.length; i += 4) {
            // Standard luminance grayscale
            const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            // Apply contrast boost
            const boosted = factor * (gray - 128) + 128;
            const clamped = boosted < 0 ? 0 : (boosted > 255 ? 255 : boosted);

            d[i] = clamped;
            d[i + 1] = clamped;
            d[i + 2] = clamped;
          }

          ctx.putImageData(imgData, 0, 0);
          const dataUrl = canvas.toDataURL('image/png');

          URL.revokeObjectURL(objectUrl);
          resolve({ canvas, dataUrl, img });
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };

      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Failed to load image for OCR pre-processing.'));
      };

      img.src = objectUrl;
    });
  }

  /**
   * Accurate Face Cropping from NUB Front Card:
   * Upper-right area targeting the photo box beside the university logo.
   * Uses natural dimensions of the original full-color image.
   * @param {HTMLImageElement|File|Blob} imgOrFile
   * @returns {Promise<string>} Base64 JPEG data URL
   */
  async function cropStudentPhoto(imgOrFile) {
    return new Promise((resolve, reject) => {
      function doCrop(img) {
        try {
          const cropCanvas = document.createElement('canvas');
          const ctx = cropCanvas.getContext('2d');
          cropCanvas.width = 300;
          cropCanvas.height = 360;

          // Background fill
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);

          // Coordinates targeting the photo box:
          const sx = img.naturalWidth * 0.48;
          const sy = img.naturalHeight * 0.05;
          const sw = img.naturalWidth * 0.48;
          const sh = img.naturalHeight * 0.42;

          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cropCanvas.width, cropCanvas.height);
          const extractedPhotoDataUrl = cropCanvas.toDataURL('image/jpeg', 0.92);

          resolve(extractedPhotoDataUrl);
        } catch (err) {
          reject(err);
        }
      }

      if (imgOrFile instanceof HTMLImageElement && imgOrFile.complete && imgOrFile.naturalWidth > 0) {
        doCrop(imgOrFile);
      } else {
        const objectUrl = (imgOrFile instanceof File || imgOrFile instanceof Blob)
          ? URL.createObjectURL(imgOrFile)
          : (typeof imgOrFile === 'string' ? imgOrFile : null);

        if (!objectUrl) {
          reject(new Error('Invalid image source for photo cropping.'));
          return;
        }

        const img = new Image();
        img.onload = () => {
          doCrop(img);
          if (imgOrFile instanceof File || imgOrFile instanceof Blob) {
            URL.revokeObjectURL(objectUrl);
          }
        };

        img.onerror = () => {
          if (imgOrFile instanceof File || imgOrFile instanceof Blob) {
            URL.revokeObjectURL(objectUrl);
          }
          reject(new Error('Failed to load card image for photo cropping.'));
        };

        img.src = objectUrl;
      }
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
      .replace(/[^A-Za-z.\s'-]/g, ' ') // Strip numbers, symbols, colons
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Dynamically extracts the Full Name line for any student (e.g. Ruma Akter / Rifat Bhuiyan).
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

      // Handle case where OCR placed Name on the same line before Blood Group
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
      const words = cleaned.split(' ').filter(w => w.length >= 2);
      if (words.length >= 2 && words.length <= 5) {
        return cleaned;
      }
    }

    return 'Student';
  }

  /**
   * Scans and verifies the student's Front Side ID card:
   * 1. Pre-process image via canvas (grayscale + contrast boost).
   * 2. Runs Tesseract OCR on pre-processed canvas.
   * 3. Validates:
   *    c) NOT Back Side (reject immediately with specific toast if detected).
   *    a) University Token Match (at least 2 tokens).
   *    b) Contains 11-digit NUB Student ID.
   * 4. Accurate face cropping (300x360 @ 0.92 JPEG) using natural coordinates.
   * 5. Dynamic field extraction (ID, Blood Group, Semester, Valid Until, Program, Name, Email).
   * 6. Populates UI inputs and sets window.isFrontCardVerified.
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
    showScanningStatus(true, 'Enhancing image & validating NUB Front ID Card...');

    try {
      const Tesseract = await ensureTesseractLoaded();
      if (!Tesseract || typeof Tesseract.recognize !== 'function') {
        throw new Error('Tesseract OCR engine unavailable');
      }

      // Step 1: Pre-process image via offscreen canvas (grayscale + contrast boost)
      const { canvas, img } = await preprocessImageForOcr(frontFile);

      // Step 2: Run Tesseract on pre-processed canvas
      const result = await Tesseract.recognize(canvas, 'eng');
      const raw = (result && result.data && result.data.text ? result.data.text : '').toUpperCase();
      const clean = raw.replace(/[^A-Z0-9\s]/g, ' ');

      // Step 3 (c): Back-Side Rejection
      // If text contains "PERMANENT CAMPUS", "KAWLAR", "HAJJ CAMP", "EDUCATION GROUP", or "+88017555":
      // Reject immediately with toast: "❌ This is the Back Side! Please upload the Front Side with your photo."
      const isBackSide = BACK_SIDE_PATTERNS.some((p) => p.test(raw) || p.test(clean));

      if (isBackSide) {
        showScanningStatus(false);
        clearFileInputAndAvatarPreview();
        resetAndClearFormInputs();
        showAlertOrToast(BACK_SIDE_IN_FRONT_ALERT, 'error');
        return null;
      }

      // Step 3 (a): University Token Match (At least TWO of the flexible patterns)
      const matchedTokensCount = UNIVERSITY_TOKENS.filter((p) => p.test(clean)).length;
      const hasMinTokens = matchedTokensCount >= 2;

      // Step 3 (b): 11-digit NUB Student ID
      const idMatch =
        clean.match(/\b(4\d{10})\b/) ||
        clean.match(/\b\d{11}\b/) ||
        raw.match(/\b(4\d{10})\b/) ||
        raw.match(/\b\d{11}\b/);

      // If failed (a) or (b):
      if (!hasMinTokens || !idMatch) {
        showScanningStatus(false);
        clearFileInputAndAvatarPreview();
        resetAndClearFormInputs();
        showAlertOrToast(INVALID_ID_CARD_ALERT, 'error');
        return null;
      }

      // Step 4: Accurate Face Cropping from NUB Front Card
      // Dynamic crop coordinates from natural image dimensions targeting the photo box beside logo:
      const extractedPhotoDataUrl = await cropStudentPhoto(img);

      // Set avatar preview directly
      const regAvatarPreview = document.getElementById('regAvatarPreview');
      const regAvatarPlaceholder = document.getElementById('regAvatarPlaceholder');
      const ocrAvatarImg = document.getElementById('ocrExtractedAvatarImg');
      const regAvatarCheckBadge = document.getElementById('regAvatarCheckBadge');

      if (regAvatarPreview && extractedPhotoDataUrl) {
        regAvatarPreview.src = extractedPhotoDataUrl;
        regAvatarPreview.classList.remove('hidden');
      }
      if (regAvatarPlaceholder) {
        regAvatarPlaceholder.classList.add('hidden');
      }
      if (ocrAvatarImg && extractedPhotoDataUrl) {
        ocrAvatarImg.src = extractedPhotoDataUrl;
        ocrAvatarImg.classList.remove('hidden');
      }
      if (regAvatarCheckBadge) {
        regAvatarCheckBadge.classList.remove('hidden');
      }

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

      // Step 5: Dynamic Field Extraction (From Verified Raw Text)
      const extractedStudentId = idMatch[0];

      // Blood Group: raw.match(/Blood\s*Group\s*[:\-\s]*([A-B|AB|O][+\-])/i)?.[1]?.trim() || "A+"
      const bloodMatch =
        raw.match(/Blood\s*Group\s*[:\-\s]*((?:AB|[ABO])[+\-])/i) ||
        raw.match(/Blood\s*Group\s*[:\-\s]*([A-B|AB|O][+\-])/i);
      const extractedBloodGroup = bloodMatch && bloodMatch[1] ? bloodMatch[1].trim().toUpperCase() : 'A+';

      // Semester: raw.match(/Semester(?:\s*Enrolled)?\s*[:\-\s]*([A-Za-z]+\s*\d{4})/i)?.[1]?.trim() || ""
      const semesterMatch =
        raw.match(/Semester(?:\s*Enrolled)?\s*[:\-\s]*([A-Za-z]+\s*\d{4})/i);
      const extractedSemester = semesterMatch && semesterMatch[1] ? semesterMatch[1].trim() : '';

      // Valid Until: raw.match(/Valid\s*Until\s*[:\-\s]*([A-Za-z]+\s*\d{4})/i)?.[1]?.trim() || ""
      const validUntilMatch =
        raw.match(/Valid\s*Until\s*[:\-\s]*([A-Za-z]+\s*\d{4})/i);
      const extractedValidUntil = validUntilMatch && validUntilMatch[1] ? validUntilMatch[1].trim() : '';

      // Program: raw.match(/Program\s*[:\-\s]*([A-Za-z]+)/i)?.[1]?.trim() || "ECSE"
      const programMatch =
        raw.match(/Program\s*[:\-\s]*([A-Za-z]+)/i);
      const extractedProgram = programMatch && programMatch[1] ? programMatch[1].trim() : 'ECSE';

      // Full Name
      const extractedFullName = extractFullName(raw);

      // Institutional Email: ${extractedId}@nub.ac.bd
      const extractedEmail = `${extractedStudentId}@nub.ac.bd`;

      // Step 6: Populate Form Inputs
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
      window.extractedAvatarDataUrl = extractedPhotoDataUrl;
      window.uploadedIdFront = extractedPhotoDataUrl;

      window.currentRegistrationData = {
        fullName: extractedFullName,
        studentId: extractedStudentId,
        department: extractedProgram,
        bloodGroup: extractedBloodGroup,
        semesterEnrolled: extractedSemester,
        validUntil: extractedValidUntil,
        email: extractedEmail,
        avatar_url: extractedPhotoDataUrl,
        avatarUrl: extractedPhotoDataUrl,
        rawText: raw,
        cleanText: clean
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
      showAlertOrToast(INVALID_ID_CARD_ALERT, 'error');
      return null;
    } finally {
      isScanningActive = false;
    }
  }

  /**
   * Back-Side Verification (Optional Slot):
   * Validates presence of: "NORTHERN EDUCATION GROUP" or "NEG" or "KAWLAR" or "+880".
   * Marks back slot as "✓ Back Verified".
   * @param {File} backFile
   * @returns {Promise<object|null>}
   */
  async function scanBackIdCardFile(backFile) {
    if (!backFile) return null;

    showScanningStatus(true, 'Enhancing image & validating Back Side of NUB ID Card...');

    try {
      const Tesseract = await ensureTesseractLoaded();
      if (!Tesseract || typeof Tesseract.recognize !== 'function') {
        throw new Error('Tesseract OCR engine unavailable');
      }

      // Pre-process back image on canvas (grayscale + contrast boost)
      const { canvas, dataUrl } = await preprocessImageForOcr(backFile);

      const result = await Tesseract.recognize(canvas, 'eng');
      const raw = (result && result.data && result.data.text ? result.data.text : '').toUpperCase();
      const clean = raw.replace(/[^A-Z0-9\s]/g, ' ');

      // Validate presence of: "NORTHERN EDUCATION GROUP" or "NEG" or "KAWLAR" or "+880"
      const hasBackMarker = BACK_SIDE_VERIFY_PATTERNS.some((p) => p.test(raw) || p.test(clean));

      // Show back preview
      const backPreview = document.getElementById('idCardBackPreview');
      const backPlaceholder = document.getElementById('idCardBackPlaceholder');
      const backImg = document.getElementById('idCardBackImg');
      const backDropzone = document.getElementById('idCardBackDropzone');
      const backStatusText = document.getElementById('idCardBackStatusText');

      if (backImg) backImg.src = dataUrl;
      if (backPreview) backPreview.classList.remove('hidden');
      if (backPlaceholder) backPlaceholder.classList.add('hidden');
      if (backDropzone) backDropzone.classList.add('has-file');

      window.uploadedIdBack = dataUrl;

      showScanningStatus(false);

      if (hasBackMarker) {
        if (backStatusText) {
          backStatusText.textContent = '✓ Back Verified';
        }
        window.isBackCardVerified = true;
        showAlertOrToast('✓ Back Verified', 'success');
        return { verified: true, text: raw };
      } else {
        if (backStatusText) {
          backStatusText.textContent = 'Back Uploaded (Optional)';
        }
        window.isBackCardVerified = false;
        showAlertOrToast('Back side uploaded. NUB back markers were not clearly detected, but Back Side is optional.', 'info');
        return { verified: false, text: raw };
      }
    } catch (err) {
      console.warn('Back-side OCR warning:', err);
      showScanningStatus(false);
      return null;
    }
  }

  /**
   * Initializes event listeners on #idCardFrontInput, #idCardFrontDropzone,
   * #idCardBackInput, and #idCardBackDropzone.
   */
  function initOcrScanner() {
    if (typeof document === 'undefined') return;

    // 1. Front Side Input & Dropzone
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

    // 2. Back Side Input & Dropzone
    const backInput = document.getElementById('idCardBackInput');
    const backDropzone = document.getElementById('idCardBackDropzone');

    if (backInput && !backInput.dataset.strictOcrBound) {
      backInput.dataset.strictOcrBound = 'true';
      backInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          scanBackIdCardFile(file);
        }
      });
    }

    if (backDropzone && !backDropzone.dataset.strictOcrBound) {
      backDropzone.dataset.strictOcrBound = 'true';

      ['dragenter', 'dragover'].forEach((evt) => {
        backDropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          e.stopPropagation();
          backDropzone.classList.add('dropzone-dragover', 'ring-2', 'ring-indigo-500');
        });
      });

      ['dragleave', 'dragend'].forEach((evt) => {
        backDropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          e.stopPropagation();
          backDropzone.classList.remove('dropzone-dragover', 'ring-2', 'ring-indigo-500');
        });
      });

      backDropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        backDropzone.classList.remove('dropzone-dragover', 'ring-2', 'ring-indigo-500');

        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) {
          if (backInput) {
            try {
              backInput.files = e.dataTransfer.files;
            } catch (_) {}
          }
          scanBackIdCardFile(file);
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
    UNIVERSITY_TOKENS,
    BACK_SIDE_PATTERNS,
    BACK_SIDE_VERIFY_PATTERNS,
    BACK_SIDE_IN_FRONT_ALERT,
    INVALID_ID_CARD_ALERT,
    preprocessImageForOcr,
    cropStudentPhoto,
    scanIdCardFile,
    scanBackIdCardFile,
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
