# HOK Database

HOK Database is a static GitHub Pages application. Contains match breakdowns, standings, player statistics, tournament rosters, head-to-head records, and achievements data.

### Change the dark-mode color

Open `src/ui/styles.css`, find `--dark-accent` inside the `body.dark-mode` block, and replace its hex value. The rest of the dark palette is generated automatically from this one color.

```css
--dark-accent: #2f9e63; /* green */
--dark-accent: #d14b4b; /* red */
--dark-accent: #4f7ee8; /* blue */
--dark-accent: #9b62d6; /* purple */
```

Keep only one active `--dark-accent` declaration, save the file, and refresh the website. This changes dark mode only; the light theme is unaffected.

## Encyclopedia

The hero list starts with the existing HOKDB names. In Admin mode, open **Encyclopedia** to add or edit a hero, upload a photo, and enter skill effects, cooldowns, and resource costs. Deleting an entry removes it from the catalog and removes its photo from the current branch. Older Git commits retain their original contents.

To enable saves, deploy the updated `hokdb-api` Supabase Edge Function and configure `HOKDB_GITHUB_TOKEN` in its server-side secrets. Use a fine-grained GitHub token scoped to `profitsibtj/hokdb` with **Contents: Read and write**. The first save creates the `encyclopedia-media` branch from `main`. The public repository serves photos from that branch's commits, so uploaded photos can be accessed by anyone who has their URL. Keep the token out of all Vite environment variables and Git files.

## Copyright

All data is provided by Level Up Indonesia.
