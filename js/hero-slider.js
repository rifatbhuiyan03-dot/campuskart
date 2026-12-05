// ==================== BLENDY-INSPIRED MULTI-LAYER HERO SLIDER ====================
// Pure Vanilla ES6+, CSS transforms & requestAnimationFrame (60fps):
// - 3 category slides (#ECE7FF Textbooks, #E0F2FE Lab Kits, #FEF3C7 Gadgets)
// - 5 depth layers per slide inside a proportional 1440x900 design frame
// - 950ms measured panel wipe with non-linear progress curve c(t) & multi-depth parallax
// - Category tabs with sliding animated underline (translateX + width)
// - Pointer swipe detection (threshold > 45px), corner arrow buttons
// - 4.5s autoplay with 8s pause after user interaction & prefers-reduced-motion fallback

(function () {
  'use strict';

  const AUTOPLAY_INTERVAL_MS = 4500;
  const USER_PAUSE_MS = 8000;
  const WIPE_DURATION_MS = 950;
  const SWIPE_THRESHOLD_PX = 45;

  // Parallax arrival factors per depth layer
  const LAYER_PARALLAX_FACTORS = {
    word: 0.35,
    shadow: 0.35,
    center: 0.15,
    floating: 0.50,
    corners: 0.75
  };

  /**
   * Custom non-linear wipe easing curve c(t):
   * Slow ramp-up, fast rush through the middle (0.4s-0.7s), soft settle to 1.0.
   */
  function measuredWipeEase(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t < 0.5
      ? 8 * t * t * t * t
      : 1 - Math.pow(-2 * t + 2, 4) / 2;
  }

  function initHeroSlider() {
    const slider = document.getElementById('heroSlider');
    if (!slider) return;

    const slides = Array.from(slider.querySelectorAll('.slide'));
    const tabs = Array.from(slider.querySelectorAll('.hero-tab-btn'));
    const underline = document.getElementById('heroSliderUnderline');
    const prevBtn = document.getElementById('heroSliderPrev');
    const nextBtn = document.getElementById('heroSliderNext');
    const reducedMotionQuery = window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : { matches: false };

    if (slides.length === 0) return;

    let currentIndex = 0;
    let isAnimating = false;
    let currentFrameScale = 1;
    let autoplayTimer = null;
    let resumeTimeout = null;
    let activeRafId = null;

    let pointerStartX = 0;
    let pointerStartY = 0;
    let isPointerTracking = false;

    function updateDesignFrameScale() {
      const w = slider.clientWidth || window.innerWidth || 1200;
      const h = slider.clientHeight || 520;
      // Scale 1440x900 design canvas proportionally so floating gear stays balanced across mobile & desktop
      const scaleW = w / 1180;
      const scaleH = h / 650;
      currentFrameScale = Math.max(0.36, Math.min(1.06, Math.min(scaleW, scaleH)));
      slider.style.setProperty('--hero-frame-scale', currentFrameScale.toFixed(4));
    }

    function updateTabUnderline(activeIdx) {
      tabs.forEach((tab, idx) => {
        const isActive = idx === activeIdx;
        tab.classList.toggle('is-active', isActive);
        tab.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });

      if (underline && tabs[activeIdx]) {
        const targetTab = tabs[activeIdx];
        underline.style.width = `${targetTab.offsetWidth}px`;
        underline.style.transform = `translateX(${targetTab.offsetLeft}px)`;
      }
    }

    function clearSlideInlineStyles(slideEl) {
      slideEl.style.clipPath = '';
      slideEl.style.zIndex = '';
      slideEl.style.opacity = '';
      slideEl.style.transition = '';
      slideEl.classList.remove('is-entering', 'is-leaving');

      const layers = slideEl.querySelectorAll('.hero-layer');
      layers.forEach((layer) => {
        layer.style.transform = '';
      });
    }

    function finalizeSlideSwap(slideA, slideB, nextIdx) {
      clearSlideInlineStyles(slideA);
      clearSlideInlineStyles(slideB);

      slides.forEach((s, idx) => {
        if (idx === nextIdx) {
          s.classList.add('is-active');
          s.style.display = 'block';
          s.setAttribute('aria-hidden', 'false');
        } else {
          s.classList.remove('is-active');
          s.style.display = 'none';
          s.setAttribute('aria-hidden', 'true');
        }
      });

      currentIndex = nextIdx;
      isAnimating = false;
    }

    function getSlideLayersMap(slideEl) {
      return {
        word: slideEl.querySelector('.layer-word'),
        shadow: slideEl.querySelector('.layer-shadow'),
        center: slideEl.querySelector('.layer-center'),
        floating: slideEl.querySelector('.layer-floating'),
        corners: slideEl.querySelector('.layer-corners')
      };
    }

    function goToSlide(targetIdx, forcedDir) {
      const total = slides.length;
      const normalized = ((targetIdx % total) + total) % total;
      if (normalized === currentIndex || isAnimating) return;

      const dir = typeof forcedDir === 'number'
        ? (forcedDir >= 0 ? 1 : -1)
        : (normalized > currentIndex ? 1 : -1);

      const slideA = slides[currentIndex];
      const slideB = slides[normalized];
      if (!slideA || !slideB) return;

      isAnimating = true;
      updateTabUnderline(normalized);

      // Accessibility: Reduced motion replaces wipe & parallax with clean cross-fade
      if (reducedMotionQuery && reducedMotionQuery.matches) {
        slideB.style.display = 'block';
        slideB.style.zIndex = '1';
        slideB.style.opacity = '1';
        slideA.style.display = 'block';
        slideA.style.zIndex = '2';
        slideA.style.transition = 'opacity 180ms ease';
        slideA.style.opacity = '0';

        setTimeout(() => {
          finalizeSlideSwap(slideA, slideB, normalized);
        }, 190);
        return;
      }

      // Prepare Slide B directly underneath Slide A
      clearSlideInlineStyles(slideA);
      clearSlideInlineStyles(slideB);

      slideB.classList.add('is-entering');
      slideB.style.display = 'block';
      slideB.style.zIndex = '1';
      slideB.setAttribute('aria-hidden', 'false');

      slideA.classList.add('is-leaving');
      slideA.style.display = 'block';
      slideA.style.zIndex = '2';

      const layersA = getSlideLayersMap(slideA);
      const layersB = getSlideLayersMap(slideB);
      const viewportW = window.innerWidth || slider.clientWidth || 1280;
      const scaleInv = currentFrameScale > 0 ? (1 / currentFrameScale) : 1;

      const startTime = performance.now();

      function step(now) {
        const elapsed = now - startTime;
        const rawT = Math.min(1, Math.max(0, elapsed / WIPE_DURATION_MS));
        const c = measuredWipeEase(rawT);

        // 1. Wipe Slide A out via clip-path
        if (dir > 0) {
          slideA.style.clipPath = `inset(0 ${(c * 100).toFixed(3)}% 0 0)`;
        } else {
          slideA.style.clipPath = `inset(0 0 0 ${(c * 100).toFixed(3)}%)`;
        }

        // 2. Slide A Drift away: translateX(-dir * c * 150px)
        const driftX = (-dir * c * 150) * scaleInv;
        const driftTransform = `translate3d(${driftX.toFixed(2)}px, 0, 0)`;
        Object.values(layersA).forEach((layerEl) => {
          if (layerEl) layerEl.style.transform = driftTransform;
        });

        // 3. Slide B Multi-Depth Parallax Arrival: dir * (1 - c) * factor * 100vw
        const remaining = 1 - c;
        Object.keys(LAYER_PARALLAX_FACTORS).forEach((key) => {
          const layerEl = layersB[key];
          if (!layerEl) return;
          const factor = LAYER_PARALLAX_FACTORS[key];
          const offsetPx = (dir * remaining * factor * viewportW) * scaleInv;
          layerEl.style.transform = `translate3d(${offsetPx.toFixed(2)}px, 0, 0)`;
        });

        if (rawT < 1) {
          activeRafId = requestAnimationFrame(step);
        } else {
          activeRafId = null;
          finalizeSlideSwap(slideA, slideB, normalized);
        }
      }

      if (activeRafId) cancelAnimationFrame(activeRafId);
      activeRafId = requestAnimationFrame(step);
    }

    function stopAutoplay() {
      if (autoplayTimer) {
        clearInterval(autoplayTimer);
        autoplayTimer = null;
      }
    }

    function startAutoplay() {
      stopAutoplay();
      if (slides.length <= 1) return;
      autoplayTimer = setInterval(() => {
        if (!document.hidden && !isAnimating) {
          goToSlide(currentIndex + 1, 1);
        }
      }, AUTOPLAY_INTERVAL_MS);
    }

    /**
     * Pauses autoplay for 8 seconds whenever the user clicks a tab/arrow or swipes.
     */
    function pauseAutoplayForUserInteraction() {
      stopAutoplay();
      if (resumeTimeout) {
        clearTimeout(resumeTimeout);
        resumeTimeout = null;
      }
      resumeTimeout = setTimeout(() => {
        resumeTimeout = null;
        startAutoplay();
      }, USER_PAUSE_MS);
    }

    // Category Tabs Click
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const targetIdx = parseInt(tab.getAttribute('data-slide-target'), 10);
        if (Number.isNaN(targetIdx) || targetIdx === currentIndex) return;
        const dir = targetIdx > currentIndex ? 1 : -1;
        pauseAutoplayForUserInteraction();
        goToSlide(targetIdx, dir);
      });
    });

    // Floating Circular Corner Arrows
    if (prevBtn) {
      prevBtn.addEventListener('click', (e) => {
        e.preventDefault();
        pauseAutoplayForUserInteraction();
        goToSlide(currentIndex - 1, -1);
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', (e) => {
        e.preventDefault();
        pauseAutoplayForUserInteraction();
        goToSlide(currentIndex + 1, 1);
      });
    }

    // Touch / Pointer Swipe Detection (threshold > 45px)
    slider.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.target.closest('a')) return;
      isPointerTracking = true;
      pointerStartX = e.clientX;
      pointerStartY = e.clientY;
    });

    slider.addEventListener('pointerup', (e) => {
      if (!isPointerTracking) return;
      isPointerTracking = false;
      const deltaX = e.clientX - pointerStartX;
      const deltaY = e.clientY - pointerStartY;

      if (Math.abs(deltaX) > SWIPE_THRESHOLD_PX && Math.abs(deltaX) > Math.abs(deltaY)) {
        pauseAutoplayForUserInteraction();
        if (deltaX < 0) {
          goToSlide(currentIndex + 1, 1);
        } else {
          goToSlide(currentIndex - 1, -1);
        }
      }
    });

    slider.addEventListener('pointercancel', () => {
      isPointerTracking = false;
    });

    // Keyboard navigation when focused
    slider.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        pauseAutoplayForUserInteraction();
        goToSlide(currentIndex + 1, 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        pauseAutoplayForUserInteraction();
        goToSlide(currentIndex - 1, -1);
      }
    });

    // Keep design frame scale and tab underline crisp on window resize & font load
    window.addEventListener('resize', () => {
      updateDesignFrameScale();
      updateTabUnderline(currentIndex);
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => updateTabUnderline(currentIndex));
    }

    // Initial state setup
    slides.forEach((s, idx) => {
      s.style.display = idx === 0 ? 'block' : 'none';
      s.classList.toggle('is-active', idx === 0);
      s.setAttribute('aria-hidden', idx === 0 ? 'false' : 'true');
    });

    updateDesignFrameScale();
    updateTabUnderline(0);
    startAutoplay();
  }

  /**
   * Jumps from Hero Slider CTA directly into the Marketplace category filter below.
   */
  function heroSliderGoCategory(category) {
    if (typeof selectSearchCategory === 'function') {
      selectSearchCategory(category || 'All Categories');
      return;
    }
    const marketplace = document.getElementById('marketplace');
    if (marketplace) {
      marketplace.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initHeroSlider);
    } else {
      initHeroSlider();
    }
  }

  if (typeof window !== 'undefined') {
    window.initHeroSlider = initHeroSlider;
    window.heroSliderGoCategory = heroSliderGoCategory;
  }
})();
