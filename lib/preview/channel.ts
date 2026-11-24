/**
 * The single postMessage channel name shared by the preview, its console bridge
 * and the visual inspector. Kept in its own module so the inspector can import
 * it without a circular dependency on the sandbox builder.
 */
export const PREVIEW_CHANNEL = 'artifex-sandbox-preview';
