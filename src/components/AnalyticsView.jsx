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
  XAxis,
  YAxis,
  CartesianGrid
} from 'recharts'
import { Sparkles, Loader2, AlertCircle, CheckCircle2, Lightbulb } from 'lucide-react'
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

export default function AnalyticsView({
  currentMonth,
  transactions,
  totalExpense,
  totalIncome,
  monthlyBudget
}) {
  const [aiReport, setAiReport] = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzeError, setAnalyzeError] = useState('')

  useEffect(() => {
    setAiReport(null)
    setAnalyzeError('')
  }, [currentMonth])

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

  if (transactions.length === 0) {
    return (
      <div className="py-12 text-center rounded-3xl bg-slate-900/40 border border-slate-800/60">
        <p className="text-sm text-slate-400">這個月還沒有足夠數據繪製圖表</p>
        <p className="text-xs text-slate-500 mt-1">新增幾筆收支或匯入月結單後即可檢視分析</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-3xl bg-gradient-to-br from-slate-900 to-emerald-950/30 border border-emerald-500/25 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">AI 財務健康診斷</h3>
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