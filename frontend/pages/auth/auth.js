// ==========================================
// 0. DARK MODE BOOTSTRAP & SOFT FADE TOGGLE
// ==========================================
(function initAuthTheme() {
    const THEME_STORAGE_KEY = "urbanscope_theme";
    const root = document.documentElement;
    let themeTransitionTimer = null;

    try {
        const savedTheme = (window.UrbanTheme && typeof window.UrbanTheme.get === "function")
            ? window.UrbanTheme.get()
            : localStorage.getItem(THEME_STORAGE_KEY);
        if (savedTheme === "dark") {
            root.classList.add("dark-mode");
            root.setAttribute("data-theme", "dark");
        } else {
            root.classList.remove("dark-mode");
            root.setAttribute("data-theme", "light");
        }
    } catch (e) { }

    function setAuthTheme(mode, animate) {
        const isDark = mode === "dark";
        const cleanMode = isDark ? "dark" : "light";
        if (window.UrbanTheme && typeof window.UrbanTheme.set === "function") {
            window.UrbanTheme.set(cleanMode, animate);
            return;
        }
        const prefersReduced = typeof window.matchMedia === "function"
            && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const shouldAnimate = Boolean(animate) && !prefersReduced;

        const commitThemeDom = () => {
            root.classList.toggle("dark-mode", isDark);
            root.setAttribute("data-theme", cleanMode);
            try { localStorage.setItem(THEME_STORAGE_KEY, cleanMode); } catch (e) { }
            try { document.cookie = "urbanscope_theme=" + cleanMode + "; path=/; max-age=31536000; SameSite=Lax"; } catch (e) { }
            try {
                const baseName = String(window.name || "").replace(/\s*__urbanscope_theme=(?:dark|light)/g, "").trim();
                window.name = (baseName ? baseName + " " : "") + "__urbanscope_theme=" + cleanMode;
            } catch (e) { }

            document.querySelectorAll(".theme-toggle-btn").forEach((btn) => {
                btn.setAttribute("aria-pressed", String(isDark));
                btn.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
                btn.setAttribute("title", isDark ? "Switch to Light Mode" : "Switch to Dark Mode");
            });
        };

        const clearVtSnap = (seq) => {
            if (seq === undefined || root._urbanVtSeq === seq) {
                root.classList.remove("theme-vt-snap");
            }
            if (root._urbanVtSnapTimer) {
                clearTimeout(root._urbanVtSnapTimer);
                root._urbanVtSnapTimer = null;
            }
        };

        if (shouldAnimate && typeof document.startViewTransition === "function") {
            root.classList.remove("theme-transitioning");
            if (themeTransitionTimer) {
                clearTimeout(themeTransitionTimer);
                themeTransitionTimer = null;
            }
            const vtSeq = (root._urbanVtSeq = (root._urbanVtSeq || 0) + 1);
            if (root._urbanVtSnapTimer) {
                clearTimeout(root._urbanVtSnapTimer);
                root._urbanVtSnapTimer = null;
            }
            try {
                const transition = document.startViewTransition(() => {
                    root.classList.add("theme-vt-snap");
                    commitThemeDom();
                    void root.offsetHeight;
                });
                if (transition && transition.finished && typeof transition.finished.finally === "function") {
                    transition.finished.finally(() => clearVtSnap(vtSeq));
                }
                root._urbanVtSnapTimer = setTimeout(() => clearVtSnap(vtSeq), 560);
                return;
            } catch (e) {
                clearVtSnap(vtSeq);
            }
        }

        root.classList.remove("theme-vt-snap");
        if (shouldAnimate) {
            root.classList.add("theme-transitioning");
            if (themeTransitionTimer) clearTimeout(themeTransitionTimer);
            themeTransitionTimer = setTimeout(() => {
                root.classList.remove("theme-transitioning");
                themeTransitionTimer = null;
            }, 520);
        }

        commitThemeDom();
    }

    function mountAuthThemeToggle() {
        const topBar = document.querySelector(".form-top-bar");
        if (!topBar || topBar.querySelector(".theme-toggle-btn")) return;

        const isDark = root.classList.contains("dark-mode") || root.getAttribute("data-theme") === "dark";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "theme-toggle-btn";
        btn.id = "themeToggleBtn";
        btn.setAttribute("aria-pressed", String(isDark));
        btn.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
        btn.setAttribute("title", isDark ? "Switch to Light Mode" : "Switch to Dark Mode");
        btn.innerHTML =
            '<span class="theme-icon-wrap" aria-hidden="true">' +
            '<svg class="theme-icon theme-icon-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>' +
            '</svg>' +
            '<svg class="theme-icon theme-icon-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
            '<circle cx="12" cy="12" r="5"></circle>' +
            '<line x1="12" y1="1" x2="12" y2="3"></line>' +
            '<line x1="12" y1="21" x2="12" y2="23"></line>' +
            '<line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>' +
            '<line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>' +
            '<line x1="1" y1="12" x2="3" y2="12"></line>' +
            '<line x1="21" y1="12" x2="23" y2="12"></line>' +
            '<line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>' +
            '<line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>' +
            '</svg>' +
            '</span>';

        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const currentlyDark = root.classList.contains("dark-mode") || root.getAttribute("data-theme") === "dark";
            setAuthTheme(currentlyDark ? "light" : "dark", true);
        });

        topBar.appendChild(btn);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", mountAuthThemeToggle);
    } else {
        mountAuthThemeToggle();
    }

    window.addEventListener("storage", (e) => {
        if (e.key === THEME_STORAGE_KEY) {
            setAuthTheme(e.newValue === "dark" ? "dark" : "light", true);
        }
    });
})();

// ==========================================
// 1. CAROUSEL, SLIDING & SWIPE/TAP LOGIC
// ==========================================

const totalRealSlides = 5;
const totalTrackSlides = totalRealSlides + 2;
const slideStepPercent = 100 / totalTrackSlides;
let trackIndex = 1; // 0 = clone 5, 1..5 = slides 1..5, 6 = clone 1
let currentDot = 0; // 0..4
let isAnimating = false;
let slideTimer = null;

function updateDots(dotIdx) {
    currentDot = dotIdx;
    try {
        sessionStorage.setItem("auth_slide_index", String(dotIdx));
    } catch (err) { }
    const dots = document.querySelectorAll(".dots-container .dot");
    dots.forEach((dot, idx) => {
        if (idx === dotIdx) {
            dot.classList.add("active");
        } else {
            dot.classList.remove("active");
        }
    });
}

function nextSlide() {
    if (isAnimating) return;
    isAnimating = true;

    const trackEl = document.getElementById("slidesTrack");
    if (!trackEl) {
        isAnimating = false;
        return;
    }

    trackIndex++;

    // Calculate dot:
    // When trackIndex = 2..5 -> dot 1..4
    // When trackIndex = 6 (clone of slide 1) -> dot 0!
    let nextDot = (trackIndex - 1) % totalRealSlides;
    if (nextDot < 0) nextDot = totalRealSlides - 1;
    updateDots(nextDot);

    trackEl.style.transition = "transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)";
    trackEl.style.transform = `translateX(-${trackIndex * slideStepPercent}%)`;

    setTimeout(() => {
        // Silently loop when reaching clone of slide 1
        if (trackIndex === totalRealSlides + 1) {
            trackEl.style.transition = "none";
            trackIndex = 1;
            trackEl.style.transform = `translateX(-${trackIndex * slideStepPercent}%)`;
            void trackEl.offsetHeight; // force DOM reflow
            trackEl.style.transition = "transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)";
        }
        isAnimating = false;
    }, 660);

    resetAutoSlide();
}

function prevSlide() {
    if (isAnimating) return;
    isAnimating = true;

    const trackEl = document.getElementById("slidesTrack");
    if (!trackEl) {
        isAnimating = false;
        return;
    }

    trackIndex--;

    // Calculate dot:
    // When trackIndex = 0 (clone of slide 5) -> dot 4!
    // When trackIndex = 1..5 -> dot 0..4
    let prevDot = (trackIndex - 1) % totalRealSlides;
    if (prevDot < 0) prevDot = totalRealSlides - 1;
    updateDots(prevDot);

    trackEl.style.transition = "transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)";
    trackEl.style.transform = `translateX(-${trackIndex * slideStepPercent}%)`;

    setTimeout(() => {
        // Silently loop when reaching clone of slide 5
        if (trackIndex === 0) {
            trackEl.style.transition = "none";
            trackIndex = totalRealSlides;
            trackEl.style.transform = `translateX(-${trackIndex * slideStepPercent}%)`;
            void trackEl.offsetHeight; // force DOM reflow
            trackEl.style.transition = "transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)";
        }
        isAnimating = false;
    }, 660);

    resetAutoSlide();
}

function setSlide(targetDotIndex, e = null) {
    if (e && e.stopPropagation) e.stopPropagation();
    if (isAnimating) return;
    if (targetDotIndex < 0 || targetDotIndex >= totalRealSlides) return;
    if (targetDotIndex === currentDot) return;

    // Seamless forward loop when clicking dot 0 from last slide
    if (currentDot === totalRealSlides - 1 && targetDotIndex === 0) {
        nextSlide();
        return;
    }
    // Seamless backward loop when clicking last dot from first slide
    if (currentDot === 0 && targetDotIndex === totalRealSlides - 1) {
        prevSlide();
        return;
    }

    isAnimating = true;
    trackIndex = targetDotIndex + 1;
    updateDots(targetDotIndex);

    const trackEl = document.getElementById("slidesTrack");
    if (trackEl) {
        trackEl.style.transition = "transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)";
        trackEl.style.transform = `translateX(-${trackIndex * slideStepPercent}%)`;
    }

    setTimeout(() => {
        isAnimating = false;
    }, 660);

    resetAutoSlide();
}

function resetAutoSlide() {
    clearInterval(slideTimer);
    slideTimer = setInterval(nextSlide, 5000);
}

// Tap to swipe & Phone Touch Swipe implementation
function initSwipeAndTap() {
    const showcasePanel = document.querySelector(".showcase-panel");
    if (!showcasePanel) return;

    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let isTouchSwiping = false;
    let lastTouchTime = 0;

    // Mobile / Phone touch events: swipe left/right & tap
    showcasePanel.addEventListener("touchstart", (e) => {
        if (e.target.closest(".dots-container") || e.target.closest("a") || e.target.closest("button")) return;
        const touch = e.touches[0];
        startX = touch.clientX;
        startY = touch.clientY;
        startTime = Date.now();
        isTouchSwiping = true;
    }, { passive: true });

    showcasePanel.addEventListener("touchend", (e) => {
        if (!isTouchSwiping) return;
        isTouchSwiping = false;
        lastTouchTime = Date.now();
        const touch = e.changedTouches[0];
        const deltaX = touch.clientX - startX;
        const deltaY = touch.clientY - startY;
        const deltaTime = Date.now() - startTime;

        // Check if horizontal swipe on mobile phone
        if (Math.abs(deltaX) > 30 && Math.abs(deltaX) > Math.abs(deltaY) * 0.7) {
            if (deltaX < 0) {
                nextSlide();
            } else {
                prevSlide();
            }
        } else if (Math.abs(deltaX) < 15 && Math.abs(deltaY) < 15 && deltaTime < 450) {
            // Clean tap on phone screen: tap to advance!
            nextSlide();
        }
    }, { passive: true });

    // Desktop mouse drag & click / tap to swipe
    let mouseStartX = 0;
    let mouseStartY = 0;
    let mouseStartTime = 0;
    let isMouseDown = false;

    showcasePanel.addEventListener("mousedown", (e) => {
        if (Date.now() - lastTouchTime < 600) return;
        if (e.target.closest(".dots-container") || e.target.closest("a") || e.target.closest("button")) return;
        isMouseDown = true;
        mouseStartX = e.clientX;
        mouseStartY = e.clientY;
        mouseStartTime = Date.now();
    });

    window.addEventListener("mouseup", (e) => {
        if (!isMouseDown) return;
        isMouseDown = false;
        if (Date.now() - lastTouchTime < 600) return;
        const deltaX = e.clientX - mouseStartX;
        const deltaY = e.clientY - mouseStartY;
        const deltaTime = Date.now() - mouseStartTime;

        if (Math.abs(deltaX) > 35 && Math.abs(deltaX) > Math.abs(deltaY) * 0.7) {
            if (deltaX < 0) {
                nextSlide();
            } else {
                prevSlide();
            }
        } else if (Math.abs(deltaX) < 12 && Math.abs(deltaY) < 12 && deltaTime < 500) {
            nextSlide();
        }
    });
}

function initAuthPhotoSheet() {
    const handle = document.querySelector('.auth-sheet-handle');
    const photos = document.getElementById(handle?.getAttribute('aria-controls'));
    if (!handle || !photos) return;

    let drag = null;
    let dragged = false;

    function setExpanded(expanded) {
        photos.classList.toggle('is-expanded', expanded);
        handle.setAttribute('aria-expanded', String(expanded));
        handle.setAttribute('aria-label', expanded ? 'Collapse property photos' : 'Expand property photos');
    }

    function finishDrag(event) {
        if (!drag || drag.id !== event.pointerId) return;
        const distance = event.clientY - drag.y;
        if (event.type === 'pointerup' && Math.abs(distance) >= 24) {
            dragged = true;
            setExpanded(distance > 0);
        }
        drag = null;
        photos.classList.remove('is-dragging');
        photos.style.removeProperty('--drag-height');
    }

    handle.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        dragged = false;
        drag = { id: event.pointerId, y: event.clientY, height: photos.offsetHeight };
        handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
        if (!drag || drag.id !== event.pointerId) return;
        const distance = event.clientY - drag.y;
        if (!dragged && Math.abs(distance) < 6) return;
        dragged = true;
        photos.classList.add('is-dragging');
        photos.style.setProperty('--drag-height', (drag.height + distance) + 'px');
    });
    handle.addEventListener('pointerup', finishDrag);
    handle.addEventListener('lostpointercapture', finishDrag);
    handle.addEventListener('click', event => {
        // Pointer release also fires a click. Keyboard activation has no pointer drag.
        if (!dragged || event.detail === 0) setExpanded(!photos.classList.contains('is-expanded'));
    });
    handle.hidden = false;
}

// Initialize on DOM ready
function initCarousel() {
    let savedIndex = 0;
    try {
        const stored = sessionStorage.getItem("auth_slide_index");
        if (stored !== null && !isNaN(parseInt(stored, 10))) {
            const parsed = parseInt(stored, 10);
            if (parsed >= 0 && parsed < totalRealSlides) {
                savedIndex = parsed;
            }
        }
    } catch (err) { }

    trackIndex = savedIndex + 1;
    currentDot = savedIndex;

    const trackEl = document.getElementById("slidesTrack");
    if (trackEl) {
        trackEl.style.transition = "none";
        trackEl.style.transform = `translateX(-${trackIndex * slideStepPercent}%)`;
        void trackEl.offsetHeight; // force reflow
        trackEl.style.transition = "transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)";
    }

    updateDots(savedIndex);
    resetAutoSlide();
    initSwipeAndTap();
    initAuthPhotoSheet();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCarousel);
} else {
    initCarousel();
}


// ==========================================
// 2. PASSWORD TOGGLE (SHOW / HIDE)
// ==========================================

function togglePassword(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;

    const isPassword = input.type === "password";
    input.type = isPassword ? "text" : "password";

    const eyeSvg = isPassword
        ? `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;

    btn.innerHTML = eyeSvg;
}


// ==========================================
// 3. REGISTRATION VALIDATION & STRENGTH METER
// ==========================================

document.addEventListener("DOMContentLoaded", () => {
    const registerForm = document.querySelector("form[action='register.php']") || document.getElementById("registerForm");
    if (registerForm) {
        registerForm.addEventListener("submit", (e) => {
            if (e.defaultPrevented) return;
            const pwd = document.getElementById("password");
            const confirmPwd = document.getElementById("confirm_password");

            if (pwd && confirmPwd && pwd.value !== confirmPwd.value) {
                e.preventDefault();
                if (typeof window.showFeedbackToast === 'function') {
                    window.showFeedbackToast("Passwords do not match! Please check and try again.", "warn");
                } else {
                    alert("Passwords do not match! Please check and try again.");
                }
                confirmPwd.focus();
            }
        });
    }

    const pwd = document.getElementById("password");
    const confirmPwd = document.getElementById("confirm_password");
    const meter = document.getElementById("strengthMeter");
    const label = document.getElementById("strengthLabel");
    const hint = document.getElementById("matchHint");

    if (!pwd || !meter) return;

    const labels = ["Use 8+ characters with letters, numbers & symbols", "Weak", "Fair", "Good", "Strong"];

    function scorePassword(value) {
        if (!value) return 0;
        let score = 0;
        if (value.length >= 8) score++;
        if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score++;
        if (/\d/.test(value)) score++;
        if (/[^A-Za-z0-9]/.test(value)) score++;
        if (value.length < 8) score = Math.min(score, 1);
        return Math.max(score, 1);
    }

    function updateMatch() {
        if (!confirmPwd || !hint) return;
        if (!confirmPwd.value) {
            hint.textContent = "";
            hint.className = "match-hint";
            return;
        }
        const ok = pwd.value === confirmPwd.value;
        hint.textContent = ok ? "Passwords match" : "Passwords do not match";
        hint.className = "match-hint " + (ok ? "ok" : "error");
    }

    pwd.addEventListener("input", () => {
        const level = scorePassword(pwd.value);
        meter.dataset.level = level;
        if (label) label.textContent = labels[level];
        updateMatch();
    });

    if (confirmPwd) {
        confirmPwd.addEventListener("input", updateMatch);
    }
});


// ==========================================
// 4. GOOGLE IDENTITY SERVICES AUTHENTICATION
// ==========================================

(function initGoogleAuthentication() {
    // Google Identity Services rejects raw loopback IPs (127.0.0.1) in Authorized JavaScript origins
    // and requires `http://localhost:<port>`. Normalize 127.0.0.1 -> localhost automatically.
    if (window.location.hostname === "127.0.0.1") {
        window.location.replace(window.location.href.replace("//127.0.0.1", "//localhost"));
        return;
    }

    let preloadedGoogleConfig = null;

    function prefetchGoogleConfig() {
        if (typeof apiGetGoogleConfig === "function") {
            apiGetGoogleConfig()
                .then((cfg) => {
                    if (cfg && cfg.enabled && cfg.client_id) {
                        preloadedGoogleConfig = cfg;
                    }
                })
                .catch(() => { });
        }
    }

    function ensureGoogleIdentitySdk(timeoutMs = 6000) {
        return new Promise((resolve) => {
            if (window.google && window.google.accounts && window.google.accounts.oauth2) {
                resolve(true);
                return;
            }

            let existingScript = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
            if (!existingScript) {
                existingScript = document.createElement("script");
                existingScript.src = "https://accounts.google.com/gsi/client";
                existingScript.async = true;
                existingScript.defer = true;
                document.head.appendChild(existingScript);
            }

            const started = Date.now();
            const poll = setInterval(() => {
                if (window.google && window.google.accounts && window.google.accounts.oauth2) {
                    clearInterval(poll);
                    resolve(true);
                } else if (Date.now() - started >= timeoutMs) {
                    clearInterval(poll);
                    resolve(false);
                }
            }, 120);
        });
    }

    function renderGoogleBanner(anchorBtn, message, variant) {
        let banner = document.getElementById("googleAuthBanner");
        if (!message) {
            if (banner) banner.remove();
            return;
        }
        if (!banner) {
            banner = document.createElement("div");
            banner.id = "googleAuthBanner";
            banner.setAttribute("role", "alert");
            anchorBtn.insertAdjacentElement("afterend", banner);
        }
        banner.className = "google-auth-banner is-" + (variant || "info");
        banner.textContent = message;
    }

    function redirectAuthenticatedGoogleUser(authResult) {
        try {
            sessionStorage.removeItem("urbanscope_register_draft");
        } catch (_) { }

        const queryParams = new URLSearchParams(window.location.search);
        const rawNext = queryParams.get("redirect") || "";
        const safeNext = /^[A-Za-z0-9_\-\/]+\.html([?#][A-Za-z0-9_\-=&%.]*)?$/.test(rawNext) ? rawNext : "index.html";

        const user = (authResult && authResult.data && authResult.data.user) || {};
        const cleanEmail = (user.email || "").toLowerCase().trim();
        const isAdminUser = cleanEmail === "miriamalobren@gmail.com";

        if (isAdminUser) {
            window.location.href = "../admin/dashboard.html";
        } else if (safeNext && safeNext !== "index.html") {
            window.location.href = "../../" + safeNext;
        } else {
            window.location.href = "../../index.html";
        }
    }

    let googleVerificationState = null;
    let googleResendTimer = null;

    function promptGoogleVerificationAndTerms(googleData, triggerBtn) {
        googleVerificationState = {
            email: googleData.email,
            full_name: googleData.full_name,
            avatar_url: googleData.avatar_url,
            google_id: googleData.google_id,
            access_token: googleData.access_token,
            credential: googleData.credential,
            code: "",
            triggerBtn: triggerBtn
        };
        window.__activeGooglePending = googleVerificationState;

        const otpModal = document.getElementById("emailOtpModal");
        if (!otpModal) {
            renderGoogleBanner(triggerBtn, "Verification dialog not found. Please refresh and try again.", "error");
            return;
        }

        const otpTarget = document.getElementById("otpTargetEmail");
        const otpInput = document.getElementById("emailOtpCode");
        const otpMessage = document.getElementById("emailOtpMessage");
        const resendBtn = document.getElementById("resendEmailOtpBtn");
        const resendStatus = document.getElementById("otpResendStatus");

        if (otpTarget) otpTarget.textContent = googleData.email;
        if (otpInput) otpInput.value = "";
        if (otpMessage) {
            otpMessage.textContent = "";
            otpMessage.className = "otp-form-message";
        }

        otpModal.classList.add("open");
        otpModal.setAttribute("aria-hidden", "false");
        document.body.classList.add("otp-modal-open");
        window.setTimeout(() => { if (otpInput) otpInput.focus(); }, 120);

        if (!googleData.otp_already_sent && typeof apiStartRegistrationOtp === "function") {
            const botData = window.UrbanBotGuard ? window.UrbanBotGuard.collect() : {};
            apiStartRegistrationOtp(googleData.email, botData).catch(() => { });
        }

        function startGoogleOtpCountdown() {
            if (googleResendTimer) clearInterval(googleResendTimer);
            let remaining = 60;
            if (resendBtn) resendBtn.disabled = true;
            if (resendStatus) resendStatus.textContent = "You can request another code in " + remaining + " seconds.";
            googleResendTimer = setInterval(() => {
                remaining--;
                if (remaining <= 0) {
                    clearInterval(googleResendTimer);
                    googleResendTimer = null;
                    if (resendBtn) resendBtn.disabled = false;
                    if (resendStatus) resendStatus.textContent = "Didn't receive the code?";
                } else {
                    if (resendStatus) resendStatus.textContent = "You can request another code in " + remaining + " seconds.";
                }
            }, 1000);
        }
        startGoogleOtpCountdown();

        if (resendBtn && !resendBtn.dataset.googleResendBound) {
            resendBtn.dataset.googleResendBound = "true";
            resendBtn.addEventListener("click", async () => {
                if (!window.__activeGooglePending) return;
                resendBtn.disabled = true;
                if (resendStatus) resendStatus.textContent = "Requesting a new code...";
                if (typeof apiStartRegistrationOtp === "function") {
                    const botData = window.UrbanBotGuard ? window.UrbanBotGuard.collect() : {};
                    const res = await apiStartRegistrationOtp(window.__activeGooglePending.email, botData);
                    if (res && res.success) {
                        if (otpMessage) {
                            otpMessage.textContent = "A new 6-digit verification code has been sent. Please check your inbox, Spam, or Junk folder.";
                            otpMessage.className = "otp-form-message is-success";
                        }
                        startGoogleOtpCountdown();
                    } else {
                        if (otpMessage) {
                            otpMessage.textContent = (res && res.error) || "Could not request a new code. Please try again.";
                            otpMessage.className = "otp-form-message is-error";
                        }
                        resendBtn.disabled = false;
                    }
                }
            });
        }
    }

    function initGoogleVerificationModals() {
        const otpModal = document.getElementById("emailOtpModal");
        const otpForm = document.getElementById("emailOtpForm");
        const otpInput = document.getElementById("emailOtpCode");
        const otpMessage = document.getElementById("emailOtpMessage");
        const closeOtpBtn = document.getElementById("closeEmailOtpModal");

        const termsModal = document.getElementById("termsModalOverlay");
        const termsBody = document.getElementById("termsModalBody");
        const termsScrollBar = document.getElementById("termsScrollBar");
        const acceptTermsBtn = document.getElementById("acceptTermsBtn");
        const declineTermsBtn = document.getElementById("declineTermsBtn");
        const closeTermsBtn = document.getElementById("closeTermsModalBtn");
        const termsScrollHintText = document.getElementById("termsScrollHintText");

        function closeOtpDialog() {
            if (!otpModal) return;
            otpModal.classList.remove("open");
            otpModal.setAttribute("aria-hidden", "true");
            document.body.classList.remove("otp-modal-open");
            if (googleResendTimer) {
                clearInterval(googleResendTimer);
                googleResendTimer = null;
            }
        }

        function closeTermsDialog() {
            if (!termsModal) return;
            termsModal.classList.remove("open");
            termsModal.setAttribute("aria-hidden", "true");
            document.body.classList.remove("terms-modal-open");
        }

        if (closeOtpBtn && !closeOtpBtn.dataset.googleBound) {
            closeOtpBtn.dataset.googleBound = "true";
            closeOtpBtn.addEventListener("click", () => {
                closeOtpDialog();
                window.__activeGooglePending = null;
            });
        }

        if (otpModal && !otpModal.dataset.googleBound) {
            otpModal.dataset.googleBound = "true";
            otpModal.addEventListener("click", (e) => {
                if (e.target === otpModal) {
                    closeOtpDialog();
                    window.__activeGooglePending = null;
                }
            });
        }

        if (closeTermsBtn && !closeTermsBtn.dataset.googleBound) {
            closeTermsBtn.dataset.googleBound = "true";
            closeTermsBtn.addEventListener("click", () => {
                closeTermsDialog();
                window.__activeGooglePending = null;
            });
        }

        if (declineTermsBtn && !declineTermsBtn.dataset.googleBound) {
            declineTermsBtn.dataset.googleBound = "true";
            declineTermsBtn.addEventListener("click", () => {
                closeTermsDialog();
                window.__activeGooglePending = null;
            });
        }

        if (termsModal && !termsModal.dataset.googleBound) {
            termsModal.dataset.googleBound = "true";
            termsModal.addEventListener("click", (e) => {
                if (e.target === termsModal) {
                    closeTermsDialog();
                    window.__activeGooglePending = null;
                }
            });
        }

        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                if (otpModal && otpModal.classList.contains("open")) {
                    closeOtpDialog();
                    window.__activeGooglePending = null;
                }
                if (termsModal && termsModal.classList.contains("open")) {
                    closeTermsDialog();
                    window.__activeGooglePending = null;
                }
            }
        });

        if (otpForm && !otpForm.dataset.googleBound) {
            otpForm.dataset.googleBound = "true";
            otpForm.addEventListener("submit", async (e) => {
                if (!window.__activeGooglePending) return;
                e.preventDefault();
                e.stopPropagation();

                const code = (otpInput?.value || "").trim();
                if (!/^[0-9]{6}$/.test(code)) {
                    if (otpMessage) {
                        otpMessage.textContent = "Please enter the 6-digit verification code sent to your Gmail.";
                        otpMessage.className = "otp-form-message is-error";
                    }
                    if (otpInput) otpInput.focus();
                    return;
                }

                const submitBtn = otpForm.querySelector('button[type="submit"]') || document.getElementById("verifyEmailOtpBtn");
                const origBtnHtml = submitBtn ? submitBtn.innerHTML : "Verify &amp; Continue";
                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.textContent = "Verifying code...";
                }
                if (otpMessage) {
                    otpMessage.textContent = "";
                    otpMessage.className = "otp-form-message";
                }

                const email = window.__activeGooglePending.email;
                let checkRes = null;
                try {
                    const validateFn = typeof apiValidateGoogleOtp === "function"
                        ? apiValidateGoogleOtp
                        : (typeof window.apiValidateGoogleOtp === "function" ? window.apiValidateGoogleOtp : null);

                    if (validateFn) {
                        checkRes = await validateFn(email, code);
                    } else {
                        checkRes = { success: true };
                    }
                } catch (err) {
                    console.error("Code validation error:", err);
                    checkRes = { success: false, error: err.message || "Unable to verify code. Please try again." };
                }

                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = origBtnHtml;
                }

                if (!checkRes || !checkRes.success) {
                    if (otpMessage) {
                        otpMessage.textContent = (checkRes && checkRes.error) || "The verification code is incorrect or has expired. Please check your email.";
                        otpMessage.className = "otp-form-message is-error";
                    }
                    if (otpInput) {
                        otpInput.select();
                        otpInput.focus();
                    }
                    return;
                }

                window.__activeGooglePending.code = code;
                closeOtpDialog();

                // Open Terms Modal
                if (!termsModal || !termsBody) return;
                termsModal.classList.add("open");
                termsModal.setAttribute("aria-hidden", "false");
                document.body.classList.add("terms-modal-open");
                termsBody.scrollTop = 0;
                if (termsScrollBar) termsScrollBar.style.width = "0%";
                if (acceptTermsBtn) acceptTermsBtn.disabled = false;
                const scrollHintEl = document.getElementById("termsScrollHint");
                if (scrollHintEl) scrollHintEl.classList.add("is-ready");
                if (termsScrollHintText) {
                    termsScrollHintText.textContent = "Click “I Agree” to confirm and complete registration.";
                }
                window.setTimeout(() => { termsBody.focus({ preventScroll: true }); }, 120);
            }, true);
        }

        function onTermsScroll() {
            if (!window.__activeGooglePending || !termsBody) return;
            const totalScrollable = termsBody.scrollHeight - termsBody.clientHeight;
            const progress = totalScrollable > 0 ? Math.min(100, Math.max(0, (termsBody.scrollTop / totalScrollable) * 100)) : 100;
            if (termsScrollBar) termsScrollBar.style.width = progress + "%";
        }

        if (termsBody && !termsBody.dataset.googleBound) {
            termsBody.dataset.googleBound = "true";
            termsBody.addEventListener("scroll", onTermsScroll, { passive: true });
        }

        if (acceptTermsBtn && !acceptTermsBtn.dataset.googleBound) {
            acceptTermsBtn.dataset.googleBound = "true";
            acceptTermsBtn.addEventListener("click", async (e) => {
                if (!window.__activeGooglePending) return;
                e.preventDefault();
                e.stopPropagation();

                if (acceptTermsBtn.disabled) return;

                const origHtml = acceptTermsBtn.innerHTML;
                acceptTermsBtn.disabled = true;
                const span = acceptTermsBtn.querySelector("span");
                if (span) span.textContent = "Completing registration...";

                const pending = window.__activeGooglePending;
                let verifyRes = null;
                try {
                    const verifyFn = typeof apiVerifyGoogleRegistration === 'function'
                        ? apiVerifyGoogleRegistration
                        : (typeof window.apiVerifyGoogleRegistration === 'function' ? window.apiVerifyGoogleRegistration : null);

                    if (!verifyFn) {
                        throw new Error('Registration verification service is temporarily unavailable. Please try again.');
                    }

                    const botData = window.UrbanBotGuard ? window.UrbanBotGuard.collect() : {};
                    verifyRes = await verifyFn({
                        email: pending.email,
                        code: pending.code,
                        terms_accepted: true,
                        access_token: pending.access_token,
                        credential: pending.credential,
                        full_name: pending.full_name,
                        avatar_url: pending.avatar_url,
                        google_id: pending.google_id,
                        ...botData
                    });
                } catch (err) {
                    console.error('Google registration verification error:', err);
                    verifyRes = { success: false, error: err.message || 'Registration verification failed. Please try again.' };
                }

                if (verifyRes && verifyRes.success) {
                    closeTermsDialog();
                    window.__activeGooglePending = null;

                    const user = verifyRes.data?.user || {};
                    const email = String(user.email || '').toLowerCase().trim();
                    if (email === 'miriamalobren@gmail.com' && !verifyRes.data?.admin_session_ready) {
                        const adminSessionFn = typeof apiCreateHostedAdminSession === 'function'
                            ? apiCreateHostedAdminSession
                            : (typeof window.apiCreateHostedAdminSession === 'function' ? window.apiCreateHostedAdminSession : null);
                        if (adminSessionFn) {
                            try {
                                await adminSessionFn({ access_token: pending.access_token });
                            } catch (adminErr) {
                                console.warn('Hosted admin session notice:', adminErr);
                            }
                        }
                    }
                    try {
                        redirectAuthenticatedGoogleUser(verifyRes);
                    } catch (navErr) {
                        console.error('Redirect failed, falling back to window.location.href:', navErr);
                        window.location.href = verifyRes.data?.redirect_url || '../../index.html';
                    }
                } else {
                    acceptTermsBtn.disabled = false;
                    acceptTermsBtn.innerHTML = origHtml;
                    closeTermsDialog();

                    if (otpModal) {
                        otpModal.classList.add("open");
                        otpModal.setAttribute("aria-hidden", "false");
                        document.body.classList.add("otp-modal-open");
                    }
                    if (otpMessage) {
                        otpMessage.textContent = (verifyRes && verifyRes.error) || "The verification code is incorrect or has expired. Please check your email.";
                        otpMessage.className = "otp-form-message is-error";
                    }
                    if (otpInput) {
                        otpInput.value = "";
                        otpInput.focus();
                    }
                }
            }, true);
        }
    }

    function attachGoogleButton(btn) {
        if (!btn || btn.dataset.googleBound === "true") return;
        btn.dataset.googleBound = "true";

        const labelSpan = btn.querySelector("span");
        const defaultLabel = labelSpan ? labelSpan.textContent : "Continue with Google";

        function setLoadingState(loading, text) {
            btn.disabled = loading;
            btn.classList.toggle("is-loading", loading);
            if (labelSpan) labelSpan.textContent = text || defaultLabel;
        }

        function launchGoogleTokenPopup(clientId) {
            const tokenClient = window.google.accounts.oauth2.initTokenClient({
                client_id: clientId,
                scope: "openid email profile",
                callback: async (tokenResponse) => {
                    if (!tokenResponse || tokenResponse.error) {
                        setLoadingState(false);
                        if (tokenResponse && tokenResponse.error &&
                            tokenResponse.error !== "popup_closed_by_user" &&
                            tokenResponse.error !== "access_denied") {
                            renderGoogleBanner(
                                btn,
                                "Google sign-in error: " + (tokenResponse.error_description || tokenResponse.error),
                                "error"
                            );
                        }
                        return;
                    }

                    if (!tokenResponse.access_token) {
                        setLoadingState(false);
                        return;
                    }

                    setLoadingState(true, "Verifying Google Account...");
                    const botData = window.UrbanBotGuard ? window.UrbanBotGuard.collect() : {};
                    const res = await apiSignInWithGoogle({ access_token: tokenResponse.access_token, ...botData });
                    if (res && res.requires_verification) {
                        setLoadingState(false);
                        promptGoogleVerificationAndTerms({
                            email: res.email,
                            full_name: res.full_name,
                            avatar_url: res.avatar_url,
                            google_id: res.google_id,
                            access_token: tokenResponse.access_token,
                            credential: tokenResponse.credential || null,
                            otp_already_sent: res.otp_sent !== false
                        }, btn);
                        return;
                    }
                    if (res && res.success) {
                        const user = res.data?.user || {};
                        const email = String(user.email || '').toLowerCase().trim();
                        if (email === 'miriamalobren@gmail.com' && !res.data?.admin_session_ready) {
                            if (typeof apiCreateHostedAdminSession !== 'function') {
                                setLoadingState(false);
                                renderGoogleBanner(btn, 'Admin session service is unavailable. Please try again later.', 'error');
                                return;
                            }
                            const hostedSession = await apiCreateHostedAdminSession({ access_token: tokenResponse.access_token });
                            if (!hostedSession.success) {
                                setLoadingState(false);
                                renderGoogleBanner(btn, hostedSession.error || 'Unable to secure this admin session.', 'error');
                                return;
                            }
                        }
                        setLoadingState(true, "Signed in! Redirecting...");
                        redirectAuthenticatedGoogleUser(res);
                    } else {
                        setLoadingState(false);
                        renderGoogleBanner(
                            btn,
                            (res && res.error) || "Google authentication failed. Please try again.",
                            "error"
                        );
                    }
                },
                error_callback: (err) => {
                    setLoadingState(false);
                    if (err && err.type === "popup_failed_to_open") {
                        renderGoogleBanner(
                            btn,
                            "Google sign-in popup was blocked. Please allow popups for this site and try again.",
                            "error"
                        );
                    }
                }
            });

            tokenClient.requestAccessToken({ prompt: "select_account" });
        }

        btn.addEventListener("click", async () => {
            renderGoogleBanner(btn, "");
            setLoadingState(true, "Connecting to Google...");

            // Fast synchronous path when config & GIS SDK are already preloaded (prevents popup blockers)
            if (
                preloadedGoogleConfig &&
                preloadedGoogleConfig.enabled &&
                preloadedGoogleConfig.client_id &&
                window.google &&
                window.google.accounts &&
                window.google.accounts.oauth2
            ) {
                launchGoogleTokenPopup(preloadedGoogleConfig.client_id);
                return;
            }

            // Async fallback (re-checks .env config on the fly & waits for GIS SDK if still loading)
            const cfg = (typeof apiGetGoogleConfig === "function")
                ? await apiGetGoogleConfig()
                : { enabled: false, client_id: "" };

            if (!cfg || !cfg.enabled || !cfg.client_id) {
                setLoadingState(false);
                renderGoogleBanner(
                    btn,
                    "Google Sign-In setup required: add your GOOGLE_CLIENT_ID in the .env file (see .env.example) to enable Google authentication.",
                    "setup"
                );
                return;
            }

            preloadedGoogleConfig = cfg;
            const sdkReady = await ensureGoogleIdentitySdk();
            if (!sdkReady) {
                setLoadingState(false);
                renderGoogleBanner(
                    btn,
                    "Unable to reach Google Identity Services. Please check your internet connection or disable script blockers.",
                    "error"
                );
                return;
            }

            launchGoogleTokenPopup(cfg.client_id);
        });
    }

    function setup() {
        prefetchGoogleConfig();
        initGoogleVerificationModals();
        window.promptGoogleVerificationAndTerms = promptGoogleVerificationAndTerms;
        document.querySelectorAll(".btn-google").forEach(attachGoogleButton);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", setup);
    } else {
        setup();
    }
})();

// ==========================================
// 5. SHARED BOT DEFENSE & OPTIONAL TURNSTILE GUARD
// ==========================================
(function initUrbanBotGuard() {
    const pageLoadedAt = Date.now();
    const formTimestamps = new Map();
    let configPromise = null;
    let turnstileSdkPromise = null;

    function getSiteConfig() {
        if (!configPromise) {
            configPromise = (typeof apiGetGoogleConfig === "function")
                ? apiGetGoogleConfig().catch(() => ({}))
                : Promise.resolve({});
        }
        return configPromise;
    }

    function ensureTurnstileSdk(timeoutMs = 7000) {
        if (window.turnstile && typeof window.turnstile.render === "function") {
            return Promise.resolve(true);
        }
        if (turnstileSdkPromise) return turnstileSdkPromise;
        turnstileSdkPromise = new Promise((resolve) => {
            let script = document.querySelector('script[src*="challenges.cloudflare.com/turnstile"]');
            if (!script) {
                script = document.createElement("script");
                script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
                script.async = true;
                script.defer = true;
                document.head.appendChild(script);
            }
            const started = Date.now();
            const timer = setInterval(() => {
                if (window.turnstile && typeof window.turnstile.render === "function") {
                    clearInterval(timer);
                    resolve(true);
                } else if (Date.now() - started >= timeoutMs) {
                    clearInterval(timer);
                    resolve(false);
                }
            }, 120);
        });
        return turnstileSdkPromise;
    }

    async function renderTurnstileIfEnabled(turnstileId) {
        if (!turnstileId) return;
        const container = document.getElementById(turnstileId);
        if (!container || container.dataset.turnstileInit === "1") return;
        const cfg = await getSiteConfig();
        const siteKey = cfg && cfg.turnstile_site_key ? String(cfg.turnstile_site_key).trim() : "";
        if (!siteKey) return;

        container.dataset.turnstileInit = "1";
        container.hidden = false;
        const ready = await ensureTurnstileSdk();
        if (!ready || !window.turnstile) return;

        const widgetId = window.turnstile.render(container, {
            sitekey: siteKey,
            callback: (token) => {
                container.dataset.turnstileToken = token || "";
            },
            "expired-callback": () => {
                container.dataset.turnstileToken = "";
            },
            "error-callback": () => {
                container.dataset.turnstileToken = "";
            }
        });
        container.dataset.widgetId = String(widgetId);
    }

    window.UrbanBotGuard = {
        init(formId, turnstileId) {
            if (formId && !formTimestamps.has(formId)) {
                formTimestamps.set(formId, Date.now());
            }
            if (turnstileId) {
                renderTurnstileIfEnabled(turnstileId).catch(() => { });
            }
        },
        collect(formId, turnstileId) {
            const form = formId ? document.getElementById(formId) : null;
            const hpInput = form
                ? form.querySelector('input[name="company_website"], input[name="companyWebsite"]')
                : document.querySelector('input[name="company_website"], input[name="companyWebsite"]');
            const container = turnstileId ? document.getElementById(turnstileId) : null;
            const cfInput = form
                ? form.querySelector('input[name="cf-turnstile-response"]')
                : document.querySelector('input[name="cf-turnstile-response"]');
            const _hp = hpInput ? String(hpInput.value || "") : "";
            const _ft = (formId && formTimestamps.get(formId)) || pageLoadedAt;
            const turnstileToken = (container && container.dataset.turnstileToken) || (cfInput && cfInput.value) || "";
            return {
                _hp,
                company_website: _hp,
                _ft,
                ft: _ft,
                turnstileToken,
                turnstile_token: turnstileToken
            };
        },
        reset(turnstileId) {
            if (!turnstileId) return;
            const container = document.getElementById(turnstileId);
            if (!container) return;
            container.dataset.turnstileToken = "";
            if (window.turnstile && container.dataset.widgetId) {
                try {
                    window.turnstile.reset(container.dataset.widgetId);
                } catch (_) { }
            }
        }
    };
})();
