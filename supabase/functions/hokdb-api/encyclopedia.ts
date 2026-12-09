const branch = "encyclopedia-media";
const maxImageBytes = 650 * 1024;
const maxCatalogBytes = 950_000;

type Skill = { type: string; name: string; description: string; cooldown: string; cost: string };
type Hero = { id: string; name: string; alias?: string; imagePath: string; skills: Skill[]; deleted?: boolean };
type Item = { id: string; name: string; imagePath: string; category: string; price: number; stats: string; effects: string; recipe: string };

export class EncyclopediaError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function githubRequest(repository: string, token: string, path: string, method = "GET", payload?: unknown) {
  const url = `https://api.github.com/repos/${repository}${path ? `/${path}` : ""}`;
  const response = await fetch(url, {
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
    throw new EncyclopediaError("The encyclopedia changed. Reopen the entry and try again.", 409);
  }
  if (!response.ok) {
    throw new EncyclopediaError(`GitHub request failed (${response.status}). Check repository access and branch permissions.`, 502);
  }
  return response.json();
}

async function readCatalog(github: (path: string) => ReturnType<typeof githubRequest>, catalogPath: string): Promise<{ revision: string | null; entries: (Hero | Item)[] }> {
  const ref = await github(`git/ref/heads/${branch}`);
  if (!ref) return { revision: null, entries: [] };
  const revision = ref.object.sha as string;
  const file = await github(`contents/${catalogPath}?ref=${revision}`);
  if (!file) return { revision, entries: [] };
  if (file.encoding !== "base64" || typeof file.content !== "string") {
    throw new EncyclopediaError("Could not read the encyclopedia catalog.", 502);
  }
  const bytes = Uint8Array.from(atob(file.content), (char) => char.charCodeAt(0));
  const entries = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(entries)) throw new EncyclopediaError("Invalid encyclopedia catalog.", 502);
  return { revision, entries: entries.filter((entry) => !entry.deleted) };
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
  const repository = Deno.env.get("HOKDB_GITHUB_REPOSITORY")?.trim() || "";
  const token = Deno.env.get("HOKDB_GITHUB_TOKEN") || "";
  if (!/^[a-z0-9][\w.-]*\/[\w.-]+$/i.test(repository) || /\/(?:\.{1,2})$/.test(repository)) {
    throw new EncyclopediaError("Set HOKDB_GITHUB_REPOSITORY to the GitHub owner/repository on the Edge Function.", 503);
  }
  const github = (path: string, method?: string, payload?: unknown) => githubRequest(repository, token, path, method, payload);
  const isItem = ["list_items", "save_item", "delete_item"].includes(action);
  const kind = isItem ? "item" : "hero";
  const collection = isItem ? "items" : "heroes";
  const catalogPath = `encyclopedia/${collection}.json`;
  const imageDirectory = isItem ? "encyclopedia/item-images" : "encyclopedia/images";
  const isList = action.startsWith("list_");
  if (!isList && !token) {
    throw new EncyclopediaError("GitHub upload is not configured. Set HOKDB_GITHUB_TOKEN on the Edge Function.", 503);
  }
  const catalog = await readCatalog(github, catalogPath);
  if (isList) return { repository, revision: catalog.revision, [collection]: catalog.entries };
  if (body.revision !== catalog.revision) {
    throw new EncyclopediaError("The encyclopedia changed. Reopen the entry and try again.", 409);
  }
  const id = field(body.id, `${kind} ID`, 90, true);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new EncyclopediaError(`Invalid ${kind} ID.`, 400);
  const previous = catalog.entries.find((entry) => entry.id === id);
  const previousImage = previous?.imagePath || "";
  const isDelete = action.startsWith("delete_");
  let entry: Hero | Item | undefined;
  let photo: ReturnType<typeof imageUpload> | undefined;
  if (isDelete) {
    if (!previous) throw new EncyclopediaError(`${isItem ? "Item" : "Hero"} not found.`, 404);
  } else {
    const name = field(body.name, `${kind} name`, 80, true);
    if (catalog.entries.some((existing) => existing.id !== id && existing.name.toLowerCase() === name.toLowerCase())) {
      throw new EncyclopediaError(`An entry named "${name}" already exists.`, 400);
    }
    photo = body.image === undefined ? undefined : imageUpload(body.image);
    const imagePath = photo ? `${imageDirectory}/${id}.${photo.extension}` : previousImage;
    if (isItem) {
      const price = body.price;
      if (typeof price !== "number" || !Number.isInteger(price) || price < 0 || price > 100_000) {
        throw new EncyclopediaError("Gold price must be a whole number between 0 and 100,000.", 400);
      }
      const category = field(body.category, "category", 40, true);
      entry = { id, name, imagePath, category, price, stats: field(body.stats, "stats", 2000),
        effects: field(body.effects, "effects", 3000), recipe: field(body.recipe, "recipe", 2000) };
    } else {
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
      const alias = body.alias === undefined && previous && "alias" in previous
        ? previous.alias
        : field(body.alias, "hero alias/title", 100);
      entry = { id, name, ...(alias ? { alias } : {}), skills, imagePath };
    }
  }
  const entries = catalog.entries.filter((existing) => existing.id !== id);
  if (entry) entries.push(entry);
  const content = JSON.stringify(entries, null, 2) + "\n";
  if (new TextEncoder().encode(content).length > maxCatalogBytes) throw new EncyclopediaError("The catalog has reached its size limit.", 413);
  let base = catalog.revision;
  if (!base) {
    const defaultBranch = (await github(""))?.default_branch;
    base = defaultBranch ? (await github(`git/ref/heads/${encodeURIComponent(defaultBranch)}`))?.object.sha : null;
  }
  if (!base) throw new EncyclopediaError("Could not find the GitHub default branch.", 502);
  const parent = await github(`git/commits/${base}`);
  const tree: Array<Record<string, unknown>> = [{ path: catalogPath, mode: "100644", type: "blob", content }];
  if (previousImage !== entry?.imagePath && ["jpg", "png", "webp"].some((ext) => previousImage === `${imageDirectory}/${id}.${ext}`)) {
    tree.push({ path: previousImage, mode: "100644", type: "blob", sha: null });
  }
  if (photo && entry) {
    const blob = await github("git/blobs", "POST", { content: photo.content, encoding: "base64" });
    tree.push({ path: entry.imagePath, mode: "100644", type: "blob", sha: blob.sha });
  }
  const updatedTree = await github("git/trees", "POST", { base_tree: parent.tree.sha, tree });
  const commit = await github("git/commits", "POST", {
    message: `Encyclopedia: ${isDelete ? "remove" : "save"} ${kind} ${id}`,
    tree: updatedTree.sha,
    parents: [base],
  });
  if (catalog.revision) {
    await github(`git/refs/heads/${branch}`, "PATCH", { sha: commit.sha, force: false });
  } else {
    await github("git/refs", "POST", { ref: `refs/heads/${branch}`, sha: commit.sha });
  }
  return { repository, revision: commit.sha, [collection]: entries };
}
