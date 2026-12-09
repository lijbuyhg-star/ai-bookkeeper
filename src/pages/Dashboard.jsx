// 檔案路徑：ai-bookkeeper/src/pages/Dashboard.jsx
import { useEffect, useState, useCallback, useRef } from 'react'
import {
  LogOut,
  Plus,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Target,
  X,
  Loader2,
  Sparkles,
  Send,
  CheckCircle2,
  AlertCircle,
  FileText,
  Upload,
  Lock,
  CheckSquare,
  Square
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { extractTextFromPdf } from '../lib/pdfParser'
import {
  CATEGORIES,
  getCategoryMeta,
  getTodayLocal,
  getCurrentMonthLocal
} from '../constants/categories'

export default function Dashboard({ session }) {
  // 當前檢視的月份 (YYYY-MM)
  const [currentMonth, setCurrentMonth] = useState(getCurrentMonthLocal())
  const [transactions, setTransactions] = useState([])
  const [monthlyBudget, setMonthlyBudget] = useState(0)
  const [loading, setLoading] = useState(true)

  // AI 一句話記帳狀態
  const [aiInput, setAiInput] = useState('')
  const [aiParsing, setAiParsing] = useState(false)
  const [aiFeedback, setAiFeedback] = useState(null)

  // 彈窗與互動狀態
  const [showAddModal, setShowAddModal] = useState(false)
  const [showBudgetModal, setShowBudgetModal] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  // PDF 月結單解析與預覽匯入狀態
  const [showPdfModal, setShowPdfModal] = useState(false)
  const [pdfFile, setPdfFile] = useState(null)
  const [pdfPassword, setPdfPassword] = useState('')
  const [pdfNeedsPassword, setPdfNeedsPassword] = useState(false)
  const [pdfStatusText, setPdfStatusText] = useState('')
  const [pdfError, setPdfError] = useState('')
  const [pdfPreviewList, setPdfPreviewList] = useState([])
  const [pdfImporting, setPdfImporting] = useState(false)
  const fileInputRef = useRef(null)

  // 手動新增記帳表單欄位
  const [txType, setTxType] = useState('expense')
  const [merchant, setMerchant] = useState('')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('餐飲')
  const [txDate, setTxDate] = useState(getTodayLocal())
  const [note, setNote] = useState('')

  // 預算設定欄位
  const [budgetInput, setBudgetInput] = useState('')

  // 載入指定月份的交易紀錄與預算設定
  const fetchMonthData = useCallback(async () => {
    setLoading(true)
    const [year, month] = currentMonth.split('-').map(Number)
    const startDate = `${currentMonth}-01`
    const lastDay = new Date(year, month, 0).getDate()
    const endDate = `${currentMonth}-${String(lastDay).padStart(2, '0')}`

    const [txRes, budgetRes] = await Promise.all([
      supabase
        .from('transactions')
        .select('*')
        .gte('transaction_date', startDate)
        .lte('transaction_date', endDate)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('budgets')
        .select('*')
        .eq('category', 'TOTAL')
        .in('month', ['DEFAULT', currentMonth])
    ])

    if (!txRes.error && txRes.data) {
      setTransactions(txRes.data)
    }

    if (!budgetRes.error && budgetRes.data) {
      const specific = budgetRes.data.find((b) => b.month === currentMonth)
      const fallback = budgetRes.data.find((b) => b.month === 'DEFAULT')
      const activeBudget = specific ? Number(specific.amount) : fallback ? Number(fallback.amount) : 0
      setMonthlyBudget(activeBudget)
      setBudgetInput(activeBudget > 0 ? String(activeBudget) : '')
    }

    setLoading(false)
  }, [currentMonth])

  useEffect(() => {
    fetchMonthData()
  }, [fetchMonthData])

  // 切換上一個月 / 下一個月
  const shiftMonth = (offset) => {
    const [year, month] = currentMonth.split('-').map(Number)
    const target = new Date(year, month - 1 + offset, 1)
    const nextStr = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`
    setCurrentMonth(nextStr)
    setConfirmDeleteId(null)
  }

  // 計算本月總支出與總收入
  const totalExpense = transactions
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + Number(t.amount), 0)

  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + Number(t.amount), 0)

  const budgetPercent =
    monthlyBudget > 0 ? Math.min(Math.round((totalExpense / monthlyBudget) * 100), 100) : 0
  const isOverBudget = monthlyBudget > 0 && totalExpense > monthlyBudget

  // AI 自然語言一句話記帳處理
  const handleAiQuickAdd = async (e) => {
    e.preventDefault()
    if (!aiInput.trim() || aiParsing) return

    setAiParsing(true)
    setAiFeedback(null)

    try {
      const { data, error } = await supabase.functions.invoke('ai-parse-transaction', {
        body: {
          text: aiInput.trim(),
          today: getTodayLocal()
        }
      })

      if (error) {
        let realMessage = error.message || '連線 AI 服務失敗'
        if (error.context) {
          try {
            const errBody = await error.context.json()
            if (errBody?.error) realMessage = errBody.error
          } catch {
            // 忽略非 JSON 回應
          }
        }
        throw new Error(realMessage)
      }

      if (data?.error) {
        throw new Error(data.error)
      }

      const parsedItems = data?.transactions || []
      if (parsedItems.length === 0) {
        setAiFeedback({
          type: 'error',
          text: '無法辨識出金額或消費項目，請試著描述得更具體一些（例如：午餐 65 元）'
        })
        setAiParsing(false)
        return
      }

      const rowsToInsert = parsedItems.map((item) => ({
        transaction_date: item.transaction_date || getTodayLocal(),
        merchant: String(item.merchant || '未命名項目').trim(),
        amount: Math.abs(Number(item.amount) || 0),
        type: item.type === 'income' ? 'income' : 'expense',
        category: item.type === 'income' ? '收入' : item.category || '其他',
        note: item.note ? String(item.note).trim() : null,
        source: 'ai_text'
      }))

      const { error: insertError } = await supabase.from('transactions').insert(rowsToInsert)
      if (insertError) {
        throw new Error('儲存資料庫失敗：' + insertError.message)
      }

      const summaryText = rowsToInsert
        .map((r) => `${r.merchant} (${r.category}) ${r.type === 'income' ? '+' : '-'}$${r.amount}`)
        .join('、')

      setAiFeedback({
        type: 'success',
        text: `已自動記帳：${summaryText}`
      })
      setAiInput('')

      const firstMonth = rowsToInsert[0].transaction_date.slice(0, 7)
      if (firstMonth && firstMonth !== currentMonth) {
        setCurrentMonth(firstMonth)
      } else {
        fetchMonthData()
      }
    } catch (err) {
      setAiFeedback({
        type: 'error',
        text: err.message || 'AI 記帳發生異常，請稍後再試'
      })
    } finally {
      setAiParsing(false)
    }
  }

  // 開啟與重置 PDF 匯入彈窗
  const openPdfModal = () => {
    setPdfFile(null)
    setPdfPassword('')
    setPdfNeedsPassword(false)
    setPdfStatusText('')
    setPdfError('')
    setPdfPreviewList([])
    setShowPdfModal(true)
  }

  // 處理 PDF 讀取與 AI 批次解析
  const processPdfStatement = async (fileToProcess, passwordInput = '') => {
    if (!fileToProcess) return
    setPdfError('')
    setPdfStatusText('正在本機解密與萃取月結單文字...')

    try {
      // 1. 本機萃取每一頁文字（原始檔案不離開裝置）
      const { pages, numPages } = await extractTextFromPdf(fileToProcess, passwordInput)
      setPdfNeedsPassword(false)

      // 將多頁文字合併並按約 11,000 字元分段，確保多頁月結單不會超過模型單次上限
      const chunks = []
      let currentChunk = ''
      for (const pageText of pages) {
        if ((currentChunk + '\n' + pageText).length > 11000 && currentChunk) {
          chunks.push(currentChunk)
          currentChunk = pageText
        } else {
          currentChunk = currentChunk ? `${currentChunk}\n${pageText}` : pageText
        }
      }
      if (currentChunk) chunks.push(currentChunk)

      let allExtracted = []

      // 2. 逐段呼叫雲端 Edge Function 解析交易明細
      for (let i = 0; i < chunks.length; i++) {
        setPdfStatusText(
          `AI 正在解析交易明細（共 ${numPages} 頁，進度 ${i + 1}/${chunks.length}）...`
        )

        const { data, error } = await supabase.functions.invoke('ai-parse-statement', {
          body: {
            statementText: chunks[i],
            today: getTodayLocal()
          }
        })

        if (error) {
          let realMessage = error.message || 'AI 解析月結單連線失敗'
          if (error.context) {
            try {
              const errBody = await error.context.json()
              if (errBody?.error) realMessage = errBody.error
            } catch {
              // 忽略非 JSON 回應
            }
          }
          throw new Error(realMessage)
        }

        if (data?.error) {
          throw new Error(data.error)
        }

        if (Array.isArray(data?.transactions)) {
          allExtracted = allExtracted.concat(data.transactions)
        }
      }

      if (allExtracted.length === 0) {
        setPdfStatusText('')
        setPdfError('未能從這份 PDF 辨識出交易明細，請確認檔案為文字型銀行或信用卡電子月結單。')
        return
      }

      // 3. 整理為預覽勾選清單（信用卡還款項目預設不勾選，避免重複計算）
      const formattedList = allExtracted.map((item, idx) => ({
        tempId: `${Date.now()}-${idx}`,
        checked: !item.is_repayment,
        isRepayment: Boolean(item.is_repayment),
        transaction_date: item.transaction_date || getTodayLocal(),
        merchant: String(item.merchant || '未命名商戶').trim(),
        amount: Math.abs(Number(item.amount) || 0),
        type: item.type === 'income' ? 'income' : 'expense',
        category: item.type === 'income' ? '收入' : item.category || '其他',
        note: item.note ? String(item.note).trim() : ''
      }))

      setPdfPreviewList(formattedList)
      setPdfStatusText('')
    } catch (err) {
      setPdfStatusText('')
      if (err?.name === 'PasswordException') {
        setPdfNeedsPassword(true)
        setPdfError(
          err.code === 2
            ? 'PDF 密碼錯誤，請重新輸入正確的帳單密碼。'
            : '此銀行月結單受密碼保護，請輸入開啟密碼（密碼僅在瀏覽器本機解密，不會上傳）。'
        )
      } else {
        setPdfError(err.message || '讀取 PDF 時發生錯誤')
      }
    }
  }

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0]
    if (!selected) return
    setPdfFile(selected)
    setPdfPassword('')
    setPdfPreviewList([])
    processPdfStatement(selected, '')
  }

  const handleUnlockPdfSubmit = (e) => {
    e.preventDefault()
    if (!pdfFile || !pdfPassword.trim()) return
    processPdfStatement(pdfFile, pdfPassword.trim())
  }

  // 切換單筆預覽項目的勾選狀態
  const togglePreviewItem = (tempId) => {
    setPdfPreviewList((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, checked: !item.checked } : item))
    )
  }

  // 修改單筆預覽項目的分類
  const updatePreviewCategory = (tempId, newCategory) => {
    setPdfPreviewList((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, category: newCategory } : item))
    )
  }

  // 一鍵匯入所有勾選的月結單交易
  const handleConfirmPdfImport = async () => {
    const selectedItems = pdfPreviewList.filter((item) => item.checked && item.amount > 0)
    if (selectedItems.length === 0) return

    setPdfImporting(true)
    setPdfError('')

    const rowsToInsert = selectedItems.map((item) => ({
      transaction_date: item.transaction_date,
      merchant: item.merchant,
      amount: item.amount,
      type: item.type,
      category: item.type === 'income' ? '收入' : item.category,
      note: item.note || null,
      source: 'pdf_import'
    }))

    const { error } = await supabase.from('transactions').insert(rowsToInsert)
    setPdfImporting(false)

    if (error) {
      setPdfError('批次寫入資料庫失敗：' + error.message)
      return
    }

    setShowPdfModal(false)
    setAiFeedback({
      type: 'success',
      text: `成功從月結單匯入 ${rowsToInsert.length} 筆交易紀錄！`
    })

    // 自動切換至匯入交易的主要月份，方便立即檢視
    const targetMonth = rowsToInsert[0].transaction_date.slice(0, 7)
    if (targetMonth && targetMonth !== currentMonth) {
      setCurrentMonth(targetMonth)
    } else {
      fetchMonthData()
    }
  }

  // 手動儲存新增的交易紀錄
  const handleAddTransaction = async (e) => {
    e.preventDefault()
    if (!merchant.trim() || !amount || Number(amount) <= 0) return

    setSubmitting(true)
    const { error } = await supabase.from('transactions').insert({
      transaction_date: txDate,
      merchant: merchant.trim(),
      amount: Number(amount),
      type: txType,
      category: txType === 'income' ? '收入' : category,
      note: note.trim() || null,
      source: 'manual'
    })

    setSubmitting(false)
    if (!error) {
      setMerchant('')
      setAmount('')
      setNote('')
      setShowAddModal(false)
      fetchMonthData()
    }
  }

  // 儲存每月預設總預算
  const handleSaveBudget = async (e) => {
    e.preventDefault()
    const numericBudget = Number(budgetInput)
    if (isNaN(numericBudget) || numericBudget < 0) return

    setSubmitting(true)
    const { error } = await supabase.from('budgets').upsert(
      {
        user_id: session.user.id,
        month: 'DEFAULT',
        category: 'TOTAL',
        amount: numericBudget
      },
      { onConflict: 'user_id,month,category' }
    )

    setSubmitting(false)
    if (!error) {
      setShowBudgetModal(false)
      fetchMonthData()
    }
  }

  // 刪除交易紀錄
  const handleDeleteTransaction = async (id) => {
    const { error } = await supabase.from('transactions').delete().eq('id', id)
    if (!error) {
      setTransactions((prev) => prev.filter((item) => item.id !== id))
      setConfirmDeleteId(null)
    }
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
  }

  const selectedPdfCount = pdfPreviewList.filter((i) => i.checked).length

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-28">
      <div className="max-w-md mx-auto px-4 pt-5 space-y-5">
        {/* 頂部導覽與月份切換 */}
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl p-1">
            <button
              onClick={() => shiftMonth(-1)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              aria-label="上個月"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold px-1.5 tracking-wide tabular-nums">
              {currentMonth}
            </span>
            <button
              onClick={() => shiftMonth(1)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              aria-label="下個月"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={openPdfModal}
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
              title="匯入銀行/信用卡 PDF 月結單"
            >
              <FileText className="w-3.5 h-3.5 text-sky-400" />
              月結單
            </button>
            <button
              onClick={() => setShowBudgetModal(true)}
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
            >
              <Target className="w-3.5 h-3.5 text-emerald-400" />
              預算
            </button>
            <button
              onClick={handleLogout}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
              title="登出"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* 本月收支與預算總覽卡片 */}
        <section className="p-5 rounded-3xl bg-gradient-to-br from-slate-900 to-slate-900/70 border border-slate-800/80 shadow-lg space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs text-slate-400">本月總支出</p>
              <p className="text-3xl font-bold text-white tracking-tight mt-1 tabular-nums">
                ${totalExpense.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-400">本月收入</p>
              <p className="text-sm font-semibold text-emerald-400 mt-0.5 tabular-nums">
                +${totalIncome.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
              </p>
            </div>
          </div>

          {/* 預算進度條 */}
          <div className="pt-2 border-t border-slate-800/80 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">
                {monthlyBudget > 0
                  ? isOverBudget
                    ? `已超支 $${(totalExpense - monthlyBudget).toLocaleString()}`
                    : `剩餘預算 $${(monthlyBudget - totalExpense).toLocaleString()}`
                  : '尚未設定每月預算上限'}
              </span>
              {monthlyBudget > 0 && (
                <span className={isOverBudget ? 'text-rose-400 font-semibold' : 'text-slate-300'}>
                  {Math.round((totalExpense / monthlyBudget) * 100)}% / ${monthlyBudget.toLocaleString()}
                </span>
              )}
            </div>

            <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  isOverBudget
                    ? 'bg-rose-500'
                    : budgetPercent > 80
                    ? 'bg-amber-400'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${monthlyBudget > 0 ? budgetPercent : 0}%` }}
              />
            </div>
          </div>
        </section>

        {/* AI 一句話自然語言快速記帳區 */}
        <section className="space-y-2">
          <form
            onSubmit={handleAiQuickAdd}
            className="p-2 rounded-2xl bg-slate-900 border border-emerald-500/30 focus-within:border-emerald-400 transition flex items-center gap-2 shadow-sm"
          >
            <div className="pl-2 text-emerald-400 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              disabled={aiParsing}
              placeholder="AI 一句話記帳：例如「午餐譚仔 58，地鐵 12」"
              className="w-full bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none py-1.5"
            />
            <button
              type="submit"
              disabled={!aiInput.trim() || aiParsing}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0 transition cursor-pointer"
            >
              {aiParsing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  解析中
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  記帳
                </>
              )}
            </button>
          </form>

          {/* AI 解析結果回饋提示 */}
          {aiFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                aiFeedback.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
              }`}
            >
              <div className="flex items-start gap-2">
                {aiFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                )}
                <span className="leading-relaxed">{aiFeedback.text}</span>
              </div>
              <button
                onClick={() => setAiFeedback(null)}
                className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>

        {/* 交易明細列表 */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              交易明細 ({transactions.length})
            </h2>
          </div>

          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 text-emerald-400 animate-spin" />
            </div>
          ) : transactions.length === 0 ? (
            <div className="py-12 text-center rounded-2xl bg-slate-900/40 border border-slate-800/60">
              <p className="text-sm text-slate-400">這個月還沒有任何記帳紀錄</p>
              <p className="text-xs text-slate-500 mt-1">試試上方 AI 輸入框或點擊右上角匯入 PDF 月結單</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {transactions.map((tx) => {
                const meta = getCategoryMeta(tx.category)
                const IconComponent = meta.icon
                const isIncome = tx.type === 'income'

                return (
                  <div
                    key={tx.id}
                    className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800/80 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl ${meta.bg} flex items-center justify-center shrink-0`}
                      >
                        <IconComponent className={`w-5 h-5 ${meta.color}`} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-medium text-white truncate">{tx.merchant}</p>
                          {tx.source === 'ai_text' && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-500/10 text-emerald-400 shrink-0">
                              AI
                            </span>
                          )}
                          {tx.source === 'pdf_import' && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-sky-500/10 text-sky-400 shrink-0">
                              PDF
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                          <span>{tx.transaction_date}</span>
                          <span>·</span>
                          <span>{tx.category}</span>
                          {tx.note && (
                            <>
                              <span>·</span>
                              <span className="truncate max-w-[110px]">{tx.note}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`text-sm font-semibold tabular-nums ${
                          isIncome ? 'text-emerald-400' : 'text-white'
                        }`}
                      >
                        {isIncome ? '+' : '-'}${Number(tx.amount).toLocaleString()}
                      </span>

                      {confirmDeleteId === tx.id ? (
                        <button
                          onClick={() => handleDeleteTransaction(tx.id)}
                          className="px-2 py-1 rounded-lg bg-rose-500 text-white text-xs font-medium cursor-pointer"
                        >
                          確認
                        </button>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(tx.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 transition cursor-pointer"
                          title="刪除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {/* 右下角懸浮手動新增按鈕 */}
      <button
        onClick={() => setShowAddModal(true)}
        className="fixed bottom-6 right-6 w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/25 flex items-center justify-center transition active:scale-95 cursor-pointer"
        aria-label="手動新增記帳"
      >
        <Plus className="w-6 h-6 stroke-[2.5]" />
      </button>

      {/* PDF 月結單匯入與預覽彈窗 */}
      {showPdfModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 max-h-[88vh] flex flex-col">
            <div className="flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-bold text-white">匯入 PDF 月結單</h3>
              </div>
              <button
                onClick={() => setShowPdfModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 選擇檔案區 */}
            {pdfPreviewList.length === 0 && (
              <div className="space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={Boolean(pdfStatusText)}
                  className="w-full py-8 px-4 rounded-2xl border-2 border-dashed border-slate-700 hover:border-sky-400/60 bg-slate-950/60 flex flex-col items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-7 h-7 text-sky-400" />
                  <span className="text-sm font-medium text-slate-200">
                    {pdfFile ? pdfFile.name : '點擊選擇銀行或信用卡 PDF 月結單'}
                  </span>
                  <span className="text-xs text-slate-500">
                    原始 PDF 僅在瀏覽器本機解密讀取，保障個人隱私
                  </span>
                </button>

                {/* 加密 PDF 密碼輸入框 */}
                {pdfNeedsPassword && (
                  <form onSubmit={handleUnlockPdfSubmit} className="space-y-2.5">
                    <label className="block text-xs text-slate-300">請輸入 PDF 開啟密碼</label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          required
                          autoFocus
                          value={pdfPassword}
                          onChange={(e) => setPdfPassword(e.target.value)}
                          placeholder="輸入帳單密碼..."
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-sky-400"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
                      >
                        解鎖解析
                      </button>
                    </div>
                  </form>
                )}

                {pdfStatusText && (
                  <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center gap-2.5 text-xs text-sky-300">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{pdfStatusText}</span>
                  </div>
                )}

                {pdfError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 leading-relaxed">
                    {pdfError}
                  </div>
                )}
              </div>
            )}

            {/* 解析結果預覽與勾選列表 */}
            {pdfPreviewList.length > 0 && (
              <>
                <div className="flex items-center justify-between text-xs text-slate-400 shrink-0">
                  <span>
                    辨識出 {pdfPreviewList.length} 筆（已選 {selectedPdfCount} 筆）
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPdfPreviewList([])
                      setPdfFile(null)
                    }}
                    className="text-sky-400 hover:underline cursor-pointer"
                  >
                    重新上傳
                  </button>
                </div>

                <div className="overflow-y-auto space-y-2 pr-1 flex-1 min-h-0">
                  {pdfPreviewList.map((item) => (
                    <div
                      key={item.tempId}
                      className={`p-3 rounded-xl border transition flex items-center justify-between gap-2.5 ${
                        item.checked
                          ? 'bg-slate-950 border-slate-800'
                          : 'bg-slate-950/40 border-slate-900 opacity-55'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => togglePreviewItem(item.tempId)}
                        className="text-slate-300 hover:text-emerald-400 shrink-0 cursor-pointer"
                      >
                        {item.checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-600" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-medium text-white truncate">{item.merchant}</p>
                          {item.isRepayment && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500/10 text-amber-400 shrink-0">
                              還款/繳費
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[11px] text-slate-400">{item.transaction_date}</span>
                          {item.type === 'expense' && (
                            <select
                              value={item.category}
                              onChange={(e) => updatePreviewCategory(item.tempId, e.target.value)}
                              className="bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-[11px] text-slate-300 focus:outline-none"
                            >
                              {CATEGORIES.filter((c) => c.name !== '收入').map((c) => (
                                <option key={c.name} value={c.name}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>

                      <span
                        className={`text-xs font-semibold tabular-nums shrink-0 ${
                          item.type === 'income' ? 'text-emerald-400' : 'text-white'
                        }`}
                      >
                        {item.type === 'income' ? '+' : '-'}${item.amount.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>

                {pdfError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 shrink-0">
                    {pdfError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleConfirmPdfImport}
                  disabled={selectedPdfCount === 0 || pdfImporting}
                  className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold text-sm rounded-xl transition shrink-0 cursor-pointer"
                >
                  {pdfImporting
                    ? '正在寫入資料庫...'
                    : `一鍵匯入所選紀錄 (${selectedPdfCount} 筆)`}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* 手動新增記帳底部彈窗 */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">手動新增記帳</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-xl">
              <button
                type="button"
                onClick={() => setTxType('expense')}
                className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  txType === 'expense'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                支出
              </button>
              <button
                type="button"
                onClick={() => setTxType('income')}
                className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  txType === 'income'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                收入
              </button>
            </div>

            <form onSubmit={handleAddTransaction} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">金額</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">日期</label>
                  <input
                    type="date"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">商戶 / 項目名稱</label>
                <input
                  type="text"
                  required
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  placeholder="例如：Starbucks 咖啡、地鐵儲值"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              {txType === 'expense' && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">分類</label>
                  <div className="grid grid-cols-4 gap-2">
                    {CATEGORIES.filter((c) => c.name !== '收入').map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setCategory(c.name)}
                        className={`py-2 px-2 rounded-xl text-xs font-medium border transition cursor-pointer ${
                          category === c.name
                            ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-400 mb-1">備註（選填）</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="補充說明..."
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm rounded-xl transition cursor-pointer"
              >
                {submitting ? '儲存中...' : '儲存紀錄'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 每月預設預算設定彈窗 */}
      {showBudgetModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">每月總預算上限</h3>
              <button
                onClick={() => setShowBudgetModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              設定後將自動套用至每個月（零維護成本，不需每月重複設定）。
            </p>
            <form onSubmit={handleSaveBudget} className="space-y-4">
              <input
                type="number"
                min="0"
                step="100"
                required
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                placeholder="例如：15000"
                className="w-full px-3.5 py-3 bg-slate-950 border border-slate-800 rounded-xl text-base text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm rounded-xl transition cursor-pointer"
              >
                {submitting ? '更新中...' : '儲存預算'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}