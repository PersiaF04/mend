import { Toaster, toast as sonnerToast } from "sonner";
import styles from "./Toast.module.css";

/** Mount once in the app shell; call `toast()` anywhere. Unstyled sonner — tokens only. */
export function ToastViewport() {
  return (
    <Toaster
      position="bottom-center"
      gap={8}
      toastOptions={{
        unstyled: true,
        classNames: { toast: styles.toast, success: styles.ok, error: styles.err, icon: styles.icon, content: styles.msg },
      }}
    />
  );
}

export const toast = {
  ok: (msg: string) => sonnerToast.success(msg),
  err: (msg: string) => sonnerToast.error(msg),
  info: (msg: string) => sonnerToast(msg),
};
