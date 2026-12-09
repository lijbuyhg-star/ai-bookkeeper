// 檔案路徑：ai-bookkeeper/src/components/BudgetAndGoalsModal.jsx
import { useState, useEffect } from 'react'
import { X, Target, PiggyBank, Plus, Trash2, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { CATEGORIES } from '../constants/categories'

const GOAL_COLORS = [
  { id: 'emerald', label: '翡翠綠', cls: 'bg-emerald-500' },
  { id: 'sky', label: '天空藍', cls: 'bg-sky-500' },
  { id: 'amber', label: '琥珀金', cls: 'bg-amber-400' },
  { id: 'rose', label: '玫瑰紅', cls: 'bg-rose-500' },
  { id: 'violet', label: '紫羅蘭', cls: 'bg-violet-500' }
]

export default function BudgetAndGoalsModal({
  onClose,
  initialTab = 'budgets',
  ledgerId,
  userId,
  monthlyBudget,
  categoryBudgets,
  savingsGoals,
  onDataChanged
}) {
  const [tab, setTab] = useState(initialTab)

  // 預算表單狀態
  const [totalCapInput, setTotalCapInput] = useState('')
  const [catCapInputs, setCatCapInputs] = useState({})
  const [savingBudgets, setSavingBudgets] = useState(false)
  const [budgetSavedMsg, setBudgetSavedMsg] = useState(false)

  // 存錢目標表單狀態
  const [goalName, setGoalName] = useState('')
  const [goalTarget, setGoalTarget] = useState('')
  const [goalColor, setGoalColor] = useState('emerald')
  const [creatingGoal, setCreatingGoal] = useState(false)
  const [depositInputs, setDepositInputs] = useState({})

  useEffect(() => {
    setTotalCapInput(monthlyBudget > 0 ? String(monthlyBudget) : '')
    const initialCats = {}
    for (const c of CATEGORIES) {
      if (c.name === '收入') continue
      initialCats[c.name] = categoryBudgets[c.name] ? String(categoryBudgets[c.name]) : ''
    }
    setCatCapInputs(initialCats)
  }, [monthlyBudget, categoryBudgets])

  // 儲存總預算與分類預算（寫入當前 ledger_id）
  const handleSaveBudgets = async (e) => {
    e.preventDefault()
    if (!ledgerId || savingBudgets) return
    setSavingBudgets(true)
    setBudgetSavedMsg(false)

    const entries = [
      { category: 'TOTAL', amount: Math.max(0, Number(totalCapInput) || 0) },
      ...CATEGORIES.filter((c) => c.name !== '收入').map((c) => ({
        category: c.name,
        amount: Math.max(0, Number(catCapInputs[c.name]) || 0)
      }))
    ]

    const { data: existingRows } = await supabase
      .from('budgets')
      .select('id, category')
      .eq('ledger_id', ledgerId)
      .eq('month', 'DEFAULT')

    const existingMap = {}
    for (const r of existingRows || []) {
      existingMap[r.category] = r.id
    }

    for (const item of entries) {
      const existingId = existingMap[item.category]
      if (existingId) {
        await supabase.from('budgets').update({ amount: item.amount }).eq('id', existingId)
      } else if (item.amount > 0) {
        await supabase.from('budgets').insert({
          ledger_id: ledgerId,
          user_id: userId,
          month: 'DEFAULT',
          category: item.category,
          amount: item.amount
        })
      }
    }

    setSavingBudgets(false)
    setBudgetSavedMsg(true)
    onDataChanged()
    setTimeout(() => setBudgetSavedMsg(false), 2000)
  }

  // 新增存錢目標
  const handleCreateGoal = async (e) => {
    e.preventDefault()
    if (!goalName.trim() || !goalTarget || Number(goalTarget) <= 0 || !ledgerId) return

    setCreatingGoal(true)
    const { error } = await supabase.from('savings_goals').insert({
      ledger_id: ledgerId,
      user_id: userId,
      name: goalName.trim(),
      target_amount: Number(goalTarget),
      current_amount: 0,
      color: goalColor
    })

    setCreatingGoal(false)
    if (!error) {
      setGoalName('')
      setGoalTarget('')
      onDataChanged()
    }
  }

  // 存入一筆資金至存錢目標
  const handleDepositGoal = async (goal, deltaAmount) => {
    const val = Number(deltaAmount)
    if (!val || val <= 0) return
    const nextAmount = Number(goal.current_amount || 0) + val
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
    if (!error) onDataChanged()
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => setTab('budgets')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                tab === 'budgets'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              預算上限
            </button>
            <button
              type="button"
              onClick={() => setTab('goals')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                tab === 'goals'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <PiggyBank className="w-3.5 h-3.5" />
              存錢目標
            </button>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {tab === 'budgets' ? (
          <form onSubmit={handleSaveBudgets} className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-1.5">
              <label className="block text-xs font-semibold text-emerald-400">
                每月總支出預算上限（HKD）
              </label>
              <input
                type="number"
                min="0"
                step="100"
                value={totalCapInput}
                onChange={(e) => setTotalCapInput(e.target.value)}
                placeholder="例如：15000（留空代表不設限）"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-400">各分類每月預算上限（選填，HKD）</p>
              <div className="grid grid-cols-2 gap-2.5">
                {CATEGORIES.filter((c) => c.name !== '收入').map((c) => (
                  <div
                    key={c.name}
                    className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1"
                  >
                    <label className="text-[11px] text-slate-300 font-medium block">{c.name}</label>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={catCapInputs[c.name] || ''}
                      onChange={(e) =>
                        setCatCapInputs((prev) => ({ ...prev, [c.name]: e.target.value }))
                      }
                      placeholder="不設限"
                      className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingBudgets}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition cursor-pointer"
            >
              {savingBudgets ? '儲存中...' : budgetSavedMsg ? '已儲存預算設定！' : '儲存預算設定'}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {/* 現有存錢目標列表 */}
            <div className="space-y-2.5">
              {savingsGoals.map((g) => {
                const current = Number(g.current_amount || 0)
                const target = Number(g.target_amount || 1)
                const pct = Math.min(Math.round((current / target) * 100), 100)
                return (
                  <div
                    key={g.id}
                    className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-bold text-white">{g.name}</p>
                        <p className="text-xs text-slate-400 tabular-nums">
                          已存 HK${Math.round(current).toLocaleString()} / 目標 $
                          {Math.round(target).toLocaleString()} ({pct}%)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteGoal(g.id)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                        title="刪除目標"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDepositGoal(g, 500)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-amber-400/50 text-[11px] text-amber-300 font-medium cursor-pointer"
                      >
                        +$500
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDepositGoal(g, 1000)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-amber-400/50 text-[11px] text-amber-300 font-medium cursor-pointer"
                      >
                        +$1,000
                      </button>
                      <input
                        type="number"
                        min="1"
                        placeholder="自訂金額"
                        value={depositInputs[g.id] || ''}
                        onChange={(e) =>
                          setDepositInputs((prev) => ({ ...prev, [g.id]: e.target.value }))
                        }
                        className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleDepositGoal(g, depositInputs[g.id])}
                        className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
                      >
                        存入
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* 新增存錢目標 */}
            <form
              onSubmit={handleCreateGoal}
              className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3"
            >
              <p className="text-xs font-semibold text-amber-400 flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" />
                新增存錢目標
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                  placeholder="目標名稱（如：日本旅行）"
                  className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <input
                  type="number"
                  min="1"
                  required
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  placeholder="目標金額 (HKD)"
                  className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">進度條顏色：</span>
                {GOAL_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setGoalColor(c.id)}
                    className={`w-5 h-5 rounded-full ${c.cls} ${
                      goalColor === c.id ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-950' : 'opacity-60'
                    } cursor-pointer`}
                  />
                ))}
              </div>

              <button
                type="submit"
                disabled={creatingGoal}
                className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {creatingGoal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '建立存錢目標'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  )
}