import { useEffect, useState } from "react";

type Theme = "system" | "light" | "dark";
const KEY = "manchitra-theme";
const THEMES: Theme[] = ["system", "light", "dark"];

// A browser that blocks storage throws on any use of it; the page then keeps System.
function stored(): Theme {
  try {
    const t = window.localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

function keep(theme: Theme): void {
  try {
    if (theme === "system") window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, theme);
  } catch {
    // not kept on this device; the choice still applies to this visit
  }
}

/** System, Light, Dark; default System; kept on this device. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(stored);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    keep(theme);
  }, [theme]);
  return (
    <fieldset className="theme">
      <legend className="visually-hidden">Colour theme</legend>
      {THEMES.map((t) => (
        <label key={t} className="theme-option">
          <input
            type="radio"
            name="theme"
            value={t}
            checked={theme === t}
            onChange={() => setTheme(t)}
          />
          <span>{t[0].toUpperCase() + t.slice(1)}</span>
        </label>
      ))}
    </fieldset>
  );
}
