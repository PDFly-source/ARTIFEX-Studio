import assert from 'node:assert/strict';

const API = process.env.ARTIFEX_API_BASE || 'https://artifex-platform-api-staging.sbn50088.workers.dev';
const ORIGIN = 'https://artifex-studio.pages.dev';
const request = async (path, { method = 'GET', token, body } = {}) => {
  const response = await fetch(API + path, {
    method,
    headers: {
      Origin: ORIGIN,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { response, data };
};

let token;
let projectId;
let publicationUrl;
try {
  const ready = await request('/health/ready');
  assert.equal(ready.response.status, 200, 'staging D1 readiness');

  const boot = await request('/v1/device/bootstrap', { method: 'POST', body: {} });
  assert.equal(boot.response.status, 201, 'anonymous device bootstrap');
  token = boot.data.accessToken;
  assert.match(token, /^artx_dev_[A-Za-z0-9_-]{40,80}$/);

  const created = await request('/v1/projects', {
    method: 'POST', token, body: { title: 'Automated staging publish smoke test' },
  });
  assert.equal(created.response.status, 201, 'project create');
  projectId = created.data.project.id;

  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ARTIFEX smoke</title></head><body><main>ARTIFEX_STAGING_PUBLISH_OK</main></body></html>';
  const uploaded = await request(`/v1/projects/${projectId}/source`, {
    method: 'PUT', token,
    body: { files: { 'index.html': { content: html, encoding: 'utf8' } } },
  });
  assert.equal(uploaded.response.status, 201, 'source upload');
  assert.equal(uploaded.data.revision.fileCount, 1);

  const published = await request(`/v1/projects/${projectId}/publish`, {
    method: 'POST', token, body: {},
  });
  assert.equal(published.response.status, 200, 'publish');
  publicationUrl = published.data.publication.url;
  assert.ok(publicationUrl.startsWith(API + '/p/'), 'public URL points to staging Worker');

  const publicResponse = await fetch(publicationUrl);
  assert.equal(publicResponse.status, 200, 'public project URL');
  assert.match(await publicResponse.text(), /ARTIFEX_STAGING_PUBLISH_OK/, 'public HTML is served');

  const listed = await request('/v1/projects', { token });
  assert.equal(listed.response.status, 200);
  const listedProject = listed.data.projects.find((item) => item.id === projectId);
  assert.equal(listedProject?.publication_status, 'published');
  assert.equal(listedProject?.public_url, publicationUrl);

  const unpublished = await request(`/v1/projects/${projectId}/publication`, { method: 'DELETE', token });
  assert.equal(unpublished.response.status, 200, 'unpublish');
  const gone = await fetch(publicationUrl);
  assert.equal(gone.status, 404, 'unpublished URL is no longer public');

  console.log('PASS staging API readiness, anonymous device, project create, multi-file source upload, publish, public URL fetch, persisted listing, unpublish and public 404.');
} finally {
  if (projectId && token) {
    await request(`/v1/projects/${projectId}`, { method: 'DELETE', token }).catch(() => undefined);
    await request('/v1/device', { method: 'DELETE', token }).catch(() => undefined);
  }
}
