/**
 * Concrete Technology Study Portal - Main Application Logic
 * Hierarchical Chapter -> Parts architecture with global site-theme control & mobile optimization
 */

// Global State
const state = {
  content: window.DEFAULT_COURSE_DATA ? JSON.parse(JSON.stringify(window.DEFAULT_COURSE_DATA)) : null,
  activeAudio: null,
  audioElement: new Audio(),
  isPlaying: false,
  playbackSpeed: 1.0,
  studyProgress: JSON.parse(localStorage.getItem('ct_study_progress') || '{}'),
  collapsedChapters: JSON.parse(localStorage.getItem('ct_collapsed_chapters') || '{}'),
  activeChapterFilter: 'all'
};

// ================= Device Platform Detection =================
function getDevicePlatform() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
  if (/android/i.test(ua)) return 'android';
  if (/iPad|iPhone|iPod/.test(ua) && !(typeof window !== 'undefined' && window.MSStream)) return 'ios';
  return 'desktop';
}

// ================= Link Parsing & Utilities =================
function parseDriveLink(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();

  const idMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
                  trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
                  trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);

  if (idMatch && idMatch[1]) {
    const fileId = idMatch[1];
    const webViewUrl = `https://drive.google.com/file/d/${fileId}/view?usp=sharing`;
    const encodedWebUrl = encodeURIComponent(webViewUrl);

    const androidIntentUrl = `intent://drive.google.com/file/d/${fileId}/view?usp=drivesdk#Intent;package=com.google.android.apps.docs;scheme=https;S.browser_fallback_url=${encodedWebUrl};end;`;
    const iosAppUrl = `googledrive://open?id=${fileId}`;

    const platform = getDevicePlatform();
    let appUrl = webViewUrl;
    if (platform === 'android') {
      appUrl = androidIntentUrl;
    } else if (platform === 'ios') {
      appUrl = iosAppUrl;
    }

    return {
      isDrive: true,
      fileId: fileId,
      viewUrl: webViewUrl,
      appUrl: appUrl,
      androidIntentUrl: androidIntentUrl,
      iosAppUrl: iosAppUrl,
      directDownloadUrl: `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
      downloadUrl: `https://drive.google.com/uc?export=download&id=${fileId}&confirm=t`,
      previewUrl: `https://drive.google.com/file/d/${fileId}/preview`
    };
  }

  return {
    isDrive: false,
    fileId: null,
    viewUrl: trimmed,
    appUrl: trimmed,
    androidIntentUrl: trimmed,
    iosAppUrl: trimmed,
    directDownloadUrl: trimmed,
    downloadUrl: trimmed,
    previewUrl: trimmed
  };
}

/**
 * Trigger Immediate Direct Download
 * Forces the browser to start downloading the file directly.
 */
window.triggerDirectDownload = function(url, fileName, event) {
  if (event) {
    event.stopPropagation();
  }
  if (!url) return;

  const parsed = parseDriveLink(url);
  const targetUrl = (parsed && parsed.isDrive) ? parsed.directDownloadUrl : url;
  const safeName = fileName || 'Concrete_Technology_Notes.pdf';

  const a = document.createElement('a');
  a.href = targetUrl;
  a.setAttribute('download', safeName);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
  }, 200);
};

/**
 * Handle View in Google Drive
 * Triggers Google Drive app (mobile) or opens Google Drive viewer (desktop).
 */
window.handleDriveViewClick = function(url, event) {
  if (event) {
    event.stopPropagation();
  }
  if (!url) return;

  const parsed = parseDriveLink(url);
  if (!parsed || !parsed.isDrive) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }

  const platform = getDevicePlatform();

  if (platform === 'android') {
    if (event) event.preventDefault();
    window.location.href = parsed.androidIntentUrl;
    return;
  }

  if (platform === 'ios') {
    if (event) event.preventDefault();
    let appOpened = false;

    const onVisibilityChange = () => {
      if (document.hidden || document.webkitHidden) appOpened = true;
    };

    document.addEventListener('visibilitychange', onVisibilityChange, { once: true });
    document.addEventListener('webkitvisibilitychange', onVisibilityChange, { once: true });

    window.location.href = parsed.iosAppUrl;

    setTimeout(() => {
      if (!appOpened && !document.hidden) {
        window.open(parsed.viewUrl, '_blank', 'noopener,noreferrer');
      }
    }, 1500);
    return;
  }

  // Desktop
  if (event) event.preventDefault();
  window.open(parsed.viewUrl, '_blank', 'noopener,noreferrer');
};

function formatTime(seconds) {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// Normalize modules data to ensure hierarchical structure
function normalizeModules(modules) {
  if (!Array.isArray(modules)) return [];
  return modules.map((m, mIdx) => {
    if (Array.isArray(m.parts)) {
      return m;
    }
    return {
      id: m.id || `module-${mIdx + 1}`,
      moduleNumber: m.moduleNumber || (mIdx + 1),
      chapterTitle: m.chapterTitle || m.title || `Chapter 0${mIdx + 1}`,
      description: m.description || '',
      parts: [
        {
          id: `${m.id || 'mod'}-part-1`,
          partNumber: 1,
          partTitle: m.weekTitle || 'Part 01',
          topics: (m.sourceWeeks || []).map(sw => sw.topic).filter(Boolean).join(', '),
          pdf: m.pdf || { status: 'in_progress', url: '' },
          audio: m.audio || { status: 'in_progress', url: '' }
        }
      ]
    };
  });
}

// ================= Data Loading =================
async function loadContent() {
  if (!state.content || !state.content.modules) {
    if (window.DEFAULT_COURSE_DATA) {
      state.content = JSON.parse(JSON.stringify(window.DEFAULT_COURSE_DATA));
    }
  }
  if (state.content?.modules) {
    state.content.modules = normalizeModules(state.content.modules);
  }
  applySiteDefaultTheme();
  renderApp();

  // Fetch live data/content.json with no-store to bypass browser cache
  try {
    const res = await fetch(`data/content.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data && Array.isArray(data.modules)) {
        data.modules = normalizeModules(data.modules);
        state.content = data;
        localStorage.setItem('ct_content_cache_v1', JSON.stringify(data));
        applySiteDefaultTheme();
        renderApp();
        return;
      }
    }
  } catch (err) {
    console.warn('Network fetch unavailable, using cache/defaults:', err);
  }

  // Fallback to cache
  const local = localStorage.getItem('ct_content_cache_v1');
  if (local) {
    try {
      const parsed = JSON.parse(local);
      if (parsed && Array.isArray(parsed.modules)) {
        parsed.modules = normalizeModules(parsed.modules);
        state.content = parsed;
        applySiteDefaultTheme();
        renderApp();
        return;
      }
    } catch (e) {}
  }
}

const DARK_THEMES = ['dark', 'navy', 'amber', 'obsidian'];

function isDarkTheme(theme) {
  return DARK_THEMES.includes(theme);
}

function resolveAutoTheme() {
  return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
}

// Apply the global site theme specified by Admin (or device mode if 'auto')
function applySiteDefaultTheme() {
  const globalTheme = state.content?.course?.siteTheme || 'auto';
  const lastGlobal = localStorage.getItem('ct_last_global_theme');

  // When admin publishes a new site-wide theme, clear any old personal override so everyone sees it immediately
  if (lastGlobal !== globalTheme) {
    localStorage.setItem('ct_last_global_theme', globalTheme);
    localStorage.removeItem('ct_theme_override');
  }

  const userOverride = localStorage.getItem('ct_theme_override');
  let targetTheme = userOverride || globalTheme;
  if (targetTheme === 'auto') {
    targetTheme = resolveAutoTheme();
  }
  applyTheme(targetTheme);
}

// ================= Render Application =================
function renderApp() {
  if (!state.content) return;
  const { course, modules = [] } = state.content;

  // Render course metadata
  const titleEl = document.getElementById('course-title');
  const descEl = document.getElementById('course-description');
  const codeEl = document.getElementById('course-code');
  const partsBadgeEl = document.getElementById('course-parts-badge');
  const examPillText = document.getElementById('exam-pill-text');

  // Compute total parts
  const allParts = modules.flatMap(m => m.parts || []);
  const totalPartsCount = allParts.length;

  if (titleEl) titleEl.textContent = course.title || 'Concrete Technology';
  if (descEl) descEl.textContent = course.description || 'High-yield short notes, formula sheets, and audio summaries for fast exam revision.';
  if (codeEl) codeEl.textContent = course.code || 'CT • 3rd Sem';
  if (partsBadgeEl) partsBadgeEl.textContent = `${modules.length} Chapters • ${totalPartsCount} Parts`;
  if (examPillText) examPillText.textContent = course.examDateLabel ? course.examDateLabel.replace('Exam Date • ', 'Exam: ') : 'Exam: 04 Dec';

  // Render Chapter Filter Nav
  renderChapterFilters(modules, allParts);

  // Render Chapters & Parts
  const container = document.getElementById('modules-container');
  if (!container) return;
  container.innerHTML = '';

  if (modules.length === 0 || totalPartsCount === 0) {
    container.innerHTML = `
      <div class="empty-modules-placeholder">
        <svg class="empty-placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="12" y1="18" x2="12" y2="12"></line>
          <line x1="9" y1="15" x2="15" y2="15"></line>
        </svg>
        <h3 class="empty-placeholder-title">No Revision Notes Added Yet</h3>
        <p class="empty-placeholder-desc">
          Click the Admin Workspace to configure your Concrete Technology chapters and paste your Google Drive links.
        </p>
        <a href="admin.html" class="btn-deliverable btn-primary-action" style="max-width: 200px;">
          Open Admin Panel
        </a>
      </div>
    `;
    updateStudyTracker();
    updateExamCountdown();
    return;
  }

  // Filter modules to display
  const modulesToDisplay = state.activeChapterFilter === 'all' 
    ? modules 
    : modules.filter((m, i) => `chapter-${i}` === state.activeChapterFilter || m.id === state.activeChapterFilter);

  modulesToDisplay.forEach((mod, mIndex) => {
    const parts = mod.parts || [];
    const completedPartsInChapter = parts.filter(p => state.studyProgress[p.id]).length;

    const isCollapsed = state.collapsedChapters[mod.id] !== false;
    const chapterSection = document.createElement('section');
    chapterSection.className = `chapter-block ${isCollapsed ? 'is-collapsed' : ''}`;
    chapterSection.id = `section-${mod.id}`;

    // Chapter Header Banner (clickable to collapse/expand)
    const cleanChapterTitle = (mod.chapterTitle || 'Chapter').replace(/^Chapter\s*\d+\s*:\s*/i, '').trim() || mod.chapterTitle || 'Chapter';
    const chapterBanner = document.createElement('div');
    chapterBanner.className = 'chapter-banner';
    chapterBanner.setAttribute('role', 'button');
    chapterBanner.setAttribute('tabindex', '0');
    chapterBanner.setAttribute('aria-expanded', String(!isCollapsed));
    chapterBanner.setAttribute('aria-controls', `parts-${mod.id}`);
    chapterBanner.innerHTML = `
      <div class="chapter-banner-left">
        <span class="chapter-badge-label">CHAPTER ${mod.moduleNumber || mIndex + 1}</span>
        <h2 class="chapter-banner-title">${cleanChapterTitle}</h2>
        ${mod.description ? `<p class="chapter-banner-desc">${mod.description}</p>` : ''}
      </div>
      <div class="chapter-banner-right">
        <div class="chapter-parts-count-badge">
          ${completedPartsInChapter} / ${parts.length} Completed
        </div>
        <button type="button" class="chapter-collapse-btn" aria-label="${isCollapsed ? 'Expand' : 'Collapse'} ${cleanChapterTitle}" tabindex="-1">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="18 15 12 9 6 15"></polyline>
          </svg>
        </button>
      </div>
    `;

    const toggleChapterCollapse = () => {
      const nextCollapsed = !chapterSection.classList.contains('is-collapsed');
      chapterSection.classList.toggle('is-collapsed', nextCollapsed);
      chapterBanner.setAttribute('aria-expanded', String(!nextCollapsed));
      const btn = chapterBanner.querySelector('.chapter-collapse-btn');
      if (btn) btn.setAttribute('aria-label', `${nextCollapsed ? 'Expand' : 'Collapse'} ${cleanChapterTitle}`);
      state.collapsedChapters[mod.id] = nextCollapsed;
      localStorage.setItem('ct_collapsed_chapters', JSON.stringify(state.collapsedChapters));
    };

    chapterBanner.addEventListener('click', toggleChapterCollapse);
    chapterBanner.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleChapterCollapse();
      }
    });

    chapterSection.appendChild(chapterBanner);

    // Chapter Parts Grid
    const partsGrid = document.createElement('div');
    partsGrid.className = 'chapter-parts-grid';
    partsGrid.id = `parts-${mod.id}`;

    parts.forEach((part, pIndex) => {
      const isCompleted = !!state.studyProgress[part.id];
      const partCard = document.createElement('article');
      partCard.className = `module-card ${isCompleted ? 'completed' : ''}`;
      partCard.id = `card-${part.id}`;

      // PDF Info
      const pdfDrive = parseDriveLink(part.pdf?.url);
      const hasPdfUrl = !!(part.pdf?.url && part.pdf.url.trim().length > 10);
      const isPdfReady = (part.pdf?.status === 'ready' || hasPdfUrl) && hasPdfUrl;

      // Audio Info
      const audioDrive = parseDriveLink(part.audio?.url);
      const hasAudioUrl = !!(part.audio?.url && part.audio.url.trim().length > 10);
      const isAudioReady = (part.audio?.status === 'ready' || hasAudioUrl) && hasAudioUrl;

      // Topics Pills
      const topicsHtml = part.topics ? part.topics.split(',').map(t => t.trim()).filter(Boolean).map(t => `
        <span class="topic-pill">
          <span class="pill-topic">${t}</span>
        </span>
      `).join('') : '';

      const cleanPartTitle = (part.partTitle || '').replace(/^Part\s*\d+\s*:\s*/i, '').trim() || part.partTitle || `Part 0${pIndex + 1}`;

      partCard.innerHTML = `
        <div class="module-card-header">
          <div class="module-header-left">
            <span class="module-week-badge">Part 0${pIndex + 1}</span>
            <h3 class="module-title">${cleanPartTitle}</h3>
          </div>
          <label class="completion-toggle" title="Mark part as reviewed">
            <input type="checkbox" ${isCompleted ? 'checked' : ''} onchange="togglePartCompletion('${part.id}')">
            <span>${isCompleted ? 'Reviewed' : 'Mark Reviewed'}</span>
          </label>
        </div>

        ${topicsHtml ? `<div class="module-topics-row">${topicsHtml}</div>` : ''}

        <div class="deliverables-grid">
          <!-- PDF Deliverable Box -->
          <div class="deliverable-box ${isPdfReady ? 'ready' : 'pending'}">
            <div class="deliverable-header">
              <div class="deliverable-type">
                <svg class="type-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                  <polyline points="10 9 9 9 8 9"></polyline>
                </svg>
                <span>Short Notes</span>
                <span class="deliverable-format-badge">PDF</span>
              </div>
              ${!isPdfReady ? `
                <span class="status-badge in_progress">
                  <span class="status-dot"></span>
                  In Progress
                </span>
              ` : ''}
            </div>

            <div class="deliverable-desc">
              ${isPdfReady ? 'Consolidated exam revision notes' : (part.pdf?.note || 'Notes in preparation')}
            </div>

            ${isPdfReady ? `
              <div class="deliverable-actions">
                <!-- 1. Direct Download Button (triggers immediate download) -->
                <a 
                  href="${pdfDrive?.isDrive ? pdfDrive.directDownloadUrl : part.pdf.url}" 
                  download="${part.pdf?.fileName || 'Concrete_Technology_Notes.pdf'}"
                  onclick="triggerDirectDownload('${part.pdf.url}', '${part.pdf?.fileName || ''}', event)" 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  class="btn-deliverable btn-primary-action btn-download"
                  title="Immediate download file to device"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="7 10 12 15 17 10"></polyline>
                    <line x1="12" y1="15" x2="12" y2="3"></line>
                  </svg>
                  <span>Download PDF</span>
                </a>

                <!-- 2. View in Google Drive Button (triggers Drive preview / app) -->
                <a 
                  href="${pdfDrive?.isDrive ? pdfDrive.viewUrl : part.pdf.url}" 
                  onclick="handleDriveViewClick('${part.pdf.url}', event)" 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  class="btn-deliverable btn-secondary-action btn-view-drive" 
                  title="Open and view attached file in Google Drive"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                  </svg>
                  <span>View in Drive</span>
                </a>
              </div>
            ` : `
              <div class="in-progress-display">
                <div class="generating-spinner" aria-hidden="true"></div>
                <div class="in-progress-text-block">
                  <div class="in-progress-label">Notes in preparation<span class="animated-dots"><span>.</span><span>.</span><span>.</span></span></div>
                  <div class="in-progress-hint">${part.pdf?.note || 'Drafting revision notes'}</div>
                </div>
                <div class="shimmer-bar"></div>
              </div>
            `}
          </div>

          <!-- Audio Deliverable Box -->
          <div class="deliverable-box ${isAudioReady ? 'ready' : 'pending'}">
            <div class="deliverable-header">
              <div class="deliverable-type">
                <svg class="type-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M9 18V5l12-2v13"></path>
                  <circle cx="6" cy="18" r="3"></circle>
                  <circle cx="18" cy="16" r="3"></circle>
                </svg>
                <span>Audio Summary</span>
                <span class="deliverable-format-badge">MP3</span>
              </div>
              ${!isAudioReady ? `
                <span class="status-badge in_progress">
                  <span class="status-dot"></span>
                  In Progress
                </span>
              ` : ''}
            </div>

            <div class="deliverable-desc">
              ${isAudioReady ? 'High-yield audio revision summary' : (part.audio?.note || 'Voice synthesis in preparation')}
            </div>

            ${isAudioReady ? `
              <div class="deliverable-actions">
                <button onclick="playTrack('${part.id}')" class="btn-deliverable btn-primary-action" title="Listen with speed controls">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3"></polygon>
                  </svg>
                  <span>Listen Now</span>
                </button>

                <a 
                  href="${audioDrive?.isDrive ? audioDrive.directDownloadUrl : part.audio.url}" 
                  download="${part.audio?.fileName || 'Audio_Summary.mp3'}"
                  onclick="triggerDirectDownload('${part.audio.url}', '${part.audio?.fileName || ''}', event)" 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  class="btn-deliverable btn-secondary-action btn-download" 
                  title="Immediate audio download"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="7 10 12 15 17 10"></polyline>
                    <line x1="12" y1="15" x2="12" y2="3"></line>
                  </svg>
                  <span>Download</span>
                </a>

                <a 
                  href="${audioDrive?.isDrive ? audioDrive.viewUrl : part.audio.url}" 
                  onclick="handleDriveViewClick('${part.audio.url}', event)" 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  class="btn-deliverable btn-secondary-action btn-view-drive" 
                  title="Open audio in Google Drive"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                  </svg>
                  <span>Drive</span>
                </a>
              </div>
            ` : `
              <div class="in-progress-display audio-in-progress">
                <div class="audio-wave-visualizer" aria-hidden="true">
                  <span class="wave-bar"></span>
                  <span class="wave-bar"></span>
                  <span class="wave-bar"></span>
                  <span class="wave-bar"></span>
                </div>
                <div class="in-progress-text-block">
                  <div class="in-progress-label">Audio in preparation<span class="animated-dots"><span>.</span><span>.</span><span>.</span></span></div>
                  <div class="in-progress-hint">${part.audio?.note || 'Synthesizing voice summary'}</div>
                </div>
                <div class="shimmer-bar"></div>
              </div>
            `}
          </div>
        </div>
      `;

      partsGrid.appendChild(partCard);
    });

    chapterSection.appendChild(partsGrid);
    container.appendChild(chapterSection);
  });

  updateStudyTracker();
  updateExamCountdown();
}

// Render Chapter Filter Tabs at top of Notes Section
function renderChapterFilters(modules, allParts) {
  const navContainer = document.getElementById('chapter-filter-container');
  if (!navContainer) return;
  navContainer.innerHTML = '';

  if (modules.length <= 1) return; // No need for filter tabs if only 1 chapter

  const tabsStrip = document.createElement('div');
  tabsStrip.className = 'chapter-tabs-list';

  // "All Chapters" tab
  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = `chapter-tab-pill ${state.activeChapterFilter === 'all' ? 'active' : ''}`;
  allBtn.textContent = `All Chapters (${allParts.length})`;
  allBtn.onclick = () => {
    state.activeChapterFilter = 'all';
    renderApp();
  };
  tabsStrip.appendChild(allBtn);

  // Each Chapter tab
  modules.forEach((mod, idx) => {
    const chapterKey = `chapter-${idx}`;
    const isActive = state.activeChapterFilter === chapterKey || state.activeChapterFilter === mod.id;
    const partsCount = mod.parts ? mod.parts.length : 0;
    const label = mod.chapterTitle ? mod.chapterTitle.split(':')[0].trim() : `Ch 0${idx + 1}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chapter-tab-pill ${isActive ? 'active' : ''}`;
    btn.textContent = `${label} (${partsCount})`;
    btn.onclick = () => {
      state.activeChapterFilter = chapterKey;
      renderApp();
    };
    tabsStrip.appendChild(btn);
  });

  navContainer.appendChild(tabsStrip);
}

// ================= Study Tracker =================
window.togglePartCompletion = function(partId) {
  state.studyProgress[partId] = !state.studyProgress[partId];
  localStorage.setItem('ct_study_progress', JSON.stringify(state.studyProgress));

  const card = document.getElementById(`card-${partId}`);
  if (card) {
    if (state.studyProgress[partId]) {
      card.classList.add('completed');
    } else {
      card.classList.remove('completed');
    }
  }

  updateStudyTracker();
};

function updateStudyTracker() {
  if (!state.content || !state.content.modules) return;
  const allParts = state.content.modules.flatMap(m => m.parts || []);
  const total = allParts.length;

  if (total === 0) {
    const fillEl = document.getElementById('tracker-fill');
    const percentEl = document.getElementById('tracker-percent');
    const countEl = document.getElementById('tracker-count');
    if (fillEl) fillEl.style.width = '0%';
    if (percentEl) percentEl.textContent = '0%';
    if (countEl) countEl.textContent = 'No parts added';
    return;
  }

  const completedCount = allParts.filter(p => state.studyProgress[p.id]).length;
  const percent = Math.round((completedCount / total) * 100);

  const fillEl = document.getElementById('tracker-fill');
  const percentEl = document.getElementById('tracker-percent');
  const countEl = document.getElementById('tracker-count');

  if (fillEl) fillEl.style.width = `${percent}%`;
  if (percentEl) percentEl.textContent = `${percent}%`;
  if (countEl) countEl.textContent = `${completedCount} of ${total} completed`;
}

// ================= Exam Countdown (Adaptive Precision) =================
function formatTimeLeft(deadlineMs) {
  const now = Date.now();
  const rawDiff = deadlineMs - now;
  const isOverdue = rawDiff <= 0;
  const diff = Math.abs(rawDiff);

  const totalSecs = Math.floor(diff / 1000);
  const totalMins = Math.floor(totalSecs / 60);
  const totalHours = Math.floor(totalMins / 60);
  const totalDays = Math.floor(totalHours / 24);

  if (totalSecs === 0) {
    return { label: isOverdue ? "Overdue" : "Due now", durationText: "0 secs", isOverdue, totalHours: 0 };
  }

  const fmt = (val, singular, plural) => (val === 1 ? `1 ${singular}` : `${val} ${plural}`);
  let tierOutput = "";

  if (totalSecs < 60) {
    tierOutput = fmt(totalSecs, "sec", "secs");
  } else if (totalMins < 60) {
    const mins = totalMins;
    const secs = totalSecs % 60;
    tierOutput = secs === 0 ? fmt(mins, "min", "mins") : `${fmt(mins, "min", "mins")} ${fmt(secs, "sec", "secs")}`;
  } else if (totalHours < 48) {
    const hrs = totalHours;
    const mins = totalMins % 60;
    tierOutput = mins === 0 ? fmt(hrs, "hr", "hrs") : `${fmt(hrs, "hr", "hrs")} ${fmt(mins, "min", "mins")}`;
  } else if (totalDays < 14) {
    const days = totalDays;
    const hrs = totalHours % 24;
    tierOutput = hrs === 0 ? fmt(days, "day", "days") : `${fmt(days, "day", "days")} ${fmt(hrs, "hr", "hrs")}`;
  } else if (totalDays < 60) {
    const weeks = Math.floor(totalDays / 7);
    const days = totalDays % 7;
    tierOutput = days === 0 ? fmt(weeks, "week", "weeks") : `${fmt(weeks, "week", "weeks")} ${fmt(days, "day", "days")}`;
  } else {
    const months = Math.floor(totalDays / 30);
    const days = totalDays % 30;
    tierOutput = days === 0 ? fmt(months, "month", "months") : `${fmt(months, "month", "months")} ${fmt(days, "day", "days")}`;
  }

  const label = isOverdue ? `Overdue by ${tierOutput}` : `${tierOutput} left`;
  return { label, durationText: tierOutput, isOverdue, totalHours };
}

function getExamDeadlineMs() {
  const configured = state.content?.course?.examDate;
  if (configured) {
    const parsed = Date.parse(configured);
    if (!isNaN(parsed)) return parsed;
  }
  // Default: 04 Dec 2026, 09:00:00 local time
  return new Date(2026, 11, 4, 9, 0, 0).getTime();
}

let countdownInterval = null;

function updateExamCountdown() {
  const textEl = document.getElementById('exam-time-left');
  const badgeEl = document.getElementById('exam-countdown-badge');
  const labelEl = document.getElementById('exam-date-label');
  if (!textEl || !badgeEl) return;

  const deadlineMs = getExamDeadlineMs();
  const result = formatTimeLeft(deadlineMs);

  textEl.textContent = result.label;

  badgeEl.classList.remove('urgent', 'overdue');
  if (result.isOverdue) {
    badgeEl.classList.add('overdue');
    badgeEl.setAttribute('title', `Exam date passed (${result.label})`);
  } else if (result.totalHours < 48) {
    badgeEl.classList.add('urgent');
    badgeEl.setAttribute('title', `Exam approaching: ${result.label}`);
  } else {
    badgeEl.setAttribute('title', `Target Exam Date: 04 Dec 2026 • ${result.label}`);
  }

  if (labelEl && state.content?.course?.examDateLabel) {
    labelEl.textContent = state.content.course.examDateLabel;
  }
}

function initExamCountdown() {
  updateExamCountdown();
  if (countdownInterval) clearInterval(countdownInterval);
  countdownInterval = setInterval(updateExamCountdown, 1000);
}

// ================= Audio Player Controls =================
const audioBlobCache = {};
let activeAudioAbortCtrl = null;

function setAudioLoading(isLoading) {
  const playIcon = document.getElementById('player-play-icon');
  const pauseIcon = document.getElementById('player-pause-icon');
  const spinner = document.getElementById('player-loading-spinner');
  const playBtn = document.getElementById('player-play-btn');
  const timeCurrent = document.getElementById('player-time-current');

  if (isLoading) {
    if (playIcon) playIcon.style.display = 'none';
    if (pauseIcon) pauseIcon.style.display = 'none';
    if (spinner) spinner.style.display = 'block';
    if (playBtn) playBtn.disabled = true;
    if (timeCurrent) timeCurrent.textContent = 'Buffering...';
  } else {
    if (spinner) spinner.style.display = 'none';
    if (playBtn) playBtn.disabled = false;
    updatePlayPauseButton();
  }
}

window.playTrack = async function(partId) {
  const allParts = (state.content?.modules || []).flatMap(m => m.parts || []);
  const part = allParts.find(p => p.id === partId);
  if (!part || !part.audio || !part.audio.url) return;

  const audioDrive = parseDriveLink(part.audio.url);
  state.activeAudio = part;

  const playerBar = document.getElementById('audio-player-bar');
  const trackTitle = document.getElementById('player-track-title');
  const trackWeek = document.getElementById('player-track-week');
  const html5Controls = document.getElementById('player-html5-controls');
  const embedContainer = document.getElementById('player-embed-container');
  const embedFrame = document.getElementById('player-embed-frame');
  const speedGroup = document.getElementById('player-speed-group');
  const playerDriveLink = document.getElementById('player-drive-link');

  if (trackTitle) trackTitle.textContent = part.partTitle;
  if (trackWeek) trackWeek.textContent = 'Audio Summary';

  if (playerDriveLink) {
    if (audioDrive && audioDrive.isDrive) {
      playerDriveLink.href = audioDrive.viewUrl;
      playerDriveLink.target = '_blank';
      playerDriveLink.onclick = (e) => handleDriveViewClick(part.audio.url, e);
      playerDriveLink.style.display = 'inline-flex';
    } else {
      playerDriveLink.href = part.audio.url;
      playerDriveLink.target = '_blank';
      playerDriveLink.onclick = null;
      playerDriveLink.style.display = 'inline-flex';
    }
  }

  if (playerBar) playerBar.style.display = 'block';

  function switchToEmbedMode() {
    state.audioElement.pause();
    state.isPlaying = false;
    updatePlayPauseButton();

    if (html5Controls) html5Controls.style.display = 'none';
    if (speedGroup) speedGroup.style.display = 'none';
    if (embedContainer && embedFrame && audioDrive && audioDrive.isDrive) {
      embedContainer.style.display = 'block';
      embedFrame.src = audioDrive.previewUrl;
    }
  }

  function switchToHtml5Mode() {
    if (embedContainer) embedContainer.style.display = 'none';
    if (embedFrame) embedFrame.src = '';
    if (html5Controls) html5Controls.style.display = 'flex';
    if (speedGroup) speedGroup.style.display = 'flex';
  }

  if (activeAudioAbortCtrl) {
    activeAudioAbortCtrl.abort();
    activeAudioAbortCtrl = null;
  }

  // 1. Play from cached Blob URL
  if (audioBlobCache[partId]) {
    switchToHtml5Mode();
    state.audioElement.src = audioBlobCache[partId];
    state.audioElement.playbackRate = state.playbackSpeed;
    try {
      await state.audioElement.play();
      state.isPlaying = true;
      updatePlayPauseButton();
      setAudioLoading(false);
      return;
    } catch (err) {
      console.warn('Playback of cached audio blob failed, re-fetching...', err);
      delete audioBlobCache[partId];
    }
  }

  // 2. Google Drive stream loading via Blob URL
  if (audioDrive && audioDrive.isDrive) {
    switchToHtml5Mode();
    setAudioLoading(true);

    activeAudioAbortCtrl = new AbortController();

    try {
      const fetchUrl = audioDrive.directDownloadUrl || audioDrive.downloadUrl;
      const res = await fetch(fetchUrl, { signal: activeAudioAbortCtrl.signal });

      if (!res.ok) throw new Error(`HTTP error ${res.status}`);

      const buffer = await res.arrayBuffer();

      const headerSnippet = new Uint8Array(buffer.slice(0, 10));
      const textSnippet = String.fromCharCode(...headerSnippet).toLowerCase();
      if (textSnippet.includes('<html') || textSnippet.includes('<!doc')) {
        throw new Error('Google Drive returned HTML instead of audio stream');
      }

      const blob = new Blob([buffer], { type: 'audio/mpeg' });
      const blobUrl = URL.createObjectURL(blob);
      audioBlobCache[partId] = blobUrl;

      state.audioElement.src = blobUrl;
      state.audioElement.playbackRate = state.playbackSpeed;
      await state.audioElement.play();
      state.isPlaying = true;
      updatePlayPauseButton();
      setAudioLoading(false);
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.warn('Direct stream fetch unavailable or blocked, switching to in-browser Drive player:', err);
      setAudioLoading(false);
      switchToEmbedMode();
    }
    return;
  }

  // 3. Direct Audio URL (non-Drive)
  switchToHtml5Mode();
  setAudioLoading(true);
  state.audioElement.src = part.audio.url;
  state.audioElement.playbackRate = state.playbackSpeed;
  try {
    await state.audioElement.play();
    state.isPlaying = true;
    updatePlayPauseButton();
    setAudioLoading(false);
  } catch (err) {
    console.warn('Direct audio stream failed:', err);
    setAudioLoading(false);
    const timeCurrent = document.getElementById('player-time-current');
    if (timeCurrent) timeCurrent.textContent = 'Audio Error';
  }
};

window.togglePlayPause = function() {
  if (!state.activeAudio) return;
  if (state.isPlaying) {
    state.audioElement.pause();
    state.isPlaying = false;
  } else {
    state.audioElement.play();
    state.isPlaying = true;
  }
  updatePlayPauseButton();
};

function updatePlayPauseButton() {
  const playIcon = document.getElementById('player-play-icon');
  const pauseIcon = document.getElementById('player-pause-icon');
  if (playIcon && pauseIcon) {
    playIcon.style.display = state.isPlaying ? 'none' : 'block';
    pauseIcon.style.display = state.isPlaying ? 'block' : 'none';
  }
}

window.setPlaybackSpeed = function(speed) {
  state.playbackSpeed = parseFloat(speed);
  state.audioElement.playbackRate = state.playbackSpeed;

  document.querySelectorAll('.speed-btn').forEach(btn => {
    if (parseFloat(btn.dataset.speed) === state.playbackSpeed) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
};

window.closeAudioPlayer = function() {
  if (activeAudioAbortCtrl) {
    activeAudioAbortCtrl.abort();
    activeAudioAbortCtrl = null;
  }
  state.audioElement.pause();
  state.audioElement.src = '';
  state.isPlaying = false;
  state.activeAudio = null;

  const embedFrame = document.getElementById('player-embed-frame');
  if (embedFrame) embedFrame.src = '';
  const embedContainer = document.getElementById('player-embed-container');
  if (embedContainer) embedContainer.style.display = 'none';

  const html5Controls = document.getElementById('player-html5-controls');
  if (html5Controls) html5Controls.style.display = 'flex';
  const speedGroup = document.getElementById('player-speed-group');
  if (speedGroup) speedGroup.style.display = 'flex';

  const playerBar = document.getElementById('audio-player-bar');
  if (playerBar) playerBar.style.display = 'none';
};

// Wire Audio Element Events
state.audioElement.addEventListener('timeupdate', () => {
  const current = state.audioElement.currentTime;
  const duration = state.audioElement.duration || 0;

  const currentEl = document.getElementById('player-time-current');
  const totalEl = document.getElementById('player-time-total');
  const scrubEl = document.getElementById('player-scrub');

  if (currentEl) currentEl.textContent = formatTime(current);
  if (totalEl && duration) totalEl.textContent = formatTime(duration);
  if (scrubEl && duration) {
    scrubEl.value = (current / duration) * 100;
  }
});

state.audioElement.addEventListener('ended', () => {
  state.isPlaying = false;
  updatePlayPauseButton();
});

// DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  const scrubEl = document.getElementById('player-scrub');
  if (scrubEl) {
    scrubEl.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      const duration = state.audioElement.duration;
      if (duration) {
        state.audioElement.currentTime = (val / 100) * duration;
      }
    });
  }

  initThemeToggle();
  initExamCountdown();
  initVisitCounter();
  loadContent();
});

// ================= Global Visit Counter =================
async function initVisitCounter() {
  const valueEl = document.getElementById('visit-count-value');
  if (!valueEl) return;

  const COUNTER_KEY = 'anandavnish-ct-notes-visits';
  const SESSION_FLAG = 'ct_visit_counted';
  const SESSION_CACHE = 'ct_visit_count_val';

  const cached = sessionStorage.getItem(SESSION_CACHE);
  if (cached) {
    valueEl.textContent = Number(cached).toLocaleString();
  }

  const alreadyCounted = sessionStorage.getItem(SESSION_FLAG) === '1';
  const endpoint = alreadyCounted
    ? `https://countapi.mileshilliard.com/api/v1/get/${COUNTER_KEY}`
    : `https://countapi.mileshilliard.com/api/v1/hit/${COUNTER_KEY}`;

  try {
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const count = Number(data && data.value);
    if (!Number.isNaN(count)) {
      valueEl.textContent = count.toLocaleString();
      sessionStorage.setItem(SESSION_FLAG, '1');
      sessionStorage.setItem(SESSION_CACHE, String(count));
    }
  } catch (err) {
    // Keep cached count if available, otherwise leave '--'
  }
}

// ================= Theme Switcher & Live Sync =================
function initThemeToggle() {
  const toggleBtn = document.getElementById('theme-toggle-btn');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'light';
      const globalTheme = state.content?.course?.siteTheme || 'auto';
      const preferredDark = isDarkTheme(globalTheme) ? globalTheme : 'dark';
      const next = isDarkTheme(current) ? 'light' : preferredDark;
      applyTheme(next);
      localStorage.setItem('ct_theme_override', next);
    });
  }

  // Follow device light/dark mode automatically when siteTheme is 'auto' and user hasn't manually overridden
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleDeviceChange = () => {
      const globalTheme = state.content?.course?.siteTheme || 'auto';
      if (globalTheme === 'auto' && !localStorage.getItem('ct_theme_override')) {
        applyTheme(resolveAutoTheme());
      }
    };
    if (mq.addEventListener) {
      mq.addEventListener('change', handleDeviceChange);
    } else if (mq.addListener) {
      mq.addListener(handleDeviceChange);
    }
  }

  // Zero-latency cross-tab sync when Admin publishes changes
  if (typeof BroadcastChannel !== 'undefined') {
    const syncChannel = new BroadcastChannel('ct_portal_sync');
    syncChannel.onmessage = (event) => {
      if (event.data && event.data.type === 'content_updated' && event.data.content) {
        const updated = event.data.content;
        if (Array.isArray(updated.modules)) {
          updated.modules = normalizeModules(updated.modules);
          state.content = updated;
          localStorage.setItem('ct_content_cache_v1', JSON.stringify(updated));
          applySiteDefaultTheme();
          renderApp();
        }
      }
    };
  }

  window.addEventListener('storage', (e) => {
    if (e.key === 'ct_content_cache_v1' && e.newValue) {
      try {
        const updated = JSON.parse(e.newValue);
        if (updated && Array.isArray(updated.modules)) {
          updated.modules = normalizeModules(updated.modules);
          state.content = updated;
          applySiteDefaultTheme();
          renderApp();
        }
      } catch (err) {}
    }
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const darkIcon = document.getElementById('theme-icon-dark');
  const lightIcon = document.getElementById('theme-icon-light');

  if (darkIcon && lightIcon) {
    if (isDarkTheme(theme)) {
      darkIcon.style.display = 'none';
      lightIcon.style.display = 'block';
    } else {
      darkIcon.style.display = 'block';
      lightIcon.style.display = 'none';
    }
  }
}
