import {
  createTierListZip,
  readTierListZip,
} from "./services/tierListArchive.js";

const defaultTierNames = ["S", "A", "B", "C", "D"];
const initialNames = [];
const defaultListTitle = "Sins List";

export function initApp() {
  const app = document.querySelector("#app");
  const cardTemplate = document.querySelector("#brawler-card-template");
  const tierTemplate = document.querySelector("#tier-row-template");
  const tiers = defaultTierNames.map((name) => ({
    id: `default-${name.toLowerCase()}`,
    name,
  }));
  const mainTitleInput = app?.querySelector("#main-title");
  const imageForm = app?.querySelector("#add-card-form");
  const imageFileInput = app?.querySelector("#image-file");
  const imageAltInput = app?.querySelector("#image-alt");
  const imageUrlInput = app?.querySelector("#image-url");
  const imageDropzone = app?.querySelector("#image-upload-dropzone");
  const chooseLocalImageButton = app?.querySelector("#choose-local-image");
  const imageFormMessage = app?.querySelector("#image-form-message");
  const importZipButton = app?.querySelector("#import-zip-button");
  const exportZipButton = app?.querySelector("#export-zip-button");
  const zipFileInput = app?.querySelector("#zip-file-input");
  const archiveMessage = app?.querySelector("#archive-message");

  if (
    !app ||
    !cardTemplate ||
    !tierTemplate ||
    !mainTitleInput ||
    !imageForm ||
    !imageFileInput ||
    !imageAltInput ||
    !imageUrlInput ||
    !imageDropzone ||
    !chooseLocalImageButton ||
    !imageFormMessage ||
    !importZipButton ||
    !exportZipButton ||
    !zipFileInput ||
    !archiveMessage
  ) {
    throw new Error("Éléments de la tier list introuvables dans index.html");
  }

  const updateDocumentTitle = () => {
    document.title = mainTitleInput.value.trim() || defaultListTitle;
  };
  mainTitleInput.addEventListener("input", updateDocumentTitle);
  mainTitleInput.addEventListener("blur", () => {
    mainTitleInput.value = mainTitleInput.value.trim() || defaultListTitle;
    updateDocumentTitle();
  });
  updateDocumentTitle();

  let nextId = 0;
  let nextTierNumber = 0;
  let selectedCardId = null;
  const cards = initialNames.map((name, index) => ({
    id: `brawler-${index}`,
    alt: name,
    imageSrc: "",
    imageBlob: null,
    fileName: "",
    tier: null,
  }));

  const renderTiers = () => {
    const tierRows = app.querySelector("#tier-rows");
    tierRows.replaceChildren();

    tiers.forEach((tier) => {
      const row = tierTemplate.content.firstElementChild.cloneNode(true);
      const nameInput = row.querySelector(".tier-name-input");
      const deleteButton = row.querySelector(".tier-delete-button");
      const cardList = row.querySelector(".tier-cards");

      row.dataset.dropZone = tier.id;
      row.setAttribute(
        "aria-label",
        `Rang ${tier.name}. Dépose une carte ici.`,
      );
      nameInput.value = tier.name;
      nameInput.dataset.tierName = tier.id;
      nameInput.setAttribute("aria-label", `Nom du rang ${tier.name}`);
      deleteButton.dataset.deleteTier = tier.id;
      cardList.dataset.tierCards = tier.id;
      tierRows.append(row);
    });
  };

  const renderCards = () => {
    const pool = app.querySelector('[data-drop-zone="pool"]');
    const emptyPool = app.querySelector("#empty-pool");
    const unrankedTotal = cards.filter((card) => card.tier === null).length;

    pool?.replaceChildren();
    app
      .querySelectorAll("[data-tier-cards]")
      .forEach((list) => list.replaceChildren());

    cards.forEach((card) => {
      const element = cardTemplate.content.firstElementChild.cloneNode(true);
      if (selectedCardId === card.id) element.classList.add("is-selected");
      element.dataset.cardId = card.id;
      const cardTier = tiers.find((tier) => tier.id === card.tier);
      element.setAttribute(
        "aria-label",
        `${card.alt}, ${card.tier ? `rang ${cardTier?.name ?? card.tier}` : "à classer"}. Sélectionner pour déplacer.`,
      );
      const preview = element.querySelector(".image-card__preview");
      preview.src = card.imageSrc;
      preview.alt = card.alt;

      const destination = card.tier
        ? app.querySelector(`[data-tier-cards="${card.tier}"]`)
        : pool;
      destination?.append(element);
    });

    if (emptyPool) {
      emptyPool.hidden = unrankedTotal !== 0;
      emptyPool.textContent =
        cards.length === 0
          ? "Ajoute une image pour commencer le classement."
          : "Tout est classé. Ajoute une image ou change ton classement.";
    }
  };

  const showImageMessage = (message) => {
    imageFormMessage.textContent = message;
  };

  const showArchiveMessage = (message) => {
    archiveMessage.textContent = message;
  };

  const filenameFromUrl = (imageUrl) => {
    const filename = imageUrl.pathname.split("/").pop() ?? "";
    try {
      return decodeURIComponent(filename) || "image.png";
    } catch (error) {
      if (!(error instanceof URIError)) throw error;
      return filename || "image.png";
    }
  };

  const altFromFilename = (fileName) =>
    imageAltInput.value.trim() || fileName.trim() || "Image";

  const addImageCard = (alt, imageSrc, imageBlob, fileName) => {
    cards.push({
      id: `custom-${nextId++}`,
      alt,
      imageSrc,
      imageBlob,
      fileName,
      tier: null,
    });
    selectedCardId = null;
    renderCards();
  };

  const addLocalImage = (file) => {
    if (!file.type.toLowerCase().startsWith("image/")) {
      showImageMessage("Le fichier choisi n'est pas une image.");
      return;
    }

    const alt = altFromFilename(file.name);
    addImageCard(alt, URL.createObjectURL(file), file, file.name);
    imageFileInput.value = "";
    imageAltInput.value = "";
    showImageMessage(`Image « ${alt} » ajoutée.`);
  };

  const openLocalImagePicker = () => {
    imageFileInput.click();
  };

  chooseLocalImageButton.addEventListener("click", openLocalImagePicker);
  imageDropzone.addEventListener("click", openLocalImagePicker);
  imageFileInput.addEventListener("change", () => {
    const file = imageFileInput.files?.[0];
    if (file) addLocalImage(file);
  });

  imageForm.addEventListener("submit", (event) => {
    event.preventDefault();

    let imageUrl;
    try {
      imageUrl = new URL(imageUrlInput.value.trim());
    } catch {
      showImageMessage("Saisis une URL d'image valide.");
      imageUrlInput.focus();
      return;
    }

    if (imageUrl.protocol !== "http:" && imageUrl.protocol !== "https:") {
      showImageMessage("L'URL doit commencer par http:// ou https://.");
      imageUrlInput.focus();
      return;
    }

    const fileName = filenameFromUrl(imageUrl);
    const importButton = imageForm.querySelector(".image-import-button");
    importButton.disabled = true;
    showImageMessage("Chargement de l'image…");

    const preview = new Image();
    preview.onload = () => {
      const alt = altFromFilename(fileName);
      addImageCard(alt, imageUrl.href, null, fileName);
      imageUrlInput.value = "";
      imageAltInput.value = "";
      showImageMessage(`Image « ${alt} » ajoutée.`);
      importButton.disabled = false;
    };
    preview.onerror = () => {
      showImageMessage("Impossible de charger cette image depuis l'URL.");
      importButton.disabled = false;
    };
    preview.src = imageUrl.href;
  });

  const waitForImage = (src) =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = resolve;
      image.onerror = () =>
        reject(new Error("Une image de l'archive ne peut pas être affichée."));
      image.src = src;
    });

  importZipButton.addEventListener("click", () => zipFileInput.click());
  zipFileInput.addEventListener("change", async () => {
    const file = zipFileInput.files?.[0];
    if (!file) return;

    importZipButton.disabled = true;
    const createdObjectUrls = [];

    try {
      const archive = await readTierListZip(file);
      const importedTiers = archive.tierNames.map((name, index) => ({
        id: `archive-tier-${index}`,
        name,
      }));
      const importedCards = await Promise.all(
        archive.cards.map(async (card, index) => {
          const imageSrc = URL.createObjectURL(card.imageBlob);
          createdObjectUrls.push(imageSrc);
          await waitForImage(imageSrc);
          const tier = importedTiers.find(
            (item) => item.name === card.tierName,
          );
          return {
            id: `archive-card-${index}`,
            alt: card.alt,
            imageSrc,
            imageBlob: card.imageBlob,
            fileName: card.fileName,
            tier: tier?.id ?? null,
          };
        }),
      );

      cards.forEach((card) => {
        if (card.imageSrc.startsWith("blob:")) {
          URL.revokeObjectURL(card.imageSrc);
        }
      });
      tiers.splice(0, tiers.length, ...importedTiers);
      cards.splice(0, cards.length, ...importedCards);
      mainTitleInput.value = archive.title;
      updateDocumentTitle();
      createdObjectUrls.length = 0;
      nextTierNumber = 0;
      selectedCardId = null;
      renderTiers();
      renderCards();
    } catch (error) {
      createdObjectUrls.forEach((url) => URL.revokeObjectURL(url));
      showArchiveMessage(
        error instanceof Error
          ? error.message
          : "Impossible d'importer cette archive ZIP.",
      );
    } finally {
      zipFileInput.value = "";
      importZipButton.disabled = false;
    }
  });

  exportZipButton.addEventListener("click", async () => {
    exportZipButton.disabled = true;
    showArchiveMessage("Préparation de l'archive…");

    try {
      const imageEntries = [];
      const imageManifest = [];
      const mimeExtensions = {
        "image/avif": ".avif",
        "image/bmp": ".bmp",
        "image/gif": ".gif",
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/svg+xml": ".svg",
        "image/webp": ".webp",
      };

      for (const [index, card] of cards.entries()) {
        let imageBlob = card.imageBlob;
        if (!imageBlob) {
          let response;
          try {
            response = await fetch(card.imageSrc);
          } catch {
            throw new Error(
              `L'image « ${card.alt} » ne peut pas être téléchargée pour l'export.`,
            );
          }
          if (!response.ok) {
            throw new Error(
              `L'image « ${card.alt} » ne peut pas être téléchargée (${response.status}).`,
            );
          }
          imageBlob = await response.blob();
        }

        let fileName = (card.fileName || `${card.alt}.png`)
          .split(/[\\/]/)
          .pop()
          .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
          .trim();
        if (!fileName || fileName === "." || fileName === "..") {
          fileName = `image-${index + 1}`;
        }
        if (!/\.[^.]+$/.test(fileName)) {
          fileName += mimeExtensions[imageBlob.type] ?? ".png";
        }

        const path = `zip_example/images/${String(index + 1).padStart(4, "0")}/${fileName}`;
        imageEntries.push({ path, blob: imageBlob });
        imageManifest.push({
          titre: card.alt,
          url: path.slice("zip_example/".length),
          rang: tiers.find((tier) => tier.id === card.tier)?.name ?? null,
        });
      }

      const archive = await createTierListZip(
        {
          title: mainTitleInput.value.trim() || defaultListTitle,
          rangs: tiers.map((tier) => tier.name),
          url: imageManifest,
        },
        imageEntries,
      );
      const downloadUrl = URL.createObjectURL(archive);
      const downloadLink = document.createElement("a");
      downloadLink.href = downloadUrl;
      const safeTitle =
        (mainTitleInput.value.trim() || defaultListTitle)
          .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
          .replace(/[. ]+$/g, "") || defaultListTitle;
      downloadLink.download = `underground-sins.${safeTitle}-data-${crypto.randomUUID()}.zip`;
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      showArchiveMessage("Archive exportée.");
    } catch (error) {
      showArchiveMessage(
        error instanceof Error
          ? error.message
          : "Impossible d'exporter cette tier list.",
      );
    } finally {
      exportZipButton.disabled = false;
    }
  });

  const moveCard = (cardId, tierId) => {
    const card = cards.find((item) => item.id === cardId);
    if (
      !card ||
      (tierId !== "pool" && !tiers.some((tier) => tier.id === tierId))
    )
      return;

    card.tier = tierId === "pool" ? null : tierId;
    selectedCardId = null;
    renderCards();
  };

  app.addEventListener("dragstart", (event) => {
    const card = event.target.closest("[data-card-id]");
    if (!card || !event.dataTransfer) return;
    event.dataTransfer.setData("text/plain", card.dataset.cardId);
    event.dataTransfer.effectAllowed = "move";
    card.classList.add("is-dragging");
  });

  app.addEventListener("dragend", (event) => {
    event.target.closest("[data-card-id]")?.classList.remove("is-dragging");
    app
      .querySelectorAll(".is-drop-target")
      .forEach((zone) => zone.classList.remove("is-drop-target"));
  });

  app.addEventListener("dragover", (event) => {
    const fileDropzone = event.target.closest("#image-upload-dropzone");
    const transferTypes = Array.from(event.dataTransfer?.types ?? []);
    if (fileDropzone && transferTypes.includes("Files")) {
      event.preventDefault();
      fileDropzone.classList.add("is-file-over");
      return;
    }

    const zone = event.target.closest("[data-drop-zone]");
    if (!zone) return;
    event.preventDefault();
    zone.classList.add("is-drop-target");
  });

  app.addEventListener("dragleave", (event) => {
    const fileDropzone = event.target.closest("#image-upload-dropzone");
    if (fileDropzone && !fileDropzone.contains(event.relatedTarget)) {
      fileDropzone.classList.remove("is-file-over");
    }

    const zone = event.target.closest("[data-drop-zone]");
    if (zone && !zone.contains(event.relatedTarget))
      zone.classList.remove("is-drop-target");
  });

  app.addEventListener("drop", (event) => {
    const fileDropzone = event.target.closest("#image-upload-dropzone");
    if (fileDropzone) {
      event.preventDefault();
      fileDropzone.classList.remove("is-file-over");
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length > 1) {
        showImageMessage("Dépose une seule image à la fois.");
      } else if (files[0]) {
        addLocalImage(files[0]);
      }
      return;
    }

    const zone = event.target.closest("[data-drop-zone]");
    if (!zone) return;
    event.preventDefault();
    moveCard(event.dataTransfer?.getData("text/plain"), zone.dataset.dropZone);
  });

  app.addEventListener("click", (event) => {
    const deleteButton = event.target.closest("[data-delete-tier]");
    if (deleteButton) {
      const tierId = deleteButton.dataset.deleteTier;
      const tierIndex = tiers.findIndex((tier) => tier.id === tierId);
      if (tierIndex === -1) return;

      cards.forEach((card) => {
        if (card.tier === tierId) card.tier = null;
      });
      tiers.splice(tierIndex, 1);
      renderTiers();
      renderCards();
      app.querySelector("#tier-form-message").textContent = "Rang supprimé.";
      return;
    }

    if (event.target.closest("input, button")) return;
    const card = event.target.closest("[data-card-id]");
    const zone = event.target.closest("[data-drop-zone]");

    if (selectedCardId && zone && card?.dataset.cardId !== selectedCardId) {
      moveCard(selectedCardId, zone.dataset.dropZone);
      return;
    }

    if (!card) return;
    selectedCardId = card.dataset.cardId;
    renderCards();
    app.querySelector(`[data-card-id="${selectedCardId}"]`)?.focus();
  });

  app.addEventListener("change", (event) => {
    const input = event.target.closest("[data-tier-name]");
    if (!input) return;

    const tier = tiers.find((item) => item.id === input.dataset.tierName);
    if (!tier) return;
    const name = input.value.trim();
    const duplicate = tiers.some(
      (item) =>
        item.id !== tier.id &&
        item.name.toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"),
    );

    if (!name || duplicate) {
      input.value = tier.name;
      app.querySelector("#tier-form-message").textContent = duplicate
        ? "Ce nom de rang existe déjà."
        : "Le nom du rang ne peut pas être vide.";
      return;
    }

    tier.name = name;
    input.value = name;
    input
      .closest("[data-drop-zone]")
      .setAttribute("aria-label", `Rang ${name}. Dépose une carte ici.`);
    input.setAttribute("aria-label", `Nom du rang ${name}`);
    app.querySelector("#tier-form-message").textContent =
      `Rang renommé en « ${name} ».`;
  });

  app.addEventListener("keydown", (event) => {
    const card = event.target.closest("[data-card-id]");
    if (card && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      selectedCardId = card.dataset.cardId;
      renderCards();
      app.querySelector(`[data-card-id="${selectedCardId}"]`)?.focus();
      return;
    }

    const zone = event.target.closest("[data-drop-zone]");
    if (
      zone &&
      selectedCardId &&
      (event.key === "Enter" || event.key === " ")
    ) {
      event.preventDefault();
      moveCard(selectedCardId, zone.dataset.dropZone);
    }
  });

  app.querySelector("#add-tier-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = app.querySelector("#tier-name");
    const message = app.querySelector("#tier-form-message");
    const name = input.value.trim();

    if (!name) {
      message.textContent = "Saisis un nom pour le rang.";
      input.focus();
      return;
    }

    if (
      tiers.some(
        (tier) =>
          tier.name.toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"),
      )
    ) {
      message.textContent = "Ce nom de rang existe déjà.";
      input.focus();
      return;
    }

    let id;
    do {
      id = `tier-${++nextTierNumber}`;
    } while (tiers.some((tier) => tier.id === id));
    const tier = { id, name };

    tiers.push(tier);
    renderTiers();
    input.value = "";
    message.textContent = `Rang « ${name} » ajouté.`;
    renderCards();
    input.focus();
  });

  renderTiers();
  renderCards();

  // Image export functionality - capture and export tier list as PNG
  const elementOrigDisplay = {}; // Object to store original display states for restoration

  const captureImageButton = app.querySelector("#capture-image-btn");
  if (captureImageButton) {
    captureImageButton.addEventListener("click", async () => {
      try {
        // Use html2canvas to capture the tier list element
        const captureBtn = document.getElementById("capture-image-btn");
        if (!captureBtn) throw new Error("Bouton d'export non trouvé");

        // Hide the button itself and any form inputs that shouldn't appear in the image
        const elementsToHide = [
          "#capture-image-btn",
          "#image-import-section",
          "#archive-button",
          "[data-tier-name]",
          "input:not([type='hidden'])",
          "button[type='reset']",
          ".add-button",
        ];

        elementsToHide.forEach((selector) => {
          const el = document.querySelector(selector);
          if (el) {
            el.style.display = "none";
            // Store original display value to restore later
            elementOrigDisplay[selector] = el.style.display;
          }
        });

        // Hide empty zones messages
        app.querySelectorAll("[data-drop-zone]").forEach((zone) => {
          const message = zone.querySelector(".drop-message");
          if (message) message.style.opacity = "0";
        });

        // Capture using html2canvas
        try {
          const canvas = await html2canvas(app, {
            useCORS: true,
            allowTaint: false,
            logging: false,
            backgroundColor: "#f8f5f2",
            scale: 2,
            windowWidth: Math.max(window.innerWidth, 400),
            windowHeight: document.documentElement.scrollHeight,
          });

          // Convert canvas to blob and trigger download
          canvas.toBlob((blob) => {
            if (blob) {
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              const tierNames = tiers.map((t) => t.name).join(", ");
              const date = new Date().toISOString().split("T")[0];
              link.download = `tier-list-${tierNames}-${date}.png`;
              link.href = url;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(url);
            } else {
              captureBtn.textContent = "❌ Erreur d'export";
              setTimeout(() => {
                captureBtn.textContent = "📸 Exporter en image (PNG)";
              }, 3000);
            }
          }, "image/png");
        } catch (error) {
          console.error("Erreur lors de la capture:", error);
          captureBtn.textContent = `❌ Erreur: ${error.message}`;
          setTimeout(() => {
            captureBtn.textContent = "📸 Exporter en image (PNG)";
          }, 3000);
        }
      } catch (error) {
        console.error("Erreur lors de la récupération de html2canvas:", error);
        alert(
          "html2canvas non disponible. Chargez la page depuis une URL https: ou utilisez un proxy.",
        );
      } finally {
        // Restore hidden elements
        Object.entries(elementOrigDisplay).forEach(
          ([selector, originalDisplay]) => {
            const el = document.querySelector(selector);
            if (el) el.style.display = originalDisplay;
          },
        );
      }
    });
  }
}

// Image export functionality - capture and export tier list as PNG
