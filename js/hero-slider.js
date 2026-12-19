// ==================== CAMPUSKART LIGHTWEIGHT HERO SLIDER ====================
// Smooth GPU-accelerated slide crossfade/translate transitions (transform & opacity),
// dot indicator pills, corner Prev/Next buttons, touch swipe & reduced-motion support.

(function () {
  'use strict';

  const AUTOPLAY_INTERVAL_MS = 4500;
  const USER_PAUSE_MS = 8000;
  const SWIPE_THRESHOLD_PX = 45;
  const prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function initHeroSlider() {
    const slider = document.getElementById('heroSlider');
    if (!slider) return;

    const slides = Array.from(slider.querySelectorAll('.hero-slide'));
    const dots = Array.from(slider.querySelectorAll('.hero-dot-pill'));
    const prevBtn = document.getElementById('heroSliderPrev');
    const nextBtn = document.getElementById('heroSliderNext');

    if (slides.length === 0) return;

    let currentIndex = 0;
    let autoplayTimer = null;
    let resumeTimeout = null;
    let isOverlayPaused = false;
    let pointerStartX = 0;
    let pointerStartY = 0;
    let isPointerTracking = false;

    function renderActiveSlide(targetIdx) {
      slides.forEach((slide, idx) => {
        const active = idx === targetIdx;
        slide.classList.toggle('is-active', active);
        slide.setAttribute('aria-hidden', active ? 'false' : 'true');
      });
      dots.forEach((dot, idx) => {
        const active = idx === targetIdx;
        dot.classList.toggle('is-active', active);
        dot.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      currentIndex = targetIdx;
    }

    function goToSlide(targetIdx, { fromUser = false } = {}) {
      if (fromUser) pauseAutoplayForUser();
      const total = slides.length;
      const nextIndex = ((targetIdx % total) + total) % total;
      if (nextIndex === currentIndex) return;
      renderActiveSlide(nextIndex);
    }

    function stopAutoplay() {
      if (autoplayTimer) {
        clearInterval(autoplayTimer);
        autoplayTimer = null;
      }
    }

    function startAutoplay() {
      stopAutoplay();
      if (isOverlayPaused || prefersReducedMotion || slides.length <= 1) return;
      autoplayTimer = setInterval(() => {
        if (!document.hidden && !isOverlayPaused) {
          goToSlide(currentIndex + 1, { fromUser: false });
        }
      }, AUTOPLAY_INTERVAL_MS);
    }

    function pauseAutoplayForUser() {
      stopAutoplay();
      if (resumeTimeout) clearTimeout(resumeTimeout);
      if (isOverlayPaused) return;
      resumeTimeout = setTimeout(() => {
        resumeTimeout = null;
        startAutoplay();
      }, USER_PAUSE_MS);
    }

    function anyOverlayDrawerOpen() {
      const ids = ['chatDrawer', 'inboxDrawer', 'postItemModal', 'authModal'];
      const hasVisibleOverlay = ids.some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
      });
      const side = document.getElementById('sideDrawer');
      const sideOpen = side && !side.classList.contains('-translate-x-full');
      return hasVisibleOverlay || Boolean(sideOpen);
    }

    window.pauseHeroSliderForOverlay = function () {
      isOverlayPaused = true;
      stopAutoplay();
      if (resumeTimeout) {
        clearTimeout(resumeTimeout);
        resumeTimeout = null;
      }
    };

    window.resumeHeroSliderForOverlay = function () {
      if (anyOverlayDrawerOpen()) return;
      isOverlayPaused = false;
      startAutoplay();
    };

    dots.forEach((dot, idx) => {
      dot.addEventListener('click', () => goToSlide(idx, { fromUser: true }));
    });

    if (prevBtn) {
      prevBtn.addEventListener('click', () => goToSlide(currentIndex - 1, { fromUser: true }));
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => goToSlide(currentIndex + 1, { fromUser: true }));
    }

    slider.addEventListener('mouseenter', stopAutoplay);
    slider.addEventListener('mouseleave', () => {
      if (!resumeTimeout) startAutoplay();
    });

    slider.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a')) return;
      isPointerTracking = true;
      pointerStartX = e.clientX;
      pointerStartY = e.clientY;
    }, { passive: true });

    slider.addEventListener('pointerup', (e) => {
      if (!isPointerTracking) return;
      isPointerTracking = false;
      const dx = e.clientX - pointerStartX;
      const dy = e.clientY - pointerStartY;
      if (Math.abs(dx) > SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0) goToSlide(currentIndex + 1, { fromUser: true });
        else goToSlide(currentIndex - 1, { fromUser: true });
      }
    }, { passive: true });

    slider.addEventListener('pointercancel', () => {
      isPointerTracking = false;
    });

    window.heroSliderGoTo = function (idx) {
      goToSlide(idx, { fromUser: true });
    };

    window.heroSliderGoCategory = function (categoryName) {
      if (categoryName === 'Virtual Product' && typeof window.navigateToView === 'function') {
        window.navigateToView('virtual');
        return;
      }
      if (typeof window.navigateToView === 'function') {
        window.navigateToView('products');
      }
      if (typeof window.selectSearchCategory === 'function') {
        window.selectSearchCategory(categoryName);
      }
    };

    renderActiveSlide(0);
    startAutoplay();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHeroSlider);
  } else {
    initHeroSlider();
  }
})();
