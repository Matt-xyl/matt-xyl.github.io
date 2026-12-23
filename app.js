import { StudioAudioEngine } from './audio-engine.js';
import { initThreeStage } from './scene-engine.js';

(() => {
  'use strict';

  const root = document.documentElement;
  const qs = new URLSearchParams(window.location.search);
  const pinnedIntro = qs.has('intro') ? Math.max(0, Math.min(1, parseFloat(qs.get('intro')) || 0.38)) : null;
  const isStill = qs.has('still') && pinnedIntro === null;
  const pinnedP = (qs.has('p') && pinnedIntro === null) ? Math.max(0, Math.min(1, parseFloat(qs.get('p')) || 0)) : null;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

  const audio = new StudioAudioEngine();
  let stageApi = null;

  /* -------------------------------------------------------------------------
     1. Multi-Stage Wireframe-Scan Intro Counter & Settlement
     ------------------------------------------------------------------------- */
  const introCounter = document.getElementById('intro-counter');
  const introStageLabel = document.getElementById('intro-stage-label');
  const introEnterSound = document.getElementById('intro-enter-sound');
  const introSkip = document.getElementById('intro-skip');

  let displayedPct = 0;
  let targetPct = 0;
  let scanStartedAt = null;

  function settleIntro(enableSound = false) {
    if (window.__mxIntroFailsafe) {
      clearTimeout(window.__mxIntroFailsafe);
      window.__mxIntroFailsafe = 0;
    }
    root.classList.remove('intro-active');
    root.classList.add('intro-settled');
    setTimeout(() => root.classList.add('delays-cleared'), 1100);
    if (enableSound) {
      activateAudio(true);
    }
  }

  if (pinnedIntro !== null && !prefersReducedMotion.matches) {
    const pct = Math.round(pinnedIntro * 100);
    if (introCounter) introCounter.textContent = String(pct).padStart(3, '0');
    if (introStageLabel) introStageLabel.textContent = pct < 60 ? 'WIREFRAME SCAN' : 'CYCLES PBR RESOLVE';
  } else if (isStill || pinnedP !== null || prefersReducedMotion.matches) {
    root.classList.add('still-mode', 'intro-settled', 'delays-cleared');
    root.classList.remove('intro-active');
  } else {
    const bootTs = performance.now();
    const tickCounter = (now) => {
      if (!root.classList.contains('intro-active')) return;
      let next;
      if (scanStartedAt === null) {
        // Smoothly climb to 042 while GLB decodes, then sweep 042..100 in sync with the 3D laser scan
        const prePct = Math.min(42, Math.round(((now - bootTs) / 900) * 42));
        next = Math.min(42, Math.max(displayedPct, Math.min(prePct, targetPct + 14)));
      } else {
        const scanPct = 42 + Math.min(58, Math.round(((now - scanStartedAt) / 1850) * 58));
        next = Math.min(100, Math.max(displayedPct, scanPct));
      }
      displayedPct = next;
      if (introCounter) {
        introCounter.textContent = String(displayedPct).padStart(3, '0');
      }
      if (introStageLabel) {
        introStageLabel.textContent = displayedPct < 62 ? 'WIREFRAME SCAN' : 'CYCLES PBR RESOLVE';
      }
      if (displayedPct < 100) {
        requestAnimationFrame(tickCounter);
      }
    };
    requestAnimationFrame(tickCounter);
  }

  if (introEnterSound) {
    introEnterSound.addEventListener('click', () => settleIntro(true));
  }
  if (introSkip) {
    introSkip.addEventListener('click', () => settleIntro(false));
  }

  /* -------------------------------------------------------------------------
     2. Initialize Persistent Three.js WebGL2 Real Bottle Stage
     ------------------------------------------------------------------------- */
  const canvas = document.getElementById('webgl-canvas');
  if (canvas) {
    initThreeStage({
      canvas,
      isStill: isStill || pinnedP !== null || pinnedIntro !== null,
      pinnedProgress: pinnedP,
      pinnedIntro,
      reducedMotion: prefersReducedMotion.matches,
      onProgress: (pct) => {
        targetPct = Math.max(targetPct, pct);
      },
      onFirstFrame: () => {
        targetPct = 100;
        if (scanStartedAt === null) scanStartedAt = performance.now();
      },
      onScanComplete: () => {
        if (pinnedIntro === null && root.classList.contains('intro-active')) {
          if (introCounter) introCounter.textContent = '100';
          setTimeout(() => settleIntro(false), 180);
        }
      },
      onVelocity: (scrollVel, orbitVel) => {
        audio.modulate(scrollVel, orbitVel);
      }
    }).then((api) => {
      stageApi = api;
      // If ?p= is pinned, scroll viewport proportionally so DOM matches 3D camera rail
      if (pinnedP !== null) {
        const maxScroll = Math.max(0, root.scrollHeight - window.innerHeight);
        window.scrollTo({ top: Math.round(maxScroll * pinnedP), behavior: 'instant' });
      }
    }).catch(() => {
      settleIntro(false);
    });
  }

  /* -------------------------------------------------------------------------
     3. Invoker Commands Registry + Fallback (Audio, 3D Dock, Marquee, Copy)
     ------------------------------------------------------------------------- */
  const audioToggleBtn = document.getElementById('audio-toggle');
  const audioToggleText = document.getElementById('audio-toggle-text');
  const audioVolumeInput = document.getElementById('audio-volume');
  const audioBar = document.getElementById('audio-bar');

  async function activateAudio(nextState) {
    const isOn = await audio.setEnabled(nextState);
    if (audioToggleBtn) {
      audioToggleBtn.setAttribute('aria-pressed', String(isOn));
    }
    if (audioToggleText) {
      audioToggleText.textContent = isOn ? 'SOUND ON' : 'SOUND OFF';
    }
  }

  if (audioVolumeInput) {
    audioVolumeInput.addEventListener('input', () => {
      audio.setVolume(Number(audioVolumeInput.value) / 100);
    });
  }

  const viewportDock = document.getElementById('viewport-dock');
  const explodeBtn = document.getElementById('explode-toggle-btn');

  function updateShaderButtons(activeCmd) {
    if (!viewportDock) return;
    viewportDock.querySelectorAll('button[command^="--shader-"]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('command') === activeCmd));
    });
  }

  const marqueeTrack = document.getElementById('marquee-track');
  const marqueeToggleBtn = document.getElementById('marquee-toggle');

  // Copy button helpers (modern-web-guidance copy-button + VoiceOver \u00A0 guard)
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
    if (message === lastAnnouncement) message += '\u00A0';
    lastAnnouncement = message;

    tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    requestAnimationFrame(() => { tip.textContent = message; });

    copyTimers.set(button, setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      tip.textContent = '';
    }, 2200));
  }

  async function copyFromTarget(button, target) {
    if (!button || !target) return;
    const text = target.matches('input, textarea') ? target.value : (target.innerText || target.textContent || '').trim();
    if (!text) return;
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        ok = Boolean(legacyCopy(text));
      } catch {
        ok = false;
      }
    }
    reportCopy(button, ok);
    if (ok) audio.playTick(980, 0.05);
  }

  function dispatchCustomCommand(command, target, source) {
    if (command.startsWith('--copy')) {
      copyFromTarget(source, target);
      return;
    }
    if (command === '--toggle-audio') {
      activateAudio(!audio.active);
      return;
    }
    if (command === '--toggle-marquee' && marqueeTrack && marqueeToggleBtn) {
      const paused = marqueeTrack.getAttribute('data-paused') === 'true';
      marqueeTrack.setAttribute('data-paused', String(!paused));
      marqueeToggleBtn.textContent = paused ? 'Pause strip' : 'Play strip';
      audio.playTick(680, 0.04);
      return;
    }
    // Render an explicit single frame if ?still is active so Shader/Explode UI buttons update visually immediately
    if (command.startsWith('--shader-')) {
      const mode = command.replace('--shader-', '');
      stageApi?.setShaderMode(mode);
      updateShaderButtons(command);
      audio.playTick(mode === 'wireframe' ? 1120 : mode === 'clay' ? 760 : 540, 0.05);
      return;
    }
    if (command === '--toggle-explode') {
      const next = !(stageApi?.getExplode?.() ?? false);
      stageApi?.setExplode(next);
      if (explodeBtn) explodeBtn.setAttribute('aria-pressed', String(next));
      audio.playWhoosh(next);
    }
  }

  // Single-path Invoker Commands listener (never double-fires!)
  if (!('CommandEvent' in window)) {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const button = event.composedPath().find((el) => el.matches?.('button[commandfor][command^="--"]'));
      if (!button) return;
      const target = button.getRootNode().getElementById(button.getAttribute('commandfor'));
      const command = button.getAttribute('command');
      if (target && command) dispatchCustomCommand(command, target, button);
    });
  } else {
    document.addEventListener('command', (event) => {
      if (typeof event.command === 'string' && event.command.startsWith('--')) {
        dispatchCustomCommand(event.command, event.target, event.source);
      }
    }, true);
  }

  /* -------------------------------------------------------------------------
     4. Drag-to-Orbit 3D Stage, Pointer Parallax, Magnetic Cursor & Shader Sheen
     ------------------------------------------------------------------------- */
  const orbitZones = [
    document.getElementById('hero-orbit-zone'),
    document.getElementById('orbit-capture-pad')
  ].filter(Boolean);

  for (const zone of orbitZones) {
    zone.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a, input')) return;
      stageApi?.setDragging(true, e.clientX, e.clientY);
      zone.setPointerCapture?.(e.pointerId);
    });
    zone.addEventListener('pointermove', (e) => {
      stageApi?.dragMove(e.clientX, e.clientY);
    });
    const endDrag = () => stageApi?.setDragging(false);
    zone.addEventListener('pointerup', endDrag);
    zone.addEventListener('pointercancel', endDrag);
  }

  const pxLayers = Array.from(document.querySelectorAll('.px[data-px]'));
  const cursorEl = document.getElementById('studio-cursor');
  const cursorLabel = document.getElementById('studio-cursor-label');
  let cursorX = -100;
  let cursorY = -100;
  let cursorTargetX = -100;
  let cursorTargetY = -100;

  if (finePointer.matches && !prefersReducedMotion.matches && !isStill) {
    window.addEventListener('pointermove', (e) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      stageApi?.setPointer(nx, ny);

      if (window.innerWidth > 760) {
        for (const el of pxLayers) {
          const amp = Number(el.getAttribute('data-px')) || 0;
          el.style.translate = `${(-nx * amp).toFixed(1)}px ${(-ny * amp * 0.6).toFixed(1)}px`;
        }
      }

      if (cursorEl) {
        cursorTargetX = e.clientX;
        cursorTargetY = e.clientY;
        cursorEl.setAttribute('data-visible', 'true');
        const labeled = e.target.closest?.('[data-cursor]');
        if (labeled) {
          cursorLabel.textContent = labeled.getAttribute('data-cursor');
          cursorEl.setAttribute('data-label', 'true');
        } else {
          cursorLabel.textContent = '';
          cursorEl.removeAttribute('data-label');
        }
      }
    }, { passive: true });

    const animateCursor = () => {
      if (cursorEl) {
        cursorX += (cursorTargetX - cursorX) * 0.2;
        cursorY += (cursorTargetY - cursorY) * 0.2;
        cursorEl.style.left = `${cursorX.toFixed(1)}px`;
        cursorEl.style.top = `${cursorY.toFixed(1)}px`;
      }
      requestAnimationFrame(animateCursor);
    };
    requestAnimationFrame(animateCursor);
  }

  // Shader-sheen cursor coordinates (--mx/--my) + ceramic micro-click on hover
  document.querySelectorAll('.shader-btn').forEach((btn) => {
    btn.addEventListener('pointermove', (e) => {
      const r = btn.getBoundingClientRect();
      btn.style.setProperty('--mx', `${(((e.clientX - r.left) / Math.max(1, r.width)) * 100).toFixed(1)}%`);
      btn.style.setProperty('--my', `${(((e.clientY - r.top) / Math.max(1, r.height)) * 100).toFixed(1)}%`);
    });
    btn.addEventListener('pointerenter', () => audio.playTick(740, 0.032));
  });

  // Interactive-content-reveal spotlight coordinates (--mouse-x/--mouse-y)
  document.querySelectorAll('.reel-stage').forEach((stage) => {
    let rect = stage.getBoundingClientRect();
    const ro = new ResizeObserver(() => { rect = stage.getBoundingClientRect(); });
    ro.observe(stage);
    stage.addEventListener('pointermove', (e) => {
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      stage.style.setProperty('--mouse-x', `${x.toFixed(1)}%`);
      stage.style.setProperty('--mouse-y', `${y.toFixed(1)}%`);
    }, { passive: true });
  });

  /* -------------------------------------------------------------------------
     5. Interactive F215 Clay-to-Final Curtain Scrubber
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
     6. Scroll Progress, Shrinking Header, 3D Rail Sync & View Fallbacks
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
  const ghostWordmark = document.getElementById('ghost-wordmark');
  const processTrack = document.getElementById('process-track');
  const processSpineFill = document.getElementById('process-spine-fill');
  const processSteps = Array.from(document.querySelectorAll('.process-step'));

  if (!supportsViewTimeline && !prefersReducedMotion.matches && !isStill) {
    root.classList.add('js-scroll-fallback');
    const revealTargets = document.querySelectorAll('.reveal-rise, .reveal-slide');
    const revealObs = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-inview');
          revealObs.unobserve(entry.target);
        }
      }
    }, { threshold: 0.12 });
    revealTargets.forEach((el) => revealObs.observe(el));
  }

  if (processSteps.length > 0) {
    processSteps[0].setAttribute('data-active', 'true');
    const stepObs = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) entry.target.setAttribute('data-active', 'true');
      }
    }, { rootMargin: '0px 0px -28% 0px', threshold: 0.2 });
    processSteps.forEach((step) => stepObs.observe(step));
  }

  let scrollTicking = false;
  function updateScroll() {
    scrollTicking = false;
    const scrollY = window.scrollY;
    const winH = window.innerHeight;
    const scrollable = Math.max(1, root.scrollHeight - winH);
    const p = Math.min(1, Math.max(0, scrollY / scrollable));

    stageApi?.setScrollProgress(p);

    if (ghostWordmark && !prefersReducedMotion.matches) {
      ghostWordmark.style.translate = `0 ${(-p * 160).toFixed(1)}px`;
    }

    if (header) {
      if (scrollY > 36) header.setAttribute('data-scrolled', 'true');
      else header.removeAttribute('data-scrolled');

      if (!supportsScrollRange && window.innerWidth >= 820) {
        const inner = header.querySelector('.header-inner');
        if (inner) inner.style.height = `${70 - 16 * Math.min(1, scrollY / 140)}px`;
      }
    }

    if (!supportsScrollTimeline && scrollProgress && !prefersReducedMotion.matches) {
      scrollProgress.style.transform = `scaleX(${p})`;
    }

    if (!supportsViewTimeline && !prefersReducedMotion.matches && processTrack && processSpineFill) {
      const rect = processTrack.getBoundingClientRect();
      const pct = Math.min(1, Math.max(0, (winH * 0.72 - rect.top) / Math.max(1, rect.height)));
      processSpineFill.style.transform = `scaleY(${pct})`;
    }
  }

  window.addEventListener('scroll', () => {
    if (!scrollTicking) {
      scrollTicking = true;
      requestAnimationFrame(updateScroll);
    }
  }, { passive: true });
  updateScroll();

  /* -------------------------------------------------------------------------
     7. Top-Layer Cinema Lightbox (<dialog closedby="any"> + Auto Audio Ducking)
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
    if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) return false;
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
    try { dialogVideo.currentTime = 0; } catch {}
    audio.setDucked(false);
  }

  async function closeTopLayer(element) {
    if (!element || !element.open) return;
    stopDialogVideo();

    if (!supportsTopLayerExit()) {
      element.setAttribute('data-closing', '');
      const anims = typeof element.getAnimations === 'function' ? element.getAnimations({ subtree: true }) : [];
      if (anims.length > 0) {
        await Promise.race([
          Promise.allSettled(anims.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 400))
        ]);
      }
      if (!element.hasAttribute('data-closing')) return;
      element.removeAttribute('data-closing');
    }

    if (element.open) element.close();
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
      try { dialogVideo.currentTime = 0; } catch {}
    }

    audio.playWhoosh(true);
    audio.setDucked(true);

    if (!dialog.open) dialog.showModal();

    const p = dialogVideo.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  }

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-open-reel]');
    if (!trigger) return;
    openReel(trigger.getAttribute('data-open-reel'));
  });

  if (dialogClose && dialog) {
    dialogClose.addEventListener('click', () => closeTopLayer(dialog));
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

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const inside = (
          rect.top <= event.clientY && event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX && event.clientX <= rect.left + rect.width
        );
        if (!inside) closeTopLayer(dialog);
      });
    }
  }

  /* -------------------------------------------------------------------------
     8. Muted Hover Video Previews + Lazy Video Fallback (lazy-load-video-and-audio)
     ------------------------------------------------------------------------- */
  const supportsLazyMedia = Object.hasOwn(HTMLMediaElement.prototype, 'loading');
  if (!supportsLazyMedia) {
    document.querySelectorAll('video[loading="lazy"]').forEach((v) => {
      v.preload = 'none';
    });
  }

  function startPreview(stage) {
    if (prefersReducedMotion.matches || !finePointer.matches || isStill) return;
    const video = stage.querySelector('.reel-preview');
    if (!video) return;
    if (!video.src) {
      const src = video.getAttribute('data-src');
      if (!src) return;
      video.src = src;
    }
    const p = video.play();
    if (p && typeof p.then === 'function') {
      p.then(() => stage.setAttribute('data-playing', 'true'))
        .catch(() => stage.removeAttribute('data-playing'));
    } else {
      stage.setAttribute('data-playing', 'true');
    }
  }

  function stopPreview(stage) {
    const video = stage.querySelector('.reel-preview');
    stage.removeAttribute('data-playing');
    if (video && !video.paused) video.pause();
  }

  document.querySelectorAll('[data-preview-card]').forEach((stage) => {
    stage.addEventListener('pointerenter', () => startPreview(stage));
    stage.addEventListener('pointerleave', () => stopPreview(stage));
  });
})();
