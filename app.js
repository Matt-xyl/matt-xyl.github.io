(() => {
  'use strict';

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
    lookdev: {
      title: 'ZARA W/END Clay to Final Breakdown',
      src: 'assets/zara-lookdev-compare.mp4',
      poster: 'assets/zara-lookdev-still.webp',
      caption: 'Silent pass comparison from raw 3D geometry and clay to final Cycles rendering.'
    }
  };

  /* -------------------------------------------------------------------------
     1. Native Light-Dismiss <dialog> Video Player + Safari closedBy fallback
     ------------------------------------------------------------------------- */
  const dialog = document.getElementById('reel-dialog');
  const dialogTitle = document.getElementById('reel-dialog-title');
  const dialogVideo = document.getElementById('reel-dialog-video');
  const dialogCaption = document.getElementById('reel-dialog-caption');
  const dialogClose = document.getElementById('reel-dialog-close');

  function stopDialogVideo() {
    if (!dialogVideo) return;
    dialogVideo.pause();
    try {
      dialogVideo.currentTime = 0;
    } catch {
      // Ignore if metadata is not yet loaded
    }
  }

  function openReel(key) {
    const reel = REELS[key];
    if (!reel || !dialog || !dialogVideo) return;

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
      dialog.close();
    });
  }

  if (dialog) {
    dialog.addEventListener('close', () => {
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
        dialog.close();
      });
    }
  }

  /* -------------------------------------------------------------------------
     2. Quiet Muted Hover Preview on Fine Pointers (Reduced-Motion Safe)
     ------------------------------------------------------------------------- */
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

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
     3. Accessible Copy Buttons (Invoker Commands + Single-Path Fallback)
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

  // Register exactly one activation path so clicks never copy twice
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
