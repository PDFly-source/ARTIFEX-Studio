'use client';

import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  dropCursor,
  rectangularSelection,
  crosshairCursor,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
  defaultHighlightStyle,
  indentUnit,
} from '@codemirror/language';
import {
  closeBrackets,
  closeBracketsKeymap,
  autocompletion,
  completionKeymap,
} from '@codemirror/autocomplete';
import { search, searchKeymap, openSearchPanel } from '@codemirror/search';
import { html } from '@codemirror/lang-html';
import { oneDark } from '@codemirror/theme-one-dark';

export interface CodeMirrorEditorHandle {
  openSearch: () => void;
  focus: () => void;
  /** Insert text at every current selection, as one undoable transaction. */
  insertText: (text: string) => void;
  /** Moves the cursor to a 1-based line and scrolls it into view. */
  revealLine: (line: number) => void;
  /** Applies one change as a single undoable editor transaction. */
  applyChange: (change: { from: number; to: number; insert: string }) => void;
}

interface CodeMirrorEditorProps {
  value: string;
  onChange: (value: string) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  darkTheme: boolean;
  fontSize: number;
  fontFamily: 'jetbrains' | 'system-mono' | 'fira';
  lineWrap: boolean;
  tabSize: 2 | 4;
  readOnly?: boolean;
  onSaveShortcut?: () => void;
}

const fontMap: Record<CodeMirrorEditorProps['fontFamily'], string> = {
  jetbrains: 'var(--font-mono), "JetBrains Mono", ui-monospace, monospace',
  fira: '"Fira Code", var(--font-mono), ui-monospace, monospace',
  'system-mono': 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
};

function buildEditorTheme(
  darkTheme: boolean,
  fontSize: number,
  fontFamily: CodeMirrorEditorProps['fontFamily']
) {
  return EditorView.theme(
    {
      '&': {
        height: '100%',
        fontSize: `${fontSize}px`,
        backgroundColor: darkTheme ? '#0D1426' : '#FFFFFF',
        color: darkTheme ? '#F4F6FC' : '#172033',
      },
      '.cm-scroller': {
        fontFamily: fontMap[fontFamily],
        lineHeight: '1.6',
      },
      '.cm-gutters': {
        backgroundColor: darkTheme ? '#10182A' : '#F5F7FC',
        color: darkTheme ? '#64748B' : '#94A3B8',
        borderRight: `1px solid ${darkTheme ? '#26334B' : '#E1E7F0'}`,
      },
      '.cm-activeLineGutter': {
        backgroundColor: darkTheme ? '#1A2740' : '#EDF1FA',
        color: darkTheme ? '#F4F6FC' : '#172033',
      },
      '.cm-activeLine': {
        backgroundColor: darkTheme ? 'rgba(118, 87, 255, 0.09)' : 'rgba(101, 72, 232, 0.05)',
      },
      '.cm-cursor': {
        borderLeftColor: darkTheme ? '#28D7E5' : '#6548E8',
      },
      '.cm-selectionBackground, ::selection': {
        backgroundColor: darkTheme
          ? 'rgba(118, 87, 255, 0.30) !important'
          : 'rgba(101, 72, 232, 0.20) !important',
      },
      '.cm-panels': {
        backgroundColor: darkTheme ? '#141E32' : '#F5F7FC',
        color: darkTheme ? '#F4F6FC' : '#172033',
        borderBottom: `1px solid ${darkTheme ? '#26334B' : '#E1E7F0'}`,
      },
      '.cm-search input, .cm-search button': {
        fontSize: '12px',
        borderRadius: '6px',
      },
    },
    { dark: darkTheme }
  );
}

export const CodeMirrorEditor = React.forwardRef<
  CodeMirrorEditorHandle,
  CodeMirrorEditorProps
>(
  (
    {
      value,
      onChange,
      onCursorChange,
      darkTheme,
      fontSize,
      fontFamily,
      lineWrap,
      tabSize,
      readOnly = false,
      onSaveShortcut,
    },
    ref
  ) => {
    const hostRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const onChangeRef = useRef(onChange);
    const onCursorRef = useRef(onCursorChange);
    const onSaveRef = useRef(onSaveShortcut);

    onChangeRef.current = onChange;
    onCursorRef.current = onCursorChange;
    onSaveRef.current = onSaveShortcut;

    const themeCompartment = useRef(new Compartment());
    const wrapCompartment = useRef(new Compartment());
    const tabCompartment = useRef(new Compartment());
    const readOnlyCompartment = useRef(new Compartment());

    useImperativeHandle(ref, () => ({
      openSearch() {
        if (viewRef.current) {
          openSearchPanel(viewRef.current);
        }
      },
      focus() {
        viewRef.current?.focus();
      },
      insertText(text: string) {
        const view = viewRef.current;
        if (!view || !text) return;
        // replaceSelection handles every selection range, and dispatching keeps
        // the change inside CodeMirror's history so undo/redo still works.
        view.dispatch(view.state.replaceSelection(text));
      },
      revealLine(line: number) {
        const view = viewRef.current;
        if (!view) return;
        const target = Math.min(Math.max(1, Math.floor(line)), view.state.doc.lines);
        const info = view.state.doc.line(target);
        view.dispatch({ selection: { anchor: info.from }, scrollIntoView: true });
      },
      applyChange(change: { from: number; to: number; insert: string }) {
        const view = viewRef.current;
        if (!view) return;
        const from = Math.max(0, Math.min(change.from, view.state.doc.length));
        const to = Math.max(from, Math.min(change.to, view.state.doc.length));
        view.dispatch({
          changes: { from, to, insert: change.insert },
          selection: { anchor: from + change.insert.length },
          scrollIntoView: true,
        });
        view.focus();
      },
    }));

    // CodeMirror owns the DOM below hostRef. Create and destroy it in the
    // layout phase so teardown runs before React removes the host subtree.
    // This avoids competing DOM removal when the studio view or tab workspace
    // is unmounted, while keeping the editor instance stable across tab switches.
    useLayoutEffect(() => {
      const host = hostRef.current;
      if (!host) return;

      const state = EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightActiveLine(),
          history(),
          foldGutter(),
          drawSelection(),
          dropCursor(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          autocompletion(),
          rectangularSelection(),
          crosshairCursor(),
          search({ top: true }),
          html({ autoCloseTags: true, matchClosingTags: true }),
          keymap.of([
            {
              key: 'Mod-s',
              run: () => {
                onSaveRef.current?.();
                return true;
              },
            },
            indentWithTab,
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...searchKeymap,
            ...historyKeymap,
            ...foldKeymap,
            ...completionKeymap,
          ]),
          themeCompartment.current.of([
            darkTheme ? oneDark : syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
            buildEditorTheme(darkTheme, fontSize, fontFamily),
          ]),
          wrapCompartment.current.of(lineWrap ? EditorView.lineWrapping : []),
          tabCompartment.current.of([
            EditorState.tabSize.of(tabSize),
            indentUnit.of(' '.repeat(tabSize)),
          ]),
          readOnlyCompartment.current.of(EditorState.readOnly.of(readOnly)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              const nextVal = update.state.doc.toString();
              onChangeRef.current(nextVal);
            }
            if (update.selectionSet || update.docChanged) {
              const head = update.state.selection.main.head;
              const line = update.state.doc.lineAt(head);
              onCursorRef.current?.({
                line: line.number,
                col: head - line.from + 1,
              });
            }
          }),
        ],
      });

      const view = new EditorView({
        state,
        parent: host,
      });

      viewRef.current = view;
      let destroyed = false;
      return () => {
        if (destroyed) return;
        destroyed = true;
        if (viewRef.current === view) viewRef.current = null;
        view.destroy();
      };
      // Mount once; incremental updates handled via compartments below
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync external value changes (switching tabs, formatting, pasting, clearing)
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const current = view.state.doc.toString();
      if (current !== value) {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
        });
      }
    }, [value]);

    // Sync theme, font, wrapping, tab size, readOnly
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: [
          themeCompartment.current.reconfigure([
            darkTheme
              ? oneDark
              : syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
            buildEditorTheme(darkTheme, fontSize, fontFamily),
          ]),
          wrapCompartment.current.reconfigure(lineWrap ? EditorView.lineWrapping : []),
          tabCompartment.current.reconfigure([
            EditorState.tabSize.of(tabSize),
            indentUnit.of(' '.repeat(tabSize)),
          ]),
          readOnlyCompartment.current.reconfigure(EditorState.readOnly.of(readOnly)),
        ],
      });
    }, [darkTheme, fontSize, fontFamily, lineWrap, tabSize, readOnly]);

    return (
      <div
        ref={hostRef}
        className="h-full w-full overflow-hidden"
        aria-label="HTML CodeMirror 6 Editor"
      />
    );
  }
);
CodeMirrorEditor.displayName = 'CodeMirrorEditor';
