// 檔案路徑：ai-bookkeeper/src/lib/csvBillParser.js

// 支援引號與內含逗號的標準 CSV 單行解析器
function parseCsvLine(line) {
  const result = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

// 根據商戶名稱、商品說明與支付寶內建分類推斷 App 標準分類
function inferCategory(type, merchant, product, rawCategory = '') {
  if (type === 'income') return '收入'

  const combined = `${rawCategory} ${merchant} ${product}`.toLowerCase()

  // 1. 餐飲
  if (
    /餐饮|美食|外卖|美团|饿了么|肯德基|麦当劳|星巴克|瑞幸|喜茶|奈雪|霸王茶姬|蜜雪|咖啡|奶茶|火锅|烧烤|拉面|面馆|餐厅|饭店|食堂|茶餐厅|面包|烘焙|蛋糕|零食|便利店|7-11|7-eleven|全家|罗森|麦当劳|吉野家|萨莉亚|海底捞|茶百道|古茗|库迪/.test(
      combined
    )
  ) {
    return '餐飲'
  }

  // 2. 交通
  if (
    /交通|出行|滴滴|打车|网约车|出租车|地铁|公交|巴士|高铁|铁路|12306|航空|机票|加油|中石化|中石油|停车|高速|etc|哈啰|青桔|摩拜|单车|港铁|八达通|uber|高德|曹操|t3出行|顺风车/.test(
      combined
    )
  ) {
    return '交通'
  }

  // 3. 居家
  if (
    /居家|住房|物业|水费|电费|燃气|煤气|宽带|话费|充值|联通|移动|电信|房租|家政|宜家|ikea|五金|水电|燃气费|电费网/.test(
      combined
    )
  ) {
    return '居家'
  }

  // 4. 醫療
  if (
    /医疗|健康|医院|诊所|药店|药房|大药房|体检|牙科|口腔|眼科|挂号|医保|卫健|中医|门诊/.test(
      combined
    )
  ) {
    return '醫療'
  }

  // 5. 娛樂
  if (
    /娱乐|电影|影院|淘票票|猫眼|游戏|steam|腾讯视频|爱奇艺|优酷|哔哩哔哩|b站|网易云|qq音乐|spotify|ktv|门票|景点|旅游|酒店|携程|飞猪|去哪儿|书店|演出|演唱会|游乐/.test(
      combined
    )
  ) {
    return '娛樂'
  }

  // 6. 購物
  if (
    /购物|日用|百货|服饰|淘宝|天猫|京东|拼多多|唯品会|抖音|小红书|山姆|盒马|超市|永辉|沃尔玛|华润万家|屈臣氏|优衣库|zara|苹果|apple|数码|化妆品|护肤|商场|免税|苏宁|小米|华为/.test(
      combined
    )
  ) {
    return '購物'
  }

  return '其他'
}

/**
 * 解析支付寶 (Alipay) 與微信支付 (WeChat Pay) 匯出的 CSV 帳單
 * 自動處理 UTF-8 (含 BOM) 與 GBK / GB18030 編碼
 */
export async function parseBillCsv(file) {
  const buffer = await file.arrayBuffer()
  let text = ''

  // 優先嘗試嚴格 UTF-8 解碼；失敗則自動回退至 GB18030（兼容支付寶 GBK 帳單）
  try {
    const utf8Decoder = new TextDecoder('utf-8', { fatal: true })
    text = utf8Decoder.decode(buffer)
  } catch {
    const gbkDecoder = new TextDecoder('gb18030')
    text = gbkDecoder.decode(buffer)
  }

  text = text.replace(/^\uFEFF/, '')
  const rawLines = text.split(/\r?\n/)

  // 尋找真正的欄位標題列（跳過前方的統計摘要資訊）
  let headerIdx = -1
  let headers = []
  let platform = 'unknown'

  for (let i = 0; i < Math.min(rawLines.length, 45); i++) {
    const line = rawLines[i]
    if (line.includes('微信支付')) platform = 'wechat'
    if (line.includes('支付宝')) platform = 'alipay'

    if (
      (line.includes('交易时间') || line.includes('交易创建时间')) &&
      line.includes('交易对方') &&
      line.includes('收/支')
    ) {
      headerIdx = i
      headers = parseCsvLine(line)
      if (headers.includes('当前状态') || headers.includes('支付方式')) {
        platform = 'wechat'
      } else if (headers.includes('交易状态') || headers.includes('交易分类')) {
        platform = 'alipay'
      }
      break
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      '無法辨識此 CSV 格式，請確認上傳的是從「微信支付」或「支付寶」匯出的原始交易明細 CSV 檔案。'
    )
  }

  // 對應各平台欄位索引
  const idxDate = headers.findIndex((h) => h === '交易时间' || h === '交易创建时间')
  const idxCounterparty = headers.findIndex((h) => h === '交易对方')
  const idxProduct = headers.findIndex(
    (h) => h === '商品' || h === '商品说明' || h === '商品名称'
  )
  const idxDirection = headers.findIndex((h) => h === '收/支')
  const idxAmount = headers.findIndex(
    (h) => h === '金额(元)' || h === '金额' || h === '金额（元）'
  )
  const idxStatus = headers.findIndex((h) => h === '当前状态' || h === '交易状态')
  const idxRawCat = headers.findIndex((h) => h === '交易分类' || h === '类型')
  const idxRemark = headers.findIndex((h) => h === '备注')

  if (idxDate === -1 || idxAmount === -1 || idxDirection === -1) {
    throw new Error('CSV 缺少必要欄位（交易時間、收/支或金額），請確認檔案未經手動刪改。')
  }

  const transactions = []

  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const line = rawLines[i].trim()
    if (!line || line.startsWith('---') || line.startsWith('共')) continue

    const cols = parseCsvLine(line)
    if (cols.length < 5) continue

    const rawDate = (cols[idxDate] || '').trim()
    // 匹配 YYYY-MM-DD 或 YYYY/MM/DD
    const dateMatch = rawDate.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
    if (!dateMatch) continue

    const formattedDate = `${dateMatch[1]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[3].padStart(2, '0')}`

    // 清理金額字串（移除 ¥、￥、逗號與空白）
    const amountStr = (cols[idxAmount] || '').replace(/[¥￥,\s]/g, '')
    const amountVal = Math.abs(parseFloat(amountStr))
    if (!amountVal || Number.isNaN(amountVal) || amountVal <= 0) continue

    const direction = (cols[idxDirection] || '').trim()
    const status = idxStatus !== -1 ? (cols[idxStatus] || '').trim() : ''
    const counterparty = idxCounterparty !== -1 ? (cols[idxCounterparty] || '').trim() : ''
    const product = idxProduct !== -1 ? (cols[idxProduct] || '').trim() : ''
    const rawCat = idxRawCat !== -1 ? (cols[idxRawCat] || '').trim() : ''
    const remark = idxRemark !== -1 ? (cols[idxRemark] || '').trim() : ''

    const cleanProduct = product && product !== '/' && product !== '无' ? product : ''
    const cleanMerchant =
      counterparty && counterparty !== '/'
        ? counterparty
        : cleanProduct || (platform === 'wechat' ? '微信交易' : '支付寶交易')

    // 判斷是否為退款/關閉交易，或「不計收支」（如餘額寶/零錢通轉入轉出、還款）
    const isClosedOrRefunded = /关闭|全额退款|已退款|失败|等待付款/.test(status)
    const isNeutralFlow = direction !== '支出' && direction !== '收入'
    const shouldSkipByDefault = isClosedOrRefunded || isNeutralFlow

    let skipTag = ''
    if (isClosedOrRefunded) {
      skipTag = status || '已關閉/退款'
    } else if (isNeutralFlow) {
      skipTag = direction || '不計收支'
    }

    const txType = direction === '收入' ? 'income' : 'expense'
    const category = inferCategory(txType, cleanMerchant, cleanProduct, rawCat)

    // 組合備註（保留有意義的商品說明）
    const noteParts = []
    if (cleanProduct && cleanProduct !== cleanMerchant) {
      noteParts.push(cleanProduct)
    }
    if (remark && remark !== '/' && remark !== '无') {
      noteParts.push(remark)
    }

    transactions.push({
      tempId: `csv-${Date.now()}-${i}`,
      checked: !shouldSkipByDefault,
      skipTag,
      transaction_date: formattedDate,
      merchant: cleanMerchant,
      amount: Math.round(amountVal * 100) / 100,
      type: txType,
      category,
      note: noteParts.join(' · ').slice(0, 60)
    })
  }

  return {
    platform,
    transactions
  }
}