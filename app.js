import { Book } from './book.js';

const MAX_IMAGES = 8;
let images = []; // { file, url, img }
let book = null;

// DOM
const uploadScreen = document.getElementById('upload-screen');
const viewerScreen = document.getElementById('viewer-screen');
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const thumbGrid = document.getElementById('thumb-grid');
const counter = document.getElementById('counter');
const viewBtn = document.getElementById('view-btn');
const prevBtn = document.getElementById('prev-btn');
const nextBtn = document.getElementById('next-btn');
const pageIndicator = document.getElementById('page-indicator');
const backBtn = document.getElementById('back-btn');
const canvas = document.getElementById('book-canvas');

// Upload handling
dropZone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', (e) => addFiles(e.target.files));

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  addFiles(e.dataTransfer.files);
});

function addFiles(fileList) {
  const remaining = MAX_IMAGES - images.length;
  const toAdd = Array.from(fileList)
    .filter(f => f.type.startsWith('image/'))
    .slice(0, remaining);

  for (const file of toAdd) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    images.push({ file, url, img });
  }

  updateUI();
  fileInput.value = '';
}

function removeImage(index) {
  URL.revokeObjectURL(images[index].url);
  images.splice(index, 1);
  updateUI();
}

function updateUI() {
  // Counter
  counter.textContent = `${images.length} / ${MAX_IMAGES} images`;
  viewBtn.disabled = images.length !== MAX_IMAGES;

  // Hide drop zone when full
  dropZone.style.display = images.length >= MAX_IMAGES ? 'none' : '';

  // Thumbnails
  thumbGrid.innerHTML = '';
  const labels = ['Cover', 'Pg 2', 'Pg 3', 'Pg 4', 'Pg 5', 'Pg 6', 'Pg 7', 'Back'];
  images.forEach((item, i) => {
    const div = document.createElement('div');
    div.className = 'thumb';

    const img = document.createElement('img');
    img.src = item.url;

    const removeBtn = document.createElement('button');
    removeBtn.className = 'remove-btn';
    removeBtn.textContent = '✕';
    removeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeImage(i);
    });

    const label = document.createElement('span');
    label.className = 'page-label';
    label.textContent = labels[i];

    div.append(img, removeBtn, label);
    thumbGrid.appendChild(div);
  });
}

// View button
viewBtn.addEventListener('click', () => {
  if (images.length !== MAX_IMAGES) return;

  // Wait for all images to load
  const allLoaded = images.every(item => item.img.complete);
  if (allLoaded) {
    enterViewer();
  } else {
    Promise.all(images.map(item => new Promise(r => {
      if (item.img.complete) return r();
      item.img.onload = r;
      item.img.onerror = r;
    }))).then(enterViewer);
  }
});

function enterViewer() {
  uploadScreen.classList.add('hidden');
  viewerScreen.classList.remove('hidden');

  book = new Book(canvas);
  book.onFlip = () => setTimeout(updateControls, 50);
  book.loadImages(images.map(item => item.img));
  updateControls();
}

function exitViewer() {
  viewerScreen.classList.add('hidden');
  uploadScreen.classList.remove('hidden');
  if (book) {
    book.dispose();
    book = null;
  }
}

// Navigation
prevBtn.addEventListener('click', () => {
  if (book?.flipBackward()) {
    setTimeout(updateControls, 50);
  }
});

nextBtn.addEventListener('click', () => {
  if (book?.flipForward()) {
    setTimeout(updateControls, 50);
  }
});

backBtn.addEventListener('click', exitViewer);

document.addEventListener('keydown', (e) => {
  if (!book) return;
  if (e.key === 'ArrowRight' || e.key === ' ') {
    e.preventDefault();
    if (book.flipForward()) setTimeout(updateControls, 50);
  } else if (e.key === 'ArrowLeft') {
    if (book.flipBackward()) setTimeout(updateControls, 50);
  } else if (e.key === 'Escape') {
    exitViewer();
  }
});

function updateControls() {
  if (!book) return;
  pageIndicator.textContent = book.pageState;
  prevBtn.style.visibility = book.canFlipBackward ? 'visible' : 'hidden';
  nextBtn.style.visibility = book.canFlipForward ? 'visible' : 'hidden';
}
