import { renderEncyclopedia } from "./encyclopedia.js";

export function showEncyclopediaDemo() {
  document.title = "Encyclopedia Demo · HOK Database";
  document.querySelector("#access-gate").remove();
  document.querySelector("#app-shell").hidden = false;
  document.querySelector(".main-nav").innerHTML = '<span class="nav-item active" aria-current="page">Encyclopedia</span>';
  document.querySelector("#admin-toggle-button").remove();
  document.querySelector("#sign-out-button").remove();
  document.querySelector("#theme-button").onclick = () => document.body.classList.toggle("dark-mode");
  const container = document.querySelector("#page-content");
  const banner = document.createElement("p");
  banner.className = "content-card";
  banner.style.padding = "12px";
  banner.textContent = "Local demo · Sample data · Changes reset on refresh";
  container.before(banner);

  const toast = document.querySelector("#toast");
  let toastTimer;
  const photos = new Map();
  let revision = 0;
  let heroes = [{
    id: "sample-hero",
    name: "Sample Hero",
    skills: [
      { type: "Passive", name: "Sample passive", description: "Example of how a skill effect appears on the detail page." },
      { type: "Skill 1", name: "Sample active skill", description: "Example of an active skill with cooldown and resource cost.", cooldown: "8s", cost: "40 Mana" },
    ],
  }];
  const adapter = {
    canWrite: true,
    async encyclopedia(action, body) {
      if (action === "list_heroes") return { revision, heroes };
      if (body.revision !== revision) throw new Error("Reopen the hero and try again.");
      if (action === "save_hero") {
        const { id, name, skills, image } = body;
        heroes = [...heroes.filter((hero) => hero.id !== id), { id, name, skills }];
        if (image) {
          const bytes = Uint8Array.from(atob(image), (char) => char.charCodeAt(0));
          const type = bytes[0] === 0x89 ? "image/png" : "image/webp";
          if (photos.has(id)) URL.revokeObjectURL(photos.get(id));
          photos.set(id, URL.createObjectURL(new Blob([bytes], { type })));
        }
      } else if (action === "delete_hero") {
        heroes = [...heroes.filter((hero) => hero.id !== body.id), { id: body.id, deleted: true }];
        if (photos.has(body.id)) URL.revokeObjectURL(photos.get(body.id));
        photos.delete(body.id);
      }
      return { revision: ++revision, heroes };
    },
  };
  renderEncyclopedia(container, {
    names: ["Allain", "Angela", "Arli", "Augran", "Biron", "Charlotte"],
    adapter,
    escape: (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char]),
    photoUrl: (hero) => photos.get(hero.id),
    notify(message) {
      toast.textContent = message;
      toast.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
    },
  });
}
