"use client";

import { Bookmark } from "lucide-react";
import { useFormStatus } from "react-dom";

export function CardBookmark({ saved, label }: { saved: boolean; label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="card-bookmark" aria-label={label} title={label} disabled={pending} aria-pressed={saved}>
    <Bookmark size={19} strokeWidth={1.8} fill={saved !== pending ? "currentColor" : "none"} aria-hidden/>
  </button>;
}
