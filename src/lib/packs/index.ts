/**
 * Best practice packs: built-in rules and skills for a stack, turned on per project. Agent text stays English.
 */
import { msg } from "@/lib/i18n";
import type { Skill } from "@/lib/skills/rules";

export type Pack = {
  id: string;
  name: string;
  description: string;
  rules: string[];
  skills: Omit<Skill, "source">[];
};

const skill = (name: string, description: string, steps: string[]) =>
  ({ name, description, body: steps.map((step, i) => `${i + 1}. ${step}`).join("\n") });

export const PACKS: Pack[] = [
  {
    id: "laravel",
    name: "Laravel",
    description: msg("Laravel apps: conventions, safe database changes and tests."),
    rules: [
      "Follow the Laravel version in composer.json and the patterns already in the app.",
      "Validate input in form requests, and authorise with policies or gates.",
      "Change the database only with new migrations. Never edit one that may have run.",
      "Eager load relations that a list reads. Keep env() inside config files.",
    ],
    skills: [
      skill("laravel-feature", "Adding a page, endpoint or model to a Laravel app", [
        "Read the routes and one similar feature first, and copy its structure.",
        "Create the migration, model and factory, then the form request and policy.",
        "Keep controllers thin. Put work that can wait in a queued job.",
        "Guard against mass assignment, and escape output (no {!! !!} with user data).",
        "Add a feature test for the success case, a validation failure and a forbidden user.",
      ]),
      skill("laravel-debug", "Finding the cause of an error in a Laravel app", [
        "Read the newest entries in storage/logs.",
        "Reproduce it in a failing test.",
        "Check configuration caching, queue workers and pending migrations before changing code.",
      ]),
    ],
  },
  {
    id: "react",
    name: "React",
    description: msg("React and Next.js: components, state, accessibility and tests."),
    rules: [
      "Follow the React and framework versions in package.json and the existing component style.",
      "Derive values during render. Use effects only to sync with something outside React.",
      "Give list items stable keys, and use semantic, keyboard-usable elements.",
      "Never put secrets in code that reaches the browser.",
    ],
    skills: [
      skill("react-component", "Building or changing a React component", [
        "Reuse the project's components and design tokens before writing new ones.",
        "Keep state as low as possible. Lift it only when two components need it.",
        "Handle loading, empty and error states.",
        "Label controls, keep focus visible, and check a phone-sized screen.",
        "Test what the user sees and does, not internal state.",
      ]),
    ],
  },
  {
    id: "godot",
    name: "Godot",
    description: msg("Godot games: GDScript style, scenes and signals."),
    rules: [
      "Follow the Godot version in project.godot. Do not mix Godot 3 and Godot 4 syntax.",
      "Use typed GDScript, snake_case names and PascalCase class names.",
      "Connect nodes with signals. A child should not reach up into its parent.",
      "Move bodies in _physics_process, and scale movement by delta where the API does not.",
    ],
    skills: [
      skill("godot-scene", "Adding or changing a Godot scene and its script", [
        "Keep one responsibility per scene, and instance scenes instead of copying nodes.",
        "Hold node references in @onready variables, and tunable values in @export variables.",
        "Edit .tscn files with care: keep resource ids unique and load_steps consistent.",
        "Keep shared state in an autoload only when many scenes need it.",
        "Run the project headless to catch script and resource errors.",
      ]),
    ],
  },
  {
    id: "python",
    name: "Python",
    description: msg("Python projects: types, dependencies and tests."),
    rules: [
      "Follow the project's Python version, formatter and dependency tool.",
      "Type the signatures of new functions. Do not catch exceptions you cannot handle.",
      "Never build SQL or shell commands by joining strings with user input.",
    ],
    skills: [
      skill("python-tests", "Writing tests for Python code", [
        "Use the test runner the project already has.",
        "Cover the normal case, an edge case and an error.",
        "Replace network and clock at the boundary, not the code under test.",
      ]),
    ],
  },
  {
    id: "typescript",
    name: "TypeScript and Node",
    description: msg("TypeScript and Node: strict types, input checks and async code."),
    rules: [
      "Keep the compiler strict. Avoid any and unchecked casts.",
      "Check data from outside (requests, files, APIs) where it enters.",
      "Await or return every promise, and do not block the event loop in request handlers.",
    ],
    skills: [
      skill("node-endpoint", "Adding an endpoint to a Node server", [
        "Check who is asking before reading the input, and check that they may touch that record.",
        "Validate the input, and limit its size.",
        "Answer errors without stack traces or internal details.",
        "Test success, bad input and a user without access.",
      ]),
    ],
  },
  {
    id: "expo",
    name: "Expo and React Native",
    description: msg("Phone apps with Expo: screens, permissions and store builds."),
    rules: [
      "Follow the Expo SDK version in package.json, and add native modules with npx expo install.",
      "Respect safe areas and the on-screen keyboard. Touch targets need room.",
      "Keep secrets on a server: everything in the app can be read.",
    ],
    skills: [
      skill("expo-release", "Preparing an Expo app for a store", [
        "Check the bundle id, version, build number, icon and splash screen in the app config.",
        "Ask only for permissions the app uses, each with a clear reason.",
        "Run npx expo-doctor and fix what it reports.",
      ]),
    ],
  },
];

const chosen = (ids: string[]) => PACKS.filter((pack) => ids.includes(pack.id));

/** The prompt section, or nothing. */
export function packRules(ids: string[]) {
  const packs = chosen(ids);
  if (!packs.length) return undefined;
  const lines = packs.flatMap((pack) => pack.rules.map((rule) => `- ${pack.name}: ${rule}`));
  return (
    "Best practices for this project's stack. The repository's own conventions and the user's instructions " +
    `come first.\n${lines.join("\n")}`
  );
}

export const packSkills = (ids: string[]): Skill[] =>
  chosen(ids).flatMap((pack) => pack.skills.map((s) => ({ ...s, source: "pack" as const })));
