# 旅途手账 · TripJournal

一个**清新旅行手账风**的多人协作旅游行程规划网页。按天时间轴记录景点、美食、交通、住宿与时间节点，支持部署到 **Cloudflare Pages** 让所有人打开链接即可查看与共同编辑。

---

## 一、部署到 Cloudflare Pages（推荐，100% 免费）

本项目已内置 **Cloudflare Pages Functions + KV 云端存储接口**（`functions/api/`），并且已将你当前的「港澳行」打包进 `public/initial-trips.json`。

### 方式 1：Cloudflare Pages + 免费 KV（支持所有人打开**查看 + 在线共同编辑同步**，最推荐）

1. **推送到 GitHub**（包含根目录的 `public/`、`functions/`、`wrangler.toml`）。
2. 打开 [Cloudflare Dashboard](https://dash.cloudflare.com) → 左侧 **Workers & Pages** → **Create** → **Pages** → **Connect to Git**：
   - 选择你的仓库
   - **Framework preset**：选 `None`
   - **Build command**：留空
   - **Build output directory**：填 `public`
   - 点击 **Save and Deploy**
3. **开启免费云端存储（让所有人的修改实时保存共享）**：
   - 在 Cloudflare 左侧进入 **Storage & Databases → KV**，新建一个命名空间（例如叫 `trip-journal-kv`）。
   - 回到你的 Pages 项目 → **Settings → Bindings → Add → KV namespace**：
     - **Variable name** 必须填：`TRIPS_KV`
     - **KV namespace** 选择刚才新建的 `trip-journal-kv`
   - 保存后在 **Deployments** 里点击最新一次部署右侧的 **Retry deployment** 让绑定生效。
4. 完成！打开生成的 `https://你的项目名.pages.dev`，顶部会显示 `☁️ Cloudflare 云端协作`，首次打开自动载入「港澳行」，发给任何朋友都能实时查看和共同编辑！

### 方式 2：纯静态直接上传（30 秒上线，只展示/本地编辑）

如果你暂时不想配置 GitHub 或 KV，也可以直接打包上传静态文件：
1. 打开 Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Upload assets**。
2. 直接把本项目的 **`public` 文件夹**拖进去上传部署。
3. 所有人打开生成的网址都能立即看到打包好的「港澳行」完整行程（如需多人实时云端共同编辑，可以在网页右上角「分享协作 → 免费云端同步」绑定免费 Supabase，或改用方式 1 绑定 Cloudflare KV）。

---

## 二、本地运行

```bash
npm start
```

本机访问 `http://localhost:3456`，同一局域网设备可通过控制台输出的局域网地址实时协作。
