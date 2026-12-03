<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { showToast } from '../../store.js';
import { api } from '../../api.js';
import ConfirmDialog from '../common/ConfirmDialog.vue';

// 管理面板「图床」页:选一个免费图床,上传图片拿到可直接引用的公网直链
const confirmRef = ref(null);
const fileInput = ref(null);
const providers = ref([]);
const provider = ref('freeimage');
const expiry = ref('1d');
const list = ref([]);
const loading = ref(false);
const uploading = ref(false);
const dragOver = ref(false);
const keyword = ref('');
// 图床页内 tab:上传 / 设置
const bedTab = ref('upload');
const settingsRows = ref([]);
const savingSettings = ref(false);

const PROVIDER_KEY = 'navhub_imagebed_provider';
const MAX_SIZE = 6 * 1024 * 1024;
const ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'];

const currentProvider = computed(() => providers.value.find((p) => p.id === provider.value));
const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return list.value;
  return list.value.filter((i) =>
    [i.name, i.url, i.provider].some((v) => String(v || '').toLowerCase().includes(kw))
  );
});

function switchProvider(id) {
  provider.value = id;
  try { localStorage.setItem(PROVIDER_KEY, id); } catch { /* 隐私模式忽略 */ }
}

function openSettings() {
  settingsRows.value = providers.value.map((p) => ({
    id: p.id,
    label: p.label,
    proxy: p.proxy || '',
    apiKey: p.hasApiKey ? '******' : '',
    testing: false,
    testOk: p.available === false ? false : null,
    testedAt: p.testedAt || null,
    lastError: p.lastError || '',
  }));
  bedTab.value = 'settings';
}

async function testProvider(row) {
  row.testing = true;
  try {
    const r = await api.imagebedTest(row.id, row.proxy, row.apiKey);
    row.testOk = !!r.ok;
    row.testedAt = new Date().toISOString();
    row.lastError = r.ok ? '' : (r.message || '测试失败');
    showToast(r.ok ? `${row.label} 可用` : `${row.label} 不可用：${row.lastError}`);
    // 立即刷新列表,测试失败的图床同步置灰
    await load();
  } catch (e) {
    row.testOk = false;
    row.lastError = e.message || '测试失败';
    showToast(row.lastError);
  } finally {
    row.testing = false;
  }
}

async function saveSettings() {
  savingSettings.value = true;
  try {
    await api.saveImagebedConfigs(settingsRows.value.map((r) => ({
      provider: r.id, proxy: r.proxy, apiKey: r.apiKey,
    })));
    showToast('图床配置已保存');
    await load();
    bedTab.value = 'upload';
  } catch (e) {
    showToast(e.message || '保存失败');
  } finally {
    savingSettings.value = false;
  }
}

async function load() {
  loading.value = true;
  try {
    const [p, l] = await Promise.all([api.imagebedProviders(), api.imagebedList()]);
    providers.value = p.items || [];
    // 记住的服务可能已不可用(例如 ImgBB 未配置密钥),自动回退到永久图床
    if (!providers.value.some((x) => x.id === provider.value && x.available)) {
      provider.value = 'freeimage';
    }
    list.value = l.items || [];
  } catch (e) {
    showToast(e.message || '图床信息加载失败');
  } finally {
    loading.value = false;
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}

function onFileChange(e) {
  uploadFiles(e.target.files);
}

function onDrop(e) {
  dragOver.value = false;
  uploadFiles(e.dataTransfer?.files);
}

function onPaste(e) {
  const files = Array.from(e.clipboardData?.files || []).filter((f) => ALLOWED_MIME.includes(f.type));
  if (files.length) {
    e.preventDefault();
    uploadFiles(files);
  }
}

async function uploadFiles(files) {
  const all = Array.from(files || []);
  const arr = all.filter((f) => ALLOWED_MIME.includes(f.type));
  if (!arr.length) {
    if (all.length) showToast('仅支持 png / jpg / webp / gif / bmp / avif 格式');
    return;
  }
  uploading.value = true;
  let okCount = 0;
  try {
    for (const file of arr) {
      if (file.size > MAX_SIZE) {
        showToast(`${file.name} 超过 6MB,已跳过`);
        continue;
      }
      const dataUrl = await fileToDataUrl(file);
      await api.imagebedUpload(
        dataUrl,
        provider.value,
        file.name,
        provider.value === 'litterbox' ? expiry.value : '1d'
      );
      okCount += 1;
    }
    if (okCount) showToast(`已上传 ${okCount} 张图片`);
    if (okCount) await load();
  } catch (e) {
    const msg = e.message || '上传失败';
    showToast(/失败|502/.test(msg) ? `${msg}，可换其他图床重试` : msg);
  } finally {
    uploading.value = false;
    if (fileInput.value) fileInput.value.value = '';
  }
}

async function copyUrl(url) {
  let ok = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      ok = true;
    }
  } catch { /* 继续回退 */ }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch { ok = false; }
  }
  showToast(ok ? '直链已复制' : '复制失败,请手动复制');
}

async function remove(item) {
  const ok = await confirmRef.value.confirm({
    title: '删除上传记录',
    message: item.provider === 'local'
      ? `确定删除「${item.name}」吗?本地图片文件会一并删除。`
      : `确定移除「${item.name}」的记录吗?图床上的图片不会被删除,仅清理本站历史。`,
    confirmText: '删除',
    danger: true,
  });
  if (!ok) return;
  try {
    await api.imagebedDelete(item._id);
    showToast('已删除');
    await load();
  } catch (e) {
    showToast(e.message || '删除失败');
  }
}

function fmtSize(n) {
  if (!n) return '—';
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`;
}

function fmtTime(v) {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('zh-CN', { hour12: false });
}

function isExpired(item) {
  return !!item.expiresAt && new Date(item.expiresAt).getTime() < Date.now();
}

function shortUrl(url) {
  return String(url || '').replace(/^https?:\/\//, '').slice(0, 56);
}

onMounted(() => {
  try {
    const saved = localStorage.getItem(PROVIDER_KEY);
    if (saved) provider.value = saved;
  } catch { /* 隐私模式忽略 */ }
  load();
  document.addEventListener('paste', onPaste);
});
onBeforeUnmount(() => document.removeEventListener('paste', onPaste));

defineExpose({ load });
</script>

<template>
  <div class="bed">
    <div class="bed-head">
      <div class="bed-tabs">
        <button type="button" class="bed-tab" :class="{ active: bedTab === 'upload' }"
          @click="bedTab = 'upload'">上传</button>
        <button type="button" class="bed-tab" :class="{ active: bedTab === 'settings' }"
          @click="openSettings">设置</button>
      </div>
      <span class="hint">上传后得到公网直链,可直接用在网站、文章或任何支持图片链接的地方</span>
    </div>

    <div class="bed-body">
      <template v-if="bedTab === 'upload'">
      <div class="providers" role="group" aria-label="选择图床">
        <button v-for="p in providers" :key="p.id" type="button" class="btn"
          :class="{ primary: provider === p.id, unavailable: !p.available }" :disabled="!p.available"
          :title="p.available ? p.desc : `${p.desc}（测试不可用，请在设置中配置代理）`"
          @click="switchProvider(p.id)">
          {{ p.label }}
        </button>
      </div>
      <p class="desc" :title="currentProvider?.desc">{{ currentProvider?.desc || '正在加载可用图床…' }}</p>

      <div class="expiry" :class="{ on: provider === 'litterbox' }">
        <span class="hint">自动删除时间</span>
        <button v-for="t in [['1h', '1 小时'], ['1d', '1 天'], ['3d', '3 天']]" :key="t[0]" type="button"
          class="btn small" :class="{ primary: expiry === t[0] }" @click="expiry = t[0]">{{ t[1] }}</button>
      </div>

      <div class="dropzone" :class="{ over: dragOver, busy: uploading }"
        @dragover.prevent="dragOver = true" @dragleave.prevent="dragOver = false" @drop.prevent="onDrop"
        @click="fileInput?.click()">
        <div class="dz-icon">{{ uploading ? '⏳' : '🖼️' }}</div>
        <div class="dz-title">{{ uploading ? '正在上传…' : '点击选择图片,或拖拽到这里' }}</div>
        <div class="hint">支持 Ctrl / ⌘ + V 粘贴截图 · 多张上传 · 单张不超过 6MB · png/jpg/webp/gif</div>
      </div>
      <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="onFileChange" />

      <div class="list-head">
        <strong>上传历史</strong>
        <input v-model="keyword" class="input slim" type="search" placeholder="搜索名称或直链" />
      </div>

      <div v-if="loading" class="empty">加载中…</div>
      <div v-else-if="!filtered.length" class="empty">还没有上传记录,先添加一张图片吧</div>
      <div v-else class="cards">
        <div v-for="item in filtered" :key="item._id" class="card">
          <a class="thumb" :href="item.url" target="_blank" rel="noopener noreferrer" :title="item.url">
            <img :src="item.url" :alt="item.name" loading="lazy" />
          </a>
          <div class="meta">
            <div class="name" :title="item.name">{{ item.name }}</div>
            <div class="tags">
              <span class="tag">{{ providers.find((p) => p.id === item.provider)?.name || item.provider }}</span>
              <span v-if="isExpired(item)" class="tag expired">已过期</span>
              <span v-else-if="item.expiresAt" class="tag temp">{{ fmtTime(item.expiresAt) }} 删除</span>
            </div>
            <div class="hint sub">{{ fmtSize(item.size) }} · {{ fmtTime(item.createdAt) }}</div>
            <div class="url" :title="item.url">{{ shortUrl(item.url) }}</div>
          </div>
          <div class="actions">
            <button type="button" class="btn small" @click="copyUrl(item.url)">复制直链</button>
            <button type="button" class="btn small danger" @click="remove(item)">删除</button>
          </div>
        </div>
      </div>
      </template>

      <!-- 设置页(tab 切换) -->
      <div v-else class="settings-pane">
        <p class="hint settings-tip">为每个图床配置代理地址（需要密钥的服务还要填 Key），点击「测试」上传一张 1×1 图片验证可用性。测试失败的图床会在「上传」页置灰。</p>
        <div class="setting-list">
          <div v-for="row in settingsRows" :key="row.id" class="setting-row">
            <div class="setting-line">
              <span class="setting-name">{{ row.label }}</span>
              <span class="status" :class="{ ok: row.testOk === true, bad: row.testOk === false }">
                {{ row.testing ? '测试中…' : row.testOk === true ? '可用' : row.testOk === false ? '不可用' : '未测试' }}
              </span>
            </div>
            <div class="setting-line">
              <input v-model="row.proxy" class="input" type="text"
                placeholder="代理地址，如 http://127.0.0.1:10809；留空用系统代理" />
              <button type="button" class="btn small" :disabled="row.testing" @click="testProvider(row)">测试</button>
            </div>
            <div v-if="row.id === 'imgbb'" class="setting-line">
              <input v-model="row.apiKey" class="input secret-input" type="text"
                autocomplete="off" autocapitalize="off" spellcheck="false"
                placeholder="ImgBB API Key（从 https://api.imgbb.com/ 获取）" />
            </div>
            <div v-if="row.lastError" class="setting-error hint">{{ row.lastError }}</div>
          </div>
        </div>
        <div class="settings-actions">
          <button type="button" class="btn" @click="bedTab = 'upload'">返回上传</button>
          <button type="button" class="btn primary" :disabled="savingSettings" @click="saveSettings">
            {{ savingSettings ? '保存中…' : '保存配置' }}
          </button>
        </div>
      </div>
    </div>

    <ConfirmDialog ref="confirmRef" />
  </div>
</template>

<style scoped>
.bed { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.bed-head { flex: none; padding-bottom: 12px; border-bottom: 1px solid var(--border); }
.bed-tabs { display: flex; gap: 6px; margin-bottom: 10px; }
.bed-tab {
  padding: 5px 16px; border: 1px solid var(--border); border-radius: 8px;
  background: transparent; color: var(--text-soft); font-size: 13px; cursor: pointer;
}
.bed-tab.active { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.bed-body { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding-top: 14px; scrollbar-gutter: stable; }
.providers { display: flex; flex-wrap: wrap; gap: 8px; min-height: 34px; }
.providers .btn { padding: 7px 14px; }
.providers .btn.unavailable, .providers .btn:disabled {
  opacity: 0.42; filter: grayscale(1); cursor: not-allowed;
}
/* 选中态只换边框颜色,始终保留 1px 边框,避免切换时按钮尺寸跳动 */
.providers .btn,
.expiry .btn { border: 1px solid var(--border); }
.providers .btn.primary,
.expiry .btn.primary { border: 1px solid var(--accent); }
/* 描述固定一行高度,不同文案长度不再顶动下方内容 */
.desc {
  height: 18px; margin: 8px 0 10px; font-size: 13px; line-height: 18px;
  color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
/* 过期时间行始终占位,只在临时图床时可见 */
.expiry { display: flex; align-items: center; gap: 8px; height: 32px; margin-bottom: 12px; visibility: hidden; }
.expiry.on { visibility: visible; }
.dropzone {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
  padding: 28px 16px; border: 1.5px dashed var(--border); border-radius: 14px;
  background: var(--card); cursor: pointer; text-align: center;
  transition: border-color 0.2s, background 0.2s;
}
.dropzone:hover, .dropzone.over { border-color: var(--accent); background: var(--accent-soft); }
.dropzone.busy { cursor: progress; opacity: 0.75; }
.dz-icon { font-size: 30px; line-height: 1; }
.dz-title { font-size: 15px; font-weight: 600; }
.list-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 20px 0 12px; }
.input.slim { width: min(260px, 45%); padding: 7px 10px; font-size: 13px; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
.card {
  display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: 12px;
  background: var(--card); overflow: hidden;
}
.thumb { display: block; height: 130px; background: var(--bg); overflow: hidden; }
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.meta { padding: 10px 12px; min-width: 0; }
.name { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tags { display: flex; flex-wrap: wrap; gap: 5px; margin: 6px 0; }
.tag { padding: 1px 7px; border-radius: 99px; background: var(--accent-soft); color: var(--accent); font-size: 11px; }
.tag.expired { background: #e74c3c22; color: var(--danger); }
.tag.temp { background: #f0ad4e22; color: #d68910; }
.hint { font-size: 12px; color: var(--text-soft); }
.hint.sub { display: block; margin-top: 2px; }
.url { margin-top: 8px; font-size: 12px; font-family: monospace; color: var(--text-soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.actions { display: flex; gap: 6px; padding: 0 12px 12px; }
.actions .btn { flex: 1; }
/* 图床设置页(tab 内) */
.settings-pane { display: flex; flex-direction: column; min-height: 0; }
.settings-tip { margin: 0 0 14px; line-height: 1.6; }
.setting-list { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding-right: 4px; }
.setting-row { padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--card); }
.setting-line { display: flex; align-items: center; gap: 8px; }
.setting-line + .setting-line { margin-top: 7px; }
.setting-name { flex: 1; font-size: 13px; font-weight: 600; }
.setting-line .input { flex: 1; min-width: 0; padding: 7px 10px; font-size: 13px; }
/* API Key 不是账号密码，避免浏览器弹出「更新密码」 */
.secret-input { -webkit-text-security: disc; text-security: disc; }
.status { padding: 2px 8px; border-radius: 99px; font-size: 11px; background: var(--accent-soft); color: var(--text-soft); }
.status.ok { background: #2ecc7122; color: #27ae60; }
.status.bad { background: #e74c3c22; color: var(--danger); }
.setting-error { margin-top: 6px; color: var(--danger); word-break: break-all; }
.settings-actions { display: flex; justify-content: flex-end; gap: 8px; padding-top: 14px; flex: none; }
.settings-actions .btn { flex: none; min-width: 96px; }
@media (max-width: 720px) {
  .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .list-head { flex-direction: column; align-items: stretch; }
  .input.slim { width: 100%; }
}
</style>
