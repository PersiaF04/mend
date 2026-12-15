import { Dialog as Rx } from "radix-ui";
import styles from "./Drawer.module.css";

/** The phone bottom sheet — radix Dialog for focus trap/Esc, styled as a sheet. */
export function Drawer({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Rx.Root open={open} onOpenChange={onOpenChange}>
      <Rx.Portal>
        <Rx.Overlay className={styles.overlay} />
        <Rx.Content className={styles.sheet} aria-describedby={undefined}>
          <span className={styles.handle} aria-hidden />
          <Rx.Title className={styles.title}>{title}</Rx.Title>
          {children}
        </Rx.Content>
      </Rx.Portal>
    </Rx.Root>
  );
}
