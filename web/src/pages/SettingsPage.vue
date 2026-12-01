<script setup>
// 设置页:未登录显示登录卡片,登录后显示管理面板(页面模式)
import { ref, computed, watch, nextTick } from 'vue';
import { store, login as doLogin, showToast, navigate, toggleTheme } from '../store.js';
import AdminPanel from '../components/admin/AdminPanel.vue';
import SearchBar from '../components/common/SearchBar.vue';

const props = defineProps({ routePath: { type: String, default: '/' } });

const username = ref('');
const password = ref('');
const busy = ref(false);
const panel = ref(null);

// 从主页「添加网站」跳转过来时带 ?add=<分类id>,登录后自动打开添加表单
const pendingAdd = computed(() => {
  const m = props.routePath.match(/[?&]add=([a-f0-9]{24})/i);
  return m ? m[1] : '';
});

async function submitLogin() {
  if (!username.value || !password.value) return showToast('请输入用户名和密码');
  busy.value = true;
  try {
    await doLogin(username.value, password.value);
    showToast(`欢迎回来,${username.value}`);
  } catch (e) {
    showToast(e.message);
  } finally {
    busy.value = false;
    password.value = '';
  }
}

// 已登录且带 add 参数时,自动打开添加网站表单
watch([() => store.isAdmin, pendingAdd], async ([admin, add]) => {
  if (!admin || !add) return;
  await nextTick();
  if (panel.value) {
    navigate('/settings'); // 清掉 query,避免重复触发
    panel.value.openAddSite(add);
  }
}, { immediate: true });

function onClose() {
  navigate('/');
}
</script>

<template>
  <div class="settings">
    <!-- 独立页头:logo + 全局搜索 + 主题切换 -->
    <header class="set-head">
      <div class="brand" @click="navigate('/')">
        <span class="logo">N</span>
        <span class="title">NavHub</span>
      </div>
      <SearchBar class="set-search" />
      <div class="head-tools">
        <button class="btn icon" :title="store.theme === 'dark' ? '切换亮色' : '切换暗色'" @click="toggleTheme">
          {{ store.theme === 'dark' ? '☀️' : '🌙' }}
        </button>
        <button class="btn" @click="navigate('/')">🏠 首页</button>
      </div>
    </header>

    <!-- 未登录:登录卡片 -->
    <div v-if="store.loading" class="loading"><div class="spinner" /></div>

    <div v-else-if="!store.isAdmin" class="login-wrap">
      <div class="login-card">
        <span class="login-icon">🔐</span>
        <h2>管理员登录</h2>
        <p class="tip">登录后可管理分类、网站与书签导入</p>
        <input v-model="username" class="input" placeholder="用户名" autocomplete="username"
          @keydown.enter="submitLogin" />
        <input v-model="password" type="password" class="input pwd" placeholder="密码" autocomplete="current-password"
          @keydown.enter="submitLogin" />
        <button class="btn primary submit" :disabled="busy" @click="submitLogin">
          {{ busy ? '登录中…' : '登录' }}
        </button>
        <button class="btn back" @click="navigate('/')">← 返回首页</button>
      </div>
    </div>

    <!-- 已登录:页面化管理面板 -->
    <AdminPanel v-else ref="panel" page @close="onClose" />
  </div>
</template>

<style scoped>
/* 整页一屏:顶部栏固定,管理面板占满剩余高度并在内部滚动 */
.settings {
  flex: 1; width: 100%; min-height: 0;
  display: flex; flex-direction: column;
}

/* 顶部栏固定:滚动管理面板时 logo / 搜索 / 主题切换始终可见 */
.set-head {
  position: sticky; top: 0; z-index: 50; flex: none;
  display: flex; align-items: center; gap: 14px;
  padding: 12px 28px; border-bottom: 1px solid var(--border);
  background: var(--panel); backdrop-filter: blur(12px);
}
.set-search { flex: 1; min-width: 0; }
.brand { display: flex; align-items: center; gap: 10px; cursor: pointer; }
.logo {
  width: 34px; height: 34px; border-radius: 10px;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: #fff; font-weight: 800; font-size: 18px;
  display: flex; align-items: center; justify-content: center;
}
.title { font-weight: 800; font-size: 18px; letter-spacing: 0.5px; }
.head-tools { display: flex; align-items: center; gap: 8px; }

.loading { padding: 80px 0; }

.login-wrap {
  flex: 1; display: flex; align-items: center; justify-content: center;
  padding: 40px 20px;
}
.login-card {
  width: min(360px, 100%);
  padding: 34px 30px; border-radius: 20px;
  background: var(--card); border: 1px solid var(--border);
  box-shadow: var(--shadow); backdrop-filter: blur(8px);
  text-align: center;
  display: flex; flex-direction: column; gap: 12px;
}
.login-icon {
  width: 64px; height: 64px; border-radius: 50%;
  background: var(--accent-soft); margin: 0 auto 4px;
  display: flex; align-items: center; justify-content: center;
  font-size: 30px;
}
h2 { margin: 0; font-size: 18px; }
.tip { margin: 0 0 6px; color: var(--text-soft); font-size: 13px; }
.pwd { margin-top: 2px; }
.submit { width: 100%; margin-top: 8px; }
.back { width: 100%; margin-top: 2px; }

/* 移动端:头部收紧,让管理面板获得更多宽度 */
@media (max-width: 480px) {
  .set-head { gap: 8px; padding: 10px 12px; }
  .brand { gap: 7px; }
  .logo { width: 30px; height: 30px; font-size: 16px; border-radius: 9px; }
  .title { font-size: 16px; }
  .head-tools { gap: 5px; }
  .head-tools .btn { padding: 5px 8px; font-size: 12px; }
}
</style>
