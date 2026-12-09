// 檔案路徑：ai-bookkeeper/src/components/AnalyticsView.jsx
import { useMemo, useState, useEffect } from 'react'
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  Line,
  ComposedChart,
  ReferenceLine,
  XAxis,
  YAxis,
  CartesianGrid
} from 'recharts'
import {
  Sparkles,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Lightbulb,
  TrendingUp,
  AlertTriangle,
  ShieldCheck,
  Copy,
  Check,
  Award,
  Store,
  Calendar
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { getTxHkdAmount } from '../lib/currency'

const CATEGORY_COLORS = {
  餐飲: '#f59e0b',
  交通: '#38bdf8',
  購物: '#f43f5e',
  居家: '#8b5cf6',
  娛樂: '#ec4899',
  醫療: '#14b8a6',
  其他: '#64748b'
}

function shiftYearMonth(ym, offset) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + offset, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function AnalyticsView({
  currentMonth,
  transactions,
  totalExpense,
  totalIncome,
  monthlyBudget,
  totalNetAssetHkd = 0,
  hasAccounts = false,
  savingsGoals = []
}) {
  const [viewMode, setViewMode] = useState('monthly')
  const selectedYear = currentMonth.slice(0, 4)

  // 月度健康診斷狀態
  const [aiReport, setAiReport] = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzeError, setAnalyzeError] = useState('')
  const [copiedReport, setCopiedReport] = useState(false)

  // 商戶排行榜排序方式：'amount' | 'count'
  const [merchantRankMode, setMerchantRankMode] = useState('amount')

  // 過去 6 個月歷史數據與 AI 未來預測折線圖狀態
  const [historyTransactions, setHistoryTransactions] = useState([])
  const [simulatedExtra, setSimulatedExtra] = useState('')
  const [forecastResult, setForecastResult] = useState(null)
  const [forecasting, setForecasting] = useState(false)
  const [forecastError, setForecastError] = useState('')

  // 全年交易數據狀態
  const [yearlyTransactions, setYearlyTransactions] = useState([])
  const [loadingYearly, setLoadingYearly] = useState(false)

  useEffect(() => {
    setAiReport(null)
    setAnalyzeError('')
    setForecastResult(null)
    setForecastError('')
  }, [currentMonth])

  // 讀取包含當月在內的過去 6 個月歷史交易紀錄
  useEffect(() => {
    let active = true
    const loadSixMonthsHistory = async () => {
      const startYm = shiftYearMonth(currentMonth, -5)
      const [endY, endM] = currentMonth.split('-').map(Number)
      const lastDay = new Date(endY, endM, 0).getDate()
      const startDate = `${startYm}-01`
      const endDate = `${currentMonth}-${String(lastDay).padStart(2, '0')}`

      const { data, error } = await supabase
        .from('transactions')
        .select('transaction_date, merchant, amount, type, currency, exchange_rate, category')
        .gte('transaction_date', startDate)
        .lte('transaction_date', endDate)
        .order('transaction_date', { ascending: true })

      if (active && !error && data) {
        setHistoryTransactions(data)
      }
    }

    loadSixMonthsHistory()
    return () => {
      active = false
    }
  }, [currentMonth, transactions])

  // 切換至「年度總結」時載入該年完整 12 個月交易紀錄
  useEffect(() => {
    if (viewMode !== 'yearly') return
    let active = true

    const loadYearlyData = async () => {
      setLoadingYearly(true)
      const { data, error } = await supabase
        .from('transactions')
        .select('transaction_date, merchant, amount, type, currency, exchange_rate, category')
        .gte('transaction_date', `${selectedYear}-01-01`)
        .lte('transaction_date', `${selectedYear}-12-31`)
        .order('transaction_date', { ascending: true })

      if (active) {
        if (!error && data) setYearlyTransactions(data)
        setLoadingYearly(false)
      }
    }

    loadYearlyData()
    return () => {
      active = false
    }
  }, [viewMode, selectedYear, transactions])

  // 彙整過去 6 個月收支與回推資金水位
  const { historyMonthsSummary, recurringMerchants, baseBalanceHkd } = useMemo(() => {
    const months = []
    for (let i = -5; i <= 0; i++) {
      months.push(shiftYearMonth(currentMonth, i))
    }

    const monthMap = {}
    for (const m of months) {
      monthMap[m] = { month: m, income: 0, expense: 0, net: 0 }
    }

    const merchantFreq = {}

    for (const tx of historyTransactions) {
      const ym = (tx.transaction_date || '').slice(0, 7)
      const hkdVal = getTxHkdAmount(tx)
      if (monthMap[ym]) {
        if (tx.type === 'income') {
          monthMap[ym].income += hkdVal
        } else {
          monthMap[ym].expense += hkdVal
        }
      }

      if (tx.type === 'expense' && tx.merchant) {
        const key = tx.merchant.trim()
        if (!merchantFreq[key]) {
          merchantFreq[key] = { merchant: key, count: 0, totalAmount: 0, category: tx.category }
        }
        merchantFreq[key].count += 1
        merchantFreq[key].totalAmount += hkdVal
      }
    }

    const rawList = months.map((m) => {
      const inc = Math.round(monthMap[m].income)
      const exp = Math.round(monthMap[m].expense)
      return { month: m, income: inc, expense: exp, net: inc - exp }
    })

    const firstActiveIdx = rawList.findIndex((item) => item.income > 0 || item.expense > 0)
    const trimmedList =
      firstActiveIdx === -1
        ? rawList.slice(-3)
        : rawList.slice(Math.min(firstActiveIdx, rawList.length - 3))

    const cumulativeNet = trimmedList.reduce((acc, item) => acc + item.net, 0)
    const anchorBalance = hasAccounts ? Math.round(totalNetAssetHkd) : Math.max(0, cumulativeNet)

    let runningBal = anchorBalance
    const withBalance = [...trimmedList]
    for (let i = withBalance.length - 1; i >= 0; i--) {
      withBalance[i] = { ...withBalance[i], balance: runningBal }
      runningBal -= withBalance[i].net
    }

    const topRecurring = Object.values(merchantFreq)
      .sort((a, b) => b.count * 1000 + b.totalAmount - (a.count * 1000 + a.totalAmount))
      .slice(0, 6)
      .map((item) => ({
        merchant: item.merchant,
        category: item.category,
        occurrences: item.count,
        avgAmountHkd: Math.round(item.totalAmount / item.count)
      }))

    return {
      historyMonthsSummary: withBalance,
      recurringMerchants: topRecurring,
      baseBalanceHkd: anchorBalance
    }
  }, [historyTransactions, currentMonth, totalNetAssetHkd, hasAccounts])

  // 合併歷史實際月份與 AI 未來 3 個月預測
  const combinedLineData = useMemo(() => {
    const pastPoints = historyMonthsSummary.map((item) => ({
      label: item.month.slice(5) + '月',
      fullMonth: item.month,
      歷史資金水位: item.balance,
      預測資金水位: item.month === currentMonth ? item.balance : null,
      月支出: item.expense
    }))

    if (!forecastResult?.forecast || !Array.isArray(forecastResult.forecast)) {
      return pastPoints
    }

    const futurePoints = forecastResult.forecast.map((f) => ({
      label: `${String(f.month || '').slice(5)}月(預)`,
      fullMonth: f.month,
      歷史資金水位: null,
      預測資金水位: Math.round(Number(f.projectedBalance) || 0),
      月支出: Math.round(Number(f.projectedExpense) || 0)
    }))

    return [...pastPoints, ...futurePoints]
  }, [historyMonthsSummary, forecastResult, currentMonth])

  // 呼叫 AI 生成未來 3 個月現金流預測
  const handleRunCashflowForecast = async () => {
    if (forecasting) return
    setForecasting(true)
    setForecastError('')

    try {
      const goalsSummary = savingsGoals.map((g) => ({
        name: g.name,
        target: Number(g.target_amount) || 0,
        current: Number(g.current_amount) || 0,
        deadline: g.deadline || null
      }))

      const { data, error } = await supabase.functions.invoke('ai-forecast-cashflow', {
        body: {
          currentMonth,
          currentBalanceHkd: baseBalanceHkd,
          monthlyBudget,
          historyMonths: historyMonthsSummary,
          recurringMerchants,
          savingsGoals: goalsSummary,
          simulatedExtraExpense: Number(simulatedExtra) || 0
        }
      })

      if (error) {
        let msg = error.message || '連線 AI 預測服務失敗'
        if (error.context) {
          try {
            const body = await error.context.json()
            if (body?.error) msg = body.error
          } catch {
            // 忽略非 JSON 回應
          }
        }
        throw new Error(msg)
      }

      if (data?.error) throw new Error(data.error)
      setForecastResult(data)
    } catch (err) {
      setForecastError(err.message || 'AI 現金流預測暫時無法使用')
    } finally {
      setForecasting(false)
    }
  }

  // 圓形圖資料
  const categoryData = useMemo(() => {
    const map = {}
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue
      const cat = tx.category || '其他'
      map[cat] = (map[cat] || 0) + getTxHkdAmount(tx)
    }

    return Object.entries(map)
      .map(([name, value]) => ({
        name,
        value: Math.round(value * 100) / 100,
        percent: totalExpense > 0 ? Math.round((value / totalExpense) * 100) : 0,
        color: CATEGORY_COLORS[name] || '#10b981'
      }))
      .sort((a, b) => b.value - a.value)
  }, [transactions, totalExpense])

  // 本月 Top 5 消費商戶排行榜
  const topMerchantsRank = useMemo(() => {
    const map = {}
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue
      const name = (tx.merchant || '未命名項目').trim()
      const hkdVal = getTxHkdAmount(tx)
      if (!map[name]) {
        map[name] = { name, amount: 0, count: 0, category: tx.category || '其他' }
      }
      map[name].amount += hkdVal
      map[name].count += 1
    }

    const list = Object.values(map).map((item) => ({
      ...item,
      amount: Math.round(item.amount * 100) / 100
    }))

    if (merchantRankMode === 'count') {
      return list.sort((a, b) => b.count - a.count || b.amount - a.amount).slice(0, 5)
    }
    return list.sort((a, b) => b.amount - a.amount || b.count - a.count).slice(0, 5)
  }, [transactions, merchantRankMode])

  // 每日支出與收入棒形圖資料
  const dailyBarData = useMemo(() => {
    const [year, month] = currentMonth.split('-').map(Number)
    const daysInMonth = new Date(year, month, 0).getDate()
    const dayMap = {}

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${currentMonth}-${String(d).padStart(2, '0')}`
      dayMap[dateStr] = { day: `${d}日`, 支出: 0, 收入: 0 }
    }

    for (const tx of transactions) {
      const entry = dayMap[tx.transaction_date]
      if (!entry) continue
      const hkdVal = Math.round(getTxHkdAmount(tx) * 100) / 100
      if (tx.type === 'income') entry.收入 += hkdVal
      else entry.支出 += hkdVal
    }

    return Object.values(dayMap)
  }, [currentMonth, transactions])

  // 年度總結計算
  const yearlySummary = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, idx) => ({
      monthNum: idx + 1,
      label: `${idx + 1}月`,
      收入: 0,
      支出: 0,
      淨結餘: 0
    }))

    let yearExp = 0
    let yearInc = 0
    let maxSingleTx = null
    const merchantStats = {}
    const catStats = {}
    const activeDates = new Set()

    for (const tx of yearlyTransactions) {
      const hkdVal = getTxHkdAmount(tx)
      const mIdx = Number((tx.transaction_date || '').slice(5, 7)) - 1
      if (tx.transaction_date) activeDates.add(tx.transaction_date)

      if (tx.type === 'income') {
        yearInc += hkdVal
        if (mIdx >= 0 && mIdx < 12) months[mIdx].收入 += hkdVal
      } else {
        yearExp += hkdVal
        if (mIdx >= 0 && mIdx < 12) months[mIdx].支出 += hkdVal

        if (!maxSingleTx || hkdVal > maxSingleTx.amountHkd) {
          maxSingleTx = {
            merchant: tx.merchant,
            amountHkd: hkdVal,
            date: tx.transaction_date
          }
        }

        const mName = (tx.merchant || '未命名').trim()
        if (!merchantStats[mName]) merchantStats[mName] = { name: mName, count: 0, amount: 0 }
        merchantStats[mName].count += 1
        merchantStats[mName].amount += hkdVal

        const cat = tx.category || '其他'
        catStats[cat] = (catStats[cat] || 0) + hkdVal
      }
    }

    for (const m of months) {
      m.收入 = Math.round(m.收入)
      m.支出 = Math.round(m.支出)
      m.淨結餘 = m.收入 - m.支出
    }

    const peakExpenseMonth = [...months].sort((a, b) => b.支出 - a.支出)[0]
    const mostFrequentMerchant = Object.values(merchantStats).sort(
      (a, b) => b.count - a.count || b.amount - a.amount
    )[0]
    const topCategoryEntry = Object.entries(catStats).sort((a, b) => b[1] - a[1])[0]

    const completedGoals = savingsGoals.filter(
      (g) => Number(g.current_amount || 0) >= Number(g.target_amount || 1)
    ).length

    const net = yearInc - yearExp
    const sRate = yearInc > 0 ? Math.round((net / yearInc) * 100) : 0

    return {
      months,
      yearExp: Math.round(yearExp),
      yearInc: Math.round(yearInc),
      yearNet: Math.round(net),
      savingsRate: sRate,
      activeDays: activeDates.size,
      maxSingleTx,
      peakExpenseMonth: peakExpenseMonth && peakExpenseMonth.支出 > 0 ? peakExpenseMonth : null,
      mostFrequentMerchant: mostFrequentMerchant || null,
      topCategory: topCategoryEntry
        ? {
            name: topCategoryEntry[0],
            amount: Math.round(topCategoryEntry[1]),
            percent: yearExp > 0 ? Math.round((topCategoryEntry[1] / yearExp) * 100) : 0
          }
        : null,
      completedGoals,
      totalGoals: savingsGoals.length
    }
  }, [yearlyTransactions, savingsGoals])

  // 呼叫 AI 生成當月財務健康診斷
  const handleRunAiAnalysis = async () => {
    if (analyzing || transactions.length === 0) return
    setAnalyzing(true)
    setAnalyzeError('')

    try {
      const merchantMap = {}
      for (const tx of transactions) {
        if (tx.type !== 'expense') continue
        merchantMap[tx.merchant] = (merchantMap[tx.merchant] || 0) + getTxHkdAmount(tx)
      }
      const topMerchants = Object.entries(merchantMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([merchant, amount]) => ({ merchant, amount: Math.round(amount * 100) / 100 }))

      const { data, error } = await supabase.functions.invoke('ai-analyze-finances', {
        body: {
          month: currentMonth,
          totalExpense: Math.round(totalExpense * 100) / 100,
          totalIncome: Math.round(totalIncome * 100) / 100,
          monthlyBudget,
          categoryBreakdown: categoryData.map(({ name, value, percent }) => ({
            category: name,
            amount: value,
            percent
          })),
          topMerchants
        }
      })

      if (error) {
        let msg = error.message || '連線 AI 分析服務失敗'
        if (error.context) {
          try {
            const body = await error.context.json()
            if (body?.error) msg = body.error
          } catch {
            // 忽略非 JSON 回應
          }
        }
        throw new Error(msg)
      }

      if (data?.error) throw new Error(data.error)
      setAiReport(data)
    } catch (err) {
      setAnalyzeError(err.message || 'AI 分析暫時無法使用')
    } finally {
      setAnalyzing(false)
    }
  }

  // 一鍵複製財務覆盤總結
  const handleCopySummaryText = async () => {
    let text = ''
    if (viewMode === 'yearly') {
      text = [
        `【${selectedYear} 年度財務總結報告】`,
        `• 全年總收入：HK$${yearlySummary.yearInc.toLocaleString()}`,
        `• 全年總支出：HK$${yearlySummary.yearExp.toLocaleString()}`,
        `• 全年淨儲蓄：${yearlySummary.yearNet >= 0 ? '+' : '-'}HK$${Math.abs(
          yearlySummary.yearNet
        ).toLocaleString()}（儲蓄率 ${yearlySummary.savingsRate}%）`,
        `• 累計記帳天數：${yearlySummary.activeDays} 天`,
        yearlySummary.topCategory
          ? `• 最大支出分類：${yearlySummary.topCategory.name}（HK$${yearlySummary.topCategory.amount.toLocaleString()}，佔 ${yearlySummary.topCategory.percent}%）`
          : '',
        yearlySummary.maxSingleTx
          ? `• 單筆最高支出：${yearlySummary.maxSingleTx.merchant}（HK$${Math.round(
              yearlySummary.maxSingleTx.amountHkd
            ).toLocaleString()}，${yearlySummary.maxSingleTx.date}）`
          : '',
        yearlySummary.mostFrequentMerchant
          ? `• 最常光顧商戶：${yearlySummary.mostFrequentMerchant.name}（共 ${yearlySummary.mostFrequentMerchant.count} 次）`
          : ''
      ]
        .filter(Boolean)
        .join('\n')
    } else {
      const net = Math.round(totalIncome - totalExpense)
      const sRate = totalIncome > 0 ? `${Math.round((net / totalIncome) * 100)}%` : 'N/A'
      const topCats = categoryData
        .slice(0, 3)
        .map((c) => `${c.name} HK$${Math.round(c.value).toLocaleString()} (${c.percent}%)`)
        .join('、')
      const topShops = topMerchantsRank
        .slice(0, 3)
        .map((m) => `${m.name} (HK$${Math.round(m.amount).toLocaleString()} / ${m.count}次)`)
        .join('、')

      text = [
        `【${currentMonth} 月度財務覆盤總結】`,
        `• 本月總收入：HK$${Math.round(totalIncome).toLocaleString()}`,
        `• 本月總支出：HK$${Math.round(totalExpense).toLocaleString()}`,
        `• 本月淨結餘：${net >= 0 ? '+' : '-'}HK$${Math.abs(net).toLocaleString()}（儲蓄率 ${sRate}）`,
        monthlyBudget > 0
          ? `• 預算執行率：${Math.round((totalExpense / monthlyBudget) * 100)}%（上限 HK$${monthlyBudget.toLocaleString()}）`
          : '',
        topCats ? `• 前三大支出分類：${topCats}` : '',
        topShops ? `• 高頻／大額商戶：${topShops}` : '',
        aiReport?.summary ? `\nAI 診斷（${aiReport.score ?? '--'}分）：${aiReport.summary}` : '',
        Array.isArray(aiReport?.advice) && aiReport.advice.length > 0
          ? `行動建議：\n${aiReport.advice.map((a) => `  - ${a}`).join('\n')}`
          : ''
      ]
        .filter(Boolean)
        .join('\n')
    }

    try {
      await navigator.clipboard.writeText(text)
      setCopiedReport(true)
      setTimeout(() => setCopiedReport(false), 2500)
    } catch {
      // 忽略剪貼簿權限限制
    }
  }

  const riskBadge = useMemo(() => {
    if (!forecastResult?.riskLevel) return null
    if (forecastResult.riskLevel === 'warning') {
      return {
        label: '現金流見底預警',
        cls: 'bg-rose-500/15 border-rose-500/30 text-rose-300',
        Icon: AlertTriangle
      }
    }
    if (forecastResult.riskLevel === 'caution') {
      return {
        label: '水位下滑需留意',
        cls: 'bg-amber-500/15 border-amber-500/30 text-amber-300',
        Icon: AlertCircle
      }
    }
    return {
      label: '現金流穩健增長',
      cls: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
      Icon: ShieldCheck
    }
  }, [forecastResult])

  const topRankMaxVal = useMemo(() => {
    if (topMerchantsRank.length === 0) return 1
    return merchantRankMode === 'count'
      ? Math.max(topMerchantsRank[0].count, 1)
      : Math.max(topMerchantsRank[0].amount, 1)
  }, [topMerchantsRank, merchantRankMode])

  return (
    <div className="space-y-4">
      {/* 頂部視圖模式切換 + 一鍵複製覆盤報告 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              viewMode === 'monthly'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            月度分析 ({currentMonth.slice(5)}月)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('yearly')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              viewMode === 'yearly'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            年度總結 ({selectedYear})
          </button>
        </div>

        <button
          type="button"
          onClick={handleCopySummaryText}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-emerald-500/50 text-xs font-medium text-slate-300 hover:text-emerald-300 flex items-center gap-1.5 transition cursor-pointer"
        >
          {copiedReport ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400">已複製總結</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-slate-400" />
              <span>複製總結</span>
            </>
          )}
        </button>
      </div>

      {/* ==================== 視圖 A：年度財務總結 ==================== */}
      {viewMode === 'yearly' && (
        <div className="space-y-4">
          {loadingYearly ? (
            <div className="py-16 flex justify-center">
              <Loader2 className="w-6 h-6 text-emerald-400 animate-spin" />
            </div>
          ) : (
            <>
              <div className="p-5 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/35 border border-emerald-500/25 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-sm font-bold text-white">{selectedYear} 年度財務成績單</h3>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    累計記帳 {yearlySummary.activeDays} 天
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-2xl bg-slate-950/75 border border-slate-800/80">
                    <p className="text-[11px] text-slate-400">全年總收入</p>
                    <p className="text-sm font-bold text-emerald-400 mt-1 tabular-nums">
                      +HK${yearlySummary.yearInc.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-950/75 border border-slate-800/80">
                    <p className="text-[11px] text-slate-400">全年總支出</p>
                    <p className="text-sm font-bold text-rose-400 mt-1 tabular-nums">
                      -HK${yearlySummary.yearExp.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-950/75 border border-slate-800/80">
                    <p className="text-[11px] text-slate-400">全年淨儲蓄</p>
                    <p
                      className={`text-sm font-bold mt-1 tabular-nums ${
                        yearlySummary.yearNet >= 0 ? 'text-white' : 'text-rose-400'
                      }`}
                    >
                      {yearlySummary.yearNet >= 0 ? '+' : '-'}HK$
                      {Math.abs(yearlySummary.yearNet).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800/70 text-xs">
                  <span className="text-slate-400">
                    全年平均儲蓄率：
                    <strong className="text-emerald-300 ml-1 tabular-nums">
                      {yearlySummary.savingsRate}%
                    </strong>
                  </span>
                  {yearlySummary.totalGoals > 0 && (
                    <span className="text-amber-300 font-medium tabular-nums">
                      目標達成 {yearlySummary.completedGoals}/{yearlySummary.totalGoals}
                    </span>
                  )}
                </div>
              </div>

              {/* 全年 12 個月收支與淨結餘複合趨勢圖 */}
              <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800/80 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">全年 12 個月收支與結餘走勢</h3>
                  <div className="flex items-center gap-2.5 text-[10px]">
                    <span className="flex items-center gap-1 text-emerald-400">
                      <span className="w-2 h-2 rounded-xs bg-emerald-500" />
                      收入
                    </span>
                    <span className="flex items-center gap-1 text-rose-400">
                      <span className="w-2 h-2 rounded-xs bg-rose-500" />
                      支出
                    </span>
                    <span className="flex items-center gap-1 text-sky-400">
                      <span className="w-2.5 h-0.5 bg-sky-400" />
                      結餘
                    </span>
                  </div>
                </div>

                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={yearlySummary.months}
                      margin={{ top: 10, right: 6, left: -14, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: '#94a3b8', fontSize: 10 }}
                        axisLine={{ stroke: '#1e293b' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: '#64748b', fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <ReferenceLine y={0} stroke="#334155" />
                      <Tooltip
                        formatter={(value, name) => [`HK$${Number(value).toLocaleString()}`, name]}
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#1e293b',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#f8fafc'
                        }}
                      />
                      <Bar dataKey="收入" fill="#10b981" radius={[3, 3, 0, 0]} maxBarSize={12} />
                      <Bar dataKey="支出" fill="#f43f5e" radius={[3, 3, 0, 0]} maxBarSize={12} />
                      <Line
                        type="monotone"
                        dataKey="淨結餘"
                        stroke="#38bdf8"
                        strokeWidth={2}
                        dot={{ r: 2.5, fill: '#38bdf8' }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* 年度消費之最統計卡 */}
              <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800/80 space-y-3">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white">{selectedYear} 年度消費之最</h3>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-2xl bg-slate-950/75 border border-slate-800/80 space-y-1">
                    <p className="text-[11px] text-slate-400">最大支出分類</p>
                    {yearlySummary.topCategory ? (
                      <>
                        <p className="text-xs font-bold text-white">
                          {yearlySummary.topCategory.name}（{yearlySummary.topCategory.percent}%）
                        </p>
                        <p className="text-[11px] text-amber-400 tabular-nums">
                          HK${yearlySummary.topCategory.amount.toLocaleString()}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-slate-500">尚無紀錄</p>
                    )}
                  </div>

                  <div className="p-3 rounded-2xl bg-slate-950/75 border border-slate-800/80 space-y-1">
                    <p className="text-[11px] text-slate-400">支出最高月份</p>
                    {yearlySummary.peakExpenseMonth ? (
                      <>
                        <p className="text-xs font-bold text-white">
                          {yearlySummary.peakExpenseMonth.label}
                        </p>
                        <p className="text-[11px] text-rose-400 tabular-nums">
                          HK${yearlySummary.peakExpenseMonth.支出.toLocaleString()}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-slate-500">尚無紀錄</p>
                    )}
                  </div>

                  <div className="p-3 rounded-2xl bg-slate-950/75 border border-slate-800/80 space-y-1">
                    <p className="text-[11px] text-slate-400">單筆最高消費</p>
                    {yearlySummary.maxSingleTx ? (
                      <>
                        <p className="text-xs font-bold text-white truncate">
                          {yearlySummary.maxSingleTx.merchant}
                        </p>
                        <p className="text-[11px] text-sky-400 tabular-nums">
                          HK${Math.round(yearlySummary.maxSingleTx.amountHkd).toLocaleString()}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-slate-500">尚無紀錄</p>
                    )}
                  </div>

                  <div className="p-3 rounded-2xl bg-slate-950/75 border border-slate-800/80 space-y-1">
                    <p className="text-[11px] text-slate-400">最常光顧商戶</p>
                    {yearlySummary.mostFrequentMerchant ? (
                      <>
                        <p className="text-xs font-bold text-white truncate">
                          {yearlySummary.mostFrequentMerchant.name}
                        </p>
                        <p className="text-[11px] text-emerald-400 tabular-nums">
                          共 {yearlySummary.mostFrequentMerchant.count} 次
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-slate-500">尚無紀錄</p>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== 視圖 B：月度深度分析 ==================== */}
      {viewMode === 'monthly' && (
        <>
          {/* 1. AI 未來 3 個月現金流與存款走勢預測 */}
          <div className="p-4 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950/35 border border-sky-500/25 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-sky-400" />
                  <h3 className="text-sm font-bold text-white">AI 未來 3 個月資金預測</h3>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  基準淨資產：HK${baseBalanceHkd.toLocaleString()}
                </p>
              </div>

              <button
                type="button"
                onClick={handleRunCashflowForecast}
                disabled={forecasting}
                className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0 transition cursor-pointer"
              >
                {forecasting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    推演中
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    {forecastResult ? '重新預測' : '預測未來走勢'}
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-2 p-2.5 rounded-2xl bg-slate-950/70 border border-slate-800/80 text-xs">
              <span className="text-slate-400 shrink-0">假設每月額外開支：</span>
              <input
                type="number"
                min="0"
                step="100"
                value={simulatedExtra}
                onChange={(e) => setSimulatedExtra(e.target.value)}
                placeholder="0 (HKD)"
                className="w-full bg-transparent text-white placeholder-slate-600 focus:outline-none tabular-nums"
              />
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={combinedLineData}
                  margin={{ top: 10, right: 10, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    axisLine={{ stroke: '#1e293b' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine y={0} stroke="#f43f5e" strokeDasharray="2 2" />
                  <Tooltip
                    formatter={(value, name) => [`HK$${Number(value).toLocaleString()}`, name]}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#f8fafc'
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="歷史資金水位"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#10b981' }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="預測資金水位"
                    stroke="#38bdf8"
                    strokeWidth={2.5}
                    strokeDasharray="5 5"
                    dot={{ r: 4, fill: '#38bdf8' }}
                    connectNulls
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {forecastError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                {forecastError}
              </div>
            )}

            {forecastResult && (
              <div className="space-y-2.5 pt-1">
                {riskBadge && (
                  <div
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${riskBadge.cls}`}
                  >
                    <riskBadge.Icon className="w-3.5 h-3.5" />
                    {riskBadge.label}
                  </div>
                )}

                <p className="text-xs text-slate-200 leading-relaxed">{forecastResult.headline}</p>

                {Array.isArray(forecastResult.forecast) && (
                  <div className="grid grid-cols-3 gap-2">
                    {forecastResult.forecast.map((f) => (
                      <div
                        key={f.month}
                        className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-center space-y-0.5"
                      >
                        <span className="text-[10px] text-slate-400 block">{f.month}</span>
                        <span
                          className={`text-xs font-bold tabular-nums block ${
                            Number(f.projectedBalance) < 0 ? 'text-rose-400' : 'text-sky-300'
                          }`}
                        >
                          HK${Math.round(Number(f.projectedBalance) || 0).toLocaleString()}
                        </span>
                        <span className="text-[10px] text-slate-500 tabular-nums block">
                          估支 ${Math.round(Number(f.projectedExpense) || 0).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {forecastResult.goalProjection && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                    目標進度推算：{forecastResult.goalProjection}
                  </p>
                )}

                {Array.isArray(forecastResult.actionTips) && forecastResult.actionTips.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {forecastResult.actionTips.map((tip, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                        <span>{tip}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. 分類支出圓形圖 */}
          <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">支出分類佔比（折合 HKD）</h3>
              <span className="text-xs text-slate-400 tabular-nums">
                共 {categoryData.length} 個分類
              </span>
            </div>

            {categoryData.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                本月尚無支出紀錄，無法繪製分類圖表
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={74}
                        paddingAngle={3}
                      >
                        {categoryData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} stroke="none" />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value) => [`HK$${Number(value).toLocaleString()}`, '支出']}
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#1e293b',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#f8fafc'
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="space-y-2">
                  {categoryData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="text-slate-200 font-medium">{item.name}</span>
                        <span className="text-slate-500">{item.percent}%</span>
                      </div>
                      <span className="font-semibold text-white tabular-nums">
                        HK${item.value.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 3. 本月 Top 5 消費商戶排行榜 */}
          {topMerchantsRank.length > 0 && (
            <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white">本月 Top 5 商戶排行</h3>
                </div>
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-950 border border-slate-800 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setMerchantRankMode('amount')}
                    className={`px-2 py-1 rounded-md font-medium transition cursor-pointer ${
                      merchantRankMode === 'amount'
                        ? 'bg-slate-800 text-amber-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    按金額
                  </button>
                  <button
                    type="button"
                    onClick={() => setMerchantRankMode('count')}
                    className={`px-2 py-1 rounded-md font-medium transition cursor-pointer ${
                      merchantRankMode === 'count'
                        ? 'bg-slate-800 text-amber-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    按次數
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {topMerchantsRank.map((item, idx) => {
                  const val = merchantRankMode === 'count' ? item.count : item.amount
                  const widthPct = Math.max(Math.round((val / topRankMaxVal) * 100), 8)
                  return (
                    <div key={item.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                              idx === 0
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span className="text-slate-200 font-medium truncate">{item.name}</span>
                          <span className="text-[10px] text-slate-500 shrink-0">
                            {item.count} 次
                          </span>
                        </div>
                        <span className="font-semibold text-white tabular-nums shrink-0">
                          HK${item.amount.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-amber-400/80 transition-all duration-500"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* 4. 每日支出與收入棒形圖 */}
          <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">每日收支趨勢</h3>
              <div className="flex items-center gap-3 text-[11px]">
                <span className="flex items-center gap-1 text-rose-400">
                  <span className="w-2 h-2 rounded-xs bg-rose-500" />
                  支出
                </span>
                <span className="flex items-center gap-1 text-emerald-400">
                  <span className="w-2 h-2 rounded-xs bg-emerald-500" />
                  收入
                </span>
              </div>
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyBarData} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    interval={4}
                    axisLine={{ stroke: '#1e293b' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value, name) => [`HK$${Number(value).toLocaleString()}`, name]}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#f8fafc'
                    }}
                  />
                  <Bar dataKey="支出" fill="#f43f5e" radius={[4, 4, 0, 0]} maxBarSize={14} />
                  <Bar dataKey="收入" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 5. AI 月度財務健康診斷 */}
          <div className="p-4 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/30 border border-emerald-500/25 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">AI 月度消費健康診斷</h3>
              </div>

              <button
                type="button"
                onClick={handleRunAiAnalysis}
                disabled={analyzing || transactions.length === 0}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    分析中
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    {aiReport ? '重新分析' : '生成 AI 建議'}
                  </>
                )}
              </button>
            </div>

            {analyzeError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{analyzeError}</span>
              </div>
            )}

            {!aiReport && !analyzing && !analyzeError && (
              <p className="text-xs text-slate-400 leading-relaxed">
                點擊右上角「生成 AI 建議」，由 AI 綜合評估本月的消費結構、預算執行率與主要商戶開銷，提供具體省錢方案。
              </p>
            )}

            {aiReport && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-950/70 border border-slate-800/80">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex flex-col items-center justify-center shrink-0">
                    <span className="text-base font-extrabold text-emerald-400 leading-none">
                      {aiReport.score ?? '--'}
                    </span>
                    <span className="text-[9px] text-slate-400 mt-0.5">健康分</span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{aiReport.summary}</p>
                </div>

                {Array.isArray(aiReport.highlights) && aiReport.highlights.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-400">關鍵發現</p>
                    {aiReport.highlights.map((item, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                )}

                {Array.isArray(aiReport.advice) && aiReport.advice.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-amber-400 flex items-center gap-1">
                      <Lightbulb className="w-3.5 h-3.5" />
                      行動省錢建議
                    </p>
                    {aiReport.advice.map((tip, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-200 leading-relaxed"
                      >
                        {tip}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}