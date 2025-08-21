require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const cloudinary = require('cloudinary').v2;
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');

const app = express();
const PORT = process.env.PORT || 3000;
const USERS_FILE = path.join(__dirname, 'users.json');

// Cloudinary configuration
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Multer + Cloudinary storage setup
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'cloudalbum',
    allowed_formats: ['jpg', 'jpeg', 'png'],
  }
});
const upload = multer({ storage: storage });

// Middleware setup
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'default_secret_key',
  resave: false,
  saveUninitialized: true,
}));

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Load users from JSON file
function loadUsers() {
  if (!fs.existsSync(USERS_FILE)) return [];
  const data = fs.readFileSync(USERS_FILE);
  return JSON.parse(data);
}

// Redirect to signup if no users exist
app.use((req, res, next) => {
  const users = loadUsers();
  const allowedPaths = ['/index', '/login', '/logout', '/index.html', '/login.html'];
  const allowedExtensions = ['.css', '.js', '.png', '.jpg', '.jpeg', '.svg'];

  if (
    allowedPaths.includes(req.path) ||
    allowedExtensions.some(ext => req.path.endsWith(ext))
  ) return next();

  if (users.length === 0 && req.path !== '/index.html') {
    return res.redirect('/index.html');
  }
  next();
});
// Signup route (from index.html form)
app.post('/index', (req, res) => {
  const { email, password } = req.body;
  const users = loadUsers();

  if (users.find(u => u.email === email)) {
    return res.send('⚠️ User already exists. <a href="/login.html">Login here</a>');
  }

  const hashedPassword = bcrypt.hashSync(password, 10);
  users.push({ email, password: hashedPassword });

  try {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
    console.log(`✅ User ${email} registered.`);
    res.send('✅ Signup successful! <a href="/login.html">Login here</a>');
  } catch (err) {
    console.error('❌ Error writing users.json:', err);
    res.status(500).send('Internal server error. Please try again.');
  }
});

// Login route
app.post('/login', (req, res) => {
  const { email, password } = req.body;
  const users = loadUsers();
  const user = users.find(u => u.email === email);

  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.send('❌ Invalid email or password. <a href="/login.html">Try again</a>');
  }

  req.session.user = email;
  console.log(`🔐 Logged in as ${email}`);
  res.redirect('/main');
});

// Auth middleware for protected routes
function authMiddleware(req, res, next) {
  if (req.session.user) return next();
  res.redirect('/login.html');
}

// Upload route UI
app.get('/upload', authMiddleware, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'upload.html'));
});

// Store uploaded photos in memory (temporary, can later use DB)
let uploadedPhotos = [];

app.post('/upload', authMiddleware, upload.array('photos', 10), (req, res) => {
  if (!req.files || req.files.length === 0) {
    return res.status(400).send('No files uploaded.');
  }

  const newPhotos = req.files.map(file => ({
    url: file.path,
    title: file.originalname || 'Untitled Album'
  }));

  uploadedPhotos = uploadedPhotos.concat(newPhotos);
  res.redirect('/main');
});

// Main gallery page
app.get('/main', authMiddleware, (req, res) => {
  res.render('main', { albums: uploadedPhotos });
});

// Logout route
app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login.html');
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});