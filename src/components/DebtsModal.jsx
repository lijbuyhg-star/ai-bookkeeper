// 檔案路徑：ai-bookkeeper/src/components/DebtsModal.jsx
import { useState, useMemo } from 'react'
import {
  X,
  HandCoins,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle2,
  Trash2,
  Plus,
  Loader2
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { SUPPORTED_CURRENCIES, convertCurrency, formatMoney } from '../lib/currency'
import { getTodayLocal } from '../constants/categories'
import { sanitizeDecimalInput } from '../lib/numberInput'

export default function DebtsModal({ onClose, userId, debts = [], rates = {}, onDebtsChanged }) {
  const [filterDirection, setFilterDirection] = useState('all') // 'all' | 'lend' | 'borrow'
  const [direction, setDirection] = useState('lend') // 'lend' (借出) | 'borrow' (借入)
  const [personName, setPersonName] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('HKD')
  const [recordDate, setRecordDate] = useState(getTodayLocal())
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // 部分還款輸入狀態
  const [repayDebtId, setRepayDebtId] = useState(null)
  const [repayAmount, setRepayAmount] = useState('')
  const [updatingId, setUpdatingId] = useState(null)

  const summary = useMemo(() => {
    let totalLendOpenHkd = 0
    let totalBorrowOpenHkd = 0

    for (const d of debts) {
      if (d.status === 'settled') continue
      const remaining = Math.max(0, Number(d.amount || 0) - Number(d.settled_amount || 0))
      const hkdVal = convertCurrency(remaining, d.currency || 'HKD', 'HKD', rates)
      if (d.direction === 'lend') {
        totalLendOpenHkd += hkdVal
      } else {
        totalBorrowOpenHkd += hkdVal
      }
    }

    return {
      lendHkd: totalLendOpenHkd,
      borrowHkd: totalBorrowOpenHkd,
      netHkd: totalLendOpenHkd - totalBorrowOpenHkd
    }
  }, [debts, rates])

  const filteredDebts = useMemo(() => {
    return debts.filter((d) => {
      if (filterDirection === 'all') return true
      return d.direction === filterDirection
    })
  }, [debts, filterDirection])

  const handleAddDebt = async (e) => {
    e.preventDefault()
    const numAmt = parseFloat(amount)
    if (!personName.trim() || !numAmt || numAmt <= 0) {
      setErrorMsg('請填寫對象名稱與有效金額')
      return
    }

    setSubmitting(true)
    setErrorMsg('')

    const { error } = await supabase.from('debts').insert({
      user_id: userId,
      direction,
      person_name: personName.trim(),
      amount: numAmt,
      settled_amount: 0,
      currency,
      record_date: recordDate || getTodayLocal(),
      due_date: dueDate || null,
      note: note.trim() || null,
      status: 'open'
    })

    setSubmitting(false)
    if (error) {
      setErrorMsg('新增借貸紀錄失敗：' + error.message)
      return
    }

    setPersonName('')
    setAmount('')
    setDueDate('')
    setNote('')
    onDebtsChanged?.()
  }

  const handleSettleFull = async (debt) => {
    setUpdatingId(debt.id)
    const { error } = await supabase
      .from('debts')
      .update({
        settled_amount: Number(debt.amount),
        status: 'settled'
      })
      .eq('id', debt.id)

    setUpdatingId(null)
    if (!error) {
      onDebtsChanged?.()
    }
  }

  const handlePartialRepaySubmit = async (debt) => {
    const addSettled = parseFloat(repayAmount)
    if (!addSettled || addSettled <= 0) return

    setUpdatingId(debt.id)
    const totalAmt = Number(debt.amount || 0)
    const nextSettled = Math.min(totalAmt, Number(debt.settled_amount || 0) + addSettled)
    const isDone = nextSettled >= totalAmt

    const { error } = await supabase
      .from('debts')
      .update({
        settled_amount: nextSettled,
        status: isDone ? 'settled' : 'open'
      })
      .eq('id', debt.id)

    setUpdatingId(null)
    setRepayDebtId(null)
    setRepayAmount('')
    if (!error) {
      onDebtsChanged?.()
    }
  }

  const handleDeleteDebt = async (id) => {
    setUpdatingId(id)
    const { error } = await supabase.from('debts').delete().eq('id', id)
    setUpdatingId(null)
    if (!error) {
      onDebtsChanged?.()
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 max-h-[90vh] flex flex-col">
        {/* 標題列 */}
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <HandCoins className="w-5 h-5 text-violet-400" />
            <h3 className="text-base font-bold text-white">借出／借入紀錄管理</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 待收與待還總覽 */}
        <div className="grid grid-cols-2 gap-2.5 shrink-0">
          <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25">
            <span className="text-[11px] text-emerald-300 flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5" />
              借出待收（別人欠我）
            </span>
            <p className="text-base font-bold text-emerald-400 mt-1 tabular-nums">
              +HK${Math.round(summary.lendHkd).toLocaleString()}
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25">
            <span className="text-[11px] text-rose-300 flex items-center gap-1">
              <ArrowDownLeft className="w-3.5 h-3.5" />
              借入待還（我欠別人）
            </span>
            <p className="text-base font-bold text-rose-400 mt-1 tabular-nums">
              -HK${Math.round(summary.borrowHkd).toLocaleString()}
            </p>
          </div>
        </div>

        <div className="overflow-y-auto space-y-4 pr-1 flex-1 min-h-0">
          {/* 新增借貸表單 */}
          <form
            onSubmit={handleAddDebt}
            className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-3"
          >
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-900 rounded-xl">
              <button
                type="button"
                onClick={() => setDirection('lend')}
                className={`py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  direction === 'lend'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                借出（別人欠我）
              </button>
              <button
                type="button"
                onClick={() => setDirection('borrow')}
                className={`py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  direction === 'borrow'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                借入（我欠別人）
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                placeholder={direction === 'lend' ? '借款人（如：Alex）' : '債權人（如：陳先生）'}
                className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-violet-400"
              />
              <div className="flex gap-1.5">
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="px-2 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(e) => setAmount(sanitizeDecimalInput(e.target.value))}
                  placeholder="金額（整數/小數）"
                  className="w-full px-2.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-violet-400 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-[10px] text-slate-500 block mb-0.5">發生日期</span>
                <input
                  type="date"
                  value={recordDate}
                  onChange={(e) => setRecordDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block mb-0.5">預計還款日（選填）</span>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="事由備註（如：代墊晚餐、演唱會門票）"
                className="flex-1 px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-violet-400"
              />
              <button
                type="submit"
                disabled={submitting}
                className="px-3.5 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>記錄</span>
              </button>
            </div>

            {errorMsg && <p className="text-[11px] text-rose-400">{errorMsg}</p>}
          </form>

          {/* 篩選列 */}
          <div className="flex items-center gap-1.5">
            {[
              { key: 'all', label: `全部 (${debts.length})` },
              { key: 'lend', label: '借出' },
              { key: 'borrow', label: '借入' }
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterDirection(tab.key)}
                className={`px-3 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                  filterDirection === tab.key
                    ? 'bg-violet-500/20 border-violet-500/60 text-violet-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* 借貸明細清單 */}
          {filteredDebts.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">目前沒有相關借出或借入紀錄</p>
          ) : (
            <div className="space-y-2.5">
              {filteredDebts.map((debt) => {
                const isLend = debt.direction === 'lend'
                const total = Number(debt.amount || 0)
                const settled = Number(debt.settled_amount || 0)
                const remaining = Math.max(0, total - settled)
                const isSettled = debt.status === 'settled' || remaining <= 0
                const pct = total > 0 ? Math.min(100, Math.round((settled / total) * 100)) : 100

                return (
                  <div
                    key={debt.id}
                    className={`p-3.5 rounded-2xl border space-y-2 ${
                      isSettled
                        ? 'bg-slate-950/50 border-slate-800/60 opacity-65'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                              isLend
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {isLend ? '借出' : '借入'}
                          </span>
                          <span className="text-sm font-bold text-white">{debt.person_name}</span>
                          {isSettled && (
                            <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                              已結清
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {debt.record_date}
                          {debt.due_date ? ` · 預計還款：${debt.due_date}` : ''}
                          {debt.note ? ` · ${debt.note}` : ''}
                        </p>
                      </div>

                      <div className="text-right tabular-nums">
                        <p
                          className={`text-sm font-bold ${
                            isSettled
                              ? 'text-slate-400 line-through'
                              : isLend
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {formatMoney(remaining, debt.currency)}
                        </p>
                        {settled > 0 && !isSettled && (
                          <p className="text-[10px] text-slate-500">
                            總額 {formatMoney(total, debt.currency)}
                          </p>
                        )}
                      </div>
                    </div>

                    {!isSettled && (
                      <>
                        <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isLend ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        {repayDebtId === debt.id ? (
                          <div className="flex items-center gap-1.5 pt-1">
                            <input
                              type="text"
                              inputMode="decimal"
                              autoFocus
                              value={repayAmount}
                              onChange={(e) => setRepayAmount(sanitizeDecimalInput(e.target.value))}
                              placeholder={`輸入還款金額（最多 ${remaining}）`}
                              className="flex-1 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white focus:outline-none tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => handlePartialRepaySubmit(debt)}
                              disabled={updatingId === debt.id}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs cursor-pointer"
                            >
                              確認
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRepayDebtId(null)
                                setRepayAmount('')
                              }}
                              className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRepayDebtId(debt.id)
                                setRepayAmount('')
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                            >
                              部分還款
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSettleFull(debt)}
                              disabled={updatingId === debt.id}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-[11px] text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                            >
                              全額結清
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDebt(debt.id)}
                              disabled={updatingId === debt.id}
                              className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                              title="刪除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}