/** Writing files a panel made into the task's checkout, and leaving the next step in the message box. */
import { FILES_CHANGED, PREFILL } from "@/lib/files/signals";
import { browserT } from "@/lib/i18n";

import { problem } from "./problem";
import { scoped } from "./scope";

/** Empty when all went well, else what went wrong. */
export async function writeFiles(projectId: string, scope: string, files: { path: string; content: string }[]) {
  for (const file of files) {
    const response = await fetch(scoped(`/api/projects/${projectId}/file`, scope), {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(file),
    }).catch(() => null);
    if (!response?.ok) return problem(response, browserT("Could not save the file"));
  }
  window.dispatchEvent(new Event(FILES_CHANGED));
  return "";
}

export const prefill = (message: string) => window.dispatchEvent(new CustomEvent(PREFILL, { detail: message }));
