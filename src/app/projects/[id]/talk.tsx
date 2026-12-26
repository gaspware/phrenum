"use client";

/** Hands-free talk: what is said is sent after a pause, and the reply is read aloud. */
import { AudioLines } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { T, useT } from "@/lib/i18n/client";
import { spoken, voiceCommand } from "@/lib/talk/speech";
import { Button } from "@/components/ui/button";

import { recognizer, type Recognition } from "./voice";

/** How long a silence ends what is being said. */
const PAUSE_MS = 2000;

/**
 * Outlives the chat, which is remounted when the first message makes a new task.
 * `after` is the last event of the chat when the message was sent.
 */
let session: { projectId: string; after: number; awaiting: boolean } | undefined;
let mounted = 0;

type Props = {
  projectId: string;
  /** The chat's latest event, and what to say about the latest finished run. */
  lastEvent: number;
  reply?: { id: number; text: string };
  onSend: (text: string) => Promise<boolean>;
  onStop: () => void;
  onError: (message: string) => void;
};

export function Talk(props: Props) {
  const tr = useT();
  const supported = useSyncExternalStore(() => () => {}, () => Boolean(recognizer() && window.speechSynthesis), () => false);
  const [on, setOn] = useState(() => session?.projectId === props.projectId);
  const [state, setState] = useState<"listening" | "waiting" | "speaking">(() => (session?.awaiting ? "waiting" : "listening"));
  const [heard, setHeard] = useState("");
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  function say(text: string) {
    setState("speaking");
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = navigator.language;
    // Not heard by the microphone: listening starts again only when this is over.
    utterance.onend = utterance.onerror = () => setState("listening");
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  function start() {
    // iPhones only speak after speech was started by a press.
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
    session = { projectId: props.projectId, after: props.lastEvent, awaiting: false };
    setHeard("");
    setState("listening");
    setOn(true);
  }

  function end() {
    session = undefined;
    window.speechSynthesis.cancel();
    setOn(false);
  }

  // The reply to what was said.
  const { reply } = props;
  useEffect(() => {
    if (!on || !session?.awaiting || !reply || reply.id <= session.after) return;
    session.awaiting = false;
    const words = reply.text && spoken(reply.text, tr("There is code on the screen."), tr("The rest is on the screen.")) || tr("Done.");
    queueMicrotask(() => say(words));
  });

  const listening = on && state !== "speaking";
  useEffect(() => {
    if (!listening) return;
    let text = "";
    let closed = false;
    let pause: ReturnType<typeof setTimeout>;
    let recognition: Recognition;

    async function finish() {
      const said = text.trim();
      text = "";
      const command = voiceCommand(said);
      if (command === "cancel") return setHeard("");
      if (command === "end") return end();
      if (command === "stop") return latest.current.onStop();
      if (!said || !session) return;
      session = { ...session, after: latest.current.lastEvent, awaiting: true };
      setState("waiting");
      if (!(await latest.current.onSend(said))) {
        if (session) session.awaiting = false;
        say(tr("Could not send the message"));
      }
    }

    function listen() {
      recognition = new (recognizer()!)();
      recognition.continuous = true;
      recognition.lang = navigator.language;
      recognition.onresult = ({ resultIndex, results }) => {
        clearTimeout(pause);
        for (let i = resultIndex; i < results.length; i++) {
          if (results[i].isFinal) text += ` ${results[i][0].transcript.trim()}`;
        }
        setHeard(text.trim());
        pause = setTimeout(() => void finish(), PAUSE_MS);
      };
      recognition.onerror = ({ error }) => {
        if (error === "no-speech" || error === "aborted") return;
        latest.current.onError(error === "not-allowed"
          ? tr("Allow the microphone for this site to dictate.") : tr("Dictation stopped. Try again."));
        end();
      };
      // Phones stop listening by themselves; go on until told otherwise.
      recognition.onend = () => {
        if (!closed) setTimeout(() => !closed && listen(), 300);
      };
      recognition.start();
    }
    listen();
    return () => {
      closed = true;
      clearTimeout(pause);
      recognition.stop();
    };
    // `say`, `end` and `tr` only reach state and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening]);

  // The screen stays on while talking: a locked phone stops listening.
  useEffect(() => {
    if (!on) return;
    const lock = navigator.wakeLock?.request("screen").catch(() => null);
    return () => void lock?.then((l) => l?.release());
  }, [on]);

  // Leaving the chat ends the conversation, unless it was only remounted for a new task.
  useEffect(() => {
    mounted++;
    return () => {
      mounted--;
      window.speechSynthesis?.cancel();
      setTimeout(() => {
        if (!mounted) session = undefined;
      });
    };
  }, []);

  if (!supported) return null;
  if (!on) {
    return (
      <Button type="button" variant="ghost" size="icon" aria-label={tr("Talk")} title={tr("Talk hands-free. Your browser may send the audio to its maker.")} onClick={start}>
        <AudioLines aria-hidden />
      </Button>
    );
  }
  return (
    <div role="status" className="bg-primary/5 border-primary/30 order-first flex w-full items-center gap-3 rounded-lg border p-2 text-sm">
      <AudioLines aria-hidden className="text-primary size-5 shrink-0 animate-pulse" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {state === "listening" ? <T k={"Listening…"} /> : state === "waiting" ? <T k={"Working on it…"} /> : <T k={"Speaking…"} />}
        </p>
        <p className="text-muted-foreground truncate text-xs">
          {heard || <T k={"Say stop to stop the run, cancel to start over, or goodbye to end."} />}
        </p>
      </div>
      {state === "speaking" && (
        <Button type="button" size="sm" variant="ghost" onClick={() => { window.speechSynthesis.cancel(); setState("listening"); }}><T k="Skip" /></Button>
      )}
      <Button type="button" size="sm" variant="outline" onClick={end}><T k="End" /></Button>
    </div>
  );
}
