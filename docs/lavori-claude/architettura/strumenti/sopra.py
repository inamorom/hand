import json, sys
from PIL import Image, ImageDraw
S='/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad'
foto, js, x0, y0, ppm, box, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]), [int(v) for v in sys.argv[6].split(',')], sys.argv[7]
im=Image.open(f'{S}/bozza/{foto}').convert('RGB').crop(box); k=2
im=im.resize((im.width*k, im.height*k), Image.LANCZOS)
d=ImageDraw.Draw(im,'RGBA')
col={'Stelo':(220,30,30,220),'Occhiello':(20,90,230,220),'Giro':(160,30,200,220)}
for t in json.load(open(js))['tratti']:
    pts=[((x0+p[0]*ppm-box[0])*k, (y0-p[1]*ppm-box[1])*k) for p in t['punti']]
    if len(pts)>1: d.line(pts, fill=col.get(t['linea'],(0,150,80,200)), width=3)
im.save(out)
