"use client";

import { Pin, PinOff } from "lucide-react";
import { useEffect, useState } from "react";

import { useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";

/** Pins a task to the home screen. It asks for the current pins itself. */
export function PinButton({ pin }: { pin: string }) {
  const tr = useT();
  const [pins, setPins] = useState<string[]>();

  useEffect(() => {
    void fetch("/api/home").then((r) => (r.ok ? r.json() : null)).then((body) => body && setPins(body.pins)).catch(() => {});
  }, []);

  if (!pins) return null;
  const pinned = pins.includes(pin);
  async function toggle() {
    const body = new FormData();
    body.set("pin", pin);
    body.set("pinned", pinned ? "0" : "1");
    // The redirect back to the home page is of no use here.
    const response = await fetch("/api/home", { method: "POST", body, redirect: "manual" }).catch(() => null);
    if (response) setPins(pinned ? pins!.filter((p) => p !== pin) : [...pins!, pin]);
  }
  const label = pinned ? tr("Unpin from the home screen") : tr("Pin to the home screen");
  return (
    <Button
      type="button" size="sm" variant="ghost" className={pinned ? "text-primary max-sm:w-8 max-sm:px-0" : "max-sm:w-8 max-sm:px-0"}
      aria-label={label} title={label} aria-pressed={pinned} onClick={() => void toggle()}
    >
      {pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
    </Button>
  );
}
