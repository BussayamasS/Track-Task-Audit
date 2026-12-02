"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

/** Switches between light and dark; the choice is kept in this browser and applied before first paint (see layout). */
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    setDark(t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);
  const flip = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("tt-theme", next);
    } catch {
      /* storage may be blocked; the choice then lasts until reload */
    }
    setDark(!dark);
  };
  return (
    <button type="button" onClick={flip} className="btn btn-sm w-full justify-start gap-2.5 !rounded-xl" aria-pressed={dark}>
      {dark ? <Sun size={16} /> : <Moon size={16} />}
      {dark ? "โหมดสว่าง" : "โหมดมืด"}
    </button>
  );
}
