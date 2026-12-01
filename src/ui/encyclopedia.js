const maxPhotoBytes = 650 * 1024;
const imageRoot = "https://raw.githubusercontent.com/profitsibtj/hokdb/";

function heroId(name) {
  return name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function preparePhoto(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 15 * 1024 * 1024) {
    throw new Error("Choose a JPEG, PNG or WebP photo up to 15 MB.");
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

export function renderEncyclopedia(container, { names, adapter, escape, notify, photoUrl = () => "" }) {
  const admin = !!adapter.canWrite;
  container.innerHTML = `<section class="content-card encyclopedia" data-encyclopedia-admin="${admin}">
    <div class="section-heading encyclopedia-heading">
      <div><h1>Encyclopedia</h1><p>Honor of Kings heroes and skills</p></div>
      ${admin ? '<button class="button button-secondary" type="button" data-hero-add disabled>Add hero</button>' : ""}
    </div>
    <div class="encyclopedia-content">
      <label class="field-label encyclopedia-search">Find a hero<input type="search" placeholder="Search by name"></label>
      <p data-hero-status role="status">Loading hero details…</p>
      <div class="encyclopedia-grid"></div>
    </div>
    <dialog class="modal encyclopedia-dialog" aria-labelledby="encyclopedia-dialog-title"></dialog>
  </section>`;
  const page = container.querySelector(".encyclopedia");
  const search = page.querySelector("input[type=search]");
  const grid = page.querySelector(".encyclopedia-grid");
  const status = page.querySelector("[data-hero-status]");
  const add = page.querySelector("[data-hero-add]");
  const dialog = page.querySelector("dialog");
  let catalog = { heroes: [], revision: null };
  let heroes = [];
  let ready = false;
  let saving = false;

  function photo(hero) {
    const localUrl = photoUrl(hero);
    if (localUrl) return `<img class="encyclopedia-photo" alt="" loading="lazy" src="${escape(localUrl)}">`;
    if (!/^[a-f0-9]{40}$/.test(catalog.revision || "") || !/^encyclopedia\/images\/[a-z0-9-]+\.(jpg|png|webp)$/.test(hero.imagePath || "")) {
      return '<span class="encyclopedia-photo" aria-hidden="true">' + escape(hero.name.slice(0, 1)) + '</span>';
    }
    return `<img class="encyclopedia-photo" alt="" loading="lazy" src="${imageRoot}${catalog.revision}/${hero.imagePath}">`;
  }

  function renderGrid() {
    const term = search.value.trim().toLocaleLowerCase();
    const filtered = heroes.filter((hero) => hero.name.toLocaleLowerCase().includes(term));
    grid.innerHTML = filtered.length ? filtered.map((hero) => `<button class="encyclopedia-hero" type="button" data-hero-id="${escape(hero.id)}">${photo(hero)}<span>${escape(hero.name)}</span></button>`).join("")
      : '<p>No heroes found.</p>';
  }

  function applyCatalog(nextCatalog) {
    catalog = nextCatalog;
    const entries = new Map(names.map((name) => [heroId(name), { id: heroId(name), name, skills: [] }]));
    for (const hero of catalog.heroes) {
      if (hero.deleted) entries.delete(hero.id);
      else entries.set(hero.id, hero);
    }
    heroes = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
    renderGrid();
  }

  async function load() {
    try {
      const nextCatalog = await adapter.encyclopedia("list_heroes");
      if (!page.isConnected) return;
      applyCatalog(nextCatalog);
      ready = true;
      status.hidden = true;
      if (add) add.disabled = false;
    } catch (error) {
      if (!page.isConnected) return;
      status.hidden = false;
      status.textContent = `Could not load saved hero details. ${error.message}`;
    }
  }

  function show(markup) {
    dialog.innerHTML = markup;
    if (!dialog.open) dialog.showModal();
  }

  function heading(title) {
    return `<header class="modal-heading"><h2 id="encyclopedia-dialog-title">${escape(title)}</h2><button class="icon-button" type="button" data-hero-close aria-label="Close">×</button></header>`;
  }

  function detail(hero) {
    show(`${heading(hero.name)}
      <div class="encyclopedia-detail">${photo(hero)}
        <h3>Skills</h3>
        ${hero.skills.length ? hero.skills.map((skill) => `<article class="encyclopedia-skill">
          <small>${escape(skill.type)}</small><h4>${escape(skill.name)}</h4>
          ${skill.cooldown || skill.cost ? `<p class="encyclopedia-skill-meta">${[skill.cooldown && `Cooldown: ${escape(skill.cooldown)}`, skill.cost && `Cost: ${escape(skill.cost)}`].filter(Boolean).join(" · ")}</p>` : ""}
          <p class="encyclopedia-description">${escape(skill.description)}</p>
        </article>`).join("") : "<p>Skill details haven’t been added yet.</p>"}
      </div>
      ${admin && ready ? '<div class="modal-actions"><button class="danger-button" type="button" data-hero-delete>Delete hero</button><button class="button button-secondary" type="button" data-hero-edit>Edit hero</button></div>' : ""}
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
    show(`${heading("Delete hero")}<p>Remove <strong>${escape(hero.name)}</strong> and its photo from the Encyclopedia?</p>
      <p data-hero-error role="alert" hidden></p>
      <div class="modal-actions"><button class="button button-secondary" type="button" data-hero-cancel>Cancel</button><button class="danger-button" type="button" data-hero-confirm>Delete hero</button></div>`);
    dialog.querySelector("[data-hero-cancel]").onclick = () => detail(hero);
    dialog.querySelector("[data-hero-confirm]").onclick = () => save("delete_hero", { id: hero.id, revision }, () => {
      dialog.close();
      notify("Hero deleted.");
    });
  }

  function edit(hero) {
    const revision = catalog.revision;
    show(`${heading(hero ? "Edit hero" : "Add hero")}
      <form class="encyclopedia-form">
        <label class="field-label">Hero name<input name="heroName" required maxlength="80" value="${escape(hero?.name || "")}"></label>
        <label class="field-label">Hero photo<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"><small>JPEG, PNG or WebP · up to 15 MB before compression</small></label>
        <div data-hero-skills></div>
        <button class="button button-secondary" type="button" data-add-skill>Add skill</button>
        <p data-hero-error role="alert" hidden></p>
        <div class="modal-actions"><button class="button button-secondary" type="button" data-hero-close>Cancel</button><button class="button button-primary" type="submit">Save hero</button></div>
      </form>`);
    const form = dialog.querySelector("form");
    const skills = form.querySelector("[data-hero-skills]");
    const addSkillButton = form.querySelector("[data-add-skill]");
    function addSkill(skill = {}) {
      skills.insertAdjacentHTML("beforeend", `<fieldset class="encyclopedia-skill"><legend>Skill</legend>
        <label class="field-label">Slot<input name="type" required maxlength="40" placeholder="Passive, Skill 1, Ultimate…" value="${escape(skill.type || "")}"></label>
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
    hero?.skills.forEach(addSkill);
    addSkillButton.onclick = () => addSkill();
    skills.onclick = (event) => {
      if (!event.target.closest("[data-remove-skill]")) return;
      event.target.closest("fieldset").remove();
      addSkillButton.hidden = false;
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const name = data.get("heroName").trim();
      const id = hero?.id || heroId(name);
      const entries = [...skills.children].map((fieldset) => Object.fromEntries(
        [...fieldset.querySelectorAll("[name]")].map((input) => [input.name, input.value]),
      ));
      save("save_hero", async () => {
        if (!id || heroes.some((entry) => entry.id !== hero?.id && (entry.id === id || entry.name.toLowerCase() === name.toLowerCase()))) {
          throw new Error("Use a unique hero name with at least one letter or number.");
        }
        const file = data.get("photo");
        const image = file?.size ? await preparePhoto(file) : undefined;
        return { id, name, revision, skills: entries, ...(image ? { image } : {}) };
      }, () => {
        detail(heroes.find((entry) => entry.id === id));
        notify("Hero saved.");
      });
    };
  }

  search.addEventListener("input", renderGrid);
  grid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-hero-id]");
    if (button) detail(heroes.find((hero) => hero.id === button.dataset.heroId));
  });
  add?.addEventListener("click", () => edit());
  dialog.addEventListener("click", (event) => {
    if (!saving && event.target.closest("[data-hero-close]")) dialog.close();
  });
  dialog.addEventListener("cancel", (event) => { if (saving) event.preventDefault(); });
  applyCatalog(catalog);
  void load();
}
