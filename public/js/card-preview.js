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
      const clean = (formattedNumber || '').trim();

      if (!clean) {
        this.numDisplay.innerHTML = `
          <span class="pan-group">••••</span>
          <span class="pan-group">••••</span>
          <span class="pan-group">••••</span>
          <span class="pan-group">••••</span>
        `;
        return;
      }

      const groups = clean.split(' ');
      let html = '';
      for (let i = 0; i < 4; i++) {
        const grp = groups[i] || '••••';
        html += `<span class="pan-group">${grp.padEnd(4, '•')}</span>`;
      }
      this.numDisplay.innerHTML = html;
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
