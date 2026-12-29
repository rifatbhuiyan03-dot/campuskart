// ==================== CAMPUSKART AUTHENTICATION, OTP & PROFILE MANAGEMENT ====================
// Handles:
// 1. User Registration with 6-digit Email OTP Verification (signUp -> verifyOtp -> profiles sync -> dashboard)
// 2. Resend Code with 60-second cooldown timer
// 3. Edit Profile Modal & live Supabase public.profiles + DOM updates

(function () {
  'use strict';

  const OTP_COOLDOWN_SECONDS = 60;

  let pendingOtpRegistration = null;
  let verifyOtpCooldownInterval = null;
  let verifyOtpCooldownRemaining = 0;
  let pendingEditAvatarBlob = null;
  let pendingEditAvatarPreviewUrl = null;
  let pendingEditAvatarThumbUrl = null;

  function resolveSupabaseClient() {
    if (typeof getSupabaseClient === 'function') {
      const client = getSupabaseClient();
      if (client) return client;
    }
    if (typeof window !== 'undefined' && window.supabaseClient) {
      return window.supabaseClient;
    }
    if (typeof initSupabaseClient === 'function') {
      const client = initSupabaseClient();
      if (client && typeof window !== 'undefined') {
        window.supabaseClient = client;
      }
      return client;
    }
    return null;
  }

  function withAuthTimeout(promise, ms, label) {
    const limit = typeof ms === 'number' ? ms : 8000;
    let timerId;
    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => {
        reject(new Error(`${label || 'Authentication request'} timed out after ${Math.round(limit / 1000)}s. Please try again.`));
      }, limit);
    });
    return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timerId));
  }

  function resolveSafeName(rawName, user, fallbackEmail) {
    let resolved = typeof rawName === 'string' ? rawName.trim() : '';
    const upper = resolved.toUpperCase();
    if (
      !resolved ||
      upper === 'STUDENT' ||
      upper.includes('DEPARTMENT OF') ||
      upper.includes('FACULTY OF') ||
      upper.includes('LAB REPORT')
    ) {
      const emailSrc = fallbackEmail || (user && user.email) || '';
      const emailPrefix = emailSrc.includes('@') ? emailSrc.split('@')[0].trim() : '';
      resolved = (user && user.user_metadata && user.user_metadata.full_name) || emailPrefix || 'Community Member';
    }
    return resolved;
  }

  function notifyToast(message, type) {
    if (typeof showToast === 'function') {
      showToast(message, type || 'info');
    } else if (type === 'error') {
      console.warn('[CampusKart Notice]', message);
    }
  }

  function formatFriendlySupabaseError(err, fallbackMsg) {
    const raw = (err && (err.message || err.error_description || String(err))) || '';
    const lower = raw.toLowerCase();

    if (lower.includes('headers too large') || lower.includes('warp') || lower.includes('431')) {
      if (typeof window !== 'undefined' && typeof window.pruneOversizedAuthCookiesAndStorage === 'function') {
        window.pruneOversizedAuthCookiesAndStorage();
      }
      return 'Request headers exceeded size limit and stale tokens were cleared. Please try submitting again.';
    }
    if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('network request failed')) {
      return 'Network error: Unable to reach the server. Please check your internet connection and try again.';
    }
    if (lower.includes('unable to validate email') || lower.includes('invalid format') || lower.includes('valid email address') || (lower.includes('email') && lower.includes('invalid'))) {
      return 'Please enter a valid email address (for example, name@nub.ac.bd).';
    }
    if (lower.includes('weak_password') || (lower.includes('password') && (lower.includes('at least') || lower.includes('weak') || lower.includes('characters')))) {
      return 'Password is too weak. Please use at least 6 characters with letters and numbers.';
    }
    if (lower.includes('invalid login credentials') || lower.includes('invalid_credentials') || lower.includes('incorrect email or password')) {
      return 'Incorrect email or password. Double-check your details or reset your password.';
    }
    if (lower.includes('email not confirmed') || lower.includes('verify your email address')) {
      return 'Please verify your email address first using the 6-digit code sent to your inbox.';
    }
    if (lower.includes('expired') || lower.includes('otp_expired')) {
      return 'Your 6-digit verification code has expired. Please click "Resend Code" to receive a new code.';
    }
    if (lower.includes('token has expired or is invalid') || lower.includes('invalid token') || lower.includes('invalid 6-digit') || (lower.includes('otp') && lower.includes('invalid'))) {
      return 'Invalid 6-digit verification code. Please double-check your inbox and try again.';
    }
    if (
      lower.includes('already registered') ||
      lower.includes('already exists') ||
      lower.includes('user already') ||
      lower.includes('duplicate')
    ) {
      return 'This email is already registered. Please log in instead.';
    }
    if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('too many attempts') || lower.includes('for security purposes') || lower.includes('over_email_send_rate_limit')) {
      return 'Too many attempts right now. Please wait about 60 seconds before trying again.';
    }
    if (lower.includes('signups not allowed')) {
      return 'New registrations are temporarily paused. Please try again shortly.';
    }
    if (typeof window !== 'undefined' && typeof window.pruneOversizedAuthCookiesAndStorage === 'function' && lower.includes('jwt')) {
      window.pruneOversizedAuthCookiesAndStorage();
      return 'Your session expired. Please sign in again.';
    }
    return fallbackMsg || 'Something went wrong. Please check your details and try again.';
  }

  function setEditProfileAlert(message) {
    const box = document.getElementById('editProfileAlert');
    const text = document.getElementById('editProfileAlertText');
    if (!box || !text) return;
    if (message) {
      text.textContent = message;
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
      text.textContent = '';
    }
  }

  function setVerifyOtpAlert(message) {
    [
      { box: document.getElementById('signupOtpAlert'), text: document.getElementById('signupOtpAlertText') },
      { box: document.getElementById('verifyOtpModalAlert'), text: document.getElementById('verifyOtpModalAlertText') }
    ].forEach(({ box, text }) => {
      if (!box || !text) return;
      if (message) {
        text.textContent = message;
        box.classList.remove('hidden');
      } else {
        box.classList.add('hidden');
        text.textContent = '';
      }
    });
  }

  function formatCountdown(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function stopVerifyOtpCooldown() {
    if (verifyOtpCooldownInterval) {
      clearInterval(verifyOtpCooldownInterval);
      verifyOtpCooldownInterval = null;
    }
    verifyOtpCooldownRemaining = 0;

    [
      { btn: document.getElementById('resendSignupOtpBtn'), cd: document.getElementById('signupOtpCooldownText') },
      { btn: document.getElementById('verifyOtpModalResendBtn'), cd: document.getElementById('verifyOtpCooldownText') }
    ].forEach(({ btn, cd }) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Resend Code';
      }
      if (cd) {
        cd.classList.add('hidden');
        cd.textContent = '';
      }
    });
  }

  function startVerifyOtpCooldown(seconds) {
    stopVerifyOtpCooldown();
    verifyOtpCooldownRemaining = typeof seconds === 'number' ? seconds : OTP_COOLDOWN_SECONDS;

    const pairs = [
      { btn: document.getElementById('resendSignupOtpBtn'), cd: document.getElementById('signupOtpCooldownText') },
      { btn: document.getElementById('verifyOtpModalResendBtn'), cd: document.getElementById('verifyOtpCooldownText') }
    ];

    const renderTick = () => {
      if (verifyOtpCooldownRemaining <= 0) {
        stopVerifyOtpCooldown();
        return;
      }
      pairs.forEach(({ btn, cd }) => {
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Resend available in';
        }
        if (cd) {
          cd.classList.remove('hidden');
          cd.textContent = `(${formatCountdown(verifyOtpCooldownRemaining)})`;
        }
      });
    };

    renderTick();
    verifyOtpCooldownInterval = setInterval(() => {
      verifyOtpCooldownRemaining -= 1;
      renderTick();
    }, 1000);
  }

  function openVerifyEmailOtpModal(email) {
    const targetEmail = email || (pendingOtpRegistration && pendingOtpRegistration.email) || '';
    const inlineView = document.getElementById('signupOtpView');
    const regForm = document.getElementById('registerForm');
    const loginForm = document.getElementById('loginForm');
    const forgotFlow = document.getElementById('forgotPasswordFlow');
    const passwordSetupCard = document.getElementById('passwordSetupCard');
    const alertBox = document.getElementById('authAlert');
    const inlineEmailDisplay = document.getElementById('signupOtpEmailDisplay');
    const inlineInput = document.getElementById('signupOtpInput');

    if (inlineView && regForm) {
      if (alertBox) alertBox.classList.add('hidden');
      if (loginForm) loginForm.classList.add('hidden');
      if (forgotFlow) forgotFlow.classList.add('hidden');
      if (passwordSetupCard) passwordSetupCard.classList.add('hidden');
      regForm.classList.add('hidden');
      if (inlineEmailDisplay) inlineEmailDisplay.textContent = targetEmail;
      setVerifyOtpAlert('');
      if (inlineInput) inlineInput.value = '';
      inlineView.classList.remove('hidden');
      startVerifyOtpCooldown(OTP_COOLDOWN_SECONDS);
      setTimeout(() => {
        if (inlineInput) inlineInput.focus();
      }, 100);
      return;
    }

    const modal = document.getElementById('verifyEmailOtpModal');
    const emailDisplay = document.getElementById('verifyOtpEmailDisplay');
    const codeInput = document.getElementById('verifyOtpModalCode');

    if (!modal) return;
    if (emailDisplay) emailDisplay.textContent = targetEmail;
    setVerifyOtpAlert('');
    if (codeInput) codeInput.value = '';

    modal.classList.remove('hidden');
    if (typeof syncBodyScrollLock === 'function') syncBodyScrollLock();

    startVerifyOtpCooldown(OTP_COOLDOWN_SECONDS);

    setTimeout(() => {
      if (codeInput) codeInput.focus();
    }, 120);
  }

  function backFromSignupOtp() {
    stopVerifyOtpCooldown();
    setVerifyOtpAlert('');
    const inlineView = document.getElementById('signupOtpView');
    const regForm = document.getElementById('registerForm');
    const regEmail = document.getElementById('regEmail');
    if (inlineView) inlineView.classList.add('hidden');
    if (regForm) regForm.classList.remove('hidden');
    setTimeout(() => {
      if (regEmail) regEmail.focus();
    }, 80);
  }

  function closeVerifyEmailOtpModal() {
    const inlineView = document.getElementById('signupOtpView');
    if (inlineView) inlineView.classList.add('hidden');
    const modal = document.getElementById('verifyEmailOtpModal');
    if (modal) {
      modal.classList.remove('active', 'show');
      modal.classList.add('hidden');
    }
    stopVerifyOtpCooldown();
    setVerifyOtpAlert('');
    document.body.classList.remove('overflow-hidden');
    document.body.style.overflow = 'auto';
    if (typeof syncBodyScrollLock === 'function') syncBodyScrollLock();
  }

  async function registerWithEmailOtp(payload) {
    const supabase = resolveSupabaseClient();
    const email = (payload && payload.email ? payload.email : '').trim().toLowerCase();
    const password = payload && payload.password ? payload.password : '';
    const fullName = resolveSafeName(payload && payload.fullName, null, email);
    const rawStudentId = payload && payload.studentId ? String(payload.studentId).trim() : '';
    const studentId = (rawStudentId && rawStudentId !== 'null' && rawStudentId !== 'undefined') ? rawStudentId : null;
    const isOcrVerified = Boolean(payload && payload.isOcrVerified);
    const isNubEmail = /@nub\.ac\.bd$/i.test(email);
    const isVerifiedStudent = Boolean(
      (payload && payload.isVerifiedStudent === true) ||
      isOcrVerified ||
      isNubEmail
    );
    const department = (payload && payload.department ? String(payload.department).trim() : '') || (isVerifiedStudent ? 'ECSE' : null);
    const bloodGroup = (payload && payload.bloodGroup ? String(payload.bloodGroup).trim() : '') || null;
    const semester = (payload && payload.semester ? String(payload.semester).trim() : '') || null;
    const validUntil = (payload && payload.validUntil ? String(payload.validUntil).trim() : '') || null;
    const avatarUrl = (payload && payload.avatarUrl) || null;
    const lightweightAvatarUrl = (payload && payload.lightweightAvatarUrl) || null;
    const avatarBlob = (payload && payload.avatarBlob) || null;
    const phone = (payload && payload.phone) || null;

    // Never place raw Base64 data:image/ inside JWT user_metadata (prevents Warp header size overflow)
    const safeJwtAvatar = (typeof avatarUrl === 'string' && /^https?:\/\//i.test(avatarUrl)) ? avatarUrl : null;

    if (!email || !password) {
      throw new Error('Email and password are required.');
    }
    if (!supabase || !supabase.auth) {
      throw new Error('Authentication service is unavailable right now.');
    }

    if (typeof window !== 'undefined' && typeof window.pruneOversizedAuthCookiesAndStorage === 'function') {
      window.pruneOversizedAuthCookiesAndStorage();
    }

    // Enforce unique email check against public.profiles before calling auth.signUp
    try {
      const { data: existingProfiles } = await withAuthTimeout(
        supabase.from('profiles').select('id').ilike('email', email).limit(1),
        5000,
        'Email availability check'
      );
      if (Array.isArray(existingProfiles) && existingProfiles.length > 0) {
        throw new Error('This email is already registered. Please log in instead.');
      }
    } catch (lookupErr) {
      if (lookupErr && /already registered|already exists/i.test(lookupErr.message || '')) {
        throw lookupErr;
      }
    }

    const { data, error } = await withAuthTimeout(
      supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            student_id: studentId,
            department,
            blood_group: bloodGroup,
            semester,
            valid_until: validUntil,
            avatar_url: safeJwtAvatar,
            phone: phone || null,
            is_verified_nub: isVerifiedStudent
          }
        }
      }),
      8000,
      'Registration sign-up'
    );

    if (error) {
      throw new Error(formatFriendlySupabaseError(error, 'Could not complete registration. Please check your email and password.'));
    }

    if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('This email is already registered. Please log in instead.');
    }

    const registrationRecord = {
      email,
      fullName,
      studentId,
      department,
      bloodGroup,
      semester,
      validUntil,
      isOcrVerified,
      isVerifiedStudent,
      avatarUrl: safeJwtAvatar || (typeof lightweightAvatarUrl === 'string' && lightweightAvatarUrl.length <= 2048 ? lightweightAvatarUrl : null),
      lightweightAvatarUrl,
      avatarBlob,
      phone: phone || null,
      userId: data && data.user ? data.user.id : null
    };

    // 1. If data.user exists AND data.session === null (email confirmation required):
    //    Immediately hide #registerForm and show the 6-digit OTP input view (#signupOtpInput).
    //    Do NOT log the user in or upsert to public.profiles until verifyOtp({ type: 'signup' }) succeeds.
    if (data && data.user && data.session === null) {
      if (typeof currentUser !== 'undefined') currentUser = null;
      if (typeof activeSupabaseSession !== 'undefined') activeSupabaseSession = null;
      pendingOtpRegistration = registrationRecord;
      openVerifyEmailOtpModal(email);
      notifyToast(`Enter the 6-digit verification code sent to ${email}.`, 'info');
      return { success: true, otpPending: true, email };
    }

    // 2. If Supabase returned an active session directly (email confirmation disabled on project):
    if (data && data.user && data.session) {
      if (typeof activeSupabaseSession !== 'undefined') {
        activeSupabaseSession = data.session;
      }
      await syncProfileAfterVerification(registrationRecord, data.user);
      const regForm = document.getElementById('registerForm');
      if (regForm) regForm.reset();
      if (typeof closeAuthModal === 'function') closeAuthModal();
      if (typeof updateAuthUI === 'function') updateAuthUI();
      if (typeof renderSellersSection === 'function') renderSellersSection();
      if (typeof renderItems === 'function') renderItems();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('auth-state-changed'));
      }
      notifyToast('Account created and signed in!', 'success');
      return { success: true, otpPending: false, email };
    }

    throw new Error('Could not complete sign-up. Please check your email and try again.');
  }

  async function syncProfileAfterVerification(regInfo, verifiedUser) {
    const supabase = resolveSupabaseClient();
    const userId = (verifiedUser && verifiedUser.id) || (regInfo && regInfo.userId) || ('nub-user-' + Date.now().toString().slice(-5));
    const userMeta = (verifiedUser && verifiedUser.user_metadata) || {};

    let storedPending = {};
    try {
      const rawPending = sessionStorage.getItem('campuskart_pending_reg_data');
      if (rawPending) storedPending = JSON.parse(rawPending) || {};
    } catch (_) {}

    const globalReg = (typeof window !== 'undefined' && window.regData) ? window.regData : {};
    const mergedInfo = Object.assign({}, storedPending, globalReg, regInfo || {});

    const email = (verifiedUser && verifiedUser.email) || mergedInfo.email || '';
    const fullName = resolveSafeName(mergedInfo.fullName || userMeta.full_name, verifiedUser, email);
    const rawSid = String(mergedInfo.studentId || userMeta.student_id || '').trim();
    const studentId = (rawSid && rawSid !== 'null' && rawSid !== 'undefined') ? rawSid : null;
    const isOcrVerified = Boolean(mergedInfo.isOcrVerified || (typeof window !== 'undefined' && window.isFrontCardVerified));
    const isNubEmail = /@nub\.ac\.bd$/i.test(email);
    const isStudentVerified = Boolean(
      mergedInfo.isVerifiedStudent === true ||
      isOcrVerified ||
      userMeta.is_verified_nub === true ||
      isNubEmail
    );
    const department = mergedInfo.department || userMeta.department || (isStudentVerified ? 'ECSE' : null);
    const bloodGroup = mergedInfo.bloodGroup || userMeta.blood_group || null;
    const semester = mergedInfo.semester || mergedInfo.semesterEnrolled || userMeta.semester || null;
    const validUntil = mergedInfo.validUntil || userMeta.valid_until || null;
    const avatarUrl = mergedInfo.avatarUrl || userMeta.avatar_url || '';
    const lightweightAvatarUrl = mergedInfo.lightweightAvatarUrl || null;
    const avatarBlob = mergedInfo.avatarBlob || null;
    const phone = mergedInfo.phone || userMeta.phone || null;

    if (supabase && verifiedUser && verifiedUser.id) {
      if (typeof window !== 'undefined' && typeof window.completeRegistration === 'function') {
        const res = await window.completeRegistration(verifiedUser, supabase, {
          email,
          fullName,
          studentId,
          department,
          bloodGroup,
          semester,
          validUntil,
          isOcrVerified,
          isVerifiedStudent,
          avatarUrl,
          lightweightAvatarUrl,
          avatarBlob,
          phone
        });
        if (res && res.profile && res.profile.avatar_url) {
          mergedInfo.avatarUrl = res.profile.avatar_url;
        }
      } else {
        const safeFallbackAvatar = (typeof avatarUrl === 'string' && (/^https?:\/\//i.test(avatarUrl) || avatarUrl.length <= 2048))
          ? avatarUrl
          : ((typeof lightweightAvatarUrl === 'string' && lightweightAvatarUrl.length <= 2048) ? lightweightAvatarUrl : null);
        const profilePayload = {
          id: verifiedUser.id,
          email,
          full_name: fullName,
          student_id: studentId || null,
          department: department || null,
          blood_group: bloodGroup || null,
          semester: semester || null,
          valid_until: validUntil || null,
          phone: phone || null,
          avatar_url: safeFallbackAvatar,
          is_verified: isStudentVerified,
          updated_at: new Date().toISOString()
        };

        try {
          const { error: profileError } = await withAuthTimeout(
            supabase.from('profiles').upsert(profilePayload, { onConflict: 'id' }),
            8000,
            'Profile sync'
          );
          if (profileError) {
            console.error('Profile sync failed:', profileError);
          }
        } catch (profileSyncErr) {
          console.error('Profile sync failed:', profileSyncErr);
        }
      }
    }

    // Update global client session state & local cache
    if (typeof registeredUsers !== 'undefined' && Array.isArray(registeredUsers)) {
      const idx = registeredUsers.findIndex(u =>
        (u.studentId && studentId && u.studentId.toLowerCase() === studentId.toLowerCase()) ||
        (u.email && email && u.email.toLowerCase() === email.toLowerCase())
      );

      const syncedUser = {
        id: userId,
        name: fullName,
        full_name: fullName,
        email,
        studentId,
        student_id: studentId,
        department,
        bloodGroup,
        blood_group: bloodGroup,
        semesterEnrolled: semester,
        semester,
        validUntil,
        phone,
        avatar: avatarUrl,
        avatar_url: avatarUrl,
        isEmailVerified: true,
        isOcrVerified,
        isVerifiedNub: isStudentVerified,
        verified: isStudentVerified,
        supabaseId: verifiedUser && verifiedUser.id ? verifiedUser.id : userId,
        createdAt: new Date().toISOString()
      };

      if (idx >= 0) {
        Object.assign(registeredUsers[idx], syncedUser);
        if (typeof currentUser !== 'undefined') {
          currentUser = Object.assign({}, registeredUsers[idx]);
        }
      } else {
        registeredUsers.push(syncedUser);
        if (typeof currentUser !== 'undefined') {
          currentUser = Object.assign({}, syncedUser);
        }
      }

      if (typeof saveUsersToStorage === 'function') saveUsersToStorage();
      if (typeof saveSessionToStorage === 'function' && typeof currentUser !== 'undefined') {
        saveSessionToStorage(currentUser);
      }
    }
  }

  async function submitSignupOtpVerification(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();

    const inlineView = document.getElementById('signupOtpView');
    const isInlineActive = Boolean(inlineView && !inlineView.classList.contains('hidden'));

    const codeInput = isInlineActive
      ? document.getElementById('signupOtpInput')
      : (document.getElementById('verifyOtpModalCode') || document.getElementById('signupOtpInput'));
    const submitBtn = isInlineActive
      ? document.getElementById('verifySignupOtpBtn')
      : (document.getElementById('verifyOtpModalSubmitBtn') || document.getElementById('verifySignupOtpBtn'));
    const spinner = isInlineActive
      ? document.getElementById('verifySignupOtpSpinner')
      : (document.getElementById('verifyOtpModalSpinner') || document.getElementById('verifySignupOtpSpinner'));
    const submitText = isInlineActive
      ? document.getElementById('verifySignupOtpText')
      : (document.getElementById('verifyOtpModalSubmitText') || document.getElementById('verifySignupOtpText'));
    const emailDisplay = isInlineActive
      ? document.getElementById('signupOtpEmailDisplay')
      : (document.getElementById('verifyOtpEmailDisplay') || document.getElementById('signupOtpEmailDisplay'));

    const otpCode = (codeInput ? codeInput.value : '').replace(/\s+/g, '');
    const email = (pendingOtpRegistration && pendingOtpRegistration.email) || (emailDisplay ? emailDisplay.textContent.trim() : '');

    setVerifyOtpAlert('');

    if (!/^\d{6}$/.test(otpCode)) {
      setVerifyOtpAlert('Please enter a valid 6-digit numeric verification code.');
      if (codeInput) codeInput.focus();
      return;
    }

    if (!email) {
      setVerifyOtpAlert('Missing email address for verification. Click "Back / Change Email" and try again.');
      return;
    }

    const supabase = resolveSupabaseClient();
    if (!supabase || !supabase.auth) {
      setVerifyOtpAlert('Authentication service is unavailable right now. Please try again.');
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (spinner) spinner.classList.remove('hidden');
    if (submitText) submitText.textContent = 'Verifying...';

    try {
      const { data, error } = await withAuthTimeout(
        supabase.auth.verifyOtp({
          email,
          token: otpCode,
          type: 'signup'
        }),
        8000,
        'OTP verification'
      );

      if (error) {
        throw error;
      }

      const verifiedUser = (data && data.user) || (data && data.session && data.session.user);
      if (!verifiedUser) {
        throw new Error('Verification succeeded without an active user session. Please sign in.');
      }

      if (typeof activeSupabaseSession !== 'undefined' && data && data.session) {
        activeSupabaseSession = data.session;
      }

      await syncProfileAfterVerification(pendingOtpRegistration, verifiedUser);

      // Clear temporary registration form & buffers
      const regForm = document.getElementById('registerForm');
      if (regForm) regForm.reset();
      const pwdForm = document.getElementById('passwordSetupForm');
      if (pwdForm) pwdForm.reset();
      if (typeof uploadedIdFront !== 'undefined') uploadedIdFront = null;
      if (typeof uploadedIdBack !== 'undefined') uploadedIdBack = null;
      if (typeof extractedAvatarDataUrl !== 'undefined') extractedAvatarDataUrl = null;
      if (typeof window !== 'undefined') {
        window.isFrontCardVerified = false;
        window.currentRegistrationData = null;
      }

      pendingOtpRegistration = null;
      closeVerifyEmailOtpModal();
      if (typeof closeAuthModal === 'function') closeAuthModal();

      if (typeof updateAuthUI === 'function') updateAuthUI();
      if (typeof renderSellersSection === 'function') renderSellersSection();
      if (typeof renderItems === 'function') renderItems();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('auth-state-changed'));
      }

      notifyToast('Email verified! Account created and signed in.', 'success');

      if (typeof pendingAuthAction !== 'undefined' && pendingAuthAction) {
        const action = pendingAuthAction;
        pendingAuthAction = null;
        action();
      } else if (typeof openDashboard === 'function') {
        openDashboard('listings');
      }
    } catch (err) {
      const friendly = formatFriendlySupabaseError(err, 'Invalid or expired verification code. Please check your inbox and try again.');
      setVerifyOtpAlert(friendly);
      notifyToast(friendly, 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
      if (spinner) spinner.classList.add('hidden');
      if (submitText) submitText.textContent = isInlineActive ? 'Verify & Create Account' : 'Verify & Complete Registration';
    }
  }

  async function resendSignupOtp() {
    const inlineView = document.getElementById('signupOtpView');
    const isInlineActive = Boolean(inlineView && !inlineView.classList.contains('hidden'));
    const emailDisplay = isInlineActive
      ? document.getElementById('signupOtpEmailDisplay')
      : document.getElementById('verifyOtpEmailDisplay');
    const resendBtn = isInlineActive
      ? document.getElementById('resendSignupOtpBtn')
      : document.getElementById('verifyOtpModalResendBtn');
    const email = (pendingOtpRegistration && pendingOtpRegistration.email) || (emailDisplay ? emailDisplay.textContent.trim() : '');

    if (!email) {
      setVerifyOtpAlert('No email found to resend the verification code.');
      return;
    }

    const supabase = resolveSupabaseClient();
    if (!supabase || !supabase.auth) {
      setVerifyOtpAlert('Authentication service is unavailable right now.');
      return;
    }

    setVerifyOtpAlert('');
    if (resendBtn) {
      resendBtn.disabled = true;
      resendBtn.textContent = 'Sending...';
    }

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email
      });

      if (error) {
        throw error;
      }

      notifyToast(`A new 6-digit verification code was sent to ${email}.`, 'success');
      startVerifyOtpCooldown(OTP_COOLDOWN_SECONDS);
    } catch (err) {
      const friendly = formatFriendlySupabaseError(err, 'Could not resend verification code. Please try again later.');
      setVerifyOtpAlert(friendly);
      notifyToast(friendly, 'error');
      if (resendBtn) {
        resendBtn.disabled = false;
        resendBtn.textContent = 'Resend Code';
      }
    }
  }

  /**
   * Resizes a selected avatar File to max 120x120 JPEG (quality 0.5) on an off-screen canvas,
   * returning a compact Blob for Supabase Storage upload and a tiny fallback data URL (< 2KB).
   */
  function compressEditProfileAvatarFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('Please select a valid image file (PNG, JPG, or WEBP).'));
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      const img = new Image();

      img.onload = () => {
        try {
          const MAX_DIM = 120;
          const srcW = img.naturalWidth || img.width;
          const srcH = img.naturalHeight || img.height;
          const minSide = Math.min(srcW, srcH);
          const cropX = Math.max(0, (srcW - minSide) / 2);
          const cropY = Math.max(0, (srcH - minSide) / 2);

          const canvas = document.createElement('canvas');
          canvas.width = MAX_DIM;
          canvas.height = MAX_DIM;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, MAX_DIM, MAX_DIM);
          ctx.drawImage(img, cropX, cropY, minSide, minSide, 0, 0, MAX_DIM, MAX_DIM);

          const previewUrl = canvas.toDataURL('image/jpeg', 0.5);

          // Ensure lightweight fallback is strictly <= 2048 bytes to avoid header overflow
          let thumbUrl = previewUrl;
          if (thumbUrl.length > 2048) {
            const smallCanvas = document.createElement('canvas');
            smallCanvas.width = 64;
            smallCanvas.height = 64;
            const sCtx = smallCanvas.getContext('2d');
            sCtx.drawImage(canvas, 0, 0, 64, 64);
            thumbUrl = smallCanvas.toDataURL('image/jpeg', 0.4);
            if (thumbUrl.length > 2048) {
              thumbUrl = smallCanvas.toDataURL('image/jpeg', 0.25);
            }
            if (thumbUrl.length > 2048) {
              thumbUrl = null;
            }
          }

          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(objectUrl);
              resolve({ previewUrl, thumbUrl, blob: blob || null });
            },
            'image/jpeg',
            0.5
          );
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };

      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Could not read the selected image file.'));
      };

      img.src = objectUrl;
    });
  }

  function openEditProfileModal() {
    const userObj = typeof currentUser !== 'undefined' ? currentUser : null;
    if (!userObj) {
      notifyToast('Please sign in to edit your profile.', 'warning');
      if (typeof openAuthModal === 'function') openAuthModal('login');
      return;
    }

    const modal = document.getElementById('editProfileModal');
    if (!modal) return;

    pendingEditAvatarBlob = null;
    pendingEditAvatarPreviewUrl = null;
    pendingEditAvatarThumbUrl = null;

    const avatarPreview = document.getElementById('editProfileAvatarPreview');
    const avatarInput = document.getElementById('editProfileAvatarInput');
    const fullNameInput = document.getElementById('editProfileFullName');
    const phoneInput = document.getElementById('editProfilePhone');
    const studentIdInput = document.getElementById('editProfileStudentId');
    const departmentSelect = document.getElementById('editProfileDepartment');
    const semesterInput = document.getElementById('editProfileSemester');
    const bloodGroupSelect = document.getElementById('editProfileBloodGroup');

    if (avatarInput) avatarInput.value = '';
    if (avatarPreview) {
      const currentAvatar = userObj.avatar || userObj.avatar_url || '';
      const safePreview = (typeof safeAvatarUrl === 'function')
        ? safeAvatarUrl(currentAvatar, userObj.name || 'Student')
        : (currentAvatar || (typeof getStudentAvatarFallback === 'function' ? getStudentAvatarFallback(userObj.name || 'Student') : 'assets/default-avatar.png'));
      avatarPreview.src = safePreview;
    }

    if (fullNameInput) fullNameInput.value = userObj.name || userObj.full_name || '';
    if (phoneInput) phoneInput.value = userObj.phone || '';
    if (studentIdInput) studentIdInput.value = userObj.studentId || userObj.student_id || '';

    if (departmentSelect) {
      const dept = userObj.department || '';
      const hasOption = Array.from(departmentSelect.options).some(opt => opt.value === dept);
      if (!hasOption && dept) {
        const extraOpt = document.createElement('option');
        extraOpt.value = dept;
        extraOpt.textContent = dept;
        departmentSelect.appendChild(extraOpt);
      }
      departmentSelect.value = dept;
    }

    if (semesterInput) {
      semesterInput.value = userObj.semesterEnrolled || userObj.semester || '';
    }

    if (bloodGroupSelect) {
      bloodGroupSelect.value = userObj.bloodGroup || userObj.blood_group || '';
    }

    setEditProfileAlert('');
    modal.classList.remove('hidden');
    if (typeof syncBodyScrollLock === 'function') syncBodyScrollLock();

    setTimeout(() => {
      if (fullNameInput) fullNameInput.focus();
    }, 100);
  }

  function closeEditProfileModal() {
    const modal = document.getElementById('editProfileModal');
    if (modal) modal.classList.add('hidden');
    pendingEditAvatarBlob = null;
    pendingEditAvatarPreviewUrl = null;
    pendingEditAvatarThumbUrl = null;
    setEditProfileAlert('');
    document.body.classList.remove('overflow-hidden');
    document.body.style.overflow = 'auto';
    if (typeof syncBodyScrollLock === 'function') syncBodyScrollLock();
  }

  async function saveProfile(data) {
    const supabase = resolveSupabaseClient();
    const userObj = typeof currentUser !== 'undefined' ? currentUser : null;

    let resolvedDbAvatarUrl = null;
    let resolvedUiAvatarUrl = data.avatarPreviewUrl || (userObj && (userObj.avatar || userObj.avatar_url)) || null;

    const existingRemoteAvatar = (userObj && typeof (userObj.avatar_url || userObj.avatar) === 'string')
      ? (userObj.avatar_url || userObj.avatar)
      : '';
    if (/^https?:\/\//i.test(existingRemoteAvatar)) {
      resolvedDbAvatarUrl = existingRemoteAvatar;
    } else if (existingRemoteAvatar.startsWith('data:image/') && existingRemoteAvatar.length <= 2048) {
      resolvedDbAvatarUrl = existingRemoteAvatar;
    }

    if (supabase && supabase.auth) {
      const { data: { user }, error: userError } = await withAuthTimeout(
        supabase.auth.getUser(),
        8000,
        'Session check'
      );
      if (userError) {
        throw new Error(formatFriendlySupabaseError(userError, 'Could not verify your session.'));
      }

      if (user) {
        // Upload compressed 120x120 JPEG Blob to Supabase Storage 'avatars' bucket if selected
        if (data.avatarBlob && supabase.storage) {
          try {
            const fileName = `${user.id}-${Date.now()}.jpg`;
            const { data: uploadData, error: uploadErr } = await withAuthTimeout(
              supabase.storage
                .from('avatars')
                .upload(fileName, data.avatarBlob, {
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
                resolvedDbAvatarUrl = publicUrlData.publicUrl;
                resolvedUiAvatarUrl = publicUrlData.publicUrl;
              }
            } else if (uploadErr) {
              console.warn('Supabase avatars upload notice:', uploadErr.message);
            }
          } catch (uploadException) {
            console.warn('Avatar upload fallback notice:', uploadException.message);
          }
        }

        // Never store large uncompressed Base64 strings inside profiles.avatar_url
        if ((!resolvedDbAvatarUrl || !/^https?:\/\//i.test(resolvedDbAvatarUrl)) && data.avatarBlob) {
          if (typeof data.lightweightAvatarUrl === 'string' && data.lightweightAvatarUrl.length <= 2048) {
            resolvedDbAvatarUrl = data.lightweightAvatarUrl;
          } else {
            resolvedDbAvatarUrl = null;
          }
        }

        const normalizedStudentId = data.studentId ? String(data.studentId).trim() : null;
        const userEmailForVerify = (user.email || (userObj && userObj.email) || '').trim();
        const isStudentVerified = Boolean(
          /@nub\.ac\.bd$/i.test(userEmailForVerify) ||
          (userObj && (userObj.is_verified === true || userObj.isOcrVerified === true || userObj.isVerifiedNub === true || userObj.verified === true))
        );

        const profileUpsertPayload = {
          id: user.id,
          email: user.email || (userObj && userObj.email) || '',
          full_name: data.fullName,
          student_id: normalizedStudentId || null,
          department: data.department || null,
          semester: data.semester || null,
          blood_group: data.bloodGroup || null,
          phone: data.phone || null,
          avatar_url: resolvedDbAvatarUrl,
          is_verified: isStudentVerified,
          updated_at: new Date().toISOString()
        };

        let { error } = await withAuthTimeout(
          supabase
            .from('profiles')
            .upsert(profileUpsertPayload, { onConflict: 'id' }),
          8000,
          'Save profile'
        );

        // Adjust cleanly if optional column (e.g. phone/semester) does not exist in schema
        if (error && error.message && (/column/i.test(error.message) || /schema cache/i.test(error.message))) {
          const retryPayload = Object.assign({}, profileUpsertPayload);
          ['phone', 'semester'].forEach((col) => {
            if (error.message.includes(col)) delete retryPayload[col];
          });
          const retryRes = await withAuthTimeout(
            supabase.from('profiles').upsert(retryPayload, { onConflict: 'id' }),
            8000,
            'Save profile retry'
          );
          error = retryRes.error;
        }

        if (error) {
          throw new Error(formatFriendlySupabaseError(error, 'Failed to save profile to database.'));
        }

        // Sync lightweight JWT metadata silently (only pass HTTP(S) URLs, never Base64)
        const safeJwtAvatar = (typeof resolvedDbAvatarUrl === 'string' && /^https?:\/\//i.test(resolvedDbAvatarUrl))
          ? resolvedDbAvatarUrl
          : undefined;
        try {
          await withAuthTimeout(
            supabase.auth.updateUser({
              data: {
                full_name: data.fullName,
                student_id: data.studentId || null,
                department: data.department || null,
                semester: data.semester || null,
                blood_group: data.bloodGroup || null,
                phone: data.phone || null,
                is_verified_nub: isStudentVerified,
                ...(safeJwtAvatar ? { avatar_url: safeJwtAvatar } : {})
              }
            }),
            6000,
            'Auth metadata sync'
          );
        } catch (metaErr) {
          console.warn('Metadata sync notice:', metaErr.message || metaErr);
        }
      } else if (typeof currentUser !== 'undefined' && currentUser && currentUser.isDemoUser) {
        // Local demo session: update local preview avatar cleanly
      } else {
        throw new Error('Your login session has expired. Please sign in again to save profile changes.');
      }
    }

    // Update currentUser, registeredUsers, listings & UI immediately without page reload
    if (typeof currentUser !== 'undefined' && currentUser) {
      const oldStudentId = currentUser.studentId || currentUser.student_id;
      const oldEmail = currentUser.email;

      const updatedStudentId = data.studentId ? String(data.studentId).trim() : null;
      const currentEmailForVerify = (currentUser.email || '').trim();
      const isNowVerified = Boolean(
        /@nub\.ac\.bd$/i.test(currentEmailForVerify) ||
        currentUser.is_verified === true ||
        currentUser.isOcrVerified === true ||
        currentUser.isVerifiedNub === true ||
        currentUser.verified === true
      );

      Object.assign(currentUser, {
        name: data.fullName,
        full_name: data.fullName,
        studentId: updatedStudentId,
        student_id: updatedStudentId,
        department: data.department || null,
        semester: data.semester || null,
        semesterEnrolled: data.semester || null,
        bloodGroup: data.bloodGroup || null,
        blood_group: data.bloodGroup || null,
        phone: data.phone || currentUser.phone || '',
        verified: isNowVerified,
        isVerifiedNub: isNowVerified,
        is_verified: isNowVerified,
        ...(resolvedUiAvatarUrl ? { avatar: resolvedUiAvatarUrl, avatar_url: resolvedDbAvatarUrl || resolvedUiAvatarUrl } : {})
      });

      if (typeof registeredUsers !== 'undefined' && Array.isArray(registeredUsers)) {
        const idx = registeredUsers.findIndex(u =>
          (u.id && u.id === currentUser.id) ||
          (oldEmail && u.email && u.email.toLowerCase() === oldEmail.toLowerCase()) ||
          (oldStudentId && u.studentId && u.studentId === oldStudentId)
        );
        if (idx >= 0) {
          Object.assign(registeredUsers[idx], currentUser);
        }
        if (typeof saveUsersToStorage === 'function') saveUsersToStorage();
      }

      if (typeof saveSessionToStorage === 'function') {
        saveSessionToStorage(currentUser);
      }

      if (typeof items !== 'undefined' && Array.isArray(items)) {
        items.forEach(item => {
          const belongsToUser =
            item.seller &&
            ((oldStudentId && item.seller.studentId === oldStudentId) ||
             (oldEmail && item.seller.email && item.seller.email.toLowerCase() === oldEmail.toLowerCase()) ||
             (currentUser.id && item.seller.id === currentUser.id));

          if (belongsToUser) {
            item.seller.name = data.fullName;
            item.seller.studentId = data.studentId;
            item.seller.department = data.department;
            item.seller.semesterEnrolled = data.semester;
            item.seller.bloodGroup = data.bloodGroup;
            if (resolvedUiAvatarUrl) {
              item.seller.avatar = resolvedUiAvatarUrl;
            }
          }
        });
        if (typeof saveItemsToStorage === 'function') saveItemsToStorage();
      }
    }

    if (typeof updateAuthUI === 'function') updateAuthUI();
    if (typeof renderDashboard === 'function') {
      const dashModal = document.getElementById('dashboardModal');
      if (dashModal && !dashModal.classList.contains('hidden')) {
        renderDashboard();
      }
    }
    if (typeof renderItems === 'function') renderItems();
    if (typeof renderSellersSection === 'function') renderSellersSection();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('auth-state-changed'));
    }
  }

  const updateProfile = saveProfile;

  async function handleEditProfileSubmit(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();

    const fullName = (document.getElementById('editProfileFullName')?.value || '').trim();
    const phone = (document.getElementById('editProfilePhone')?.value || '').trim();
    const studentId = (document.getElementById('editProfileStudentId')?.value || '').trim();
    const department = (document.getElementById('editProfileDepartment')?.value || '').trim();
    const semester = (document.getElementById('editProfileSemester')?.value || '').trim();
    const bloodGroup = (document.getElementById('editProfileBloodGroup')?.value || '').trim();

    const saveBtn = document.getElementById('saveProfileBtn');
    const spinner = document.getElementById('saveProfileSpinner');
    const btnText = document.getElementById('saveProfileBtnText');

    setEditProfileAlert('');

    if (!fullName || fullName.length < 2) {
      setEditProfileAlert('Please enter your full name (at least 2 characters).');
      document.getElementById('editProfileFullName')?.focus();
      return;
    }

    if (studentId && studentId.length < 5) {
      setEditProfileAlert('If provided, Student ID must be at least 5 characters (or leave blank for a Community Member account).');
      document.getElementById('editProfileStudentId')?.focus();
      return;
    }

    if (saveBtn) saveBtn.disabled = true;
    if (spinner) spinner.classList.remove('hidden');
    if (btnText) btnText.textContent = 'Saving...';

    try {
      await saveProfile({
        fullName,
        phone,
        studentId,
        department,
        semester,
        bloodGroup,
        avatarBlob: pendingEditAvatarBlob,
        lightweightAvatarUrl: pendingEditAvatarThumbUrl,
        avatarPreviewUrl: pendingEditAvatarPreviewUrl
      });

      closeEditProfileModal();
      notifyToast('Profile updated successfully!', 'success');
    } catch (err) {
      const friendly = formatFriendlySupabaseError(err, 'Failed to update profile. Please try again.');
      setEditProfileAlert(friendly);
      notifyToast(friendly, 'error');
    } finally {
      if (saveBtn) saveBtn.disabled = false;
      if (spinner) spinner.classList.add('hidden');
      if (btnText) btnText.textContent = 'Save Profile';
    }
  }

  function bindAuthModuleEvents() {
    const editProfileAvatarInput = document.getElementById('editProfileAvatarInput');
    if (editProfileAvatarInput && !editProfileAvatarInput.dataset.bound) {
      editProfileAvatarInput.dataset.bound = 'true';
      editProfileAvatarInput.addEventListener('change', async function () {
        const file = this.files && this.files[0];
        if (!file) return;
        setEditProfileAlert('');
        try {
          const compressed = await compressEditProfileAvatarFile(file);
          pendingEditAvatarBlob = compressed.blob;
          pendingEditAvatarPreviewUrl = compressed.previewUrl;
          pendingEditAvatarThumbUrl = compressed.thumbUrl;

          const previewEl = document.getElementById('editProfileAvatarPreview');
          if (previewEl && compressed.previewUrl) {
            previewEl.src = compressed.previewUrl;
          }
        } catch (err) {
          const msg = (err && err.message) || 'Could not process selected photo.';
          setEditProfileAlert(msg);
          notifyToast(msg, 'error');
        }
      });
    }

    const editProfileForm = document.getElementById('editProfileForm');
    if (editProfileForm && !editProfileForm.dataset.bound) {
      editProfileForm.dataset.bound = 'true';
      editProfileForm.addEventListener('submit', handleEditProfileSubmit);
    }

    const verifyOtpForm = document.getElementById('verifyOtpModalForm');
    if (verifyOtpForm && !verifyOtpForm.dataset.bound) {
      verifyOtpForm.dataset.bound = 'true';
      verifyOtpForm.addEventListener('submit', submitSignupOtpVerification);
    }

    const verifyOtpCodeInput = document.getElementById('verifyOtpModalCode');
    if (verifyOtpCodeInput && !verifyOtpCodeInput.dataset.bound) {
      verifyOtpCodeInput.dataset.bound = 'true';
      verifyOtpCodeInput.addEventListener('input', function () {
        const digitsOnly = this.value.replace(/\D/g, '').slice(0, 6);
        if (this.value !== digitsOnly) {
          this.value = digitsOnly;
        }
        setVerifyOtpAlert('');
      });
    }

    const resendBtn = document.getElementById('verifyOtpModalResendBtn');
    if (resendBtn && !resendBtn.dataset.bound) {
      resendBtn.dataset.bound = 'true';
      resendBtn.addEventListener('click', resendSignupOtp);
    }

    const inlineOtpForm = document.getElementById('signupOtpForm');
    if (inlineOtpForm && !inlineOtpForm.dataset.bound) {
      inlineOtpForm.dataset.bound = 'true';
      inlineOtpForm.addEventListener('submit', submitSignupOtpVerification);
    }

    const inlineOtpInput = document.getElementById('signupOtpInput');
    if (inlineOtpInput && !inlineOtpInput.dataset.bound) {
      inlineOtpInput.dataset.bound = 'true';
      inlineOtpInput.addEventListener('input', function () {
        const digitsOnly = this.value.replace(/\D/g, '').slice(0, 6);
        if (this.value !== digitsOnly) {
          this.value = digitsOnly;
        }
        setVerifyOtpAlert('');
      });
    }

    const inlineResendBtn = document.getElementById('resendSignupOtpBtn');
    if (inlineResendBtn && !inlineResendBtn.dataset.bound) {
      inlineResendBtn.dataset.bound = 'true';
      inlineResendBtn.addEventListener('click', resendSignupOtp);
    }

    const backSignupBtn = document.getElementById('backFromSignupOtpBtn');
    if (backSignupBtn && !backSignupBtn.dataset.bound) {
      backSignupBtn.dataset.bound = 'true';
      backSignupBtn.addEventListener('click', backFromSignupOtp);
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bindAuthModuleEvents);
    } else {
      bindAuthModuleEvents();
    }
  }

  if (typeof window !== 'undefined') {
    window.registerWithEmailOtp = registerWithEmailOtp;
    window.openVerifyEmailOtpModal = openVerifyEmailOtpModal;
    window.backFromSignupOtp = backFromSignupOtp;
    window.closeVerifyEmailOtpModal = closeVerifyEmailOtpModal;
    window.submitSignupOtpVerification = submitSignupOtpVerification;
    window.resendSignupOtp = resendSignupOtp;
    window.openEditProfileModal = openEditProfileModal;
    window.closeEditProfileModal = closeEditProfileModal;
    window.saveProfile = saveProfile;
    window.updateProfile = updateProfile;
    window.handleEditProfileSubmit = handleEditProfileSubmit;
    window.formatFriendlySupabaseError = formatFriendlySupabaseError;
  }
})();
