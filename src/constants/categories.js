// 檔案路徑：ai-bookkeeper/src/constants/categories.js
import {
  Utensils,
  Car,
  ShoppingBag,
  Home,
  Gamepad2,
  HeartPulse,
  Wallet,
  MoreHorizontal
} from 'lucide-react'

// 預設消費與收入分類設定（未來 AI 解析也會自動對應到這些標準分類）
export const CATEGORIES = [
  { name: '餐飲', icon: Utensils, color: 'text-amber-400', bg: 'bg-amber-500/10' },
  { name: '交通', icon: Car, color: 'text-sky-400', bg: 'bg-sky-500/10' },
  { name: '購物', icon: ShoppingBag, color: 'text-pink-400', bg: 'bg-pink-500/10' },
  { name: '居家', icon: Home, color: 'text-indigo-400', bg: 'bg-indigo-500/10' },
  { name: '娛樂', icon: Gamepad2, color: 'text-purple-400', bg: 'bg-purple-500/10' },
  { name: '醫療', icon: HeartPulse, color: 'text-rose-400', bg: 'bg-rose-500/10' },
  { name: '收入', icon: Wallet, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
  { name: '其他', icon: MoreHorizontal, color: 'text-slate-400', bg: 'bg-slate-500/10' }
]

// 根據分類名稱取得對應的圖示與配色
export function getCategoryMeta(categoryName) {
  return (
    CATEGORIES.find((item) => item.name === categoryName) ||
    CATEGORIES[CATEGORIES.length - 1]
  )
}

// 取得本地時區的今日日期（格式：YYYY-MM-DD）
export function getTodayLocal() {
  return new Date().toLocaleDateString('en-CA')
}

// 取得本地時區的當前月份（格式：YYYY-MM）
export function getCurrentMonthLocal() {
  return getTodayLocal().slice(0, 7)
}