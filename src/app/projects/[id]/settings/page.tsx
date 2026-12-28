import { desc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";

import { msg } from "@/lib/i18n";
import { T } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { AppHeader } from "@/components/app-header";
import { field, Page } from "@/components/page";
import { SettingsSections } from "@/components/settings-sections";
import { listAutomations } from "@/lib/automations";
import { listTrackers } from "@/lib/trackers";
import { Automations } from "./automations";
import { Trackers } from "./trackers";
import { getDb } from "@/db";
import { runs } from "@/db/schema";
import { DEFAULT_LIMITS, getLimits, usageTotals, weekStart, type Limits } from "@/lib/agents/budget";
import { discoverModels } from "@/lib/agents/discovery";
import { BUILT_INS, MAX_CUSTOM_CHARS, SCOPES } from "@/lib/agents/instructions";
import { findOwnProject } from "@/lib/agents/project";
import { formatTokens, tokenField } from "@/lib/usage/format";
import { getAgentSlots } from "@/lib/agents/slots";
import { listHosts } from "@/lib/network/policy";
import { androidConfig, enabledAgents } from "@/sandbox/config";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getConnection } from "@/lib/deploy/coolify";
import { listDocuments } from "@/lib/claude-project";
import { PHP_VERSIONS } from "@/lib/environment/catalog";
import { listServers } from "@/lib/mcp";
import { listPlugins } from "@/lib/plugins";
import { listRunners } from "@/lib/runners";
import { listNotes } from "@/lib/memory";
import { listConversations } from "@/lib/runs/conversations";
import { listVariables } from "@/lib/variables";

import { ClaudeImport } from "./claude-import";
import { Computer } from "./computer";
import { DeleteProject } from "./delete";
import { Deploy } from "./deploy";
import { DevEnvironment } from "./dev-setup";
import { Done } from "./done";
import { Environment } from "./environment";
import { McpServers } from "./mcp";
import { Memory } from "./memory";
import { ModelPicker } from "./model-picker";
import { Presets } from "./presets";
import { PracticePacks } from "./packs";
import { Plugins } from "./plugins";
import { Network } from "./network";
import { ProjectType } from "./project-type";
import { Quality } from "./quality";
import { SettingsForm } from "./settings-form";
import { TokenField } from "./token-field";
import { SftpDeploy } from "./sftp";
import { Repositories } from "./repositories";
import { Sharing } from "./sharing";
import { Variables } from "./variables";

export const dynamic = "force-dynamic";
export const generateMetadata = async () => ({ title: (await getT())(msg("Project settings")) });

const LIMITS: [keyof Limits, string][] = [
  ["runTokens", msg("Tokens per run")],
  ["projectTokens", msg("Project tokens per week")],
  ["runUsd", msg("Run budget, estimated USD (optional)")],
  ["projectUsd", msg("Project budget, estimated USD, all time (optional)")],
  ["maxSteps", msg("Model steps per run")],
  ["maxSubagentCalls", msg("Sub-agent calls per run")],
  ["ciRepairAttempts", msg("CI repair attempts")],
];

export default async function ProjectSettings({ params, searchParams }: PageProps<"/projects/[id]/settings">) {
  const tr = await getT();
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const db = getDb();
  const project = await findOwnProject(db, (await params).id, user.id);
  if (!project) notFound();
  const { saved: justSaved } = await searchParams;
  const claude = project.kind === "terminal";
  const slots = await getAgentSlots(db, project.id, user.id);
  const found = await discoverModels(db, user.id);
  const available = Object.fromEntries(found.map((p) => [p.provider, p.result.ok ? p.result.models : []]));
  const openrouter = found.find((p) => p.provider === "openrouter")?.result;
  const limits = await getLimits(db, project.id);
  const computers = await listRunners(db, user.id);
  // Only for people who have added a computer.
  const placement = computers.length > 0 || Boolean(project.runnerId);
  const [run] = await db.select().from(runs).where(eq(runs.projectId, project.id))
    .orderBy(desc(runs.createdAt)).limit(1);
  const week = await usageTotals(db, "projectId", project.id, weekStart());
  const totals = [
    ...(run ? [[tr("Current run"), await usageTotals(db, "runId", run.id)] as const] : []),
    [tr("Project"), await usageTotals(db, "projectId", project.id)] as const,
  ];
  return (
    <>
    <AppHeader login={user.login} />
    <Page title={tr("{repository} settings", { repository: project.repository })} back={{ href: `/projects/${project.id}`, label: tr("Back to project") }}>
      {justSaved !== undefined && <p role="status" className="rounded-md border p-3 text-sm"><T k="Settings saved." /></p>}
      {!claude && <p className="text-muted-foreground text-sm">
          {totals.map(([label, t]) => (
            <span key={label} className="block">
              <T k="{label}: {a1} tokens, about ${a2} (estimate)" v={{ label: label, a1: (t.inputTokens + t.outputTokens).toLocaleString("en-US"), a2: t.costUsd.toFixed(2) }} />
            </span>
          ))}
          <span className="block">
            {limits.projectTokens === null
              ? <T k="This week: {used} tokens, no limit" v={{ used: formatTokens(week.inputTokens + week.outputTokens) }} />
              : <T k="This week: {used} of {max} tokens" v={{ used: formatTokens(week.inputTokens + week.outputTokens), max: formatTokens(limits.projectTokens) }} />}
            {". "}<T k="The week starts again on Monday at 00:00 UTC." />
          </span>
          <a className="underline" href="/usage"><T k="Usage across projects and monthly cap" /></a>
        </p>}
      <SettingsSections
        label={tr("Project settings sections")}
        groups={[
          ["basics", tr("Basics")], ...(claude ? [] : [["knowledge", tr("Knowledge")] as const]),
          ["connections", tr("Connections")], ["running", tr("Running")], ["shipping", tr("Shipping")],
        ]}
      >
      <div data-group="basics" className="space-y-6">
      <SettingsForm action={`/api/projects/${project.id}/settings`}>
        {!claude && <Presets />}
        <label id="general" className="block scroll-mt-32 text-sm">
          <T k="Test command" />
          <input
            name="testCommand" defaultValue={project.testCommand ?? ""} maxLength={1000}
            placeholder={tr("Suggested from the repository when empty")} className={field}
          />
        </label>
        {!claude && <>
          {slots.map((slot) => (
            <fieldset key={slot.slot} className="bg-card grid gap-3 rounded-xl border p-4 text-sm shadow-xs sm:grid-cols-3">
              <legend className="float-left font-semibold capitalize sm:col-span-3">{slot.slot}</legend>
              <label><T k="Name" /><input name={`${slot.slot}.name`} defaultValue={slot.name} required className={field} /></label>
              <ModelPicker
                slot={slot.slot} provider={slot.provider} model={slot.model} available={available}
                effort={slot.effort} fast={slot.fast}
                openrouterEfforts={openrouter?.ok ? openrouter.efforts : undefined}
              />
            </fieldset>
          ))}
          <details className="bg-card rounded-xl border p-4 shadow-xs">
            <summary className="cursor-pointer font-semibold"><T k="Budgets and limits" /></summary>
            <p className="text-muted-foreground mt-3 text-sm"><T k="A run is everything that follows one message. Write tokens as 200k or 2M. Tick Unlimited, or leave a USD field empty, for no limit." /></p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {LIMITS.map(([name, label]) => name === "runTokens" || name === "projectTokens" ? (
              <TokenField
                key={name} name={name} label={tr(label)} value={tokenField(limits[name])}
                fallback={tokenField(DEFAULT_LIMITS[name])} className={field}
              />
            ) : (
              <label key={name}>
                {tr(label)}
                <input
                  type="number" name={name} min={0} step={name.endsWith("Usd") ? "any" : 1}
                  required={!name.endsWith("Usd")} defaultValue={limits[name] ?? ""}
                  placeholder={name.endsWith("Usd") ? tr("Unlimited") : undefined} className={field}
                />
              </label>
            ))}
            </div>
          </details>
          <details className="bg-card rounded-xl border p-4 shadow-xs">
            <summary className="cursor-pointer font-semibold"><T k="Instructions" /></summary>
            <div className="mt-3 space-y-4">
            <dl className="text-sm">
              {BUILT_INS.map((set) => (
                <div key={set.id}><dt className="font-medium">{set.name}</dt><dd>{set.text}</dd></div>
              ))}
            </dl>
            <p className="text-muted-foreground text-sm"><T k="A set unticked for the project is off for every agent." /></p>
            {SCOPES.map((scope) => {
              const saved = project.instructions[scope];
              return (
                <fieldset key={scope} className="space-y-1">
                  <legend className="font-medium capitalize">{scope}</legend>
                  <div className="flex flex-wrap gap-x-4 text-sm">
                    {BUILT_INS.map((set) => (
                      <label key={set.id} className="flex items-center gap-1">
                        <input
                          type="checkbox" name={`instructions.${scope}.${set.id}`}
                          defaultChecked={!saved?.disabled.includes(set.id)}
                        />
                        {set.name}
                      </label>
                    ))}
                  </div>
                  <label className="block text-sm">
                    <T k="Custom instructions" />
                    <textarea
                      name={`instructions.${scope}.custom`} defaultValue={saved?.custom}
                      maxLength={MAX_CUSTOM_CHARS} rows={2} className={field}
                    />
                  </label>
                </fieldset>
              );
            })}
            </div>
          </details>
        </>}
        <details className="bg-card rounded-xl border p-4 shadow-xs">
          <summary className="cursor-pointer font-semibold"><T k="Advanced" /></summary>
          <div className="mt-3 space-y-4">
            <fieldset className="text-sm">
              <legend><T k="Run the tests on these PHP versions, one at a time (none for PHP 8.4 only)" /></legend>
              <div className="mt-1 flex flex-wrap gap-4">
                {PHP_VERSIONS.map((version) => (
                  <label key={version} className="flex items-center gap-2">
                    <input type="checkbox" name="phpVersions" value={version} defaultChecked={project.phpVersions.includes(version)} />
                    <T k="PHP {version}" v={{ version: version }} />
                  </label>
                ))}
              </div>
              {project.sandboxImage && <p className="text-muted-foreground mt-1"><T k="Not used: this project has its own sandbox image." /></p>}
            </fieldset>
            {!claude && <>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="fasterStarts" defaultChecked={project.fasterStarts} />
                <T k="Faster starts: keep one copy of the code prepared for the next task (uses disk space, not memory)" />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="autoRepair" defaultChecked={project.autoRepair} />
                <T k="Repair failing CI automatically (commits and pushes to the failing branch)" />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="autopilot" defaultChecked={project.autopilot} />
                <T k="Pull request autopilot: also fix review comments on Phrenum’s pull requests and push (never merges)" />
              </label>
              <label className="block text-sm">
                <T k="Backup models, tried in order when a model is down or rate-limited (one provider/model per line)" />
                <textarea
                  name="backupModels" rows={2} className={field}
                  defaultValue={project.backupModels.map((m) => `${m.provider}/${m.model}`).join("\n")}
                  placeholder={tr("openrouter/meta-llama/llama-3.3-70b-instruct:free")}
                />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="autoModels" defaultChecked={project.autoModels} />
                <T k="Choose models automatically: simple tasks go to a cheaper model, and move up if it fails" />
              </label>
              <label className="block text-sm">
                <T k="Cheaper models allowed for simple tasks, best first (one provider/model per line)" />
                <textarea
                  name="cheapModels" rows={2} className={field}
                  defaultValue={project.cheapModels.map((m) => `${m.provider}/${m.model}`).join("\n")}
                  placeholder={tr("anthropic/claude-haiku-5-5")}
                />
              </label>
            </>}
          </div>
        </details>
      </SettingsForm>
      <Repositories projectId={project.id} main={project.repository} />
      <Sharing projectId={project.id} ownerId={user.id} />
      {(claude || enabledAgents().length > 0) && <ProjectType projectId={project.id} kind={project.kind} />}
      <DeleteProject projectId={project.id} repository={project.repository} />
      </div>
      {!claude && <div data-group="knowledge" className="space-y-6">
        <PracticePacks projectId={project.id} chosen={project.practicePacks} />
        <Memory projectId={project.id} initial={await listNotes(db, project.id)} />
        <ClaudeImport projectId={project.id} documents={await listDocuments(db, project.id)} />
      </div>}
      <div data-group="connections" className="space-y-6">
        <Variables projectId={project.id} initial={await listVariables(db, project.id)} />
        {!claude && <McpServers projectId={project.id} initial={await listServers(db, project.id)} />}
        {!claude && <Plugins projectId={project.id} initial={await listPlugins(db, project.id)} />}
        {!claude && <Trackers projectId={project.id} initial={await listTrackers(db, project.id)} />}
        <Network projectId={project.id} ask={project.networkAsk} initial={await listHosts(db, project.id)} />
      </div>
      <div data-group="running" className="space-y-6">
        {placement && <Computer projectId={project.id} current={project.runnerId} computers={computers} />}
        <Environment
          projectId={project.id} image={project.sandboxImage} services={project.services} android={androidConfig().enabled}
          docker={project.runnerId ? project.docker : null}
        />
        <DevEnvironment projectId={project.id} initial={project.devSetup} />
        {!claude && <Automations projectId={project.id} initial={await listAutomations(db, project.id)} />}
        {!claude && <p className="text-sm"><a className="underline" href={`/projects/${project.id}/schedules`}><T k="Schedules →" /></a></p>}
      </div>
      <div data-group="shipping" className="space-y-6">
        <Deploy projectId={project.id} connected={Boolean(await getConnection(db, user.id))} />
        <SftpDeploy projectId={project.id} tasks={await listConversations(db, project.id)} />
        {!claude && <Done projectId={project.id} initial={project.doneRules} />}
        <Quality projectId={project.id} initial={project.qualityChecks} />
        <p className="text-sm"><a className="underline" href={`/projects/${project.id}/reports`}><T k="Reports →" /></a></p>
      </div>
      </SettingsSections>
    </Page>
    </>
  );
}
