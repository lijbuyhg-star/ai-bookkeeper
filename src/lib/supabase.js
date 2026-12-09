// 檔案路徑：ai-bookkeeper/src/lib/supabase.js
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!supabaseUrl || !supabasePublishableKey) {
  console.error('缺少 Supabase 環境變數，請檢查 .env 檔案設定。')
}

// 建立與 Supabase 雲端資料庫溝通的連線器
export const supabase = createClient(supabaseUrl, supabasePublishableKey)