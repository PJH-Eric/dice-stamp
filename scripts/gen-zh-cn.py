# 由繁中語言檔轉出簡中（使用 opencc 台灣→大陸用詞）
import json, re, subprocess, pathlib
from opencc import OpenCC
root = pathlib.Path(__file__).resolve().parent.parent
src = (root / 'public/js/locales.js').read_text(encoding='utf-8')
js = "import('./public/js/locales.js').then(m=>console.log(JSON.stringify(m.ZH_TW)))"
out = subprocess.check_output(['node', '--input-type=module', '-e', js], cwd=root)
tw = json.loads(out)
cc = OpenCC('tw2sp')
cn = {k: (v if k.startswith('lang.') else cc.convert(v)) for k, v in tw.items()}
body = json.dumps(cn, ensure_ascii=False, indent=1)
(root / 'public/js/locales-cn.js').write_text('// 自動產生：python scripts/gen-zh-cn.py（請改 locales.js 的繁中後重跑）\nexport const ZH_CN = ' + body + ';\n', encoding='utf-8')
print(len(cn), 'keys')
