/**
 * The mandatory HTML5 starter document.
 *
 * Every new artifact begins from a valid, standalone HTML5 document so the
 * preview, quality inspector and downloads always have a correct baseline.
 * Nothing here is a framework: it is plain HTML5 with a doctype, charset,
 * responsive viewport, title, and a semantic <main> landmark.
 */
export const HTML5_STARTER_SOURCE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>My HTML5 Artifact</title>
</head>
<body>
  <main>
    <h1>Hello, HTML5!</h1>
  </main>
</body>
</html>
`;

/** Same document with the <title> swapped for a user supplied name. */
export function createStarterDocument(title?: string): string {
  const safeTitle = (title || '').trim();
  if (!safeTitle) return HTML5_STARTER_SOURCE;
  const escaped = safeTitle
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return HTML5_STARTER_SOURCE.replace(
    '<title>My HTML5 Artifact</title>',
    `<title>${escaped}</title>`
  );
}
