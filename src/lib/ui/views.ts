import { msg } from "@/lib/i18n";

/** What is known about a project when choosing its tabs: its files, and the services it runs. */
export type Traits = { paths: string[]; services: number };

type View = {
  id: string; label: string;
  /** Whether the tab is of use here. Left out: always. A tab that does not fit stays under More. */
  fits?: (traits: Traits) => boolean;
};

const any = (pattern: RegExp) => ({ paths }: Traits) => paths.some((path) => pattern.test(path));

/** The tabs of a project's editor area. A new tab is a line here and its panel in the workspace. */
export const VIEWS = [
  { id: "editor", label: msg("Editor") },
  { id: "design", label: msg("design") },
  { id: "preview", label: msg("preview") },
  { id: "plan", label: msg("plan") },
  { id: "goals", label: msg("goals") },
  { id: "team", label: msg("team") },
  { id: "changes", label: msg("changes") },
  {
    id: "database", label: msg("database"),
    fits: (traits) => traits.services > 0
      || any(/\.(sql|sqlite3?|db|prisma)$|(^|\/)(migrations|drizzle)\/|(^|\/)(artisan|wp-config[^/]*\.php|drizzle\.config\.\w+)$/i)(traits),
  },
  {
    id: "api", label: msg("API"),
    // Projects with server code.
    fits: any(/(^|\/)(api|routes)\/|(^|\/)(server\.[tj]s|artisan|manage\.py|openapi\.json|swagger\.json)$/),
  },
  {
    id: "languages", label: msg("languages"),
    fits: any(/(^|\/)(locales?|messages|lang|i18n|translations|l10n)\/.*\.(json|arb)$|\.arb$|(^|\/)res\/values[^/]*\/strings\.xml$/),
  },
  {
    id: "outputs", label: msg("outputs"),
    // Apps, games, hardware and notebooks: what gets built into a file to take away.
    fits: any(/\.(ipynb|ino|kt|swift|csproj|apk|aab|hex|uf2)$|(^|\/)(outputs|dist|release)\/|(^|\/)(platformio\.ini|CMakeLists\.txt|Makefile|Cargo\.toml|go\.mod|pyproject\.toml|build\.gradle(\.kts)?|pubspec\.yaml|eas\.json|tauri\.conf\.json|capacitor\.config\.\w+|project\.godot|Podfile|project\.pbxproj|app\.config\.[jt]s)$/),
  },
  {
    id: "addons", label: msg("add-ons"),
    // Apps with a server or a page: what can take sign-in, payments and the like.
    fits: any(/\.(html|php|astro|svelte|vue|tsx|jsx)$|(^|\/)(package\.json|composer\.json|requirements\.txt|pyproject\.toml|manage\.py|Gemfile|go\.mod|pubspec\.yaml)$/),
  },
  { id: "guide", label: msg("guide") },
  {
    id: "assets", label: msg("assets"),
    // Game projects: their pictures, sounds and models.
    fits: any(/\.(gd|tscn|unity|uproject|tmx|glb|gltf|fbx|blend)$|(^|\/)(project\.godot|conf\.lua)$|(^|\/)(sprites|spritesheets|tilemaps)\//i),
  },
  { id: "github", label: msg("github") },
  /** Opened by the header's Ship button, not from the row of tabs. */
  { id: "ship", label: msg("Ship") },
  { id: "ci", label: msg("CI"), fits: any(/^\.(github|gitea|forgejo)\/workflows\/|^\.gitlab-ci\.yml$/) },
] as const satisfies readonly View[];

export type ViewId = (typeof VIEWS)[number]["id"];

/** Whether a tab is of use here. Before the files are read, only those that always are. */
export function viewFits(id: ViewId, traits?: Traits) {
  const view: View = VIEWS.find((v) => v.id === id)!;
  return !view.fits || Boolean(traits && view.fits(traits));
}
