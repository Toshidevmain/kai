const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Serve static assets (css, js, images) from /public
app.use(express.static(path.join(__dirname, 'public')));

// Dynamic API: the story's chapters are read from disk on every request,
// so editing data/chapters.json updates the live site with no rebuild step.
app.get('/api/chapters', (req, res) => {
  const dataPath = path.join(__dirname, 'data', 'chapters.json');
  fs.readFile(dataPath, 'utf8', (err, raw) => {
    if (err) {
      console.error('Failed to read chapters.json:', err);
      return res.status(500).json({ error: 'Could not load the story right now.' });
    }
    res.type('application/json').send(raw);
  });
});

// Single chapter lookup, e.g. /api/chapters/3
app.get('/api/chapters/:n', (req, res) => {
  const dataPath = path.join(__dirname, 'data', 'chapters.json');
  fs.readFile(dataPath, 'utf8', (err, raw) => {
    if (err) return res.status(500).json({ error: 'Could not load the story right now.' });
    const chapters = JSON.parse(raw);
    const n = parseInt(req.params.n, 10);
    const chapter = chapters.find((c) => c.n === n);
    if (!chapter) return res.status(404).json({ error: 'Chapter not found.' });
    res.json(chapter);
  });
});

// Every other route hands back the single-page app; its own router
// (public/js/app.js) decides, from the URL hash, what to show.
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`KAIII is live at http://localhost:${PORT}`);
});
