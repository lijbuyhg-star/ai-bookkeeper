// 檔案路徑：ai-bookkeeper/src/pages/Dashboard.jsx
import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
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
  FileSpreadsheet,
  Upload,
  Lock,
  CheckSquare,
  Square,
  List,
  CalendarDays,
  PieChart as PieChartIcon,
  Wallet,
  PiggyBank,
  Search,
  Download,
  Pencil,
  TrendingUp,
  TrendingDown,
  Users,
  ChevronDown
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { extractTextFromPdf } from '../lib/pdfParser'
import { parseBillCsv } from '../lib/csvBillParser'
import CalendarView from '../components/CalendarView'
import AnalyticsView from '../components/AnalyticsView'
import AccountsModal from '../components/AccountsModal'
import BudgetAndGoalsModal from '../components/BudgetAndGoalsModal'
import LedgerModal from '../components/LedgerModal'
import {
  SUPPORTED_CURRENCIES,
  fetchLiveRates,
  getRateToHkd,
  convertCurrency,
  getTxHkdAmount,
  formatMoney
} from '../lib/currency'
import {
  CATEGORIES,
  getCategoryMeta,
  getTodayLocal,
  getCurrentMonthLocal
} from '../constants/categories'

const GOAL_BAR_COLORS = {
  emerald: 'bg-emerald-500',
  sky: 'bg-sky-500',
  amber: 'bg-amber-400',
  rose: 'bg-rose-500',
  violet: 'bg-violet-500'
}

function getAdjacentMonth(ym, offset) {
  const [year, month] = ym.split('-').map(Number)
  const target = new Date(year, month - 1 + offset, 1)
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`
}

export default function Dashboard({ session }) {
  // 多用戶帳本空間狀態
  const [ledgers, setLedgers] = useState([])
  const [activeLedgerId, setActiveLedgerId] = useState('')
  const [currentUserNickname, setCurrentUserNickname] = useState('')
  const [showLedgerModal, setShowLedgerModal] = useState(false)

  const [currentMonth, setCurrentMonth] = useState(getCurrentMonthLocal())
  const [activeTab, setActiveTab] = useState('list')
  const [transactions, setTransactions] = useState([])
  const [prevMonthExpense, setPrevMonthExpense] = useState(0)
  const [monthlyBudget, setMonthlyBudget] = useState(0)
  const [categoryBudgets, setCategoryBudgets] = useState({})
  const [savingsGoals, setSavingsGoals] = useState([])
  const [loading, setLoading] = useState(true)

  // 交易明細搜尋與分類篩選狀態
  const [searchQuery, setSearchQuery] = useState('')
  const [filterCategory, setFilterCategory] = useState('ALL')

  // 多帳戶與實時匯率狀態
  const [accounts, setAccounts] = useState([])
  const [allTxForBalances, setAllTxForBalances] = useState([])
  const [rates, setRates] = useState({})
  const [ratesUpdatedAt, setRatesUpdatedAt] = useState(null)
  const [refreshingRates, setRefreshingRates] = useState(false)
  const [showAccountsModal, setShowAccountsModal] = useState(false)

  // 預算與存錢目標管理彈窗狀態
  const [showBudgetGoalsModal, setShowBudgetGoalsModal] = useState(false)
  const [budgetModalInitialTab, setBudgetModalInitialTab] = useState('budgets')

  // AI 一句話記帳狀態
  const [aiInput, setAiInput] = useState('')
  const [aiAccountId, setAiAccountId] = useState('')
  const [aiParsing, setAiParsing] = useState(false)
  const [aiFeedback, setAiFeedback] = useState(null)

  // 手動記帳與編輯記帳彈窗狀態
  const [showAddModal, setShowAddModal] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  // 編輯現有交易紀錄狀態
  const [editingTx, setEditingTx] = useState(null)
  const [editType, setEditType] = useState('expense')
  const [editMerchant, setEditMerchant] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [editCurrency, setEditCurrency] = useState('HKD')
  const [editAccountId, setEditAccountId] = useState('')
  const [editCategory, setEditCategory] = useState('餐飲')
  const [editDate, setEditDate] = useState('')
  const [editNote, setEditNote] = useState('')
  const [updatingTx, setUpdatingTx] = useState(false)

  // PDF 月結單解析與預覽匯入狀態
  const [showPdfModal, setShowPdfModal] = useState(false)
  const [pdfAccountId, setPdfAccountId] = useState('')
  const [pdfFile, setPdfFile] = useState(null)
  const [pdfPassword, setPdfPassword] = useState('')
  const [pdfNeedsPassword, setPdfNeedsPassword] = useState(false)
  const [pdfStatusText, setPdfStatusText] = useState('')
  const [pdfError, setPdfError] = useState('')
  const [pdfPreviewList, setPdfPreviewList] = useState([])
  const [pdfImporting, setPdfImporting] = useState(false)
  const fileInputRef = useRef(null)

  // Alipay / WeChat Pay CSV 帳單匯入狀態
  const [showCsvModal, setShowCsvModal] = useState(false)
  const [csvAccountId, setCsvAccountId] = useState('')
  const [csvCurrency, setCsvCurrency] = useState('CNY')
  const [csvPlatform, setCsvPlatform] = useState('')
  const [csvFileName, setCsvFileName] = useState('')
  const [csvParsing, setCsvParsing] = useState(false)
  const [csvError, setCsvError] = useState('')
  const [csvPreviewList, setCsvPreviewList] = useState([])
  const [csvImporting, setCsvImporting] = useState(false)
  const csvFileInputRef = useRef(null)

  // 手動新增記帳表單欄位
  const [txType, setTxType] = useState('expense')
  const [merchant, setMerchant] = useState('')
  const [amount, setAmount] = useState('')
  const [txCurrency, setTxCurrency] = useState('HKD')
  const [txAccountId, setTxAccountId] = useState('')
  const [category, setCategory] = useState('餐飲')
  const [txDate, setTxDate] = useState(getTodayLocal())
  const [note, setNote] = useState('')

  // 載入當前用戶所屬的所有帳本空間
  const fetchUserLedgers = useCallback(
    async (preferredId = null) => {
      const { data: memberRows, error } = await supabase
        .from('ledger_members')
        .select('ledger_id, display_name, role, ledgers(id, name, invite_code, owner_id)')
        .eq('user_id', session.user.id)

      if (error) return

      let list = (memberRows || [])
        .filter((r) => r.ledgers)
        .map((r) => ({
          id: r.ledgers.id,
          name: r.ledgers.name,
          invite_code: r.ledgers.invite_code,
          owner_id: r.ledgers.owner_id,
          role: r.role,
          display_name: r.display_name
        }))

      // 若為極端情況尚未有預設帳本，自動補建一個
      if (list.length === 0) {
        const defaultName = (session.user.email || '用戶').split('@')[0]
        const { data: created } = await supabase
          .from('ledgers')
          .insert({ name: '我的個人帳本', owner_id: session.user.id })
          .select()
          .single()

        if (created) {
          await supabase.from('ledger_members').insert({
            ledger_id: created.id,
            user_id: session.user.id,
            display_name: defaultName,
            role: 'owner'
          })
          list = [
            {
              id: created.id,
              name: created.name,
              invite_code: created.invite_code,
              owner_id: created.owner_id,
              role: 'owner',
              display_name: defaultName
            }
          ]
        }
      }

      setLedgers(list)
      if (list.length > 0) {
        const storageKey = `ai_bookkeeper_ledger_${session.user.id}`
        const savedId = preferredId || localStorage.getItem(storageKey)
        const target = list.find((l) => l.id === savedId) || list[0]
        setActiveLedgerId(target.id)
        setCurrentUserNickname(
          target.display_name || (session.user.email || '成員').split('@')[0]
        )
        localStorage.setItem(storageKey, target.id)
      }
    },
    [session.user.id, session.user.email]
  )

  useEffect(() => {
    fetchUserLedgers()
  }, [fetchUserLedgers])

  const handleSwitchLedger = (ledgerId) => {
    const target = ledgers.find((l) => l.id === ledgerId)
    if (!target) return
    setActiveLedgerId(target.id)
    setCurrentUserNickname(target.display_name || (session.user.email || '成員').split('@')[0])
    localStorage.setItem(`ai_bookkeeper_ledger_${session.user.id}`, target.id)
    setAiAccountId('')
    setTxAccountId('')
    setPdfAccountId('')
    setCsvAccountId('')
    setSearchQuery('')
    setFilterCategory('ALL')
  }

  // 初始化載入實時匯率
  const loadRates = useCallback(async (force = false) => {
    if (force) setRefreshingRates(true)
    const res = await fetchLiveRates(force)
    setRates(res.rates)
    setRatesUpdatedAt(res.updatedAt)
    if (force) setRefreshingRates(false)
  }, [])

  useEffect(() => {
    loadRates(false)
  }, [loadRates])

  // 載入當前帳本的所有帳戶、累計交易與存錢目標
  const fetchAccountsAndGoals = useCallback(async () => {
    if (!activeLedgerId) return
    const [accRes, allTxRes, goalsRes] = await Promise.all([
      supabase
        .from('accounts')
        .select('*')
        .eq('ledger_id', activeLedgerId)
        .order('created_at', { ascending: true }),
      supabase
        .from('transactions')
        .select('account_id, amount, type, currency, exchange_rate')
        .eq('ledger_id', activeLedgerId),
      supabase
        .from('savings_goals')
        .select('*')
        .eq('ledger_id', activeLedgerId)
        .order('created_at', { ascending: true })
    ])

    if (!accRes.error && accRes.data) setAccounts(accRes.data)
    if (!allTxRes.error && allTxRes.data) setAllTxForBalances(allTxRes.data)
    if (!goalsRes.error && goalsRes.data) setSavingsGoals(goalsRes.data)
  }, [activeLedgerId])

  useEffect(() => {
    fetchAccountsAndGoals()
  }, [fetchAccountsAndGoals])

  // 載入指定月份與當前帳本的交易紀錄、上月支出基準與預算
  const fetchMonthData = useCallback(async () => {
    if (!activeLedgerId) return
    setLoading(true)
    const [year, month] = currentMonth.split('-').map(Number)
    const startDate = `${currentMonth}-01`
    const lastDay = new Date(year, month, 0).getDate()
    const endDate = `${currentMonth}-${String(lastDay).padStart(2, '0')}`

    const prevMonth = getAdjacentMonth(currentMonth, -1)
    const [pYear, pMonth] = prevMonth.split('-').map(Number)
    const prevStart = `${prevMonth}-01`
    const prevEnd = `${prevMonth}-${String(new Date(pYear, pMonth, 0).getDate()).padStart(2, '0')}`

    const [txRes, prevTxRes, budgetRes] = await Promise.all([
      supabase
        .from('transactions')
        .select('*')
        .eq('ledger_id', activeLedgerId)
        .gte('transaction_date', startDate)
        .lte('transaction_date', endDate)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('transactions')
        .select('amount, type, currency, exchange_rate')
        .eq('ledger_id', activeLedgerId)
        .gte('transaction_date', prevStart)
        .lte('transaction_date', prevEnd),
      supabase
        .from('budgets')
        .select('*')
        .eq('ledger_id', activeLedgerId)
        .in('month', ['DEFAULT', currentMonth])
    ])

    if (!txRes.error && txRes.data) setTransactions(txRes.data)

    if (!prevTxRes.error && prevTxRes.data) {
      const prevExp = prevTxRes.data.reduce((sum, t) => {
        if (t.type === 'income') return sum
        return sum + getTxHkdAmount(t)
      }, 0)
      setPrevMonthExpense(prevExp)
    } else {
      setPrevMonthExpense(0)
    }

    if (!budgetRes.error && budgetRes.data) {
      const rows = budgetRes.data
      const findActiveAmount = (catName) => {
        const specific = rows.find((b) => b.category === catName && b.month === currentMonth)
        const fallback = rows.find((b) => b.category === catName && b.month === 'DEFAULT')
        return specific ? Number(specific.amount) : fallback ? Number(fallback.amount) : 0
      }

      setMonthlyBudget(findActiveAmount('TOTAL'))

      const catMap = {}
      for (const c of CATEGORIES) {
        if (c.name === '收入') continue
        const amt = findActiveAmount(c.name)
        if (amt > 0) catMap[c.name] = amt
      }
      setCategoryBudgets(catMap)
    }

    setLoading(false)
  }, [currentMonth, activeLedgerId])

  useEffect(() => {
    fetchMonthData()
  }, [fetchMonthData])

  const activeLedger = useMemo(
    () => ledgers.find((l) => l.id === activeLedgerId) || null,
    [ledgers, activeLedgerId]
  )

  const accountsMap = useMemo(() => {
    const map = {}
    for (const acc of accounts) {
      map[acc.id] = acc
    }
    return map
  }, [accounts])

  const accountBalances = useMemo(() => {
    const balances = {}
    for (const acc of accounts) {
      balances[acc.id] = Number(acc.initial_balance || 0)
    }

    for (const tx of allTxForBalances) {
      if (!tx.account_id || !accountsMap[tx.account_id]) continue
      const acc = accountsMap[tx.account_id]
      const txCurr = (tx.currency || 'HKD').toUpperCase()
      const accCurr = (acc.currency || 'HKD').toUpperCase()

      let deltaInAccCurrency = 0
      if (txCurr === accCurr) {
        deltaInAccCurrency = Number(tx.amount) || 0
      } else {
        const hkdVal = getTxHkdAmount(tx)
        deltaInAccCurrency = convertCurrency(hkdVal, 'HKD', accCurr, rates)
      }

      if (tx.type === 'income') balances[acc.id] += deltaInAccCurrency
      else balances[acc.id] -= deltaInAccCurrency
    }

    return balances
  }, [accounts, accountsMap, allTxForBalances, rates])

  const totalNetAssetHkd = useMemo(() => {
    return accounts.reduce((sum, acc) => {
      const bal = accountBalances[acc.id] ?? Number(acc.initial_balance || 0)
      return sum + convertCurrency(bal, acc.currency, 'HKD', rates)
    }, 0)
  }, [accounts, accountBalances, rates])

  const shiftMonth = (offset) => {
    setCurrentMonth((prev) => getAdjacentMonth(prev, offset))
    setConfirmDeleteId(null)
  }

  const {
    totalExpense,
    totalIncome,
    netBalance,
    savingsRate,
    momPercent,
    categoryExpenses
  } = useMemo(() => {
    let exp = 0
    let inc = 0
    const catExp = {}

    for (const t of transactions) {
      const hkdVal = getTxHkdAmount(t)
      if (t.type === 'income') {
        inc += hkdVal
      } else {
        exp += hkdVal
        const cat = t.category || '其他'
        catExp[cat] = (catExp[cat] || 0) + hkdVal
      }
    }

    const net = inc - exp
    const sRate = inc > 0 ? Math.round((net / inc) * 100) : null
    const mom =
      prevMonthExpense > 0
        ? Math.round(((exp - prevMonthExpense) / prevMonthExpense) * 100)
        : null

    return {
      totalExpense: exp,
      totalIncome: inc,
      netBalance: net,
      savingsRate: sRate,
      momPercent: mom,
      categoryExpenses: catExp
    }
  }, [transactions, prevMonthExpense])

  const isFiltering = filterCategory !== 'ALL' || searchQuery.trim() !== ''

  const filteredTransactions = useMemo(() => {
    const kw = searchQuery.trim().toLowerCase()
    return transactions.filter((tx) => {
      if (filterCategory !== 'ALL' && tx.category !== filterCategory) return false
      if (!kw) return true
      const accName = tx.account_id ? accountsMap[tx.account_id]?.name || '' : ''
      const haystack = `${tx.merchant || ''} ${tx.note || ''} ${tx.category || ''} ${
        tx.transaction_date || ''
      } ${accName} ${tx.created_by_name || ''}`.toLowerCase()
      return haystack.includes(kw)
    })
  }, [transactions, filterCategory, searchQuery, accountsMap])

  const filteredStats = useMemo(() => {
    let exp = 0
    let inc = 0
    for (const tx of filteredTransactions) {
      const hkdVal = getTxHkdAmount(tx)
      if (tx.type === 'income') inc += hkdVal
      else exp += hkdVal
    }
    return { exp, inc }
  }, [filteredTransactions])

  // 匯出 CSV 帳單備份（含記帳成員欄位）
  const handleExportCsv = () => {
    if (filteredTransactions.length === 0) return

    const escapeCsvCell = (val) => {
      const str = String(val ?? '').replace(/"/g, '""')
      return `"${str}"`
    }

    const sourceLabelMap = {
      ai_text: 'AI記帳',
      pdf_import: 'PDF月結單',
      csv_import: 'CSV匯入',
      manual: '手動輸入'
    }

    const headers = [
      '日期',
      '收/支',
      '分類',
      '商戶/項目',
      '原幣金額',
      '幣種',
      '折合HKD',
      '帳戶',
      '記帳成員',
      '來源',
      '備註'
    ]

    const rows = filteredTransactions.map((tx) => {
      const txCurr = (tx.currency || 'HKD').toUpperCase()
      const hkdVal = getTxHkdAmount(tx).toFixed(2)
      const accName = tx.account_id ? accountsMap[tx.account_id]?.name || '' : ''
      const srcLabel = sourceLabelMap[tx.source] || tx.source || '手動輸入'

      return [
        tx.transaction_date || '',
        tx.type === 'income' ? '收入' : '支出',
        tx.category || '其他',
        tx.merchant || '',
        Number(tx.amount || 0).toFixed(2),
        txCurr,
        hkdVal,
        accName,
        tx.created_by_name || '',
        srcLabel,
        tx.note || ''
      ]
        .map(escapeCsvCell)
        .join(',')
    })

    const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)

    const ledgerTag = activeLedger ? `_${activeLedger.name}` : ''
    const filterTag = filterCategory !== 'ALL' ? `_${filterCategory}` : ''
    const fileName = `AI記帳明細${ledgerTag}_${currentMonth}${filterTag}.csv`

    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', fileName)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)

    setAiFeedback({
      type: 'success',
      text: `已匯出 ${filteredTransactions.length} 筆明細至 ${fileName}`
    })
  }

  const budgetPercent =
    monthlyBudget > 0 ? Math.min(Math.round((totalExpense / monthlyBudget) * 100), 100) : 0
  const isOverBudget = monthlyBudget > 0 && totalExpense > monthlyBudget

  const openBudgetGoalsModal = (tab = 'budgets') => {
    setBudgetModalInitialTab(tab)
    setShowBudgetGoalsModal(true)
  }

  const handleSelectManualAccount = (accId) => {
    setTxAccountId(accId)
    if (accId && accountsMap[accId]) {
      setTxCurrency(accountsMap[accId].currency || 'HKD')
    }
  }

  // ==================== 編輯現有交易紀錄 ====================
  const openEditModal = (tx) => {
    setConfirmDeleteId(null)
    setEditingTx(tx)
    setEditType(tx.type === 'income' ? 'income' : 'expense')
    setEditMerchant(tx.merchant || '')
    setEditAmount(String(tx.amount ?? ''))
    setEditCurrency((tx.currency || 'HKD').toUpperCase())
    setEditAccountId(tx.account_id || '')
    setEditCategory(tx.category && tx.category !== '收入' ? tx.category : '餐飲')
    setEditDate(tx.transaction_date || getTodayLocal())
    setEditNote(tx.note || '')
  }

  const handleSelectEditAccount = (accId) => {
    setEditAccountId(accId)
    if (accId && accountsMap[accId]) {
      setEditCurrency(accountsMap[accId].currency || 'HKD')
    }
  }

  const handleUpdateTransaction = async (e) => {
    e.preventDefault()
    if (!editingTx || !editMerchant.trim() || !editAmount || Number(editAmount) <= 0) return

    setUpdatingTx(true)
    const rateToHkd = getRateToHkd(editCurrency, rates)

    const { error } = await supabase
      .from('transactions')
      .update({
        transaction_date: editDate,
        merchant: editMerchant.trim(),
        amount: Number(editAmount),
        currency: editCurrency,
        exchange_rate: rateToHkd,
        account_id: editAccountId || null,
        type: editType,
        category: editType === 'income' ? '收入' : editCategory,
        note: editNote.trim() || null
      })
      .eq('id', editingTx.id)

    setUpdatingTx(false)
    if (!error) {
      const updatedMonth = editDate.slice(0, 7)
      setEditingTx(null)
      fetchAccountsAndGoals()
      if (updatedMonth && updatedMonth !== currentMonth) {
        setCurrentMonth(updatedMonth)
      } else {
        fetchMonthData()
      }
      setAiFeedback({
        type: 'success',
        text: `已更新交易紀錄：${editMerchant.trim()}`
      })
    }
  }

  // ==================== AI 自然語言一句話記帳處理 ====================
  const handleAiQuickAdd = async (e) => {
    e.preventDefault()
    if (!aiInput.trim() || aiParsing || !activeLedgerId) return

    setAiParsing(true)
    setAiFeedback(null)

    const selectedAcc = aiAccountId ? accountsMap[aiAccountId] : null
    const defaultCurr = selectedAcc ? selectedAcc.currency : 'HKD'

    try {
      const { data, error } = await supabase.functions.invoke('ai-parse-transaction', {
        body: {
          text: aiInput.trim(),
          today: getTodayLocal(),
          defaultCurrency: defaultCurr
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

      if (data?.error) throw new Error(data.error)

      const parsedItems = data?.transactions || []
      if (parsedItems.length === 0) {
        setAiFeedback({
          type: 'error',
          text: '無法辨識出金額或消費項目，請試著描述得更具體一些（例如：午餐 65 元）'
        })
        setAiParsing(false)
        return
      }

      const rowsToInsert = parsedItems.map((item) => {
        const curr = (item.currency || defaultCurr || 'HKD').toUpperCase()
        const rateToHkd = getRateToHkd(curr, rates)
        return {
          ledger_id: activeLedgerId,
          created_by_name: currentUserNickname,
          transaction_date: item.transaction_date || getTodayLocal(),
          merchant: String(item.merchant || '未命名項目').trim(),
          amount: Math.abs(Number(item.amount) || 0),
          currency: curr,
          exchange_rate: rateToHkd,
          account_id: aiAccountId || null,
          type: item.type === 'income' ? 'income' : 'expense',
          category: item.type === 'income' ? '收入' : item.category || '其他',
          note: item.note ? String(item.note).trim() : null,
          source: 'ai_text'
        }
      })

      const { error: insertError } = await supabase.from('transactions').insert(rowsToInsert)
      if (insertError) throw new Error('儲存資料庫失敗：' + insertError.message)

      const summaryText = rowsToInsert
        .map(
          (r) =>
            `${r.merchant} (${r.category}) ${r.type === 'income' ? '+' : '-'}${formatMoney(
              r.amount,
              r.currency
            )}`
        )
        .join('、')

      setAiFeedback({ type: 'success', text: `已自動記帳：${summaryText}` })
      setAiInput('')

      fetchAccountsAndGoals()
      const firstMonth = rowsToInsert[0].transaction_date.slice(0, 7)
      if (firstMonth && firstMonth !== currentMonth) {
        setCurrentMonth(firstMonth)
      } else {
        fetchMonthData()
      }
    } catch (err) {
      setAiFeedback({ type: 'error', text: err.message || 'AI 記帳發生異常，請稍後再試' })
    } finally {
      setAiParsing(false)
    }
  }

  // ==================== PDF 月結單匯入邏輯 ====================
  const openPdfModal = () => {
    setPdfFile(null)
    setPdfPassword('')
    setPdfNeedsPassword(false)
    setPdfStatusText('')
    setPdfError('')
    setPdfPreviewList([])
    setShowPdfModal(true)
  }

  const processPdfStatement = async (fileToProcess, passwordInput = '') => {
    if (!fileToProcess) return
    setPdfError('')
    setPdfStatusText('正在本機解密與萃取月結單文字...')

    try {
      const { pages, numPages } = await extractTextFromPdf(fileToProcess, passwordInput)
      setPdfNeedsPassword(false)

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

      for (let i = 0; i < chunks.length; i++) {
        setPdfStatusText(
          `AI 正在解析交易明細（共 ${numPages} 頁，進度 ${i + 1}/${chunks.length}）...`
        )

        const { data, error } = await supabase.functions.invoke('ai-parse-statement', {
          body: { statementText: chunks[i], today: getTodayLocal() }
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

        if (data?.error) throw new Error(data.error)
        if (Array.isArray(data?.transactions)) {
          allExtracted = allExtracted.concat(data.transactions)
        }
      }

      if (allExtracted.length === 0) {
        setPdfStatusText('')
        setPdfError('未能從這份 PDF 辨識出交易明細，請確認檔案為文字型銀行或信用卡電子月結單。')
        return
      }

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

  const togglePreviewItem = (tempId) => {
    setPdfPreviewList((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, checked: !item.checked } : item))
    )
  }

  const updatePreviewCategory = (tempId, newCategory) => {
    setPdfPreviewList((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, category: newCategory } : item))
    )
  }

  const handleConfirmPdfImport = async () => {
    const selectedItems = pdfPreviewList.filter((item) => item.checked && item.amount > 0)
    if (selectedItems.length === 0 || !activeLedgerId) return

    setPdfImporting(true)
    setPdfError('')

    const targetAcc = pdfAccountId ? accountsMap[pdfAccountId] : null
    const importCurr = targetAcc ? targetAcc.currency : 'HKD'
    const rateToHkd = getRateToHkd(importCurr, rates)

    const rowsToInsert = selectedItems.map((item) => ({
      ledger_id: activeLedgerId,
      created_by_name: currentUserNickname,
      transaction_date: item.transaction_date,
      merchant: item.merchant,
      amount: item.amount,
      currency: importCurr,
      exchange_rate: rateToHkd,
      account_id: pdfAccountId || null,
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

    fetchAccountsAndGoals()
    const targetMonth = rowsToInsert[0].transaction_date.slice(0, 7)
    if (targetMonth && targetMonth !== currentMonth) {
      setCurrentMonth(targetMonth)
    } else {
      fetchMonthData()
    }
  }

  // ==================== Alipay / WeChat Pay CSV 匯入邏輯 ====================
  const openCsvModal = () => {
    setCsvFileName('')
    setCsvPlatform('')
    setCsvError('')
    setCsvPreviewList([])
    setCsvCurrency(csvAccountId && accountsMap[csvAccountId] ? accountsMap[csvAccountId].currency : 'CNY')
    setShowCsvModal(true)
  }

  const handleSelectCsvAccount = (accId) => {
    setCsvAccountId(accId)
    if (accId && accountsMap[accId]) {
      setCsvCurrency(accountsMap[accId].currency || 'CNY')
    }
  }

  const handleCsvFileChange = async (e) => {
    const selected = e.target.files?.[0]
    if (!selected) return

    setCsvFileName(selected.name)
    setCsvError('')
    setCsvPreviewList([])
    setCsvParsing(true)

    try {
      const { platform, transactions: parsedList } = await parseBillCsv(selected)
      if (parsedList.length === 0) {
        setCsvError('檔案中找不到有效的收支金額紀錄。')
      } else {
        setCsvPlatform(platform)
        setCsvPreviewList(parsedList)
      }
    } catch (err) {
      setCsvError(err.message || '解析 CSV 帳單時發生錯誤')
    } finally {
      setCsvParsing(false)
      e.target.value = ''
    }
  }

  const toggleCsvPreviewItem = (tempId) => {
    setCsvPreviewList((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, checked: !item.checked } : item))
    )
  }

  const updateCsvPreviewCategory = (tempId, newCategory) => {
    setCsvPreviewList((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, category: newCategory } : item))
    )
  }

  const toggleAllCsvValidItems = (selectAll) => {
    setCsvPreviewList((prev) =>
      prev.map((item) => ({
        ...item,
        checked: selectAll ? !item.skipTag : false
      }))
    )
  }

  const handleConfirmCsvImport = async () => {
    const selectedItems = csvPreviewList.filter((item) => item.checked && item.amount > 0)
    if (selectedItems.length === 0 || !activeLedgerId) return

    setCsvImporting(true)
    setCsvError('')

    const rateToHkd = getRateToHkd(csvCurrency, rates)
    const platformLabel =
      csvPlatform === 'wechat' ? '微信支付' : csvPlatform === 'alipay' ? '支付寶' : 'CSV帳單'

    const rowsToInsert = selectedItems.map((item) => ({
      ledger_id: activeLedgerId,
      created_by_name: currentUserNickname,
      transaction_date: item.transaction_date,
      merchant: item.merchant,
      amount: item.amount,
      currency: csvCurrency,
      exchange_rate: rateToHkd,
      account_id: csvAccountId || null,
      type: item.type,
      category: item.type === 'income' ? '收入' : item.category,
      note: item.note || null,
      source: 'csv_import'
    }))

    const { error } = await supabase.from('transactions').insert(rowsToInsert)
    setCsvImporting(false)

    if (error) {
      setCsvError('批次寫入資料庫失敗：' + error.message)
      return
    }

    setShowCsvModal(false)
    setAiFeedback({
      type: 'success',
      text: `成功從 ${platformLabel} CSV 匯入 ${rowsToInsert.length} 筆交易紀錄（${csvCurrency}）！`
    })

    fetchAccountsAndGoals()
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
    if (!merchant.trim() || !amount || Number(amount) <= 0 || !activeLedgerId) return

    setSubmitting(true)
    const rateToHkd = getRateToHkd(txCurrency, rates)

    const { error } = await supabase.from('transactions').insert({
      ledger_id: activeLedgerId,
      created_by_name: currentUserNickname,
      transaction_date: txDate,
      merchant: merchant.trim(),
      amount: Number(amount),
      currency: txCurrency,
      exchange_rate: rateToHkd,
      account_id: txAccountId || null,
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
      fetchAccountsAndGoals()
    }
  }

  const handleDeleteTransaction = async (id) => {
    const { error } = await supabase.from('transactions').delete().eq('id', id)
    if (!error) {
      setTransactions((prev) => prev.filter((item) => item.id !== id))
      setConfirmDeleteId(null)
      fetchAccountsAndGoals()
    }
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
  }

  const selectedPdfCount = pdfPreviewList.filter((i) => i.checked).length
  const selectedCsvCount = csvPreviewList.filter((i) => i.checked).length
  const manualHkdPreview =
    txCurrency !== 'HKD' && Number(amount) > 0
      ? Number(amount) * getRateToHkd(txCurrency, rates)
      : null
  const editHkdPreview =
    editCurrency !== 'HKD' && Number(editAmount) > 0
      ? Number(editAmount) * getRateToHkd(editCurrency, rates)
      : null

  const activeCategoryBudgetEntries = Object.entries(categoryBudgets)

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-28">
      <div className="max-w-md mx-auto px-4 pt-4 space-y-4">
        {/* 多用戶帳本空間切換頂欄 */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-900/90 border border-slate-800/90">
          <button
            type="button"
            onClick={() => setShowLedgerModal(true)}
            className="flex items-center gap-2 min-w-0 text-left hover:opacity-90 transition cursor-pointer"
          >
            <div className="w-7 h-7 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold text-white truncate max-w-[140px]">
                  {activeLedger?.name || '載入帳本中...'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>
              <p className="text-[10px] text-slate-400 truncate">
                記帳身份：{currentUserNickname}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setShowLedgerModal(true)}
            className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-emerald-500/50 text-[11px] font-medium text-emerald-300 shrink-0 transition cursor-pointer"
          >
            切換 / 邀請共享
          </button>
        </div>

        {/* 月份切換與功能按鈕列 */}
        <header className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1">
            <button
              onClick={() => shiftMonth(-1)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              aria-label="上個月"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs sm:text-sm font-semibold px-1 tracking-wide tabular-nums">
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
              className="flex items-center gap-1 px-2 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
              title="匯入銀行/信用卡 PDF 月結單"
            >
              <FileText className="w-3.5 h-3.5 text-sky-400" />
              <span>PDF</span>
            </button>
            <button
              onClick={openCsvModal}
              className="flex items-center gap-1 px-2 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
              title="匯入支付寶 / 微信支付 CSV 帳單"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400" />
              <span>CSV</span>
            </button>
            <button
              onClick={() => openBudgetGoalsModal('budgets')}
              className="flex items-center gap-1 px-2 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
              title="預算與存錢目標"
            >
              <Target className="w-3.5 h-3.5 text-emerald-400" />
              <span>預算</span>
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

        {/* 多帳戶資產橫向卡片列 */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5 shrink-0">
                <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                帳本帳戶資產
              </span>
              {accounts.length > 0 && (
                <span
                  className={`text-[11px] font-bold tabular-nums truncate ${
                    totalNetAssetHkd < 0 ? 'text-rose-400' : 'text-emerald-300'
                  }`}
                >
                  總淨資產 ≈ HK${Math.round(totalNetAssetHkd).toLocaleString()}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowAccountsModal(true)}
              className="text-[11px] font-medium text-emerald-400 hover:underline shrink-0 cursor-pointer"
            >
              管理帳戶 / 匯率 →
            </button>
          </div>

          <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
            {accounts.map((acc) => {
              const bal = accountBalances[acc.id] ?? Number(acc.initial_balance || 0)
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => setShowAccountsModal(true)}
                  className="px-3.5 py-2.5 rounded-2xl bg-slate-900 border border-slate-800/90 hover:border-slate-700 text-left shrink-0 min-w-[132px] transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-300 truncate max-w-[85px]">
                      {acc.name}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                      {acc.currency}
                    </span>
                  </div>
                  <p
                    className={`text-sm font-bold mt-1 tabular-nums ${
                      bal < 0 ? 'text-rose-400' : 'text-white'
                    }`}
                  >
                    {formatMoney(bal, acc.currency)}
                  </p>
                </button>
              )
            })}

            <button
              type="button"
              onClick={() => setShowAccountsModal(true)}
              className="px-3.5 py-2.5 rounded-2xl border border-dashed border-slate-700 hover:border-emerald-400/60 bg-slate-900/40 text-slate-400 hover:text-emerald-300 flex flex-col items-center justify-center shrink-0 min-w-[105px] h-[62px] transition cursor-pointer"
            >
              <Plus className="w-4 h-4 mb-0.5" />
              <span className="text-[11px] font-medium">添加帳戶</span>
            </button>
          </div>
        </section>

        {/* 存錢目標進度條卡片列 */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
              <PiggyBank className="w-3.5 h-3.5 text-amber-400" />
              存錢目標進度
            </span>
            <button
              type="button"
              onClick={() => openBudgetGoalsModal('goals')}
              className="text-[11px] font-medium text-amber-400 hover:underline cursor-pointer"
            >
              {savingsGoals.length > 0 ? '存入 / 管理目標 →' : '+ 設定目標'}
            </button>
          </div>

          {savingsGoals.length === 0 ? (
            <button
              type="button"
              onClick={() => openBudgetGoalsModal('goals')}
              className="w-full py-3 px-4 rounded-2xl border border-dashed border-slate-800 hover:border-amber-400/50 bg-slate-900/40 text-xs text-slate-400 hover:text-amber-200 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              建立第一個存錢目標（例如：日本旅行基金、備用金）
            </button>
          ) : (
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {savingsGoals.map((goal) => {
                const current = Number(goal.current_amount || 0)
                const target = Number(goal.target_amount || 1)
                const pct = Math.min(Math.round((current / target) * 100), 100)
                const barColor = GOAL_BAR_COLORS[goal.color] || 'bg-emerald-500'

                return (
                  <button
                    key={goal.id}
                    type="button"
                    onClick={() => openBudgetGoalsModal('goals')}
                    className="p-3 rounded-2xl bg-slate-900 border border-slate-800/90 hover:border-slate-700 text-left shrink-0 min-w-[165px] space-y-2 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate max-w-[105px]">
                        {goal.name}
                      </span>
                      <span className="text-[11px] font-bold text-amber-400 tabular-nums">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-slate-400 tabular-nums">
                      HK${Math.round(current).toLocaleString()} / ${Math.round(target).toLocaleString()}
                    </p>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        {/* 本月收支總結卡片 */}
        <section className="p-5 rounded-3xl bg-gradient-to-br from-slate-900 to-slate-900/70 border border-slate-800/80 shadow-lg space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs text-slate-400">本月總支出（折合 HKD）</p>
                {momPercent !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                      momPercent <= 0
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {momPercent <= 0 ? (
                      <TrendingDown className="w-3 h-3" />
                    ) : (
                      <TrendingUp className="w-3 h-3" />
                    )}
                    較上月 {momPercent > 0 ? `+${momPercent}%` : `${momPercent}%`}
                  </span>
                )}
              </div>
              <p className="text-3xl font-bold text-white tracking-tight mt-1 tabular-nums">
                HK$
                {totalExpense.toLocaleString('en-US', {
                  minimumFractionDigits: 0,
                  maximumFractionDigits: 2
                })}
              </p>
            </div>

            <div className="text-right space-y-1">
              <div>
                <p className="text-[11px] text-slate-400">本月收入</p>
                <p className="text-sm font-semibold text-emerald-400 tabular-nums">
                  +HK$
                  {totalIncome.toLocaleString('en-US', {
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 2
                  })}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-3 py-2 rounded-2xl bg-slate-950/75 border border-slate-800/80 text-xs">
            <div className="flex items-center gap-1.5 tabular-nums">
              <span className="text-slate-400">本月淨結餘：</span>
              <span
                className={`font-bold ${
                  netBalance >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {netBalance >= 0 ? '+' : '-'}HK${Math.abs(Math.round(netBalance)).toLocaleString()}
              </span>
            </div>

            {savingsRate !== null ? (
              <span
                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold tabular-nums ${
                  savingsRate >= 20
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : savingsRate >= 0
                    ? 'bg-sky-500/15 text-sky-300'
                    : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                儲蓄率 {savingsRate}%
              </span>
            ) : (
              <span className="text-[11px] text-slate-500">尚無收入紀錄</span>
            )}
          </div>

          {/* 總預算進度條 */}
          <div className="pt-2 border-t border-slate-800/80 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">
                {monthlyBudget > 0
                  ? isOverBudget
                    ? `總預算已超支 HK$${Math.round(totalExpense - monthlyBudget).toLocaleString()}`
                    : `剩餘總預算 HK$${Math.round(monthlyBudget - totalExpense).toLocaleString()}`
                  : '尚未設定每月總預算上限'}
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

          {activeCategoryBudgetEntries.length > 0 && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-400">分類預算監控</span>
                <button
                  type="button"
                  onClick={() => openBudgetGoalsModal('budgets')}
                  className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
                >
                  調整上限
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {activeCategoryBudgetEntries.map(([catName, cap]) => {
                  const spent = categoryExpenses[catName] || 0
                  const rawRatio = cap > 0 ? (spent / cap) * 100 : 0
                  const barWidth = Math.min(Math.round(rawRatio), 100)
                  const over = spent > cap

                  return (
                    <div key={catName} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] tabular-nums">
                        <span className="text-slate-300 font-medium">{catName}</span>
                        <span className={over ? 'text-rose-400 font-semibold' : 'text-slate-400'}>
                          ${Math.round(spent).toLocaleString()} / ${cap.toLocaleString()}
                          {over && `（超支 $${Math.round(spent - cap).toLocaleString()}）`}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            over
                              ? 'bg-rose-500'
                              : rawRatio > 80
                              ? 'bg-amber-400'
                              : 'bg-sky-400'
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </section>

        {/* 三大功能分頁切換列 */}
        <nav className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-900 border border-slate-800/80">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'list'
                ? 'bg-slate-800 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <List className="w-3.5 h-3.5 text-emerald-400" />
            明細
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'calendar'
                ? 'bg-slate-800 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5 text-sky-400" />
            日曆
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('charts')}
            className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'charts'
                ? 'bg-slate-800 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <PieChartIcon className="w-3.5 h-3.5 text-amber-400" />
            圖表分析
          </button>
        </nav>

        {/* 分頁一：AI 一句話記帳 + 搜尋篩選 + 交易明細列表 */}
        {activeTab === 'list' && (
          <>
            <section className="space-y-2">
              <form
                onSubmit={handleAiQuickAdd}
                className="p-2 rounded-2xl bg-slate-900 border border-emerald-500/30 focus-within:border-emerald-400 transition space-y-1.5 shadow-sm"
              >
                <div className="flex items-center gap-2">
                  <div className="pl-2 text-emerald-400 shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={aiInput}
                    onChange={(e) => setAiInput(e.target.value)}
                    disabled={aiParsing}
                    placeholder="AI 記帳：如「午餐 58」或「拉麵 1200 日圓」"
                    className="w-full bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none py-1"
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
                </div>

                {accounts.length > 0 && (
                  <div className="flex items-center gap-1.5 px-2 pt-1 border-t border-slate-800/80 text-[11px]">
                    <span className="text-slate-500 shrink-0">記帳帳戶：</span>
                    <select
                      value={aiAccountId}
                      onChange={(e) => setAiAccountId(e.target.value)}
                      className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-slate-300 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="">不指定帳戶</option>
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.currency})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </form>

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

            {/* 交易明細標題、匯出 CSV 備份、關鍵字搜尋與分類篩選 */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    交易明細 ({filteredTransactions.length}
                    {isFiltering ? ` / ${transactions.length}` : ''})
                  </h2>
                  {transactions.length > 0 && (
                    <span className="text-[10px] text-slate-500">點擊項目可修改</span>
                  )}
                </div>

                {filteredTransactions.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 hover:border-emerald-500/50 text-[11px] font-medium text-slate-300 hover:text-emerald-300 transition cursor-pointer"
                  >
                    <Download className="w-3 h-3 text-emerald-400" />
                    匯出 CSV
                  </button>
                )}
              </div>

              {transactions.length > 0 && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="搜尋商戶、成員暱稱、備註、帳戶或日期..."
                      className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-900 border border-slate-800/90 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/60 transition"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setFilterCategory('ALL')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 border transition cursor-pointer ${
                        filterCategory === 'ALL'
                          ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      全部
                    </button>
                    {CATEGORIES.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setFilterCategory(c.name)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 border transition cursor-pointer ${
                          filterCategory === c.name
                            ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>

                  {isFiltering && (
                    <div className="px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800/90 flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-slate-400">篩選小計：</span>
                        {filteredStats.exp > 0 && (
                          <span className="text-rose-400 font-semibold">
                            支出 -HK${Math.round(filteredStats.exp).toLocaleString()}
                          </span>
                        )}
                        {filteredStats.inc > 0 && (
                          <span className="text-emerald-400 font-semibold">
                            收入 +HK${Math.round(filteredStats.inc).toLocaleString()}
                          </span>
                        )}
                        {filteredStats.exp === 0 && filteredStats.inc === 0 && (
                          <span className="text-slate-500">HK$0</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('')
                          setFilterCategory('ALL')
                        }}
                        className="text-emerald-400 hover:underline shrink-0 cursor-pointer"
                      >
                        重設篩選
                      </button>
                    </div>
                  )}
                </div>
              )}

              {loading ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-6 h-6 text-emerald-400 animate-spin" />
                </div>
              ) : transactions.length === 0 ? (
                <div className="py-12 text-center rounded-2xl bg-slate-900/40 border border-slate-800/60">
                  <p className="text-sm text-slate-400">這個月還沒有任何記帳紀錄</p>
                  <p className="text-xs text-slate-500 mt-1">
                    試試上方 AI 輸入框，或點擊右上角匯入 PDF / CSV 帳單
                  </p>
                </div>
              ) : filteredTransactions.length === 0 ? (
                <div className="py-10 text-center rounded-2xl bg-slate-900/40 border border-slate-800/60 space-y-2">
                  <p className="text-sm text-slate-400">找不到符合篩選條件的交易紀錄</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('')
                      setFilterCategory('ALL')
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 text-xs text-emerald-400 hover:bg-slate-700 transition cursor-pointer"
                  >
                    清除搜尋與分類篩選
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredTransactions.map((tx) => {
                    const meta = getCategoryMeta(tx.category)
                    const IconComponent = meta.icon
                    const isIncome = tx.type === 'income'
                    const txCurr = tx.currency || 'HKD'
                    const hkdVal = getTxHkdAmount(tx)
                    const accName = tx.account_id ? accountsMap[tx.account_id]?.name : null

                    return (
                      <div
                        key={tx.id}
                        onClick={() => openEditModal(tx)}
                        className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800/80 hover:border-slate-700 flex items-center justify-between gap-3 transition cursor-pointer"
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
                              {tx.source === 'csv_import' && (
                                <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500/10 text-amber-400 shrink-0">
                                  CSV
                                </span>
                              )}
                            </div>
                            <div className="flex items-center flex-wrap gap-1.5 text-xs text-slate-400 mt-0.5">
                              <span>{tx.transaction_date}</span>
                              <span>·</span>
                              <span>{tx.category}</span>
                              {accName && (
                                <>
                                  <span>·</span>
                                  <span className="text-sky-400">{accName}</span>
                                </>
                              )}
                              {tx.created_by_name && (
                                <>
                                  <span>·</span>
                                  <span className="px-1.5 py-0.2 rounded bg-slate-800 text-[10px] text-emerald-300">
                                    {tx.created_by_name}
                                  </span>
                                </>
                              )}
                              {tx.note && (
                                <>
                                  <span>·</span>
                                  <span className="truncate max-w-[90px]">{tx.note}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-2 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div
                            onClick={() => openEditModal(tx)}
                            className="text-right cursor-pointer"
                          >
                            <span
                              className={`text-sm font-semibold tabular-nums block ${
                                isIncome ? 'text-emerald-400' : 'text-white'
                              }`}
                            >
                              {isIncome ? '+' : '-'}
                              {formatMoney(tx.amount, txCurr)}
                            </span>
                            {txCurr !== 'HKD' && (
                              <span className="text-[10px] text-slate-400 tabular-nums">
                                ≈ {formatMoney(hkdVal, 'HKD')}
                              </span>
                            )}
                          </div>

                          {confirmDeleteId === tx.id ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteTransaction(tx.id)}
                              className="px-2 py-1 rounded-lg bg-rose-500 text-white text-xs font-medium cursor-pointer"
                            >
                              確認
                            </button>
                          ) : (
                            <button
                              type="button"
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
          </>
        )}

        {/* 分頁二：日曆視圖 */}
        {activeTab === 'calendar' && (
          <CalendarView
            currentMonth={currentMonth}
            transactions={transactions}
            accountsMap={accountsMap}
          />
        )}

        {/* 分頁三：AI 未來預測折線圖、年度總結、商戶排行與圓形圖 */}
        {activeTab === 'charts' && (
          <AnalyticsView
            currentMonth={currentMonth}
            transactions={transactions}
            totalExpense={totalExpense}
            totalIncome={totalIncome}
            monthlyBudget={monthlyBudget}
            totalNetAssetHkd={totalNetAssetHkd}
            hasAccounts={accounts.length > 0}
            savingsGoals={savingsGoals}
          />
        )}
      </div>

      {/* 右下角懸浮手動新增按鈕 */}
      <button
        onClick={() => setShowAddModal(true)}
        className="fixed bottom-6 right-6 w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/25 flex items-center justify-center transition active:scale-95 cursor-pointer"
        aria-label="手動新增記帳"
      >
        <Plus className="w-6 h-6 stroke-[2.5]" />
      </button>

      {/* 多用戶帳本切換與家庭共享彈窗 */}
      {showLedgerModal && (
        <LedgerModal
          onClose={() => setShowLedgerModal(false)}
          session={session}
          ledgers={ledgers}
          activeLedgerId={activeLedgerId}
          onSelectLedger={(id) => {
            handleSwitchLedger(id)
            setShowLedgerModal(false)
          }}
          onLedgersChanged={(preferredId) => fetchUserLedgers(preferredId)}
        />
      )}

      {/* 多帳戶與實時匯率管理彈窗 */}
      {showAccountsModal && (
        <AccountsModal
          onClose={() => setShowAccountsModal(false)}
          ledgerId={activeLedgerId}
          accounts={accounts}
          accountBalances={accountBalances}
          rates={rates}
          ratesUpdatedAt={ratesUpdatedAt}
          onRefreshRates={() => loadRates(true)}
          refreshingRates={refreshingRates}
          onAccountsChanged={fetchAccountsAndGoals}
        />
      )}

      {/* 模組化預算與存錢目標管理彈窗 */}
      {showBudgetGoalsModal && (
        <BudgetAndGoalsModal
          onClose={() => setShowBudgetGoalsModal(false)}
          initialTab={budgetModalInitialTab}
          ledgerId={activeLedgerId}
          userId={session.user.id}
          monthlyBudget={monthlyBudget}
          categoryBudgets={categoryBudgets}
          categoryExpenses={categoryExpenses}
          savingsGoals={savingsGoals}
          onDataChanged={() => {
            fetchMonthData()
            fetchAccountsAndGoals()
          }}
        />
      )}

      {/* 編輯現有交易紀錄彈窗 */}
      {editingTx && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Pencil className="w-4 h-4 text-emerald-400" />
                <h3 className="text-base font-bold text-white">編輯交易紀錄</h3>
              </div>
              <button
                onClick={() => setEditingTx(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-xl">
              <button
                type="button"
                onClick={() => setEditType('expense')}
                className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  editType === 'expense'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                支出
              </button>
              <button
                type="button"
                onClick={() => setEditType('income')}
                className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  editType === 'income'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                收入
              </button>
            </div>

            <form onSubmit={handleUpdateTransaction} className="space-y-3.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">幣種與金額</label>
                <div className="flex gap-2">
                  <select
                    value={editCurrency}
                    onChange={(e) => setEditCurrency(e.target.value)}
                    className="px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="flex-1 px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                {editHkdPreview !== null && (
                  <p className="text-[11px] text-emerald-400 mt-1 tabular-nums">
                    實時匯率換算：≈ HK${editHkdPreview.toFixed(2)}（1 {editCurrency} ={' '}
                    {getRateToHkd(editCurrency, rates).toFixed(4)} HKD）
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">帳戶</label>
                  <select
                    value={editAccountId}
                    onChange={(e) => handleSelectEditAccount(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">不指定帳戶</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.currency})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">日期</label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">商戶 / 項目名稱</label>
                <input
                  type="text"
                  required
                  value={editMerchant}
                  onChange={(e) => setEditMerchant(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              {editType === 'expense' && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">分類</label>
                  <div className="grid grid-cols-4 gap-2">
                    {CATEGORIES.filter((c) => c.name !== '收入').map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setEditCategory(c.name)}
                        className={`py-2 px-2 rounded-xl text-xs font-medium border transition cursor-pointer ${
                          editCategory === c.name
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
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="補充說明..."
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={updatingTx}
                className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm rounded-xl transition cursor-pointer"
              >
                {updatingTx ? '儲存修改中...' : '儲存修改'}
              </button>
            </form>
          </div>
        </div>
      )}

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

            {accounts.length > 0 && (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs shrink-0">
                <span className="text-slate-400">對應入帳/扣款帳戶：</span>
                <select
                  value={pdfAccountId}
                  onChange={(e) => setPdfAccountId(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white focus:outline-none"
                >
                  <option value="">不指定帳戶 (HKD)</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.currency})
                    </option>
                  ))}
                </select>
              </div>
            )}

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

      {/* Alipay / WeChat Pay CSV 帳單匯入與預覽彈窗 */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 max-h-[88vh] flex flex-col">
            <div className="flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-base font-bold text-white">匯入支付寶 / 微信 CSV 帳單</h3>
                  {csvPlatform && (
                    <span className="text-[11px] text-amber-400">
                      已自動識別：{csvPlatform === 'wechat' ? '微信支付帳單' : '支付寶交易明細'}
                    </span>
                  )}
                </div>
              </div>
              <button
                onClick={() => setShowCsvModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs shrink-0">
              <div>
                <span className="text-[10px] text-slate-500 block mb-1">對應帳戶</span>
                <select
                  value={csvAccountId}
                  onChange={(e) => handleSelectCsvAccount(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white focus:outline-none"
                >
                  <option value="">不指定帳戶</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.currency})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block mb-1">帳單幣種</span>
                <select
                  value={csvCurrency}
                  onChange={(e) => setCsvCurrency(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white focus:outline-none"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.name})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {csvPreviewList.length === 0 && (
              <div className="space-y-4">
                <input
                  ref={csvFileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileChange}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => csvFileInputRef.current?.click()}
                  disabled={csvParsing}
                  className="w-full py-8 px-4 rounded-2xl border-2 border-dashed border-slate-700 hover:border-amber-400/60 bg-slate-950/60 flex flex-col items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-7 h-7 text-amber-400" />
                  <span className="text-sm font-medium text-slate-200">
                    {csvFileName || '點擊選擇支付寶或微信支付匯出的 .csv 檔案'}
                  </span>
                  <span className="text-xs text-slate-500 text-center leading-relaxed">
                    自動相容 GBK 與 UTF-8 編碼 · 100% 本機解析不上傳原始帳單
                  </span>
                </button>

                {csvParsing && (
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center gap-2.5 text-xs text-amber-300">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>正在解析 CSV 帳單與自動分類...</span>
                  </div>
                )}

                {csvError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 leading-relaxed">
                    {csvError}
                  </div>
                )}
              </div>
            )}

            {csvPreviewList.length > 0 && (
              <>
                <div className="flex items-center justify-between text-xs text-slate-400 shrink-0">
                  <span>
                    解析出 {csvPreviewList.length} 筆（已選 {selectedCsvCount} 筆）
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => toggleAllCsvValidItems(selectedCsvCount === 0)}
                      className="text-slate-300 hover:text-white cursor-pointer"
                    >
                      {selectedCsvCount === 0 ? '全選有效項' : '取消全選'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCsvPreviewList([])
                        setCsvFileName('')
                        setCsvPlatform('')
                      }}
                      className="text-amber-400 hover:underline cursor-pointer"
                    >
                      重選檔案
                    </button>
                  </div>
                </div>

                <div className="overflow-y-auto space-y-2 pr-1 flex-1 min-h-0">
                  {csvPreviewList.map((item) => (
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
                        onClick={() => toggleCsvPreviewItem(item.tempId)}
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
                          {item.skipTag && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-800 text-slate-400 shrink-0">
                              {item.skipTag}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[11px] text-slate-400">{item.transaction_date}</span>
                          {item.type === 'expense' && (
                            <select
                              value={item.category}
                              onChange={(e) => updateCsvPreviewCategory(item.tempId, e.target.value)}
                              className="bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-[11px] text-slate-300 focus:outline-none"
                            >
                              {CATEGORIES.filter((c) => c.name !== '收入').map((c) => (
                                <option key={c.name} value={c.name}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          )}
                          {item.note && (
                            <span className="text-[10px] text-slate-500 truncate max-w-[90px]">
                              {item.note}
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className={`text-xs font-semibold tabular-nums shrink-0 ${
                          item.type === 'income' ? 'text-emerald-400' : 'text-white'
                        }`}
                      >
                        {item.type === 'income' ? '+' : '-'}
                        {formatMoney(item.amount, csvCurrency)}
                      </span>
                    </div>
                  ))}
                </div>

                {csvError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 shrink-0">
                    {csvError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleConfirmCsvImport}
                  disabled={selectedCsvCount === 0 || csvImporting}
                  className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold text-sm rounded-xl transition shrink-0 cursor-pointer"
                >
                  {csvImporting
                    ? '正在寫入資料庫...'
                    : `一鍵匯入所選紀錄 (${selectedCsvCount} 筆)`}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* 手動新增記帳底部彈窗 */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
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
              <div>
                <label className="block text-xs text-slate-400 mb-1">幣種與金額</label>
                <div className="flex gap-2">
                  <select
                    value={txCurrency}
                    onChange={(e) => setTxCurrency(e.target.value)}
                    className="px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="flex-1 px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                {manualHkdPreview !== null && (
                  <p className="text-[11px] text-emerald-400 mt-1 tabular-nums">
                    實時匯率換算：≈ HK${manualHkdPreview.toFixed(2)}（1 {txCurrency} ={' '}
                    {getRateToHkd(txCurrency, rates).toFixed(4)} HKD）
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">帳戶</label>
                  <select
                    value={txAccountId}
                    onChange={(e) => handleSelectManualAccount(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">不指定帳戶</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.currency})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">日期</label>
                  <input
                    type="date"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500"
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
                  placeholder="例如：Starbucks 咖啡、東京拉麵"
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
    </div>
  )
}