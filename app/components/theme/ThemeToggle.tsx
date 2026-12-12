"use client";
import { useTheme } from "next-themes";
import { Sun, Moon, Monitor } from "lucide-react";
import { useMounted } from "@/app/hooks/useMounted";
import { Segmented } from "@/app/components/ds/Segmented";

type Mode = "light" | "dark" | "system";

/**
 * Switches the theme with a short cross-fade of the whole page where the browser can
 * (the View Transitions API), and straight away elsewhere or with reduced motion.
 */
export function useChangeTheme() {
  const { setTheme } = useTheme();
  return (next: Mode) => {
    const apply = () => {
      const dark = next === "dark" || (next === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      const html = document.documentElement;
      html.classList.toggle("dark", dark);
      html.classList.toggle("light", !dark);
      html.style.colorScheme = dark ? "dark" : "light";
      setTheme(next);
    };
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (reduce || !doc.startViewTransition) return apply();
    doc.startViewTransition(apply);
  };
}

/** Light, dark or the device's setting, as three small icon buttons. */
export function ThemeSwitch() {
  const { theme } = useTheme();
  const change = useChangeTheme();
  const mounted = useMounted();
  const value = (mounted && (theme === "light" || theme === "dark" || theme === "system") ? theme : "dark") as Mode;
  return (
    <Segmented
      look="solid"
      size="icon"
      label="Appearance"
      value={value}
      onChange={change}
      options={[
        { value: "light", label: <Sun className="h-4 w-4" strokeWidth={1.75} />, aria: "Light" },
        { value: "dark", label: <Moon className="h-4 w-4" strokeWidth={1.75} />, aria: "Dark" },
        { value: "system", label: <Monitor className="h-4 w-4" strokeWidth={1.75} />, aria: "Match device" },
      ]}
    />
  );
}
