const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs-extra');
const { v4: uuidv4 } = require('uuid');
const mime = require('mime-types');
const archiver = require('archiver');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Ensure directories exist
fs.ensureDirSync(path.join(__dirname, 'uploads'));
fs.ensureDirSync(path.join(__dirname, 'data'));

// Data files
const DATA_FILE = path.join(__dirname, 'data', 'portfolio.json');
const NOTES_FILE = path.join(__dirname, 'data', 'notes.json');
const FILES_META = path.join(__dirname, 'data', 'files.json');

// Initialize data files
const initData = (file, defaultVal) => {
  if (!fs.existsSync(file)) fs.writeJsonSync(file, defaultVal, { spaces: 2 });
};

initData(DATA_FILE, {
  name: "Миний нэр",
  title: "Хөгжүүлэгч & Бүтээгч",
  bio: "Энд өөрийнхөө тухай бичнэ үү...",
  email: "email@example.com",
  github: "https://github.com",
  linkedin: "https://linkedin.com",
  skills: ["JavaScript", "Python", "React", "Node.js"],
  projects: [],
  experience: []
});
initData(NOTES_FILE, []);
initData(FILES_META, []);

// Multer storage config
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const folder = req.body.folder || 'general';
    const dir = path.join(__dirname, 'uploads', folder);
    fs.ensureDirSync(dir);
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${uuidv4().slice(0,8)}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
});

// ==================== PORTFOLIO API ====================

app.get('/api/portfolio', (req, res) => {
  const data = fs.readJsonSync(DATA_FILE);
  res.json(data);
});

app.put('/api/portfolio', (req, res) => {
  const current = fs.readJsonSync(DATA_FILE);
  const updated = { ...current, ...req.body };
  fs.writeJsonSync(DATA_FILE, updated, { spaces: 2 });
  res.json({ success: true, data: updated });
});

// Projects CRUD
app.post('/api/projects', (req, res) => {
  const data = fs.readJsonSync(DATA_FILE);
  const project = { id: uuidv4(), ...req.body, createdAt: new Date().toISOString() };
  data.projects.push(project);
  fs.writeJsonSync(DATA_FILE, data, { spaces: 2 });
  res.json(project);
});

app.put('/api/projects/:id', (req, res) => {
  const data = fs.readJsonSync(DATA_FILE);
  const idx = data.projects.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  data.projects[idx] = { ...data.projects[idx], ...req.body };
  fs.writeJsonSync(DATA_FILE, data, { spaces: 2 });
  res.json(data.projects[idx]);
});

app.delete('/api/projects/:id', (req, res) => {
  const data = fs.readJsonSync(DATA_FILE);
  data.projects = data.projects.filter(p => p.id !== req.params.id);
  fs.writeJsonSync(DATA_FILE, data, { spaces: 2 });
  res.json({ success: true });
});

// ==================== NOTES API ====================

app.get('/api/notes', (req, res) => {
  const notes = fs.readJsonSync(NOTES_FILE);
  res.json(notes);
});

app.post('/api/notes', (req, res) => {
  const notes = fs.readJsonSync(NOTES_FILE);
  const note = {
    id: uuidv4(),
    title: req.body.title || 'Untitled',
    content: req.body.content || '',
    color: req.body.color || '#ffffff',
    pinned: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  notes.unshift(note);
  fs.writeJsonSync(NOTES_FILE, notes, { spaces: 2 });
  res.json(note);
});

app.put('/api/notes/:id', (req, res) => {
  const notes = fs.readJsonSync(NOTES_FILE);
  const idx = notes.findIndex(n => n.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  notes[idx] = { ...notes[idx], ...req.body, updatedAt: new Date().toISOString() };
  fs.writeJsonSync(NOTES_FILE, notes, { spaces: 2 });
  res.json(notes[idx]);
});

app.delete('/api/notes/:id', (req, res) => {
  let notes = fs.readJsonSync(NOTES_FILE);
  notes = notes.filter(n => n.id !== req.params.id);
  fs.writeJsonSync(NOTES_FILE, notes, { spaces: 2 });
  res.json({ success: true });
});

// ==================== FILES API ====================

app.post('/api/files/upload', upload.array('files', 20), (req, res) => {
  const meta = fs.readJsonSync(FILES_META);
  const folder = req.body.folder || 'general';
  const uploaded = req.files.map(f => {
    const entry = {
      id: uuidv4(),
      originalName: f.originalname,
      filename: f.filename,
      folder,
      size: f.size,
      mimetype: f.mimetype,
      path: `/uploads/${folder}/${f.filename}`,
      uploadedAt: new Date().toISOString(),
      tags: req.body.tags ? req.body.tags.split(',').map(t => t.trim()) : [],
      description: req.body.description || ''
    };
    meta.push(entry);
    return entry;
  });
  fs.writeJsonSync(FILES_META, meta, { spaces: 2 });
  res.json(uploaded);
});

app.get('/api/files', (req, res) => {
  const meta = fs.readJsonSync(FILES_META);
  const { folder, search, type } = req.query;
  let files = meta;
  if (folder) files = files.filter(f => f.folder === folder);
  if (search) files = files.filter(f =>
    f.originalName.toLowerCase().includes(search.toLowerCase()) ||
    (f.description && f.description.toLowerCase().includes(search.toLowerCase())) ||
    (f.tags && f.tags.some(t => t.toLowerCase().includes(search.toLowerCase())))
  );
  if (type) {
    const typeMap = { image: 'image/', video: 'video/', audio: 'audio/', doc: 'application/' };
    if (typeMap[type]) files = files.filter(f => f.mimetype.startsWith(typeMap[type]));
  }
  res.json(files.reverse());
});

app.get('/api/files/folders', (req, res) => {
  const meta = fs.readJsonSync(FILES_META);
  const folders = [...new Set(meta.map(f => f.folder))];
  const folderStats = folders.map(name => ({
    name,
    count: meta.filter(f => f.folder === name).length,
    size: meta.filter(f => f.folder === name).reduce((sum, f) => sum + f.size, 0)
  }));
  res.json(folderStats);
});

app.delete('/api/files/:id', (req, res) => {
  let meta = fs.readJsonSync(FILES_META);
  const file = meta.find(f => f.id === req.params.id);
  if (!file) return res.status(404).json({ error: 'Not found' });
  const filePath = path.join(__dirname, 'uploads', file.folder, file.filename);
  if (fs.existsSync(filePath)) fs.removeSync(filePath);
  meta = meta.filter(f => f.id !== req.params.id);
  fs.writeJsonSync(FILES_META, meta, { spaces: 2 });
  res.json({ success: true });
});

app.put('/api/files/:id', (req, res) => {
  const meta = fs.readJsonSync(FILES_META);
  const idx = meta.findIndex(f => f.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  meta[idx] = { ...meta[idx], ...req.body };
  fs.writeJsonSync(FILES_META, meta, { spaces: 2 });
  res.json(meta[idx]);
});

// Download as ZIP
app.post('/api/files/download-zip', (req, res) => {
  const { ids } = req.body;
  const meta = fs.readJsonSync(FILES_META);
  const toZip = meta.filter(f => ids.includes(f.id));
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename=files.zip');
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.pipe(res);
  toZip.forEach(f => {
    const p = path.join(__dirname, 'uploads', f.folder, f.filename);
    if (fs.existsSync(p)) archive.file(p, { name: f.originalName });
  });
  archive.finalize();
});

// Stats
app.get('/api/stats', (req, res) => {
  const meta = fs.readJsonSync(FILES_META);
  const notes = fs.readJsonSync(NOTES_FILE);
  const portfolio = fs.readJsonSync(DATA_FILE);
  res.json({
    totalFiles: meta.length,
    totalSize: meta.reduce((s, f) => s + f.size, 0),
    totalNotes: notes.length,
    totalProjects: portfolio.projects.length,
    folders: [...new Set(meta.map(f => f.folder))].length
  });
});

// Serve frontend for all routes
app.get('/{*path}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});
