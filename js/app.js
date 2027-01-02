/**
 * CampusKart - Main Application Logic
 * Powers search, filtering, item rendering, posting new items, and interactions.
 * Features:
 * 1. Strict university email authentication (@nub.ac.bd) for Northern University Bangladesh.
 * 2. Peer Exchange and Borrow/Return State Machine workflow (Available -> Requested -> Borrowed/In Exchange -> Returned).
 * 3. User Transactions Dashboard with real-time due date countdowns.
 * 4. Seller and Peer Rating System with dynamic star averages.
 */

// ============================================================================
// SUPABASE CLIENT CONFIGURATION & CLOUD PERSISTENCE
// ============================================================================
// Direct Supabase credentials (from js/supabase-config.js or fallback defaults)
// Supabase credentials fallback references
const SUPABASE_URL = (typeof window !== 'undefined' && window.DEFAULT_SUPABASE_URL) 
  ? window.DEFAULT_SUPABASE_URL 
  : "https://bzohyzjlbvzayuldbobc.supabase.co";

const SUPABASE_ANON_KEY = (typeof window !== 'undefined' && window.DEFAULT_SUPABASE_ANON_KEY) 
  ? window.DEFAULT_SUPABASE_ANON_KEY 
  : "sb_publishable_L3LSivi71Y7pkjd6YAOqHw_U40O9r8X";

let supabaseClientInstance = null;
let isSupabaseActive = false;
let cloudPublicSellers = [];

const PENDING_REG_STORAGE_KEY = 'campuskart_pending_reg_data';
const regData = {
  email: '',
  fullName: '',
  studentId: '',
  department: 'ECSE',
  bloodGroup: '',
  semester: '',
  validUntil: '',
  phone: '',
  avatarUrl: '',
  lightweightAvatarUrl: null,
  avatarBlob: null
};
if (typeof window !== 'undefined') {
  window.regData = regData;
}

/**
 * Prunes oversized cookies or bloated Supabase auth tokens in localStorage
 * to prevent "Warp: Request headers too large" (HTTP 431) errors.
 */
function pruneOversizedAuthCookiesAndStorage() {
  try {
    if (typeof document !== 'undefined' && document.cookie) {
      document.cookie.split(';').forEach((cookieStr) => {
        const eqIdx = cookieStr.indexOf('=');
        const name = (eqIdx > -1 ? cookieStr.slice(0, eqIdx) : cookieStr).trim();
        if (name && cookieStr.length > 3500) {
          document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
        }
      });
    }

    if (typeof localStorage !== 'undefined') {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (!key) continue;
        const val = localStorage.getItem(key) || '';
        // Prune bloated Supabase auth tokens carrying legacy base64 metadata
        if (/^sb-.*-auth-token/i.test(key) && (val.length > 6000 || val.includes('data:image/'))) {
          console.warn(`Pruning oversized Supabase auth token (${key}, ${val.length} bytes)`);
          localStorage.removeItem(key);
        }
      }
    }
  } catch (err) {
    console.warn('Cookie/storage prune notice:', err.message);
  }
}
if (typeof window !== 'undefined') {
  window.pruneOversizedAuthCookiesAndStorage = pruneOversizedAuthCookiesAndStorage;
}

/**
 * Initializes the Supabase client safely with direct configuration.
 * Uses window.supabaseClient or creates client with DEFAULT_SUPABASE_URL & DEFAULT_SUPABASE_ANON_KEY.
 */
function initSupabase() {
  try {
    if (typeof window !== 'undefined' && window.supabaseClient) {
      supabaseClientInstance = window.supabaseClient;
      isSupabaseActive = true;
      return supabaseClientInstance;
    }

    const sbLib = (typeof window !== 'undefined' && window.supabase) ? window.supabase : null;

    if (sbLib && typeof sbLib.createClient === 'function') {
      supabaseClientInstance = sbLib.createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true
        }
      });
      if (typeof window !== 'undefined') {
        window.supabaseClient = supabaseClientInstance;
      }
      isSupabaseActive = true;
      return supabaseClientInstance;
    } else {
      supabaseClientInstance = null;
      isSupabaseActive = false;
    }
  } catch (err) {
    console.warn('⚠️ Supabase client initialization warning (falling back to localStorage):', err);
    supabaseClientInstance = null;
    isSupabaseActive = false;
  }
}

// Storage keys (v2 with authentic NUB student listings & peer workflow switch)
const STORAGE_ITEMS_KEY = 'campuskart_listings_v2';
const STORAGE_WISHLIST_KEY = 'campuskart_wishlist_v2';
const STORAGE_AUTH_KEY = 'campuskart_auth_session_v2';
const STORAGE_USERS_KEY = 'campuskart_registered_users_v2';
const STORAGE_REVIEWS_KEY = 'campuskart_reviews_v2';
const STORAGE_REQUESTS_KEY = 'campuskart_wanted_requests_v1';
const STORAGE_REPORTS_KEY = 'campuskart_reports_v1';
const STORAGE_CART_KEY = 'campuskart_cart_v1';

const INITIAL_REPORTS = [
  {
    id: 'rep-seed-101',
    itemId: 'item-5',
    itemTitle: 'Drafting T-Scale & Engineering Drawing Instrument Set',
    itemImage: 'assets/prod-drafting-set.jpg',
    itemPriceLabel: '৳300',
    sellerName: 'Rifat Hasan',
    sellerId: '202110045',
    reason: 'Already Sold',
    details: 'Seller mentioned in class this T-scale was already handed over yesterday.',
    reporterName: 'Ruma Akter',
    reporterId: '202220015',
    reporterEmail: 'ruma.cse@nub.ac.bd',
    status: 'Pending',
    createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()
  }
];

const INITIAL_WANTED_REQUESTS = [
  {
    id: 'req-seed-101',
    user_id: null,
    student_name: 'Ruma Akter',
    student_id: '202220015',
    department: 'Computer Science & Engineering (CSE)',
    title: 'Casio fx-991EX ClassWiz Scientific Calculator',
    course_code: 'MATH 201',
    urgency: 'Exam Prep',
    budget_range: '৳650 - ৳900 (or Borrow)',
    contact_note: 'Need for MATH 201 midterm next Wednesday. Can meet at NUB Ashkona Central Library.',
    status: 'Open',
    created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
  },
  {
    id: 'req-seed-102',
    user_id: null,
    student_name: 'Afia Afrin',
    student_id: '202210051',
    department: 'Computer Science & Engineering (CSE)',
    title: 'Arduino Uno R3 + Ultrasonic Sensor HC-SR04 Lab Kit',
    course_code: 'CSE 123',
    urgency: 'Urgent (24h)',
    budget_range: 'Borrow 1 week or ৳550',
    contact_note: 'Lab demo tomorrow afternoon in Hardware Lab 304. Will handle carefully with ID deposit.',
    status: 'Open',
    created_at: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString()
  },
  {
    id: 'req-seed-103',
    user_id: null,
    student_name: 'Bulbul Hasan',
    student_id: '202110092',
    department: 'Computer Science & Engineering (CSE)',
    title: 'Discrete Mathematics & Its Applications (Rosen 7th Ed)',
    course_code: 'CSE 103',
    urgency: 'Standard',
    budget_range: '৳220 - ৳350',
    contact_note: 'Looking for a clean second-hand print copy around NUB Ashkona Campus.',
    status: 'Open',
    created_at: new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString()
  }
];

// Pre-seeded public seller summary references (no email, phone, or full unmasked student IDs)
const DEFAULT_NUB_USERS = [
  {
    id: "nub-user-rifat",
    name: "Rifat Hasan",
    studentId: "****0045",
    department: "Computer Science & Engineering (CSE)",
    avatar: "assets/MD Nayan Ahmmed.png",
    verified: true,
    createdAt: "2026-01-10"
  },
  {
    id: "nub-user-ruma",
    name: "Ruma Akter",
    studentId: "****0015",
    department: "Computer Science & Engineering (CSE)",
    avatar: "assets/Afia Afrin.png",
    verified: true,
    createdAt: "2026-02-14"
  }
];

// State
let items = [];
let wantedRequests = [];
let communityFeedError = null;
let communityFeedLoaded = false;
let activeRealtimeCommunityChannel = null;
let lostFoundItems = [];
let lostFoundFeedError = null;
let lostFoundFeedLoaded = false;
let lostFoundTypeFilter = 'all';
let lostFoundCategoryFilter = 'all';
let lostFoundPendingPhotoDataUrl = null;
let activeRealtimeLostFoundChannel = null;
let itemReports = [];
let wishlist = new Set();
let registeredUsers = [];
let reviews = [];
let currentUser = null;
let pendingAuthAction = null;
let selectedApprovalDays = 7;
let currentDashListingFilter = 'all';
let currentWantedFilter = 'all';
let currentAdminTab = 'reports';
let currentAdminManageSubTab = 'listings';
let currentActiveView = 'home';
let previousNonDetailView = 'home';
let virtualCategoryFilter = 'All';
let currentDetailsItemId = null;
let currentDetailsQty = 1;
let cart = [];
let communitySortMode = 'latest';
let communityDeptFilter = 'All';

let activeFilters = {
  searchQuery: '',
  courseCode: 'All Courses',
  category: 'All Categories',
  transaction: 'All',
  condition: 'All',
  locationArea: 'All',
  minPrice: null,
  maxPrice: null,
  minRating: 0,
  sellerQuery: '',
  ribbonMode: 'all',
  sortBy: 'newest',
  showWishlistOnly: false,
  sellerId: null,
  itemsPerPage: 15,
  currentPage: 1,
  viewMode: 'grid'
};

const LEGACY_SEED_UNSPLASH_URLS = [
  'images.unsplash.com/photo-1587145820266-a5951ee6f620',
  'images.unsplash.com/photo-1611117775350-ac3950990985',
  'images.unsplash.com/photo-1506880018603-83d5b814b5a6',
  'images.unsplash.com/photo-1594980596870-8aa52a78d8cd',
  'images.unsplash.com/photo-1517077304055-6e89abbf09b0',
  'images.unsplash.com/photo-1513542789411-b6a5d4f31634',
  'images.unsplash.com/photo-1581092160607-ee22621dd758',
  'images.unsplash.com/photo-1581092335397-9583fe92d232',
  'images.unsplash.com/photo-1456513080510-7bf3a84b82f8',
  'images.unsplash.com/photo-1497633762265-9d179a990aa6',
  'images.unsplash.com/photo-1544716278-ca5e3f4abd8c',
  'images.unsplash.com/photo-1518770660439-4636190af475',
  'images.unsplash.com/photo-1517842645767-c639042777db',
  'images.unsplash.com/photo-1532012164546-f432f2e3777a',
  'images.unsplash.com/photo-1512820790803-83ca734da794',
  'images.unsplash.com/photo-1534353436294-0dbd4bdac845',
  'images.unsplash.com/photo-1527864550417-7fd91fc51a46',
  'images.unsplash.com/photo-1517701550927-30cf4ba1dba5'
];

function getDistinctItemImageFallback(title = '', category = '') {
  const t = String(title || '').toLowerCase();
  const c = String(category || '').toLowerCase();
  if (t.includes('fx-991ex') || t.includes('classwiz')) return 'assets/hero-calculator.png';
  if (t.includes('casio') || t.includes('calculator')) return 'assets/prod-casio-calc.jpg';
  if (t.includes('breadboard') || t.includes('logic design') || t.includes('7408')) return 'assets/hero-breadboard.png';
  if (t.includes('arduino') || t.includes('vlsi') || t.includes('cmos')) return 'assets/hero-arduino-kit.png';
  if (t.includes('circuit analysis') || t.includes('boylestad') || t.includes('multimeter')) return 'assets/prod-circuits-book.jpg';
  if (t.includes('exam bank') || t.includes('formula sheet')) return 'assets/prod-exam-bank-notes.jpg';
  if (t.includes('microprocessor') || t.includes('8086') || t.includes('lab manual')) return 'assets/prod-microprocessor-manual.jpg';
  if (t.includes('operating systems') || t.includes('lecture notes')) return 'assets/hero-notebook-spiral.png';
  if (t.includes('discrete mathematics') || t.includes('rosen')) return 'assets/hero-books-stack.png';
  if (t.includes('database') || t.includes('silberschatz')) return 'assets/prod-database-book.jpg';
  if (t.includes('data structures') || t.includes('algorithm') || t.includes('c++') || t.includes('structured programming')) return 'assets/prod-dsa-book.jpg';
  if (t.includes('artificial intelligence') || t.includes('russell') || t.includes('marketing')) return 'assets/prod-ai-book.jpg';
  if (t.includes('networking') || t.includes('forouzan')) return 'assets/prod-networking-book.jpg';
  if (t.includes('graphics') || t.includes('opengl')) return 'assets/prod-graphics-book.jpg';
  if (t.includes('drafting') || t.includes('t-scale')) return 'assets/prod-drafting-set.jpg';
  if (t.includes('lamp')) return 'assets/prod-desk-lamp.jpg';
  if (t.includes('laptop stand') || t.includes('sleeve')) return 'assets/prod-laptop-stand.jpg';
  if (t.includes('kettle')) return 'assets/prod-electric-kettle.jpg';
  if (t.includes('caliper') || t.includes('micrometer')) return 'assets/prod-vernier-caliper.jpg';
  if (c.includes('electronics') || c.includes('lab') || c.includes('tech')) return 'assets/hero-arduino-kit.png';
  if (c.includes('appliances')) return 'assets/prod-desk-lamp.jpg';
  if (c.includes('accessories')) return 'assets/prod-laptop-stand.jpg';
  if (c.includes('stationery') || c.includes('notes')) return 'assets/hero-notebook-spiral.png';
  return 'assets/prod-ai-book.jpg';
}

function sanitizeSeedItemImage(rawUrl, title = '', category = '') {
  const url = String(rawUrl || '').trim();
  const isLegacyOrSeed = !url ||
    LEGACY_SEED_UNSPLASH_URLS.some(prefix => url.includes(prefix)) ||
    url.startsWith('assets/seed-');
  if (!isLegacyOrSeed) return url;
  return getDistinctItemImageFallback(title, category);
}

function handleItemImageError(imgEl, category = '', title = '') {
  if (!imgEl) return;
  imgEl.onerror = null;
  imgEl.src = getDistinctItemImageFallback(title || imgEl.alt || '', category);
}

// Preset images for easy item posting
const PRESET_IMAGES = [
  { label: 'CSE Textbook', url: 'assets/prod-ai-book.jpg', type: 'Textbook' },
  { label: 'Casio Calculator', url: 'assets/prod-casio-calc.jpg', type: 'Electronics' },
  { label: 'OS Lecture Notes', url: 'assets/prod-microprocessor-manual.jpg', type: 'Stationery & Supplies' },
  { label: 'VLSI & Lab Kit', url: 'assets/hero-arduino-kit.png', type: 'Electronics' },
  { label: 'Laptop Stand', url: 'assets/prod-laptop-stand.jpg', type: 'Accessories' },
  { label: 'Desk Lamp', url: 'assets/prod-desk-lamp.jpg', type: 'Appliances' }
];

// Sample Items Dataset for quick form fill
const CSE_DEMO_ITEMS = [
  {
    title: 'Casio fx-991MS Scientific Calculator (2-Line Display)',
    category: 'Electronics',
    courseCode: 'MATH 101',
    condition: 'Like New',
    transaction: 'Sell',
    price: 650,
    priceLabel: '৳650',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: null,
    location: 'NUB Central Library 2nd Fl (Ashkona)',
    description: 'Original Casio fx-991MS scientific calculator in pristine condition. Features 401 functions including matrix calculation, complex numbers, standard deviation, and differential integration.',
    image: 'assets/prod-casio-calc.jpg',
    previewType: 'Scientific Calculator',
    badge: 'Casio fx-991MS'
  },
  {
    title: 'Digital Logic Design Breadboard with IC 7408, 7432, 7404 Kit',
    category: 'Electronics',
    courseCode: 'CSE 123',
    condition: 'Like New',
    transaction: 'Borrow',
    borrowRate: '৳50 / week',
    borrowTerms: 'Complete TTL logic kit. Return all 4 ICs in foam protector with 65-pc jumper wire bundle.',
    price: 50,
    priceLabel: '৳50 / week',
    exchangeFor: null,
    location: 'NUB Hardware Lab 304, CSE Building',
    description: 'Complete electronics kit for Digital Logic Design (CSE 123). Standard 830-point solderless breadboard with logic gates and jumper wires.',
    image: 'assets/hero-breadboard.png',
    previewType: 'DLD Hardware Kit',
    badge: 'CSE 123 DLD Kit'
  },
  {
    title: 'CSE 3373 Operating Systems Notes & Solved Midterm Kit',
    category: 'Stationery & Supplies',
    courseCode: 'CSE 3373',
    condition: 'Like New',
    transaction: 'Exchange',
    exchangeFor: 'Looking to trade for CSE 311 (Database Systems) complete notes or lab manual',
    price: 0,
    priceLabel: 'Trade Only',
    borrowRate: null,
    borrowTerms: null,
    location: 'Ashkona Campus Study Zone',
    description: 'Comprehensive spiral-bound handwritten lecture notes for CSE 3373 Operating Systems with past solved midterms.',
    image: 'assets/hero-notebook-spiral.png',
    previewType: 'OS Lecture Notes',
    badge: 'CSE 3373 OS Notes'
  },
  {
    title: 'Microprocessor 8086 Manual & CSE Lecture Notes',
    category: 'Stationery & Supplies',
    courseCode: 'CSE 221',
    condition: 'Fair',
    transaction: 'Exchange',
    exchangeFor: 'Looking for Data Communications & Networking notes or textbook',
    price: 0,
    priceLabel: 'Trade Only',
    borrowRate: null,
    borrowTerms: null,
    location: 'NUB Ashkona Cafeteria',
    description: 'Handwritten and typed lecture notes for CSE 221 (Microprocessors & Assembly Language) with 8086 pin diagrams.',
    image: 'assets/prod-microprocessor-manual.jpg',
    previewType: 'Assembly Manual',
    badge: 'CSE 221 Microprocessor'
  },
  {
    title: 'Discrete Mathematics and Its Applications (Kenneth H. Rosen 7th Ed)',
    category: 'Textbooks',
    courseCode: 'CSE 103',
    condition: 'Good',
    transaction: 'Borrow',
    borrowRate: '৳30 / week',
    borrowTerms: 'Deposit ৳200 refundable upon clean return.',
    price: 30,
    priceLabel: '৳30 / week',
    exchangeFor: null,
    location: 'NUB Ashkona Student Lounge',
    description: 'Core textbook for CSE 103 (Discrete Mathematics). International edition covering logic, graph theory, and Boolean algebra.',
    image: 'assets/hero-books-stack.png',
    previewType: 'Textbook',
    badge: 'CSE 103 Discrete Math'
  }
];

let currentDemoItemIndex = 0;
let currentUploadedImageDataUrl = null;
let pendingDeepLinkItemId = null;

function extractRouteFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search || '');
    const rawHash = (window.location.hash || '').replace(/^#/, '');

    let itemId = params.get('item') || null;
    if (!itemId && rawHash.startsWith('product/')) {
      itemId = decodeURIComponent(rawHash.slice('product/'.length));
    } else if (!itemId && rawHash.startsWith('item=')) {
      itemId = decodeURIComponent(rawHash.slice('item='.length));
    }

    if (itemId) {
      return { view: 'details', itemId };
    }

    const validViews = ['home', 'products', 'preowned', 'virtual', 'community', 'lost-found', 'cart'];
    let view = (params.get('view') || '').toLowerCase();
    if (!view && rawHash) {
      const hashView = rawHash.startsWith('view=') ? rawHash.slice('view='.length) : rawHash;
      if (validViews.includes(hashView.toLowerCase())) {
        view = hashView.toLowerCase();
      }
    }

    return {
      view: validViews.includes(view) ? view : 'home',
      itemId: null
    };
  } catch (_) {
    return { view: 'home', itemId: null };
  }
}

function syncUrlToRoute(view, itemId = null, replaceHistory = false) {
  if (typeof window === 'undefined' || !window.history || !window.history.pushState) return;
  try {
    const base = window.location.pathname || '/';
    let nextUrl = base;
    if (view === 'details' && itemId) {
      nextUrl = `${base}?item=${encodeURIComponent(itemId)}`;
    } else if (view && view !== 'home') {
      nextUrl = `${base}?view=${encodeURIComponent(view)}`;
    }

    const currentFull = `${window.location.pathname}${window.location.search}`;
    const stateObj = { view, itemId: itemId || null };
    if (replaceHistory) {
      window.history.replaceState(stateObj, '', nextUrl);
    } else if (currentFull !== nextUrl) {
      window.history.pushState(stateObj, '', nextUrl);
    }
  } catch (_) {}
}

function applyRouteFromUrl(options = {}) {
  const route = extractRouteFromUrl();
  if (route.view === 'details' && route.itemId) {
    pendingDeepLinkItemId = route.itemId;
    const found = items.find(i => String(i.id) === String(route.itemId));
    if (found) {
      openDetailsModal(found.id, { skipHistory: true });
      pendingDeepLinkItemId = null;
    } else {
      navigateToView('details', route.itemId, { skipHistory: true });
    }
    return;
  }

  pendingDeepLinkItemId = null;
  if (route.view !== 'home' || currentActiveView !== 'home') {
    navigateToView(route.view, null, { skipHistory: true });
  } else if (options.replaceHistory) {
    syncUrlToRoute('home', null, true);
  }
}

// Initialize application on DOM loaded
document.addEventListener('DOMContentLoaded', () => {
  // 1. Core synchronous data initialization with immediate fallback to INITIAL_ITEMS
  try {
    loadAuthData();
  } catch (e) {
    console.warn('loadAuthData notice:', e);
  }

  try {
    loadData();
  } catch (e) {
    console.warn('loadData notice (falling back to INITIAL_ITEMS):', e);
    if (typeof INITIAL_ITEMS !== 'undefined' && Array.isArray(INITIAL_ITEMS)) {
      items = JSON.parse(JSON.stringify(INITIAL_ITEMS));
    }
  }

  // Ensure items is populated synchronously
  if (!Array.isArray(items) || items.length === 0) {
    if (typeof INITIAL_ITEMS !== 'undefined' && Array.isArray(INITIAL_ITEMS)) {
      items = JSON.parse(JSON.stringify(INITIAL_ITEMS));
    } else {
      items = [];
    }
  }

  // 2. Immediate synchronous rendering of items grid, category chips & sellers
  try {
    initTheme();
    populateDropdowns();
    renderCategoryChips();
  } catch (e) {
    console.warn('populateDropdowns notice:', e);
  }

  try {
    loadCartFromStorage();
    renderHomeSections();
    renderItems();
    renderVirtualProducts();
    renderWantedBoard();
    renderSellersSection();
    updateCartBadge();
  } catch (e) {
    console.error('Critical render error:', e);
  }

  // 3. Safe countdown timers
  try {
    setInterval(updateBorrowedCountdowns, 1000);
  } catch (e) {
    console.warn('updateBorrowedCountdowns notice:', e);
  }

  // 4. UI and event binding
  try {
    initUI();
    setupImageUploadAndPreview();
    bindDemoAndOfferEvents();
    bindEvents();
    bindAuthEvents();
    bindStateMachineEvents();
    updateWishlistCount();
    updateAuthUI();
    updateNotificationBadges();
  } catch (e) {
    console.warn('UI setup notice:', e);
  }

  // 4b. Restore URL route (?view=... / ?item=... / #product/...) & bind history Back/Forward navigation
  try {
    applyRouteFromUrl({ replaceHistory: true });
    window.addEventListener('popstate', () => applyRouteFromUrl({ skipHistory: true }));
    window.addEventListener('hashchange', () => applyRouteFromUrl({ skipHistory: true }));
  } catch (e) {
    console.warn('Route restore notice:', e);
  }

  // 5. Supabase non-blocking background initialization & session profile sync
  try {
    pruneOversizedAuthCookiesAndStorage();
    initSupabase();
    checkExistingSessionAndSyncProfile();
    syncCloudMarketplaceData();
  } catch (e) {
    console.warn('Supabase init notice:', e);
  }
});

/**
 * =========================================================================
 * AUTHENTICATION SYSTEM & NUB VERIFICATION
 * =========================================================================
 */

function isValidNubEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim().toLowerCase();
  const nubRegex = /^[a-zA-Z0-9._%+-]+@nub\.ac\.bd$/;
  return nubRegex.test(trimmed);
}

function loadAuthData() {
  try {
    const savedUsers = localStorage.getItem(STORAGE_USERS_KEY);
    if (savedUsers) {
      registeredUsers = JSON.parse(savedUsers);
    } else {
      registeredUsers = [...DEFAULT_NUB_USERS];
    }

    // Synchronize user pool with INITIAL_USERS and update avatars to assets/ paths
    const userPool = (typeof INITIAL_USERS !== 'undefined' && Array.isArray(INITIAL_USERS)) ? INITIAL_USERS : DEFAULT_NUB_USERS;
    userPool.forEach(u => {
      const cleanAvatar = u.avatar && u.avatar.startsWith('Assets/') ? 'assets/' + u.avatar.slice(7) : (u.avatar || 'assets/MD Nayan Ahmmed.png');
      const existing = registeredUsers.find(reg =>
        (reg.id && u.id && reg.id === u.id) ||
        (reg.studentId && u.studentId && reg.studentId === u.studentId) ||
        (reg.name && u.name && reg.name.toLowerCase() === u.name.toLowerCase()) ||
        (reg.email && u.email && reg.email.toLowerCase() === u.email.toLowerCase())
      );
      if (!existing) {
        registeredUsers.push({
          id: u.id,
          name: u.name,
          studentId: u.studentId,
          department: u.department,
          avatar: cleanAvatar,
          verified: u.verified === true,
          createdAt: "2026-01-10"
        });
      } else {
        const isDataAvatar = existing.avatar && existing.avatar.startsWith('data:');
        const needsUpdate = !isDataAvatar && (!existing.avatar || 
                            existing.avatar.includes('unsplash') || 
                            existing.avatar.startsWith('Assets/'));
        if (cleanAvatar && needsUpdate) {
          existing.avatar = cleanAvatar;
        }
      }
    });

    // Ensure all registeredUsers have lowercase assets/, clean moderation flags, and zero plaintext passwords
    registeredUsers.forEach(reg => {
      if (reg && 'password' in reg) delete reg.password;
      if (reg.avatar && reg.avatar.startsWith('Assets/')) {
        reg.avatar = 'assets/' + reg.avatar.slice(7);
      }
      if (typeof reg.verified !== 'boolean') reg.verified = true;
      if (typeof reg.suspended !== 'boolean') reg.suspended = false;
    });
    saveUsersToStorage();

    const savedSession = localStorage.getItem(STORAGE_AUTH_KEY);
    if (savedSession) {
      currentUser = JSON.parse(savedSession);
      if (currentUser && 'password' in currentUser) {
        delete currentUser.password;
      }
      if (currentUser) {
        // Never trust client-cached admin role until server profile verification runs
        currentUser.role = 'member';
      }
      // Synchronize logged-in user avatar from registeredUsers pool
      if (currentUser && currentUser.studentId) {
        const found = registeredUsers.find(u => u.studentId === currentUser.studentId);
        if (found && (found.avatar || found.avatar_url)) {
          const av = found.avatar || found.avatar_url;
          currentUser.avatar = av && av.startsWith('Assets/') ? 'assets/' + av.slice(7) : av;
          currentUser.avatar_url = currentUser.avatar;
          saveSessionToStorage(currentUser);
        }
      }
      if (currentUser && currentUser.avatar && currentUser.avatar.startsWith('Assets/')) {
        currentUser.avatar = 'assets/' + currentUser.avatar.slice(7);
        saveSessionToStorage(currentUser);
      }
    } else {
      currentUser = null;
    }
  } catch (err) {
    console.error('Error loading auth data', err);
    registeredUsers = [...DEFAULT_NUB_USERS];
    currentUser = null;
  }
}

function sanitizeUserForStorage(u) {
  if (!u || typeof u !== 'object') return u;
  const copy = Object.assign({}, u);
  delete copy.password;
  if ('role' in copy && copy.role === 'admin') {
    copy.role = 'member';
  }
  return copy;
}

function saveUsersToStorage() {
  const safeUsers = (registeredUsers || []).map(sanitizeUserForStorage);
  try {
    localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(safeUsers));
  } catch (e) {
    console.warn('Could not save users to localStorage:', e);
    try {
      const compactUsers = safeUsers.map(u => {
        if (u && typeof u.avatar === 'string' && u.avatar.length > 150000) {
          return Object.assign({}, u, { avatar: '', avatar_url: '' });
        }
        return u;
      });
      localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(compactUsers));
    } catch (_) {}
  }
}

function saveSessionToStorage(user) {
  try {
    if (user) {
      localStorage.setItem(STORAGE_AUTH_KEY, JSON.stringify(sanitizeUserForStorage(user)));
    } else {
      localStorage.removeItem(STORAGE_AUTH_KEY);
    }
  } catch (e) {
    console.warn('Could not save session to localStorage:', e);
    if (user) {
      try {
        const compactUser = sanitizeUserForStorage(user);
        if (typeof compactUser.avatar === 'string' && compactUser.avatar.length > 150000) {
          compactUser.avatar = '';
          compactUser.avatar_url = '';
        }
        localStorage.setItem(STORAGE_AUTH_KEY, JSON.stringify(compactUser));
      } catch (_) {}
    }
  }
}

function getStudentInitials(name) {
  if (!name || typeof name !== 'string') return 'NUB';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NB';
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getStudentAvatarFallback(name) {
  const initials = getStudentInitials(name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#f97316"/><stop offset="100%" stop-color="#ea580c"/></linearGradient></defs><rect width="100" height="100" rx="50" fill="url(#g)"/><text x="50%" y="54%" text-anchor="middle" dy=".3em" fill="#ffffff" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-weight="bold" font-size="36">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function safeAvatarUrl(src, defaultName = 'Student') {
  if (!src) return getStudentAvatarFallback(defaultName);
  if (typeof src === 'string' && src.startsWith('data:')) return src;
  try {
    return encodeURI(src);
  } catch (e) {
    return src;
  }
}

if (typeof window !== 'undefined') {
  window.getStudentInitials = getStudentInitials;
  window.getStudentAvatarFallback = getStudentAvatarFallback;
  window.safeAvatarUrl = safeAvatarUrl;
}

function isAccountVerifiedStudent(entity) {
  if (!entity) return false;
  // Strictly trust server-returned / admin-approved verification flags (never self-assigned via student_id length)
  return Boolean(
    entity.is_verified === true ||
    entity.verified === true ||
    entity.isVerifiedNub === true ||
    entity.isOcrVerified === true
  );
}

function renderVerificationBadgeHtml(entity, compact = false) {
  if (isAccountVerifiedStudent(entity)) {
    return compact
      ? `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold shrink-0" title="Verified Student"><i class="fa-solid fa-circle-check text-[9px] text-emerald-500"></i><span>Verified Student</span></span>`
      : `<span class="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold px-2.5 py-0.5 rounded-full shrink-0"><span class="verified-pulse-badge w-2 h-2 rounded-full bg-emerald-500"></span><span>Verified Student</span></span>`;
  }
  return compact
    ? `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[9px] font-semibold shrink-0" title="Community Member"><i class="fa-solid fa-user text-[8px] text-slate-400"></i><span>Community Member</span></span>`
    : `<span class="inline-flex items-center gap-1.5 bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold px-2.5 py-0.5 rounded-full shrink-0"><i class="fa-solid fa-user text-[9px] text-slate-500"></i><span>Community Member</span></span>`;
}

function isListingOwner(item, user) {
  if (!item || !user || !item.seller) return false;
  if (user.id && item.seller.authId && String(user.id) === String(item.seller.authId)) return true;
  if (user.supabaseId && item.seller.authId && String(user.supabaseId) === String(item.seller.authId)) return true;
  const userSid = user.studentId ? String(user.studentId).trim() : '';
  const sellerSid = item.seller.studentId ? String(item.seller.studentId).trim() : '';
  if (!item.seller.authId && userSid && sellerSid && maskStudentId(userSid) === maskStudentId(sellerSid)) return true;
  if (user.email && item.seller.email && user.email.toLowerCase() === item.seller.email.toLowerCase()) return true;
  return false;
}

function updateAuthUI() {
  const navContainer = document.getElementById('navAuthContainer');
  const drawerProfileCard = document.getElementById('drawerProfileCard');
  const navMessagesBtn = document.getElementById('navMessagesBtn');
  const navAdminPanelBtn = document.getElementById('navAdminPanelBtn');

  if (navMessagesBtn) {
    if (currentUser) navMessagesBtn.classList.remove('hidden');
    else navMessagesBtn.classList.add('hidden');
  }
  if (navAdminPanelBtn) {
    if (isAdminUser(currentUser)) navAdminPanelBtn.classList.remove('hidden');
    else navAdminPanelBtn.classList.add('hidden');
  }

  if (navContainer) {
    if (currentUser) {
      const userAvatarUrl = currentUser.avatar || currentUser.avatar_url || getStudentAvatarFallback(currentUser.name || 'Member');
      const isVerifiedStu = isAccountVerifiedStudent(currentUser);
      const hasStudentId = Boolean(currentUser.studentId && String(currentUser.studentId).trim() !== '');
      navContainer.innerHTML = `
        <div class="relative">
          <button type="button" 
                  id="userDropdownBtn" 
                  class="flex items-center gap-2 py-1 pl-1.5 pr-3 rounded-full hover:bg-orange-50/80 transition border border-slate-200 bg-white shadow-xs group cursor-pointer"
                  title="${escapeHtml(currentUser.name)}${hasStudentId ? ` (${escapeHtml(currentUser.studentId)})` : ' (Community Member)'}">
            <div class="relative w-7 h-7 rounded-full shrink-0 ring-2 ${isVerifiedStu ? 'ring-emerald-500/40' : 'ring-orange-500/35'}">
              <img src="${userAvatarUrl}" 
                   alt="${escapeHtml(currentUser.name)}" 
                   class="w-full h-full object-cover rounded-full" 
                   onerror="this.onerror=null; this.src=getStudentAvatarFallback('${currentUser.name ? currentUser.name.replace(/'/g, "\\'") : 'Member'}');" />
              ${isVerifiedStu ? `<span class="verified-pulse-badge absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" title="Verified Student"></span>` : ''}
            </div>
            <span class="hidden sm:inline text-xs font-semibold text-slate-800 max-w-[110px] truncate group-hover:text-orange-600 transition-colors">${escapeHtml(currentUser.name)}</span>
            <i class="fa-solid fa-chevron-down text-[10px] text-slate-400"></i>
          </button>

          <div id="userDropdownMenu" class="hidden absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 z-50 profile-dropdown-menu">
            <div class="px-4 py-3 border-b border-slate-100 space-y-1">
              <div class="flex items-center justify-between gap-2">
                <p class="text-xs font-bold text-slate-900 truncate">${escapeHtml(currentUser.name)}</p>
                ${isVerifiedStu ? '<i class="fa-solid fa-circle-check text-emerald-500 text-[11px] shrink-0" title="Verified Student"></i>' : ''}
              </div>
              <p class="text-[11px] text-slate-500 truncate">${escapeHtml(currentUser.email)}</p>
              <div class="flex items-center gap-1.5 flex-wrap pt-0.5">
                ${renderVerificationBadgeHtml(currentUser, true)}
                ${hasStudentId ? `<span class="text-[10px] text-orange-600 font-mono font-semibold">ID: ${escapeHtml(currentUser.studentId)}</span>` : ''}
              </div>
            </div>

            <div class="py-1">
              <button type="button" id="menuProfileBtn" class="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 hover:text-orange-600 hover:bg-orange-50/70 flex items-center gap-2.5 transition cursor-pointer">
                <i class="fa-regular fa-user text-orange-500 text-xs w-4"></i>
                <span>My Profile &amp; Listings</span>
              </button>
              <button type="button" id="menuEditProfileBtn" class="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 hover:text-orange-600 hover:bg-orange-50/70 flex items-center gap-2.5 transition cursor-pointer">
                <i class="fa-solid fa-user-pen text-orange-500 text-xs w-4"></i>
                <span>Edit Profile</span>
              </button>
              <button type="button" id="menuTransactionsBtn" class="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 hover:text-orange-600 hover:bg-orange-50/70 flex items-center justify-between transition cursor-pointer">
                <span class="flex items-center gap-2.5">
                  <i class="fa-solid fa-arrows-rotate text-orange-500 text-xs w-4"></i>
                  <span>Transactions</span>
                </span>
                <span id="menuRequestBadge" class="hidden bg-orange-500 text-white text-[9px] px-1.5 py-0.5 rounded-full font-bold">0</span>
              </button>
              <button type="button" id="menuMessagesBtn" class="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 hover:text-orange-600 hover:bg-orange-50/70 flex items-center justify-between transition cursor-pointer">
                <span class="flex items-center gap-2.5">
                  <i class="fa-regular fa-comments text-orange-500 text-xs w-4"></i>
                  <span>Messages Inbox</span>
                </span>
                <span id="menuMessagesBadge" class="hidden bg-emerald-500 text-white text-[9px] px-1.5 py-0.5 rounded-full font-bold">0</span>
              </button>
              <button type="button" id="menuSavedItemsBtn" class="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 hover:text-orange-600 hover:bg-orange-50/70 flex items-center gap-2.5 transition cursor-pointer">
                <i class="fa-regular fa-heart text-orange-500 text-xs w-4"></i>
                <span>Wishlist</span>
              </button>
              ${isAdminUser(currentUser) ? `
                <button type="button" id="menuAdminPanelBtn" class="w-full text-left px-4 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-50/80 flex items-center justify-between transition cursor-pointer">
                  <span class="flex items-center gap-2.5">
                    <i class="fa-solid fa-shield-halved text-orange-600 text-xs w-4"></i>
                    <span>Admin Panel</span>
                  </span>
                  <span id="menuAdminReportBadge" class="hidden bg-rose-500 text-white text-[9px] px-1.5 py-0.5 rounded-full font-bold">0</span>
                </button>
              ` : ''}
            </div>

            <div class="border-t border-slate-100 pt-1">
              <button type="button" id="menuLogoutBtn" class="w-full text-left px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 transition cursor-pointer">
                <i class="fa-solid fa-arrow-right-from-bracket text-xs w-4"></i>
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      `;

      const btn = document.getElementById('userDropdownBtn');
      const menu = document.getElementById('userDropdownMenu');
      if (btn && menu) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          menu.classList.toggle('hidden');
        });
      }

      document.getElementById('menuProfileBtn')?.addEventListener('click', () => {
        menu?.classList.add('hidden');
        openDashboard('listings');
      });
      document.getElementById('menuEditProfileBtn')?.addEventListener('click', () => {
        menu?.classList.add('hidden');
        if (typeof openEditProfileModal === 'function') openEditProfileModal();
      });
      document.getElementById('menuTransactionsBtn')?.addEventListener('click', () => {
        menu?.classList.add('hidden');
        openDashboard('borrowed');
      });
      document.getElementById('menuMessagesBtn')?.addEventListener('click', () => {
        menu?.classList.add('hidden');
        openInboxDrawer();
      });
      document.getElementById('menuSavedItemsBtn')?.addEventListener('click', () => {
        menu?.classList.add('hidden');
        activeFilters.showWishlistOnly = true;
        activeFilters.currentPage = 1;
        updateWishlistNavIndicator();
        navigateToView('products');
        showToast(`Showing ${wishlist.size} saved items`, 'info');
      });
      document.getElementById('menuAdminPanelBtn')?.addEventListener('click', () => {
        menu?.classList.add('hidden');
        openAdminPanel();
      });
      document.getElementById('menuLogoutBtn')?.addEventListener('click', () => {
        menu?.classList.add('hidden');
        handleLogout();
      });
    } else {
      navContainer.innerHTML = `
        <div class="flex items-center gap-1 sm:gap-1.5">
          <button type="button"
                  id="navLoginBtn"
                  onclick="openAuthModal('login')"
                  class="px-2.5 sm:px-3.5 py-1.5 rounded-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] sm:text-xs font-semibold transition cursor-pointer whitespace-nowrap">
            Login
          </button>
          <button type="button"
                  id="navSignupBtn"
                  onclick="openAuthModal('register')"
                  class="px-2.5 sm:px-3.5 py-1.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-[11px] sm:text-xs font-semibold shadow-xs shadow-orange-500/20 transition cursor-pointer whitespace-nowrap">
            Sign Up
          </button>
        </div>
      `;
    }
  }

  // Side Drawer Profile / Welcome Card
  if (drawerProfileCard) {
    if (currentUser) {
      const userAvatarUrl = currentUser.avatar || currentUser.avatar_url || getStudentAvatarFallback(currentUser.name || 'Member');
      const isVerifiedStu = isAccountVerifiedStudent(currentUser);
      const hasStudentId = Boolean(currentUser.studentId && String(currentUser.studentId).trim() !== '');
      drawerProfileCard.innerHTML = `
        <div class="flex items-center gap-3 mb-3">
          <img src="${userAvatarUrl}"
               alt="${escapeHtml(currentUser.name)}"
               class="w-11 h-11 rounded-full object-cover ring-2 ${isVerifiedStu ? 'ring-emerald-500/50' : 'ring-orange-500/40'} shrink-0"
               onerror="this.onerror=null; this.src=getStudentAvatarFallback('${currentUser.name ? currentUser.name.replace(/'/g, "\\'") : 'Member'}');" />
          <div class="min-w-0 space-y-0.5">
            <div class="flex items-center gap-1">
              <p class="text-sm font-bold text-slate-900 truncate">${escapeHtml(currentUser.name)}</p>
              ${isVerifiedStu ? '<i class="fa-solid fa-circle-check text-emerald-500 text-[11px] shrink-0" title="Verified Student"></i>' : ''}
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              ${renderVerificationBadgeHtml(currentUser, true)}
            </div>
            <p class="text-[11px] text-slate-500 ${hasStudentId ? 'font-mono' : ''} truncate">${hasStudentId ? `ID: ${escapeHtml(currentUser.studentId)}` : (currentUser.department || 'General Member')}</p>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" onclick="closeSideDrawer(); if (typeof openEditProfileModal === 'function') openEditProfileModal();" class="py-1.5 px-3 rounded-full bg-orange-500 hover:bg-orange-600 text-xs font-semibold text-white cursor-pointer col-span-2 inline-flex items-center justify-center gap-1.5 transition">
            <i class="fa-solid fa-user-pen text-[11px]"></i>
            <span>${hasStudentId ? 'Edit Profile' : 'Edit Profile / Add Student ID'}</span>
          </button>
          <button type="button" onclick="closeSideDrawer(); openDashboard('listings');" class="py-1.5 px-3 rounded-full bg-white border border-slate-200 hover:border-orange-300 text-xs font-semibold text-slate-700 cursor-pointer">
            Dashboard
          </button>
          <button type="button" onclick="closeSideDrawer(); handleLogout();" class="py-1.5 px-3 rounded-full bg-white border border-rose-200 hover:bg-rose-50 text-xs font-semibold text-rose-600 cursor-pointer">
            Sign Out
          </button>
        </div>
      `;
    } else {
      drawerProfileCard.innerHTML = `
        <div class="space-y-2.5">
          <div>
            <p class="text-sm font-bold text-slate-900">Welcome to CampusKart</p>
            <p class="text-xs text-slate-500 mt-0.5">Open to students and community buyers &amp; sellers.</p>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" onclick="closeSideDrawer(); openAuthModal('login');" class="py-2 px-3 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer">
              Login
            </button>
            <button type="button" onclick="closeSideDrawer(); openAuthModal('register');" class="py-2 px-3 rounded-full bg-white border border-slate-200 hover:border-orange-300 text-slate-700 text-xs font-semibold cursor-pointer">
              Sign Up
            </button>
          </div>
        </div>
      `;
    }
  }

  // Pre-fill seller field in Add Item modal
  const postSellerName = document.getElementById('postSellerName');
  const postSellerMajor = document.getElementById('postSellerMajor');
  if (postSellerName && postSellerMajor) {
    if (currentUser) {
      const sidText = currentUser.studentId ? currentUser.studentId : 'Community Member';
      postSellerName.value = `${currentUser.name} (${sidText})`;
      postSellerMajor.value = currentUser.department || 'CampusKart Member';
    } else {
      postSellerName.value = 'Guest Member';
      postSellerMajor.value = 'CampusKart';
    }
  }

  updateNotificationBadges();
}

/**
 * =========================================================================
 * REAL-TIME LIVE CAMPUS CLOCK & DATE (12-Hour + AM/PM + Seconds)
 * =========================================================================
 */

function updateCampusClock() {
  try {
    const campusClockDisplay = document.getElementById('campusClockDisplay');
    const mobileClockDisplay = document.getElementById('mobileClockDisplay');
    const navCampusClock = document.getElementById('navCampusClock');
    const navClockText = document.getElementById('navClockText');
    const navClockTime = document.getElementById('campusClockTime');
    const navClockDate = document.getElementById('campusClockDate');
    const topTickerClockTime = document.getElementById('topTickerClockTime');
    const topTickerClockDate = document.getElementById('topTickerClockDate');
    const mobileClockTime = document.getElementById('mobileClockTime');
    const mobileClockDate = document.getElementById('mobileClockDate');

    // If no header or mobile clock element is found in the DOM, simply return or exit safely
    if (!campusClockDisplay && !mobileClockDisplay && !navCampusClock && !navClockText && 
        !navClockTime && !navClockDate && !topTickerClockTime && 
        !topTickerClockDate && !mobileClockTime && !mobileClockDate) {
      return;
    }

    const now = new Date();

    // 12-Hour format with AM/PM and seconds: e.g. "11:15:30 PM"
    let hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12; // 0 hour should be 12
    const formattedHours = String(hours).padStart(2, '0');
    const timeString = `${formattedHours}:${minutes}:${seconds} ${ampm}`;

    // Date format: e.g. "20 Nov 2026"
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayName = days[now.getDay()];
    const dayNum = now.getDate();
    const monthName = months[now.getMonth()];
    const year = now.getFullYear();
    const dateShortString = `${dayNum} ${monthName} ${year}`;
    const dateFullString = `${dayName}, ${dayNum} ${monthName} ${year}`;

    // Unified full clock string as requested: "11:15:30 PM • 20 Nov 2026"
    const fullClockString = `${timeString} • ${dateShortString}`;

    // Strict null-checked element updates to NEVER throw null reference or type errors
    if (campusClockDisplay) campusClockDisplay.textContent = fullClockString;
    if (mobileClockDisplay) mobileClockDisplay.textContent = fullClockString;
    if (navClockText) navClockText.textContent = fullClockString;
    if (navClockTime) navClockTime.textContent = timeString;
    if (navClockDate) navClockDate.textContent = dateShortString;
    if (topTickerClockTime) topTickerClockTime.textContent = timeString;
    if (topTickerClockDate) topTickerClockDate.textContent = dateFullString;
    if (mobileClockTime) mobileClockTime.textContent = timeString;
    if (mobileClockDate) mobileClockDate.textContent = dateShortString;
  } catch (err) {
    console.warn('Campus clock update safely skipped:', err);
  }
}

// Aliases for compatibility
const updateClock = updateCampusClock;
if (typeof window !== 'undefined') {
  window.updateCampusClock = updateCampusClock;
  window.updateClock = updateCampusClock;
}

/**
 * =========================================================================
 * STUDENT DEMO SWITCHER & COMPATIBILITY HELPERS
 * =========================================================================
 */

function updateDemoSwitcherUI() {
  const rifatBtn = document.getElementById('demoSwitchRifatBtn');
  const rumaBtn = document.getElementById('demoSwitchRumaBtn');
  const isRifat = currentUser && (currentUser.studentId === '202110045' || currentUser.email?.includes('rifat'));
  const isRuma = currentUser && (currentUser.studentId === '202220015' || currentUser.email?.includes('ruma'));

  if (rifatBtn) {
    rifatBtn.className = isRifat 
      ? 'px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition demo-btn-active' 
      : 'px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition demo-btn-inactive';
  }

  if (rumaBtn) {
    rumaBtn.className = isRuma 
      ? 'px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition demo-btn-active' 
      : 'px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition demo-btn-inactive';
  }
}

function switchDemoUser(target) {
  let targetUser = null;
  if (target === 'rifat') {
    targetUser = registeredUsers.find(u => u.studentId === '202110045') || DEFAULT_NUB_USERS[0];
  } else if (target === 'ruma') {
    targetUser = registeredUsers.find(u => u.studentId === '202220015') || DEFAULT_NUB_USERS[1];
  }

  if (!targetUser) return;

  currentUser = { ...targetUser };
  saveSessionToStorage(currentUser);

  updateAuthUI();
  renderItems();
  updateNotificationBadges();

  const dashModal = document.getElementById('dashboardModal');
  if (dashModal && !dashModal.classList.contains('hidden')) {
    renderDashboard();
  }

  showToast(`Switched active student to ${currentUser.name} (${currentUser.studentId}) 🎓`, 'success');
}

function toggleStudentDemo() {
  if (currentUser && currentUser.studentId === '202110045') {
    switchDemoUser('ruma');
  } else {
    switchDemoUser('rifat');
  }
}

function openAuthModal(mode = 'login', noticeMessage = null) {
  const modal = document.getElementById('authModal');
  const noticeBox = document.getElementById('authNotice');
  const noticeText = document.getElementById('authNoticeText');
  const alertBox = document.getElementById('authAlert');

  if (!modal) return;
  if (alertBox) alertBox.classList.add('hidden');

  if (noticeBox && noticeText) {
    if (noticeMessage) {
      noticeText.textContent = noticeMessage;
      noticeBox.classList.remove('hidden');
    } else {
      noticeBox.classList.add('hidden');
    }
  }

  const activeTab = (mode === 'signup' || mode === 'register') ? 'register' : 'login';
  switchAuthTab(activeTab);
  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
}

function closeAuthModal() {
  const modal = document.getElementById('authModal');
  const passwordSetupCard = document.getElementById('passwordSetupCard');
  const signupOtpView = document.getElementById('signupOtpView');
  const formRegister = document.getElementById('registerForm');
  if (passwordSetupCard) passwordSetupCard.classList.add('hidden');
  if (signupOtpView) signupOtpView.classList.add('hidden');
  if (formRegister) formRegister.classList.remove('hidden');
  if (modal) {
    modal.classList.remove('active', 'show');
    modal.classList.add('hidden');
  }
  document.body.classList.remove('overflow-hidden');
  document.body.style.overflow = 'auto';
}

function switchAuthTab(mode) {
  const tabLogin = document.getElementById('tabLoginBtn');
  const tabRegister = document.getElementById('tabRegisterBtn');
  const formLogin = document.getElementById('loginForm');
  const formRegister = document.getElementById('registerForm');
  const forgotFlow = document.getElementById('forgotPasswordFlow');
  const signupOtpView = document.getElementById('signupOtpView');
  const passwordSetupCard = document.getElementById('passwordSetupCard');
  const alertBox = document.getElementById('authAlert');

  if (alertBox) alertBox.classList.add('hidden');
  if (passwordSetupCard) passwordSetupCard.classList.add('hidden');
  if (forgotFlow) forgotFlow.classList.add('hidden');
  if (signupOtpView) signupOtpView.classList.add('hidden');

  if (mode === 'login') {
    tabLogin?.classList.add('active', 'text-orange-600');
    tabLogin?.classList.remove('text-slate-500');
    tabRegister?.classList.remove('active', 'text-orange-600', 'text-indigo-600');
    tabRegister?.classList.add('text-slate-500');

    formLogin?.classList.remove('hidden');
    formRegister?.classList.add('hidden');
  } else {
    tabRegister?.classList.add('active', 'text-orange-600');
    tabRegister?.classList.remove('text-slate-500');
    tabLogin?.classList.remove('active', 'text-orange-600', 'text-indigo-600');
    tabLogin?.classList.add('text-slate-500');

    formRegister?.classList.remove('hidden');
    formLogin?.classList.add('hidden');
    setRegistrationOtpGateUI(Boolean(isEmailVerified));
    goToRegStep(1, true);
  }
}

function syncSplitRegNameAndId() {
  const splitName = document.getElementById('regFullNameInput');
  const splitId = document.getElementById('regStudentIdInput');
  const step2Name = document.getElementById('regName');
  const step2Id = document.getElementById('regStudentId');

  if (splitName) {
    const val = splitName.value.trim();
    regData.fullName = val;
    if (step2Name && !step2Name.dataset.ocrLocked) {
      step2Name.value = val;
    }
  }
  if (splitId) {
    const idVal = splitId.value.trim();
    regData.studentId = idVal;
    if (step2Id && !step2Id.dataset.ocrLocked) {
      step2Id.value = idVal;
    }
  }
}

async function handleStep1DirectSignup() {
  return handleRegisterSubmit();
}

function setRegistrationOtpGateUI() {
  // Single-step signup enabled without Step 2 gating
}

function goToRegStep() {
  const step1El = document.getElementById('regStep1');
  if (step1El) step1El.classList.remove('hidden');
}

function showAuthAlert(message, type = 'error') {
  const alertBox = document.getElementById('authAlert');
  const alertText = document.getElementById('authAlertText');
  const alertIcon = document.getElementById('authAlertIcon');
  if (!alertBox || !alertText) return;

  alertText.textContent = message;
  alertBox.classList.remove('hidden', 'bg-rose-50', 'text-rose-800', 'border', 'border-rose-200', 'bg-emerald-50', 'text-emerald-800', 'border-emerald-200');

  if (type === 'success') {
    alertBox.classList.add('bg-emerald-50', 'text-emerald-800', 'border', 'border-emerald-200');
    if (alertIcon) alertIcon.className = 'fa-solid fa-circle-check text-emerald-600 text-sm shrink-0 mt-0.5';
  } else {
    alertBox.classList.add('bg-rose-50', 'text-rose-800', 'border', 'border-rose-200');
    if (alertIcon) alertIcon.className = 'fa-solid fa-triangle-exclamation text-rose-600 text-sm shrink-0 mt-0.5';
  }
  alertBox.scrollIntoView?.({ block: 'nearest' });
}

function bindAuthEvents() {
  document.getElementById('closeAuthModal')?.addEventListener('click', closeAuthModal);
  document.getElementById('closeAuthModalBtn')?.addEventListener('click', closeAuthModal);
  document.getElementById('tabLoginBtn')?.addEventListener('click', () => switchAuthTab('login'));
  document.getElementById('tabRegisterBtn')?.addEventListener('click', () => switchAuthTab('register'));

  const regEmailInput = document.getElementById('regEmail');
  const emailMsg = document.getElementById('emailValidationMsg');
  const emailIcon = document.getElementById('emailValidationIcon');

  if (regEmailInput) {
    regEmailInput.addEventListener('input', (e) => {
      const val = e.target.value.trim().toLowerCase();
      if (isEmailVerified && verifiedEmailAddress && val !== verifiedEmailAddress) {
        isEmailVerified = false;
        verifiedEmailAddress = null;
        setRegistrationOtpGateUI(false);
      }
      if (!val) {
        regEmailInput.classList.remove('input-valid', 'input-invalid');
        if (emailMsg) {
          emailMsg.innerHTML = '<i class="fa-solid fa-circle-info text-[10px]"></i> Enter your university <strong>@nub.ac.bd</strong> or personal email';
          emailMsg.className = 'text-[11px] mt-1 text-slate-500 flex items-center gap-1';
        }
        if (emailIcon) emailIcon.innerHTML = '';
        return;
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (emailRegex.test(val)) {
        regEmailInput.classList.add('input-valid');
        regEmailInput.classList.remove('input-invalid');
        const isNub = val.endsWith('@nub.ac.bd');
        if (emailMsg) {
          emailMsg.innerHTML = isNub
            ? '<i class="fa-solid fa-circle-check text-emerald-600 text-[11px]"></i> Valid Northern University Bangladesh student email domain'
            : '<i class="fa-solid fa-circle-check text-emerald-600 text-[11px]"></i> Valid email for Supabase verification code';
          emailMsg.className = 'text-[11px] mt-1 text-emerald-600 font-semibold flex items-center gap-1';
        }
        if (emailIcon) {
          emailIcon.innerHTML = '<i class="fa-solid fa-check text-emerald-500 text-sm"></i>';
        }
      } else {
        regEmailInput.classList.add('input-invalid');
        regEmailInput.classList.remove('input-valid');
        if (emailMsg) {
          emailMsg.innerHTML = '<i class="fa-solid fa-circle-xmark text-rose-600 text-[11px]"></i> Please enter a valid email address (e.g. name@nub.ac.bd or name@gmail.com)';
          emailMsg.className = 'text-[11px] mt-1 text-rose-600 font-medium flex items-center gap-1';
        }
        if (emailIcon) {
          emailIcon.innerHTML = '<i class="fa-solid fa-xmark text-rose-500 text-sm"></i>';
        }
      }
    });
  }

  document.getElementById('toggleLoginPassBtn')?.addEventListener('click', function() {
    togglePasswordVisibility('loginPassword', this);
  });
  document.getElementById('toggleRegPassBtn')?.addEventListener('click', function() {
    togglePasswordVisibility('regPassword', this);
  });
  document.getElementById('toggleRegConfirmPassBtn')?.addEventListener('click', function() {
    togglePasswordVisibility('regConfirmPassword', this);
  });

  document.getElementById('loginForm')?.addEventListener('submit', handleLoginSubmit);
  document.getElementById('registerForm')?.addEventListener('submit', handleRegisterSubmit);
  bindRegDataInputs();

  window.addEventListener('auth-state-changed', () => {
    updateAuthUI();
    if (typeof renderSellersSection === 'function') renderSellersSection();
    if (typeof renderWantedBoard === 'function') renderWantedBoard();
    if (typeof loadLostFoundItemsFromServer === 'function') loadLostFoundItemsFromServer(false);
    if (typeof renderLostFoundBoard === 'function') renderLostFoundBoard();
    if (typeof initRealtimeUserInbox === 'function') initRealtimeUserInbox();
  });

  // Post-OTP Password Setup Handlers
  document.getElementById('togglePostOtpPassBtn')?.addEventListener('click', function() {
    togglePasswordVisibility('postOtpPassword', this);
  });
  document.getElementById('togglePostOtpConfirmPassBtn')?.addEventListener('click', function() {
    togglePasswordVisibility('postOtpConfirmPassword', this);
  });
  document.getElementById('passwordSetupForm')?.addEventListener('submit', function(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    handlePasswordSetupSubmit();
  });

  document.addEventListener('click', (e) => {
    const menu = document.getElementById('userDropdownMenu');
    const btn = document.getElementById('userDropdownBtn');
    if (menu && !menu.classList.contains('hidden')) {
      if (btn && !btn.contains(e.target) && !menu.contains(e.target)) {
        menu.classList.add('hidden');
      }
    }
  });
}

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const icon = btn.querySelector('i');
  if (input.type === 'password') {
    input.type = 'text';
    if (icon) icon.className = 'fa-solid fa-eye-slash text-xs';
  } else {
    input.type = 'password';
    if (icon) icon.className = 'fa-solid fa-eye text-xs';
  }
}

async function fetchProfileRecordSafe(client, userId) {
  if (!client || !userId) return null;
  try {
    // Full profile reads are strictly restricted to the authenticated user's own profile (eq('id', session.user.id))
    const { data: sessionRes } = await client.auth.getSession();
    const sessionUid = sessionRes?.session?.user?.id;
    if (!sessionUid || String(sessionUid) !== String(userId)) {
      return null;
    }

    const { data, error } = await client
      .from('profiles')
      .select('id, full_name, email, student_id, department, blood_group, avatar_url, phone, is_verified, role')
      .eq('id', sessionUid)
      .maybeSingle();

    if (!error) return data || null;

    // Fallback gracefully if profiles.role column migration hasn't been run yet
    if (error.code === '42703' || /role/i.test(error.message || '')) {
      const { data: fallbackData } = await client
        .from('profiles')
        .select('id, full_name, email, student_id, department, blood_group, avatar_url, phone, is_verified')
        .eq('id', sessionUid)
        .maybeSingle();
      return fallbackData ? Object.assign({}, fallbackData, { role: 'member' }) : null;
    }
  } catch (err) {
    console.warn('Profile fetch notice:', err?.message || err);
  }
  return null;
}

function getFriendlyAuthErrorMessage(err, fallback = 'Something went wrong. Please check your details and try again.') {
  if (typeof window !== 'undefined' && typeof window.formatFriendlySupabaseError === 'function') {
    return window.formatFriendlySupabaseError(err, fallback);
  }
  const raw = String((err && (err.message || err.error_description)) || err || '').toLowerCase();
  if (raw.includes('invalid format') || (raw.includes('email') && raw.includes('invalid'))) {
    return 'Please enter a valid email address (for example, name@nub.ac.bd).';
  }
  if (raw.includes('password') && (raw.includes('at least') || raw.includes('weak') || raw.includes('characters'))) {
    return 'Password is too weak. Please use at least 6 characters.';
  }
  if (raw.includes('already registered') || raw.includes('already exists') || raw.includes('user already') || raw.includes('duplicate')) {
    return 'This email is already registered. Please log in instead.';
  }
  if (raw.includes('rate limit') || raw.includes('too many requests') || raw.includes('security purposes')) {
    return 'Too many attempts right now. Please wait about 60 seconds before trying again.';
  }
  if (raw.includes('invalid login credentials')) {
    return 'Incorrect email or password. Double-check your details or reset your password.';
  }
  return fallback;
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const emailOrId = document.getElementById('loginEmail')?.value.trim();
  const password = document.getElementById('loginPassword')?.value;
  const remember = document.getElementById('loginRememberMe')?.checked;

  if (!emailOrId || !password) {
    showAuthAlert('Please enter your email/Student ID and password.', 'error');
    return;
  }

  const client = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
  if (!client || !client.auth) {
    showAuthAlert('Authentication service is unavailable right now. Please refresh and try again.', 'error');
    return;
  }

  let loginEmail = emailOrId.toLowerCase();

  // If user typed a Student ID instead of an email, look up their email on the server first
  if (!loginEmail.includes('@')) {
    try {
      const { data: sidProfile } = await client
        .from('profiles')
        .select('email')
        .eq('student_id', emailOrId)
        .maybeSingle();
      if (sidProfile?.email) {
        loginEmail = sidProfile.email.trim().toLowerCase();
      } else {
        showAuthAlert('Please sign in with your registered email address.', 'error');
        return;
      }
    } catch (_) {
      showAuthAlert('Please sign in with your registered email address.', 'error');
      return;
    }
  }

  let sbUser = null;
  let sbProfile = null;

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: loginEmail,
      password
    });

    if (error || !data?.user) {
      showAuthAlert(getFriendlyAuthErrorMessage(error, 'Incorrect email or password. Double-check your details or sign up.'), 'error');
      return;
    }

    sbUser = data.user;
    activeSupabaseSession = data.session || activeSupabaseSession;
    sbProfile = await fetchProfileRecordSafe(client, sbUser.id);
  } catch (err) {
    console.error('Supabase signInWithPassword error:', err);
    showAuthAlert(getFriendlyAuthErrorMessage(err, 'Unable to sign in right now. Please try again.'), 'error');
    return;
  }

  const existingLocal = registeredUsers.find(u =>
    (u.id && String(u.id) === String(sbUser.id)) ||
    (u.email && u.email.toLowerCase() === (sbUser.email || '').toLowerCase())
  );
  if (existingLocal && existingLocal.suspended) {
    try { await client.auth.signOut(); } catch (_) {}
    showAuthAlert('Your CampusKart account has been suspended by moderation.', 'error');
    return;
  }

  const resolvedSid = (sbProfile?.student_id || sbUser.user_metadata?.student_id || '').trim() || null;
  const isStuVerified = Boolean(
    sbProfile?.is_verified === true ||
    (isValidNubEmail(sbUser.email) && Boolean(sbUser.email_confirmed_at))
  );
  const resolvedName = sbProfile?.full_name || sbUser.user_metadata?.full_name || (sbUser.email ? sbUser.email.split('@')[0] : 'Community Member');
  const resolvedDept = sbProfile?.department || sbUser.user_metadata?.department || null;
  const verifiedServerRole = (sbProfile?.role === 'admin' || sbUser.app_metadata?.role === 'admin') ? 'admin' : 'member';

  const user = {
    id: sbUser.id,
    supabaseId: sbUser.id,
    name: resolvedName,
    full_name: resolvedName,
    email: sbUser.email,
    studentId: resolvedSid,
    student_id: resolvedSid,
    department: resolvedDept,
    bloodGroup: sbProfile?.blood_group || sbUser.user_metadata?.blood_group || null,
    phone: sbProfile?.phone || sbUser.user_metadata?.phone || '',
    avatar: sbProfile?.avatar_url || sbUser.user_metadata?.avatar_url || getStudentAvatarFallback(resolvedName),
    verified: isStuVerified,
    isVerifiedNub: isStuVerified,
    is_verified: isStuVerified,
    role: verifiedServerRole,
    app_metadata: sbUser.app_metadata || {},
    user_metadata: sbUser.user_metadata || {}
  };

  if (existingLocal) {
    Object.assign(existingLocal, sanitizeUserForStorage(user));
  } else {
    registeredUsers.push(sanitizeUserForStorage(user));
  }
  saveUsersToStorage();

  currentUser = { ...user };
  if (remember) {
    saveSessionToStorage(currentUser);
  }

  syncVerificationRecordsToSupabase({
    fullName: currentUser.name,
    studentId: currentUser.studentId,
    department: currentUser.department,
    bloodGroup: currentUser.bloodGroup,
    email: currentUser.email,
    avatarUrl: currentUser.avatar
  }, sbUser).catch(() => {});

  updateAuthUI();
  if (typeof renderWantedBoard === 'function') renderWantedBoard();
  if (typeof initRealtimeUserInbox === 'function') initRealtimeUserInbox();
  closeAuthModal();
  showToast(`Welcome back, ${user.name}!`, 'success');

  if (pendingAuthAction) {
    const action = pendingAuthAction;
    pendingAuthAction = null;
    action();
  }
}

let pendingForgotResetEmail = '';
let isForgotOtpVerified = false;

function showForgotAlert(msg, type = 'error') {
  const box = document.getElementById('forgotAlert');
  const text = document.getElementById('forgotAlertText');
  const icon = document.getElementById('forgotAlertIcon');
  if (!box || !text) return;

  if (!msg) {
    box.classList.add('hidden');
    text.textContent = '';
    return;
  }

  const styleMap = {
    error: 'p-3 rounded-2xl text-xs font-medium flex items-start gap-2 bg-rose-50 border border-rose-200 text-rose-700',
    success: 'p-3 rounded-2xl text-xs font-medium flex items-start gap-2 bg-emerald-50 border border-emerald-200 text-emerald-700',
    info: 'p-3 rounded-2xl text-xs font-medium flex items-start gap-2 bg-orange-50 border border-orange-200 text-orange-800',
    warning: 'p-3 rounded-2xl text-xs font-medium flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800'
  };
  box.className = styleMap[type] || styleMap.error;
  if (icon) {
    icon.className = type === 'success'
      ? 'fa-solid fa-circle-check text-sm shrink-0 mt-0.5 text-emerald-600'
      : 'fa-solid fa-circle-exclamation text-sm shrink-0 mt-0.5';
  }
  text.textContent = msg;
  box.classList.remove('hidden');
}

function openForgotPasswordFlow() {
  const flow = document.getElementById('forgotPasswordFlow');
  const loginForm = document.getElementById('loginForm');
  const regForm = document.getElementById('registerForm');
  const alertBox = document.getElementById('authAlert');
  if (!flow) return;

  pendingForgotResetEmail = '';
  isForgotOtpVerified = false;

  loginForm?.classList.add('hidden');
  regForm?.classList.add('hidden');
  alertBox?.classList.add('hidden');
  flow.classList.remove('hidden');

  document.getElementById('forgotStep1')?.classList.remove('hidden');
  document.getElementById('forgotStep2')?.classList.add('hidden');
  document.getElementById('forgotStep3')?.classList.add('hidden');
  showForgotAlert('');

  const loginEmailVal = (document.getElementById('loginEmail')?.value || '').trim();
  const forgotInput = document.getElementById('forgotEmailInput');
  if (forgotInput && loginEmailVal.includes('@')) {
    forgotInput.value = loginEmailVal;
  }
  setTimeout(() => forgotInput?.focus(), 60);
}

function exitForgotPasswordFlow() {
  document.getElementById('forgotPasswordFlow')?.classList.add('hidden');
  showForgotAlert('');
  switchAuthTab('login');
}

async function handleForgotSendOtp(e, isResend = false) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  showForgotAlert('');

  const emailInput = document.getElementById('forgotEmailInput');
  const cleanEmail = (isResend && pendingForgotResetEmail ? pendingForgotResetEmail : (emailInput?.value || '')).trim().toLowerCase();

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    showForgotAlert('Please enter a valid registered email address.', 'error');
    emailInput?.focus();
    return;
  }

  const client = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
  if (!client || !client.auth) {
    showForgotAlert('Database verification service is unavailable. Please try again later.', 'error');
    return;
  }

  const btn = document.getElementById('forgotSendOtpBtn');
  const spinner = document.getElementById('forgotSendOtpSpinner');
  const label = document.getElementById('forgotSendOtpLabel');
  if (btn) btn.disabled = true;
  if (spinner) spinner.classList.remove('hidden');
  if (label) label.textContent = 'Checking account...';

  try {
    // Step 1: Strictly verify the email exists in Supabase public.profiles BEFORE sending any OTP
    const { data: profileRow, error: lookupErr } = await client
      .from('profiles')
      .select('id, email')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (lookupErr || !profileRow) {
      const notFoundMsg = 'No account found with this email address. Please sign up first.';
      showForgotAlert(notFoundMsg, 'error');
      showToast(notFoundMsg, 'error');
      return;
    }

    // Step 2: Account exists — trigger Supabase 6-digit recovery OTP email
    if (label) label.textContent = 'Sending OTP...';
    const { error: otpErr } = await client.auth.resetPasswordForEmail(cleanEmail);
    if (otpErr) {
      showForgotAlert(otpErr.message || 'Unable to send recovery OTP right now. Please try again.', 'error');
      return;
    }

    pendingForgotResetEmail = cleanEmail;
    isForgotOtpVerified = false;
    const targetLabel = document.getElementById('forgotTargetEmailLabel');
    if (targetLabel) targetLabel.textContent = cleanEmail;
    const otpInput = document.getElementById('forgotOtpInput');
    if (otpInput) otpInput.value = '';

    document.getElementById('forgotStep1')?.classList.add('hidden');
    document.getElementById('forgotStep2')?.classList.remove('hidden');
    document.getElementById('forgotStep3')?.classList.add('hidden');

    showToast(`Recovery OTP sent to ${cleanEmail}`, 'success');
    setTimeout(() => otpInput?.focus(), 60);
  } catch (err) {
    showForgotAlert(err?.message || 'Error verifying account email.', 'error');
  } finally {
    if (btn) btn.disabled = false;
    if (spinner) spinner.classList.add('hidden');
    if (label) label.textContent = 'Send Recovery OTP';
  }
}

async function handleForgotVerifyOtp(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  showForgotAlert('');

  const otpCode = (document.getElementById('forgotOtpInput')?.value || '').trim();
  if (!pendingForgotResetEmail || !/^\d{6,8}$/.test(otpCode)) {
    showForgotAlert('Please enter the 6-digit recovery OTP sent to your email.', 'error');
    return;
  }

  const client = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
  if (!client || !client.auth) {
    showForgotAlert('Authentication service is unavailable.', 'error');
    return;
  }

  const btn = document.getElementById('forgotVerifyOtpBtn');
  const spinner = document.getElementById('forgotVerifyOtpSpinner');
  if (btn) btn.disabled = true;
  if (spinner) spinner.classList.remove('hidden');

  try {
    const { data, error } = await client.auth.verifyOtp({
      email: pendingForgotResetEmail,
      token: otpCode,
      type: 'recovery'
    });

    if (error || !data?.session) {
      showForgotAlert(error?.message || 'Invalid or expired recovery OTP. Please check your email and try again.', 'error');
      return;
    }

    isForgotOtpVerified = true;
    document.getElementById('forgotStep2')?.classList.add('hidden');
    document.getElementById('forgotStep3')?.classList.remove('hidden');
    showToast('OTP verified! Enter your new password.', 'success');
    setTimeout(() => document.getElementById('forgotNewPassword')?.focus(), 60);
  } catch (err) {
    showForgotAlert(err?.message || 'OTP verification failed.', 'error');
  } finally {
    if (btn) btn.disabled = false;
    if (spinner) spinner.classList.add('hidden');
  }
}

async function handleForgotUpdatePassword(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  showForgotAlert('');

  if (!isForgotOtpVerified || !pendingForgotResetEmail) {
    showForgotAlert('Please verify your recovery OTP first.', 'error');
    return;
  }

  const newPass = document.getElementById('forgotNewPassword')?.value || '';
  const confirmPass = document.getElementById('forgotConfirmPassword')?.value || '';

  if (newPass.length < 6) {
    showForgotAlert('New password must be at least 6 characters long.', 'error');
    return;
  }
  if (newPass !== confirmPass) {
    showForgotAlert('Passwords do not match. Please re-enter.', 'error');
    return;
  }

  const client = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
  if (!client || !client.auth) {
    showForgotAlert('Authentication service is unavailable.', 'error');
    return;
  }

  const btn = document.getElementById('forgotUpdatePassBtn');
  const spinner = document.getElementById('forgotUpdatePassSpinner');
  if (btn) btn.disabled = true;
  if (spinner) spinner.classList.remove('hidden');

  try {
    const { error } = await client.auth.updateUser({ password: newPass });
    if (error) {
      showForgotAlert(error.message || 'Unable to update password. Please try again.', 'error');
      return;
    }

    const updatedEmail = pendingForgotResetEmail;
    pendingForgotResetEmail = '';
    isForgotOtpVerified = false;

    document.getElementById('forgotStep1')?.reset();
    document.getElementById('forgotStep2')?.reset();
    document.getElementById('forgotStep3')?.reset();
    document.getElementById('forgotPasswordFlow')?.classList.add('hidden');
    switchAuthTab('login');

    const loginEmailEl = document.getElementById('loginEmail');
    if (loginEmailEl) loginEmailEl.value = updatedEmail;

    showAuthAlert('Password updated successfully! Please log in with your new password.', 'success');
    showToast('Password updated successfully! You can now log in.', 'success');
  } catch (err) {
    showForgotAlert(err?.message || 'Error updating password.', 'error');
  } finally {
    if (btn) btn.disabled = false;
    if (spinner) spinner.classList.add('hidden');
  }
}

function handleForgotPassword() {
  openForgotPasswordFlow();
}

async function handleSellerRegisterSubmit(e) {
  e.preventDefault();
  const ownerName = (document.getElementById('sellerRegOwnerName')?.value || '').trim();
  const shopName = (document.getElementById('sellerRegShopName')?.value || '').trim();
  const email = (document.getElementById('sellerRegEmail')?.value || '').trim().toLowerCase();
  const phone = (document.getElementById('sellerRegPhone')?.value || '').trim();
  const password = document.getElementById('sellerRegPassword')?.value || '';
  const selectedCats = Array.from(document.querySelectorAll('input[name="sellerCategories"]:checked')).map(el => el.value);
  const submitBtn = document.getElementById('sellerRegSubmitBtn');

  if (!ownerName || !shopName || !email || !phone) {
    showToast('Please complete Owner Name, Shop Name, Email, and Phone Number.', 'warning');
    return;
  }
  if (!isValidNubEmail(email)) {
    showToast('Please use an official @nub.ac.bd student email for seller onboarding.', 'warning');
    return;
  }
  if (password.length < 6) {
    showToast('Seller account password must be at least 6 characters.', 'warning');
    return;
  }
  if (selectedCats.length === 0) {
    showToast('Please select at least one selling category.', 'warning');
    return;
  }

  if (submitBtn) submitBtn.disabled = true;

  try {
    let existingIdx = registeredUsers.findIndex(u => (u.email || '').toLowerCase() === email);
    const sellerProfile = {
      id: existingIdx !== -1 ? registeredUsers[existingIdx].id : `seller-${Date.now()}`,
      name: ownerName,
      shopName,
      email,
      phone,
      studentId: existingIdx !== -1 ? registeredUsers[existingIdx].studentId : '202110045',
      department: existingIdx !== -1 ? (registeredUsers[existingIdx].department || 'CSE') : 'CSE',
      sellerCategories: selectedCats,
      avatar: getStudentAvatarFallback(ownerName),
      verified: true,
      createdAt: new Date().toISOString()
    };

    if (existingIdx !== -1) {
      registeredUsers[existingIdx] = Object.assign({}, registeredUsers[existingIdx], sellerProfile);
    } else {
      registeredUsers.push(sellerProfile);
    }

    currentUser = Object.assign({}, sellerProfile);
    saveUsersToStorage();
    saveSessionToStorage(currentUser);

    // Optional background Supabase signup/profile sync (never blocks UI)
    const client = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
    if (client && client.auth) {
      client.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: ownerName,
            shop_name: shopName,
            phone,
            seller_categories: selectedCats
          }
        }
      }).catch(() => {});
    }

    updateAuthUI();
    renderSellersSection();
    e.target.reset();
    showToast({
      title: `Welcome, ${shopName}!`,
      message: `Seller account active for ${selectedCats.join(', ')}. Ready to list items!`,
      type: 'success',
      actionType: 'item_posted',
      icon: 'fa-solid fa-store'
    });
    navigateToView('home');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

/**
 * =========================================================================
 * SMART STUDENT ID CARD OCR & SUPABASE REAL EMAIL OTP REGISTRATION
 * =========================================================================
 */

let uploadedIdFront = null;
let uploadedIdBack = null;
let extractedAvatarDataUrl = null;
let isEmailVerified = false;
let verifiedEmailAddress = null;
let activeSupabaseSession = null;
let otpCountdownInterval = null;
let otpCountdownSeconds = 60;
window.currentRegistrationData = null;

// 1. Listen to Scanned ID Card Data
window.addEventListener('idCardScanned', (e) => {
  const student = e.detail || {};
  const realAvatar = student.avatar_url || student.avatarUrl || extractedAvatarDataUrl || uploadedIdFront || '';
  window.isFrontCardVerified = true;
  // Automatically capture extracted data
  window.currentRegistrationData = {
    fullName: student.fullName || '',
    studentId: student.studentId || '',
    department: student.department || student.program || '',
    bloodGroup: student.bloodGroup || '',
    semesterEnrolled: student.semesterEnrolled || '',
    validUntil: student.validUntil || '',
    email: student.email || '',
    avatar_url: realAvatar,
    avatarUrl: realAvatar
  };

  // Auto-populate registration input fields from currentRegistrationData
  const regName = document.getElementById('regName');
  const regStudentId = document.getElementById('regStudentId');
  const regDepartment = document.getElementById('regDepartment');
  const regBloodGroup = document.getElementById('regBloodGroup');
  const regSemesterEnrolled = document.getElementById('regSemesterEnrolled');
  const regValidUntil = document.getElementById('regValidUntil');
  const regEmail = document.getElementById('regEmail');
  const ocrBadge = document.getElementById('ocrExtractedBadge');
  const regAvatarPreview = document.getElementById('regAvatarPreview');
  const regAvatarBadge = document.getElementById('regAvatarBadge') || document.getElementById('regAvatarCheckBadge');

  if (regName && window.currentRegistrationData.fullName) {
    regName.value = window.currentRegistrationData.fullName;
  }
  if (regStudentId && window.currentRegistrationData.studentId) {
    regStudentId.value = window.currentRegistrationData.studentId;
    regStudentId.readOnly = true;
  }
  if (regDepartment && window.currentRegistrationData.department) {
    regDepartment.value = window.currentRegistrationData.department;
  }
  if (regBloodGroup && window.currentRegistrationData.bloodGroup) {
    regBloodGroup.value = window.currentRegistrationData.bloodGroup;
  }
  if (regSemesterEnrolled && window.currentRegistrationData.semesterEnrolled) {
    regSemesterEnrolled.value = window.currentRegistrationData.semesterEnrolled;
  }
  if (regValidUntil && window.currentRegistrationData.validUntil) {
    regValidUntil.value = window.currentRegistrationData.validUntil;
  }
  if (regEmail && !regEmail.value) {
    regEmail.placeholder = 'e.g. yourname@nub.ac.bd or gmail.com';
  }
  if (ocrBadge && window.currentRegistrationData.studentId) {
    ocrBadge.classList.remove('hidden');
  }

  if (realAvatar) {
    if (regAvatarPreview) {
      regAvatarPreview.src = realAvatar;
      regAvatarPreview.classList.remove('hidden');
    }
    if (regAvatarBadge) regAvatarBadge.classList.remove('hidden');
  }
});

function getSupabaseClient() {
  if (supabaseClientInstance) return supabaseClientInstance;
  if (typeof window !== 'undefined' && window.supabaseClient) {
    supabaseClientInstance = window.supabaseClient;
    return supabaseClientInstance;
  }
  if (typeof window !== 'undefined' && window.supabase && typeof window.supabase.createClient === 'function') {
    supabaseClientInstance = window.supabase.createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY);
    window.supabaseClient = supabaseClientInstance;
    return supabaseClientInstance;
  }
  return null;
}

function handleIdCardUpload(input, side = 'front') {
  if (!input || !input.files || !input.files[0]) return;
  const file = input.files[0];

  if (window.NubOcrScanner && typeof window.NubOcrScanner.scanIdCardFile === 'function') {
    window.NubOcrScanner.scanIdCardFile(file);
  }
}

// 2. Real Supabase OTP & Registration Flow
async function sendEmailOtp(e) {
  if (e && typeof e.preventDefault === 'function') {
    e.preventDefault();
  }

  const emailInput = document.getElementById('regEmail');
  const enteredEmail = emailInput ? emailInput.value.trim().toLowerCase() : '';

  if (!enteredEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enteredEmail)) {
    showAuthAlert('Please enter a valid student email address to receive your OTP.', 'error');
    if (emailInput) emailInput.focus();
    return;
  }

  const client = (typeof window !== 'undefined' && window.supabaseClient)
    ? window.supabaseClient
    : (typeof window !== 'undefined' && window.supabase && typeof window.supabase.createClient === 'function'
        ? window.supabase.createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY)
        : null);

  if (typeof window !== 'undefined' && client && !window.supabaseClient) {
    window.supabaseClient = client;
  }

  const sendBtn = document.getElementById('sendOtpBtn');
  const sendBtnText = document.getElementById('sendOtpBtnText');
  const resendBtn = document.getElementById('resendCodeBtn');
  if (sendBtn) sendBtn.disabled = true;
  if (sendBtnText) sendBtnText.textContent = 'Sending...';
  if (resendBtn) resendBtn.disabled = true;

  if (!client) {
    if (sendBtn) sendBtn.disabled = false;
    if (sendBtnText) sendBtnText.textContent = 'Resend Code';
    if (resendBtn) resendBtn.disabled = false;
    showToast('Supabase authentication client unavailable. Please check your connection.', 'error');
    showAuthAlert('Supabase authentication client unavailable. Please check your connection.', 'error');
    return;
  }

  try {
    const { data, error } = await client.auth.signInWithOtp({
      email: enteredEmail,
      options: { shouldCreateUser: true }
    });

    if (error) {
      console.error("Supabase OTP Error:", error);
      if (sendBtn) sendBtn.disabled = false;
      if (sendBtnText) sendBtnText.textContent = 'Resend Code';
      if (resendBtn) resendBtn.disabled = false;
      const msg = error.message || 'Failed to send verification code. Please check your email and try again.';
      showToast(msg, 'error');
      showAuthAlert(msg, 'error');
      return;
    }

    // Success response from Supabase
    showToast("Verification code sent to your email! Please check your inbox/spam.", "success");

    const otpSection = document.getElementById('otpInputSection');
    if (otpSection) otpSection.classList.remove('hidden');

    if (sendBtn) sendBtn.disabled = false;
    if (sendBtnText) sendBtnText.textContent = 'Resend Code';
    if (resendBtn) resendBtn.disabled = false;

    // Supabase email OTPs are naturally valid for 1 hour by default.
    // Keep the input unlocked and active until the user clicks "Verify Code".
    const otpInput = document.getElementById('regOtpInput');
    if (otpInput) {
      otpInput.disabled = false;
      otpInput.readOnly = false;
      otpInput.value = '';
      otpInput.placeholder = 'Enter 6-Digit Code';
      otpInput.focus();
    }
  } catch (err) {
    console.error("Supabase OTP Network Exception:", err);
    if (sendBtn) sendBtn.disabled = false;
    if (sendBtnText) sendBtnText.textContent = 'Resend Code';
    if (resendBtn) resendBtn.disabled = false;
    const msg = err.message || 'Network error while sending verification code.';
    showToast(msg, 'error');
    showAuthAlert(msg, 'error');
  }
}

function showOtpInputSection() {
  const otpSection = document.getElementById('otpInputSection');
  if (otpSection) otpSection.classList.remove('hidden');

  const otpInput = document.getElementById('regOtpInput');
  if (otpInput) {
    otpInput.disabled = false;
    otpInput.readOnly = false;
    otpInput.value = '';
    otpInput.placeholder = 'Enter 6-Digit Code';
    otpInput.focus();
  }
}

function startOtpCooldownTimer() {
  // No automatic countdown or expiry interval:
  // Supabase email OTPs are naturally valid for 1 hour by default.
  // The Resend Code buttons remain clean, static, and active without artificial locks.
  if (otpCountdownInterval) {
    clearInterval(otpCountdownInterval);
    otpCountdownInterval = null;
  }
  const sendBtn = document.getElementById('sendOtpBtn');
  const sendBtnText = document.getElementById('sendOtpBtnText');
  const resendBtn = document.getElementById('resendCodeBtn');
  if (sendBtn) sendBtn.disabled = false;
  if (sendBtnText) sendBtnText.textContent = 'Resend Code';
  if (resendBtn) resendBtn.disabled = false;
}

// 3. Complete Registration & Password Setup (Verify OTP Gatekeeper)
async function verifyEmailOtp(e) {
  if (e && typeof e.preventDefault === 'function') {
    e.preventDefault();
  }

  const emailInput = document.getElementById('regEmail');
  const pwdInput = document.getElementById('regPassword');
  const confirmInput = document.getElementById('regConfirmPassword');
  const otpInput = document.getElementById('regOtpInput');
  const verifyBtn = document.getElementById('verifyOtpBtn');
  const inlineErr = document.getElementById('otpInlineError');

  const enteredEmail = emailInput ? emailInput.value.trim().toLowerCase() : '';
  const enteredOtp = otpInput ? otpInput.value.trim().replace(/\s+/g, '') : '';

  const showOtpInlineError = (msg) => {
    if (inlineErr) {
      inlineErr.textContent = msg;
      inlineErr.classList.remove('hidden');
    }
    showAuthAlert(msg, 'error');
    showToast(msg, 'error');
  };

  if (inlineErr) {
    inlineErr.classList.add('hidden');
    inlineErr.textContent = '';
  }

  if (!enteredEmail) {
    setRegistrationOtpGateUI(false);
    showAuthAlert('Please enter your email address.', 'error');
    if (emailInput) emailInput.focus();
    return;
  }

  if (!enteredOtp || !/^\d{6,8}$/.test(enteredOtp)) {
    setRegistrationOtpGateUI(false);
    showOtpInlineError('Please enter the valid OTP sent to your email to continue.');
    if (otpInput) otpInput.focus();
    return;
  }

  const client = (typeof window !== 'undefined' && window.supabaseClient)
    ? window.supabaseClient
    : (typeof window !== 'undefined' && window.supabase && typeof window.supabase.createClient === 'function'
        ? window.supabase.createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY)
        : null);

  // Disable email, password & OTP inputs while OTP verification is in progress
  if (emailInput) emailInput.disabled = true;
  if (pwdInput) pwdInput.disabled = true;
  if (confirmInput) confirmInput.disabled = true;
  if (otpInput) otpInput.disabled = true;
  if (verifyBtn) {
    verifyBtn.disabled = true;
    verifyBtn.textContent = 'Verifying...';
  }

  let verifiedSession = null;
  let isVerified = false;
  let verifyErrorMessage = '';

  try {
    if (!client || !client.auth) {
      throw new Error('Authentication client unavailable. Please check your connection.');
    }

    // Call Supabase verifyOtp with type 'email' (guarded by 8s timeout)
    const { data, error } = await withTimeout(
      client.auth.verifyOtp({
        email: enteredEmail,
        token: enteredOtp,
        type: 'email'
      }),
      8000,
      'OTP verification'
    );

    if (!error && (data?.user || data?.session)) {
      isVerified = true;
      verifiedSession = data.session || null;
    } else if (error) {
      console.warn('Supabase OTP verify error:', error);
      verifyErrorMessage = error.message || 'Please enter the valid OTP sent to your email to continue.';
    }
  } catch (err) {
    console.warn('Supabase verifyOtp exception:', err);
    verifyErrorMessage = err.message || 'Please enter the valid OTP sent to your email to continue.';
  } finally {
    if (verifyBtn) {
      verifyBtn.disabled = false;
      verifyBtn.textContent = 'Verify OTP';
    }
    if (otpInput) otpInput.disabled = false;
    if (pwdInput) pwdInput.disabled = false;
    if (confirmInput) confirmInput.disabled = false;
  }

  if (isVerified) {
    isEmailVerified = true;
    verifiedEmailAddress = enteredEmail;
    activeSupabaseSession = verifiedSession;

    // Keep verified email locked read-only while allowing Step 2 progression
    if (emailInput) {
      emailInput.disabled = false;
      emailInput.readOnly = true;
    }

    setRegistrationOtpGateUI(true);

    const otpSection = document.getElementById('otpInputSection');
    if (otpSection) otpSection.classList.add('hidden');

    showToast('✓ Email Verified Successfully! You can now continue to ID Verification.', 'success');

    const pwd = pwdInput ? pwdInput.value : '';
    const confirmPwd = confirmInput ? confirmInput.value : '';
    if (pwd.length >= 6 && pwd === confirmPwd) {
      goToRegStep(2);
    }
  } else {
    isEmailVerified = false;
    if (emailInput) {
      emailInput.disabled = false;
      emailInput.readOnly = false;
    }
    setRegistrationOtpGateUI(false);
    showOtpInlineError(verifyErrorMessage || 'Please enter the valid OTP sent to your email to continue.');
    if (otpInput) otpInput.focus();
  }
}

function openPasswordSetupCard(email, session) {
  isEmailVerified = true;
  verifiedEmailAddress = email;
  activeSupabaseSession = session;

  if (otpCountdownInterval) {
    clearInterval(otpCountdownInterval);
    otpCountdownInterval = null;
  }

  // Hide #registerForm and show #passwordSetupCard inside #authModal
  const registerForm = document.getElementById('registerForm');
  const loginForm = document.getElementById('loginForm');
  const passwordSetupCard = document.getElementById('passwordSetupCard');

  if (registerForm) registerForm.classList.add('hidden');
  if (loginForm) loginForm.classList.add('hidden');
  if (passwordSetupCard) passwordSetupCard.classList.remove('hidden');

  // Populate #pwdSetupStudentName with window.currentRegistrationData.fullName and #pwdSetupEmail with enteredEmail
  const studentNameEl = document.getElementById('pwdSetupStudentName');
  const studentEmailEl = document.getElementById('pwdSetupEmail');

  const studentName = window.currentRegistrationData?.fullName || document.getElementById('regName')?.value.trim() || 'Student';
  if (studentNameEl) studentNameEl.textContent = studentName;
  if (studentEmailEl) studentEmailEl.textContent = email;

  showToast('Email verified successfully! Please set your account password 🔑', 'success');

  const pwdInput = document.getElementById('postOtpPassword');
  if (pwdInput) {
    pwdInput.value = '';
    pwdInput.focus();
  }
  const confirmPwdInput = document.getElementById('postOtpConfirmPassword');
  if (confirmPwdInput) confirmPwdInput.value = '';
}

let isCompletingRegistration = false;

/**
 * Race any async Supabase call against a strict timeout so UI never hangs indefinitely.
 */
function withTimeout(promise, ms = 8000, label = 'Request') {
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)} seconds. Please check your connection and try again.`));
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timerId));
}

/**
 * Resolves a valid student name, falling back cleanly if OCR captured "DEPARTMENT OF" or header noise.
 */
function resolveSafeStudentName(extractedStudentName, user = null, fallbackEmail = '') {
  let resolvedName = typeof extractedStudentName === 'string' ? extractedStudentName.trim() : '';
  const upper = resolvedName.toUpperCase();
  if (
    !resolvedName ||
    upper === 'STUDENT' ||
    upper.includes('DEPARTMENT OF') ||
    upper.includes('FACULTY OF') ||
    upper.includes('LAB REPORT')
  ) {
    const emailSource = fallbackEmail || (user && user.email) || '';
    const emailPrefix = emailSource.includes('@') ? emailSource.split('@')[0].trim() : '';
    resolvedName = (user && user.user_metadata && user.user_metadata.full_name) || emailPrefix || 'Verified Student';
  }
  return resolvedName;
}

function persistPendingRegData() {
  try {
    // Never write binary Blob or >2KB base64 image into sessionStorage
    const safeUrl = (typeof regData.avatarUrl === 'string' && regData.avatarUrl.length <= 2048)
      ? regData.avatarUrl
      : ((typeof regData.lightweightAvatarUrl === 'string' && regData.lightweightAvatarUrl.length <= 2048) ? regData.lightweightAvatarUrl : '');
    const serializable = {
      email: regData.email || '',
      fullName: regData.fullName || '',
      studentId: regData.studentId || '',
      department: regData.department || 'ECSE',
      bloodGroup: regData.bloodGroup || '',
      semester: regData.semester || '',
      validUntil: regData.validUntil || '',
      phone: regData.phone || '',
      avatarUrl: safeUrl,
      lightweightAvatarUrl: (typeof regData.lightweightAvatarUrl === 'string' && regData.lightweightAvatarUrl.length <= 2048)
        ? regData.lightweightAvatarUrl
        : null
    };
    sessionStorage.setItem(PENDING_REG_STORAGE_KEY, JSON.stringify(serializable));
  } catch (_) {}
}

function restorePendingRegData() {
  try {
    const raw = sessionStorage.getItem(PENDING_REG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.assign(regData, parsed);
    }
    return regData;
  } catch (_) {
    return null;
  }
}

function getLiveFieldVal(primaryId, fallbackId) {
  const el = document.getElementById(primaryId) || (fallbackId ? document.getElementById(fallbackId) : null);
  return el && typeof el.value === 'string' ? el.value.trim() : '';
}

function sanitizeProfileText(val, maxLen = 160) {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

/**
 * Resolves a safe avatar_url strictly < 2KB or a Supabase Storage public URL (never bloated Base64).
 */
async function resolveSafeAvatarUrlForProfile(supabase, user, merged = {}) {
  let cleanAvatarUrl = null;
  const candidateUrl = merged.avatarUrl || merged.avatar_url || regData.avatarUrl || '';
  const avatarBlob = merged.avatarBlob || regData.avatarBlob || (window.currentRegistrationData && window.currentRegistrationData.avatarBlob) || null;
  const lightweightDataUrl = merged.lightweightAvatarUrl || regData.lightweightAvatarUrl || (window.currentRegistrationData && window.currentRegistrationData.lightweightAvatarUrl) || null;

  // Already a valid remote HTTP(S) URL
  if (typeof candidateUrl === 'string' && /^https?:\/\//i.test(candidateUrl.trim())) {
    return candidateUrl.trim();
  }

  // Option A: Upload portrait Blob directly to Supabase Storage ('avatars' bucket)
  if (avatarBlob && supabase && supabase.storage && user && user.id) {
    try {
      const fileName = `${user.id}-${Date.now()}.jpg`;
      const { data: uploadData, error: uploadErr } = await withTimeout(
        supabase.storage
          .from('avatars')
          .upload(fileName, avatarBlob, {
            contentType: 'image/jpeg',
            upsert: true
          }),
        8000,
        'Avatar upload'
      );

      if (!uploadErr && uploadData) {
        const { data: publicUrlData } = supabase.storage
          .from('avatars')
          .getPublicUrl(fileName);
        if (publicUrlData && publicUrlData.publicUrl) {
          cleanAvatarUrl = publicUrlData.publicUrl;
          return cleanAvatarUrl;
        }
      } else if (uploadErr) {
        console.warn('Supabase avatars upload notice (using lightweight fallback):', uploadErr.message);
      }
    } catch (uploadException) {
      console.warn('Supabase avatars upload exception (using lightweight fallback):', uploadException.message);
    }
  }

  // Option B: Safe tiny 64x64 thumbnail fallback strictly <= 2KB (never > 2048 bytes)
  if (typeof lightweightDataUrl === 'string' && lightweightDataUrl.startsWith('data:image/') && lightweightDataUrl.length <= 2048) {
    return lightweightDataUrl;
  }
  if (typeof candidateUrl === 'string' && candidateUrl.startsWith('data:image/') && candidateUrl.length <= 2048) {
    return candidateUrl;
  }

  return null;
}

/**
 * Reads all Step 1 & Step 2 registration fields cleanly into central regData state.
 */
function syncRegDataFromInputs() {
  const emailVal = getLiveFieldVal('regEmail', 'reg-email').toLowerCase();
  const fullNameVal = getLiveFieldVal('regName', 'regFullNameInput') || getLiveFieldVal('regFullNameInput', 'reg-full-name');
  const studentIdVal = getLiveFieldVal('regStudentId', 'regStudentIdInput') || getLiveFieldVal('regStudentIdInput', 'reg-student-id');
  const deptVal = getLiveFieldVal('regDepartment', 'reg-dept');
  const bloodVal = getLiveFieldVal('regBloodGroup', 'reg-blood-group');
  const semesterVal = getLiveFieldVal('regSemesterEnrolled', 'reg-semester');
  const validUntilVal = getLiveFieldVal('regValidUntil', 'reg-valid-until');
  const phoneVal = getLiveFieldVal('regPhone', 'reg-phone');
  const existingBlob = (window.currentRegistrationData && window.currentRegistrationData.avatarBlob) || regData.avatarBlob || null;
  const existingThumb = (window.currentRegistrationData && window.currentRegistrationData.lightweightAvatarUrl) || regData.lightweightAvatarUrl || null;
  const candidateAvatarUrl =
    (window.currentRegistrationData && (window.currentRegistrationData.avatarUrl || window.currentRegistrationData.avatar_url)) ||
    regData.avatarUrl ||
    '';

  // Never store raw >2KB base64 inside regData.avatarUrl
  const safeAvatarVal = (typeof candidateAvatarUrl === 'string' && (/^https?:\/\//i.test(candidateAvatarUrl) || candidateAvatarUrl.length <= 2048))
    ? candidateAvatarUrl
    : (existingThumb || '');

  if (emailVal) regData.email = emailVal;
  else if (typeof verifiedEmailAddress === 'string' && verifiedEmailAddress) regData.email = verifiedEmailAddress;

  if (fullNameVal) regData.fullName = fullNameVal;
  regData.studentId = studentIdVal || '';
  if (deptVal) regData.department = deptVal;
  else if (!studentIdVal) regData.department = '';

  if (bloodVal) regData.bloodGroup = bloodVal;
  if (semesterVal) regData.semester = semesterVal;
  if (validUntilVal) regData.validUntil = validUntilVal;
  if (phoneVal) regData.phone = phoneVal;
  if (safeAvatarVal) regData.avatarUrl = safeAvatarVal;
  if (existingBlob) regData.avatarBlob = existingBlob;
  if (existingThumb) regData.lightweightAvatarUrl = existingThumb;

  const isVerifiedStudent = Boolean(
    window.isFrontCardVerified ||
    isValidNubEmail(regData.email)
  );

  window.currentRegistrationData = Object.assign({}, window.currentRegistrationData || {}, {
    email: regData.email,
    fullName: regData.fullName,
    studentId: regData.studentId || null,
    department: regData.department || null,
    bloodGroup: regData.bloodGroup || null,
    semester: regData.semester || null,
    semesterEnrolled: regData.semester || null,
    validUntil: regData.validUntil || null,
    phone: regData.phone || null,
    isVerifiedStudent,
    isOcrVerified: Boolean(window.isFrontCardVerified),
    avatarUrl: regData.avatarUrl || null,
    avatar_url: regData.avatarUrl || null,
    lightweightAvatarUrl: regData.lightweightAvatarUrl || null,
    avatarBlob: regData.avatarBlob || null
  });

  persistPendingRegData();
  return Object.assign({}, regData);
}

function bindRegDataInputs() {
  const fieldIds = [
    'regEmail', 'regPhone', 'regName', 'regFullNameInput', 'regStudentId', 'regStudentIdInput',
    'regDepartment', 'regBloodGroup', 'regSemesterEnrolled', 'regValidUntil',
    'reg-full-name', 'reg-student-id', 'reg-dept', 'reg-blood-group',
    'reg-semester', 'reg-valid-until', 'reg-phone'
  ];
  fieldIds.forEach(id => {
    const el = document.getElementById(id);
    if (!el || el.dataset.regDataBound) return;
    el.dataset.regDataBound = 'true';
    el.addEventListener('input', syncRegDataFromInputs);
    el.addEventListener('change', syncRegDataFromInputs);
  });
}

/**
 * Executes comprehensive upsert to Supabase public.profiles & optional public.id_verifications
 * using live DOM inputs + regData + user metadata.
 */
async function completeRegistration(explicitUser = null, explicitClient = null, registrationOverrides = {}) {
  const supabase = explicitClient || getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
  if (!supabase || !supabase.auth) return { success: false, reason: 'not_configured' };

  restorePendingRegData();
  syncRegDataFromInputs();
  const merged = Object.assign({}, regData, registrationOverrides || {});

  let user = explicitUser;
  if (!user) {
    try {
      const { data: { user: fetchedUser }, error: authError } = await withTimeout(
        supabase.auth.getUser(),
        8000,
        'Auth session lookup'
      );
      if (authError) console.warn('auth.getUser notice:', authError.message);
      user = fetchedUser || (await withTimeout(supabase.auth.getSession(), 8000, 'Session check'))?.data?.session?.user || null;
    } catch (authCheckErr) {
      console.warn('Supabase getUser notice:', authCheckErr.message);
    }
  }
  if (!user || !user.id) return { success: false, reason: 'no_user' };

  const liveEmail = sanitizeProfileText(user.email || getLiveFieldVal('regEmail', 'reg-email').toLowerCase() || merged.email || '', 120);
  const rawFullName =
    getLiveFieldVal('regName', 'regFullNameInput') ||
    getLiveFieldVal('regFullNameInput', 'reg-full-name') ||
    merged.fullName ||
    merged.full_name ||
    user.user_metadata?.full_name ||
    '';
  const resolvedFullName = sanitizeProfileText(resolveSafeStudentName(rawFullName, user, liveEmail), 120);

  const rawSid =
    getLiveFieldVal('regStudentId', 'regStudentIdInput') ||
    getLiveFieldVal('regStudentIdInput', 'reg-student-id') ||
    merged.studentId ||
    merged.student_id ||
    user.user_metadata?.student_id ||
    '';
  const studentIdVal = sanitizeProfileText(rawSid, 32) || null;

  const isOcrDone = Boolean(window.isFrontCardVerified || merged.isOcrVerified);
  const isStudentVerified = Boolean(
    isOcrDone ||
    merged.isVerifiedStudent === true ||
    user.user_metadata?.is_verified_nub === true ||
    isValidNubEmail(liveEmail)
  );

  const departmentVal = sanitizeProfileText(
    getLiveFieldVal('regDepartment', 'reg-dept') ||
    merged.department ||
    user.user_metadata?.department ||
    (isStudentVerified ? 'ECSE' : ''),
    40
  ) || null;
  const bloodGroupVal = sanitizeProfileText(
    getLiveFieldVal('regBloodGroup', 'reg-blood-group') ||
    merged.bloodGroup ||
    merged.blood_group ||
    user.user_metadata?.blood_group ||
    '',
    12
  ) || null;
  const semesterVal = sanitizeProfileText(
    getLiveFieldVal('regSemesterEnrolled', 'reg-semester') ||
    merged.semester ||
    merged.semesterEnrolled ||
    user.user_metadata?.semester ||
    '',
    40
  ) || null;
  const validUntilVal = sanitizeProfileText(
    getLiveFieldVal('regValidUntil', 'reg-valid-until') ||
    merged.validUntil ||
    merged.valid_until ||
    user.user_metadata?.valid_until ||
    '',
    40
  ) || null;
  const phoneVal = sanitizeProfileText(
    getLiveFieldVal('regPhone', 'reg-phone') ||
    merged.phone ||
    user.user_metadata?.phone ||
    '',
    32
  ) || null;

  // Never send raw base64 > 2KB in profiles payload: upload to Storage or use <= 2KB thumbnail/null
  const cleanAvatarUrl = await resolveSafeAvatarUrlForProfile(supabase, user, merged);

  const profilePayload = {
    id: user.id,
    email: liveEmail,
    full_name: resolvedFullName,
    student_id: studentIdVal || null,
    department: departmentVal,
    blood_group: bloodGroupVal,
    semester: semesterVal,
    valid_until: validUntilVal,
    phone: phoneVal,
    avatar_url: cleanAvatarUrl,
    is_verified: isStudentVerified,
    updated_at: new Date().toISOString()
  };

  let profileSyncResult = { success: true, profile: profilePayload };
  try {
    let { data, error } = await withTimeout(
      supabase
        .from('profiles')
        .upsert(profilePayload, { onConflict: 'id' }),
      8000,
      'Profile sync'
    );

    // If schema lacks an optional column (e.g., is_verified), retry cleanly without breaking core user fields
    if (error && error.message && (/column/i.test(error.message) || /schema cache/i.test(error.message))) {
      console.warn('Profile schema column adjustment needed:', error.message);
      const retryPayload = Object.assign({}, profilePayload);
      ['is_verified', 'valid_until', 'phone', 'semester'].forEach(col => {
        if (error.message.includes(col)) delete retryPayload[col];
      });
      const retryRes = await withTimeout(
        supabase.from('profiles').upsert(retryPayload, { onConflict: 'id' }),
        8000,
        'Profile sync retry'
      );
      data = retryRes.data;
      error = retryRes.error;
    }

    if (error) {
      console.error('Profile sync failed:', error);
      profileSyncResult = { success: false, error };
      showToast('Failed to save profile: ' + error.message, 'error');
    } else {
      profileSyncResult = { success: true, data, profile: profilePayload };
    }
  } catch (err) {
    console.error('Profile sync failed:', err);
    profileSyncResult = { success: false, error: err };
    showToast('Failed to save profile: ' + (err.message || 'Network timeout'), 'error');
  }

  // Sync public.id_verifications ONLY when a Student ID or OCR card was provided
  if (studentIdVal) {
    try {
      const { error: idVerifError } = await withTimeout(
        supabase
          .from('id_verifications')
          .upsert({
            user_id: user.id,
            student_id: studentIdVal,
            full_name: resolvedFullName,
            department: departmentVal || 'ECSE',
            blood_group: bloodGroupVal,
            semester_enrolled: semesterVal,
            valid_until: validUntilVal,
            status: 'verified',
            verified_at: new Date().toISOString()
          }, { onConflict: 'user_id' }),
        8000,
        'ID verification sync'
      );

      if (idVerifError) {
        console.warn('Supabase id_verifications sync notice:', idVerifError.message);
      }
    } catch (err) {
      console.warn('Supabase id_verifications exception:', err.message);
    }
  }

  return profileSyncResult;
}

/**
 * Syncs verified student or general community profile to Supabase tables
 */
async function syncVerificationRecordsToSupabase(registrationData = {}, explicitUser = null) {
  return completeRegistration(explicitUser, null, registrationData);
}

/**
 * Checks existing Supabase auth session on page load and ensures public.profiles is synced
 */
async function checkExistingSessionAndSyncProfile() {
  const client = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
  if (!client || !client.auth) return;

  try {
    const { data: sessionData } = await client.auth.getSession();
    const sessionUser = sessionData?.session?.user || (await client.auth.getUser())?.data?.user;
    if (!sessionUser) {
      activeSupabaseSession = null;
      if (currentUser && currentUser.role === 'admin') {
        currentUser.role = 'member';
        updateAuthUI();
      }
      return;
    }

    activeSupabaseSession = sessionData?.session || activeSupabaseSession;
    const existingProfile = await fetchProfileRecordSafe(client, sessionUser.id);

    if (!existingProfile) {
      await syncVerificationRecordsToSupabase({
        fullName: sessionUser.user_metadata?.full_name || currentUser?.name || (sessionUser.email ? sessionUser.email.split('@')[0] : 'Community Member'),
        studentId: sessionUser.user_metadata?.student_id || currentUser?.studentId || null,
        department: sessionUser.user_metadata?.department || currentUser?.department || null,
        bloodGroup: sessionUser.user_metadata?.blood_group || null,
        email: sessionUser.email
      }, sessionUser);
    }

    const resolvedSid = (existingProfile?.student_id || sessionUser.user_metadata?.student_id || '').trim() || null;
    const isStuVerified = Boolean(
      existingProfile?.is_verified === true ||
      (isValidNubEmail(sessionUser.email) && Boolean(sessionUser.email_confirmed_at))
    );
    const resolvedName = existingProfile?.full_name || sessionUser.user_metadata?.full_name || (sessionUser.email ? sessionUser.email.split('@')[0] : 'Community Member');
    const verifiedServerRole = (existingProfile?.role === 'admin' || sessionUser.app_metadata?.role === 'admin') ? 'admin' : 'member';

    if (!currentUser) {
      currentUser = {
        id: sessionUser.id,
        supabaseId: sessionUser.id,
        name: resolvedName,
        full_name: resolvedName,
        email: sessionUser.email,
        studentId: resolvedSid,
        student_id: resolvedSid,
        department: existingProfile?.department || sessionUser.user_metadata?.department || null,
        bloodGroup: existingProfile?.blood_group || sessionUser.user_metadata?.blood_group || null,
        phone: existingProfile?.phone || sessionUser.user_metadata?.phone || '',
        avatar: existingProfile?.avatar_url || sessionUser.user_metadata?.avatar_url || getStudentAvatarFallback(resolvedName),
        verified: isStuVerified,
        isVerifiedNub: isStuVerified,
        is_verified: isStuVerified,
        role: verifiedServerRole,
        app_metadata: sessionUser.app_metadata || {},
        user_metadata: sessionUser.user_metadata || {}
      };
      saveSessionToStorage(currentUser);
      updateAuthUI();
    } else {
      currentUser.id = sessionUser.id;
      currentUser.supabaseId = sessionUser.id;
      currentUser.role = verifiedServerRole;
      currentUser.app_metadata = sessionUser.app_metadata || {};
      updateAuthUI();
    }
  } catch (err) {
    console.warn('Session profile sync check notice:', err.message);
  }
}

// Handler for completing registration (Step 1 direct signup OR Step 2 optional ID verification)
async function handlePasswordSetupSubmit(isDirectTwoStep = false, options = {}) {
  if (isCompletingRegistration) return;

  const pwdInput = isDirectTwoStep
    ? document.getElementById('regPassword')
    : (document.getElementById('postOtpPassword') || document.getElementById('regPassword'));
  const confirmInput = isDirectTwoStep
    ? document.getElementById('regConfirmPassword')
    : (document.getElementById('postOtpConfirmPassword') || document.getElementById('regConfirmPassword'));

  const saveBtn = isDirectTwoStep
    ? document.getElementById('submitRegBtn')
    : document.getElementById('savePasswordCompleteBtn');
  const saveBtnText = isDirectTwoStep
    ? document.getElementById('submitRegBtnText')
    : document.getElementById('savePasswordBtnText');
  const saveSpinner = isDirectTwoStep ? document.getElementById('submitRegSpinner') : null;

  const enteredPassword = pwdInput ? pwdInput.value : '';
  const confirmPassword = confirmInput ? confirmInput.value : '';

  if (!enteredPassword || enteredPassword.length < 6) {
    showToast('Password must be at least 6 characters long.', 'warning');
    if (isDirectTwoStep) goToRegStep(1, true);
    if (pwdInput) pwdInput.focus();
    return;
  }

  if (enteredPassword !== confirmPassword) {
    showToast('Passwords do not match. Please re-enter.', 'error');
    if (isDirectTwoStep) goToRegStep(1, true);
    if (confirmInput) confirmInput.focus();
    return;
  }

  // Immediate visual feedback: spinner + "Saving profile..."
  isCompletingRegistration = true;
  if (saveBtn) saveBtn.disabled = true;
  if (saveSpinner) saveSpinner.classList.remove('hidden');
  if (saveBtnText) saveBtnText.textContent = 'Saving profile...';

  try {
    const synced = syncRegDataFromInputs();
    const rawAvatar = synced.avatarUrl || extractedAvatarDataUrl || uploadedIdFront || '';
    const rawNameVal =
      getLiveFieldVal('regName', 'regFullNameInput') ||
      getLiveFieldVal('regFullNameInput', 'reg-full-name') ||
      synced.fullName ||
      '';
    const rawStudentIdVal = (
      getLiveFieldVal('regStudentId', 'regStudentIdInput') ||
      getLiveFieldVal('regStudentIdInput', 'reg-student-id') ||
      synced.studentId ||
      ''
    ).trim() || null;

    const isOcrDone = Boolean(window.isFrontCardVerified || synced.isOcrVerified);
    const liveRegEmail = (isDirectTwoStep ? (getLiveFieldVal('regEmail', 'reg-email').toLowerCase() || synced.email || '') : (verifiedEmailAddress || getLiveFieldVal('regEmail', 'reg-email').toLowerCase() || synced.email || ''));
    const isVerifiedStudent = Boolean(isOcrDone || isValidNubEmail(liveRegEmail));

    const registrationData = {
      fullName: rawNameVal || 'Member',
      studentId: rawStudentIdVal,
      department: (getLiveFieldVal('regDepartment', 'reg-dept') || synced.department || '').trim() || (isVerifiedStudent ? 'ECSE' : null),
      bloodGroup: (getLiveFieldVal('regBloodGroup', 'reg-blood-group') || synced.bloodGroup || '').trim() || null,
      semester: (getLiveFieldVal('regSemesterEnrolled', 'reg-semester') || synced.semester || '').trim() || null,
      semesterEnrolled: (getLiveFieldVal('regSemesterEnrolled', 'reg-semester') || synced.semester || '').trim() || null,
      validUntil: (getLiveFieldVal('regValidUntil', 'reg-valid-until') || synced.validUntil || '').trim() || null,
      email: (isDirectTwoStep ? (getLiveFieldVal('regEmail', 'reg-email').toLowerCase() || synced.email || '') : (verifiedEmailAddress || getLiveFieldVal('regEmail', 'reg-email').toLowerCase() || synced.email || '')),
      isOcrVerified: isOcrDone,
      isVerifiedStudent,
      avatarUrl: rawAvatar || null,
      avatar_url: rawAvatar || null,
      phone: getLiveFieldVal('regPhone', 'reg-phone') || synced.phone || null
    };

    const supabaseClient = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
    let user = (!isDirectTwoStep && activeSupabaseSession && activeSupabaseSession.user) ? activeSupabaseSession.user : null;

    if (supabaseClient && supabaseClient.auth) {
      if (isDirectTwoStep && registrationData.email && typeof window.registerWithEmailOtp === 'function') {
        // Direct Create Account submit -> always run auth.signUp() and wait for Email OTP if session === null
        await withTimeout(
          window.registerWithEmailOtp({
            email: registrationData.email,
            password: enteredPassword,
            fullName: resolveSafeStudentName(registrationData.fullName, null, registrationData.email),
            studentId: registrationData.studentId,
            department: registrationData.department,
            bloodGroup: registrationData.bloodGroup,
            semester: registrationData.semester,
            validUntil: registrationData.validUntil,
            isOcrVerified: isOcrDone,
            isVerifiedStudent,
            avatarUrl: (typeof registrationData.avatarUrl === 'string' && /^https?:\/\//i.test(registrationData.avatarUrl))
              ? registrationData.avatarUrl
              : null,
            lightweightAvatarUrl: synced.lightweightAvatarUrl || null,
            avatarBlob: synced.avatarBlob || null,
            phone: registrationData.phone || null
          }),
          8000,
          'Account sign-up'
        );
        return;
      }

      if (!user) {
        try {
          const { data: userData } = await withTimeout(supabaseClient.auth.getUser(), 8000, 'Auth user lookup');
          if (userData?.user) {
            user = userData.user;
          } else {
            const { data: sessionData } = await withTimeout(supabaseClient.auth.getSession(), 8000, 'Auth session check');
            if (sessionData?.session) {
              activeSupabaseSession = sessionData.session;
              user = sessionData.session.user;
            }
          }
        } catch (sessionCheckErr) {
          console.warn('Supabase session lookup notice:', sessionCheckErr.message);
        }
      }

      // Sanitize extracted OCR name against "DEPARTMENT OF" or header noise
      const cleanResolvedName = resolveSafeStudentName(registrationData.fullName, user, registrationData.email);
      registrationData.fullName = cleanResolvedName;

      // IMPORTANT: NEVER store raw Base64 data URLs inside auth.user_metadata (bloats JWT HTTP headers & triggers Warp 431)
      const safeJwtAvatarUrl = (typeof registrationData.avatarUrl === 'string' && /^https?:\/\//i.test(registrationData.avatarUrl))
        ? registrationData.avatarUrl
        : null;

      const authMetadata = {
        full_name: cleanResolvedName,
        student_id: registrationData.studentId || null,
        department: registrationData.department || null,
        blood_group: registrationData.bloodGroup || null,
        semester: registrationData.semester || null,
        valid_until: registrationData.validUntil || null,
        avatar_url: safeJwtAvatarUrl,
        phone: registrationData.phone || null,
        is_verified_nub: isVerifiedStudent
      };

      if (user) {
        // Update user opened via verified OTP session (8-second timeout guard)
        try {
          const { data: updateData, error: updateError } = await withTimeout(
            supabaseClient.auth.updateUser({
              password: enteredPassword,
              data: authMetadata
            }),
            8000,
            'Updating account'
          );
          if (updateError) {
            console.warn('Non-fatal auth.updateUser error:', updateError.message);
          } else if (updateData?.user) {
            user = updateData.user;
          }
        } catch (updateErr) {
          console.warn('Auth update timeout/notice (continuing profile sync):', updateErr.message);
        }
      } else if (registrationData.email) {
        // Fallback Email + Password registration
        const { data: signUpData, error: signUpError } = await withTimeout(
          supabaseClient.auth.signUp({
            email: registrationData.email,
            password: enteredPassword,
            options: { data: authMetadata }
          }),
          8000,
          'Account sign-up'
        );
        if (signUpError) {
          throw new Error(getFriendlyAuthErrorMessage(signUpError, 'Could not create your account right now. Please check your details.'));
        }
        if (signUpData?.user) {
          user = signUpData.user;
          activeSupabaseSession = signUpData.session || activeSupabaseSession;
        }
      }
    }

    // Sync profiles (and optional id_verifications) tables in Supabase with 8-second timeout
    if (supabaseClient && user && user.id) {
      await syncVerificationRecordsToSupabase(registrationData, user);
    }

    // Finalize Local Session & UI immediately without page reload
    const studentId = registrationData.studentId || null;
    const name = resolveSafeStudentName(registrationData.fullName, user, registrationData.email);
    const department = registrationData.department || null;
    const email = registrationData.email || verifiedEmailAddress || (user && user.email) || '';
    const avatarPath = registrationData.avatarUrl || rawAvatar || '';
    const phone = registrationData.phone || '';
    const userId = (user && user.id) || (activeSupabaseSession && activeSupabaseSession.user && activeSupabaseSession.user.id) || ('ck-user-' + Date.now().toString().slice(-5));

    let userIndex = registeredUsers.findIndex(u =>
      (u.studentId && studentId && u.studentId.toLowerCase() === studentId.toLowerCase()) ||
      (u.email && email && u.email.toLowerCase() === email.toLowerCase())
    );

    let newUser;
    if (userIndex >= 0) {
      Object.assign(registeredUsers[userIndex], {
        name,
        full_name: name,
        studentId,
        student_id: studentId,
        department,
        phone,
        avatar: avatarPath,
        avatar_url: avatarPath,
        isEmailVerified: true,
        isOcrVerified: isOcrDone,
        isVerifiedNub: isVerifiedStudent,
        verified: isVerifiedStudent,
        is_verified: isVerifiedStudent,
        bloodGroup: registrationData.bloodGroup || null,
        semesterEnrolled: registrationData.semester || null,
        semester: registrationData.semester || null,
        validUntil: registrationData.validUntil || null,
        supabaseId: userId
      });
      newUser = registeredUsers[userIndex];
    } else {
      newUser = {
        id: userId,
        name,
        full_name: name,
        email,
        studentId,
        student_id: studentId,
        department,
        bloodGroup: registrationData.bloodGroup || null,
        semesterEnrolled: registrationData.semester || null,
        semester: registrationData.semester || null,
        validUntil: registrationData.validUntil || null,
        phone,
        avatar: avatarPath,
        avatar_url: avatarPath,
        isEmailVerified: true,
        isOcrVerified: isOcrDone,
        isVerifiedNub: isVerifiedStudent,
        verified: isVerifiedStudent,
        is_verified: isVerifiedStudent,
        supabaseId: userId,
        createdAt: new Date().toISOString()
      };
      registeredUsers.push(newUser);
    }

    saveUsersToStorage();
    currentUser = Object.assign({}, newUser);
    saveSessionToStorage(currentUser);

    // Clear form & temporary OCR state
    const regForm = document.getElementById('registerForm');
    if (regForm) regForm.reset();
    const pwdForm = document.getElementById('passwordSetupForm');
    if (pwdForm) pwdForm.reset();

    const pwdCard = document.getElementById('passwordSetupCard');
    if (pwdCard) pwdCard.classList.add('hidden');
    if (regForm) regForm.classList.remove('hidden');

    isEmailVerified = false;
    verifiedEmailAddress = null;
    const regEmailReset = document.getElementById('regEmail');
    if (regEmailReset) {
      regEmailReset.disabled = false;
      regEmailReset.readOnly = false;
    }
    setRegistrationOtpGateUI(false);
    uploadedIdFront = null;
    uploadedIdBack = null;
    extractedAvatarDataUrl = null;
    window.isFrontCardVerified = false;
    window.currentRegistrationData = null;
    if (window.NubOcrScanner && typeof window.NubOcrScanner.clearFileInputAndAvatarPreview === 'function') {
      window.NubOcrScanner.clearFileInputAndAvatarPreview();
    }
    goToRegStep(1, true);

    // Immediately close registration modal & unlock scroll
    closeAuthModal();

    // Update UI header & notify listeners immediately without hard refresh
    updateAuthUI();
    if (typeof renderSellersSection === 'function') renderSellersSection();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('auth-state-changed'));
    }

    showToast('Registration complete! Welcome to CampusKart.', 'success');

    if (pendingAuthAction) {
      const action = pendingAuthAction;
      pendingAuthAction = null;
      action();
    } else if (typeof openDashboard === 'function') {
      openDashboard('listings');
    }
  } catch (err) {
    console.error('Complete Registration error:', err);
    const errMsg = getFriendlyAuthErrorMessage(err, 'Could not complete registration. Please check your email and password.');
    showAuthAlert(errMsg, 'error');
    showToast(errMsg, 'error');
  } finally {
    isCompletingRegistration = false;
    if (saveBtn) saveBtn.disabled = false;
    if (saveSpinner) saveSpinner.classList.add('hidden');
    if (saveBtnText) {
      saveBtnText.textContent = isDirectTwoStep ? 'Create Account' : 'Save & Complete Registration';
    }
  }
}

async function handleRegisterSubmit(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const fullNameEl = document.getElementById('regFullNameInput') || document.getElementById('regName');
  const studentIdEl = document.getElementById('regStudentIdInput') || document.getElementById('regStudentId');
  const emailEl = document.getElementById('regEmail');
  const phoneEl = document.getElementById('regPhone');
  const pwdEl = document.getElementById('regPassword');
  const confirmEl = document.getElementById('regConfirmPassword');
  const termsEl = document.getElementById('regTerms');

  const nameVal = (fullNameEl?.value || '').trim();
  const studentIdVal = (studentIdEl?.value || '').trim();
  const emailVal = (emailEl?.value || '').trim().toLowerCase();
  const phoneVal = (phoneEl?.value || '').trim() || null;
  const pwdVal = pwdEl ? pwdEl.value : '';
  const confirmVal = confirmEl ? confirmEl.value : '';

  if (!nameVal || nameVal.length < 2) {
    showAuthAlert('Please enter your full name (at least 2 characters).', 'error');
    fullNameEl?.focus();
    return;
  }
  if (!studentIdVal) {
    showAuthAlert('Please enter your Student ID number.', 'error');
    studentIdEl?.focus();
    return;
  }
  if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
    showAuthAlert('Please enter a valid email address.', 'error');
    emailEl?.focus();
    return;
  }
  if (!pwdVal || pwdVal.length < 6) {
    showAuthAlert('Password must be at least 6 characters long.', 'error');
    pwdEl?.focus();
    return;
  }
  if (pwdVal !== confirmVal) {
    showAuthAlert('Passwords do not match. Please re-enter.', 'error');
    confirmEl?.focus();
    return;
  }
  if (termsEl && !termsEl.checked) {
    showAuthAlert('Please accept the community & marketplace terms to create an account.', 'error');
    termsEl.focus();
    return;
  }

  syncSplitRegNameAndId();
  regData.fullName = nameVal;
  regData.studentId = studentIdVal;
  regData.email = emailVal;
  regData.phone = phoneVal;

  await handlePasswordSetupSubmit(true, { allowWithoutOcr: true });
}

const completeVerifiedRegistration = handlePasswordSetupSubmit;

// Backward compatibility aliases
const sendPhoneOtp = sendEmailOtp;
const verifyPhoneOtp = verifyEmailOtp;

function handleLogout() {
  currentUser = null;
  activeSupabaseSession = null;
  saveSessionToStorage(null);
  const client = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
  if (client && client.auth && typeof client.auth.signOut === 'function') {
    client.auth.signOut({ scope: 'local' }).catch(() => {});
  }
  if (typeof teardownRealtimeMessaging === 'function') teardownRealtimeMessaging();
  updateAuthUI();
  if (typeof renderWantedBoard === 'function') renderWantedBoard();
  closeDashboardModal();
  closeInboxDrawer();
  closeChatDrawer();
  showToast('You have been signed out safely.', 'info');
}

/**
 * =========================================================================
 * BORROW & EXCHANGE STATE MACHINE WORKFLOW
 * =========================================================================
 */

/**
 * Open Request Modal for Borrow or Exchange
 */
function openRequestModal(itemId) {
  const item = items.find(i => i.id === itemId);
  if (!item) return;

  if (!currentUser) {
    pendingAuthAction = () => openRequestModal(itemId);
    openAuthModal('login', `Please sign in with your @nub.ac.bd account to request ${item.title}.`);
    return;
  }

  if (isListingOwner(item, currentUser)) {
    showToast('You own this listing! You cannot request your own item.', 'warning');
    return;
  }

  if (item.status && item.status !== 'Available') {
    showToast(`This item is currently ${item.status.toLowerCase()}. You cannot request it right now.`, 'warning');
    return;
  }

  const modal = document.getElementById('requestModal');
  const preview = document.getElementById('requestItemPreview');
  const modalTitle = document.getElementById('requestModalTitle');
  const modalSub = document.getElementById('requestModalSub');
  const modalIcon = document.getElementById('requestModalIcon');
  const durationField = document.getElementById('requestDurationField');
  const exchangeField = document.getElementById('requestExchangeField');
  const itemIdInput = document.getElementById('requestItemId');

  if (!modal) return;

  itemIdInput.value = item.id;

  if (item.transaction === 'Exchange') {
    modalTitle.textContent = 'Propose an Exchange';
    modalSub.textContent = `Offer a trade item to ${item.seller.name}`;
    modalIcon.className = 'w-10 h-10 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center text-lg';
    modalIcon.innerHTML = `<i class="fa-solid fa-arrows-rotate"></i>`;
    durationField.classList.add('hidden');
    exchangeField.classList.remove('hidden');
  } else {
    modalTitle.textContent = 'Request to Borrow';
    modalSub.textContent = `Set duration to borrow from ${item.seller.name}`;
    modalIcon.className = 'w-10 h-10 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center text-lg';
    modalIcon.innerHTML = `<i class="fa-solid fa-clock"></i>`;
    durationField.classList.remove('hidden');
    exchangeField.classList.add('hidden');
  }

  preview.innerHTML = `
    <img src="${item.image}" alt="${item.title}" class="w-12 h-12 rounded-xl object-cover ring-1 ring-slate-200" />
    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-1.5">
        <span class="text-xs font-bold text-slate-900 truncate">${item.title}</span>
      </div>
      <p class="text-[11px] text-slate-500">Owner: <strong>${item.seller.name}</strong> • ${item.courseCode}</p>
      <p class="text-[11px] text-indigo-600 font-semibold">${item.priceLabel}</p>
    </div>
  `;

  modal.dataset.activeItemId = String(item.id);
  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
}

function closeRequestModal() {
  const modal = document.getElementById('requestModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
}

function handleRequestFormSubmit(e) {
  e.preventDefault();
  const itemId = document.getElementById('requestItemId')?.value;
  const item = items.find(i => i.id === itemId);
  if (!item || !currentUser) return;

  const duration = document.getElementById('requestDurationSelect')?.value;
  const offeredItem = document.getElementById('requestOfferedItemInput')?.value.trim();
  const note = document.getElementById('requestNoteInput')?.value.trim();

  if (item.transaction === 'Exchange' && !offeredItem) {
    showToast({
      title: 'Missing Trade Item',
      message: 'Please specify what item you are offering in trade.',
      type: 'warning'
    });
    return;
  }

  // State Transition: Available -> Requested
  item.status = 'Requested';
  item.activeRequest = {
    requesterId: currentUser.studentId,
    requesterName: currentUser.name,
    requesterEmail: currentUser.email,
    requesterDept: currentUser.department,
    requestDate: new Date().toISOString(),
    durationRequested: item.transaction === 'Exchange' ? null : duration,
    offeredItem: item.transaction === 'Exchange' ? offeredItem : null,
    note: note
  };

  saveItemsToStorage();
  closeRequestModal();
  renderItems();
  updateNotificationBadges();

  if (item.transaction === 'Exchange') {
    showToast({
      title: 'Offer submitted to seller! 💬',
      message: `Exchange proposal offering "${offeredItem}" submitted to ${item.seller.name}!`,
      type: 'success',
      actionType: 'offer_made',
      icon: 'fa-solid fa-handshake'
    });
  } else {
    showToast({
      title: 'Borrow request sent to owner! ⏳',
      message: `Borrow request (${duration}) for "${item.title}" sent to ${item.seller.name}! Awaiting approval.`,
      type: 'success',
      actionType: 'request_sent',
      icon: 'fa-solid fa-hourglass-half'
    });
  }
}

/**
 * =========================================================================
 * PEER CHAT & OFFER NEGOTIATION SYSTEM
 * =========================================================================
 */
let currentChatActiveItemId = null;
let currentChatTargetMode = 'item'; // 'item' | 'wanted'
let currentChatActiveRequestId = null;
const CHAT_STORAGE_KEY = 'campuskart_chat_messages_v1';
const WANTED_CHAT_STORAGE_KEY = 'campuskart_wanted_chat_messages_v1';

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
    .split('"').join('&quot;')
    .split("'").join('&#039;');
}

function loadChatMessages(targetId, mode = 'item') {
  try {
    const prefix = mode === 'wanted' ? WANTED_CHAT_STORAGE_KEY : CHAT_STORAGE_KEY;
    const raw = localStorage.getItem(`${prefix}_${targetId}`);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Error reading chat messages', e);
  }
  return null;
}

function saveChatMessages(targetId, messages, mode = 'item') {
  try {
    const prefix = mode === 'wanted' ? WANTED_CHAT_STORAGE_KEY : CHAT_STORAGE_KEY;
    localStorage.setItem(`${prefix}_${targetId}`, JSON.stringify(messages));
  } catch (e) {
    console.warn('Error saving chat messages', e);
  }
}

function openChatModal(itemId) {
  return openChatDrawer(itemId);
}

function respondToWantedRequest(requestId) {
  const req = wantedRequests.find(r => String(r.id) === String(requestId));
  if (!req) return;

  if (!currentUser) {
    pendingAuthAction = () => respondToWantedRequest(requestId);
    openAuthModal('login', `Please sign in with your @nub.ac.bd account to respond to ${req.student_name}'s request.`);
    return;
  }

  if (String(req.student_id || '') === String(currentUser.studentId || '')) {
    showToast({
      title: 'Your Wanted Request',
      message: 'This is your own request! Use "Mark as Fulfilled" once a peer helps you out.',
      type: 'info'
    });
    return;
  }

  openChatDrawer({
    itemId: `wanted-${req.id}`,
    itemTitle: `Wanted: ${req.title}`,
    peerId: String(req.student_id || '202220015'),
    peerName: req.student_name || 'Verified Student',
    peerAvatar: getStudentAvatarFallback(req.student_name || 'Student')
  });
}

function handleSendChatMessage() {
  handleSendMessage();
}

function closeChatModal() {
  closeChatDrawer();
}

function openMakeOfferModal(itemId) {
  openChatDrawer(itemId);
}

function closeMakeOfferModal() {
  closeChatDrawer();
}

function handleMakeOfferFormSubmit(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  handleSendOfferSubmit(e);
}

/**
 * Open Approval & Due Date Modal (for Owner)
 */
function openApprovalModal(itemId) {
  const item = items.find(i => i.id === itemId);
  if (!item || !item.activeRequest) return;

  const modal = document.getElementById('approvalModal');
  const preview = document.getElementById('approvalItemPreview');
  const itemIdInput = document.getElementById('approvalItemId');
  const customDateInput = document.getElementById('approvalCustomDueDate');

  if (!modal) return;

  itemIdInput.value = item.id;

  // Set default due date to 7 days from now
  selectedApprovalDays = 7;
  const defaultDueDate = new Date();
  defaultDueDate.setDate(defaultDueDate.getDate() + 7);
  if (customDateInput) {
    customDateInput.value = defaultDueDate.toISOString().split('T')[0];
    customDateInput.min = new Date().toISOString().split('T')[0];
  }

  preview.innerHTML = `
    <div class="flex items-center space-x-3 mb-2">
      <img src="${item.image}" alt="${item.title}" class="w-12 h-12 rounded-xl object-cover ring-1 ring-slate-200" />
      <div>
        <h4 class="font-bold text-slate-900">${item.title}</h4>
        <span class="text-indigo-600 font-semibold">${item.transaction === 'Exchange' ? 'Peer Exchange' : 'Borrow Request'}</span>
      </div>
    </div>
    <div class="p-2.5 bg-white rounded-xl border border-slate-200 text-[11px] text-slate-600 space-y-1">
      <p>Requester: <strong>${item.activeRequest.requesterName}</strong> (ID: ${item.activeRequest.requesterId})</p>
      <p>Email: <span class="font-mono">${item.activeRequest.requesterEmail}</span></p>
      ${item.activeRequest.durationRequested ? `<p>Duration requested: <strong class="text-purple-700">${item.activeRequest.durationRequested}</strong></p>` : ''}
      ${item.activeRequest.offeredItem ? `<p>Offered in trade: <strong class="text-sky-700">${item.activeRequest.offeredItem}</strong></p>` : ''}
      ${item.activeRequest.note ? `<p class="italic text-slate-500">"${item.activeRequest.note}"</p>` : ''}
    </div>
  `;

  modal.dataset.activeItemId = String(item.id);
  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
}

function closeApprovalModal() {
  const modal = document.getElementById('approvalModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
}

function setApprovalDays(days) {
  selectedApprovalDays = days;
  const btns = document.querySelectorAll('.due-preset-btn');
  btns.forEach(btn => {
    btn.classList.remove('active', 'border-indigo-600', 'bg-indigo-50', 'text-indigo-700');
    btn.classList.add('border-slate-200', 'bg-white', 'text-slate-700');
  });

  const activeBtn = Array.from(btns).find(b => b.textContent.includes(`${days} Days`));
  if (activeBtn) {
    activeBtn.classList.add('active', 'border-indigo-600', 'bg-indigo-50', 'text-indigo-700');
    activeBtn.classList.remove('border-slate-200', 'bg-white', 'text-slate-700');
  }

  const customDateInput = document.getElementById('approvalCustomDueDate');
  if (customDateInput) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    customDateInput.value = d.toISOString().split('T')[0];
  }
}

function handleApprovalFormSubmit(e) {
  e.preventDefault();
  const itemId = document.getElementById('approvalItemId')?.value;
  const item = items.find(i => i.id === itemId);
  if (!item || !item.activeRequest) return;

  const customDate = document.getElementById('approvalCustomDueDate')?.value;
  const meetupNote = document.getElementById('approvalMeetupNote')?.value.trim();

  let finalDueDate;
  if (customDate) {
    finalDueDate = new Date(customDate).toISOString();
  } else {
    const d = new Date();
    d.setDate(d.getDate() + selectedApprovalDays);
    finalDueDate = d.toISOString();
  }

  // State Transition: Requested -> Borrowed / In Exchange
  const nextStatus = item.transaction === 'Exchange' ? 'In Exchange' : 'Borrowed';
  item.status = nextStatus;
  item.borrowDetails = {
    borrowerId: item.activeRequest.requesterId,
    borrowerName: item.activeRequest.requesterName,
    borrowerEmail: item.activeRequest.requesterEmail,
    borrowerDept: item.activeRequest.requesterDept,
    approvedDate: new Date().toISOString(),
    dueDate: finalDueDate,
    meetupNote: meetupNote,
    returnStatus: 'Active',
    isReviewed: false
  };
  item.activeRequest = null;

  saveItemsToStorage();
  closeApprovalModal();
  renderItems();
  renderDashboard();
  updateNotificationBadges();

  showToast({
    title: 'Borrow Status Updated',
    message: `Approved! Status changed to "${nextStatus}". Return due date set to ${formatDate(finalDueDate)}.`,
    type: 'success',
    actionType: 'status_updated',
    icon: 'fa-solid fa-calendar-check'
  });
}

function handleDeclineRequest(itemId) {
  const item = items.find(i => i.id === itemId);
  if (!item) return;

  // Revert status to Available
  item.status = 'Available';
  item.activeRequest = null;

  saveItemsToStorage();
  renderItems();
  renderDashboard();
  updateNotificationBadges();

  showToast({
    title: 'Borrow Status Updated',
    message: `Request declined. "${item.title}" status reverted back to Available.`,
    type: 'info',
    actionType: 'status_updated',
    icon: 'fa-solid fa-arrows-rotate'
  });
}

/**
 * Mark as Returned (Owner completes the borrow cycle)
 */
function handleMarkAsReturned(itemId) {
  const item = items.find(i => i.id === itemId);
  if (!item) return;

  // State Transition: Borrowed/In Exchange -> Available (Completed)
  item.status = 'Available';
  if (item.borrowDetails) {
    item.borrowDetails.returnStatus = 'Returned';
    item.borrowDetails.returnedDate = new Date().toISOString();
  }

  saveItemsToStorage();
  renderItems();
  renderDashboard();
  updateNotificationBadges();

  showToast({
    title: 'Status updated to Returned! ⭐',
    message: `Item "${item.title}" successfully marked as returned! Now available again on CampusKart.`,
    type: 'success',
    actionType: 'status_updated',
    icon: 'fa-solid fa-circle-check'
  });
}

/**
 * =========================================================================
 * SELLER & PEER RATING SYSTEM
 * =========================================================================
 */

function openReviewModal(itemId) {
  const item = items.find(i => i.id === itemId);
  if (!item) return;

  const modal = document.getElementById('reviewModal');
  const targetSub = document.getElementById('reviewTargetSub');
  const reviewSellerId = document.getElementById('reviewSellerId');
  const reviewItemId = document.getElementById('reviewItemId');

  if (!modal) return;

  reviewSellerId.value = item.seller.studentId;
  reviewItemId.value = item.id;

  targetSub.textContent = `Rate ${item.seller.name} for "${item.title}"`;
  setStarRating(5);

  modal.dataset.activeItemId = String(item.id);
  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
}

function closeReviewModal() {
  const modal = document.getElementById('reviewModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
}

function setStarRating(val) {
  const hiddenInput = document.getElementById('reviewRatingValue');
  const label = document.getElementById('starRatingLabel');
  const starBtns = document.querySelectorAll('.star-rating-btn');

  if (hiddenInput) hiddenInput.value = val;

  const labels = {
    1: '1 Star - Needs Improvement',
    2: '2 Stars - Below Average',
    3: '3 Stars - Acceptable Exchange',
    4: '4 Stars - Great Classmate!',
    5: '5 Stars - Outstanding Peer!'
  };

  if (label) label.textContent = labels[val] || `${val} Stars`;

  starBtns.forEach(btn => {
    const starVal = parseInt(btn.getAttribute('data-val') || 1);
    if (starVal <= val) {
      btn.className = 'star-rating-btn star-gold';
    } else {
      btn.className = 'star-rating-btn star-empty';
    }
  });
}

function appendReviewTag(tagText) {
  const textarea = document.getElementById('reviewCommentInput');
  if (!textarea) return;
  if (!textarea.value.includes(tagText)) {
    textarea.value = textarea.value.trim() ? `${textarea.value.trim()} • ${tagText}` : tagText;
  }
}

function handleReviewFormSubmit(e) {
  e.preventDefault();
  const itemId = document.getElementById('reviewItemId')?.value;
  const sellerId = document.getElementById('reviewSellerId')?.value;
  const rating = parseInt(document.getElementById('reviewRatingValue')?.value || 5);
  const comment = document.getElementById('reviewCommentInput')?.value.trim();

  const item = items.find(i => i.id === itemId);
  if (!item || !currentUser) return;

  const newReview = {
    id: `rev-${Date.now().toString().slice(-5)}`,
    sellerId: sellerId,
    reviewerId: currentUser.studentId,
    reviewerName: currentUser.name,
    rating: rating,
    comment: comment || 'Smooth and friendly peer transaction!',
    date: 'Just now',
    itemTitle: item.title
  };

  reviews.unshift(newReview);
  saveReviewsToStorage();

  // Mark as reviewed on the item
  if (item.borrowDetails) {
    item.borrowDetails.isReviewed = true;
  }

  // Recalculate average star rating for seller
  const sellerReviews = reviews.filter(r => r.sellerId === sellerId);
  const avg = sellerReviews.reduce((sum, r) => sum + r.rating, 0) / sellerReviews.length;
  const formattedAvg = parseFloat(avg.toFixed(1));

  // Update on all items owned by this seller
  items.forEach(it => {
    if (it.seller.studentId === sellerId) {
      it.seller.rating = formattedAvg;
      it.seller.reviewsCount = sellerReviews.length;
    }
  });

  saveItemsToStorage();
  closeReviewModal();
  renderItems();
  renderDashboard();

  showToast(`⭐ Thank you! Your ${rating}-star review for ${item.seller.name} has been published.`, 'success');
}

/**
 * =========================================================================
 * USER PROFILE & CAMPUS DASHBOARD SYSTEM
 * Three Organized Tabs:
 * (1) My Active Listings (with Edit, Delete & Mark as Sold)
 * (2) Borrowed Items (with Return Due-Date Countdown & 'Mark as Returned')
 * (3) Received Reviews (with Peer Ratings & Classmate Feedback)
 * =========================================================================
 */

function openDashboard(defaultTab = 'listings') {
  if (!currentUser) {
    pendingAuthAction = () => openDashboard(defaultTab);
    openAuthModal('login', 'Please sign in with your @nub.ac.bd account to view your user profile and dashboard.');
    return;
  }

  const modal = document.getElementById('dashboardModal');
  if (!modal) return;

  // Populate User Profile Header
  const userAvatar = document.getElementById('dashUserAvatar');
  const userName = document.getElementById('dashUserName');
  const userDept = document.getElementById('dashUserDept');
  const userIdBadge = document.getElementById('dashUserIdBadge');
  const dashVerifBadge = document.getElementById('dashVerificationBadge');

  if (userAvatar) {
    const rawAvatar = currentUser.avatar || currentUser.avatar_url;
    userAvatar.src = rawAvatar ? (rawAvatar.startsWith('data:') ? rawAvatar : encodeURI(rawAvatar)) : getStudentAvatarFallback(currentUser.name || 'Member');
    userAvatar.onerror = function() {
      this.onerror = null;
      this.src = getStudentAvatarFallback(currentUser.name || 'Member');
    };
  }
  if (userName) userName.textContent = currentUser.name;
  const hasStuId = Boolean(currentUser.studentId && String(currentUser.studentId).trim() !== '');
  if (userDept) userDept.textContent = currentUser.department || (hasStuId ? 'NUB Student' : 'Community Account');
  if (userIdBadge) userIdBadge.textContent = hasStuId ? `ID: ${currentUser.studentId}` : 'General Member';
  if (dashVerifBadge) {
    dashVerifBadge.outerHTML = renderVerificationBadgeHtml(currentUser, false).replace('<span ', '<span id="dashVerificationBadge" ');
  }

  const dashResetBtn = document.getElementById('dashResetDemoBtn');
  if (dashResetBtn) {
    dashResetBtn.classList.toggle('hidden', !isAdminUser(currentUser));
  }

  // Switch to the requested tab
  if (defaultTab === 'requests') {
    switchDashboardTab('listings');
    filterDashListings('Requested');
  } else {
    switchDashboardTab(defaultTab);
  }

  renderDashboard();

  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
}

function closeDashboardModal() {
  const modal = document.getElementById('dashboardModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
}

function switchDashboardTab(tabName) {
  const btnListings = document.getElementById('dashTabListingsBtn');
  const btnBorrowed = document.getElementById('dashTabBorrowedBtn');
  const btnReviews = document.getElementById('dashTabReviewsBtn');
  const btnWanted = document.getElementById('dashTabWantedBtn');
  const btnMessages = document.getElementById('dashTabMessagesBtn');

  const panelListings = document.getElementById('dashListingsPanel');
  const panelBorrowed = document.getElementById('dashBorrowedPanel');
  const panelReviews = document.getElementById('dashReviewsPanel');
  const panelWanted = document.getElementById('dashWantedPanel');
  const panelMessages = document.getElementById('dashMessagesPanel');

  [btnListings, btnBorrowed, btnReviews, btnWanted, btnMessages].forEach(b => {
    b?.classList.remove('active', 'border-indigo-600', 'text-indigo-600', 'bg-indigo-50/60');
    b?.classList.add('border-transparent', 'text-slate-600');
  });

  [panelListings, panelBorrowed, panelReviews, panelWanted, panelMessages].forEach(p => p?.classList.add('hidden'));

  if (tabName === 'listings' || tabName === 'requests') {
    btnListings?.classList.add('active', 'border-indigo-600', 'text-indigo-600', 'bg-indigo-50/60');
    btnListings?.classList.remove('border-transparent', 'text-slate-600');
    panelListings?.classList.remove('hidden');
    renderDashboardListingsPanel();
  } else if (tabName === 'borrowed') {
    btnBorrowed?.classList.add('active', 'border-indigo-600', 'text-indigo-600', 'bg-indigo-50/60');
    btnBorrowed?.classList.remove('border-transparent', 'text-slate-600');
    panelBorrowed?.classList.remove('hidden');
    renderDashboardBorrowedPanel();
  } else if (tabName === 'reviews') {
    btnReviews?.classList.add('active', 'border-indigo-600', 'text-indigo-600', 'bg-indigo-50/60');
    btnReviews?.classList.remove('border-transparent', 'text-slate-600');
    panelReviews?.classList.remove('hidden');
    renderDashboardReviewsPanel();
  } else if (tabName === 'wanted') {
    btnWanted?.classList.add('active', 'border-indigo-600', 'text-indigo-600', 'bg-indigo-50/60');
    btnWanted?.classList.remove('border-transparent', 'text-slate-600');
    panelWanted?.classList.remove('hidden');
    renderDashboardWantedPanel();
  } else if (tabName === 'messages') {
    btnMessages?.classList.add('active', 'border-indigo-600', 'text-indigo-600', 'bg-indigo-50/60');
    btnMessages?.classList.remove('border-transparent', 'text-slate-600');
    panelMessages?.classList.remove('hidden');
    renderDashboardMessagesPanel();
    if (typeof refreshUserInboxConversations === 'function') refreshUserInboxConversations();
  }
}

function filterDashListings(status) {
  currentDashListingFilter = status;
  const btns = document.querySelectorAll('.dash-listing-filter');
  btns.forEach(b => {
    b.className = 'dash-listing-filter px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition';
  });

  const activeBtn = Array.from(btns).find(b => {
    const text = b.textContent.toLowerCase();
    if (status === 'all') return text === 'all';
    if (status === 'Available') return text === 'available';
    if (status === 'Sold') return text.includes('sold') || text.includes('done');
    if (status === 'Requested') return text.includes('request');
    if (status === 'Borrowed') return text.includes('borrowed');
    return false;
  });

  if (activeBtn) {
    activeBtn.className = 'dash-listing-filter px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-medium shadow-xs';
  }

  renderDashboardListingsPanel();
}

function renderDashboard() {
  if (!currentUser) return;

  const myListings = items.filter(it => isListingOwner(it, currentUser));
  const myBorrows = items.filter(it => 
    (it.borrowDetails && it.borrowDetails.borrowerId === currentUser.studentId) ||
    (it.activeRequest && it.activeRequest.requesterId === currentUser.studentId)
  );
  const myReviews = reviews.filter(r => r.sellerId === currentUser.studentId);
  const myWanted = wantedRequests.filter(r => String(r.student_id || '') === String(currentUser.studentId || ''));
  const incomingRequests = myListings.filter(it => it.status === 'Requested');

  // Update Header Metric Strip
  const statListings = document.getElementById('dashStatListings');
  const statBorrowed = document.getElementById('dashStatBorrowed');
  const statRating = document.getElementById('dashStatRating');
  const statReviewsCount = document.getElementById('dashStatReviewsCount');

  if (statListings) statListings.textContent = myListings.length;
  if (statBorrowed) statBorrowed.textContent = myBorrows.filter(it => it.status === 'Borrowed' || it.status === 'In Exchange').length;
  
  const avgRating = myReviews.length > 0 
    ? (myReviews.reduce((sum, r) => sum + r.rating, 0) / myReviews.length).toFixed(1) 
    : '5.0';
  if (statRating) statRating.textContent = avgRating;
  if (statReviewsCount) statReviewsCount.textContent = `${myReviews.length} Review${myReviews.length === 1 ? '' : 's'}`;

  // Update Tab Badges
  const badgeListings = document.getElementById('dashListingsCountBadge');
  const badgeBorrowed = document.getElementById('dashBorrowedCountBadge');
  const badgeReviews = document.getElementById('dashReviewsCountBadge');
  const badgeWanted = document.getElementById('dashWantedCountBadge');

  if (badgeListings) badgeListings.textContent = myListings.length;
  if (badgeBorrowed) badgeBorrowed.textContent = myBorrows.length;
  if (badgeReviews) badgeReviews.textContent = myReviews.length;
  if (badgeWanted) badgeWanted.textContent = myWanted.length;

  // Render Pending Requests Banner inside Listings Tab
  const banner = document.getElementById('dashPendingRequestsBanner');
  if (banner) {
    if (incomingRequests.length > 0) {
      banner.className = 'p-3.5 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/90 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs mb-3 shadow-xs animate-pop';
      banner.innerHTML = `
        <div class="flex items-center space-x-3">
          <div class="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-amber-500/30">
            <i class="fa-solid fa-bell text-sm"></i>
          </div>
          <div>
            <p class="font-bold text-amber-950 text-xs sm:text-sm">
              ${incomingRequests.length} Pending Peer Request${incomingRequests.length === 1 ? '' : 's'}
            </p>
            <p class="text-amber-700 text-[11px]">Classmates have requested to borrow or trade your listings. Review proposal & set due dates.</p>
          </div>
        </div>
        <button type="button" onclick="filterDashListings('Requested')" class="self-start sm:self-auto px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-xs shadow-xs transition flex items-center gap-1.5 active:scale-95">
          <i class="fa-solid fa-clock text-[10px]"></i>
          <span>View Requests (${incomingRequests.length})</span>
        </button>
      `;
    } else {
      banner.className = 'hidden';
      banner.innerHTML = '';
    }
  }

  // Render the current active tab panel
  const panelListings = document.getElementById('dashListingsPanel');
  const panelBorrowed = document.getElementById('dashBorrowedPanel');
  const panelReviews = document.getElementById('dashReviewsPanel');
  const panelWanted = document.getElementById('dashWantedPanel');
  const panelMessages = document.getElementById('dashMessagesPanel');

  if (panelListings && !panelListings.classList.contains('hidden')) {
    renderDashboardListingsPanel();
  } else if (panelBorrowed && !panelBorrowed.classList.contains('hidden')) {
    renderDashboardBorrowedPanel();
  } else if (panelReviews && !panelReviews.classList.contains('hidden')) {
    renderDashboardReviewsPanel();
  } else if (panelWanted && !panelWanted.classList.contains('hidden')) {
    renderDashboardWantedPanel();
  } else if (panelMessages && !panelMessages.classList.contains('hidden')) {
    renderDashboardMessagesPanel();
  }

  updateUnreadMessagesBadges();
  updateNotificationBadges();
}

function isItemCompletedStatus(status) {
  const s = String(status || '').trim().toLowerCase();
  return s === 'sold' || s === 'completed';
}

function getCompletedTargetStatus(item) {
  return (item?.transaction || 'Sell') === 'Sell' ? 'Sold' : 'Completed';
}

function getMarkCompletedButtonLabel(item) {
  return (item?.transaction || 'Sell') === 'Sell' ? 'Mark as Sold' : 'Mark as Completed';
}

function normalizeItemStatusValue(rawStatus) {
  const s = String(rawStatus || 'Available').trim().toLowerCase();
  if (s === 'sold') return 'Sold';
  if (s === 'completed') return 'Completed';
  if (s === 'requested') return 'Requested';
  if (s === 'borrowed') return 'Borrowed';
  if (s === 'in exchange') return 'In Exchange';
  return 'Available';
}

/**
 * =========================================================================
 * TAB 1: MY ACTIVE LISTINGS (with Edit, Delete & Mark as Sold / Completed)
 * =========================================================================
 */

function renderDashboardListingsPanel() {
  if (!currentUser) return;
  const myListings = items.filter(it => isListingOwner(it, currentUser));
  const container = document.getElementById('dashListingsContainer');
  const summaryText = document.getElementById('dashListingsSummaryText');

  let filtered = myListings;
  if (currentDashListingFilter === 'Available') {
    filtered = myListings.filter(it => it.status === 'Available');
  } else if (currentDashListingFilter === 'Sold') {
    filtered = myListings.filter(it => isItemCompletedStatus(it.status));
  } else if (currentDashListingFilter === 'Requested') {
    filtered = myListings.filter(it => it.status === 'Requested');
  } else if (currentDashListingFilter === 'Borrowed') {
    filtered = myListings.filter(it => it.status === 'Borrowed' || it.status === 'In Exchange');
  }

  if (summaryText) {
    summaryText.textContent = `Showing ${filtered.length} of ${myListings.length} listing${myListings.length === 1 ? '' : 's'}`;
  }

  if (!container) return;

  if (myListings.length === 0) {
    container.innerHTML = `
      <div class="py-12 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 p-6">
        <div class="w-12 h-12 mx-auto mb-2 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl shadow-sm">
          <i class="fa-solid fa-box-open"></i>
        </div>
        <h4 class="text-sm font-bold text-slate-800">No Listings Yet</h4>
        <p class="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">Post your textbooks, engineering tools, lab components, or dorm supplies to start sharing on CampusKart.</p>
        <button type="button" onclick="closeDashboardModal(); openPostModal();" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/30 transition inline-flex items-center gap-1.5 active:scale-95">
          <i class="fa-solid fa-plus text-[10px]"></i>
          <span>Create Your First Listing</span>
        </button>
      </div>
    `;
    return;
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="py-10 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 p-6">
        <p class="text-xs text-slate-500">No listings match the "<strong>${currentDashListingFilter}</strong>" filter.</p>
        <button type="button" onclick="filterDashListings('all')" class="mt-2 text-xs font-bold text-indigo-600 hover:underline">Show All Listings</button>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(it => {
    // Dynamic Status Badge
    let statusBadge = `<span class="status-pill status-available"><i class="fa-solid fa-circle-check text-[10px]"></i> Available</span>`;
    const isSold = isItemCompletedStatus(it.status);
    const completedLabel = it.status === 'Completed' ? 'Completed' : 'Sold';

    if (isSold) {
      statusBadge = `<span class="status-pill ${it.status === 'Completed' ? 'status-completed' : 'status-sold'}"><i class="fa-solid ${it.status === 'Completed' ? 'fa-circle-check' : 'fa-bag-shopping'} text-[10px]"></i> ${completedLabel}</span>`;
    } else if (it.status === 'Requested') {
      statusBadge = `<span class="status-pill status-requested"><i class="fa-solid fa-clock text-[10px]"></i> Request Pending</span>`;
    } else if (it.status === 'Borrowed' || it.status === 'In Exchange') {
      const remaining = it.borrowDetails ? getCountdownDetails(it.borrowDetails.dueDate) : { formattedText: 'Active Borrow', badgeClass: 'countdown-normal' };
      statusBadge = `
        <span class="status-pill status-borrowed"><i class="fa-solid fa-arrows-spin text-[10px]"></i> ${it.status}</span>
        <span class="text-[10px] px-2 py-0.5 rounded-full font-bold ${remaining.badgeClass}">
          ${remaining.formattedText}
        </span>
      `;
    }

    // Transaction Pill
    const isFreeItem = it.transaction !== 'Borrow' && it.transaction !== 'Exchange' && (Number(it.price || 0) === 0 || String(it.priceLabel || '').trim().toUpperCase() === 'FREE');
    const txLabel = isSold
      ? String(it.status || 'SOLD').toUpperCase()
      : (it.transaction === 'Borrow' ? 'BORROW' : (it.transaction === 'Exchange' ? 'EXCHANGE' : (isFreeItem ? 'FREE' : 'FOR SALE')));
    const txColor = isSold
      ? 'bg-slate-200 text-slate-700 border-slate-300'
      : (it.transaction === 'Borrow' ? 'bg-purple-100 text-purple-700 border-purple-200' : (it.transaction === 'Exchange' ? 'bg-sky-100 text-sky-700 border-sky-200' : (isFreeItem ? 'bg-orange-100 text-orange-700 border-orange-200' : 'bg-emerald-100 text-emerald-700 border-emerald-200')));

    // Condition Pill
    const condColor = it.condition === 'Brand New' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : (it.condition === 'Like New' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-amber-50 text-amber-700 border-amber-200');

    // Sold / Completed Single-Click Toggle Button
    const markBtnLabel = getMarkCompletedButtonLabel(it);
    const soldButtonHtml = isSold
      ? `<button type="button" onclick="handleToggleSold('${it.id}')" title="Re-activate this listing on marketplace" class="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded-xl text-xs font-bold transition flex items-center gap-1 active:scale-95 cursor-pointer">
           <i class="fa-solid fa-arrow-rotate-left text-[10px]"></i>
           <span>Relist as Available</span>
         </button>`
      : `<button type="button" onclick="handleToggleSold('${it.id}')" title="Mark this listing as sold or completed" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center gap-1 active:scale-95 cursor-pointer">
           <i class="fa-solid fa-check-double text-[10px]"></i>
           <span>${markBtnLabel}</span>
         </button>`;

    // Review Request Action if Requested
    const reviewRequestHtml = it.status === 'Requested'
      ? `<button type="button" onclick="openApprovalModal('${it.id}')" class="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1 active:scale-95 animate-pulse">
           <i class="fa-solid fa-check-double text-[10px]"></i>
           <span>Review Request</span>
         </button>`
      : '';

    return `
      <div class="p-4 bg-white rounded-2xl border ${isSold ? 'border-slate-200/60 bg-slate-50/40 opacity-90' : 'border-slate-200/90 shadow-xs'} transition hover:border-indigo-200">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          
          <!-- Item Thumbnail & Info -->
          <div class="flex items-start space-x-3.5 min-w-0">
            <div class="relative shrink-0">
              <img src="${it.image}" alt="${it.title}" class="w-16 h-16 rounded-xl object-cover ring-1 ring-slate-200 ${isSold ? 'grayscale-[50%]' : ''}" onerror="handleItemImageError(this, '${it.category || ''}')" />
              ${isSold ? `<span class="absolute inset-0 bg-slate-900/35 rounded-xl flex items-center justify-center text-white text-[9px] font-black uppercase tracking-wider">${completedLabel}</span>` : ''}
            </div>

            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                ${statusBadge}
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${txColor}">${txLabel}</span>
                <span class="text-[10px] font-mono text-slate-500 font-bold bg-slate-100 px-1.5 py-0.5 rounded">${it.courseCode || 'General'}</span>
              </div>

              <h4 class="text-sm font-bold text-slate-900 truncate ${isSold ? 'line-through text-slate-500' : ''}" title="${it.title}">
                ${it.title}
              </h4>

              <div class="flex items-center gap-2 text-xs text-slate-600 flex-wrap">
                <span class="font-extrabold text-indigo-700">${it.priceLabel}</span>
                <span class="text-slate-300">&bull;</span>
                <span class="text-slate-500">${it.category}</span>
                <span class="text-slate-300">&bull;</span>
                <span class="text-[10px] px-1.5 py-0.5 rounded font-semibold border ${condColor}">${it.condition}</span>
              </div>
            </div>
          </div>

          <!-- Organized Action Controls: Edit / Delete & Mark as Sold -->
          <div class="flex items-center space-x-1.5 shrink-0 self-end sm:self-auto flex-wrap gap-y-1.5">
            ${reviewRequestHtml}
            ${soldButtonHtml}

            <!-- Edit Button -->
            <button type="button" 
                    onclick="openEditItemModal('${it.id}')" 
                    title="Edit listing details" 
                    class="px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 border border-slate-200 hover:border-indigo-200 rounded-xl text-xs font-bold transition flex items-center gap-1 active:scale-95">
              <i class="fa-solid fa-pen-to-square text-[10px]"></i>
              <span>Edit</span>
            </button>

            <!-- Delete Button -->
            <button type="button" 
                    onclick="handleDeleteListing('${it.id}')" 
                    title="Delete listing permanently" 
                    class="px-3 py-1.5 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 border border-slate-200 hover:border-rose-200 rounded-xl text-xs font-bold transition flex items-center gap-1 active:scale-95">
              <i class="fa-solid fa-trash-can text-[10px]"></i>
              <span>Delete</span>
            </button>

            <!-- View Details Button -->
            <button type="button" 
                    onclick="openDetailsModal('${it.id}')" 
                    title="View public details" 
                    class="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-xl text-xs font-semibold border border-slate-200 transition">
              <i class="fa-solid fa-arrow-up-right-from-square text-[11px]"></i>
            </button>
          </div>

        </div>
      </div>
    `;
  }).join('');
}

/**
 * Handle Single-Click Mark as Sold / Mark as Completed / Relist toggle
 * Syncs local state, Dashboard, Details Modal, Grid, and Supabase PostgreSQL.
 */
async function handleToggleSold(itemId) {
  const item = items.find(i => i.id === itemId);
  if (!item || !currentUser) return;

  if (!isListingOwner(item, currentUser)) {
    showToast('You can only modify your own listings.', 'warning');
    return;
  }

  const wasCompleted = isItemCompletedStatus(item.status);
  const nextStatus = wasCompleted ? 'Available' : getCompletedTargetStatus(item);
  item.status = nextStatus;

  saveItemsToStorage();
  renderItems();
  renderSellersSection();

  const dashModal = document.getElementById('dashboardModal');
  if (dashModal && !dashModal.classList.contains('hidden')) {
    renderDashboard();
  }

  const detailsModal = document.getElementById('itemDetailsModal');
  if (detailsModal && !detailsModal.classList.contains('hidden') && detailsModal.dataset.activeItemId === String(item.id)) {
    openDetailsModal(item.id);
  }
  if (currentActiveView === 'details' && String(currentDetailsItemId) === String(item.id)) {
    renderProductDetailsView(item.id);
  }

  if (nextStatus === 'Available') {
    showToast({
      title: 'Listing Relisted',
      message: `"${item.title}" relisted as Available on CampusKart!`,
      type: 'success',
      actionType: 'status_updated',
      icon: 'fa-solid fa-rotate'
    });
  } else {
    showToast({
      title: nextStatus === 'Completed' ? 'Marked as Completed' : 'Marked as Sold',
      message: `"${item.title}" marked as ${nextStatus}!`,
      type: 'success',
      actionType: 'status_updated',
      icon: 'fa-solid fa-bag-shopping'
    });
  }

  // Persist status change cleanly to Supabase PostgreSQL if configured
  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.updateItemStatus === 'function') {
    try {
      await SupabaseService.updateItemStatus(item.id, nextStatus);
    } catch (err) {
      console.warn('Cloud item status sync fallback:', err);
    }
  }
}

/**
 * Handle Delete Listing with safe confirmation
 */
async function handleDeleteListing(itemId) {
  const item = items.find(i => i.id === itemId);
  if (!item || !currentUser) return;

  if (!isListingOwner(item, currentUser)) {
    showToast('You can only delete your own listings.', 'warning');
    return;
  }

  const confirmMsg = `Are you sure you want to delete "${item.title}" from CampusKart?\n\nThis will remove it from the student marketplace.`;
  if (confirm(confirmMsg)) {
    if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.deleteItem === 'function') {
      const delRes = await SupabaseService.deleteItem(itemId);
      if (delRes && !delRes.success && item._fromCloud) {
        console.error('Supabase deleteItem failed:', delRes.error);
        showToast({ title: 'Delete Failed', message: `Supabase error: ${delRes.error}`, type: 'error' });
        return;
      }
    }
    const idx = items.findIndex(i => i.id === itemId);
    if (idx !== -1) {
      items.splice(idx, 1);
      wishlist.delete(itemId);
      saveItemsToStorage();
      saveWishlistToStorage();
      refreshMarketplaceAfterCatalogChange();
      updateWishlistCount();
      showToast(`🗑️ Listing "${item.title}" was successfully deleted.`, 'info');
    }
  }
}

/**
 * Open Dedicated Edit Listing Modal
 */
function openEditItemModal(itemId) {
  const item = items.find(i => i.id === itemId);
  if (!item || !currentUser) return;

  const modal = document.getElementById('editListingModal');
  const catSelect = document.getElementById('editCategorySelect');
  if (!modal) return;

  // Populate Categories
  if (catSelect) {
    const selectableCats = CATEGORIES.filter(c => c !== 'All Categories');
    catSelect.innerHTML = selectableCats.map(cat => `<option value="${cat}">${cat}</option>`).join('');
  }

  // Populate Values safely with element guards
  const setInputValue = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };
  setInputValue('editItemId', item.id);
  setInputValue('editTitleInput', item.title || '');
  if (catSelect) catSelect.value = item.category || 'Textbooks';
  setInputValue('editCourseInput', item.courseCode || '');
  setInputValue('editConditionSelect', item.condition || 'Like New');
  setInputValue('editTransactionSelect', item.transaction || 'Sell');
  setInputValue('editPriceInput', item.price || 0);
  setInputValue('editBorrowRateInput', item.borrowRate || '৳20 / week');
  setInputValue('editBorrowTermsInput', item.borrowTerms || '');
  setInputValue('editExchangeForInput', item.exchangeFor || '');
  setInputValue('editLocationInput', item.location || 'NUB Central Library');
  setInputValue('editDescriptionInput', item.description || '');
  
  const imgInput = document.getElementById('editImageUrlInput');
  const imgPreview = document.getElementById('editImagePreview');
  if (imgInput) imgInput.value = item.image || '';
  if (imgPreview) imgPreview.src = item.image || getDistinctItemImageFallback(item.title, item.category);

  updateEditModalFieldVisibility();

  modal.classList.remove('hidden');
}

function closeEditListingModal() {
  const modal = document.getElementById('editListingModal');
  if (modal) modal.classList.add('hidden');
}

function updateEditModalFieldVisibility() {
  const tx = document.getElementById('editTransactionSelect')?.value || 'Sell';
  const priceRow = document.getElementById('editPriceRow');
  const borrowRow = document.getElementById('editBorrowRow');
  const exchangeRow = document.getElementById('editExchangeRow');

  if (priceRow) priceRow.classList.add('hidden');
  if (borrowRow) borrowRow.classList.add('hidden');
  if (exchangeRow) exchangeRow.classList.add('hidden');

  if (tx === 'Sell' && priceRow) {
    priceRow.classList.remove('hidden');
  } else if (tx === 'Borrow' && borrowRow) {
    borrowRow.classList.remove('hidden');
  } else if (tx === 'Exchange' && exchangeRow) {
    exchangeRow.classList.remove('hidden');
  }
}

function handleEditListingSubmit(e) {
  e.preventDefault();
  const itemId = document.getElementById('editItemId')?.value;
  const item = items.find(i => i.id === itemId);
  if (!item || !currentUser) return;

  const title = document.getElementById('editTitleInput')?.value.trim();
  const category = document.getElementById('editCategorySelect')?.value;
  const courseCode = document.getElementById('editCourseInput')?.value.trim().toUpperCase() || 'General';
  const condition = document.getElementById('editConditionSelect')?.value;
  const transaction = document.getElementById('editTransactionSelect')?.value;
  const price = parseFloat(document.getElementById('editPriceInput')?.value) || 0;
  const borrowRate = document.getElementById('editBorrowRateInput')?.value.trim();
  const borrowTerms = document.getElementById('editBorrowTermsInput')?.value.trim();
  const exchangeFor = document.getElementById('editExchangeForInput')?.value.trim();
  const location = document.getElementById('editLocationInput')?.value.trim();
  const description = document.getElementById('editDescriptionInput')?.value.trim();
  const image = document.getElementById('editImageUrlInput')?.value.trim() || item.image;

  if (!title || !description) {
    showToast('Please provide both a title and description.', 'warning');
    return;
  }

  let priceLabel = 'Free';
  if (transaction === 'Sell') {
    priceLabel = `৳${price}`;
  } else if (transaction === 'Borrow') {
    priceLabel = borrowRate || '৳20 / week';
  } else if (transaction === 'Exchange') {
    priceLabel = 'Trade Item';
  }

  // Update Item fields
  item.title = title;
  item.category = category;
  item.courseCode = courseCode;
  item.condition = condition;
  item.transaction = transaction;
  item.transactionType = transaction;
  item.price = price;
  item.priceLabel = priceLabel;
  item.borrowRate = transaction === 'Borrow' ? borrowRate : null;
  item.borrowTerms = transaction === 'Borrow' ? borrowTerms : null;
  item.exchangeFor = transaction === 'Exchange' ? exchangeFor : null;
  item.location = location || 'NUB Campus';
  item.description = description;
  item.image = image;

  saveItemsToStorage();
  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.updateItemDetails === 'function') {
    SupabaseService.updateItemDetails(item.id, item).then(res => {
      if (res && !res.success && item._fromCloud) {
        console.warn('Supabase edit listing sync warning:', res.error);
      }
    });
  }
  closeEditListingModal();
  refreshMarketplaceAfterCatalogChange();

  showToast(`🎉 Listing "${item.title}" updated successfully!`, 'success');
}

/**
 * =========================================================================
 * TAB 2: BORROWED ITEMS (showing return due-date countdown & 'Mark as Returned' button)
 * =========================================================================
 */

function getCountdownDetails(dueDateISO) {
  if (!dueDateISO) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isUrgent: false,
      isOverdue: false,
      formattedText: 'No Due Date Set',
      badgeClass: 'countdown-normal'
    };
  }

  const now = Date.now();
  const due = new Date(dueDateISO).getTime();
  const diffMs = due - now;

  if (diffMs <= 0) {
    const overdueMs = Math.abs(diffMs);
    const d = Math.floor(overdueMs / (1000 * 60 * 60 * 24));
    const h = Math.floor((overdueMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const m = Math.floor((overdueMs % (1000 * 60 * 60)) / (1000 * 60));
    const s = Math.floor((overdueMs % (1000 * 60)) / 1000);
    const text = d > 0 ? `🚨 Overdue by ${d}d ${h}h ${m}m` : `🚨 Overdue by ${h}h ${m}m ${s}s`;
    return {
      days: -d,
      hours: -h,
      minutes: -m,
      seconds: -s,
      isUrgent: true,
      isOverdue: true,
      formattedText: text,
      badgeClass: 'countdown-overdue'
    };
  }

  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diffMs % (1000 * 60)) / 1000);

  const isUrgent = days < 2;
  let formattedText = '';
  if (days > 0) {
    formattedText = `⏳ ${days}d ${hours}h ${minutes}m ${seconds}s remaining`;
  } else if (hours > 0) {
    formattedText = `⚠️ Due Today: ${hours}h ${minutes}m ${seconds}s left`;
  } else {
    formattedText = `🚨 Due very soon: ${minutes}m ${seconds}s left!`;
  }

  return {
    days,
    hours,
    minutes,
    seconds,
    isUrgent,
    isOverdue: false,
    formattedText,
    badgeClass: isUrgent ? 'countdown-urgent' : 'countdown-normal'
  };
}

function updateBorrowedCountdowns() {
  const elements = document.querySelectorAll('[data-due-countdown]');
  if (!elements || elements.length === 0) return;

  elements.forEach(el => {
    const itemId = el.getAttribute('data-due-countdown');
    const item = items.find(i => i.id === itemId);
    if (item && item.borrowDetails?.dueDate) {
      const countdown = getCountdownDetails(item.borrowDetails.dueDate);
      el.textContent = countdown.formattedText;
      const parentCard = el.closest('.countdown-container');
      if (parentCard) {
        parentCard.className = `countdown-container p-3 rounded-2xl border ${countdown.badgeClass} flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`;
      }
    }
  });
}

function renderDashboardBorrowedPanel() {
  if (!currentUser) return;
  const container = document.getElementById('dashBorrowedPanel');
  const countBadge = document.getElementById('dashBorrowedCountBadge');

  // Items where currentUser is the borrower or has an active request
  const myBorrows = items.filter(it => 
    (it.borrowDetails && it.borrowDetails.borrowerId === currentUser.studentId) ||
    (it.activeRequest && it.activeRequest.requesterId === currentUser.studentId)
  );

  if (countBadge) countBadge.textContent = myBorrows.length;
  if (!container) return;

  if (myBorrows.length === 0) {
    container.innerHTML = `
      <div class="py-12 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 p-6">
        <div class="w-12 h-12 mx-auto mb-2 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl shadow-sm">
          <i class="fa-solid fa-clock-rotate-left"></i>
        </div>
        <h4 class="text-sm font-bold text-slate-800">No Borrowed Items</h4>
        <p class="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">You have no active borrows or peer exchanges. Find textbooks, calculators, and lab breadboards from classmates!</p>
        <button type="button" onclick="closeDashboardModal(); activeFilters.transaction = 'Borrow'; renderItems();" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/30 transition inline-flex items-center gap-1.5 active:scale-95">
          <i class="fa-solid fa-magnifying-glass text-[10px]"></i>
          <span>Browse Available Borrows</span>
        </button>
      </div>
    `;
    return;
  }

  container.innerHTML = myBorrows.map(it => {
    let statusPill = '';
    let actionArea = '';
    let countdownArea = '';

    if (it.status === 'Requested') {
      statusPill = `<span class="status-pill status-requested"><i class="fa-solid fa-clock"></i> Awaiting Owner Approval</span>`;
      actionArea = `
        <span class="text-xs text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-xl border border-amber-200 font-semibold flex items-center gap-1">
          <i class="fa-solid fa-hourglass-half text-[10px]"></i> Pending Review
        </span>
      `;
    } else if (it.borrowDetails?.returnStatus === 'Returned') {
      statusPill = `<span class="status-pill status-completed"><i class="fa-solid fa-circle-check text-emerald-600"></i> Returned / Completed</span>`;
      
      if (!it.borrowDetails.isReviewed) {
        actionArea = `
          <button type="button" onclick="openReviewModal('${it.id}')" class="px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white rounded-xl text-xs font-bold shadow-sm shadow-amber-500/30 flex items-center gap-1.5 transition active:scale-95 animate-pulse">
            <i class="fa-solid fa-star text-xs"></i>
            <span>Rate Lender</span>
          </button>
        `;
      } else {
        actionArea = `
          <span class="text-xs text-amber-600 font-bold bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-200 flex items-center gap-1.5">
            <i class="fa-solid fa-star text-xs"></i> Rated ★ 5.0
          </span>
        `;
      }
    } else if (it.status === 'Borrowed' || it.status === 'In Exchange') {
      const countdown = getCountdownDetails(it.borrowDetails.dueDate);
      statusPill = `<span class="status-pill status-borrowed"><i class="fa-solid fa-handshake"></i> ${it.status}</span>`;

      // Live Countdown display
      countdownArea = `
        <div class="countdown-container p-3 rounded-2xl border ${countdown.badgeClass} flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 my-3 shadow-xs">
          <div class="flex items-center space-x-2.5">
            <div class="w-8 h-8 rounded-xl bg-white/80 flex items-center justify-center shrink-0 text-slate-700">
              <i class="fa-solid fa-stopwatch text-sm"></i>
            </div>
            <div>
              <p class="text-[11px] font-bold uppercase tracking-wider text-slate-700">Return Due-Date Countdown</p>
              <p class="text-xs font-extrabold" data-due-countdown="${it.id}">
                ${countdown.formattedText}
              </p>
            </div>
          </div>
          <div class="text-right text-[11px] text-slate-600">
            <span>Official Due Date: <strong>${formatDate(it.borrowDetails.dueDate)}</strong></span>
          </div>
        </div>
      `;

      // 'Mark as Returned' Button
      actionArea = `
        <button type="button" 
                onclick="handleMarkAsReturnedByBorrower('${it.id}')" 
                class="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/25 transition flex items-center gap-1.5 active:scale-95">
          <i class="fa-solid fa-circle-check text-xs"></i>
          <span>Mark as Returned</span>
        </button>
      `;
    }

    return `
      <div class="p-4 sm:p-5 bg-white rounded-2xl border border-slate-200 shadow-xs transition hover:border-indigo-200">
        <div class="flex flex-col md:flex-row md:items-start justify-between gap-3.5">
          
          <!-- Item Thumbnail & Info -->
          <div class="flex items-start space-x-3.5 min-w-0">
            <img src="${it.image}" alt="${it.title}" class="w-16 h-16 rounded-xl object-cover ring-1 ring-slate-200 shrink-0" onerror="handleItemImageError(this, '${it.category || ''}')" />
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                ${statusPill}
                <span class="text-[10px] font-mono text-slate-500 font-bold bg-slate-100 px-1.5 py-0.5 rounded">${it.courseCode || 'General'}</span>
                <span class="text-[10px] text-purple-700 font-bold bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">${it.priceLabel}</span>
              </div>
              
              <h4 class="text-sm font-bold text-slate-900 leading-snug truncate" title="${it.title}">
                ${it.title}
              </h4>

              <!-- Lender Profile Info -->
              <div class="flex items-center gap-2 text-xs text-slate-600 flex-wrap pt-0.5">
                <span class="flex items-center gap-1.5">
                  <div class="w-5 h-5 rounded-full overflow-hidden shrink-0 inline-block">
                    <img src="${safeAvatarUrl(it.seller.avatar, it.seller.name)}" 
                         alt="${it.seller.name}" 
                         class="w-full h-full object-cover rounded-full" 
                         onerror="this.onerror=null; this.src=getStudentAvatarFallback('${it.seller && it.seller.name ? it.seller.name.replace(/'/g, "\\'") : 'Student'}');" />
                  </div>
                  Lender: <strong>${it.seller.name}</strong>
                </span>
                <span class="text-slate-300">&bull;</span>
                <span class="text-slate-500"><i class="fa-solid fa-location-dot text-rose-500 mr-1"></i>${it.location}</span>
              </div>
            </div>
          </div>

          <!-- Action Buttons -->
          <div class="flex items-center space-x-2 shrink-0 self-end md:self-start">
            ${actionArea}
            <button type="button" onclick="openDetailsModal('${it.id}')" class="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-xl text-xs font-semibold border border-slate-200 transition" title="View details">
              <i class="fa-solid fa-arrow-up-right-from-square text-[11px]"></i>
            </button>
          </div>

        </div>

        <!-- Return Due-Date Countdown Area -->
        ${countdownArea}
      </div>
    `;
  }).join('');
}

/**
 * Handle borrower marking an item as returned
 */
function handleMarkAsReturnedByBorrower(itemId) {
  const item = items.find(i => i.id === itemId);
  if (!item || !currentUser) return;

  const confirmMsg = `Have you returned "${item.title}" to ${item.seller.name}?\n\nThis will mark the borrowing cycle as completed and prompt you to leave a peer rating for ${item.seller.name}.`;
  if (confirm(confirmMsg)) {
    item.status = 'Available';
    if (!item.borrowDetails) item.borrowDetails = {};
    item.borrowDetails.returnStatus = 'Returned';
    item.borrowDetails.returnedDate = new Date().toISOString();
    item.borrowDetails.isReviewed = false;

    saveItemsToStorage();
    renderItems();
    renderDashboard();

    showToast({
      title: 'Status updated to Returned! ⭐',
      message: `Item "${item.title}" successfully returned! Marked as completed on CampusKart.`,
      type: 'success',
      actionType: 'status_updated',
      icon: 'fa-solid fa-arrows-rotate'
    });

    // Automatically prompt review modal so borrower can review the peer lender
    setTimeout(() => {
      openReviewModal(itemId);
    }, 400);
  }
}

/**
 * =========================================================================
 * TAB 3: RECEIVED REVIEWS (displaying peer ratings & feedback)
 * =========================================================================
 */

function renderDashboardReviewsPanel() {
  if (!currentUser) return;
  const container = document.getElementById('dashReviewsPanel');
  const countBadge = document.getElementById('dashReviewsCountBadge');

  const myReviews = reviews.filter(r => r.sellerId === currentUser.studentId);
  if (countBadge) countBadge.textContent = myReviews.length;
  if (!container) return;

  if (myReviews.length === 0) {
    container.innerHTML = `
      <div class="py-12 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 p-6">
        <div class="w-12 h-12 mx-auto mb-2 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center text-xl shadow-sm">
          <i class="fa-solid fa-star"></i>
        </div>
        <h4 class="text-sm font-bold text-slate-800">No Peer Reviews Yet</h4>
        <p class="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">When classmates borrow, trade, or purchase items from your listings, their feedback ratings and peer reviews will appear here.</p>
        <button type="button" onclick="switchDashboardTab('listings')" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/30 transition inline-flex items-center gap-1.5 active:scale-95">
          <i class="fa-solid fa-boxes-stacked text-[10px]"></i>
          <span>View Your Active Listings</span>
        </button>
      </div>
    `;
    return;
  }

  // Calculate Overall Average & Star Breakdown
  const total = myReviews.length;
  const avg = (myReviews.reduce((sum, r) => sum + r.rating, 0) / total).toFixed(1);
  const starCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  myReviews.forEach(r => {
    const star = Math.min(5, Math.max(1, Math.round(r.rating || 5)));
    starCounts[star] = (starCounts[star] || 0) + 1;
  });

  const starBarsHtml = [5, 4, 3, 2, 1].map(s => {
    const count = starCounts[s] || 0;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return `
      <div class="flex items-center gap-2 text-xs">
        <span class="w-12 font-bold text-slate-600 flex items-center gap-1">
          ${s} <i class="fa-solid fa-star text-amber-400 text-[10px]"></i>
        </span>
        <div class="flex-1 bg-slate-200 h-2 rounded-full overflow-hidden">
          <div class="bg-amber-400 h-2 rounded-full transition-all duration-500" style="width: ${pct}%"></div>
        </div>
        <span class="w-8 text-right text-slate-400 text-[11px] font-mono">${count}</span>
      </div>
    `;
  }).join('');

  const reviewsListHtml = myReviews.map(r => {
    const stars = '★'.repeat(r.rating || 5) + '☆'.repeat(5 - (r.rating || 5));
    const txPill = r.transactionType 
      ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${r.transactionType === 'Borrowed' ? 'bg-purple-100 text-purple-700' : 'bg-emerald-100 text-emerald-700'}">${r.transactionType}</span>` 
      : '';

    return `
      <div class="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:border-amber-200 transition">
        <div class="flex items-start justify-between gap-3">
          
          <!-- Reviewer Info -->
          <div class="flex items-center space-x-3">
            <div class="w-10 h-10 rounded-full shrink-0 overflow-hidden ring-2 ring-indigo-500/30">
              <img src="${safeAvatarUrl(r.reviewerAvatar, r.reviewerName)}" 
                   alt="${r.reviewerName}" 
                   class="w-full h-full object-cover rounded-full" 
                   onerror="this.onerror=null; this.src=getStudentAvatarFallback('${r.reviewerName ? r.reviewerName.replace(/'/g, "\\'") : 'Student'}');" />
            </div>
            <div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <h5 class="text-xs sm:text-sm font-bold text-slate-900">${r.reviewerName}</h5>
                <span class="bg-blue-100 text-blue-800 text-[9px] font-bold px-1.5 py-0.5 rounded-full">Verified Student</span>
                ${txPill}
              </div>
              <p class="text-[11px] text-slate-500">${r.reviewerDept || 'NUB Student'} &bull; <span class="text-slate-400 font-mono">${r.date || 'Recently'}</span></p>
            </div>
          </div>

          <!-- Star Rating -->
          <div class="text-right shrink-0">
            <div class="text-amber-400 text-xs sm:text-sm tracking-wider font-bold">
              ${stars}
            </div>
            <span class="text-[10px] text-slate-400 font-bold">${r.rating}.0 / 5.0</span>
          </div>
        </div>

        <!-- Reviewed Item tag -->
        ${r.itemTitle ? `
          <div class="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 rounded-lg border border-slate-100 text-[11px] text-slate-600 font-medium">
            <i class="fa-solid fa-box text-slate-400 text-[10px]"></i>
            <span>Item: <strong>${r.itemTitle}</strong></span>
          </div>
        ` : ''}

        <!-- Classmate Feedback Comment -->
        <div class="mt-2 text-xs text-slate-700 bg-slate-50/70 p-3 rounded-xl border border-slate-100 italic leading-relaxed">
          "${r.comment || 'Smooth, friendly and timely academic item exchange. Highly recommended classmate!'}"
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <!-- Peer Rating Overview Header Card -->
    <div class="p-4 sm:p-5 bg-gradient-to-r from-amber-500/10 via-indigo-500/10 to-transparent border border-amber-200/80 rounded-2xl shadow-xs">
      <div class="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        
        <!-- Score Column -->
        <div class="md:col-span-4 text-center md:text-left border-b md:border-b-0 md:border-r border-slate-200 pb-3 md:pb-0 md:pr-4">
          <div class="flex items-center justify-center md:justify-start gap-2">
            <span class="text-3xl sm:text-4xl font-black text-slate-900">${avg}</span>
            <div>
              <div class="text-amber-500 text-sm">★★★★★</div>
              <span class="text-[11px] text-slate-500 font-medium">out of 5.0</span>
            </div>
          </div>
          <p class="text-xs font-bold text-slate-800 mt-1">${total} Verified Peer Review${total === 1 ? '' : 's'}</p>
          <div class="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
            <i class="fa-solid fa-shield-halved text-[9px]"></i> 100% Verified NUB Student Reviews
          </div>
        </div>

        <!-- Rating Distribution Progress Bars -->
        <div class="md:col-span-8 space-y-1.5">
          ${starBarsHtml}
        </div>

      </div>
    </div>

    <!-- Reviews List Header -->
    <div class="flex items-center justify-between pt-2">
      <h4 class="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
        <i class="fa-solid fa-comments text-indigo-600 text-xs"></i>
        <span>Classmate Feedback & Testimonials</span>
      </h4>
      <span class="text-[11px] text-slate-400 font-mono">${myReviews.length} record${myReviews.length === 1 ? '' : 's'}</span>
    </div>

    <!-- Review Cards Feed -->
    <div class="space-y-3">
      ${reviewsListHtml}
    </div>
  `;
}

function updateNotificationBadges() {
  const drawerBadge = document.getElementById('drawerRequestsBadge');
  const navBadge = document.getElementById('navRequestsBadge');
  const menuBadge = document.getElementById('menuRequestBadge');

  if (!currentUser) {
    if (navBadge) navBadge.classList.add('hidden');
    if (drawerBadge) drawerBadge.classList.add('hidden');
    if (menuBadge) menuBadge.classList.add('hidden');
    return;
  }

  const pendingRequests = items.filter(it => it.seller.studentId === currentUser.studentId && it.status === 'Requested');

  if (navBadge) {
    if (pendingRequests.length > 0) {
      navBadge.textContent = pendingRequests.length;
      navBadge.classList.remove('hidden');
    } else {
      navBadge.classList.add('hidden');
    }
  }

  if (drawerBadge) {
    if (pendingRequests.length > 0) {
      drawerBadge.textContent = pendingRequests.length;
      drawerBadge.classList.remove('hidden');
    } else {
      drawerBadge.classList.add('hidden');
    }
  }

  if (menuBadge) {
    if (pendingRequests.length > 0) {
      menuBadge.textContent = `${pendingRequests.length} pending`;
      menuBadge.classList.remove('hidden');
    } else {
      menuBadge.classList.add('hidden');
    }
  }
}

function getDaysRemaining(dueDateISO) {
  if (!dueDateISO) return { days: 0, isUrgent: false, isOverdue: false, label: 'No Due Date' };
  const now = new Date();
  const due = new Date(dueDateISO);
  const diffTime = due.getTime() - now.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return { days: diffDays, isUrgent: true, isOverdue: true, label: `Overdue by ${Math.abs(diffDays)} day${Math.abs(diffDays) === 1 ? '' : 's'}!` };
  } else if (diffDays === 0) {
    return { days: 0, isUrgent: true, isOverdue: false, label: 'Due Today!' };
  } else if (diffDays <= 2) {
    return { days: diffDays, isUrgent: true, isOverdue: false, label: `Due in ${diffDays} day${diffDays === 1 ? '' : 's'}` };
  } else {
    return { days: diffDays, isUrgent: false, isOverdue: false, label: `Due in ${diffDays} days` };
  }
}

function formatDate(dateISO) {
  if (!dateISO) return '';
  const d = new Date(dateISO);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function bindStateMachineEvents() {
  // Navigation button shortcut to Dashboard
  document.getElementById('navTransactionsBtn')?.addEventListener('click', () => openDashboard('listings'));
  document.getElementById('closeDashboardModal')?.addEventListener('click', closeDashboardModal);
  document.getElementById('dashPostShortcutBtn')?.addEventListener('click', () => {
    closeDashboardModal();
    openPostModal();
  });

  // Dashboard Tab Buttons (Listings, Borrowed, Reviews, Wanted, Messages)
  document.getElementById('dashTabListingsBtn')?.addEventListener('click', () => switchDashboardTab('listings'));
  document.getElementById('dashTabBorrowedBtn')?.addEventListener('click', () => switchDashboardTab('borrowed'));
  document.getElementById('dashTabReviewsBtn')?.addEventListener('click', () => switchDashboardTab('reviews'));
  document.getElementById('dashTabWantedBtn')?.addEventListener('click', () => switchDashboardTab('wanted'));
  document.getElementById('dashTabMessagesBtn')?.addEventListener('click', () => switchDashboardTab('messages'));

  // Wanted Request Form
  document.getElementById('wantedRequestForm')?.addEventListener('submit', handleWantedRequestSubmit);

  // Dedicated Edit Listing Modal Events
  document.getElementById('closeEditListingModal')?.addEventListener('click', closeEditListingModal);
  document.getElementById('cancelEditListingBtn')?.addEventListener('click', closeEditListingModal);
  document.getElementById('editListingForm')?.addEventListener('submit', handleEditListingSubmit);
  document.getElementById('editTransactionSelect')?.addEventListener('change', updateEditModalFieldVisibility);
  document.getElementById('editImageUrlInput')?.addEventListener('input', (e) => {
    const preview = document.getElementById('editImagePreview');
    if (preview) preview.src = e.target.value.trim() || PRESET_IMAGES[0].url;
  });

  // Request & Approval Modals
  document.getElementById('closeRequestModal')?.addEventListener('click', closeRequestModal);
  document.getElementById('requestForm')?.addEventListener('submit', handleRequestFormSubmit);

  document.getElementById('closeApprovalModal')?.addEventListener('click', closeApprovalModal);
  document.getElementById('approvalForm')?.addEventListener('submit', handleApprovalFormSubmit);

  // Review Modal
  document.getElementById('closeReviewModal')?.addEventListener('click', closeReviewModal);
  document.getElementById('reviewForm')?.addEventListener('submit', handleReviewFormSubmit);

  // Star selector clicks
  document.querySelectorAll('.star-rating-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const val = parseInt(e.currentTarget.getAttribute('data-val') || 5);
      setStarRating(val);
    });
  });

  // Modal backdrop click
  const dashboardModal = document.getElementById('dashboardModal');
  const editListingModal = document.getElementById('editListingModal');
  const requestModal = document.getElementById('requestModal');
  const approvalModal = document.getElementById('approvalModal');
  const reviewModal = document.getElementById('reviewModal');

  [dashboardModal, editListingModal, requestModal, approvalModal, reviewModal].forEach(m => {
    if (m) {
      m.addEventListener('click', (e) => {
        if (e.target === m) {
          m.classList.add('hidden');
          document.body.classList.remove('overflow-hidden');
        }
      });
    }
  });
}

/**
 * =========================================================================
 * VIVA DEFENSE "RESET DEMO STATE" & SEARCH CLEAR UTILITIES
 * =========================================================================
 */

function clearSearch() {
  activeFilters.searchQuery = '';
  const searchInput = document.getElementById('searchInput');
  const headerSearchInput = document.getElementById('headerSearchInput');
  const mobileStickySearchInput = document.getElementById('mobileStickySearchInput');
  const headerClearSearchBtn = document.getElementById('headerClearSearchBtn');
  const mobileClearSearchBtn = document.getElementById('mobileClearSearchBtn');

  if (searchInput) searchInput.value = '';
  if (headerSearchInput) headerSearchInput.value = '';
  if (mobileStickySearchInput) mobileStickySearchInput.value = '';

  if (headerClearSearchBtn) headerClearSearchBtn.classList.add('hidden');
  if (mobileClearSearchBtn) mobileClearSearchBtn.classList.add('hidden');

  renderItems();
  if (headerSearchInput) headerSearchInput.focus();
}
window.clearSearch = clearSearch;

/**
 * Resets marketplace data back to factory default (10 original campus items)
 * Clears dynamic overrides and resets all borrow/return transactions.
 */
async function resetDemoData() {
  if (!isAdminUser(currentUser)) {
    showToast('Reset Demo is restricted to verified CampusKart administrators.', 'error');
    return;
  }

  const isVerifiedAdmin = await verifyServerAdminRole();
  if (!isVerifiedAdmin) {
    showToast('Server admin verification required to reset demo seed state.', 'error');
    return;
  }

  if (!confirm('Reset demo filter state and default seed items? Live Supabase listings and your login session will remain untouched.')) {
    return;
  }

  try {
    // Preserve live Supabase-synced listings and auth sessions; only refresh local seed items & filters
    const liveCloudItems = (items || []).filter(it => it._fromCloud);
    const seedPool = typeof INITIAL_ITEMS !== 'undefined' ? JSON.parse(JSON.stringify(INITIAL_ITEMS)) : [];
    const cloudTitles = new Set(liveCloudItems.map(c => (c.title || '').toLowerCase().trim()));
    const nonCollidingSeeds = seedPool.filter(s => !cloudTitles.has((s.title || '').toLowerCase().trim()));
    items = [...liveCloudItems, ...nonCollidingSeeds];

    saveItemsToStorage();
    updateAdminReportBadges();

    // Reset all filter options
    activeFilters.searchQuery = '';
    activeFilters.courseCode = 'All Courses';
    activeFilters.category = 'All Categories';
    activeFilters.transaction = 'All';
    activeFilters.condition = 'All';
    activeFilters.locationArea = 'All';
    activeFilters.minPrice = null;
    activeFilters.maxPrice = null;
    activeFilters.minRating = 0;
    activeFilters.sellerQuery = '';
    activeFilters.ribbonMode = 'all';
    activeFilters.sortBy = 'newest';
    activeFilters.showWishlistOnly = false;
    activeFilters.sellerId = null;
    activeFilters.currentPage = 1;

    // Reset search inputs across all bars
    const searchInput = document.getElementById('searchInput');
    const headerSearchInput = document.getElementById('headerSearchInput');
    const mobileStickySearchInput = document.getElementById('mobileStickySearchInput');
    const headerClearSearchBtn = document.getElementById('headerClearSearchBtn');
    const mobileClearSearchBtn = document.getElementById('mobileClearSearchBtn');

    if (searchInput) searchInput.value = '';
    if (headerSearchInput) headerSearchInput.value = '';
    if (mobileStickySearchInput) mobileStickySearchInput.value = '';
    if (headerClearSearchBtn) headerClearSearchBtn.classList.add('hidden');
    if (mobileClearSearchBtn) mobileClearSearchBtn.classList.add('hidden');

    // Close any active user dropdown menu
    const menu = document.getElementById('userDropdownMenu');
    if (menu) menu.classList.add('hidden');

    // Refresh UI components
    populateDropdowns();
    updateCategoryPillsUI();
    updateQuickCourseChipsUI();
    renderItems();
    renderWantedBoard();
    renderSellersSection();
    updateWishlistCount();
    updateNotificationBadges();

    // Re-sync live Supabase catalog & community posts
    if (typeof syncCloudMarketplaceData === 'function') {
      syncCloudMarketplaceData();
    }

    // Re-render dashboard if open
    const dashModal = document.getElementById('dashboardModal');
    if (dashModal && !dashModal.classList.contains('hidden') && typeof renderDashboard === 'function') {
      renderDashboard();
    }

    showToast({
      title: 'Demo Filters Reset',
      message: 'Filters reset cleanly while keeping live Supabase listings & session intact.',
      type: 'success',
      icon: 'fa-solid fa-arrows-rotate'
    });
  } catch (err) {
    console.error('Error resetting demo state:', err);
    showToast('Unable to reset demo state: ' + (err?.message || 'Error'), 'error');
  }
}
window.resetDemoData = resetDemoData;

/**
 * =========================================================================
 * DATA INITIALIZATION & FILTERING
 * =========================================================================
 */

function normalizeCourseCodeLabel(code) {
  const clean = String(code || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'General';
  if (clean.toLowerCase() === 'general') return 'General';
  if (clean.toLowerCase() === 'all courses') return 'All Courses';
  return clean.toUpperCase();
}

function isDigitalVirtualItem(item) {
  if (!item) return false;
  if (item.is_virtual === true || item.isVirtual === true) return true;
  const cat = String(item.category || '').trim().toLowerCase();
  const digitalCats = new Set([
    'virtual product',
    'virtual products',
    'notes',
    'e-books',
    'ebooks',
    'software',
    'templates',
    'digital goods',
    'digital',
    'study notes & pdfs',
    'software & tools',
    'exam banks',
    'tutoring & services'
  ]);
  return digitalCats.has(cat);
}

function loadData() {
  try {
    const savedItems = localStorage.getItem(STORAGE_ITEMS_KEY);
    if (savedItems) {
      items = JSON.parse(savedItems);
    }
  } catch (err) {
    console.error('Error reading localStorage', err);
    items = [];
  }

  // Synchronously ensure all default campus demo items are present immediately on startup
  if (!Array.isArray(items) || items.length === 0) {
    items = JSON.parse(JSON.stringify(INITIAL_ITEMS));
    saveItemsToStorage();
  } else {
    // Synchronize seller avatars, names, virtual flags, and image_url from INITIAL_ITEMS
    if (typeof INITIAL_ITEMS !== 'undefined' && Array.isArray(INITIAL_ITEMS)) {
      INITIAL_ITEMS.forEach(initItem => {
        const match = items.find(it => it.id === initItem.id || (it.title || '').toLowerCase().trim() === (initItem.title || '').toLowerCase().trim());
        if (match) {
          if (initItem.seller) {
            match.seller = match.seller || {};
            if (initItem.seller.avatar) match.seller.avatar = initItem.seller.avatar;
            if (initItem.seller.name) match.seller.name = initItem.seller.name;
            if (initItem.seller.studentId) match.seller.studentId = maskStudentId(initItem.seller.studentId);
            delete match.seller.email;
            delete match.seller.phone;
          }
          if (initItem.image_url) {
            match.image_url = initItem.image_url;
          }
          if (initItem.image) {
            match.image = sanitizeSeedItemImage(match.image, match.title, match.category);
          }
          match.isVirtual = Boolean(initItem.isVirtual);
          match.is_virtual = Boolean(initItem.isVirtual);
          match.virtualCategory = initItem.virtualCategory || null;
          match.isNew = Boolean(initItem.isNew);
          if (initItem.category) match.category = initItem.category;
        }
      });
    }

    // Prune retired excess textbook seed IDs & unrealistic test junk from cached localStorage
    const retiredSeedIds = new Set(['item-7', 'item-8', 'item-10']);
    items = items.filter(it => !retiredSeedIds.has(String(it.id || '')) && !isUnrealisticTestItem(it));

    // Normalize any legacy cached items to lowercase assets/, clean Unsplash URLs, and scrub public PII
    items.forEach(it => {
      if (it.seller) {
        if (it.seller.avatar && it.seller.avatar.startsWith('Assets/')) {
          it.seller.avatar = 'assets/' + it.seller.avatar.slice(7);
        }
        delete it.seller.email;
        delete it.seller.phone;
        if (it.seller.studentId && !String(it.seller.studentId).startsWith('****')) {
          it.seller.studentId = maskStudentId(it.seller.studentId);
        }
      }
      it.image = sanitizeSeedItemImage(it.image, it.title, it.category);
      it.image_url = sanitizeSeedItemImage(it.image_url || it.image, it.title, it.category);
    });

    // If any core demo items are missing from previous test data, seamlessly restore them
    const existingTitles = new Set(items.map(it => (it.title || '').toLowerCase().trim()));
    let itemsAdded = false;
    INITIAL_ITEMS.forEach(initItem => {
      const initTitle = (initItem.title || '').toLowerCase().trim();
      if (!existingTitles.has(initTitle)) {
        items.push(JSON.parse(JSON.stringify(initItem)));
        existingTitles.add(initTitle);
        itemsAdded = true;
      }
    });
    saveItemsToStorage();
  }

  try {
    const savedWishlist = localStorage.getItem(STORAGE_WISHLIST_KEY);
    if (savedWishlist) {
      wishlist = new Set(JSON.parse(savedWishlist));
    }

    const savedReviews = localStorage.getItem(STORAGE_REVIEWS_KEY);
    if (savedReviews) {
      reviews = JSON.parse(savedReviews);
      // Synchronize reviewer avatars from INITIAL_REVIEWS
      if (typeof INITIAL_REVIEWS !== 'undefined' && Array.isArray(INITIAL_REVIEWS)) {
        INITIAL_REVIEWS.forEach(initRev => {
          const matchRev = reviews.find(r => r.id === initRev.id);
          if (matchRev && initRev.reviewerAvatar) {
            matchRev.reviewerAvatar = initRev.reviewerAvatar;
            matchRev.reviewerName = initRev.reviewerName;
          }
        });
        saveReviewsToStorage();
      }
    } else {
      reviews = typeof INITIAL_REVIEWS !== 'undefined' ? [...INITIAL_REVIEWS] : [];
      saveReviewsToStorage();
    }
  } catch (err) {
    console.error('Error reading secondary localStorage items', err);
    wishlist = new Set();
    reviews = typeof INITIAL_REVIEWS !== 'undefined' ? [...INITIAL_REVIEWS] : [];
  }

  // Ensure reviews are populated
  if (!reviews || reviews.length === 0) {
    reviews = typeof INITIAL_REVIEWS !== 'undefined' ? [...INITIAL_REVIEWS] : [];
    saveReviewsToStorage();
  }

  // Data Normalization pass to ensure compatibility with minimalist categories
  const categoryMigrationMap = {
    'Tech & Electronics': 'Electronics',
    'Dorm & Living': 'Appliances',
    'Notes & Study Kits': 'Stationery & Supplies',
    'Lab & Engineering': 'Electronics'
  };
  if (items && items.length > 0) {
    items.forEach(it => {
      if (it.id === 'item-5' || it.id === 'item-11') {
        it.category = 'Stationery & Supplies';
      } else if (it.id === 'item-15') {
        it.category = 'Accessories';
      } else if (categoryMigrationMap[it.category]) {
        it.category = categoryMigrationMap[it.category];
      }
      it.courseCode = normalizeCourseCodeLabel(it.courseCode);
      it.transaction = it.transaction || it.transactionType || 'Sell';
      it.transactionType = it.transaction;
      it.status = normalizeItemStatusValue(it.status || 'Available');
      if (!it.priceLabel) {
        if (it.transaction === 'Sell') {
          it.priceLabel = it.price ? `৳${it.price}` : 'FREE';
        } else if (it.transaction === 'Borrow') {
          it.priceLabel = it.borrowRate || '৳20 / week';
        } else {
          it.priceLabel = 'Trade Item';
        }
      }
      if (it.seller) {
        delete it.seller.email;
        delete it.seller.phone;
        if (!it.seller.studentId) {
          if (it.seller.name?.includes('Rifat')) {
            it.seller.studentId = '****0045';
          } else if (it.seller.name?.includes('Ruma')) {
            it.seller.studentId = '****0015';
          } else {
            it.seller.studentId = '****1512';
          }
        } else if (!String(it.seller.studentId).startsWith('****')) {
          it.seller.studentId = maskStudentId(it.seller.studentId);
        }
      }
    });
  }
  // Initialize Community posts cleanly (populated directly from Supabase server)
  wantedRequests = [];
  communityFeedError = null;
  communityFeedLoaded = false;

  // Load moderation reports cleanly (preserve empty array if admin resolved all reports)
  try {
    const rawReports = localStorage.getItem(STORAGE_REPORTS_KEY);
    if (rawReports !== null) {
      const parsedReports = JSON.parse(rawReports);
      itemReports = Array.isArray(parsedReports) ? parsedReports : [];
    } else {
      itemReports = JSON.parse(JSON.stringify(INITIAL_REPORTS));
      saveReportsToStorage();
    }
  } catch (repErr) {
    console.warn('Error reading reports from localStorage:', repErr);
    itemReports = JSON.parse(JSON.stringify(INITIAL_REPORTS));
  }
  updateAdminReportBadges();
}

function saveItemsToStorage() {
  try {
    localStorage.setItem(STORAGE_ITEMS_KEY, JSON.stringify(items));
  } catch (e) {
    console.warn('Could not save items to localStorage', e);
  }
}

function saveWantedRequestsToStorage() {
  try {
    localStorage.setItem(STORAGE_REQUESTS_KEY, JSON.stringify(wantedRequests));
  } catch (e) {
    console.warn('Could not save wanted requests to localStorage', e);
  }
}

let activeRealtimeItemsChannel = null;

function isValidUuidValue(val) {
  return typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val.trim());
}

function isUnrealisticTestItem(row) {
  if (!row) return false;
  const title = String(row.title || '').trim();
  const desc = String(row.description || '').trim();
  const priceNum = Number(row.price) || 0;
  if (/^(car|lamborghini|bugatti|ferrari|test\s*item|dummy\s*item)$/i.test(title)) {
    return true;
  }
  if (/(lamborghini|bugatti|ferrari)/i.test(`${title} ${desc}`) && priceNum < 50000) {
    return true;
  }
  return false;
}

function mapDbRowToMarketplaceItem(dbRow) {
  if (!dbRow || isUnrealisticTestItem(dbRow)) return null;
  const normalizedStatus = normalizeItemStatusValue(dbRow.status || 'Available');
  const priceNum = Number(dbRow.price) || 0;
  const resolvedImg = sanitizeSeedItemImage(dbRow.image_url, dbRow.title, dbRow.category);
  const authOwnerUuid = isValidUuidValue(dbRow.seller_id)
    ? dbRow.seller_id.trim()
    : (isValidUuidValue(dbRow.user_id) ? dbRow.user_id.trim() : null);
  const rawSid = String(
    dbRow.seller_student_id ||
    (!isValidUuidValue(dbRow.seller_id) && dbRow.seller_id ? dbRow.seller_id : '') ||
    ''
  ).trim();
  const cleanRawSid = (rawSid && rawSid !== 'null' && rawSid !== 'undefined') ? rawSid : null;
  const maskedSid = cleanRawSid ? maskStudentId(cleanRawSid) : null;
  // Strictly trust server-returned is_verified status (never self-assigned via student_id length)
  const sellerIsVerified = Boolean(dbRow.seller_is_verified === true);
  return {
    id: String(dbRow.id),
    title: dbRow.title || 'Untitled Listing',
    category: dbRow.category || 'Textbooks',
    courseCode: normalizeCourseCodeLabel(dbRow.course_code),
    isVirtual: Boolean(dbRow.is_virtual || dbRow.category === 'Virtual Product'),
    is_virtual: Boolean(dbRow.is_virtual || dbRow.category === 'Virtual Product'),
    condition: dbRow.condition || 'Good',
    transaction: dbRow.transaction_type || 'Sell',
    transactionType: dbRow.transaction_type || 'Sell',
    status: normalizedStatus,
    price: priceNum,
    priceLabel: dbRow.price_label || (priceNum > 0 ? `৳${priceNum}` : 'FREE'),
    originalPrice: dbRow.original_price ? Number(dbRow.original_price) : null,
    exchangeFor: dbRow.exchange_for || null,
    borrowTerms: dbRow.borrow_terms || null,
    image: resolvedImg,
    image_url: resolvedImg,
    description: dbRow.description || '',
    location: dbRow.location || dbRow.campus_location || 'NUB Central Library (Ashkona)',
    campus_location: dbRow.campus_location || dbRow.location || 'NUB Central Library (Ashkona)',
    seller: {
      name: dbRow.seller_name || 'CampusKart Member',
      studentId: maskedSid,
      authId: authOwnerUuid,
      avatar: dbRow.seller_avatar || getStudentAvatarFallback(dbRow.seller_name || 'Member'),
      major: dbRow.seller_major || (sellerIsVerified ? 'NUB Student' : 'Community Member'),
      verified: sellerIsVerified,
      is_verified: sellerIsVerified,
      badge: sellerIsVerified ? 'Verified Student' : 'Community Member',
      rating: 5.0,
      reviewsCount: 1,
      responseTime: '< 15 mins'
    },
    seller_name: dbRow.seller_name || 'CampusKart Member',
    seller_student_id: maskedSid,
    postedAt: formatRelativeTimestamp(dbRow.created_at),
    createdAt: dbRow.created_at || new Date().toISOString(),
    created_at: dbRow.created_at || new Date().toISOString(),
    featured: Boolean(dbRow.featured !== false),
    views: dbRow.views || 1,
    _fromCloud: true
  };
}

function refreshMarketplaceAfterCatalogChange() {
  populateDropdowns();
  updateCategoryPillsUI();
  updateQuickCourseChipsUI();
  renderHomeSections();
  renderItems();
  renderVirtualProducts();
  renderSellersSection();
  updateNotificationBadges();
  if (currentActiveView === 'details' && currentDetailsItemId) {
    renderProductDetailsView(currentDetailsItemId);
  }
  const dashModal = document.getElementById('dashboardModal');
  if (dashModal && !dashModal.classList.contains('hidden')) {
    renderDashboard();
  }
}

function handleRealtimeItemChange(eventType, newRow, oldRow) {
  const evt = String(eventType || '').toUpperCase();
  let changed = false;

  if ((evt === 'INSERT' || evt === 'UPDATE') && newRow) {
    const mapped = mapDbRowToMarketplaceItem(newRow);
    if (!mapped) return;
    const idx = items.findIndex(it => String(it.id) === String(mapped.id));
    if (idx !== -1) {
      items[idx] = { ...items[idx], ...mapped };
    } else {
      items.unshift(mapped);
    }
    changed = true;
  } else if (evt === 'DELETE' && oldRow && oldRow.id) {
    const prevLen = items.length;
    items = items.filter(it => String(it.id) !== String(oldRow.id));
    changed = items.length !== prevLen;
  }

  if (changed) {
    saveItemsToStorage();
    refreshMarketplaceAfterCatalogChange();
  }
}

function initRealtimeItemsFeed() {
  if (activeRealtimeItemsChannel) return;
  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.subscribeToItems === 'function') {
    activeRealtimeItemsChannel = SupabaseService.subscribeToItems(handleRealtimeItemChange);
  }
}

function initRealtimeCommunityPosts() {
  if (activeRealtimeCommunityChannel) return;
  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.subscribeToCommunityPosts === 'function') {
    activeRealtimeCommunityChannel = SupabaseService.subscribeToCommunityPosts((eventType, newRow, oldRow) => {
      const evt = String(eventType || '').toUpperCase();
      if (evt === 'INSERT' && newRow && newRow.id) {
        if (!wantedRequests.some(r => String(r.id) === String(newRow.id))) {
          wantedRequests.unshift(newRow);
        }
      } else if (evt === 'UPDATE' && newRow && newRow.id) {
        const idx = wantedRequests.findIndex(r => String(r.id) === String(newRow.id));
        if (idx !== -1) {
          wantedRequests[idx] = Object.assign({}, wantedRequests[idx], newRow);
        } else {
          wantedRequests.unshift(newRow);
        }
      } else if (evt === 'DELETE' && oldRow && oldRow.id) {
        wantedRequests = wantedRequests.filter(r => String(r.id) !== String(oldRow.id));
      }
      communityFeedError = null;
      renderWantedBoard();
      updateNotificationBadges();
    });
  }
}

async function loadCommunityPostsFromServer(showErrorToast = false) {
  if (typeof SupabaseService === 'undefined' || typeof SupabaseService.fetchCommunityPosts !== 'function') {
    const errMsg = 'Supabase client service is unavailable. Unable to load Community posts.';
    console.error('[Community]', errMsg);
    communityFeedError = errMsg;
    communityFeedLoaded = true;
    wantedRequests = [];
    renderWantedBoard();
    if (showErrorToast) showToast(errMsg, 'error');
    return { success: false, error: errMsg };
  }

  const reqRes = await SupabaseService.fetchCommunityPosts();
  communityFeedLoaded = true;

  if (reqRes && reqRes.success && Array.isArray(reqRes.data)) {
    wantedRequests = reqRes.data;
    communityFeedError = null;
    saveWantedRequestsToStorage();
    renderWantedBoard();
    updateNotificationBadges();
    initRealtimeCommunityPosts();
    return reqRes;
  }

  const errMsg = (reqRes && reqRes.error) ? reqRes.error : 'Failed to load Community posts from Supabase.';
  console.error('[Community] Server fetch failed:', reqRes?.code || '', errMsg);
  wantedRequests = [];
  communityFeedError = errMsg;
  renderWantedBoard();
  updateNotificationBadges();
  if (showErrorToast) {
    showToast(`Community server error: ${errMsg}`, 'error');
  }
  return reqRes;
}

async function syncCloudMarketplaceData() {
  if (typeof SupabaseService === 'undefined') return;

  try {
    // 1. Fetch ALL items from Supabase public.items ordered by created_at DESC
    if (typeof SupabaseService.fetchItemsAndTransactions === 'function') {
      const cloudRes = await SupabaseService.fetchItemsAndTransactions();
      if (cloudRes && Array.isArray(cloudRes.items)) {
        const cloudItems = cloudRes.items.map(mapDbRowToMarketplaceItem).filter(Boolean);
        const cloudIdSet = new Set(cloudItems.map(c => String(c.id)));
        const seedItemsPool = (typeof INITIAL_ITEMS !== 'undefined' && Array.isArray(INITIAL_ITEMS))
          ? JSON.parse(JSON.stringify(INITIAL_ITEMS))
          : [];

        if (cloudItems.length > 0) {
          // Keep cloud rows first (created_at DESC), followed by non-colliding seed catalog fallbacks
          const nonCollidingSeeds = seedItemsPool.filter(s => {
            if (cloudIdSet.has(String(s.id))) return false;
            const sTitle = (s.title || '').toLowerCase().trim();
            return !cloudItems.some(c => (c.title || '').toLowerCase().trim() === sTitle);
          });
          items = [...cloudItems, ...nonCollidingSeeds];
        } else {
          // Cloud items table is currently empty; prune any stale deleted cloud cache entries cleanly
          const seedIdSet = new Set(seedItemsPool.map(s => String(s.id)));
          items = items.filter(it => seedIdSet.has(String(it.id)));
          if (items.length === 0 && seedItemsPool.length > 0) {
            items = seedItemsPool;
          }
        }

        saveItemsToStorage();
        refreshMarketplaceAfterCatalogChange();

        // Resolve deep-linked product (?item=... / #product/...) once Supabase catalog finishes loading
        if (pendingDeepLinkItemId || (currentActiveView === 'details' && currentDetailsItemId)) {
          const targetId = pendingDeepLinkItemId || currentDetailsItemId;
          const deepMatch = items.find(i => String(i.id) === String(targetId));
          if (deepMatch) {
            pendingDeepLinkItemId = null;
            openDetailsModal(deepMatch.id, { skipHistory: true });
          } else if (currentActiveView === 'details') {
            pendingDeepLinkItemId = null;
            renderProductDetailsView(targetId);
          }
        }
      }
    }

    // 2. Subscribe to Supabase Realtime INSERT / UPDATE / DELETE on public.items
    initRealtimeItemsFeed();

    // 3. Load public.community_posts, public.lost_found_items & safe public sellers RPC directly from Supabase server
    await loadCommunityPostsFromServer(false);
    await loadLostFoundItemsFromServer(false);
    initRealtimeLostFoundFeed();
    await loadPublicSellers();

    // 4. Initialize 1-on-1 Realtime Messaging Inbox for signed-in student
    if (typeof initRealtimeUserInbox === 'function') {
      initRealtimeUserInbox();
    }
  } catch (err) {
    console.error('syncCloudMarketplaceData error:', err);
  }
}

function saveWishlistToStorage() {
  try {
    localStorage.setItem(STORAGE_WISHLIST_KEY, JSON.stringify(Array.from(wishlist)));
  } catch (e) {
    console.warn('Could not save wishlist to localStorage', e);
  }
}

function saveReviewsToStorage() {
  try {
    localStorage.setItem(STORAGE_REVIEWS_KEY, JSON.stringify(reviews));
  } catch (e) {
    console.warn('Could not save reviews to localStorage', e);
  }
}

function populateDropdowns() {
  const courseFilter = document.getElementById('filterCourse');
  const modalCourse = document.getElementById('postCourse');
  const categoryFilter = document.getElementById('filterCategory');
  const modalCategory = document.getElementById('postCategory');
  const quickCourseChips = document.getElementById('quickCourseChips');

  const courseMap = new Map();
  [...COURSE_CODES, ...items.map(i => i.courseCode)].forEach(raw => {
    if (!raw) return;
    const normalized = normalizeCourseCodeLabel(raw);
    const key = normalized.toLowerCase();
    if (!courseMap.has(key)) {
      courseMap.set(key, normalized);
    }
  });
  const allCourses = Array.from(courseMap.values());

  const catMap = new Map();
  CATEGORIES.forEach(cat => {
    const clean = String(cat || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!catMap.has(key)) catMap.set(key, clean);
  });
  const uniqueCategories = Array.from(catMap.values());

  if (courseFilter) {
    courseFilter.innerHTML = allCourses.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  }

  if (modalCourse) {
    const selectableCourses = allCourses.filter(c => c !== 'All Courses');
    modalCourse.innerHTML = `<option value="">Select or type course...</option>` +
      selectableCourses.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  }

  if (categoryFilter) {
    categoryFilter.innerHTML = uniqueCategories.map(cat => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join('');
  }

  if (modalCategory) {
    const selectableCats = uniqueCategories.filter(c => c !== 'All Categories');
    modalCategory.innerHTML = `<option value="">Select category...</option>` +
      selectableCats.map(cat => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join('');
  }

  if (quickCourseChips) {
    const popularCourses = ['All Courses', 'CSE 111', 'MATH 201', 'EEE 101', 'CSE 3373', 'CSE 123', 'CSE 412', 'ENG 101'];
    quickCourseChips.innerHTML = popularCourses.map(course => {
      const isActive = activeFilters.courseCode === course;
      return `
        <button type="button" 
                data-course="${course}" 
                class="quick-course-chip px-3 py-1 text-xs font-medium rounded-full transition-all border cursor-pointer ${
                  isActive ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50'
                }">
          ${course === 'All Courses' ? '<i class="fa-solid fa-layer-group mr-1"></i>All Courses' : `<i class="fa-solid fa-graduation-cap mr-1 text-indigo-400"></i>${course}`}
        </button>
      `;
    }).join('');

    quickCourseChips.querySelectorAll('.quick-course-chip').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const selected = e.currentTarget.getAttribute('data-course');
        if (selected === 'All Courses' || activeFilters.courseCode === selected) {
          activeFilters.courseCode = 'All Courses';
        } else {
          activeFilters.courseCode = selected;
        }
        if (courseFilter) courseFilter.value = activeFilters.courseCode;
        updateQuickCourseChipsUI();
        renderItems();
      });
    });
  }
}

function updateQuickCourseChipsUI() {
  const chips = document.querySelectorAll('.quick-course-chip');
  chips.forEach(chip => {
    const c = chip.getAttribute('data-course');
    if (c === activeFilters.courseCode) {
      chip.className = 'quick-course-chip px-3 py-1 text-xs font-medium rounded-full transition-all border bg-indigo-600 text-white border-indigo-600 shadow-sm cursor-pointer';
    } else {
      chip.className = 'quick-course-chip px-3 py-1 text-xs font-medium rounded-full transition-all border bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 cursor-pointer';
    }
  });
}

function filterByCourseTag(courseCode) {
  if (!courseCode) return;
  const targetCode = courseCode.trim();
  if (activeFilters.courseCode === targetCode) {
    activeFilters.courseCode = 'All Courses';
  } else {
    activeFilters.courseCode = targetCode;
  }
  activeFilters.currentPage = 1;
  updateQuickCourseChipsUI();
  navigateToView('products');
}
if (typeof window !== 'undefined') {
  window.filterByCourseTag = filterByCourseTag;
}

function initUI() {
  const presetContainer = document.getElementById('presetImagePickers');
  if (presetContainer) {
    presetContainer.innerHTML = PRESET_IMAGES.map((preset, idx) => `
      <button type="button" 
              class="preset-image-btn text-left p-1.5 rounded-xl border border-slate-200 hover:border-indigo-500 hover:bg-indigo-50/20 transition-all group flex items-center space-x-2 ${idx === 0 ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500' : 'bg-white'}" 
              data-url="${preset.url}"
              data-label="${preset.label}"
              data-type="${preset.type || 'Course Material'}">
        <img src="${preset.url}" class="w-8 h-8 rounded-lg object-cover shadow-xs shrink-0" alt="${preset.label}" />
        <div class="min-w-0 flex-1">
          <span class="block text-xs font-bold text-slate-700 group-hover:text-indigo-600 truncate">${preset.label}</span>
          <span class="block text-[9px] text-slate-400 truncate">${preset.type || 'Academic'}</span>
        </div>
      </button>
    `).join('');

    presetContainer.querySelectorAll('.preset-image-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        presetContainer.querySelectorAll('.preset-image-btn').forEach(b => {
          b.classList.remove('border-indigo-500', 'bg-indigo-50/40', 'ring-1', 'ring-indigo-500');
          b.classList.add('border-slate-200', 'bg-white');
        });
        const current = e.currentTarget;
        current.classList.add('border-indigo-500', 'bg-indigo-50/40', 'ring-1', 'ring-indigo-500');
        current.classList.remove('border-slate-200', 'bg-white');
        
        currentUploadedImageDataUrl = null;
        const uploadStatus = document.getElementById('uploadedFileStatus');
        if (uploadStatus) uploadStatus.classList.add('hidden');

        const urlInput = document.getElementById('postImageUrl');
        const selectedUrl = current.getAttribute('data-url');
        const selectedType = current.getAttribute('data-type');
        const selectedLabel = current.getAttribute('data-label');
        if (urlInput) {
          urlInput.value = selectedUrl;
        }
        updatePostImagePreview(selectedUrl, selectedType, selectedLabel);
      });
    });
  }
}

/**
 * Instant Image Preview Helper
 * Updates preview card, badge tags, source tag, and error handling
 */
function updatePostImagePreview(url, typeLabel = 'Preset Photo', titleSnippet = null) {
  const preview = document.getElementById('postImagePreview');
  const errorOverlay = document.getElementById('previewErrorOverlay');
  const typeText = document.getElementById('previewTypeText');
  const sourceText = document.getElementById('imageSourceText');
  const titleSnippetEl = document.getElementById('previewItemTitleSnippet');
  const subSnippetEl = document.getElementById('previewItemSubSnippet');
  const resolutionTag = document.getElementById('previewResolutionTag');
  const clearUrlBtn = document.getElementById('clearImageUrlBtn');

  const finalUrl = url || currentUploadedImageDataUrl || PRESET_IMAGES[0]?.url || '';

  if (clearUrlBtn) {
    if (url && url.trim().length > 0) clearUrlBtn.classList.remove('hidden');
    else clearUrlBtn.classList.add('hidden');
  }

  if (preview) {
    if (finalUrl) {
      if (errorOverlay) errorOverlay.classList.add('hidden');
      preview.src = finalUrl;
      preview.classList.remove('hidden');
    } else {
      preview.classList.add('hidden');
      if (errorOverlay) errorOverlay.classList.remove('hidden');
    }
  }

  if (typeText) typeText.textContent = typeLabel || 'Course Material';

  if (sourceText) {
    if (currentUploadedImageDataUrl) {
      sourceText.textContent = 'Device Photo Uploaded';
    } else if (url && url.startsWith('http')) {
      sourceText.textContent = 'Web URL Linked';
    } else {
      sourceText.textContent = 'Preset Loaded';
    }
  }

  if (titleSnippetEl) {
    const rawTitle = titleSnippet || document.getElementById('postTitle')?.value.trim() || 'Textbook / Notes Photo';
    titleSnippetEl.textContent = `Preview: ${rawTitle}`;
  }

  if (subSnippetEl) {
    const course = document.getElementById('postCourse')?.value.trim() || 'General';
    subSnippetEl.textContent = `Ready to post for NUB students • ${course}`;
  }

  if (resolutionTag) {
    resolutionTag.textContent = finalUrl.startsWith('data:') ? 'Local File' : 'HD Ready';
  }
}

/**
 * Image Upload & Instant URL Preview Setup
 */
function setupImageUploadAndPreview() {
  const urlInput = document.getElementById('postImageUrl');
  const fileInput = document.getElementById('postImageFileInput');
  const dropzone = document.getElementById('dropzoneArea');
  const previewImg = document.getElementById('postImagePreview');
  const clearUrlBtn = document.getElementById('clearImageUrlBtn');
  const resetBtn = document.getElementById('resetPhotoBtn');
  const removeUploadBtn = document.getElementById('removeUploadedPhotoBtn');
  const modeUrlBtn = document.getElementById('imgModeUrlBtn');
  const modeUploadBtn = document.getElementById('imgModeUploadBtn');
  const urlContainer = document.getElementById('imageUrlContainer');
  const uploadContainer = document.getElementById('imageUploadContainer');
  const errorOverlay = document.getElementById('previewErrorOverlay');

  const valStatus = document.getElementById('urlValidationStatus');
  let urlValidationDebounce = null;

  function validateUrlAndPreview(rawUrl) {
    const trimmed = (rawUrl || '').trim();
    if (!trimmed) {
      if (valStatus) {
        valStatus.innerHTML = '<span class="text-slate-400 flex items-center gap-1"><i class="fa-solid fa-circle-info text-[10px]"></i>Direct URLs will auto-validate for image preview before posting</span>';
      }
      return;
    }

    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('data:image/')) {
      if (valStatus) {
        valStatus.innerHTML = '<span class="text-amber-600 font-semibold flex items-center gap-1"><i class="fa-solid fa-triangle-exclamation"></i> Link must start with http:// or https://</span>';
      }
      return;
    }

    if (valStatus) {
      valStatus.innerHTML = '<span class="text-indigo-600 font-semibold flex items-center gap-1"><i class="fa-solid fa-spinner fa-spin"></i> Validating image link...</span>';
    }

    const testImg = new Image();
    testImg.onload = function() {
      if (valStatus) {
        valStatus.innerHTML = `<span class="text-emerald-600 font-semibold flex items-center gap-1"><i class="fa-solid fa-circle-check"></i> Valid Image Link (${this.naturalWidth || 800}×${this.naturalHeight || 600})</span>`;
      }
      currentUploadedImageDataUrl = null;
      const uploadStatus = document.getElementById('uploadedFileStatus');
      if (uploadStatus) uploadStatus.classList.add('hidden');
      updatePostImagePreview(trimmed, 'Web URL Linked', document.getElementById('postTitle')?.value || 'Photo Preview');
    };
    testImg.onerror = function() {
      if (valStatus) {
        valStatus.innerHTML = '<span class="text-rose-500 font-semibold flex items-center gap-1"><i class="fa-solid fa-circle-exclamation"></i> Image link could not be loaded. Please check link or upload file.</span>';
      }
      updatePostImagePreview(trimmed, 'Invalid URL', 'Preview load failed');
    };
    testImg.src = trimmed;
  }

  // Mode switching tabs: Upload Device Photo (Primary) vs URL Fallback
  if (modeUrlBtn && modeUploadBtn && urlContainer && uploadContainer) {
    modeUrlBtn.addEventListener('click', () => {
      modeUrlBtn.classList.add('bg-white', 'text-indigo-600', 'shadow-xs');
      modeUrlBtn.classList.remove('text-slate-600');
      modeUploadBtn.classList.remove('bg-white', 'text-indigo-600', 'shadow-xs');
      modeUploadBtn.classList.add('text-slate-600');
      urlContainer.classList.remove('hidden');
      uploadContainer.classList.add('hidden');
      if (urlInput && urlInput.value.trim()) {
        validateUrlAndPreview(urlInput.value);
      }
    });

    modeUploadBtn.addEventListener('click', () => {
      modeUploadBtn.classList.add('bg-white', 'text-indigo-600', 'shadow-xs');
      modeUploadBtn.classList.remove('text-slate-600');
      modeUrlBtn.classList.remove('bg-white', 'text-indigo-600', 'shadow-xs');
      modeUrlBtn.classList.add('text-slate-600');
      uploadContainer.classList.remove('hidden');
      urlContainer.classList.add('hidden');
      if (currentUploadedImageDataUrl) {
        updatePostImagePreview(currentUploadedImageDataUrl, 'Device Photo', 'Local File Ready');
      }
    });
  }

  // Instant live URL input preview with auto-validation
  if (urlInput) {
    ['input', 'paste', 'change', 'keyup'].forEach(evt => {
      urlInput.addEventListener(evt, () => {
        clearTimeout(urlValidationDebounce);
        urlValidationDebounce = setTimeout(() => {
          validateUrlAndPreview(urlInput.value);
        }, 220);
      });
    });
  }

  if (clearUrlBtn && urlInput) {
    clearUrlBtn.addEventListener('click', () => {
      urlInput.value = '';
      clearUrlBtn.classList.add('hidden');
      if (valStatus) {
        valStatus.innerHTML = '<span class="text-slate-400 flex items-center gap-1"><i class="fa-solid fa-circle-info text-[10px]"></i>Direct URLs will auto-validate for image preview before posting</span>';
      }
      updatePostImagePreview('', 'No Photo Selected', 'Paste URL or select preset');
    });
  }

  // File Upload handling with JavaScript FileReader (readAsDataURL)
  function handleFileSelected(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast({
        title: 'Invalid File',
        message: 'Please select a valid image file (PNG, JPG, WebP).',
        type: 'warning'
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const rawDataUrl = e.target.result;

      // Downscale to max 900px so Base64 stores comfortably in localStorage without quota issues
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 900;
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          currentUploadedImageDataUrl = canvas.toDataURL('image/jpeg', 0.85);
        } catch (err) {
          currentUploadedImageDataUrl = rawDataUrl;
        }

        const statusBox = document.getElementById('uploadedFileStatus');
        const nameSpan = document.getElementById('uploadedFileName');
        if (statusBox && nameSpan) {
          nameSpan.textContent = `${file.name} (${Math.round(file.size / 1024)} KB)`;
          statusBox.classList.remove('hidden');
        }
        if (urlInput) urlInput.value = '';
        updatePostImagePreview(currentUploadedImageDataUrl, 'Local Photo', file.name);
        showToast({
          title: 'Photo Uploaded',
          message: `Photo "${file.name}" loaded for 200px instant preview!`,
          type: 'success',
          icon: 'fa-solid fa-camera'
        });
      };
      img.onerror = () => {
        currentUploadedImageDataUrl = rawDataUrl;
        updatePostImagePreview(currentUploadedImageDataUrl, 'Local Photo', file.name);
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  }

  if (fileInput) {
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      handleFileSelected(file);
    });
  }

  // Drag and drop dropzone
  if (dropzone && fileInput) {
    dropzone.addEventListener('click', () => fileInput.click());

    ['dragenter', 'dragover'].forEach(eventName => {
      dropzone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('dropzone-dragover');
      });
    });

    ['dragleave', 'drop'].forEach(eventName => {
      dropzone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('dropzone-dragover');
      });
    });

    dropzone.addEventListener('drop', (e) => {
      const dt = e.dataTransfer;
      const file = dt && dt.files && dt.files[0];
      if (file) {
        handleFileSelected(file);
      }
    });
  }

  if (removeUploadBtn) {
    removeUploadBtn.addEventListener('click', () => {
      currentUploadedImageDataUrl = null;
      if (fileInput) fileInput.value = '';
      const statusBox = document.getElementById('uploadedFileStatus');
      if (statusBox) statusBox.classList.add('hidden');
      const defaultUrl = PRESET_IMAGES[0]?.url || '';
      if (urlInput) urlInput.value = defaultUrl;
      updatePostImagePreview(defaultUrl, 'CSE Textbook', 'Textbook Photo');
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      currentUploadedImageDataUrl = null;
      if (fileInput) fileInput.value = '';
      const statusBox = document.getElementById('uploadedFileStatus');
      if (statusBox) statusBox.classList.add('hidden');
      const defaultUrl = PRESET_IMAGES[0]?.url || '';
      if (urlInput) urlInput.value = defaultUrl;
      updatePostImagePreview(defaultUrl, 'Default Preset', 'Casio / Textbook Photo');
      showToast({
        title: 'Photo Reset',
        message: 'Photo preview restored to default preset',
        type: 'info'
      });
    });
  }

  if (previewImg) {
    previewImg.addEventListener('error', () => {
      if (errorOverlay) errorOverlay.classList.remove('hidden');
    });
    previewImg.addEventListener('load', () => {
      if (errorOverlay) errorOverlay.classList.add('hidden');
    });
  }

  // Title sync to preview snippet
  document.getElementById('postTitle')?.addEventListener('input', (e) => {
    const titleSnippetEl = document.getElementById('previewItemTitleSnippet');
    if (titleSnippetEl) {
      titleSnippetEl.textContent = `Preview: ${e.target.value.trim() || 'New Academic Listing'}`;
    }
  });

  document.getElementById('postCourse')?.addEventListener('input', (e) => {
    const subSnippetEl = document.getElementById('previewItemSubSnippet');
    if (subSnippetEl) {
      subSnippetEl.textContent = `Ready to post for NUB students • ${e.target.value.trim() || 'General'}`;
    }
  });
}

/**
 * =========================================================================
 * ACADEMIC PRESENTATION & VIVA AUTO-FILL DEMO SYSTEM
 * =========================================================================
 */

function autoFillNextDemoItem() {
  const demo = CSE_DEMO_ITEMS[currentDemoItemIndex];
  populateListingFormWithDemo(demo, currentDemoItemIndex);
  currentDemoItemIndex = (currentDemoItemIndex + 1) % CSE_DEMO_ITEMS.length;
}

function autoFillDemoByIndex(index) {
  if (index >= 0 && index < CSE_DEMO_ITEMS.length) {
    currentDemoItemIndex = index;
    const demo = CSE_DEMO_ITEMS[index];
    populateListingFormWithDemo(demo, index);
    currentDemoItemIndex = (index + 1) % CSE_DEMO_ITEMS.length;
  }
}

function populateListingFormWithDemo(demo, index = 0) {
  const titleInput = document.getElementById('postTitle');
  const catInput = document.getElementById('postCategory');
  const courseInput = document.getElementById('postCourse');
  const locInput = document.getElementById('postLocation');
  const descInput = document.getElementById('postDescription');
  const urlInput = document.getElementById('postImageUrl');
  const indexBadge = document.getElementById('demoItemIndexBadge');

  if (titleInput) titleInput.value = demo.title;
  if (catInput) catInput.value = demo.category;
  if (courseInput) courseInput.value = demo.courseCode;
  if (locInput) locInput.value = demo.location;
  if (descInput) descInput.value = demo.description;

  currentUploadedImageDataUrl = null;
  const uploadStatus = document.getElementById('uploadedFileStatus');
  if (uploadStatus) uploadStatus.classList.add('hidden');

  if (urlInput) urlInput.value = demo.image;

  if (indexBadge) {
    indexBadge.textContent = `${index + 1}/${CSE_DEMO_ITEMS.length}`;
  }

  // Radio Condition
  const conditionRadios = document.querySelectorAll('input[name="postCondition"]');
  conditionRadios.forEach(r => {
    r.checked = (r.value.toLowerCase() === demo.condition.toLowerCase());
  });

  // Radio Transaction
  const transactionRadios = document.querySelectorAll('input[name="postTransaction"]');
  transactionRadios.forEach(r => {
    r.checked = (r.value.toLowerCase() === demo.transaction.toLowerCase());
  });
  updatePostModalFields();

  // Price or Borrow or Exchange inputs
  if (demo.transaction === 'Sell') {
    const priceInput = document.getElementById('postPriceInput');
    if (priceInput) priceInput.value = demo.price || 650;
  } else if (demo.transaction === 'Borrow') {
    const borrowRate = document.getElementById('postBorrowRateInput');
    const borrowTerms = document.getElementById('postBorrowTermsInput');
    if (borrowRate) borrowRate.value = demo.borrowRate || '৳30 / week';
    if (borrowTerms) borrowTerms.value = demo.borrowTerms || 'NUB Student ID Card deposit';
  } else if (demo.transaction === 'Exchange') {
    const exchangeFor = document.getElementById('postExchangeForInput');
    if (exchangeFor) exchangeFor.value = demo.exchangeFor || 'Open to relevant course trades';
  }

  // Update instant image preview
  updatePostImagePreview(demo.image, demo.previewType || 'Course Material', demo.title);

  // Flash highlight animation on form inputs
  [titleInput, courseInput, descInput].forEach(el => {
    if (el) {
      el.classList.remove('input-flash');
      void el.offsetWidth; // re-flow
      el.classList.add('input-flash');
    }
  });

  // Show clean notification
  showToast({
    title: '✨ Demo CSE Gear Auto-Filled',
    message: `Populated "${demo.title}" (${demo.courseCode}) for quick viva demonstration!`,
    type: 'info',
    actionType: 'notification',
    icon: 'fa-solid fa-wand-magic-sparkles'
  });
}

/**
 * Bind Auto-Fill Demo & Offer Modal Events
 */
function bindDemoAndOfferEvents() {
  const autoFillBtn = document.getElementById('autoFillDemoBtn');
  const fillCseBtn = document.getElementById('fillDemoCseGearBtn');
  [autoFillBtn, fillCseBtn].forEach(btn => {
    if (btn) {
      btn.addEventListener('click', autoFillNextDemoItem);
    }
  });

  // Close Make Offer Modal
  const closeOfferBtn = document.getElementById('closeMakeOfferModal');
  if (closeOfferBtn) closeOfferBtn.addEventListener('click', closeMakeOfferModal);

  // Form submit for Price Offer
  const makeOfferForm = document.getElementById('makeOfferForm');
  if (makeOfferForm) {
    makeOfferForm.addEventListener('submit', handleMakeOfferFormSubmit);
  }

  // Close when clicking modal backdrop
  const offerModal = document.getElementById('makeOfferModal');
  if (offerModal) {
    offerModal.addEventListener('click', (e) => {
      if (e.target === offerModal) closeMakeOfferModal();
    });
  }
}

/**
 * =========================================================================
 * HERO FEATURED ITEMS CAROUSEL (DARAZ-STYLE AUTO-SLIDER)
 * =========================================================================
 */
let currentHeroSlide = 0;
let heroCarouselTimer = null;
const HERO_SLIDE_INTERVAL = 3500; // 3.5 seconds

function syncSidebarInputsFromFilters() {
  const filterCat = document.getElementById('filterCategory');
  const filterCond = document.getElementById('filterCondition');
  const filterCourse = document.getElementById('filterCourse');
  const locSel = document.getElementById('sidebarLocationSelect');
  const minEl = document.getElementById('sidebarMinPrice');
  const maxEl = document.getElementById('sidebarMaxPrice');
  const rateSel = document.getElementById('sidebarMinRating');
  const sellerEl = document.getElementById('sidebarSellerSearch');
  const ribbonCampus = document.getElementById('ribbonCampusSelect');
  const ribbonCat = document.getElementById('ribbonCategorySelect');

  if (filterCat) filterCat.value = activeFilters.category || 'All Categories';
  if (filterCond) filterCond.value = activeFilters.condition || 'All';
  if (filterCourse) filterCourse.value = activeFilters.courseCode || 'All Courses';
  if (locSel) locSel.value = activeFilters.locationArea || 'All';
  if (minEl) minEl.value = activeFilters.minPrice !== null && activeFilters.minPrice !== '' ? activeFilters.minPrice : '';
  if (maxEl) maxEl.value = activeFilters.maxPrice !== null && activeFilters.maxPrice !== '' ? activeFilters.maxPrice : '';
  if (rateSel) rateSel.value = String(activeFilters.minRating || 0);
  if (sellerEl) sellerEl.value = activeFilters.sellerQuery || '';
  if (ribbonCampus) ribbonCampus.value = (!activeFilters.locationArea || activeFilters.locationArea === 'All') ? 'All Campus' : activeFilters.locationArea;
  if (ribbonCat) ribbonCat.value = activeFilters.category || 'All Categories';
}

function navigateToView(viewName = 'home', detailItemId = null, options = {}) {
  if (viewName === 'login' || viewName === 'register') {
    openAuthModal(viewName);
    return;
  }

  if (viewName === 'seller-register') {
    showToast({
      title: 'Seller Portal Paused',
      message: 'Seller registration is temporarily unavailable. Use "+ Add Item" to list directly with your student account.',
      type: 'info'
    });
    viewName = 'home';
  }

  const validViews = ['home', 'products', 'preowned', 'virtual', 'community', 'lost-found', 'cart', 'details'];
  const target = validViews.includes(viewName) ? viewName : 'home';
  if (currentActiveView && currentActiveView !== 'details') {
    previousNonDetailView = currentActiveView;
  }
  currentActiveView = target;
  if (target === 'details' && detailItemId) {
    currentDetailsItemId = detailItemId;
  }

  if (!options.skipHistory) {
    syncUrlToRoute(
      target,
      target === 'details' ? (detailItemId || currentDetailsItemId) : null,
      Boolean(options.replaceHistory)
    );
  }

  const sectionIds = [
    'viewHome', 'viewProducts', 'viewVirtual', 'viewCommunity', 'viewLostFound',
    'viewCart', 'viewProductDetails', 'viewSellerRegister'
  ];
  sectionIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  });

  const ribbon = document.getElementById('quickFilterRibbon');
  const titleEl = document.getElementById('productsViewTitle');
  const preownedBanner = document.getElementById('preownedBanner');

  if (target === 'home') {
    document.getElementById('viewHome')?.classList.remove('hidden');
    if (ribbon) ribbon.classList.remove('hidden');
    renderHomeSections();
    renderSellersSection();
  } else if (target === 'products' || target === 'preowned') {
    document.getElementById('viewProducts')?.classList.remove('hidden');
    if (ribbon) ribbon.classList.remove('hidden');
    if (target === 'preowned') {
      activeFilters.condition = 'Pre-Owned';
      if (titleEl) titleEl.textContent = 'Pre-Owned Products';
      if (preownedBanner) preownedBanner.classList.remove('hidden');
    } else {
      if (activeFilters.condition === 'Pre-Owned') activeFilters.condition = 'All';
      if (titleEl) titleEl.textContent = 'All Products';
      if (preownedBanner) preownedBanner.classList.add('hidden');
    }
    syncSidebarInputsFromFilters();
    updateCategoryPillsUI();
    renderItems();
  } else if (target === 'virtual') {
    document.getElementById('viewVirtual')?.classList.remove('hidden');
    if (ribbon) ribbon.classList.remove('hidden');
    renderVirtualProducts();
  } else if (target === 'community') {
    document.getElementById('viewCommunity')?.classList.remove('hidden');
    if (ribbon) ribbon.classList.add('hidden');
    markCommunityPostsSeen();
    renderWantedBoard();
    if (!communityFeedLoaded || communityFeedError) {
      loadCommunityPostsFromServer(true);
    }
  } else if (target === 'lost-found') {
    document.getElementById('viewLostFound')?.classList.remove('hidden');
    if (ribbon) ribbon.classList.add('hidden');
    const lfCatSelect = document.getElementById('lostFoundCategorySelect');
    if (lfCatSelect) lfCatSelect.value = lostFoundCategoryFilter || 'all';
    renderLostFoundBoard();
    if (!lostFoundFeedLoaded || lostFoundFeedError) {
      loadLostFoundItemsFromServer(false);
    }
    initRealtimeLostFoundFeed();
  } else if (target === 'cart') {
    document.getElementById('viewCart')?.classList.remove('hidden');
    if (ribbon) ribbon.classList.add('hidden');
    renderCartView();
  } else if (target === 'details') {
    document.getElementById('viewProductDetails')?.classList.remove('hidden');
    if (ribbon) ribbon.classList.add('hidden');
    renderProductDetailsView(detailItemId || currentDetailsItemId);
  }

  document.querySelectorAll('[data-view-tab]').forEach(btn => {
    const tab = btn.getAttribute('data-view-tab');
    if (tab === target) btn.classList.add('active');
    else btn.classList.remove('active');
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toggleMobileSearchBar() {
  const box = document.getElementById('mobileSearchContainer');
  if (!box) return;
  box.classList.toggle('hidden');
  if (!box.classList.contains('hidden')) {
    setTimeout(() => document.getElementById('mobileStickySearchInput')?.focus(), 60);
  }
}

function applyRibbonCampusFilter(val) {
  activeFilters.locationArea = (!val || val === 'All Campus') ? 'All' : val;
  activeFilters.currentPage = 1;
  navigateToView('products');
}

function applyRibbonCategoryFilter(val) {
  activeFilters.category = val || 'All Categories';
  activeFilters.ribbonMode = 'all';
  activeFilters.currentPage = 1;
  navigateToView('products');
}

function applyQuickRibbonFilter(mode) {
  activeFilters.currentPage = 1;
  if (mode === 'featured') {
    activeFilters.ribbonMode = 'featured';
    activeFilters.category = 'All Categories';
    activeFilters.sortBy = 'featured';
    navigateToView('products');
    const titleEl = document.getElementById('productsViewTitle');
    if (titleEl) titleEl.textContent = 'Featured Deals';
  } else if (mode === 'new') {
    activeFilters.ribbonMode = 'new';
    activeFilters.category = 'All Categories';
    activeFilters.sortBy = 'newest';
    navigateToView('products');
    const titleEl = document.getElementById('productsViewTitle');
    if (titleEl) titleEl.textContent = 'New On Campus';
  } else if (mode === 'saver') {
    activeFilters.ribbonMode = 'saver';
    activeFilters.category = 'All Categories';
    activeFilters.sortBy = 'price-asc';
    navigateToView('products');
    const titleEl = document.getElementById('productsViewTitle');
    if (titleEl) titleEl.textContent = 'Campus Saver Deals';
  } else if (mode) {
    activeFilters.ribbonMode = 'all';
    activeFilters.category = mode;
    navigateToView('products');
  }
}

function parseValidPriceBound(inputEl) {
  if (!inputEl) return null;
  const rawStr = String(inputEl.value || '').trim();
  if (!rawStr) return null;
  const parsed = Number(rawStr);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
    inputEl.value = '';
    return null;
  }
  if (parsed < 0) {
    inputEl.value = '0';
    showToast('Price cannot be negative — adjusted to ৳0.', 'info');
    return 0;
  }
  return Math.floor(parsed);
}

function applySidebarFilters() {
  const locSel = document.getElementById('sidebarLocationSelect');
  const minEl = document.getElementById('sidebarMinPrice');
  const maxEl = document.getElementById('sidebarMaxPrice');
  const rateSel = document.getElementById('sidebarMinRating');
  const sellerEl = document.getElementById('sidebarSellerSearch');

  let minVal = parseValidPriceBound(minEl);
  let maxVal = parseValidPriceBound(maxEl);

  if (minVal !== null && maxVal !== null && minVal > maxVal) {
    const tmp = minVal;
    minVal = maxVal;
    maxVal = tmp;
    if (minEl) minEl.value = String(minVal);
    if (maxEl) maxEl.value = String(maxVal);
    showToast('Minimum price was higher than maximum — range swapped.', 'info');
  }

  activeFilters.locationArea = locSel?.value || 'All';
  activeFilters.minPrice = minVal;
  activeFilters.maxPrice = maxVal;
  activeFilters.minRating = rateSel ? Number(rateSel.value || 0) : 0;
  activeFilters.sellerQuery = (sellerEl?.value || '').trim().toLowerCase();
  activeFilters.currentPage = 1;
  syncSidebarInputsFromFilters();
  renderItems();
}

function handleHeaderSearch(sourceInputEl = null) {
  const candidates = [
    sourceInputEl,
    document.getElementById('headerSearchInput'),
    document.getElementById('mobileStickySearchInput'),
    document.getElementById('searchInput')
  ].filter(Boolean);

  const visibleWithVal = candidates.find(el => el.offsetParent !== null && (el.value || '').trim() !== '');
  const anyWithVal = candidates.find(el => (el.value || '').trim() !== '');
  const picked = sourceInputEl || visibleWithVal || anyWithVal || candidates[0];

  if (picked) {
    const rawVal = picked.value || '';
    activeFilters.searchQuery = rawVal.trim().toLowerCase();
    activeFilters.currentPage = 1;
    candidates.forEach(el => {
      if (el !== picked) el.value = rawVal;
    });
  }
  document.getElementById('searchCategoryPopover')?.classList.add('hidden');
  navigateToView('products');
  renderItems();
}

function selectSearchCategory(cat) {
  activeFilters.category = cat;
  activeFilters.ribbonMode = 'all';
  activeFilters.currentPage = 1;
  document.getElementById('searchCategoryPopover')?.classList.add('hidden');
  navigateToView(cat === 'Virtual Product' ? 'virtual' : 'products');
}

function selectSearchCourse(course) {
  activeFilters.courseCode = course;
  activeFilters.currentPage = 1;
  document.getElementById('searchCategoryPopover')?.classList.add('hidden');
  updateQuickCourseChipsUI();
  navigateToView('products');
}

function scrollToMarketplace(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  navigateToView('home');
}

function scrollToProducts(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  navigateToView('products');
}

function scrollToSellers(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  navigateToView('home');
  setTimeout(() => {
    document.getElementById('sellersSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 60);
}

function scrollToWantedBoard(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  navigateToView('community');
}

// =========================================================================
// LIGHT THEME LOCK, SIDE DRAWER & UTILITY MODAL
// =========================================================================

function initTheme() {
  try {
    localStorage.removeItem('campuskart_dark_mode');
  } catch (_) {}
  document.documentElement.classList.remove('dark', 'dark-mode');
  document.documentElement.setAttribute('data-theme', 'light');
  document.body.classList.remove('dark', 'dark-mode');
}

function showPeerDrawerBackdrop() {
  const backdrop = document.getElementById('peerDrawerBackdrop');
  if (!backdrop) return;
  backdrop.classList.remove('hidden');
  requestAnimationFrame(() => backdrop.classList.add('opacity-100'));
}

function hidePeerDrawerBackdrop() {
  const backdrop = document.getElementById('peerDrawerBackdrop');
  if (!backdrop) return;
  const chatOpen = Boolean(activeChatDrawerContext);
  const inboxDrawer = document.getElementById('inboxDrawer');
  const inboxOpen = Boolean(inboxDrawer && !inboxDrawer.classList.contains('translate-x-full'));
  if (chatOpen || inboxOpen) return;
  backdrop.classList.remove('opacity-100');
  setTimeout(() => {
    const inboxStillOpen = Boolean(inboxDrawer && !inboxDrawer.classList.contains('translate-x-full'));
    if (!activeChatDrawerContext && !inboxStillOpen) {
      backdrop.classList.add('hidden');
    }
  }, 220);
}

function openSideDrawer() {
  const drawer = document.getElementById('sideDrawer');
  const backdrop = document.getElementById('sideDrawerBackdrop');
  if (typeof window.pauseHeroSliderForOverlay === 'function') {
    window.pauseHeroSliderForOverlay();
  }
  if (backdrop) {
    backdrop.classList.remove('hidden');
    requestAnimationFrame(() => backdrop.classList.add('opacity-100'));
  }
  if (drawer) {
    drawer.classList.remove('-translate-x-full');
  }
  document.body.classList.add('overflow-hidden');
}

function closeSideDrawer() {
  const drawer = document.getElementById('sideDrawer');
  const backdrop = document.getElementById('sideDrawerBackdrop');
  if (drawer) drawer.classList.add('-translate-x-full');
  if (backdrop) {
    backdrop.classList.remove('opacity-100');
    setTimeout(() => backdrop.classList.add('hidden'), 260);
  }
  document.body.classList.remove('overflow-hidden');
  if (typeof window.resumeHeroSliderForOverlay === 'function') {
    window.resumeHeroSliderForOverlay();
  }
}

function openUtilityModal(section = 'help') {
  const modal = document.getElementById('utilityModal');
  const body = document.getElementById('utilityModalBody');
  if (!modal || !body) return;

  if (section === 'settings') {
    body.innerHTML = `
      <div class="space-y-4">
        <h3 class="text-lg font-bold text-slate-900">Settings</h3>
        <div class="p-4 rounded-2xl bg-slate-50 border border-gray-200 flex items-center justify-between">
          <div>
            <p class="text-sm font-semibold text-slate-800">Demo Listings Data</p>
            <p class="text-xs text-gray-500">Restore original NUB campus catalog</p>
          </div>
          <button type="button" onclick="resetDemoData(); closeUtilityModal();" class="px-3.5 py-1.5 rounded-full bg-white border border-gray-200 text-slate-700 hover:border-orange-300 text-xs font-semibold cursor-pointer">
            Reset Demo
          </button>
        </div>
      </div>
    `;
  } else if (section === 'terms') {
    body.innerHTML = `
      <div class="space-y-3">
        <h3 class="text-lg font-bold text-slate-900">Campus Guidelines &amp; Terms</h3>
        <p class="text-xs text-gray-500 leading-relaxed">CampusKart is exclusively for verified Northern University Bangladesh (NUB) students.</p>
        <ul class="space-y-2 text-xs text-slate-700 list-disc pl-4">
          <li>Trade strictly inside designated NUB Ashkona campus zones (Central Library, Cafeteria, Faculty Plaza).</li>
          <li>Verify textbook editions and electronic equipment functionality prior to handover.</li>
          <li>Borrowed items must be returned by the agreed due date in clean condition.</li>
        </ul>
      </div>
    `;
  } else {
    body.innerHTML = `
      <div class="space-y-3">
        <h3 class="text-lg font-bold text-slate-900">Help &amp; Verification Guide</h3>
        <p class="text-xs text-gray-500 leading-relaxed">Need help getting started on CampusKart NUB?</p>
        <div class="space-y-2.5 text-xs text-slate-700">
          <div class="p-3 rounded-2xl bg-slate-50 border border-gray-100">
            <p class="font-semibold text-slate-900 mb-0.5">1. Register with your NUB ID Card</p>
            <p class="text-gray-500">Enter your email &amp; password in Step 1, then upload the front side of your NUB ID card in Step 2 for instant verification.</p>
          </div>
          <div class="p-3 rounded-2xl bg-slate-50 border border-gray-100">
            <p class="font-semibold text-slate-900 mb-0.5">2. Buy, Borrow, Exchange, or Donate</p>
            <p class="text-gray-500">Use the floating <strong>+ Add Item</strong> button to list textbooks, electronics, or supplies (set ৳0 for FREE donations).</p>
          </div>
        </div>
      </div>
    `;
  }

  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
}

function closeUtilityModal() {
  const modal = document.getElementById('utilityModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
}

function bindEvents() {
  const searchInput = document.getElementById('searchInput');
  const headerSearchInput = document.getElementById('headerSearchInput');
  const mobileStickySearchInput = document.getElementById('mobileStickySearchInput');
  const headerClearSearchBtn = document.getElementById('headerClearSearchBtn');
  const mobileClearSearchBtn = document.getElementById('mobileClearSearchBtn');

  // Synchronized search across hero bar, sticky desktop header, and sticky mobile bar
  function handleSearchUpdate(val, sourceEl) {
    const query = (val || '').trim().toLowerCase();
    activeFilters.searchQuery = query;

    if (searchInput && sourceEl !== searchInput) searchInput.value = val;
    if (headerSearchInput && sourceEl !== headerSearchInput) headerSearchInput.value = val;
    if (mobileStickySearchInput && sourceEl !== mobileStickySearchInput) mobileStickySearchInput.value = val;

    if (headerClearSearchBtn) {
      if (val) headerClearSearchBtn.classList.remove('hidden');
      else headerClearSearchBtn.classList.add('hidden');
    }
    if (mobileClearSearchBtn) {
      if (val) mobileClearSearchBtn.classList.remove('hidden');
      else mobileClearSearchBtn.classList.add('hidden');
    }

    renderItems();
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      handleSearchUpdate(e.target.value, searchInput);
    });
  }

  if (headerSearchInput) {
    headerSearchInput.addEventListener('input', (e) => {
      handleSearchUpdate(e.target.value, headerSearchInput);
    });
    headerSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        navigateToView('products');
      }
    });
  }

  if (mobileStickySearchInput) {
    mobileStickySearchInput.addEventListener('input', (e) => {
      handleSearchUpdate(e.target.value, mobileStickySearchInput);
    });
    mobileStickySearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        navigateToView('products');
      }
    });
  }

  if (headerClearSearchBtn) {
    headerClearSearchBtn.addEventListener('click', () => {
      handleSearchUpdate('', null);
      if (headerSearchInput) headerSearchInput.focus();
    });
  }

  if (mobileClearSearchBtn) {
    mobileClearSearchBtn.addEventListener('click', () => {
      handleSearchUpdate('', null);
      if (mobileStickySearchInput) mobileStickySearchInput.focus();
    });
  }

  const headerSearchForm = document.getElementById('headerSearchForm');
  if (headerSearchForm) {
    headerSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = (headerSearchInput?.value || searchInput?.value || mobileStickySearchInput?.value || '').trim();
      handleSearchUpdate(val, null);
      document.getElementById('searchCategoryPopover')?.classList.add('hidden');
      navigateToView('products');
    });
  }

  const mobileSearchForm = document.getElementById('mobileSearchForm');
  if (mobileSearchForm) {
    mobileSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = (mobileStickySearchInput?.value || '').trim();
      handleSearchUpdate(val, null);
      navigateToView('products');
    });
  }

  // Search Category Popover open/close
  const searchWrapper = document.getElementById('headerSearchWrapper');
  const searchPopover = document.getElementById('searchCategoryPopover');
  if (headerSearchInput && searchPopover) {
    headerSearchInput.addEventListener('focus', () => {
      searchPopover.classList.remove('hidden');
    });
    headerSearchInput.addEventListener('click', () => {
      searchPopover.classList.remove('hidden');
    });
  }
  document.addEventListener('click', (e) => {
    if (searchPopover && searchWrapper && !searchWrapper.contains(e.target)) {
      searchPopover.classList.add('hidden');
    }
    // Close any open card 3-dot quick menus
    if (!e.target.closest('.card-menu-wrapper')) {
      document.querySelectorAll('.card-quick-menu').forEach(m => m.classList.add('hidden'));
    }
  });

  // Items Per Page Selector
  const itemsPerPageSelect = document.getElementById('itemsPerPageSelect');
  if (itemsPerPageSelect) {
    itemsPerPageSelect.addEventListener('change', (e) => {
      const val = e.target.value;
      activeFilters.itemsPerPage = val === 'all' ? 'all' : parseInt(val, 10) || 12;
      activeFilters.currentPage = 1;
      renderItems();
    });
  }

  // Smooth jitter-free scroll elevation for sticky frosted glass header
  const mainHeader = document.getElementById('mainHeader');
  if (mainHeader) {
    let scrollTicking = false;
    let isScrolled = null;

    const updateStickyHeader = () => {
      const scrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
      const shouldBeScrolled = scrollY > 20;

      if (shouldBeScrolled !== isScrolled) {
        isScrolled = shouldBeScrolled;
        if (isScrolled) {
          mainHeader.classList.add('scrolled');
        } else {
          mainHeader.classList.remove('scrolled');
        }
      }
      scrollTicking = false;
    };

    window.addEventListener('scroll', () => {
      if (!scrollTicking) {
        window.requestAnimationFrame(updateStickyHeader);
        scrollTicking = true;
      }
    }, { passive: true });

    // Initial check to preserve consistent elevation on page load or scroll restoration
    updateStickyHeader();
  }
  const filterCourse = document.getElementById('filterCourse');
  if (filterCourse) {
    filterCourse.addEventListener('change', (e) => {
      activeFilters.courseCode = e.target.value;
      updateQuickCourseChipsUI();
      renderItems();
    });
  }

  const filterCategory = document.getElementById('filterCategory');
  if (filterCategory) {
    filterCategory.addEventListener('change', (e) => {
      activeFilters.category = e.target.value;
      updateCategoryPillsUI();
      renderItems();
    });
  }

  const categoryPills = document.querySelectorAll('.category-pill');
  categoryPills.forEach(pill => {
    pill.addEventListener('click', (e) => {
      const selected = e.currentTarget.getAttribute('data-category');
      activeFilters.category = selected;
      activeFilters.currentPage = 1;
      if (filterCategory) filterCategory.value = selected;
      updateCategoryPillsUI();
      renderItems();
    });
  });

  const transactionTabs = document.querySelectorAll('.transaction-tab');
  transactionTabs.forEach(tab => {
    tab.addEventListener('click', (e) => {
      transactionTabs.forEach(t => {
        t.classList.remove('bg-orange-500', 'bg-indigo-600', 'text-white', 'shadow-sm');
        t.classList.add('bg-slate-100', 'text-slate-700');
      });
      const current = e.currentTarget;
      current.classList.remove('bg-slate-100', 'text-slate-700');
      current.classList.add('bg-orange-500', 'text-white', 'shadow-sm');

      activeFilters.transaction = current.getAttribute('data-transaction');
      activeFilters.currentPage = 1;
      renderItems();
    });
  });

  const filterCondition = document.getElementById('filterCondition');
  if (filterCondition) {
    filterCondition.addEventListener('change', (e) => {
      activeFilters.condition = e.target.value;
      activeFilters.currentPage = 1;
      renderItems();
    });
  }

  const sortBy = document.getElementById('sortBy');
  if (sortBy) {
    sortBy.addEventListener('change', (e) => {
      activeFilters.sortBy = e.target.value;
      activeFilters.currentPage = 1;
      renderItems();
    });
  }

  document.getElementById('btnResetFilters')?.addEventListener('click', resetFilters);

  const wishlistNavBtn = document.getElementById('navWishlistBtn');
  if (wishlistNavBtn) {
    wishlistNavBtn.addEventListener('click', () => {
      activeFilters.showWishlistOnly = !activeFilters.showWishlistOnly;
      activeFilters.currentPage = 1;
      updateWishlistNavIndicator();
      if (activeFilters.showWishlistOnly) {
        navigateToView('products');
        showToast(`Showing ${wishlist.size} saved items`, 'info');
      } else {
        renderItems();
      }
    });
  }

  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const mobileMenu = document.getElementById('mobileMenu');
  if (mobileMenuBtn && mobileMenu) {
    mobileMenuBtn.addEventListener('click', () => {
      mobileMenu.classList.toggle('hidden');
    });
  }

  // Open Post Item modal (Auth Guarded)
  const openPostModalBtns = document.querySelectorAll('.open-post-modal-btn');
  const postModal = document.getElementById('postItemModal');
  const closePostModalBtn = document.getElementById('closePostModal');
  const cancelPostModalBtn = document.getElementById('cancelPostModal');

  openPostModalBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      openPostModal();
    });
  });

  if (closePostModalBtn) {
    closePostModalBtn.addEventListener('click', (e) => {
      e.preventDefault();
      closePostModal();
    });
  }

  if (cancelPostModalBtn) {
    cancelPostModalBtn.addEventListener('click', (e) => {
      e.preventDefault();
      closePostModal();
    });
  }

  const postTransactionInputs = document.querySelectorAll('input[name="postTransaction"]');
  postTransactionInputs.forEach(radio => {
    radio.addEventListener('change', updatePostModalFields);
  });

  const postImageUrlInput = document.getElementById('postImageUrl');
  if (postImageUrlInput) {
    postImageUrlInput.addEventListener('input', (e) => {
      updatePostImagePreview(e.target.value.trim());
    });
  }

  document.getElementById('postItemForm')?.addEventListener('submit', handleNewListingSubmit);

  // Global Escape key listener to close all active modals & menus cleanly
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.keyCode === 27) {
      closeSideDrawer();
      closeUtilityModal();
      closePostModal();
      closeDetailsModal();
      closeChatDrawer();
      closeInboxDrawer();
      closeAuthModal();
      closeDashboardModal();
      closeEditListingModal();
      closeRequestModal();
      closeMakeOfferModal();
      closeApprovalModal();
      closeReviewModal();
      closeWantedRequestModal();
      closeReportModal();
      closeAdminPanel();
      if (typeof closeEditProfileModal === 'function') closeEditProfileModal();
      if (typeof closeVerifyEmailOtpModal === 'function') closeVerifyEmailOtpModal();
      document.getElementById('userDropdownMenu')?.classList.add('hidden');
      document.getElementById('searchCategoryPopover')?.classList.add('hidden');
      document.querySelectorAll('.card-quick-menu').forEach(m => m.classList.add('hidden'));
    }
  });

  document.getElementById('closeDetailsModal')?.addEventListener('click', closeDetailsModal);

  // Universal modal backdrop click handler and click isolation for all modal overlays
  const modalConfigs = [
    { id: 'postItemModal', closeFn: closePostModal },
    { id: 'itemDetailsModal', closeFn: closeDetailsModal },
    { id: 'authModal', closeFn: closeAuthModal },
    { id: 'dashboardModal', closeFn: closeDashboardModal },
    { id: 'editListingModal', closeFn: closeEditListingModal },
    { id: 'requestModal', closeFn: closeRequestModal },
    { id: 'makeOfferModal', closeFn: closeMakeOfferModal },
    { id: 'approvalModal', closeFn: closeApprovalModal },
    { id: 'reviewModal', closeFn: closeReviewModal },
    { id: 'wantedRequestModal', closeFn: closeWantedRequestModal },
    { id: 'reportItemModal', closeFn: closeReportModal },
    { id: 'adminPanelModal', closeFn: closeAdminPanel },
    { id: 'editProfileModal', closeFn: () => { if (typeof closeEditProfileModal === 'function') closeEditProfileModal(); } },
    { id: 'verifyEmailOtpModal', closeFn: () => { if (typeof closeVerifyEmailOtpModal === 'function') closeVerifyEmailOtpModal(); } }
  ];

  modalConfigs.forEach(({ id, closeFn }) => {
    const modalEl = document.getElementById(id);
    if (!modalEl) return;

    // Clicking directly on the backdrop (outside dialog card) closes the modal smoothly
    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) {
        e.preventDefault();
        e.stopPropagation();
        closeFn();
      }
    });

    // Prevent clicks inside modal dialog content from bubbling to backdrop or underlying page
    const dialogCard = modalEl.firstElementChild;
    if (dialogCard) {
      dialogCard.addEventListener('click', (e) => {
        e.stopPropagation();
      });
    }
  });

  // Wire all Reset Demo Data buttons across Dashboard, Profile Menu, Footer, and Mobile Drawer
  document.querySelectorAll('.reset-demo-btn, #dashResetDemoBtn, #footerResetDemoBtn, #menuResetDemoBtn').forEach(btn => {
    if (!btn.hasAttribute('onclick')) {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        resetDemoData();
      });
    }
  });
}

function renderCategoryChips() {
  const row = document.getElementById('categoryChipsRow');
  if (!row) return;

  const chipDefinitions = [
    { key: 'All Categories', label: 'All' },
    { key: 'Textbooks', label: 'Textbooks' },
    { key: 'Stationery & Supplies', label: 'Stationery & Supplies' },
    { key: 'Appliances', label: 'Appliances' },
    { key: 'Accessories', label: 'Accessories' },
    { key: 'Electronics', label: 'Electronics' },
    { key: 'Virtual Product', label: 'Virtual Product' },
    { key: 'Food & Snacks', label: 'Food & Snacks' }
  ];

  row.innerHTML = chipDefinitions.map(cat => {
    const count = cat.key === 'All Categories'
      ? items.length
      : items.filter(it => it.category === cat.key).length;
    const isActive = activeFilters.category === cat.key;
    return `
      <button type="button"
              data-category="${cat.key}"
              class="category-pill ${isActive ? 'active' : ''}">
        <span>${cat.label}</span>
        <span class="text-[11px] opacity-80 font-medium">(${count})</span>
      </button>
    `;
  }).join('');

  row.querySelectorAll('.category-pill').forEach(pill => {
    pill.addEventListener('click', (e) => {
      const selected = e.currentTarget.getAttribute('data-category');
      activeFilters.category = selected;
      activeFilters.ribbonMode = 'all';
      activeFilters.currentPage = 1;
      const filterCategory = document.getElementById('filterCategory');
      if (filterCategory) filterCategory.value = selected;
      updateCategoryPillsUI();
      renderItems();
    });
  });
}

function toggleFilterPanel() {
  const panel = document.getElementById('productsFilterSidebar') || document.getElementById('advancedFilterPanel');
  if (!panel) return;
  panel.classList.toggle('hidden');
}

function setViewMode(mode) {
  activeFilters.viewMode = mode === 'list' ? 'list' : 'grid';
  const gridBtn = document.getElementById('viewGridBtn');
  const listBtn = document.getElementById('viewListBtn');
  if (gridBtn && listBtn) {
    if (activeFilters.viewMode === 'grid') {
      gridBtn.className = 'w-7 h-7 rounded-full flex items-center justify-center text-xs bg-orange-500 text-white transition cursor-pointer';
      listBtn.className = 'w-7 h-7 rounded-full flex items-center justify-center text-xs text-slate-500 hover:text-orange-600 transition cursor-pointer';
    } else {
      listBtn.className = 'w-7 h-7 rounded-full flex items-center justify-center text-xs bg-orange-500 text-white transition cursor-pointer';
      gridBtn.className = 'w-7 h-7 rounded-full flex items-center justify-center text-xs text-slate-500 hover:text-orange-600 transition cursor-pointer';
    }
  }
  renderItems();
}

function updateCategoryPillsUI() {
  const pills = document.querySelectorAll('.category-pill');
  pills.forEach(p => {
    const cat = p.getAttribute('data-category');
    if (cat === activeFilters.category) {
      p.classList.add('active');
    } else {
      p.classList.remove('active');
    }
  });
}

function updateWishlistNavIndicator() {
  const btn = document.getElementById('navWishlistBtn');
  if (!btn) return;
  if (activeFilters.showWishlistOnly) {
    btn.classList.add('bg-orange-50', 'text-orange-600');
  } else {
    btn.classList.remove('bg-orange-50', 'text-orange-600');
  }
}

function resetFilters() {
  activeFilters = {
    searchQuery: '',
    courseCode: 'All Courses',
    category: 'All Categories',
    transaction: 'All',
    condition: currentActiveView === 'preowned' ? 'Pre-Owned' : 'All',
    locationArea: 'All',
    minPrice: null,
    maxPrice: null,
    minRating: 0,
    sellerQuery: '',
    ribbonMode: 'all',
    sortBy: 'newest',
    showWishlistOnly: false,
    sellerId: null,
    itemsPerPage: 15,
    currentPage: 1,
    viewMode: activeFilters.viewMode || 'grid'
  };

  const searchInput = document.getElementById('searchInput');
  const headerSearchInput = document.getElementById('headerSearchInput');
  const mobileStickySearchInput = document.getElementById('mobileStickySearchInput');
  const headerClearSearchBtn = document.getElementById('headerClearSearchBtn');
  const mobileClearSearchBtn = document.getElementById('mobileClearSearchBtn');
  const sortBy = document.getElementById('sortBy');
  const perPageSel = document.getElementById('itemsPerPageSelect');
  const ribbonCampus = document.getElementById('ribbonCampusSelect');
  const ribbonCategory = document.getElementById('ribbonCategorySelect');
  const titleEl = document.getElementById('productsViewTitle');

  if (searchInput) searchInput.value = '';
  if (headerSearchInput) headerSearchInput.value = '';
  if (mobileStickySearchInput) mobileStickySearchInput.value = '';
  if (headerClearSearchBtn) headerClearSearchBtn.classList.add('hidden');
  if (mobileClearSearchBtn) mobileClearSearchBtn.classList.add('hidden');
  if (sortBy) sortBy.value = 'newest';
  if (perPageSel) perPageSel.value = '15';
  if (ribbonCampus) ribbonCampus.value = 'All Campus';
  if (ribbonCategory) ribbonCategory.value = 'All Categories';
  if (titleEl) titleEl.textContent = currentActiveView === 'preowned' ? 'Pre-Owned Products' : 'All Products';

  syncSidebarInputsFromFilters();

  const transactionTabs = document.querySelectorAll('.transaction-tab');
  transactionTabs.forEach(tab => {
    if (tab.getAttribute('data-transaction') === 'All') {
      tab.classList.add('bg-orange-500', 'text-white', 'shadow-sm');
      tab.classList.remove('bg-slate-100', 'text-slate-700');
    } else {
      tab.classList.remove('bg-orange-500', 'bg-indigo-600', 'text-white', 'shadow-sm');
      tab.classList.add('bg-slate-100', 'text-slate-700');
    }
  });

  renderCategoryChips();
  updateQuickCourseChipsUI();
  updateWishlistNavIndicator();
  renderItems();
  showToast('Filters reset to all items', 'info');
}

if (typeof window !== 'undefined') {
  window.resetFilters = resetFilters;
}

function getItemCreatedTimestamp(item) {
  if (!item) return 0;
  const raw = item.created_at || item.createdAt;
  if (raw) {
    const parsed = new Date(raw).getTime();
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  const dp = String(item.datePosted || item.postedAt || '').toLowerCase();
  const now = Date.now();
  if (dp.includes('just now')) return now;
  const minMatch = dp.match(/(\d+)\s*m(in)?\s*ago/);
  if (minMatch) return now - Number(minMatch[1]) * 60 * 1000;
  const hrMatch = dp.match(/(\d+)\s*h(our)?s?\s*ago/);
  if (hrMatch) return now - Number(hrMatch[1]) * 3600 * 1000;
  if (dp.includes('today')) return now - 6 * 3600 * 1000;
  const dayMatch = dp.match(/(\d+)\s*d(ay)?s?\s*ago/);
  if (dayMatch) return now - Number(dayMatch[1]) * 86400 * 1000;
  const parsedDp = Date.parse(dp);
  if (!Number.isNaN(parsedDp) && parsedDp > 0) return parsedDp;
  return 0;
}

function getFilteredItems() {
  return items.filter(item => {
    if (activeFilters.showWishlistOnly && !wishlist.has(item.id)) {
      return false;
    }

    if (activeFilters.sellerId) {
      const sellerMatch =
        (item.seller?.authId && String(item.seller.authId) === String(activeFilters.sellerId)) ||
        (item.seller?.studentId && String(item.seller.studentId) === String(activeFilters.sellerId)) ||
        (item.seller?.name && item.seller.name.toLowerCase() === String(activeFilters.sellerId).toLowerCase());
      if (!sellerMatch) return false;
    }

    if (activeFilters.ribbonMode === 'featured' && !(item.isFeatured || item.featured)) {
      return false;
    }
    if (activeFilters.ribbonMode === 'new' && !/^(brand\s*new|new)$/i.test(String(item.condition || '').trim())) {
      return false;
    }
    if (activeFilters.ribbonMode === 'saver') {
      const hasDiscount = item.originalPrice && Number(item.originalPrice) > Number(item.price);
      if (!hasDiscount && Number(item.price || 0) > 500) return false;
    }

    if (activeFilters.locationArea && activeFilters.locationArea !== 'All') {
      const loc = (item.location || '').toLowerCase();
      if (!loc.includes(activeFilters.locationArea.toLowerCase())) {
        return false;
      }
    }

    if (activeFilters.minPrice !== null && !Number.isNaN(activeFilters.minPrice)) {
      if (Number(item.price || 0) < activeFilters.minPrice) return false;
    }
    if (activeFilters.maxPrice !== null && !Number.isNaN(activeFilters.maxPrice)) {
      if (Number(item.price || 0) > activeFilters.maxPrice) return false;
    }

    if (activeFilters.minRating && Number(activeFilters.minRating) > 0) {
      const rating = Number(item.seller?.rating || 5.0);
      if (rating < Number(activeFilters.minRating)) return false;
    }

    if (activeFilters.sellerQuery) {
      const sq = activeFilters.sellerQuery.toLowerCase();
      const sName = (item.seller?.name || '').toLowerCase();
      const tTitle = (item.title || '').toLowerCase();
      if (!sName.includes(sq) && !tTitle.includes(sq)) return false;
    }

    if (activeFilters.searchQuery) {
      const normalizedQuery = activeFilters.searchQuery.trim().toLowerCase().replace(/\s+/g, ' ');
      const tokens = normalizedQuery.split(' ').filter(Boolean);
      const course = String(item.courseCode || item.course_code || '').toLowerCase();
      const courseCompact = course.replace(/[-\s]+/g, '');
      const haystack = [
        item.title || '',
        item.description || '',
        item.category || '',
        course,
        courseCompact,
        item.seller?.name || item.seller_name || '',
        item.location || item.campus_location || ''
      ].join(' ').toLowerCase().replace(/\s+/g, ' ');

      const allMatch = tokens.every(tok => {
        const tokCompact = tok.replace(/-/g, '');
        return haystack.includes(tok) || (tokCompact.length >= 2 && courseCompact.includes(tokCompact));
      });
      if (!allMatch) return false;
    }

    if (activeFilters.courseCode !== 'All Courses') {
      if (normalizeCourseCodeLabel(item.courseCode).toLowerCase() !== normalizeCourseCodeLabel(activeFilters.courseCode).toLowerCase()) {
        return false;
      }
    }

    if (activeFilters.category !== 'All Categories') {
      if (item.category !== activeFilters.category) {
        return false;
      }
    }

    if (activeFilters.transaction !== 'All') {
      if ((item.transaction || '').toLowerCase() !== activeFilters.transaction.toLowerCase()) {
        return false;
      }
    }

    if (activeFilters.condition !== 'All') {
      if (activeFilters.condition === 'Pre-Owned') {
        if ((item.condition || '').toLowerCase() === 'brand new') return false;
      } else if ((item.condition || '').toLowerCase() !== activeFilters.condition.toLowerCase()) {
        return false;
      }
    }

    return true;
  }).sort((a, b) => {
    if (activeFilters.sortBy === 'price-asc') {
      return (a.price || 0) - (b.price || 0);
    } else if (activeFilters.sortBy === 'price-desc') {
      return (b.price || 0) - (a.price || 0);
    } else if (activeFilters.sortBy === 'newest') {
      const tsA = getItemCreatedTimestamp(a);
      const tsB = getItemCreatedTimestamp(b);
      if (tsB !== tsA) return tsB - tsA;
      const numA = parseInt(String(a.id || '').replace(/\D/g, ''), 10) || 0;
      const numB = parseInt(String(b.id || '').replace(/\D/g, ''), 10) || 0;
      return numB - numA;
    }
    return ((b.isFeatured || b.featured) ? 1 : 0) - ((a.isFeatured || a.featured) ? 1 : 0);
  });
}

function goToPage(page) {
  activeFilters.currentPage = page;
  renderItems();
  document.getElementById('marketplace')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function attachCardInteractiveListeners(container) {
  if (!container) return;

  container.querySelectorAll('.wishlist-toggle-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const itemId = btn.getAttribute('data-id');
      toggleWishlist(itemId, btn);
    });
  });

  container.querySelectorAll('.card-menu-toggle').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetId = btn.getAttribute('data-menu-id');
      document.querySelectorAll('.card-quick-menu').forEach(m => {
        if (m.id !== targetId) m.classList.add('hidden');
      });
      document.getElementById(targetId)?.classList.toggle('hidden');
    });
  });
}

function renderHomeSections() {
  const featuredGrid = document.getElementById('homeFeaturedGrid');
  const newGrid = document.getElementById('homeNewGrid');
  const featuredIds = new Set();

  if (featuredGrid) {
    const available = items.filter(it => !isItemCompletedStatus(it.status));
    const pool = available.length >= 5 ? available : items;
    const featuredItems = [
      ...pool.filter(it => it.isFeatured || it.featured),
      ...pool.filter(it => !(it.isFeatured || it.featured))
    ].slice(0, 5);

    featuredItems.forEach(it => featuredIds.add(String(it.id)));

    const viewAllCard = `
      <div onclick="applyQuickRibbonFilter('featured')"
           class="view-all-dashed-card rounded-2xl border-2 border-dashed border-orange-200 hover:border-orange-400 bg-orange-50/40 hover:bg-orange-50 p-4 flex flex-col items-center justify-center text-center gap-2.5 cursor-pointer transition group min-h-[210px]">
        <div class="w-11 h-11 rounded-full bg-orange-100 text-orange-600 group-hover:bg-orange-500 group-hover:text-white flex items-center justify-center transition">
          <i class="fa-solid fa-arrow-right text-sm"></i>
        </div>
        <div>
          <p class="text-xs font-extrabold text-slate-900">View All</p>
          <p class="text-[11px] text-slate-500 mt-0.5 leading-snug">Browse all featured products</p>
        </div>
      </div>
    `;

    featuredGrid.innerHTML = featuredItems.map(item => generateCardHtml(item, 'feat')).join('') + viewAllCard;
    attachCardInteractiveListeners(featuredGrid);
  }

  if (newGrid) {
    const sortedNewest = [...items]
      .filter(it => !featuredIds.has(String(it.id)))
      .sort((a, b) => getItemCreatedTimestamp(b) - getItemCreatedTimestamp(a));
    const isBrandNewCond = it => /^(brand\s*new|new)$/i.test(String(it.condition || '').trim());
    const newPool = [
      ...sortedNewest.filter(isBrandNewCond),
      ...sortedNewest.filter(it => !isBrandNewCond(it))
    ];
    const seen = new Set();
    const newItems = [];
    for (const it of newPool) {
      if (!seen.has(String(it.id))) {
        seen.add(String(it.id));
        newItems.push(it);
      }
      if (newItems.length >= 6) break;
    }

    newGrid.innerHTML = newItems.map(item => generateCardHtml(item, 'new')).join('');
    attachCardInteractiveListeners(newGrid);
  }
}

function setVirtualCategoryFilter(cat) {
  virtualCategoryFilter = cat || 'All';
  document.querySelectorAll('.virtual-cat-pill').forEach(btn => {
    const val = btn.getAttribute('data-virtual-cat');
    if (val === virtualCategoryFilter) {
      btn.className = 'virtual-cat-pill active px-3.5 py-1.5 rounded-full bg-orange-500 text-white text-xs font-semibold shrink-0 transition cursor-pointer';
    } else {
      btn.className = 'virtual-cat-pill px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-orange-300 text-xs font-semibold shrink-0 transition cursor-pointer';
    }
  });
  renderVirtualProducts();
}

function getVirtualItemSubcategory(it) {
  if (it.virtualCategory) return it.virtualCategory;
  const txt = `${it.title || ''} ${it.category || ''} ${it.description || ''}`.toLowerCase();
  if (/exam|question|formula|midterm|past/.test(txt)) return 'Exam Banks';
  if (/software|template|code|python|matlab|app|subscription/.test(txt)) return 'Software & Tools';
  if (/tutor|session|mentoring|design/.test(txt)) return 'Tutoring & Services';
  return 'Study Notes & PDFs';
}

function renderVirtualProducts() {
  const virtualGrid = document.getElementById('virtualItemsGrid');
  if (!virtualGrid) return;

  let virtualItems = items.filter(it => isDigitalVirtualItem(it));

  if (virtualCategoryFilter && virtualCategoryFilter !== 'All') {
    virtualItems = virtualItems.filter(it => getVirtualItemSubcategory(it) === virtualCategoryFilter);
  }

  if (virtualItems.length === 0) {
    virtualGrid.innerHTML = `
      <div class="col-span-full py-14 px-6 text-center bg-white rounded-2xl border border-dashed border-slate-200">
        <div class="w-12 h-12 mx-auto mb-3 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center text-lg">
          <i class="fa-solid fa-globe"></i>
        </div>
        <h3 class="text-sm font-bold text-slate-900 mb-1">No Virtual Products Match</h3>
        <p class="text-xs text-slate-500 mb-4">Try another digital category or list study notes, exam banks, or software templates.</p>
        <div class="flex flex-wrap items-center justify-center gap-2">
          ${virtualCategoryFilter !== 'All' ? `<button type="button" onclick="setVirtualCategoryFilter('All')" class="px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">Show All Digital</button>` : ''}
          <button type="button" onclick="openPostModal()" class="px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer">
            + Add Virtual Product
          </button>
        </div>
      </div>
    `;
    return;
  }

  virtualGrid.innerHTML = virtualItems.map(item => generateCardHtml(item, 'virt')).join('');
  attachCardInteractiveListeners(virtualGrid);
}

/**
 * Render items into the 5-col desktop / 2-col mobile grid (or List view) with pagination
 */
function renderItems() {
  renderHomeSections();
  renderVirtualProducts();

  const container = document.getElementById('itemsGrid');
  const countDisplay = document.getElementById('resultsCount');
  const activeFiltersContainer = document.getElementById('activeFilterPills');
  const paginationContainer = document.getElementById('paginationControls');
  const filterCountBadge = document.getElementById('activeFilterCountBadge');
  if (!container) return;

  renderCategoryChips();

  // Apply layout class (Grid: 2-col mobile, 5-col desktop | List: 1-col horizontal)
  if (activeFilters.viewMode === 'list') {
    container.className = 'list-view';
  } else {
    container.className = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5';
  }

  const filtered = getFilteredItems();

  if (countDisplay) {
    countDisplay.textContent = `${filtered.length} item${filtered.length === 1 ? '' : 's'} available`;
  }

  const badges = [];
  if (activeFilters.searchQuery) badges.push(`"${activeFilters.searchQuery}"`);
  if (activeFilters.courseCode !== 'All Courses') badges.push(activeFilters.courseCode);
  if (activeFilters.category !== 'All Categories') badges.push(activeFilters.category);
  if (activeFilters.transaction !== 'All') badges.push(activeFilters.transaction);
  if (activeFilters.condition !== 'All') badges.push(activeFilters.condition);
  if (activeFilters.locationArea !== 'All') badges.push(activeFilters.locationArea);
  if (activeFilters.minPrice !== null || activeFilters.maxPrice !== null) badges.push('Price range');
  if (activeFilters.minRating > 0) badges.push(`${activeFilters.minRating}★+`);
  if (activeFilters.sellerQuery) badges.push(`"${activeFilters.sellerQuery}"`);
  if (activeFilters.ribbonMode !== 'all') badges.push(activeFilters.ribbonMode);
  if (activeFilters.sellerId) badges.push('Seller filter');
  if (activeFilters.showWishlistOnly) badges.push('Wishlist');

  if (filterCountBadge) {
    const advancedCount = badges.length;
    if (advancedCount > 0) {
      filterCountBadge.textContent = advancedCount;
      filterCountBadge.classList.remove('hidden');
    } else {
      filterCountBadge.classList.add('hidden');
    }
  }

  if (activeFiltersContainer) {
    if (badges.length > 0) {
      activeFiltersContainer.innerHTML = `
        <div class="flex items-center flex-wrap gap-1.5 py-1">
          <span class="text-xs text-slate-500 font-medium mr-1">Active:</span>
          ${badges.map(b => `
            <span class="inline-flex items-center text-xs bg-orange-50 text-orange-700 px-3 py-0.5 rounded-full border border-orange-100 font-medium">
              ${escapeHtml(b)}
            </span>
          `).join('')}
          <button type="button" onclick="resetFilters()" class="text-xs text-orange-600 hover:underline font-semibold ml-1 cursor-pointer">
            Clear all
          </button>
        </div>
      `;
    } else {
      activeFiltersContainer.innerHTML = '';
    }
  }

  if (filtered.length === 0) {
    if (paginationContainer) paginationContainer.classList.add('hidden');
    const isSearchQuery = Boolean(activeFilters.searchQuery && activeFilters.searchQuery.trim().length > 0);
    container.innerHTML = `
      <div class="col-span-full py-16 px-6 text-center bg-white rounded-3xl border border-slate-100 shadow-xs max-w-lg mx-auto my-6 animate-pop">
        <div class="w-14 h-14 mx-auto mb-4 bg-orange-50 text-orange-500 rounded-2xl flex items-center justify-center text-xl">
          <i class="fa-solid fa-magnifying-glass"></i>
        </div>
        <h3 class="text-base font-bold text-slate-900 mb-1.5">
          ${isSearchQuery ? 'No items found for this search' : 'No matching items'}
        </h3>
        <p class="text-xs text-slate-500 mb-5">
          Try clearing your active filters or search with another keyword or course code.
        </p>
        <div class="flex flex-wrap items-center justify-center gap-2.5">
          <button type="button" onclick="resetFilters()" class="px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer">
            Reset Filters
          </button>
          <button type="button" onclick="openPostModal()" class="px-4 py-2 rounded-full bg-white border border-slate-200 hover:border-orange-300 text-slate-700 text-xs font-semibold cursor-pointer">
            + Add Item
          </button>
        </div>
      </div>
    `;
    return;
  }

  // Pagination slice
  let pageItems = filtered;
  const perPage = activeFilters.itemsPerPage;
  if (perPage !== 'all' && typeof perPage === 'number' && perPage > 0) {
    const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
    if (activeFilters.currentPage > totalPages) activeFilters.currentPage = totalPages;
    const startIdx = (activeFilters.currentPage - 1) * perPage;
    pageItems = filtered.slice(startIdx, startIdx + perPage);

    if (paginationContainer) {
      if (totalPages > 1) {
        paginationContainer.classList.remove('hidden');
        let pageHtml = '';
        for (let p = 1; p <= totalPages; p++) {
          pageHtml += `
            <button type="button" onclick="goToPage(${p})" class="w-8 h-8 rounded-full text-xs font-semibold transition cursor-pointer ${
              p === activeFilters.currentPage
                ? 'bg-orange-500 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:border-orange-300'
            }">${p}</button>
          `;
        }
        paginationContainer.innerHTML = pageHtml;
      } else {
        paginationContainer.classList.add('hidden');
      }
    }
  } else if (paginationContainer) {
    paginationContainer.classList.add('hidden');
  }

  container.innerHTML = pageItems.map(item => generateCardHtml(item, 'main')).join('');
  attachCardInteractiveListeners(container);
}

/**
 * Compact UniGo-Inspired Marketplace Product Card (Grid & List compatible)
 */
function generateCardHtml(item, scopePrefix = 'main') {
  const isWishlisted = wishlist.has(item.id);
  const shortLocation = (item.location || 'NUB Ashkona').split(',')[0];
  const menuDomId = `cardMenu-${scopePrefix}-${item.id}`;

  // Bold Price / Free Display
  let displayPrice = item.priceLabel || '৳0';
  if (item.transaction === 'Sell' && (Number(item.price) === 0 || String(item.priceLabel).toUpperCase() === 'FREE')) {
    displayPrice = 'FREE';
  } else if (item.transaction === 'Exchange') {
    displayPrice = 'SWAP';
  }

  const isCompleted = isItemCompletedStatus(item.status);
  const rawCondition = String(item.condition || '').trim();
  const isBrandNew = /^(brand\s*new|new)$/i.test(rawCondition);
  const showNewBadge = !isCompleted && isBrandNew;
  const topLeftBadgeHtml = isCompleted
    ? ''
    : (showNewBadge
        ? `<span class="inline-block px-2 py-0.5 rounded-md bg-emerald-500 text-white text-[9px] font-extrabold uppercase tracking-wide shadow-xs">NEW</span>`
        : (rawCondition ? `<span class="inline-block px-2 py-0.5 rounded-md bg-white/90 text-slate-700 border border-slate-200/80 text-[9px] font-bold shadow-xs">${escapeHtml(rawCondition)}</span>` : ''));
  const hasOriginalPrice = item.originalPrice && Number(item.originalPrice) > Number(item.price || 0);

  // Micro Status Tag
  let tagText = 'FOR SALE';
  let tagStyle = 'bg-emerald-50 text-emerald-700';
  if (isCompleted) {
    tagText = String(item.status || 'SOLD').toUpperCase();
    tagStyle = 'bg-slate-200 text-slate-700';
  } else if (isDigitalVirtualItem(item)) {
    tagText = displayPrice === 'FREE' ? 'FREE • DIGITAL' : 'Digital • Free Delivery';
    tagStyle = 'bg-teal-50 text-teal-700';
  } else if (item.transaction === 'Borrow') {
    tagText = 'BORROW';
    tagStyle = 'bg-purple-50 text-purple-700';
  } else if (item.transaction === 'Exchange') {
    tagText = 'EXCHANGE';
    tagStyle = 'bg-sky-50 text-sky-700';
  } else if (displayPrice === 'FREE') {
    tagText = 'FREE';
    tagStyle = 'bg-orange-50 text-orange-700';
  }

  const quickActionLabel = item.transaction === 'Sell' ? 'Make Offer' : (item.transaction === 'Borrow' ? 'Request Borrow' : 'Propose Swap');
  const quickActionFn = item.transaction === 'Sell'
    ? `openMakeOfferModal('${item.id}')`
    : `startTransactionChat('${item.id}', '${item.transaction}')`;
  const cardImg = sanitizeSeedItemImage(item.image_url || item.image, item.title, item.category);

  return `
    <article class="item-card ${isCompleted ? 'item-card-sold opacity-80' : ''} bg-white rounded-2xl border border-slate-100 overflow-hidden flex flex-col justify-between group cursor-pointer relative shadow-xs hover:shadow-md transition" onclick="openDetailsModal('${item.id}')">
      <!-- Aspect-Ratio Locked Image Preview -->
      <div class="item-card-media relative w-full aspect-[4/3] bg-slate-100 overflow-hidden shrink-0 rounded-t-2xl">
        <img src="${cardImg}"
             alt="${escapeHtml(item.title)}"
             class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
             loading="lazy"
             onerror="handleItemImageError(this, '${item.category || ''}')" />
        ${isCompleted ? `<div class="pointer-events-none absolute inset-0 bg-slate-900/40 flex items-center justify-center"><span class="px-3 py-1 rounded-full bg-slate-900/90 text-white text-[10px] font-extrabold uppercase tracking-wider shadow-md border border-white/20">${item.status === 'Completed' ? 'Completed' : 'Sold'}</span></div>` : ''}

        <!-- Top Controls: Condition / NEW Pill + Wishlist Heart + 3-Dot Quick Menu -->
        <div class="absolute top-2 left-2 right-2 flex items-start justify-between pointer-events-none">
          <div>
            ${topLeftBadgeHtml}
          </div>

          <div class="flex items-center gap-1 pointer-events-auto">
            <button type="button"
                    data-id="${item.id}"
                    aria-label="Save to wishlist"
                    class="wishlist-toggle-btn w-7 h-7 rounded-full bg-white/90 hover:bg-white shadow-xs flex items-center justify-center transition cursor-pointer ${isWishlisted ? 'text-rose-500' : 'text-slate-500'}"
                    title="${isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}">
              <i class="${isWishlisted ? 'fa-solid fa-heart text-rose-500' : 'fa-regular fa-heart'} text-[11px]"></i>
            </button>

            <div class="relative card-menu-wrapper">
              <button type="button"
                      data-menu-id="${menuDomId}"
                      aria-label="Quick actions"
                      class="card-menu-toggle w-7 h-7 rounded-full bg-white/90 hover:bg-white text-slate-600 shadow-xs flex items-center justify-center transition cursor-pointer">
                <i class="fa-solid fa-ellipsis text-[11px]"></i>
              </button>
              <div id="${menuDomId}"
                   onclick="event.stopPropagation();"
                   class="card-quick-menu hidden absolute right-0 mt-1.5 w-40 bg-white rounded-2xl shadow-xl border border-slate-100 py-1.5 z-30 text-xs">
                <button type="button" onclick="document.getElementById('${menuDomId}').classList.add('hidden'); openDetailsModal('${item.id}');" class="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-orange-50 hover:text-orange-600 font-medium cursor-pointer">View Details</button>
                ${!isCompleted ? `<button type="button" onclick="document.getElementById('${menuDomId}').classList.add('hidden'); ${quickActionFn};" class="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-orange-50 hover:text-orange-600 font-medium cursor-pointer">${quickActionLabel}</button>` : ''}
                <button type="button" onclick="document.getElementById('${menuDomId}').classList.add('hidden'); filterByCourseTag('${item.courseCode}');" class="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-orange-50 hover:text-orange-600 font-medium cursor-pointer">Course: ${item.courseCode || 'General'}</button>
                <button type="button" onclick="document.getElementById('${menuDomId}').classList.add('hidden'); openReportModal('${item.id}');" class="w-full text-left px-3 py-1.5 text-rose-600 hover:bg-rose-50 font-medium cursor-pointer flex items-center gap-1.5 border-t border-slate-100 mt-1 pt-2"><i class="fa-regular fa-flag text-[10px]"></i><span>Report Item</span></button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Compact Clean Bottom Panel -->
      <div class="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
        <div class="space-y-1">
          <h3 class="text-xs font-semibold text-slate-800 leading-snug line-clamp-2 group-hover:text-orange-600 transition-colors" title="${escapeHtml(item.title)}">
            ${escapeHtml(item.title)}
          </h3>
          <div class="flex items-baseline gap-1.5 flex-wrap">
            <span class="text-sm font-extrabold tracking-tight ${displayPrice === 'FREE' ? 'text-emerald-600' : 'text-orange-500'}">${displayPrice}</span>
            ${hasOriginalPrice ? `<span class="text-[11px] text-slate-400 line-through">৳${item.originalPrice}</span>` : ''}
          </div>
          <div class="flex items-center gap-1 min-w-0">
            <p class="text-[11px] text-slate-400 truncate">${escapeHtml(item.seller?.name || 'CampusKart Member')}</p>
            ${isAccountVerifiedStudent(item.seller)
              ? `<i class="fa-solid fa-circle-check text-emerald-500 text-[10px] shrink-0" title="Verified Student"></i>`
              : `<span class="text-[9px] font-medium text-slate-400 bg-slate-100 px-1.5 py-0.2 rounded-full shrink-0" title="Community Member">Member</span>`
            }
          </div>
        </div>

        <div class="pt-1 flex items-center justify-between gap-1.5 text-[10px] text-slate-400 border-t border-slate-50">
          <span class="truncate flex items-center gap-1 min-w-0">
            <i class="fa-solid fa-location-dot text-orange-400 text-[9px] shrink-0"></i>
            <span class="truncate">${escapeHtml(shortLocation)}</span>
          </span>
          <span class="px-1.5 py-0.5 rounded-md text-[9px] font-bold shrink-0 ${tagStyle}">${tagText}</span>
        </div>
      </div>
    </article>
  `;
}

/**
 * Load safe public seller profiles from Supabase get_public_sellers() RPC
 */
async function loadPublicSellers() {
  const client = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
  if (!client || typeof client.rpc !== 'function') return [];

  try {
    const { data, error } = await client.rpc('get_public_sellers');
    if (error) {
      console.warn('get_public_sellers RPC notice:', error.message);
      return [];
    }

    cloudPublicSellers = Array.isArray(data)
      ? data
          .filter(row => row && row.id && String(row.full_name || '').trim().length > 0)
          .map(row => ({
            id: String(row.id),
            authId: String(row.id),
            name: String(row.full_name).trim(),
            department: (row.department || '').trim() || (row.is_verified ? 'NUB Student' : 'Community Member'),
            semester: row.semester || null,
            verified: Boolean(row.is_verified),
            studentId: row.masked_student_id || null,
            maskedStudentId: row.masked_student_id || null,
            createdAt: row.created_at || null
          }))
      : [];

    renderSellersSection();
    return cloudPublicSellers;
  } catch (err) {
    console.warn('loadPublicSellers error:', err?.message || err);
    return [];
  }
}

let sellersVisibleLimit = 8;

function loadMoreSellers() {
  sellersVisibleLimit += 8;
  renderSellersSection();
}

function resetSellersLimit() {
  sellersVisibleLimit = 8;
  renderSellersSection();
}

/**
 * Render Modular Verified Sellers Grid (#sellersGrid)
 */
function renderSellersSection() {
  const grid = document.getElementById('sellersGrid');
  const countBadge = document.getElementById('sellersCountBadge');
  const paginationWrap = document.getElementById('sellersPaginationWrap');
  if (!grid) return;

  const sellerMap = new Map();

  const resolveSellerDedupeKey = (candidate) => {
    const authId = (candidate.authId && isValidUuidValue(String(candidate.authId))) ? String(candidate.authId).trim() : '';
    if (authId) return `uuid:${authId}`;
    const nameKey = String(candidate.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (nameKey) return `name:${nameKey}`;
    const sid = String(candidate.studentId || '').trim();
    if (sid) return `sid:${sid.slice(-4)}`;
    return null;
  };

  const upsertSellerEntry = (rawEntry) => {
    const key = resolveSellerDedupeKey(rawEntry);
    if (!key) return;
    if (!sellerMap.has(key)) {
      sellerMap.set(key, {
        studentId: rawEntry.studentId ? maskStudentId(rawEntry.studentId) : null,
        authId: rawEntry.authId || null,
        name: rawEntry.name,
        avatar: rawEntry.avatar || '',
        department: rawEntry.department || (rawEntry.verified ? 'NUB Student' : 'Community Member'),
        verified: Boolean(rawEntry.verified),
        rating: rawEntry.rating || 5.0,
        activeListings: 0,
        firstItemId: rawEntry.firstItemId || null
      });
    } else {
      const existing = sellerMap.get(key);
      if (rawEntry.verified) existing.verified = true;
      if (!existing.authId && rawEntry.authId) existing.authId = rawEntry.authId;
      if (!existing.avatar && rawEntry.avatar) existing.avatar = rawEntry.avatar;
      if (!existing.studentId && rawEntry.studentId) existing.studentId = maskStudentId(rawEntry.studentId);
      if (!existing.firstItemId && rawEntry.firstItemId) existing.firstItemId = rawEntry.firstItemId;
      if (rawEntry.department && (!existing.department || existing.department === 'NUB Student' || existing.department === 'Community Member')) {
        existing.department = rawEntry.department;
      }
    }
    return sellerMap.get(key);
  };

  // Aggregate from active items first so listing counts & first item link are exact
  items.forEach(item => {
    const s = item.seller;
    if (!s || !s.name) return;
    const isVerified = isAccountVerifiedStudent(s);
    const entry = upsertSellerEntry({
      studentId: s.studentId || null,
      authId: s.authId || null,
      name: s.name,
      avatar: s.avatar || '',
      department: s.department || s.major || (isVerified ? 'NUB Student' : 'Community Member'),
      verified: isVerified,
      rating: s.rating || 5.0,
      firstItemId: item.id
    });
    if (entry && item.status !== 'Sold') {
      entry.activeListings += 1;
    }
  });

  // Merge safe public seller profiles fetched via get_public_sellers() RPC
  if (Array.isArray(cloudPublicSellers)) {
    cloudPublicSellers.forEach(u => {
      if (!u || !u.name) return;
      upsertSellerEntry({
        studentId: u.maskedStudentId || null,
        authId: u.authId || u.id || null,
        name: u.name,
        avatar: '',
        department: u.department || (u.verified ? 'NUB Student' : 'Community Member'),
        verified: Boolean(u.verified),
        rating: 4.9,
        firstItemId: null
      });
    });
  }

  // Include seed campus sellers (display up to sellersVisibleLimit with Load More Sellers pagination)
  const pool = typeof INITIAL_USERS !== 'undefined' ? INITIAL_USERS : [];
  pool.forEach(u => {
    if (!u || !u.name) return;
    upsertSellerEntry({
      studentId: u.studentId || null,
      authId: null,
      name: u.name,
      avatar: u.avatar || '',
      department: u.department || 'Computer Science & Engineering (CSE)',
      verified: isAccountVerifiedStudent(u),
      rating: 4.9,
      firstItemId: null
    });
  });

  const allSellers = Array.from(sellerMap.values())
    .sort((a, b) => {
      if (b.activeListings !== a.activeListings) return b.activeListings - a.activeListings;
      return Number(b.verified) - Number(a.verified);
    });

  const sellers = allSellers.slice(0, sellersVisibleLimit);

  if (countBadge) {
    const displayedVerifiedCount = sellers.filter(s => s.verified).length;
    const totalVerifiedCount = allSellers.filter(s => s.verified).length;
    if (allSellers.length > sellers.length) {
      countBadge.textContent = `Showing ${sellers.length} of ${allSellers.length} Sellers (${displayedVerifiedCount} Verified)`;
    } else {
      countBadge.textContent = `${allSellers.length} Seller${allSellers.length === 1 ? '' : 's'} (${totalVerifiedCount} Verified)`;
    }
  }

  if (paginationWrap) {
    if (allSellers.length > sellers.length) {
      const remaining = allSellers.length - sellers.length;
      paginationWrap.innerHTML = `
        <button type="button"
                id="loadMoreSellersBtn"
                onclick="loadMoreSellers()"
                class="px-5 py-2.5 rounded-full bg-white hover:bg-orange-50 text-slate-800 hover:text-orange-600 border border-slate-200 hover:border-orange-300 text-xs font-semibold shadow-xs transition inline-flex items-center gap-2 cursor-pointer">
          <span>Load More Sellers (+${remaining})</span>
          <i class="fa-solid fa-chevron-down text-[10px]"></i>
        </button>
      `;
    } else if (allSellers.length > 8 && sellersVisibleLimit > 8) {
      paginationWrap.innerHTML = `
        <button type="button"
                onclick="resetSellersLimit()"
                class="px-5 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition inline-flex items-center gap-2 cursor-pointer">
          <span>Show Fewer Sellers</span>
          <i class="fa-solid fa-chevron-up text-[10px]"></i>
        </button>
      `;
    } else {
      paginationWrap.innerHTML = '';
    }
  }

  grid.innerHTML = sellers.map(seller => {
    const initials = getStudentInitials(seller.name);
    const shortDept = (seller.department || (seller.verified ? 'CSE' : 'Community Member')).replace(/Computer Science & Engineering \(CSE\)/i, 'CSE • NUB Ashkona');
    const avatarSrc = seller.avatar ? safeAvatarUrl(seller.avatar, seller.name) : '';
    const filterKey = seller.authId || seller.name;
    const contactKey = seller.authId || seller.name || '';

    return `
      <div class="seller-card surface-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-orange-200 transition">
        <div class="flex items-start gap-3.5">
          <div class="relative w-12 h-12 rounded-full shrink-0 bg-orange-50 text-orange-700 font-bold text-sm flex items-center justify-center overflow-hidden ring-2 ring-orange-100">
            ${avatarSrc
              ? `<img src="${avatarSrc}" alt="${escapeHtml(seller.name)}" class="w-full h-full object-cover" onerror="this.remove();" />`
              : `<span>${initials}</span>`
            }
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <h3 class="seller-name text-sm font-bold text-slate-900 truncate">${escapeHtml(seller.name)}</h3>
              ${seller.verified
                ? `<span class="verified-pulse-badge text-emerald-500 shrink-0" title="Verified Student"><i class="fa-solid fa-circle-check text-[11px]"></i></span>`
                : `<span class="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[9px] font-semibold shrink-0">Community Member</span>`
              }
            </div>
            <p class="seller-meta text-xs text-slate-500 truncate mt-0.5">${escapeHtml(shortDept)}</p>
            <div class="badge mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-700 text-[11px] font-semibold">
              <span>${seller.activeListings} Active Listing${seller.activeListings === 1 ? '' : 's'}</span>
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2 pt-3 border-t border-slate-100">
          <button type="button"
                  onclick="filterBySeller('${String(filterKey).replace(/'/g, "\\'")}', '${seller.name.replace(/'/g, "\\'")}')"
                  class="flex-1 py-2 px-3 rounded-full bg-slate-50 hover:bg-orange-50 text-slate-700 hover:text-orange-600 text-xs font-semibold transition cursor-pointer">
            View Items
          </button>
          <button type="button"
                  onclick="contactSellerFromDirectory('${String(contactKey).replace(/'/g, "\\'")}', '${seller.firstItemId || ''}')"
                  class="py-2 px-3.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer">
            <i class="fa-regular fa-comment-dots text-[11px]"></i>
            <span>Chat</span>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function filterBySeller(studentId, sellerName) {
  activeFilters.sellerId = studentId;
  activeFilters.currentPage = 1;
  navigateToView('products');
  showToast(`Showing listings from ${sellerName}`, 'info');
}

function contactSellerFromDirectory(sellerKey, firstItemId) {
  if (firstItemId) {
    openChatDrawer(firstItemId);
    return;
  }
  const sellerItem = items.find(it =>
    (it.seller?.authId && String(it.seller.authId) === String(sellerKey)) ||
    (it.seller?.studentId && String(it.seller.studentId) === String(sellerKey)) ||
    (it.seller?.name && it.seller.name.toLowerCase() === String(sellerKey).toLowerCase())
  );
  if (sellerItem) {
    openChatDrawer(sellerItem.id);
  } else {
    showToast('This student has no active listings to chat about yet.', 'info');
  }
}

function toggleWishlist(itemId, btnElement) {
  if (wishlist.has(itemId)) {
    wishlist.delete(itemId);
    showToast('Removed from your saved items', 'info');
  } else {
    wishlist.add(itemId);
    showToast('Added to your campus wishlist! ❤️', 'success');
  }

  saveWishlistToStorage();
  updateWishlistCount();

  if (activeFilters.showWishlistOnly) {
    renderItems();
  } else {
    const icon = btnElement.querySelector('i');
    if (wishlist.has(itemId)) {
      btnElement.classList.add('text-rose-500');
      icon.className = 'fa-solid fa-heart text-rose-500 text-sm heart-bounce';
    } else {
      btnElement.classList.remove('text-rose-500');
      icon.className = 'fa-regular fa-heart text-sm';
    }
  }
}

function updateWishlistCount() {
  const countBadge = document.getElementById('navWishlistCount');
  const mobileBadge = document.getElementById('mobileWishlistCount');
  [countBadge, mobileBadge].forEach(badge => {
    if (badge) {
      badge.textContent = wishlist.size;
      if (wishlist.size > 0) {
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }
  });
}

/**
 * Helper to mask student ID for public privacy while confirming genuine NUB student identity
 * e.g., 202110045 -> ****0045
 */
function maskStudentId(id) {
  if (!id) return 'Verified Student';
  const str = String(id).trim();
  if (!str) return 'Verified Student';
  if (str.startsWith('****')) return str;
  if (str.length <= 4) return '****';
  return '****' + str.slice(-4);
}

function formatVisibleStudentId(id, isOwnerOrAdmin = false) {
  if (!id) return '';
  const str = String(id).trim();
  if (!str) return '';
  return isOwnerOrAdmin ? str : maskStudentId(str);
}

/**
 * Helper to render 1-5 star icons
 */
function renderStarRating(rating = 5.0) {
  const numeric = typeof rating === 'number' ? rating : parseFloat(rating) || 5.0;
  const fullStars = Math.floor(numeric);
  const hasHalf = (numeric - fullStars) >= 0.5;
  let html = '';
  for (let i = 1; i <= 5; i++) {
    if (i <= fullStars) {
      html += '<i class="fa-solid fa-star text-amber-400"></i>';
    } else if (i === fullStars + 1 && hasHalf) {
      html += '<i class="fa-solid fa-star-half-stroke text-amber-400"></i>';
    } else {
      html += '<i class="fa-regular fa-star text-slate-300"></i>';
    }
  }
  return html;
}

/**
 * Start a Borrow or Swap chat thread in #chatDrawer with a pre-filled proposal
 */
function startTransactionChat(itemId, mode = 'Borrow') {
  const item = items.find(i => String(i.id) === String(itemId));
  if (!item) {
    showToast('Listing not found.', 'warning');
    return;
  }

  if (!currentUser) {
    pendingAuthAction = () => startTransactionChat(item.id, mode);
    openAuthModal('login', `Please sign in to ${mode === 'Exchange' ? 'propose a swap' : 'request a borrow'} with ${item.seller?.name || 'the seller'}.`);
    return;
  }

  if (isListingOwner(item, currentUser)) {
    showToast({
      title: 'Action Not Allowed',
      message: `You cannot ${mode === 'Exchange' ? 'swap with' : 'borrow'} your own listing!`,
      type: 'warning'
    });
    return;
  }

  const firstSeller = (item.seller?.name || 'there').split(' ')[0];
  const prefill = mode === 'Exchange'
    ? `Hi ${firstSeller}, I'd like to propose a swap for "${item.title}".${item.exchangeFor ? ` Regarding: ${item.exchangeFor}.` : ''} Let's discuss!`
    : `Hi ${firstSeller}, I'd like to borrow "${item.title}" (${item.priceLabel || 'Borrow terms'}). When & where on campus works for pickup?`;

  openChatDrawer(item.id, prefill);
}

/**
 * Handler for Primary "Chat / Make Offer" button inside Details Modal
 */
function handleDetailsChatOfferAction(itemId) {
  let item = items.find(i => String(i.id) === String(itemId));
  if (!item) {
    showToast('This listing is no longer available.', 'warning');
    return;
  }

  if (!currentUser) {
    closeDetailsModal();
    openAuthModal('login', `Please sign in to make an offer or message ${item.seller.name}.`);
    return;
  }

  if (isListingOwner(item, currentUser)) {
    showToast({
      title: 'Action Not Allowed',
      message: 'You cannot make an offer on your own listing!',
      type: 'warning'
    });
    return;
  }

  // Opens the slide-over 1-on-1 real-time messaging drawer
  openChatDrawer(item.id);
}

/**
 * Handler for Secondary "Request Borrow" / "Propose Swap" action
 */
function handleDetailsBorrowAction(itemId) {
  const item = items.find(i => String(i.id) === String(itemId));
  if (!item) return;
  const mode = item.transaction === 'Exchange' ? 'Exchange' : 'Borrow';
  startTransactionChat(item.id, mode);
}

// =========================================================================
// VIEW 6: SHOPPING CART & CHECKOUT CONTROLLER
// =========================================================================

function loadCartFromStorage() {
  try {
    const saved = localStorage.getItem(STORAGE_CART_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      cart = Array.isArray(parsed) ? parsed : [];
      // Clamp single-unit quantities & filter out non-sale (Borrow/Swap) items on load
      let adjusted = false;
      cart = cart
        .filter(entry => {
          const it = items.find(i => String(i.id) === String(entry.itemId));
          if (it && isNonSaleCartRestricted(it)) {
            adjusted = true;
            return false;
          }
          return true;
        })
        .map(entry => {
          const it = items.find(i => String(i.id) === String(entry.itemId));
          const maxQ = getMaxItemQuantity(it);
          const q = Number(entry.quantity) || 1;
          if (q > maxQ) {
            adjusted = true;
            return Object.assign({}, entry, { quantity: maxQ });
          }
          return entry;
        });
      if (adjusted) saveCartToStorage();
    } else {
      cart = [];
    }
  } catch (e) {
    cart = [];
  }
}

function saveCartToStorage() {
  try {
    localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(cart));
  } catch (e) {
    console.warn('Could not save cart to localStorage:', e);
  }
}

function updateCartBadge() {
  const totalCount = cart.reduce((sum, entry) => sum + (Number(entry.quantity) || 1), 0);
  [document.getElementById('navCartCount'), document.getElementById('drawerCartBadge')].forEach(el => {
    if (!el) return;
    el.textContent = String(totalCount);
    if (totalCount > 0) el.classList.remove('hidden');
    else el.classList.add('hidden');
  });
}

function isNonSaleCartRestricted(item) {
  const tx = String(item?.transaction || item?.transactionType || 'Sell').toLowerCase();
  return tx === 'borrow' || tx === 'exchange' || tx === 'swap';
}

function getMaxItemQuantity(item) {
  const stock = Number(item?.availableQuantity ?? item?.stock ?? item?.quantity ?? 1);
  return (!Number.isNaN(stock) && stock > 1) ? Math.min(10, Math.floor(stock)) : 1;
}

function isItemInCart(itemId) {
  return cart.some(entry => String(entry.itemId) === String(itemId));
}

function addToCart(itemId, qty = 1) {
  const item = items.find(i => String(i.id) === String(itemId));
  if (!item) return;

  if (isItemCompletedStatus(item.status)) {
    showToast(`"${item.title}" is already marked as ${item.status}.`, 'warning');
    return;
  }

  // Bug #9: Borrow and Swap/Exchange items do not go through sale cart checkout
  if (isNonSaleCartRestricted(item)) {
    const mode = String(item.transaction || '').toLowerCase() === 'exchange' ? 'Exchange' : 'Borrow';
    startTransactionChat(item.id, mode);
    return;
  }

  const maxQty = getMaxItemQuantity(item);
  const existing = cart.find(entry => String(entry.itemId) === String(itemId));
  if (existing) {
    if (maxQty <= 1 || (Number(existing.quantity) || 1) >= maxQty) {
      showToast({
        title: 'Already in Cart',
        message: `"${item.title}" is a single unique listing and is already in your cart.`,
        type: 'info',
        icon: 'fa-solid fa-cart-shopping'
      });
      if (currentActiveView === 'details') renderProductDetailsView(item.id);
      return;
    }
    const addQty = Math.max(1, parseInt(qty, 10) || 1);
    existing.quantity = Math.min(maxQty, (existing.quantity || 1) + addQty);
  } else {
    const addQty = Math.min(maxQty, Math.max(1, parseInt(qty, 10) || 1));
    cart.push({ itemId: item.id, quantity: addQty, addedAt: new Date().toISOString() });
  }

  saveCartToStorage();
  updateCartBadge();
  if (currentActiveView === 'cart') renderCartView();
  if (currentActiveView === 'details') renderProductDetailsView(item.id);

  showToast({
    title: 'Added to Cart!',
    message: `"${item.title}" added to your CampusKart cart.`,
    type: 'success',
    icon: 'fa-solid fa-cart-plus'
  });
}

function updateCartQty(itemId, delta) {
  const idx = cart.findIndex(entry => String(entry.itemId) === String(itemId));
  if (idx === -1) return;
  const item = items.find(i => String(i.id) === String(itemId));
  const maxQty = getMaxItemQuantity(item);
  const nextQty = (Number(cart[idx].quantity) || 1) + delta;
  if (nextQty <= 0) {
    cart.splice(idx, 1);
    if (currentActiveView === 'details') renderProductDetailsView(itemId);
  } else {
    if (nextQty > maxQty) {
      showToast(`Only ${maxQty} unit available for "${item?.title || 'this listing'}".`, 'info');
    }
    cart[idx].quantity = Math.min(maxQty, nextQty);
  }
  saveCartToStorage();
  updateCartBadge();
  renderCartView();
}

function removeFromCart(itemId) {
  cart = cart.filter(entry => String(entry.itemId) !== String(itemId));
  saveCartToStorage();
  updateCartBadge();
  renderCartView();
  if (currentActiveView === 'details') renderProductDetailsView(itemId);
  showToast('Item removed from cart.', 'info');
}

function renderCartView() {
  const emptyEl = document.getElementById('cartEmptyState');
  const filledEl = document.getElementById('cartFilledContainer');
  const itemsContainer = document.getElementById('cartItemsContainer');
  const countLabel = document.getElementById('cartItemsCountLabel');
  const subtotalEl = document.getElementById('cartSubtotalValue');
  const totalEl = document.getElementById('cartTotalValue');
  if (!emptyEl || !filledEl || !itemsContainer) return;

  // Prune non-sale (Borrow/Swap) items from sale cart so checkout only covers purchases
  const cleaned = cart.filter(entry => {
    const it = items.find(i => String(i.id) === String(entry.itemId));
    return !it || !isNonSaleCartRestricted(it);
  });
  if (cleaned.length !== cart.length) {
    cart = cleaned;
    saveCartToStorage();
    updateCartBadge();
  }

  // Resolve valid items still in catalog & enforce maxQty cap
  let clampedAny = false;
  const validEntries = cart
    .map(entry => ({ entry, item: items.find(i => String(i.id) === String(entry.itemId)) }))
    .filter(pair => Boolean(pair.item))
    .map(pair => {
      const maxQ = getMaxItemQuantity(pair.item);
      if ((Number(pair.entry.quantity) || 1) > maxQ) {
        pair.entry.quantity = maxQ;
        clampedAny = true;
      }
      return pair;
    });

  if (clampedAny) {
    saveCartToStorage();
    updateCartBadge();
  }

  const totalUnits = validEntries.reduce((sum, pair) => sum + (Number(pair.entry.quantity) || 1), 0);
  if (countLabel) {
    countLabel.textContent = `${totalUnits} item${totalUnits === 1 ? '' : 's'}`;
  }

  if (validEntries.length === 0) {
    emptyEl.classList.remove('hidden');
    filledEl.classList.add('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  filledEl.classList.remove('hidden');

  let subtotal = 0;
  itemsContainer.innerHTML = validEntries.map(({ entry, item }) => {
    const unitPrice = Number(item.price) || 0;
    const maxQty = getMaxItemQuantity(item);
    const qty = Math.min(maxQty, Number(entry.quantity) || 1);
    const lineTotal = unitPrice * qty;
    subtotal += lineTotal;
    const shortLoc = (item.location || 'NUB Ashkona').split(',')[0];
    const cardImg = sanitizeSeedItemImage(item.image_url || item.image, item.title, item.category);

    return `
      <div class="bg-white rounded-2xl border border-slate-100 shadow-xs p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-4">
        <img src="${cardImg}"
             alt="${escapeHtml(item.title)}"
             onclick="openDetailsModal('${item.id}')"
             class="w-full sm:w-24 h-36 sm:h-24 rounded-xl object-cover bg-slate-100 shrink-0 cursor-pointer"
             loading="lazy"
             onerror="handleItemImageError(this, '${item.category || ''}')" />

        <div class="flex-1 min-w-0 space-y-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 text-[10px] font-bold">${escapeHtml(item.category || 'Campus Item')}</span>
            <span class="text-[11px] text-slate-400 font-mono">${escapeHtml(item.courseCode || 'General')}</span>
          </div>
          <h3 onclick="openDetailsModal('${item.id}')" class="text-sm font-bold text-slate-900 hover:text-orange-600 transition cursor-pointer truncate">
            ${escapeHtml(item.title)}
          </h3>
          <p class="text-xs text-slate-500 truncate">
            Seller: <span class="font-semibold text-slate-700">${escapeHtml(item.seller?.name || 'NUB Student')}</span> &bull; ${escapeHtml(shortLoc)}
          </p>
        </div>

        <div class="flex sm:flex-col items-center sm:items-end justify-between gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
          <div class="text-left sm:text-right">
            <p class="text-base font-black text-orange-500">${unitPrice > 0 ? `৳${lineTotal}` : (item.priceLabel || 'FREE')}</p>
            <p class="text-[10px] text-slate-400">${maxQty <= 1 ? 'Single unique item' : (unitPrice > 0 ? `৳${unitPrice} each` : 'Campus pickup')}</p>
          </div>

          <div class="flex items-center gap-2">
            ${maxQty > 1 ? `
              <div class="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 p-0.5">
                <button type="button" onclick="updateCartQty('${item.id}', -1)" aria-label="Decrease quantity" class="w-7 h-7 rounded-full hover:bg-white text-slate-700 font-bold text-xs flex items-center justify-center cursor-pointer">-</button>
                <span class="px-2.5 text-xs font-bold text-slate-900">${qty}</span>
                <button type="button" onclick="updateCartQty('${item.id}', 1)" aria-label="Increase quantity" class="w-7 h-7 rounded-full hover:bg-white text-slate-700 font-bold text-xs flex items-center justify-center cursor-pointer">+</button>
              </div>
            ` : `
              <span class="px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">Qty: 1</span>
            `}
            <button type="button" onclick="removeFromCart('${item.id}')" aria-label="Remove item" class="w-8 h-8 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center text-xs transition cursor-pointer">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  if (subtotalEl) subtotalEl.textContent = `৳${subtotal}`;
  if (totalEl) totalEl.textContent = `৳${subtotal}`;
}

function handleCartCheckout() {
  const validSaleEntries = cart.filter(entry => {
    const it = items.find(i => String(i.id) === String(entry.itemId));
    return it && !isNonSaleCartRestricted(it);
  });

  if (validSaleEntries.length === 0) {
    showToast('Add at least one purchase item to your cart before checkout.', 'warning');
    return;
  }
  if (!currentUser) {
    pendingAuthAction = () => navigateToView('cart');
    openAuthModal('login', 'Please log in or create an account to proceed with checkout.');
    return;
  }

  const totalUnits = validSaleEntries.reduce((sum, entry) => sum + (Number(entry.quantity) || 1), 0);
  cart = [];
  saveCartToStorage();
  updateCartBadge();
  renderCartView();

  showToast({
    title: 'Campus Pickup Order Confirmed!',
    message: `${totalUnits} item${totalUnits === 1 ? '' : 's'} reserved for Ashkona meetup. Chat with sellers in Inbox anytime.`,
    type: 'success',
    actionType: 'item_posted',
    icon: 'fa-solid fa-circle-check'
  });
  navigateToView('home');
}

// =========================================================================
// VIEW 7: PRODUCT DETAILS PAGE / CONVERSION VIEW
// =========================================================================

function getProductGalleryImages(item) {
  if (!item) return [];
  const primary = sanitizeSeedItemImage(item.image_url || item.image || '', item.title, item.category);
  const ownExtras = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
  const pool = [primary, ...ownExtras].filter(Boolean);
  return Array.from(new Set(pool));
}

function selectDetailsGalleryThumb(imgUrl, thumbBtn) {
  const mainImg = document.getElementById('detailsMainImage');
  if (mainImg && imgUrl) mainImg.src = imgUrl;
  document.querySelectorAll('.details-gallery-thumb').forEach(btn => {
    btn.classList.remove('border-orange-500', 'ring-2', 'ring-orange-500/30');
    btn.classList.add('border-slate-200');
  });
  if (thumbBtn) {
    thumbBtn.classList.remove('border-slate-200');
    thumbBtn.classList.add('border-orange-500', 'ring-2', 'ring-orange-500/30');
  }
}

function adjustDetailsQty(delta) {
  const item = items.find(i => String(i.id) === String(currentDetailsItemId));
  const maxQty = getMaxItemQuantity(item);
  currentDetailsQty = Math.max(1, Math.min(maxQty, (currentDetailsQty || 1) + delta));
  const el = document.getElementById('detailsQtyDisplay');
  if (el) el.textContent = String(currentDetailsQty);
}

function buyNowItem(itemId) {
  const item = items.find(i => String(i.id) === String(itemId));
  if (!item) return;
  if (isItemCompletedStatus(item.status)) {
    showToast(`This listing is marked as ${item.status}.`, 'warning');
    return;
  }
  if (isNonSaleCartRestricted(item)) {
    const mode = String(item.transaction || '').toLowerCase() === 'exchange' ? 'Exchange' : 'Borrow';
    startTransactionChat(item.id, mode);
    return;
  }
  const maxQty = getMaxItemQuantity(item);
  const existing = cart.find(e => String(e.itemId) === String(item.id));
  if (!existing) {
    cart.push({ itemId: item.id, quantity: Math.min(maxQty, currentDetailsQty || 1), addedAt: new Date().toISOString() });
    saveCartToStorage();
    updateCartBadge();
  }
  navigateToView('cart');
}

function shareProductLink(itemId) {
  const item = items.find(i => String(i.id) === String(itemId));
  const shareUrl = `${window.location.origin}${window.location.pathname}?item=${encodeURIComponent(itemId)}`;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(shareUrl).catch(() => {});
  } else {
    try {
      const tmp = document.createElement('textarea');
      tmp.value = shareUrl;
      tmp.setAttribute('readonly', '');
      tmp.style.position = 'absolute';
      tmp.style.left = '-9999px';
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand('copy');
      tmp.remove();
    } catch (_) {}
  }
  showToast({
    title: 'Share Link Copied!',
    message: item ? `Copied direct link for "${item.title}" to clipboard.` : 'Product link copied!',
    type: 'success',
    icon: 'fa-solid fa-share-nodes'
  });
}

function openDetailsModal(itemId, options = {}) {
  let item = items.find(i => String(i.id) === String(itemId));
  if (!item && typeof itemId === 'string' && itemId.startsWith('ck-')) {
    const idx = parseInt(itemId.replace(/\D/g, ''), 10) - 101;
    item = items[idx] || null;
  }

  // Bug #7: Clear previous image/content before rendering new item so stale photo never flashes
  const prevMainImg = document.getElementById('detailsMainImage');
  if (prevMainImg) prevMainImg.removeAttribute('src');
  const detailsContainer = document.getElementById('productDetailsContent') || document.getElementById('itemDetailsContent');
  if (detailsContainer) detailsContainer.innerHTML = '';

  const targetId = item ? item.id : itemId;
  currentDetailsItemId = targetId;
  currentDetailsQty = 1;

  // Close secondary modals cleanly if switching into details view
  document.getElementById('dashboardModal')?.classList.add('hidden');
  document.getElementById('itemDetailsModal')?.classList.add('hidden');
  document.body.classList.remove('overflow-hidden');

  navigateToView('details', targetId, options);
}

function renderProductDetailsView(itemId) {
  const container = document.getElementById('productDetailsContent') || document.getElementById('itemDetailsContent');
  if (!container) return;

  // Clear previous main image & DOM immediately to eliminate stale image flashes
  const existingMain = document.getElementById('detailsMainImage');
  if (existingMain) existingMain.removeAttribute('src');
  container.innerHTML = '';

  const item = items.find(i => String(i.id) === String(itemId));
  if (!item) {
    container.innerHTML = `
      <div class="py-16 px-6 text-center bg-white rounded-3xl border border-slate-100 shadow-xs max-w-lg mx-auto my-6">
        <div class="w-14 h-14 mx-auto mb-4 bg-orange-50 text-orange-500 rounded-2xl flex items-center justify-center text-xl">
          <i class="fa-solid fa-box-open"></i>
        </div>
        <h2 class="text-base font-bold text-slate-900 mb-1.5">Listing Not Found</h2>
        <p class="text-xs text-slate-500 mb-5">This listing may have been removed or is still syncing from the server.</p>
        <div class="flex flex-wrap items-center justify-center gap-2.5">
          <button type="button" onclick="navigateToView('products')" class="px-5 py-2 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer">
            Browse All Products
          </button>
          <button type="button" onclick="navigateToView('home')" class="px-5 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">
            Back to Home
          </button>
        </div>
      </div>
    `;
    return;
  }

  const isWishlisted = wishlist.has(item.id);
  const isOwner = isListingOwner(item, currentUser);
  const canViewFullId = isOwner || isAdminUser(currentUser);
  const isCompleted = isItemCompletedStatus(item.status);
  const isBorrow = String(item.transaction || '').toLowerCase() === 'borrow';
  const isExchange = String(item.transaction || '').toLowerCase() === 'exchange';
  const isNonSale = isBorrow || isExchange;
  const maxQty = getMaxItemQuantity(item);
  const alreadyInCart = !isNonSale && isItemInCart(item.id);
  const gallery = getProductGalleryImages(item);

  let conditionClass = 'condition-good';
  if (item.condition === 'Brand New') conditionClass = 'condition-brand-new';
  else if (item.condition === 'Like New') conditionClass = 'condition-like-new';
  else if (item.condition === 'Fair') conditionClass = 'condition-fair';

  const isFreeSale = !isNonSale && (Number(item.price || 0) === 0 || String(item.priceLabel || '').trim().toUpperCase() === 'FREE');
  let transactionLabel = 'FOR SALE';
  if (isCompleted) transactionLabel = String(item.status || 'SOLD').toUpperCase();
  else if (isBorrow) transactionLabel = 'BORROW';
  else if (isExchange) transactionLabel = 'EXCHANGE / SWAP';
  else if (isFreeSale) transactionLabel = 'FREE';

  const hasDiscount = item.originalPrice && Number(item.originalPrice) > Number(item.price || 0);
  const discountPct = hasDiscount ? Math.round(((Number(item.originalPrice) - Number(item.price || 0)) / Number(item.originalPrice)) * 100) : 0;

  let statusBannerHtml = '';
  if (isCompleted) {
    statusBannerHtml = `
      <div class="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-center justify-between">
        <span class="font-bold flex items-center gap-1.5"><i class="fa-solid fa-bag-shopping"></i> Marked as ${item.status} by seller</span>
        <span class="text-[10px] bg-slate-200 text-slate-800 px-2 py-0.5 rounded-full font-bold">${item.status}</span>
      </div>`;
  } else if (item.status === 'Requested') {
    statusBannerHtml = `
      <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center justify-between">
        <span class="font-bold flex items-center gap-1.5"><i class="fa-solid fa-clock"></i> Request currently pending owner review</span>
      </div>`;
  }

  let actionButtonsHtml = '';
  if (isOwner) {
    const toggleBtnLabel = isCompleted ? 'Relist as Available' : getMarkCompletedButtonLabel(item);
    actionButtonsHtml = `
      <div class="p-3.5 bg-orange-50 border border-orange-200 rounded-2xl flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <span class="text-orange-800 font-bold flex items-center gap-1.5">
          <i class="fa-solid fa-user-shield"></i> You own this listing
        </span>
        <div class="flex items-center gap-2 flex-wrap">
          <button type="button" id="detailsMarkSoldToggleBtn" onclick="handleToggleSold('${item.id}')" class="px-3.5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition active:scale-95 cursor-pointer">
            ${toggleBtnLabel}
          </button>
          <button type="button" onclick="openDashboard('listings')" class="px-3.5 py-2 rounded-full bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs transition active:scale-95 cursor-pointer">
            Dashboard
          </button>
        </div>
      </div>
    `;
  } else if (isCompleted) {
    actionButtonsHtml = `
      <button type="button" disabled class="w-full py-3 px-4 bg-slate-100 border border-slate-200 text-slate-500 rounded-full text-xs sm:text-sm font-semibold cursor-not-allowed">
        Listing Marked as ${item.status}
      </button>
    `;
  } else if (isNonSale) {
    // Bug #9: Borrow & Swap listings open #chatDrawer with pre-filled request/proposal instead of sale Cart
    const primaryLabel = isExchange ? 'Propose Swap' : 'Request Borrow';
    const primaryIcon = isExchange ? 'fa-arrows-rotate' : 'fa-hand-holding-heart';
    const modeArg = isExchange ? 'Exchange' : 'Borrow';
    const noteBadgeText = isExchange
      ? (item.exchangeFor ? `Looking for: ${item.exchangeFor}` : 'Direct peer swap via CampusKart Chat')
      : (item.borrowTerms ? item.borrowTerms : 'Coordinate pickup & return date in CampusKart Chat');
    actionButtonsHtml = `
      <div class="space-y-3">
        <div class="p-3 rounded-2xl bg-purple-50/70 border border-purple-200/80 text-xs text-purple-900 flex items-start gap-2">
          <i class="fa-solid ${primaryIcon} text-purple-600 mt-0.5 shrink-0"></i>
          <div>
            <span class="font-bold block">${isExchange ? 'Peer Swap Listing' : 'Campus Borrow Listing'}</span>
            <span class="text-[11px] text-purple-800">${escapeHtml(noteBadgeText)}</span>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button type="button" id="detailsTransactionActionBtn" onclick="startTransactionChat('${item.id}', '${modeArg}')" class="py-3 px-4 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-orange-500/25 flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer">
            <i class="fa-solid ${primaryIcon}"></i>
            <span>${primaryLabel}</span>
          </button>
          <button type="button" id="modalPrimaryOfferBtn" onclick="openChatDrawer('${item.id}')" class="py-3 px-4 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer">
            <i class="fa-regular fa-comment-dots text-orange-400"></i>
            <span>Chat with Seller</span>
          </button>
        </div>
      </div>
    `;
  } else {
    actionButtonsHtml = `
      <div class="space-y-3">
        ${maxQty > 1 ? `
          <div class="flex items-center gap-3 flex-wrap">
            <span class="text-xs font-bold text-slate-600">Quantity:</span>
            <div class="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 p-0.5">
              <button type="button" onclick="adjustDetailsQty(-1)" class="w-8 h-8 rounded-full hover:bg-white text-slate-700 font-bold text-xs flex items-center justify-center cursor-pointer">-</button>
              <span id="detailsQtyDisplay" class="px-3 text-xs font-extrabold text-slate-900">${currentDetailsQty}</span>
              <button type="button" onclick="adjustDetailsQty(1)" class="w-8 h-8 rounded-full hover:bg-white text-slate-700 font-bold text-xs flex items-center justify-center cursor-pointer">+</button>
            </div>
            <span class="text-[11px] text-emerald-600 font-semibold"><i class="fa-solid fa-check-circle mr-1"></i>Available for campus pickup</span>
          </div>
        ` : `
          <div class="flex items-center gap-2 text-[11px] text-emerald-600 font-semibold">
            <i class="fa-solid fa-check-circle"></i>
            <span>Single unique campus item &bull; Available for pickup</span>
          </div>
        `}

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          ${alreadyInCart ? `
            <button type="button" id="detailsAddToCartBtn" disabled class="py-3 px-4 rounded-full bg-slate-200 text-slate-600 border border-slate-300 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-not-allowed opacity-80">
              <i class="fa-solid fa-check text-emerald-600"></i>
              <span>Already in Cart</span>
            </button>
          ` : `
            <button type="button" id="detailsAddToCartBtn" onclick="addToCart('${item.id}', currentDetailsQty)" class="py-3 px-4 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-orange-500/25 flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer">
              <i class="fa-solid fa-cart-plus"></i>
              <span>Add to Cart</span>
            </button>
          `}
          <button type="button" onclick="buyNowItem('${item.id}')" class="py-3 px-4 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer">
            <i class="fa-solid fa-bolt text-orange-400"></i>
            <span>Buy Now</span>
          </button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button type="button" id="modalPrimaryOfferBtn" onclick="openChatDrawer('${item.id}')" class="py-2.5 px-4 rounded-full bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-xs font-semibold flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer">
            <i class="fa-regular fa-comment-dots"></i>
            <span>Chat with Seller</span>
          </button>
          <button type="button" id="modalSecondaryOfferBtn" onclick="openMakeOfferModal('${item.id}')" class="py-2.5 px-4 rounded-full bg-white border border-slate-200 hover:border-orange-300 text-slate-700 hover:text-orange-600 text-xs font-semibold flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer">
            <i class="fa-solid fa-tag"></i>
            <span>Make an Offer</span>
          </button>
        </div>
      </div>
    `;
  }

  const sellerReviews = reviews.filter(r => item.seller?.studentId && r.sellerId === item.seller.studentId).slice(0, 2);
  const visibleSellerSid = formatVisibleStudentId(item.seller?.studentId, canViewFullId);
  const deptLabel = (item.seller?.department || item.seller?.major || (isAccountVerifiedStudent(item.seller) ? 'CSE' : 'Community Member')).replace(/Computer Science & Engineering \(CSE\)/i, 'CSE');

  container.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
      <!-- Block 1 (Mobile #1, Desktop Top-Left): Compact Image Gallery -->
      <div class="order-1 lg:col-span-6 lg:col-start-1 lg:row-start-1 space-y-3">
        <div class="relative w-full aspect-[16/10] sm:aspect-[4/3] max-h-[250px] sm:max-h-none rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
          <img id="detailsMainImage"
               src="${gallery[0] || getDistinctItemImageFallback(item.title, item.category)}"
               alt="${escapeHtml(item.title)}"
               class="w-full h-full object-cover"
               onerror="handleItemImageError(this, '${item.category || ''}')" />
          <div class="absolute top-3 left-3 flex flex-wrap gap-1.5">
            <span class="px-2.5 py-1 rounded-lg bg-orange-500 text-white text-[10px] font-extrabold uppercase tracking-wider shadow-xs">${transactionLabel}</span>
            <span class="badge ${conditionClass} px-2.5 py-1 rounded-lg text-[10px] font-bold shadow-xs">${item.condition}</span>
          </div>
          ${(item.isVirtual || item.category === 'Virtual Product') ? `<span class="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-teal-600 text-white text-[10px] font-bold shadow-xs"><i class="fa-solid fa-globe mr-1"></i>Digital • Free Delivery</span>` : ''}
        </div>

        ${gallery.length > 1 ? `
          <div class="grid grid-cols-3 gap-2.5">
            ${gallery.map((thumbUrl, idx) => `
              <button type="button"
                      onclick="selectDetailsGalleryThumb('${thumbUrl}', this)"
                      class="details-gallery-thumb aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 border-2 transition cursor-pointer ${idx === 0 ? 'border-orange-500 ring-2 ring-orange-500/30' : 'border-slate-200 hover:border-orange-300'}">
                <img src="${thumbUrl}" alt="Thumbnail ${idx + 1}" class="w-full h-full object-cover" onerror="handleItemImageError(this, '${item.category || ''}')" />
              </button>
            `).join('')}
          </div>
        ` : ''}
      </div>

      <!-- Block 2 (Mobile #2 right below photo, Desktop Top-Right): Title, Price, Status & Actions -->
      <div class="order-2 lg:col-span-6 lg:col-start-7 lg:row-start-1 space-y-4">
        <div class="flex items-start justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 text-xs font-bold text-orange-600 uppercase tracking-wider">
            <span>${escapeHtml(item.category)}</span>
            <span>&bull;</span>
            <button type="button" onclick="filterByCourseTag('${item.courseCode}');" class="hover:underline cursor-pointer">${escapeHtml(item.courseCode || 'General')}</button>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" onclick="shareProductLink('${item.id}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 hover:bg-orange-50 text-slate-700 hover:text-orange-600 text-[11px] font-semibold transition cursor-pointer">
              <i class="fa-solid fa-share-nodes text-[10px]"></i>
              <span>Share</span>
            </button>
            <button type="button" onclick="toggleWishlist('${item.id}', this)" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 hover:bg-rose-50 text-slate-700 text-[11px] font-semibold transition cursor-pointer">
              <i class="${isWishlisted ? 'fa-solid fa-heart text-rose-500' : 'fa-regular fa-heart'} text-[11px]"></i>
              <span>${isWishlisted ? 'Saved' : 'Wishlist'}</span>
            </button>
            <button type="button" onclick="openReportModal('${item.id}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold transition cursor-pointer">
              <i class="fa-regular fa-flag text-[10px]"></i>
              <span>Report</span>
            </button>
          </div>
        </div>

        <h1 class="text-xl sm:text-3xl font-black text-slate-900 tracking-tight leading-snug">${escapeHtml(item.title)}</h1>

        <!-- Pricing Card -->
        <div class="price-card p-3.5 sm:p-4 rounded-2xl bg-orange-50/80 border border-orange-200/80 flex items-center justify-between gap-4">
          <div>
            <span class="price-card-label text-[10px] font-extrabold uppercase tracking-wider text-orange-600 block">${isBorrow ? 'Borrow Fee' : (isExchange ? 'Exchange / Swap' : 'Campus Price')}</span>
            <div class="flex items-baseline gap-2.5 mt-0.5">
              <span class="price-card-value text-2xl sm:text-3xl font-black text-orange-500">${escapeHtml(item.priceLabel || '৳0')}</span>
              ${hasDiscount ? `<span class="text-sm text-slate-400 line-through">৳${item.originalPrice}</span>` : ''}
            </div>
            ${item.borrowRate ? `<span class="text-xs font-semibold text-purple-700 block mt-0.5">${escapeHtml(item.borrowRate)}</span>` : ''}
          </div>
          ${discountPct > 0 ? `<span class="px-3 py-1 rounded-full bg-emerald-500 text-white text-xs font-extrabold">${discountPct}% OFF</span>` : ''}
        </div>

        ${statusBannerHtml}
        ${actionButtonsHtml}
      </div>

      <!-- Block 3 (Mobile #3 below actions, Desktop Bottom-Left): Full Description & Specifications -->
      <div class="order-3 lg:col-span-6 lg:col-start-1 lg:row-start-2">
        <div class="product-spec-box p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-100 space-y-4">
          <div>
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">Description &amp; Syllabus Notes</h3>
            <p class="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">${escapeHtml(item.description || '')}</p>
          </div>
          <div class="pt-3 border-t border-slate-200/70">
            <h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2.5">Specifications</h4>
            <div class="grid grid-cols-2 gap-2.5 text-xs">
              <div class="p-2.5 rounded-xl bg-white border border-slate-100"><span class="text-slate-400 block text-[10px]">Category</span><span class="font-bold text-slate-800">${escapeHtml(item.category)}</span></div>
              <div class="p-2.5 rounded-xl bg-white border border-slate-100"><span class="text-slate-400 block text-[10px]">Condition</span><span class="font-bold text-slate-800">${escapeHtml(item.condition)}</span></div>
              <div class="p-2.5 rounded-xl bg-white border border-slate-100"><span class="text-slate-400 block text-[10px]">Course Code</span><span class="font-mono font-bold text-orange-600">${escapeHtml(item.courseCode || 'General')}</span></div>
              <div class="p-2.5 rounded-xl bg-white border border-slate-100"><span class="text-slate-400 block text-[10px]">Campus Pickup</span><span class="font-bold text-slate-800 truncate block">${escapeHtml((item.location || 'Ashkona').split(',')[0])}</span></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Block 4 (Mobile #4, Desktop Bottom-Right): Seller Info Card, Guarantee, Quick Chat & Reviews -->
      <div class="order-4 lg:col-span-6 lg:col-start-7 lg:row-start-2 space-y-4">
        <div class="seller-card verified-student-listing p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div class="flex items-center justify-between text-[10px] font-extrabold text-slate-400 uppercase tracking-wider gap-2">
            <span>${isAccountVerifiedStudent(item.seller) ? 'Verified NUB Seller' : 'CampusKart Seller'}</span>
            ${renderVerificationBadgeHtml(item.seller, true)}
          </div>
          <div class="flex items-center gap-3.5">
            <img src="${safeAvatarUrl(item.seller?.avatar, item.seller?.name)}" alt="${escapeHtml(item.seller?.name || 'Member')}" class="w-12 h-12 rounded-full object-cover ring-2 ring-orange-200 shrink-0" onerror="this.onerror=null; this.src=getStudentAvatarFallback('${(item.seller?.name || 'Member').replace(/'/g, "\\'")}');" />
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <h3 class="seller-name text-sm font-extrabold text-slate-900 truncate">${escapeHtml(item.seller?.name || 'CampusKart Member')}</h3>
                ${isAccountVerifiedStudent(item.seller) ? '<span class="verified-pulse-badge text-emerald-500" title="Verified Student"><i class="fa-solid fa-circle-check text-[11px]"></i></span>' : ''}
              </div>
              <p class="seller-meta text-[11px] text-slate-500 font-mono">${visibleSellerSid ? `ID: ${escapeHtml(visibleSellerSid)} &bull; ` : ''}${escapeHtml(deptLabel)}</p>
              <div class="flex items-center gap-1 text-xs mt-0.5">${renderStarRating(item.seller?.rating || 5)} <span class="font-bold text-slate-700">${item.seller?.rating || 5.0}</span></div>
            </div>
          </div>
          <div class="pt-2.5 border-t border-slate-200/80 text-xs text-slate-600 flex items-center gap-2">
            <i class="fa-solid fa-location-dot text-orange-500"></i>
            <span class="seller-location">${escapeHtml(item.location || 'NUB Central Library (Ashkona)')}</span>
          </div>
        </div>

        <!-- Guarantee Box -->
        <div class="guarantee-box p-3.5 bg-amber-50/70 border border-amber-200/80 rounded-2xl flex items-start gap-3 text-xs text-amber-900">
          <i class="fa-solid fa-shield-halved text-amber-600 text-base mt-0.5 shrink-0"></i>
          <div>
            <p class="font-bold guarantee-title">NUB Campus Handover Guarantee</p>
            <p class="guarantee-text text-[11px] text-amber-800 leading-relaxed">Meet inside NUB Ashkona Campus (Library, Cafeteria, Dept Lobby) and verify items before cash payment.</p>
          </div>
        </div>

        <!-- Direct Quick Message Box -->
        <div class="direct-message-box product-spec-box p-3.5 bg-white rounded-2xl border border-slate-200 space-y-2">
          <label for="studentChatInput" class="block text-[11px] font-bold text-slate-600 uppercase tracking-wider">Quick Message to Seller</label>
          <div class="flex gap-2">
            <input type="text" id="studentChatInput" value="Hi ${(item.seller?.name || 'there').split(' ')[0]}, is '${item.title.substring(0, 28)}...' still available at ${(item.location || 'campus').split(',')[0]}?" class="flex-1 text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500" />
            <button type="button" id="sendCampusMessageBtn" class="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition cursor-pointer shrink-0">Send</button>
          </div>
        </div>

        ${sellerReviews.length > 0 ? `
          <div class="space-y-2 pt-1">
            <h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-400">Recent Peer Reviews</h4>
            ${sellerReviews.map(r => `
              <div class="product-spec-box p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <div class="flex items-center justify-between font-bold text-slate-700"><span>${escapeHtml(r.reviewerName)}</span><span class="text-amber-500">${'★'.repeat(r.rating)}</span></div>
                <p class="text-slate-500 italic mt-0.5">"${escapeHtml(r.comment)}"</p>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    </div>
  `;

  document.getElementById('sendCampusMessageBtn')?.addEventListener('click', () => {
    if (!currentUser) {
      openAuthModal('login', `Please log in with your @nub.ac.bd account to message ${item.seller?.name || 'this seller'}.`);
      return;
    }
    const input = document.getElementById('studentChatInput');
    const val = input ? input.value.trim() : '';
    if (!val) {
      showToast('Please type a message first', 'warning');
      return;
    }
    openChatDrawer(item.id, val);
  });
}

function closeDetailsModal() {
  const modal = document.getElementById('itemDetailsModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
  if (currentActiveView === 'details') {
    navigateToView(previousNonDetailView || 'products');
  }
}

/**
 * Post Item Form
 */
function closePostModal() {
  const modal = document.getElementById('postItemModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
}

function openPostModal() {
  if (!currentUser) {
    pendingAuthAction = openPostModal;
    openAuthModal('login', 'Please sign in with your official @nub.ac.bd account to post an item.');
    return;
  }
  const postModal = document.getElementById('postItemModal');
  if (postModal) {
    updateAuthUI();
    const sellerInput = document.getElementById('postSellerName');
    if (sellerInput && currentUser) {
      sellerInput.value = `${currentUser.name} (${currentUser.studentId})`;
    }
    postModal.classList.remove('hidden');
    postModal.scrollTop = 0;
    document.body.classList.add('overflow-hidden');
  }
}

function updatePostModalFields() {
  const selectedTransaction = document.querySelector('input[name="postTransaction"]:checked')?.value || 'Sell';
  const priceContainer = document.getElementById('postPriceField');
  const borrowContainer = document.getElementById('postBorrowField');
  const exchangeContainer = document.getElementById('postExchangeField');

  if (priceContainer) priceContainer.classList.add('hidden');
  if (borrowContainer) borrowContainer.classList.add('hidden');
  if (exchangeContainer) exchangeContainer.classList.add('hidden');

  if (selectedTransaction === 'Sell' && priceContainer) {
    priceContainer.classList.remove('hidden');
  } else if (selectedTransaction === 'Borrow' && borrowContainer) {
    borrowContainer.classList.remove('hidden');
  } else if (selectedTransaction === 'Exchange' && exchangeContainer) {
    exchangeContainer.classList.remove('hidden');
  }
}

let isSubmittingListing = false;

async function handleNewListingSubmit(e) {
  e.preventDefault();
  if (isSubmittingListing) return;

  if (!currentUser) {
    closePostModal();
    openAuthModal('login', 'Please sign in with your @nub.ac.bd account to publish a listing.');
    return;
  }

  const title = document.getElementById('postTitle')?.value?.trim() || '';
  const category = document.getElementById('postCategory')?.value || '';
  const courseCode = document.getElementById('postCourse')?.value?.trim() || 'General';
  const condition = document.querySelector('input[name="postCondition"]:checked')?.value || 'Good';
  const transaction = document.querySelector('input[name="postTransaction"]:checked')?.value || 'Sell';
  const location = document.getElementById('postLocation')?.value?.trim() || 'NUB Central Library (Ashkona)';
  const description = document.getElementById('postDescription')?.value?.trim() || '';
  const imageUrl = currentUploadedImageDataUrl || document.getElementById('postImageUrl')?.value?.trim() || PRESET_IMAGES[0].url;

  if (!title || !category || !description) {
    showToast({
      title: 'Missing Fields',
      message: 'Please fill out the required title, category, and description fields.',
      type: 'warning'
    });
    return;
  }

  const submitBtn = document.getElementById('postSubmitBtn');
  const submitSpinner = document.getElementById('postSubmitSpinner');
  const submitLabel = document.getElementById('postSubmitLabel');

  isSubmittingListing = true;
  if (submitBtn) submitBtn.disabled = true;
  if (submitSpinner) submitSpinner.classList.remove('hidden');
  if (submitLabel) submitLabel.textContent = 'Publishing...';

  try {
    let price = 0;
    let priceLabel = 'Free';
    let borrowTerms = null;
    let exchangeFor = null;

    if (transaction === 'Sell') {
      const rawPrice = parseFloat(document.getElementById('postPriceInput')?.value || 0);
      price = isNaN(rawPrice) ? 0 : rawPrice;
      priceLabel = price === 0 ? 'FREE' : `৳${price}`;
    } else if (transaction === 'Borrow') {
      const rawRate = document.getElementById('postBorrowRateInput')?.value.trim() || '৳50 / week';
      borrowTerms = document.getElementById('postBorrowTermsInput')?.value.trim() || 'Student ID card deposit';
      priceLabel = rawRate;
      price = 50;
    } else if (transaction === 'Exchange') {
      exchangeFor = document.getElementById('postExchangeForInput')?.value.trim() || 'Open to course-related trades';
      priceLabel = 'Trade Only';
      price = 0;
    }

    // Resolve real authenticated Supabase user UUID via auth.getUser() / getSession()
    const sbClient = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
    let authUserUuid = null;
    if (sbClient && sbClient.auth) {
      try {
        const { data: userRes } = await sbClient.auth.getUser();
        if (isValidUuidValue(userRes?.user?.id)) {
          authUserUuid = userRes.user.id.trim();
        } else {
          const { data: sessionRes } = await sbClient.auth.getSession();
          if (isValidUuidValue(sessionRes?.session?.user?.id)) {
            authUserUuid = sessionRes.session.user.id.trim();
          }
        }
      } catch (authLookupErr) {
        console.warn('Supabase auth UUID lookup error:', authLookupErr);
      }
    }

    if (!authUserUuid) {
      closePostModal();
      showToast({
        title: 'Sign In Required',
        message: 'Please sign in with an active @nub.ac.bd Supabase account before publishing an item.',
        type: 'warning',
        icon: 'fa-solid fa-user-lock'
      });
      openAuthModal('login', 'Please sign in with your @nub.ac.bd account to publish a listing.');
      return;
    }

    const rawUserSid = String(currentUser.studentId || currentUser.student_id || '').trim();
    const resolvedStudentId = (rawUserSid && rawUserSid !== 'null' && rawUserSid !== 'undefined') ? rawUserSid : null;
    const posterIsVerified = isAccountVerifiedStudent(currentUser);
    const newItem = {
      title,
      category,
      courseCode: courseCode.toUpperCase(),
      condition,
      transaction,
      status: 'Available',
      price,
      priceLabel,
      originalPrice: null,
      exchangeFor,
      borrowTerms,
      image: imageUrl,
      image_url: imageUrl,
      description,
      location,
      campus_location: location,
      sellerAuthId: authUserUuid,
      userId: authUserUuid,
      sellerStudentId: resolvedStudentId,
      seller: {
        name: currentUser.name || 'CampusKart Member',
        studentId: resolvedStudentId,
        authId: authUserUuid,
        avatar: currentUser.avatar || currentUser.avatar_url || getStudentAvatarFallback(currentUser.name || 'Member'),
        major: currentUser.department ? `${currentUser.department}` : (posterIsVerified ? 'NUB Student' : 'Community Member'),
        verified: posterIsVerified,
        is_verified: posterIsVerified,
        badge: posterIsVerified ? 'Verified Student' : 'Community Member',
        rating: 5.0,
        reviewsCount: 1,
        responseTime: '< 5 mins'
      },
      seller_name: currentUser.name || 'CampusKart Member',
      seller_student_id: resolvedStudentId,
      postedAt: 'Just now',
      createdAt: new Date().toISOString(),
      featured: true,
      views: 1,
      activeRequest: null,
      borrowDetails: null,
      _fromCloud: true
    };

    // Always insert directly into Supabase public.items (.select()) without sending custom id
    if (typeof SupabaseService === 'undefined' || typeof SupabaseService.insertItem !== 'function') {
      const msg = 'SupabaseService.insertItem is unavailable.';
      console.error(msg);
      showToast({ title: 'Publish Failed', message: msg, type: 'error', icon: 'fa-solid fa-circle-exclamation' });
      return;
    }

    const insertRes = await Promise.race([
      SupabaseService.insertItem(newItem),
      new Promise(resolve => setTimeout(() => resolve({ success: false, mode: 'timeout', error: 'Request timed out while saving to Supabase.' }), 10000))
    ]);

    if (!insertRes || !insertRes.success) {
      const errMsg = insertRes?.error || 'Could not save listing to Supabase public.items.';
      console.error('Supabase public.items INSERT failed:', errMsg, insertRes);
      showToast({
        title: 'Failed to Publish to Cloud',
        message: `Supabase error: ${errMsg}`,
        type: 'error',
        icon: 'fa-solid fa-triangle-exclamation'
      });
      return;
    }

    const insertedRow = Array.isArray(insertRes.data) ? insertRes.data[0] : insertRes.data;
    if (!insertedRow || insertedRow.id === undefined || insertedRow.id === null) {
      console.error('Supabase insert succeeded without returning generated id:', insertRes);
      showToast({
        title: 'Sync Warning',
        message: 'Listing saved, refreshing catalog to fetch generated ID...',
        type: 'warning'
      });
      await syncCloudMarketplaceData();
      closePostModal();
      return;
    }

    newItem.id = String(insertedRow.id);
    const cloudMapped = mapDbRowToMarketplaceItem(insertedRow);
    const finalItem = cloudMapped ? { ...newItem, ...cloudMapped, id: String(insertedRow.id) } : newItem;

    if (!items.some(it => String(it.id) === String(finalItem.id))) {
      items.unshift(finalItem);
    }
    saveItemsToStorage();

    e.target.reset();
    currentUploadedImageDataUrl = null;
    const uploadStatus = document.getElementById('uploadedFileStatus');
    if (uploadStatus) uploadStatus.classList.add('hidden');
    updatePostImagePreview(PRESET_IMAGES[0].url, 'Textbook Preset', 'Default Photo');

    closePostModal();

    activeFilters.searchQuery = '';
    activeFilters.courseCode = 'All Courses';
    activeFilters.category = 'All Categories';
    activeFilters.transaction = 'All';
    activeFilters.condition = 'All';
    activeFilters.showWishlistOnly = false;

    const headerSearchInput = document.getElementById('headerSearchInput');
    const searchInput = document.getElementById('searchInput');
    const mobileStickySearchInput = document.getElementById('mobileStickySearchInput');
    const headerClearSearchBtn = document.getElementById('headerClearSearchBtn');
    const mobileClearSearchBtn = document.getElementById('mobileClearSearchBtn');

    if (headerSearchInput) headerSearchInput.value = '';
    if (searchInput) searchInput.value = '';
    if (mobileStickySearchInput) mobileStickySearchInput.value = '';
    if (headerClearSearchBtn) headerClearSearchBtn.classList.add('hidden');
    if (mobileClearSearchBtn) mobileClearSearchBtn.classList.add('hidden');

    const filterCourse = document.getElementById('filterCourse');
    const filterCategory = document.getElementById('filterCategory');
    const filterCondition = document.getElementById('filterCondition');
    if (filterCourse) filterCourse.value = 'All Courses';
    if (filterCategory) filterCategory.value = 'All Categories';
    if (filterCondition) filterCondition.value = 'All';

    refreshMarketplaceAfterCatalogChange();

    showToast({
      title: 'Item posted successfully! 🎉',
      message: `"${newItem.title}" (${newItem.courseCode}) is now live on CampusKart!`,
      type: 'success',
      actionType: 'item_posted',
      icon: 'fa-solid fa-cloud-arrow-up'
    });

    navigateToView('products');
  } finally {
    isSubmittingListing = false;
    if (submitBtn) submitBtn.disabled = false;
    if (submitSpinner) submitSpinner.classList.add('hidden');
    if (submitLabel) submitLabel.textContent = 'Publish Listing';
  }
}

/**
 * =========================================================================
 * LOOKING FOR / WANTED REVERSE REQUEST BOARD
 * =========================================================================
 */

function formatRelativeTimestamp(isoStr) {
  if (!isoStr) return 'Just now';
  const ts = new Date(isoStr).getTime();
  if (!ts || Number.isNaN(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays}d ago`;
}

function getWantedUrgencyMeta(urgency) {
  const u = String(urgency || 'Standard').trim();
  if (u === 'Urgent (24h)') {
    return { label: 'Urgent (24h)', badgeClass: 'urgency-urgent', icon: 'fa-solid fa-bolt' };
  }
  if (u === 'Exam Prep') {
    return { label: 'Exam Prep', badgeClass: 'urgency-exam', icon: 'fa-solid fa-graduation-cap' };
  }
  return { label: 'Standard', badgeClass: 'urgency-standard', icon: 'fa-regular fa-clock' };
}

function openWantedRequestModal() {
  if (!currentUser) {
    pendingAuthAction = openWantedRequestModal;
    openAuthModal('login', 'Please sign in with your @nub.ac.bd account to post a Wanted request.');
    return;
  }

  const modal = document.getElementById('wantedRequestModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
  setTimeout(() => {
    document.getElementById('wantedTitleInput')?.focus();
  }, 80);
}

function closeWantedRequestModal() {
  const modal = document.getElementById('wantedRequestModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
}

function isCommunityPostOwner(req, user) {
  if (!req || !user) return false;
  if (user.id && req.user_id && String(req.user_id) === String(user.id)) return true;
  if (user.supabaseId && req.user_id && String(req.user_id) === String(user.supabaseId)) return true;
  if (user.studentId && req.student_id && String(req.student_id) === String(user.studentId)) return true;
  return false;
}

async function handleWantedRequestSubmit(e) {
  e.preventDefault();
  if (!currentUser) {
    pendingAuthAction = openWantedRequestModal;
    closeWantedRequestModal();
    openAuthModal('login', 'Please sign in to post a Wanted request.');
    return;
  }

  const titleEl = document.getElementById('wantedTitleInput');
  const courseEl = document.getElementById('wantedCourseInput');
  const urgencyEl = document.getElementById('wantedUrgencySelect');
  const budgetEl = document.getElementById('wantedBudgetInput');
  const noteEl = document.getElementById('wantedNoteInput');
  const submitBtn = document.getElementById('wantedSubmitBtn');
  const spinner = document.getElementById('wantedSubmitSpinner');
  const submitLabel = document.getElementById('wantedSubmitLabel');

  const title = (titleEl?.value || '').trim();
  if (!title) {
    showToast('Please enter what item, book, or kit you are looking for.', 'warning');
    titleEl?.focus();
    return;
  }

  const courseCode = (courseEl?.value || '').trim().toUpperCase() || 'General';
  const urgency = urgencyEl?.value || 'Standard';
  const budgetRange = (budgetEl?.value || '').trim();
  const contactNote = (noteEl?.value || '').trim();

  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.classList.remove('hidden');
  if (submitLabel) submitLabel.textContent = 'Posting...';

  const newRequest = {
    user_id: currentUser.id || null,
    student_name: currentUser.name || 'Community Member',
    student_id: currentUser.studentId ? String(currentUser.studentId) : null,
    department: currentUser.department || 'General',
    title,
    post_category: 'Wanted Item',
    course_code: courseCode,
    urgency,
    budget_range: budgetRange || null,
    contact_note: contactNote || null,
    upvotes: 1,
    replies: [],
    status: 'Open'
  };

  try {
    if (typeof SupabaseService === 'undefined' || typeof SupabaseService.createCommunityPost !== 'function') {
      throw new Error('Supabase Community service is unavailable.');
    }

    const res = await SupabaseService.createCommunityPost(newRequest);
    if (!res || !res.success || !res.data) {
      throw new Error(res?.error || 'Could not save Wanted request to Supabase server.');
    }

    communityFeedError = null;
    wantedRequests.unshift(res.data);
    saveWantedRequestsToStorage();
    e.target.reset();
    closeWantedRequestModal();

    currentWantedFilter = 'all';
    filterWantedBoard('all');
    renderDashboard();

    showToast({
      title: 'Wanted Request Posted!',
      message: `Peers on CampusKart can now see your request for "${title}".`,
      type: 'success',
      actionType: 'item_posted',
      icon: 'fa-solid fa-bullhorn'
    });

    navigateToView('community');
  } catch (err) {
    console.error('[Community] Wanted request creation failed:', err);
    showToast(`Failed to post request: ${err.message || 'Server error'}`, 'error');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.classList.add('hidden');
    if (submitLabel) submitLabel.textContent = 'Post Request';
  }
}

async function handleCommunityComposerSubmit(e) {
  e.preventDefault();
  if (!currentUser) {
    pendingAuthAction = () => navigateToView('community');
    openAuthModal('login', 'Please log in to create a Community post.');
    return;
  }

  const titleEl = document.getElementById('communityTitleInput');
  const noteEl = document.getElementById('communityNoteInput');
  const catEl = document.getElementById('communityCategorySelect');
  const courseEl = document.getElementById('communityCourseInput');
  const budgetEl = document.getElementById('communityBudgetInput');
  const btn = document.getElementById('communityPostBtn');
  const spinner = document.getElementById('communityPostSpinner');
  const label = document.getElementById('communityPostLabel');

  const title = (titleEl?.value || '').trim();
  if (!title) {
    showToast('Please write a title or question for your community post.', 'warning');
    titleEl?.focus();
    return;
  }

  const postCategory = catEl?.value || 'Wanted Item';
  const courseCode = (courseEl?.value || '').trim().toUpperCase() || 'General';
  const budgetRange = (budgetEl?.value || '').trim();
  const contactNote = (noteEl?.value || '').trim();

  if (btn) btn.disabled = true;
  if (spinner) spinner.classList.remove('hidden');
  if (label) label.textContent = 'Posting...';

  const newRequest = {
    user_id: currentUser.id || null,
    student_name: currentUser.name || 'Community Member',
    student_id: currentUser.studentId ? String(currentUser.studentId) : null,
    department: currentUser.department || 'General',
    title,
    post_category: postCategory,
    course_code: courseCode,
    urgency: postCategory === 'Wanted Item' ? 'Urgent (24h)' : 'Standard',
    budget_range: budgetRange || null,
    contact_note: contactNote || null,
    upvotes: 1,
    replies: [],
    status: 'Open'
  };

  try {
    if (typeof SupabaseService === 'undefined' || typeof SupabaseService.createCommunityPost !== 'function') {
      throw new Error('Supabase Community service is unavailable.');
    }

    const res = await SupabaseService.createCommunityPost(newRequest);
    if (!res || !res.success || !res.data) {
      throw new Error(res?.error || 'Could not publish community post to Supabase server.');
    }

    communityFeedError = null;
    const savedRow = Object.assign({}, res.data, {
      post_category: res.data.post_category || postCategory,
      upvoted_by_me: true
    });
    wantedRequests.unshift(savedRow);
    saveWantedRequestsToStorage();

    e.target.reset();
    currentWantedFilter = 'all';
    filterWantedBoard('all');
    renderDashboard();

    showToast({
      title: 'Posted to Community!',
      message: `"${title}" is now live on CampusKart.`,
      type: 'success',
      actionType: 'item_posted',
      icon: 'fa-solid fa-paper-plane'
    });
  } catch (err) {
    console.error('[Community] Post creation failed:', err);
    showToast(`Could not publish post: ${err.message || 'Server error'}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
    if (spinner) spinner.classList.add('hidden');
    if (label) label.textContent = 'Create Post';
  }
}

function setCommunitySort(mode) {
  communitySortMode = mode === 'trending' ? 'trending' : 'latest';
  const latestBtn = document.getElementById('communitySortLatestBtn');
  const trendingBtn = document.getElementById('communitySortTrendingBtn');
  if (latestBtn && trendingBtn) {
    if (communitySortMode === 'latest') {
      latestBtn.className = 'px-3.5 py-1.5 rounded-full bg-orange-500 text-white border border-orange-500 text-xs font-semibold transition cursor-pointer';
      trendingBtn.className = 'px-3.5 py-1.5 rounded-full bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 text-xs font-semibold transition cursor-pointer';
    } else {
      trendingBtn.className = 'px-3.5 py-1.5 rounded-full bg-orange-500 text-white border border-orange-500 text-xs font-semibold transition cursor-pointer';
      latestBtn.className = 'px-3.5 py-1.5 rounded-full bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 text-xs font-semibold transition cursor-pointer';
    }
  }
  renderWantedBoard();
}

function setCommunityDeptFilter(dept) {
  communityDeptFilter = dept || 'All';
  document.querySelectorAll('.community-dept-btn').forEach(btn => {
    const val = btn.getAttribute('data-dept-filter');
    if (val === communityDeptFilter) {
      btn.className = 'community-dept-btn active px-3 py-1.5 rounded-xl bg-orange-50 text-orange-600 border border-orange-200 text-xs font-bold text-left cursor-pointer';
    } else {
      btn.className = 'community-dept-btn px-3 py-1.5 rounded-xl text-slate-600 hover:bg-slate-50 border border-transparent text-xs font-semibold text-left cursor-pointer';
    }
  });
  renderWantedBoard();
}

async function handleUpvoteCommunityPost(reqId) {
  const req = wantedRequests.find(r => String(r.id) === String(reqId));
  if (!req) return;
  const currentlyUpvoted = Boolean(req.upvoted_by_me);
  const currentVotes = typeof req.upvotes === 'number' ? req.upvotes : 3;
  req.upvoted_by_me = !currentlyUpvoted;
  req.upvotes = currentlyUpvoted ? Math.max(0, currentVotes - 1) : currentVotes + 1;
  saveWantedRequestsToStorage();
  renderWantedBoard();

  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.updateCommunityPostFields === 'function' && !String(req.id).startsWith('req-')) {
    const res = await SupabaseService.updateCommunityPostFields(req.id, { upvotes: req.upvotes });
    if (res && !res.success) {
      console.error('[Community] Upvote sync notice:', res.error);
    }
  }
}

function filterWantedBoard(filterKey) {
  currentWantedFilter = filterKey || 'all';
  const chips = document.querySelectorAll('.wanted-filter-chip');
  chips.forEach(chip => {
    const val = chip.getAttribute('data-wanted-filter');
    if (val === currentWantedFilter) {
      chip.className = 'wanted-filter-chip active flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold bg-orange-50 text-orange-600 border border-orange-200 shrink-0 cursor-pointer text-left';
    } else {
      chip.className = 'wanted-filter-chip flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 border border-transparent shrink-0 cursor-pointer text-left';
    }
  });
  renderWantedBoard();
}

function getCommunityPostCategory(req) {
  if (req.post_category) return req.post_category;
  const txt = `${req.title || ''} ${req.contact_note || ''}`.toLowerCase();
  if (/notes|slide|manual|exam|pdf/.test(txt)) return 'Study Notes';
  if (/lost|found|missing|id card|wallet|keys/.test(txt)) return 'Lost & Found';
  if (/cafeteria|club|event|hostel|bus|semester/.test(txt)) return 'Campus Life';
  if (/question|how|anyone know|\?/.test(txt)) return 'Question';
  return 'Wanted Item';
}

function matchesCommunityDepartment(post, deptFilter) {
  if (!deptFilter || deptFilter === 'All') return true;
  const target = String(deptFilter).trim().toUpperCase();
  const dept = String(post?.department || '').trim();
  const course = String(post?.course_code || '').trim().toUpperCase();

  if (target === 'CSE') {
    return /\bCSE\b/i.test(dept) || /computer science/i.test(dept) || /^CSE(?:\s|-|\d|$)/.test(course);
  }
  if (target === 'ECSE') {
    return /\bECSE\b/i.test(dept) || /^ECSE(?:\s|-|\d|$)/.test(course);
  }
  if (target === 'EEE') {
    return /\bEEE\b/i.test(dept) || /electrical\s*(?:&|and)?\s*electronic/i.test(dept) || /^EEE(?:\s|-|\d|$)/.test(course);
  }
  if (target === 'BBA') {
    return /\bBBA\b/i.test(dept) || /business\s+admin/i.test(dept) || /^BBA(?:\s|-|\d|$)/.test(course);
  }
  if (target === 'ENG') {
    // Strictly match English / ENG department or ENG courses, NEVER "Computer Science & Engineering"
    return /\bENG\b/i.test(dept) || /\bEnglish\b/i.test(dept) || /^ENG(?:\s|-|\d|$)/.test(course);
  }
  if (target === 'LLB') {
    return /\bLL\.?B\b/i.test(dept) || /\bLaw\b/i.test(dept) || /^LLB(?:\s|-|\d|$)/.test(course);
  }
  if (target === 'PHARMACY') {
    return /\bPharmacy\b|\bB\.?Pharm\b/i.test(dept) || /^PHAR?M(?:\s|-|\d|$)/.test(course);
  }

  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordRegex = new RegExp(`\\b${escaped}\\b`, 'i');
  return wordRegex.test(dept) || course.startsWith(target);
}

/**
 * =========================================================================
 * LOST & FOUND BOARD (SUPABASE 'public.lost_found_items' + REALTIME)
 * =========================================================================
 */

function mapDbRowToLostFoundItem(row) {
  if (!row) return null;
  const rawType = String(row.type || 'lost').toLowerCase();
  const normalizedType = rawType.includes('found') ? 'found' : 'lost';
  const rawStatus = String(row.status || 'open').toLowerCase();
  const normalizedStatus = rawStatus === 'resolved' ? 'resolved' : 'open';
  const cleanPosterName = sanitizeProfileText(
    String(row.poster_name || row.student_name || row.full_name || 'CampusKart Student'),
    80
  ) || 'CampusKart Student';

  return {
    id: String(row.id),
    user_id: row.user_id || null,
    type: normalizedType,
    title: String(row.title || 'Untitled Item').trim(),
    category: String(row.category || 'Other').trim(),
    location: String(row.location || 'NUB Ashkona Campus').trim(),
    date: row.item_date || row.date || row.event_date || (row.created_at ? String(row.created_at).slice(0, 10) : ''),
    description: String(row.description || '').trim(),
    image_url: row.image_url ? String(row.image_url).trim() : '',
    poster_name: cleanPosterName,
    status: normalizedStatus,
    created_at: row.created_at || new Date().toISOString()
  };
}

function getLostFoundCategoryPlaceholder(category) {
  const map = {
    'ID Card': { icon: 'fa-id-card', bg: 'bg-orange-50 text-orange-600' },
    'Electronics': { icon: 'fa-calculator', bg: 'bg-indigo-50 text-indigo-600' },
    'Books / Notes': { icon: 'fa-book-open', bg: 'bg-amber-50 text-amber-600' },
    'Keys': { icon: 'fa-key', bg: 'bg-teal-50 text-teal-600' },
    'Wallet / Bag': { icon: 'fa-wallet', bg: 'bg-rose-50 text-rose-600' },
    'Other': { icon: 'fa-box-open', bg: 'bg-slate-100 text-slate-600' }
  };
  return map[category] || map['Other'];
}

function isLostFoundOwner(post, user) {
  if (!post || !user) return false;
  const ownerUuid = post.user_id ? String(post.user_id).trim() : '';
  if (!ownerUuid) return false;
  return (
    (user.id && String(user.id) === ownerUuid) ||
    (user.supabaseId && String(user.supabaseId) === ownerUuid)
  );
}

async function loadLostFoundItemsFromServer(showFeedbackToast = false) {
  if (typeof SupabaseService === 'undefined' || typeof SupabaseService.fetchLostFoundItems !== 'function') {
    return { success: false, data: [] };
  }
  const res = await SupabaseService.fetchLostFoundItems();
  if (res && res.success) {
    lostFoundItems = (Array.isArray(res.data) ? res.data : []).map(mapDbRowToLostFoundItem).filter(Boolean);
    lostFoundFeedError = null;
    lostFoundFeedLoaded = true;
    renderLostFoundBoard();
    if (showFeedbackToast) {
      showToast('Lost & Found board refreshed!', 'success');
    }
    return res;
  }

  lostFoundFeedError = res?.error || 'Unable to load Lost & Found posts from server.';
  lostFoundFeedLoaded = true;
  renderLostFoundBoard();
  if (showFeedbackToast) {
    showToast(`Lost & Found sync error: ${lostFoundFeedError}`, 'error');
  }
  return res;
}

function handleRealtimeLostFoundChange(payload) {
  if (!payload) return;
  const ev = payload.eventType || payload.type;
  if (ev === 'INSERT' && payload.new) {
    const mapped = mapDbRowToLostFoundItem(payload.new);
    if (mapped && !lostFoundItems.some(it => String(it.id) === String(mapped.id))) {
      lostFoundItems.unshift(mapped);
      renderLostFoundBoard();
    }
  } else if (ev === 'UPDATE' && payload.new) {
    const mapped = mapDbRowToLostFoundItem(payload.new);
    if (!mapped) return;
    const idx = lostFoundItems.findIndex(it => String(it.id) === String(mapped.id));
    if (idx >= 0) lostFoundItems[idx] = mapped;
    else lostFoundItems.unshift(mapped);
    renderLostFoundBoard();
  } else if (ev === 'DELETE' && payload.old) {
    const delId = String(payload.old.id);
    lostFoundItems = lostFoundItems.filter(it => String(it.id) !== delId);
    renderLostFoundBoard();
  }
}

function initRealtimeLostFoundFeed() {
  if (activeRealtimeLostFoundChannel || typeof SupabaseService === 'undefined' || typeof SupabaseService.subscribeToLostFoundItems !== 'function') {
    return;
  }
  activeRealtimeLostFoundChannel = SupabaseService.subscribeToLostFoundItems(handleRealtimeLostFoundChange);
}

function setLostFoundTypeFilter(typeVal) {
  lostFoundTypeFilter = typeVal || 'all';
  document.querySelectorAll('.lf-type-pill').forEach(btn => {
    const val = btn.getAttribute('data-lf-type');
    if (val === lostFoundTypeFilter) {
      btn.className = 'lf-type-pill active px-3.5 py-1.5 rounded-full bg-orange-500 text-white text-xs font-semibold transition cursor-pointer';
    } else {
      btn.className = 'lf-type-pill px-3.5 py-1.5 rounded-full bg-slate-100 text-slate-700 hover:bg-orange-50 hover:text-orange-600 text-xs font-semibold transition cursor-pointer';
    }
  });
  renderLostFoundBoard();
}

function setLostFoundCategoryFilter(cat) {
  lostFoundCategoryFilter = cat || 'all';
  renderLostFoundBoard();
}

function renderLostFoundBoard() {
  const grid = document.getElementById('lostFoundGrid');
  const navBadge = document.getElementById('navLostFoundCount');
  const drawerBadge = document.getElementById('drawerLostFoundBadge');

  const openCount = lostFoundItems.filter(it => it.status !== 'resolved').length;
  [navBadge, drawerBadge].forEach(el => {
    if (!el) return;
    el.textContent = openCount;
    if (openCount > 0) el.classList.remove('hidden');
    else el.classList.add('hidden');
  });

  if (!grid) return;

  if (lostFoundFeedError) {
    const isPermErr = /permission denied|42501/i.test(lostFoundFeedError);
    grid.innerHTML = `
      <div class="col-span-full py-10 px-6 text-center bg-rose-50/70 rounded-2xl border border-rose-200 space-y-3">
        <div class="w-12 h-12 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center text-lg">
          <i class="fa-solid fa-triangle-exclamation"></i>
        </div>
        <div class="space-y-1 max-w-lg mx-auto">
          <h3 class="text-sm font-bold text-slate-900">Unable to Load Lost &amp; Found Board</h3>
          <p class="text-xs text-rose-700">${escapeHtml(lostFoundFeedError)}</p>
          ${isPermErr ? `<p class="text-[11px] text-slate-600 pt-1">Run the <code class="px-1.5 py-0.5 rounded bg-white border border-rose-200">lost_found_items</code> SQL grants in Supabase SQL Editor or sign in to view active reports.</p>` : ''}
        </div>
        <button type="button" onclick="loadLostFoundItemsFromServer(true)" class="px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5">
          <i class="fa-solid fa-rotate-right text-[11px]"></i>
          <span>Retry Sync</span>
        </button>
      </div>
    `;
    return;
  }

  let filtered = [...lostFoundItems];

  if (lostFoundTypeFilter === 'lost' || lostFoundTypeFilter === 'found') {
    filtered = filtered.filter(it => it.type === lostFoundTypeFilter);
  }

  if (lostFoundCategoryFilter && lostFoundCategoryFilter.toLowerCase() !== 'all') {
    filtered = filtered.filter(it => String(it.category || '').toLowerCase() === lostFoundCategoryFilter.toLowerCase());
  }

  const rawSearch = (document.getElementById('lostFoundSearchInput')?.value || '').trim().toLowerCase();
  if (rawSearch) {
    const tokens = rawSearch.split(/\s+/).filter(Boolean);
    filtered = filtered.filter(it => {
      const hay = `${it.title} ${it.description} ${it.location} ${it.category} ${it.poster_name}`.toLowerCase();
      return tokens.every(tok => hay.includes(tok));
    });
  }

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full py-14 px-6 text-center bg-white rounded-2xl border border-dashed border-slate-200 space-y-3">
        <div class="w-12 h-12 mx-auto rounded-2xl bg-orange-50 text-orange-500 flex items-center justify-center text-lg">
          <i class="fa-solid fa-magnifying-glass-location"></i>
        </div>
        <div>
          <h3 class="text-sm font-bold text-slate-900">No Lost &amp; Found Reports Yet</h3>
          <p class="text-xs text-slate-500 mt-1">Be the first to report a lost or found item on campus.</p>
        </div>
        <button type="button" onclick="openLostFoundModal()" class="px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold shadow-xs transition cursor-pointer inline-flex items-center gap-1.5">
          <i class="fa-solid fa-plus text-[11px]"></i>
          <span>Report Lost / Found</span>
        </button>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered.map(post => {
    const isResolved = post.status === 'resolved';
    const isOwner = isLostFoundOwner(post, currentUser);
    const placeholder = getLostFoundCategoryPlaceholder(post.category);
    const dateLabel = post.date
      ? new Date(post.date + (post.date.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : formatRelativeTimestamp(post.created_at);

    let badgeHtml = '';
    if (isResolved) {
      badgeHtml = `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200 uppercase tracking-wide">RETURNED / RESOLVED</span>`;
    } else if (post.type === 'found') {
      badgeHtml = `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 uppercase tracking-wide">FOUND</span>`;
    } else {
      badgeHtml = `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200 uppercase tracking-wide">LOST</span>`;
    }

    const safeId = String(post.id).replace(/'/g, "\\'");

    return `
      <article class="bg-white rounded-2xl border border-slate-100 shadow-xs hover:shadow-md transition overflow-hidden flex flex-col justify-between ${isResolved ? 'opacity-80' : ''}">
        <div>
          <div class="relative aspect-[4/3] bg-slate-50 overflow-hidden border-b border-slate-100 flex items-center justify-center">
            ${post.image_url
              ? `<img src="${escapeHtml(post.image_url)}" alt="${escapeHtml(post.title)}" loading="lazy" onerror="this.remove();" class="w-full h-full object-cover" />`
              : `<div class="w-16 h-16 rounded-2xl ${placeholder.bg} flex items-center justify-center text-2xl"><i class="fa-solid ${placeholder.icon}"></i></div>`
            }
            <div class="absolute top-3 left-3">${badgeHtml}</div>
            <span class="absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-white/95 text-slate-700 border border-slate-200/80 text-[10px] font-semibold">
              ${escapeHtml(post.category)}
            </span>
          </div>

          <div class="p-4 space-y-2">
            <h3 class="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">${escapeHtml(post.title)}</h3>
            ${post.description ? `<p class="text-xs text-slate-500 line-clamp-2 leading-relaxed">${escapeHtml(post.description)}</p>` : ''}
            <div class="pt-1 space-y-1 text-[11px] text-slate-500">
              <div class="flex items-center gap-1.5 truncate">
                <i class="fa-solid fa-location-dot text-orange-500 text-[10px] w-3.5 text-center shrink-0"></i>
                <span class="truncate">${escapeHtml(post.location)}</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-1.5 truncate">
                  <i class="fa-regular fa-calendar text-slate-400 text-[10px] w-3.5 text-center shrink-0"></i>
                  <span>${escapeHtml(dateLabel)}</span>
                </span>
                <span class="inline-flex items-center gap-1 text-slate-600 font-medium truncate">
                  <i class="fa-regular fa-user text-slate-400 text-[10px]"></i>
                  <span class="truncate">${escapeHtml(post.poster_name)}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        <div class="px-4 pb-4 pt-2 border-t border-slate-100 flex items-center gap-2 flex-wrap">
          ${!isResolved && !isOwner ? `
            <button type="button"
                    onclick="claimOrFoundLostItem('${safeId}')"
                    class="flex-1 py-2 px-3 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold transition active:scale-95 inline-flex items-center justify-center gap-1.5 cursor-pointer">
              <i class="fa-regular fa-comment-dots text-[11px]"></i>
              <span>I Found This / Claim</span>
            </button>
          ` : ''}

          ${isOwner ? `
            ${!isResolved ? `
              <button type="button"
                      onclick="handleResolveLostFound('${safeId}')"
                      class="flex-1 py-2 px-3 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold transition cursor-pointer inline-flex items-center justify-center gap-1.5">
                <i class="fa-solid fa-check text-[10px]"></i>
                <span>Mark as Resolved</span>
              </button>
            ` : `
              <span class="flex-1 py-2 px-3 rounded-full bg-slate-100 text-slate-500 text-xs font-semibold text-center">Resolved</span>
            `}
            <button type="button"
                    onclick="handleDeleteLostFound('${safeId}')"
                    class="py-2 px-3 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition cursor-pointer inline-flex items-center justify-center gap-1">
              <i class="fa-regular fa-trash-can text-[11px]"></i>
              <span>Delete</span>
            </button>
          ` : ''}
        </div>
      </article>
    `;
  }).join('');
}

function openLostFoundModal() {
  if (!currentUser) {
    pendingAuthAction = () => openLostFoundModal();
    openAuthModal('login', 'Please sign in to report a Lost or Found item on campus.');
    return;
  }

  const modal = document.getElementById('lostFoundModal');
  const dateInput = document.getElementById('lfDateInput');
  if (dateInput && !dateInput.value) {
    dateInput.value = new Date().toISOString().slice(0, 10);
  }
  if (modal) {
    modal.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
  }
}

function closeLostFoundModal() {
  const modal = document.getElementById('lostFoundModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
}

function previewLostFoundImageUrl(urlVal) {
  const trimmed = String(urlVal || '').trim();
  const wrap = document.getElementById('lfImagePreviewWrap');
  const img = document.getElementById('lfImagePreviewImg');
  if (!wrap || !img) return;
  if (/^https?:\/\/.+/i.test(trimmed) || /^data:image\//i.test(trimmed)) {
    img.src = trimmed;
    wrap.classList.remove('hidden');
    wrap.classList.add('flex');
  } else if (!lostFoundPendingPhotoDataUrl) {
    wrap.classList.add('hidden');
    wrap.classList.remove('flex');
  }
}

function handleLostFoundFileUpload(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const imgObj = new Image();
    imgObj.onload = () => {
      const maxDim = 480;
      let w = imgObj.width || 480;
      let h = imgObj.height || 360;
      if (w > maxDim || h > maxDim) {
        const scale = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(imgObj, 0, 0, w, h);
      lostFoundPendingPhotoDataUrl = canvas.toDataURL('image/jpeg', 0.7);
      previewLostFoundImageUrl(lostFoundPendingPhotoDataUrl);
    };
    imgObj.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function clearLostFoundImage() {
  lostFoundPendingPhotoDataUrl = null;
  const urlInput = document.getElementById('lfImageUrlInput');
  const fileInput = document.getElementById('lfImageFileInput');
  const wrap = document.getElementById('lfImagePreviewWrap');
  if (urlInput) urlInput.value = '';
  if (fileInput) fileInput.value = '';
  if (wrap) {
    wrap.classList.add('hidden');
    wrap.classList.remove('flex');
  }
}

async function handleLostFoundSubmit(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  if (!currentUser) {
    closeLostFoundModal();
    openAuthModal('login', 'Please sign in to submit a Lost & Found report.');
    return;
  }

  const typeEl = document.querySelector('input[name="lfType"]:checked');
  const title = (document.getElementById('lfTitleInput')?.value || '').trim();
  const category = (document.getElementById('lfCategoryInput')?.value || 'Other').trim();
  const location = (document.getElementById('lfLocationInput')?.value || '').trim();
  const itemDate = (document.getElementById('lfDateInput')?.value || '').trim() || new Date().toISOString().slice(0, 10);
  const description = (document.getElementById('lfDescriptionInput')?.value || '').trim();
  const imageUrlVal = (document.getElementById('lfImageUrlInput')?.value || '').trim();
  const finalImage = lostFoundPendingPhotoDataUrl || imageUrlVal || null;

  if (!title || !category || !location) {
    showToast('Please fill out Title, Category, and Location.', 'warning');
    return;
  }

  const submitBtn = document.getElementById('lfSubmitBtn');
  const spinner = document.getElementById('lfSubmitSpinner');
  const label = document.getElementById('lfSubmitLabel');
  if (submitBtn) submitBtn.disabled = true;
  if (spinner) spinner.classList.remove('hidden');
  if (label) label.textContent = 'Posting...';

  try {
    const res = await SupabaseService.createLostFoundItem({
      poster_name: currentUser.name || currentUser.full_name || 'CampusKart Student',
      type: typeEl ? typeEl.value : 'lost',
      title,
      category,
      location,
      item_date: itemDate,
      description,
      image_url: finalImage
    });

    if (!res || !res.success || !res.data) {
      if (res?.code === 'AUTH_REQUIRED') {
        closeLostFoundModal();
        openAuthModal('login', 'Please sign in to post on Lost & Found.');
      }
      showToast(res?.error || 'Could not save Lost & Found report.', 'error');
      return;
    }

    const mapped = mapDbRowToLostFoundItem(res.data);
    if (mapped && !lostFoundItems.some(it => String(it.id) === String(mapped.id))) {
      lostFoundItems.unshift(mapped);
    }
    lostFoundFeedError = null;
    lostFoundFeedLoaded = true;

    document.getElementById('lostFoundForm')?.reset();
    clearLostFoundImage();
    closeLostFoundModal();
    renderLostFoundBoard();
    showToast('Lost & Found report posted!', 'success');
  } catch (err) {
    console.error('handleLostFoundSubmit error:', err);
    showToast(err?.message || 'Failed to post report.', 'error');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    if (spinner) spinner.classList.add('hidden');
    if (label) label.textContent = 'Post Report';
  }
}

async function handleResolveLostFound(itemId) {
  const res = await SupabaseService.resolveLostFoundItem(itemId);
  if (!res || !res.success) {
    showToast(res?.error || 'Could not mark item as resolved.', 'error');
    return;
  }
  const target = lostFoundItems.find(it => String(it.id) === String(itemId));
  if (target) target.status = 'resolved';
  renderLostFoundBoard();
  showToast('Marked as Returned / Resolved!', 'success');
}

async function handleDeleteLostFound(itemId) {
  const res = await SupabaseService.deleteLostFoundItem(itemId);
  if (!res || !res.success) {
    showToast(res?.error || 'Could not delete this report.', 'error');
    return;
  }
  lostFoundItems = lostFoundItems.filter(it => String(it.id) !== String(itemId));
  renderLostFoundBoard();
  showToast('Lost & Found report deleted.', 'info');
}

function claimOrFoundLostItem(itemId) {
  const post = lostFoundItems.find(it => String(it.id) === String(itemId));
  if (!post) return;

  if (!currentUser) {
    pendingAuthAction = () => claimOrFoundLostItem(itemId);
    openAuthModal('login', `Please sign in to message ${post.poster_name} about "${post.title}".`);
    return;
  }

  if (isLostFoundOwner(post, currentUser)) {
    showToast('You posted this report. Peers can message you here to claim or return it.', 'info');
    return;
  }

  const actionPhrase = post.type === 'found' ? 'claim' : 'let you know I may have found';
  const prefill = `Hi ${post.poster_name}, I saw your ${post.type.toUpperCase()} report for "${post.title}" (${post.location}) on CampusKart and would like to ${actionPhrase} it.`;

  openChatDrawer({
    itemId: `lost-found-${post.id}`,
    itemTitle: `${post.type === 'found' ? 'Found' : 'Lost'}: ${post.title}`,
    peerAuthId: post.user_id,
    peerId: post.user_id || post.poster_name,
    peerName: post.poster_name,
    prefillMessage: prefill
  });
}

const STORAGE_COMMUNITY_LAST_SEEN_KEY = 'campuskart_community_last_seen_at';

function getCommunityLastSeenMs() {
  try {
    const raw = localStorage.getItem(STORAGE_COMMUNITY_LAST_SEEN_KEY);
    if (!raw) return 0;
    const asNum = Number(raw);
    if (!Number.isNaN(asNum) && asNum > 0) return asNum;
    const asDate = new Date(raw).getTime();
    return Number.isNaN(asDate) ? 0 : asDate;
  } catch (_) {
    return 0;
  }
}

function getUnseenCommunityPostCount() {
  if (currentActiveView === 'community') return 0;
  const lastSeenMs = getCommunityLastSeenMs();
  return (Array.isArray(wantedRequests) ? wantedRequests : []).filter(r => {
    if (!r || (r.status || 'Open') !== 'Open') return false;
    if (currentUser && isCommunityPostOwner(r, currentUser)) return false;
    const postMs = r.created_at ? new Date(r.created_at).getTime() : 0;
    return !Number.isNaN(postMs) && postMs > lastSeenMs;
  }).length;
}

function updateCommunityBadgeUI(explicitCount = null) {
  const navBadge = document.getElementById('navWantedCount');
  const drawerBadge = document.getElementById('drawerWantedBadge');
  const count = typeof explicitCount === 'number' ? explicitCount : getUnseenCommunityPostCount();
  [navBadge, drawerBadge].forEach(el => {
    if (!el) return;
    el.textContent = count;
    if (count > 0) el.classList.remove('hidden');
    else el.classList.add('hidden');
  });
}

function markCommunityPostsSeen() {
  const maxPostMs = (Array.isArray(wantedRequests) ? wantedRequests : []).reduce((max, r) => {
    const ts = r && r.created_at ? new Date(r.created_at).getTime() : 0;
    return !Number.isNaN(ts) && ts > max ? ts : max;
  }, 0);
  const seenIso = new Date(Math.max(maxPostMs, Date.now())).toISOString();
  try {
    localStorage.setItem(STORAGE_COMMUNITY_LAST_SEEN_KEY, seenIso);
  } catch (_) {}
  updateCommunityBadgeUI(0);
}

function renderWantedBoard() {
  const grid = document.getElementById('wantedRequestsGrid');
  const openBadge = document.getElementById('wantedOpenCountBadge');
  const summaryEl = document.getElementById('wantedBoardSummaryText');
  const searchTerm = (document.getElementById('communitySearchInput')?.value || '').trim().toLowerCase();

  const openCount = wantedRequests.filter(r => (r.status || 'Open') === 'Open').length;

  if (openBadge) {
    openBadge.textContent = `${openCount} Open Post${openCount === 1 ? '' : 's'}`;
  }
  if (currentActiveView === 'community') {
    markCommunityPostsSeen();
  } else {
    updateCommunityBadgeUI();
  }

  if (!grid) return;

  if (communityFeedError) {
    if (summaryEl) {
      summaryEl.textContent = 'Server sync unavailable';
    }
    grid.innerHTML = `
      <div id="communityServerErrorBanner" class="py-10 px-6 text-center bg-rose-50/70 rounded-2xl border border-rose-200 space-y-3">
        <div class="w-12 h-12 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center text-lg">
          <i class="fa-solid fa-triangle-exclamation"></i>
        </div>
        <div class="space-y-1">
          <h3 class="text-sm font-bold text-slate-900">Unable to Load Community Posts from Server</h3>
          <p class="text-xs text-rose-700 max-w-md mx-auto">${escapeHtml(communityFeedError)}</p>
        </div>
        <button type="button" onclick="loadCommunityPostsFromServer(true)" class="px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5">
          <i class="fa-solid fa-rotate-right text-[11px]"></i>
          <span>Retry Server Sync</span>
        </button>
      </div>
    `;
    return;
  }

  let filtered = [...wantedRequests];

  if (currentWantedFilter === 'Open') {
    filtered = filtered.filter(r => (r.status || 'Open') === 'Open');
  } else if (currentWantedFilter === 'mine') {
    if (currentUser) {
      filtered = filtered.filter(r => isCommunityPostOwner(r, currentUser));
    } else {
      filtered = [];
    }
  } else if (currentWantedFilter && currentWantedFilter !== 'all') {
    filtered = filtered.filter(r =>
      getCommunityPostCategory(r) === currentWantedFilter ||
      r.urgency === currentWantedFilter
    );
  }

  if (communityDeptFilter && communityDeptFilter !== 'All') {
    filtered = filtered.filter(r => matchesCommunityDepartment(r, communityDeptFilter));
  }

  if (searchTerm) {
    const tokens = searchTerm.replace(/\s+/g, ' ').split(' ').filter(Boolean);
    filtered = filtered.filter(r => {
      const hay = `${r.title || ''} ${r.course_code || ''} ${r.contact_note || ''} ${r.student_name || ''} ${r.department || ''}`.toLowerCase();
      return tokens.every(tok => hay.includes(tok));
    });
  }

  // Sort Open posts first, then Trending (upvotes) or Latest
  filtered.sort((a, b) => {
    const aOpen = (a.status || 'Open') === 'Open' ? 0 : 1;
    const bOpen = (b.status || 'Open') === 'Open' ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    if (communitySortMode === 'trending') {
      const aVotes = typeof a.upvotes === 'number' ? a.upvotes : 3;
      const bVotes = typeof b.upvotes === 'number' ? b.upvotes : 3;
      if (bVotes !== aVotes) return bVotes - aVotes;
    }
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });

  if (summaryEl) {
    summaryEl.textContent = `Showing ${filtered.length} of ${wantedRequests.length} post${wantedRequests.length === 1 ? '' : 's'}`;
  }

  if (filtered.length === 0) {
    const isMine = currentWantedFilter === 'mine';
    grid.innerHTML = `
      <div class="py-12 px-6 text-center bg-white rounded-2xl border border-dashed border-slate-200">
        <div class="w-12 h-12 mx-auto mb-3 rounded-2xl bg-orange-50 text-orange-500 flex items-center justify-center text-lg">
          <i class="fa-solid fa-comments"></i>
        </div>
        <h3 class="text-sm font-bold text-slate-900 mb-1">
          ${isMine && !currentUser ? 'Log in to view your Community posts' : 'No Community Posts Match'}
        </h3>
        <p class="text-xs text-slate-500 mb-4 max-w-md mx-auto">
          ${isMine ? 'Ask a question, share study notes, or post what textbooks and lab kits you need.' : 'Start a discussion or post a wanted request above for NUB peers to answer.'}
        </p>
        <button type="button" onclick="openWantedRequestModal()" class="px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold transition cursor-pointer">
          + Detailed Wanted Request
        </button>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered.map(req => {
    const isFulfilled = (req.status || 'Open') === 'Fulfilled';
    const isOwner = isCommunityPostOwner(req, currentUser);
    const postCat = getCommunityPostCategory(req);
    const shortDept = (req.department || 'NUB').replace(/Computer Science & Engineering \(CSE\)/i, 'CSE');
    const votes = typeof req.upvotes === 'number' ? req.upvotes : 3;

    const actionHtml = isOwner
      ? `<div class="flex items-center gap-1.5">
           <button type="button"
                   onclick="handleToggleWantedStatus('${req.id}')"
                   class="py-1.5 px-3 rounded-full text-[11px] font-semibold transition flex items-center gap-1.5 active:scale-95 cursor-pointer ${isFulfilled ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200' : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'}">
             <i class="fa-solid ${isFulfilled ? 'fa-arrow-rotate-left' : 'fa-circle-check'} text-[10px]"></i>
             <span>${isFulfilled ? 'Reopen' : 'Mark Fulfilled'}</span>
           </button>
           <button type="button"
                   onclick="handleDeleteWantedRequest('${req.id}')"
                   aria-label="Delete post"
                   class="w-7 h-7 rounded-full bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 flex items-center justify-center transition cursor-pointer">
             <i class="fa-solid fa-trash-can text-[10px]"></i>
           </button>
         </div>`
      : (isFulfilled
          ? `<span class="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">✓ Fulfilled</span>`
          : `<button type="button"
                     onclick="respondToWantedRequest('${req.id}')"
                     class="py-1.5 px-3.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-semibold shadow-xs transition flex items-center gap-1.5 active:scale-95 cursor-pointer">
               <i class="fa-regular fa-comment-dots text-[11px]"></i>
               <span>Responses / Chat</span>
             </button>`);

    return `
      <article class="wanted-card bg-white rounded-2xl border border-slate-100 p-4 sm:p-5 space-y-3 ${isFulfilled ? 'opacity-75' : ''}">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <img src="${getStudentAvatarFallback(req.student_name || 'Student')}" alt="${escapeHtml(req.student_name)}" class="w-9 h-9 rounded-full object-cover ring-1 ring-orange-100 shrink-0" />
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <p class="font-bold text-slate-900 truncate text-xs">${escapeHtml(req.student_name)}</p>
                <span class="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-[10px] font-bold">${escapeHtml(postCat)}</span>
              </div>
              <p class="text-[11px] text-slate-400 truncate">${escapeHtml(shortDept)} &bull; ${formatRelativeTimestamp(req.created_at)}</p>
            </div>
          </div>

          <span class="status-pill ${isFulfilled ? 'status-completed' : 'status-available'} shrink-0">
            <i class="fa-solid ${isFulfilled ? 'fa-check' : 'fa-circle-dot'} text-[9px]"></i>
            <span>${isFulfilled ? 'Resolved' : 'Active'}</span>
          </span>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-[11px] font-mono text-orange-600 font-bold bg-orange-50 px-2 py-0.5 rounded-md">${escapeHtml(req.course_code || 'General')}</span>
            ${req.budget_range ? `<span class="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">Budget: ${escapeHtml(req.budget_range)}</span>` : ''}
          </div>
          <h3 class="text-sm sm:text-base font-bold text-slate-900 leading-snug ${isFulfilled ? 'line-through text-slate-400' : ''}">
            ${escapeHtml(req.title)}
          </h3>
          ${req.contact_note ? `<p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(req.contact_note)}</p>` : ''}
        </div>

        <div class="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2">
            <button type="button"
                    onclick="handleUpvoteCommunityPost('${req.id}')"
                    class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${req.upvoted_by_me ? 'bg-orange-50 border-orange-200 text-orange-600' : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-orange-200'}">
              <i class="fa-${req.upvoted_by_me ? 'solid' : 'regular'} fa-thumbs-up text-[11px]"></i>
              <span>${votes} Helpful</span>
            </button>
            <button type="button"
                    onclick="toggleCommunityReplyBox('${req.id}')"
                    class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border border-slate-200 bg-slate-50 hover:border-orange-200 text-slate-600 transition cursor-pointer">
              <i class="fa-regular fa-comment text-[11px]"></i>
              <span>${(req.replies && req.replies.length) || 0} Replies</span>
            </button>
          </div>

          ${actionHtml}
        </div>

        <!-- Inline Expandable Reply / Answer Thread -->
        <div id="communityReplies-${req.id}" class="${req._showReplies ? '' : 'hidden'} community-reply-box pt-3 mt-1 border-t border-slate-100 bg-slate-50/70 rounded-xl p-3 space-y-2.5">
          ${Array.isArray(req.replies) && req.replies.length > 0 ? `
            <div class="space-y-2">
              ${req.replies.map(rep => `
                <div class="bg-white rounded-xl p-2.5 border border-slate-100 text-xs">
                  <div class="flex items-center justify-between text-[11px] mb-0.5">
                    <span class="font-bold text-slate-800">${escapeHtml(rep.authorName || 'Student')}</span>
                    <span class="text-slate-400">${formatRelativeTimestamp(rep.createdAt)}</span>
                  </div>
                  <p class="text-slate-600">${escapeHtml(rep.text)}</p>
                </div>
              `).join('')}
            </div>
          ` : `<p class="text-[11px] text-slate-400">No replies yet. Share an answer or meetup offer below.</p>`}

          <form onsubmit="handleAddCommunityReply(event, '${req.id}')" class="flex gap-2">
            <input type="text" required maxlength="200" placeholder="Write a helpful answer or offer..." class="flex-1 text-xs px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500" />
            <button type="submit" class="px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold transition cursor-pointer shrink-0">Reply</button>
          </form>
        </div>
      </article>
    `;
  }).join('');
}

function toggleCommunityReplyBox(reqId) {
  const req = wantedRequests.find(r => String(r.id) === String(reqId));
  if (req) {
    req._showReplies = !req._showReplies;
  }
  const el = document.getElementById(`communityReplies-${reqId}`);
  if (el) el.classList.toggle('hidden');
}

async function handleAddCommunityReply(e, reqId) {
  e.preventDefault();
  if (!currentUser) {
    openAuthModal('login', 'Please log in to reply to community posts.');
    return;
  }
  const input = e.target.querySelector('input');
  const text = (input?.value || '').trim();
  if (!text) return;

  const req = wantedRequests.find(r => String(r.id) === String(reqId));
  if (!req) return;
  if (!Array.isArray(req.replies)) req.replies = [];
  req.replies.push({
    id: `rep-${Date.now()}`,
    authorName: currentUser.name || 'Community Member',
    text,
    createdAt: new Date().toISOString()
  });
  req._showReplies = true;
  saveWantedRequestsToStorage();
  renderWantedBoard();
  showToast('Reply posted!', 'success');

  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.updateCommunityPostFields === 'function' && !String(req.id).startsWith('req-')) {
    const res = await SupabaseService.updateCommunityPostFields(req.id, { replies: req.replies });
    if (res && !res.success) {
      console.error('[Community] Reply sync error:', res.error);
      showToast(`Reply saved locally only: ${res.error}`, 'warning');
    }
  }
}

function renderDashboardWantedPanel() {
  if (!currentUser) return;
  const panel = document.getElementById('dashWantedPanel');
  if (!panel) return;

  const myRequests = wantedRequests.filter(r => isCommunityPostOwner(r, currentUser));
  if (myRequests.length === 0) {
    panel.innerHTML = `
      <div class="py-12 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 p-6">
        <div class="w-12 h-12 mx-auto mb-2 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center text-xl shadow-sm">
          <i class="fa-solid fa-bullhorn"></i>
        </div>
        <h4 class="text-sm font-bold text-slate-800">No Wanted Requests Yet</h4>
        <p class="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">Looking for a textbook, calculator, or lab kit? Post a request so NUB peers can help.</p>
        <button type="button" onclick="closeDashboardModal(); openWantedRequestModal();" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition inline-flex items-center gap-1.5 active:scale-95 cursor-pointer">
          <i class="fa-solid fa-plus text-[10px]"></i>
          <span>Post Wanted Request</span>
        </button>
      </div>
    `;
    return;
  }

  panel.innerHTML = myRequests.map(req => {
    const isFulfilled = (req.status || 'Open') === 'Fulfilled';
    const urgencyMeta = getWantedUrgencyMeta(req.urgency);
    return `
      <div class="p-4 bg-white rounded-2xl border ${isFulfilled ? 'border-slate-200/70 bg-slate-50/40 opacity-85' : 'border-slate-200 shadow-xs'} flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0 space-y-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="${urgencyMeta.badgeClass} inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold">${urgencyMeta.label}</span>
            <span class="status-pill ${isFulfilled ? 'status-completed' : 'status-available'}">${isFulfilled ? 'Fulfilled' : 'Open'}</span>
            <span class="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-bold">${escapeHtml(req.course_code || 'General')}</span>
          </div>
          <h4 class="text-sm font-bold text-slate-900 truncate ${isFulfilled ? 'line-through text-slate-500' : ''}">${escapeHtml(req.title)}</h4>
          <p class="text-xs text-slate-500 truncate">${req.budget_range ? `Budget: ${escapeHtml(req.budget_range)}` : 'Open budget'} &bull; ${formatRelativeTimestamp(req.created_at)}</p>
        </div>

        <div class="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <button type="button" onclick="handleToggleWantedStatus('${req.id}')" class="px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 active:scale-95 cursor-pointer ${isFulfilled ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200' : 'bg-emerald-600 hover:bg-emerald-700 text-white'}">
            <i class="fa-solid ${isFulfilled ? 'fa-arrow-rotate-left' : 'fa-circle-check'} text-[10px]"></i>
            <span>${isFulfilled ? 'Reopen' : 'Mark as Fulfilled'}</span>
          </button>
          <button type="button" onclick="handleDeleteWantedRequest('${req.id}')" class="px-3 py-1.5 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 border border-slate-200 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer">
            <i class="fa-solid fa-trash-can text-[10px]"></i>
            <span>Delete</span>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

async function handleToggleWantedStatus(requestId) {
  const req = wantedRequests.find(r => String(r.id) === String(requestId));
  if (!req || !currentUser) return;

  if (!isCommunityPostOwner(req, currentUser)) {
    showToast('You can only update your own Community posts.', 'warning');
    return;
  }

  const nextStatus = (req.status || 'Open') === 'Fulfilled' ? 'Open' : 'Fulfilled';
  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.updateRequestStatus === 'function' && !String(req.id).startsWith('req-')) {
    const res = await SupabaseService.updateRequestStatus(req.id, nextStatus);
    if (res && !res.success) {
      console.error('[Community] Status update error:', res.error);
      showToast(`Could not update post status: ${res.error}`, 'error');
      return;
    }
  }

  req.status = nextStatus;
  saveWantedRequestsToStorage();
  renderWantedBoard();
  renderDashboard();

  showToast({
    title: nextStatus === 'Fulfilled' ? 'Request Fulfilled!' : 'Request Reopened',
    message: `"${req.title}" marked as ${nextStatus}.`,
    type: 'success',
    actionType: 'status_updated',
    icon: 'fa-solid fa-circle-check'
  });
}

async function handleDeleteWantedRequest(requestId) {
  const idx = wantedRequests.findIndex(r => String(r.id) === String(requestId));
  if (idx === -1 || !currentUser) return;
  const req = wantedRequests[idx];

  if (!isCommunityPostOwner(req, currentUser)) {
    showToast('You can only delete your own Community posts.', 'warning');
    return;
  }

  if (!confirm(`Delete your Community post "${req.title}"?`)) return;

  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.deleteRequest === 'function' && !String(req.id).startsWith('req-')) {
    const res = await SupabaseService.deleteRequest(req.id);
    if (res && !res.success) {
      console.error('[Community] Delete error:', res.error);
      showToast(`Could not delete post: ${res.error}`, 'error');
      return;
    }
  }

  wantedRequests.splice(idx, 1);
  saveWantedRequestsToStorage();
  renderWantedBoard();
  renderDashboard();

  showToast(`🗑️ Community post "${req.title}" removed.`, 'info');
}

/**
 * =========================================================================
 * END-TO-END 1-ON-1 REALTIME MESSAGING ENGINE (Supabase Realtime + Drawer)
 * =========================================================================
 */

const REALTIME_CHAT_STORAGE_KEY = 'campuskart_rt_messages_v1';
let activeChatDrawerContext = null;
let activeChatDrawerMessages = [];
let activeRealtimeChatChannel = null;
let activeRealtimeInboxChannel = null;
let activeRealtimeInboxAuthChannel = null;
let realtimeInboxConversations = [];
let realtimeInboxMessages = [];
let realtimeInboxProfilesMap = {};
let realtimeInboxItemsMap = {};
let localChatBroadcastChannel = null;
const seenDrawerMessageKeys = new Set();

function ensureLocalChatBroadcastChannel() {
  if (localChatBroadcastChannel || typeof BroadcastChannel === 'undefined') {
    return localChatBroadcastChannel;
  }
  try {
    localChatBroadcastChannel = new BroadcastChannel('campuskart_realtime_chat_v1');
    localChatBroadcastChannel.onmessage = (ev) => {
      const payload = ev?.data;
      if (!payload || !payload.message) return;
      const msg = payload.message;
      if (payload.type === 'offer_updated') {
        if (activeChatDrawerContext && String(msg.conversation_id) === String(activeChatDrawerContext.conversationId)) {
          handleIncomingRealtimeMessage(msg, 'UPDATE');
        }
        return;
      }
      if (payload.type === 'new_message') {
        if (activeChatDrawerContext && String(msg.conversation_id) === String(activeChatDrawerContext.conversationId)) {
          handleIncomingRealtimeMessage(msg, 'INSERT');
        } else if (currentUser) {
          handleGlobalIncomingInboxMessage(msg, 'INSERT', 'messages');
        }
      }
    };
  } catch (e) {
    console.warn('BroadcastChannel unavailable:', e);
  }
  return localChatBroadcastChannel;
}

function buildConversationId(itemOrContextId, peerAId, peerBId) {
  const safeContext = String(itemOrContextId || 'general').replace(/[^a-zA-Z0-9_-]/g, '_');
  const sortedPeers = [String(peerAId || 'anonA'), String(peerBId || 'anonB')].sort();
  return `ckdm_${safeContext}__${sortedPeers[0]}__${sortedPeers[1]}`;
}

function loadDrawerMessagesFromStorage(conversationId) {
  try {
    const raw = localStorage.getItem(`${REALTIME_CHAT_STORAGE_KEY}_${conversationId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (e) {
    console.warn('Error reading drawer messages:', e);
  }
  return [];
}

function saveDrawerMessagesToStorage(conversationId, msgs) {
  try {
    localStorage.setItem(`${REALTIME_CHAT_STORAGE_KEY}_${conversationId}`, JSON.stringify(msgs || []));
  } catch (e) {
    console.warn('Error saving drawer messages:', e);
  }
}

function resolveChatDrawerTarget(targetOrConfig) {
  if (typeof targetOrConfig === 'string') {
    let item = items.find(i => String(i.id) === String(targetOrConfig));
    if (!item && targetOrConfig.startsWith('ck-')) {
      const idx = parseInt(targetOrConfig.replace(/\D/g, ''), 10) - 101;
      item = items[idx] || items[0];
    }
    if (!item && items.length > 0) item = items[0];
    if (!item) return null;
    return {
      conversationId: null,
      itemId: String(item.id),
      itemTitle: item.title || 'Item Discussion',
      peerAuthId: item.seller?.authId || (isValidUuidValue(item.seller_id) ? item.seller_id : null),
      peerId: String(item.seller?.studentId || item.seller_student_id || '202110045'),
      peerStudentId: String(item.seller?.studentId || item.seller_student_id || '202110045'),
      peerName: item.seller?.name || 'Verified Seller',
      peerAvatar: item.seller?.avatar || ''
    };
  }

  if (targetOrConfig && typeof targetOrConfig === 'object') {
    const item = targetOrConfig.itemId ? items.find(i => String(i.id) === String(targetOrConfig.itemId)) : null;
    const explicitPeerAuthId = isValidUuidValue(targetOrConfig.peerAuthId)
      ? targetOrConfig.peerAuthId
      : (isValidUuidValue(targetOrConfig.peerId) ? targetOrConfig.peerId : null);
    return {
      conversationId: targetOrConfig.conversationId || null,
      itemId: String(targetOrConfig.itemId || targetOrConfig.requestId || 'general'),
      itemTitle: targetOrConfig.itemTitle || item?.title || 'Item Discussion',
      peerAuthId: explicitPeerAuthId || item?.seller?.authId || null,
      peerId: String(targetOrConfig.peerStudentId || targetOrConfig.peerId || item?.seller?.studentId || '202110045'),
      peerStudentId: String(targetOrConfig.peerStudentId || (!isValidUuidValue(targetOrConfig.peerId) ? targetOrConfig.peerId : '') || item?.seller?.studentId || ''),
      peerName: targetOrConfig.peerName || item?.seller?.name || 'Verified Student',
      peerAvatar: targetOrConfig.peerAvatar || item?.seller?.avatar || '',
      prefillMessage: targetOrConfig.prefillMessage || null
    };
  }

  return null;
}

function updateChatDrawerHeader(itemTitle, peerName, statusLabel = 'Connecting...', isLive = false) {
  const titleEl = document.getElementById('chatItemTitle');
  const peerEl = document.getElementById('chatPeerName');
  if (titleEl) titleEl.textContent = itemTitle || 'Item Discussion';
  if (peerEl) {
    const dotColor = isLive ? 'bg-emerald-400' : 'bg-amber-300';
    peerEl.innerHTML = `<span class="w-2 h-2 rounded-full ${dotColor}"></span> ${escapeHtml(peerName || 'Peer')} &bull; ${escapeHtml(statusLabel)}`;
  }
}

function appendMessageBubble(msg) {
  const myIds = new Set([String(currentUser?.studentId || ''), String(currentUser?.id || '')].filter(Boolean));
  const isMine = myIds.has(String(msg.sender_id || ''));
  const timeStr = msg.created_at
    ? new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Just now';

  const offerAmount = msg.offer_amount !== null && msg.offer_amount !== undefined && Number(msg.offer_amount) > 0
    ? Number(msg.offer_amount)
    : null;

  if (offerAmount !== null) {
    const offerStatus = msg.offer_status || 'Pending';
    let statusBadgeStyle = 'bg-amber-100 text-amber-800 border-amber-200';
    if (offerStatus === 'Accepted') statusBadgeStyle = 'bg-emerald-100 text-emerald-800 border-emerald-200';
    else if (offerStatus === 'Declined') statusBadgeStyle = 'bg-rose-100 text-rose-800 border-rose-200';

    const showSellerActions = !isMine && offerStatus === 'Pending';
    const msgIdAttr = String(msg.id || '').replace(/'/g, "\\'");

    return `
      <div class="flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-1">
        ${!isMine ? `<span class="text-[10px] font-semibold text-slate-500 pl-1">${escapeHtml(msg.sender_name || activeChatDrawerContext?.peerName || 'Peer')}</span>` : ''}
        <div class="offer-bubble-card w-[85%] max-w-[290px] rounded-2xl border ${isMine ? 'border-indigo-200 bg-white' : 'border-indigo-200 bg-white'} p-3.5 shadow-sm space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold text-indigo-700 inline-flex items-center gap-1">
              <span>🏷️ Price Offer</span>
            </span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeStyle}">
              ${escapeHtml(offerStatus)}
            </span>
          </div>
          <div class="flex items-baseline justify-between gap-2">
            <span class="text-lg font-extrabold text-slate-900">৳ ${offerAmount.toLocaleString()}</span>
            <span class="text-[10px] text-slate-400">${escapeHtml(msg.message_text || msg.content || 'Sent a price offer')}</span>
          </div>
          ${showSellerActions ? `
            <div class="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button type="button"
                      onclick="handleOfferDecision('${msgIdAttr}', 'Accepted')"
                      class="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition active:scale-95 cursor-pointer">
                ✓ Accept
              </button>
              <button type="button"
                      onclick="handleOfferDecision('${msgIdAttr}', 'Declined')"
                      class="flex-1 py-1.5 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition active:scale-95 cursor-pointer">
                ✕ Decline
              </button>
            </div>
          ` : ''}
        </div>
        <div class="flex items-center gap-1 text-[10px] text-slate-400 ${isMine ? 'pr-1' : 'pl-1'}">
          <span>${timeStr}</span>
          ${isMine ? `<i class="fa-solid ${msg._pending ? 'fa-clock text-slate-300' : 'fa-check-double text-emerald-500'} text-[9px]"></i>` : ''}
        </div>
      </div>
    `;
  }

  const displayBody = msg.message_text || msg.content || '';
  if (isMine) {
    return `
      <div class="flex flex-col items-end gap-1">
        <div class="max-w-[82%] px-3.5 py-2.5 rounded-2xl rounded-br-sm bg-indigo-600 text-white shadow-xs">
          <p class="text-xs sm:text-sm leading-relaxed whitespace-pre-line break-words">${escapeHtml(displayBody)}</p>
        </div>
        <div class="flex items-center gap-1 text-[10px] text-slate-400 pr-1">
          <span>${timeStr}</span>
          <i class="fa-solid ${msg._pending ? 'fa-clock text-slate-300' : 'fa-check-double text-emerald-500'} text-[9px]"></i>
        </div>
      </div>
    `;
  }

  return `
    <div class="flex flex-col items-start gap-1">
      <span class="text-[10px] font-semibold text-slate-500 pl-1">${escapeHtml(msg.sender_name || activeChatDrawerContext?.peerName || 'Peer')}</span>
      <div class="chat-drawer-bubble-peer max-w-[82%] px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-white border border-slate-200 text-slate-800 shadow-xs">
        <p class="text-xs sm:text-sm leading-relaxed whitespace-pre-line break-words">${escapeHtml(displayBody)}</p>
      </div>
      <span class="text-[10px] text-slate-400 pl-1">${timeStr}</span>
    </div>
  `;
}

function renderDrawerMessages() {
  const container = document.getElementById('chatMessagesContainer');
  if (!container) return;

  if (!activeChatDrawerMessages || activeChatDrawerMessages.length === 0) {
    const peerFirst = (activeChatDrawerContext?.peerName || 'peer').split(' ')[0];
    container.innerHTML = `
      <div class="h-full flex flex-col items-center justify-center text-center px-4 py-8 text-slate-400">
        <div class="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center mb-3 text-lg">
          <i class="fa-regular fa-comments"></i>
        </div>
        <p class="text-xs font-semibold text-slate-600 mb-1">Start your 1-on-1 campus chat</p>
        <p class="text-[11px] leading-relaxed">Message ${escapeHtml(peerFirst)}, send a price offer, or tap a campus meetup pill below.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = activeChatDrawerMessages.map(msg => appendMessageBubble(msg)).join('');
  container.scrollTop = container.scrollHeight;
}

function getMessageDedupeFingerprint(msg) {
  if (msg.client_temp_id) return `tmp:${msg.client_temp_id}`;
  if (msg.id && !String(msg.id).startsWith('local-')) return `db:${msg.id}`;
  const secBucket = msg.created_at ? Math.floor(new Date(msg.created_at).getTime() / 5000) : 0;
  return `txt:${msg.sender_id}:${String(msg.content || msg.message_text || '').trim()}:${msg.offer_amount || ''}:${secBucket}`;
}

function handleIncomingRealtimeMessage(newMsg, eventType = 'INSERT') {
  if (!newMsg || !activeChatDrawerContext) return;
  if (String(newMsg.conversation_id) !== String(activeChatDrawerContext.conversationId)) return;

  if (eventType === 'UPDATE') {
    const targetIdx = activeChatDrawerMessages.findIndex(m =>
      (newMsg.id && String(m.id) === String(newMsg.id)) ||
      (newMsg.client_temp_id && m.client_temp_id === newMsg.client_temp_id)
    );
    if (targetIdx !== -1) {
      activeChatDrawerMessages[targetIdx] = { ...activeChatDrawerMessages[targetIdx], ...newMsg, _pending: false };
      saveDrawerMessagesToStorage(activeChatDrawerContext.conversationId, activeChatDrawerMessages);
      renderDrawerMessages();
    }
    return;
  }

  const myIds = new Set([String(currentUser?.studentId || ''), String(currentUser?.id || ''), String(activeChatDrawerContext.buyerAuthId || '')].filter(Boolean));
  const bodyKey = String(newMsg.message_text || newMsg.content || '').trim();
  const txtKey = `txt:${newMsg.sender_id}:${bodyKey}:${newMsg.offer_amount || ''}`;

  if (myIds.has(String(newMsg.sender_id || ''))) {
    const pendingIdx = activeChatDrawerMessages.findIndex(
      m => m._pending &&
        myIds.has(String(m.sender_id || '')) &&
        String(m.message_text || m.content || '').trim() === bodyKey &&
        String(m.offer_amount || '') === String(newMsg.offer_amount || '')
    );
    if (pendingIdx !== -1) {
      activeChatDrawerMessages[pendingIdx] = { ...newMsg, _pending: false };
      seenDrawerMessageKeys.add(getMessageDedupeFingerprint(newMsg));
      saveDrawerMessagesToStorage(activeChatDrawerContext.conversationId, activeChatDrawerMessages);
      renderDrawerMessages();
      return;
    }
  }

  const fp = getMessageDedupeFingerprint(newMsg);
  if (seenDrawerMessageKeys.has(fp) || seenDrawerMessageKeys.has(txtKey)) {
    return;
  }

  seenDrawerMessageKeys.add(fp);
  seenDrawerMessageKeys.add(txtKey);
  setTimeout(() => seenDrawerMessageKeys.delete(txtKey), 6000);

  activeChatDrawerMessages.push(newMsg);
  saveDrawerMessagesToStorage(activeChatDrawerContext.conversationId, activeChatDrawerMessages);
  renderDrawerMessages();

  if (!myIds.has(String(newMsg.sender_id || '')) && activeChatDrawerContext.buyerAuthId) {
    const msgMs = newMsg.created_at ? new Date(newMsg.created_at).getTime() : Date.now();
    markConversationAsReadLocally(activeChatDrawerContext.conversationId, msgMs, activeChatDrawerContext.buyerAuthId);
    updateUnreadMessagesBadges();
    if (typeof SupabaseService !== 'undefined') {
      SupabaseService.markConversationRead?.(activeChatDrawerContext.conversationId, activeChatDrawerContext.buyerAuthId);
    }
  }
}

async function openChatDrawer(targetOrConfig, initialMessageText = null) {
  const target = resolveChatDrawerTarget(targetOrConfig);
  if (!target) return;

  if (!currentUser) {
    pendingAuthAction = () => openChatDrawer(targetOrConfig, initialMessageText);
    closeDetailsModal();
    openAuthModal('login', `Please sign in with your @nub.ac.bd account to chat with ${target.peerName}.`);
    return;
  }

  const authUserUuid = (typeof SupabaseService !== 'undefined' && typeof SupabaseService.getAuthenticatedUserUuid === 'function')
    ? await SupabaseService.getAuthenticatedUserUuid()
    : (isValidUuidValue(currentUser.id) ? currentUser.id : null);

  if (!authUserUuid) {
    pendingAuthAction = () => openChatDrawer(targetOrConfig, initialMessageText);
    closeDetailsModal();
    showToast({
      title: 'Supabase Sign-In Required',
      message: 'Please sign in with an active @nub.ac.bd Supabase account to use live peer messaging.',
      type: 'warning',
      icon: 'fa-solid fa-user-lock'
    });
    openAuthModal('login', `Sign in with your @nub.ac.bd account to chat with ${target.peerName}.`);
    return;
  }

  const myIds = [String(currentUser.studentId || ''), String(currentUser.id || ''), String(authUserUuid)].filter(Boolean);
  if ((target.peerAuthId && String(target.peerAuthId) === String(authUserUuid)) || (!target.peerAuthId && myIds.includes(String(target.peerId)))) {
    showToast({
      title: 'Action Not Allowed',
      message: 'You cannot start a 1-on-1 chat with yourself on your own listing.',
      type: 'warning'
    });
    return;
  }

  // Pause hero slider & close competing overlays cleanly
  if (typeof window.pauseHeroSliderForOverlay === 'function') {
    window.pauseHeroSliderForOverlay();
  }
  closeDetailsModal();
  closeChatModal();
  closeInboxDrawer();
  toggleOfferInputBar(false);

  const drawer = document.getElementById('chatDrawer');
  const container = document.getElementById('chatMessagesContainer');
  const input = document.getElementById('chatInput');
  if (!drawer) return;

  if (activeRealtimeChatChannel && typeof SupabaseService !== 'undefined') {
    SupabaseService.unsubscribeChannel?.(activeRealtimeChatChannel);
    activeRealtimeChatChannel = null;
  }

  updateChatDrawerHeader(target.itemTitle, target.peerName, 'Connecting...', false);
  showPeerDrawerBackdrop();

  drawer.classList.remove('hidden');
  requestAnimationFrame(() => {
    drawer.classList.remove('translate-x-full');
  });

  if (container) {
    container.innerHTML = `
      <div class="flex items-center justify-center py-10 text-xs text-slate-400 gap-2">
        <i class="fa-solid fa-circle-notch fa-spin text-orange-500"></i>
        <span>Connecting to Supabase chat...</span>
      </div>
    `;
  }

  // Fetch or create the conversation row in Supabase public.conversations
  let dbConversationId = target.conversationId || null;
  let dbConversationRow = null;

  if (!dbConversationId && typeof SupabaseService !== 'undefined' && typeof SupabaseService.getOrCreateConversation === 'function') {
    const convRes = await SupabaseService.getOrCreateConversation({
      itemId: target.itemId,
      buyerId: authUserUuid,
      sellerId: target.peerAuthId,
      peerStudentId: target.peerStudentId || target.peerId
    });

    if (!convRes || !convRes.success || !convRes.data) {
      const errMsg = convRes?.error || 'Could not initialize conversation in Supabase.';
      console.error('Supabase conversation init error:', errMsg, convRes);
      updateChatDrawerHeader(target.itemTitle, target.peerName, 'Connection Error', false);
      showToast({
        title: 'Chat Connection Error',
        message: errMsg,
        type: 'error',
        icon: 'fa-solid fa-triangle-exclamation'
      });
      if (container) {
        container.innerHTML = `
          <div class="h-full flex flex-col items-center justify-center text-center px-5 py-10 text-slate-500">
            <div class="w-11 h-11 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mb-3"><i class="fa-solid fa-circle-exclamation"></i></div>
            <p class="text-xs font-bold text-slate-800 mb-1">Unable to connect to live chat</p>
            <p class="text-[11px] text-rose-600 leading-relaxed">${escapeHtml(errMsg)}</p>
          </div>
        `;
      }
      return;
    }
    dbConversationRow = convRes.data;
    dbConversationId = dbConversationRow.id;
  }

  if (!dbConversationId) {
    updateChatDrawerHeader(target.itemTitle, target.peerName, 'Connection Error', false);
    return;
  }

  const resolvedPeerAuthId = dbConversationRow
    ? (String(dbConversationRow.buyer_id) === String(authUserUuid) ? dbConversationRow.seller_id : dbConversationRow.buyer_id)
    : target.peerAuthId;

  activeChatDrawerContext = {
    conversationId: dbConversationId,
    itemId: target.itemId,
    itemTitle: target.itemTitle,
    buyerAuthId: authUserUuid,
    peerAuthId: resolvedPeerAuthId,
    peerId: target.peerId,
    peerStudentId: target.peerStudentId || target.peerId,
    peerName: target.peerName,
    peerAvatar: target.peerAvatar
  };

  if (dbConversationRow && !realtimeInboxConversations.some(c => String(c.id) === String(dbConversationRow.id))) {
    realtimeInboxConversations.unshift(dbConversationRow);
  }

  seenDrawerMessageKeys.clear();
  activeChatDrawerMessages = [];

  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.subscribeToConversation === 'function') {
    activeRealtimeChatChannel = SupabaseService.subscribeToConversation(
      dbConversationId,
      (incomingMsg, eventType) => {
        handleIncomingRealtimeMessage(incomingMsg, eventType || 'INSERT');
      },
      (subStatus) => {
        if (!activeChatDrawerContext || String(activeChatDrawerContext.conversationId) !== String(dbConversationId)) return;
        if (subStatus === 'SUBSCRIBED') {
          updateChatDrawerHeader(target.itemTitle, target.peerName, 'Connected (Live)', true);
        } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT' || subStatus === 'CLOSED') {
          updateChatDrawerHeader(target.itemTitle, target.peerName, 'Realtime Disconnected', false);
        }
      }
    );
  }

  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.fetchMessages === 'function') {
    try {
      const res = await SupabaseService.fetchMessages(dbConversationId);
      if (!activeChatDrawerContext || String(activeChatDrawerContext.conversationId) !== String(dbConversationId)) return;

      if (res && res.success && Array.isArray(res.data)) {
        activeChatDrawerMessages = res.data;
        seenDrawerMessageKeys.clear();
        activeChatDrawerMessages.forEach(m => seenDrawerMessageKeys.add(getMessageDedupeFingerprint(m)));

        markConversationAsReadLocally(dbConversationId, Date.now(), authUserUuid);
        await SupabaseService.markConversationRead?.(dbConversationId, authUserUuid);
        updateUnreadMessagesBadges();
        const inboxDrawer = document.getElementById('inboxDrawer');
        if (inboxDrawer && !inboxDrawer.classList.contains('hidden')) {
          renderInboxConversations();
        }
      } else {
        const fetchErr = res?.error || 'Failed to load messages from Supabase.';
        console.error('openChatDrawer fetchMessages error:', fetchErr);
        showToast({ title: 'Message Load Error', message: fetchErr, type: 'error' });
        updateChatDrawerHeader(target.itemTitle, target.peerName, 'Sync Error', false);
      }
    } catch (err) {
      console.error('openChatDrawer fetchMessages exception:', err);
      showToast({ title: 'Message Load Error', message: err.message || String(err), type: 'error' });
      updateChatDrawerHeader(target.itemTitle, target.peerName, 'Sync Error', false);
    }
  }

  renderDrawerMessages();

  if (target.prefillMessage && input) {
    input.value = String(target.prefillMessage);
  } else if (initialMessageText && String(initialMessageText).trim()) {
    await sendRealtimeDrawerMessage(String(initialMessageText).trim());
  }

  setTimeout(() => input?.focus(), 140);
}

function closeChatDrawer() {
  const drawer = document.getElementById('chatDrawer');
  toggleOfferInputBar(false);
  if (activeRealtimeChatChannel && typeof SupabaseService !== 'undefined') {
    SupabaseService.unsubscribeChannel?.(activeRealtimeChatChannel);
    activeRealtimeChatChannel = null;
  }
  activeChatDrawerContext = null;

  if (drawer) {
    drawer.classList.add('translate-x-full');
    setTimeout(() => {
      if (!activeChatDrawerContext) {
        drawer.classList.add('hidden');
        hidePeerDrawerBackdrop();
        if (typeof window.resumeHeroSliderForOverlay === 'function') {
          window.resumeHeroSliderForOverlay();
        }
      }
    }, 300);
  } else {
    hidePeerDrawerBackdrop();
    if (typeof window.resumeHeroSliderForOverlay === 'function') {
      window.resumeHeroSliderForOverlay();
    }
  }
}

let isSendingDrawerMessage = false;
let isSendingDrawerOffer = false;

async function handleSendMessage(event) {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  if (isSendingDrawerMessage) return;

  const input = document.getElementById('chatInput');
  const sendBtn = document.getElementById('chatDrawerSendBtn');
  const content = input ? input.value.trim() : '';
  if (!content) return;

  isSendingDrawerMessage = true;
  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending...';
  }
  if (input) input.value = '';

  try {
    await sendRealtimeDrawerMessage(content);
  } finally {
    isSendingDrawerMessage = false;
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.textContent = 'Send';
    }
    input?.focus();
  }
}

async function sendMeetupProposal(locationName) {
  if (!locationName || !activeChatDrawerContext) return;
  const text = `Let's meet at ${locationName} to check and handover the item.`;
  await sendRealtimeDrawerMessage(text);
}

function toggleOfferInputBar(forceState = null) {
  const bar = document.getElementById('chatOfferBar');
  const input = document.getElementById('offerAmountInput');
  if (!bar) return;

  const shouldShow = forceState !== null ? Boolean(forceState) : bar.classList.contains('hidden');
  if (shouldShow) {
    bar.classList.remove('hidden');
    setTimeout(() => input?.focus(), 60);
  } else {
    bar.classList.add('hidden');
    if (input) input.value = '';
  }
}

async function handleSendOfferSubmit(event) {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  if (isSendingDrawerOffer) return;

  const input = document.getElementById('offerAmountInput');
  const offerBtn = document.getElementById('chatOfferSubmitBtn');
  const amount = Number(input?.value || 0);
  if (!amount || amount <= 0 || Number.isNaN(amount)) {
    showToast('Please enter a valid offer amount in ৳.', 'warning');
    input?.focus();
    return;
  }

  isSendingDrawerOffer = true;
  if (offerBtn) {
    offerBtn.disabled = true;
    offerBtn.textContent = 'Sending...';
  }

  try {
    toggleOfferInputBar(false);
    await sendRealtimeDrawerMessage('Sent a price offer', {
      message_text: 'Sent a price offer',
      offer_amount: amount,
      offer_status: 'Pending'
    });
  } finally {
    isSendingDrawerOffer = false;
    if (offerBtn) {
      offerBtn.disabled = false;
      offerBtn.textContent = 'Send Offer';
    }
  }
}

async function handleOfferDecision(messageId, decision) {
  if (!activeChatDrawerContext || !currentUser) return;
  if (decision !== 'Accepted' && decision !== 'Declined') return;

  const targetIdx = activeChatDrawerMessages.findIndex(m => String(m.id) === String(messageId));
  if (targetIdx === -1) return;

  const updatedMsg = {
    ...activeChatDrawerMessages[targetIdx],
    offer_status: decision
  };
  activeChatDrawerMessages[targetIdx] = updatedMsg;
  saveDrawerMessagesToStorage(activeChatDrawerContext.conversationId, activeChatDrawerMessages);
  renderDrawerMessages();

  // Notify peer tab locally
  const bc = ensureLocalChatBroadcastChannel();
  if (bc) {
    try {
      bc.postMessage({ type: 'offer_updated', message: updatedMsg });
    } catch (e) {}
  }

  // Persist to Supabase & broadcast via Realtime channel
  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.updateOfferStatus === 'function' && !String(messageId).startsWith('local-')) {
    try {
      const res = await SupabaseService.updateOfferStatus(messageId, decision);
      if (res && res.success && res.data) {
        activeChatDrawerMessages[targetIdx] = { ...activeChatDrawerMessages[targetIdx], ...res.data };
        saveDrawerMessagesToStorage(activeChatDrawerContext.conversationId, activeChatDrawerMessages);
        renderDrawerMessages();
      }
    } catch (err) {
      console.warn('handleOfferDecision cloud update notice:', err);
    }
  }

  if (activeRealtimeChatChannel && typeof activeRealtimeChatChannel.send === 'function') {
    activeRealtimeChatChannel.send({
      type: 'broadcast',
      event: 'offer_updated',
      payload: updatedMsg
    }).catch(() => {});
  }

  showToast({
    title: decision === 'Accepted' ? 'Offer Accepted!' : 'Offer Declined',
    message: `Price offer of ৳${Number(updatedMsg.offer_amount).toLocaleString()} marked as ${decision}.`,
    type: decision === 'Accepted' ? 'success' : 'info',
    icon: decision === 'Accepted' ? 'fa-solid fa-circle-check' : 'fa-solid fa-circle-xmark'
  });
}

async function sendRealtimeDrawerMessage(content, extraFields = {}) {
  if (!content || !activeChatDrawerContext || !currentUser) return;

  const ctx = activeChatDrawerContext;
  const senderUuid = (typeof SupabaseService !== 'undefined' && typeof SupabaseService.getAuthenticatedUserUuid === 'function')
    ? await SupabaseService.getAuthenticatedUserUuid()
    : (isValidUuidValue(ctx.buyerAuthId) ? ctx.buyerAuthId : null);

  if (!senderUuid) {
    showToast({
      title: 'Supabase Sign-In Required',
      message: 'Active Supabase authentication session required to send messages.',
      type: 'error'
    });
    return;
  }

  const localTempId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();

  const optimisticMsg = {
    id: localTempId,
    client_temp_id: localTempId,
    conversation_id: ctx.conversationId,
    item_id: ctx.itemId,
    item_title: ctx.itemTitle,
    sender_id: senderUuid,
    sender_name: currentUser.name || 'Verified Student',
    sender_avatar: currentUser.avatar || currentUser.avatar_url || null,
    receiver_id: String(ctx.peerAuthId || ctx.peerId || ''),
    receiver_name: ctx.peerName,
    content,
    message_text: extraFields.message_text || content,
    offer_amount: extraFields.offer_amount !== undefined ? extraFields.offer_amount : null,
    offer_status: extraFields.offer_status || null,
    is_read: false,
    created_at: nowIso,
    _pending: true
  };

  seenDrawerMessageKeys.add(getMessageDedupeFingerprint(optimisticMsg));
  seenDrawerMessageKeys.add(`txt:${senderUuid}:${content}:${optimisticMsg.offer_amount || ''}`);
  activeChatDrawerMessages.push(optimisticMsg);
  renderDrawerMessages();

  if (typeof SupabaseService === 'undefined' || typeof SupabaseService.sendMessage !== 'function') {
    activeChatDrawerMessages = activeChatDrawerMessages.filter(m => m.id !== localTempId);
    renderDrawerMessages();
    showToast({ title: 'Message Error', message: 'SupabaseService.sendMessage is unavailable.', type: 'error' });
    return;
  }

  try {
    const res = await SupabaseService.sendMessage({
      conversation_id: ctx.conversationId,
      sender_id: senderUuid,
      message_text: extraFields.message_text || content,
      offer_amount: optimisticMsg.offer_amount,
      offer_status: optimisticMsg.offer_status
    });

    if (!res || !res.success || !res.data) {
      const errMsg = res?.error || 'Could not save message to Supabase public.messages.';
      console.error('Supabase public.messages INSERT failed:', errMsg, res);
      activeChatDrawerMessages = activeChatDrawerMessages.filter(m => m.id !== localTempId);
      renderDrawerMessages();
      showToast({
        title: 'Message Send Failed',
        message: `Supabase error: ${errMsg}`,
        type: 'error',
        icon: 'fa-solid fa-triangle-exclamation'
      });
      return;
    }

    const mergedRecord = {
      ...res.data,
      sender_name: currentUser.name || 'Verified Student',
      message_text: res.data.message_text || optimisticMsg.message_text,
      offer_amount: res.data.offer_amount !== undefined && res.data.offer_amount !== null ? res.data.offer_amount : optimisticMsg.offer_amount,
      offer_status: res.data.offer_status || optimisticMsg.offer_status,
      _pending: false
    };

    const idx = activeChatDrawerMessages.findIndex(m => m.id === localTempId);
    if (idx !== -1) {
      activeChatDrawerMessages[idx] = mergedRecord;
      seenDrawerMessageKeys.add(getMessageDedupeFingerprint(mergedRecord));
      renderDrawerMessages();
    }

    // Update cached inbox state immediately
    const convIdx = realtimeInboxConversations.findIndex(c => String(c.id) === String(ctx.conversationId));
    if (convIdx !== -1) {
      realtimeInboxConversations[convIdx] = {
        ...realtimeInboxConversations[convIdx],
        last_message: mergedRecord.offer_amount
          ? `Price Offer: ৳${Number(mergedRecord.offer_amount).toLocaleString()} (${mergedRecord.offer_status || 'Pending'})`
          : mergedRecord.message_text,
        updated_at: mergedRecord.created_at || nowIso
      };
    }
    if (!realtimeInboxMessages.some(m => String(m.id) === String(mergedRecord.id))) {
      realtimeInboxMessages.push(mergedRecord);
    }
    updateUnreadMessagesBadges();

    if (activeRealtimeChatChannel && typeof activeRealtimeChatChannel.send === 'function') {
      activeRealtimeChatChannel.send({
        type: 'broadcast',
        event: 'new_message',
        payload: mergedRecord
      }).catch(() => {});
    }

    const inboxDrawer = document.getElementById('inboxDrawer');
    if (inboxDrawer && !inboxDrawer.classList.contains('hidden')) {
      renderInboxConversations();
    }
    const dashMessagesPanel = document.getElementById('dashMessagesPanel');
    if (dashMessagesPanel && !dashMessagesPanel.classList.contains('hidden')) {
      renderDashboardMessagesPanel();
    }
  } catch (err) {
    console.error('sendRealtimeDrawerMessage exception:', err);
    activeChatDrawerMessages = activeChatDrawerMessages.filter(m => m.id !== localTempId);
    renderDrawerMessages();
    showToast({
      title: 'Message Send Failed',
      message: `Supabase error: ${err.message || String(err)}`,
      type: 'error'
    });
  }
}

function handleGlobalIncomingInboxMessage(record, eventType = 'INSERT', sourceTable = 'messages') {
  if (!record || !currentUser) return;

  if (sourceTable === 'conversations') {
    const convIdx = realtimeInboxConversations.findIndex(c => String(c.id) === String(record.id));
    if (convIdx !== -1) {
      realtimeInboxConversations[convIdx] = { ...realtimeInboxConversations[convIdx], ...record };
    } else {
      realtimeInboxConversations.unshift(record);
    }
    refreshUserInboxConversations();
    return;
  }

  const belongsToUserConv = realtimeInboxConversations.some(c => String(c.id) === String(record.conversation_id));
  if (!belongsToUserConv) {
    // Refresh from Supabase to verify if a new conversation for this user was created
    refreshUserInboxConversations();
    return;
  }

  if (eventType === 'UPDATE') {
    const idx = realtimeInboxMessages.findIndex(m => m.id && record.id && String(m.id) === String(record.id));
    if (idx !== -1) {
      realtimeInboxMessages[idx] = { ...realtimeInboxMessages[idx], ...record };
    }
    updateUnreadMessagesBadges();
    const inboxDrawer = document.getElementById('inboxDrawer');
    if (inboxDrawer && !inboxDrawer.classList.contains('hidden')) {
      renderInboxConversations();
    }
    return;
  }

  const already = realtimeInboxMessages.some(m => m.id && record.id && String(m.id) === String(record.id));
  if (!already) {
    realtimeInboxMessages.push(record);
  }

  const convIdx = realtimeInboxConversations.findIndex(c => String(c.id) === String(record.conversation_id));
  if (convIdx !== -1) {
    realtimeInboxConversations[convIdx] = {
      ...realtimeInboxConversations[convIdx],
      last_message: record.offer_amount
        ? `Price Offer: ৳${Number(record.offer_amount).toLocaleString()} (${record.offer_status || 'Pending'})`
        : (record.message_text || ''),
      updated_at: record.created_at || new Date().toISOString()
    };
  }

  updateUnreadMessagesBadges();

  const inboxDrawer = document.getElementById('inboxDrawer');
  if (inboxDrawer && !inboxDrawer.classList.contains('hidden')) {
    renderInboxConversations();
  }
  const dashMessagesPanel = document.getElementById('dashMessagesPanel');
  if (dashMessagesPanel && !dashMessagesPanel.classList.contains('hidden')) {
    renderDashboardMessagesPanel();
  }

  const myIds = new Set([String(currentUser.studentId || ''), String(currentUser.id || '')].filter(Boolean));
  if (!myIds.has(String(record.sender_id || '')) && (!activeChatDrawerContext || String(activeChatDrawerContext.conversationId) !== String(record.conversation_id))) {
    const conv = realtimeInboxConversations.find(c => String(c.id) === String(record.conversation_id));
    const peerProfile = realtimeInboxProfilesMap[String(record.sender_id || '')];
    const itemMeta = conv ? (realtimeInboxItemsMap[String(conv.item_id)] || items.find(it => String(it.id) === String(conv.item_id))) : null;
    const preview = record.offer_amount ? `Price Offer: ৳${record.offer_amount}` : (record.message_text || '');
    showToast({
      title: `New message from ${peerProfile?.full_name || 'Peer'}`,
      message: `${itemMeta?.title ? `[${itemMeta.title}] ` : ''}${preview}`,
      type: 'info',
      icon: 'fa-regular fa-comments'
    });
  }
}

async function refreshUserInboxConversations() {
  if (!currentUser || typeof SupabaseService === 'undefined' || typeof SupabaseService.fetchUserConversations !== 'function') {
    updateUnreadMessagesBadges();
    return;
  }

  try {
    const authUuid = (typeof SupabaseService.getAuthenticatedUserUuid === 'function')
      ? await SupabaseService.getAuthenticatedUserUuid()
      : (isValidUuidValue(currentUser.id) ? currentUser.id : null);

    if (!authUuid) {
      realtimeInboxConversations = [];
      realtimeInboxMessages = [];
      updateUnreadMessagesBadges();
      return;
    }

    const res = await SupabaseService.fetchUserConversations(authUuid, currentUser.id);
    if (res && res.success) {
      realtimeInboxConversations = Array.isArray(res.conversations) ? res.conversations : [];
      realtimeInboxMessages = Array.isArray(res.data) ? res.data : [];
      if (res.profilesMap) {
        realtimeInboxProfilesMap = Object.assign({}, realtimeInboxProfilesMap, res.profilesMap);
      }
      if (res.itemsMap) {
        realtimeInboxItemsMap = Object.assign({}, realtimeInboxItemsMap, res.itemsMap);
      }
      const inboxDrawer = document.getElementById('inboxDrawer');
      if (inboxDrawer && !inboxDrawer.classList.contains('hidden')) {
        markAllInboxConversationsAsReadLocally(authUuid);
        updateUnreadMessagesBadges();
        renderInboxConversations();
      } else {
        updateUnreadMessagesBadges();
      }
      const dashMessagesPanel = document.getElementById('dashMessagesPanel');
      if (dashMessagesPanel && !dashMessagesPanel.classList.contains('hidden')) {
        renderDashboardMessagesPanel();
      }
    }
  } catch (err) {
    console.warn('refreshUserInboxConversations notice:', err);
  }
}

async function initRealtimeUserInbox() {
  if (activeRealtimeInboxChannel && typeof SupabaseService !== 'undefined') {
    SupabaseService.unsubscribeChannel?.(activeRealtimeInboxChannel);
    activeRealtimeInboxChannel = null;
  }
  if (activeRealtimeInboxAuthChannel && typeof SupabaseService !== 'undefined') {
    SupabaseService.unsubscribeChannel?.(activeRealtimeInboxAuthChannel);
    activeRealtimeInboxAuthChannel = null;
  }

  const authUuid = (typeof SupabaseService !== 'undefined' && typeof SupabaseService.getAuthenticatedUserUuid === 'function')
    ? await SupabaseService.getAuthenticatedUserUuid()
    : (isValidUuidValue(currentUser?.id) ? currentUser.id : null);

  if (!currentUser || !authUuid) {
    realtimeInboxConversations = [];
    realtimeInboxMessages = [];
    updateUnreadMessagesBadges();
    return;
  }

  const handleGlobalEvent = (incoming, eventType, sourceTable) => {
    if (sourceTable === 'messages' && activeChatDrawerContext && String(incoming.conversation_id) === String(activeChatDrawerContext.conversationId)) {
      handleIncomingRealtimeMessage(incoming, eventType || 'INSERT');
    } else {
      handleGlobalIncomingInboxMessage(incoming, eventType || 'INSERT', sourceTable || 'messages');
    }
  };

  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.subscribeToUserInbox === 'function') {
    activeRealtimeInboxChannel = SupabaseService.subscribeToUserInbox(authUuid, handleGlobalEvent);
  }

  await refreshUserInboxConversations();
}

function teardownRealtimeMessaging() {
  if (activeRealtimeInboxChannel && typeof SupabaseService !== 'undefined') {
    SupabaseService.unsubscribeChannel?.(activeRealtimeInboxChannel);
    activeRealtimeInboxChannel = null;
  }
  if (activeRealtimeInboxAuthChannel && typeof SupabaseService !== 'undefined') {
    SupabaseService.unsubscribeChannel?.(activeRealtimeInboxAuthChannel);
    activeRealtimeInboxAuthChannel = null;
  }
  if (activeRealtimeChatChannel && typeof SupabaseService !== 'undefined') {
    SupabaseService.unsubscribeChannel?.(activeRealtimeChatChannel);
    activeRealtimeChatChannel = null;
  }
  realtimeInboxConversations = [];
  realtimeInboxMessages = [];
  updateUnreadMessagesBadges();
}

function getMessageReadStorageKey(userId = null) {
  const uid = String(userId || currentUser?.id || currentUser?.supabaseId || 'anon').trim();
  return `campuskart_msg_last_read_${uid}`;
}

function getConversationReadMap(userId = null) {
  try {
    const raw = localStorage.getItem(getMessageReadStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (_) {
    return {};
  }
}

function saveConversationReadMap(map, userId = null) {
  try {
    localStorage.setItem(getMessageReadStorageKey(userId), JSON.stringify(map || {}));
  } catch (_) {}
}

function markConversationAsReadLocally(conversationId, upToMs = null, userId = null) {
  if (conversationId === null || conversationId === undefined) return;
  const uid = userId || currentUser?.id || currentUser?.supabaseId;
  const readMap = getConversationReadMap(uid);
  const convKey = String(conversationId);
  const targetMs = Math.max(Number(readMap[convKey]) || 0, Number(upToMs) || 0, Date.now());
  readMap[convKey] = targetMs;
  saveConversationReadMap(readMap, uid);

  const myIds = new Set([String(currentUser?.studentId || ''), String(currentUser?.id || ''), String(uid || '')].filter(Boolean));
  const nowIso = new Date(targetMs).toISOString();
  realtimeInboxMessages.forEach(m => {
    if (String(m.conversation_id) === convKey && !myIds.has(String(m.sender_id || ''))) {
      m.is_read = true;
      if (!m.read_at) m.read_at = nowIso;
    }
  });
}

function markAllInboxConversationsAsReadLocally(authUserUuid = null) {
  if (!currentUser) return;
  const uid = authUserUuid || currentUser.id || currentUser.supabaseId;
  const readMap = getConversationReadMap(uid);
  const myIds = new Set([String(currentUser.studentId || ''), String(currentUser.id || ''), String(uid || '')].filter(Boolean));

  let maxTs = Date.now();
  realtimeInboxMessages.forEach(m => {
    const ts = m && m.created_at ? new Date(m.created_at).getTime() : 0;
    if (!Number.isNaN(ts) && ts > maxTs) maxTs = ts;
  });

  readMap.__inbox_seen_at__ = Math.max(Number(readMap.__inbox_seen_at__) || 0, maxTs);
  const unreadConvIds = new Set();

  realtimeInboxConversations.forEach(conv => {
    if (conv && conv.id !== null && conv.id !== undefined) {
      const cKey = String(conv.id);
      readMap[cKey] = Math.max(Number(readMap[cKey]) || 0, maxTs);
    }
  });

  const nowIso = new Date(maxTs).toISOString();
  realtimeInboxMessages.forEach(m => {
    if (!myIds.has(String(m.sender_id || ''))) {
      if (m.is_read !== true && !m.read_at && m.conversation_id !== null && m.conversation_id !== undefined) {
        unreadConvIds.add(m.conversation_id);
      }
      m.is_read = true;
      if (!m.read_at) m.read_at = nowIso;
    }
  });

  saveConversationReadMap(readMap, uid);

  if (uid && typeof SupabaseService !== 'undefined' && typeof SupabaseService.markConversationRead === 'function') {
    unreadConvIds.forEach(convId => {
      SupabaseService.markConversationRead(convId, uid).catch(() => {});
    });
  }
}

function getGroupedConversationsForCurrentUser() {
  if (!currentUser) return [];
  const myIds = new Set([String(currentUser.id || ''), String(currentUser.studentId || '')].filter(Boolean));
  const readMap = getConversationReadMap(currentUser.id || currentUser.supabaseId);
  const inboxSeenMs = Number(readMap.__inbox_seen_at__) || 0;
  const threads = [];

  const sortedConvs = [...realtimeInboxConversations].sort(
    (a, b) => new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime()
  );

  sortedConvs.forEach(conv => {
    const convId = conv.id;
    if (convId === null || convId === undefined) return;
    const isBuyer = myIds.has(String(conv.buyer_id || ''));
    const peerAuthId = isBuyer ? String(conv.seller_id || '') : String(conv.buyer_id || '');
    const peerProfile = realtimeInboxProfilesMap[peerAuthId] || {};
    const localItem = items.find(it => String(it.id) === String(conv.item_id));
    const remoteItem = realtimeInboxItemsMap[String(conv.item_id)];

    const convMsgs = realtimeInboxMessages.filter(m => String(m.conversation_id) === String(convId));
    const lastMsg = convMsgs.length > 0 ? convMsgs[convMsgs.length - 1] : null;
    const convLastReadMs = Math.max(Number(readMap[String(convId)]) || 0, inboxSeenMs);
    const unreadCount = convMsgs.reduce((cnt, m) => {
      if (myIds.has(String(m.sender_id || ''))) return cnt;
      if (m.is_read === true || Boolean(m.read_at)) return cnt;
      const msgMs = m.created_at ? new Date(m.created_at).getTime() : 0;
      if (convLastReadMs > 0 && !Number.isNaN(msgMs) && msgMs <= convLastReadMs) return cnt;
      return cnt + 1;
    }, 0);

    const preview = lastMsg
      ? (lastMsg.offer_amount
          ? `🏷️ Price Offer: ৳${Number(lastMsg.offer_amount).toLocaleString()} (${lastMsg.offer_status || 'Pending'})`
          : (lastMsg.message_text || ''))
      : (conv.last_message || 'Tap to open conversation');

    const title = localItem?.title || remoteItem?.title || 'Marketplace Discussion';
    const thumb = localItem?.image || sanitizeSeedItemImage(remoteItem?.image_url, title, remoteItem?.category || '');
    const priceLabel = localItem?.priceLabel || remoteItem?.price_label || (remoteItem?.price ? `৳${remoteItem.price}` : '');
    const peerName = peerProfile.full_name || localItem?.seller?.name || 'Verified Student';
    const peerStudentId = peerProfile.student_id || localItem?.seller?.studentId || peerAuthId;

    threads.push({
      conversationId: convId,
      itemId: conv.item_id !== null && conv.item_id !== undefined ? String(conv.item_id) : 'general',
      itemTitle: title,
      itemThumbnail: thumb,
      itemPriceLabel: priceLabel,
      peerId: peerAuthId,
      peerAuthId,
      peerStudentId,
      peerName,
      lastMessage: preview,
      lastAt: lastMsg?.created_at || conv.updated_at || conv.created_at,
      unreadCount
    });
  });

  return threads;
}

function updateUnreadMessagesBadges() {
  const threads = getGroupedConversationsForCurrentUser();
  const totalUnread = threads.reduce((acc, t) => acc + (t.unreadCount || 0), 0);

  const unreadEl = document.getElementById('unreadMsgBadge');
  const drawerBadge = document.getElementById('drawerMessagesBadge');
  const menuBadge = document.getElementById('menuMessagesBadge');
  const dashTabBadge = document.getElementById('dashMessagesCountBadge');

  [unreadEl, drawerBadge, menuBadge].forEach(el => {
    if (!el) return;
    el.textContent = totalUnread;
    if (totalUnread > 0) {
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  });

  if (dashTabBadge) {
    dashTabBadge.textContent = totalUnread > 0 ? totalUnread : threads.length;
  }
}

async function openInboxDrawer() {
  if (!currentUser) {
    pendingAuthAction = openInboxDrawer;
    openAuthModal('login', 'Please sign in with your @nub.ac.bd account to view your Messages Inbox.');
    return;
  }

  if (typeof window.pauseHeroSliderForOverlay === 'function') {
    window.pauseHeroSliderForOverlay();
  }
  closeChatDrawer();
  const drawer = document.getElementById('inboxDrawer');
  if (!drawer) return;

  showPeerDrawerBackdrop();
  drawer.classList.remove('hidden');
  requestAnimationFrame(() => {
    drawer.classList.remove('translate-x-full');
  });

  // Immediately mark inbox messages read & hide red badge on open
  markAllInboxConversationsAsReadLocally();
  updateUnreadMessagesBadges();
  renderInboxConversations();
  await refreshUserInboxConversations();
  markAllInboxConversationsAsReadLocally();
  updateUnreadMessagesBadges();
  renderInboxConversations();
}

function closeInboxDrawer() {
  const drawer = document.getElementById('inboxDrawer');
  if (!drawer) return;
  drawer.classList.add('translate-x-full');
  setTimeout(() => {
    if (drawer.classList.contains('translate-x-full')) {
      drawer.classList.add('hidden');
      hidePeerDrawerBackdrop();
      if (typeof window.resumeHeroSliderForOverlay === 'function') {
        window.resumeHeroSliderForOverlay();
      }
    }
  }, 300);
}

function renderInboxConversations() {
  const container = document.getElementById('inboxConversationsContainer');
  const subtext = document.getElementById('inboxDrawerSubtext');
  if (!container || !currentUser) return;

  const threads = getGroupedConversationsForCurrentUser();
  const unreadTotal = threads.reduce((sum, t) => sum + (t.unreadCount || 0), 0);
  if (subtext) {
    subtext.textContent = unreadTotal > 0
      ? `${unreadTotal} unread message${unreadTotal === 1 ? '' : 's'} across ${threads.length} chat${threads.length === 1 ? '' : 's'}`
      : `${threads.length} active conversation${threads.length === 1 ? '' : 's'}`;
  }

  if (threads.length === 0) {
    container.innerHTML = `
      <div class="h-full flex flex-col items-center justify-center text-center px-6 py-12 text-slate-400">
        <div class="w-12 h-12 rounded-2xl bg-orange-50 text-orange-500 flex items-center justify-center mb-3 text-lg">
          <i class="fa-regular fa-comments"></i>
        </div>
        <p class="text-xs font-bold text-slate-700 mb-1">No Conversations Yet</p>
        <p class="text-[11px] leading-relaxed">Open any marketplace item and click <strong>Chat with Seller</strong> to message a peer in real time.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = threads.map(t => {
    const convArg = typeof t.conversationId === 'number' ? t.conversationId : `'${String(t.conversationId).replace(/'/g, "\\'")}'`;
    const safeItemId = String(t.itemId).replace(/'/g, "\\'");
    const safeTitle = String(t.itemTitle).replace(/'/g, "\\'");
    const safePeerAuthId = String(t.peerAuthId || t.peerId).replace(/'/g, "\\'");
    const safePeerStudentId = String(t.peerStudentId || '').replace(/'/g, "\\'");
    const safePeerName = String(t.peerName).replace(/'/g, "\\'");
    const hasUnread = t.unreadCount > 0;

    return `
      <button type="button"
              onclick="openChatDrawer({ conversationId: ${convArg}, itemId: '${safeItemId}', itemTitle: '${safeTitle}', peerId: '${safePeerAuthId}', peerAuthId: '${safePeerAuthId}', peerStudentId: '${safePeerStudentId}', peerName: '${safePeerName}' });"
              class="inbox-thread-row w-full text-left p-3 rounded-2xl border ${hasUnread ? 'border-orange-300 bg-orange-50/50 shadow-xs' : 'border-slate-200 bg-white'} hover:border-orange-300 transition flex items-center gap-3 cursor-pointer">
        <div class="relative shrink-0">
          <img src="${t.itemThumbnail}"
               alt="${escapeHtml(t.itemTitle)}"
               class="w-12 h-12 rounded-xl object-cover ring-1 ring-slate-200"
               onerror="handleItemImageError(this, '', '${escapeHtml(t.itemTitle).replace(/'/g, '')}')" />
          ${hasUnread ? '<span class="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500 ring-2 ring-white"></span>' : ''}
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2">
            <h4 class="text-xs font-bold text-slate-900 truncate">${escapeHtml(t.itemTitle)}</h4>
            <span class="text-[10px] text-slate-400 shrink-0">${formatRelativeTimestamp(t.lastAt)}</span>
          </div>
          <p class="text-[11px] font-semibold text-orange-600 truncate mt-0.5">${escapeHtml(t.peerName)}${t.itemPriceLabel ? ` &bull; ${escapeHtml(t.itemPriceLabel)}` : ''}</p>
          <div class="flex items-center justify-between gap-2 mt-0.5">
            <p class="text-xs ${hasUnread ? 'font-semibold text-slate-900' : 'text-slate-500'} truncate">${escapeHtml(t.lastMessage)}</p>
            ${hasUnread ? `<span class="shrink-0 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold">${t.unreadCount}</span>` : ''}
          </div>
        </div>
      </button>
    `;
  }).join('');
}

function renderDashboardMessagesPanel() {
  const panel = document.getElementById('dashMessagesPanel');
  if (!panel || !currentUser) return;

  const threads = getGroupedConversationsForCurrentUser();
  if (threads.length === 0) {
    panel.innerHTML = `
      <div class="py-12 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 p-6">
        <div class="w-12 h-12 mx-auto mb-2 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl shadow-sm">
          <i class="fa-regular fa-comments"></i>
        </div>
        <h4 class="text-sm font-bold text-slate-800">No 1-on-1 Messages Yet</h4>
        <p class="text-xs text-slate-500 max-w-sm mx-auto mt-1">Click <strong>Chat / Make Offer</strong> on any listing or reply to a Wanted request to start a real-time campus conversation.</p>
      </div>
    `;
    return;
  }

  panel.innerHTML = threads.map(t => {
    const convArg = typeof t.conversationId === 'number' ? t.conversationId : `'${String(t.conversationId).replace(/'/g, "\\'")}'`;
    const safeItemId = String(t.itemId).replace(/'/g, "\\'");
    const safeTitle = String(t.itemTitle).replace(/'/g, "\\'");
    const safePeerAuthId = String(t.peerAuthId || t.peerId).replace(/'/g, "\\'");
    const safePeerId = String(t.peerId).replace(/'/g, "\\'");
    const safePeerName = String(t.peerName).replace(/'/g, "\\'");

    return `
      <div onclick="closeDashboardModal(); openChatDrawer({ conversationId: ${convArg}, itemId: '${safeItemId}', itemTitle: '${safeTitle}', peerId: '${safePeerId}', peerAuthId: '${safePeerAuthId}', peerName: '${safePeerName}' });"
           class="p-4 bg-white rounded-2xl border ${t.unreadCount > 0 ? 'border-indigo-300 bg-indigo-50/30' : 'border-slate-200'} hover:border-indigo-300 transition flex items-center justify-between gap-3 cursor-pointer">
        <div class="flex items-center gap-3 min-w-0">
          <img src="${t.itemThumbnail}" alt="${escapeHtml(t.itemTitle)}" class="w-11 h-11 rounded-xl object-cover ring-1 ring-slate-200 shrink-0" />
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h4 class="text-sm font-bold text-slate-900 truncate">${escapeHtml(t.peerName)}</h4>
              ${t.unreadCount > 0 ? `<span class="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">${t.unreadCount} new</span>` : ''}
            </div>
            <p class="text-[11px] font-semibold text-indigo-600 truncate">${escapeHtml(t.itemTitle)}</p>
            <p class="text-xs text-slate-500 truncate mt-0.5">${escapeHtml(t.lastMessage)}</p>
          </div>
        </div>
        <div class="text-right shrink-0 space-y-1">
          <span class="block text-[10px] text-slate-400">${formatRelativeTimestamp(t.lastAt)}</span>
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-semibold">
            <i class="fa-regular fa-comment-dots text-[10px]"></i>
            <span>Open</span>
          </span>
        </div>
      </div>
    `;
  }).join('');
}

/**
 * =========================================================================
 * ADMIN & SAFETY MODERATION PANEL + REPORT LISTING SYSTEM
 * =========================================================================
 */

function isAdminUser(user) {
  if (!user) return false;
  return Boolean(
    user.role === 'admin' ||
    user.app_metadata?.role === 'admin'
  );
}

async function verifyServerAdminRole() {
  const client = getSupabaseClient() || (typeof window !== 'undefined' ? window.supabaseClient : null);
  if (!client || !client.auth) return false;

  try {
    const { data: sessionRes } = await client.auth.getSession();
    const sessionUser = sessionRes?.session?.user || (await client.auth.getUser())?.data?.user;
    if (!sessionUser || !sessionUser.id) return false;

    const prof = await fetchProfileRecordSafe(client, sessionUser.id);
    const isAdmin = Boolean(prof?.role === 'admin' || sessionUser.app_metadata?.role === 'admin');
    if (currentUser) {
      currentUser.role = isAdmin ? 'admin' : 'member';
      currentUser.app_metadata = sessionUser.app_metadata || {};
      updateAuthUI();
    }
    return isAdmin;
  } catch (err) {
    console.warn('Admin role verification error:', err?.message || err);
    return false;
  }
}

function saveReportsToStorage() {
  try {
    localStorage.setItem(STORAGE_REPORTS_KEY, JSON.stringify(itemReports || []));
  } catch (e) {
    console.warn('Could not save reports to localStorage:', e);
  }
}

function updateAdminReportBadges() {
  const count = Array.isArray(itemReports) ? itemReports.length : 0;
  ['navAdminReportBadge', 'drawerAdminReportBadge', 'menuAdminReportBadge', 'adminReportsCountBadge'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = count;
    if (id !== 'adminReportsCountBadge') {
      if (count > 0 && isAdminUser(currentUser)) el.classList.remove('hidden');
      else el.classList.add('hidden');
    }
  });
}

function openReportModal(itemId) {
  let item = items.find(i => i.id === itemId);
  if (!item && typeof itemId === 'string' && itemId.startsWith('ck-')) {
    const idx = parseInt(itemId.replace(/\D/g, ''), 10) - 101;
    item = items[idx] || null;
  }
  if (!item) return;

  if (!currentUser) {
    pendingAuthAction = () => openReportModal(item.id);
    closeDetailsModal();
    openAuthModal('login', 'Please sign in with your @nub.ac.bd account to report a listing.');
    return;
  }

  const modal = document.getElementById('reportItemModal');
  const preview = document.getElementById('reportItemPreview');
  const targetInput = document.getElementById('reportTargetItemId');
  const noteInput = document.getElementById('reportDetailsNote');
  if (!modal) return;

  if (targetInput) targetInput.value = item.id;
  if (noteInput) noteInput.value = '';
  const firstReason = document.querySelector('input[name="reportReason"][value="Fake Listing"]');
  if (firstReason) firstReason.checked = true;

  if (preview) {
    preview.innerHTML = `
      <img src="${item.image}" alt="${escapeHtml(item.title)}" class="w-12 h-12 rounded-xl object-cover ring-1 ring-slate-200 shrink-0" onerror="handleItemImageError(this, '${item.category || ''}')" />
      <div class="min-w-0 flex-1">
        <h4 class="font-bold text-slate-900 truncate">${escapeHtml(item.title)}</h4>
        <p class="text-[11px] text-slate-500 truncate">Seller: ${escapeHtml(item.seller?.name || 'Student')} &bull; ${escapeHtml(item.priceLabel || '৳0')}</p>
      </div>
    `;
  }

  closeDetailsModal();
  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
}

function closeReportModal() {
  const modal = document.getElementById('reportItemModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
}

function handleReportSubmit(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  if (!currentUser) {
    closeReportModal();
    openAuthModal('login', 'Please sign in to submit a safety report.');
    return;
  }

  const itemId = document.getElementById('reportTargetItemId')?.value;
  const reasonEl = document.querySelector('input[name="reportReason"]:checked');
  const details = (document.getElementById('reportDetailsNote')?.value || '').trim();
  const item = items.find(i => i.id === itemId);

  if (!item || !reasonEl) {
    showToast('Please select a report reason.', 'warning');
    return;
  }

  const newReport = {
    id: `rep-${Date.now()}`,
    itemId: item.id,
    itemTitle: item.title,
    itemImage: item.image,
    itemPriceLabel: item.priceLabel || `৳${item.price || 0}`,
    sellerName: item.seller?.name || 'Verified Student',
    sellerId: item.seller?.studentId || '202110045',
    reason: reasonEl.value,
    details,
    reporterName: currentUser.name || 'NUB Student',
    reporterId: currentUser.studentId || 'NUB',
    reporterEmail: currentUser.email || '',
    status: 'Pending',
    createdAt: new Date().toISOString()
  };

  itemReports.unshift(newReport);
  saveReportsToStorage();
  updateAdminReportBadges();

  const adminModal = document.getElementById('adminPanelModal');
  if (adminModal && !adminModal.classList.contains('hidden')) {
    renderAdminDashboard();
  }

  closeReportModal();
  showToast({
    title: 'Report Submitted',
    message: `"${item.title}" flagged (${newReport.reason}) for CampusKart Admin review.`,
    type: 'success',
    icon: 'fa-regular fa-flag'
  });
}

async function openAdminPanel() {
  if (!currentUser) {
    pendingAuthAction = openAdminPanel;
    openAuthModal('login', 'Sign in with an authorized administrator account to access Moderation.');
    return;
  }

  const serverVerifiedAdmin = await verifyServerAdminRole();
  if (!serverVerifiedAdmin) {
    showToast('Access denied: Administrator privileges verified on server are required.', 'error');
    return;
  }

  const modal = document.getElementById('adminPanelModal');
  if (!modal) return;

  switchAdminTab(currentAdminTab || 'reports');
  renderAdminDashboard();

  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
}

function closeAdminPanel() {
  const modal = document.getElementById('adminPanelModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }
}

function switchAdminTab(tabName) {
  currentAdminTab = tabName === 'manage' ? 'manage' : 'reports';
  const btnReports = document.getElementById('adminTabReportsBtn');
  const btnManage = document.getElementById('adminTabManageBtn');
  const panelReports = document.getElementById('adminReportsPanel');
  const panelManage = document.getElementById('adminManagePanel');

  [btnReports, btnManage].forEach(b => {
    b?.classList.remove('active', 'border-indigo-600', 'text-indigo-600', 'bg-indigo-50/60');
    b?.classList.add('border-transparent', 'text-gray-600');
  });
  [panelReports, panelManage].forEach(p => p?.classList.add('hidden'));

  if (currentAdminTab === 'manage') {
    btnManage?.classList.add('active', 'border-indigo-600', 'text-indigo-600', 'bg-indigo-50/60');
    btnManage?.classList.remove('border-transparent', 'text-gray-600');
    panelManage?.classList.remove('hidden');
    renderAdminManageTab();
  } else {
    btnReports?.classList.add('active', 'border-indigo-600', 'text-indigo-600', 'bg-indigo-50/60');
    btnReports?.classList.remove('border-transparent', 'text-gray-600');
    panelReports?.classList.remove('hidden');
    renderAdminReportsTab();
  }
}

function switchAdminManageSubTab(subTab) {
  currentAdminManageSubTab = subTab === 'users' ? 'users' : 'listings';
  const btnListings = document.getElementById('adminSubTabListingsBtn');
  const btnUsers = document.getElementById('adminSubTabUsersBtn');
  const listContainer = document.getElementById('adminAllListingsContainer');
  const usersContainer = document.getElementById('adminAllUsersContainer');

  if (currentAdminManageSubTab === 'users') {
    btnUsers?.classList.add('bg-indigo-600', 'text-white');
    btnUsers?.classList.remove('text-slate-700');
    btnListings?.classList.remove('bg-indigo-600', 'text-white');
    btnListings?.classList.add('text-slate-700');
    listContainer?.classList.add('hidden');
    usersContainer?.classList.remove('hidden');
  } else {
    btnListings?.classList.add('bg-indigo-600', 'text-white');
    btnListings?.classList.remove('text-slate-700');
    btnUsers?.classList.remove('bg-indigo-600', 'text-white');
    btnUsers?.classList.add('text-slate-700');
    usersContainer?.classList.add('hidden');
    listContainer?.classList.remove('hidden');
  }

  renderAdminManageTab();
}

function renderAdminDashboard() {
  const verifiedUsersCount = registeredUsers.filter(u => u.verified !== false && !u.suspended).length;
  const activeListingsCount = items.filter(it => !isItemCompletedStatus(it.status)).length;
  const pendingReportsCount = itemReports.length;
  const completedExchangesCount = items.filter(it =>
    isItemCompletedStatus(it.status) || it.borrowDetails?.returnStatus === 'Returned'
  ).length;

  const statUsers = document.getElementById('adminStatVerifiedUsers');
  const statActive = document.getElementById('adminStatActiveListings');
  const statReports = document.getElementById('adminStatPendingReports');
  const statCompleted = document.getElementById('adminStatCompletedExchanges');

  if (statUsers) statUsers.textContent = verifiedUsersCount;
  if (statActive) statActive.textContent = activeListingsCount;
  if (statReports) statReports.textContent = pendingReportsCount;
  if (statCompleted) statCompleted.textContent = completedExchangesCount;

  updateAdminReportBadges();

  if (currentAdminTab === 'manage') {
    renderAdminManageTab();
  } else {
    renderAdminReportsTab();
  }
}

function renderAdminReportsTab() {
  const container = document.getElementById('adminReportsContainer');
  if (!container) return;

  if (!itemReports || itemReports.length === 0) {
    container.innerHTML = `
      <div class="py-12 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 p-6">
        <div class="w-12 h-12 mx-auto mb-2.5 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-xl shadow-sm">
          <i class="fa-solid fa-circle-check"></i>
        </div>
        <h4 class="text-sm font-bold text-slate-800">All Clear — Zero Pending Reports</h4>
        <p class="text-xs text-slate-500 max-w-sm mx-auto mt-1">No flagged listings await moderation right now. Students can report suspicious posts from any item card or modal.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = itemReports.map(rep => {
    const liveItem = items.find(i => i.id === rep.itemId);
    const title = liveItem ? liveItem.title : rep.itemTitle;
    const img = liveItem ? liveItem.image : rep.itemImage;
    const priceLabel = liveItem ? liveItem.priceLabel : rep.itemPriceLabel;
    const sellerName = liveItem?.seller?.name || rep.sellerName;
    const safeRepId = String(rep.id).replace(/'/g, "\\'");
    const safeItemId = String(rep.itemId).replace(/'/g, "\\'");

    return `
      <div class="admin-row-card p-4 bg-white rounded-2xl border border-rose-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="flex items-start gap-3.5 min-w-0">
          <img src="${img}" alt="${escapeHtml(title)}" class="w-16 h-16 rounded-xl object-cover ring-1 ring-slate-200 shrink-0" onerror="handleItemImageError(this, '')" />
          <div class="min-w-0 space-y-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                <i class="fa-solid fa-flag mr-1 text-[9px]"></i>${escapeHtml(rep.reason)}
              </span>
              <span class="text-[10px] text-slate-400">${formatRelativeTimestamp(rep.createdAt)}</span>
              ${!liveItem ? '<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">Already Deleted</span>' : ''}
            </div>
            <h4 class="text-sm font-bold text-slate-900 truncate">${escapeHtml(title)}</h4>
            <p class="text-xs text-slate-600">
              <span class="font-bold text-indigo-600">${escapeHtml(priceLabel || '')}</span> &bull; Seller: <strong>${escapeHtml(sellerName)}</strong> &bull; Reported by <strong>${escapeHtml(rep.reporterName)}</strong>
            </p>
            ${rep.details ? `<p class="text-[11px] text-slate-500 italic line-clamp-2">"${escapeHtml(rep.details)}"</p>` : ''}
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0 self-end sm:self-auto flex-wrap">
          <button type="button"
                  onclick="dismissReport('${safeRepId}')"
                  class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold transition active:scale-95 cursor-pointer inline-flex items-center gap-1.5">
            <i class="fa-solid fa-check text-[10px]"></i>
            <span>Dismiss Report</span>
          </button>
          <button type="button"
                  onclick="adminRemoveReportedListing('${safeRepId}', '${safeItemId}')"
                  class="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition active:scale-95 cursor-pointer inline-flex items-center gap-1.5">
            <i class="fa-solid fa-trash-can text-[10px]"></i>
            <span>Remove Listing</span>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function renderAdminManageTab() {
  const listingsCountEl = document.getElementById('adminAllListingsCount');
  const usersCountEl = document.getElementById('adminAllUsersCount');
  const listContainer = document.getElementById('adminAllListingsContainer');
  const usersContainer = document.getElementById('adminAllUsersContainer');
  const query = (document.getElementById('adminManageSearchInput')?.value || '').trim().toLowerCase();

  if (listingsCountEl) listingsCountEl.textContent = items.length;
  if (usersCountEl) usersCountEl.textContent = registeredUsers.length;

  if (listContainer) {
    const filteredItems = items.filter(it =>
      !query ||
      (it.title || '').toLowerCase().includes(query) ||
      (it.seller?.name || '').toLowerCase().includes(query) ||
      (it.courseCode || '').toLowerCase().includes(query)
    );

    if (filteredItems.length === 0) {
      listContainer.innerHTML = `<div class="py-10 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">No marketplace listings match your search.</div>`;
    } else {
      listContainer.innerHTML = filteredItems.map(it => {
        const isSold = isItemCompletedStatus(it.status);
        const safeId = String(it.id).replace(/'/g, "\\'");
        return `
          <div class="admin-row-card p-3.5 bg-white rounded-2xl border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <img src="${it.image}" alt="${escapeHtml(it.title)}" class="w-12 h-12 rounded-xl object-cover ring-1 ring-slate-200 shrink-0" onerror="handleItemImageError(this, '${it.category || ''}')" />
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="status-pill ${isSold ? 'status-sold' : 'status-available'}">${escapeHtml(it.status || 'Available')}</span>
                  <span class="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">${escapeHtml(it.courseCode || 'General')}</span>
                </div>
                <h4 class="text-xs sm:text-sm font-bold text-slate-900 truncate mt-0.5">${escapeHtml(it.title)}</h4>
                <p class="text-[11px] text-slate-500 truncate"><strong class="text-indigo-600">${escapeHtml(it.priceLabel || '')}</strong> &bull; Seller: ${escapeHtml(it.seller?.name || 'Student')} (${escapeHtml(it.seller?.studentId || '')})</p>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0 self-end sm:self-auto">
              <button type="button" onclick="closeAdminPanel(); openDetailsModal('${safeId}');" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer">
                View
              </button>
              <button type="button" onclick="adminDeleteListing('${safeId}')" class="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-bold transition active:scale-95 cursor-pointer inline-flex items-center gap-1">
                <i class="fa-solid fa-trash-can text-[10px]"></i>
                <span>Delete</span>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  if (usersContainer) {
    const filteredUsers = registeredUsers.filter(u =>
      !query ||
      (u.name || '').toLowerCase().includes(query) ||
      (u.email || '').toLowerCase().includes(query) ||
      (u.studentId || '').toLowerCase().includes(query) ||
      (u.department || '').toLowerCase().includes(query)
    );

    if (filteredUsers.length === 0) {
      usersContainer.innerHTML = `<div class="py-10 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">No registered @nub.ac.bd users match your search.</div>`;
    } else {
      usersContainer.innerHTML = filteredUsers.map(u => {
        const isVerified = u.verified !== false;
        const isSuspended = Boolean(u.suspended);
        const userKey = String(u.studentId || u.email || u.id).replace(/'/g, "\\'");
        const avatarSrc = safeAvatarUrl(u.avatar || u.avatar_url, u.name || 'Student');

        return `
          <div class="admin-row-card p-3.5 bg-white rounded-2xl border ${isSuspended ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200/90'} flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <img src="${avatarSrc}" alt="${escapeHtml(u.name)}" class="w-11 h-11 rounded-full object-cover ring-2 ${isSuspended ? 'ring-rose-300' : 'ring-indigo-100'} shrink-0" onerror="this.onerror=null; this.src=getStudentAvatarFallback('${escapeHtml(u.name || 'Student')}');" />
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <h4 class="text-xs sm:text-sm font-bold text-slate-900 truncate">${escapeHtml(u.name)}</h4>
                  ${isSuspended
                    ? '<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold">Suspended</span>'
                    : (isVerified
                        ? '<span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">Verified NUB</span>'
                        : '<span class="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">Pending Verification</span>')}
                </div>
                <p class="text-[11px] text-slate-500 truncate">${escapeHtml(u.email)} &bull; ID: <span class="font-mono font-semibold">${escapeHtml(u.studentId || 'N/A')}</span></p>
                <p class="text-[10px] text-slate-400 truncate">${escapeHtml(u.department || 'Computer Science & Engineering (CSE)')}</p>
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0 self-end sm:self-auto flex-wrap">
              <button type="button"
                      onclick="adminToggleUserVerify('${userKey}')"
                      class="px-3 py-1.5 rounded-xl text-xs font-bold border transition active:scale-95 cursor-pointer ${isVerified ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100' : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'}">
                ${isVerified ? 'Unverify' : 'Verify Student'}
              </button>
              <button type="button"
                      onclick="adminToggleUserSuspend('${userKey}')"
                      class="px-3 py-1.5 rounded-xl text-xs font-bold border transition active:scale-95 cursor-pointer ${isSuspended ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-600 hover:text-white'}">
                ${isSuspended ? 'Unsuspend' : 'Suspend'}
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
  }
}

function dismissReport(reportId) {
  const idx = itemReports.findIndex(r => String(r.id) === String(reportId));
  if (idx === -1) return;
  const rep = itemReports[idx];

  itemReports.splice(idx, 1);
  saveReportsToStorage();
  renderAdminDashboard();

  showToast({
    title: 'Report Dismissed',
    message: `Flag on "${rep.itemTitle}" was dismissed. Listing remains active.`,
    type: 'info',
    icon: 'fa-solid fa-check'
  });
}

function adminRemoveReportedListing(reportId, itemId) {
  const itemIdx = items.findIndex(i => String(i.id) === String(itemId));
  const rep = itemReports.find(r => String(r.id) === String(reportId));
  const removedTitle = (itemIdx !== -1 ? items[itemIdx].title : rep?.itemTitle) || 'Listing';

  if (itemIdx !== -1) {
    items.splice(itemIdx, 1);
    wishlist.delete(itemId);
    saveItemsToStorage();
    saveWishlistToStorage();
    if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.deleteItem === 'function') {
      SupabaseService.deleteItem(itemId);
    }
  }

  itemReports = itemReports.filter(r => String(r.id) !== String(reportId) && String(r.itemId) !== String(itemId));
  saveReportsToStorage();

  refreshMarketplaceAfterCatalogChange();
  updateWishlistCount();
  renderAdminDashboard();

  showToast({
    title: 'Listing Removed',
    message: `"${removedTitle}" was removed from CampusKart and report resolved.`,
    type: 'success',
    icon: 'fa-solid fa-trash-can'
  });
}

function adminDeleteListing(itemId) {
  const idx = items.findIndex(i => String(i.id) === String(itemId));
  if (idx === -1) return;
  const targetTitle = items[idx].title;

  items.splice(idx, 1);
  wishlist.delete(itemId);
  itemReports = itemReports.filter(r => String(r.itemId) !== String(itemId));

  if (typeof SupabaseService !== 'undefined' && typeof SupabaseService.deleteItem === 'function') {
    SupabaseService.deleteItem(itemId);
  }

  saveItemsToStorage();
  saveWishlistToStorage();
  saveReportsToStorage();

  refreshMarketplaceAfterCatalogChange();
  updateWishlistCount();
  renderAdminDashboard();

  showToast({
    title: 'Policy Violation Removal',
    message: `"${targetTitle}" has been deleted by Admin Moderation.`,
    type: 'info',
    icon: 'fa-solid fa-shield-halved'
  });
}

function adminToggleUserVerify(userKey) {
  const target = registeredUsers.find(u =>
    String(u.studentId) === String(userKey) ||
    String(u.email).toLowerCase() === String(userKey).toLowerCase() ||
    String(u.id) === String(userKey)
  );
  if (!target) return;

  target.verified = !(target.verified !== false);
  saveUsersToStorage();

  if (currentUser && String(currentUser.studentId) === String(target.studentId)) {
    currentUser.verified = target.verified;
    saveSessionToStorage(currentUser);
  }

  renderAdminDashboard();
  showToast({
    title: target.verified ? 'Student Verified' : 'Verification Revoked',
    message: `${target.name} (${target.email}) is now ${target.verified ? 'Verified' : 'Unverified'}.`,
    type: target.verified ? 'success' : 'warning',
    icon: 'fa-solid fa-user-check'
  });
}

function adminToggleUserSuspend(userKey) {
  const target = registeredUsers.find(u =>
    String(u.studentId) === String(userKey) ||
    String(u.email).toLowerCase() === String(userKey).toLowerCase() ||
    String(u.id) === String(userKey)
  );
  if (!target) return;

  target.suspended = !Boolean(target.suspended);
  saveUsersToStorage();

  renderAdminDashboard();
  showToast({
    title: target.suspended ? 'User Suspended' : 'User Reinstated',
    message: `${target.name} (${target.email}) has been ${target.suspended ? 'suspended' : 'reinstated'}.`,
    type: target.suspended ? 'warning' : 'success',
    icon: target.suspended ? 'fa-solid fa-user-slash' : 'fa-solid fa-user-check'
  });
}

/**
 * =========================================================================
 * MODERN TOAST NOTIFICATION SYSTEM
 * =========================================================================
 * Renders floating, animated, glassmorphic toast notifications with action badges,
 * progress timer bars, and category styling.
 * Positioned: Top-center on mobile (< sm), Top-right on desktop (sm+)
 * 
 * Supports both:
 * - showToast('Message string', 'success')
 * - showToast({ title, message, type, actionType, icon, duration })
 */
function showToast(msgOrConfig, type = 'info', title = null, actionType = null) {
  let config = {};
  if (typeof msgOrConfig === 'object' && msgOrConfig !== null) {
    config = msgOrConfig;
  } else {
    config = {
      message: msgOrConfig || '',
      type: type || 'info',
      title: title,
      actionType: actionType
    };
  }

  const {
    message = '',
    type: toastType = 'info',
    title: customTitle = null,
    actionType: explicitAction = null,
    icon: customIcon = null,
    duration = 3800
  } = config;

  let toastContainer = document.getElementById('toastContainer');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toastContainer';
    toastContainer.className = 'fixed top-3 sm:top-5 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-5 z-[3000] flex flex-col items-center sm:items-end gap-2.5 w-[92vw] max-w-sm sm:max-w-md pointer-events-none';
    document.body.appendChild(toastContainer);
  }

  // Derive action category, icon, and title if not explicitly provided
  let categoryLabel = 'CAMPUS NOTICE';
  let toastTitle = customTitle;
  let toastIcon = customIcon;
  let themeClass = 'toast-info';

  const fullText = ((message || '') + ' ' + (toastTitle || '')).toLowerCase();

  if (explicitAction === 'item_posted' || fullText.includes('listing published') || fullText.includes('item posted') || fullText.includes('listing is live') || fullText.includes('listing live')) {
    categoryLabel = 'LISTING PUBLISHED';
    toastTitle = toastTitle || 'Listing published successfully! 🎉';
    toastIcon = toastIcon || 'fa-solid fa-cloud-arrow-up';
    themeClass = 'toast-success';
  } else if (explicitAction === 'offer_made' || fullText.includes('offer submitted') || fullText.includes('offer made') || fullText.includes('price offer') || fullText.includes('trade offer') || fullText.includes('exchange proposal')) {
    categoryLabel = 'OFFER SUBMITTED';
    toastTitle = toastTitle || 'Offer submitted to seller! 💬';
    toastIcon = toastIcon || 'fa-solid fa-comment-dollar';
    themeClass = 'toast-accent';
  } else if (explicitAction === 'request_sent' || fullText.includes('borrow request sent') || fullText.includes('borrow request') || fullText.includes('request sent') || fullText.includes('awaiting their approval')) {
    categoryLabel = 'BORROW REQUEST';
    toastTitle = toastTitle || 'Borrow request sent to owner! ⏳';
    toastIcon = toastIcon || 'fa-solid fa-hourglass-half';
    themeClass = 'toast-primary';
  } else if (explicitAction === 'status_updated' || fullText.includes('status updated to returned') || fullText.includes('marked as returned') || fullText.includes('marked as sold') || fullText.includes('marked as completed') || fullText.includes('marked as fulfilled') || fullText.includes('borrow status updated') || fullText.includes('returned') || fullText.includes('request declined') || fullText.includes('relisted as available')) {
    categoryLabel = 'STATUS UPDATED';
    toastTitle = toastTitle || 'Status updated to Returned! ⭐';
    toastIcon = toastIcon || 'fa-solid fa-circle-check';
    themeClass = 'toast-status';
  } else if (toastType === 'success') {
    categoryLabel = 'ACTION SUCCESSFUL';
    toastTitle = toastTitle || 'Action Confirmed';
    toastIcon = toastIcon || 'fa-solid fa-circle-check';
    themeClass = 'toast-success';
  } else if (toastType === 'warning') {
    categoryLabel = 'ATTENTION';
    toastTitle = toastTitle || 'Campus Notice';
    toastIcon = toastIcon || 'fa-solid fa-triangle-exclamation';
    themeClass = 'toast-warning';
  } else if (toastType === 'error') {
    categoryLabel = 'ACTION FAILED';
    toastTitle = toastTitle || 'Error Occurred';
    toastIcon = toastIcon || 'fa-solid fa-circle-xmark';
    themeClass = 'toast-warning';
  } else {
    categoryLabel = 'CAMPUSKART';
    toastTitle = toastTitle || 'Notification';
    toastIcon = toastIcon || 'fa-solid fa-circle-info';
    themeClass = 'toast-info';
  }

  const toast = document.createElement('div');
  toast.className = `campuskart-toast ${themeClass} flex flex-col pointer-events-auto rounded-2xl backdrop-blur-md border shadow-xl p-3.5 relative overflow-hidden transition-all duration-300 w-full`;
  
  toast.innerHTML = `
    <div class="toast-progress-bar absolute top-0 left-0 right-0 h-1" style="animation-duration: ${duration}ms;"></div>
    <div class="flex items-start space-x-3 pt-0.5">
      <div class="toast-icon-box w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-sm shadow-xs">
        <i class="${toastIcon}"></i>
      </div>
      <div class="flex-1 min-w-0 pr-4">
        <div class="flex items-center gap-1.5 mb-0.5">
          <span class="toast-badge text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded font-mono">
            ${categoryLabel}
          </span>
          <span class="text-[10px] text-slate-400 font-medium">&bull; Just now</span>
        </div>
        <h5 class="text-xs font-bold text-slate-900 leading-tight mb-0.5 truncate">${toastTitle}</h5>
        <p class="text-[11px] text-slate-600 leading-snug">${message}</p>
      </div>
      <button type="button" class="toast-close-btn w-6 h-6 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition absolute top-2.5 right-2.5" title="Dismiss notification">
        <i class="fa-solid fa-xmark text-xs"></i>
      </button>
    </div>
  `;

  const closeBtn = toast.querySelector('.toast-close-btn');
  let removed = false;
  const dismiss = () => {
    if (removed) return;
    removed = true;
    toast.classList.add('toast-hiding');
    setTimeout(() => toast.remove(), 280);
  };

  if (closeBtn) closeBtn.addEventListener('click', dismiss);

  toastContainer.prepend(toast);

  setTimeout(dismiss, duration);
}

// Global exports for accessibility from inline handlers & window scope
if (typeof window !== 'undefined') {
  window.openPostModal = openPostModal;
  window.closePostModal = closePostModal;
  window.openDetailsModal = openDetailsModal;
  window.closeDetailsModal = closeDetailsModal;
  window.openChatModal = openChatModal;
  window.closeChatModal = closeChatModal;
  window.openChatDrawer = openChatDrawer;
  window.closeChatDrawer = closeChatDrawer;
  window.openInboxDrawer = openInboxDrawer;
  window.closeInboxDrawer = closeInboxDrawer;
  window.renderInboxConversations = renderInboxConversations;
  window.appendMessageBubble = appendMessageBubble;
  window.sendMeetupProposal = sendMeetupProposal;
  window.toggleOfferInputBar = toggleOfferInputBar;
  window.handleSendOfferSubmit = handleSendOfferSubmit;
  window.handleOfferDecision = handleOfferDecision;
  window.handleSendMessage = handleSendMessage;
  window.renderDashboardMessagesPanel = renderDashboardMessagesPanel;
  window.initRealtimeUserInbox = initRealtimeUserInbox;
  window.teardownRealtimeMessaging = teardownRealtimeMessaging;
  window.handleDetailsChatOfferAction = handleDetailsChatOfferAction;
  window.handleSendChatMessage = handleSendChatMessage;
  window.sendChatMessage = handleSendMessage;
  window.openMakeOfferModal = openChatDrawer;
  window.closeMakeOfferModal = closeChatDrawer;
  window.openAuthModal = openAuthModal;
  window.closeAuthModal = closeAuthModal;
  window.handleIdCardUpload = handleIdCardUpload;
  window.sendEmailOtp = sendEmailOtp;
  window.verifyEmailOtp = verifyEmailOtp;
  window.sendPhoneOtp = sendPhoneOtp;
  window.verifyPhoneOtp = verifyPhoneOtp;
  window.openPasswordSetupCard = openPasswordSetupCard;
  window.handlePasswordSetupSubmit = handlePasswordSetupSubmit;
  window.completeVerifiedRegistration = completeVerifiedRegistration;
  window.handleRegisterSubmit = handleRegisterSubmit;
  window.completeRegistration = completeRegistration;
  window.syncRegDataFromInputs = syncRegDataFromInputs;
  window.handleLogout = handleLogout;
  window.openDashboard = openDashboard;
  window.closeDashboardModal = closeDashboardModal;
  window.closeRequestModal = closeRequestModal;
  window.closeMakeOfferModal = closeMakeOfferModal;
  window.closeApprovalModal = closeApprovalModal;
  window.closeReviewModal = closeReviewModal;
  window.closeEditListingModal = closeEditListingModal;
  window.openReportModal = openReportModal;
  window.closeReportModal = closeReportModal;
  window.handleReportSubmit = handleReportSubmit;
  window.openAdminPanel = openAdminPanel;
  window.closeAdminPanel = closeAdminPanel;
  window.switchAdminTab = switchAdminTab;
  window.switchAdminManageSubTab = switchAdminManageSubTab;
  window.dismissReport = dismissReport;
  window.adminRemoveReportedListing = adminRemoveReportedListing;
  window.adminDeleteListing = adminDeleteListing;
  window.adminToggleUserVerify = adminToggleUserVerify;
  window.adminToggleUserSuspend = adminToggleUserSuspend;
  window.isAdminUser = isAdminUser;
  window.filterByCourseTag = filterByCourseTag;
  window.resetFilters = resetFilters;
  window.clearSearch = clearSearch;
  window.handleHeaderSearch = handleHeaderSearch;
  window.showToast = showToast;
  window.resetDemoData = resetDemoData;
  window.goToRegStep = goToRegStep;
  window.openSideDrawer = openSideDrawer;
  window.closeSideDrawer = closeSideDrawer;
  window.openForgotPasswordFlow = openForgotPasswordFlow;
  window.exitForgotPasswordFlow = exitForgotPasswordFlow;
  window.handleForgotSendOtp = handleForgotSendOtp;
  window.handleForgotVerifyOtp = handleForgotVerifyOtp;
  window.handleForgotUpdatePassword = handleForgotUpdatePassword;
  window.openUtilityModal = openUtilityModal;
  window.closeUtilityModal = closeUtilityModal;
  window.toggleFilterPanel = toggleFilterPanel;
  window.setViewMode = setViewMode;
  window.goToPage = goToPage;
  window.selectSearchCategory = selectSearchCategory;
  window.selectSearchCourse = selectSearchCourse;
  window.scrollToMarketplace = scrollToMarketplace;
  window.scrollToProducts = scrollToProducts;
  window.scrollToSellers = scrollToSellers;
  window.scrollToWantedBoard = scrollToWantedBoard;
  window.handleToggleSold = handleToggleSold;
  window.openWantedRequestModal = openWantedRequestModal;
  window.closeWantedRequestModal = closeWantedRequestModal;
  window.filterWantedBoard = filterWantedBoard;
  window.renderWantedBoard = renderWantedBoard;
  window.markCommunityPostsSeen = markCommunityPostsSeen;
  window.updateCommunityBadgeUI = updateCommunityBadgeUI;
  window.loadCommunityPostsFromServer = loadCommunityPostsFromServer;
  window.renderDashboardWantedPanel = renderDashboardWantedPanel;
  window.handleToggleWantedStatus = handleToggleWantedStatus;
  window.handleDeleteWantedRequest = handleDeleteWantedRequest;
  window.respondToWantedRequest = respondToWantedRequest;
  window.filterBySeller = filterBySeller;
  window.contactSellerFromDirectory = contactSellerFromDirectory;
  window.loadMoreSellers = loadMoreSellers;
  window.resetSellersLimit = resetSellersLimit;
  window.loadPublicSellers = loadPublicSellers;
  window.syncVerificationRecordsToSupabase = syncVerificationRecordsToSupabase;
  window.checkExistingSessionAndSyncProfile = checkExistingSessionAndSyncProfile;
  window.navigateToView = navigateToView;
  window.toggleMobileSearchBar = toggleMobileSearchBar;
  window.applyQuickRibbonFilter = applyQuickRibbonFilter;
  window.applyRibbonCampusFilter = applyRibbonCampusFilter;
  window.applyRibbonCategoryFilter = applyRibbonCategoryFilter;
  window.applySidebarFilters = applySidebarFilters;
  window.syncSplitRegNameAndId = syncSplitRegNameAndId;
  window.handleStep1DirectSignup = handleStep1DirectSignup;
  window.isAccountVerifiedStudent = isAccountVerifiedStudent;
  window.renderVerificationBadgeHtml = renderVerificationBadgeHtml;
  window.isListingOwner = isListingOwner;
  window.handleCommunityComposerSubmit = handleCommunityComposerSubmit;
  window.setCommunitySort = setCommunitySort;
  window.setCommunityDeptFilter = setCommunityDeptFilter;
  window.handleUpvoteCommunityPost = handleUpvoteCommunityPost;
  window.renderHomeSections = renderHomeSections;
  window.renderVirtualProducts = renderVirtualProducts;
  window.setVirtualCategoryFilter = setVirtualCategoryFilter;
  window.addToCart = addToCart;
  window.updateCartQty = updateCartQty;
  window.removeFromCart = removeFromCart;
  window.renderCartView = renderCartView;
  window.handleCartCheckout = handleCartCheckout;
  window.renderProductDetailsView = renderProductDetailsView;
  window.startTransactionChat = startTransactionChat;
  window.getMaxItemQuantity = getMaxItemQuantity;
  window.formatVisibleStudentId = formatVisibleStudentId;
  window.getItemCreatedTimestamp = getItemCreatedTimestamp;
  window.isDigitalVirtualItem = isDigitalVirtualItem;
  window.normalizeCourseCodeLabel = normalizeCourseCodeLabel;
  window.matchesCommunityDepartment = matchesCommunityDepartment;
  window.selectDetailsGalleryThumb = selectDetailsGalleryThumb;
  window.adjustDetailsQty = adjustDetailsQty;
  window.buyNowItem = buyNowItem;
  window.shareProductLink = shareProductLink;
  window.handleSellerRegisterSubmit = handleSellerRegisterSubmit;
  window.handleForgotPassword = handleForgotPassword;
  window.togglePasswordVisibility = togglePasswordVisibility;
  window.toggleCommunityReplyBox = toggleCommunityReplyBox;
  window.handleAddCommunityReply = handleAddCommunityReply;
  window.loadLostFoundItemsFromServer = loadLostFoundItemsFromServer;
  window.renderLostFoundBoard = renderLostFoundBoard;
  window.setLostFoundTypeFilter = setLostFoundTypeFilter;
  window.setLostFoundCategoryFilter = setLostFoundCategoryFilter;
  window.openLostFoundModal = openLostFoundModal;
  window.closeLostFoundModal = closeLostFoundModal;
  window.previewLostFoundImageUrl = previewLostFoundImageUrl;
  window.handleLostFoundFileUpload = handleLostFoundFileUpload;
  window.clearLostFoundImage = clearLostFoundImage;
  window.handleLostFoundSubmit = handleLostFoundSubmit;
  window.handleResolveLostFound = handleResolveLostFound;
  window.handleDeleteLostFound = handleDeleteLostFound;
  window.claimOrFoundLostItem = claimOrFoundLostItem;
  window.alert = function(msg) {
    showToast({
      title: 'Campus Notice',
      message: String(msg),
      type: 'info',
      icon: 'fa-solid fa-circle-info'
    });
  };
}
