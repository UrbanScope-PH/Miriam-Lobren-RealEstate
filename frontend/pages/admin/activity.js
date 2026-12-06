(function () {
    "use strict";

    let currentLogs = [];
    let currentStats = { total: 0, filtered: 0, today: 0, week: 0, by_category: {} };
    let totalMatching = 0;
    let currentLimit = 100;
    let activeCategory = "all";
    let searchQuery = "";
    let dateFrom = "";
    let dateTo = "";
    let lastLoadError = "";
    let searchDebounceTimer = null;

    let modalPreviousFocus = null;

    function esc(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function parseUtcTimestamp(raw) {
        if (!raw) return null;
        let text = String(raw).trim();
        if (!text) return null;
        if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) {
            text = text.replace(" ", "T") + "Z";
        }
        const dt = new Date(text);
        return Number.isNaN(dt.getTime()) ? null : dt;
    }

    function formatExactDateTime(raw) {
        const dt = parseUtcTimestamp(raw);
        if (!dt) return { dateStr: "Unknown date", relativeStr: "" };
        const dateStr = dt.toLocaleString("en-PH", {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
            hour12: true
        });
        const diffSec = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 1000));
        let relativeStr = "Just now";
        if (diffSec >= 86400) {
            const days = Math.floor(diffSec / 86400);
            relativeStr = `${days} day${days === 1 ? "" : "s"} ago`;
        } else if (diffSec >= 3600) {
            const hrs = Math.floor(diffSec / 3600);
            relativeStr = `${hrs} hr${hrs === 1 ? "" : "s"} ago`;
        } else if (diffSec >= 60) {
            const mins = Math.floor(diffSec / 60);
            relativeStr = `${mins} min${mins === 1 ? "" : "s"} ago`;
        }
        return { dateStr, relativeStr };
    }

    const CATEGORY_META = {
        properties: {
            label: "Properties",
            cls: "cat-properties",
            icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>'
        },
        inquiries: {
            label: "Inquiries",
            cls: "cat-inquiries",
            icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"></rect><polyline points="22,6 12,13 2,6"></polyline></svg>'
        },
        accounts: {
            label: "Accounts",
            cls: "cat-accounts",
            icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>'
        },
        profile: {
            label: "Profile",
            cls: "cat-profile",
            icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="8" r="4"></circle><path d="M5 21v-2a7 7 0 0 1 14 0v2"></path></svg>'
        },
        auth: {
            label: "Sign-In / Out",
            cls: "cat-auth",
            icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>'
        }
    };

    function renderCategoryBadge(category) {
        const key = String(category || "general").toLowerCase();
        const meta = CATEGORY_META[key] || {
            label: "General",
            cls: "cat-auth",
            icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle></svg>'
        };
        return `<span class="activity-cat-badge ${meta.cls}">${meta.icon}<span>${esc(meta.label)}</span></span>`;
    }

    function updateStatsStrip() {
        const byCat = currentStats.by_category || {};
        const totalEl = document.getElementById("statTotalEvents");
        const todayEl = document.getElementById("statTodayEvents");
        const propEl = document.getElementById("statPropertyEvents");
        const inqEl = document.getElementById("statInquiryEvents");
        const acctEl = document.getElementById("statAccountAuthEvents");

        if (totalEl) totalEl.textContent = String(currentStats.total || 0);
        if (todayEl) todayEl.textContent = String(currentStats.today || 0);
        if (propEl) propEl.textContent = String(byCat.properties || 0);
        if (inqEl) inqEl.textContent = String(byCat.inquiries || 0);
        if (acctEl) acctEl.textContent = String((byCat.accounts || 0) + (byCat.profile || 0) + (byCat.auth || 0));
    }

    function updateResetVisibility() {
        const resetBtn = document.getElementById("resetFiltersBtn");
        if (!resetBtn) return;
        const hasFilters = Boolean(searchQuery || activeCategory !== "all" || dateFrom || dateTo);
        resetBtn.hidden = !hasFilters;
    }

    function renderActivityLogs() {
        const tbody = document.getElementById("activityTableBody");
        const mobileList = document.getElementById("activityMobileList");
        const countBadge = document.getElementById("activityCountBadge");
        const filterHint = document.getElementById("activityFilterHint");
        const footerBar = document.getElementById("activityFooterBar");
        const showingLabel = document.getElementById("activityShowingLabel");
        const loadMoreBtn = document.getElementById("loadMoreLogsBtn");

        if (countBadge) {
            countBadge.textContent = `${totalMatching} event${totalMatching === 1 ? "" : "s"}`;
        }
        if (filterHint) {
            const parts = [];
            if (activeCategory !== "all") {
                parts.push(CATEGORY_META[activeCategory]?.label || activeCategory);
            }
            if (dateFrom || dateTo) {
                parts.push(`${dateFrom || "Start"} to ${dateTo || "Today"}`);
            }
            if (searchQuery) {
                parts.push(`matching "${searchQuery}"`);
            }
            filterHint.textContent = parts.length ? `Filtered: ${parts.join(" · ")}` : "Showing latest events first";
        }

        if (!currentLogs.length) {
            const emptyHeading = lastLoadError
                ? "Unable to load activity log"
                : "No activity entries found";
            const emptySub = lastLoadError
                ? lastLoadError
                : ((searchQuery || activeCategory !== "all" || dateFrom || dateTo)
                    ? "Try clearing your search or date range filters."
                    : "Admin actions across properties, inquiries, accounts, profile, and sign-ins will appear here automatically.");
            if (tbody) {
                tbody.innerHTML = `
                    <tr class="activity-empty-row">
                        <td colspan="6">
                            <div class="activity-empty">
                                <strong>${esc(emptyHeading)}</strong>
                                <span>${esc(emptySub)}</span>
                            </div>
                        </td>
                    </tr>
                `;
            }
            if (mobileList) {
                mobileList.innerHTML = `
                    <div class="activity-empty">
                        <strong>${esc(emptyHeading)}</strong>
                        <span>${esc(emptySub)}</span>
                    </div>
                `;
            }
            if (footerBar) footerBar.hidden = true;
            return;
        }

        if (tbody) {
            tbody.innerHTML = currentLogs.map((log, idx) => {
                const { dateStr, relativeStr } = formatExactDateTime(log.created_at);
                const targetDisplay = log.target_label || (log.target_id ? `#${log.target_id}` : "—");
                return `
                    <tr>
                        <td>
                            <div class="activity-time-cell">
                                <strong>${esc(dateStr)}</strong>
                                <span>${esc(relativeStr)}</span>
                            </div>
                        </td>
                        <td>${renderCategoryBadge(log.category)}</td>
                        <td class="activity-action-title">${esc(log.action_label || log.action)}</td>
                        <td class="activity-target-cell">${esc(targetDisplay)}</td>
                        <td class="activity-summary-cell">${esc(log.summary || "—")}</td>
                        <td>
                            <button type="button" class="inspect-btn" data-log-index="${idx}">
                                <span>Details</span>
                            </button>
                        </td>
                    </tr>
                `;
            }).join("");
        }

        if (mobileList) {
            mobileList.innerHTML = currentLogs.map((log, idx) => {
                const { dateStr, relativeStr } = formatExactDateTime(log.created_at);
                const targetDisplay = log.target_label || (log.target_id ? `#${log.target_id}` : "—");
                return `
                    <article class="activity-mobile-card">
                        <div class="activity-mobile-head">
                            <div>
                                <div class="activity-mobile-title">${esc(log.action_label || log.action)}</div>
                                <div class="activity-mobile-meta">${esc(dateStr)} · ${esc(relativeStr)}</div>
                            </div>
                            ${renderCategoryBadge(log.category)}
                        </div>
                        <div class="activity-mobile-target">${esc(targetDisplay)}</div>
                        <p class="activity-mobile-summary">${esc(log.summary || "—")}</p>
                        <div class="activity-mobile-foot">
                            <span class="activity-mobile-meta">${esc(log.actor_name || log.actor_email || "Miriam Lobren")}</span>
                            <button type="button" class="inspect-btn" data-log-index="${idx}">Details</button>
                        </div>
                    </article>
                `;
            }).join("");
        }

        if (footerBar && showingLabel && loadMoreBtn) {
            footerBar.hidden = false;
            showingLabel.textContent = `Showing ${currentLogs.length} of ${totalMatching} matching event${totalMatching === 1 ? "" : "s"}`;
            loadMoreBtn.hidden = currentLogs.length >= totalMatching;
        }
    }

    async function fetchAndRenderLogs(forceRefresh = false) {
        updateResetVisibility();
        if (typeof window.apiGetAdminActivityLogs !== "function") {
            currentLogs = [];
            totalMatching = 0;
            renderActivityLogs();
            return;
        }

        const result = await window.apiGetAdminActivityLogs({
            category: activeCategory,
            search: searchQuery,
            dateFrom,
            dateTo,
            limit: currentLimit,
            forceRefresh
        });

        const notice = document.getElementById("activityMigrationNotice");
        if (!result) {
            if (notice) notice.hidden = true;
            lastLoadError = "Please ensure the backend server is running and you are signed in as administrator, then click Refresh.";
            currentLogs = [];
            totalMatching = 0;
            updateStatsStrip();
            renderActivityLogs();
            if (typeof window.showFeedbackToast === "function") {
                window.showFeedbackToast("Unable to load activity log. Please verify your admin session.", "error");
            }
            return;
        }

        lastLoadError = "";
        if (notice) {
            notice.hidden = !result.migration_pending;
        }
        currentLogs = Array.isArray(result.logs) ? result.logs : [];
        totalMatching = Number.isFinite(Number(result.total)) ? Number(result.total) : currentLogs.length;
        currentStats = result.stats || { total: currentLogs.length, filtered: totalMatching, today: 0, week: 0, by_category: {} };

        updateStatsStrip();
        renderActivityLogs();
    }

    function openActivityDetailModal(log, triggerBtn) {
        const modal = document.getElementById("activityDetailModal");
        const content = document.getElementById("activityModalContent");
        if (!modal || !content || !log) return;

        modalPreviousFocus = triggerBtn || document.activeElement;
        const { dateStr, relativeStr } = formatExactDateTime(log.created_at);
        const details = (log.details && typeof log.details === "object") ? log.details : {};
        const changes = Array.isArray(details.changes) ? details.changes : [];

        const extraEntries = Object.entries(details).filter(([k]) => k !== "changes");
        let changesHtml = "";
        if (changes.length > 0) {
            changesHtml = `
                <h4 class="detail-changes-title">Field Changes</h4>
                <table class="detail-changes-table">
                    <thead>
                        <tr><th>Field</th><th>Before</th><th>After</th></tr>
                    </thead>
                    <tbody>
                        ${changes.map((c) => `
                            <tr>
                                <td><strong>${esc(c.label || c.field)}</strong></td>
                                <td class="detail-changes-from">${esc(c.from)}</td>
                                <td class="detail-changes-to">${esc(c.to)}</td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            `;
        } else if (extraEntries.length > 0) {
            changesHtml = `
                <h4 class="detail-changes-title">Recorded Metadata</h4>
                <table class="detail-changes-table">
                    <thead>
                        <tr><th>Attribute</th><th>Value</th></tr>
                    </thead>
                    <tbody>
                        ${extraEntries.map(([k, v]) => `
                            <tr>
                                <td><strong>${esc(k.replace(/_/g, " "))}</strong></td>
                                <td>${esc(typeof v === "object" ? JSON.stringify(v) : String(v))}</td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            `;
        }

        content.innerHTML = `
            <div class="detail-summary-box">
                ${renderCategoryBadge(log.category)}
                <p>${esc(log.summary || log.action_label || log.action)}</p>
            </div>
            <div class="detail-meta-grid">
                <div class="detail-meta-item">
                    <label>Action</label>
                    <span>${esc(log.action_label || log.action)}</span>
                </div>
                <div class="detail-meta-item">
                    <label>Date &amp; Time</label>
                    <span>${esc(dateStr)}${relativeStr ? ` (${esc(relativeStr)})` : ""}</span>
                </div>
                <div class="detail-meta-item">
                    <label>Administrator</label>
                    <span>${esc(log.actor_name || "Miriam Lobren")} (${esc(log.actor_email || "miriamalobren@gmail.com")})</span>
                </div>
                <div class="detail-meta-item">
                    <label>Target</label>
                    <span>${esc(log.target_label || "—")}${log.target_id ? ` (ID: ${esc(log.target_id)})` : ""}</span>
                </div>
                ${log.ip_address ? `
                <div class="detail-meta-item">
                    <label>Client IP</label>
                    <span>${esc(log.ip_address)}</span>
                </div>` : ""}
            </div>
            ${changesHtml}
        `;

        modal.hidden = false;
        modal.classList.add("open");
        const closeBtn = document.getElementById("closeActivityModalBtn");
        if (closeBtn) closeBtn.focus();
    }

    function closeActivityDetailModal() {
        const modal = document.getElementById("activityDetailModal");
        if (!modal) return;
        modal.classList.remove("open");
        modal.hidden = true;
        if (modalPreviousFocus && typeof modalPreviousFocus.focus === "function") {
            modalPreviousFocus.focus();
        }
        modalPreviousFocus = null;
    }

    function escapeCsvCell(val) {
        let str = String(val ?? "");
        if (/^[=+\-@\t\r]/.test(str)) {
            str = "'" + str;
        }
        return `"${str.replace(/"/g, '""')}"`;
    }

    async function handleExportCsv() {
        const exportBtn = document.getElementById("exportCsvBtn");
        if (exportBtn) exportBtn.disabled = true;
        try {
            let rowsToExport = currentLogs;
            if (totalMatching > currentLogs.length && typeof window.apiGetAdminActivityLogs === "function") {
                const full = await window.apiGetAdminActivityLogs({
                    category: activeCategory,
                    search: searchQuery,
                    dateFrom,
                    dateTo,
                    limit: 1000,
                    forceRefresh: true
                });
                if (full && Array.isArray(full.logs)) {
                    rowsToExport = full.logs;
                }
            }

            if (!rowsToExport.length) {
                if (typeof window.showFeedbackToast === "function") {
                    window.showFeedbackToast("No matching activity events to export.", "info");
                }
                return;
            }

            const header = ["Timestamp (Local)", "Timestamp (UTC)", "Category", "Action", "Target", "Summary", "Administrator", "Email", "IP Address"];
            const lines = [header.map(escapeCsvCell).join(",")];
            rowsToExport.forEach((log) => {
                const { dateStr } = formatExactDateTime(log.created_at);
                lines.push([
                    dateStr,
                    log.created_at || "",
                    CATEGORY_META[log.category]?.label || log.category || "",
                    log.action_label || log.action || "",
                    log.target_label || (log.target_id ? `#${log.target_id}` : ""),
                    log.summary || "",
                    log.actor_name || "Miriam Lobren",
                    log.actor_email || "",
                    log.ip_address || ""
                ].map(escapeCsvCell).join(","));
            });

            const csvContent = "\uFEFF" + lines.join("\r\n");
            const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            const todayStamp = new Date().toISOString().slice(0, 10);
            anchor.href = url;
            anchor.download = `urbanscope-activity-report-${todayStamp}.csv`;
            document.body.appendChild(anchor);
            anchor.click();
            document.body.removeChild(anchor);
            URL.revokeObjectURL(url);

            if (typeof window.showFeedbackToast === "function") {
                window.showFeedbackToast(`Exported ${rowsToExport.length} activity record${rowsToExport.length === 1 ? "" : "s"} to CSV.`, "success");
            }
        } finally {
            if (exportBtn) exportBtn.disabled = false;
        }
    }

    function handlePrintReport() {
        const metaEl = document.getElementById("printReportMeta");
        if (metaEl) {
            const generatedAt = new Date().toLocaleString("en-PH", {
                month: "short",
                day: "numeric",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
                hour12: true
            });
            const catLabel = activeCategory === "all" ? "All Categories" : (CATEGORY_META[activeCategory]?.label || activeCategory);
            const rangeLabel = (dateFrom || dateTo) ? `${dateFrom || "Beginning"} to ${dateTo || "Now"}` : "All Dates";
            metaEl.innerHTML = [
                `Generated: ${esc(generatedAt)}`,
                `Category: ${esc(catLabel)} · Range: ${esc(rangeLabel)}`,
                `Entries Listed: ${esc(String(currentLogs.length))} of ${esc(String(totalMatching))}`
            ].join("<br>");
        }
        window.print();
    }

    document.addEventListener("DOMContentLoaded", () => {
        const searchInput = document.getElementById("activitySearchInput");
        const dateFromInput = document.getElementById("activityDateFrom");
        const dateToInput = document.getElementById("activityDateTo");
        const resetBtn = document.getElementById("resetFiltersBtn");
        const categoryTabs = document.getElementById("categoryTabs");
        const refreshBtn = document.getElementById("refreshActivityBtn");
        const exportBtn = document.getElementById("exportCsvBtn");
        const printBtn = document.getElementById("printReportBtn");
        const loadMoreBtn = document.getElementById("loadMoreLogsBtn");
        const modal = document.getElementById("activityDetailModal");
        const closeModalBtn = document.getElementById("closeActivityModalBtn");

        if (searchInput) {
            searchInput.addEventListener("input", () => {
                searchQuery = searchInput.value.trim();
                clearTimeout(searchDebounceTimer);
                searchDebounceTimer = setTimeout(() => {
                    currentLimit = 100;
                    fetchAndRenderLogs(false);
                }, 220);
            });
        }

        if (dateFromInput) {
            dateFromInput.addEventListener("change", () => {
                dateFrom = dateFromInput.value;
                currentLimit = 100;
                fetchAndRenderLogs(false);
            });
        }

        if (dateToInput) {
            dateToInput.addEventListener("change", () => {
                dateTo = dateToInput.value;
                currentLimit = 100;
                fetchAndRenderLogs(false);
            });
        }

        if (categoryTabs) {
            categoryTabs.addEventListener("click", (ev) => {
                const btn = ev.target.closest(".status-tab-btn");
                if (!btn) return;
                activeCategory = btn.dataset.category || "all";
                categoryTabs.querySelectorAll(".status-tab-btn").forEach((el) => {
                    el.classList.toggle("active", el === btn);
                });
                currentLimit = 100;
                fetchAndRenderLogs(false);
            });
        }

        if (resetBtn) {
            resetBtn.addEventListener("click", () => {
                activeCategory = "all";
                searchQuery = "";
                dateFrom = "";
                dateTo = "";
                currentLimit = 100;
                if (searchInput) searchInput.value = "";
                if (dateFromInput) dateFromInput.value = "";
                if (dateToInput) dateToInput.value = "";
                if (categoryTabs) {
                    categoryTabs.querySelectorAll(".status-tab-btn").forEach((el) => {
                        el.classList.toggle("active", (el.dataset.category || "all") === "all");
                    });
                }
                fetchAndRenderLogs(true);
            });
        }

        if (refreshBtn) {
            refreshBtn.addEventListener("click", async () => {
                refreshBtn.disabled = true;
                try {
                    await fetchAndRenderLogs(true);
                    if (typeof window.showFeedbackToast === "function") {
                        window.showFeedbackToast("Activity log refreshed.", "success");
                    }
                } finally {
                    refreshBtn.disabled = false;
                }
            });
        }

        if (exportBtn) {
            exportBtn.addEventListener("click", handleExportCsv);
        }

        if (printBtn) {
            printBtn.addEventListener("click", handlePrintReport);
        }

        if (loadMoreBtn) {
            loadMoreBtn.addEventListener("click", () => {
                currentLimit = Math.min(currentLimit + 100, 1000);
                fetchAndRenderLogs(false);
            });
        }

        document.addEventListener("click", (ev) => {
            const btn = ev.target.closest(".inspect-btn[data-log-index]");
            if (!btn) return;
            const idx = Number(btn.dataset.logIndex);
            if (Number.isInteger(idx) && currentLogs[idx]) {
                openActivityDetailModal(currentLogs[idx], btn);
            }
        });

        if (closeModalBtn) {
            closeModalBtn.addEventListener("click", closeActivityDetailModal);
        }

        if (modal) {
            modal.addEventListener("click", (ev) => {
                if (ev.target === modal) closeActivityDetailModal();
            });
            document.addEventListener("keydown", (ev) => {
                if (ev.key === "Escape" && !modal.hidden) {
                    closeActivityDetailModal();
                }
            });
        }

        fetchAndRenderLogs(true);

        document.querySelectorAll(".profile-signout, .logout-link").forEach((el) => {
            el.addEventListener("click", () => {
                try {
                    localStorage.removeItem("adminToken");
                    localStorage.removeItem("adminUser");
                    localStorage.removeItem("supabase_token");
                    localStorage.removeItem("urbanscope_jwt_token");
                    localStorage.removeItem("urbanscope_user");
                } catch (_) {}
                if (typeof window.apiSignOut === "function") {
                    window.apiSignOut();
                }
            });
        });
    });
})();
