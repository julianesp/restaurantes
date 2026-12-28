# Imagen para compartir brasaya.com (public/og/brasaya-compartir.jpg, 1200x630).
# Uso: python3 scripts/og-image/generar.py public/plataforma/pedidos-qr.webp /tmp/og.png
#      y luego guardarla como JPEG (calidad ~86) en public/og/ para que pese menos de 300 KB.
# Necesita Pillow y la fuente Inter (Inter Display) instalada en /usr/share/fonts/opentype/inter/.
import sys
import os
from PIL import Image, ImageDraw, ImageFont
SRC, OUT = sys.argv[1], sys.argv[2]
W, H = 1200, 630
S = 2  # supersample
bg = Image.open(SRC).convert("RGB")
bg = bg.resize((W*S, int(bg.height*W*S/bg.width)), Image.LANCZOS)
top = (bg.height - H*S)//2
bg = bg.crop((0, top, W*S, top+H*S))
# shift scene right a bit so devices sit at the right edge
shift = 70*S
scene = Image.new("RGB", bg.size, (20,13,9))
scene.paste(bg, (shift, 0))
# dark gradient on the left for text contrast
grad = Image.new("L", (W*S, 1))
for x in range(W*S):
    t = x/(W*S)
    a = 235 if t < 0.42 else max(0, int(235*(1-(t-0.42)/0.18)))
    grad.putpixel((x,0), a)
grad = grad.resize((W*S, H*S))
scene = Image.composite(Image.new("RGB", scene.size, (22,14,10)), scene, grad)
d = ImageDraw.Draw(scene)

def cubic(p0,p1,p2,p3,n=24):
    return [((1-t)**3*p0[0]+3*(1-t)**2*t*p1[0]+3*(1-t)*t**2*p2[0]+t**3*p3[0],
             (1-t)**3*p0[1]+3*(1-t)**2*t*p1[1]+3*(1-t)*t**2*p2[1]+t**3*p3[1]) for t in [i/n for i in range(n+1)]]
def path(start, segs):
    pts=[start]; cur=start
    for c1,c2,e in segs:
        pts += cubic(cur,c1,c2,e)[1:]; cur=e
    return pts
flame = path((32,8),[((36,16),(46,21),(46,33.5)),((46,42),(39.7,48),(32,48)),((24.3,48),(18,42),(18,33.5)),
                     ((18,28),(20.8,24),(24,21.3)),((24.3,25.9),(26.2,28.9),(29.5,30.1)),((28.5,22.4),(29.2,15),(32,8))])
core = path((32.5,31),[((34.5,34.2),(38,36),(38,40)),((38,43.3),(35.4,45.8),(32.3,45.8)),((29.3,45.8),(27,43.5),(27,40.4)),((27,36.8),(30.2,34.8),(32.5,31))])
def mark(x,y,size):
    k=size*S/64; X=lambda p:(x*S+p[0]*k, y*S+p[1]*k)
    d.rounded_rectangle([x*S,y*S,x*S+64*k,y*S+64*k], radius=15*k, fill=(208,115,14))
    d.polygon([X(p) for p in flame], fill=(250,250,249))
    d.polygon([X(p) for p in core], fill=(255,209,102))
    d.rounded_rectangle([X((10,51)),X((54,56))], radius=2.5*k, fill=(250,250,249))

F = "/usr/share/fonts/opentype/inter/"
f = lambda name, sz: ImageFont.truetype(F+name, sz*S)
ORANGE=(232,134,32); WHITE=(250,250,249); GRAY=(214,204,196)
L=64
mark(L, 56, 64)
d.text(((L+80)*S, 63*S), "Brasaya", font=f("InterDisplay-Bold.otf",46), fill=WHITE)
d.text((L*S, 168*S), "Sistema para", font=f("InterDisplay-Bold.otf",70), fill=WHITE)
d.text((L*S, 246*S), "restaurantes", font=f("InterDisplay-Bold.otf",70), fill=ORANGE)
feats = ["Menú digital y pedidos por QR", "Domicilios por WhatsApp", "Cocina conectada y estadísticas"]
y=352
for t in feats:
    d.ellipse([L*S, (y+12)*S, (L+10)*S, (y+22)*S], fill=ORANGE)
    d.text(((L+24)*S, y*S), t, font=f("Inter-Medium.otf",29), fill=GRAY)
    y += 44
# pill
pf = f("InterDisplay-Bold.otf",27); txt="Prueba gratis 14 días"
tw = d.textlength(txt, font=pf)
px, py = L*S, 514*S
d.rounded_rectangle([px, py, px+tw+48*S, py+58*S], radius=29*S, fill=(208,115,14))
d.text((px+24*S, py+12*S), txt, font=pf, fill=WHITE)
d.text((px+tw+72*S, py+13*S), "brasaya.com", font=f("InterDisplay-Medium.otf",28), fill=WHITE)
img = scene.resize((W,H), Image.LANCZOS)
img.save(OUT, "PNG", optimize=True)
print(os.path.getsize(OUT))
