const express = require('express');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const dataFile = process.env.NOTES_FILE || path.join(__dirname, 'data', 'notes.json');
const categories = new Set(['Personal', 'Work', 'Ideas']);
let notes = [];
let writeQueue = Promise.resolve();

app.use(express.json({ limit: '100kb' }));

async function loadNotes() {
  try {
    const stored = JSON.parse(await fs.readFile(dataFile, 'utf8'));
    if (!Array.isArray(stored)) {
      throw new Error('Notes data must be a JSON array.');
    }
    notes = stored;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    await fs.writeFile(dataFile, '[]\n', 'utf8');
    notes = [];
  }
}

function persistNotes() {
  writeQueue = writeQueue.catch(() => {}).then(async () => {
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    const temporaryFile = `${dataFile}.tmp`;
    await fs.writeFile(temporaryFile, `${JSON.stringify(notes, null, 2)}\n`, 'utf8');
    await fs.rename(temporaryFile, dataFile);
  });
  return writeQueue;
}

app.use(async (req, res, next) => {
  await loadPromise;
  next();
});

app.get('/api', (req, res) => {
  res.json({ message: 'Notes API is working.', status: 'success' });
});

app.get('/api/notes', (req, res) => {
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const result = search
    ? notes.filter((note) => `${note.title} ${note.content}`.toLowerCase().includes(search))
    : notes;
  res.json(result);
});

app.post('/api/notes', async (req, res) => {
  const { title = '', content = '', category = 'Personal' } = req.body ?? {};
  if (typeof title !== 'string' || typeof content !== 'string' || !categories.has(category)) {
    return res.status(400).json({ error: 'Title and content must be text, and category must be valid.' });
  }

  const now = new Date().toISOString();
  const note = {
    id: randomUUID(),
    title,
    content,
    category,
    pinned: false,
    createdAt: now,
    updatedAt: now,
  };
  notes.unshift(note);
  await persistNotes();
  res.status(201).json(note);
});

app.patch('/api/notes/:id', async (req, res) => {
  const note = notes.find((item) => item.id === req.params.id);
  if (!note) return res.status(404).json({ error: 'Note not found.' });

  const allowedFields = ['title', 'content', 'category', 'pinned'];
  const changes = req.body ?? {};
  if (Object.keys(changes).length === 0 || Object.keys(changes).some((key) => !allowedFields.includes(key))) {
    return res.status(400).json({ error: 'Provide one or more valid note fields to update.' });
  }
  if (
    ('title' in changes && typeof changes.title !== 'string')
    || ('content' in changes && typeof changes.content !== 'string')
    || ('category' in changes && !categories.has(changes.category))
    || ('pinned' in changes && typeof changes.pinned !== 'boolean')
  ) {
    return res.status(400).json({ error: 'Invalid note fields.' });
  }

  Object.assign(note, changes, { updatedAt: new Date().toISOString() });
  await persistNotes();
  res.json(note);
});

app.delete('/api/notes/:id', async (req, res) => {
  const index = notes.findIndex((item) => item.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'Note not found.' });

  notes.splice(index, 1);
  await persistNotes();
  res.status(204).end();
});

app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  res.status(500).json({ error: 'The request could not be completed.' });
});

const loadPromise = loadNotes();
loadPromise.catch((error) => {
  console.error('Unable to load notes:', error);
  process.exitCode = 1;
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Notes API listening on port ${PORT}`);
});
