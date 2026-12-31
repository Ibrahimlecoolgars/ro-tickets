"use client";

// From Uiverse.io by uiverse-astronaut
// Adapted for RO UI: accessible, scoped segmented radio tabs.

import * as React from "react";
import styles from "./uiverse-cir-tabs.module.css";

export interface CirTabOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export function CirTabs({
  options,
  value,
  defaultValue,
  onValueChange,
  name = "ro-cir-tabs",
  ariaLabel = "Choisir une vue",
  className,
}: {
  options: CirTabOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  name?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [internalValue, setInternalValue] = React.useState(
    defaultValue ?? options[0]?.value ?? "",
  );
  const selected = value ?? internalValue;
  const groupName = React.useId();
  return (
    <div className={[styles.tabs, className].filter(Boolean).join(" ")} role="radiogroup" aria-label={ariaLabel}>
      {options.map((option, index) => {
        const id = `${groupName}-${index}`;
        return (
          <React.Fragment key={option.value}>
            <input
              className={styles.radio}
              type="radio"
              id={id}
              name={name}
              value={option.value}
              checked={selected === option.value}
              disabled={option.disabled}
              onChange={() => {
                if (value === undefined) setInternalValue(option.value);
                onValueChange?.(option.value);
              }}
            />
            <label className={styles.tab} htmlFor={id}>{option.label}</label>
          </React.Fragment>
        );
      })}
    </div>
  );
}
