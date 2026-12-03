<script setup>
// 网盘访问闸门:公开接口只给数量,输入后台设置的密码后才向后端取真实链接。
// 用作用域插槽把解锁后的链接交回各模块自己渲染,保留原来的卡片样式和点击统计。
import { ref, onMounted } from 'vue';
import { api } from '../../api.js';

const props = defineProps({
  type: { type: String, required: true },   // app / media / book / photo / page
  id: { type: String, default: '' },
  count: { type: Number, default: 0 },
  // 旧后端未重启时公开数据仍带链接,接口失败时用它兜底;新后端该数组恒为空
  fallbackLinks: { type: Array, default: () => [] },
});

// 同一页面内返回/切换时不重复弹密码;只存内存,刷新页面后失效
const unlockedCache = new Map();
const CACHE_TTL = 5 * 60 * 1000;
const cacheKey = () => `${props.type}:${props.id}`;

const links = ref([]);
const needPassword = ref(false);
const password = ref('');
const hint = ref('');
const error = ref('');
const busy = ref(false);
const checking = ref(true);   // 保护状态读取中:避免先露出「重新获取」再跳转

async function unlock() {
  if (busy.value || checking.value) return;
  busy.value = true;
  error.value = '';
  try {
    const res = await api.unlockNetdisk({
      type: props.type,
      id: props.id,
      password: needPassword.value ? password.value : '',
    });
    links.value = Array.isArray(res?.links) ? res.links : [];
    hint.value = res?.hint || hint.value;
    unlockedCache.set(cacheKey(), { links: links.value, exp: Date.now() + CACHE_TTL });
  } catch (e) {
    // 状态读取与实际校验不一致(例如后台刚开启保护、旧页面未刷新)时,补出输入框
    if (e?.status === 401 && !needPassword.value) {
      needPassword.value = true;
      error.value = '本条目已设置访问密码,请输入后查看';
    } else {
      error.value = e?.message || '网盘信息获取失败,请稍后重试';
    }
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  if (!props.count) { checking.value = false; return; }
  const cached = unlockedCache.get(cacheKey());
  if (cached && cached.exp > Date.now()) {
    links.value = cached.links;
    checking.value = false;
    return;
  }
  try {
    // 只读当前条目自己的加密配置,不再是全站统一密码
    const settings = await api.netdiskAccess({ type: props.type, id: props.id });
    hint.value = settings.hint || '';
    needPassword.value = settings.enabled === true;
    checking.value = false;
    // 受保护时停下来等用户输入,绝不用空密码先试一次
    if (!needPassword.value) await unlock();
  } catch (e) {
    if (props.fallbackLinks.length) {
      links.value = props.fallbackLinks;
    } else {
      error.value = e?.message || '网盘设置加载失败,请稍后重试';
    }
  } finally {
    checking.value = false;
  }
});
</script>

<template>
  <div v-if="count" class="netdisk-gate">
    <div v-if="links.length" class="netdisk-unlocked"><slot :links="links" /></div>
    <div v-else class="netdisk-locked">
      <div class="gate-icon">🔒</div>
      <div class="gate-text">
        <b>网盘资源 · {{ count }} 个网盘</b>
        <small>{{ hint || '网盘信息受保护,输入本条目设置的密码后查看' }}</small>
      </div>
      <div v-if="checking" class="gate-loading">正在检查网盘保护状态…</div>
      <div v-else-if="needPassword" class="gate-form">
        <input v-model="password" class="gate-input nd-secret" type="text" maxlength="80"
          autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="请输入本条目的访问密码" @keyup.enter="unlock" />
        <button type="button" class="gate-btn" :disabled="busy || !password" @click="unlock">
          {{ busy ? '验证中…' : '解锁查看' }}
        </button>
      </div>
      <div v-else-if="busy" class="gate-loading">正在获取网盘信息…</div>
      <button v-else type="button" class="gate-btn" @click="unlock">重新获取</button>
      <p v-if="error" class="gate-error">{{ error }}</p>
    </div>
  </div>
</template>

<style scoped>
.netdisk-gate { min-width: 0; }
.netdisk-locked {
  display: flex; flex-wrap: wrap; align-items: center; gap: 12px;
  padding: 14px 16px; border-radius: 16px; border: 1px dashed var(--accent);
  background: var(--accent-soft);
}
.gate-icon {
  flex: none; width: 42px; height: 42px; border-radius: 12px; display: flex;
  align-items: center; justify-content: center; font-size: 18px;
  background: var(--panel-solid); border: 1px solid var(--border);
}
.gate-text { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.gate-text b { font-size: 14px; }
.gate-text small { font-size: 12px; color: var(--text-soft); }
.gate-form { flex: 1 1 260px; display: flex; gap: 8px; }
.gate-input {
  flex: 1; min-width: 0; padding: 9px 12px; border-radius: 10px;
  border: 1px solid var(--border); background: var(--panel-solid); color: var(--text);
  font-size: 13px; outline: none;
}
.gate-input:focus { border-color: var(--accent); }
/* 用密码输入框会被浏览器识别成账号密码并弹「更新密码」，这里用 text + 视觉掩码 */
.nd-secret { -webkit-text-security: disc; text-security: disc; }
.gate-btn {
  flex: none; padding: 9px 16px; border: 0; border-radius: 10px;
  background: var(--accent); color: #fff; font-size: 13px; font-weight: 600; cursor: pointer;
}
.gate-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.gate-loading, .gate-error { flex: 1 1 100%; margin: 0; font-size: 12px; color: var(--text-soft); }
.gate-error { color: #e5484d; }
</style>
