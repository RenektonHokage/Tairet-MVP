"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";

interface Props {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  wide?: boolean;
  onBack?: () => void;
}

export function EventsDialog({ title, subtitle, onClose, children, footer, className = "", wide, onBack }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    dialog.showModal();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = oldOverflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} className={"t-dialog " + (wide ? "wide " : "") + className} aria-labelledby={titleId}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => {
        if (e.target !== e.currentTarget) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) onClose();
      }}>
      <header className="t-modalhead">
        {onBack && <button type="button" aria-label="Volver" className="t-icon" onClick={onBack}><ArrowLeft size={18} /></button>}
        <div>{subtitle && <small className="drawer-kicker">{subtitle}</small>}<h2 id={titleId}>{title}</h2></div>
        <button type="button" className="t-icon" aria-label="Cerrar ficha" onClick={onClose}><X size={18} /></button>
      </header>
      <div className="t-modalbody">{children}</div>
      {footer && <footer className="drawer-footer">{footer}</footer>}
    </dialog>
  );
}
