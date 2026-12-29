"use client";

/** Everything it takes to get work out: commit and pull request, release, deploy, domain and launch. */
import { useState, type ComponentProps } from "react";

import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

import { Domain } from "./domain";
import { Launch } from "./launch";
import { Publish } from "./publish";
import { Releases } from "./releases";
import { Deploy } from "./settings/deploy";
import { SftpDeploy } from "./settings/sftp";

const STEPS = [msg("Pull request"), msg("Release"), msg("Deploy"), msg("Domain"), msg("Launch")] as const;

type Props = ComponentProps<typeof Publish> & { coolify: boolean; chat: boolean; tasks: ComponentProps<typeof SftpDeploy>["tasks"] };

export function Ship({ coolify, chat, tasks, ...props }: Props) {
  const tr = useT();
  const [step, setStep] = useState<(typeof STEPS)[number]>(STEPS[0]);
  const { projectId, scope, active } = props;
  return (
    <div className="space-y-3">
      <nav aria-label={tr("Ship steps")} className="flex gap-1 overflow-x-auto">
        {STEPS.map((name) => (
          <button
            key={name} type="button" aria-current={step === name || undefined} onClick={() => setStep(name)}
            className={cn("aria-current:bg-secondary min-h-9 shrink-0 rounded-full border px-3 text-sm aria-current:font-medium")}
          >
            {tr(name)}
          </button>
        ))}
      </nav>
      {/* Kept while hidden, so that a title typed for the pull request stays. */}
      <div className={step === STEPS[0] ? undefined : "hidden"}>
        <Publish {...props} active={active && step === STEPS[0]} />
      </div>
      {active && step !== STEPS[0] && (
        <div className="mx-auto w-full max-w-2xl space-y-3">
          {step === "Release" && <Releases projectId={projectId} scope={scope} />}
          {step === "Deploy" && (
            <>
              <Deploy projectId={projectId} connected={coolify} />
              <SftpDeploy projectId={projectId} tasks={tasks} />
            </>
          )}
          {step === "Domain" && <Domain projectId={projectId} />}
          {step === "Launch" && <Launch projectId={projectId} chat={chat} />}
        </div>
      )}
    </div>
  );
}
