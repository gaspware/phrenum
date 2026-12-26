"use client";

/**
 * Records the screen and the voice. Models cannot watch video, so only still pictures of the moments the
 * screen changed and the words, written down by the browser, are kept.
 */
import { Square, Video } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { bugReport, clock, differs, spread, type Said } from "@/lib/record/bug";
import { recognizer } from "./voice";

const MAX_SECONDS = 180;
const MAX_FRAMES = 60;
const WIDTH = 1280;
/** Stacked in each picture, to fit more moments into the images a message can have. */
const PER_PICTURE = 2;

type Frame = { at: number; canvas: HTMLCanvasElement };
type Props = { room: number; onRecorded: (files: File[], report: string) => void; onError: (message: string) => void };

export function RecordBug({ room, onRecorded, onError }: Props) {
  const tr = useT();
  const supported = useSyncExternalStore(() => () => {}, () => Boolean(navigator.mediaDevices?.getDisplayMedia), () => false);
  const [seconds, setSeconds] = useState<number>();
  const stop = useRef<(keep: boolean) => void>(null);
  /** The latest ones, as the chat changes while recording. */
  const latest = useRef({ room, onRecorded });
  useEffect(() => {
    latest.current = { room, onRecorded };
  });
  useEffect(() => () => stop.current?.(false), []);

  async function record() {
    onError("");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    } catch {
      return; // The user closed the picker.
    }
    const video = Object.assign(document.createElement("video"), { srcObject: stream, muted: true, playsInline: true });
    await video.play().catch(() => {});
    const small = Object.assign(document.createElement("canvas"), { width: 64, height: 36 }).getContext("2d", { willReadFrequently: true })!;
    const started = Date.now();
    const elapsed = () => Math.round((Date.now() - started) / 1000);
    const frames: Frame[] = [];
    const said: Said[] = [];
    let last: Uint8ClampedArray | undefined;

    function grab(always = false) {
      if (!video.videoWidth) return;
      small.drawImage(video, 0, 0, 64, 36);
      const pixels = small.getImageData(0, 0, 64, 36).data;
      if (!always && last && !differs(last, pixels)) return;
      last = pixels;
      const scale = Math.min(1, WIDTH / video.videoWidth);
      const canvas = Object.assign(document.createElement("canvas"), {
        width: Math.round(video.videoWidth * scale), height: Math.round(video.videoHeight * scale),
      });
      canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
      // Thinned when full, so that a long recording keeps its beginning.
      if (frames.length >= MAX_FRAMES) frames.splice(0, frames.length, ...spread(frames, MAX_FRAMES / 2));
      frames.push({ at: elapsed(), canvas });
    }

    let recognition: InstanceType<NonNullable<ReturnType<typeof recognizer>>> | undefined;
    let recording = true;
    const Recognizer = recognizer();
    if (Recognizer) {
      recognition = new Recognizer();
      recognition.continuous = true;
      recognition.lang = navigator.language;
      recognition.onresult = ({ resultIndex, results }) => {
        for (let i = resultIndex; i < results.length; i++) {
          if (results[i].isFinal) said.push({ at: elapsed(), text: results[i][0].transcript.trim() });
        }
      };
      recognition.onerror = ({ error }) => {
        if (error === "not-allowed") onError(tr("Allow the microphone for this site to dictate."));
      };
      // Browsers end dictation after a silence.
      recognition.onend = () => {
        if (recording) try { recognition!.start(); } catch {}
      };
      try { recognition.start(); } catch {}
    }

    const timer = setInterval(() => {
      grab();
      setSeconds(elapsed());
      if (elapsed() >= MAX_SECONDS) finish(true);
    }, 1000);

    function finish(keep: boolean) {
      if (!recording) return;
      recording = false;
      clearInterval(timer);
      if (keep) grab(true);
      stream.getTracks().forEach((track) => track.stop());
      video.remove();
      stop.current = null;
      setSeconds(undefined);
      const length = elapsed();
      recognition?.stop();
      // The last words arrive a moment after stopping.
      if (keep) setTimeout(() => void hand(length), recognition ? 1000 : 0);
    }

    async function hand(length: number) {
      const chosen = spread(frames, Math.max(0, latest.current.room) * PER_PICTURE);
      const files: File[] = [];
      for (let i = 0; i < chosen.length; i += PER_PICTURE) {
        const blob = await picture(chosen.slice(i, i + PER_PICTURE));
        if (blob) files.push(new File([blob], `recording-${files.length + 1}.jpg`, { type: "image/jpeg" }));
      }
      latest.current.onRecorded(files, bugReport(length, said, chosen.map((frame) => frame.at)));
    }

    stream.getVideoTracks()[0]?.addEventListener("ended", () => finish(true));
    stop.current = finish;
    setSeconds(0);
  }

  if (!supported) return null;
  if (seconds !== undefined) {
    return (
      <Button type="button" variant="secondary" size="sm" onClick={() => stop.current?.(true)}>
        <Square aria-hidden className="fill-current" />
        {tr("Stop recording ({time})", { time: clock(seconds) })}
      </Button>
    );
  }
  return (
    <Button
      type="button" variant="ghost" size="icon" aria-label={tr("Record a bug")}
      title={tr("Record a bug: show it on your screen and say what is wrong. Your browser may send the audio to its maker.")}
      onClick={() => void record()}
    >
      <Video aria-hidden />
    </Button>
  );
}

/** The frames one above the other, each marked with its time. */
function picture(frames: Frame[]) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(...frames.map((f) => f.canvas.width));
  canvas.height = frames.reduce((sum, f) => sum + f.canvas.height, 0);
  const context = canvas.getContext("2d")!;
  let top = 0;
  for (const { at, canvas: frame } of frames) {
    context.drawImage(frame, 0, top);
    context.fillStyle = "#000";
    context.fillRect(0, top, 64, 28);
    context.fillStyle = "#fff";
    context.font = "18px sans-serif";
    context.fillText(clock(at), 10, top + 20);
    top += frame.height;
  }
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}
