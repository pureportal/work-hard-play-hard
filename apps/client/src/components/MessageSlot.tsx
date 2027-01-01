import { Children, type CSSProperties, type ReactNode } from "react";
import "../message-slot.css";

interface MessageSlotProps {
  id?: string;
  className?: string;
  role?: "alert" | "status";
  lines?: number;
  children: ReactNode;
}

export function MessageSlot({ id, className = "", role = "alert", lines = 1, children }: MessageSlotProps) {
  const isAlert = role === "alert";
  const hasMessage = Children.toArray(children).some((child) => child !== "");
  return <p id={id} className={`message-slot ${className}`} role={isAlert && !hasMessage ? undefined : role} aria-live={isAlert ? "assertive" : undefined} style={{ "--message-lines": lines } as CSSProperties}>{children}</p>;
}
