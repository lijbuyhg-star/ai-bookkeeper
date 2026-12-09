// 檔案路徑：ai-bookkeeper/src/lib/currency.js

export const SUPPORTED_CURRENCIES = [
  { code: 'HKD', name: '港幣', symbol: 'HK$' },
  { code: 'CNY', name: '人民幣', symbol: '¥' },
  { code: 'JPY', name: '日圓', symbol: '¥' },
  { code: 'TWD', name: '新台幣', symbol: 'NT$' },
  { code: 'USD', name: '美元', symbol: 'US$' },
  { code: 'EUR', name: '歐元', symbol: '€' },
  { code: 'GBP', name: '英鎊', symbol: '£' },
  { code: 'KRW', name: '韓元', symbol: '₩' },
  { code: 'SGD', name: '新加坡元', symbol: 'S$' },
  { code: 'THB', name: '泰銖', symbol: '฿' }
]

// 離線備援匯率（基準：1 HKD 可兌換的外幣數量）
const FALLBACK_RATES_FROM_HKD = {
  HKD: 1,
  CNY: 0.92,
  JPY: 19.5,
  TWD: 4.18,
  USD: 0.128,
  EUR: 0.119,
  GBP: 0.101,
  KRW: 178,
  SGD: 0.172,
  THB: 4.45
}

const CACHE_KEY = 'ai_bookkeeper_fx_rates_hkd'
const CACHE_TTL_MS = 6 * 60 * 60 * 1000 // 每 6 小時自動更新一次

/**
 * 取得以 HKD 為基準的實時匯率表（1 HKD = rates[code] 外幣）
 * @param {boolean} forceRefresh 是否強制向伺服器抓最新匯率
 */
export async function fetchLiveRates(forceRefresh = false) {
  if (!forceRefresh) {
    try {
      const cachedRaw = localStorage.getItem(CACHE_KEY)
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw)
        if (cached?.rates && Date.now() - cached.updatedAt < CACHE_TTL_MS) {
          return {
            rates: { ...FALLBACK_RATES_FROM_HKD, ...cached.rates },
            updatedAt: cached.updatedAt,
            isLive: true
          }
        }
      }
    } catch {
      // 忽略快取讀取異常
    }
  }

  try {
    const res = await fetch('https://open.er-api.com/v6/latest/HKD')
    if (!res.ok) throw new Error('匯率伺服器回應異常')
    const data = await res.json()
    if (data?.result === 'success' && data?.rates) {
      const mergedRates = { ...FALLBACK_RATES_FROM_HKD, ...data.rates, HKD: 1 }
      const now = Date.now()
      localStorage.setItem(CACHE_KEY, JSON.stringify({ rates: mergedRates, updatedAt: now }))
      return { rates: mergedRates, updatedAt: now, isLive: true }
    }
  } catch {
    // 網路離線時改用快取或備援匯率
  }

  return {
    rates: FALLBACK_RATES_FROM_HKD,
    updatedAt: null,
    isLive: false
  }
}

/**
 * 計算「1 單位指定外幣 = 多少港幣 (HKD)」
 */
export function getRateToHkd(currencyCode, rates = FALLBACK_RATES_FROM_HKD) {
  const code = (currencyCode || 'HKD').toUpperCase()
  if (code === 'HKD') return 1
  const perHkd = Number(rates?.[code])
  if (!perHkd || perHkd <= 0) return 1
  return 1 / perHkd
}

/**
 * 任意兩種貨幣之間的即時金額換算
 */
export function convertCurrency(amount, fromCode, toCode, rates = FALLBACK_RATES_FROM_HKD) {
  const num = Number(amount) || 0
  const from = (fromCode || 'HKD').toUpperCase()
  const to = (toCode || 'HKD').toUpperCase()
  if (from === to) return num

  const hkdValue = num * getRateToHkd(from, rates)
  if (to === 'HKD') return hkdValue

  const toPerHkd = Number(rates?.[to]) || 1
  return hkdValue * toPerHkd
}

/**
 * 取得單筆交易折合港幣 (HKD) 的金額
 */
export function getTxHkdAmount(tx) {
  const raw = Number(tx?.amount) || 0
  const rate = Number(tx?.exchange_rate) || 1
  return raw * rate
}

/**
 * 格式化顯示貨幣符號與小數位（日圓與韓元自動取整數）
 */
export function formatMoney(amount, currencyCode = 'HKD') {
  const code = (currencyCode || 'HKD').toUpperCase()
  const meta = SUPPORTED_CURRENCIES.find((c) => c.code === code)
  const symbol = meta ? meta.symbol : `${code} `
  const noDecimals = code === 'JPY' || code === 'KRW'
  const num = Number(amount) || 0

  return `${symbol}${num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: noDecimals ? 0 : 2
  })}`
}