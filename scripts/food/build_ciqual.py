# Converte la tabella CIQUAL 2020 (ANSES, CC BY 4.0) nel catalogo cibi dell'app.
# Uso: python -I scripts/food/build_ciqual.py data-sources/ciqual/ciqual2020_eng.xls out.json
import sys, json, re, pandas as pd

def num(v):
    if v is None or (isinstance(v, float) and v != v): return None
    s = str(v).strip().replace(',', '.')
    if s in ('-', ''): return None
    if s.lower() == 'traces': return 0.0
    s = s.lstrip('<').strip()
    try: return float(s)
    except ValueError: return None

df = pd.read_excel(sys.argv[1], engine='xlrd', dtype=str)
c = df.columns
out = []
for _, r in df.iterrows():
    kcal = num(r[c[10]]); kcal = kcal if kcal is not None else num(r[c[12]])
    p, carb, fat = num(r[c[14]]), num(r[c[16]]), num(r[c[17]])
    if kcal is None and None in (p, carb, fat): continue
    if kcal is None: kcal = 4 * p + 4 * carb + 9 * fat
    out.append({
        'id': 'cq' + str(r[c[6]]).strip(),
        'g': (r[c[3]] or '').strip() if isinstance(r[c[3]], str) else '',
        'sg': (r[c[4]] or '').strip() if isinstance(r[c[4]], str) else '',
        'en': str(r[c[7]]).strip(),
        'kcal': round(kcal),
        'protein': round(p or 0, 1), 'carbs': round(carb or 0, 1), 'lipids': round(fat or 0, 1),
        'fiber': round(num(r[c[26]]) or 0, 1), 'sugars': round(num(r[c[18]]) or 0, 1),
    })
json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False)
from collections import Counter
print(len(out))
for k, v in Counter(f"{o['g']} / {o['sg']}" for o in out).most_common(80): print(v, k)
