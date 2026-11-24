'use client';

import React, { useCallback, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Floating quick-symbol bar for touch editing.
 *
 * It only exists to save taps: every button inserts a symbol at the editor's
 * current selection through the CodeMirror history transaction, so undo/redo
 * keeps working and focus returns to the editor afterwards.
 */

export const QUICK_SYMBOLS: Array<{ token: string; label: string }> = [
  { token: '<', label: 'Less than' },
  { token: '>', label: 'Greater than' },
  { token: '/', label: 'Slash' },
  { token: '{', label: 'Left brace' },
  { token: '}', label: 'Right brace' },
  { token: '(', label: 'Left parenthesis' },
  { token: ')', label: 'Right parenthesis' },
  { token: '"', label: 'Double quote' },
  { token: "'", label: 'Single quote' },
  { token: '=', label: 'Equals' },
  { token: ';', label: 'Semicolon' },
  { token: ':', label: 'Colon' },
  { token: '.', label: 'Dot' },
  { token: ',', label: 'Comma' },
  { token: '[', label: 'Left bracket' },
  { token: ']', label: 'Right bracket' },
  { token: '!', label: 'Exclamation' },
  { token: '&', label: 'Ampersand' },
];

export function QuickSymbolBar({
  onInsert,
  className = '',
}: {
  onInsert: (token: string) => void;
  className?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scrollBy = useCallback((direction: -1 | 1) => {
    scrollerRef.current?.scrollBy({ left: direction * 160, behavior: 'smooth' });
  }, []);

  return (
    <div
      className={`flex items-center gap-1 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 py-1 ${className}`}
      aria-label="Quick symbol bar"
      role="toolbar"
    >
      <button
        type="button"
        onClick={() => scrollBy(-1)}
        aria-label="Scroll symbols left"
        className="flex h-8 w-6 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <div
        ref={scrollerRef}
        className="flex flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap scrollbar-thin"
        style={{ scrollbarWidth: 'thin' }}
      >
        {QUICK_SYMBOLS.map((symbol) => (
          <button
            key={symbol.token}
            type="button"
            aria-label={symbol.label}
            // onPointerDown keeps focus in the editor: the insertion happens
            // before the button can take focus, then focus is restored.
            onPointerDown={(event) => {
              event.preventDefault();
              onInsert(symbol.token);
            }}
            className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] px-2 font-mono text-sm text-[var(--text-primary)] active:bg-[var(--accent-primary)]/15 cursor-pointer"
          >
            {symbol.token}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => scrollBy(1)}
        aria-label="Scroll symbols right"
        className="flex h-8 w-6 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
