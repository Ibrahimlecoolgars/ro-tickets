"use client";

// From Uiverse.io by kamehame-ha - https://uiverse.io/kamehame-ha/chilly-snake-91
// MIT License, Copyright (c) kamehame-ha (kameHame HA)

import { cn } from "@/lib/utils";
import styles from "./uiverse-hover-cards.module.css";

export interface UiverseHoverCardItem {
  title: string;
  description: string;
  tone: "red" | "blue" | "green";
  onClick?: () => void;
}

export function UiverseHoverCards({
  items,
  className,
}: {
  items: UiverseHoverCardItem[];
  className?: string;
}) {
  return (
    <div className={cn(styles.cards, className)}>
      {items.map((item) => (
        <button
          className={cn(styles.card, styles[item.tone])}
          key={item.title}
          onClick={item.onClick}
          type="button"
        >
          <span className={styles.tip}>{item.title}</span>
          <span className={styles.secondText}>{item.description}</span>
        </button>
      ))}
    </div>
  );
}
