(() => {
  'use strict';

  const root = document.documentElement;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

  /* -------------------------------------------------------------------------
     1. Maison Intro Curtain Release (Failsafe + event.animation tracking)
     ------------------------------------------------------------------------- */
  const veil = document.getElementById('maison-veil');

  function settleIntro() {
    if (!root.classList.contains('intro-pending')) return;
    if (window.__mxIntroTimer) {
      clearTimeout(window.__mxIntroTimer);
      window.__mxIntroTimer = 0;
    }
    root.classList.remove('intro-pending');
    root.classList.add('intro-settled');
  }

  if (prefersReducedMotion.matches) {
    settleIntro();
  } else if (veil && root.classList.contains('intro-pending')) {
    veil.addEventListener('animationend', (event) => {
      const anim = 'animation' in AnimationEvent.prototype ? event.animation : null;
      if (event.target === veil || (anim && event.animationName === 'maison-curtain-lift')) {
        settleIntro();
      }
    });
    if (typeof veil.getAnimations === 'function' && veil.getAnimations().length === 0) {
      setTimeout(settleIntro, 1100);
    } else {
      setTimeout(settleIntro, 1200);
    }
  }

  /* -------------------------------------------------------------------------
     2. Interactive Clay-to-Final Curtain Scrubber (Range Input -> --split)
     ------------------------------------------------------------------------- */
  const scrubberStage = document.getElementById('clay-scrubber');
  const scrubberInput = document.getElementById('clay-scrubber-input');

  function syncScrubber() {
    if (!scrubberStage || !scrubberInput) return;
    const val = Math.max(0, Math.min(100, Number(scrubberInput.value) || 0));
    scrubberStage.style.setProperty('--split', `${val}%`);
  }

  if (scrubberInput) {
    scrubberInput.addEventListener('input', syncScrubber);
    scrubberInput.addEventListener('change', syncScrubber);
    syncScrubber();
  }

  /* -------------------------------------------------------------------------
     3. Scroll-Driven Fallbacks + 4-Step Atelier Process Spine Tracker
     ------------------------------------------------------------------------- */
  const supportsScrollTimeline = Boolean(window.CSS?.supports?.('animation-timeline', 'scroll()'));
  const supportsScrollRange = Boolean(
    window.CSS?.supports?.('(animation-timeline: scroll()) and (animation-range: 0% 100%)')
  );
  const supportsViewTimeline = Boolean(
    window.CSS?.supports?.('(animation-timeline: view()) and (animation-range: entry)')
  );

  const header = document.getElementById('site-header');
  const scrollProgress = document.getElementById('scroll-progress');
  const heroSection = document.getElementById('top');
  const heroCopy = document.querySelector('.hero-parallax-copy');
  const heroPlate = document.querySelector('.hero-parallax-plate');
  const processTrack = document.getElementById('process-track');
  const processSpineFill = document.getElementById('process-spine-fill');
  const processSteps = Array.from(document.querySelectorAll('.process-step'));

  // ViewTimeline fallback for browsers without native view() + animation-range: entry
  if (!supportsViewTimeline && !prefersReducedMotion.matches) {
    root.classList.add('js-scroll-fallback');
    const revealTargets = document.querySelectorAll('.reveal-rise, .section-rule');
    const revealObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-inview');
          revealObserver.unobserve(entry.target);
        }
      }
    }, { threshold: 0.12 });

    revealTargets.forEach((el) => revealObserver.observe(el));
  }

  // Track active step in the 4-step Atelier Process timeline across all browsers
  if (processSteps.length > 0) {
    processSteps[0].setAttribute('data-active', 'true');
    const stepObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.setAttribute('data-active', 'true');
        }
      }
    }, { rootMargin: '0px 0px -28% 0px', threshold: 0.2 });

    processSteps.forEach((step) => stepObserver.observe(step));
  }

  // Compositor-only scroll listener for fallbacks (Safari / Firefox) + header state
  let scrollTicking = false;
  function updateScrollDrivenFallbacks() {
    scrollTicking = false;
    const scrollY = window.scrollY;
    const winH = window.innerHeight;

    // Header state hook (also powers shrinking header fallback when range timeline unsupported)
    if (header) {
      if (scrollY > 36) {
        header.setAttribute('data-scrolled', 'true');
      } else {
        header.removeAttribute('data-scrolled');
      }
      if (!supportsScrollRange && window.innerWidth >= 680) {
        const headerInner = header.querySelector('.header-inner');
        if (headerInner) {
          const pct = Math.min(1, Math.max(0, scrollY / 120));
          headerInner.style.height = `${68 - 16 * pct}px`;
        }
      }
    }

    // Scroll progress bar fallback
    if (!supportsScrollTimeline && scrollProgress && !prefersReducedMotion.matches) {
      const scrollable = Math.max(1, root.scrollHeight - winH);
      const pct = Math.min(1, Math.max(0, scrollY / scrollable));
      scrollProgress.style.transform = `scaleX(${pct})`;
    }

    // Hero parallax + process spine fallbacks when view() timelines are unsupported
    if (!supportsViewTimeline && !prefersReducedMotion.matches) {
      if (heroSection && heroCopy && heroPlate && window.innerWidth >= 900) {
        const rect = heroSection.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < winH) {
          const progress = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height)));
          heroCopy.style.transform = `translateY(${-28 * progress}px)`;
          heroPlate.style.transform = `translateY(${24 * progress}px)`;
        }
      }

      if (processTrack && processSpineFill) {
        const rect = processTrack.getBoundingClientRect();
        const raw = (winH * 0.72 - rect.top) / Math.max(1, rect.height);
        const pct = Math.min(1, Math.max(0, raw));
        processSpineFill.style.transform = `scaleY(${pct})`;
      }
    }
  }

  window.addEventListener('scroll', () => {
    if (!scrollTicking) {
      scrollTicking = true;
      requestAnimationFrame(updateScrollDrivenFallbacks);
    }
  }, { passive: true });
  updateScrollDrivenFallbacks();

  /* -------------------------------------------------------------------------
     4. Top-Layer Cinema Lightbox (<dialog closedby="any"> + Exit Fallback)
     ------------------------------------------------------------------------- */
  const REELS = {
    zara: {
      title: 'ZARA W/END TILL 3:00 AM',
      src: 'assets/zara-wend-reel.mp4',
      poster: 'assets/zara-waterline-poster.webp',
      caption: 'Real-bottle spec study modeled from seven smartphone photos and rendered in Blender Cycles with original sound.'
    },
    xylon: {
      title: 'XYLON N° 01 AMBRE',
      src: 'assets/xylon-ambre-reel.mp4',
      poster: 'assets/xylon-poster.webp',
      caption: 'Fictional concept commercial rendered in Blender Cycles with AgX lookdev and original 96 BPM score.'
    },
    timelapse: {
      title: 'ZARA W/END Blender 5.2 Build Timelapse',
      src: 'assets/zara-timelapse-reel.mp4',
      poster: 'assets/zara-timelapse-poster.webp',
      caption: 'Real Blender 5.2.3 LTS build timelapse from reference photos through mesh modeling, shader nodes, and Cycles GPU rendering.'
    }
  };

  const dialog = document.getElementById('reel-dialog');
  const dialogTitle = document.getElementById('reel-dialog-title');
  const dialogVideo = document.getElementById('reel-dialog-video');
  const dialogCaption = document.getElementById('reel-dialog-caption');
  const dialogClose = document.getElementById('reel-dialog-close');

  let supportsDisplayTransition;
  function canTransitionDisplay() {
    if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
    if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
      return false;
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(probe);
    getComputedStyle(probe).display;
    probe.style.display = 'none';
    supportsDisplayTransition = getComputedStyle(probe).display === 'block';
    probe.remove();
    return supportsDisplayTransition;
  }

  function supportsTopLayerExit() {
    return Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay();
  }

  function stopDialogVideo() {
    if (!dialogVideo) return;
    dialogVideo.pause();
    try {
      dialogVideo.currentTime = 0;
    } catch {
      // Ignore seek reset before metadata loads
    }
  }

  async function closeTopLayer(element) {
    if (!element || !element.open) return;
    stopDialogVideo();

    if (!supportsTopLayerExit()) {
      element.setAttribute('data-closing', '');
      const animations = typeof element.getAnimations === 'function'
        ? element.getAnimations({ subtree: true })
        : [];
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 400))
        ]);
      }
      if (!element.hasAttribute('data-closing')) return;
      element.removeAttribute('data-closing');
    }

    if (element.open) {
      element.close();
    }
  }

  function openReel(key) {
    const reel = REELS[key];
    if (!reel || !dialog || !dialogVideo) return;

    dialog.removeAttribute('data-closing');
    dialogTitle.textContent = reel.title;
    dialogCaption.textContent = reel.caption;
    dialogVideo.poster = reel.poster;

    if (dialogVideo.getAttribute('data-loaded-src') !== reel.src) {
      dialogVideo.src = reel.src;
      dialogVideo.setAttribute('data-loaded-src', reel.src);
      dialogVideo.load();
    } else {
      try {
        dialogVideo.currentTime = 0;
      } catch {
        // Ignore seek errors before ready
      }
    }

    if (!dialog.open) {
      dialog.showModal();
    }

    const playPromise = dialogVideo.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Native controls remain visible if playback is blocked
      });
    }
  }

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-open-reel]');
    if (!trigger) return;
    openReel(trigger.getAttribute('data-open-reel'));
  });

  if (dialogClose && dialog) {
    dialogClose.addEventListener('click', () => {
      closeTopLayer(dialog);
    });
  }

  if (dialog) {
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      closeTopLayer(dialog);
    });

    dialog.addEventListener('close', () => {
      dialog.removeAttribute('data-closing');
      stopDialogVideo();
    });

    // Mandatory fallback for browsers without native <dialog closedby="any"> (e.g. Safari)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const isDialogContent = (
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width
        );
        if (isDialogContent) return;
        closeTopLayer(dialog);
      });
    }
  }

  /* -------------------------------------------------------------------------
     5. Quiet Muted Hover Preview on Fine Pointers (Reduced-Motion Safe)
     ------------------------------------------------------------------------- */
  function startPreview(stage) {
    if (prefersReducedMotion.matches || !finePointer.matches) return;
    const video = stage.querySelector('.reel-preview');
    if (!video) return;

    if (!video.src) {
      const src = video.getAttribute('data-src');
      if (!src) return;
      video.src = src;
    }

    const p = video.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        stage.setAttribute('data-playing', 'true');
      }).catch(() => {
        stage.removeAttribute('data-playing');
      });
    } else {
      stage.setAttribute('data-playing', 'true');
    }
  }

  function stopPreview(stage) {
    const video = stage.querySelector('.reel-preview');
    stage.removeAttribute('data-playing');
    if (video && !video.paused) {
      video.pause();
    }
  }

  document.querySelectorAll('[data-preview-card]').forEach((stage) => {
    stage.addEventListener('pointerenter', () => startPreview(stage));
    stage.addEventListener('pointerleave', () => stopPreview(stage));
  });

  /* -------------------------------------------------------------------------
     6. Accessible Copy Buttons (Invoker Commands + Single-Path Fallback)
     ------------------------------------------------------------------------- */
  const copyTimers = new WeakMap();
  let lastAnnouncement = '';

  function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text });
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      previousFocus?.focus({ preventScroll: true });
    }
  }

  function reportCopy(button, ok) {
    const tip = button.nextElementSibling;
    if (!tip) return;

    clearTimeout(copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');

    let message = ok ? 'Copied' : 'Copy failed';
    if (message === lastAnnouncement) {
      message += '\u00A0';
    }
    lastAnnouncement = message;

    tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    requestAnimationFrame(() => {
      tip.textContent = message;
    });

    copyTimers.set(button, setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      tip.textContent = '';
    }, 2200));
  }

  async function copyFromTarget(button, target) {
    if (!button || !target) return;
    const text = target.matches('input, textarea')
      ? target.value
      : target.innerText.trim();
    if (!text) return;

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      reportCopy(button, true);
    } catch {
      try {
        if (!legacyCopy(text)) {
          throw new Error('Legacy copy failed');
        }
        reportCopy(button, true);
      } catch {
        reportCopy(button, false);
      }
    }
  }

  if (!('CommandEvent' in window)) {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const button = event.target.closest('button[command^="--copy"]');
      if (!button) return;
      const target = document.getElementById(button.getAttribute('commandfor'));
      if (target) copyFromTarget(button, target);
    });
  } else {
    document.addEventListener('command', (event) => {
      if (event.command.startsWith('--copy')) {
        copyFromTarget(event.source, event.target);
      }
    }, true);
  }
})();
