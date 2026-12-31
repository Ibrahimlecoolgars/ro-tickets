"use client";

// From Uiverse.io by Lakshay-art - https://uiverse.io/Lakshay-art/curvy-earwig-22
// MIT License, Copyright (c) Lakshay-art (Lakshay Gupta)

import * as React from "react";
import styles from "./uiverse-search-input.module.css";

export interface UiverseSearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Accessible name for the search field. */
  label?: string;
  /** Optional decorative filter affordance. Supply an action to make it interactive. */
  onFilterClick?: () => void;
}

export const UiverseSearchInput = React.forwardRef<
  HTMLInputElement,
  UiverseSearchInputProps
>(function UiverseSearchInput(
  {
    className,
    label = "Rechercher",
    placeholder = "Rechercher…",
    onFilterClick,
    ...props
  },
  ref,
) {
  return (
    <div className={[styles.poda, className].filter(Boolean).join(" ")}>
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.darkBorderBg} aria-hidden="true" />
      <div className={styles.darkBorderBg} aria-hidden="true" />
      <div className={styles.darkBorderBg} aria-hidden="true" />
      <div className={styles.white} aria-hidden="true" />
      <div className={styles.border} aria-hidden="true" />
      <div className={styles.main}>
        <label className={styles.srOnly} htmlFor={props.id}>{label}</label>
        <input
          {...props}
          ref={ref}
          id={props.id}
          type="search"
          aria-label={props["aria-label"] ?? label}
          placeholder={placeholder}
          className={styles.input}
        />
        <div className={styles.inputMask} aria-hidden="true" />
        <div className={styles.pinkMask} aria-hidden="true" />
        <div className={styles.filterBorder} aria-hidden="true" />
        {onFilterClick ? (
          <button
            className={styles.filterIcon}
            type="button"
            onClick={onFilterClick}
            aria-label="Ouvrir les filtres"
          >
            <svg viewBox="4.8 4.56 14.832 15.408" fill="none" aria-hidden="true">
              <path d="M8.16 6.65002H15.83C16.47 6.65002 16.99 7.17002 16.99 7.81002V9.09002C16.99 9.56002 16.7 10.14 16.41 10.43L13.91 12.64C13.56 12.93 13.33 13.51 13.33 13.98V16.48C13.33 16.83 13.1 17.29 12.81 17.47L12 17.98C11.24 18.45 10.2 17.92 10.2 16.99V13.91C10.2 13.5 9.97 12.98 9.73 12.69L7.52 10.36C7.23 10.08 7 9.55002 7 9.20002V7.87002C7 7.17002 7.52 6.65002 8.16 6.65002Z" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ) : (
          <span className={styles.filterIcon} aria-hidden="true">
            <svg viewBox="4.8 4.56 14.832 15.408" fill="none">
              <path d="M8.16 6.65002H15.83C16.47 6.65002 16.99 7.17002 16.99 7.81002V9.09002C16.99 9.56002 16.7 10.14 16.41 10.43L13.91 12.64C13.56 12.93 13.33 13.51 13.33 13.98V16.48C13.33 16.83 13.1 17.29 12.81 17.47L12 17.98C11.24 18.45 10.2 17.92 10.2 16.99V13.91C10.2 13.5 9.97 12.98 9.73 12.69L7.52 10.36C7.23 10.08 7 9.55002 7 9.20002V7.87002C7 7.17002 7.52 6.65002 8.16 6.65002Z" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        )}
        <span className={styles.searchIcon} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <circle cx="11" cy="11" r="8" />
            <path d="m16.65 16.65 5.35 5.35" />
          </svg>
        </span>
      </div>
    </div>
  );
});
UiverseSearchInput.displayName = "UiverseSearchInput";
