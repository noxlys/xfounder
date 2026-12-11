"use client";

import { useEffect } from "react";
import { ClientLocalized } from "./language-preference";

export function AdminReviewShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select, button, [contenteditable=true]")) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const cards = [...document.querySelectorAll<HTMLDetailsElement>(".review-card")];
      const current = document.activeElement?.closest<HTMLDetailsElement>(".review-card") ?? cards.find((card) => card.open);
      if (!current) return;
      const button = event.key.toLowerCase() === "a" ? current.querySelector<HTMLButtonElement>("[data-shortcut=approve]")
        : event.key.toLowerCase() === "r" ? current.querySelector<HTMLButtonElement>("[data-shortcut=reject]") : null;
      if (button) {
        event.preventDefault();
        const action = button.dataset.shortcut === "approve" ? "通过" : "驳回";
        const english = document.documentElement.lang === "en";
        if (window.confirm(english ? `${button.dataset.shortcut === "approve" ? "Approve" : "Reject"} the current review item?` : `确认${action}当前审核项？`)) button.click();
        return;
      }
      if (event.key.toLowerCase() === "j" || event.key === "ArrowDown") {
        event.preventDefault();
        const index = cards.indexOf(current);
        const next = cards[Math.min(cards.length - 1, index + 1)];
        if (next) { next.open = true; next.focus(); }
        return;
      }
      if (event.key.toLowerCase() === "k" || event.key === "ArrowUp") {
        event.preventDefault();
        const index = cards.indexOf(current);
        const previous = cards[Math.max(0, index - 1)];
        if (previous) { previous.open = true; previous.focus(); }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  return <ClientLocalized><p className="shortcut-help" aria-label="键盘快捷键">快捷键：A 通过 · R 驳回 · J/K 或方向键切换审核项（输入框内不会触发）</p></ClientLocalized>;
}
