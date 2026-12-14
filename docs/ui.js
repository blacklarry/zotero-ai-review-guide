(() => {
  'use strict';

  const THEME_KEY = 'research-notes-theme';
  const root = document.documentElement;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  function syncMotionClass() {
    root.classList.toggle('motion', !reducedMotion.matches);
  }
  syncMotionClass();

  /* ---------- 1. 深浅主题切换（View Transitions 圆形扩散） ---------- */
  function getSavedTheme() {
    try {
      const value = localStorage.getItem(THEME_KEY);
      return value === 'dark' || value === 'light' ? value : null;
    } catch {
      return null;
    }
  }

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    root.dataset.theme = isDark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#0e1310' : '#f6f3ec');
    const toggle = document.querySelector('[data-theme-toggle]');
    if (toggle) {
      const label = isDark ? '切换到浅色模式' : '切换到深色模式';
      toggle.setAttribute('aria-label', label);
      toggle.setAttribute('title', label);
      toggle.setAttribute('aria-pressed', String(isDark));
    }
  }

  applyTheme(getSavedTheme() || (systemDark.matches ? 'dark' : 'light'));

  systemDark.addEventListener('change', event => {
    if (!getSavedTheme()) applyTheme(event.matches ? 'dark' : 'light');
  });

  function toggleTheme(trigger) {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, next); } catch { /* 忽略隐私模式限制 */ }

    if (reducedMotion.matches || typeof document.startViewTransition !== 'function') {
      applyTheme(next);
      return;
    }

    const rect = trigger?.getBoundingClientRect?.();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 40;
    const y = rect ? rect.top + rect.height / 2 : 34;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = document.startViewTransition(() => {
      applyTheme(next);
    });

    transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
        { duration: 580, easing: 'cubic-bezier(.16, 1, .3, 1)', pseudoElement: '::view-transition-new(root)' }
      );
    }).catch(() => {});
  }

  document.addEventListener('click', event => {
    const toggle = event.target.closest('[data-theme-toggle]');
    if (toggle) toggleTheme(toggle);
  });

  /* ---------- 2. 圆形阅读进度 + 返回顶部悬浮按钮 ---------- */
  const backTop = document.createElement('button');
  backTop.type = 'button';
  backTop.className = 'back-top';
  backTop.setAttribute('aria-label', '返回页面顶部');
  backTop.title = '返回顶部';
  backTop.innerHTML =
    '<svg class="back-top-ring" viewBox="0 0 48 48" aria-hidden="true">' +
      '<circle class="ring-track" cx="24" cy="24" r="22"></circle>' +
      '<circle class="ring-fill" cx="24" cy="24" r="22"></circle>' +
    '</svg>' +
    '<svg class="icon back-top-arrow" aria-hidden="true"><use href="#i-arrow"/></svg>';
  document.body.append(backTop);

  backTop.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
  });

  /* ---------- 3. 顶栏滚动状态、进度条与进度环 ---------- */
  let scrollFrame = 0;
  function updateScrollUI() {
    scrollFrame = 0;
    const y = window.scrollY;
    const header = document.querySelector('.header');
    if (header) header.classList.toggle('is-scrolled', y > 8);

    const page = document.scrollingElement || document.documentElement;
    const scrollable = page.scrollHeight - window.innerHeight;
    const progress = scrollable > 120 ? Math.min(1, Math.max(0, y / scrollable)) : 0;

    const bar = document.querySelector('.header-progress');
    if (bar) {
      bar.style.setProperty('--progress', progress.toFixed(4));
      bar.style.setProperty('--progress-visible', scrollable > 120 && y > 24 ? '1' : '0');
    }

    backTop.style.setProperty('--ring', progress.toFixed(4));
    backTop.classList.toggle('is-visible', scrollable > 240 && y > 360);
  }

  function scheduleScrollUI() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScrollUI);
  }

  window.addEventListener('scroll', scheduleScrollUI, { passive: true });
  window.addEventListener('resize', scheduleScrollUI);

  /* ---------- 4. 滑动指示器全家桶（顶栏 / 筛选栏 / 分段开关 / TOC） ---------- */
  // 选中底片先拉伸再回弹。筛选时整个工具栏会重建，保留上一次的位置。
  const lensPositions = new WeakMap();
  let savedFilterPos = null;

  function moveLens(group, active, className, previous) {
    if (!group) return null;
    let lens = group.querySelector('.' + className);
    if (!active?.offsetWidth) {
      group.classList.remove('has-indicator');
      if (lens) {
        lens.style.opacity = '0';
        lensPositions.delete(lens);
      }
      return null;
    }
    if (!lens) {
      lens = document.createElement('span');
      lens.className = className;
      lens.setAttribute('aria-hidden', 'true');
      group.prepend(lens);
    }
    const from = lensPositions.get(lens) || previous;
    const x = active.offsetLeft, y = active.offsetTop, w = active.offsetWidth, h = active.offsetHeight;
    const to = { x, y, w, h };
    group.classList.add('has-indicator');
    if (from && (from.x !== x || from.y !== y || from.w !== w || from.h !== h)) {
      lens.getAnimations?.().forEach(anim => anim.cancel());
      if (!reducedMotion.matches && lens.animate && (Math.abs(x - from.x) > 4 || y !== from.y)) {
        const dx = from.x - x + (from.w - w) / 2;
        const dy = from.y - y + (from.h - h) / 2;
        const stretch = Math.min(.28, Math.abs(dx) / w * .16);
        lens.animate([
          { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + from.w / w + ',' + from.h / h + ')', easing: 'ease-in' },
          { transform: 'translate(' + dx * .53 + 'px,' + dy * .53 + 'px) scale(' + (1 + stretch) + ',.91)', offset: .32, easing: 'cubic-bezier(.15,.66,.28,1)' },
          { transform: 'translateX(' + (-Math.sign(dx) * 2) + 'px) scale(.96,1.055)', offset: .7, easing: 'ease-out' },
          { transform: 'none' }
        ], { duration: 410 });
      }
    }
    Object.assign(lens.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', opacity: '1' });
    lensPositions.set(lens, to);
    return to;
  }

  function updateNavIndicator() {
    const nav = document.querySelector('.top-nav');
    moveLens(nav, nav?.querySelector('a.active'), 'top-nav-indicator');
  }

  function syncFilterIndicator() {
    const group = document.querySelector('#app .prompt-filters');
    if (!group) return;
    const active = group.querySelector('.filter-btn.active');
    savedFilterPos = moveLens(group, active, 'filter-indicator', savedFilterPos);
    if (active && group.scrollWidth > group.clientWidth) {
      const offset = active.offsetLeft - (group.clientWidth - active.offsetWidth) / 2;
      group.scrollLeft = Math.max(0, offset);
    }
  }

  function syncInstallTabIndicators() {
    document.querySelectorAll('#app .install-source-tabs').forEach(tabs => {
      moveLens(tabs, tabs.querySelector('[aria-selected="true"]'), 'tab-indicator');
    });
  }

  // 点击安装来源标签时平滑滑动
  document.addEventListener('click', event => {
    if (event.target.closest('[data-install-source]')) {
      requestAnimationFrame(syncInstallTabIndicators);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.target.closest('[data-install-source]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      requestAnimationFrame(syncInstallTabIndicators);
    }
  });

  // 章节目录 TOC 竖向滑动游标（监听 reading-nav.js 切换 .is-active）
  let tocObserver = null;
  function mountTocIndicator() {
    if (tocObserver) {
      tocObserver.disconnect();
      tocObserver = null;
    }
    const list = document.querySelector('#app .lesson-toc-list');
    if (!list) return;

    let indicator = list.querySelector('.toc-indicator');
    if (!indicator) {
      indicator = document.createElement('span');
      indicator.className = 'toc-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      list.prepend(indicator);
    }

    const update = () => {
      const active = list.querySelector('button.is-active, button[aria-current="location"]');
      if (!active || active.offsetHeight === 0) {
        indicator.style.setProperty('--o', '0');
        return;
      }
      indicator.style.setProperty('--y', `${active.offsetTop + 5}px`);
      indicator.style.setProperty('--h', `${Math.max(18, active.offsetHeight - 10)}px`);
      indicator.style.setProperty('--o', '1');
    };

    tocObserver = new MutationObserver(update);
    tocObserver.observe(list, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-current'] });
    requestAnimationFrame(update);
  }

  function syncAllIndicators() {
    updateNavIndicator();
    syncFilterIndicator();
    syncInstallTabIndicators();
  }

  window.addEventListener('resize', syncAllIndicators);
  window.addEventListener('load', syncAllIndicators);
  document.fonts?.ready?.then(syncAllIndicators);

  /* ---------- 5. 侧栏章节进度时间轴连线 ---------- */
  function syncSidebarProgress(completedCount) {
    const nav = document.querySelector('#chapter-nav');
    if (!nav) return;
    const ratio = Math.min(1, Math.max(0, Number(completedCount || 0) / 6));
    nav.style.setProperty('--done-ratio', ratio.toFixed(4));
  }

  /* ---------- 6. 卡片边框聚光灯 + 极轻阻尼 3D 微倾 ---------- */
  let hoveredCard = null;
  const TILT_SELECTOR = '.entry-card, .resource-grid .resource-card';

  function resetCardTilt(card) {
    if (!card) return;
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
  }

  // 只在指针移动时更新高光，合并同一帧内的鼠标事件。
  const glassControls = '.btn-primary, .btn-secondary, .copy-btn, .search-trigger, .icon-button, .entry-card-action, .back-top';
  let pointerFrame = 0;
  let pointer = null;

  function paintPointer() {
    pointerFrame = 0;
    const { target, clientX, clientY } = pointer;
    pointer = null;
    const card = target.closest('.entry-card, .resource-card');
    if (hoveredCard !== card) resetCardTilt(hoveredCard);
    hoveredCard = card;
    if (!target.isConnected || reducedMotion.matches) return;
    const control = target.closest(glassControls);
    if (control) {
      const rect = control.getBoundingClientRect();
      control.style.setProperty('--glint-x', (clientX - rect.left).toFixed(1) + 'px');
      control.style.setProperty('--glint-y', (clientY - rect.top).toFixed(1) + 'px');
    }
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    card.style.setProperty('--mx', x.toFixed(1) + 'px');
    card.style.setProperty('--my', y.toFixed(1) + 'px');
    if (card.matches(TILT_SELECTOR) && rect.width && rect.height) {
      card.style.setProperty('--rx', ((.5 - y / rect.height) * 3.2).toFixed(2) + 'deg');
      card.style.setProperty('--ry', ((x / rect.width - .5) * 3.6).toFixed(2) + 'deg');
    }
  }

  document.addEventListener('pointermove', event => {
    if (reducedMotion.matches || event.pointerType !== 'mouse') return;
    if (!hoveredCard && !pointerFrame && !event.target.closest(glassControls + ', .entry-card, .resource-card')) return;
    pointer = event;
    if (!pointerFrame) pointerFrame = requestAnimationFrame(paintPointer);
  }, { passive: true });

  function resetPointer() {
    cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    pointer = null;
    resetCardTilt(hoveredCard);
    hoveredCard = null;
  }
  document.addEventListener('pointerleave', resetPointer);

  /* ---------- 7. 截图点击灯箱放大预览 ---------- */
  const lightbox = document.createElement('dialog');
  lightbox.className = 'lightbox-dialog';
  lightbox.setAttribute('aria-label', '截图放大预览');
  lightbox.innerHTML =
    '<div class="lightbox-head">' +
      '<span class="lightbox-caption"></span>' +
      '<div class="lightbox-actions">' +
        '<a class="lightbox-open-raw" target="_blank" rel="noopener noreferrer">新标签打开原图 ↗</a>' +
        '<button type="button" class="icon-button lightbox-close" aria-label="关闭大图"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button>' +
      '</div>' +
    '</div>' +
    '<div class="lightbox-stage"><img alt=""></div>';
  document.body.append(lightbox);

  const lbImg = lightbox.querySelector('.lightbox-stage img');
  const lbCaption = lightbox.querySelector('.lightbox-caption');
  const lbRaw = lightbox.querySelector('.lightbox-open-raw');
  const lbClose = lightbox.querySelector('.lightbox-close');
  let lbReturnFocus = null;

  function openLightbox(src, alt, trigger) {
    lbReturnFocus = trigger;
    lbImg.src = src;
    lbImg.alt = alt || '';
    lbCaption.textContent = alt || '操作截图预览';
    lbRaw.href = src;
    if (!lightbox.open) lightbox.showModal();
    lbClose.focus();
  }

  function closeLightbox() {
    if (!lightbox.open) return;
    const target = lbReturnFocus;
    lbReturnFocus = null;
    lightbox.close();
    if (target?.isConnected) target.focus({ preventScroll: true });
  }

  lbClose.addEventListener('click', closeLightbox);
  lightbox.addEventListener('cancel', event => {
    event.preventDefault();
    closeLightbox();
  });
  lightbox.addEventListener('click', event => {
    if (event.target === lightbox) {
      const r = lightbox.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) {
        closeLightbox();
      }
    }
  });

  document.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('#app .operation-guide figure > a, #app .tutorial-shot > a');
    if (!link) return;
    const href = link.getAttribute('href') || '';
    if (!/\.(png|jpe?g|webp|svg)(\?.*)?$/i.test(href)) return;
    const img = link.querySelector('img');
    event.preventDefault();
    openLightbox(link.href, img?.alt || link.getAttribute('aria-label') || '', link);
  });

  /* ---------- 8. 路由入场与滚动渐显 ---------- */
  let observer = null;
  let charAnimations = [];

  function cleanupMotion() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (tocObserver) {
      tocObserver.disconnect();
      tocObserver = null;
    }
    charAnimations.forEach(anim => anim.cancel());
    charAnimations = [];
    resetPointer();
  }

  function settleAllReveals() {
    cleanupMotion();
    document.querySelectorAll('#app .reveal').forEach(el => {
      el.style.removeProperty('--d');
      el.classList.add('is-in');
    });
  }

  const REVEAL_SELECTOR = [
    '.breadcrumb',
    '.entry-intro',
    '.entry-card',
    '.entry-skip-area',
    '.hero-copy',
    '.hero-evidence',
    '.intro-strip',
    '.learning-row',
    '.home-update',
    '.prompt-banner',
    '.resource-teaser',
    '.page-intro',
    '.lesson-step',
    '.lesson-aside',
    '.worked-example',
    '.callout',
    '.prompt-box',
    '.lesson-checklist',
    '.lesson-navigation',
    '.prompt-toolbar',
    '.prompt-library-card',
    '.resource-group',
    '.source-link',
    '.faq',
    '.workbuddy-downloads',
    '.workbuddy-sources'
  ].join(',');

  function mountRoute(routeName, { animate = true, filterChange = false } = {}) {
    cleanupMotion();
    const app = document.querySelector('#app');
    if (!app) return;
    app.classList.remove('is-leaving');

    if (routeName !== 'prompts') savedFilterPos = null;
    syncAllIndicators();
    requestAnimationFrame(syncAllIndicators);
    scheduleScrollUI();

    if (routeName.startsWith('chapter/')) {
      requestAnimationFrame(mountTocIndicator);
    }

    if (reducedMotion.matches) return;

    // 提示词筛选切换：只对卡片网格做轻盈错峰浮现，不整页重绘抖动
    if (filterChange) {
      const cards = [...app.querySelectorAll('.prompt-library-card')];
      cards.slice(0, 12).forEach((card, idx) => {
        card.classList.add('reveal');
        card.style.setProperty('--d', `${Math.min(idx * 35, 240)}ms`);
      });
      requestAnimationFrame(() => {
        cards.forEach(card => card.classList.add('is-in'));
      });
      return;
    }

    if (!animate) return;

    // 开始方式页标题逐字轻盈浮现
    if (routeName === 'start') {
      const title = app.querySelector('.entry-intro h1');
      if (title && typeof title.animate === 'function') {
        const text = title.textContent;
        title.setAttribute('aria-label', text);
        const chars = Array.from(text, ch => {
          const span = document.createElement('span');
          span.className = 'entry-title-character';
          span.setAttribute('aria-hidden', 'true');
          span.textContent = ch;
          return span;
        });
        title.replaceChildren(...chars);
        chars.forEach((span, idx) => {
          const anim = span.animate(
            [
              { opacity: 0, transform: 'translate3d(0, 20px, 0)' },
              { opacity: 1, transform: 'none' }
            ],
            { duration: 560, delay: 40 + idx * 26, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' }
          );
          charAnimations.push(anim);
        });
      }
    }

    const rawTargets = [...app.querySelectorAll(REVEAL_SELECTOR)];
    const targets = rawTargets.filter(el => !el.parentElement?.closest(REVEAL_SELECTOR));
    if (!targets.length) return;

    const vh = window.innerHeight || 900;
    const inView = [];
    const belowFold = [];

    targets.forEach(el => {
      const rect = el.getBoundingClientRect();
      el.classList.add('reveal');
      if (rect.top < vh - 16) inView.push(el);
      else belowFold.push(el);
    });

    requestAnimationFrame(() => {
      inView.forEach((el, idx) => {
        el.style.setProperty('--d', `${Math.min(idx * 48, 340)}ms`);
        el.classList.add('is-in');
      });
    });

    if (belowFold.length && typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver(entries => {
        let batch = 0;
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          el.style.setProperty('--d', `${Math.min(batch * 50, 220)}ms`);
          batch += 1;
          el.classList.add('is-in');
          observer?.unobserve(el);
        });
      }, { threshold: 0, rootMargin: '0px 0px -16px 0px' });

      belowFold.forEach(el => observer.observe(el));
    } else {
      belowFold.forEach(el => el.classList.add('is-in'));
    }
  }

  function isMotionEnabled() {
    return !reducedMotion.matches;
  }

  reducedMotion.addEventListener('change', event => {
    syncMotionClass();
    if (event.matches) {
      settleAllReveals();
      document.querySelectorAll('.top-nav-indicator, .tab-indicator, .filter-indicator').forEach(lens => {
        lens.getAnimations?.().forEach(anim => anim.cancel());
      });
    }
  });
  window.addEventListener('beforeprint', settleAllReveals);

  /* ---------- 9. 搜索弹窗键盘上下选择 ---------- */
  const searchDialog = document.querySelector('#search-dialog');
  const searchInput = document.querySelector('#search-input');
  if (searchDialog && searchInput) {
    searchDialog.querySelector('[data-clear-search]')?.addEventListener('click', () => {
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      searchInput.focus();
    });
    searchDialog.addEventListener('keydown', event => {
      if (!searchDialog.open) return;
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const results = [...searchDialog.querySelectorAll('.search-result')];
      if (!results.length) return;

      const currentIndex = results.indexOf(document.activeElement);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        const next = currentIndex < 0 ? 0 : (currentIndex + 1) % results.length;
        results[next].focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (currentIndex <= 0) searchInput.focus();
        else results[currentIndex - 1].focus();
      } else if (event.key === 'Home' && currentIndex >= 0) {
        event.preventDefault();
        results[0].focus();
      } else if (event.key === 'End' && currentIndex >= 0) {
        event.preventDefault();
        results[results.length - 1].focus();
      }
    });
  }

  window.GUIDE_UI = {
    mountRoute,
    updateNavIndicator,
    syncSidebarProgress,
    refreshProgress: scheduleScrollUI,
    toggleTheme,
    isMotionEnabled,
    settleAllReveals
  };
})();
