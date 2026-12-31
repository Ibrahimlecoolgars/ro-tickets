"use client";

// From Uiverse.io by Smit-Prajapati - https://uiverse.io/Smit-Prajapati/smart-liger-5
// MIT License, Copyright (c) Smit-Prajapati (Smit Prajapati)

import { ArrowDown, ArrowUpRight, Instagram, MessageCircle, Twitter } from "lucide-react";
import styles from "./uiverse-3d-card.module.css";

export interface Uiverse3DCardLink {
  label: string;
  href: string;
  network: "instagram" | "twitter" | "community";
}

export function Uiverse3DCard({
  title = "RO TICKETS",
  description = "Découvrez une expérience événementielle plus simple.",
  links = [],
  actionHref,
  actionLabel = "Découvrir",
  className,
}: {
  title?: string;
  description?: string;
  links?: Uiverse3DCardLink[];
  actionHref?: string;
  actionLabel?: string;
  className?: string;
}) {
  const icons = {
    instagram: Instagram,
    twitter: Twitter,
    community: MessageCircle,
  };

  return (
    <div className={[styles.parent, className].filter(Boolean).join(" ")}>
      <article className={styles.card}>
        <div className={styles.logo} aria-hidden="true">
          {[1, 2, 3, 4].map((circle) => (
            <span className={styles.circle} data-circle={circle} key={circle} />
          ))}
          <span className={styles.circle} data-circle="5">
            <svg viewBox="0 0 30 32" className={styles.logoSvg}>
              <path d="M12.827 1.628A1.561 1.561 0 0 1 14.31 0h2.964a1.561 1.561 0 0 1 1.483 1.628v11.9a9.252 9.252 0 0 1-2.432 6.852q-2.432 2.409-6.963 2.409T2.4 20.452Q0 18.094 0 13.669V1.628A1.561 1.561 0 0 1 1.483 0h2.98a1.561 1.561 0 0 1 1.484 1.628v11.563a5.635 5.635 0 0 0 .85 3.451 3.153 3.153 0 0 0 2.632 1.094 3.032 3.032 0 0 0 2.582-1.076 5.836 5.836 0 0 0 .816-3.486z" />
              <path d="M29.297 20.857a1.561 1.561 0 0 1-1.483 1.628h-2.98a1.561 1.561 0 0 1-1.483-1.628V1.628A1.561 1.561 0 0 1 24.834 0h2.98a1.561 1.561 0 0 1 1.483 1.628z" />
              <path d="M0 28.055a1.561 1.561 0 0 1 1.483-1.628h26.7a1.561 1.561 0 0 1 1.483 1.628v2.006a1.561 1.561 0 0 1-1.483 1.628h-26.7A1.561 1.561 0 0 1 0 30.061z" />
            </svg>
          </span>
        </div>
        <div className={styles.glass} />
        <div className={styles.content}>
          <span className={styles.title}>{title}</span>
          <span className={styles.text}>{description}</span>
        </div>
        <div className={styles.bottom}>
          <div className={styles.socialButtons}>
            {links.slice(0, 3).map((link) => {
              const Icon = icons[link.network];
              return (
                <a
                  aria-label={link.label}
                  className={styles.socialButton}
                  href={link.href}
                  key={link.network}
                  rel="noreferrer"
                  target="_blank"
                  title={link.label}
                >
                  <Icon aria-hidden="true" />
                </a>
              );
            })}
          </div>
          {actionHref ? (
            <a className={styles.viewMore} href={actionHref}>
              <span>{actionLabel}</span>
              <ArrowDown aria-hidden="true" />
            </a>
          ) : null}
        </div>
        <ArrowUpRight className={styles.cornerArrow} aria-hidden="true" />
      </article>
    </div>
  );
}
