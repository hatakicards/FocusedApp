import sys, pandas as pd
df = pd.read_excel(sys.argv[1], engine='xlrd')
print(df.shape)
for i, c in enumerate(df.columns): print(i, repr(c))
print(df.iloc[:5, :10].to_string())
