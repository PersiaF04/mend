import { Dialog as Rx } from "radix-ui";
import styles from "./Dialog.module.css";

/** Centred modal for confirms and small forms — radix handles focus and Esc. */
export function Dialog({
  open,
  onOpenChange,
  title,
  children,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <Rx.Root open={open} onOpenChange={onOpenChange}>
      <Rx.Portal>
        <Rx.Overlay className={styles.overlay} />
        <Rx.Content className={styles.card} aria-describedby={undefined}>
          <Rx.Title className={styles.title}>{title}</Rx.Title>
          <div className={styles.body}>{children}</div>
          {actions ? <div className={styles.actions}>{actions}</div> : null}
        </Rx.Content>
      </Rx.Portal>
    </Rx.Root>
  );
}
