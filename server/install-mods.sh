#!/usr/bin/env bash
# 安装 "Pinehaven's 100 Days Zombie Apocalypse (Horse Edition)" 的模组到 mods/
#
# 支持两种用法：
#
# 1) 给 CurseForge API key（在 https://console.curseforge.com 申请）：
#      CURSEFORGE_API_KEY=xxxx ./install-mods.sh --api
#
# 2) 你已在浏览器从 CurseForge 下好整合包 zip（含 manifest.json），放到本目录：
#      ./install-mods.sh --zip /path/to/modpack.zip
#
set -euo pipefail
cd "$(dirname "$0")"
MODS_DIR="mods"
mkdir -p "$MODS_DIR"

MODPACK_SLUG="pinehavens-100-days-zombie-apocalypse-horse"
GAME_ID=432

download_from_manifest() {
  local manifest="$1"
  echo ">> 解析 $manifest"
  python3 - "$manifest" <<'PY'
import json,sys
m=json.load(open(sys.argv[1]))
files=m.get("files",[])
print(f"模组数量: {len(files)}")
print("Minecraft:", m.get("minecraft",{}).get("version"))
for ml in m.get("minecraft",{}).get("modLoaders",[]):
    print("Loader:", ml.get("id"))
with open("_files.txt","w") as f:
    for it in files:
        f.write(f"{it['projectID']} {it['fileID']}\n")
PY
  : "${CURSEFORGE_API_KEY:?需要 CURSEFORGE_API_KEY 才能拿到每个文件的下载直链}"
  while read -r proj fid; do
    url=$(curl -s -H "x-api-key: $CURSEFORGE_API_KEY" \
      "https://api.curseforge.com/v1/mods/$proj/files/$fid/download-url" \
      | python3 -c "import sys,json;print(json.load(sys.stdin)['data'])")
    name=$(basename "$url")
    echo ">> $name"
    curl -s -L -o "$MODS_DIR/$name" "$url"
  done < _files.txt
  rm -f _files.txt
  echo "完成，mods/ 下共 $(ls -1 "$MODS_DIR" | wc -l) 个文件"
}

case "${1:-}" in
  --zip)
    ZIP="${2:?用法: ./install-mods.sh --zip modpack.zip}"
    tmp=$(mktemp -d)
    unzip -q "$ZIP" -d "$tmp"
    MAN=$(find "$tmp" -name manifest.json | head -1)
    [ -n "$MAN" ] || { echo "zip 里没找到 manifest.json"; exit 1; }
    # 复制 overrides（配置文件等）
    if [ -d "$tmp/overrides" ]; then cp -rn "$tmp/overrides/." ./; fi
    download_from_manifest "$MAN"
    rm -rf "$tmp"
    ;;
  --api)
    : "${CURSEFORGE_API_KEY:?请先 export CURSEFORGE_API_KEY=...}"
    # 用 API 找到整合包最新文件并下载其 manifest
    MOD=$(curl -s -H "x-api-key: $CURSEFORGE_API_KEY" \
      "https://api.curseforge.com/v1/mods/search?gameId=$GAME_ID&slug=$MODPACK_SLUG")
    PID=$(echo "$MOD" | python3 -c "import sys,json;print(json.load(sys.stdin)['data'][0]['id'])")
    FID=$(echo "$MOD" | python3 -c "import sys,json;print(json.load(sys.stdin)['data'][0]['mainFileId'])")
    echo "整合包 projectID=$PID mainFileID=$FID"
    DL=$(curl -s -H "x-api-key: $CURSEFORGE_API_KEY" \
      "https://api.curseforge.com/v1/mods/$PID/files/$FID/download-url" \
      | python3 -c "import sys,json;print(json.load(sys.stdin)['data'])")
    curl -s -L -o pack.zip "$DL"
    "$0" --zip pack.zip
    ;;
  *)
    echo "用法:"
    echo "  CURSEFORGE_API_KEY=xxx ./install-mods.sh --api"
    echo "  ./install-mods.sh --zip /path/to/modpack.zip"
    exit 1
    ;;
esac
