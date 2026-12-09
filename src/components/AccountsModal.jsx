// 檔案路徑：ai-bookkeeper/src/components/AccountsModal.jsx
import { useState } from 'react'
import { X, Wallet, Plus, Trash2, RefreshCw, Pencil, Check } from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  SUPPORTED_CURRENCIES,
  formatMoney,
  convertCurrency,
  getRateToHkd
} from '../lib/currency'

const ACCOUNT_COLORS = [
  { id: 'emerald', label: '翡翠綠', dot: 'bg-emerald-500', border: 'border-emerald-500/40' },
  { id: 'sky', label: '天空藍', dot: 'bg-sky-500', border: 'border-sky-500/40' },
  { id: 'amber', label: '琥珀金', dot: 'bg-amber-500', border: 'border-amber-500/40' },
  { id: 'rose', label: '珊瑚紅', dot: 'bg-rose-500', border: 'border-rose-500/40' },
  { id: 'violet', label: '紫羅蘭', dot: 'bg-violet-500', border: 'border-violet-500/40' }
]

export default function AccountsModal({
  onClose,
  accounts,
  accountBalances,
  rates,
  ratesUpdatedAt,
  onRefreshRates,
  refreshingRates,
  onAccountsChanged
}) {
  const [activeSubTab, setActiveSubTab] = useState('accounts') // 'accounts' | 'rates'

  // 新增帳戶表單狀態
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState('HKD')
  const [initialBalance, setInitialBalance] = useState('')
  const [color, setColor] = useState('emerald')
  const [saving, setSaving] = useState(false)

  // 編輯現有帳戶狀態
  const [editingId, setEditingId] = useState(null)
  const [editName, setEditName] = useState('')
  const [editInitial, setEditInitial] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  const handleCreateAccount = async (e) => {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)

    const { error } = await supabase.from('accounts').insert({
      name: name.trim(),
      currency,
      initial_balance: Number(initialBalance) || 0,
      color
    })

    setSaving(false)
    if (!error) {
      setName('')
      setInitialBalance('')
      onAccountsChanged()
    }
  }

  const startEdit = (acc) => {
    setEditingId(acc.id)
    setEditName(acc.name)
    setEditInitial(String(acc.initial_balance))
  }

  const handleSaveEdit = async (id) => {
    if (!editName.trim()) return
    const { error } = await supabase
      .from('accounts')
      .update({
        name: editName.trim(),
        initial_balance: Number(editInitial) || 0
      })
      .eq('id', id)

    if (!error) {
      setEditingId(null)
      onAccountsChanged()
    }
  }

  const handleDeleteAccount = async (id) => {
    const { error } = await supabase.from('accounts').delete().eq('id', id)
    if (!error) {
      setConfirmDeleteId(null)
      onAccountsChanged()
    }
  }

  // 計算所有帳戶折合港幣的總資產
  const totalNetHkd = accounts.reduce((sum, acc) => {
    const nativeBal = accountBalances[acc.id] ?? Number(acc.initial_balance || 0)
    return sum + convertCurrency(nativeBal, acc.currency, 'HKD', rates)
  }, 0)

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 max-h-[88vh] flex flex-col">
        {/* 標題列 */}
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-bold text-white">多帳戶與實時匯率</h3>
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
            onClick={() => setActiveSubTab('accounts')}
            className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
              activeSubTab === 'accounts'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            帳戶資金管理 ({accounts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('rates')}
            className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
              activeSubTab === 'rates'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            實時匯率看板
          </button>
        </div>

        {/* 子分頁一：帳戶列表與新增表單 */}
        {activeSubTab === 'accounts' && (
          <div className="overflow-y-auto space-y-4 pr-1 flex-1 min-h-0">
            {/* 總資產折合卡片 */}
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-400">所有帳戶總資產（折合 HKD）</span>
              <span className="text-base font-bold text-emerald-400 tabular-nums">
                {formatMoney(totalNetHkd, 'HKD')}
              </span>
            </div>

            {/* 已建立的帳戶列表 */}
            {accounts.length > 0 && (
              <div className="space-y-2">
                {accounts.map((acc) => {
                  const currentBal = accountBalances[acc.id] ?? Number(acc.initial_balance || 0)
                  const hkdEq = convertCurrency(currentBal, acc.currency, 'HKD', rates)
                  const colorObj =
                    ACCOUNT_COLORS.find((c) => c.id === acc.color) || ACCOUNT_COLORS[0]
                  const isEditing = editingId === acc.id

                  return (
                    <div
                      key={acc.id}
                      className={`p-3 rounded-2xl bg-slate-950/90 border ${colorObj.border} space-y-2`}
                    >
                      {isEditing ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                              placeholder="帳戶名稱"
                            />
                            <input
                              type="number"
                              step="0.01"
                              value={editInitial}
                              onChange={(e) => setEditInitial(e.target.value)}
                              className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                              placeholder="初始金額"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-2.5 py-1 text-xs text-slate-400 hover:text-white cursor-pointer"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(acc.id)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              儲存
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={`w-2.5 h-2.5 rounded-full ${colorObj.dot}`} />
                              <p className="text-sm font-semibold text-white truncate">{acc.name}</p>
                              <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-800 text-slate-300">
                                {acc.currency}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5 pl-4.5">
                              初始資金 {formatMoney(acc.initial_balance, acc.currency)}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right">
                              <p className="text-sm font-bold text-white tabular-nums">
                                {formatMoney(currentBal, acc.currency)}
                              </p>
                              {acc.currency !== 'HKD' && (
                                <p className="text-[10px] text-slate-400 tabular-nums">
                                  ≈ {formatMoney(hkdEq, 'HKD')}
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => startEdit(acc)}
                              className="p-1.5 text-slate-500 hover:text-sky-400 cursor-pointer"
                              title="編輯帳戶"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            {confirmDeleteId === acc.id ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteAccount(acc.id)}
                                className="px-2 py-1 rounded bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                確認
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(acc.id)}
                                className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                                title="刪除帳戶"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {/* 新增帳戶表單 */}
            <form
              onSubmit={handleCreateAccount}
              className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-3"
            >
              <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
                添加新帳戶
              </p>

              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="帳戶名（如 HSBC）"
                  className="col-span-2 px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                />
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="px-2.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  placeholder="初始資金金額（預設 0）"
                  className="flex-1 px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                />

                <div className="flex items-center gap-1.5 px-2">
                  {ACCOUNT_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setColor(c.id)}
                      className={`w-5 h-5 rounded-full ${c.dot} transition cursor-pointer ${
                        color === c.id ? 'ring-2 ring-white scale-110' : 'opacity-50 hover:opacity-90'
                      }`}
                      title={c.label}
                    />
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold text-xs transition cursor-pointer"
              >
                {saving ? '新增中...' : '確認添加帳戶'}
              </button>
            </form>
          </div>
        )}

        {/* 子分頁二：實時匯率看板 */}
        {activeSubTab === 'rates' && (
          <div className="overflow-y-auto space-y-3 pr-1 flex-1 min-h-0">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                {ratesUpdatedAt
                  ? `更新時間：${new Date(ratesUpdatedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}`
                  : '目前顯示離線備援匯率'}
              </span>
              <button
                type="button"
                onClick={onRefreshRates}
                disabled={refreshingRates}
                className="flex items-center gap-1 text-emerald-400 hover:underline cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingRates ? 'animate-spin' : ''}`} />
                立即刷新
              </button>
            </div>

            <div className="space-y-2">
              {SUPPORTED_CURRENCIES.filter((c) => c.code !== 'HKD').map((c) => {
                const perHkd = Number(rates?.[c.code]) || 1
                const toHkd = getRateToHkd(c.code, rates)

                return (
                  <div
                    key={c.code}
                    className="p-3 rounded-2xl bg-slate-950 border border-slate-800/80 flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-semibold text-white">
                        {c.code} · {c.name}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        1 HKD = {perHkd.toFixed(4)} {c.code}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-semibold text-emerald-400">
                        1 {c.code} = {toHkd.toFixed(4)} HKD
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        100 {c.code} ≈ HK${(toHkd * 100).toFixed(2)}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}