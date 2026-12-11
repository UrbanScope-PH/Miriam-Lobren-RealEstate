/**
 * UrbanScope - Client Inquiry History Controller
 * Handles loading, filtering, real-time searching, modifying, cancelling,
 * and deleting a client's submitted inquiries.
 */

(function () {
    let currentUser = null;
    let allInquiries = [];
    let isHistoryLoading = false;
    let currentFilter = 'all';
    let searchQuery = '';
    const prevInquiryStatuses = new Map();

    // DOM Elements
    const inquiriesListEl = document.getElementById('inquiriesList');
    const emptyStateEl = document.getElementById('emptyState');
    const searchInputEl = document.getElementById('searchInquiriesInput');
    const filterTabs = document.querySelectorAll('.filter-tab');

    const statTotalEl = document.getElementById('statTotal');
    const statUnderReviewEl = document.getElementById('statUnderReview');
    const statApprovedEl = document.getElementById('statApproved') || document.getElementById('statScheduled');
    const statScheduledEl = document.getElementById('statScheduled');
    const statCancelledEl = document.getElementById('statCancelled');

    // Modals
    const modifyModal = document.getElementById('modifyModal');
    const cancelModal = document.getElementById('cancelModal');
    const deleteModal = document.getElementById('deleteModal');
    const toastNotice = document.getElementById('toastNotice');
    const toastMessage = document.getElementById('toastMessage');

    function isInquiryUnderReview(status) {
        const s = String(status || 'Under Review').toLowerCase().trim();
        return s === 'under review' || s === 'pending' || !s;
    }

    // ==========================================
    // INITIALIZATION & USER SESSION
    // ==========================================
    async function initHistoryPage() {
        if (window.UrbanSession && typeof window.UrbanSession.getUser === 'function') {
            currentUser = await window.UrbanSession.getUser();
        }

        if (!currentUser && window.location.protocol === 'file:') {
            try {
                currentUser = JSON.parse(localStorage.getItem('urbanscope_demo_user'));
            } catch (e) { }
        }

        if (!currentUser) {
            // Give session.js a moment to resolve, otherwise it handles redirect
            document.addEventListener('urbanscope:user', function (e) {
                if (e.detail) {
                    currentUser = e.detail;
                    loadInquiries();
                }
            }, { once: true });
            return;
        }

        loadInquiries();
    }

    // ==========================================
    // FETCH INQUIRIES
    // ==========================================
    function loadInquiries(silent = false, forceRefresh = false) {
        if (!currentUser || isHistoryLoading) return Promise.resolve();
        isHistoryLoading = true;
        return _loadInquiriesInner(silent, forceRefresh).finally(function () {
            isHistoryLoading = false;
        });
    }

    async function _loadInquiriesInner(silent = false, forceRefresh = false) {
        if (!currentUser) return;
        if (!silent && allInquiries.length === 0) {
            inquiriesListEl.innerHTML = (window.UrbanSkeleton && typeof window.UrbanSkeleton.historyCards === 'function')
                ? window.UrbanSkeleton.historyCards(3)
                : `<div class="history-skeleton-card"><span class="sk sk-line sk-lg" style="width:60%"></span><span class="sk sk-line sk-sm" style="width:85%"></span></div>`;
        }

        const email = (currentUser.email || '').trim().toLowerCase();
        if (typeof window.apiGetMyInquiries === 'function') {
            try {
                allInquiries = await window.apiGetMyInquiries(email, forceRefresh);
            } catch (err) {
                console.warn('Notice loading inquiries:', err);
                allInquiries = [];
            }
        } else {
            // Fallback from localStorage
            try {
                const cached = JSON.parse(localStorage.getItem('inquiries') || '[]');
                allInquiries = cached.filter(i => (i.client_email || i.clientEmail || '').trim().toLowerCase() === email);
            } catch (e) {
                allInquiries = [];
            }
        }

        // When viewing inquiry history interactively, mark only currently displayed approved
        // notifications as read after a short delay so newly approved alerts are never swallowed
        const displayedApprovedIds = allInquiries
            .filter(i => {
                const s = String(i && i.status ? i.status : '').toLowerCase().trim();
                return s === 'approved' || s === 'scheduled';
            })
            .map(i => i.id)
            .filter(Boolean);
        if (!silent && displayedApprovedIds.length > 0 && typeof window.apiMarkNotificationsRead === 'function') {
            setTimeout(function () {
                if (document.visibilityState === 'visible') {
                    window.apiMarkNotificationsRead({ email, inquiryIds: displayedApprovedIds });
                }
            }, 6000);
        }

        // If modify modal is open for an inquiry that is no longer Under Review, close it
        if (modifyModal && modifyModal.classList.contains('active')) {
            const activeModifyId = document.getElementById('modifyInquiryId')?.value;
            const currentItem = allInquiries.find(i => String(i.id) === String(activeModifyId));
            if (currentItem && !isInquiryUnderReview(currentItem.status)) {
                closeModifyModal();
            }
        }

        const foundNewlyApproved = checkApprovedInquiryNotifications(email, silent);
        updateStats();
        renderInquiries();

        if ((!silent || foundNewlyApproved) && typeof window.loadClientNotifications === 'function') {
            window.loadClientNotifications({
                force: Boolean(foundNewlyApproved),
                prefetchedInquiries: allInquiries
            });
        }
    }

    function checkApprovedInquiryNotifications(email, isLiveUpdate = false) {
        if (!email || !Array.isArray(allInquiries)) return;
        const toastedKey = 'client_notifs_toasted_' + email;
        let toastedIds = [];
        try {
            toastedIds = JSON.parse(localStorage.getItem(toastedKey) || '[]');
        } catch (e) { }

        let newlyApproved = null;
        allInquiries.forEach(item => {
            const s = String(item.status || '').toLowerCase().trim();
            const idKey = String(item.id);
            const prev = prevInquiryStatuses.get(idKey);
            const isApprovedNow = (s === 'approved' || s === 'scheduled');
            const wasApprovedBefore = prev && (prev === 'approved' || prev === 'scheduled');
            const toastKey = 'approved_' + item.id;

            if (isApprovedNow) {
                // Trigger notification if inquiry transitioned to approved while page was open,
                // or if it was newly approved and hasn't toasted on this device yet
                if (prev !== undefined && !wasApprovedBefore) {
                    if (!newlyApproved) newlyApproved = item;
                } else if (!toastedIds.includes(toastKey)) {
                    if (!newlyApproved) newlyApproved = item;
                }
            }
            prevInquiryStatuses.set(idKey, s);
        });

        if (newlyApproved) {
            const key = 'approved_' + newlyApproved.id;
            if (!toastedIds.includes(key)) {
                toastedIds.push(key);
                try {
                    localStorage.setItem(toastedKey, JSON.stringify(toastedIds));
                } catch (e) { }
            }
            const propTitle = newlyApproved.property_title || newlyApproved.propertyTitle || 'General Consultation';
            showToast(`Good news! Your inquiry for "${propTitle}" has been approved by Miriam Lobren!`);
            window.dispatchEvent(new CustomEvent('inquiryStatusChanged', { detail: { ...newlyApproved, source: 'history' } }));
        }
        return Boolean(newlyApproved);
    }

    // ==========================================
    // UPDATE STATS COUNTERS
    // ==========================================
    function updateStats() {
        const total = allInquiries.length;
        const underReview = allInquiries.filter(i => isInquiryUnderReview(i.status)).length;
        const approved = allInquiries.filter(i => {
            const s = (i.status || '').toLowerCase().trim();
            return s === 'approved' || s === 'scheduled';
        }).length;
        const cancelled = allInquiries.filter(i => (i.status || '').toLowerCase().trim() === 'cancelled').length;

        if (statTotalEl) statTotalEl.textContent = total;
        if (statUnderReviewEl) statUnderReviewEl.textContent = underReview;
        if (statApprovedEl) statApprovedEl.textContent = approved;
        if (statScheduledEl) statScheduledEl.textContent = approved;
        if (statCancelledEl) statCancelledEl.textContent = cancelled;
    }

    // ==========================================
    // RENDER INQUIRIES LIST
    // ==========================================
    function renderInquiries() {
        const filtered = allInquiries.filter(item => {
            const rawStatus = (item.status || '').toLowerCase().trim();
            let statusMatch = (currentFilter === 'all');
            if (!statusMatch) {
                const targetFilter = currentFilter.toLowerCase().trim();
                if (targetFilter === 'approved') {
                    statusMatch = (rawStatus === 'approved' || rawStatus === 'scheduled');
                } else if (targetFilter === 'under review') {
                    statusMatch = isInquiryUnderReview(rawStatus);
                } else {
                    statusMatch = (rawStatus === targetFilter);
                }
            }

            if (!statusMatch) return false;

            if (!searchQuery) return true;
            const q = searchQuery.toLowerCase();
            const title = (item.property_title || item.propertyTitle || '').toLowerCase();
            const message = (item.message || '').toLowerCase();
            const phone = (item.client_phone || item.clientPhone || '').toLowerCase();
            const idStr = String(item.id || '');
            if (('INQ-2026-' + idStr.padStart(3, '0')).toLowerCase().includes(q)) return true;
            return title.includes(q) || message.includes(q) || phone.includes(q) || idStr.includes(q);
        });

        if (filtered.length === 0) {
            inquiriesListEl.innerHTML = '';
            emptyStateEl.style.display = 'block';

            const emptyTitle = document.getElementById('emptyStateTitle');
            const emptyDesc = document.getElementById('emptyStateDesc');
            if (searchQuery || currentFilter !== 'all') {
                if (emptyTitle) emptyTitle.textContent = 'No Matching Inquiries';
                if (emptyDesc) emptyDesc.textContent = 'No inquiries match your current filter or search criteria. Try clearing the search or switching filter tabs.';
            } else {
                if (emptyTitle) emptyTitle.textContent = 'No Inquiries Found';
                if (emptyDesc) emptyDesc.textContent = "You haven't submitted any inquiries or consultation requests yet. Looking for a home or need financing guidance?";
            }
            return;
        }

        emptyStateEl.style.display = 'none';

        inquiriesListEl.innerHTML = filtered.map(item => {
            const rawStatus = item.status || 'Under Review';
            const statusLower = rawStatus.toLowerCase().trim();
            const statusClass = getStatusClass(rawStatus);
            const safeId = escHtml(String(item.id ?? ''));
            const formattedDate = escHtml(formatDate(item.created_at));
            const title = escHtml(item.property_title || item.propertyTitle || 'General Consultation');
            const phone = escHtml(item.client_phone || item.clientPhone || 'Not specified');
            const email = escHtml(item.client_email || item.clientEmail || (currentUser && currentUser.email) || '');
            const message = escHtml(item.message || 'No details provided.');
            const isUnderReview = isInquiryUnderReview(rawStatus);
            const isApproved = statusLower === 'approved' || statusLower === 'scheduled';
            const isCancelled = statusLower === 'cancelled';
            const isClosed = statusLower === 'closed' || statusLower === 'completed';
            const cancelledActor = String(item.cancelled_by || '').toLowerCase().trim();
            const displayStatus = isCancelled
                ? (cancelledActor === 'admin'
                    ? 'Cancelled by Admin'
                    : cancelledActor === 'client'
                        ? 'Cancelled by Client'
                        : 'Cancelled')
                : rawStatus;

            return `
                <article class="inquiry-card" id="inquiry-${safeId}" data-id="${safeId}">
                    <div class="card-top-row">
                        <div class="card-topic-group">
                            <div class="topic-icon-badge">
                                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                                    <polyline points="9 22 9 12 15 12 15 22"></polyline>
                                </svg>
                            </div>
                            <div>
                                <h3 class="card-title">${title}</h3>
                                <div class="card-meta-line">
                                    <span>Inquiry INQ-2026-${safeId.padStart(3, '0')}</span>
                                    <span>&bull;</span>
                                    <span>Submitted ${formattedDate}</span>
                                </div>
                            </div>
                        </div>

                        <div class="status-pill ${escHtml(statusClass)}">
                            <span class="status-dot"></span>
                            <span>${escHtml(displayStatus)}</span>
                        </div>
                    </div>

                    ${isApproved ? `
                        <div class="approved-banner">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
                            <span>Your inquiry has been approved by Miriam Lobren! Our team will contact you shortly regarding the next steps.</span>
                        </div>
                    ` : ''}

                    <div class="card-contact-row">
                        <div class="contact-item">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                            <span>${phone}</span>
                        </div>
                        <div class="contact-item">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                            <span>${email}</span>
                        </div>
                    </div>

                    <div class="card-message-box">
                        <div class="card-message-label">Inquiry Message / Request Details</div>
                        <p class="card-message-text">${message}</p>
                        ${item.preferred_date || item.preferred_slot ? '<p>Preferred viewing: ' + escHtml([item.preferred_date, item.preferred_slot].filter(Boolean).join(' · ')) + '</p>' : ''}
                    </div>

                    <div class="card-actions-row">
                        ${isUnderReview ? `
                            <button type="button" class="card-btn btn-modify" data-inquiry-action="modify" data-inquiry-id="${safeId}">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                                <span>Modify Details</span>
                            </button>
                        ` : ''}

                        ${(!isCancelled && !isClosed) ? `
                            <button type="button" class="card-btn btn-cancel" data-inquiry-action="cancel" data-inquiry-id="${safeId}">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>
                                <span>Cancel Inquiry</span>
                            </button>
                        ` : ''}

                        <button type="button" class="card-btn btn-delete" data-inquiry-action="delete" data-inquiry-id="${safeId}">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                            <span>Delete</span>
                        </button>
                    </div>
                </article>
            `;
        }).join('');
        if (!inquiriesListEl.dataset.openedInquiry && /^#inquiry-\d+$/.test(location.hash)) {
            const target = document.getElementById(location.hash.slice(1));
            if (target) {
                target.scrollIntoView({ block: 'center' });
                inquiriesListEl.dataset.openedInquiry = 'true';
            }
        }
        if (!inquiriesListEl.dataset.actionBound) {
            inquiriesListEl.dataset.actionBound = '1';
            inquiriesListEl.addEventListener('click', (event) => {
                const btn = event.target.closest('button[data-inquiry-action]');
                if (!btn) return;
                const action = btn.getAttribute('data-inquiry-action');
                const id = btn.getAttribute('data-inquiry-id');
                if (action === 'modify' && typeof window.openModifyModal === 'function') window.openModifyModal(id);
                else if (action === 'cancel' && typeof window.openCancelModal === 'function') window.openCancelModal(id);
                else if (action === 'delete' && typeof window.openDeleteModal === 'function') window.openDeleteModal(id);
            });
        }
    }

    // ==========================================
    // MODAL TRIGGERS & HANDLERS
    // ==========================================

    // 1. MODIFY MODAL
    window.openModifyModal = function (id) {
        const item = allInquiries.find(i => String(i.id) === String(id));
        if (!item) return;

        if (!isInquiryUnderReview(item.status)) {
            showToast('Approved or processed inquiries can no longer be modified.');
            return;
        }

        document.getElementById('modifyInquiryId').value = item.id;
        document.getElementById('modifyPropertyTitle').value = item.property_title || item.propertyTitle || 'General Consultation';
        document.getElementById('modifyClientPhone').value = item.client_phone || item.clientPhone || '';
        document.getElementById('modifyMessage').value = String(item.message || '').replace(/^\[Preferred (?:Schedule|Slot):[^\]\n]*\]\s*/, '') || '';

        modifyModal.classList.add('active');
        document.getElementById('modifyMessage').focus();
    };

    window.closeModifyModal = function () {
        modifyModal.classList.remove('active');
    };

    window.handleSaveModify = async function (e) {
        e.preventDefault();
        const id = document.getElementById('modifyInquiryId').value;
        const item = allInquiries.find(i => String(i.id) === String(id));
        if (item && !isInquiryUnderReview(item.status)) {
            closeModifyModal();
            renderInquiries();
            showToast('Approved or processed inquiries can no longer be modified.');
            return;
        }

        const property_title = document.getElementById('modifyPropertyTitle').value.trim();
        const client_phone = document.getElementById('modifyClientPhone').value.trim();
        const message = document.getElementById('modifyMessage').value.trim();
        const saveBtn = document.getElementById('modifySaveBtn');

        if (!property_title || !message) {
            if (typeof window.showFeedbackToast === 'function') {
                window.showFeedbackToast('Please provide both a property/topic title and your inquiry details.', 'warn');
            } else {
                showToast('Please provide both a property/topic title and your inquiry details.');
            }
            return;
        }

        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';

        const legacySchedule = !item?.preferred_date && !item?.preferred_slot && String(item?.message || '').match(/^\[Preferred (?:Schedule|Slot):[^\]\n]*\]/);
        const updates = { property_title, client_phone, message: legacySchedule ? legacySchedule[0] + '\n\n' + message : message };
        let success = false;

        if (typeof window.apiUpdateMyInquiry === 'function') {
            const res = await window.apiUpdateMyInquiry(id, updates, currentUser.email);
            success = res && res.success;
        } else {
            // Local fallback
            const idx = allInquiries.findIndex(i => String(i.id) === String(id));
            if (idx !== -1) {
                allInquiries[idx] = { ...allInquiries[idx], ...updates };
                localStorage.setItem('inquiries', JSON.stringify(allInquiries));
                success = true;
            }
        }

        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Changes';

        if (success) {
            const idx = allInquiries.findIndex(i => String(i.id) === String(id));
            if (idx !== -1) {
                allInquiries[idx] = { ...allInquiries[idx], ...updates };
            }
            closeModifyModal();
            renderInquiries();
            showToast('Inquiry details successfully updated');
        } else {
            if (typeof window.showFeedbackToast === 'function') {
                window.showFeedbackToast('Failed to update inquiry. It may have already been approved or processed.', 'error');
            } else {
                showToast('Failed to update inquiry. Please try again.');
            }
            loadInquiries(true);
        }
    };

    // 2. CANCEL MODAL
    window.openCancelModal = function (id) {
        const item = allInquiries.find(i => String(i.id) === String(id));
        if (!item) return;

        document.getElementById('cancelInquiryId').value = item.id;
        document.getElementById('cancelPropertyTitle').textContent = item.property_title || item.propertyTitle || 'Inquiry';
        cancelModal.classList.add('active');
    };

    window.closeCancelModal = function () {
        cancelModal.classList.remove('active');
    };

    window.handleConfirmCancel = async function () {
        const id = document.getElementById('cancelInquiryId').value;
        const confirmBtn = document.getElementById('confirmCancelBtn');
        const targetItem = allInquiries.find(i => String(i.id) === String(id));

        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Cancelling...';

        let success = false;
        if (typeof window.apiCancelMyInquiry === 'function') {
            const res = await window.apiCancelMyInquiry(id, currentUser.email, targetItem);
            success = res && res.success;
        } else {
            const idx = allInquiries.findIndex(i => String(i.id) === String(id));
            if (idx !== -1) {
                allInquiries[idx].status = 'Cancelled';
                allInquiries[idx].updated_at = new Date().toISOString();
                localStorage.setItem('inquiries', JSON.stringify(allInquiries));
                success = true;
            }
        }

        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Yes, Cancel Inquiry';

        if (success) {
            const idx = allInquiries.findIndex(i => String(i.id) === String(id));
            if (idx !== -1) {
                allInquiries[idx].status = 'Cancelled';
                allInquiries[idx].cancelled_by = 'client';
                allInquiries[idx].updated_at = new Date().toISOString();
            }
            closeCancelModal();
            updateStats();
            renderInquiries();
            showToast('Inquiry cancelled. Admin has been notified.');
        } else {
            if (typeof window.showFeedbackToast === 'function') {
                window.showFeedbackToast('Failed to cancel inquiry. Please try again.', 'error');
            } else {
                showToast('Failed to cancel inquiry. Please try again.');
            }
        }
    };

    // 3. DELETE MODAL
    window.openDeleteModal = function (id) {
        document.getElementById('deleteInquiryId').value = id;
        deleteModal.classList.add('active');
    };

    window.closeDeleteModal = function () {
        deleteModal.classList.remove('active');
    };

    window.handleConfirmDelete = async function () {
        const id = document.getElementById('deleteInquiryId').value;
        const confirmBtn = document.getElementById('confirmDeleteBtn');
        const targetItem = allInquiries.find(i => String(i.id) === String(id));

        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Deleting...';

        let success = false;
        if (typeof window.apiDeleteMyInquiry === 'function') {
            const res = await window.apiDeleteMyInquiry(id, currentUser.email, targetItem);
            success = res && res.success;
        } else {
            allInquiries = allInquiries.filter(i => String(i.id) !== String(id));
            localStorage.setItem('inquiries', JSON.stringify(allInquiries));
            success = true;
        }

        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Permanently Delete';

        if (success) {
            allInquiries = allInquiries.filter(i => String(i.id) !== String(id));
            closeDeleteModal();
            updateStats();
            renderInquiries();
            showToast('Inquiry deleted. Admin has been notified of your cancellation.');
        } else {
            if (typeof window.showFeedbackToast === 'function') {
                window.showFeedbackToast('Failed to delete inquiry. Please try again.', 'error');
            } else {
                showToast('Failed to delete inquiry. Please try again.');
            }
        }
    };

    // ==========================================
    // TOAST HELPER
    // ==========================================
    let toastTimer = null;
    function showToast(message) {
        if (!toastNotice || !toastMessage) return;
        // #toastNotice already renders a leading SVG checkmark icon in history.html.
        toastMessage.textContent = String(message || '').replace(/^\s*✓+\s*/u, '');
        toastNotice.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toastNotice.classList.remove('show');
        }, 3800);
    }

    // ==========================================
    // FILTER & SEARCH LISTENERS
    // ==========================================
    filterTabs.forEach(tab => {
    tab.addEventListener('click', function () {
        filterTabs.forEach(t => t.classList.remove('active'));
        this.classList.add('active');
        currentFilter = this.getAttribute('data-filter') || 'all';
        renderInquiries();
    });
});

if (searchInputEl) {
    searchInputEl.addEventListener('input', function (e) {
        searchQuery = e.target.value.trim();
        renderInquiries();
    });
}

// Close modals on overlay backdrop click
[modifyModal, cancelModal, deleteModal].forEach(modal => {
    if (!modal) return;
    modal.addEventListener('click', function (e) {
        if (e.target === modal) {
            modal.classList.remove('active');
        }
    });
});

// Close modals on Escape key
window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
        [modifyModal, cancelModal, deleteModal].forEach(modal => {
            if (modal && modal.classList.contains('active')) {
                modal.classList.remove('active');
            }
        });
    }
});

// ==========================================
// FORMATTING HELPERS
// ==========================================
function getStatusClass(status) {
    const s = (status || '').toLowerCase().trim();
    if (s === 'approved' || s === 'scheduled') return 'status-approved';
    if (s === 'contacted') return 'status-contacted';
    if (s === 'cancelled') return 'status-cancelled';
    if (s === 'closed' || s === 'completed') return 'status-closed';
    return 'status-under-review';
}

function formatDate(raw) {
    if (!raw) return 'Recently';
    try {
        const d = new Date(raw);
        if (isNaN(d.getTime())) return String(raw);
        return d.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        });
    } catch (e) {
        return String(raw);
    }
}

function escHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Real-time synchronization when admin approves or modifies inquiries
window.addEventListener('storage', function (e) {
        if (
            e.key === 'inquiries' ||
            e.key === 'urbanscope_inquiry_overrides' ||
            e.key === 'urbanscope_client_notifications'
        ) {
            loadInquiries(true, true);
        }
    });

window.addEventListener('inquiryStatusChanged', function (e) {
    if (e && e.detail && e.detail.source === 'history') return;
    loadInquiries(true, true);
});

window.addEventListener('inquiriesUpdated', function () {
    loadInquiries(true, true);
});

let historyPollTimer = null;
let lastHistoryFocusAt = 0;

function getHistoryPollDelayMs() {
    const hasPending = Array.isArray(allInquiries) && allInquiries.some(item => isInquiryUnderReview(item && item.status));
    return hasPending ? 4000 : 10000;
}

function scheduleHistoryPoll() {
    if (historyPollTimer) {
        clearTimeout(historyPollTimer);
        historyPollTimer = null;
    }
    if (document.visibilityState !== 'visible' || !currentUser) return;
    historyPollTimer = setTimeout(async function () {
        historyPollTimer = null;
        if (document.visibilityState === 'visible' && currentUser) {
            await loadInquiries(true, true);
            scheduleHistoryPoll();
        }
    }, getHistoryPollDelayMs());
}

document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
        lastHistoryFocusAt = Date.now();
        loadInquiries(true, true).finally(scheduleHistoryPoll);
    } else if (historyPollTimer) {
        clearTimeout(historyPollTimer);
        historyPollTimer = null;
    }
});

window.addEventListener('focus', function () {
    const now = Date.now();
    if ((now - lastHistoryFocusAt) >= 1000) {
        lastHistoryFocusAt = now;
        loadInquiries(true, true).finally(scheduleHistoryPoll);
    }
});

if (typeof BroadcastChannel === 'function') {
    try {
        const bc = new BroadcastChannel('urbanscope_notifications');
        bc.addEventListener('message', function (ev) {
            const msg = ev && ev.data ? ev.data : {};
            if (msg.type === 'inquiry-status-changed' || msg.type === 'client-notifications-updated') {
                loadInquiries(true, true).finally(scheduleHistoryPoll);
            }
        });
    } catch (_) { }
}

// Start adaptive periodic polling for remote backend/Supabase updates while history page is open
document.addEventListener('urbanscope:user', function (e) {
    if (e && e.detail) scheduleHistoryPoll();
});

// Start initialization
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
        Promise.resolve(initHistoryPage()).finally(scheduleHistoryPoll);
    });
} else {
    Promise.resolve(initHistoryPage()).finally(scheduleHistoryPoll);
}
}) ();
