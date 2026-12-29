/**
 * CampusKart - Supabase Client Configuration & Cloud Persistence Layer
 * Integrates Supabase PostgreSQL backend with public anon key.
 * Provides fallback mock data and offline resiliency when credentials are not set.
 */

// ============================================================================
// 1. DEFAULT SUPABASE CREDENTIALS
// ============================================================================
// You can enter your Supabase Project URL and public anon key below, OR configure
// them dynamically at runtime via the "Cloud DB" settings button in the navbar.
const DEFAULT_SUPABASE_URL = "https://bzohyzjlbvzayuldbobc.supabase.co"; // e.g. "https://xyzcompany.supabase.co"
const DEFAULT_SUPABASE_ANON_KEY = "sb_publishable_L3LSivi71Y7pkjd6YAOqHw_U40O9r8X"; // e.g. "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."

const STORAGE_SUPABASE_URL_KEY = 'campuskart_supabase_url';
const STORAGE_SUPABASE_ANON_KEY = 'campuskart_supabase_anon_key';
const STORAGE_SUPABASE_MODE_KEY = 'campuskart_backend_mode'; // 'supabase' | 'fallback'

// Global Supabase client instance
let supabaseClient = null;
let supabaseBackendState = {
  isConfigured: false,
  isConnected: false,
  isLive: false,
  url: '',
  anonKey: '',
  lastError: null
};

/**
 * Get active Supabase configuration (prefers localStorage overrides, then defaults)
 */
function getSupabaseConfig() {
  const savedUrl = localStorage.getItem(STORAGE_SUPABASE_URL_KEY);
  const savedKey = localStorage.getItem(STORAGE_SUPABASE_ANON_KEY);

  const url = (savedUrl !== null && savedUrl !== undefined && savedUrl.trim() !== '') 
    ? savedUrl.trim() 
    : DEFAULT_SUPABASE_URL.trim();

  const anonKey = (savedKey !== null && savedKey !== undefined && savedKey.trim() !== '') 
    ? savedKey.trim() 
    : DEFAULT_SUPABASE_ANON_KEY.trim();

  return { url, anonKey };
}

/**
 * Validate whether Supabase URL & Anon Key are realistically configured
 */
function isSupabaseConfigured() {
  const { url, anonKey } = getSupabaseConfig();
  const isValidUrl = url && url.startsWith('https://') && url.includes('.supabase.co');
  const isValidKey = anonKey && anonKey.length > 20; // JWT format
  return Boolean(isValidUrl && isValidKey);
}

/**
 * Initialize or re-initialize the Supabase client
 */
function initSupabaseClient() {
  const { url, anonKey } = getSupabaseConfig();
  supabaseBackendState.url = url;
  supabaseBackendState.anonKey = anonKey;

  if (typeof window.supabase === 'undefined') {
    console.warn('Supabase JS library (CDN) not loaded yet.');
    supabaseBackendState.isConfigured = false;
    supabaseBackendState.isConnected = false;
    supabaseClient = null;
    return null;
  }

  if (isSupabaseConfigured()) {
    try {
      supabaseClient = window.supabase.createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true
        }
      });
      window.supabaseClient = supabaseClient;
      supabaseBackendState.isConfigured = true;
      return supabaseClient;
    } catch (err) {
      console.error('❌ Failed to initialize Supabase client:', err);
      supabaseBackendState.isConfigured = false;
      supabaseBackendState.lastError = err.message;
      supabaseClient = null;
      return null;
    }
  } else {
    supabaseBackendState.isConfigured = false;
    supabaseBackendState.isConnected = false;
    supabaseClient = null;
    return null;
  }
}

/**
 * Save new Supabase credentials and re-initialize
 */
function saveSupabaseCredentials(url, anonKey) {
  if (url) {
    localStorage.setItem(STORAGE_SUPABASE_URL_KEY, url.trim());
  } else {
    localStorage.removeItem(STORAGE_SUPABASE_URL_KEY);
  }

  if (anonKey) {
    localStorage.setItem(STORAGE_SUPABASE_ANON_KEY, anonKey.trim());
  } else {
    localStorage.removeItem(STORAGE_SUPABASE_ANON_KEY);
  }

  initSupabaseClient();
}

/**
 * Clear custom credentials and revert to defaults
 */
function resetSupabaseCredentials() {
  localStorage.removeItem(STORAGE_SUPABASE_URL_KEY);
  localStorage.removeItem(STORAGE_SUPABASE_ANON_KEY);
  initSupabaseClient();
}

/**
 * Test connectivity with the live Supabase database
 */
async function testSupabaseConnection() {
  if (!initSupabaseClient()) {
    return {
      success: false,
      message: 'Supabase credentials are not fully configured. Please provide a valid project URL and anon public key.'
    };
  }

  try {
    const { count, error } = await supabaseClient
      .from('items')
      .select('*', { count: 'exact', head: true });

    if (error) {
      supabaseBackendState.isConnected = false;
      supabaseBackendState.lastError = error.message;
      return {
        success: false,
        message: `Connection failed: ${error.message} (Hint: ensure 'items' table exists and RLS allows public select)`
      };
    }

    supabaseBackendState.isConnected = true;
    supabaseBackendState.isLive = true;
    supabaseBackendState.lastError = null;
    return {
      success: true,
      message: `Connected successfully! Found ${count !== null ? count : 0} items in 'items' table.`,
      count: count
    };
  } catch (err) {
    supabaseBackendState.isConnected = false;
    supabaseBackendState.lastError = err.message;
    return {
      success: false,
      message: `Network error reaching Supabase: ${err.message}`
    };
  }
}

// ============================================================================
// 2. SUPABASE POSTGRESQL CLOUD DATA SERVICE
// ============================================================================

const SupabaseService = {
  /**
   * Fetch safe public seller profiles via get_public_sellers() RPC
   */
  async fetchPublicSellers() {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return [];
    }

    try {
      const { data, error } = await supabaseClient.rpc('get_public_sellers');
      if (error) {
        console.warn('Supabase get_public_sellers notice:', error.message);
        return [];
      }
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.warn('Supabase get_public_sellers exception:', err?.message || err);
      return [];
    }
  },

  /**
   * Fetch all items and active transactions from Supabase
   */
  async fetchItemsAndTransactions() {
    if (!supabaseClient || !isSupabaseConfigured()) {
      return null;
    }

    try {
      // 1. Fetch items
      const { data: dbItems, error: itemsError } = await supabaseClient
        .from('items')
        .select('*')
        .order('created_at', { ascending: false });

      if (itemsError) throw itemsError;

      // 1b. Attach seller verification metadata safely via get_public_sellers() RPC (never leak full student_id to non-owners)
      let currentViewerUuid = null;
      try {
        const { data: sessionInfo } = await supabaseClient.auth.getSession();
        currentViewerUuid = sessionInfo?.session?.user?.id || null;
      } catch (_) {}

      const itemRows = Array.isArray(dbItems) ? dbItems : [];
      const sellerUuids = Array.from(new Set(itemRows.map(r => r.seller_id).filter(id => this.isValidUuid(id))));
      const profMap = {};
      if (sellerUuids.length > 0) {
        try {
          const profRows = await this.fetchPublicSellers();
          if (Array.isArray(profRows)) {
            profRows.forEach(p => {
              if (p && p.id) profMap[String(p.id)] = p;
            });
          }
        } catch (profErr) {
          console.warn('Seller profiles lookup notice:', profErr.message);
        }
      }

      itemRows.forEach(row => {
        const p = profMap[String(row.seller_id)];
        const sid = (p && (p.masked_student_id || p.student_id))
          ? String(p.masked_student_id || p.student_id).trim()
          : (row.seller_student_id ? String(row.seller_student_id).trim() : '');
        const isViewerOwner = Boolean(currentViewerUuid && row.seller_id && String(currentViewerUuid) === String(row.seller_id));
        if (p) {
          // Strict server-assigned verification status only (never client student_id length heuristic)
          row.seller_is_verified = p.is_verified === true;
          if (!row.seller_name && p.full_name) row.seller_name = p.full_name;
          if (!row.seller_major && p.department) row.seller_major = p.department;
        } else {
          row.seller_is_verified = row.seller_is_verified === true;
        }
        if (sid && !isViewerOwner) {
          row.seller_student_id = sid.startsWith('****') ? sid : (sid.length > 4 ? `****${sid.slice(-4)}` : 'Verified');
        } else if (sid && isViewerOwner && !row.seller_student_id) {
          row.seller_student_id = sid;
        }
      });

      // 2. Fetch transactions
      let dbTransactions = [];
      try {
        const { data: txData, error: txError } = await supabaseClient
          .from('transactions')
          .select('*')
          .order('created_at', { ascending: false });
        if (!txError && txData) {
          dbTransactions = txData;
        }
      } catch (txEx) {
        console.warn('Transactions table query failed:', txEx);
      }

      supabaseBackendState.isConnected = true;
      supabaseBackendState.isLive = true;

      return {
        items: dbItems || [],
        transactions: dbTransactions || []
      };
    } catch (err) {
      console.error('Error querying Supabase tables:', err);
      supabaseBackendState.isConnected = false;
      supabaseBackendState.lastError = err.message;
      return null;
    }
  },

  /**
   * Validate RFC-4122 UUID format before writing to Postgres uuid columns
   */
  isValidUuid(val) {
    return typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val.trim());
  },

  /**
   * Resolve authenticated Supabase user UUID (from auth.getUser() / getSession())
   */
  async getAuthenticatedUserUuid() {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !supabaseClient.auth) return null;
    try {
      const { data: userRes } = await supabaseClient.auth.getUser();
      if (this.isValidUuid(userRes?.user?.id)) return userRes.user.id.trim();
      const { data: sessionRes } = await supabaseClient.auth.getSession();
      if (this.isValidUuid(sessionRes?.session?.user?.id)) return sessionRes.session.user.id.trim();
    } catch (e) {
      console.warn('Supabase auth UUID lookup notice:', e?.message || e);
    }
    return null;
  },

  /**
   * Insert a new item directly into Supabase 'items' table
   */
  async insertItem(item) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'local', error: 'Supabase client is not configured or unavailable.' };
    }

    const sessionUuid = await this.getAuthenticatedUserUuid();
    const candidateUuid = sessionUuid || item.sellerAuthId || item.userId || null;
    const authUuid = this.isValidUuid(candidateUuid) ? candidateUuid.trim() : null;
    const rawStudentId = String(item.sellerStudentId || item.seller?.studentId || '').trim();
    const studentIdStr = (rawStudentId && rawStudentId !== 'null' && rawStudentId !== 'undefined') ? rawStudentId : null;

    const cleanStatus = (item.status || 'Available').trim();
    const payloadRow = {
      title: item.title,
      description: item.description,
      category: item.category,
      course_code: item.courseCode || 'General',
      price: Number(item.price) || 0,
      transaction_type: item.transaction || 'Sell',
      condition: item.condition || 'Good',
      image_url: item.image,
      status: cleanStatus,
      created_at: new Date().toISOString(),
      price_label: item.priceLabel || (Number(item.price) > 0 ? `৳${item.price}` : 'FREE'),
      location: item.location || 'NUB Central Library (Ashkona)',
      exchange_for: item.exchangeFor || null,
      borrow_terms: item.borrowTerms || null,
      seller_student_id: studentIdStr,
      seller_name: item.seller?.name || 'Verified Student',
      seller_avatar: item.seller?.avatar || null,
      seller_major: item.seller?.major || 'NUB Student',
      featured: Boolean(item.featured !== false),
      views: item.views || 1
    };

    // Only write valid UUIDs into uuid columns (seller_id / user_id); omit if no active auth UUID exists
    if (authUuid) {
      payloadRow.seller_id = authUuid;
      payloadRow.user_id = authUuid;
    }

    try {
      let attemptRow = { ...payloadRow };
      let data = null;
      let error = null;

      for (let attempt = 0; attempt < 6; attempt++) {
        const res = await supabaseClient
          .from('items')
          .insert([attemptRow])
          .select();
        data = res.data;
        error = res.error;
        if (!error) break;

        const errMsg = error.message || '';
        const colMatch = errMsg.match(/Could not find the '([^']+)' column/i) ||
                         errMsg.match(/column "([^"]+)" of relation "items" does not exist/i);
        if (colMatch && colMatch[1] && Object.prototype.hasOwnProperty.call(attemptRow, colMatch[1])) {
          console.warn(`Dropping absent column "${colMatch[1]}" from public.items insert retry:`, errMsg);
          delete attemptRow[colMatch[1]];
          continue;
        }
        break;
      }

      if (error) {
        console.error('Supabase insertItem error:', error);
        return { success: false, mode: 'error', error: error.message || 'Database insert rejected', code: error.code || '' };
      }

      return { success: true, mode: 'cloud', data: data?.[0] || attemptRow };
    } catch (err) {
      console.error('Supabase insertItem failed:', err);
      return { success: false, mode: 'error', error: err.message || String(err) };
    }
  },

  /**
   * Delete an item directly from Supabase 'items' table
   */
  async deleteItem(itemId) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured() || !itemId) {
      return { success: false, error: 'Supabase not configured' };
    }
    try {
      const { error } = await supabaseClient
        .from('items')
        .delete()
        .eq('id', String(itemId));
      if (error) {
        console.error('Supabase deleteItem error:', error);
        return { success: false, error: error.message };
      }
      return { success: true };
    } catch (err) {
      console.error('Supabase deleteItem exception:', err);
      return { success: false, error: err.message || String(err) };
    }
  },

  /**
   * Update edited item details in Supabase 'items' table
   */
  async updateItemDetails(itemId, item) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured() || !itemId) {
      return { success: false, error: 'Supabase not configured' };
    }
    try {
      const corePatch = {
        title: item.title,
        description: item.description,
        category: item.category,
        course_code: item.courseCode || 'General',
        price: Number(item.price) || 0,
        transaction_type: item.transaction || 'Sell',
        condition: item.condition || 'Good',
        image_url: item.image
      };
      const fullPatch = {
        ...corePatch,
        price_label: item.priceLabel || (Number(item.price) > 0 ? `৳${item.price}` : 'FREE'),
        location: item.location || 'NUB Central Library (Ashkona)',
        exchange_for: item.exchangeFor || null,
        borrow_terms: item.borrowTerms || null
      };
      let { data, error } = await supabaseClient
        .from('items')
        .update(fullPatch)
        .eq('id', String(itemId))
        .select();

      if (error && (error.code === 'PGRST204' || /column|schema cache/i.test(error.message || ''))) {
        const retry = await supabaseClient
          .from('items')
          .update(corePatch)
          .eq('id', String(itemId))
          .select();
        data = retry.data;
        error = retry.error;
      }
      if (error) return { success: false, error: error.message };
      return { success: true, data: data?.[0] };
    } catch (err) {
      return { success: false, error: err.message || String(err) };
    }
  },

  /**
   * Insert a new transaction into Supabase 'transactions' table
   */
  async createTransaction(tx) {
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'local' };
    }

    // Prepare row matching the exact schema requirements:
    // id, item_id, borrower_id, seller_id, status, return_due_date, rating, review_text
    const dbRow = {
      id: tx.id || `tx-${Date.now().toString().slice(-6)}`,
      item_id: tx.itemId || tx.item_id,
      borrower_id: tx.borrowerId || tx.borrower_id,
      seller_id: tx.sellerId || tx.seller_id,
      status: (tx.status || 'requested').toLowerCase(),
      return_due_date: tx.returnDueDate || tx.return_due_date || null,
      rating: tx.rating || null,
      review_text: tx.reviewText || tx.review_text || null,
      created_at: new Date().toISOString(),

      // Helper metadata
      borrower_name: tx.borrowerName || null,
      borrower_email: tx.borrowerEmail || null,
      borrower_dept: tx.borrowerDept || null,
      duration_requested: tx.durationRequested || null,
      note: tx.note || null,
      offered_item: tx.offeredItem || null
    };

    try {
      const { data, error } = await supabaseClient
        .from('transactions')
        .insert([dbRow])
        .select();

      if (error) throw error;

      // Update item status in items table as well
      await supabaseClient
        .from('items')
        .update({ status: 'requested' })
        .eq('id', dbRow.item_id);

      return { success: true, mode: 'cloud', data: data?.[0] };
    } catch (err) {
      console.error('Supabase createTransaction failed:', err);
      return { success: false, mode: 'local', error: err.message };
    }
  },

  /**
   * Update transaction status (approved/returned/etc.) and set return due date
   */
  async updateTransactionStatus(itemId, newStatus, extra = {}) {
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'local' };
    }

    try {
      const updates = {
        status: newStatus.toLowerCase()
      };
      if (extra.dueDate) {
        updates.return_due_date = extra.dueDate;
      }
      if (extra.note) {
        updates.note = extra.note;
      }
      if (extra.rating) {
        updates.rating = extra.rating;
      }
      if (extra.reviewText) {
        updates.review_text = extra.reviewText;
      }

      const { data, error } = await supabaseClient
        .from('transactions')
        .update(updates)
        .eq('item_id', itemId);

      if (error) throw error;

      // Also sync items table status
      let itemDbStatus = 'available';
      if (newStatus === 'approved') itemDbStatus = 'borrowed';
      else if (newStatus === 'requested') itemDbStatus = 'requested';
      else if (newStatus === 'returned') itemDbStatus = 'available';

      await supabaseClient
        .from('items')
        .update({ status: itemDbStatus })
        .eq('id', itemId);

      return { success: true, mode: 'cloud', data };
    } catch (err) {
      console.error('Supabase updateTransactionStatus failed:', err);
      return { success: false, mode: 'local', error: err.message };
    }
  },

  /**
   * Save peer rating & review to transactions
   */
  async saveRating(itemId, reviewerId, rating, comment) {
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'local' };
    }

    try {
      const { data, error } = await supabaseClient
        .from('transactions')
        .update({
          rating: Number(rating),
          review_text: comment
        })
        .eq('item_id', itemId)
        .eq('borrower_id', reviewerId);

      if (error) throw error;
      return { success: true, mode: 'cloud', data };
    } catch (err) {
      console.error('Supabase saveRating failed:', err);
      return { success: false, mode: 'local', error: err.message };
    }
  },

  /**
   * Update a single item's availability status ('Available', 'Sold', 'Completed', etc.)
   * Falls back automatically to lowercase legacy enum values if a CHECK constraint rejects mixed case.
   */
  async updateItemStatus(itemId, nextStatus) {
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'local', error: 'Supabase not configured' };
    }

    const candidates = [nextStatus];
    const lower = String(nextStatus || 'available').toLowerCase();
    if (!candidates.includes(lower)) candidates.push(lower);
    if (lower === 'completed' && !candidates.includes('sold')) candidates.push('sold');

    let lastErr = null;
    for (const statusValue of candidates) {
      try {
        const { data, error } = await supabaseClient
          .from('items')
          .update({ status: statusValue })
          .eq('id', itemId)
          .select();

        if (!error) {
          return { success: true, mode: 'cloud', data: data?.[0] || null, status: statusValue };
        }
        lastErr = error;
        // Only retry alternate status strings on PostgreSQL CHECK constraint violation (23514)
        if (error.code !== '23514' && !String(error.message || '').toLowerCase().includes('check constraint')) {
          break;
        }
      } catch (err) {
        lastErr = err;
        break;
      }
    }

    console.warn('Supabase updateItemStatus fallback:', lastErr?.message || lastErr);
    return { success: false, mode: 'local', error: lastErr?.message || 'Unable to update item status' };
  },

  /**
   * Fetch all Community posts & Wanted requests directly from Supabase 'community_posts' table
   */
  async fetchCommunityPosts() {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      const msg = 'Supabase client is not configured. Unable to load Community posts from server.';
      console.error('Supabase fetchCommunityPosts error:', msg);
      return { success: false, mode: 'error', data: [], error: msg, code: 'NOT_CONFIGURED' };
    }

    try {
      const { data, error } = await supabaseClient
        .from('community_posts')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Supabase fetchCommunityPosts error:', error.code || '', error.message || error);
        return {
          success: false,
          mode: 'error',
          data: [],
          error: error.message || 'Unable to load community posts from server.',
          code: error.code || 'FETCH_ERROR'
        };
      }

      return { success: true, mode: 'cloud', data: Array.isArray(data) ? data : [] };
    } catch (err) {
      console.error('Supabase fetchCommunityPosts exception:', err);
      return {
        success: false,
        mode: 'error',
        data: [],
        error: err?.message || 'Unable to reach Supabase server.',
        code: err?.code || 'NETWORK_ERROR'
      };
    }
  },

  async fetchRequests() {
    return this.fetchCommunityPosts();
  },

  /**
   * Insert a new Community post / Wanted request into Supabase 'community_posts' table
   */
  async createCommunityPost(requestPayload) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      const msg = 'Supabase client is not configured. Unable to publish post.';
      console.error('Supabase createCommunityPost error:', msg);
      return { success: false, mode: 'error', error: msg, code: 'NOT_CONFIGURED' };
    }

    try {
      const { data: sessionRes } = await supabaseClient.auth.getSession();
      const authUser = sessionRes?.session?.user || null;
      if (!authUser || !authUser.id) {
        return {
          success: false,
          mode: 'error',
          error: 'Please sign in with an active account to post to Community.',
          code: 'AUTH_REQUIRED'
        };
      }

      const dbRow = {
        user_id: authUser.id,
        student_name: requestPayload.student_name || 'Community Member',
        student_id: requestPayload.student_id || null,
        department: requestPayload.department || 'General',
        title: requestPayload.title,
        post_category: requestPayload.post_category || 'Wanted Item',
        course_code: requestPayload.course_code || 'General',
        urgency: requestPayload.urgency || 'Standard',
        budget_range: requestPayload.budget_range || null,
        contact_note: requestPayload.contact_note || null,
        upvotes: typeof requestPayload.upvotes === 'number' ? requestPayload.upvotes : 1,
        replies: Array.isArray(requestPayload.replies) ? requestPayload.replies : [],
        status: requestPayload.status || 'Open'
      };

      const { data, error } = await supabaseClient
        .from('community_posts')
        .insert([dbRow])
        .select();

      if (error) {
        console.error('Supabase createCommunityPost error:', error.code || '', error.message || error);
        return {
          success: false,
          mode: 'error',
          error: error.message || 'Unable to save community post on server.',
          code: error.code || 'INSERT_ERROR'
        };
      }

      return { success: true, mode: 'cloud', data: data?.[0] || null };
    } catch (err) {
      console.error('Supabase createCommunityPost exception:', err);
      return {
        success: false,
        mode: 'error',
        error: err?.message || 'Unable to publish community post.',
        code: err?.code || 'NETWORK_ERROR'
      };
    }
  },

  async createRequest(requestPayload) {
    return this.createCommunityPost(requestPayload);
  },

  /**
   * Update a Community post status or replies in Supabase 'community_posts'
   */
  async updateRequestStatus(requestId, newStatus) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'error', error: 'Supabase not configured' };
    }

    try {
      const { data: sessionRes } = await supabaseClient.auth.getSession();
      const authUser = sessionRes?.session?.user || null;
      if (!authUser || !authUser.id) {
        return { success: false, mode: 'error', error: 'No authenticated Supabase user session' };
      }

      const { data, error } = await supabaseClient
        .from('community_posts')
        .update({ status: newStatus })
        .eq('id', requestId)
        .select();

      if (error) {
        console.error('Supabase updateRequestStatus error:', error.code || '', error.message || error);
        return { success: false, mode: 'error', error: error.message, code: error.code };
      }
      return { success: true, mode: 'cloud', data: data?.[0] || null };
    } catch (err) {
      console.error('Supabase updateRequestStatus exception:', err);
      return { success: false, mode: 'error', error: err.message };
    }
  },

  /**
   * Update upvotes or replies on a Community post in Supabase 'community_posts'
   */
  async updateCommunityPostFields(requestId, patch) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'error', error: 'Supabase not configured' };
    }

    try {
      const { data, error } = await supabaseClient
        .from('community_posts')
        .update(patch)
        .eq('id', requestId)
        .select();

      if (error) {
        console.error('Supabase updateCommunityPostFields error:', error.code || '', error.message || error);
        return { success: false, mode: 'error', error: error.message, code: error.code };
      }
      return { success: true, mode: 'cloud', data: data?.[0] || null };
    } catch (err) {
      console.error('Supabase updateCommunityPostFields exception:', err);
      return { success: false, mode: 'error', error: err.message };
    }
  },

  /**
   * Delete a Community post for the owning authenticated user
   */
  async deleteRequest(requestId) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'error', error: 'Supabase not configured' };
    }

    try {
      const { data: sessionRes } = await supabaseClient.auth.getSession();
      const authUser = sessionRes?.session?.user || null;
      if (!authUser || !authUser.id) {
        return { success: false, mode: 'error', error: 'No authenticated Supabase user session' };
      }

      const { error } = await supabaseClient
        .from('community_posts')
        .delete()
        .eq('id', requestId);

      if (error) {
        console.error('Supabase deleteRequest error:', error.code || '', error.message || error);
        return { success: false, mode: 'error', error: error.message, code: error.code };
      }
      return { success: true, mode: 'cloud' };
    } catch (err) {
      console.error('Supabase deleteRequest exception:', err);
      return { success: false, mode: 'error', error: err.message };
    }
  },

  /**
   * Fetch all Lost & Found reports from Supabase 'public.lost_found_items'
   */
  async fetchLostFoundItems() {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'error', data: [], error: 'Supabase client is not configured.' };
    }

    try {
      const { data, error } = await supabaseClient
        .from('lost_found_items')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('Supabase fetchLostFoundItems notice:', error.code || '', error.message || error);
        return {
          success: false,
          mode: 'error',
          data: [],
          error: error.message || 'Unable to load Lost & Found items.',
          code: error.code || 'QUERY_ERROR'
        };
      }

      return { success: true, mode: 'cloud', data: Array.isArray(data) ? data : [] };
    } catch (err) {
      console.warn('Supabase fetchLostFoundItems exception:', err);
      return {
        success: false,
        mode: 'error',
        data: [],
        error: err?.message || 'Unable to reach Supabase server.',
        code: err?.code || 'NETWORK_ERROR'
      };
    }
  },

  /**
   * Insert a Lost & Found report into Supabase 'public.lost_found_items'
   */
  async createLostFoundItem(payload) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'error', error: 'Supabase client is not configured.' };
    }

    try {
      const authUuid = await this.getAuthenticatedUserUuid();
      if (!authUuid) {
        return {
          success: false,
          mode: 'error',
          error: 'Please sign in with an active account to report a Lost & Found item.',
          code: 'AUTH_REQUIRED'
        };
      }

      const attemptRow = {
        user_id: authUuid,
        poster_name: payload.poster_name || 'CampusKart Student',
        type: (String(payload.type || 'lost').toLowerCase() === 'found') ? 'found' : 'lost',
        title: payload.title,
        category: payload.category || 'Other',
        location: payload.location,
        item_date: payload.item_date || new Date().toISOString().slice(0, 10),
        description: payload.description || null,
        image_url: payload.image_url || null,
        status: 'open'
      };

      let data = null;
      let error = null;

      for (let attempt = 0; attempt < 5; attempt++) {
        const res = await supabaseClient
          .from('lost_found_items')
          .insert([attemptRow])
          .select();

        data = res.data;
        error = res.error;
        if (!error) break;

        const msg = String(error.message || '');
        const colMatch = msg.match(/Could not find the '([^']+)' column/i) || msg.match(/column "([^"]+)" of relation/i);
        if (colMatch && colMatch[1] && Object.prototype.hasOwnProperty.call(attemptRow, colMatch[1])) {
          const missingCol = colMatch[1];
          const val = attemptRow[missingCol];
          delete attemptRow[missingCol];
          // Adapt common alias names if table schema uses alternative column naming
          if (missingCol === 'item_date' && !('date' in attemptRow) && !('event_date' in attemptRow)) {
            attemptRow.date = val;
          } else if (missingCol === 'date' && !('event_date' in attemptRow)) {
            attemptRow.event_date = val;
          } else if (missingCol === 'poster_name' && !('student_name' in attemptRow)) {
            attemptRow.student_name = val;
          }
          continue;
        }
        break;
      }

      if (error) {
        console.error('Supabase createLostFoundItem error:', error.code || '', error.message || error);
        return {
          success: false,
          mode: 'error',
          error: error.message || 'Unable to save Lost & Found report.',
          code: error.code || 'INSERT_ERROR'
        };
      }

      return { success: true, mode: 'cloud', data: Array.isArray(data) ? data[0] : data };
    } catch (err) {
      console.error('Supabase createLostFoundItem exception:', err);
      return {
        success: false,
        mode: 'error',
        error: err?.message || 'Unable to publish Lost & Found report.',
        code: err?.code || 'NETWORK_ERROR'
      };
    }
  },

  /**
   * Mark a Lost & Found item as resolved for its owner
   */
  async resolveLostFoundItem(itemId) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'error', error: 'Supabase not configured' };
    }

    try {
      const authUuid = await this.getAuthenticatedUserUuid();
      if (!authUuid) {
        return { success: false, mode: 'error', error: 'Please sign in to update this report.', code: 'AUTH_REQUIRED' };
      }

      const { data, error } = await supabaseClient
        .from('lost_found_items')
        .update({ status: 'resolved' })
        .eq('id', itemId)
        .select();

      if (error) {
        return { success: false, mode: 'error', error: error.message, code: error.code };
      }
      return { success: true, mode: 'cloud', data: Array.isArray(data) ? data[0] : data };
    } catch (err) {
      return { success: false, mode: 'error', error: err?.message || 'Update failed.' };
    }
  },

  /**
   * Delete a Lost & Found item for its owner
   */
  async deleteLostFoundItem(itemId) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'error', error: 'Supabase not configured' };
    }

    try {
      const authUuid = await this.getAuthenticatedUserUuid();
      if (!authUuid) {
        return { success: false, mode: 'error', error: 'Please sign in to delete this report.', code: 'AUTH_REQUIRED' };
      }

      const { error } = await supabaseClient
        .from('lost_found_items')
        .delete()
        .eq('id', itemId);

      if (error) {
        return { success: false, mode: 'error', error: error.message, code: error.code };
      }
      return { success: true, mode: 'cloud' };
    } catch (err) {
      return { success: false, mode: 'error', error: err?.message || 'Delete failed.' };
    }
  },

  /**
   * Subscribe to Realtime INSERT / UPDATE / DELETE on public.lost_found_items
   */
  subscribeToLostFoundItems(onChange) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured() || typeof onChange !== 'function') {
      return null;
    }

    try {
      const channel = supabaseClient
        .channel(`public:lost_found_items:realtime:${Date.now()}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'lost_found_items' },
          (payload) => onChange(payload)
        )
        .subscribe();

      return channel;
    } catch (err) {
      console.error('Supabase subscribeToLostFoundItems error:', err);
      return null;
    }
  },

  /**
   * Subscribe to Realtime changes on public.community_posts
   */
  subscribeToCommunityPosts(onPostChange) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return null;
    }

    try {
      const channel = supabaseClient.channel('ck-public-community-posts');
      channel
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'community_posts'
          },
          (payload) => {
            if (!payload || typeof onPostChange !== 'function') return;
            const eventType = payload.eventType || payload.type;
            onPostChange(eventType, payload.new || null, payload.old || null);
          }
        )
        .subscribe();

      return channel;
    } catch (err) {
      console.error('Supabase subscribeToCommunityPosts error:', err);
      return null;
    }
  },

  /**
   * Resolve a seller's auth UUID from an explicit UUID, public.items.seller_id, or public.profiles.student_id
   */
  async resolvePeerUserUuid({ peerAuthId = null, peerId = null, peerStudentId = null, itemId = null } = {}) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) return null;

    for (const cand of [peerAuthId, peerId]) {
      if (this.isValidUuid(cand)) return String(cand).trim();
    }

    if (itemId !== null && itemId !== undefined && /^\d+$/.test(String(itemId))) {
      try {
        const { data: itemRow } = await supabaseClient
          .from('items')
          .select('seller_id, user_id')
          .eq('id', Number(itemId))
          .maybeSingle();
        if (this.isValidUuid(itemRow?.seller_id)) return itemRow.seller_id.trim();
        if (this.isValidUuid(itemRow?.user_id)) return itemRow.user_id.trim();
      } catch (e) {}
    }

    return null;
  },

  /**
   * Find or create a 1-on-1 conversation row in Supabase public.conversations
   * Matches item_id (bigint) and buyer_id / seller_id (authenticated user UUIDs)
   */
  async getOrCreateConversation({ itemId = null, buyerId = null, sellerId = null, peerStudentId = null } = {}) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'error', error: 'Supabase client is not configured.' };
    }

    const authBuyerUuid = (await this.getAuthenticatedUserUuid()) || (this.isValidUuid(buyerId) ? String(buyerId).trim() : null);
    if (!authBuyerUuid) {
      return { success: false, mode: 'auth_required', error: 'Please sign in with an active @nub.ac.bd Supabase account to chat.' };
    }

    const authSellerUuid = await this.resolvePeerUserUuid({
      peerAuthId: sellerId,
      peerStudentId,
      itemId
    });
    if (!authSellerUuid) {
      return {
        success: false,
        mode: 'error',
        error: 'This seller does not have a registered Supabase user UUID yet. Please chat on a live Supabase listing.'
      };
    }

    if (authBuyerUuid === authSellerUuid) {
      return { success: false, mode: 'self', error: 'You cannot start a 1-on-1 chat with yourself on your own listing.' };
    }

    const numericItemId = (itemId !== null && itemId !== undefined && /^\d+$/.test(String(itemId)))
      ? Number(itemId)
      : null;

    try {
      let query = supabaseClient
        .from('conversations')
        .select('*')
        .or(`and(buyer_id.eq.${authBuyerUuid},seller_id.eq.${authSellerUuid}),and(buyer_id.eq.${authSellerUuid},seller_id.eq.${authBuyerUuid})`);

      if (numericItemId !== null) {
        query = query.eq('item_id', numericItemId);
      }

      const { data: existingRows, error: findErr } = await query
        .order('created_at', { ascending: false })
        .limit(1);

      if (findErr) {
        console.error('Supabase conversations lookup error:', findErr);
        return { success: false, mode: 'error', error: findErr.message || 'Failed to look up conversation.' };
      }

      if (Array.isArray(existingRows) && existingRows.length > 0) {
        return { success: true, mode: 'cloud', data: existingRows[0] };
      }

      const insertRow = {
        buyer_id: authBuyerUuid,
        seller_id: authSellerUuid,
        updated_at: new Date().toISOString()
      };
      if (numericItemId !== null) {
        insertRow.item_id = numericItemId;
      }

      const { data: createdRow, error: insertErr } = await supabaseClient
        .from('conversations')
        .insert([insertRow])
        .select()
        .single();

      if (insertErr) {
        console.error('Supabase conversations insert error:', insertErr);
        return { success: false, mode: 'error', error: insertErr.message || 'Failed to create conversation.' };
      }

      return { success: true, mode: 'cloud', data: createdRow };
    } catch (err) {
      console.error('Supabase getOrCreateConversation exception:', err);
      return { success: false, mode: 'error', error: err.message || String(err) };
    }
  },

  /**
   * Fetch 1-on-1 message history for a public.conversations ID
   */
  async fetchMessages(conversationId) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured() || conversationId === null || conversationId === undefined) {
      return { success: false, mode: 'error', data: [], error: 'Missing Supabase client or conversation_id.' };
    }

    try {
      const { data, error } = await supabaseClient
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Supabase fetchMessages error:', error);
        return { success: false, mode: 'error', data: [], error: error.message || 'Failed to load messages.' };
      }
      return { success: true, mode: 'cloud', data: data || [] };
    } catch (err) {
      console.error('Supabase fetchMessages exception:', err);
      return { success: false, mode: 'error', data: [], error: err.message || String(err) };
    }
  },

  /**
   * Persist a new 1-on-1 message into Supabase public.messages and update conversation summary
   */
  async sendMessage(msgPayload) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'error', error: 'Supabase not configured.' };
    }

    const senderUuid = (await this.getAuthenticatedUserUuid()) ||
      (this.isValidUuid(msgPayload.sender_id) ? String(msgPayload.sender_id).trim() : null);

    if (!senderUuid) {
      return { success: false, mode: 'error', error: 'Please sign in with an active @nub.ac.bd Supabase account to send messages.' };
    }

    if (msgPayload.conversation_id === null || msgPayload.conversation_id === undefined) {
      return { success: false, mode: 'error', error: 'Missing conversation_id.' };
    }

    const textVal = String(msgPayload.message_text || msgPayload.content || '').trim();
    const row = {
      conversation_id: msgPayload.conversation_id,
      sender_id: senderUuid,
      message_text: textVal,
      is_read: false
    };

    if (msgPayload.offer_amount !== undefined && msgPayload.offer_amount !== null) {
      row.offer_amount = Number(msgPayload.offer_amount);
      row.offer_status = msgPayload.offer_status || 'Pending';
    }

    try {
      const { data, error } = await supabaseClient
        .from('messages')
        .insert([row])
        .select()
        .single();

      if (error) {
        console.error('Supabase sendMessage insert error:', error);
        return { success: false, mode: 'error', error: error.message || 'Database insert rejected.' };
      }

      // Keep parent conversation's last_message and updated_at current for Inbox Realtime sync
      const previewText = row.offer_amount
        ? `Price Offer: ৳${Number(row.offer_amount).toLocaleString()} (${row.offer_status || 'Pending'})`
        : textVal;

      supabaseClient
        .from('conversations')
        .update({
          last_message: previewText,
          updated_at: new Date().toISOString()
        })
        .eq('id', msgPayload.conversation_id)
        .then(({ error: convUpdErr }) => {
          if (convUpdErr) console.warn('Conversations summary update warning:', convUpdErr.message);
        });

      return { success: true, mode: 'cloud', data };
    } catch (err) {
      console.error('Supabase sendMessage exception:', err);
      return { success: false, mode: 'error', error: err.message || String(err) };
    }
  },

  /**
   * Update offer_status ('Accepted' | 'Declined') on a bargaining message row
   */
  async updateOfferStatus(messageId, offerStatus) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured() || !messageId) {
      return { success: false, mode: 'error', error: 'Supabase not configured' };
    }

    try {
      const { data, error } = await supabaseClient
        .from('messages')
        .update({ offer_status: offerStatus })
        .eq('id', messageId)
        .select()
        .single();

      if (error) {
        console.error('Supabase updateOfferStatus error:', error);
        return { success: false, mode: 'error', error: error.message };
      }
      return { success: true, mode: 'cloud', data };
    } catch (err) {
      console.error('Supabase updateOfferStatus exception:', err);
      return { success: false, mode: 'error', error: err.message || String(err) };
    }
  },

  /**
   * Fetch all conversations and messages for an authenticated user UUID from public.conversations + public.messages
   */
  async fetchUserConversations(userUuidOrStudentId, extraUserUuid = null) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return { success: false, mode: 'error', data: [], conversations: [], profilesMap: {}, itemsMap: {} };
    }

    const uid = this.isValidUuid(extraUserUuid)
      ? String(extraUserUuid).trim()
      : (this.isValidUuid(userUuidOrStudentId) ? String(userUuidOrStudentId).trim() : await this.getAuthenticatedUserUuid());

    if (!uid) {
      return { success: true, mode: 'cloud', data: [], conversations: [], profilesMap: {}, itemsMap: {} };
    }

    try {
      const { data: convRows, error: convErr } = await supabaseClient
        .from('conversations')
        .select('*')
        .or(`buyer_id.eq.${uid},seller_id.eq.${uid}`)
        .order('updated_at', { ascending: false })
        .limit(100);

      if (convErr) {
        console.error('Supabase fetchUserConversations error:', convErr);
        return { success: false, mode: 'error', data: [], conversations: [], profilesMap: {}, itemsMap: {}, error: convErr.message };
      }

      const conversations = Array.isArray(convRows) ? convRows : [];
      if (conversations.length === 0) {
        return { success: true, mode: 'cloud', data: [], conversations: [], profilesMap: {}, itemsMap: {} };
      }

      const convIds = conversations.map(c => c.id);
      const peerUuids = Array.from(new Set(
        conversations.map(c => (String(c.buyer_id) === uid ? c.seller_id : c.buyer_id)).filter(id => this.isValidUuid(id))
      ));
      const itemIds = Array.from(new Set(
        conversations.map(c => c.item_id).filter(id => id !== null && id !== undefined)
      ));

      const profilesMap = {};
      const itemsMap = {};
      let messages = [];

      const [msgsRes, profRows, itemsRes] = await Promise.all([
        supabaseClient
          .from('messages')
          .select('*')
          .in('conversation_id', convIds)
          .order('created_at', { ascending: true }),
        peerUuids.length > 0
          ? this.fetchPublicSellers()
          : Promise.resolve([]),
        itemIds.length > 0
          ? supabaseClient.from('items').select('id, title, image_url, price, price_label').in('id', itemIds)
          : Promise.resolve({ data: [] })
      ]);

      if (!msgsRes.error && Array.isArray(msgsRes.data)) {
        messages = msgsRes.data;
      }
      if (Array.isArray(profRows)) {
        const peerSet = new Set(peerUuids.map(String));
        profRows.forEach(p => {
          if (p && p.id && peerSet.has(String(p.id))) {
            profilesMap[String(p.id)] = {
              id: p.id,
              full_name: p.full_name || '',
              student_id: p.masked_student_id || p.student_id || null,
              masked_student_id: p.masked_student_id || null,
              department: p.department || null,
              is_verified: Boolean(p.is_verified),
              avatar_url: p.avatar_url || null
            };
          }
        });
      }
      if (!itemsRes.error && Array.isArray(itemsRes.data)) {
        itemsRes.data.forEach(row => {
          itemsMap[String(row.id)] = row;
        });
      }

      return { success: true, mode: 'cloud', data: messages, conversations, profilesMap, itemsMap };
    } catch (err) {
      console.error('Supabase fetchUserConversations exception:', err);
      return { success: false, mode: 'error', data: [], conversations: [], profilesMap: {}, itemsMap: {}, error: err.message };
    }
  },

  /**
   * Mark incoming peer messages in a conversation as read for the current authenticated user UUID
   */
  async markConversationRead(conversationId, currentUserUuid) {
    if (!supabaseClient) initSupabaseClient();
    const uid = this.isValidUuid(currentUserUuid) ? String(currentUserUuid).trim() : await this.getAuthenticatedUserUuid();
    if (!supabaseClient || !isSupabaseConfigured() || !conversationId || !uid) {
      return { success: false };
    }

    try {
      const { error } = await supabaseClient
        .from('messages')
        .update({ is_read: true })
        .eq('conversation_id', conversationId)
        .neq('sender_id', uid)
        .eq('is_read', false);

      if (error) throw error;
      return { success: true };
    } catch (err) {
      console.warn('Supabase markConversationRead notice:', err.message);
      return { success: false, error: err.message };
    }
  },

  /**
   * Subscribe to real-time 1-on-1 messages (INSERT & UPDATE) for a conversation via Supabase Realtime
   */
  subscribeToConversation(conversationId, onMessageEvent, onStatusChange = null) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured() || conversationId === null || conversationId === undefined) {
      return null;
    }

    try {
      const channelName = `ck-dm-${String(conversationId).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const channel = supabaseClient.channel(channelName, {
        config: {
          broadcast: { self: false }
        }
      });

      channel
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `conversation_id=eq.${conversationId}`
          },
          (payload) => {
            if (payload && payload.new && typeof onMessageEvent === 'function') {
              onMessageEvent(payload.new, 'INSERT');
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'messages',
            filter: `conversation_id=eq.${conversationId}`
          },
          (payload) => {
            if (payload && payload.new && typeof onMessageEvent === 'function') {
              onMessageEvent(payload.new, 'UPDATE');
            }
          }
        )
        .on('broadcast', { event: 'new_message' }, (payload) => {
          if (payload && payload.payload && typeof onMessageEvent === 'function') {
            onMessageEvent(payload.payload, 'INSERT');
          }
        })
        .on('broadcast', { event: 'offer_updated' }, (payload) => {
          if (payload && payload.payload && typeof onMessageEvent === 'function') {
            onMessageEvent(payload.payload, 'UPDATE');
          }
        })
        .subscribe((status) => {
          if (typeof onStatusChange === 'function') {
            onStatusChange(status);
          }
        });

      return channel;
    } catch (err) {
      console.warn('Supabase subscribeToConversation notice:', err.message);
      return null;
    }
  },

  /**
   * Subscribe globally to Realtime changes on public.conversations (buyer & seller) and public.messages
   * so both open chat drawers and the other peer's Messages Inbox update live.
   */
  subscribeToUserInbox(authUserUuid, onInboxEvent) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured() || !this.isValidUuid(authUserUuid)) {
      return null;
    }

    try {
      const uid = String(authUserUuid).trim();
      const channel = supabaseClient.channel(`ck-inbox-${uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`);
      channel
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'conversations',
            filter: `buyer_id=eq.${uid}`
          },
          (payload) => {
            if (payload && payload.new && typeof onInboxEvent === 'function') {
              onInboxEvent(payload.new, payload.eventType || 'UPDATE', 'conversations');
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'conversations',
            filter: `seller_id=eq.${uid}`
          },
          (payload) => {
            if (payload && payload.new && typeof onInboxEvent === 'function') {
              onInboxEvent(payload.new, payload.eventType || 'UPDATE', 'conversations');
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages'
          },
          (payload) => {
            if (payload && payload.new && typeof onInboxEvent === 'function') {
              onInboxEvent(payload.new, 'INSERT', 'messages');
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'messages'
          },
          (payload) => {
            if (payload && payload.new && typeof onInboxEvent === 'function') {
              onInboxEvent(payload.new, 'UPDATE', 'messages');
            }
          }
        )
        .subscribe();

      return channel;
    } catch (err) {
      console.warn('Supabase subscribeToUserInbox notice:', err.message);
      return null;
    }
  },

  /**
   * Subscribe globally to Realtime changes (INSERT, UPDATE, DELETE) on public.items
   */
  subscribeToItems(onItemChange) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient || !isSupabaseConfigured()) {
      return null;
    }

    try {
      const channel = supabaseClient.channel('ck-public-items-feed');
      channel
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'items'
          },
          (payload) => {
            if (!payload || typeof onItemChange !== 'function') return;
            const eventType = payload.eventType || payload.type;
            onItemChange(eventType, payload.new || null, payload.old || null);
          }
        )
        .subscribe();

      return channel;
    } catch (err) {
      console.warn('Supabase subscribeToItems notice:', err.message);
      return null;
    }
  },

  /**
   * Cleanly unsubscribe and remove a Supabase Realtime channel
   */
  unsubscribeChannel(channel) {
    if (!channel || !supabaseClient) return;
    try {
      supabaseClient.removeChannel(channel);
    } catch (err) {
      console.warn('Supabase removeChannel notice:', err.message);
    }
  },

  /**
   * 1-Click Seed Tool: Push all 10 realistic NUB items and initial transaction to Supabase
   */
  async seedSampleDataToCloud(sampleItems) {
    if (!supabaseClient || !isSupabaseConfigured()) {
      throw new Error('Supabase client is not configured.');
    }

    const rows = sampleItems.map(item => ({
      id: item.id,
      title: item.title,
      description: item.description,
      category: item.category,
      course_code: item.courseCode || 'General',
      price: Number(item.price) || 0,
      transaction_type: item.transaction,
      condition: item.condition,
      image_url: item.image,
      seller_id: item.seller?.studentId || '202110045',
      status: (item.status || 'available').toLowerCase(),
      created_at: new Date().toISOString(),
      price_label: item.priceLabel,
      location: item.location,
      exchange_for: item.exchangeFor,
      borrow_terms: item.borrowTerms,
      seller_name: item.seller?.name,
      seller_avatar: item.seller?.avatar,
      seller_major: item.seller?.major,
      featured: Boolean(item.featured),
      views: item.views || 50
    }));

    // Upsert items
    const { error: itemsError } = await supabaseClient
      .from('items')
      .upsert(rows, { onConflict: 'id' });

    if (itemsError) throw itemsError;

    // Insert pre-seeded transaction for ck-103
    const seedTx = {
      id: 'tx-seed-101',
      item_id: 'ck-103',
      borrower_id: '202220015',
      seller_id: '202110045',
      status: 'requested',
      return_due_date: null,
      rating: null,
      review_text: null,
      created_at: new Date().toISOString(),
      borrower_name: 'Ruma Akter',
      borrower_email: 'ruma.cse@nub.ac.bd',
      borrower_dept: 'Computer Science & Engineering (CSE)',
      duration_requested: '14 Days (Two Weeks)',
      note: 'Hi Rifat brother! Need this TTL logic breadboard kit for my CSE 123 midterm lab experiment next Tuesday. Will handle with care!',
      offered_item: null
    };

    try {
      await supabaseClient
        .from('transactions')
        .upsert([seedTx], { onConflict: 'id' });
    } catch (e) {
      console.warn('Transaction seed notice:', e);
    }

    return { success: true, count: rows.length };
  },

  async updateProfile(data) {
    if (!supabaseClient) initSupabaseClient();
    if (!supabaseClient) {
      throw new Error('Supabase client is not initialized.');
    }

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError) throw userError;
    if (!user) {
      throw new Error('No active authenticated session found.');
    }

    const payload = {
      full_name: data.fullName,
      student_id: data.studentId,
      department: data.department,
      semester: data.semester,
      blood_group: data.bloodGroup,
      updated_at: new Date()
    };

    const { error } = await supabaseClient
      .from('profiles')
      .update(payload)
      .eq('id', user.id);

    if (error) throw error;
    return { success: true, user, profile: payload };
  }
};

// Initialize on script load
if (typeof window !== 'undefined') {
  window.DEFAULT_SUPABASE_URL = DEFAULT_SUPABASE_URL;
  window.DEFAULT_SUPABASE_ANON_KEY = DEFAULT_SUPABASE_ANON_KEY;
  window.SupabaseService = SupabaseService;
  window.initSupabaseClient = initSupabaseClient;
  window.isSupabaseConfigured = isSupabaseConfigured;
  window.testSupabaseConnection = testSupabaseConnection;
  window.saveSupabaseCredentials = saveSupabaseCredentials;
  window.resetSupabaseCredentials = resetSupabaseCredentials;
  
  // Try initializing if library already loaded
  if (typeof window.supabase !== 'undefined') {
    initSupabaseClient();
    window.supabaseClient = supabaseClient;
  }
}
