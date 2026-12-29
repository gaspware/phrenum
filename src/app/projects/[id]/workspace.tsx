"use client";

import { msg } from "@/lib/i18n";
import { Brain, Bug, CalendarClock, ChevronDown, FileCode, Inbox, ListTree, Menu, Network, Rocket, Search, Settings, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { T, useT } from "@/lib/i18n/client";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { onAlertClick } from "@/lib/alerts/browser";
import { ASK_AI, OPEN_CONVERSATION, OPEN_SHIP, PREFILL, START_IDEA } from "@/lib/files/signals";
import { linkWindows } from "@/lib/files/window-link";
import type { Task } from "@/lib/tasks";
import { remember } from "@/lib/ui/lists";
import { useCommands } from "@/lib/ui/commands";
import { SHORTCUTS, useShortcut } from "@/lib/ui/shortcuts";
import { scoped } from "@/lib/ui/scope";
import { readStored, useStored, writeStored } from "@/lib/ui/stored";
import { rememberVibe } from "@/lib/ui/vibe";
import { VIEW_TIPS } from "@/lib/ui/tips";
import { Tip } from "@/components/tip";
import { GROUPS, groupOf, VIEWS, viewFits, type GroupId, type ViewId } from "@/lib/ui/views";
import { cn } from "@/lib/utils";

import { Changes } from "./changes";
import { Chat } from "./chat";
import { CompareBar } from "./compare";
import { CiNotice, CiPanel, useCi } from "./ci";
import { CommandPalette } from "./command-palette";
import { EditorTabs, useTabs } from "./editor-tabs";
import { StopAll, Stopped } from "@/components/stop-all";
import { APP_PAGES } from "@/lib/ui/pages";
import { useFileActions } from "./file-actions";
import { useFiles } from "./files";
import type { Place } from "./search";
import { Sidebar } from "./sidebar";
import { Preview } from "./preview";
import { ForgeName } from "./forge";
import { GitHubTab, useGitHubAlert } from "./github-tab";
import { Ship } from "./ship";
import { QuickOpen } from "./quick-open";
import { ResizeHandle } from "./resize-handle";
import { ShortcutsHelp } from "./shortcuts-help";
import { TaskBar, useTasks } from "./tasks";
import type { AgentId } from "@/lib/terminal/agents";

import { AddonsPanel } from "./addons";
import { AssetsPanel } from "./assets";
import { ClaudeChat } from "./claude-chat";
import { ApiTester } from "./api-tester";
import { DatabasePanel } from "./database";
import { TranslatePanel } from "./translate";
import { DesignPanel } from "./design";
import { NetworkRequests } from "./network-requests";
import { OutputsPanel } from "./outputs";
import { GoalsPanel } from "./goals";
import { TeamPanel } from "./team";
import type { ThreadRequest } from "./threads";
import { GuidePanel } from "./guide";
import { PluginButtons } from "./plugin-buttons";
import { TerminalPanel, type TerminalHandle } from "./terminal";

/** What a narrow screen shows, one at a time. */
const MOBILE = [msg("files"), msg("editor"), msg("preview"), msg("terminal"), msg("chat")] as const;
/** Vibe mode's panels and tabs. */
const VIBE_MOBILE = [msg("chat"), msg("preview"), msg("ship")] as const;
const VIBE_VIEWS = [msg("preview"), msg("design"), msg("ship"), msg("plan"), "team"] as const;
const MAX_RECENT = 10;

type Props = {
  projectId: string; repository: string; branch: string; initialTasks: Task[];
  /** What the repository's forge is called. */
  forge: string;
  linked?: string;
  /** A file to open at first, from a search result. */
  linkedFile?: string;
  hasModels: boolean;
  /** `provider/model`, for comparing two. */
  models: string[];
  initialVibe: boolean;
  terminalAgents: AgentId[];
  /** The project asks before new websites, and this user answers. */
  networkAsk: boolean;
  claudeChat: boolean;
  /** Claude Code's terminal takes the chat's place, and Phrenum's agents are hidden. */
  terminalProject: boolean;
  /** False for an editor of a shared project: publishing and settings are the owner's. */
  owner: boolean;
  /** Whether this person runs the server, so that their emergency stop covers everyone. */
  serverOwner: boolean;
  /** An emergency stop in force, and whether this person can lift it. */
  stopped?: { mine: boolean };
  /** How many things in the inbox wait for this person. */
  waiting: number;
  /** How many services the project runs beside its sandbox. */
  services: number;
  /** Whether this person has connected Coolify. */
  coolify: boolean;
};

export function Workspace({ forge, projectId, repository, branch, initialTasks, linked, linkedFile, hasModels, models, initialVibe, terminalAgents, networkAsk, claudeChat, terminalProject, owner, serverOwner, stopped, waiting, services, coolify }: Props) {
  const tr = useT();
  const router = useRouter();
  const { tasks, reload, add } = useTasks(projectId, initialTasks);
  // Undefined: a new task, created by its first message.
  const [conversationId, setConversationId] = useState<string | undefined>(
    initialTasks.find((t) => t.id === linked)?.id ?? initialTasks[0]?.id,
  );
  const task = tasks.find((t) => t.id === conversationId);
  // Tasks in the project's first checkout show the same panels.
  const shared = task ? task.shared : tasks.length === 0;
  const scope = shared ? "" : conversationId ?? "";
  /** A new task has no checkout until its first message. */
  const ready = shared || Boolean(conversationId);
  const running = tasks.filter((t) => t.state === "running").length;
  const [mobile, setMobile] = useState<(typeof MOBILE)[number]>(terminalProject ? "terminal" : "chat");
  const [view, setView] = useState<ViewId>("editor");
  const [vibe, setVibe] = useState(initialVibe);
  /** The header's buttons, which narrow screens fold into a menu. */
  const [menu, setMenu] = useState(false);
  /** Narrow screens keep the task bar in a drawer under the header. */
  const [drawer, setDrawer] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  /** On a wide screen, the editor area alone. */
  const [wide, setWide] = useState(false);
  const [planTarget, setPlanTarget] = useState<HTMLElement | null>(null);
  const [hasPlan, setHasPlan] = useState(false);
  /** A task, or one of its helpers' threads, picked in the threads list for the chat to show. */
  const [threadRequest, setThreadRequest] = useState<ThreadRequest>();
  const terminalInput = useRef<TerminalHandle>(null);
  /** The chat column shows Claude Code instead of Phrenum's own agents. */
  const [claude, setClaude] = useState(false);
  const files = useFiles(projectId, scope, ready);
  const { listing, error } = files;
  const tabs = useTabs(projectId, scope);
  useEffect(() => linkWindows(projectId, scope), [projectId, scope]);
  const fileActions = useFileActions({ projectId, scope, tabs, paths: files.listing?.paths, onOpen: (next) => open(next) });
  const ci = useCi(projectId);
  const githubAlert = useGitHubAlert(projectId, scope);
  const offered = (vibe ? VIBE_VIEWS.filter((name) => name !== "plan" || hasPlan) : VIEWS.map((v) => v.id))
    .filter((name) => !terminalProject || (name !== "plan" && name !== "design" && name !== "goals" && name !== "team"))
    .filter((name) => owner || (name !== "github" && name !== "goals" && name !== "ship"));
  /** A view that vibe mode hides gives way to the preview. */
  const shown: ViewId = (offered as readonly ViewId[]).includes(view) ? view : "preview";
  /** Tabs that suit the project, and the open one. The rest wait under More. */
  const traits = listing && { paths: listing.paths, services };
  const fitting = (name: ViewId) => vibe || name === shown || viewFits(name, traits) || (name === "ci" && ci.failures.length > 0);
  /** Vibe mode has few tabs, so it shows them all in one row. */
  const groups = vibe ? [] : GROUPS.filter((g) => offered.some((name) => groupOf(name) === g.id));
  const group = groupOf(shown);
  const inRow = offered.filter((name) => name !== "ship" && (vibe || groupOf(name) === group));
  const views = inRow.filter(fitting);
  const unused = inRow.filter((name) => !fitting(name));
  /** The tab last open in each group, which its button goes back to. */
  const [lastIn, setLastIn] = useState<Partial<Record<GroupId, ViewId>>>({});
  if (group && lastIn[group] !== shown) setLastIn({ ...lastIn, [group]: shown });
  function openGroup(id: GroupId) {
    const own = offered.filter((name) => groupOf(name) === id);
    // The preview needs a button of its own on narrow screens, which hide its tab.
    const narrow = !window.matchMedia("(min-width: 64rem)").matches;
    const usable = own.filter((name) => !(narrow && name === "preview"));
    setView(lastIn[id] ?? usable.find(fitting) ?? own[0]);
  }
  const marks = (name: ViewId) => <>{name === "plan" && hasPlan && " •"}{name === "github" && githubAlert && <span className="text-destructive" title={githubAlert}> •</span>}</>;
  // Mounted the first time it is opened, and kept.
  const [shipped, setShipped] = useState(false);
  if (shown === "ship" && !shipped) setShipped(true);
  const phoneTab = mobile === "chat" ? "chat" : shown === "ship" ? "ship" : shown === "team" ? undefined : "preview";
  const viewName = (name: ViewId) => name === "github" ? tr("Pull requests and issues") : tr(VIEWS.find((v) => v.id === name)!.label);

  const recentKey = `plenum:recent:${projectId}`;
  const recent = useStored<string[]>(recentKey, []);
  const treeWidth = useStored("plenum:size:tree", 224);
  const chatWidth = useStored("plenum:size:chat", 384);
  const terminalHeight = useStored("plenum:size:terminal", 224);
  const claudeWidth = useStored("plenum:size:claude", 560);

  function open(next: string) {
    tabs.open(next);
    writeStored(recentKey, remember(readStored<string[]>(recentKey, []), next, MAX_RECENT));
    setView("editor");
    setMobile("editor");
  }

  useEffect(() => {
    // Vibe mode has no editor. After the stored tabs are read, so that they do not replace this one.
    const timer = setTimeout(() => linkedFile && !initialVibe && open(linkedFile));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleVibe() {
    if (terminalProject) return;
    if (!vibe && tabs.anyDirty && !window.confirm(tr("Unsaved edits stay in the editor, which vibe mode hides. Continue?"))) return;
    rememberVibe(!vibe);
    setVibe(!vibe);
    // A phone tab of one layout may not exist in the other.
    setMobile("chat");
  }

  /** Switches the chat and, when the task has another checkout, every panel with it. */
  function select(id?: string) {
    if (id === conversationId) return;
    const next = tasks.find((t) => t.id === id);
    const nextShared = next ? next.shared : tasks.length === 0;
    if (!(shared && nextShared)) {
      if (tabs.anyDirty && !window.confirm(tr("Discard your unsaved changes?"))) return;
      tabs.discard();
    }
    setConversationId(id);
    setHasPlan(false);
    setThreadRequest(undefined);
  }

  /** Opens the editor window, or brings the open one forward without reloading it. */
  function popOut() {
    if (tabs.anyDirty && !window.confirm(tr("Unsaved changes stay in this window. Pop out anyway?"))) return;
    const url = scoped(`/projects/${projectId}/editor`, scope);
    const popup = window.open("", `plenum-editor:${projectId}:${scope}`, "popup,width=1200,height=800");
    if (!popup) return window.alert(tr("Your browser blocked the window. Allow pop-ups for Phrenum."));
    if (popup.location.href === "about:blank") popup.location.href = url;
    popup.focus();
  }

  function reveal(next: string, place: Place) {
    tabs.openAt(next, place);
    writeStored(recentKey, remember(readStored<string[]>(recentKey, []), next, MAX_RECENT));
    setView("editor");
    setMobile("editor");
  }

  /** From the goals and threads tabs. A task made on the server is not listed yet. */
  function openTask(id: string, thread?: string) {
    void reload().then(() => {
      select(id);
      setThreadRequest({ conversationId: id, thread });
    });
    setClaude(false);
    setMobile("chat");
  }

  function started(id: string, title: string) {
    add(id, title);
    setConversationId(id);
  }

  // A task started from an issue or pull request.
  useEffect(() => {
    const show = (event: Event) => {
      const { detail } = event as CustomEvent<{ id: string; title: string }>;
      add(detail.id, detail.title);
      select(detail.id);
      setMobile("chat");
    };
    window.addEventListener(OPEN_CONVERSATION, show);
    return () => window.removeEventListener(OPEN_CONVERSATION, show);
  });

  useEffect(() => {
    const show = () => {
      setView("ship");
      setMobile("editor");
    };
    window.addEventListener(OPEN_SHIP, show);
    return () => window.removeEventListener(OPEN_SHIP, show);
  }, []);

  // Text written for the agent from another tab lands in the message box, so show it.
  useEffect(() => {
    const show = () => setMobile("chat");
    window.addEventListener(PREFILL, show);
    return () => window.removeEventListener(PREFILL, show);
  }, []);

  // A description of a new app, sent on from the start box.
  const [idea, setIdea] = useState("");
  useEffect(() => {
    const start = (event: Event) => {
      setIdea((event as CustomEvent<string>).detail);
      setView("design");
      setMobile("editor");
    };
    window.addEventListener(START_IDEA, start);
    return () => window.removeEventListener(START_IDEA, start);
  }, []);

  // A click on an alert while this project is already open.
  useEffect(() => onAlertClick((id) => {
    add(id, tasks.find((t) => t.id === id)?.title ?? tr("Latest run"));
    select(id);
  }));

  useShortcut("quickOpen", () => setQuickOpen(!vibe));
  function focusTerminal() {
    if (vibe) return;
    setWide(false);
    setMobile("terminal");
    requestAnimationFrame(() => terminalInput.current?.focus());
  }
  useShortcut("terminal", focusTerminal);
  useCommands(() => [
    ...(terminalProject ? [] : [{ title: tr("Turn on vibe mode"), run: toggleVibe }]),
    { title: tr("Go to the terminal"), keys: SHORTCUTS.terminal.label, run: focusTerminal },
    { title: tr("Open the editor in its own window"), run: popOut },
    ...(vibe ? [] : [{ title: wide ? tr("Show all panels") : tr("Maximise the editor"), run: () => setWide(!wide) }]),
    // The rest of the app, which has no header here.
    ...APP_PAGES.map(([href, label]) => ({ title: tr("Go to: {page}", { page: tr(label) }), run: () => router.push(href) })),
  ]);

  useEffect(() => {
    const show = (event: Event) => {
      if (!terminalProject) return setMobile("chat");
      setMobile("terminal");
      terminalInput.current?.type((event as CustomEvent<string>).detail);
      terminalInput.current?.focus();
    };
    const events = [ASK_AI];
    events.forEach((name) => window.addEventListener(name, show));
    return () => events.forEach((name) => window.removeEventListener(name, show));
  }, [terminalProject]);

  const showPlan = useCallback(() => {
    setView("plan");
    setMobile("editor");
  }, []);

  const showChanges = useCallback(() => {
    setView("changes");
    setMobile("editor");
  }, []);

  const panel = (shown: boolean) => cn("min-h-0 min-w-0 flex-col lg:flex", shown ? "flex" : "hidden");
  const sizes = {
    "--tree": `${treeWidth}px`,
    "--chat": `${chatWidth}px`,
    "--terminal": `${terminalHeight}px`,
    "--claude": `${claudeWidth}px`,
  } as CSSProperties;

  const inbox = waiting ? tr("Inbox ({waiting})", { waiting }) : tr("Inbox");

  const terminal = ready ? (
    <TerminalPanel key={scope} projectId={projectId} scope={scope} inputRef={terminalInput} agents={terminalAgents} agentFirst={terminalProject} />
  ) : <NoCheckout />;

  return (
    <ForgeName value={forge}>
    <main className="flex h-dvh w-full flex-col overflow-hidden">
      <header className="bg-card relative flex items-center gap-x-3 border-b px-3 py-2 max-lg:gap-x-2 max-lg:py-0.5 max-lg:[&>button]:min-h-9!">
        <Link className="text-muted-foreground hover:text-foreground shrink-0 text-sm" href="/" aria-label={tr("Back to projects")}>
          ←<span className="max-sm:hidden">{" "}<T k="Projects" /></span>
        </Link>
        <h1 className={cn("min-w-0 truncate font-semibold", !terminalProject && "max-lg:hidden")}>{repository}</h1>
        {!terminalProject && (
          <button
            type="button" className="flex min-w-0 items-center gap-1 lg:hidden" aria-expanded={drawer} title={tr("Tasks")}
            onClick={() => setDrawer(!drawer)}
          >
            <span className="truncate font-semibold">{task?.title ?? repository}</span>
            <ChevronDown aria-hidden className={cn("size-4 shrink-0", drawer && "rotate-180")} />
          </button>
        )}
        {!vibe && (
          <span className="text-muted-foreground min-w-0 truncate font-mono text-xs max-sm:hidden" title={tr("This task’s branch")}>
            {task ? task.branch : shared ? branch : <T k={"new branch"} />}
          </span>
        )}
        <span className="ml-auto" />
        {(offered as readonly ViewId[]).includes("team") && (
          <Button
            type="button" size="sm" variant="ghost" className="relative max-sm:w-8 max-sm:px-0" aria-pressed={shown === "team"} title={tr("Threads and helpers")}
            onClick={() => { setView("team"); setMobile("editor"); setDrawer(false); }}
          >
            <ListTree aria-hidden /><span className="sr-only"><T k="Threads and helpers" /></span>
            {running > 0 && (
              // Narrow screens keep the room for the task's name.
              <span className="text-xs tabular-nums max-sm:hidden"><T k="{running} running" v={{ running }} /></span>
            )}
            {running > 0 && <span aria-hidden className="bg-primary absolute top-1 right-1 size-2 rounded-full sm:hidden" />}
          </Button>
        )}
        {owner && (
          <Button type="button" size="sm" aria-pressed={shown === "ship"} onClick={() => { setView("ship"); setMobile("editor"); }}>
            <Rocket aria-hidden /><span className="max-sm:sr-only"><T k="Ship" /></span>
          </Button>
        )}
        {!terminalProject && <Button
          type="button" size="sm" variant={vibe ? "default" : "outline"} aria-pressed={vibe} onClick={toggleVibe} className="max-sm:hidden"
          title={vibe ? tr("Show files, editor, terminal and diffs again") : tr("Just chat, preview and publish")}
        >
          <T k="Vibe" />
        </Button>}
        <span className="max-sm:hidden"><HeaderLink href="/inbox" icon={Inbox} count={waiting} compact>{inbox}</HeaderLink></span>
        <Button
          type="button" size="sm" variant="ghost" className="relative" aria-label={tr("Menu")} aria-expanded={menu} title={tr("Menu")}
          onClick={() => setMenu(!menu)}
        >
          <Menu aria-hidden />
          {!!waiting && <span aria-hidden className="bg-primary absolute top-1 right-1.5 size-2 rounded-full sm:hidden" />}
        </Button>
        <span className="max-lg:hidden"><StopAll everyone={serverOwner} /></span>
        {menu && <button type="button" aria-label={tr("Close menu")} className="fixed inset-0 z-30" onClick={() => setMenu(false)} />}
        <div
          onKeyDown={(e) => e.key === "Escape" && setMenu(false)}
          className={cn(
            "bg-popover absolute top-full right-2 z-40 min-w-56 flex-col rounded-lg border p-1 shadow-lg [&>*]:justify-start",
            menu ? "flex" : "hidden",
          )}
        >
          {/* Narrow phones have no room for it beside the name. */}
          <span className="flex sm:hidden"><HeaderLink href="/inbox" icon={Inbox}>{inbox}</HeaderLink></span>
          {/* Narrow phones have no room for it in the header. */}
          {!terminalProject && (
            <Button type="button" size="sm" variant="ghost" className="sm:hidden" aria-pressed={vibe} onClick={() => { setMenu(false); toggleVibe(); }}>
              <Sparkles aria-hidden />{vibe ? <T k="Turn off vibe mode" /> : <T k="Turn on vibe mode" />}
            </Button>
          )}
          {!vibe && <CommandPalette />}
          {!vibe && <ShortcutsHelp />}
          <HeaderLink href="/search" icon={Search}>{tr("Search all projects")}</HeaderLink>
          <ThemeToggle label={tr("Theme")} />
          {!vibe && !terminalProject && owner && <HeaderLink href={`/projects/${projectId}/coordinator`} icon={Network}>{tr("Coordinator")}</HeaderLink>}
          {!vibe && !terminalProject && owner && <HeaderLink href={`/projects/${projectId}/schedules`} icon={CalendarClock}>{tr("Schedules")}</HeaderLink>}
          {!vibe && !terminalProject && owner && <HeaderLink href={`/projects/${projectId}/settings#memory`} icon={Brain}>{tr("Memory")}</HeaderLink>}
          {!vibe && owner && <HeaderLink href={`/projects/${projectId}/reports`} icon={Bug}>{tr("Reports, visitors and ideas")}</HeaderLink>}
          {owner && <HeaderLink href={`/projects/${projectId}/settings`} icon={Settings}>{tr("Project settings")}</HeaderLink>}
          <span className="flex lg:hidden"><StopAll everyone={serverOwner} labelClass="" /></span>
        </div>
      </header>
      {stopped && <Stopped mine={stopped.mine} />}
      {!terminalProject && <div className={cn("lg:block", !drawer && "hidden")}>
        <p className="bg-card text-muted-foreground truncate px-3 pt-1.5 text-xs lg:hidden">{repository}</p>
        <TaskBar
          projectId={projectId} tasks={tasks} selected={conversationId}
          onSelect={(id) => {
            setDrawer(false);
            select(id);
          }}
          onDeleted={() => {
            setConversationId(undefined);
            tabs.discard();
            void reload();
          }}
          onRenamed={() => void reload()}
        />
      </div>}
      <nav aria-label={tr("Panels")} className="bg-card flex border-b lg:hidden">
        {(vibe ? VIBE_MOBILE : MOBILE).filter((name) => (owner || name !== "ship") && (!terminalProject || name !== "chat")).map((name) => (
          <button
            key={name} type="button" aria-current={(vibe ? phoneTab : mobile) === name || undefined} onClick={() => {
              setMobile(name === "ship" ? "editor" : name);
              // The preview and publishing are tabs of the editor area, with buttons of their own on narrow screens.
              if (name === "ship") setView("ship");
              else if (name === "preview") setView("preview");
              else if (name === "editor" && view === "preview") setView("editor");
            }}
            className="aria-current:border-primary aria-current:text-foreground text-muted-foreground flex-auto border-b-2 border-transparent px-1 py-1 text-sm max-lg:min-h-9! font-medium first-letter:uppercase"
          >
            {name === "editor" ? tr("Work") : tr(name)}
          </button>
        ))}
      </nav>
      <div
        style={sizes}
        className={cn(
          "flex min-h-0 flex-1 flex-col lg:grid lg:grid-rows-[minmax(0,1fr)]",
          vibe
            ? "lg:grid-cols-[minmax(0,1fr)_auto_minmax(14rem,var(--chat))]"
            : wide
            ? "lg:grid-cols-[minmax(0,1fr)]"
            : terminalProject
              ? "lg:grid-cols-[minmax(8rem,var(--tree))_auto_minmax(0,1fr)_auto_minmax(20rem,var(--claude))]"
              : "lg:grid-cols-[minmax(8rem,var(--tree))_auto_minmax(0,1fr)_auto_minmax(14rem,var(--chat))]",
        )}
      >
        <section aria-label={tr("Files")} className={cn(panel(mobile === "files"), "bg-card flex-1 gap-2 p-2", vibe && "hidden!", wide && !vibe && "lg:hidden!")}>
          {vibe ? null : ready ? (
            <Sidebar
              key={scope} projectId={projectId} scope={scope} tabs={tabs} files={files} actions={fileActions}
              onOpen={open} onReveal={reveal} onQuickOpen={() => setQuickOpen(true)} onSearch={() => { setWide(false); setMobile("files"); }}
            />
          ) : <NoCheckout />}
        </section>
        {!vibe && !wide && (
          <ResizeHandle label={tr("File tree width")} axis="x" direction={1} size={treeWidth} min={128} max={480}
            onResize={(size) => writeStored("plenum:size:tree", size)} />
        )}
        <div className={cn(panel(mobile === "editor" || mobile === "preview" || (mobile === "terminal" && !terminalProject)), "flex-1")}>
          <section aria-label={vibe ? tr("App") : tr("Editor")} className={cn(panel(mobile === "editor" || mobile === "preview"), "@container flex-1")}>
            {groups.length > 0 && (
              <nav aria-label={tr("Tab groups")} className={cn("gap-1 overflow-x-auto px-2 pt-1.5", mobile === "preview" ? "hidden lg:flex" : "flex")}>
                {groups.map(({ id, label }) => (
                  <button
                    key={id} type="button" aria-current={group === id || undefined} onClick={() => openGroup(id)}
                    className="text-muted-foreground hover:text-foreground aria-current:bg-secondary aria-current:text-foreground min-h-8 shrink-0 rounded-md px-3 text-sm font-medium"
                  >
                    {id === "repo" ? forge : tr(label)}
                    {offered.filter((name) => groupOf(name) === id && name !== shown).map((name) => <Fragment key={name}>{marks(name)}</Fragment>)}
                  </button>
                ))}
              </nav>
            )}
            <div className={cn("items-center border-b", vibe || mobile === "preview" ? "hidden" : "flex", vibe && "lg:flex")}>
            <div
              role="tablist" aria-label={vibe ? tr("App views") : tr("Editor views")} // On a phone, vibe mode's panel buttons already say the same.
              className="flex min-w-0 flex-1 gap-1 overflow-x-auto px-2 lg:flex-wrap"
              onKeyDown={(e) => {
                const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                if (!step) return;
                const next = (views.indexOf(shown) + step + views.length) % views.length;
                setView(views[next]);
                (e.currentTarget.children[next] as HTMLElement).focus();
              }}
            >
              {views.map((name) => (
                <button
                  key={name} type="button" role="tab" aria-selected={shown === name} tabIndex={shown === name ? 0 : -1} onClick={() => setView(name)}
                  className={cn(
                    "aria-selected:border-primary aria-selected:text-foreground text-muted-foreground hover:text-foreground shrink-0 border-b-2 border-transparent px-2.5 py-2 text-sm font-medium whitespace-nowrap first-letter:uppercase",
                    name === "preview" && "max-lg:hidden",
                  )}
                >
                  {viewName(name)}{marks(name)}
                </button>
              ))}
            </div>
              {!vibe && (
                <Button
                  type="button" size="sm" variant={wide ? "secondary" : "ghost"} aria-pressed={wide} className="mr-1 hidden shrink-0 lg:inline-flex"
                  title={wide ? tr("Show all panels") : tr("Maximise the editor")} aria-label={tr("Maximise the editor")}
                  onClick={() => setWide(!wide)}
                >
                  {wide ? "⤡" : "⤢"}
                </Button>
              )}
              {!vibe && unused.length > 0 && (
                <select
                  aria-label={tr("More tabs")} value="" onChange={(e) => setView(e.target.value as ViewId)}
                  className="text-muted-foreground bg-background mr-2 shrink-0 rounded-md border p-1 text-sm"
                >
                  <option value="" disabled>{tr("More")}</option>
                  {unused.map((name) => <option key={name} value={name}>{viewName(name)}</option>)}
                </select>
              )}
            </div>
            {VIEW_TIPS[shown] && <Tip key={shown} id={`view:${shown}`} className="m-2 mb-0">{tr(VIEW_TIPS[shown]!)}</Tip>}
            <div className={cn("min-h-0 flex-1 flex-col gap-2 p-2", shown === "editor" ? "flex" : "hidden")}>
              <div className="flex gap-2">
                {recent.length > 0 && (
                  <select
                    aria-label={tr("Recent files")} value="" onChange={(e) => open(e.target.value)}
                    className="bg-background min-w-0 rounded-md border p-1 text-sm"
                  >
                    <option value="" disabled>{tr("Recent files")}</option>
                    {recent.filter((p) => !listing || listing.paths.includes(p)).map((p) => <option key={p}>{p}</option>)}
                  </select>
                )}
                {ready && (
                  <Button
                    type="button" variant="outline" size="sm" className="ml-auto hidden lg:inline-flex"
                    title={tr("Open the editor in its own window")} onClick={popOut}
                  >
                    <T k="Pop out" />
                  </Button>
                )}
              </div>
              {ready && tabs.paths.length > 0 ? (
                <EditorTabs key={scope} projectId={projectId} scope={scope} tabs={tabs} status={files.status} />
              ) : !ready ? <NoCheckout /> : (
                <div className="text-muted-foreground m-auto flex flex-col items-center gap-3 p-4 text-center text-sm">
                  <FileCode aria-hidden className="size-8 opacity-50" />
                  <p><T k="Pick a file from Files<0>, or press {label} to search</0>." v={{ label: SHORTCUTS.quickOpen.label }} c={[<span key="0" className="pointer-coarse:hidden" />]} /></p>
                </div>
              )}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "design" && "hidden")}>
              {terminalProject ? null : ready ? <DesignPanel key={scope} projectId={projectId} scope={scope} idea={idea} /> : <NoCheckout />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "preview" && "hidden")}>
              {ready ? <Preview key={scope} projectId={projectId} scope={scope} active={shown === "preview"} canAsk={!terminalProject} /> : <NoCheckout />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "plan" && "hidden")}>
              <div ref={setPlanTarget} />
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "goals" && "hidden")}>
              {shown === "goals" && <GoalsPanel projectId={projectId} onOpenTask={openTask} />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "team" && "hidden")}>
              {/* Only when open: it asks every few seconds. */}
              {shown === "team" && <TeamPanel projectId={projectId} tasks={tasks} onOpenTask={openTask} />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "changes" && "hidden")}>
              {ready ? <Changes key={scope} projectId={projectId} scope={scope} active={shown === "changes"} reviewable={!terminalProject} /> : <NoCheckout />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "database" && "hidden")}>
              {ready ? <DatabasePanel key={scope} projectId={projectId} scope={scope} active={shown === "database"} chat={!terminalProject} /> : <NoCheckout />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "api" && "hidden")}>
              {ready ? <ApiTester key={scope} projectId={projectId} scope={scope} active={shown === "api"} /> : <NoCheckout />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "languages" && "hidden")}>
              {ready ? <TranslatePanel key={scope} projectId={projectId} scope={scope} active={shown === "languages"} chat={!terminalProject} /> : <NoCheckout />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "outputs" && "hidden")}>
              {ready ? <OutputsPanel key={scope} projectId={projectId} scope={scope} active={shown === "outputs"} /> : <NoCheckout />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "addons" && "hidden")}>
              {shown === "addons" && <AddonsPanel projectId={projectId} owner={owner} chat={!terminalProject} />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "guide" && "hidden")}>
              {/* Needs no checkout: it is read from what search has indexed. */}
              {shown === "guide" && <GuidePanel projectId={projectId} owner={owner} />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "assets" && "hidden")}>
              {/* Only when open: its pictures and model viewer are heavy. */}
              {shown !== "assets" ? null : ready ? <AssetsPanel key={scope} projectId={projectId} scope={scope} active paths={listing?.paths} /> : <NoCheckout />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "github" && "hidden")}>
              {/* Also without a checkout: tasks start from issues here. */}
              {owner && !vibe && <GitHubTab key={scope} projectId={projectId} scope={scope} active={shown === "github"} />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "ship" && "hidden")}>
              {owner && shipped && <Ship key={scope} projectId={projectId} scope={scope} active={shown === "ship"} ready={ready} vibe={vibe} chat={!terminalProject} coolify={coolify} tasks={tasks} />}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-auto p-2", shown !== "ci" && "hidden")}>
              <CiPanel projectId={projectId} failures={ci.failures} />
            </div>
          </section>
          {!vibe && !wide && !terminalProject && (
            <ResizeHandle label={tr("Terminal height")} axis="y" direction={-1} size={terminalHeight} min={96} max={640}
              onResize={(size) => writeStored("plenum:size:terminal", size)} />
          )}
          {/* Hidden, not removed: a shell only starts once its panel is on screen. */}
          {!terminalProject && (
            <div className={cn(panel(mobile === "terminal"), "flex-1 p-2 lg:h-(--terminal) lg:flex-none", vibe && "hidden!", wide && !vibe && "lg:hidden!")}>
              {terminal}
            </div>
          )}
        </div>
        {terminalProject ? (
          <>
            {!wide && (
              <ResizeHandle label={tr("Terminal width")} axis="x" direction={-1} size={claudeWidth} min={320} max={960}
                onResize={(size) => writeStored("plenum:size:claude", size)} />
            )}
            <section aria-label={tr("Terminal agent")} className={cn(panel(mobile === "terminal"), "flex-1 p-2", wide && "lg:hidden!")}>
              {terminal}
            </section>
          </>
        ) : (<>
        {(vibe || !wide) && (
          <ResizeHandle label={tr("Chat width")} axis="x" direction={-1} size={chatWidth} min={224} max={720}
            onResize={(size) => writeStored("plenum:size:chat", size)} />
        )}
        <section aria-label={tr("Chat")} className={cn(panel(mobile === "chat"), "bg-card flex-1 gap-2 p-2 lg:p-3", wide && !vibe && "lg:hidden!")}>
          {claudeChat && (
            <div className="flex gap-1" role="group" aria-label={tr("Who to chat with")}>
              {[false, true].map((kind) => (
                <Button key={String(kind)} type="button" size="sm" variant={claude === kind ? "secondary" : "ghost"} aria-pressed={claude === kind} onClick={() => setClaude(kind)}>
                  {kind ? <T k={"Chat with Claude Code"} /> : <T k={"Phrenum"} />}
                </Button>
              ))}
            </div>
          )}
          {claude && (ready ? <ClaudeChat key={scope} projectId={projectId} scope={scope} /> : <NoCheckout />)}
          {/* Hidden, not removed: it keeps following a run. */}
          <div className={cn("flex min-h-0 flex-1 flex-col gap-2", claude && "hidden")}>
            {task && (
              <CompareBar projectId={projectId} task={task} tasks={tasks} onSelect={select} onKept={() => void reload()} />
            )}
            {!terminalProject && <PluginButtons projectId={projectId} conversationId={conversationId} />}
            <Chat
              models={models}
              owner={owner}
              key={conversationId ?? "new"} projectId={projectId} conversationId={conversationId} scope={scope}
              onStarted={started} hasModels={hasModels}
              threadRequest={threadRequest} planTarget={planTarget} onPlanChange={setHasPlan} onShowPlan={showPlan} onShowChanges={vibe ? undefined : showChanges}
              files={{ paths: listing?.paths, error, recent }} onOpenFile={vibe ? undefined : open}
            />
          </div>
        </section>
        </>)}
      </div>
      {fileActions.elements}
      {networkAsk && <NetworkRequests projectId={projectId} />}
      <CiNotice text={vibe ? "" : ci.notice} onDismiss={ci.dismiss} />
      {quickOpen && <QuickOpen paths={listing?.paths ?? []} onOpen={open} onClose={() => setQuickOpen(false)} />}
    </main>
    </ForgeName>
  );
}

/** An icon beside the other header buttons; named in the phone's menu. */
const HeaderLink = ({ href, icon: Icon, count, compact, children }: {
  href: string; icon: LucideIcon; count?: number; children: string;
  /** In the header rather than the menu: the icon alone. */
  compact?: boolean;
}) => (
  <Button asChild size="sm" variant="ghost" className="relative">
    <a href={href} title={children}>
      <Icon aria-hidden /><span className={compact ? "sr-only" : undefined}>{children}</span>
      {!!count && <span aria-hidden className="bg-primary absolute top-1 right-1.5 size-2 rounded-full" />}
    </a>
  </Button>
);

const NoCheckout = () => (
  <p className="text-muted-foreground text-sm"><T k="This task gets its own checkout when you send its first message." /></p>
);
