/**
 * Concrete Technology Study Portal - Admin Workspace Script
 * Hierarchical Chapter -> Parts architecture with global site-theme control & mobile optimization
 */

(function() {
  const CONFIG = {
    defaultOwner: 'Anandavnish',
    defaultRepo: 'concrete-technology-notes',
    branch: 'main',
    dataFile: 'data/content.json',
    storageKey: 'ct_admin_token',
    repoStorageKey: 'ct_admin_repo'
  };

  const adminState = {
    pat: '',
    repo: '',
    workingContent: null,
    isAuthenticated: false,
    isLocalMode: false,
    fileSha: null,
    activeChapterIndex: 0,
    activeVariantIndex: 0
  };

  function getActiveVariantContext(activeMod) {
    if (!activeMod) return { variants: null, activeVariant: null, parts: [] };
    if (Array.isArray(activeMod.variants) && activeMod.variants.length > 0) {
      if (adminState.activeVariantIndex < 0 || adminState.activeVariantIndex >= activeMod.variants.length) {
        adminState.activeVariantIndex = 0;
      }
      // Keep primary variant (index 0) and mod.parts unified
      if (!Array.isArray(activeMod.variants[0].parts)) {
        activeMod.variants[0].parts = activeMod.parts || [];
      }
      activeMod.parts = activeMod.variants[0].parts;
      const activeVariant = activeMod.variants[adminState.activeVariantIndex];
      activeVariant.parts = activeVariant.parts || [];
      return {
        variants: activeMod.variants,
        activeVariant,
        parts: activeVariant.parts
      };
    }
    activeMod.parts = activeMod.parts || [];
    return {
      variants: null,
      activeVariant: null,
      parts: activeMod.parts
    };
  }

  // Helper: Detect Device Platform
  function getDevicePlatform() {
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    if (/android/i.test(ua)) return 'android';
    if (/iPad|iPhone|iPod/.test(ua) && !(typeof window !== 'undefined' && window.MSStream)) return 'ios';
    return 'desktop';
  }

  // Helper: Parse Google Drive URLs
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
        downloadUrl: `https://drive.google.com/uc?export=download&id=${fileId}&confirm=t`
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
      downloadUrl: trimmed
    };
  }

  function handleDrivePreview(url) {
    if (!url) return;
    const parsed = parseDriveLink(url);
    if (!parsed || !parsed.isDrive) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    window.open(parsed.viewUrl, '_blank', 'noopener,noreferrer');
  }

  function handleDirectDownloadTest(url) {
    if (!url) return;
    const parsed = parseDriveLink(url);
    const dlUrl = parsed?.isDrive ? parsed.directDownloadUrl : url;
    const a = document.createElement('a');
    a.href = dlUrl;
    a.target = '_blank';
    a.setAttribute('download', 'test_download.pdf');
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 200);
  }

  // DOM Elements
  const lockScreen = document.getElementById('admin-lock-screen');
  const dashboardScreen = document.getElementById('admin-dashboard-screen');
  const patInput = document.getElementById('input-pat');
  const repoInput = document.getElementById('input-repo');
  const rememberCheckbox = document.getElementById('auth-remember');
  const authStatusMsg = document.getElementById('auth-status-msg');
  const btnAuth = document.getElementById('btn-authenticate');
  const publishStatusMsg = document.getElementById('publish-status-msg');
  const btnPublish = document.getElementById('btn-save-publish');
  const repoInfoSubtitle = document.getElementById('admin-nav-repo-info');

  // Stats elements
  const statChapters = document.getElementById('stat-chapters-count');
  const statModules = document.getElementById('stat-modules-count');
  const statPdf = document.getElementById('stat-pdf-ready');
  const statAudio = document.getElementById('stat-audio-ready');

  // Chapter & Parts Container Elements
  const chapterTabsStrip = document.getElementById('admin-chapter-tabs-strip');
  const chapterSelectMobile = document.getElementById('admin-chapter-select-mobile');
  const activeChapterContainer = document.getElementById('admin-active-chapter-container');

  // On page load
  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    checkSavedAuth();
  });

  // Check saved authentication
  async function checkSavedAuth() {
    const savedToken = sessionStorage.getItem(CONFIG.storageKey) || localStorage.getItem(CONFIG.storageKey);
    const savedRepo = localStorage.getItem(CONFIG.repoStorageKey) || `${CONFIG.defaultOwner}/${CONFIG.defaultRepo}`;

    if (repoInput) repoInput.value = savedRepo;

    if (savedToken && savedToken.trim().length > 10) {
      if (patInput) patInput.value = savedToken.trim();
      setAuthStatus('Verifying saved GitHub credentials...', 'info');
      const valid = await verifyToken(savedToken.trim(), savedRepo);
      if (valid) {
        unlockDashboard(savedToken.trim(), savedRepo, false);
      } else {
        sessionStorage.removeItem(CONFIG.storageKey);
        localStorage.removeItem(CONFIG.storageKey);
        setAuthStatus('Saved token expired or unauthorized. Please re-enter your GitHub PAT.', 'error');
      }
    }
  }

  // Verify GitHub PAT
  async function verifyToken(token, repoPath) {
    const [owner, repo] = (repoPath || `${CONFIG.defaultOwner}/${CONFIG.defaultRepo}`).split('/');
    if (!owner || !repo) {
      setAuthStatus('Invalid repository format. Please use format: owner/repo', 'error');
      return false;
    }

    try {
      const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
        headers: {
          'Authorization': `token ${token}`,
          'Accept': 'application/vnd.github.v3+json'
        }
      });

      if (res.status === 200) {
        const repoData = await res.json();
        if (repoData.permissions && repoData.permissions.push === false) {
          setAuthStatus('Token verified, but it lacks push (write) permissions to this repository.', 'error');
          return false;
        }
        return true;
      } else if (res.status === 401) {
        setAuthStatus('Invalid Personal Access Token. Check for typos or token expiration.', 'error');
        return false;
      } else if (res.status === 404) {
        setAuthStatus(`Repository "${owner}/${repo}" not found or token lacks access permissions.`, 'error');
        return false;
      } else {
        const err = await res.json().catch(() => ({}));
        setAuthStatus(err.message || 'Verification failed. Please check token permissions.', 'error');
        return false;
      }
    } catch (err) {
      setAuthStatus(`Network error connecting to GitHub: ${err.message}`, 'error');
      return false;
    }
  }

  // Handle Authentication Form Submit
  window.handleAuthSubmit = async function(e) {
    if (e && e.preventDefault) e.preventDefault();

    const token = patInput ? patInput.value.trim() : '';
    const repoPath = repoInput ? repoInput.value.trim() : `${CONFIG.defaultOwner}/${CONFIG.defaultRepo}`;

    if (!token) {
      setAuthStatus('Please enter a valid GitHub Personal Access Token.', 'error');
      return;
    }

    if (btnAuth) {
      btnAuth.disabled = true;
      btnAuth.classList.add('loading');
    }
    setAuthStatus('Verifying token with GitHub API...', 'info');

    const isValid = await verifyToken(token, repoPath);
    if (btnAuth) {
      btnAuth.disabled = false;
      btnAuth.classList.remove('loading');
    }

    if (isValid) {
      if (rememberCheckbox && rememberCheckbox.checked) {
        localStorage.setItem(CONFIG.storageKey, token);
        localStorage.setItem(CONFIG.repoStorageKey, repoPath);
      } else {
        sessionStorage.setItem(CONFIG.storageKey, token);
        localStorage.setItem(CONFIG.repoStorageKey, repoPath);
        localStorage.removeItem(CONFIG.storageKey);
      }
      unlockDashboard(token, repoPath, false);
    }
  };

  // Local Mode is disabled for security
  window.unlockLocalMode = function() {
    setAuthStatus('Local Mode is disabled. Please authenticate with your GitHub PAT.', 'error');
  };

  // Switch to Dashboard (requires verified GitHub PAT)
  async function unlockDashboard(token, repoPath) {
    if (!token || typeof token !== 'string' || !token.trim()) {
      setAuthStatus('Authentication required: a valid GitHub PAT is required.', 'error');
      return;
    }

    adminState.pat = token.trim();
    adminState.repo = repoPath || `${CONFIG.defaultOwner}/${CONFIG.defaultRepo}`;
    adminState.isLocalMode = false;
    adminState.isAuthenticated = true;

    if (repoInfoSubtitle) {
      repoInfoSubtitle.textContent = `${adminState.repo} • main`;
    }

    if (lockScreen) lockScreen.style.display = 'none';
    if (dashboardScreen) dashboardScreen.style.display = 'block';

    setPublishStatus('Loading latest course data...', 'info');
    await loadContentData();
    normalizeContentData();
    populateCourseSettings();
    renderChapterTabs();
    renderActiveChapter();
    updateStats();
    setPublishStatus('', '');
  }

  // Load content
  async function loadContentData() {
    if (!adminState.isLocalMode && adminState.pat) {
      const [owner, repo] = adminState.repo.split('/');
      try {
        const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${CONFIG.dataFile}?ref=${CONFIG.branch}`, {
          headers: {
            'Authorization': `token ${adminState.pat}`,
            'Accept': 'application/vnd.github.v3+json'
          }
        });

        if (res.ok) {
          const fileData = await res.json();
          adminState.fileSha = fileData.sha;
          const decodedContent = decodeURIComponent(escape(atob(fileData.content.replace(/\s/g, ''))));
          adminState.workingContent = JSON.parse(decodedContent);
          return;
        }
      } catch (err) {
        console.warn('Could not load directly from GitHub API, checking local data:', err);
      }
    }

    // LocalStorage cache
    const cached = localStorage.getItem('ct_content_cache_v1');
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed && Array.isArray(parsed.modules)) {
          adminState.workingContent = parsed;
          return;
        }
      } catch (e) {}
    }

    // data/content.json
    try {
      const localRes = await fetch(`data/content.json?t=${Date.now()}`);
      if (localRes.ok) {
        adminState.workingContent = await localRes.json();
        return;
      }
    } catch (e) {}

    // Default course data
    if (window.DEFAULT_COURSE_DATA) {
      adminState.workingContent = JSON.parse(JSON.stringify(window.DEFAULT_COURSE_DATA));
    } else {
      adminState.workingContent = { course: {}, modules: [] };
    }
  }

  // Ensure hierarchical structure: each module has `parts: [...]`
  function normalizeContentData() {
    if (!adminState.workingContent) return;
    const modules = adminState.workingContent.modules || [];

    adminState.workingContent.modules = modules.map((m, mIdx) => {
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

    if (adminState.activeChapterIndex >= adminState.workingContent.modules.length) {
      adminState.activeChapterIndex = 0;
    }
  }

  // Populate Global Course & Exam Settings
  function populateCourseSettings() {
    if (!adminState.workingContent || !adminState.workingContent.course) return;
    const c = adminState.workingContent.course;

    const titleInput = document.getElementById('setting-course-title');
    const codeInput = document.getElementById('setting-course-code');
    const themeSelect = document.getElementById('setting-site-theme');
    const examDateInput = document.getElementById('setting-exam-date');
    const examLabelInput = document.getElementById('setting-exam-label');
    const descInput = document.getElementById('setting-course-desc');

    if (titleInput && c.title) titleInput.value = c.title;
    if (codeInput && c.code) codeInput.value = c.code;
    if (themeSelect) themeSelect.value = c.siteTheme || 'auto';
    if (examDateInput && c.examDate) examDateInput.value = c.examDate;
    if (examLabelInput && c.examDateLabel) examLabelInput.value = c.examDateLabel;
    if (descInput && c.description) descInput.value = c.description;

    [titleInput, codeInput, examDateInput, examLabelInput, descInput].forEach(inp => {
      if (inp) {
        inp.addEventListener('input', () => updateStats());
      }
    });
  }

  // Handle Theme Change live
  window.handleSiteThemeChange = function() {
    const themeSelect = document.getElementById('setting-site-theme');
    if (!themeSelect) return;
    const selectedTheme = themeSelect.value;
    applyTheme(selectedTheme);
    if (adminState.workingContent?.course) {
      adminState.workingContent.course.siteTheme = selectedTheme;
    }
  };

  // Render Chapter Tabs Strip & Mobile Dropdown
  function renderChapterTabs() {
    if (!chapterTabsStrip || !chapterSelectMobile || !adminState.workingContent) return;
    chapterTabsStrip.innerHTML = '';
    chapterSelectMobile.innerHTML = '';

    const modules = adminState.workingContent.modules || [];

    modules.forEach((mod, idx) => {
      const isActive = idx === adminState.activeChapterIndex;
      const chapterLabel = mod.chapterTitle ? mod.chapterTitle.split(':')[0].trim() : `Chapter 0${idx + 1}`;
      const partsCount = mod.parts ? mod.parts.length : 0;

      // 1. Desktop Tab Button
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = `admin-chapter-tab-btn ${isActive ? 'active' : ''}`;
      tabBtn.innerHTML = `
        <span>${chapterLabel}</span>
        <span style="opacity: 0.8; font-size: 0.72rem; font-weight: normal;">(${partsCount})</span>
      `;
      tabBtn.onclick = () => selectChapter(idx);
      chapterTabsStrip.appendChild(tabBtn);

      // 2. Mobile Dropdown Option
      const opt = document.createElement('option');
      opt.value = idx;
      opt.textContent = `${chapterLabel}: ${mod.chapterTitle || 'Chapter'} (${partsCount} parts)`;
      if (isActive) opt.selected = true;
      chapterSelectMobile.appendChild(opt);
    });
  }

  window.selectChapter = function(idx) {
    collectCurrentChapterData();
    adminState.activeChapterIndex = idx;
    adminState.activeVariantIndex = 0;
    renderChapterTabs();
    renderActiveChapter();
  };

  window.handleChapterSelectMobile = function(val) {
    selectChapter(parseInt(val, 10));
  };

  // Render Active Chapter Details & its Parts
  function renderActiveChapter() {
    if (!activeChapterContainer || !adminState.workingContent) return;
    activeChapterContainer.innerHTML = '';

    const modules = adminState.workingContent.modules || [];
    const activeMod = modules[adminState.activeChapterIndex];

    if (!activeMod) {
      activeChapterContainer.innerHTML = `
        <div class="empty-modules-placeholder">
          <h3 class="empty-placeholder-title">No Chapters Configured</h3>
          <p class="empty-placeholder-desc">Click "+ Add New Chapter" above to create your first chapter.</p>
        </div>
      `;
      return;
    }

    const variantCtx = getActiveVariantContext(activeMod);
    const parts = variantCtx.parts;

    const wrapper = document.createElement('div');
    wrapper.className = 'admin-active-chapter-card';

    const modulesCount = (adminState.workingContent.modules || []).length;
    const isFirst = adminState.activeChapterIndex <= 0;
    const isLast = adminState.activeChapterIndex >= modulesCount - 1;
    const currentType = activeMod.labelType || 'Chapter';
    const currentNum = (activeMod.customNumber !== undefined && activeMod.customNumber !== null)
      ? String(activeMod.customNumber)
      : (activeMod.moduleNumber ? String(activeMod.moduleNumber) : '');

    wrapper.innerHTML = `
      <!-- Chapter Metadata Header -->
      <div class="admin-chapter-header-row">
        <div style="flex: 1; min-width: 0;">
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px; flex-wrap: wrap;">
            <span class="brand-badge" style="font-size: 0.72rem;">SELECTED ITEM</span>
            <span class="pill-tag">${parts.length} ${parts.length === 1 ? 'Part' : 'Parts'}</span>
            <span class="pill-tag">Position ${adminState.activeChapterIndex + 1} of ${modulesCount}</span>
          </div>
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div class="admin-grid-2" style="gap: 10px;">
              <div>
                <label class="admin-field-label" style="margin-bottom: 3px; display: block;">Display As (Chapter / Module)</label>
                <select id="active-chapter-type" class="admin-field-input" style="width: 100%;" onchange="handleChapterMetaInput()">
                  <option value="Chapter" ${currentType === 'Chapter' ? 'selected' : ''}>Chapter</option>
                  <option value="Module" ${currentType === 'Module' ? 'selected' : ''}>Module</option>
                </select>
              </div>
              <div>
                <label class="admin-field-label" style="margin-bottom: 3px; display: block;">Custom Number <span style="font-weight: normal; color: var(--text-muted);">(Blank = no number)</span></label>
                <input 
                  type="text" 
                  id="active-chapter-number" 
                  class="admin-field-input" 
                  value="${currentNum}" 
                  placeholder="e.g. 1, 2, 3 or leave blank"
                  style="width: 100%;"
                  oninput="handleChapterMetaInput()"
                >
              </div>
            </div>
            <div>
              <label class="admin-field-label" style="margin-bottom: 3px; display: block;">Chapter / Module Title</label>
              <input 
                type="text" 
                id="active-chapter-title" 
                class="admin-field-input" 
                value="${activeMod.chapterTitle || ''}" 
                placeholder="e.g. Special Types of Concrete"
                style="width: 100%; font-size: 1.05rem; font-weight: 700;"
                oninput="handleChapterMetaInput()"
              >
            </div>
            <div>
              <label class="admin-field-label" style="margin-bottom: 3px; display: block;">Overview / Description</label>
              <input 
                type="text" 
                id="active-chapter-desc" 
                class="admin-field-input" 
                value="${activeMod.description || ''}" 
                placeholder="Brief summary of what this chapter/module covers"
                style="width: 100%;"
                oninput="handleChapterMetaInput()"
              >
            </div>
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 8px; align-items: flex-end; flex-shrink: 0;">
          <div style="display: flex; gap: 6px;">
            <button type="button" class="btn-deliverable btn-secondary-action" onclick="moveActiveChapter(-1)" ${isFirst ? 'disabled style="opacity: 0.45; cursor: not-allowed; padding: 6px 10px; font-size: 0.78rem;"' : 'style="padding: 6px 10px; font-size: 0.78rem;"'} title="Move earlier in sequence">
              ↑ Move Up
            </button>
            <button type="button" class="btn-deliverable btn-secondary-action" onclick="moveActiveChapter(1)" ${isLast ? 'disabled style="opacity: 0.45; cursor: not-allowed; padding: 6px 10px; font-size: 0.78rem;"' : 'style="padding: 6px 10px; font-size: 0.78rem;"'} title="Move later in sequence">
              ↓ Move Down
            </button>
          </div>
          <button type="button" class="btn-delete-module" onclick="deleteActiveChapter()" title="Delete this entire item">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
            <span>Delete</span>
          </button>
        </div>
      </div>

      <!-- Notes Source Switcher (Global for any Chapter/Module) -->
      <div class="admin-variant-bar">
        <div class="admin-variant-top">
          <div>
            <span class="admin-field-label" style="display: block; margin-bottom: 2px;">Notes Sources (Pill Switcher)</span>
            <span style="font-size: 0.75rem; color: var(--text-muted);">
              ${variantCtx.variants && variantCtx.variants.length > 1
                ? 'Pill switcher is visible on the portal because 2+ sources exist.'
                : 'Add another source to enable the pill switcher on the portal (hidden when only 1 source).'}
            </span>
          </div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            <button type="button" class="btn-deliverable btn-secondary-action" onclick="addModuleVariant()" style="padding: 6px 10px; font-size: 0.76rem;">
              + Add Source
            </button>
            ${variantCtx.variants && variantCtx.variants.length > 1 ? `
              <button type="button" class="btn-delete-module" onclick="removeActiveVariant()" style="padding: 6px 10px; font-size: 0.76rem;">
                Remove Source
              </button>
            ` : ''}
          </div>
        </div>
        ${variantCtx.variants ? `
          <div class="admin-variant-controls">
            <div class="variant-pill-toggle">
              ${variantCtx.variants.map((v, vIdx) => `
                <button type="button" class="variant-pill-btn ${vIdx === adminState.activeVariantIndex ? 'is-active' : ''}" onclick="selectModuleVariant(${vIdx})">
                  ${v.label || `Source ${vIdx + 1}`}
                </button>
              `).join('')}
            </div>
            <div style="flex: 1; min-width: 180px;">
              <input
                type="text"
                id="active-variant-label"
                class="admin-field-input"
                value="${variantCtx.activeVariant?.label || ''}"
                placeholder="Source label (e.g. Govind Sir)"
                oninput="handleVariantLabelInput()"
              >
            </div>
          </div>
        ` : ''}
      </div>

      <!-- Parts in Active Chapter Header -->
      <div class="admin-parts-section-header">
        <div>
          <h4 style="font-size: 1.05rem; font-weight: 800; color: var(--text-primary); margin: 0;">
            Step 2: Parts in this Chapter (${parts.length})
          </h4>
          <span style="font-size: 0.78rem; color: var(--text-muted);">
            Each part has its own PDF short notes and audio summary links.
          </span>
        </div>

        <button type="button" class="btn-deliverable btn-primary-action" onclick="addNewPartToActiveChapter()" style="padding: 8px 16px; font-size: 0.82rem; font-weight: 700;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>Add Part to this Chapter</span>
        </button>
      </div>

      <!-- Parts Editor List -->
      <div id="admin-parts-list" class="admin-parts-list">
        ${parts.length === 0 ? `
          <div class="empty-modules-placeholder" style="padding: 30px 16px;">
            <p style="font-size: 0.88rem; color: var(--text-muted); margin: 0;">
              No parts added to this chapter yet. Click <strong>"+ Add Part to this Chapter"</strong> above.
            </p>
          </div>
        ` : ''}
      </div>
    `;

    activeChapterContainer.appendChild(wrapper);

    // Populate each part
    const partsListEl = document.getElementById('admin-parts-list');
    if (!partsListEl || parts.length === 0) return;

    parts.forEach((part, pIdx) => {
      const isPdfReady = part.pdf?.status === 'ready' && !!(part.pdf?.url && part.pdf.url.trim().length > 10);
      const isAudioReady = part.audio?.status === 'ready' && !!(part.audio?.url && part.audio.url.trim().length > 10);

      const partCard = document.createElement('div');
      partCard.className = 'admin-part-editor-card';
      partCard.id = `part-card-${pIdx}`;

      partCard.innerHTML = `
        <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-wrap: wrap;">
          <div style="flex: 1; min-width: 240px;">
            <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 4px;">
              <span class="module-week-badge" style="font-size: 0.72rem;">Part 0${pIdx + 1}</span>
              <span class="pill-tag">${part.id || `part-${pIdx + 1}`}</span>
            </div>
            <input 
              type="text" 
              id="part-title-${pIdx}" 
              class="admin-field-input" 
              value="${part.partTitle || ''}" 
              placeholder="Part Title (e.g. Part 01: Cement Composition & Hydration)"
              style="width: 100%; font-weight: 700; font-size: 0.95rem;"
              oninput="handlePartMetaInput(${pIdx})"
            >
          </div>

          <button type="button" class="btn-delete-module" onclick="deletePartFromActiveChapter(${pIdx})" title="Delete this part">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
            <span>Delete Part</span>
          </button>
        </div>

        <div style="margin-bottom: 14px;">
          <label class="admin-field-label" style="margin-bottom: 3px; display: block;">Covered Topics (comma separated)</label>
          <input 
            type="text" 
            id="part-topics-${pIdx}" 
            class="admin-field-input" 
            value="${part.topics || ''}" 
            placeholder="e.g. Bogue's compounds, hydration process, types of cement"
            style="width: 100%;"
            oninput="handlePartMetaInput(${pIdx})"
          >
        </div>

        <div class="admin-deliverables-panel">
          <!-- Short Notes PDF Row -->
          <div class="admin-item-row" id="row-pdf-${pIdx}">
            <div class="admin-item-label-group">
              <div class="admin-item-title">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                </svg>
                <span>Short Notes (PDF)</span>
              </div>
              <span id="badge-pdf-${pIdx}" class="status-badge ${isPdfReady ? 'ready' : 'in_progress'}">
                <span class="status-dot"></span>
                ${isPdfReady ? 'Ready' : 'In Progress'}
              </span>
            </div>

            <div class="admin-input-row">
              <input 
                type="url" 
                id="url-pdf-${pIdx}" 
                class="admin-url-input" 
                placeholder="Paste Google Drive PDF share link (e.g. https://drive.google.com/file/d/.../view)"
                value="${part.pdf?.url || ''}"
                oninput="handleUrlInput(${pIdx}, 'pdf')"
              >
              <div class="admin-btn-group">
                <button 
                  type="button" 
                  id="preview-pdf-${pIdx}" 
                  class="btn-deliverable btn-secondary-action admin-action-btn"
                  onclick="testPreview(${pIdx}, 'pdf')"
                  ${isPdfReady ? '' : 'disabled'}
                  title="Open & Preview in Google Drive"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                  </svg>
                  <span>View</span>
                </button>
                <button 
                  type="button" 
                  id="dl-pdf-${pIdx}" 
                  class="btn-deliverable btn-secondary-action admin-action-btn"
                  onclick="testDownload(${pIdx}, 'pdf')"
                  ${isPdfReady ? '' : 'disabled'}
                  title="Test immediate direct download"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="7 10 12 15 17 10"></polyline>
                    <line x1="12" y1="15" x2="12" y2="3"></line>
                  </svg>
                  <span>DL</span>
                </button>
                <button 
                  type="button" 
                  class="btn-deliverable btn-secondary-action admin-action-btn clear-btn"
                  onclick="clearLink(${pIdx}, 'pdf')"
                  title="Clear link"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>

          <!-- Audio Summary MP3 Row -->
          <div class="admin-item-row" id="row-audio-${pIdx}">
            <div class="admin-item-label-group">
              <div class="admin-item-title">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M9 18V5l12-2v13"></path>
                  <circle cx="6" cy="18" r="3"></circle>
                  <circle cx="18" cy="16" r="3"></circle>
                </svg>
                <span>Audio Summary (MP3)</span>
              </div>
              <span id="badge-audio-${pIdx}" class="status-badge ${isAudioReady ? 'ready' : 'in_progress'}">
                <span class="status-dot"></span>
                ${isAudioReady ? 'Ready' : 'In Progress'}
              </span>
            </div>

            <div class="admin-input-row">
              <input 
                type="url" 
                id="url-audio-${pIdx}" 
                class="admin-url-input" 
                placeholder="Paste Google Drive MP3 audio link (e.g. https://drive.google.com/file/d/.../view)"
                value="${part.audio?.url || ''}"
                oninput="handleUrlInput(${pIdx}, 'audio')"
              >
              <div class="admin-btn-group">
                <button 
                  type="button" 
                  id="preview-audio-${pIdx}" 
                  class="btn-deliverable btn-secondary-action admin-action-btn"
                  onclick="testPreview(${pIdx}, 'audio')"
                  ${isAudioReady ? '' : 'disabled'}
                  title="Open audio in Google Drive"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polygon points="5 3 19 12 5 21 5 3"></polygon>
                  </svg>
                  <span>Play</span>
                </button>
                <button 
                  type="button" 
                  class="btn-deliverable btn-secondary-action admin-action-btn clear-btn"
                  onclick="clearLink(${pIdx}, 'audio')"
                  title="Clear link"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      partsListEl.appendChild(partCard);
    });
  }

  // Handle URL change live
  window.handleUrlInput = function(pIdx, type) {
    const input = document.getElementById(`url-${type}-${pIdx}`);
    const badge = document.getElementById(`badge-${type}-${pIdx}`);
    const previewBtn = document.getElementById(`preview-${type}-${pIdx}`);
    const dlBtn = document.getElementById(`dl-${type}-${pIdx}`);
    if (!input || !badge) return;

    const val = input.value.trim();
    const isReady = val.length > 10;

    if (isReady) {
      badge.className = 'status-badge ready';
      badge.innerHTML = '<span class="status-dot"></span>Ready';
      if (previewBtn) previewBtn.disabled = false;
      if (dlBtn) dlBtn.disabled = false;
    } else {
      badge.className = 'status-badge in_progress';
      badge.innerHTML = '<span class="status-dot"></span>In Progress';
      if (previewBtn) previewBtn.disabled = true;
      if (dlBtn) dlBtn.disabled = true;
    }

    updateStats();
  };

  window.handleChapterMetaInput = function() {
    const titleInput = document.getElementById('active-chapter-title');
    if (titleInput && adminState.workingContent?.modules[adminState.activeChapterIndex]) {
      adminState.workingContent.modules[adminState.activeChapterIndex].chapterTitle = titleInput.value.trim();
      renderChapterTabs();
    }
  };

  window.handlePartMetaInput = function(pIdx) {
    updateStats();
  };

  // Test Link button action - View in Drive
  window.testPreview = function(pIdx, type) {
    const input = document.getElementById(`url-${type}-${pIdx}`);
    if (!input || !input.value.trim()) return;
    handleDrivePreview(input.value.trim());
  };

  // Test Direct Download action
  window.testDownload = function(pIdx, type) {
    const input = document.getElementById(`url-${type}-${pIdx}`);
    if (!input || !input.value.trim()) return;
    handleDirectDownloadTest(input.value.trim());
  };

  // Clear link button action
  window.clearLink = function(pIdx, type) {
    const input = document.getElementById(`url-${type}-${pIdx}`);
    if (input) {
      input.value = '';
      window.handleUrlInput(pIdx, type);
    }
  };

  // Add a New Chapter (Priority parent)
  window.addNewChapter = function() {
    collectCurrentChapterData();
    adminState.workingContent.modules = adminState.workingContent.modules || [];
    const count = adminState.workingContent.modules.length + 1;
    const numStr = count < 10 ? `0${count}` : `${count}`;

    const newChapter = {
      id: `module-${Date.now()}`,
      moduleNumber: count,
      labelType: 'Chapter',
      customNumber: String(count),
      chapterTitle: `New Topic ${numStr}`,
      description: `Comprehensive revision notes and audio summaries for Chapter ${numStr}`,
      parts: [
        {
          id: `part-${count}-1`,
          partNumber: 1,
          partTitle: `Part 01: Core Fundamentals`,
          topics: `Key principles, definitions, and exam questions`,
          pdf: {
            status: "in_progress",
            url: "",
            fileName: `CT_Chapter${numStr}_Part01_Notes.pdf`,
            note: "Drafting revision notes"
          },
          audio: {
            status: "in_progress",
            url: "",
            fileName: `CT_Chapter${numStr}_Part01_Audio.mp3`,
            note: "Voice summary in preparation"
          }
        }
      ]
    };

    adminState.workingContent.modules.push(newChapter);
    adminState.activeChapterIndex = adminState.workingContent.modules.length - 1;
    adminState.activeVariantIndex = 0;
    renderChapterTabs();
    renderActiveChapter();
    updateStats();
  };

  // Reorder Active Chapter / Module in Sequence
  window.moveActiveChapter = function(direction) {
    collectCurrentChapterData();
    const modules = adminState.workingContent?.modules || [];
    const idx = adminState.activeChapterIndex;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= modules.length) return;

    const temp = modules[idx];
    modules[idx] = modules[targetIdx];
    modules[targetIdx] = temp;
    adminState.activeChapterIndex = targetIdx;

    renderChapterTabs();
    renderActiveChapter();
    updateStats();
  };

  // Delete Active Chapter
  window.deleteActiveChapter = function() {
    const modules = adminState.workingContent.modules || [];
    const activeMod = modules[adminState.activeChapterIndex];
    if (!activeMod) return;

    const confirmed = confirm(`Are you sure you want to delete "${activeMod.chapterTitle || 'this chapter'}" and all its parts?`);
    if (!confirmed) return;

    modules.splice(adminState.activeChapterIndex, 1);
    if (adminState.activeChapterIndex >= modules.length) {
      adminState.activeChapterIndex = Math.max(0, modules.length - 1);
    }
    adminState.activeVariantIndex = 0;
    renderChapterTabs();
    renderActiveChapter();
    updateStats();
  };

  // Switch / Manage Module Source Variants
  window.selectModuleVariant = function(vIdx) {
    collectCurrentChapterData();
    adminState.activeVariantIndex = vIdx;
    renderActiveChapter();
    updateStats();
  };

  window.handleVariantLabelInput = function() {
    const activeMod = adminState.workingContent?.modules?.[adminState.activeChapterIndex];
    const ctx = getActiveVariantContext(activeMod);
    const labelInput = document.getElementById('active-variant-label');
    if (ctx.activeVariant && labelInput) {
      ctx.activeVariant.label = labelInput.value;
      const pillBtns = document.querySelectorAll('.admin-variant-controls .variant-pill-btn');
      if (pillBtns[adminState.activeVariantIndex]) {
        pillBtns[adminState.activeVariantIndex].textContent = labelInput.value.trim() || `Source ${adminState.activeVariantIndex + 1}`;
      }
    }
  };

  window.addModuleVariant = function() {
    collectCurrentChapterData();
    const activeMod = adminState.workingContent?.modules?.[adminState.activeChapterIndex];
    if (!activeMod) return;

    if (!Array.isArray(activeMod.variants) || activeMod.variants.length === 0) {
      activeMod.variants = [
        {
          id: `source-1`,
          label: 'Source 1',
          description: activeMod.description || '',
          parts: activeMod.parts || []
        }
      ];
      activeMod.parts = activeMod.variants[0].parts;
    }

    const nextNum = activeMod.variants.length + 1;
    const chNum = adminState.activeChapterIndex + 1;
    activeMod.variants.push({
      id: `source-${Date.now().toString().slice(-4)}`,
      label: `Source ${nextNum}`,
      description: 'Total 1 part',
      parts: [
        {
          id: `part-${chNum}-v${nextNum}-1`,
          partNumber: 1,
          partTitle: activeMod.chapterTitle || 'Part 01',
          topics: '',
          pdf: { status: 'in_progress', url: '', fileName: '', note: 'Drafting revision notes' },
          audio: { status: 'in_progress', url: '', fileName: '', note: 'Voice summary in preparation' }
        }
      ]
    });

    adminState.activeVariantIndex = activeMod.variants.length - 1;
    renderActiveChapter();
    updateStats();
  };

  window.removeActiveVariant = function() {
    collectCurrentChapterData();
    const activeMod = adminState.workingContent?.modules?.[adminState.activeChapterIndex];
    if (!activeMod || !Array.isArray(activeMod.variants) || activeMod.variants.length <= 1) return;

    const target = activeMod.variants[adminState.activeVariantIndex];
    if (!confirm(`Remove source "${target?.label || 'this source'}"?`)) return;

    activeMod.variants.splice(adminState.activeVariantIndex, 1);
    adminState.activeVariantIndex = 0;

    if (activeMod.variants.length === 1) {
      activeMod.parts = activeMod.variants[0].parts || [];
      delete activeMod.variants;
    } else {
      activeMod.parts = activeMod.variants[0].parts || [];
    }

    renderChapterTabs();
    renderActiveChapter();
    updateStats();
  };

  // Add New Part to Active Chapter
  window.addNewPartToActiveChapter = function() {
    collectCurrentChapterData();
    const activeMod = adminState.workingContent.modules[adminState.activeChapterIndex];
    if (!activeMod) return;

    const ctx = getActiveVariantContext(activeMod);
    const targetParts = ctx.parts;
    const count = targetParts.length + 1;
    const partNum = count < 10 ? `0${count}` : `${count}`;
    const chNum = adminState.activeChapterIndex + 1;
    const chNumStr = chNum < 10 ? `0${chNum}` : `${chNum}`;

    const newPart = {
      id: `part-${chNum}-${Date.now().toString().slice(-4)}`,
      partNumber: count,
      partTitle: `Part ${partNum}: Subtopic`,
      topics: `Core concepts, definitions, and formulas`,
      pdf: {
        status: "in_progress",
        url: "",
        fileName: `CT_Chapter${chNumStr}_Part${partNum}_Notes.pdf`,
        note: "Drafting revision notes"
      },
      audio: {
        status: "in_progress",
        url: "",
        fileName: `CT_Chapter${chNumStr}_Part${partNum}_Audio.mp3`,
        note: "Voice summary in preparation"
      }
    };

    targetParts.push(newPart);
    if (ctx.variants && adminState.activeVariantIndex === 0) {
      activeMod.parts = targetParts;
    }
    renderChapterTabs();
    renderActiveChapter();
    updateStats();

    // Scroll to the new part
    setTimeout(() => {
      const newCard = document.getElementById(`part-card-${targetParts.length - 1}`);
      if (newCard) newCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  };

  // Delete a Part from Active Chapter
  window.deletePartFromActiveChapter = function(pIdx) {
    collectCurrentChapterData();
    const activeMod = adminState.workingContent.modules[adminState.activeChapterIndex];
    const ctx = getActiveVariantContext(activeMod);
    if (!activeMod || !ctx.parts || !ctx.parts[pIdx]) return;

    const confirmed = confirm(`Delete "${ctx.parts[pIdx].partTitle || 'this part'}"?`);
    if (!confirmed) return;

    ctx.parts.splice(pIdx, 1);
    if (ctx.variants && adminState.activeVariantIndex === 0) {
      activeMod.parts = ctx.parts;
    }
    renderChapterTabs();
    renderActiveChapter();
    updateStats();
  };

  // Collect form inputs for the current active chapter
  function collectCurrentChapterData() {
    if (!adminState.workingContent) return;

    // 1. Course settings
    const titleInput = document.getElementById('setting-course-title');
    const codeInput = document.getElementById('setting-course-code');
    const themeSelect = document.getElementById('setting-site-theme');
    const examDateInput = document.getElementById('setting-exam-date');
    const examLabelInput = document.getElementById('setting-exam-label');
    const descInput = document.getElementById('setting-course-desc');

    adminState.workingContent.course = adminState.workingContent.course || {};
    if (titleInput) adminState.workingContent.course.title = titleInput.value.trim();
    if (codeInput) adminState.workingContent.course.code = codeInput.value.trim();
    if (themeSelect) adminState.workingContent.course.siteTheme = themeSelect.value;
    if (examDateInput) adminState.workingContent.course.examDate = examDateInput.value.trim();
    if (examLabelInput) adminState.workingContent.course.examDateLabel = examLabelInput.value.trim();
    if (descInput) adminState.workingContent.course.description = descInput.value.trim();
    adminState.workingContent.course.lastUpdated = new Date().toISOString().split('T')[0];

    // 2. Active Chapter Metadata
    const activeMod = adminState.workingContent.modules?.[adminState.activeChapterIndex];
    if (!activeMod) return;

    const chapterTypeSelect = document.getElementById('active-chapter-type');
    const chapterNumInput = document.getElementById('active-chapter-number');
    const chapterTitleInput = document.getElementById('active-chapter-title');
    const chapterDescInput = document.getElementById('active-chapter-desc');
    if (chapterTypeSelect) activeMod.labelType = chapterTypeSelect.value;
    if (chapterNumInput) activeMod.customNumber = chapterNumInput.value.trim();
    if (chapterTitleInput) activeMod.chapterTitle = chapterTitleInput.value.trim();
    if (chapterDescInput) activeMod.description = chapterDescInput.value.trim();

    // 3. Active Chapter Variant & Parts
    const ctx = getActiveVariantContext(activeMod);
    const variantLabelInput = document.getElementById('active-variant-label');
    if (ctx.activeVariant && variantLabelInput) {
      ctx.activeVariant.label = variantLabelInput.value.trim() || ctx.activeVariant.label;
    }
    if (ctx.variants && adminState.activeVariantIndex === 0) {
      ctx.variants[0].description = activeMod.description || '';
    }
    const parts = ctx.parts;
    parts.forEach((part, pIdx) => {
      const partTitleInput = document.getElementById(`part-title-${pIdx}`);
      const partTopicsInput = document.getElementById(`part-topics-${pIdx}`);
      const pdfInput = document.getElementById(`url-pdf-${pIdx}`);
      const audioInput = document.getElementById(`url-audio-${pIdx}`);

      if (partTitleInput) part.partTitle = partTitleInput.value.trim();
      if (partTopicsInput) part.topics = partTopicsInput.value.trim();

      if (pdfInput) {
        const val = pdfInput.value.trim();
        part.pdf = part.pdf || {};
        part.pdf.url = val;
        part.pdf.status = val.length > 10 ? 'ready' : 'in_progress';
      }

      if (audioInput) {
        const val = audioInput.value.trim();
        part.audio = part.audio || {};
        part.audio.url = val;
        part.audio.status = val.length > 10 ? 'ready' : 'in_progress';
      }
    });

    if (ctx.variants && adminState.activeVariantIndex === 0) {
      activeMod.parts = parts;
    }
  }

  // Update Summary Stats Header across ALL chapters and parts
  function updateStats() {
    const modules = adminState.workingContent?.modules || [];
    let totalParts = 0;
    let pdfReady = 0;
    let audioReady = 0;

    modules.forEach((mod, mIdx) => {
      const parts = mod.parts || [];
      totalParts += parts.length;

      parts.forEach((part, pIdx) => {
        // If it's the currently active chapter, read directly from live inputs
        if (mIdx === adminState.activeChapterIndex) {
          const pdfInput = document.getElementById(`url-pdf-${pIdx}`);
          const audioInput = document.getElementById(`url-audio-${pIdx}`);
          if (pdfInput && pdfInput.value.trim().length > 10) pdfReady++;
          else if (!pdfInput && part.pdf?.url && part.pdf.url.trim().length > 10) pdfReady++;

          if (audioInput && audioInput.value.trim().length > 10) audioReady++;
          else if (!audioInput && part.audio?.url && part.audio.url.trim().length > 10) audioReady++;
        } else {
          if (part.pdf?.url && part.pdf.url.trim().length > 10) pdfReady++;
          if (part.audio?.url && part.audio.url.trim().length > 10) audioReady++;
        }
      });
    });

    if (statChapters) statChapters.textContent = `${modules.length} Chapters`;
    if (statModules) statModules.textContent = `${totalParts} Parts`;
    if (statPdf) statPdf.textContent = `${pdfReady} / ${totalParts} Ready`;
    if (statAudio) statAudio.textContent = `${audioReady} / ${totalParts} Ready`;
  }

  // Save & Commit to GitHub
  window.saveAndPublishToGitHub = async function() {
    if (!adminState.isAuthenticated || !adminState.pat) {
      setPublishStatus('Authentication required. Please log in with your GitHub PAT.', 'error');
      return;
    }

    collectCurrentChapterData();

    // Cache locally immediately so public portal gets changes right away
    const jsonString = JSON.stringify(adminState.workingContent, null, 2);
    localStorage.setItem('ct_content_cache_v1', jsonString);

    if (btnPublish) btnPublish.disabled = true;
    setPublishStatus('Committing changes to GitHub repository...', 'info');

    const [owner, repo] = adminState.repo.split('/');

    async function fetchLatestSha() {
      const shaRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${CONFIG.dataFile}?ref=${CONFIG.branch}`, {
        cache: 'no-store',
        headers: {
          'Authorization': `token ${adminState.pat}`,
          'Accept': 'application/vnd.github.v3+json'
        }
      });
      if (!shaRes.ok) return null;
      const shaData = await shaRes.json();
      return shaData.sha || null;
    }

    async function putContent(sha) {
      const encodedContent = btoa(unescape(encodeURIComponent(jsonString)));
      const commitBody = {
        message: `Update Concrete Technology chapters and parts [${new Date().toISOString()}]`,
        content: encodedContent,
        branch: CONFIG.branch
      };
      if (sha) commitBody.sha = sha;

      return fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${CONFIG.dataFile}`, {
        method: 'PUT',
        cache: 'no-store',
        headers: {
          'Authorization': `token ${adminState.pat}`,
          'Accept': 'application/vnd.github.v3+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(commitBody)
      });
    }

    try {
      // 1. Get latest file SHA (bypassing browser cache)
      let sha = adminState.fileSha;
      try {
        const freshSha = await fetchLatestSha();
        if (freshSha) sha = freshSha;
      } catch (e) {}

      // 2. Send PUT request (and retry once on 409 SHA conflict)
      let putRes = await putContent(sha);
      if (putRes.status === 409) {
        const freshSha = await fetchLatestSha().catch(() => null);
        if (freshSha) {
          putRes = await putContent(freshSha);
        }
      }

      if (putRes.ok) {
        const putData = await putRes.json();
        adminState.fileSha = putData.content?.sha;
        const publishedTheme = adminState.workingContent?.course?.siteTheme || 'auto';
        localStorage.setItem('ct_last_global_theme', publishedTheme);
        localStorage.removeItem('ct_theme_override');
        if (typeof BroadcastChannel !== 'undefined') {
          try {
            const syncChannel = new BroadcastChannel('ct_portal_sync');
            syncChannel.postMessage({ type: 'content_updated', content: adminState.workingContent });
            syncChannel.close();
          } catch (e) {}
        }
        setPublishStatus(`✓ Changes published successfully! Commit: ${putData.commit.sha.slice(0, 7)}`, 'success');
      } else {
        const errData = await putRes.json().catch(() => ({}));
        setPublishStatus(`Saved locally, but GitHub publish failed: ${errData.message || putRes.statusText}`, 'error');
      }
    } catch (err) {
      setPublishStatus(`Saved locally. Network error: ${err.message}`, 'error');
    } finally {
      if (btnPublish) btnPublish.disabled = false;
    }
  };

  // Export local JSON file backup
  window.exportBackupJson = function() {
    if (!adminState.isAuthenticated || !adminState.pat) {
      setPublishStatus('Authentication required. Please log in with your GitHub PAT.', 'error');
      return;
    }
    collectCurrentChapterData();
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(adminState.workingContent, null, 2));
    const a = document.createElement('a');
    a.href = dataStr;
    a.download = `content.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setPublishStatus('✓ content.json downloaded. Replace data/content.json in your repo.', 'success');
  };

  // Log Out
  window.handleLogout = function() {
    sessionStorage.removeItem(CONFIG.storageKey);
    localStorage.removeItem(CONFIG.storageKey);
    adminState.pat = '';
    adminState.isAuthenticated = false;
    adminState.isLocalMode = false;
    if (patInput) patInput.value = '';

    if (dashboardScreen) dashboardScreen.style.display = 'none';
    if (lockScreen) lockScreen.style.display = 'flex';
    setAuthStatus('Logged out successfully.', 'info');
  };

  function setAuthStatus(text, type) {
    if (!authStatusMsg) return;
    authStatusMsg.textContent = text;
    authStatusMsg.className = `auth-status-msg ${type}`;
  }

  function setPublishStatus(text, type) {
    if (!publishStatusMsg) return;
    publishStatusMsg.textContent = text;
    publishStatusMsg.className = `publish-status-msg ${type}`;
  }

  // Theme handling
  const DARK_THEMES = ['dark', 'navy', 'amber', 'obsidian'];

  function resolveAutoTheme() {
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }

  function initTheme() {
    const saved = localStorage.getItem('ct_admin_theme') || 'auto';
    applyTheme(saved);
  }

  window.toggleAdminTheme = function() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = DARK_THEMES.includes(current) ? 'light' : 'dark';
    applyTheme(next);
    localStorage.setItem('ct_admin_theme', next);
  };

  function applyTheme(theme) {
    const resolved = theme === 'auto' ? resolveAutoTheme() : theme;
    document.documentElement.setAttribute('data-theme', resolved);
    const darkIcon = document.getElementById('admin-theme-icon-dark');
    const lightIcon = document.getElementById('admin-theme-icon-light');

    if (darkIcon && lightIcon) {
      if (DARK_THEMES.includes(resolved)) {
        darkIcon.style.display = 'none';
        lightIcon.style.display = 'block';
      } else {
        darkIcon.style.display = 'block';
        lightIcon.style.display = 'none';
      }
    }
  }

})();
