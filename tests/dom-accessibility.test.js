/**
 * VisaPay Flow - Automated DOM & Section 508 / WCAG 2.0 AA Accessibility Audit
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const htmlPath = path.join(__dirname, '../public/index.html');
const htmlContent = fs.readFileSync(htmlPath, 'utf8');

describe('Section 508 & WCAG 2.0 AA Automated DOM Accessibility Audit', () => {

  describe('1. Semantic HTML5 Landmark Structure (WCAG 1.3.1 / Section 508)', () => {
    it('should have a top-level <header> landmark with banner role', () => {
      assert.match(htmlContent, /<header[^>]*role=["']banner["'][^>]*>/i, 'Missing <header role="banner">');
    });

    it('should have a primary <main> landmark with main role and id="main-content"', () => {
      assert.match(htmlContent, /<main[^>]*id=["']main-content["'][^>]*role=["']main["'][^>]*>/i, 'Missing <main id="main-content" role="main">');
    });

    it('should have an application <footer> landmark with contentinfo role', () => {
      assert.match(htmlContent, /<footer[^>]*role=["']contentinfo["'][^>]*>/i, 'Missing <footer role="contentinfo">');
    });

    it('should have accessible <nav> elements with descriptive aria-label', () => {
      const navMatches = htmlContent.match(/<nav[^>]*aria-label=["'][^"']+["'][^>]*>/gi);
      assert.ok(navMatches && navMatches.length >= 2, 'Must have at least 2 labeled <nav> regions (progress and pagination)');
    });
  });

  describe('2. Bypass Blocks & Skip to Content (WCAG 2.4.1 / Section 508)', () => {
    it('should include a visible keyboard skip link pointing to #main-content', () => {
      assert.match(htmlContent, /<a[^>]*href=["']#main-content["'][^>]*class=["'][^"']*skip-link[^"']*["'][^>]*>Skip to Main Checkout<\/a>/i);
    });

    it('should verify the skip link target #main-content exists in the DOM', () => {
      assert.match(htmlContent, /id=["']main-content["']/i);
    });
  });

  describe('3. Form Field Labeling & Association (WCAG 3.3.2 / 1.3.1)', () => {
    it('every <input> must have an associated visible <label for="..."> or aria-label', () => {
      // Find all input tags
      const inputTags = htmlContent.match(/<input[^>]*>/gi) || [];
      assert.ok(inputTags.length >= 8, 'Expected at least 8 form inputs');

      // Collect all labels with 'for' attribute
      const labelFors = new Set();
      const labelMatches = htmlContent.matchAll(/<label[^>]*for=["']([^"']+)["'][^>]*>/gi);
      for (const match of labelMatches) {
        labelFors.add(match[1]);
      }

      inputTags.forEach(tag => {
        const idMatch = tag.match(/id=["']([^"']+)["']/i);
        const ariaLabelMatch = tag.match(/aria-label=["']([^"']+)["']/i);
        const typeMatch = tag.match(/type=["']([^"']+)["']/i);
        const inputType = typeMatch ? typeMatch[1].toLowerCase() : 'text';

        if (inputType === 'hidden' || inputType === 'submit' || inputType === 'button') {
          return;
        }

        const inputId = idMatch ? idMatch[1] : null;
        const hasDirectLabel = inputId && labelFors.has(inputId);
        const hasAriaLabel = Boolean(ariaLabelMatch && ariaLabelMatch[1].trim());

        assert.ok(
          hasDirectLabel || hasAriaLabel,
          `Input field without accessible label found: ${tag}`
        );
      });
    });

    it('every <select> must have an associated <label for="..."> or aria-label', () => {
      const selectTags = htmlContent.match(/<select[^>]*>/gi) || [];
      assert.ok(selectTags.length >= 2, 'Expected at least 2 select elements');

      const labelFors = new Set();
      const labelMatches = htmlContent.matchAll(/<label[^>]*for=["']([^"']+)["'][^>]*>/gi);
      for (const match of labelMatches) {
        labelFors.add(match[1]);
      }

      selectTags.forEach(tag => {
        const idMatch = tag.match(/id=["']([^"']+)["']/i);
        const ariaLabelMatch = tag.match(/aria-label=["']([^"']+)["']/i);
        const selectId = idMatch ? idMatch[1] : null;

        const hasDirectLabel = selectId && labelFors.has(selectId);
        const hasAriaLabel = Boolean(ariaLabelMatch && ariaLabelMatch[1].trim());

        assert.ok(
          hasDirectLabel || hasAriaLabel,
          `Select dropdown without accessible label found: ${tag}`
        );
      });
    });

    it('required inputs must have explicit aria-required="true"', () => {
      const inputTags = htmlContent.match(/<input[^>]*required[^>]*>/gi) || [];
      assert.ok(inputTags.length >= 6, 'Expected required inputs in checkout forms');

      inputTags.forEach(tag => {
        assert.match(tag, /aria-required=["']true["']/i, `Required input missing aria-required="true": ${tag}`);
      });
    });
  });

  describe('4. ARIA Live Regions & Error Associations (WCAG 4.1.2 / 3.3.1)', () => {
    it('must have dedicated aria-live="assertive" region for critical alerts', () => {
      assert.match(htmlContent, /<div[^>]*aria-live=["']assertive["'][^>]*>/i, 'Missing aria-live="assertive" announcer');
    });

    it('must have dedicated aria-live="polite" region for status updates', () => {
      assert.match(htmlContent, /<div[^>]*aria-live=["']polite["'][^>]*>/i, 'Missing aria-live="polite" announcer');
    });

    it('every aria-describedby reference on inputs must exist as a valid ID in HTML', () => {
      const describedByMatches = htmlContent.matchAll(/aria-describedby=["']([^"']+)["']/gi);
      for (const match of describedByMatches) {
        const idRefs = match[1].split(/\s+/).filter(Boolean);
        idRefs.forEach(idRef => {
          const idPattern = new RegExp(`id=["']${idRef}["']`, 'i');
          assert.match(htmlContent, idPattern, `Referenced aria-describedby ID '${idRef}' not found in DOM`);
        });
      }
    });
  });

  describe('5. Modal Dialog Accessibility (WCAG 2.1.2 / WAI-ARIA 1.2)', () => {
    it('receipt modal must have role="dialog", aria-modal="true", and aria-labelledby', () => {
      assert.match(htmlContent, /<div[^>]*id=["']receipt-modal["'][^>]*role=["']dialog["'][^>]*aria-modal=["']true["'][^>]*aria-labelledby=["']receipt-modal-title["']/i);
      assert.match(htmlContent, /id=["']receipt-modal-title["']/i, 'Missing modal title matching aria-labelledby');
    });
  });

  describe('6. Data Table Accessibility (WCAG 1.3.1)', () => {
    it('transaction history table must include caption, thead, tbody, and th scope="col"', () => {
      assert.match(htmlContent, /<caption[^>]*>/i, 'Table missing <caption>');
      assert.match(htmlContent, /<thead[^>]*>/i, 'Table missing <thead>');
      assert.match(htmlContent, /<tbody[^>]*>/i, 'Table missing <tbody>');
      assert.match(htmlContent, /<th[^>]*scope=["']col["'][^>]*>/i, 'Table headers missing scope="col"');
    });
  });

  describe('7. Built-in Accessibility Toolbar (Section 508 / WCAG AAA)', () => {
    it('must contain toggle buttons with proper aria-pressed states', () => {
      assert.match(htmlContent, /id=["']btn-toggle-contrast["'][^>]*aria-pressed=["']false["']/i);
      assert.match(htmlContent, /id=["']btn-toggle-dyslexia["'][^>]*aria-pressed=["']false["']/i);
      assert.match(htmlContent, /id=["']btn-toggle-motion["'][^>]*aria-pressed=["']false["']/i);
    });

    it('must contain font scaling controls with accessible labels', () => {
      assert.match(htmlContent, /id=["']btn-font-decrease["'][^>]*aria-label=["'][^"']+["']/i);
      assert.match(htmlContent, /id=["']btn-font-increase["'][^>]*aria-label=["'][^"']+["']/i);
      assert.match(htmlContent, /id=["']font-scale-indicator["'][^>]*aria-live=["']polite["']/i);
    });
  });
});
