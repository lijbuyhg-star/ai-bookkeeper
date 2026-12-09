// 檔案路徑：ai-bookkeeper/src/components/LedgerModal.jsx
import { useState, useEffect, useCallback } from 'react'
import {
  X,
  Users,
  Plus,
  KeyRound,
  Copy,
  Check,
  Crown,
  LogOut,
  Loader2,
  BookOpen,
  Pencil
} from 'lucide-react'
import { supabase } from '../lib/supabase'

export default function LedgerModal({
  onClose,
  session,
  ledgers,
  activeLedgerId,
  onSelectLedger,
  onLedgersChanged
}) {
  const [members, setMembers] = useState([])
  const [loadingMembers, setLoadingMembers] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)

  // 修改個人在此帳本的顯示暱稱
  const currentLedger = ledgers.find((l) => l.id === activeLedgerId) || ledgers[0]
  const [editingNickname, setEditingNickname] = useState(false)
  const [nicknameInput, setNicknameInput] = useState('')
  const [savingNickname, setSavingNickname] = useState(false)

  // 建立新共享帳本表單
  const [newLedgerName, setNewLedgerName] = useState('')
  const [ownerNickname, setOwnerNickname] = useState('')
  const [creatingLedger, setCreatingLedger] = useState(false)

  // 輸入邀請碼加入帳本表單
  const [inviteCodeInput, setInviteCodeInput] = useState('')
  const [joinNickname, setJoinNickname] = useState('')
  const [joiningLedger, setJoiningLedger] = useState(false)

  const [feedback, setFeedback] = useState(null)

  const defaultUserPrefix = (session?.user?.email || '成員').split('@')[0]

  useEffect(() => {
    setOwnerNickname(defaultUserPrefix)
    setJoinNickname(defaultUserPrefix)
  }, [defaultUserPrefix])

  // 載入當前帳本的所有成員
  const fetchMembers = useCallback(async () => {
    if (!activeLedgerId) return
    setLoadingMembers(true)
    const { data, error } = await supabase
      .from('ledger_members')
      .select('ledger_id, user_id, display_name, role, joined_at')
      .eq('ledger_id', activeLedgerId)
      .order('joined_at', { ascending: true })

    if (!error && data) {
      setMembers(data)
      const me = data.find((m) => m.user_id === session.user.id)
      if (me) setNicknameInput(me.display_name)
    }
    setLoadingMembers(false)
  }, [activeLedgerId, session.user.id])

  useEffect(() => {
    fetchMembers()
    setEditingNickname(false)
    setFeedback(null)
  }, [fetchMembers])

  const handleCopyInviteCode = async () => {
    if (!currentLedger?.invite_code) return
    try {
      await navigator.clipboard.writeText(currentLedger.invite_code)
      setCopiedCode(true)
      setTimeout(() => setCopiedCode(false), 2000)
    } catch {
      // 忽略剪貼簿權限限制
    }
  }

  // 更新自己在當前帳本的顯示暱稱
  const handleSaveNickname = async (e) => {
    e.preventDefault()
    if (!nicknameInput.trim() || !activeLedgerId) return
    setSavingNickname(true)
    const { error } = await supabase
      .from('ledger_members')
      .update({ display_name: nicknameInput.trim() })
      .eq('ledger_id', activeLedgerId)
      .eq('user_id', session.user.id)

    setSavingNickname(false)
    if (!error) {
      setEditingNickname(false)
      fetchMembers()
      onLedgersChanged(activeLedgerId)
      setFeedback({ type: 'success', text: '已更新你的記帳顯示暱稱！' })
    }
  }

  // 建立新的個人 / 家庭共享帳本
  const handleCreateLedger = async (e) => {
    e.preventDefault()
    if (!newLedgerName.trim() || creatingLedger) return

    setCreatingLedger(true)
    setFeedback(null)

    try {
      const { data: created, error: createErr } = await supabase
        .from('ledgers')
        .insert({
          name: newLedgerName.trim(),
          owner_id: session.user.id
        })
        .select()
        .single()

      if (createErr) throw new Error(createErr.message)

      const { error: memberErr } = await supabase.from('ledger_members').insert({
        ledger_id: created.id,
        user_id: session.user.id,
        display_name: ownerNickname.trim() || defaultUserPrefix,
        role: 'owner'
      })

      if (memberErr) throw new Error(memberErr.message)

      setNewLedgerName('')
      await onLedgersChanged(created.id)
      setFeedback({
        type: 'success',
        text: `已建立「${created.name}」！邀請碼為 ${created.invite_code}`
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || '建立帳本失敗' })
    } finally {
      setCreatingLedger(false)
    }
  }

  // 透過 6 位數邀請碼加入其他人的共享帳本
  const handleJoinLedger = async (e) => {
    e.preventDefault()
    if (!inviteCodeInput.trim() || joiningLedger) return

    setJoiningLedger(true)
    setFeedback(null)

    try {
      const { data: joinedLedgerId, error } = await supabase.rpc('join_ledger_by_code', {
        p_invite_code: inviteCodeInput.trim(),
        p_display_name: joinNickname.trim() || defaultUserPrefix
      })

      if (error) throw new Error(error.message)

      setInviteCodeInput('')
      await onLedgersChanged(joinedLedgerId)
      setFeedback({ type: 'success', text: '成功加入共享帳本並已切換！' })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || '邀請碼無效或加入失敗' })
    } finally {
      setJoiningLedger(false)
    }
  }

  // 退出非自己建立的共享帳本
  const handleLeaveLedger = async (ledgerId) => {
    const { error } = await supabase
      .from('ledger_members')
      .delete()
      .eq('ledger_id', ledgerId)
      .eq('user_id', session.user.id)

    if (!error) {
      const fallback = ledgers.find((l) => l.id !== ledgerId)
      await onLedgersChanged(fallback?.id)
      setFeedback({ type: 'success', text: '已退出該共享帳本' })
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-bold text-white">多用戶帳本與家庭共享</h3>
              <p className="text-[11px] text-slate-400 truncate max-w-[230px]">
                登入帳號：{session?.user?.email}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* 1. 切換我的帳本列表 */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-400">選擇目前使用的帳本</p>
          <div className="space-y-2">
            {ledgers.map((l) => {
              const isActive = l.id === activeLedgerId
              const isOwner = l.owner_id === session.user.id
              return (
                <div
                  key={l.id}
                  onClick={() => onSelectLedger(l.id)}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-2 transition cursor-pointer ${
                    isActive
                      ? 'bg-emerald-500/10 border-emerald-500/60'
                      : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <BookOpen
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-white truncate">{l.name}</span>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] rounded ${
                            isOwner
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-sky-500/15 text-sky-300'
                          }`}
                        >
                          {isOwner ? '擁有者' : '共享成員'}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        邀請碼：{l.invite_code}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {isActive && (
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-500 text-slate-950 text-[10px] font-bold">
                        使用中
                      </span>
                    )}
                    {!isOwner && (
                      <button
                        type="button"
                        onClick={() => handleLeaveLedger(l.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                        title="退出此共享帳本"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* 2. 當前帳本邀請碼與成員列表 */}
        {currentLedger && (
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] text-slate-400">當前帳本邀請碼（傳給家人或伴侶加入）</p>
                <p className="text-lg font-extrabold tracking-widest text-emerald-400 mt-0.5 font-mono">
                  {currentLedger.invite_code}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyInviteCode}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-emerald-500/50 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">已複製</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                    <span>複製邀請碼</span>
                  </>
                )}
              </button>
            </div>

            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">帳本成員 ({members.length} 人)</span>
                {!editingNickname && (
                  <button
                    type="button"
                    onClick={() => setEditingNickname(true)}
                    className="text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    修改我的暱稱
                  </button>
                )}
              </div>

              {editingNickname && (
                <form onSubmit={handleSaveNickname} className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    placeholder="輸入記帳顯示暱稱..."
                    className="flex-1 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={savingNickname}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-xs cursor-pointer"
                  >
                    儲存
                  </button>
                </form>
              )}

              {loadingMembers ? (
                <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {members.map((m) => (
                    <span
                      key={m.user_id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200"
                    >
                      {m.role === 'owner' && <Crown className="w-3 h-3 text-amber-400" />}
                      <span>{m.display_name}</span>
                      {m.user_id === session.user.id && (
                        <span className="text-[10px] text-emerald-400">(我)</span>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. 輸入邀請碼加入別人的帳本 */}
        <form
          onSubmit={handleJoinLedger}
          className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2.5"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-400">
            <KeyRound className="w-3.5 h-3.5" />
            <span>輸入邀請碼加入共享帳本</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              maxLength={8}
              value={inviteCodeInput}
              onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
              placeholder="6位數邀請碼"
              className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white uppercase font-mono focus:outline-none focus:border-sky-400"
            />
            <input
              type="text"
              required
              value={joinNickname}
              onChange={(e) => setJoinNickname(e.target.value)}
              placeholder="你的顯示暱稱"
              className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-sky-400"
            />
          </div>
          <button
            type="submit"
            disabled={joiningLedger}
            className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold text-xs transition cursor-pointer"
          >
            {joiningLedger ? '加入中...' : '加入共享帳本'}
          </button>
        </form>

        {/* 4. 建立新的共享帳本 */}
        <form
          onSubmit={handleCreateLedger}
          className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2.5"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <Plus className="w-3.5 h-3.5" />
            <span>建立新的共享帳本（家庭 / 情侶 / 旅行公數）</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={newLedgerName}
              onChange={(e) => setNewLedgerName(e.target.value)}
              placeholder="帳本名稱（如：家庭開支）"
              className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            />
            <input
              type="text"
              required
              value={ownerNickname}
              onChange={(e) => setOwnerNickname(e.target.value)}
              placeholder="你的顯示暱稱"
              className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            disabled={creatingLedger}
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-xs transition cursor-pointer"
          >
            {creatingLedger ? '建立中...' : '建立新帳本'}
          </button>
        </form>
        {/* 5. 登出目前帳號（切換其他用戶登入） */}
        <div className="pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="w-full py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            登出目前帳號（切換其他用戶登入）
          </button>
        </div>
      </div>
    </div>
  )
}