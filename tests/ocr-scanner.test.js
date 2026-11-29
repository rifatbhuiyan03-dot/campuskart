const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const OCR_SCANNER_PATH = path.resolve(__dirname, '../js/ocr-scanner.js');

function createClassList() {
  const classes = new Set();
  return {
    add: (...items) => items.forEach((item) => classes.add(item)),
    remove: (...items) => items.forEach((item) => classes.delete(item)),
    toggle: (item, force) => {
      if (force === undefined) {
        if (classes.has(item)) classes.delete(item);
        else classes.add(item);
      } else if (force) {
        classes.add(item);
      } else {
        classes.delete(item);
      }
    },
    contains: (item) => classes.has(item)
  };
}

function createMockElement(id, initial = {}) {
  return {
    id,
    value: '',
    readOnly: false,
    disabled: false,
    src: '',
    textContent: '',
    innerHTML: '',
    dataset: {},
    style: {},
    attributes: {},
    classList: createClassList(),
    listeners: {},
    setAttribute(name, val) {
      this.attributes[name] = String(val);
    },
    getAttribute(name) {
      return this.attributes[name] ?? null;
    },
    removeAttribute(name) {
      delete this.attributes[name];
      if (name.toLowerCase() === 'readonly') {
        this.readOnly = false;
      }
    },
    addEventListener(type, fn) {
      this.listeners[type] = this.listeners[type] || [];
      this.listeners[type].push(fn);
    },
    dispatchEvent(evt) {
      const handlers = this.listeners[evt.type] || [];
      handlers.forEach((fn) => fn(evt));
      return true;
    },
    ...initial
  };
}

function setupMockDom({ withReadonlyDataset = true, lockLabel = '11-Digit NUB ID' } = {}) {
  const elements = new Map();
  const ids = [
    'studentNameInput',
    'regFullName',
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
    'regEmail',
    'bloodGroupBadge',
    'sessionEnrolledTag',
    'sessionValidUntilTag',
    'userAvatarPreview',
    'studentIdLockTag',
    'autoFillStatusBadge',
    'ocrLoadingIndicator',
    'ocrProgressBar',
    'ocrLoadingStatusText',
    'idScanStatus',
    'idCardPreviewContainer',
    'idCardPreviewImg',
    'idCardFileName',
    'idCardFileInput',
    'scanIdCardBtn'
  ];

  ids.forEach((id) => elements.set(id, createMockElement(id)));

  const studentIdInput = elements.get('studentIdInput');
  if (withReadonlyDataset) {
    studentIdInput.dataset.readonlyOnScan = 'true';
  }

  const sessionInput = elements.get('sessionInput');
  sessionInput.readOnly = true;

  const lockTag = elements.get('studentIdLockTag');
  lockTag.textContent = lockLabel;

  const avatarPreview = elements.get('userAvatarPreview');
  avatarPreview.setAttribute('src', 'default-avatar.png');
  avatarPreview.src = 'default-avatar.png';

  const mockDocument = {
    readyState: 'complete',
    getElementById: (id) => elements.get(id) || null,
    createElement: (tag) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({
            fillStyle: '',
            fillRect: () => {},
            drawImage: () => {},
            imageSmoothingEnabled: false,
            imageSmoothingQuality: ''
          }),
          toDataURL: () => 'data:image/png;base64,MOCK_AVATAR'
        };
      }
      return createMockElement(tag);
    },
    addEventListener: () => {}
  };

  class MockFileReader {
    readAsDataURL() {
      if (typeof this.onload === 'function') {
        this.onload({ target: { result: 'data:image/png;base64,MOCK_CARD' } });
      }
    }
  }

  class MockImage {
    set src(_val) {
      this.naturalWidth = 800;
      this.naturalHeight = 500;
      this.width = 800;
      this.height = 500;
      if (typeof this.onload === 'function') {
        this.onload();
      }
    }
  }

  return { elements, mockDocument, MockFileReader, MockImage };
}

function loadScannerFresh() {
  delete require.cache[OCR_SCANNER_PATH];
  return require(OCR_SCANNER_PATH);
}

describe('NubOcrScanner', () => {
  const originalGlobals = {};

  beforeEach(() => {
    for (const key of ['document', 'FileReader', 'Image', 'Tesseract', 'showToast', 'showAuthAlert', 'alert', 'dispatchEvent']) {
      originalGlobals[key] = globalThis[key];
    }
  });

  afterEach(() => {
    for (const [key, val] of Object.entries(originalGlobals)) {
      if (val === undefined) {
        delete globalThis[key];
      } else {
        globalThis[key] = val;
      }
    }
    delete require.cache[OCR_SCANNER_PATH];
  });

  describe('validateNubCardText overlapping token handling', () => {
    it('preserves all five original required validation keywords', () => {
      const scanner = loadScannerFresh();
      assert.deepEqual(scanner.NUB_VALIDATION_KEYWORDS, [
        'NORTHERN UNIVERSITY BANGLADESH',
        'NORTHERN UNIVERSITY',
        'Knowledge for Innovation and Change',
        'Student Id Number',
        'Authorized Signature'
      ]);
    });

    it('rejects "NORTHERN UNIVERSITY BANGLADESH" alone so it cannot satisfy the two-marker requirement', () => {
      const scanner = loadScannerFresh();
      const result = scanner.validateNubCardText('NORTHERN UNIVERSITY BANGLADESH');

      assert.equal(result.isValid, false);
      assert.deepEqual(result.matchedKeywords, ['NORTHERN UNIVERSITY BANGLADESH']);
    });

    it('rejects "NORTHERN UNIVERSITY" alone and mixed-case variants without a second independent marker', () => {
      const scanner = loadScannerFresh();

      const upperOnly = scanner.validateNubCardText('Northern University');
      assert.equal(upperOnly.isValid, false);
      assert.deepEqual(upperOnly.matchedKeywords, ['NORTHERN UNIVERSITY']);

      const repeatedUnivName = scanner.validateNubCardText(
        'NORTHERN UNIVERSITY BANGLADESH\nNORTHERN UNIVERSITY'
      );
      assert.equal(repeatedUnivName.isValid, false);
      assert.deepEqual(repeatedUnivName.matchedKeywords, ['NORTHERN UNIVERSITY BANGLADESH']);
    });

    it('accepts two or more independent NUB identity markers', () => {
      const scanner = loadScannerFresh();

      const withMotto = scanner.validateNubCardText(
        'NORTHERN UNIVERSITY BANGLADESH\nKnowledge for Innovation and Change'
      );
      assert.equal(withMotto.isValid, true);
      assert.deepEqual(withMotto.matchedKeywords, [
        'NORTHERN UNIVERSITY BANGLADESH',
        'Knowledge for Innovation and Change'
      ]);

      const shortUnivWithIdLabel = scanner.validateNubCardText(
        'NORTHERN UNIVERSITY\nStudent Id Number: 41230100987'
      );
      assert.equal(shortUnivWithIdLabel.isValid, true);
      assert.deepEqual(shortUnivWithIdLabel.matchedKeywords, [
        'NORTHERN UNIVERSITY',
        'Student Id Number'
      ]);
    });
  });

  describe('Student ID lock and clearOcrFormFields reset', () => {
    it('sets readOnly = true on valid scan, then restores readOnly = false and resets lock label on clearOcrFormFields', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const { elements, mockDocument, MockFileReader, MockImage } = setupMockDom();
      globalThis.document = mockDocument;
      globalThis.FileReader = MockFileReader;
      globalThis.Image = MockImage;
      globalThis.showToast = () => {};
      globalThis.showAuthAlert = () => {};
      globalThis.alert = () => {};
      globalThis.dispatchEvent = () => true;
      globalThis.Tesseract = {
        recognize: async () => ({
          data: {
            text: [
              'NORTHERN UNIVERSITY BANGLADESH',
              'Knowledge for Innovation and Change',
              'Rifat Hasan',
              'Blood Group: O+',
              'Student Id Number: 41230100987',
              'Program: CSE',
              'Semester Enrolled: Summer 2024',
              'Valid Until: Spring 2028',
              'Authorized Signature'
            ].join('\n')
          }
        })
      };

      const scanner = loadScannerFresh();
      const cardFile = { name: 'valid-nub.png', type: 'image/png' };
      const extracted = await scanner.scanIdCardFile(cardFile);

      assert.ok(extracted);
      assert.equal(extracted.studentId, '41230100987');

      const studentIdInput = elements.get('studentIdInput');
      const lockTag = elements.get('studentIdLockTag');
      const sessionInput = elements.get('sessionInput');

      assert.equal(studentIdInput.value, '41230100987');
      assert.equal(studentIdInput.readOnly, true);
      assert.equal(lockTag.textContent, '🔒 Locked via ID Scan');

      scanner.clearOcrFormFields();

      assert.equal(studentIdInput.value, '');
      assert.equal(studentIdInput.readOnly, false);
      assert.equal(lockTag.textContent, '11-Digit NUB ID');
      assert.equal(sessionInput.readOnly, true);

      t.mock.timers.tick(1000);
    });

    it('clears Student ID and restores readOnly = false and lock label when an invalid card is scanned after a valid scan', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const { elements, mockDocument, MockFileReader, MockImage } = setupMockDom({
        withReadonlyDataset: false
      });
      globalThis.document = mockDocument;
      globalThis.FileReader = MockFileReader;
      globalThis.Image = MockImage;
      globalThis.showToast = () => {};
      globalThis.showAuthAlert = () => {};
      globalThis.alert = () => {};
      globalThis.dispatchEvent = () => true;

      let ocrText = [
        'NORTHERN UNIVERSITY BANGLADESH',
        'Student Id Number: 41230100987',
        'Rifat Hasan',
        'Blood Group: A+'
      ].join('\n');

      globalThis.Tesseract = {
        recognize: async () => ({ data: { text: ocrText } })
      };

      const scanner = loadScannerFresh();
      await scanner.scanIdCardFile({ name: 'valid-nub.png', type: 'image/png' });

      const studentIdInput = elements.get('studentIdInput');
      const lockTag = elements.get('studentIdLockTag');

      assert.equal(studentIdInput.value, '41230100987');
      assert.equal(studentIdInput.readOnly, true);
      assert.equal(lockTag.textContent, '🔒 Locked via ID Scan');

      // Scan an invalid card (only the overlapping single phrase)
      ocrText = 'NORTHERN UNIVERSITY BANGLADESH';
      const invalidResult = await scanner.scanIdCardFile({ name: 'invalid.png', type: 'image/png' });

      assert.equal(invalidResult, null);
      assert.equal(studentIdInput.value, '');
      assert.equal(studentIdInput.readOnly, false);
      assert.equal(lockTag.textContent, '11-Digit NUB ID');

      t.mock.timers.tick(1000);
    });
  });
});
