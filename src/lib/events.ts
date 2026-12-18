"use client";

export const DATA_CHANGED_EVENT = "plurine:data-changed";

export function emitDataChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
  }
}
