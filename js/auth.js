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
      resolved = (user && user.user_metadata && user.user_metadata.full_name) || emailPrefix || 'Verified Student';
    }
    return resolved;
  }

  function notifyToast(message, type) {
    if (typeof showToast === 'function') {
      showToast(message, type || 'info');
    } else {
      console.log(`[Toast:${type || 'info'}]`, message);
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
      return 'Network error: Unable to reach authentication server. Please check your internet connection and try again.';
    }
    if (lower.includes('expired') || lower.includes('otp_expired')) {
      return 'Your 6-digit verification code has expired. Please click "Resend Code" to receive a new code.';
    }
    if (lower.includes('token has expired or is invalid') || lower.includes('invalid token') || lower.includes('otp') && lower.includes('invalid')) {
      return 'Invalid 6-digit verification code. Please double-check your inbox and try again.';
    }
    if (lower.includes('already registered') || lower.includes('user already exists')) {
      return 'An account with this email already exists. Please sign in instead.';
    }
    if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('for security purposes')) {
      return raw;
    }
    return raw || fallbackMsg || 'Something went wrong. Please try again.';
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
    const box = document.getElementById('verifyOtpModalAlert');
    const text = document.getElementById('verifyOtpModalAlertText');
    if (!box || !text) return;
    if (message) {
      text.textContent = message;
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
      text.textContent = '';
    }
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

    const resendBtn = document.getElementById('verifyOtpModalResendBtn');
    const cooldownEl = document.getElementById('verifyOtpCooldownText');
    if (resendBtn) {
      resendBtn.disabled = false;
      resendBtn.textContent = 'Resend Code';
    }
    if (cooldownEl) {
      cooldownEl.classList.add('hidden');
      cooldownEl.textContent = '';
    }
  }

  function startVerifyOtpCooldown(seconds) {
    stopVerifyOtpCooldown();
    verifyOtpCooldownRemaining = typeof seconds === 'number' ? seconds : OTP_COOLDOWN_SECONDS;

    const resendBtn = document.getElementById('verifyOtpModalResendBtn');
    const cooldownEl = document.getElementById('verifyOtpCooldownText');

    const renderTick = () => {
      if (verifyOtpCooldownRemaining <= 0) {
        stopVerifyOtpCooldown();
        return;
      }
      if (resendBtn) {
        resendBtn.disabled = true;
        resendBtn.textContent = 'Resend available in';
      }
      if (cooldownEl) {
        cooldownEl.classList.remove('hidden');
        cooldownEl.textContent = `(${formatCountdown(verifyOtpCooldownRemaining)})`;
      }
    };

    renderTick();
    verifyOtpCooldownInterval = setInterval(() => {
      verifyOtpCooldownRemaining -= 1;
      renderTick();
    }, 1000);
  }

  function openVerifyEmailOtpModal(email) {
    const modal = document.getElementById('verifyEmailOtpModal');
    const emailDisplay = document.getElementById('verifyOtpEmailDisplay');
    const codeInput = document.getElementById('verifyOtpModalCode');

    if (!modal) return;
    if (emailDisplay) {
      emailDisplay.textContent = email || (pendingOtpRegistration && pendingOtpRegistration.email) || '';
    }
    setVerifyOtpAlert('');
    if (codeInput) {
      codeInput.value = '';
    }

    modal.classList.remove('hidden');
    if (typeof syncBodyScrollLock === 'function') syncBodyScrollLock();

    startVerifyOtpCooldown(OTP_COOLDOWN_SECONDS);

    setTimeout(() => {
      if (codeInput) codeInput.focus();
    }, 120);
  }

  function closeVerifyEmailOtpModal() {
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
    const studentId = (payload && payload.studentId ? payload.studentId : '').trim() || '42240201669';
    const department = (payload && payload.department ? payload.department : 'ECSE').trim();
    const bloodGroup = (payload && payload.bloodGroup ? payload.bloodGroup : 'A+').trim();
    const semester = (payload && payload.semester ? payload.semester : 'Summer 2024').trim();
    const validUntil = (payload && payload.validUntil ? payload.validUntil : 'Spring 2028').trim();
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
            phone,
            is_verified_nub: true
          }
        }
      }),
      8000,
      'Registration sign-up'
    );

    if (error) {
      throw new Error(formatFriendlySupabaseError(error, 'Failed to register account.'));
    }

    if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('An account with this email already exists. Please sign in instead.');
    }

    // Prevent instant auto-login: clear any unexpected local session until 6-digit OTP is verified
    if (typeof window !== 'undefined') {
      if (data && data.session) {
        try {
          await withAuthTimeout(supabase.auth.signOut({ scope: 'local' }), 4000, 'Session cleanup');
        } catch (signOutErr) {
          console.warn('Prevented auto-login session cleanup notice:', signOutErr);
        }
      }
    }

    pendingOtpRegistration = {
      email,
      password,
      fullName,
      studentId,
      department,
      bloodGroup,
      semester,
      validUntil,
      avatarUrl: safeJwtAvatar || (typeof lightweightAvatarUrl === 'string' && lightweightAvatarUrl.length <= 2048 ? lightweightAvatarUrl : null),
      lightweightAvatarUrl,
      avatarBlob,
      phone,
      userId: data && data.user ? data.user.id : null
    };

    if (typeof closeAuthModal === 'function') {
      closeAuthModal();
    }
    openVerifyEmailOtpModal(email);
    notifyToast(`6-digit verification code sent to ${email}`, 'info');

    return { success: true, email };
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
    const studentId = mergedInfo.studentId || userMeta.student_id || '';
    const department = mergedInfo.department || userMeta.department || 'ECSE';
    const bloodGroup = mergedInfo.bloodGroup || userMeta.blood_group || 'A+';
    const semester = mergedInfo.semester || mergedInfo.semesterEnrolled || userMeta.semester || 'Summer 2024';
    const validUntil = mergedInfo.validUntil || userMeta.valid_until || 'Spring 2028';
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
          department,
          blood_group: bloodGroup || null,
          semester: semester || null,
          valid_until: validUntil || null,
          phone: phone || null,
          avatar_url: safeFallbackAvatar,
          is_verified: true,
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
        password: (regInfo && regInfo.password) || '',
        avatar: avatarUrl,
        avatar_url: avatarUrl,
        isEmailVerified: true,
        isOcrVerified: true,
        isVerifiedNub: true,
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

    const codeInput = document.getElementById('verifyOtpModalCode');
    const submitBtn = document.getElementById('verifyOtpModalSubmitBtn');
    const spinner = document.getElementById('verifyOtpModalSpinner');
    const submitText = document.getElementById('verifyOtpModalSubmitText');
    const emailDisplay = document.getElementById('verifyOtpEmailDisplay');

    const otpCode = (codeInput ? codeInput.value : '').replace(/\s+/g, '');
    const email = (pendingOtpRegistration && pendingOtpRegistration.email) || (emailDisplay ? emailDisplay.textContent.trim() : '');

    setVerifyOtpAlert('');

    if (!/^\d{6}$/.test(otpCode)) {
      setVerifyOtpAlert('Please enter a valid 6-digit numeric verification code.');
      if (codeInput) codeInput.focus();
      return;
    }

    if (!email) {
      setVerifyOtpAlert('Missing email address for verification. Please restart registration.');
      return;
    }

    const supabase = resolveSupabaseClient();
    if (!supabase || !supabase.auth) {
      setVerifyOtpAlert('Authentication service is unavailable right now. Please try again.');
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (spinner) spinner.classList.remove('hidden');
    if (submitText) submitText.textContent = 'Verifying Code...';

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

      // Clear temporary registration form & OCR buffers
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
        if (window.NubOcrScanner && typeof window.NubOcrScanner.clearFileInputAndAvatarPreview === 'function') {
          window.NubOcrScanner.clearFileInputAndAvatarPreview();
        }
      }
      if (typeof goToRegStep === 'function') goToRegStep(1, true);

      pendingOtpRegistration = null;
      closeVerifyEmailOtpModal();

      if (typeof updateAuthUI === 'function') updateAuthUI();
      if (typeof renderSellersSection === 'function') renderSellersSection();
      if (typeof renderItems === 'function') renderItems();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('auth-state-changed'));
      }

      notifyToast('Registration complete! Welcome to CampusKart.', 'success');

      if (typeof pendingAuthAction !== 'undefined' && pendingAuthAction) {
        const action = pendingAuthAction;
        pendingAuthAction = null;
        action();
      } else if (typeof openDashboard === 'function') {
        openDashboard('listings');
      }
    } catch (err) {
      const friendly = formatFriendlySupabaseError(err, 'Verification failed. Please verify the 6-digit code and try again.');
      setVerifyOtpAlert(friendly);
      notifyToast(friendly, 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
      if (spinner) spinner.classList.add('hidden');
      if (submitText) submitText.textContent = 'Verify & Complete Registration';
    }
  }

  async function resendSignupOtp() {
    const emailDisplay = document.getElementById('verifyOtpEmailDisplay');
    const resendBtn = document.getElementById('verifyOtpModalResendBtn');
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

  function openEditProfileModal() {
    const userObj = typeof currentUser !== 'undefined' ? currentUser : null;
    if (!userObj) {
      notifyToast('Please sign in to edit your profile.', 'warning');
      if (typeof openAuthModal === 'function') openAuthModal('login');
      return;
    }

    const modal = document.getElementById('editProfileModal');
    if (!modal) return;

    const fullNameInput = document.getElementById('editProfileFullName');
    const studentIdInput = document.getElementById('editProfileStudentId');
    const departmentSelect = document.getElementById('editProfileDepartment');
    const semesterInput = document.getElementById('editProfileSemester');
    const bloodGroupSelect = document.getElementById('editProfileBloodGroup');

    if (fullNameInput) fullNameInput.value = userObj.name || userObj.full_name || '';
    if (studentIdInput) studentIdInput.value = userObj.studentId || userObj.student_id || '';

    if (departmentSelect) {
      const dept = userObj.department || 'CSE';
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
    setEditProfileAlert('');
    if (typeof syncBodyScrollLock === 'function') syncBodyScrollLock();
  }

  async function updateProfile(data) {
    const supabase = resolveSupabaseClient();

    if (supabase && supabase.auth) {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) {
        throw new Error(formatFriendlySupabaseError(userError, 'Could not verify your session.'));
      }

      if (user) {
        const { error } = await supabase
          .from('profiles')
          .update({
            full_name: data.fullName,
            student_id: data.studentId,
            department: data.department,
            semester: data.semester,
            blood_group: data.bloodGroup,
            updated_at: new Date()
          })
          .eq('id', user.id);

        if (error) {
          throw new Error(formatFriendlySupabaseError(error, 'Failed to update profile in database.'));
        }

        // Keep auth user metadata in sync silently
        try {
          await supabase.auth.updateUser({
            data: {
              full_name: data.fullName,
              student_id: data.studentId,
              department: data.department,
              semester: data.semester,
              blood_group: data.bloodGroup
            }
          });
        } catch (metaErr) {
          console.warn('Metadata sync notice:', metaErr);
        }
      } else if (typeof currentUser !== 'undefined' && currentUser && currentUser.isDemoUser) {
        // Local demo session without Supabase auth user: allow local profile preview
      } else {
        throw new Error('Your login session has expired. Please sign in again to save profile changes.');
      }
    }

    // Update currentUser, registeredUsers, listings & UI immediately without page reload
    if (typeof currentUser !== 'undefined' && currentUser) {
      const oldStudentId = currentUser.studentId || currentUser.student_id;
      const oldEmail = currentUser.email;

      Object.assign(currentUser, {
        name: data.fullName,
        full_name: data.fullName,
        studentId: data.studentId,
        student_id: data.studentId,
        department: data.department,
        semester: data.semester,
        semesterEnrolled: data.semester,
        bloodGroup: data.bloodGroup,
        blood_group: data.bloodGroup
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
  }

  async function handleEditProfileSubmit(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();

    const fullName = (document.getElementById('editProfileFullName')?.value || '').trim();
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

    if (!studentId || studentId.length < 5) {
      setEditProfileAlert('Please enter a valid Student ID.');
      document.getElementById('editProfileStudentId')?.focus();
      return;
    }

    if (!department) {
      setEditProfileAlert('Please select your department.');
      document.getElementById('editProfileDepartment')?.focus();
      return;
    }

    if (saveBtn) saveBtn.disabled = true;
    if (spinner) spinner.classList.remove('hidden');
    if (btnText) btnText.textContent = 'Saving...';

    try {
      await updateProfile({
        fullName,
        studentId,
        department,
        semester,
        bloodGroup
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
    window.closeVerifyEmailOtpModal = closeVerifyEmailOtpModal;
    window.submitSignupOtpVerification = submitSignupOtpVerification;
    window.resendSignupOtp = resendSignupOtp;
    window.openEditProfileModal = openEditProfileModal;
    window.closeEditProfileModal = closeEditProfileModal;
    window.updateProfile = updateProfile;
    window.handleEditProfileSubmit = handleEditProfileSubmit;
  }
})();
