// 臨時腳本：產生 192x192 與 512x512 的翡翠綠主題 PNG 圖示
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return (c ^ 0xffffffff) >>> 0
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

function createIconPng(size, outPath) {
  const raw = Buffer.alloc((size * 3 + 1) * size)
  const pad = Math.floor(size * 0.22)
  const inner = size - pad * 2
  const barW = Math.floor(inner * 0.22)
  const gap = Math.floor(inner * 0.12)

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 3 + 1)
    raw[rowStart] = 0 // filter: None
    for (let x = 0; x < size; x++) {
      // 預設背景色：深石板藍 (#0f172a)
      let r = 15, g = 23, b = 42

      // 中央繪製三條遞增的翡翠綠 (#10b981) 記帳統計長條圖
      const rx = x - pad
      const ry = y - pad
      if (rx >= 0 && rx < inner && ry >= 0 && ry < inner) {
        const b1 = rx < barW && ry >= inner * 0.55
        const b2 = rx >= barW + gap && rx < barW * 2 + gap && ry >= inner * 0.3
        const b3 = rx >= (barW + gap) * 2 && rx < barW * 3 + gap * 2 && ry >= inner * 0.08
        if (b1 || b2 || b3) {
          r = 16; g = 185; b = 129
        }
      }

      const idx = rowStart + 1 + x * 3
      raw[idx] = r
      raw[idx + 1] = g
      raw[idx + 2] = b
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // RGB

  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', zlib.deflateSync(raw)),
    makeChunk('IEND', Buffer.alloc(0))
  ])
  fs.writeFileSync(outPath, png)
}

const publicDir = path.join(__dirname, 'public')
if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir)
createIconPng(192, path.join(publicDir, 'icon-192.png'))
createIconPng(512, path.join(publicDir, 'icon-512.png'))
createIconPng(180, path.join(publicDir, 'apple-touch-icon.png'))
console.log('PWA 圖示生成完成！')