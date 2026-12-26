"use client";

/** From an idea, a picture or an address to mockups, a plan and a saved look. */
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { FILES_CHANGED, PREFILL } from "@/lib/files/signals";
import { T, useT } from "@/lib/i18n/client";
import {
  designCss, fileName, MAX_DESCRIPTION, mockupDocument, pageDocument, SAMPLE, type Design, type Studio,
} from "@/lib/studio/rules";
import { problem } from "@/lib/ui/problem";
import { scoped } from "@/lib/ui/scope";

import { useAttachments } from "./attachments";

type Question = { question: string; options: string[] };

const field = "bg-background border-input w-full rounded-md border p-2 text-sm";
const newNonce = () => crypto.randomUUID().replaceAll("-", "");

function Frame({ title, html, className }: { title: string; html: string; className: string }) {
  // Scripts run for the clicks between screens only; the document's policy stops any other.
  return <iframe title={title} srcDoc={html} sandbox="allow-scripts" className={`w-full rounded-md border bg-white ${className}`} />;
}

export function DesignPanel({ projectId, scope, idea }: { projectId: string; scope: string; idea: string }) {
  const tr = useT();
  const [studio, setStudio] = useState<Studio>();
  const [description, setDescription] = useState(idea);
  const [questions, setQuestions] = useState<Question[]>();
  const [answers, setAnswers] = useState<string[]>([]);
  const [wishes, setWishes] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [link, setLink] = useState("");
  const [token, setToken] = useState("");
  const [frames, setFrames] = useState<{ id: string; name: string }[]>();
  const attachments = useAttachments();
  const url = `/api/projects/${projectId}/studio`;

  // A new description from the start box replaces what was here.
  const [given, setGiven] = useState(idea);
  if (given !== idea) {
    setGiven(idea);
    setDescription(idea);
    setQuestions(undefined);
  }

  useEffect(() => {
    void fetch(url).then((r) => (r.ok ? (r.json() as Promise<Studio>) : undefined)).catch(() => undefined)
      .then((found) => found && setStudio(found));
  }, [url]);

  const mockups = useMemo(
    () => studio?.idea && mockupDocument(studio.idea.screens, studio.design, newNonce()), [studio],
  );
  const page = useMemo(() => studio?.page && pageDocument(studio.page.html, newNonce()), [studio]);

  async function post<T>(action: string, body: object): Promise<T | undefined> {
    setError("");
    setNotice("");
    setBusy(action);
    const response = await fetch(url, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...body }),
    }).catch(() => null);
    const found = response?.ok ? ((await response.json()) as T) : undefined;
    if (!found) setError(await problem(response, tr("Could not do that")));
    setBusy("");
    return found;
  }
  const update = async (action: string, body: object) => {
    const found = await post<Studio>(action, body);
    if (found) setStudio(found);
    return Boolean(found);
  };

  async function ask(event: FormEvent) {
    event.preventDefault();
    const found = await post<{ questions: Question[] }>("questions", { description });
    if (!found) return;
    setQuestions(found.questions);
    setAnswers([]);
  }

  async function write(event: FormEvent) {
    event.preventDefault();
    const said = questions?.map((q, i) => ({ question: q.question, answer: answers[i] ?? "" }));
    if (await update("idea", { description, answers: said })) setQuestions(undefined);
  }

  /** Into the task's checkout, then a message for the agents, unsent. */
  async function hand(files: { path: string; content: string }[], message: string) {
    setError("");
    setBusy("files");
    for (const file of files) {
      const response = await fetch(scoped(`/api/projects/${projectId}/file`, scope), {
        method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(file),
      }).catch(() => null);
      if (!response?.ok) {
        setError(await problem(response, tr("Could not save the file")));
        setBusy("");
        return;
      }
    }
    setBusy("");
    setNotice(tr("Added to the project. The message box says what to do next."));
    window.dispatchEvent(new Event(FILES_CHANGED));
    window.dispatchEvent(new CustomEvent(PREFILL, { detail: message }));
  }

  if (!studio) return <p className="text-muted-foreground text-sm"><T k="Loading…" /></p>;
  const made = studio.idea;

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="text-destructive text-sm">{tr(error)}</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}

      <section className="space-y-2">
        <h2 className="font-semibold"><T k="Idea to app" /></h2>
        <form onSubmit={ask} className="space-y-2">
          <textarea
            aria-label={tr("Describe the app")} placeholder={tr("Describe the app you want")} required rows={3}
            maxLength={MAX_DESCRIPTION} value={description} onChange={(e) => setDescription(e.target.value)} className={field}
          />
          <Button type="submit" size="sm" disabled={Boolean(busy)}>
            {busy === "questions" ? <T k="Thinking…" /> : <T k="Ask me questions" />}
          </Button>
        </form>
        {questions && (
          <form onSubmit={write} className="space-y-3">
            {questions.map((q, i) => (
              <label key={q.question} className="block space-y-1 text-sm">
                <span>{q.question}</span>
                <input
                  list={`answers-${i}`} value={answers[i] ?? ""} className={field}
                  onChange={(e) => setAnswers((all) => Object.assign([...all], { [i]: e.target.value }))}
                />
                <span className="flex flex-wrap gap-1">
                  {q.options.map((option) => (
                    <Button
                      key={option} type="button" size="sm" variant={answers[i] === option ? "secondary" : "outline"}
                      onClick={() => setAnswers((all) => Object.assign([...all], { [i]: option }))}
                    >
                      {option}
                    </Button>
                  ))}
                </span>
              </label>
            ))}
            <Button type="submit" size="sm" disabled={Boolean(busy)}>
              {busy === "idea" ? <T k="Drawing the app…" /> : <T k="Make the spec and mockups" />}
            </Button>
          </form>
        )}
        {made && mockups && (
          <div className="space-y-2">
            <h3 className="font-medium">{made.title}</h3>
            <Frame title={tr("Mockups")} html={mockups} className="h-[28rem]" />
            <details className="text-sm">
              <summary><T k="Spec and tasks" /></summary>
              <pre className="font-sans whitespace-pre-wrap">{made.spec}</pre>
              <ol className="list-decimal pl-5">{made.tasks.map((task) => <li key={task}>{task}</li>)}</ol>
            </details>
            <Button
              type="button" size="sm" disabled={Boolean(busy)}
              onClick={() => void hand(
                [
                  { path: "design/spec.md", content: `# ${made.title}\n\n${made.spec}\n\n${made.tasks.map((t) => `- ${t}`).join("\n")}\n` },
                  ...made.screens.map((s) => ({
                    path: `design/mockups/${fileName(s.name)}.html`,
                    content: mockupDocument([s], studio.design, "mockup"),
                  })),
                ],
                tr("Build the app in design/spec.md, screen by screen as the mockups in design/mockups/ show."),
              )}
            >
              <T k="Start building" />
            </Button>
            <p className="text-muted-foreground text-xs"><T k="The task list is also saved in the Plan tab." /></p>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold"><T k="Design board" /></h2>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => { e.preventDefault(); void update("looks", { wishes }); }}
        >
          <input
            aria-label={tr("Wishes for the look")} placeholder={tr("Wishes, such as calm or playful (optional)")}
            maxLength={MAX_DESCRIPTION} value={wishes} onChange={(e) => setWishes(e.target.value)} className={`${field} min-w-0 flex-1`}
          />
          <Button type="submit" size="sm" disabled={Boolean(busy)}>
            {busy === "looks" ? <T k="Thinking…" /> : <T k="Show looks" />}
          </Button>
        </form>
        {studio.design && (
          <p className="text-sm"><T k="Saved for this project: {name}. Agents use it from the next task." v={{ name: studio.design.name }} /></p>
        )}
        <div className="grid gap-3 @min-[40rem]:grid-cols-2">
          {studio.looks?.map((look: Design, i) => (
            <figure key={i} className="space-y-1">
              <Frame title={look.name} html={pageDocument(`<style>${designCss(look)}</style>${SAMPLE}`, "look")} className="h-64" />
              <figcaption className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1"><b>{look.name}</b> {look.summary}</span>
                <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void update("design", { design: look })}>
                  <T k="Use this" />
                </Button>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold"><T k="From a picture, address or Figma" /></h2>
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const images = attachments.images.map(({ name, data }) => ({ name, data }));
            void update("page", { address, notes, images });
          }}
        >
          <input
            aria-label={tr("Website address")} placeholder={tr("Website address (optional)")} value={address}
            onChange={(e) => setAddress(e.target.value)} className={field}
          />
          <input
            type="file" accept="image/*" multiple aria-label={tr("Picture or sketch")} className="text-sm"
            onChange={(e) => { if (e.target.files) void attachments.add([...e.target.files]); e.target.value = ""; }}
          />
          {attachments.images.length > 0 && (
            <p className="text-muted-foreground text-xs">
              {attachments.images.map((image) => image.name).join(", ")}{" "}
              <button type="button" className="underline" onClick={attachments.clear}><T k="Remove" /></button>
            </p>
          )}
          {attachments.problem && <p role="alert" className="text-destructive text-sm">{tr(attachments.problem)}</p>}
          <input
            aria-label={tr("What to change")} placeholder={tr("What to change (optional)")} value={notes}
            maxLength={MAX_DESCRIPTION} onChange={(e) => setNotes(e.target.value)} className={field}
          />
          <Button type="submit" size="sm" disabled={Boolean(busy) || attachments.busy}>
            {busy === "page" ? <T k="Drawing the page…" /> : <T k="Make the page" />}
          </Button>
        </form>
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void post<{ frames: { id: string; name: string }[] }>("figma-frames", { link, token }).then((found) => {
              if (!found) return;
              setFrames(found.frames);
              setToken("");
            });
          }}
        >
          <h3 className="font-medium"><T k="From Figma" /></h3>
          <input aria-label={tr("Figma link")} placeholder={tr("Link to a Figma file or frame")} required value={link} onChange={(e) => { setLink(e.target.value); setFrames(undefined); }} className={field} />
          <input type="password" autoComplete="off" aria-label={tr("Figma token")} placeholder={tr("Figma access token (only the first time)")} value={token} onChange={(e) => setToken(e.target.value)} className={field} />
          <Button type="submit" size="sm" disabled={Boolean(busy)}>
            {busy === "figma-frames" ? <T k="Thinking…" /> : <T k="Show frames" />}
          </Button>
          {frames && !frames.length && <p className="text-muted-foreground text-sm"><T k="Nothing found." /></p>}
          <div className="flex flex-wrap gap-1">
            {frames?.map((frame) => (
              <Button key={frame.id} type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void update("figma-frame", { link, id: frame.id })}>
                {frame.name}
              </Button>
            ))}
          </div>
          {busy === "figma-frame" && <p role="status" className="text-sm"><T k="Drawing the page…" /></p>}
        </form>
        {studio.page && page && (
          <div className="space-y-2">
            <Frame title={studio.page.name} html={page} className="h-[28rem]" />
            <Button
              type="button" size="sm" disabled={Boolean(busy)}
              onClick={() => {
                const path = `design/${studio.page!.name}.html`;
                void hand([{ path, content: studio.page!.html }], tr("Turn {path} into a page of this app.", { path }));
              }}
            >
              <T k="Add to the project" />
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
