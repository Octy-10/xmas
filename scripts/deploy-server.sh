#!/bin/sh
# 部署到自己的服务器：构建后把页面与接口代码传上去，切换到新版本并重启接口容器
# 用法：XMAS_HOST=用户@服务器 npm run deploy:server
# 服务器上需要 docker、nginx，账号能免密 sudo；首次部署后把 server/nginx.conf 放进 nginx 并 reload
set -eu
: "${XMAS_HOST:?先设置 XMAS_HOST=用户@服务器}"
ROOT=${XMAS_ROOT:-/srv/xmas}
RELEASE=$(date +%Y%m%d%H%M%S)

npm run build
tar -czf - public functions lib server package.json | ssh "$XMAS_HOST" "
set -eu
sudo mkdir -p $ROOT/releases/$RELEASE $ROOT/data/shares
sudo tar --no-same-owner -xzf - -C $ROOT/releases/$RELEASE
sudo chown -R 1000:1000 $ROOT/data
sudo ln -sfn releases/$RELEASE $ROOT/current

# 接口容器：只读挂载代码，礼物写进 data；只听本机端口，由 nginx 转发
if sudo docker inspect xmas-api >/dev/null 2>&1; then
  sudo docker restart xmas-api >/dev/null
else
  sudo docker run -d --name xmas-api --restart unless-stopped --user 1000:1000 \
    -p 127.0.0.1:8787:8787 -e DATA_DIR=$ROOT/data \
    -v $ROOT:$ROOT:ro -v $ROOT/data:$ROOT/data \
    node:22-alpine node $ROOT/current/server/server.mjs >/dev/null
fi

# 礼物 30 天后删除，与 Cloudflare R2 的生命周期规则一致
echo '17 4 * * * root find $ROOT/data/shares -name \"*.json\" -mtime +30 -delete; find $ROOT/data/shares -name \"*.tmp\" -mmin +60 -delete' | sudo tee /etc/cron.d/xmas-gifts >/dev/null

# 只留最近 3 个版本
cd $ROOT/releases && ls -1 | head -n -3 | xargs -r sudo rm -rf
echo 已切换到 $RELEASE
"
