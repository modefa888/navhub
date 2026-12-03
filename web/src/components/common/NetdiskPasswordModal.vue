<script setup>
// 条目级网盘加密悬浮框:每个作品/页面各自设置密码,互不影响。
// Teleport 到 body,避免被后台弹窗/抽屉的层级或 overflow 裁掉。
import { ref, reactive, watch, onMounted } from 'vue';
import { api } from '../../api.js';
import { showToast } from '../../store.js';

const props = defineProps({
  type: { type: String, required: true },   // app / media / book / photo / page
  id: { type: String, default: '' },
  title: { type: String, default: '' },
});
const emit = defineEmits(['close', 'saved']);

const form = reactive({ enabled: false, password: '', hint: '', hasPassword: false, rawEnabled: false });
const loading = ref(false);
const saving = ref(false);
const clearArmed = ref(false);

async function load() {
  if (!props.id) return;
  loading.value = true;
  try {
    const s = await api.adminNetdiskAccess({ type: props.type, id: props.id });
    form.enabled = s.rawEnabled === true;
    form.password = '';
    form.hint = s.hint || '';
    form.hasPassword = s.hasPassword === true;
    form.rawEnabled = s.rawEnabled === true;
    clearArmed.value = false;
  } catch (e) {
    showToast(e.message || '网盘加密设置加载失败');
  } finally {
    loading.value = false;
  }
}

async function save(clearPassword = false) {
  if (!props.id || saving.value) return;
  saving.value = true;
  try {
    const saved = await api.saveNetdiskAccess({
      type: props.type,
      id: props.id,
      enabled: clearPassword ? false : form.enabled,
      password: form.password,
      hint: form.hint,
      clearPassword,
    });
    form.password = '';
    form.hasPassword = saved.hasPassword === true;
    form.enabled = saved.rawEnabled === true;
    form.rawEnabled = saved.rawEnabled === true;
    form.hint = saved.hint || '';
    clearArmed.value = false;
    showToast(clearPassword ? '本条目网盘密码已清除' : '本条目网盘加密设置已保存');
    emit('saved', saved);
  } catch (e) {
    showToast(e.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

onMounted(load);
watch(() => props.id, load);
</script>

<template>
  <Teleport to="body">
    <div class="nd-overlay" @click.self="emit('close')">
      <div class="nd-modal" role="dialog" aria-modal="true">
        <header class="nd-head">
          <b>🔒 网盘加密设置 · 独立</b>
          <button type="button" class="nd-close" title="关闭" @click="emit('close')">✕</button>
        </header>
        <p class="nd-sub">仅对当前条目生效：<b>{{ title || `${type} ${id}` }}</b></p>
        <p v-if="!id" class="nd-warn">请先保存当前条目，再单独设置它的网盘密码。</p>
        <template v-else>
          <div v-if="loading" class="nd-warn">正在读取本条目的加密设置…</div>
          <template v-else>
            <div class="nd-field">
              <label>密码保护</label>
              <div class="nd-switch-row">
                <button type="button" class="nd-btn" :class="{ primary: form.enabled }"
                  @click="form.enabled = !form.enabled">
                  {{ form.enabled ? '✅ 已开启（点击关闭）' : '⛔ 已关闭（点击开启）' }}
                </button>
                <span class="nd-hint">{{ form.hasPassword ? '本条目已设置密码' : '尚未设置密码，开启前请先填写' }}</span>
              </div>
            </div>
            <div class="nd-row">
              <div class="nd-field">
                <label>访问密码</label>
                <input v-model="form.password" class="nd-input nd-secret" type="text" maxlength="80"
                  autocomplete="off" autocapitalize="off" spellcheck="false"
                  :placeholder="form.hasPassword ? '留空表示不修改当前密码' : '请输入本条目专属密码'" />
              </div>
              <div class="nd-field">
                <label>前台提示文字（可选）</label>
                <input v-model="form.hint" class="nd-input" type="text" maxlength="120"
                  placeholder="例如：密码请联系站长获取" />
              </div>
            </div>
            <p class="nd-hint">开启后，只有本条目的网盘模块需要输入此密码；其他条目不受影响。</p>
          </template>
        </template>
        <footer class="nd-foot">
          <button v-if="form.hasPassword && id" type="button" class="nd-btn" :disabled="saving"
            @click="clearArmed ? save(true) : clearArmed = true">
            {{ clearArmed ? '再点一次确认清除密码' : '清除密码' }}
          </button>
          <button type="button" class="nd-btn" @click="emit('close')">取消</button>
          <button type="button" class="nd-btn primary" :disabled="saving || loading || !id || clearArmed"
            @click="save()">
            {{ saving ? '保存中…' : '保存设置' }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.nd-overlay {
  position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center;
  padding: 20px; background: rgba(15, 23, 42, 0.55);
}
.nd-modal {
  width: min(520px, 100%); max-height: 90vh; overflow: auto; padding: 20px 22px;
  border-radius: 16px; background: var(--panel-solid, #fff); color: var(--text, #1f2937);
  box-shadow: 0 24px 80px rgba(0, 0, 0, .28); border: 1px solid var(--border, #e5e7eb);
}
.nd-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.nd-head b { font-size: 16px; }
.nd-close, .nd-btn {
  border: 1px solid var(--border, #e5e7eb); border-radius: 9px; cursor: pointer;
  background: var(--panel, #f8fafc); color: var(--text, #1f2937); padding: 8px 13px; font-size: 13px;
}
.nd-close { border: 0; background: transparent; font-size: 16px; }
.nd-btn.primary { background: var(--accent, #7c3aed); color: #fff; border-color: transparent; }
.nd-btn:disabled { opacity: .55; cursor: not-allowed; }
.nd-sub, .nd-hint { font-size: 12px; color: var(--text-soft, #6b7280); margin: 8px 0 14px; }
.nd-warn { font-size: 13px; color: #d97706; background: rgba(217, 119, 6, .08); border-radius: 10px; padding: 10px 12px; }
.nd-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; flex: 1; min-width: 0; }
.nd-field label { font-size: 13px; font-weight: 600; }
.nd-row { display: flex; gap: 12px; }
.nd-switch-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.nd-switch-row .nd-hint { margin: 0; }
.nd-input {
  width: 100%; padding: 9px 11px; border-radius: 9px; border: 1px solid var(--border, #e5e7eb);
  background: var(--panel, #fff); color: var(--text, #1f2937); font-size: 13px; outline: none;
}
.nd-input:focus { border-color: var(--accent, #7c3aed); }
/* 避免浏览器把网盘密码当作账号密码保存/更新提示 */
.nd-secret { -webkit-text-security: disc; text-security: disc; }
.nd-foot { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; flex-wrap: wrap; }
</style>
