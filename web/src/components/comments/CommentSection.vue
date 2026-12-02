<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { store, showToast, getVisitorId, isCommentLiked, toggleCommentLikedLocal } from '../../store.js';
import { api } from '../../api.js';
import ConfirmDialog from '../common/ConfirmDialog.vue';

const props = defineProps({
  targetType: { type: String, required: true }, // site | app
  targetId: { type: String, required: true },
});

const comments = ref([]);
const settings = ref({
  enabled: true, hideModule: false, interval: 0, keywords: [],
  requireEmail: false, maxLength: 200, moderation: false, blockLinks: true, ipLimit: 0,
});
const maxLen = computed(() => Math.min(Math.max(Number(settings.value.maxLength) || 200, 20), 2000));
const settingsLoading = ref(true);
const loading = ref(true);
const posting = ref(false);
const content = ref('');
const NICK_ADJ = ['摸鱼', '快乐', '佛系', '赛博', '深夜', '躺平', '元气', '潜水', '暴躁', '星际', '咸鱼', '优雅', '狂野', '糊涂'];
const NICK_NOUN = ['小柴犬', '橘猫', '树懒', '企鹅', '水母', '咖啡师', '旅行者', '打工人', '喵星人', '小恐龙', '熊猫', '仓鼠', '外星人', '小狐狸'];
const NICK_EMOJI = ['🐶', '🐱', '🦥', '🐧', '🪼', '☕', '🧑‍🚀', '🐼', '🐹', '👽', '🦊', '🐲', '🍵', '🎈'];
function randomNickname() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const a = pick(NICK_ADJ);
  const n = pick(NICK_NOUN);
  const e = pick(NICK_EMOJI);
  return pick([`${a}的${n}${e}`, `${e}${a}${n}`, `${n}本尊${e}`, `${a}${n}选手${e}`]);
}
function randomizeNickname() {
  nickname.value = randomNickname();
  localStorage.setItem('navhub_comment_nickname', nickname.value);
}
const nickname = ref(localStorage.getItem('navhub_comment_nickname') || randomNickname());
localStorage.setItem('navhub_comment_nickname', nickname.value);
// 邮箱(设置要求必填时展示输入框,非必填也可选填,便于回复通知)
const email = ref(localStorage.getItem('navhub_comment_email') || '');
watch(email, (v) => localStorage.setItem('navhub_comment_email', v || ''));
const sort = ref('new'); // new | hot
const emojiOpen = ref(false);
const replyTarget = ref(null); // { id, author }
const replyContent = ref('');
const textareaRef = ref(null);
const emojiPanelRef = ref(null);
const replyEmojiOpen = ref(false);
const replyPanelRef = ref(null);
const replyInputRef = ref(null);
const confirmRef = ref(null);

// 主评论与回复各自独立一组验证码,避免两处显示同一张
function createCaptchaState(onVerified) {
  const data = ref(null);
  const code = ref('');
  const token = ref('');
  const loading = ref(false);
  const verifying = ref(false);
  let timer = null;

  async function load() {
    clearTimeout(timer);
    loading.value = true;
    token.value = '';
    code.value = '';
    try {
      data.value = await api.captcha();
    } catch (e) {
      showToast(e.message || '验证码加载失败');
    } finally {
      loading.value = false;
    }
  }
  function onInput() {
    clearTimeout(timer);
    token.value = '';
    if (code.value.trim().length < 4) return;
    timer = setTimeout(verify, 350);
  }
  async function verify() {
    if (verifying.value || token.value || !data.value?.id) return;
    const v = code.value.trim();
    if (v.length < 4) return;
    verifying.value = true;
    try {
      token.value = (await api.verifyCaptcha(data.value.id, v)).token;
      onVerified?.();
    } catch (e) {
      showToast(e.message || '验证失败,请重新输入');
      load();
    } finally {
      verifying.value = false;
    }
  }
  function dispose() { clearTimeout(timer); }
  return reactive({ data, code, token, loading, verifying, load, onInput, dispose });
}
const captchaPopoverOpen = ref(false);
const replyCaptchaPopoverOpen = ref(false);
const pendingReplyItem = ref(null);
const mainCap = createCaptchaState(() => {
  captchaPopoverOpen.value = false;
  submit();
});
const replyCap = createCaptchaState(() => {
  replyCaptchaPopoverOpen.value = false;
  if (pendingReplyItem.value) submitReply(pendingReplyItem.value);
});

const EMOJIS = [
  '😀', '😄', '😁', '😂', '🤣', '😊', '😍', '🥰',
  '😎', '🤔', '😭', '😡', '👍', '👎', '👏', '🙏',
  '❤️', '🔥', '🎉', '✨', '💯', '🚀', '💡', '🍀',
  '😴', '🥳', '🤩', '😇', '🤝', '💪', '👀', '🌟',
];
const AVATAR_COLORS = [
  ['#6366f1', '#8b5cf6'], ['#f43f5e', '#fb7185'], ['#06b6d4', '#3b82f6'],
  ['#10b981', '#34d399'], ['#f59e0b', '#fbbf24'], ['#8b5cf6', '#d946ef'],
];

const total = computed(() => comments.value.reduce((n, c) => n + 1 + (c.replies?.length || 0), 0));
const sorted = computed(() => {
  const list = [...comments.value];
  if (sort.value === 'hot') {
    list.sort((a, b) => {
      const ha = (a.likes || 0) + (a.replies?.length || 0) * 2;
      const hb = (b.likes || 0) + (b.replies?.length || 0) * 2;
      return hb - ha || new Date(b.createdAt) - new Date(a.createdAt);
    });
  }
  return list;
});

function markLiked(items) {
  for (const item of items) {
    item.likedByMe = isCommentLiked(item._id);
    if (item.replies?.length) markLiked(item.replies);
  }
}

async function load() {
  loading.value = true;
  try {
    const list = await api.comments(props.targetType, props.targetId);
    markLiked(list);
    comments.value = list;
  } catch (e) {
    showToast(e.message || '评论加载失败');
  } finally {
    loading.value = false;
  }
}

watch(() => props.targetId, () => {
  comments.value = [];
  replyTarget.value = null;
  captchaPopoverOpen.value = false;
  replyCaptchaPopoverOpen.value = false;
  load();
});
onMounted(() => {
  load();
  api.commentSettings().then((s) => {
    settings.value = s;
    if (!s.enabled) replyTarget.value = null;
  }).catch(() => {}).finally(() => {
    settingsLoading.value = false;
  });
  document.addEventListener('click', onDocClick);
});
onBeforeUnmount(() => {
  mainCap.dispose();
  replyCap.dispose();
  document.removeEventListener('click', onDocClick);
});

function openReply(item) {
  replyTarget.value = { id: item._id, author: item.author };
  replyContent.value = '';
  replyEmojiOpen.value = false;
  replyCaptchaPopoverOpen.value = false;
}
function openCaptchaPopover() {
  if (!content.value.trim()) return showToast('写点什么再发布吧');
  replyCaptchaPopoverOpen.value = false;
  captchaPopoverOpen.value = true;
  mainCap.load();
}
function openReplyCaptchaPopover(item) {
  if (!replyContent.value.trim()) return showToast('回复内容不能为空');
  pendingReplyItem.value = item;
  captchaPopoverOpen.value = false;
  replyCaptchaPopoverOpen.value = true;
  replyCap.load();
}

function avatarStyle(name = '') {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const [a, b] = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  return { background: `linear-gradient(135deg, ${a}, ${b})` };
}
function initial(name = '') {
  return name.trim().charAt(0).toUpperCase() || '匿';
}
function timeText(v) {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 604_800_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

// 访客环境:分辨率与语言由浏览器提供,设备/浏览器由服务端解析 UA
function clientEnv() {
  const w = window.screen?.width || 0;
  const h = window.screen?.height || 0;
  return {
    screen: w && h ? `${w}×${h}` : '',
    lang: navigator.language || '',
  };
}
async function submit() {
  const text = content.value.trim();
  if (!text) return showToast('写点什么再发布吧');
  if (text.length > maxLen.value) return showToast(`评论最多 ${maxLen.value} 字`);
  if (settings.value.requireEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
    return showToast('请填写有效的邮箱地址');
  }
  if (!mainCap.token) return showToast('请先完成图片验证');
  posting.value = true;
  try {
    const created = await api.createComment({
      targetType: props.targetType,
      targetId: props.targetId,
      content: text,
      nickname: nickname.value,
      email: email.value.trim(),
      visitorId: getVisitorId(),
      captchaToken: mainCap.token,
      ...clientEnv(),
    });
    if (!created.pending) {
      created.likedByMe = false;
      comments.value.unshift(created);
    }
    content.value = '';
    emojiOpen.value = false;
    localStorage.setItem('navhub_comment_nickname', nickname.value);
    showToast(created.pending ? '评论已提交,审核通过后展示' : '评论已发布');
    mainCap.load();
  } catch (e) {
    showToast(e.message || '发布失败');
    mainCap.load();
  } finally {
    posting.value = false;
  }
}

async function submitReply(item) {
  const text = replyContent.value.trim();
  if (!text) return showToast('回复内容不能为空');
  if (text.length > maxLen.value) return showToast(`回复最多 ${maxLen.value} 字`);
  if (settings.value.requireEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
    return showToast('请填写有效的邮箱地址');
  }
  if (!replyCap.token) return showToast('请先完成图片验证');
  posting.value = true;
  try {
    const created = await api.createComment({
      targetType: props.targetType,
      targetId: props.targetId,
      content: text,
      parentId: item._id,
      replyTo: item.author,
      nickname: nickname.value,
      email: email.value.trim(),
      visitorId: getVisitorId(),
      captchaToken: replyCap.token,
      ...clientEnv(),
    });
    if (!created.pending) {
      created.likedByMe = false;
      item.replies = item.replies || [];
      item.replies.push(created);
    }
    replyContent.value = '';
    replyTarget.value = null;
    localStorage.setItem('navhub_comment_nickname', nickname.value);
    showToast(created.pending ? '回复已提交,审核通过后展示' : '回复已发布');
    replyCap.load();
  } catch (e) {
    showToast(e.message || '回复失败');
    replyCap.load();
  } finally {
    posting.value = false;
  }
}

async function toggleLike(item) {
  const next = toggleCommentLikedLocal(item._id);
  try {
    const r = await api.likeComment(item._id, next ? 1 : -1);
    item.likes = r.likes;
    item.likedByMe = next;
  } catch {
    toggleCommentLikedLocal(item._id);
    showToast('操作失败,请重试');
  }
}

async function remove(item) {
  if (!store.isAdmin) return;
  if (!(await confirmRef.value.confirm({
    title: '删除评论',
    message: `确定删除「${item.author}」的评论及其回复吗?该操作不可恢复。`,
    confirmText: '删除',
    danger: true,
  }))) return;
  try {
    await api.deleteComment(item._id);
    await load();
    showToast('已删除');
  } catch (e) {
    showToast(e.message || '删除失败');
  }
}

function insertEmojiAt(emoji, elRef, modelRef) {
  const el = elRef.value;
  const text = modelRef.value;
  const start = el?.selectionStart ?? text.length;
  const end = el?.selectionEnd ?? text.length;
  modelRef.value = text.slice(0, start) + emoji + text.slice(end);
  nextTick(() => {
    el?.focus();
    el?.setSelectionRange(start + emoji.length, start + emoji.length);
  });
}
function insertEmoji(emoji) {
  insertEmojiAt(emoji, textareaRef, content);
}
function insertReplyEmoji(emoji) {
  insertEmojiAt(emoji, replyInputRef, replyContent);
}
function onDocClick(e) {
  const inMain = emojiPanelRef.value?.contains(e.target) || e.target.closest('.main-emoji-btn');
  if (emojiOpen.value && !inMain) emojiOpen.value = false;
  const inReply = replyPanelRef.value?.contains(e.target) || e.target.closest('.reply-emoji-btn');
  if (replyEmojiOpen.value && !inReply) replyEmojiOpen.value = false;
  const inPopover = e.target.closest('.captcha-popover, .post-btn, .reply-send-btn');
  if (!inPopover) {
    captchaPopoverOpen.value = false;
    replyCaptchaPopoverOpen.value = false;
  }
}
</script>

<template>
  <section v-if="!settings.hideModule" class="comments-card">
    <header class="comments-head">
      <div class="comments-title">
        <span class="emoji-badge">💬</span>
        <span>评论区</span>
        <span class="comments-count">{{ total }} 条讨论</span>
      </div>
      <div class="sort-tabs">
        <button type="button" :class="{ active: sort === 'new' }" @click="sort = 'new'">最新</button>
        <button type="button" :class="{ active: sort === 'hot' }" @click="sort = 'hot'">最热</button>
      </div>
    </header>

    <template v-if="!loading && !settingsLoading">
    <div v-if="settings.enabled" class="composer">
      <div class="composer-top">
        <input
          v-model="nickname" class="nick-input" type="text"
          maxlength="24" placeholder="你的昵称(选填)" aria-label="昵称"
        />
        <button type="button" class="nick-random" title="换一个有趣昵称" @click="randomizeNickname">🎲 换一个</button>
        <input
          v-if="settings.requireEmail" v-model="email" class="nick-input email-input" type="email"
          maxlength="120" placeholder="邮箱(必填,不会公开)" aria-label="邮箱"
        />
        <span class="composer-tip">
          {{ settings.moderation ? '评论需管理员审核后展示 🙌' : '友善发言,让这里更有价值 ✨' }}
        </span>
      </div>
      <textarea
        ref="textareaRef" v-model="content" class="composer-text" rows="3"
        :maxlength="maxLen" :placeholder="`说说你的看法,支持 emoji 哦~(最多 ${maxLen} 字)`"
        aria-label="评论内容"
      />
      <div class="composer-actions">
        <div class="tools">
          <button type="button" class="emoji-btn main-emoji-btn" :class="{ on: emojiOpen }" title="插入 emoji" @click="emojiOpen = !emojiOpen">
            😊 表情
          </button>
          <span class="char-count">{{ content.length }}/{{ maxLen }}</span>
          <div v-if="emojiOpen" ref="emojiPanelRef" class="emoji-panel">
            <button v-for="e in EMOJIS" :key="e" type="button" @click="insertEmoji(e)">{{ e }}</button>
          </div>
        </div>
        <div class="btn-anchor">
          <button
            type="button" class="post-btn"
            :disabled="posting || !content.trim()"
            @click="openCaptchaPopover"
          >
            {{ posting ? '发布中…' : '发布评论' }}
          </button>
          <div v-if="captchaPopoverOpen" class="captcha-popover" @click.stop>
            <div class="popover-head">
              <b>🔐 请完成图片验证</b>
              <button type="button" class="popover-close" @click="captchaPopoverOpen = false">✕</button>
            </div>
            <div class="popover-row">
              <img
                v-if="mainCap.data" class="captcha-img" :src="mainCap.data.image" alt="图片验证码"
                title="点击换一张" @click="mainCap.load"
              />
              <span v-else class="skel captcha-skel" />
              <input
                v-model="mainCap.code" class="captcha-input" type="text" maxlength="4"
                placeholder="输入字符" aria-label="图片验证码"
                @input="mainCap.onInput" @keyup.enter="mainCap.onInput"
              />
              <button type="button" class="refresh-captcha" @click="mainCap.load">换一张</button>
            </div>
            <div class="popover-tip">{{ mainCap.verifying ? '验证中…' : '验证通过后自动发布评论' }}</div>
          </div>
        </div>
      </div>
    </div>
    <div v-else class="comments-closed">💤 评论已关闭</div>

    <div v-if="settings.enabled && !sorted.length" class="empty-comments">
      <span class="empty-icon">💭</span>
      还没有评论,来抢个沙发吧~
    </div>
    <div v-else-if="sorted.length" class="comment-list">
      <article v-for="item in sorted" :key="item._id" class="comment-item">
        <span class="avatar" :style="avatarStyle(item.author)">{{ initial(item.author) }}</span>
        <div class="comment-body">
          <div class="comment-meta">
            <span class="author">{{ item.author }}</span>
            <span v-if="item.isAdmin" class="admin-badge">管理员</span>
            <span class="time">{{ timeText(item.createdAt) }}</span>
          </div>
          <p class="content">{{ item.content }}</p>
          <div class="comment-actions">
            <button type="button" class="link-btn like-btn" :class="{ on: item.likedByMe }" @click="toggleLike(item)">
              <span class="like-icon">{{ item.likedByMe ? '❤️' : '🤍' }}</span>
              <span class="like-count">{{ item.likes || '赞' }}</span>
            </button>
            <button v-if="settings.enabled" type="button" class="link-btn reply-btn" @click="replyTarget?.id === item._id ? (replyTarget = null) : openReply(item)">
              ↩ 回复
            </button>
            <button v-if="store.isAdmin" type="button" class="link-btn danger" @click="remove(item)">🗑 删除</button>
          </div>

          <div v-if="item.replies?.length" class="replies">
            <div v-for="r in item.replies" :key="r._id" class="reply-item">
              <span class="avatar" :style="avatarStyle(r.author)">{{ initial(r.author) }}</span>
              <div class="reply-body">
                <div class="comment-meta">
                  <span class="author">{{ r.author }}</span>
                  <span v-if="r.isAdmin" class="admin-badge">管理员</span>
                  <span v-if="r.replyTo" class="reply-to">回复 @{{ r.replyTo }}</span>
                  <span class="time">{{ timeText(r.createdAt) }}</span>
                </div>
                <p class="content">{{ r.content }}</p>
                <div class="comment-actions">
                  <button type="button" class="link-btn like-btn" :class="{ on: r.likedByMe }" @click="toggleLike(r)">
                    <span class="like-icon">{{ r.likedByMe ? '❤️' : '🤍' }}</span>
                    <span class="like-count">{{ r.likes || '赞' }}</span>
                  </button>
                  <button v-if="store.isAdmin" type="button" class="link-btn danger" @click="remove(r)">🗑 删除</button>
                </div>
              </div>
            </div>
          </div>

          <div v-if="settings.enabled && replyTarget?.id === item._id" class="reply-form">
            <input
              ref="replyInputRef" v-model="replyContent" class="input" type="text" :maxlength="maxLen"
              :placeholder="`回复 @${replyTarget.author}(最多 ${maxLen} 字)`" @keyup.enter="openReplyCaptchaPopover(item)"
            />
            <div class="reply-emoji-wrap">
              <button
                type="button" class="emoji-btn reply-emoji-btn" :class="{ on: replyEmojiOpen }"
                title="插入 emoji" @click="replyEmojiOpen = !replyEmojiOpen"
              >😊</button>
              <div v-if="replyEmojiOpen" ref="replyPanelRef" class="emoji-panel reply-emoji-panel">
                <button v-for="e in EMOJIS" :key="e" type="button" @click="insertReplyEmoji(e)">{{ e }}</button>
              </div>
            </div>
            <div class="btn-anchor">
              <button
                type="button" class="btn primary small reply-send-btn"
                :disabled="posting || !replyContent.trim()"
                @click="openReplyCaptchaPopover(item)"
              >发送</button>
              <div
                v-if="replyCaptchaPopoverOpen && pendingReplyItem?._id === item._id"
                class="captcha-popover reply-popover" @click.stop
              >
                <div class="popover-head">
                  <b>🔐 请完成图片验证</b>
                  <button type="button" class="popover-close" @click="replyCaptchaPopoverOpen = false">✕</button>
                </div>
                <div class="popover-row">
                  <img
                    v-if="replyCap.data" class="captcha-img" :src="replyCap.data.image" alt="图片验证码"
                    title="点击换一张" @click="replyCap.load"
                  />
                  <span v-else class="skel captcha-skel" />
                  <input
                    v-model="replyCap.code" class="captcha-input" type="text" maxlength="4"
                    placeholder="输入字符" aria-label="图片验证码"
                    @input="replyCap.onInput" @keyup.enter="replyCap.onInput"
                  />
                  <button type="button" class="refresh-captcha" @click="replyCap.load">换一张</button>
                </div>
                <div class="popover-tip">{{ replyCap.verifying ? '验证中…' : '验证通过后自动发送回复' }}</div>
              </div>
            </div>
            <button type="button" class="btn small" @click="replyTarget = null">取消</button>
          </div>
        </div>
      </article>
    </div>
    </template>

    <div v-else class="comment-skeleton">
      <div class="skel skel-head"></div>
      <div class="skel-block">
        <div class="skel skel-line" style="width: 42%"></div>
        <div class="skel skel-line" style="width: 86%"></div>
        <div class="skel skel-line" style="width: 32%"></div>
      </div>
      <div v-for="i in 3" :key="i" class="skel-comment">
        <div class="skel skel-avatar"></div>
        <div class="skel-comment-body">
          <div class="skel skel-line" style="width: 96px"></div>
          <div class="skel skel-line" style="width: 90%"></div>
          <div class="skel skel-line" style="width: 64%"></div>
        </div>
      </div>
    </div>
  </section>
  <ConfirmDialog ref="confirmRef" />
</template>

<style scoped>
.comments-card {
  margin-top: 26px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 20px;
  padding: 22px;
  box-shadow: var(--shadow);
  backdrop-filter: blur(8px);
}
.comments-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; }
.comments-title { display: flex; align-items: center; gap: 10px; font-size: 17px; font-weight: 700; }
.emoji-badge {
  width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: #fff; font-size: 18px; box-shadow: 0 6px 14px rgba(99, 102, 241, 0.28);
}
.comments-count { font-size: 12px; font-weight: 500; color: var(--text-soft); }
.sort-tabs {
  display: flex; gap: 4px; padding: 4px;
  background: var(--bg-soft); border-radius: 10px;
}
.sort-tabs button {
  border: 0; background: transparent; color: var(--text-soft);
  padding: 5px 12px; border-radius: 8px; font-size: 13px; cursor: pointer;
  transition: all 0.2s;
}
.sort-tabs button.active { background: var(--panel-solid); color: var(--accent); box-shadow: var(--shadow); }

.composer {
  background: var(--panel-solid); border: 1px solid var(--border);
  border-radius: 14px; padding: 14px; margin-bottom: 20px;
}
.composer-top { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.nick-input {
  width: 170px; padding: 6px 10px; border-radius: 8px;
  border: 1px solid var(--border); background: var(--bg-soft);
  color: var(--text); font-size: 13px; outline: none;
}
.nick-input:focus { border-color: var(--accent); }
.email-input { width: 210px; }
.nick-random {
  height: 32px; padding: 0 10px; border-radius: 8px;
  border: 1px solid var(--border); background: var(--accent-soft);
  color: var(--accent); font-size: 13px; cursor: pointer;
  display: inline-flex; align-items: center; transition: all 0.2s;
}
.nick-random:hover { border-color: var(--accent); transform: translateY(-1px); }
.composer-tip { font-size: 12px; color: var(--text-soft); }
.composer-text {
  display: block; width: 100%; min-height: 84px;
  border: 1px solid var(--border); border-radius: 10px;
  background: var(--bg-soft); color: var(--text);
  padding: 10px 12px; font-size: 14px; line-height: 1.6;
  resize: vertical; outline: none; transition: border-color 0.2s;
}
.composer-text:focus { border-color: var(--accent); }
.composer-actions { display: flex; align-items: center; justify-content: flex-start; gap: 10px; margin-top: 10px; flex-wrap: wrap; }
.tools { position: relative; display: flex; align-items: center; gap: 10px; }
.emoji-btn {
  height: 32px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--border);
  background: var(--panel-solid); color: var(--text); font-size: 13px; cursor: pointer;
  display: inline-flex; align-items: center; transition: all 0.2s;
}
.emoji-btn:hover, .emoji-btn.on { border-color: var(--accent); color: var(--accent); }
.char-count { font-size: 12px; color: var(--text-soft); }
.emoji-panel {
  position: absolute; left: 0; bottom: 38px; z-index: 12;
  width: 272px; padding: 8px; display: grid; grid-template-columns: repeat(8, 1fr); gap: 3px;
  background: var(--panel-solid); border: 1px solid var(--border);
  border-radius: 12px; box-shadow: var(--shadow-hover);
}
.emoji-panel button {
  border: 0; background: transparent; font-size: 18px; padding: 4px 0;
  border-radius: 7px; cursor: pointer; line-height: 1;
}
.emoji-panel button:hover { background: var(--accent-soft); transform: scale(1.15); }
.post-btn {
  height: 32px; padding: 0 16px; border: none; border-radius: 10px;
  display: inline-flex; align-items: center;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: #fff; font-size: 14px; font-weight: 500; cursor: pointer;
  box-shadow: 0 4px 12px rgba(99, 102, 241, 0.22); transition: opacity 0.2s;
}
.post-btn:hover { opacity: 0.9; }
.post-btn:disabled { opacity: 0.45; cursor: not-allowed; }

.inline-captcha { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.captcha-img {
  width: 90px; height: 32px; flex: none;
  border: 1px solid var(--border); border-radius: 8px;
  cursor: pointer; background: var(--panel-solid);
}
.captcha-skel { width: 90px; height: 32px; flex: none; border-radius: 8px; }
.captcha-input {
  width: 100px; height: 32px; padding: 0 9px; border-radius: 8px;
  border: 1px solid var(--border); background: var(--bg-soft);
  color: var(--text); font-size: 14px; outline: none;
}
.captcha-input:focus { border-color: var(--accent); }
.refresh-captcha {
  border: 0; background: none; color: var(--accent);
  font-size: 13px; cursor: pointer; padding: 0 2px;
  height: 32px; display: inline-flex; align-items: center;
}
.refresh-captcha:hover { text-decoration: underline; }
.refresh-captcha:disabled { opacity: 0.5; cursor: default; }
.captcha-ok { color: var(--ok); font-size: 12px; white-space: nowrap; }
.captcha-checking { color: var(--text-soft); font-size: 12px; white-space: nowrap; }

/* 点击发布/发送后弹出的悬浮验证框 */
.btn-anchor { position: relative; display: inline-flex; }
.composer-actions > .btn-anchor { margin-left: auto; }
.captcha-popover {
  position: absolute; right: 0; bottom: calc(100% + 10px); z-index: 30;
  width: 300px; padding: 12px 14px;
  background: var(--panel-solid); border: 1px solid var(--border);
  border-radius: 12px; box-shadow: var(--shadow-hover);
  animation: popoverIn 0.18s ease;
}
.captcha-popover::after {
  content: ''; position: absolute; right: 22px; bottom: -6px;
  width: 10px; height: 10px; transform: rotate(45deg);
  background: var(--panel-solid);
  border-right: 1px solid var(--border); border-bottom: 1px solid var(--border);
}
@keyframes popoverIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.popover-head { display: flex; align-items: center; justify-content: space-between; font-size: 13px; }
.popover-close { border: 0; background: none; color: var(--text-soft); font-size: 13px; cursor: pointer; }
.popover-close:hover { color: var(--danger); }
.popover-row { display: flex; align-items: center; gap: 8px; margin-top: 10px; }
.popover-tip { margin-top: 8px; font-size: 12px; color: var(--text-soft); }

/* 骨架屏:沿用全局 .skel 的 shimmer 扫光效果 */
.comment-skeleton { padding-top: 4px; }
.comment-skeleton .skel { height: 12px; border-radius: 6px; }
.comment-skeleton .skel-head { width: 120px; height: 18px; margin-bottom: 18px; }
.skel-block {
  padding: 14px; margin-bottom: 20px;
  border: 1px solid var(--border); border-radius: 14px;
  background: var(--panel-solid);
  display: flex; flex-direction: column; gap: 10px;
}
.skel-comment { display: flex; gap: 12px; padding: 16px 0; border-top: 1px solid var(--border); }
.skel-comment:first-of-type { border-top: 0; }
.skel-avatar { width: 38px; height: 38px !important; border-radius: 12px !important; flex: none; }
.skel-comment-body { flex: 1; display: flex; flex-direction: column; gap: 9px; }
.empty-comments { text-align: center; color: var(--text-soft); padding: 38px 0; font-size: 14px; }
.comments-closed {
  text-align: center; padding: 26px 0; margin-bottom: 8px;
  color: var(--text-soft); font-size: 13px;
  background: var(--bg-soft); border-radius: 12px;
}
.empty-icon { display: block; font-size: 30px; margin-bottom: 8px; }

.comment-item { display: flex; gap: 12px; padding: 16px 0; border-top: 1px solid var(--border); }
.comment-item:first-child { border-top: 0; padding-top: 4px; }
.avatar {
  flex: none; width: 38px; height: 38px; border-radius: 12px;
  display: grid; place-items: center; color: #fff; font-size: 15px; font-weight: 700;
  box-shadow: var(--shadow);
}
.comment-body { flex: 1; min-width: 0; }
.comment-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.author { font-size: 14px; font-weight: 600; }
.admin-badge {
  padding: 2px 7px; border-radius: 6px; font-size: 11px;
  background: var(--accent-soft); color: var(--accent);
}
.time, .reply-to { font-size: 12px; color: var(--text-soft); }
.content {
  margin: 7px 0 9px; font-size: 14px; line-height: 1.7;
  color: var(--text); white-space: pre-wrap; word-break: break-word;
}
.comment-actions { display: flex; align-items: center; gap: 16px; min-height: 20px; }
.link-btn {
  border: 0; background: none; padding: 0; cursor: pointer;
  color: var(--text-soft); font-size: 12px;
  display: inline-flex; align-items: center; gap: 4px; transition: color 0.2s;
}
.link-btn:hover { color: var(--accent); }
.link-btn.on { color: #e11d48; }
.link-btn.danger:hover { color: var(--danger); }
.like-btn { min-width: 52px; height: 20px; line-height: 20px; justify-content: flex-start; }
.like-icon { width: 18px; height: 20px; flex: none; display: inline-flex; align-items: center; justify-content: center; }
.like-count { display: inline-block; min-width: 14px; line-height: 20px; text-align: left; font-variant-numeric: tabular-nums; }
.reply-btn {
  height: 20px; line-height: 20px;
  opacity: 0; pointer-events: none;
  transition: opacity 0.18s;
}
.comment-item:hover .reply-btn,
.reply-item:hover .reply-btn { opacity: 1; pointer-events: auto; }
@media (hover: none) {
  .reply-btn { opacity: 1; pointer-events: auto; }
}

.replies {
  margin-top: 12px; padding: 12px; border-radius: 12px;
  background: var(--bg-soft); display: flex; flex-direction: column; gap: 14px;
}
.reply-item { display: flex; gap: 9px; }
.reply-item .avatar { width: 28px; height: 28px; border-radius: 9px; font-size: 12px; }
.reply-body { flex: 1; min-width: 0; }
.reply-body .content { margin: 5px 0 6px; }
.reply-form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.reply-form .input { flex: 1 1 160px; min-width: 0; height: 32px; padding: 0 10px; }
.reply-captcha { display: flex; align-items: center; gap: 8px; flex: none; height: 32px; }
.reply-captcha .captcha-img { width: 90px; height: 32px; }
.reply-captcha .captcha-skel { width: 90px; height: 32px; }
.reply-captcha .captcha-input { width: 90px; height: 32px; padding: 0 8px; font-size: 13px; }
.reply-emoji-wrap { position: relative; flex: none; height: 32px; }
.reply-emoji-btn { height: 32px; padding: 0 9px; font-size: 13px; }
.reply-emoji-panel { left: 0; bottom: 36px; width: 240px; grid-template-columns: repeat(8, 1fr); }
.reply-form .btn.small { height: 32px; padding: 0 12px; display: inline-flex; align-items: center; }

@media (max-width: 640px) {
  .comments-card { padding: 16px; border-radius: 16px; }
  .composer-tip { display: none; }
  .nick-input { width: 140px; }
  .emoji-panel { width: 240px; grid-template-columns: repeat(7, 1fr); }
  .comments-head { align-items: flex-start; flex-direction: column; }
  .captcha-img { width: 104px; }
  .captcha-skel { width: 104px; }
  .captcha-input { width: 110px; }
  .captcha-popover { width: 270px; }
}
</style>
