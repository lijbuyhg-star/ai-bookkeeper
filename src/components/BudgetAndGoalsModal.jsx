// 檔案路徑：ai-bookkeeper/src/components/BudgetAndGoalsModal.jsx
import { useState, useEffect } from 'react'
import {
  X,
  Target,
  PiggyBank,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Calendar
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { CATEGORIES, getCategoryMeta } from '../constants/categories'
import { formatMoney } from '../lib/currency'

const GOAL_COLORS = [
  { id: 'emerald', label: '翡翠綠', bar: 'bg-emerald-500', dot: 'bg-emerald-500', border: 'border-emerald-500/40' },
  { id: 'sky', label: '天空藍', bar: 'bg-sky-500', dot: 'bg-sky-500', border: 'border-sky-500/40' },
  { id: 'amber', label: '琥珀金', bar: 'bg-amber-400', dot: 'bg-amber-400', border: 'border-amber-500/40' },
  { id: 'rose', label: '珊瑚紅', bar: 'bg-rose-500', dot: 'bg-rose-500', border: 'border-rose-500/40' },
  { id: 'violet', label: '紫羅蘭', bar: 'bg-violet-500', dot: 'bg-violet-500', border: 'border-violet-500/40' }
]

const EXPENSE_CATEGORIES = CATEGORIES.filter((c) => c.name !== '收入')

export default function BudgetAndGoalsModal({
  onClose,
  initialTab = 'budgets',
  userId,
  monthlyBudget,
  categoryBudgets,
  categoryExpenses,
  savingsGoals,
  onDataChanged
}) {
  const [activeSubTab, setActiveSubTab] = useState(initialTab) // 'budgets' | 'goals'

  // --- 分頁一：模組化預算輸入狀態 ---
  const [totalBudgetInput, setTotalBudgetInput] = useState('')
  const [catBudgetInputs, setCatBudgetInputs] = useState({})
  const [savingBudgets, setSavingBudgets] = useState(false)
  const [budgetSavedMsg, setBudgetSavedMsg] = useState(false)

  // --- 分頁二：存錢目標新增與快速存入狀態 ---
  const [goalName, setGoalName] = useState('')
  const [goalTarget, setGoalTarget] = useState('')
  const [goalCurrent, setGoalCurrent] = useState('')
  const [goalDeadline, setGoalDeadline] = useState('')
  const [goalColor, setGoalColor] = useState('emerald')
  const [savingGoal, setSavingGoal] = useState(false)
  const [depositInputs, setDepositInputs] = useState({})
  const [confirmDeleteGoalId, setConfirmDeleteGoalId] = useState(null)

  useEffect(() => {
    setTotalBudgetInput(monthlyBudget > 0 ? String(monthlyBudget) : '')
    const initialMap = {}
    for (const c of EXPENSE_CATEGORIES) {
      const val = categoryBudgets[c.name]
      initialMap[c.name] = val > 0 ? String(val) : ''
    }
    setCatBudgetInputs(initialMap)
  }, [monthlyBudget, categoryBudgets])

  // 計算所有已設定的分類預算加總，作為參考提示
  const sumOfCategoryBudgets = EXPENSE_CATEGORIES.reduce(
    (sum, c) => sum + (Number(catBudgetInputs[c.name]) || 0),
    0
  )

  // 儲存總預算與各分類模組化預算
  const handleSaveAllBudgets = async (e) => {
    e.preventDefault()
    setSavingBudgets(true)
    setBudgetSavedMsg(false)

    const allKeys = ['TOTAL', ...EXPENSE_CATEGORIES.map((c) => c.name)]
    const rawValues = {
      TOTAL: Number(totalBudgetInput) || 0,
      ...Object.fromEntries(
        EXPENSE_CATEGORIES.map((c) => [c.name, Number(catBudgetInputs[c.name]) || 0])
      )
    }

    const toUpsert = []
    const toDelete = []

    for (const key of allKeys) {
      if (rawValues[key] > 0) {
        toUpsert.push({
          user_id: userId,
          month: 'DEFAULT',
          category: key,
          amount: rawValues[key]
        })
      } else {
        toDelete.push(key)
      }
    }

    if (toUpsert.length > 0) {
      await supabase.from('budgets').upsert(toUpsert, {
        onConflict: 'user_id,month,category'
      })
    }

    if (toDelete.length > 0) {
      await supabase
        .from('budgets')
        .delete()
        .eq('user_id', userId)
        .eq('month', 'DEFAULT')
        .in('category', toDelete)
    }

    setSavingBudgets(false)
    setBudgetSavedMsg(true)
    onDataChanged()
  }

  // 新增存錢目標
  const handleCreateGoal = async (e) => {
    e.preventDefault()
    const targetNum = Number(goalTarget)
    if (!goalName.trim() || targetNum <= 0) return

    setSavingGoal(true)
    const { error } = await supabase.from('savings_goals').insert({
      name: goalName.trim(),
      target_amount: targetNum,
      current_amount: Math.max(0, Number(goalCurrent) || 0),
      deadline: goalDeadline || null,
      color: goalColor
    })

    setSavingGoal(false)
    if (!error) {
      setGoalName('')
      setGoalTarget('')
      setGoalCurrent('')
      setGoalDeadline('')
      onDataChanged()
    }
  }

  // 快速存入或調整已存金額
  const handleAdjustGoalAmount = async (goal, sign) => {
    const delta = Number(depositInputs[goal.id])
    if (!delta || delta <= 0) return

    const nextAmount = Math.max(0, Number(goal.current_amount || 0) + sign * delta)
    const { error } = await supabase
      .from('savings_goals')
      .update({ current_amount: nextAmount })
      .eq('id', goal.id)

    if (!error) {
      setDepositInputs((prev) => ({ ...prev, [goal.id]: '' }))
      onDataChanged()
    }
  }

  const handleDeleteGoal = async (id) => {
    const { error } = await supabase.from('savings_goals').delete().eq('id', id)
    if (!error) {
      setConfirmDeleteGoalId(null)
      onDataChanged()
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 max-h-[88vh] flex flex-col">
        {/* 頂部標題列 */}
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            {activeSubTab === 'budgets' ? (
              <Target className="w-5 h-5 text-emerald-400" />
            ) : (
              <PiggyBank className="w-5 h-5 text-amber-400" />
            )}
            <h3 className="text-base font-bold text-white">模組化預算與存錢目標</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 子分頁切換 */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-950 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setActiveSubTab('budgets')}
            className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
              activeSubTab === 'budgets'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            分類模組預算
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('goals')}
            className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
              activeSubTab === 'goals'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            存錢目標 ({savingsGoals.length})
          </button>
        </div>

        {/* 分頁一：總預算 + 各分類模組化預算設定 */}
        {activeSubTab === 'budgets' && (
          <form
            onSubmit={handleSaveAllBudgets}
            className="overflow-y-auto space-y-4 pr-1 flex-1 min-h-0"
          >
            {/* 每月總預算上限 */}
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-white">每月總預算上限 (HKD)</label>
                {sumOfCategoryBudgets > 0 && (
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    分類加總：HK${sumOfCategoryBudgets.toLocaleString()}
                  </span>
                )}
              </div>
              <input
                type="number"
                min="0"
                step="100"
                value={totalBudgetInput}
                onChange={(e) => setTotalBudgetInput(e.target.value)}
                placeholder="例如：15000（留空表示不設上限）"
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* 各分類獨立預算上限 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-slate-300">各分類每月預算上限</span>
                <span className="text-[11px] text-slate-500">留空即不限制該分類</span>
              </div>

              <div className="space-y-2">
                {EXPENSE_CATEGORIES.map((cat) => {
                  const meta = getCategoryMeta(cat.name)
                  const IconComponent = meta.icon
                  const spent = Math.round(categoryExpenses[cat.name] || 0)
                  const cap = Number(catBudgetInputs[cat.name]) || 0
                  const isOver = cap > 0 && spent > cap

                  return (
                    <div
                      key={cat.name}
                      className="p-2.5 rounded-2xl bg-slate-950/90 border border-slate-800/80 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-xl ${meta.bg} flex items-center justify-center shrink-0`}
                        >
                          <IconComponent className={`w-4 h-4 ${meta.color}`} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white">{cat.name}</p>
                          <p
                            className={`text-[10px] tabular-nums ${
                              isOver ? 'text-rose-400 font-medium' : 'text-slate-500'
                            }`}
                          >
                            本月已用 HK${spent.toLocaleString()}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs text-slate-500">HK$</span>
                        <input
                          type="number"
                          min="0"
                          step="50"
                          value={catBudgetInputs[cat.name] ?? ''}
                          onChange={(e) =>
                            setCatBudgetInputs((prev) => ({
                              ...prev,
                              [cat.name]: e.target.value
                            }))
                          }
                          placeholder="不限"
                          className="w-24 px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-right text-white focus:outline-none focus:border-emerald-500 tabular-nums"
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {budgetSavedMsg && (
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>預算設定已更新並自動套用至所有月份！</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingBudgets}
              className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm rounded-xl transition cursor-pointer"
            >
              {savingBudgets ? '儲存中...' : '儲存所有預算設定'}
            </button>
          </form>
        )}

        {/* 分頁二：存錢目標管理 */}
        {activeSubTab === 'goals' && (
          <div className="overflow-y-auto space-y-4 pr-1 flex-1 min-h-0">
            {/* 現有存錢目標列表 */}
            {savingsGoals.length > 0 && (
              <div className="space-y-3">
                {savingsGoals.map((goal) => {
                  const current = Number(goal.current_amount || 0)
                  const target = Number(goal.target_amount || 1)
                  const pct = Math.min(Math.round((current / target) * 100), 100)
                  const remaining = Math.max(0, target - current)
                  const isDone = current >= target
                  const colorObj =
                    GOAL_COLORS.find((c) => c.id === goal.color) || GOAL_COLORS[0]

                  // 若有設定截止日期，計算距離期限與每月建議存入金額
                  let deadlineHint = null
                  if (goal.deadline && !isDone) {
                    const diffMs = new Date(goal.deadline).getTime() - Date.now()
                    const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24))
                    if (daysLeft > 0) {
                      const monthsLeft = Math.max(1, Math.ceil(daysLeft / 30))
                      const perMonth = Math.ceil(remaining / monthsLeft)
                      deadlineHint = `距 ${goal.deadline} 剩 ${daysLeft} 天 · 建議每月存 HK$${perMonth.toLocaleString()}`
                    } else {
                      deadlineHint = `目標日期 ${goal.deadline} 已到`
                    }
                  }

                  return (
                    <div
                      key={goal.id}
                      className={`p-3.5 rounded-2xl bg-slate-950 border ${colorObj.border} space-y-2.5`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={`w-2.5 h-2.5 rounded-full ${colorObj.dot}`} />
                            <h4 className="text-sm font-bold text-white">{goal.name}</h4>
                            {isDone && (
                              <span className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-500/20 text-emerald-300 font-semibold">
                                已達標
                              </span>
                            )}
                          </div>
                          {deadlineHint && (
                            <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-500" />
                              {deadlineHint}
                            </p>
                          )}
                        </div>

                        {confirmDeleteGoalId === goal.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteGoal(goal.id)}
                            className="px-2 py-1 rounded bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            確認刪除
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteGoalId(goal.id)}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                            title="刪除目標"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* 進度數字與進度條 */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="text-slate-300 font-semibold">
                            {formatMoney(current, 'HKD')}{' '}
                            <span className="text-slate-500 font-normal">
                              / {formatMoney(target, 'HKD')}
                            </span>
                          </span>
                          <span className="font-bold text-emerald-400">{pct}%</span>
                        </div>
                        <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${colorObj.bar}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {/* 快速存入 / 調整金額列 */}
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="number"
                          min="1"
                          step="10"
                          value={depositInputs[goal.id] ?? ''}
                          onChange={(e) =>
                            setDepositInputs((prev) => ({
                              ...prev,
                              [goal.id]: e.target.value
                            }))
                          }
                          placeholder="輸入金額 (HKD)"
                          className="flex-1 px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleAdjustGoalAmount(goal, 1)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
                        >
                          + 存入
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdjustGoalAmount(goal, -1)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
                          title="扣減已存金額"
                        >
                          - 提領
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* 新增存錢目標表單 */}
            <form
              onSubmit={handleCreateGoal}
              className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-3"
            >
              <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-amber-400" />
                建立新存錢目標
              </p>

              <input
                type="text"
                required
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                placeholder="目標名稱（例如：日本東京旅行、緊急備用金）"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  required
                  min="1"
                  step="100"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  placeholder="目標金額 (HKD)"
                  className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                />
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={goalCurrent}
                  onChange={(e) => setGoalCurrent(e.target.value)}
                  placeholder="目前已存 (預設 0)"
                  className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-1">
                  <span className="text-[11px] text-slate-400 shrink-0">目標日期：</span>
                  <input
                    type="date"
                    value={goalDeadline}
                    onChange={(e) => setGoalDeadline(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center gap-1.5 px-1">
                  {GOAL_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setGoalColor(c.id)}
                      className={`w-5 h-5 rounded-full ${c.dot} transition cursor-pointer ${
                        goalColor === c.id ? 'ring-2 ring-white scale-110' : 'opacity-50 hover:opacity-90'
                      }`}
                      title={c.label}
                    />
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={savingGoal || !goalName.trim() || !goalTarget}
                className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-semibold text-xs transition cursor-pointer"
              >
                {savingGoal ? '建立中...' : '新增存錢目標'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  )
}