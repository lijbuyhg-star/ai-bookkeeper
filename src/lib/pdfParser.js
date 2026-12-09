// 檔案路徑：ai-bookkeeper/src/lib/pdfParser.js
import * as pdfjsLib from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

// 使用 Vite 本地打包的 Worker，確保離線 PWA 與 GitHub Pages 皆可穩定運作
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker

/**
 * 在瀏覽器本地萃取 PDF 每一頁的交易文字（依 Y/X 座標還原表格同行結構）
 * @param {File} file 使用者選取的 PDF 檔案
 * @param {string} password 若 PDF 有密碼保護時傳入的密碼
 * @returns {Promise<{ pages: string[], numPages: number }>}
 */
export async function extractTextFromPdf(file, password = '') {
  const arrayBuffer = await file.arrayBuffer()

  const loadingTask = pdfjsLib.getDocument({
    data: arrayBuffer,
    password: password || undefined
  })

  const pdf = await loadingTask.promise
  const pages = []

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum)
    const textContent = await page.getTextContent()

    // 過濾空字串並記錄每個文字區塊的座標
    const items = textContent.items
      .filter((item) => item.str && item.str.trim())
      .map((item) => ({
        str: item.str.trim(),
        x: item.transform[4],
        y: item.transform[5]
      }))

    // 依垂直座標 (Y) 由上而下排序，同一水平線誤差 4px 內視為同一列
    items.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 4) {
        return b.y - a.y
      }
      return a.x - b.x
    })

    const lines = []
    let currentLine = []
    let currentY = null

    for (const item of items) {
      if (currentY === null || Math.abs(item.y - currentY) <= 4) {
        currentLine.push(item)
        if (currentY === null) currentY = item.y
      } else {
        currentLine.sort((a, b) => a.x - b.x)
        lines.push(currentLine.map((i) => i.str).join('  '))
        currentLine = [item]
        currentY = item.y
      }
    }

    if (currentLine.length > 0) {
      currentLine.sort((a, b) => a.x - b.x)
      lines.push(currentLine.map((i) => i.str).join('  '))
    }

    pages.push(`--- 第 ${pageNum} 頁 ---\n${lines.join('\n')}`)
  }

  return {
    pages,
    numPages: pdf.numPages
  }
}