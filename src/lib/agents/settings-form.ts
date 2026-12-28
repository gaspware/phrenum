import { PHP_VERSIONS } from "@/lib/environment/catalog";

import type { Limits } from "./budget";
import { parseInstructions, type InstructionSettings } from "./instructions";
import { EFFORTS, isProvider, modelOptions, SLOTS, type Target } from "./models";
import type { AgentSlot } from "./slots";

export const MAX_BACKUPS = 5;

/** One `provider/model` per line. The model's own name may contain slashes. Null if a line is not that. */
export function parseBackups(value: string): Target[] | null {
  const lines = value.split("\n").map((line) => line.trim()).filter(Boolean);
  const targets = lines.map((line) => {
    const [provider, ...rest] = line.split("/");
    const model = rest.join("/");
    return isProvider(provider) && model && model.length <= 200 ? { provider, model } : null;
  });
  return lines.length <= MAX_BACKUPS && targets.every((t) => t !== null) ? targets : null;
}

/**
 * A token limit as typed: "200000", "200 000", "200k" or "1.5M". Empty or "unlimited" is null,
 * which is no limit. Undefined if it is none of these.
 */
export function parseTokens(value: string): number | null | undefined {
  let text = value.replace(/\s/g, "").toLowerCase();
  if (!text || text === "unlimited" || text === "ubegrenset") return null;
  if (/^\d{1,3}([.,]\d{3})+$/.test(text)) text = text.replace(/[.,]/g, "");
  const match = /^(\d+(?:[.,]\d+)?)([km]?)$/.exec(text);
  if (!match) return undefined;
  const scale = match[2] === "m" ? 1_000_000 : match[2] === "k" ? 1_000 : 1;
  const tokens = Math.round(Number(match[1].replace(",", ".")) * scale);
  return tokens <= 2_000_000_000 ? tokens : undefined;
}

/** The ticked versions among those the sandbox has. */
export const parsePhpVersions = (form: FormData) => PHP_VERSIONS.filter((v) => form.getAll("phpVersions").includes(v));

/** The project settings form, validated. Null if anything is out of range. */
export function parseSettings(
  form: FormData,
): { slots: AgentSlot[]; limits: Limits; testCommand: string | null; phpVersions: string[]; instructions: InstructionSettings; autoRepair: boolean; autopilot: boolean;
    backupModels: Target[]; autoModels: boolean; cheapModels: Target[] } | null {
  let valid = true;
  const text = (name: string) => {
    const value = String(form.get(name) ?? "").trim();
    valid &&= value.length > 0 && value.length <= 200;
    return value;
  };
  const whole = (name: string) => {
    const value = Number(text(name));
    valid &&= Number.isInteger(value) && value >= 0 && value <= 2_000_000_000;
    return value;
  };
  const dollars = (name: string) => {
    const raw = String(form.get(name) ?? "").trim();
    if (!raw) return null;
    valid &&= Number(raw) >= 0 && Number.isFinite(Number(raw));
    return Number(raw);
  };
  const budget = (name: string) => {
    const tokens = parseTokens(String(form.get(name) ?? ""));
    // A field that was not sent must not lift the limit.
    valid &&= form.has(name) && tokens !== undefined;
    return tokens ?? null;
  };
  const slots = SLOTS.map((slot) => {
    const provider = text(`${slot}.provider`);
    valid &&= isProvider(provider);
    const agent = { slot, name: text(`${slot}.name`), provider, model: text(`${slot}.model`) } as AgentSlot;
    const raw = String(form.get(`${slot}.effort`) ?? "");
    const effort = EFFORTS.find((e) => e === raw) ?? null;
    valid &&= !raw || effort !== null;
    // What the model does not take is dropped. OpenRouter's choices are the ones the form offered.
    const options = modelOptions(agent, agent.provider === "openrouter" ? EFFORTS : undefined);
    agent.effort = effort && options.efforts.includes(effort) ? effort : null;
    agent.fast = options.fast && form.get(`${slot}.fast`) === "on";
    return agent;
  });
  const limits: Limits = {
    runTokens: budget("runTokens"),
    projectTokens: budget("projectTokens"),
    runUsd: dollars("runUsd"),
    projectUsd: dollars("projectUsd"),
    maxSteps: whole("maxSteps"),
    maxSubagentCalls: whole("maxSubagentCalls"),
    ciRepairAttempts: whole("ciRepairAttempts"),
  };
  const testCommand = String(form.get("testCommand") ?? "").trim() || null;
  valid &&= (testCommand?.length ?? 0) <= 1000;
  const phpVersions = parsePhpVersions(form);
  const instructions = parseInstructions(form);
  const backupModels = parseBackups(String(form.get("backupModels") ?? ""));
  valid &&= backupModels !== null;
  const cheapModels = parseBackups(String(form.get("cheapModels") ?? ""));
  valid &&= cheapModels !== null;
  const autoModels = form.get("autoModels") === "on";
  const autopilot = form.get("autopilot") === "on";
  // Autopilot covers failing checks too.
  const autoRepair = autopilot || form.get("autoRepair") === "on";
  return valid && instructions && backupModels && cheapModels
    ? { slots, limits, testCommand, phpVersions, instructions, autoRepair, autopilot, backupModels, autoModels, cheapModels } : null;
}
