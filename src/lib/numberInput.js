// 檔案路徑：ai-bookkeeper/src/lib/numberInput.js

/**
 * 清理數字輸入字串：允許輸入任意整數（如 100、2500）與小數（如 12.5）
 * 自動轉換全形數字與全形小數點，徹底解決 HTML5 step 屬性阻擋整數輸入的問題
 */
export function sanitizeDecimalInput(rawValue, allowNegative = false) {
  let str = String(rawValue ?? '')
  str = str
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[。．]/g, '.')

  const isNegative = allowNegative && str.startsWith('-')
  str = str.replace(/[^0-9.]/g, '')

  const firstDot = str.indexOf('.')
  if (firstDot !== -1) {
    str = str.slice(0, firstDot + 1) + str.slice(firstDot + 1).replace(/\./g, '')
  }

  if (str.length > 1 && str.startsWith('0') && str[1] !== '.') {
    str = str.replace(/^0+/, '') || '0'
  }

  return (isNegative ? '-' : '') + str
}