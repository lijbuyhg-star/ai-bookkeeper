// 檔案路徑：ai-bookkeeper/src/components/CalendarView.jsx
import { useState, useMemo, useEffect } from 'react'
import { getCategoryMeta, getTodayLocal } from '../constants/categories'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

export default function CalendarView({ currentMonth, transactions }) {
  const todayStr = getTodayLocal()
  const [selectedDate, setSelectedDate] = useState(() =>
    todayStr.startsWith(currentMonth) ? todayStr : `${currentMonth}-01`
  )

  // 切換月份時自動將選取日期重設到該月今天或 1 號
  useEffect(() => {
    setSelectedDate(todayStr.startsWith(currentMonth) ? todayStr : `${currentMonth}-01`)
  }, [currentMonth, todayStr])

  // 彙整每日收入與支出總額
  const dailyTotals = useMemo(() => {
    const map = {}
    for (const tx of transactions) {
      const d = tx.transaction_date
      if (!map[d]) map[d] = { expense: 0, income: 0 }
      if (tx.type === 'income') {
        map[d].income += Number(tx.amount)
      } else {
        map[d].expense += Number(tx.amount)
      }
    }
    return map
  }, [transactions])

  // 計算當月日曆格子陣列
  const calendarDays = useMemo(() => {
    const [year, month] = currentMonth.split('-').map(Number)
    const firstWeekday = new Date(year, month - 1, 1).getDay()
    const daysInMonth = new Date(year, month, 0).getDate()

    const cells = []
    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null)
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${currentMonth}-${String(day).padStart(2, '0')}`
      cells.push({
        day,
        dateStr,
        totals: dailyTotals[dateStr] || { expense: 0, income: 0 }
      })
    }
    return cells
  }, [currentMonth, dailyTotals])

  // 篩選出目前點擊日期的交易明細
  const selectedTransactions = useMemo(
    () => transactions.filter((tx) => tx.transaction_date === selectedDate),
    [transactions, selectedDate]
  )

  const selectedDayStats = dailyTotals[selectedDate] || { expense: 0, income: 0 }

  return (
    <div className="space-y-4">
      {/* 月曆主體卡片 */}
      <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800/80 space-y-3">
        {/* 星期表頭 */}
        <div className="grid grid-cols-7 text-center">
          {WEEKDAYS.map((w, idx) => (
            <span
              key={w}
              className={`text-[11px] font-semibold ${
                idx === 0 || idx === 6 ? 'text-slate-500' : 'text-slate-400'
              }`}
            >
              {w}
            </span>
          ))}
        </div>

        {/* 日期格子 */}
        <div className="grid grid-cols-7 gap-1">
          {calendarDays.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="h-14" />
            }

            const isSelected = cell.dateStr === selectedDate
            const isToday = cell.dateStr === todayStr
            const hasActivity = cell.totals.expense > 0 || cell.totals.income > 0

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => setSelectedDate(cell.dateStr)}
                className={`h-14 rounded-xl p-1 flex flex-col items-center justify-between border transition cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-500/15 border-emerald-400'
                    : hasActivity
                    ? 'bg-slate-950/80 border-slate-800/80 hover:border-slate-700'
                    : 'bg-transparent border-transparent hover:bg-slate-800/40'
                }`}
              >
                <span
                  className={`text-xs font-semibold tabular-nums leading-none mt-0.5 ${
                    isToday
                      ? 'px-1.5 py-0.5 rounded-full bg-emerald-500 text-slate-950'
                      : isSelected
                      ? 'text-emerald-300'
                      : 'text-slate-300'
                  }`}
                >
                  {cell.day}
                </span>

                <div className="w-full flex flex-col items-center leading-tight overflow-hidden">
                  {cell.totals.income > 0 && (
                    <span className="text-[9px] font-medium text-emerald-400 truncate max-w-full tabular-nums">
                      +{Math.round(cell.totals.income)}
                    </span>
                  )}
                  {cell.totals.expense > 0 && (
                    <span className="text-[9px] font-medium text-rose-400 truncate max-w-full tabular-nums">
                      -{Math.round(cell.totals.expense)}
                    </span>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* 點選日期的當日收支明細 */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-semibold text-slate-300 tabular-nums">
            {selectedDate} 消費明細
          </h3>
          <div className="flex items-center gap-3 text-xs tabular-nums">
            {selectedDayStats.income > 0 && (
              <span className="text-emerald-400">
                收入 +${selectedDayStats.income.toLocaleString()}
              </span>
            )}
            <span className="text-slate-400">
              支出 <strong className="text-white">${selectedDayStats.expense.toLocaleString()}</strong>
            </span>
          </div>
        </div>

        {selectedTransactions.length === 0 ? (
          <div className="py-8 text-center rounded-2xl bg-slate-900/40 border border-slate-800/60">
            <p className="text-xs text-slate-500">這一天沒有任何記帳紀錄</p>
          </div>
        ) : (
          <div className="space-y-2">
            {selectedTransactions.map((tx) => {
              const meta = getCategoryMeta(tx.category)
              const IconComponent = meta.icon
              const isIncome = tx.type === 'income'

              return (
                <div
                  key={tx.id}
                  className="p-3 rounded-2xl bg-slate-900 border border-slate-800/80 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl ${meta.bg} flex items-center justify-center shrink-0`}
                    >
                      <IconComponent className={`w-4 h-4 ${meta.color}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{tx.merchant}</p>
                      <p className="text-[11px] text-slate-400">{tx.category}</p>
                    </div>
                  </div>
                  <span
                    className={`text-sm font-semibold tabular-nums shrink-0 ${
                      isIncome ? 'text-emerald-400' : 'text-white'
                    }`}
                  >
                    {isIncome ? '+' : '-'}${Number(tx.amount).toLocaleString()}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}