import React, { useEffect, useRef, useState } from 'react';

interface Props {
  value: number;
  min: number;
  max: number;
  step?: number;
  className?: string;
  onCommit: (value: number) => void;
}

/**
 * Numeric setup field that keeps the typed text locally while editing.
 * Deleting the value (or typing a partial number like "1" on the way to
 * "14") never gets auto-replaced; the number is clamped and committed
 * only on blur or Enter.
 */
export function SetupNumberInput({ value, min, max, step, className, onCommit }: Props) {
  const [text, setText] = useState<string>(String(value));
  const editingRef = useRef(false);

  // Follow external changes (Reset, template switch) only while not typing.
  useEffect(() => {
    if (!editingRef.current) setText(String(value));
  }, [value]);

  const commit = () => {
    editingRef.current = false;
    const parsed = Number(text);
    if (text.trim() === '' || Number.isNaN(parsed)) {
      setText(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setText(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };

  return (
    <input
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      value={text}
      onFocus={() => {
        editingRef.current = true;
      }}
      onChange={(e) => {
        editingRef.current = true;
        setText(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
}
