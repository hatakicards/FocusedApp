# Unisce CIQUAL filtrato + nomi italiani e scrive public/data/foods-ciqual-v1.json
# Uso: python -I scripts/food/finalize_catalog.py data-sources/ciqual public/data/foods-ciqual-v1.json
import sys, json, os
src, out = sys.argv[1], sys.argv[2]
keep = json.load(open(os.path.join(src, 'ciqual_keep.json'), encoding='utf-8'))
it = [l.rstrip('\n').split('|', 1)[1] for l in open(os.path.join(src, 'it_all.txt'), encoding='utf-8')]
assert len(it) == len(keep)
CAT = {
  ('starters and dishes', None): 'piatti',
  ('meat, egg and fish', 'eggs'): 'latticini',
  ('meat, egg and fish', 'fish, raw'): 'pesce', ('meat, egg and fish', 'fish, cooked'): 'pesce',
  ('meat, egg and fish', 'fish products'): 'pesce', ('meat, egg and fish', 'seafood, raw'): 'pesce',
  ('meat, egg and fish', 'seafood, cooked'): 'pesce',
  ('meat, egg and fish', None): 'carne',
  ('fruits, vegetables, legumes and nuts', 'fruits'): 'frutta',
  ('fruits, vegetables, legumes and nuts', 'vegetables'): 'verdura',
  ('fruits, vegetables, legumes and nuts', 'potatoes and other tubers'): 'carboidrati',
  ('fruits, vegetables, legumes and nuts', 'legumes'): 'carboidrati',
  ('fruits, vegetables, legumes and nuts', 'nuts and seeds'): 'grassi',
  ('cereal products', 'savoury biscuits'): 'sfizi',
  ('cereal products', None): 'carboidrati',
  ('beverages', None): 'bevande',
  ('milk and milk products', None): 'latticini',
  ('ice cream and sorbet', None): 'sfizi',
  ('sugar and confectionery', 'chocolate and chocolate products'): 'sfizi',
  ('sugar and confectionery', 'non-chocolate confectionery'): 'sfizi',
  ('sugar and confectionery', None): 'colazione',
  ('fats and oils', None): 'grassi',
  ('miscellaneous', None): 'grassi',
}
def cat(g, sg):
    return CAT.get((g, sg)) or CAT.get((g, None)) or 'piatti'
foods = []
for o, name_it in zip(keep, it):
    foods.append({'id': o['id'], 'c': cat(o['g'], o['sg']), 'it': name_it, 'en': o['en'],
                  'kcal': o['kcal'], 'protein': o['protein'], 'carbs': o['carbs'], 'lipids': o['lipids']})
os.makedirs(os.path.dirname(out), exist_ok=True)
json.dump({'source': 'Anses. 2020. Ciqual French food composition table (CC BY 4.0). Italian names: Focused.',
           'version': 1, 'foods': foods}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(len(foods), os.path.getsize(out), Counter(f['c'] for f in foods))
