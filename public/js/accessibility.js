/**
 * VisaPay Flow - Accessibility Controller & ARIA Live Announcer
 * Manages high-contrast mode, dyslexia-friendly spacing, reduced motion, font scaling, and modal focus traps.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.VisaA11y = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  class AccessibilityController {
    constructor() {
      this.politeAnnouncer = null;
      this.assertiveAnnouncer = null;
      this.fontScaleSteps = [100, 115, 130];
      this.currentFontScaleIndex = 0;
      this.previousFocusedElement = null;
    }

    init() {
      this.politeAnnouncer = document.getElementById('aria-polite-announcer');
      this.assertiveAnnouncer = document.getElementById('aria-assertive-announcer');

      this.setupContrastToggle();
      this.setupDyslexiaToggle();
      this.setupMotionToggle();
      this.setupFontScaling();
      this.detectSystemPreferences();
    }

    /**
     * Dispatch an announcement to screen readers via aria-live="polite".
     * @param {string} message 
     */
    announcePolite(message) {
      if (!this.politeAnnouncer || !message) return;
      this.politeAnnouncer.textContent = '';
      setTimeout(() => {
        this.politeAnnouncer.textContent = message;
      }, 50);
    }

    /**
     * Dispatch an urgent alert to screen readers via aria-live="assertive".
     * @param {string} message 
     */
    announceAssertive(message) {
      if (!this.assertiveAnnouncer || !message) return;
      this.assertiveAnnouncer.textContent = '';
      setTimeout(() => {
        this.assertiveAnnouncer.textContent = message;
      }, 50);
    }

    setupContrastToggle() {
      const btn = document.getElementById('btn-toggle-contrast');
      if (!btn) return;

      btn.addEventListener('click', () => {
        const isHighContrast = document.body.classList.toggle('high-contrast');
        btn.setAttribute('aria-pressed', String(isHighContrast));
        const status = isHighContrast ? 'enabled. Contrast ratio exceeds 7 to 1.' : 'disabled.';
        this.announcePolite(`High-contrast mode ${status}`);
      });
    }

    setupDyslexiaToggle() {
      const btn = document.getElementById('btn-toggle-dyslexia');
      if (!btn) return;

      btn.addEventListener('click', () => {
        const isDyslexia = document.body.classList.toggle('dyslexia-mode');
        btn.setAttribute('aria-pressed', String(isDyslexia));
        const status = isDyslexia ? 'enabled with enhanced letter and word spacing.' : 'disabled.';
        this.announcePolite(`Dyslexia friendly typography ${status}`);
      });
    }

    setupMotionToggle() {
      const btn = document.getElementById('btn-toggle-motion');
      if (!btn) return;

      btn.addEventListener('click', () => {
        const isReduced = document.body.classList.toggle('reduced-motion');
        btn.setAttribute('aria-pressed', String(isReduced));
        const status = isReduced ? 'enabled. 3D card flips and transitions paused.' : 'disabled.';
        this.announcePolite(`Reduced motion ${status}`);
      });
    }

    setupFontScaling() {
      const btnDec = document.getElementById('btn-font-decrease');
      const btnInc = document.getElementById('btn-font-increase');
      const indicator = document.getElementById('font-scale-indicator');

      const applyScale = () => {
        document.body.classList.remove('font-scale-115', 'font-scale-130');
        const scale = this.fontScaleSteps[this.currentFontScaleIndex];

        if (scale === 115) {
          document.body.classList.add('font-scale-115');
        } else if (scale === 130) {
          document.body.classList.add('font-scale-130');
        }

        if (indicator) {
          indicator.textContent = `${scale}%`;
        }

        if (btnDec) btnDec.disabled = this.currentFontScaleIndex === 0;
        if (btnInc) btnInc.disabled = this.currentFontScaleIndex === this.fontScaleSteps.length - 1;

        this.announcePolite(`Font scale set to ${scale} percent.`);
      };

      if (btnDec) {
        btnDec.addEventListener('click', () => {
          if (this.currentFontScaleIndex > 0) {
            this.currentFontScaleIndex--;
            applyScale();
          }
        });
      }

      if (btnInc) {
        btnInc.addEventListener('click', () => {
          if (this.currentFontScaleIndex < this.fontScaleSteps.length - 1) {
            this.currentFontScaleIndex++;
            applyScale();
          }
        });
      }

      applyScale();
    }

    detectSystemPreferences() {
      // Respect user OS preference for reduced motion automatically
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.body.classList.add('reduced-motion');
        const motionBtn = document.getElementById('btn-toggle-motion');
        if (motionBtn) motionBtn.setAttribute('aria-pressed', 'true');
      }

      // Respect user OS high contrast mode
      if (window.matchMedia && window.matchMedia('(prefers-contrast: more)').matches) {
        document.body.classList.add('high-contrast');
        const contrastBtn = document.getElementById('btn-toggle-contrast');
        if (contrastBtn) contrastBtn.setAttribute('aria-pressed', 'true');
      }
    }

    /**
     * Trap keyboard focus inside a modal element.
     * @param {HTMLElement} modal 
     * @param {Function} onCloseCallback 
     */
    trapFocus(modal, onCloseCallback) {
      if (!modal) return;

      this.previousFocusedElement = document.activeElement;
      modal.removeAttribute('hidden');

      const focusableSelector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
      const focusables = Array.from(modal.querySelectorAll(focusableSelector)).filter(el => !el.disabled);

      if (focusables.length > 0) {
        focusables[0].focus();
      }

      const keyHandler = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.releaseFocus(modal, keyHandler);
          if (typeof onCloseCallback === 'function') onCloseCallback();
          return;
        }

        if (e.key === 'Tab') {
          const currentFocusables = Array.from(modal.querySelectorAll(focusableSelector)).filter(el => !el.disabled);
          if (currentFocusables.length === 0) return;

          const firstEl = currentFocusables[0];
          const lastEl = currentFocusables[currentFocusables.length - 1];

          if (e.shiftKey) {
            if (document.activeElement === firstEl) {
              e.preventDefault();
              lastEl.focus();
            }
          } else {
            if (document.activeElement === lastEl) {
              e.preventDefault();
              firstEl.focus();
            }
          }
        }
      };

      modal._keyHandler = keyHandler;
      document.addEventListener('keydown', keyHandler);
    }

    /**
     * Release focus trap and restore focus to trigger element.
     * @param {HTMLElement} modal 
     * @param {Function} [keyHandler] 
     */
    releaseFocus(modal, keyHandler) {
      if (!modal) return;
      modal.setAttribute('hidden', '');

      const handler = keyHandler || modal._keyHandler;
      if (handler) {
        document.removeEventListener('keydown', handler);
      }

      if (this.previousFocusedElement && typeof this.previousFocusedElement.focus === 'function') {
        this.previousFocusedElement.focus();
      }
    }
  }

  return new AccessibilityController();
}));
