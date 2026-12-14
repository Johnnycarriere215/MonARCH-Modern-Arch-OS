import sys
def load(p):
    L=open(p,encoding='utf-8').read().split('\n')
    hdr=L[0].split(); hard=hdr[0][-1]; h=int(hdr[1]); cm=int(hdr[5])
    i=1+cm; chars={}
    for code in range(32,127):
        rows=[]
        for _ in range(h):
            r=L[i]; i+=1
            end=r[-1]; r=r.rstrip(end) if r.endswith(end+end) else r[:-1]
            r=r.rstrip(end) if r.endswith(end) else r
            rows.append(r.replace(hard,' '))
        chars[chr(code)]=rows
    return chars,h
chars,h=load(sys.argv[1])
text=sys.argv[2]
out=['']*h
for c in text:
    g=chars[c]; w=max(len(r) for r in g)
    for k in range(h): out[k]+=g[k].ljust(w)
print('\n'.join(r.rstrip() for r in out))
