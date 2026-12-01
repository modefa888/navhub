#!/usr/bin/env bash
# 重启 NavHub 后端（用于加载新增的模型/路由，例如 AdSettings 卡片共用开关）
# 用法：bash restart-server.sh
set -e
cd "$(dirname "$0")"

PORT="${PORT:-8300}"
PID=$(ss -lptn 2>/dev/null | grep ":${PORT} " | grep -oP 'pid=\K[0-9]+' | head -1 || true)

if [ -n "$PID" ]; then
  echo "停止旧进程 PID=$PID ..."
  kill "$PID" 2>/dev/null || true
  sleep 1
else
  echo "未发现 ${PORT} 端口进程（可能由外部管理器运行），请在对应管理器中重启。"
fi

echo "启动后端..."
nohup node server/index.js > server.log 2>&1 &
echo "已启动。查看日志：tail -f server.log"
sleep 2
curl --noproxy '*' -s http://127.0.0.1:${PORT}/api/ad-settings && echo " <- /api/ad-settings 生效"
