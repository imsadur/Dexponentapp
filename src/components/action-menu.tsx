"use client";
import { CaretDown } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type ActionMenuItem = {
  key: string;
  label: string;
  icon?: ReactNode;
  /** One short line under the label, e.g. what the action does or why it's unavailable. */
  hint?: string;
  href?: string;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Starts a new group (a divider above it). */
  group?: boolean;
};

/**
 * A "Manage ▾" button with a menu: keeps a page header to one primary and one secondary action, with the less
 * frequent ones (edit, pause deposits, liquidate, ...) one click away. Keyboard: arrows move, Escape closes.
 */
export function ActionMenu({ label = "Manage", items, ariaLabel }: { label?: string; items: ActionMenuItem[]; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => !ref.current?.contains(event.target as Node) && setOpen(false);
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("[role=menuitem]:not([aria-disabled=true])")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const list = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true])") ?? [])];
    const at = list.indexOf(document.activeElement as HTMLElement);
    list[(at + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
  };
  if (!items.length) return null;
  const body = (item: ActionMenuItem) => (
    <>
      {item.icon}
      <span className="am-text">
        <span>{item.label}</span>
        {item.hint && <small>{item.hint}</small>}
      </span>
    </>
  );
  return (
    <div className="row-actions am-wrap" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        className="button am-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
      >
        {label} <CaretDown size={14} aria-hidden="true" className="am-caret" />
      </button>
      {open && (
        <div className="row-actions-menu am-menu" id={menuId} role="menu" aria-label={ariaLabel ?? label} onKeyDown={onMenuKey}>
          {items.map((item) => {
            const cls = `${item.danger ? "danger" : ""} ${item.group ? "am-group" : ""}`.trim() || undefined;
            return item.href && !item.disabled ? (
              <Link key={item.key} role="menuitem" href={item.href} className={cls} onClick={() => setOpen(false)}>
                {body(item)}
              </Link>
            ) : (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                className={cls}
                aria-disabled={item.disabled || undefined}
                onClick={() => {
                  if (item.disabled) return;
                  setOpen(false);
                  item.onSelect?.();
                }}
              >
                {body(item)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
