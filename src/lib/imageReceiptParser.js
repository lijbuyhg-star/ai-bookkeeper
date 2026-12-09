// 檔案路徑：ai-bookkeeper/src/lib/imageReceiptParser.js

/**
 * 在瀏覽器本機壓縮收據/發票相片為輕量 JPEG Base64，加快手機上傳與 AI 辨識速度
 */
export function compressReceiptImage(file, maxDimension = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('請選擇有效的圖片檔案（JPG、PNG、WEBP 或直接拍照）'))
      return
    }

    const reader = new FileReader()
    reader.onload = (event) => {
      const img = new Image()
      img.onload = () => {
        let { width, height } = img
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width)
            width = maxDimension
          } else {
            width = Math.round((width * maxDimension) / height)
            height = maxDimension
          }
        }

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)

        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        const base64 = dataUrl.split(',')[1]
        resolve({
          dataUrl,
          base64,
          mimeType: 'image/jpeg'
        })
      }
      img.onerror = () => reject(new Error('圖片讀取失敗，請重新拍攝或選擇另一張相片'))
      img.src = event.target?.result
    }
    reader.onerror = () => reject(new Error('無法讀取相片檔案'))
    reader.readAsDataURL(file)
  })
}