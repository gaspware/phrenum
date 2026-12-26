import { msg } from "@/lib/i18n";

import type { ViewId } from "./views";

/** What each tab is for, said the first time it is opened. */
export const VIEW_TIPS: Partial<Record<ViewId, string>> = {
  design: msg("Describe an app and answer a few questions to get a spec and clickable mockups. Then save a look for the project."),
  preview: msg("Your app runs here. Use Click to change to point at something in it instead of describing where it is."),
  plan: msg("A plan is shown here before anything changes. Read it, then build it."),
  goals: msg("Set a goal with a budget and a deadline. Agents work towards it in steps and report back."),
  team: msg("While a task runs, see what each agent is doing and costing, and redirect any of them."),
  changes: msg("Everything the agents changed, line by line. Look through it before you ship."),
  database: msg("Browse the tables of the project's database without leaving the task."),
  outputs: msg("Files your project builds, such as apps and notebooks, ready to download."),
  addons: msg("Add sign-in, payments and more: pick a service, enter its keys, then ask for it to be built in."),
  github: msg("Start tasks from pull requests and issues. To publish your own work, press Ship."),
  ship: msg("Commit, pull request, release and deploy, one step after the other."),
};
