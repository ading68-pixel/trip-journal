/**
 * 可选：免费云端同步配置（Supabase）
 *
 * 如果你把 public/ 目录部署到了 Vercel / GitHub Pages / Cloudflare Pages 等静态网站托管平台，
 * 只需把你的 Supabase Project URL 和 Anon Public Key 填在下方，
 * 所有人打开网址就能自动连上同一个云端数据库，实现多人实时查看和共同编辑！
 *
 * 留空时：
 * - 若通过 `npm start` 运行本项目的 Node 服务，会自动启用内置服务端多人实时协作；
 * - 若直接静态打开，则默认使用本地存储，并仍可在页面「分享协作 → 免费云端同步」中动态配置。
 */
window.TRAVEL_PLANNER_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: ''
};
