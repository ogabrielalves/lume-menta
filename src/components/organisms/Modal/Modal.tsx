import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useEscapeKey } from "@/hooks/useEscapeKey";

export type ModalProps = {
  title: string;
  onClose: () => void;
  actions: ReactNode;
  children: ReactNode;
};

const FOCUSABLE_SELECTOR = "input, button";

export function Modal({ title, onClose, actions, children }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useEscapeKey(onClose);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus();
  }, []);

  function handleBackdropMouseDown(target: EventTarget, currentTarget: EventTarget) {
    const isBackdropClick = target === currentTarget;

    if (isBackdropClick) onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in rounded-window items-center justify-center bg-scrim p-6 backdrop-blur-sm"
      onMouseDown={(event) => handleBackdropMouseDown(event.target, event.currentTarget)}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex w-full max-w-lg animate-pop flex-col gap-5 rounded-[22px] border border-line-strong bg-raised p-7 shadow-lift"
      >
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {children}
        <div className="flex flex-wrap justify-end gap-3">{actions}</div>
      </div>
    </div>
  );
}
