// DOM Elements
const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const imageList = document.getElementById('imageList');
const emptyState = document.getElementById('emptyState');
const actions = document.getElementById('actions');
const clearBtn = document.getElementById('clearBtn');
const downloadAllBtn = document.getElementById('downloadAllBtn');
const toast = document.getElementById('toast');
const qualitySlider = document.getElementById('qualitySlider');
const qualityValue = document.getElementById('qualityValue');
const qualityBtns = document.querySelectorAll('.quality-btn');

// State
let currentQuality = 70;
let processedImages = [];
let isDragging = false;

// Initialize
function init() {
  setupEventListeners();
  updateEmptyState();
}

// Event Listeners
function setupEventListeners() {
  // Upload area events
  uploadArea.addEventListener('click', () => fileInput.click());
  uploadArea.addEventListener('dragover', handleDragOver);
  uploadArea.addEventListener('dragleave', handleDragLeave);
  uploadArea.addEventListener('drop', handleDrop);
  fileInput.addEventListener('change', handleFileSelect);

  // Quality controls
  qualityBtns.forEach(btn => {
    btn.addEventListener('click', () => selectQuality(parseInt(btn.dataset.quality)));
  });
  qualitySlider.addEventListener('input', handleSliderChange);

  // Action buttons
  clearBtn.addEventListener('click', clearAll);
  downloadAllBtn.addEventListener('click', downloadAllAsZip);
}

// Drag and Drop Handlers
function handleDragOver(e) {
  e.preventDefault();
  e.stopPropagation();
  isDragging = true;
  uploadArea.classList.add('drag-over');
}

function handleDragLeave(e) {
  e.preventDefault();
  e.stopPropagation();
  isDragging = false;
  uploadArea.classList.remove('drag-over');
}

function handleDrop(e) {
  e.preventDefault();
  e.stopPropagation();
  isDragging = false;
  uploadArea.classList.remove('drag-over');

  const files = Array.from(e.dataTransfer.files).filter(file =>
    file.type.startsWith('image/')
  );

  if (files.length > 0) {
    processFiles(files);
  } else {
    showToast('请上传图片文件 (JPG, PNG, WebP)', 'error');
  }
}

function handleFileSelect(e) {
  const files = Array.from(e.target.files);
  if (files.length > 0) {
    processFiles(files);
  }
  fileInput.value = '';
}

// Quality Selection
function selectQuality(quality) {
  currentQuality = quality;
  qualitySlider.value = quality;
  qualityValue.textContent = quality;

  qualityBtns.forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.quality) === quality);
  });
}

function handleSliderChange(e) {
  currentQuality = parseInt(e.target.value);
  qualityValue.textContent = currentQuality;

  qualityBtns.forEach(btn => {
    btn.classList.remove('active');
  });
}

// File Processing
async function processFiles(files) {
  const maxFiles = 10 - processedImages.length;

  if (files.length > maxFiles) {
    showToast(`最多只能添加 ${maxFiles} 张图片`, 'error');
    files = files.slice(0, maxFiles);
  }

  // Validate files
  for (const file of files) {
    if (file.size > 10 * 1024 * 1024) {
      showToast(`文件 "${file.name}" 超过 10MB 限制`, 'error');
      continue;
    }

    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      showToast(`文件 "${file.name}" 格式不支持`, 'error');
      continue;
    }

    // Add to processed images
    const id = Date.now() + Math.random().toString(36).substr(2, 9);
    const imageData = {
      id,
      originalFile: file,
      originalName: file.name,
      originalSize: file.size,
      status: 'processing',
      preview: URL.createObjectURL(file)
    };

    processedImages.push(imageData);
    renderImageCard(imageData);
    compressImage(imageData);
  }

  updateEmptyState();
  updateActionsVisibility();
}

async function compressImage(imageData) {
  const formData = new FormData();
  formData.append('image', imageData.originalFile);
  formData.append('quality', currentQuality);

  try {
    const response = await fetch('/api/compress', {
      method: 'POST',
      body: formData
    });

    const result = await response.json();

    if (result.success) {
      imageData.status = 'success';
      imageData.compressedSize = result.compressedSize;
      imageData.compressionRatio = result.compressionRatio;
      imageData.downloadUrl = result.downloadUrl;
      imageData.filename = result.filename;
      imageData.format = result.format;
      imageData.dimensions = result.dimensions;
    } else {
      imageData.status = 'error';
      imageData.error = result.error;
    }

    updateImageCard(imageData);

  } catch (error) {
    imageData.status = 'error';
    imageData.error = '网络错误，请重试';
    updateImageCard(imageData);
    showToast('压缩失败: ' + error.message, 'error');
  }
}

// Rendering
function renderImageCard(imageData) {
  const card = document.createElement('div');
  card.className = 'image-card';
  card.id = `card-${imageData.id}`;

  card.innerHTML = `
    <button class="remove-btn" onclick="removeImage('${imageData.id}')">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <line x1="18" y1="6" x2="6" y2="18"/>
        <line x1="6" y1="6" x2="18" y2="18"/>
      </svg>
    </button>
    <div class="card-preview">
      <div class="preview-item">
        <span class="preview-label">原始图片</span>
        <img src="${imageData.preview}" alt="Original" class="preview-image" id="preview-${imageData.id}">
        <div class="preview-info">
          <div class="info-row">
            <span class="label">大小</span>
            <span class="value" id="orig-size-${imageData.id}">${formatFileSize(imageData.originalSize)}</span>
          </div>
          <div class="info-row">
            <span class="label">格式</span>
            <span class="value" id="orig-format-${imageData.id}">${imageData.originalFile.type.split('/')[1].toUpperCase()}</span>
          </div>
        </div>
      </div>
      <div class="preview-item" id="compressed-${imageData.id}">
        <span class="preview-label">压缩后</span>
        <div class="preview-image" style="display: flex; align-items: center; justify-content: center; background: #f1f5f9;">
          <span class="status-badge processing" id="status-${imageData.id}">处理中...</span>
        </div>
      </div>
    </div>
    <div class="card-actions">
      <button class="btn btn-secondary" onclick="downloadImage('${imageData.id}')" id="download-btn-${imageData.id}" disabled>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        下载
      </button>
    </div>
  `;

  imageList.appendChild(card);
}

function updateImageCard(imageData) {
  const card = document.getElementById(`card-${imageData.id}`);
  if (!card) return;

  if (imageData.status === 'success') {
    const compressedContainer = document.getElementById(`compressed-${imageData.id}`);
    const statusBadge = document.getElementById(`status-${imageData.id}`);
    const downloadBtn = document.getElementById(`download-btn-${imageData.id}`);

    compressedContainer.innerHTML = `
      <span class="preview-label">压缩后</span>
      <img src="${imageData.downloadUrl}" alt="Compressed" class="preview-image">
      <div class="preview-info">
        <div class="info-row">
          <span class="label">大小</span>
          <span class="value" id="comp-size-${imageData.id}">${formatFileSize(imageData.compressedSize)}</span>
        </div>
        <div class="info-row highlight">
          <span class="label">节省</span>
          <span class="value">${imageData.compressionRatio}%</span>
        </div>
      </div>
    `;

    downloadBtn.disabled = false;
  } else if (imageData.status === 'error') {
    const statusBadge = document.getElementById(`status-${imageData.id}`);
    statusBadge.className = 'status-badge error';
    statusBadge.textContent = imageData.error || '压缩失败';
  }

  updateActionsVisibility();
}

function updateEmptyState() {
  emptyState.classList.toggle('hidden', processedImages.length > 0);
}

function updateActionsVisibility() {
  actions.hidden = processedImages.length === 0;
}

// Actions
function removeImage(id) {
  const index = processedImages.findIndex(img => img.id === id);
  if (index > -1) {
    const imageData = processedImages[index];
    URL.revokeObjectURL(imageData.preview);
    processedImages.splice(index, 1);
  }

  const card = document.getElementById(`card-${id}`);
  if (card) {
    card.remove();
  }

  updateEmptyState();
  updateActionsVisibility();
}

function clearAll() {
  processedImages.forEach(img => {
    URL.revokeObjectURL(img.preview);
  });
  processedImages = [];

  const cards = imageList.querySelectorAll('.image-card');
  cards.forEach(card => card.remove());

  updateEmptyState();
  updateActionsVisibility();
  showToast('已清空所有图片', 'success');
}

function downloadImage(id) {
  const imageData = processedImages.find(img => img.id === id);
  if (!imageData || !imageData.downloadUrl) return;

  const link = document.createElement('a');
  link.href = imageData.downloadUrl;
  link.download = `compressed_${imageData.originalName.split('.')[0]}.${imageData.format}`;
  link.click();
}

async function downloadAllAsZip() {
  const completedImages = processedImages.filter(img => img.status === 'success');

  if (completedImages.length === 0) {
    showToast('没有可下载的图片', 'error');
    return;
  }

  downloadAllBtn.disabled = true;
  downloadAllBtn.innerHTML = '<span class="spinner"></span> 打包中...';

  try {
    const files = completedImages.map(img => ({
      filename: img.filename,
      originalName: img.originalName
    }));

    const response = await fetch('/api/download/zip', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ files })
    });

    if (!response.ok) throw new Error('创建压缩包失败');

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `compressed_images_${Date.now()}.zip`;
    link.click();
    URL.revokeObjectURL(url);

    showToast(`成功打包 ${completedImages.length} 张图片`, 'success');

  } catch (error) {
    showToast('打包失败: ' + error.message, 'error');
  } finally {
    downloadAllBtn.disabled = false;
    downloadAllBtn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
        <polyline points="7 10 12 15 17 10"/>
        <line x1="12" y1="15" x2="12" y2="3"/>
      </svg>
      下载全部 (ZIP)
    `;
  }
}

// Toast Notification
function showToast(message, type = 'info') {
  toast.querySelector('.toast-message').textContent = message;
  toast.className = `toast ${type}`;
  toast.hidden = false;

  setTimeout(() => {
    toast.hidden = true;
  }, 3000);
}

// Utility Functions
function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', init);
