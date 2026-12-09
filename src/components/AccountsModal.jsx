// 檔案路徑：ai-bookkeeper/src/components/AccountsModal.jsx
import { useState } from 'react'
import { X, Wallet, Plus, Trash2, RefreshCw, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { SUPPORTED_CURRENCIES, convertCurrency, formatMoney } from '../lib/currency'

export default function AccountsModal({
  onClose,
  ledgerId,
  accounts,
  accountBalances,
  rates,
  ratesUpdatedAt,
  onRefreshRates,
  refreshingRates,
  onAccountsChanged
}) {
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState('HKD')
  const [initialBalance, setInitialBalance] = useState('')
  const [adding, setAdding] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  const handleAddAccount = async (e) => {
    e.preventDefault()
    if (!name.trim() || !ledgerId || adding) return

    setAdding(true)
    const { error } = await supabase.from('accounts').insert({
      ledger_id: ledgerId,
      name: name.trim(),
      currency,
      initial_balance: Number(initialBalance) || 0
    })

    setAdding(false)
    if (!error) {
      setName('')
      setInitialBalance('')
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

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-bold text-white">管理帳戶與實時匯率</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 實時匯率狀態列 */}
        <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">
              實時匯率基準（折合 HKD）
              {ratesUpdatedAt && (
                <span className="text-[10px] text-slate-500 ml-1.5">
                  更新：{new Date(ratesUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={onRefreshRates}
              disabled={refreshingRates}
              className="text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${refreshingRates ? 'animate-spin' : ''}`} />
              刷新
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[11px] tabular-nums">
            {SUPPORTED_CURRENCIES.filter((c) => c.code !== 'HKD').map((c) => {
              const rate = convertCurrency(1, c.code, 'HKD', rates)
              return (
                <div
                  key={c.code}
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800/80 flex items-center justify-between"
                >
                  <span className="text-slate-400">{c.code}</span>
                  <span className="text-slate-200 font-medium">{rate.toFixed(3)}</span>
                </div>
              )
            })}
          </div>
        </div>

        {/* 現有帳戶列表 */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-400">目前帳本帳戶 ({accounts.length})</p>
          {accounts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center rounded-2xl bg-slate-950/60 border border-slate-800/60">
              尚未建立帳戶，請在下方新增（如：匯豐銀行、信用卡、支付寶）
            </p>
          ) : (
            <div className="space-y-2">
              {accounts.map((acc) => {
                const currentBal = accountBalances[acc.id] ?? Number(acc.initial_balance || 0)
                const hkdEquiv = convertCurrency(currentBal, acc.currency, 'HKD', rates)
                return (
                  <div
                    key={acc.id}
                    className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-white">{acc.name}</span>
                        <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-800 text-slate-300">
                          {acc.currency}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                        結餘：<strong className="text-white">{formatMoney(currentBal, acc.currency)}</strong>
                        {acc.currency !== 'HKD' && (
                          <span className="text-slate-500 ml-1.5">
                            (≈ HK${Math.round(hkdEquiv).toLocaleString()})
                          </span>
                        )}
                      </p>
                    </div>

                    {confirmDeleteId === acc.id ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteAccount(acc.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500 text-white text-xs font-medium cursor-pointer"
                      >
                        確認刪除
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(acc.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                        title="刪除帳戶"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* 新增帳戶表單 */}
        <form
          onSubmit={handleAddAccount}
          className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3"
        >
          <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" />
            新增帳戶
          </p>

          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="帳戶名稱"
              className="col-span-2 px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            />
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="px-2.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              期初餘額（信用卡負債可填負數，如 -3500）
            </label>
            <input
              type="number"
              step="0.01"
              value={initialBalance}
              onChange={(e) => setInitialBalance(e.target.value)}
              placeholder="0.00"
              className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={adding}
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            {adding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '新增帳戶'}
          </button>
        </form>
      </div>
    </div>
  )
}