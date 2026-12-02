/**
 * UrbanScope - Admin Edit Property Controller
 * ==========================================================
 * Loads existing property details from database / API,
 * supports image replacement with canvas optimization,
 * and publishes updates to Supabase live database.
 */

document.addEventListener("DOMContentLoaded", async () => {
    const form = document.getElementById("editPropertyForm");
    const saveButton = form?.querySelector(".save-btn");
    const sidebar = document.getElementById("adminSidebar");
    const sidebarToggle = document.getElementById("sidebarToggle");
    const closeSidebarBtn = document.getElementById("closeSidebarBtn");
    const sidebarBackdrop = document.getElementById("sidebarBackdrop");
    const imageInput = document.getElementById("property-images");
    const currentImageContainer = document.querySelector(".current-image");
    const uploadArea = document.querySelector(".upload-area");
    const statusBadge = document.getElementById("editImageStatus") || document.querySelector(".image-status");

    const gallery = (window.UrbanPropertyGallery && typeof window.UrbanPropertyGallery.create === "function")
        ? window.UrbanPropertyGallery.create({
            container: currentImageContainer,
            fileInput: imageInput,
            uploadArea: uploadArea,
            statusBadge: statusBadge
        })
        : null;

    if (form && window.UrbanAdminSelect && typeof window.UrbanAdminSelect.enhanceAll === "function") {
        window.UrbanAdminSelect.enhanceAll(form, {
            "property-type": "type",
            status: "status",
            "title-status": "title"
        });
    }

    const propertyId = new URLSearchParams(window.location.search).get("id");

    let currentProperty = null;
    let currentImageUrl = "";

    if (!form) {
        console.error("Edit property form was not found.");
        return;
    }

    if (!propertyId || !/^\d+$/.test(propertyId)) {
        if (typeof window.showFeedbackToast === 'function') {
            window.showFeedbackToast("Invalid or missing property ID.", "error");
        }
        window.location.href = "propertylist.html";
        return;
    }

    function publishPropertyArchiveInquirySync(cancelledCount) {
        const detail = {
            propertyId: String(propertyId),
            status: 'Cancelled',
            cancelled_inquiries_count: Number(cancelledCount || 0),
            archived: true
        };
        window.dispatchEvent(new CustomEvent('inquiriesUpdated', { detail }));
        window.dispatchEvent(new CustomEvent('inquiryStatusChanged', { detail }));
        try {
            if (typeof BroadcastChannel === 'function') {
                const channel = new BroadcastChannel('urbanscope_notifications');
                channel.postMessage({ type: 'inquiry-status-changed', ...detail });
                channel.close();
            }
        } catch (_) {}
    }

    // Helper functions
    const getField = (id) => document.getElementById(id);

    function setFieldValue(id, value) {
        const field = getField(id);
        if (!field) return;
        field.value = value ?? "";
        if (field.tagName === "SELECT" && window.UrbanAdminSelect && typeof window.UrbanAdminSelect.sync === "function") {
            window.UrbanAdminSelect.sync(field);
        }
    }

    function setSelectOrAppendOption(id, value) {
        const select = getField(id);
        if (!select) return;
        const target = String(value ?? "").trim();
        if (!target) return;
        const match = Array.from(select.options).find(
            (opt) => opt.value.toLowerCase() === target.toLowerCase()
        );
        if (match) {
            select.value = match.value;
            if (window.UrbanAdminSelect && typeof window.UrbanAdminSelect.sync === "function") {
                window.UrbanAdminSelect.sync(select);
            }
            return;
        }
        const customOpt = document.createElement("option");
        customOpt.value = target;
        customOpt.textContent = target;
        select.appendChild(customOpt);
        select.value = target;
        if (window.UrbanAdminSelect && typeof window.UrbanAdminSelect.sync === "function") {
            window.UrbanAdminSelect.sync(select);
        }
    }

    function parseOptionalInt(rawVal, minVal = 0) {
        const clean = String(rawVal ?? "").trim();
        if (!clean) return null;
        const parsed = parseInt(clean, 10);
        return Number.isFinite(parsed) && parsed >= minVal ? parsed : null;
    }

    function parseOptionalFloat(rawVal, minVal = 0) {
        const clean = String(rawVal ?? "").trim();
        if (!clean) return null;
        const parsed = parseFloat(clean);
        return Number.isFinite(parsed) && parsed >= minVal ? parsed : null;
    }

    function normalizeStatus(value) {
        const str = String(value ?? "").trim();
        if (/pending/i.test(str) || /review/i.test(str)) return "Under Review";
        if (/avail/i.test(str)) return "Available";
        if (/reserv/i.test(str)) return "Reserved";
        if (/archiv/i.test(str)) return "Archived";
        if (/sold|finished/i.test(str)) return "Sold";
        return str || "Available";
    }

    const STALE_LEGACY_IMAGE_RE = /^(\.\.\/)*assets\/images\/liora[2-4]\.jpg$/i;

    const CANONICAL_PROPERTY_GALLERIES = {
        suerte: [
            "assets/images/casasuerte.jpg",
            "assets/images/casasuerte-living.jpg",
            "assets/images/casasuerte-dining.jpg",
            "assets/images/casasuerte-bedroom1.jpg",
            "assets/images/casasuerte-bedroom2.jpg",
            "assets/images/casasuerte-bathroom.jpg",
            "assets/images/casasuerte-hallway.jpg",
            "assets/images/casasuerte-service.jpg"
        ],
        kathleen: [
            "assets/images/kathleen-facade.jpg",
            "assets/images/kathleen-1.jpg",
            "assets/images/kathleen-2.jpg",
            "assets/images/kathleen-3.jpg",
            "assets/images/kathleen-4.jpg",
            "assets/images/kathleen-5.jpg",
            "assets/images/kathleen-6.jpg",
            "assets/images/kathleen-7.jpg",
            "assets/images/kathleen-8.jpg",
            "assets/images/kathleen-9.jpg"
        ],
        liora: [
            "assets/images/LioraHomes.jpg",
            "assets/images/liora-2.jpg",
            "assets/images/liora-3.jpg",
            "assets/images/liora-4.jpg",
            "assets/images/liora-5.jpg",
            "assets/images/liora-6.jpg",
            "assets/images/liora-7.jpg",
            "assets/images/liora-8.jpg",
            "assets/images/liora-9.jpg",
            "assets/images/liora-10.jpg",
            "assets/images/liora-11.jpg",
            "assets/images/liora-12.jpg"
        ],
        airmen: [
            "assets/images/AirmenTriplex.WEBP"
        ],
        benecia: [
            "assets/images/benecia-facade.jpg",
            "assets/images/benecia-1.jpg",
            "assets/images/benecia-2.jpg",
            "assets/images/benecia-3.jpg",
            "assets/images/benecia-4.jpg",
            "assets/images/benecia-5.jpg",
            "assets/images/benecia-6.jpg",
            "assets/images/benecia-7.jpg",
            "assets/images/benecia-8.jpg",
            "assets/images/benecia-9.jpg",
            "assets/images/benecia-10.jpg",
            "assets/images/benecia-11.jpg",
            "assets/images/benecia-12.jpg",
            "assets/images/benecia-13.jpg"
        ],
        amore: [
            "assets/images/amore-facade.jpg",
            "assets/images/amore-livingarea.jpg",
            "assets/images/amore-dining.jpg",
            "assets/images/amore-kitchen.jpg",
            "assets/images/amore-carport.jpg",
            "assets/images/amore-servicearea.jpg",
            "assets/images/amore-famcorner.jpg",
            "assets/images/amore-masterbedroom.jpg",
            "assets/images/amore-mrbath.jpg",
            "assets/images/amore-bedroom1.jpg",
            "assets/images/amore-bedroom2.jpg",
            "assets/images/amore-3rdfloortoilet.jpg",
            "assets/images/amore-laundrydeck.jpg"
        ],
        midori: [
            "assets/images/midori-main.webp",
            "assets/images/midori-living.jpg",
            "assets/images/midori-living-2.jpg",
            "assets/images/midori-kitchen.jpg",
            "assets/images/midori-kitchen-2.jpg",
            "assets/images/midori-bedroom1.jpg",
            "assets/images/midori-bedroom1-2.jpg",
            "assets/images/midori-bedroom1-3.jpg",
            "assets/images/midori-bedroom2.jpg",
            "assets/images/midori-bedroom2-2.jpg",
            "assets/images/midori-bedroom2-3.jpg",
            "assets/images/midori-toilet.jpg",
            "assets/images/midori-patio.jpg"
        ]
    };

    function getCanonicalGalleryKey(data) {
        const hay = `${data?.title || ""} ${data?.subdivision_name || data?.subdivisionName || ""} ${data?.image_url || ""}`.toLowerCase();
        if (hay.includes("suerte")) return "suerte";
        if (hay.includes("kathleen")) return "kathleen";
        if (hay.includes("liora")) return "liora";
        if (hay.includes("airmen")) return "airmen";
        if (hay.includes("benecia")) return "benecia";
        if (hay.includes("amore")) return "amore";
        if (hay.includes("midori")) return "midori";
        return "";
    }

    function normalizeType(value) {
        const str = String(value ?? "").trim();
        const select = getField("property-type");
        if (!select) return str;

        for (let i = 0; i < select.options.length; i++) {
            if (select.options[i].value.toLowerCase() === str.toLowerCase()) {
                return select.options[i].value;
            }
        }
        if (/single[\s-]*attached/i.test(str)) return "Single Attached";
        if (/house/i.test(str) && /lot/i.test(str)) return "House & Lot";
        if (/townhouse/i.test(str)) return "Townhouse";
        if (/villa/i.test(str)) return "Villa";
        if (/condo/i.test(str)) return "Condominium";
        if (/apart/i.test(str)) return "Apartment";
        if (/subdiv/i.test(str)) return "Subdivision";
        if (/triplex/i.test(str)) return "Triplex";
        return str || "Other";
    }

    function verifyAdmin() {
        const adminUser = localStorage.getItem("adminUser") || localStorage.getItem("urbanscope_user");
        if (!adminUser) {
            if (typeof window.showFeedbackToast === 'function') {
                window.showFeedbackToast("Please log in as an administrator to manage listings.", "warn");
            }
            window.location.href = "../auth/login.html";
            return false;
        }
        return true;
    }

    async function loadProperty() {
        const editFormEl = document.querySelector("form");
        if (editFormEl) editFormEl.classList.add("us-form-loading");
        if (currentImageContainer) {
            currentImageContainer.innerHTML = (window.UrbanSkeleton && typeof window.UrbanSkeleton.galleryPlaceholders === "function")
                ? window.UrbanSkeleton.galleryPlaceholders(3)
                : `<div class="sk-gallery-grid" aria-hidden="true"><span class="sk sk-gallery-tile"></span><span class="sk sk-gallery-tile"></span><span class="sk sk-gallery-tile"></span></div>`;
        }

        let data = null;
        try {
            if (typeof apiGetPropertyById === "function") {
                try {
                    data = await apiGetPropertyById(propertyId);
                } catch (err) {
                    console.warn("Could not fetch property by ID:", err);
                }
            }

            if (!data) {
                // Check fallback from localStorage cache
                try {
                    const list = JSON.parse(localStorage.getItem("properties") || "[]")
                        .concat(JSON.parse(localStorage.getItem("urbanScopeProperties") || "[]"));
                    data = list.find((p) => String(p.id) === String(propertyId));
                } catch (e) {}
            }

            if (!data) {
                if (typeof window.showFeedbackToast === 'function') {
                    window.showFeedbackToast("The selected property was not found.", "error");
                }
                window.location.href = "propertylist.html";
                return;
            }

            currentProperty = data;

            setFieldValue("property-name", data.title || data.propertyName || data.name);
            setFieldValue("subdivision-name", data.subdivision_name ?? data.subdivisionName ?? "");
            setFieldValue("location", data.location || data.address);
            setFieldValue("city", data.city ?? "");
            setFieldValue("province", data.province ?? "");
            setFieldValue("address", data.address ?? "");
            setSelectOrAppendOption("property-type", normalizeType(data.property_type || data.propertyType));
            setFieldValue("price", data.price);
            setSelectOrAppendOption("status", normalizeStatus(data.status));
            setFieldValue("bedrooms", data.bedrooms != null ? data.bedrooms : "");
            setFieldValue("bathrooms", data.bathrooms != null ? data.bathrooms : "");
            setFieldValue("carports", data.carports != null ? data.carports : "");
            setFieldValue("storeys", data.storeys != null ? data.storeys : "");
            setFieldValue("lot-area", (data.lot_area ?? data.lotArea) != null ? (data.lot_area ?? data.lotArea) : "");
            setFieldValue("floor-area", (data.floor_area ?? data.floorArea) != null ? (data.floor_area ?? data.floorArea) : "");
            setSelectOrAppendOption("title-status", data.title_status || data.titleStatus || "Clean Title");
            setFieldValue("utilities", data.utilities ?? "");
            setFieldValue("amenities", data.amenities ?? "");
            setFieldValue("description", data.description);

            const rawGallery = Array.isArray(data.gallery_images)
                ? data.gallery_images
                : (Array.isArray(data.images) ? data.images : []);
            let hadStaleRows = false;
            const initialUrls = [];
            const seenInit = new Set();
            const pushInitUrl = (u) => {
                const clean = String(u || "").trim();
                if (!clean) return;
                if (STALE_LEGACY_IMAGE_RE.test(clean)) {
                    hadStaleRows = true;
                    return;
                }
                if (seenInit.has(clean)) return;
                seenInit.add(clean);
                initialUrls.push(clean);
            };
            if (data.image_url) pushInitUrl(data.image_url);
            rawGallery.forEach(pushInitUrl);

            const canonicalKey = getCanonicalGalleryKey(data);
            if (canonicalKey && (rawGallery.length === 0 || (hadStaleRows && initialUrls.length <= 1))) {
                (CANONICAL_PROPERTY_GALLERIES[canonicalKey] || []).forEach(pushInitUrl);
            }

            currentImageUrl = initialUrls[0] || "";
            if (gallery) {
                gallery.setInitialImages(initialUrls);
            }
        } finally {
            if (editFormEl) editFormEl.classList.remove("us-form-loading");
        }
    }

    // Handle Form Submission
    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (!currentProperty) {
            if (typeof window.showFeedbackToast === 'function') {
                window.showFeedbackToast("Property details have not loaded yet. Please wait.", "info");
            }
            return;
        }

        const title = getField("property-name")?.value.trim();
        const location = getField("location")?.value.trim();
        const propertyType = getField("property-type")?.value;
        const price = parseFloat(getField("price")?.value) || 0;
        const status = getField("status")?.value || "Available";

        if (!title || !location || !propertyType || !status || price < 0) {
            if (!propertyType) {
                const trigger = getField("property-type")?._urbanSelectTrigger;
                if (trigger) {
                    trigger.classList.add("is-invalid");
                    trigger.scrollIntoView({ behavior: "smooth", block: "center" });
                    trigger.focus();
                }
            } else if (!status) {
                const trigger = getField("status")?._urbanSelectTrigger;
                if (trigger) {
                    trigger.classList.add("is-invalid");
                    trigger.scrollIntoView({ behavior: "smooth", block: "center" });
                    trigger.focus();
                }
            }
            if (typeof window.showFeedbackToast === 'function') {
                window.showFeedbackToast("Please fill in all required fields.", "warn");
            }
            return;
        }

        const subdivisionName = getField("subdivision-name")?.value.trim() || "";
        const rawCity = getField("city")?.value.trim() || "";
        const rawProvince = getField("province")?.value.trim() || "";
        const address = getField("address")?.value.trim() || "";
        const city = rawCity || (location.includes(",") ? location.split(",")[0].trim() : location) || "Cavite";
        const province = rawProvince || (location.includes(",") ? location.split(",").slice(1).join(",").trim() : "Cavite") || "Cavite";

        const bedrooms = parseOptionalInt(getField("bedrooms")?.value, 0);
        const bathrooms = parseOptionalInt(getField("bathrooms")?.value, 0);
        const carports = parseOptionalInt(getField("carports")?.value, 0);
        const storeys = parseOptionalInt(getField("storeys")?.value, 1);
        const lotArea = parseOptionalFloat(getField("lot-area")?.value, 0);
        const floorArea = parseOptionalFloat(getField("floor-area")?.value, 0);
        const titleStatus = getField("title-status")?.value.trim() || "Clean Title";
        const utilities = getField("utilities")?.value.trim() || "";
        const amenities = getField("amenities")?.value.trim() || "";
        const description = getField("description")?.value.trim() || "";

        const originalButtonText = saveButton?.textContent || "Save Changes";
        if (saveButton) {
            saveButton.disabled = true;
            saveButton.textContent = "Preparing Photos...";
        }

        try {
            const prepared = gallery
                ? await gallery.prepareImagesForSave(({ current, total }) => {
                    if (saveButton) {
                        saveButton.textContent = total > 0
                            ? `Uploading photos (${current}/${total})...`
                            : "Preparing Photos...";
                    }
                })
                : {
                    image_url: currentImageUrl || "assets/images/property1.jpg",
                    gallery_images: currentImageUrl ? [currentImageUrl] : []
                };

            if (saveButton) {
                saveButton.textContent = "Saving to Database...";
            }

            const updates = {
                title: title,
                subdivision_name: subdivisionName,
                address: address,
                city: city,
                province: province,
                location: location,
                property_type: propertyType,
                price: price,
                status: status,
                lot_area: lotArea,
                floor_area: floorArea,
                title_status: titleStatus,
                utilities: utilities,
                amenities: amenities,
                description: description,
                image_url: prepared.image_url || "assets/images/property1.jpg",
                gallery_images: Array.isArray(prepared.gallery_images) ? prepared.gallery_images : []
            };
            if (bedrooms !== null) updates.bedrooms = bedrooms;
            if (bathrooms !== null) updates.bathrooms = bathrooms;
            if (carports !== null) updates.carports = carports;
            if (storeys !== null) updates.storeys = storeys;

            let updatedRecord = null;
            if (typeof apiUpdateProperty === "function") {
                updatedRecord = await apiUpdateProperty(propertyId, updates);
                if (!updatedRecord) {
                    throw new Error(window.__urbanLastPropertyError || "Failed to save property updates. Please check your admin session.");
                }
            }

            // Sync localStorage caches when offline
            try {
                const cacheRecord = updatedRecord && typeof updatedRecord === "object" ? { ...updatedRecord } : updatedRecord;
                if (cacheRecord && typeof cacheRecord === "object") delete cacheRecord.cancelled_inquiries_count;
                ['properties', 'cached_live_properties', 'urbanScopeProperties'].forEach((cacheKey) => {
                    let props = JSON.parse(localStorage.getItem(cacheKey) || "[]");
                    if (!Array.isArray(props) || props.length === 0) return;
                    props = props.map((p) => {
                        if (String(p.id) === String(propertyId)) {
                            return { ...p, ...updates, ...(typeof cacheRecord === "object" && cacheRecord ? cacheRecord : {}), name: title, type: propertyType };
                        }
                        return p;
                    });
                    localStorage.setItem(cacheKey, JSON.stringify(props));
                });
            } catch (e) {}

            const cancelledCount = Number(updatedRecord?.cancelled_inquiries_count || 0);
            if (String(status).trim().toLowerCase() === "archived") {
                publishPropertyArchiveInquirySync(cancelledCount);
            }
            if (typeof window.showFeedbackToast === 'function') {
                const toastMessage = String(status).trim().toLowerCase() === "archived"
                    ? (cancelledCount > 0
                        ? `Property archived and ${cancelledCount} active inquiry(ies) cancelled.`
                        : "Property archived successfully.")
                    : "Property updated successfully!";
                window.showFeedbackToast(toastMessage, "success");
            }
            setTimeout(() => {
                window.location.href = "propertylist.html";
            }, 500);
        } catch (error) {
            console.error("Error updating property:", error);
            if (typeof window.showFeedbackToast === 'function') {
                window.showFeedbackToast("Could not update property: " + (error?.message || "Unknown error"), "error");
            }
            if (saveButton) {
                saveButton.disabled = false;
                saveButton.textContent = originalButtonText;
            }
        }
    });

    // Sidebar and navigation controls are handled by admin-shell.js

    // Initialize
    if (verifyAdmin()) {
        await loadProperty();
    }
});
