"use client";
import { useSyncExternalStore } from "react";
import { readAccount, updateAccount } from "./local-account";

/** The name the person gave in Settings, kept in this browser with the rest of their account. */
const EVENT = "fs-name";

/** Throws when the browser can't save it. */
export function saveName(name: string) {
  updateAccount((a) => {
    a.name = name;
  });
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** The saved name; empty when there's none, on the server and during hydration. */
export function useName(): string {
  return useSyncExternalStore(subscribe, () => readAccount().name, () => "");
}

/** Up to two letters for an initials avatar. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : [words[0] ?? ""];
  return letters.map((w) => [...w][0] ?? "").join("").toUpperCase();
}
