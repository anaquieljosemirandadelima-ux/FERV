#!/usr/bin/env bash
# Abre telas de QA no emulador e imprime capturas reduzidas no log (o download de artefatos nem sempre está disponível).
set -u
mkdir -p smoke/qa
pip install -q pillow >/dev/null 2>&1 || true
for route in "$@"; do
  name=$(echo "$route" | tr '/' '_')
  adb shell am start -W -a android.intent.action.VIEW -d "ferv://$route" com.fervo.app >/dev/null 2>&1
  sleep 8
  adb exec-out screencap -p > "smoke/qa/$name.png" || continue
  python3 - "smoke/qa/$name.png" "$route" <<'PY'
import sys,base64,io
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGB');w=360;im=im.resize((w,int(im.height*w/im.width)))
b=io.BytesIO();im.save(b,'JPEG',quality=70);s=base64.b64encode(b.getvalue()).decode()
print('QA-IMG-BEGIN '+sys.argv[2])
for i in range(0,len(s),3000):print('QA-IMG '+s[i:i+3000])
print('QA-IMG-END')
PY
done
