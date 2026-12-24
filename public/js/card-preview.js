/**
 * VisaPay Flow - Interactive 3D Virtual Visa Card Preview Controller
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.VisaCardPreview = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  class CardPreviewController {
    constructor() {
      this.cardElement = document.getElementById('virtual-card');
      this.numDisplay = document.getElementById('card-display-number');
      this.nameDisplay = document.getElementById('card-display-name');
      this.expDisplay = document.getElementById('card-display-expiry');
      this.cvvDisplay = document.getElementById('card-display-cvv');
      this.isFlipped = false;
    }

    init() {
      if (!this.cardElement) return;

      const cvvInput = document.getElementById('card-cvv');
      const manualFlipBtn = document.getElementById('btn-manual-flip');

      // Flip on CVV focus/blur
      if (cvvInput) {
        cvvInput.addEventListener('focus', () => this.flipToBack());
        cvvInput.addEventListener('blur', () => this.flipToFront());
      }

      // Manual flip button
      if (manualFlipBtn) {
        manualFlipBtn.addEventListener('click', () => this.toggleFlip());
      }
    }

    flipToBack() {
      if (!this.cardElement || this.isFlipped) return;
      this.cardElement.classList.add('is-flipped');
      this.isFlipped = true;
    }

    flipToFront() {
      if (!this.cardElement || !this.isFlipped) return;
      this.cardElement.classList.remove('is-flipped');
      this.isFlipped = false;
    }

    toggleFlip() {
      if (this.isFlipped) {
        this.flipToFront();
      } else {
        this.flipToBack();
      }
    }

    updateNumber(formattedNumber) {
      if (!this.numDisplay) return;
      const groups = (formattedNumber || '').trim().split(' ');
      // American Express cards start with 34 or 37 and are written 4-6-5.
      const sizes = /^3[47]/.test(groups[0]) ? [4, 6, 5] : [4, 4, 4, 4];
      this.numDisplay.replaceChildren(...sizes.map((size, i) => {
        const span = document.createElement('span');
        span.className = 'pan-group';
        span.textContent = (groups[i] || '').padEnd(size, '•');
        return span;
      }));
    }

    updateName(name) {
      if (!this.nameDisplay) return;
      const clean = (name || '').trim();
      this.nameDisplay.textContent = clean ? clean.toUpperCase() : 'YOUR NAME HERE';
    }

    updateExpiry(expiry) {
      if (!this.expDisplay) return;
      const clean = (expiry || '').trim();
      this.expDisplay.textContent = clean ? clean : 'MM/YY';
    }

    updateCvv(cvv) {
      if (!this.cvvDisplay) return;
      const clean = (cvv || '').trim();
      if (!clean) {
        this.cvvDisplay.textContent = '•••';
      } else {
        this.cvvDisplay.textContent = '•'.repeat(clean.length);
      }
    }
  }

  return new CardPreviewController();
}));
