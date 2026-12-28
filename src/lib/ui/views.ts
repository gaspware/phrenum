import { msg } from "@/lib/i18n";

/** What is known about a project when choosing its tabs: its files, and the services it runs. */
export type Traits = { paths: string[]; services: number };

type View = {
  id: string; label: string;
  /** Left out: not in the row of tabs. */
  group?: string;
  /** Whether the tab is of use here. Left out: always. A tab that does not fit stays under More. */
  fits?: (traits: Traits) => boolean;
};

const any = (pattern: RegExp) => ({ paths }: Traits) => paths.some((path) => pattern.test(path));

/** The tabs come in groups, so that only a few show at a time. The repository's group is named after its forge. */
export const GROUPS = [
  { id: "code", label: msg("Code") },
  { id: "app", label: msg("App") },
  { id: "agents", label: msg("Agents") },
  { id: "repo", label: "GitHub" },
] as const;

export type GroupId = (typeof GROUPS)[number]["id"];

/** The tabs of a project's editor area. A new tab is a line here, in its group, and its panel in the workspace. */
export const VIEWS = [
  { id: "editor", group: "code", label: msg("Editor") },
  { id: "changes", group: "code", label: msg("changes") },
  { id: "guide", group: "code", label: msg("guide") },
  { id: "preview", group: "app", label: msg("preview") },
  { id: "design", group: "app", label: msg("design") },
  {
    id: "database", group: "app", label: msg("database"),
    fits: (traits) => traits.services > 0
      || any(/\.(sql|sqlite3?|db|prisma)$|(^|\/)(migrations|drizzle)\/|(^|\/)(artisan|wp-config[^/]*\.php|drizzle\.config\.\w+)$/i)(traits),
  },
  {
    id: "api", group: "app", label: msg("API"),
    // Projects with server code.
    fits: any(/(^|\/)(api|routes)\/|(^|\/)(server\.[tj]s|artisan|manage\.py|openapi\.json|swagger\.json)$/),
  },
  {
    id: "languages", group: "app", label: msg("languages"),
    fits: any(/(^|\/)(locales?|messages|lang|i18n|translations|l10n)\/.*\.(json|arb)$|\.arb$|(^|\/)res\/values[^/]*\/strings\.xml$/),
  },
  {
    id: "addons", group: "app", label: msg("add-ons"),
    // Apps with a server or a page: what can take sign-in, payments and the like.
    fits: any(/\.(html|php|astro|svelte|vue|tsx|jsx)$|(^|\/)(package\.json|composer\.json|requirements\.txt|pyproject\.toml|manage\.py|Gemfile|go\.mod|pubspec\.yaml)$/),
  },
  {
    id: "assets", group: "app", label: msg("assets"),
    // Game projects: their pictures, sounds and models.
    fits: any(/\.(gd|tscn|unity|uproject|tmx|glb|gltf|fbx|blend)$|(^|\/)(project\.godot|conf\.lua)$|(^|\/)(sprites|spritesheets|tilemaps)\//i),
  },
  {
    id: "outputs", group: "app", label: msg("outputs"),
    // Apps, games, hardware and notebooks: what gets built into a file to take away.
    fits: any(/\.(ipynb|ino|kt|swift|csproj|apk|aab|hex|uf2)$|(^|\/)(outputs|dist|release)\/|(^|\/)(platformio\.ini|CMakeLists\.txt|Makefile|Cargo\.toml|go\.mod|pyproject\.toml|build\.gradle(\.kts)?|pubspec\.yaml|eas\.json|tauri\.conf\.json|capacitor\.config\.\w+|project\.godot|Podfile|project\.pbxproj|app\.config\.[jt]s)$/),
  },
  { id: "plan", group: "agents", label: msg("plan") },
  { id: "goals", group: "agents", label: msg("goals") },
  { id: "team", group: "agents", label: msg("threads") },
  { id: "github", group: "repo", label: msg("github") },
  { id: "ci", group: "repo", label: msg("CI"), fits: any(/^\.(github|gitea|forgejo)\/workflows\/|^\.gitlab-ci\.yml$/) },
  /** Opened by the header's Ship button, not from the row of tabs. */
  { id: "ship", label: msg("Ship") },
] as const satisfies readonly View[];

export type ViewId = (typeof VIEWS)[number]["id"];

/** Whether a tab is of use here. Before the files are read, only those that always are. */
export function viewFits(id: ViewId, traits?: Traits) {
  const view: View = VIEWS.find((v) => v.id === id)!;
  return !view.fits || Boolean(traits && view.fits(traits));
}

export const groupOf = (id: ViewId): GroupId | undefined => (VIEWS.find((v) => v.id === id) as { group?: GroupId }).group;
