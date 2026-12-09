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
  LineChart,
  Line,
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
  ShieldCheck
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

// 計算往前往後 N 個月的 YYYY-MM 字串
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
  // 月度健康診斷狀態
  const [aiReport, setAiReport] = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzeError, setAnalyzeError] = useState('')

  // 過去 6 個月歷史數據與 AI 未來預測折線圖狀態
  const [historyTransactions, setHistoryTransactions] = useState([])
  const [simulatedExtra, setSimulatedExtra] = useState('')
  const [forecastResult, setForecastResult] = useState(null)
  const [forecasting, setForecasting] = useState(false)
  const [forecastError, setForecastError] = useState('')

  useEffect(() => {
    setAiReport(null)
    setAnalyzeError('')
    setForecastResult(null)
    setForecastError('')
  }, [currentMonth])

  // 自動讀取包含當月在內的過去 6 個月歷史交易紀錄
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

  // 彙整過去 6 個月每月的收入、支出與回推的資金水位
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

    // 篩選出有實際交易的月份，並由當前總資產往回推算各月月底水位
    const rawList = months.map((m) => {
      const inc = Math.round(monthMap[m].income)
      const exp = Math.round(monthMap[m].expense)
      return {
        month: m,
        income: inc,
        expense: exp,
        net: inc - exp
      }
    })

    // 僅保留從第一筆有紀錄月份開始的區間（至少保留最近 3 個月）
    const firstActiveIdx = rawList.findIndex((item) => item.income > 0 || item.expense > 0)
    const trimmedList =
      firstActiveIdx === -1
        ? rawList.slice(-3)
        : rawList.slice(Math.min(firstActiveIdx, rawList.length - 3))

    const cumulativeNet = trimmedList.reduce((acc, item) => acc + item.net, 0)
    const anchorBalance = hasAccounts ? Math.round(totalNetAssetHkd) : Math.max(0, cumulativeNet)

    // 由最後一個月往回推算歷史月底水位
    let runningBal = anchorBalance
    const withBalance = [...trimmedList]
    for (let i = withBalance.length - 1; i >= 0; i--) {
      withBalance[i] = { ...withBalance[i], balance: runningBal }
      runningBal -= withBalance[i].net
    }

    // 整理前 6 大高頻或大額支出商戶供 AI 識別固定開銷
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

  // 合併「歷史實際月份」與「AI 未來 3 個月預測」給折線圖繪製
  const combinedLineData = useMemo(() => {
    const pastPoints = historyMonthsSummary.map((item) => ({
      label: item.month.slice(5) + '月',
      fullMonth: item.month,
      歷史資金水位: item.balance,
      預測資金水位: item.month === currentMonth ? item.balance : null,
      月支出: item.expense,
      isForecast: false
    }))

    if (!forecastResult?.forecast || !Array.isArray(forecastResult.forecast)) {
      return pastPoints
    }

    const futurePoints = forecastResult.forecast.map((f) => ({
      label: `${String(f.month || '').slice(5)}月(預)`,
      fullMonth: f.month,
      歷史資金水位: null,
      預測資金水位: Math.round(Number(f.projectedBalance) || 0),
      月支出: Math.round(Number(f.projectedExpense) || 0),
      isForecast: true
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

      if (data?.error) {
        throw new Error(data.error)
      }

      setForecastResult(data)
    } catch (err) {
      setForecastError(err.message || 'AI 現金流預測暫時無法使用')
    } finally {
      setForecasting(false)
    }
  }

  // 1. 圓形圖資料：各支出分類金額與佔比（統一折合 HKD）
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

  // 2. 棒形圖資料：當月每日支出與收入對比（統一折合 HKD）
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
      if (tx.type === 'income') {
        entry.收入 += hkdVal
      } else {
        entry.支出 += hkdVal
      }
    }

    return Object.values(dayMap)
  }, [currentMonth, transactions])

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

      if (data?.error) {
        throw new Error(data.error)
      }

      setAiReport(data)
    } catch (err) {
      setAnalyzeError(err.message || 'AI 分析暫時無法使用')
    } finally {
      setAnalyzing(false)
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

  return (
    <div className="space-y-4">
      {/* 1. AI 未來 3 個月現金流預測折線圖 */}
      <div className="p-4 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950/35 border border-sky-500/25 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-sky-400" />
            <div>
              <h3 className="text-sm font-bold text-white">AI 未來 3 個月資金預測折線圖</h3>
              <p className="text-[11px] text-slate-400 tabular-nums">
                基準資金水位：HK${baseBalanceHkd.toLocaleString()}
                {!hasAccounts && '（尚未建帳戶，暫依收支淨額推算）'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRunCashflowForecast}
            disabled={forecasting || historyTransactions.length === 0}
            className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0 transition cursor-pointer"
          >
            {forecasting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                推演中...
              </>
            ) : (
              <span>{forecastResult ? '重新預測' : '開始 AI 預測'}</span>
            )}
          </button>
        </div>

        {/* 模擬額外大額支出壓力測試輸入框 */}
        <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-slate-950/75 border border-slate-800/80 text-xs">
          <span className="text-slate-400 shrink-0">下月模擬額外開銷 (HKD)：</span>
          <input
            type="number"
            min="0"
            step="500"
            value={simulatedExtra}
            onChange={(e) => setSimulatedExtra(e.target.value)}
            placeholder="0（如旅行/購物壓力測試）"
            className="w-40 px-2.5 py-1 bg-slate-900 border border-slate-800 rounded-lg text-right text-white focus:outline-none focus:border-sky-400 tabular-nums"
          />
        </div>

        {forecastError && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{forecastError}</span>
          </div>
        )}

        {/* 折線圖主體：歷史實線 + AI 未來預測虛線 + 0 元警戒線 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] px-1">
            <span className="text-slate-400">
              {forecastResult ? '歷史實線 vs AI 預測虛線' : '近月資金水位走勢（點擊上方開始預測未來）'}
            </span>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1 text-emerald-400">
                <span className="w-2.5 h-0.5 bg-emerald-400 inline-block" />
                資金水位
              </span>
              <span className="flex items-center gap-1 text-rose-400">
                <span className="w-2.5 h-0.5 bg-rose-400 inline-block" />
                月支出
              </span>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={combinedLineData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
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
                <ReferenceLine
                  y={0}
                  stroke="#f43f5e"
                  strokeDasharray="4 4"
                  strokeOpacity={0.6}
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
                <Line
                  type="monotone"
                  dataKey="歷史資金水位"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#10b981', strokeWidth: 0 }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="預測資金水位"
                  stroke="#38bdf8"
                  strokeWidth={2.5}
                  strokeDasharray="5 4"
                  dot={{ r: 4, fill: '#38bdf8', strokeWidth: 0 }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="月支出"
                  stroke="#f43f5e"
                  strokeWidth={1.8}
                  dot={{ r: 2.5, fill: '#f43f5e', strokeWidth: 0 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* AI 未來 3 個月逐月預測明細與預警 */}
        {forecastResult && (
          <div className="space-y-3 pt-1">
            {riskBadge && (
              <div className={`p-3 rounded-2xl border flex items-center gap-2.5 ${riskBadge.cls}`}>
                <riskBadge.Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider block">
                    {riskBadge.label}
                  </span>
                  <p className="text-xs font-medium mt-0.5 leading-relaxed">
                    {forecastResult.headline}
                  </p>
                </div>
              </div>
            )}

            {/* 未來 3 個月數值卡片網格 */}
            {Array.isArray(forecastResult.forecast) && (
              <div className="grid grid-cols-3 gap-2">
                {forecastResult.forecast.map((item) => {
                  const bal = Math.round(Number(item.projectedBalance) || 0)
                  const isNegative = bal < 0
                  return (
                    <div
                      key={item.month}
                      className={`p-2.5 rounded-2xl border space-y-1 ${
                        isNegative
                          ? 'bg-rose-950/30 border-rose-500/40'
                          : 'bg-slate-950/80 border-slate-800/80'
                      }`}
                    >
                      <p className="text-[11px] font-semibold text-sky-400 tabular-nums">
                        {item.month}
                      </p>
                      <p
                        className={`text-xs font-bold tabular-nums ${
                          isNegative ? 'text-rose-400' : 'text-white'
                        }`}
                      >
                        HK${bal.toLocaleString()}
                      </p>
                      <p className="text-[10px] text-slate-400 tabular-nums">
                        收+${Math.round(Number(item.projectedIncome) || 0).toLocaleString()}
                      </p>
                      <p className="text-[10px] text-rose-400/90 tabular-nums">
                        支-${Math.round(Number(item.projectedExpense) || 0).toLocaleString()}
                      </p>
                      {item.reason && (
                        <p className="text-[10px] text-slate-500 leading-snug pt-0.5">
                          {item.reason}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {Array.isArray(forecastResult.warnings) && forecastResult.warnings.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-400">現金流風險評估</p>
                {forecastResult.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-xs text-amber-200/90">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{w}</span>
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(forecastResult.actionPlan) && forecastResult.actionPlan.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-400">資金調度建議</p>
                {forecastResult.actionPlan.map((act, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                    <Lightbulb className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{act}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. AI 當月財務健康診斷卡片 */}
      {transactions.length > 0 && (
        <div className="p-4 rounded-3xl bg-gradient-to-br from-slate-900 to-emerald-950/30 border border-emerald-500/25 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">AI 本月財務健康診斷</h3>
            </div>
            <button
              type="button"
              onClick={handleRunAiAnalysis}
              disabled={analyzing}
              className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  診斷中...
                </>
              ) : (
                <span>{aiReport ? '重新分析' : '生成分析報告'}</span>
              )}
            </button>
          </div>

          {analyzeError && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{analyzeError}</span>
            </div>
          )}

          {!aiReport && !analyzing && !analyzeError && (
            <p className="text-xs text-slate-400 leading-relaxed">
              點擊「生成分析報告」，AI 將根據本月各分類消費佔比（已自動折合港幣）、高頻商戶與預算執行情況提供個人化理財建議。
            </p>
          )}

          {aiReport && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-950/70 border border-slate-800/80">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex flex-col items-center justify-center shrink-0">
                  <span className="text-base font-bold text-emerald-400 leading-none tabular-nums">
                    {aiReport.score ?? '--'}
                  </span>
                  <span className="text-[9px] text-slate-400 mt-0.5">健康分</span>
                </div>
                <p className="text-xs font-medium text-slate-200 leading-relaxed">
                  {aiReport.summary}
                </p>
              </div>

              {Array.isArray(aiReport.highlights) && aiReport.highlights.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-400">重點觀察</p>
                  {aiReport.highlights.map((item, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-slate-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{item}</span>
                    </div>
                  ))}
                </div>
              )}

              {Array.isArray(aiReport.advice) && aiReport.advice.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-400">行動建議</p>
                  {aiReport.advice.map((item, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-emerald-200/90">
                      <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{item}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. 圓形圖：支出分類佔比 */}
      <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">支出分類佔比（折合 HKD）</h3>
          <span className="text-xs text-slate-400 tabular-nums">
            總支出 HK${Math.round(totalExpense).toLocaleString()}
          </span>
        </div>

        {categoryData.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">本月尚無支出紀錄</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-2">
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
                    outerRadius={72}
                    paddingAngle={3}
                  >
                    {categoryData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="none" />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [`HK$${Number(value).toLocaleString()}`, '金額']}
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
                    <span className="text-slate-300">{item.name}</span>
                    <span className="text-slate-500 tabular-nums">{item.percent}%</span>
                  </div>
                  <span className="font-semibold text-white tabular-nums">
                    ${item.value.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4. 棒形圖：每日收支對比 */}
      <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">每日收支趨勢（折合 HKD）</h3>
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

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyBarData} margin={{ top: 8, right: 4, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis
                dataKey="day"
                tick={{ fill: '#64748b', fontSize: 10 }}
                axisLine={{ stroke: '#1e293b' }}
                tickLine={false}
                interval={4}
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
    </div>
  )
}