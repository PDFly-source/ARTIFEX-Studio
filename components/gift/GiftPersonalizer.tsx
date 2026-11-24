'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  Eye,
  FileCode2,
  Heart,
  Loader2,
  Package,
  Save,
  Share2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import type { GiftProject, GiftTemplateId, GiftThemeId } from '@/types/gift';
import type { GiftExportValidation } from '@/lib/gift/export';
import { Button, Input, Textarea, ToggleSwitch } from '@/components/shared/ui';
import { GiftPreviewFrame } from '@/components/gift/GiftPreviewFrame';
import { GiftPhotoStep, GiftVoiceStep } from '@/components/gift/GiftMediaSteps';
import {
  GiftClueEditor,
  GiftEnvelopeEditor,
  GiftMixtapeEditor,
} from '@/components/gift/GiftContentEditors';
import { GIFT_TEMPLATES, getTemplateMeta, templateVariablesUsed } from '@/lib/gift/templates';
import { GIFT_THEME_ORDER, GIFT_THEMES } from '@/lib/gift/themes';
import { validateGiftProject } from '@/lib/gift/variables';
import { markGiftPreviewed, recordGiftExport, saveGiftProject } from '@/lib/gift/giftService';
import { downloadGiftZip, exportGiftHtml, validateGiftExport } from '@/lib/gift/export';
import { processImageFile } from '@/lib/gift/media';
import { giftFileSlug, renderGiftDocument } from '@/lib/gift/render';

const STEPS = [
  { id: 'template', label: 'Template' },
  { id: 'recipient', label: 'Recipient' },
  { id: 'sender', label: 'Sender' },
  { id: 'messages', label: 'Messages' },
  { id: 'theme', label: 'Theme' },
  { id: 'photos', label: 'Photos' },
  { id: 'audio', label: 'Voice note' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'preview', label: 'Preview' },
  { id: 'generate', label: 'Generate' },
] as const;

type StepId = (typeof STEPS)[number]['id'];

const DRAFT_KEY = 'artifex.gift.draft.v1';

interface DraftEnvelope {
  projectId: string;
  savedAt: number;
  project: GiftProject;
}

function readDraft(projectId: string, updatedAt: number): DraftEnvelope | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftEnvelope;
    if (parsed?.projectId === projectId && parsed.savedAt > updatedAt) return parsed;
  } catch {
    // A corrupt draft is ignored rather than blocking the editor.
  }
  return null;
}

export function GiftPersonalizer({
  project: initialProject,
  onCancel,
  onSaved,
  onShare,
  onOpenInStudio,
}: {
  project: GiftProject;
  onCancel: () => void;
  onSaved: (project: GiftProject) => void;
  onShare: (project: GiftProject) => void;
  onOpenInStudio: (project: GiftProject) => void;
}) {
  const [project, setProject] = useState<GiftProject>(initialProject);
  const [stepIndex, setStepIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [draftAvailable, setDraftAvailable] = useState<DraftEnvelope | null>(() =>
    readDraft(initialProject.id, initialProject.updatedAt)
  );
  const [draftDisabled, setDraftDisabled] = useState(false);
  const stepTopRef = useRef<HTMLDivElement | null>(null);

  const step = STEPS[stepIndex];
  const errors = useMemo(() => validateGiftProject(project), [project]);

  /* ------------------------------------------------------ draft persistence */
  useEffect(() => {
    if (draftDisabled) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ projectId: project.id, savedAt: Date.now(), project })
        );
      } catch {
        setDraftDisabled(true);
        toast.warning(
          'Form progress could not be saved locally (browser storage is full). Save the project to keep your work.'
        );
      }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [project, draftDisabled]);

  const patch = useCallback((update: Partial<GiftProject>) => {
    setProject((prev) => ({ ...prev, ...update }));
  }, []);

  useEffect(() => {
    if (step.id !== 'preview') return;
    // Local bookkeeping only: remembers when this gift was last previewed.
    markGiftPreviewed(project.id).catch(() => undefined);
  }, [project.id, step.id]);

  const goTo = (index: number) => {
    setStepIndex(Math.max(0, Math.min(STEPS.length - 1, index)));
    stepTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const restoreDraft = () => {
    if (!draftAvailable) return;
    setProject(draftAvailable.project);
    setDraftAvailable(null);
    toast.success('Unsaved progress restored.');
  };

  const discardDraft = () => {
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
    setDraftAvailable(null);
  };

  const canAdvance = (): boolean => {
    switch (step.id) {
      case 'recipient':
        return !errors.recipientName && !errors.specialDate;
      case 'messages':
        return !errors.loveNote;
      case 'privacy':
        return !errors.customExpiry && !errors.oneViewSeconds;
      case 'generate':
        return !errors.title;
      default:
        return true;
    }
  };

  const handleSave = useCallback(async () => {
    if (Object.keys(errors).length > 0) {
      toast.error('Fix the highlighted fields before saving.');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveGiftProject(project);
      setProject(saved);
      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
      onSaved(saved);
      toast.success('Gift project saved locally.');
    } catch {
      toast.error('The gift project could not be saved to IndexedDB.');
    } finally {
      setSaving(false);
    }
  }, [errors, onSaved, project]);

  const exportCheck = useMemo(() => validateGiftExport(project), [project]);

  const handleExportHtml = useCallback(async () => {
    if (!exportCheck.ok) {
      toast.error(exportCheck.errors[0] ?? 'This gift cannot be exported yet.');
      return;
    }
    if (exportCheck.isLarge) {
      toast.warning(
        `This gift is ${(exportCheck.bytes / (1024 * 1024)).toFixed(1)} MB — it will open, but sharing the file may be slow.`
      );
    }
    setExporting(true);
    try {
      const saved = await saveGiftProject(project);
      exportGiftHtml(saved);
      await recordGiftExport(saved.id, 'html', `${giftFileSlug(saved)}.html`, null);
      toast.success('Standalone HTML gift downloaded.');
    } catch {
      toast.error('The HTML export failed.');
    } finally {
      setExporting(false);
    }
  }, [exportCheck, project]);

  const handleExportZip = useCallback(async () => {
    if (!exportCheck.ok) {
      toast.error(exportCheck.errors[0] ?? 'This gift cannot be exported yet.');
      return;
    }
    setExporting(true);
    try {
      const saved = await saveGiftProject(project);
      await downloadGiftZip(saved);
      await recordGiftExport(saved.id, 'zip', `${giftFileSlug(saved)}.zip`, null);
      toast.success('Gift package (HTML + media + project) downloaded.');
    } catch {
      toast.error('The ZIP export failed.');
    } finally {
      setExporting(false);
    }
  }, [exportCheck, project]);

  const openInStudio = useCallback(async () => {
    try {
      const saved = await saveGiftProject(project);
      onSaved(saved);
      onOpenInStudio(saved);
    } catch {
      toast.error('Could not hand the gift to the editor.');
    }
  }, [onOpenInStudio, onSaved, project]);

  const payloadEstimate = useMemo(() => {
    try {
      return renderGiftDocument(project).length;
    } catch {
      return 0;
    }
  }, [project]);

  const templateMeta = getTemplateMeta(project.templateId);

  return (
    <div className="mx-auto max-w-7xl" ref={stepTopRef}>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="mb-2 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Gift Studio
          </button>
          <h1 className="truncate text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            {project.title || 'Untitled Gift'}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {templateMeta.name} · step {stepIndex + 1} of {STEPS.length} · {step.label}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowPreview((v) => !v)}
            className="lg:hidden"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </Button>
          <Button size="sm" variant="secondary" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save
          </Button>
          <Button size="sm" variant="primary" onClick={() => onShare(project)}>
            <Share2 className="h-3.5 w-3.5" />
            Share
          </Button>
        </div>
      </div>

      {draftAvailable && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 px-3 py-2 text-xs">
          <span>
            Unsaved progress from {new Date(draftAvailable.savedAt).toLocaleString()} was found.
          </span>
          <span className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={restoreDraft}>
              Restore
            </Button>
            <Button size="sm" variant="ghost" onClick={discardDraft}>
              Discard
            </Button>
          </span>
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[220px_1fr]">
        {/* Step rail */}
        <nav aria-label="Personalizer steps" className="hidden lg:block">
          <ol className="space-y-1">
            {STEPS.map((item, index) => {
              const done = index < stepIndex;
              const active = index === stepIndex;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => goTo(index)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      active
                        ? 'bg-[var(--accent-primary)]/15 font-semibold text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-mono ${
                        done
                          ? 'border-[var(--status-success)] bg-[var(--status-success)]/15 text-[var(--status-success)]'
                          : active
                            ? 'border-[var(--accent-primary)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-subtle)]'
                      }`}
                    >
                      {done ? <Check className="h-3 w-3" /> : index + 1}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
            <p className="text-[11px] font-medium text-[var(--text-secondary)]">Variables in this template</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {templateVariablesUsed(project.templateId).map((token) => (
                <code
                  key={token}
                  className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]"
                >
                  {token}
                </code>
              ))}
            </div>
          </div>
        </nav>

        {/* Step body + preview */}
        <div className={`grid gap-4 ${showPreview ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-[1fr_360px]'}`}>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
            {step.id === 'template' && (
              <TemplateStep project={project} onChange={patch} />
            )}
            {step.id === 'recipient' && <RecipientStep project={project} errors={errors} onChange={patch} />}
            {step.id === 'sender' && <SenderStep project={project} errors={errors} onChange={patch} />}
            {step.id === 'messages' && <MessagesStep project={project} errors={errors} onChange={patch} />}
            {step.id === 'theme' && <ThemeStep project={project} onChange={patch} />}
            {step.id === 'photos' && <GiftPhotoStep project={project} onChange={patch} />}
            {step.id === 'audio' && <GiftVoiceStep project={project} onChange={patch} />}
            {step.id === 'privacy' && <PrivacyStep project={project} errors={errors} onChange={patch} />}
            {step.id === 'preview' && (
              <PreviewStep project={project} payloadEstimate={payloadEstimate} />
            )}
            {step.id === 'generate' && (
              <GenerateStep
                project={project}
                errors={errors}
                exportCheck={exportCheck}
                onChange={patch}
                onSave={handleSave}
                onExportHtml={handleExportHtml}
                onExportZip={handleExportZip}
                onShare={() => onShare(project)}
                onOpenInStudio={openInStudio}
                exporting={exporting}
                saving={saving}
              />
            )}

            {/* Wizard footer */}
            <div className="mt-6 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4">
              <Button
                variant="ghost"
                onClick={() => (stepIndex === 0 ? onCancel() : goTo(stepIndex - 1))}
              >
                <ArrowLeft className="h-4 w-4" />
                {stepIndex === 0 ? 'Cancel' : 'Back'}
              </Button>
              {stepIndex < STEPS.length - 1 ? (
                <Button
                  variant="primary"
                  onClick={() => goTo(stepIndex + 1)}
                  disabled={!canAdvance()}
                >
                  Next
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Everything is stored on this device.
                </span>
              )}
            </div>
          </div>

          {showPreview && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 xl:hidden">
              <p className="mb-2 text-[11px] font-medium text-[var(--text-secondary)]">Live preview</p>
              <GiftPreviewFrame project={project} className="h-[520px]" />
            </div>
          )}

          <aside className="hidden xl:block">
            <div className="sticky top-[76px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-medium text-[var(--text-secondary)]">Live preview</p>
                <span className="text-[10px] text-[var(--text-secondary)]">sandboxed</span>
              </div>
              <GiftPreviewFrame project={project} className="h-[600px]" />
              <p className="mt-2 text-[10px] leading-relaxed text-[var(--text-secondary)]">
                Rendered in an isolated iframe with scripts but no same-origin access, so gift content cannot read
                your library or storage.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- steps */

function TemplateStep({
  project,
  onChange,
}: {
  project: GiftProject;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Choose a template</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Six original, fully interactive experiences. You can change the template later without losing your text.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {GIFT_TEMPLATES.map((template) => {
          const active = project.templateId === template.id;
          return (
            <button
              key={template.id}
              type="button"
              onClick={() => onChange({ templateId: template.id as GiftTemplateId })}
              aria-pressed={active}
              className={`rounded-xl border p-3 text-left transition-colors ${
                active
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-main)] hover:border-[var(--accent-primary)]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--text-primary)]">{template.name}</span>
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: template.accent }}
                  aria-hidden="true"
                />
              </div>
              <p className="mt-0.5 text-[11px] italic text-[var(--text-secondary)]">{template.tagline}</p>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">{template.description}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {template.supports.map((item) => (
                  <span
                    key={item}
                    className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RecipientStep({
  project,
  errors,
  onChange,
}: {
  project: GiftProject;
  errors: Record<string, string>;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Who is it for?</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          The recipient name appears in the gift. The date powers counters and invitations.
        </p>
      </div>
      <Field label="Recipient name" error={errors.recipientName} required>
        <Input
          value={project.recipientName}
          onChange={(e) => onChange({ recipientName: e.target.value })}
          placeholder="Their name"
          autoComplete="off"
          maxLength={80}
        />
      </Field>
      <Field label="Custom title" hint="Overrides the template headline." error={errors.title}>
        <Input
          value={project.customTitle}
          onChange={(e) => onChange({ customTitle: e.target.value })}
          placeholder="Optional headline"
          maxLength={160}
        />
      </Field>
      <Field
        label="Special date"
        hint="Relationship start date, birthday or the date you are inviting them to."
        error={errors.specialDate}
      >
        <Input
          type="date"
          value={project.specialDate}
          onChange={(e) => onChange({ specialDate: e.target.value })}
        />
      </Field>
    </div>
  );
}

function SenderStep({
  project,
  errors,
  onChange,
}: {
  project: GiftProject;
  errors: Record<string, string>;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Who is it from?</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Optional, but gifts read better when the recipient knows who to thank.
        </p>
      </div>
      <Field label="Your name" error={errors.senderName}>
        <Input
          value={project.senderName}
          onChange={(e) => onChange({ senderName: e.target.value })}
          placeholder="Your name"
          maxLength={80}
        />
      </Field>
      <Field label="Gift project name" hint="Only you see this — it is the name in your Gift Studio library." error={errors.title} required>
        <Input
          value={project.title}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder="e.g. Anniversary for Riya"
          maxLength={160}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tags" hint="Comma separated.">
          <Input
            value={project.tags.join(', ')}
            onChange={(e) =>
              onChange({
                tags: e.target.value
                  .split(',')
                  .map((t) => t.trim())
                  .filter(Boolean)
                  .slice(0, 12),
              })
            }
            placeholder="romantic, 2026"
          />
        </Field>
        <Field label="Collection">
          <Input
            value={project.collection}
            onChange={(e) => onChange({ collection: e.target.value })}
            placeholder="e.g. Riya"
            maxLength={60}
          />
        </Field>
      </div>
    </div>
  );
}

function MessagesStep({
  project,
  errors,
  onChange,
}: {
  project: GiftProject;
  errors: Record<string, string>;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">The words</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Plain text only. Everything is escaped before it reaches the gift, so nothing you type can run as code.
        </p>
      </div>
      <Field label="Personal message" error={errors.loveNote} required>
        <Textarea
          rows={5}
          value={project.loveNote}
          onChange={(e) => onChange({ loveNote: e.target.value })}
          placeholder="Write it like you would say it."
          maxLength={4000}
        />
      </Field>
      <Field
        label="Secret message"
        hint="Used by the scratch card, hidden sections and closing screens."
        error={errors.secretMessage}
      >
        <Textarea
          rows={3}
          value={project.secretMessage}
          onChange={(e) => onChange({ secretMessage: e.target.value })}
          placeholder="The part you want them to find."
          maxLength={4000}
        />
      </Field>

      <div className="grid gap-2 sm:grid-cols-3">
        <ToggleRow
          label="Hold-to-unlock"
          description="Three-second heart press before the gift opens."
          checked={project.options.holdToUnlock}
          onChange={(v) => onChange({ options: { ...project.options, holdToUnlock: v } })}
        />
        <ToggleRow
          label="Scratch card"
          description="Gold scratch surface over the secret message."
          checked={project.options.scratchCard}
          onChange={(v) => onChange({ options: { ...project.options, scratchCard: v } })}
        />
        <ToggleRow
          label="Treasure hunt"
          description="Three hidden clues that unlock a final surprise."
          checked={project.options.treasureHunt}
          onChange={(v) => onChange({ options: { ...project.options, treasureHunt: v } })}
        />
      </div>

      <div className="border-t border-[var(--border-subtle)] pt-4">
        {project.templateId === 'envelopes' && (
          <GiftEnvelopeEditor project={project} onChange={onChange} />
        )}
        {project.templateId === 'mixtape' && <GiftMixtapeEditor project={project} onChange={onChange} />}
        {project.templateId === 'anniversary' && (
          <GiftEnvelopeEditor project={project} onChange={onChange} />
        )}
        {project.templateId !== 'envelopes' &&
          project.templateId !== 'mixtape' &&
          project.templateId !== 'anniversary' && (
            <p className="text-[11px] text-[var(--text-secondary)]">
              This template uses the message fields above. Switch to Envelopes, Mixtape or Anniversary for
              per-item content editors.
            </p>
          )}
        {project.options.treasureHunt && (
          <div className="mt-4">
            <GiftClueEditor project={project} onChange={onChange} />
          </div>
        )}
      </div>
    </div>
  );
}

function ThemeStep({
  project,
  onChange,
}: {
  project: GiftProject;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  const custom = project.customTheme ?? {
    background: '#0F1524',
    surface: '#18213A',
    primary: '#7657FF',
    secondary: '#28D7E5',
    text: '#F2F5FF',
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Theme and style</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Themes change colour, typography and mood. All of them keep accessible contrast.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {GIFT_THEME_ORDER.map((id) => {
          const theme = GIFT_THEMES[id as GiftThemeId];
          const active = project.themeId === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange({ themeId: id as GiftThemeId })}
              aria-pressed={active}
              className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                active
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-main)] hover:border-[var(--accent-primary)]/60'
              }`}
            >
              <span className="flex shrink-0 overflow-hidden rounded-lg border border-[var(--border-subtle)]">
                {theme.swatch.map((color) => (
                  <span key={color} className="h-8 w-4" style={{ backgroundColor: color }} aria-hidden="true" />
                ))}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-[var(--text-primary)]">{theme.name}</span>
                <span className="block truncate text-[11px] text-[var(--text-secondary)]">
                  {theme.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {project.themeId === 'custom' && (
        <div className="grid gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 sm:grid-cols-2">
          {(
            [
              ['background', 'Background'],
              ['surface', 'Card surface'],
              ['primary', 'Primary'],
              ['secondary', 'Accent'],
              ['text', 'Text'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
              {label}
              <input
                type="color"
                value={custom[key]}
                onChange={(e) =>
                  onChange({
                    themeId: 'custom',
                    customTheme: { ...custom, [key]: e.target.value },
                  })
                }
                className="h-7 w-12 rounded border border-[var(--border-subtle)] bg-transparent"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function PrivacyStep({
  project,
  errors,
  onChange,
}: {
  project: GiftProject;
  errors: Record<string, string>;
  onChange: (patch: Partial<GiftProject>) => void;
}) {
  const privacy = project.privacy;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Privacy and access</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          These controls are honest, browser-local features. They are not tamper-proof, and the page says so.
        </p>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
        <ToggleRow
          label="Encrypt with a passphrase"
          description="The payload is encrypted with AES-GCM before it leaves this device. The recipient needs the passphrase to decrypt it. You will set the passphrase when you create the share link."
          checked={privacy.passcodeEnabled}
          onChange={(v) => onChange({ privacy: { ...privacy, passcodeEnabled: v } })}
        />
        <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
          Encryption protects the payload. It cannot stop someone copying content after they unlock it, and a lock
          screen without encryption would not be real protection — that is why this is a single switch.
        </p>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
        <ToggleRow
          label="One-view mode"
          description="The gift shows once per browser. Enforced with a local record on this device only."
          checked={privacy.oneView}
          onChange={(v) => onChange({ privacy: { ...privacy, oneView: v } })}
        />
        {privacy.oneView && (
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Field label="Viewing countdown" error={errors.oneViewSeconds}>
              <select
                value={privacy.oneViewSeconds ?? ''}
                onChange={(e) =>
                  onChange({
                    privacy: {
                      ...privacy,
                      oneViewSeconds: e.target.value ? Number(e.target.value) : null,
                    },
                  })
                }
                className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="">No countdown</option>
                <option value="30">30 seconds</option>
                <option value="60">1 minute</option>
                <option value="300">5 minutes</option>
                <option value="900">15 minutes</option>
              </select>
            </Field>
          </div>
        )}
        <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
          One-view is enforced only inside the same browser storage. Clearing site data, using another device or
          forwarding the link can bypass it. Nothing is destroyed globally.
        </p>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
        <Field label="Link expiry" error={errors.customExpiry}>
          <select
            value={privacy.expiry}
            onChange={(e) =>
              onChange({ privacy: { ...privacy, expiry: e.target.value as GiftProject['privacy']['expiry'] } })
            }
            className="h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="never">No expiry</option>
            <option value="24h">24 hours</option>
            <option value="3d">3 days</option>
            <option value="7d">7 days</option>
            <option value="custom">Custom date</option>
          </select>
        </Field>
        {privacy.expiry === 'custom' && (
          <div className="mt-2">
            <Input
              type="datetime-local"
              value={privacy.customExpiry ?? ''}
              onChange={(e) => onChange({ privacy: { ...privacy, customExpiry: e.target.value || null } })}
            />
          </div>
        )}
        <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
          Without a server there is no trusted clock: expiry is checked in the recipient&apos;s browser and can be
          bypassed by changing the device time or editing the page. The receiver screen states this plainly.
        </p>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
        <p className="text-xs font-semibold text-[var(--text-primary)]">Branding</p>
        <div className="mt-2 space-y-2">
          <ToggleRow
            label="Free-tier watermark"
            description="Adds a discreet “Made with ARTIFEX Studio” line."
            checked={project.branding.watermark}
            onChange={(v) => onChange({ branding: { ...project.branding, watermark: v } })}
          />
          <Input
            value={project.branding.creatorName}
            onChange={(e) => onChange({ branding: { ...project.branding, creatorName: e.target.value } })}
            placeholder="Creator name (optional)"
            maxLength={120}
          />
          <Input
            value={project.branding.footer}
            onChange={(e) => onChange({ branding: { ...project.branding, footer: e.target.value } })}
            placeholder="Custom footer line (optional)"
            maxLength={240}
          />
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
        <p className="text-xs font-semibold text-[var(--text-primary)]">Creator logo</p>
        <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
          Optional, stored with the gift and inlined into exports. Nothing is uploaded.
        </p>
        <div className="mt-2 flex items-center gap-3">
          {project.branding.logoDataUrl ? (
            <img
              src={project.branding.logoDataUrl}
              alt="Creator logo preview"
              className="h-10 w-auto rounded-md border border-[var(--border-subtle)]"
            />
          ) : null}
          <label className="cursor-pointer rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]">
            {project.branding.logoDataUrl ? 'Replace logo' : 'Upload logo'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              aria-label="Upload creator logo"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                const result = await processImageFile(file);
                if (!result.media) {
                  toast.error(result.error ?? 'That image could not be read.');
                  return;
                }
                onChange({ branding: { ...project.branding, logoDataUrl: result.media.dataUrl } });
                toast.success('Logo added to this gift.');
              }}
            />
          </label>
          {project.branding.logoDataUrl ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onChange({ branding: { ...project.branding, logoDataUrl: null } })}
            >
              Remove
            </Button>
          ) : null}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
        <p className="text-xs font-semibold text-[var(--text-primary)]">Final surprise / voucher</p>
        <div className="mt-2 space-y-2">
          <ToggleRow
            label="Show a closing voucher"
            description="A promise from the sender, not a payment instrument."
            checked={project.voucher.enabled}
            onChange={(v) => onChange({ voucher: { ...project.voucher, enabled: v } })}
          />
          {project.voucher.enabled ? (
            <>
              <Input
                value={project.voucher.title}
                onChange={(e) => onChange({ voucher: { ...project.voucher, title: e.target.value } })}
                placeholder="e.g. One home-cooked dinner, on me"
                aria-label="Voucher title"
                maxLength={120}
              />
              <Input
                value={project.voucher.code}
                onChange={(e) => onChange({ voucher: { ...project.voucher, code: e.target.value } })}
                placeholder="Optional code you issue, e.g. DINNER-2026"
                aria-label="Voucher code"
                maxLength={40}
              />
              <Input
                value={project.voucher.note}
                onChange={(e) => onChange({ voucher: { ...project.voucher, note: e.target.value } })}
                placeholder="Optional line, e.g. Redeem any weekend this year"
                aria-label="Voucher note"
                maxLength={200}
              />
              <p className="text-[11px] text-[var(--text-secondary)]">
                ARTIFEX does not verify, redeem or guarantee vouchers. The gift states that the sender issues it.
              </p>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function PreviewStep({
  project,
  payloadEstimate,
}: {
  project: GiftProject;
  payloadEstimate: number;
}) {
  const [events, setEvents] = useState<string[]>([]);
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Preview the experience</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          This is the real receiver document, running in a sandboxed frame. Interact with it exactly as the
          recipient will.
        </p>
      </div>
      <GiftPreviewFrame
        project={project}
        className="h-[560px]"
        onEvent={(type) => setEvents((prev) => [type, ...prev].slice(0, 6))}
      />
      <div className="grid gap-2 sm:grid-cols-3">
        <Stat label="Document size" value={`${Math.round(payloadEstimate / 1024)} KB`} />
        <Stat label="Photos" value={String(project.photos.length)} />
        <Stat label="Voice note" value={project.voiceNote ? 'Attached' : 'None'} />
      </div>
      <p className="text-[11px] text-[var(--text-secondary)]">
        {events.length > 0
          ? `Gift events seen: ${events.join(', ')}`
          : 'Interactions inside the gift are reported back through a validated message channel.'}
      </p>
    </div>
  );
}

function GenerateStep({
  project,
  errors,
  exportCheck,
  onChange,
  onSave,
  onExportHtml,
  onExportZip,
  onShare,
  onOpenInStudio,
  exporting,
  saving,
}: {
  project: GiftProject;
  errors: Record<string, string>;
  exportCheck: GiftExportValidation;
  onChange: (patch: Partial<GiftProject>) => void;
  onSave: () => void;
  onExportHtml: () => void;
  onExportZip: () => void;
  onShare: () => void;
  onOpenInStudio: () => void;
  exporting: boolean;
  saving: boolean;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Generate and export</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Save the project, share a link, or export a file the recipient can keep forever.
        </p>
      </div>

      <Field label="Gift project name" error={errors.title} required>
        <Input
          value={project.title}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder="e.g. Birthday for Ma"
          maxLength={160}
        />
      </Field>

      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="primary" onClick={onSave} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save project
        </Button>
        <Button variant="secondary" onClick={onShare}>
          <Share2 className="h-4 w-4" />
          Create share link
        </Button>
        <Button variant="secondary" onClick={onExportHtml} disabled={exporting}>
          <FileCode2 className="h-4 w-4" />
          Export standalone HTML
        </Button>
        <Button variant="secondary" onClick={onExportZip} disabled={exporting}>
          <Package className="h-4 w-4" />
          Export ZIP package
        </Button>
        <Button variant="outline" onClick={onOpenInStudio}>
          <Sparkles className="h-4 w-4" />
          Open in ARTIFEX editor
        </Button>
      </div>

      {Object.keys(errors).length > 0 && (
        <div className="rounded-lg border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-3 text-[11px] text-[var(--status-error)]">
          <p className="font-semibold">Still to fix:</p>
          <ul className="mt-1 list-disc pl-4">
            {Object.entries(errors).map(([field, message]) => (
              <li key={field}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      <div
        className={`rounded-lg border p-3 text-[11px] leading-relaxed ${
          exportCheck.ok
            ? 'border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)]'
            : 'border-[var(--status-error)]/40 bg-[var(--status-error)]/10 text-[var(--status-error)]'
        }`}
        data-export-validation={exportCheck.ok ? 'ok' : 'blocked'}
      >
        <p className="font-semibold text-[var(--text-primary)]">Export check</p>
        <p className="mt-1">
          {exportCheck.ok
            ? `Ready to export · ${(exportCheck.bytes / 1024).toFixed(0)} KB · ${exportCheck.mediaCount} embedded media item(s)`
            : 'This gift cannot be exported until the problems below are fixed.'}
        </p>
        {exportCheck.isLarge && exportCheck.ok && (
          <p className="mt-1 text-[var(--status-warning)]">
            Large package: this gift is {(exportCheck.bytes / (1024 * 1024)).toFixed(1)} MB. It still opens offline,
            but sending it may be slow.
          </p>
        )}
        {exportCheck.errors.length > 0 && (
          <ul className="mt-1 list-disc pl-4">
            {exportCheck.errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
        {exportCheck.warnings.length > 0 && (
          <ul className="mt-1 list-disc pl-4">
            {exportCheck.warnings.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        <p className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
          <ShieldCheck className="h-3.5 w-3.5" />
          What this gift does and does not do
        </p>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
          <li>No backend, no accounts, no analytics, no uploads — everything stays in this browser.</li>
          <li>Share links carry the gift in the URL fragment, which is never sent to the static host.</li>
          <li>Expiry and one-view are enforced locally and can be bypassed by a determined recipient.</li>
          <li>Licensing is a local feature only; no payment is processed or verified here.</li>
        </ul>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- helpers */

function Field({
  label,
  hint,
  error,
  required,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center gap-1 text-xs font-medium text-[var(--text-primary)]">
        {label}
        {required && <span className="text-[var(--status-error)]">*</span>}
      </span>
      {children}
      {hint && !error && <span className="mt-1 block text-[11px] text-[var(--text-secondary)]">{hint}</span>}
      {error && <span className="mt-1 block text-[11px] text-[var(--status-error)]">{error}</span>}
    </label>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg bg-[var(--bg-surface)] p-2.5">
      <div className="min-w-0">
        <p className="text-xs font-medium text-[var(--text-primary)]">{label}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">{description}</p>
      </div>
      <ToggleSwitch checked={checked} onCheckedChange={onChange} ariaLabel={label} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-2.5">
      <p className="text-[10px] uppercase tracking-wide text-[var(--text-secondary)]">{label}</p>
      <p className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">{value}</p>
    </div>
  );
}

export { Heart, Download };
