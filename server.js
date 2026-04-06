const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const archiver = require('archiver');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;

// Ensure temp directory exists
const TEMP_DIR = path.join(__dirname, 'temp');
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('不支持的图片格式。仅支持 JPG、PNG、WebP。'), false);
    }
  }
});

// Serve static files
app.use(express.static('public'));
app.use('/temp', express.static(TEMP_DIR));

// API: Get supported formats
app.get('/api/formats', (req, res) => {
  res.json({
    formats: ['jpg', 'png', 'webp'],
    maxSize: '10MB'
  });
});

// API: Compress single image
app.post('/api/compress', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '请上传图片文件' });
    }

    const quality = parseInt(req.body.quality) || 70;
    const originalSize = req.file.size;
    const originalName = req.file.originalname;
    const mimetype = req.file.mimetype;

    // Determine output format
    let outputFormat = 'jpeg';
    if (mimetype === 'image/png') outputFormat = 'png';
    if (mimetype === 'image/webp') outputFormat = 'webp';

    // Get original dimensions
    const metadata = await sharp(req.file.buffer).metadata();

    // Compress image
    let sharpInstance = sharp(req.file.buffer);

    // Convert to optimal format
    if (outputFormat === 'jpeg') {
      sharpInstance = sharpInstance.jpeg({ quality, mozjpeg: true });
    } else if (outputFormat === 'png') {
      sharpInstance = sharpInstance.png({ quality, compressionLevel: 9 });
    } else if (outputFormat === 'webp') {
      sharpInstance = sharpInstance.webp({ quality });
    }

    const compressedBuffer = await sharpInstance.toBuffer();
    const compressedSize = compressedBuffer.length;

    // Generate unique filename
    const outputFilename = `compressed_${Date.now()}_${path.basename(originalName, path.extname(originalName))}.${outputFormat}`;
    const outputPath = path.join(TEMP_DIR, outputFilename);

    // Save compressed file temporarily
    await fs.promises.writeFile(outputPath, compressedBuffer);

    // Calculate compression ratio
    const compressionRatio = ((1 - compressedSize / originalSize) * 100).toFixed(1);

    res.json({
      success: true,
      originalSize,
      compressedSize,
      originalName,
      format: outputFormat,
      dimensions: {
        width: metadata.width,
        height: metadata.height
      },
      compressionRatio,
      downloadUrl: `/temp/${outputFilename}`,
      filename: outputFilename
    });

  } catch (error) {
    console.error('Compression error:', error);
    res.status(500).json({ error: '图片压缩失败: ' + error.message });
  }
});

// API: Batch compress
app.post('/api/compress/batch', upload.array('images', 10), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: '请上传至少一张图片' });
    }

    const quality = parseInt(req.body.quality) || 70;
    const results = [];

    for (const file of req.files) {
      try {
        const originalSize = file.size;
        const originalName = file.originalname;
        const mimetype = file.mimetype;

        let outputFormat = 'jpeg';
        if (mimetype === 'image/png') outputFormat = 'png';
        if (mimetype === 'image/webp') outputFormat = 'webp';

        const metadata = await sharp(file.buffer).metadata();

        let sharpInstance = sharp(file.buffer);

        if (outputFormat === 'jpeg') {
          sharpInstance = sharpInstance.jpeg({ quality, mozjpeg: true });
        } else if (outputFormat === 'png') {
          sharpInstance = sharpInstance.png({ quality, compressionLevel: 9 });
        } else if (outputFormat === 'webp') {
          sharpInstance = sharpInstance.webp({ quality });
        }

        const compressedBuffer = await sharpInstance.toBuffer();
        const compressedSize = compressedBuffer.length;

        const outputFilename = `compressed_${Date.now()}_${Math.random().toString(36).substr(2, 9)}_${path.basename(originalName, path.extname(originalName))}.${outputFormat}`;
        const outputPath = path.join(TEMP_DIR, outputFilename);

        await fs.promises.writeFile(outputPath, compressedBuffer);

        const compressionRatio = ((1 - compressedSize / originalSize) * 100).toFixed(1);

        results.push({
          success: true,
          originalSize,
          compressedSize,
          originalName,
          format: outputFormat,
          dimensions: {
            width: metadata.width,
            height: metadata.height
          },
          compressionRatio,
          downloadUrl: `/temp/${outputFilename}`,
          filename: outputFilename
        });
      } catch (err) {
        results.push({
          success: false,
          originalName: file.originalname,
          error: err.message
        });
      }
    }

    res.json({
      success: true,
      results
    });

  } catch (error) {
    console.error('Batch compression error:', error);
    res.status(500).json({ error: '批量压缩失败: ' + error.message });
  }
});

// API: Download all as ZIP
app.post('/api/download/zip', express.json(), async (req, res) => {
  try {
    const { files } = req.body;

    if (!files || !Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: '没有文件可供下载' });
    }

    const archive = archiver('zip', { zlib: { level: 9 } });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename=compressed_images.zip');

    archive.pipe(res);

    for (const file of files) {
      const filePath = path.join(TEMP_DIR, file.filename);
      if (fs.existsSync(filePath)) {
        archive.file(filePath, { name: file.filename });
      }
    }

    archive.finalize();

  } catch (error) {
    console.error('ZIP creation error:', error);
    res.status(500).json({ error: '创建压缩包失败: ' + error.message });
  }
});

// API: Clean temp files (older than 1 hour)
app.post('/api/clean', async (req, res) => {
  try {
    const files = await fs.promises.readdir(TEMP_DIR);
    const oneHourAgo = Date.now() - 60 * 60 * 1000;

    let cleaned = 0;
    for (const file of files) {
      const filePath = path.join(TEMP_DIR, file);
      const stat = await fs.promises.stat(filePath);
      if (stat.mtimeMs < oneHourAgo) {
        await fs.promises.unlink(filePath);
        cleaned++;
      }
    }

    res.json({ success: true, cleaned });
  } catch (error) {
    res.status(500).json({ error: '清理失败' });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: '文件过大，请选择小于 10MB 的图片' });
    }
    return res.status(400).json({ error: err.message });
  }

  if (err) {
    return res.status(400).json({ error: err.message });
  }

  next();
});

app.listen(PORT, () => {
  console.log(`ImageSqueeze 服务已启动: http://localhost:${PORT}`);
});
