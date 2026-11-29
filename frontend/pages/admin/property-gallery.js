/**
 * UrbanScope - Shared Multi-Photo Property Gallery Editor
 * =======================================================
 * Powers multi-photo upload, strict 5 MB per-photo validation,
 * drag-and-drop & button reordering, Cover Photo (#1) assignment
 * for the homepage, and per-photo Supabase Storage uploads.
 */

(function (window) {
    'use strict';

    const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB exact binary limit per photo
    const MAX_PHOTOS = 20;
    const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
    const ALLOWED_EXT_RE = /\.(png|jpe?g|webp)$/i;

    function notify(msg, type = 'info') {
        if (!msg) return;
        if (typeof window.showFeedbackToast === 'function') {
            window.showFeedbackToast(msg, type);
        } else {
            console[type === 'error' ? 'error' : 'warn']('[PropertyGallery]', msg);
        }
    }

    function formatBytes(bytes) {
        const n = Number(bytes) || 0;
        if (n < 1024) return n + ' B';
        if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
        return (n / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function normalizeStoredUrl(rawUrl) {
        const raw = String(rawUrl || '').trim();
        if (!raw) return '';
        if (/^https?:\/\//i.test(raw)) return raw;
        if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) return raw;
        const cleaned = raw.replace(/^(\.\.\/)+/, '').replace(/^\/+/, '');
        if (cleaned.startsWith('assets/images/') && !cleaned.includes('..')) {
            return cleaned;
        }
        return '';
    }

    function toAdminPreviewSrc(storedUrl) {
        const raw = String(storedUrl || '').trim();
        if (!raw) return '';
        if (/^(https?:\/\/|data:image\/|blob:)/i.test(raw)) return raw;
        const cleaned = raw.replace(/^(\.\.\/)+/, '').replace(/^\/+/, '');
        if (cleaned.startsWith('assets/images/') && !cleaned.includes('..')) {
            return '../../' + cleaned;
        }
        return '';
    }

    function detectSafePropertyImageMime(file, maxBytes = MAX_FILE_BYTES) {
        return new Promise((resolve) => {
            if (!file || typeof file.size !== 'number' || file.size <= 0 || file.size > maxBytes) {
                return resolve(null);
            }
            const mime = String(file.type || '').toLowerCase();
            if (mime) {
                if (!ALLOWED_MIMES.has(mime)) return resolve(null);
            } else if (!ALLOWED_EXT_RE.test(String(file.name || ''))) {
                return resolve(null);
            }
            const reader = new FileReader();
            reader.onerror = () => resolve(null);
            reader.onload = (e) => {
                const buf = e.target?.result;
                if (!(buf instanceof ArrayBuffer) || buf.byteLength < 12) return resolve(null);
                const bytes = new Uint8Array(buf);
                const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47
                    && bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A;
                if (isPng) return resolve('image/png');
                const isJpeg = bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF;
                if (isJpeg) return resolve('image/jpeg');
                const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
                    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
                if (isWebp) return resolve('image/webp');
                resolve(null);
            };
            reader.readAsArrayBuffer(file.slice(0, 16));
        });
    }

    function isLocalSessionHost() {
        if (typeof location === 'undefined') return false;
        if (location.protocol === 'https:') return false;
        const h = location.hostname;
        return h === 'localhost' ||
            h === '127.0.0.1' ||
            h === '[::1]' ||
            /^192\.168\./.test(h) ||
            /^10\./.test(h) ||
            /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(h) ||
            location.port === '8000';
    }

    function encodeCanvasWithFallback(img, maxDim, preferredMime, pngSizeLimitBytes, jpegQuality) {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
            if (width > height) {
                height = Math.max(1, Math.round((height * maxDim) / width));
                width = maxDim;
            } else {
                width = Math.max(1, Math.round((width * maxDim) / height));
                height = maxDim;
            }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const targetMime = preferredMime === 'image/png'
            ? 'image/png'
            : (preferredMime === 'image/webp' ? 'image/webp' : 'image/jpeg');
        let dataUrl = canvas.toDataURL(targetMime, 0.84);
        if (targetMime === 'image/png' && dataUrl.length > pngSizeLimitBytes) {
            dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
        }
        if (dataUrl.length > 2.4 * 1024 * 1024) {
            const capDim = Math.min(maxDim, 1200);
            const scale = Math.min(1, capDim / Math.max(width, height));
            if (scale < 1) {
                canvas.width = Math.max(1, Math.round(width * scale));
                canvas.height = Math.max(1, Math.round(height * scale));
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            }
            dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        }
        return dataUrl;
    }

    function optimizeFileToDataUrl(file, verifiedMime, options = {}) {
        const maxFileBytes = options.maxFileBytes || MAX_FILE_BYTES;
        const maxDim = options.maxDim || 1600;
        const pngLimit = options.pngLimit || 900 * 1024;
        const jpegQuality = options.jpegQuality || 0.82;

        return new Promise((resolve) => {
            if (!file || file.size > maxFileBytes) return resolve(null);
            const reader = new FileReader();
            reader.onerror = () => resolve(null);
            reader.onload = (e) => {
                const img = new Image();
                img.onerror = () => resolve(null);
                img.onload = () => {
                    try {
                        resolve(encodeCanvasWithFallback(img, maxDim, verifiedMime, pngLimit, jpegQuality));
                    } catch (_) {
                        resolve(null);
                    }
                };
                img.src = e.target.result;
            };
            reader.readAsDataURL(file);
        });
    }

    function createSvgEl(tag, attrs = {}) {
        const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const [k, v] of Object.entries(attrs)) {
            el.setAttribute(k, v);
        }
        return el;
    }

    function buildArrowIcon(direction) {
        const svg = createSvgEl('svg', {
            width: '14',
            height: '14',
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': '2.25',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'aria-hidden': 'true'
        });
        const points = direction === 'left' ? '15 18 9 12 15 6' : '9 18 15 12 9 6';
        svg.appendChild(createSvgEl('polyline', { points }));
        return svg;
    }

    function buildCloseIcon() {
        const svg = createSvgEl('svg', {
            width: '13',
            height: '13',
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': '2.5',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'aria-hidden': 'true'
        });
        svg.appendChild(createSvgEl('line', { x1: '18', y1: '6', x2: '6', y2: '18' }));
        svg.appendChild(createSvgEl('line', { x1: '6', y1: '6', x2: '18', y2: '18' }));
        return svg;
    }

    function create(config = {}) {
        const container = config.container || null;
        const fileInput = config.fileInput || null;
        const uploadArea = config.uploadArea || null;
        const statusBadge = config.statusBadge || null;
        const maxPhotos = Number(config.maxPhotos) || MAX_PHOTOS;
        const maxFileBytes = Number(config.maxFileBytes) || MAX_FILE_BYTES;
        const placeholderUrl = config.placeholderUrl || 'assets/images/property1.jpg';
        const onChange = typeof config.onChange === 'function' ? config.onChange : null;

        if (container) {
            container.classList.add('us-gallery-host');
        }

        let items = [];
        let uidCounter = 1;
        let dragFromIndex = null;

        function nextId() {
            const id = 'gal_' + uidCounter;
            uidCounter += 1;
            return id;
        }

        function revokeItemUrl(item) {
            if (item && item.kind === 'new' && item.previewUrl) {
                try { URL.revokeObjectURL(item.previewUrl); } catch (_) {}
            }
        }

        function updateStatusBadge() {
            if (!statusBadge) return;
            const count = items.length;
            if (count === 0) {
                statusBadge.textContent = `0 / ${maxPhotos} photos`;
            } else {
                statusBadge.textContent = `${count} / ${maxPhotos} ${count === 1 ? 'photo' : 'photos'} • #1 Cover`;
            }
        }

        function emitChange() {
            updateStatusBadge();
            if (onChange) {
                try { onChange(items.slice()); } catch (_) {}
            }
        }

        function moveItem(fromIndex, toIndex) {
            if (
                fromIndex < 0 || fromIndex >= items.length ||
                toIndex < 0 || toIndex >= items.length ||
                fromIndex === toIndex
            ) {
                return;
            }
            const moved = items.splice(fromIndex, 1)[0];
            items.splice(toIndex, 0, moved);
            render();
            emitChange();
        }

        function removeItem(index) {
            if (index < 0 || index >= items.length) return;
            const [removed] = items.splice(index, 1);
            revokeItemUrl(removed);
            render();
            emitChange();
        }

        function render() {
            if (!container) return;
            container.replaceChildren();

            if (items.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'us-gallery-empty';
                empty.textContent = 'No photos added yet. Photo #1 appears on the homepage; additional photos appear when clients open this property.';
                container.appendChild(empty);
                updateStatusBadge();
                return;
            }

            const grid = document.createElement('div');
            grid.className = 'us-gallery-grid';
            grid.setAttribute('role', 'list');

            items.forEach((item, index) => {
                const isCover = index === 0;
                const card = document.createElement('div');
                card.className = 'us-gallery-card' + (isCover ? ' is-cover' : '');
                card.setAttribute('draggable', 'true');
                card.setAttribute('role', 'listitem');
                card.dataset.index = String(index);

                // Drag-and-drop handlers
                card.addEventListener('dragstart', (e) => {
                    if (e.target && e.target.closest('button')) {
                        e.preventDefault();
                        return;
                    }
                    dragFromIndex = index;
                    card.classList.add('is-dragging');
                    if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(index));
                    }
                });

                card.addEventListener('dragend', () => {
                    dragFromIndex = null;
                    grid.querySelectorAll('.us-gallery-card').forEach((el) => {
                        el.classList.remove('is-dragging', 'is-drop-target');
                    });
                });

                card.addEventListener('dragover', (e) => {
                    if (dragFromIndex === null || dragFromIndex === index) return;
                    e.preventDefault();
                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                    card.classList.add('is-drop-target');
                });

                card.addEventListener('dragleave', () => {
                    card.classList.remove('is-drop-target');
                });

                card.addEventListener('drop', (e) => {
                    if (dragFromIndex === null) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const fromIdx = dragFromIndex;
                    dragFromIndex = null;
                    card.classList.remove('is-drop-target');
                    moveItem(fromIdx, index);
                });

                // Thumbnail container
                const thumb = document.createElement('div');
                thumb.className = 'us-gallery-thumb';

                const img = document.createElement('img');
                img.src = item.kind === 'new' ? item.previewUrl : item.previewSrc;
                img.alt = `Property photo ${index + 1}`;
                img.loading = 'lazy';
                img.draggable = false;
                img.addEventListener('error', () => {
                    img.alt = 'Photo unavailable';
                    thumb.classList.add('has-error');
                }, { once: true });

                const topOverlay = document.createElement('div');
                topOverlay.className = 'us-gallery-top-bar';

                const badge = document.createElement('span');
                badge.className = 'us-gallery-badge' + (isCover ? ' is-cover' : '');
                badge.textContent = isCover ? '1 • Cover' : `#${index + 1}`;

                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'us-gallery-remove';
                removeBtn.setAttribute('aria-label', `Remove photo ${index + 1}`);
                removeBtn.title = 'Remove photo';
                removeBtn.appendChild(buildCloseIcon());
                removeBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    removeItem(index);
                });

                topOverlay.append(badge, removeBtn);
                thumb.append(img, topOverlay);

                // Metadata strip
                const meta = document.createElement('div');
                meta.className = 'us-gallery-meta';

                const nameSpan = document.createElement('span');
                nameSpan.className = 'us-gallery-filename';
                nameSpan.textContent = item.label || (item.kind === 'existing' ? 'Saved photo' : `Photo ${index + 1}`);
                nameSpan.title = nameSpan.textContent;

                const sizeSpan = document.createElement('span');
                sizeSpan.className = 'us-gallery-size';
                sizeSpan.textContent = item.kind === 'new' ? formatBytes(item.size) : 'Saved';

                meta.append(nameSpan, sizeSpan);

                // Bottom controls: Move Left / Move Right / Set Cover
                const controls = document.createElement('div');
                controls.className = 'us-gallery-controls';

                const moveBtns = document.createElement('div');
                moveBtns.className = 'us-gallery-arrows';

                const leftBtn = document.createElement('button');
                leftBtn.type = 'button';
                leftBtn.className = 'us-gallery-btn';
                leftBtn.disabled = index === 0;
                leftBtn.title = 'Move earlier';
                leftBtn.setAttribute('aria-label', `Move photo ${index + 1} earlier`);
                leftBtn.appendChild(buildArrowIcon('left'));
                leftBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    moveItem(index, index - 1);
                });

                const rightBtn = document.createElement('button');
                rightBtn.type = 'button';
                rightBtn.className = 'us-gallery-btn';
                rightBtn.disabled = index === items.length - 1;
                rightBtn.title = 'Move later';
                rightBtn.setAttribute('aria-label', `Move photo ${index + 1} later`);
                rightBtn.appendChild(buildArrowIcon('right'));
                rightBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    moveItem(index, index + 1);
                });

                moveBtns.append(leftBtn, rightBtn);
                controls.appendChild(moveBtns);

                if (isCover) {
                    const coverTag = document.createElement('span');
                    coverTag.className = 'us-gallery-cover-pill';
                    coverTag.textContent = 'Homepage';
                    controls.appendChild(coverTag);
                } else {
                    const setCoverBtn = document.createElement('button');
                    setCoverBtn.type = 'button';
                    setCoverBtn.className = 'us-gallery-btn is-cover-action';
                    setCoverBtn.textContent = 'Set Cover';
                    setCoverBtn.title = 'Use as first homepage photo';
                    setCoverBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        moveItem(index, 0);
                    });
                    controls.appendChild(setCoverBtn);
                }

                card.append(thumb, meta, controls);
                grid.appendChild(card);
            });

            container.appendChild(grid);
            updateStatusBadge();
        }

        async function addFiles(fileList) {
            const incoming = Array.from(fileList || []);
            if (incoming.length === 0) return;

            const existingNewKeys = new Set(
                items
                    .filter((it) => it.kind === 'new' && it.file)
                    .map((it) => `${it.file.name}-${it.file.size}-${it.file.lastModified}`)
            );

            const oversized = [];
            const invalid = [];
            let overflowCount = 0;
            let addedCount = 0;

            for (const file of incoming) {
                if (file.size > maxFileBytes) {
                    oversized.push(file);
                    continue;
                }
                const safeMime = await detectSafePropertyImageMime(file, maxFileBytes);
                if (!safeMime) {
                    invalid.push(file);
                    continue;
                }
                const key = `${file.name}-${file.size}-${file.lastModified}`;
                if (existingNewKeys.has(key)) {
                    continue;
                }
                if (items.length >= maxPhotos) {
                    overflowCount += 1;
                    continue;
                }
                existingNewKeys.add(key);
                items.push({
                    id: nextId(),
                    kind: 'new',
                    file,
                    previewUrl: URL.createObjectURL(file),
                    mime: safeMime,
                    label: file.name || `photo-${items.length + 1}`,
                    size: file.size
                });
                addedCount += 1;
            }

            if (oversized.length === 1) {
                notify(`"${oversized[0].name}" is ${formatBytes(oversized[0].size)} and exceeds the 5 MB limit per photo.`, 'warn');
            } else if (oversized.length > 1) {
                notify(`${oversized.length} photos exceed the 5 MB per-photo limit and were skipped.`, 'warn');
            } else if (invalid.length > 0) {
                notify('Only PNG, JPEG, or WebP images up to 5 MB each are allowed.', 'warn');
            } else if (overflowCount > 0) {
                notify(`Maximum ${maxPhotos} photos per listing allowed. Extra photos were skipped.`, 'warn');
            }

            if (addedCount > 0) {
                render();
                emitChange();
            }
        }

        function setInitialImages(urls) {
            items.forEach(revokeItemUrl);
            items = [];
            const seen = new Set();
            (Array.isArray(urls) ? urls : []).forEach((raw, idx) => {
                const storedUrl = normalizeStoredUrl(raw);
                if (!storedUrl || seen.has(storedUrl)) return;
                if (items.length >= maxPhotos) return;
                seen.add(storedUrl);
                let label = `Saved photo ${idx + 1}`;
                if (!storedUrl.startsWith('data:image/')) {
                    const lastSegment = storedUrl.split('/').pop()?.split('?')[0];
                    if (lastSegment) label = lastSegment;
                }
                items.push({
                    id: nextId(),
                    kind: 'existing',
                    storedUrl,
                    previewSrc: toAdminPreviewSrc(storedUrl),
                    label
                });
            });
            render();
            emitChange();
        }

        function clear() {
            items.forEach(revokeItemUrl);
            items = [];
            if (fileInput) fileInput.value = '';
            render();
            emitChange();
        }

        async function prepareImagesForSave(onProgress) {
            const newItems = items.filter((it) => it.kind === 'new');
            const totalNew = newItems.length;
            const localMode = isLocalSessionHost() || typeof window.apiUploadPropertyImage !== 'function';
            const localBatchDim = totalNew > 2 ? 1000 : 1200;

            let uploadedSoFar = 0;
            const resolvedUrls = [];
            const seen = new Set();

            for (const item of items) {
                let finalUrl = '';
                if (item.kind === 'existing') {
                    finalUrl = normalizeStoredUrl(item.storedUrl);
                } else {
                    if (item.file.size > maxFileBytes) {
                        throw new Error(`"${item.label}" exceeds the 5 MB per-photo limit.`);
                    }
                    uploadedSoFar += 1;
                    if (typeof onProgress === 'function') {
                        try {
                            onProgress({ current: uploadedSoFar, total: totalNew, label: item.label });
                        } catch (_) {}
                    }
                    const dataUrl = await optimizeFileToDataUrl(item.file, item.mime, {
                        maxFileBytes,
                        maxDim: localMode ? localBatchDim : 1600,
                        pngLimit: localMode ? 500 * 1024 : 900 * 1024,
                        jpegQuality: localMode && totalNew > 2 ? 0.76 : 0.82
                    });
                    if (!dataUrl) {
                        throw new Error(`Could not process "${item.label}". Ensure it is a valid PNG, JPEG, or WebP photo under 5 MB.`);
                    }
                    if (!localMode) {
                        finalUrl = await window.apiUploadPropertyImage(dataUrl, item.label);
                    } else {
                        finalUrl = dataUrl;
                    }
                }
                if (finalUrl && !seen.has(finalUrl)) {
                    seen.add(finalUrl);
                    resolvedUrls.push(finalUrl);
                }
            }

            return {
                image_url: resolvedUrls[0] || placeholderUrl,
                gallery_images: resolvedUrls
            };
        }

        if (fileInput) {
            fileInput.addEventListener('change', async () => {
                const picked = Array.from(fileInput.files || []);
                fileInput.value = '';
                await addFiles(picked);
            });
        }

        if (uploadArea) {
            const hasFilesDrag = (e) => {
                if (dragFromIndex !== null) return false;
                const types = e.dataTransfer && e.dataTransfer.types;
                return types && Array.from(types).includes('Files');
            };

            uploadArea.addEventListener('dragenter', (e) => {
                if (!hasFilesDrag(e)) return;
                e.preventDefault();
                uploadArea.classList.add('is-drag-over');
            });

            uploadArea.addEventListener('dragover', (e) => {
                if (!hasFilesDrag(e)) return;
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                uploadArea.classList.add('is-drag-over');
            });

            uploadArea.addEventListener('dragleave', (e) => {
                if (e.relatedTarget && uploadArea.contains(e.relatedTarget)) return;
                uploadArea.classList.remove('is-drag-over');
            });

            uploadArea.addEventListener('drop', async (e) => {
                if (!hasFilesDrag(e)) return;
                e.preventDefault();
                uploadArea.classList.remove('is-drag-over');
                const dropped = e.dataTransfer?.files;
                if (dropped && dropped.length > 0) {
                    await addFiles(dropped);
                }
            });
        }

        render();
        updateStatusBadge();

        return {
            setInitialImages,
            addFiles,
            clear,
            getCount: () => items.length,
            getItems: () => items.slice(),
            prepareImagesForSave
        };
    }

    window.UrbanPropertyGallery = {
        create,
        MAX_FILE_BYTES,
        MAX_PHOTOS,
        detectSafePropertyImageMime,
        formatBytes
    };
})(window);
