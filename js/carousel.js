// ==================== HERO CAROUSEL CONTROLLER ====================
// Handles animated 7-slide campus ad & featured deals carousel in #heroCarousel:
// - Auto-plays every 3000ms
// - Pauses on hover (mouseenter/mouseleave) & touch interaction
// - Mobile swipe gesture support (touchstart / touchend)
// - Dot navigation, chevron arrows, and keyboard left/right support

(function () {
  'use strict';

  const AUTOPLAY_INTERVAL_MS = 3000;
  const SWIPE_THRESHOLD_PX = 40;

  function initHeroCarousel() {
    const container = document.getElementById('heroCarousel');
    const track = document.getElementById('heroCarouselTrack');
    const prevBtn = document.getElementById('heroCarouselPrev');
    const nextBtn = document.getElementById('heroCarouselNext');
    const dotsContainer = document.getElementById('heroCarouselDots');

    if (!container || !track) return;

    const slides = Array.from(track.querySelectorAll('.hero-carousel-slide'));
    const dots = dotsContainer ? Array.from(dotsContainer.querySelectorAll('.hero-carousel-dot')) : [];
    const totalSlides = slides.length;

    if (totalSlides === 0) return;

    let currentIndex = 0;
    let autoplayTimer = null;
    let isPaused = false;
    let touchStartX = 0;
    let touchStartY = 0;

    function updateSlideUI(index) {
      const normalized = ((index % totalSlides) + totalSlides) % totalSlides;
      currentIndex = normalized;

      track.style.transform = `translate3d(-${currentIndex * 100}%, 0, 0)`;

      slides.forEach((slide, idx) => {
        const active = idx === currentIndex;
        slide.classList.toggle('is-active', active);
        slide.setAttribute('aria-hidden', active ? 'false' : 'true');
      });

      dots.forEach((dot, idx) => {
        const active = idx === currentIndex;
        dot.classList.toggle('active', active);
        dot.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    function stopAutoplay() {
      if (autoplayTimer) {
        clearInterval(autoplayTimer);
        autoplayTimer = null;
      }
    }

    function startAutoplay() {
      stopAutoplay();
      if (isPaused || totalSlides <= 1) return;
      autoplayTimer = setInterval(() => {
        updateSlideUI(currentIndex + 1);
      }, AUTOPLAY_INTERVAL_MS);
    }

    function goToSlide(index) {
      updateSlideUI(index);
      if (!isPaused) {
        startAutoplay();
      }
    }

    function nextSlide() {
      goToSlide(currentIndex + 1);
    }

    function prevSlide() {
      goToSlide(currentIndex - 1);
    }

    // Chevron controls
    if (prevBtn) {
      prevBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        prevSlide();
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        nextSlide();
      });
    }

    // Indicator pill click navigation
    dots.forEach((dot) => {
      dot.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const targetIndex = parseInt(dot.getAttribute('data-slide'), 10);
        if (!Number.isNaN(targetIndex)) {
          goToSlide(targetIndex);
        }
      });
    });

    // Pause on hover / resume on mouseleave
    container.addEventListener('mouseenter', () => {
      isPaused = true;
      stopAutoplay();
    });

    container.addEventListener('mouseleave', () => {
      isPaused = false;
      startAutoplay();
    });

    // Touch swipe support (mobile)
    container.addEventListener('touchstart', (e) => {
      if (!e.touches || e.touches.length === 0) return;
      isPaused = true;
      stopAutoplay();
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });

    container.addEventListener('touchend', (e) => {
      if (e.changedTouches && e.changedTouches.length > 0) {
        const deltaX = e.changedTouches[0].clientX - touchStartX;
        const deltaY = e.changedTouches[0].clientY - touchStartY;

        if (Math.abs(deltaX) >= SWIPE_THRESHOLD_PX && Math.abs(deltaX) > Math.abs(deltaY)) {
          if (deltaX < 0) {
            nextSlide();
          } else {
            prevSlide();
          }
        }
      }
      isPaused = false;
      startAutoplay();
    }, { passive: true });

    container.addEventListener('touchcancel', () => {
      isPaused = false;
      startAutoplay();
    }, { passive: true });

    // Keyboard accessibility when carousel is focused
    container.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        nextSlide();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prevSlide();
      }
    });

    // Pause autoplay when browser tab is hidden
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopAutoplay();
      } else if (!isPaused) {
        startAutoplay();
      }
    });

    updateSlideUI(0);
    startAutoplay();
  }

  /**
   * Handles "View Deal" / "Explore Category" CTA buttons inside carousel slides
   * without disrupting the listing grid or Supabase sync state.
   */
  function heroCarouselAction(actionType, value) {
    if (actionType === 'category') {
      if (typeof selectSearchCategory === 'function') {
        selectSearchCategory(value);
        return;
      }
    } else if (actionType === 'transaction') {
      if (typeof activeFilters !== 'undefined') {
        activeFilters.transaction = value || 'All';
        activeFilters.category = 'All Categories';
        activeFilters.currentPage = 1;
        document.querySelectorAll('.transaction-tab').forEach((tab) => {
          const isMatch = tab.getAttribute('data-transaction') === activeFilters.transaction;
          tab.classList.toggle('bg-indigo-600', isMatch);
          tab.classList.toggle('text-white', isMatch);
          tab.classList.toggle('bg-slate-100', !isMatch);
          tab.classList.toggle('text-slate-700', !isMatch);
        });
        if (typeof renderCategoryChips === 'function') renderCategoryChips();
        if (typeof renderItems === 'function') renderItems();
      }
    } else if (actionType === 'browse') {
      if (typeof selectSearchCategory === 'function') {
        selectSearchCategory('All Categories');
        return;
      }
    }

    const marketplace = document.getElementById('marketplace');
    if (marketplace) {
      marketplace.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initHeroCarousel);
    } else {
      initHeroCarousel();
    }
  }

  if (typeof window !== 'undefined') {
    window.heroCarouselAction = heroCarouselAction;
    window.initHeroCarousel = initHeroCarousel;
  }
})();
