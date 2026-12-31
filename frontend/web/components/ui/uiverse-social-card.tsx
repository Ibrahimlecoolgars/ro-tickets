"use client";

// From Uiverse.io by Smit-Prajapati - https://uiverse.io/Smit-Prajapati/massive-insect-5
// MIT License, Copyright (c) Smit-Prajapati (Smit Prajapati)

import { ArrowUpRight, Instagram, MessageCircle, Twitter } from "lucide-react";
import styles from "./uiverse-social-card.module.css";

export interface UiverseSocialLink {
  label: string;
  href: string;
  network: "instagram" | "twitter" | "community";
}

export function UiverseSocialCard({
  links,
  className,
}: {
  links: UiverseSocialLink[];
  className?: string;
}) {
  const icons = {
    instagram: Instagram,
    twitter: Twitter,
    community: MessageCircle,
  };

  return (
    <div className={[styles.card, className].filter(Boolean).join(" ")}>
      <div className={styles.background} />
      <div className={styles.logo} aria-label="RO TICKETS">
        <svg viewBox="0 0 30 32" className={styles.logoSvg} aria-hidden="true">
          <path d="M12.827 1.628A1.561 1.561 0 0 1 14.31 0h2.964a1.561 1.561 0 0 1 1.483 1.628v11.9a9.252 9.252 0 0 1-2.432 6.852q-2.432 2.409-6.963 2.409T2.4 20.452Q0 18.094 0 13.669V1.628A1.561 1.561 0 0 1 1.483 0h2.98a1.561 1.561 0 0 1 1.484 1.628v11.563a5.635 5.635 0 0 0 .85 3.451 3.153 3.153 0 0 0 2.632 1.094 3.032 3.032 0 0 0 2.582-1.076 5.836 5.836 0 0 0 .816-3.486z" />
          <path d="M29.297 20.857a1.561 1.561 0 0 1-1.483 1.628h-2.98a1.561 1.561 0 0 1-1.483-1.628V1.628A1.561 1.561 0 0 1 24.834 0h2.98a1.561 1.561 0 0 1 1.483 1.628z" />
          <path d="M0 28.055a1.561 1.561 0 0 1 1.483-1.628h26.7a1.561 1.561 0 0 1 1.483 1.628v2.006a1.561 1.561 0 0 1-1.483 1.628h-26.7A1.561 1.561 0 0 1 0 30.061z" />
        </svg>
      </div>
      {links.slice(0, 3).map((link, index) => {
        const Icon = icons[link.network];
        return (
          <a
            className={styles.box}
            data-position={index + 1}
            href={link.href}
            key={link.network}
            rel="noreferrer"
            target="_blank"
            aria-label={link.label}
            title={link.label}
          >
            <span className={styles.icon}><Icon aria-hidden="true" /></span>
            <ArrowUpRight className={styles.external} aria-hidden="true" />
          </a>
        );
      })}
      <div className={styles.box4} aria-hidden="true" />
    </div>
  );
}
