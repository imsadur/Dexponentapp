"use client";
import { CaretDown, Check } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type MenuOption<T extends string> = { value: T; label: string };

/**
 * A toolbar button that opens a list of options ("Trending ▾", "All types ▾").
 * `active` marks the control as the one currently driving the list (e.g. the sort in use).
 */
export function SelectMenu<T extends string>({
  label,
  value,
  options,
  onChange,
  active = true,
  buttonLabel,
}: {
  /** Accessible name of the control, e.g. "Sort by". */
  label: string;
  value: T | null;
  options: MenuOption<T>[];
  onChange: (value: T) => void;
  active?: boolean;
  /** Text on the button; defaults to the selected option's label. */
  buttonLabel?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  useEffect(() => {
    if (open) root.current?.querySelectorAll<HTMLElement>("[role=option]")[focus]?.focus();
  }, [open, focus]);

  function show() {
    setFocus(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  }
  function pick(v: T) {
    onChange(v);
    setOpen(false);
    root.current?.querySelector<HTMLElement>("button")?.focus();
  }
  function onListKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      root.current?.querySelector<HTMLElement>("button")?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setFocus((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div className="sm" ref={root}>
      <button
        type="button"
        className={`sm-trigger ${active ? "active" : ""}`}
        aria-label={`${label}: ${selected?.label ?? "none"}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            show();
          }
        }}
      >
        <span>{buttonLabel ?? selected?.label}</span>
        <CaretDown size={14} aria-hidden="true" className={open ? "open" : ""} />
      </button>
      {open && (
        <ul className="sm-list" role="listbox" id={listId} aria-label={label} onKeyDown={onListKey}>
          {options.map((o, i) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              tabIndex={i === focus ? 0 : -1}
              onClick={() => pick(o.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  pick(o.value);
                }
              }}
            >
              {o.label}
              {o.value === value && <Check size={15} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
