const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { after, before, describe, it } = require('node:test');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const serverFile = path.join(__dirname, '..', 'server.js');
let baseUrl;
let dataDirectory;
let dataFile;
let server;
let serverOutput = '';
let createdNote;
let defaultNote;

async function reservePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startServer() {
  const port = await reservePort();
  baseUrl = `http://127.0.0.1:${port}`;
  serverOutput = '';
  server = spawn(process.execPath, [serverFile], {
    env: { ...process.env, PORT: String(port), NOTES_FILE: dataFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.setEncoding('utf8').on('data', (text) => { serverOutput += text; });
  server.stderr.setEncoding('utf8').on('data', (text) => { serverOutput += text; });

  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Notes API exited during startup:\n${serverOutput}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(`Notes API did not start:\n${serverOutput}`);
}

async function stopServer() {
  if (!server || server.exitCode !== null) return;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      server.kill('SIGKILL');
      reject(new Error('Notes API did not stop after SIGTERM.'));
    }, 3000);
    server.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    server.kill('SIGTERM');
  });
}

async function json(response) {
  return response.json();
}

describe('Notes API', () => {
  before(async () => {
    dataDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'morrow-api-tests-'));
    dataFile = path.join(dataDirectory, 'notes.json');
    await startServer();
  });

  after(async () => {
    await stopServer();
    if (dataDirectory) await fs.rm(dataDirectory, { recursive: true, force: true });
  });

  it('returns a successful API health check', async () => {
    const response = await fetch(`${baseUrl}/api`);
    assert.equal(response.status, 200);
    assert.deepEqual(await json(response), { message: 'Notes API is working.', status: 'success' });
  });

  it('lists an empty collection initially', async () => {
    const response = await fetch(`${baseUrl}/api/notes`);
    assert.equal(response.status, 200);
    assert.deepEqual(await json(response), []);
  });

  it('creates a note and returns its complete representation', async () => {
    const response = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Release plan', content: 'Write the announcement.', category: 'Work' }),
    });
    assert.equal(response.status, 201);
    createdNote = await json(response);
    assert.equal(createdNote.title, 'Release plan');
    assert.equal(createdNote.content, 'Write the announcement.');
    assert.equal(createdNote.category, 'Work');
    assert.equal(createdNote.pinned, false);
    assert.ok(createdNote.id);
    assert.ok(Number.isFinite(Date.parse(createdNote.createdAt)));
    assert.equal(createdNote.createdAt, createdNote.updatedAt);
  });

  it('uses defaults when creating a note without optional fields', async () => {
    const response = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 201);
    defaultNote = await json(response);
    assert.equal(defaultNote.title, '');
    assert.equal(defaultNote.content, '');
    assert.equal(defaultNote.category, 'Personal');
    assert.equal(defaultNote.pinned, false);
  });

  it('rejects invalid create payloads and categories', async () => {
    const invalidPayloads = [
      JSON.stringify({ title: 23 }),
      JSON.stringify({ content: false }),
      JSON.stringify({ category: 'Travel' }),
      JSON.stringify({ extra: true }),
      JSON.stringify(null),
      JSON.stringify(['not', 'an', 'object']),
    ];
    for (const body of invalidPayloads) {
      const response = await fetch(`${baseUrl}/api/notes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });
      assert.equal(response.status, 400, `Expected invalid create payload to be rejected: ${body}`);
      assert.ok((await json(response)).error);
    }
  });

  it('lists notes and searches title and content case-insensitively', async () => {
    const allResponse = await fetch(`${baseUrl}/api/notes`);
    assert.equal(allResponse.status, 200);
    assert.equal((await json(allResponse)).length, 2);

    const response = await fetch(`${baseUrl}/api/notes?q=%20ANNOUNCEMENT%20`);
    assert.equal(response.status, 200);
    const results = await json(response);
    assert.equal(results.length, 1);
    assert.equal(results[0].id, createdNote.id);
  });

  it('updates note fields and its updated timestamp', async () => {
    const response = await fetch(`${baseUrl}/api/notes/${createdNote.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Launch plan', content: 'Share the update.', category: 'Ideas', pinned: true }),
    });
    assert.equal(response.status, 200);
    const updated = await json(response);
    assert.equal(updated.title, 'Launch plan');
    assert.equal(updated.content, 'Share the update.');
    assert.equal(updated.category, 'Ideas');
    assert.equal(updated.pinned, true);
    assert.ok(Date.parse(updated.updatedAt) >= Date.parse(createdNote.updatedAt));
    createdNote = updated;
  });

  it('rejects empty, unknown, and incorrectly typed update fields', async () => {
    const invalidPayloads = [
      '{}',
      JSON.stringify({ unknown: 'field' }),
      JSON.stringify({ title: null }),
      JSON.stringify({ content: 12 }),
      JSON.stringify({ category: 'Travel' }),
      JSON.stringify({ pinned: 'true' }),
      JSON.stringify(['not', 'an', 'object']),
    ];
    for (const body of invalidPayloads) {
      const response = await fetch(`${baseUrl}/api/notes/${createdNote.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body,
      });
      assert.equal(response.status, 400, `Expected invalid update payload to be rejected: ${body}`);
      assert.ok((await json(response)).error);
    }
  });

  it('returns 404 when updating an unknown note', async () => {
    const response = await fetch(`${baseUrl}/api/notes/unknown-note`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Missing' }),
    });
    assert.equal(response.status, 404);
    assert.deepEqual(await json(response), { error: 'Note not found.' });
  });

  it('returns a client error for malformed JSON', async () => {
    const response = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await json(response), { error: 'Request body must be valid JSON.' });
  });

  it('rejects request bodies larger than the configured limit', async () => {
    const response = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'x'.repeat(110_000) }),
    });
    assert.equal(response.status, 413);
    assert.deepEqual(await json(response), { error: 'Request body exceeds the 100kb limit.' });
  });

  it('persists notes after the API restarts', async () => {
    await stopServer();
    await startServer();
    const response = await fetch(`${baseUrl}/api/notes`);
    assert.equal(response.status, 200);
    const notes = await json(response);
    assert.equal(notes.length, 2);
    assert.equal(notes.find((note) => note.id === createdNote.id).title, 'Launch plan');
    assert.ok(notes.some((note) => note.id === defaultNote.id));
  });

  it('deletes an existing note and returns an empty response', async () => {
    const response = await fetch(`${baseUrl}/api/notes/${createdNote.id}`, { method: 'DELETE' });
    assert.equal(response.status, 204);
    assert.equal(await response.text(), '');

    const listResponse = await fetch(`${baseUrl}/api/notes`);
    assert.deepEqual(await json(listResponse), [defaultNote]);
  });

  it('returns 404 when deleting an unknown note', async () => {
    const response = await fetch(`${baseUrl}/api/notes/unknown-note`, { method: 'DELETE' });
    assert.equal(response.status, 404);
    assert.deepEqual(await json(response), { error: 'Note not found.' });
  });
});
