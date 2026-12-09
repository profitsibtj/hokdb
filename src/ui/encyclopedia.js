const maxPhotoBytes = 650 * 1024;
const acceptedImages = ["image/jpeg", "image/png", "image/webp"];
const maxUploadMB = 15;
const itemDetails = [
  { key: "stats", label: "Stats", limit: 2000 },
  { key: "effects", label: "Passive and active effects", limit: 3000 },
  { key: "recipe", label: "Build recipe", limit: 2000 },
];

function skillLabel(type) {
  const slot = type.trim();
  if (/^(?:passive|pasif)(?:\b|$)|^p$/i.test(slot)) return "P";
  if (/^(?:ultimate|ulti|ult)(?:\b|$)|^u$/i.test(slot)) return "U";
  const number = slot.match(/^(?:skill\s*)?(\d+)(?:\b|$)/i);
  return number ? number[1] : slot;
}

function renderSkills(skills, escape) {
  if (!skills.length) return "<p>Skill details haven’t been added yet.</p>";
  return `<div class="encyclopedia-switch encyclopedia-skill-switch" role="group" aria-label="Select a skill">
    ${skills.map((skill, index) => `<button class="button button-secondary" type="button" data-skill-index="${index}" aria-pressed="${index === 0}" aria-controls="encyclopedia-skill-${index}" aria-label="${escape(skill.type)}: ${escape(skill.name)}">${escape(skillLabel(skill.type))}</button>`).join("")}
  </div>
  ${skills.map((skill, index) => `<article class="encyclopedia-skill" id="encyclopedia-skill-${index}" ${index ? "hidden" : ""}>
    <small>${escape(skill.type)}</small><h4>${escape(skill.name)}</h4>
    ${skill.cooldown || skill.cost ? `<p class="encyclopedia-skill-meta">${[skill.cooldown && `Cooldown: ${escape(skill.cooldown)}`, skill.cost && `Cost: ${escape(skill.cost)}`].filter(Boolean).join(" · ")}</p>` : ""}
    <p class="encyclopedia-description">${escape(skill.description)}</p>
  </article>`).join("")}`;
}

function entryId(name) {
  return name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function isAcceptedPhoto(file) {
  return !!file && acceptedImages.includes(file.type) && file.size <= maxUploadMB * 1024 * 1024;
}

async function preparePhoto(file) {
  if (!isAcceptedPhoto(file)) {
    throw new Error(`Choose a JPEG, PNG or WebP photo up to ${maxUploadMB} MB.`);
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.5]) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
      if (blob && blob.size <= maxPhotoBytes) {
        return await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = () => reject(new Error("Could not read the photo."));
          reader.readAsDataURL(blob);
        });
      }
    }
    throw new Error("The compressed photo is still too large. Choose a smaller image.");
  } finally {
    bitmap.close();
  }
}

export function renderEncyclopedia(container, options) {
  container.innerHTML = `<section class="content-card encyclopedia" data-encyclopedia-admin="${!!options.adapter.canWrite}">
    <div class="section-heading encyclopedia-heading"><div><h1>Encyclopedia</h1><p>Honor of Kings heroes and items</p></div></div>
    <div class="encyclopedia-content">
      <div class="encyclopedia-switch" role="group" aria-label="Encyclopedia section">
        <button class="button button-secondary" type="button" data-catalog="heroes" aria-controls="encyclopedia-heroes" aria-pressed="true">Heroes</button>
        <button class="button button-secondary" type="button" data-catalog="items" aria-controls="encyclopedia-items" aria-pressed="false">Items</button>
      </div>
      <div id="encyclopedia-heroes" data-catalog-panel="heroes"></div>
      <div id="encyclopedia-items" data-catalog-panel="items" hidden></div>
    </div>
  </section>`;
  const panels = [...container.querySelectorAll("[data-catalog-panel]")];
  const tabs = [...container.querySelectorAll("[data-catalog]")];
  const load = new Map();
  function switchCatalog(collection) {
    const panel = panels.find((entry) => entry.dataset.catalogPanel === collection);
    tabs.forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.catalog === collection)));
    panels.forEach((entry) => { entry.hidden = entry !== panel; });
    if (!load.has(collection)) load.set(collection, renderCatalog(panel, options, collection));
    void load.get(collection)();
  }
  tabs.forEach((tab) => tab.addEventListener("click", () => switchCatalog(tab.dataset.catalog)));
  switchCatalog("heroes");
}

function renderCatalog(container, { adapter, escape, notify }, collection) {
  const isItem = collection === "items";
  const kind = isItem ? "item" : "hero";
  const imageDirectory = isItem ? "encyclopedia/item-images" : "encyclopedia/images";
  const admin = !!adapter.canWrite;
  container.innerHTML = `<div class="encyclopedia-catalog">
    <div class="encyclopedia-toolbar">
      <label class="field-label encyclopedia-search">Find ${isItem ? "an item" : "a hero"}<input type="search" placeholder="Search by ${isItem ? "name" : "name or alias"}"></label>
      ${isItem ? '<label class="field-label">Category<select data-item-category><option value="">All categories</option></select></label>' : ""}
      ${admin ? `<button class="button button-secondary" type="button" data-hero-add disabled>Add ${kind}</button>` : ""}
    </div>
    <p class="encyclopedia-status" data-hero-status role="status" hidden></p>
    ${isItem ? "" : '<p class="encyclopedia-hero-count" data-hero-count role="status" hidden></p>'}
    <div class="encyclopedia-grid"></div>
    <dialog class="modal encyclopedia-dialog" aria-labelledby="encyclopedia-${kind}-title"></dialog>
  </div>`;
  const page = container.querySelector(".encyclopedia-catalog");
  const search = page.querySelector("input[type=search]");
  const grid = page.querySelector(".encyclopedia-grid");
  const status = page.querySelector("[data-hero-status]");
  const heroCount = page.querySelector("[data-hero-count]");
  const add = page.querySelector("[data-hero-add]");
  const dialog = page.querySelector("dialog");
  const categoryFilter = page.querySelector("[data-item-category]");
  let catalog;
  let entries = [];
  let ready = false;
  let saving = false;
  let backdropPressed = false;
  let loadNumber = 0;
  const categories = () => [...new Set(entries.map((entry) => entry.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "en"));

  function photo(hero) {
    const validImage = /^[a-z0-9-]+$/.test(hero.id) && ["jpg", "png", "webp"].some((ext) => hero.imagePath === `${imageDirectory}/${hero.id}.${ext}`);
    const { repository, revision } = catalog;
    if (!validImage || !/^[\w.-]+\/[\w.-]+$/.test(repository || "") || !/^[a-f0-9]{40}$/.test(revision || "")) {
      return '<span class="encyclopedia-photo" aria-hidden="true">' + escape(hero.name.slice(0, 1)) + '</span>';
    }
    return `<img class="encyclopedia-photo" alt="" loading="lazy" src="https://raw.githubusercontent.com/${repository}/${revision}/${hero.imagePath}">`;
  }

  function renderGrid() {
    const term = search.value.trim().toLocaleLowerCase();
    const filtered = entries.filter((hero) => (hero.name.toLocaleLowerCase().includes(term) || (!isItem && hero.alias?.toLocaleLowerCase().includes(term)))
      && (!categoryFilter?.value || hero.category === categoryFilter.value));
    grid.innerHTML = filtered.length ? filtered.map((hero) => `<article class="encyclopedia-card">
      <button class="encyclopedia-hero" type="button" data-hero-id="${escape(hero.id)}">${photo(hero)}<span>${escape(hero.name)}</span>${isItem ? `<small>${escape(hero.category)} · ${escape(hero.price.toLocaleString("en-US"))} gold</small>` : renderAlias(hero.alias)}</button>
      ${admin && ready ? `<button class="button button-secondary" type="button" data-edit-hero-id="${escape(hero.id)}" aria-label="Edit ${escape(hero.name)}">Edit</button>` : ""}
    </article>`).join("")
      : ready ? `<p>${isItem ? "No items found." : "No heroes found."}</p>` : "";
  }

  function applyCatalog(nextCatalog) {
    catalog = nextCatalog;
    entries = catalog[collection].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
    if (heroCount) {
      heroCount.textContent = `${entries.length} ${entries.length === 1 ? "hero" : "heroes"} in the catalog`;
      heroCount.hidden = false;
    }
    if (categoryFilter) {
      const selection = categoryFilter.value;
      const choices = categories();
      categoryFilter.replaceChildren(new Option("All categories", ""), ...choices.map((value) => new Option(value, value)));
      categoryFilter.value = choices.includes(selection) ? selection : "";
    }
    renderGrid();
  }

  async function load() {
    const request = ++loadNumber;
    ready = false;
    status.hidden = true;
    grid.setAttribute("aria-busy", "true");
    if (add) add.disabled = true;
    grid.querySelectorAll("[data-edit-hero-id]").forEach((button) => { button.disabled = true; });
    try {
      const nextCatalog = await adapter.encyclopedia(`list_${collection}`);
      if (!page.isConnected || request !== loadNumber) return;
      ready = true;
      applyCatalog(nextCatalog);
      status.hidden = true;
      if (add) add.disabled = false;
    } catch (error) {
      if (!page.isConnected || request !== loadNumber) return;
      status.hidden = false;
      status.textContent = `Could not load ${collection}. ${error.message}`;
      renderGrid();
    } finally {
      if (page.isConnected && request === loadNumber) {
        grid.setAttribute("aria-busy", "false");
      }
    }
  }

  function show(markup) {
    backdropPressed = false;
    dialog.innerHTML = markup;
    if (!dialog.open) dialog.showModal();
  }

  function renderAlias(alias) {
    return alias ? `<small class="encyclopedia-alias">${escape(alias)}</small>` : "";
  }

  function heading(title, alias) {
    return `<header class="modal-heading"><div><h2 id="encyclopedia-${kind}-title">${escape(title)}</h2>${renderAlias(alias)}</div><button class="icon-button" type="button" data-hero-close aria-label="Close">×</button></header>`;
  }

  function detail(hero) {
    show(`${heading(hero.name, isItem ? "" : hero.alias)}
      ${admin && ready ? `<div class="encyclopedia-detail-actions"><button class="button button-primary" type="button" data-hero-edit>Edit ${kind}</button></div>` : ""}
      <div class="encyclopedia-detail">${photo(hero)}
        ${isItem ? `<p class="encyclopedia-item-summary">${escape(hero.category)} · <strong>${escape(hero.price.toLocaleString("en-US"))} gold</strong></p>
          ${itemDetails.filter(({ key }) => hero[key]).map(({ key, label }) => `<article class="encyclopedia-skill"><h3>${label}</h3><p class="encyclopedia-description">${escape(hero[key])}</p></article>`).join("")}`
          : `<h3>Skills</h3>${renderSkills(hero.skills, escape)}`}
      </div>
      ${admin && ready ? `<div class="modal-actions"><button class="danger-button" type="button" data-hero-delete>Delete ${kind}</button></div>` : ""}
      <p data-hero-error role="alert" hidden></p>`);
    dialog.querySelector("[data-hero-edit]")?.addEventListener("click", () => edit(hero));
    dialog.querySelector("[data-hero-delete]")?.addEventListener("click", () => confirmDeletion(hero));
  }

  function setBusy(value) {
    saving = value;
    for (const button of dialog.querySelectorAll("button")) button.disabled = value;
    dialog.setAttribute("aria-busy", String(value));
  }

  function report(error) {
    const message = dialog.querySelector("[data-hero-error]");
    message.textContent = error.message;
    message.hidden = false;
    if (error.status === 409) void load();
  }

  async function save(action, payload, afterSave) {
    if (saving) return;
    setBusy(true);
    try {
      const fields = typeof payload === "function" ? await payload() : payload;
      const next = await adapter.encyclopedia(action, fields);
      if (!page.isConnected) return;
      applyCatalog(next);
      afterSave();
    } catch (error) {
      if (page.isConnected) report(error);
    } finally {
      setBusy(false);
    }
  }

  function confirmDeletion(hero) {
    const revision = catalog.revision;
    show(`${heading(`Delete ${kind}`)}<p>Remove <strong>${escape(hero.name)}</strong> and its image from the Encyclopedia?</p>
      <p data-hero-error role="alert" hidden></p>
      <div class="modal-actions"><button class="button button-secondary" type="button" data-hero-cancel>Cancel</button><button class="danger-button" type="button" data-hero-confirm>Delete ${kind}</button></div>`);
    dialog.querySelector("[data-hero-cancel]").onclick = () => detail(hero);
    dialog.querySelector("[data-hero-confirm]").onclick = () => save(`delete_${kind}`, { id: hero.id, revision }, () => {
      dialog.close();
      notify(isItem ? "Item deleted." : "Hero deleted.");
    });
  }

  function edit(hero) {
    if (!ready) return;
    const revision = catalog.revision;
    const imageLabel = isItem ? "item icon" : "hero photo";
    show(`${heading(`${hero ? "Edit" : "Add"} ${kind}`)}
      <form class="encyclopedia-form">
        <label class="field-label">${isItem ? "Item" : "Hero"} name<input name="entryName" required maxlength="80" value="${escape(hero?.name || "")}"></label>
        ${isItem ? "" : `<label class="field-label">Alias / Title (optional)<input name="alias" maxlength="100" value="${escape(hero?.alias || "")}"></label>`}
        <div class="encyclopedia-photo-field">
          <div data-hero-photo-preview>${hero ? photo(hero) : ""}</div>
          <label class="field-label">${hero ? "Replace" : "Upload"} ${imageLabel}<input name="photo" type="file" accept="${acceptedImages.join(",")}"><small>JPEG, PNG or WebP · up to ${maxUploadMB} MB before compression</small></label>
        </div>
        ${isItem ? `<div class="encyclopedia-skill-fields">
          <label class="field-label">Category<input name="category" list="encyclopedia-item-categories" value="${escape(hero?.category)}" maxlength="40" required></label>
          <datalist id="encyclopedia-item-categories">${categories().map((value) => `<option value="${escape(value)}">`).join("")}</datalist>
          <label class="field-label">Price (gold)<input name="price" type="number" min="0" max="100000" step="1" required value="${escape(hero?.price ?? "")}"></label>
        </div>
        ${itemDetails.map(({ key, label, limit }) => `<label class="field-label">${label}<textarea name="${key}" maxlength="${limit}" rows="2">${escape(hero?.[key] || "")}</textarea></label>`).join("")}`
        : '<datalist id="encyclopedia-skill-slots"><option value="Passive"><option value="Skill 1"><option value="Skill 2"><option value="Skill 3"><option value="Ultimate"></datalist><div data-hero-skills></div><button class="button button-secondary" type="button" data-add-skill>Add skill</button>'}
        <p data-hero-error role="alert" hidden></p>
        <div class="modal-actions"><button class="button button-secondary" type="button" data-hero-close>Cancel</button><button class="button button-primary" type="submit">Save ${kind}</button></div>
      </form>`);
    const form = dialog.querySelector("form");
    const photoPreview = form.querySelector("[data-hero-photo-preview]");
    const fileInput = form.elements.namedItem("photo");
    fileInput.onchange = () => {
      const file = fileInput.files[0];
      if (!isAcceptedPhoto(file)) {
        photoPreview.innerHTML = hero ? photo(hero) : "";
        return;
      }
      const preview = document.createElement("img");
      preview.className = "encyclopedia-photo";
      preview.alt = `Selected ${imageLabel}`;
      const url = URL.createObjectURL(file);
      preview.onload = preview.onerror = () => URL.revokeObjectURL(url);
      preview.src = url;
      photoPreview.replaceChildren(preview);
    };
    const skills = form.querySelector("[data-hero-skills]");
    const addSkillButton = form.querySelector("[data-add-skill]");
    function addSkill(skill = {}) {
      skills.insertAdjacentHTML("beforeend", `<fieldset class="encyclopedia-skill"><legend>Skill</legend>
        <label class="field-label">Slot<input name="type" list="encyclopedia-skill-slots" required maxlength="40" placeholder="Passive, Skill 1, Ultimate…" value="${escape(skill.type || "")}"></label>
        <label class="field-label">Skill name<input name="name" required maxlength="80" value="${escape(skill.name || "")}"></label>
        <label class="field-label">Effect<textarea name="description" required maxlength="3000" rows="3">${escape(skill.description || "")}</textarea></label>
        <div class="encyclopedia-skill-fields">
          <label class="field-label">Cooldown<input name="cooldown" maxlength="100" value="${escape(skill.cooldown || "")}"></label>
          <label class="field-label">Resource cost<input name="cost" maxlength="100" value="${escape(skill.cost || "")}"></label>
        </div>
        <button class="danger-button" type="button" data-remove-skill>Remove skill</button>
      </fieldset>`);
      addSkillButton.hidden = skills.children.length >= 12;
    }
    if (skills) {
      hero?.skills.forEach(addSkill);
      addSkillButton.onclick = () => addSkill();
      skills.onclick = (event) => {
        if (!event.target.closest("[data-remove-skill]")) return;
        event.target.closest("fieldset").remove();
        addSkillButton.hidden = false;
      };
    }
    form.onsubmit = (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const name = data.get("entryName").trim();
      const id = hero?.id || entryId(name);
      const fields = isItem
        ? { category: data.get("category"), price: Number(data.get("price")), ...Object.fromEntries(itemDetails.map(({ key }) => [key, data.get(key)])) }
        : { alias: data.get("alias").trim(), skills: [...skills.children].map((fieldset) => Object.fromEntries(
          [...fieldset.querySelectorAll("[name]")].map((input) => [input.name, input.value]),
        )) };
      save(`save_${kind}`, async () => {
        if (!name || !id || entries.some((entry) => entry.id !== hero?.id && (entry.id === id || entry.name.toLowerCase() === name.toLowerCase()))) {
          throw new Error(`Use a unique ${kind} name with at least one letter or number.`);
        }
        const file = data.get("photo");
        const image = file?.size ? await preparePhoto(file) : undefined;
        return { id, name, revision, ...fields, ...(image ? { image } : {}) };
      }, () => {
        detail(entries.find((entry) => entry.id === id));
        notify(isItem ? "Item saved." : "Hero saved.");
      });
    };
  }

  search.addEventListener("input", renderGrid);
  categoryFilter?.addEventListener("change", renderGrid);
  grid.addEventListener("click", (event) => {
    const editButton = event.target.closest("[data-edit-hero-id]");
    if (editButton) {
      edit(entries.find((hero) => hero.id === editButton.dataset.editHeroId));
      return;
    }
    const button = event.target.closest("[data-hero-id]");
    if (button) detail(entries.find((hero) => hero.id === button.dataset.heroId));
  });
  add?.addEventListener("click", () => edit());
  function isBackdropClick(event) {
    if (event.target !== dialog) return false;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
  }
  if (!isItem) {
    dialog.addEventListener("pointerdown", (event) => {
      backdropPressed = event.button === 0 && isBackdropClick(event);
    });
  }
  dialog.addEventListener("click", (event) => {
    const shouldClose = event.target.closest("[data-hero-close]") || (backdropPressed && isBackdropClick(event));
    backdropPressed = false;
    if (!saving && shouldClose) {
      dialog.close();
      return;
    }
    const skill = event.target.closest("[data-skill-index]");
    if (!skill) return;
    dialog.querySelectorAll("[data-skill-index]").forEach((button) => {
      const selected = button === skill;
      button.setAttribute("aria-pressed", String(selected));
      const panel = document.getElementById(button.getAttribute("aria-controls"));
      if (panel) panel.hidden = !selected;
    });
  });
  dialog.addEventListener("cancel", (event) => { if (saving) event.preventDefault(); });
  return load;
}
