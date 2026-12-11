
document.addEventListener("DOMContentLoaded", () => {

    // =========================
    // OTHER ELEMENTS (Sidebar & Profile handled by admin-shell.js)
    // =========================

    // =========================
    // INQUIRIES SUBMENU
    // =========================
    const inquiriesToggle = document.getElementById("inquiriesToggle");
    const inquiriesGroup = document.getElementById("inquiriesGroup");
    if (inquiriesToggle && inquiriesGroup) {
        inquiriesToggle.addEventListener("click", () => {
            const isOpen = inquiriesGroup.classList.toggle("open");

            inquiriesToggle.setAttribute(
                "aria-expanded",
                String(isOpen)
            );
        });
    }

    // Contextual back navigation when opened from Manage Properties
    const fromParam = new URLSearchParams(window.location.search).get("from");
    if (fromParam === "propertylist") {
        const backBtn = document.querySelector(".back-btn");
        if (backBtn) {
            backBtn.href = "propertylist.html";
            const labelEl = backBtn.querySelector(".back-btn-label");
            if (labelEl) {
                labelEl.textContent = "Back to Properties";
            } else {
                backBtn.textContent = "Back to Properties";
            }
        }
        const cancelBtn = document.querySelector(".cancel-btn");
        if (cancelBtn) {
            cancelBtn.href = "propertylist.html";
        }
    }

    // =========================
    // FORM & UPLOAD REFERENCES
    // =========================
    const propertyForm = document.getElementById("addPropertyForm");
    const propertyImages = document.getElementById("propertyImages");
    const imagePreview = document.getElementById("imagePreview");
    const uploadArea = document.querySelector(".upload-area");
    const statusBadge = document.getElementById("addImageStatus");

    const gallery = (window.UrbanPropertyGallery && typeof window.UrbanPropertyGallery.create === "function")
        ? window.UrbanPropertyGallery.create({
            container: imagePreview,
            fileInput: propertyImages,
            uploadArea: uploadArea,
            statusBadge: statusBadge
        })
        : null;

    if (propertyForm && window.UrbanAdminSelect && typeof window.UrbanAdminSelect.enhanceAll === "function") {
        window.UrbanAdminSelect.enhanceAll(propertyForm, {
            propertyType: "type",
            status: "status",
            titleStatus: "title"
        });
    }

    // =========================
    // A working copy stays on the admin's device until Publish is selected.
    const resumeDraft = document.getElementById("resumeListingDraft");
    let editingSavedDraft = false;
    const draftDatabase = new Promise((resolve, reject) => {
        const open = indexedDB.open("urbanscope-listing-editor", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("drafts");
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
    });
    async function accessDraft(operation, value) {
        const db = await draftDatabase;
        return new Promise((resolve, reject) => {
            const tx = db.transaction("drafts", operation === "get" ? "readonly" : "readwrite");
            const store = tx.objectStore("drafts");
            const request = operation === "put" ? store.put(value, "listing") : store[operation]("listing");
            tx.oncomplete = () => resolve(request.result);
            tx.onabort = () => reject(tx.error);
        });
    }
    accessDraft("get").then(draft => { resumeDraft.hidden = !draft; }).catch(() => {});
    document.getElementById("saveListingDraft").onclick = async () => {
        const fields = Object.fromEntries([...new FormData(propertyForm)].filter(([, v]) => typeof v === "string"));
        try {
            await accessDraft("put", {fields, photos: gallery.getItems().map(item => item.file)});
            editingSavedDraft = true;
            resumeDraft.hidden = true;
            window.showFeedbackToast("Draft saved on this device.", "success");
        } catch (_) { window.showFeedbackToast("Could not save the draft on this device.", "error"); }
    };
    resumeDraft.onclick = async () => {
        try {
            const draft = await accessDraft("get");
            if (!draft) return;
            for (const [name, value] of Object.entries(draft.fields)) {
                const field = propertyForm.elements.namedItem(name);
                if (field) { field.value = value; field.dispatchEvent(new Event("change")); }
            }
            gallery.clear();
            await gallery.addFiles(draft.photos);
            editingSavedDraft = true;
            resumeDraft.hidden = true;
        } catch (_) { window.showFeedbackToast("Could not open the saved draft.", "error"); }
    };
    document.getElementById("previewListing").onclick = () => {
        const fields = new FormData(propertyForm);
        document.getElementById("listingPreviewTitle").textContent = fields.get("propertyName") || "Untitled listing";
        document.getElementById("listingPreviewLocation").textContent = fields.get("location");
        const price = Number(fields.get("price"));
        document.getElementById("listingPreviewPrice").textContent = price > 0 ? "₱" + price.toLocaleString("en-PH") : "Price on request";
        document.getElementById("listingPreviewDescription").textContent = fields.get("description");
        document.getElementById("listingPreviewPhotos").replaceChildren(...gallery.getItems().map(item => {
            const image = new Image();
            image.src = item.previewUrl;
            image.alt = item.label;
            return image;
        }));
        document.getElementById("listingPreviewDialog").showModal();
    };

    // PLACEHOLDER NAVIGATION
    // =========================

    document.querySelectorAll("[data-notice]").forEach((link) => {
        link.addEventListener("click", (event) => {
            event.preventDefault();

            if (typeof window.showFeedbackToast === 'function') {
                window.showFeedbackToast(link.dataset.notice + " is not available yet.", "info");
            }
        });
    });

    // =========================
    // CLEAR FORM
    // =========================

    if (propertyForm) {
        propertyForm.addEventListener("reset", () => {
            window.setTimeout(() => {
                if (gallery) {
                    gallery.clear();
                } else {
                    if (propertyImages) propertyImages.value = "";
                    if (imagePreview) imagePreview.innerHTML = "";
                }
            }, 0);
        });
    }

    // =========================
    // SAVE PROPERTY
    // =========================

    if (propertyForm) {
        propertyForm.addEventListener("submit", async (event) => {
            event.preventDefault();

            const nameEl = document.getElementById("propertyName");
            if (nameEl && typeof nameEl.reportValidity === "function" && !nameEl.reportValidity()) {
                return;
            }
            const locEl = document.getElementById("location");
            if (locEl && typeof locEl.reportValidity === "function" && !locEl.reportValidity()) {
                return;
            }

            const typeEl = document.getElementById("propertyType");
            if (typeEl && !String(typeEl.value || "").trim()) {
                const trigger = typeEl._urbanSelectTrigger;
                if (trigger) {
                    trigger.classList.add("is-invalid");
                    trigger.scrollIntoView({ behavior: "smooth", block: "center" });
                    trigger.focus();
                }
                if (typeof window.showFeedbackToast === "function") {
                    window.showFeedbackToast("Please select a property type.", "warn");
                }
                return;
            }

            const statusEl = document.getElementById("status");
            if (statusEl && !String(statusEl.value || "").trim()) {
                const trigger = statusEl._urbanSelectTrigger;
                if (trigger) {
                    trigger.classList.add("is-invalid");
                    trigger.scrollIntoView({ behavior: "smooth", block: "center" });
                    trigger.focus();
                }
                if (typeof window.showFeedbackToast === "function") {
                    window.showFeedbackToast("Please select a property status.", "warn");
                }
                return;
            }

            if (!propertyForm.reportValidity()) {
                return;
            }

            const parseIntOr = (rawVal, fallback, minVal = 0) => {
                if (rawVal === undefined || rawVal === null || String(rawVal).trim() === "") return fallback;
                const parsed = parseInt(rawVal, 10);
                return Number.isFinite(parsed) && parsed >= minVal ? parsed : fallback;
            };
            const parseFloatOr = (rawVal, fallback, minVal = 0) => {
                if (rawVal === undefined || rawVal === null || String(rawVal).trim() === "") return fallback;
                const parsed = parseFloat(rawVal);
                return Number.isFinite(parsed) && parsed >= minVal ? parsed : fallback;
            };

            const propertyName = document.getElementById("propertyName")?.value.trim() || "New Listing";
            const location = document.getElementById("location")?.value.trim() || "Cavite, Philippines";
            const propertyType = document.getElementById("propertyType")?.value || "Villa";
            const price = parseFloatOr(document.getElementById("price")?.value, 0, 0);
            if (price <= 0) {
                const errMsg = "Please enter a valid property price greater than 0.";
                if (typeof window.showFeedbackToast === "function") {
                    window.showFeedbackToast(errMsg, "warn");
                }
                return;
            }

            const submitBtn = propertyForm.querySelector("button[type='submit']");
            const originalBtnText = submitBtn ? submitBtn.innerText : "Save Property";
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.innerText = "Preparing Photos...";
            }

            let preparedImages = { image_url: "assets/images/property1.jpg", gallery_images: [] };
            if (gallery) {
                try {
                    preparedImages = await gallery.prepareImagesForSave(({ current, total }) => {
                        if (submitBtn) {
                            submitBtn.innerText = total > 0
                                ? `Uploading photos (${current}/${total})...`
                                : "Preparing Photos...";
                        }
                    });
                } catch (uploadErr) {
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.innerText = originalBtnText;
                    }
                    const msg = uploadErr?.message || "Could not upload property photos.";
                    if (typeof window.showFeedbackToast === "function") {
                        window.showFeedbackToast(msg, "error");
                    }
                    return;
                }
            }

            if (submitBtn) {
                submitBtn.innerText = "Saving to Database...";
            }

            const subdivisionName = document.getElementById("subdivisionName")?.value.trim() || "";
            const city = document.getElementById("city")?.value.trim() || "";
            const province = document.getElementById("province")?.value.trim() || "";
            const address = document.getElementById("address")?.value.trim() || "";
            const status = document.getElementById("status")?.value || "Available";
            const bedrooms = parseIntOr(document.getElementById("bedrooms")?.value, 3, 0);
            const bathrooms = parseIntOr(document.getElementById("bathrooms")?.value, 2, 0);
            const carports = parseIntOr(document.getElementById("carports")?.value, 1, 0);
            const storeys = parseIntOr(document.getElementById("storeys")?.value, 2, 1);
            const lotArea = parseFloatOr(document.getElementById("lotArea")?.value, 100, 0);
            const floorArea = parseFloatOr(document.getElementById("floorArea")?.value, 80, 0);
            const titleStatus = document.getElementById("titleStatus")?.value.trim() || "Clean Title";
            const utilities = document.getElementById("utilities")?.value.trim() || "";
            const amenities = document.getElementById("amenities")?.value.trim() || "";
            const description = document.getElementById("description")?.value.trim() || "";
            const resolvedImg = preparedImages.image_url || "assets/images/property1.jpg";
            const galleryList = preparedImages.gallery_images && preparedImages.gallery_images.length > 0
                ? preparedImages.gallery_images
                : [resolvedImg];

            const property = {
                id: Date.now(),
                propertyName: propertyName,
                title: propertyName,
                name: propertyName,
                subdivision_name: subdivisionName,
                address: address,
                city: city,
                province: province,
                location: location,
                propertyType: propertyType,
                property_type: propertyType,
                price: price,
                status: status,
                bedrooms: bedrooms,
                bathrooms: bathrooms,
                carports: carports,
                storeys: storeys,
                lotArea: lotArea,
                lot_area: lotArea,
                floorArea: floorArea,
                floor_area: floorArea,
                title_status: titleStatus,
                utilities: utilities,
                amenities: amenities,
                description: description,
                image_url: resolvedImg,
                gallery_images: galleryList,
                createdAt: new Date().toISOString()
            };

            let savedToCloud = false;
            if (typeof apiAddProperty === "function") {
                try {
                    const cloudRes = await apiAddProperty(property);
                    if (cloudRes && cloudRes.id) {
                        savedToCloud = true;
                        property.id = cloudRes.id;
                    } else if (cloudRes) {
                        savedToCloud = true;
                    }
                } catch (e) {
                    console.warn("Database add property notice:", e);
                }
                if (!savedToCloud) {
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.innerText = originalBtnText;
                    }
                    const serverErr = window.__urbanLastPropertyError ? ` (${window.__urbanLastPropertyError})` : "";
                    const failMsg = `Could not save property to the database${serverErr}. Please verify your inputs and admin session.`;
                    if (typeof window.showFeedbackToast === "function") {
                        window.showFeedbackToast(failMsg, "error");
                    }
                    return;
                }
            }

            try {
                // Keep local browser cache synced when running without the API gateway
                if (!savedToCloud) {
                    try {
                        const savedProperties = JSON.parse(
                            localStorage.getItem("urbanScopeProperties") || "[]"
                        );
                        savedProperties.unshift(property);
                        localStorage.setItem(
                            "urbanScopeProperties",
                            JSON.stringify(savedProperties)
                        );
                    } catch (e) {
                        console.warn("Local cache notice (urbanScopeProperties):", e);
                    }

                    try {
                        const adminProps = JSON.parse(localStorage.getItem("properties") || "[]");
                        adminProps.unshift({
                            id: property.id,
                            name: property.propertyName,
                            title: property.propertyName,
                            location: property.location,
                            type: property.propertyType,
                            property_type: property.propertyType,
                            price: property.price,
                            status: property.status,
                            image_url: property.image_url,
                            gallery_images: property.gallery_images
                        });
                        localStorage.setItem("properties", JSON.stringify(adminProps));
                    } catch (e) {
                        console.warn("Local cache notice (properties):", e);
                    }
                }

                if (typeof window.showFeedbackToast === 'function') {
                    window.showFeedbackToast("Property \"" + property.propertyName + "\" successfully published!", "success");
                }
                if (editingSavedDraft) await accessDraft("delete").catch(() => {});
                propertyForm.reset();
                setTimeout(() => {
                    window.location.href = "propertylist.html";
                }, 500);

            } catch (error) {
                console.error("Unable to save property:", error);
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerText = originalBtnText;
                }
                if (typeof window.showFeedbackToast === 'function') {
                    window.showFeedbackToast("Could not finalize property save. Please try again.", "error");
                }
            }
        });
    }

});
