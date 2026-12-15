import { useEffect, useState } from "react";
import { Dialog } from "../ui/Dialog.tsx";
import styles from "./Shortcuts.module.css";

/** App-wide key bindings, shown by pressing ? (#470). Keep this table in sync
 * with real handlers — a listed shortcut that does nothing is worse than none. */
const SHORTCUTS: { keys: string; what: string; where: string }[] = [
  { keys: "?", what: "This help", where: "everywhere" },
  { keys: "Esc", what: "Close dialogs and menus", where: "everywhere" },
  { keys: "Shift+R", what: "Reset the demo", where: "the projector screen (/stage)" },
];

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);

/** ? opens a focus-safe help dialog (radix traps focus, Esc closes). It never
 * fires while typing; on a phone there's no listener to trip over. */
export function Shortcuts() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "?" && !typing(e.target)) setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Keyboard shortcuts">
      <table className={styles.table}>
        <tbody>
          {SHORTCUTS.map((s) => (
            <tr key={s.keys}>
              <td><kbd className={styles.key}>{s.keys}</kbd></td>
              <td>{s.what}</td>
              <td className={styles.where}>{s.where}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  );
}
