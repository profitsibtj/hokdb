const repository = "profitsibtj/hokdb";
const branch = "encyclopedia-media";
const catalogPath = "encyclopedia/heroes.json";
const maxImageBytes = 650 * 1024;
const maxCatalogBytes = 950_000;

type Skill = { type: string; name: string; description: string; cooldown: string; cost: string };
type Hero = { id: string; name: string; imagePath: string; skills: Skill[]; deleted?: boolean };

export class EncyclopediaError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function github(path: string, method = "GET", payload?: unknown) {
  const token = Deno.env.get("HOKDB_GITHUB_TOKEN");
  if (!token && method !== "GET") {
    throw new EncyclopediaError("GitHub upload is not configured. Set HOKDB_GITHUB_TOKEN on the Edge Function.", 503);
  }
  const response = await fetch(`https://api.github.com/repos/${repository}/${path}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(payload ? { "Content-Type": "application/json" } : {}),
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  if (response.status === 404 && method === "GET") return null;
  if (response.status === 409 || (response.status === 422 && path.startsWith("git/refs"))) {
    throw new EncyclopediaError("The encyclopedia changed. Reopen the hero and try again.", 409);
  }
  if (!response.ok) {
    throw new EncyclopediaError(`GitHub request failed (${response.status}). Check repository access and branch permissions.`, 502);
  }
  return response.json();
}

async function readCatalog(): Promise<{ revision: string | null; heroes: Hero[] }> {
  const ref = await github(`git/ref/heads/${branch}`);
  if (!ref) return { revision: null, heroes: [] };
  const revision = ref.object.sha as string;
  const file = await github(`contents/${catalogPath}?ref=${revision}`);
  if (!file) return { revision, heroes: [] };
  if (file.encoding !== "base64" || typeof file.content !== "string") {
    throw new EncyclopediaError("Could not read the encyclopedia catalog.", 502);
  }
  const bytes = Uint8Array.from(atob(file.content), (char) => char.charCodeAt(0));
  const heroes = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(heroes)) throw new EncyclopediaError("Invalid encyclopedia catalog.", 502);
  return { revision, heroes };
}

function field(value: unknown, label: string, max: number, required = false): string {
  const result = typeof value === "string" ? value.trim() : "";
  if (result.length > max || (required && !result)) throw new EncyclopediaError(`Invalid ${label}.`, 400);
  return result;
}

function imageUpload(value: unknown) {
  if (typeof value !== "string" || !value || value.length > Math.ceil(maxImageBytes / 3) * 4) {
    throw new EncyclopediaError("Choose a JPEG, PNG or WebP photo up to 650 KiB.", 400);
  }
  let bytes: string;
  try { bytes = atob(value); } catch { throw new EncyclopediaError("Invalid photo encoding.", 400); }
  if (bytes.length > maxImageBytes) throw new EncyclopediaError("Photo exceeds 650 KiB.", 400);
  const extension = bytes.startsWith("\xff\xd8\xff") ? "jpg"
    : bytes.startsWith("\x89PNG\r\n\x1a\n") ? "png"
    : bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP" ? "webp" : "";
  if (!extension) throw new EncyclopediaError("Only JPEG, PNG and WebP photos are supported.", 400);
  return { extension, content: value };
}

export async function encyclopediaAction(action: string, body: Record<string, unknown>) {
  const catalog = await readCatalog();
  if (action === "list_heroes") return catalog;
  if (!Deno.env.get("HOKDB_GITHUB_TOKEN")) {
    throw new EncyclopediaError("GitHub upload is not configured. Set HOKDB_GITHUB_TOKEN on the Edge Function.", 503);
  }
  if (body.revision !== catalog.revision) {
    throw new EncyclopediaError("The encyclopedia changed. Reopen the hero and try again.", 409);
  }
  const id = field(body.id, "hero ID", 90, true);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new EncyclopediaError("Invalid hero ID.", 400);
  const previous = catalog.heroes.find((hero) => hero.id === id);
  const previousImage = previous?.imagePath || "";
  let hero: Hero;
  let photo: ReturnType<typeof imageUpload> | undefined;
  if (action === "delete_hero") {
    hero = { id, name: previous?.name || "", skills: [], imagePath: "", deleted: true };
  } else {
    const name = field(body.name, "hero name", 80, true);
    if (catalog.heroes.some((entry) => entry.id !== id && !entry.deleted && entry.name.toLowerCase() === name.toLowerCase())) {
      throw new EncyclopediaError("A hero with this name already exists.", 409);
    }
    if (!Array.isArray(body.skills) || body.skills.length > 12) throw new EncyclopediaError("Maximum 12 skills per hero.", 400);
    const skills = body.skills.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new EncyclopediaError("Invalid skill.", 400);
      return {
        type: field(value.type, "skill slot", 40, true),
        name: field(value.name, "skill name", 80, true),
        description: field(value.description, "skill description", 3000, true),
        cooldown: field(value.cooldown, "cooldown", 100),
        cost: field(value.cost, "resource cost", 100),
      };
    });
    photo = body.image === undefined ? undefined : imageUpload(body.image);
    const imagePath = photo ? `encyclopedia/images/${id}.${photo.extension}` : previousImage;
    hero = { id, name, skills, imagePath };
  }
  const heroes = [...catalog.heroes.filter((entry) => entry.id !== id), hero];
  const content = JSON.stringify(heroes, null, 2) + "\n";
  if (new TextEncoder().encode(content).length > maxCatalogBytes) throw new EncyclopediaError("The catalog has reached its size limit.", 413);
  const base = catalog.revision || (await github("git/ref/heads/main"))?.object.sha;
  if (!base) throw new EncyclopediaError("Could not find the GitHub main branch.", 502);
  const parent = await github(`git/commits/${base}`);
  const tree: Array<Record<string, unknown>> = [{ path: catalogPath, mode: "100644", type: "blob", content }];
  if (previousImage && previousImage !== hero.imagePath && /^encyclopedia\/images\/[a-z0-9-]+\.(jpg|png|webp)$/.test(previousImage)) {
    tree.push({ path: previousImage, mode: "100644", type: "blob", sha: null });
  }
  if (photo) {
    const blob = await github("git/blobs", "POST", { content: photo.content, encoding: "base64" });
    tree.push({ path: hero.imagePath, mode: "100644", type: "blob", sha: blob.sha });
  }
  const updatedTree = await github("git/trees", "POST", { base_tree: parent.tree.sha, tree });
  const commit = await github("git/commits", "POST", {
    message: `Encyclopedia: ${action === "delete_hero" ? "remove" : "save"} ${id}`,
    tree: updatedTree.sha,
    parents: [base],
  });
  if (catalog.revision) {
    await github(`git/refs/heads/${branch}`, "PATCH", { sha: commit.sha, force: false });
  } else {
    await github("git/refs", "POST", { ref: `refs/heads/${branch}`, sha: commit.sha });
  }
  return { revision: commit.sha, heroes };
}
