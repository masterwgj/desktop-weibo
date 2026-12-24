from PIL import Image, ImageDraw, ImageFilter
import os, glob

ROOT = r'C:\Users\wengu\DoubaoWork\chats\2026-12-25\new-chat-2\desktop-weibo\src\assets'
DEMO = os.path.join(ROOT, 'demo')
BRAND = os.path.join(ROOT, 'brand')
LEGACY = os.path.join(ROOT, 'legacy')

# ---- 1. Optimize demo photos ----
for f in glob.glob(os.path.join(DEMO, '*.jpg')):
    name = os.path.basename(f)
    im = Image.open(f).convert('RGB')
    w, h = im.size
    if name.startswith('avatar-'):
        target = 320
    elif w / h >= 1.6:
        target = 1100
    elif w / h >= 1.25:
        target = 1000
    elif w / h >= 0.95 and w == h:
        target = 800
    else:
        target = 900
    if max(w, h) > target:
        s = target / max(w, h)
        im = im.resize((int(w * s), int(h * s)), Image.LANCZOS)
    im.save(f, 'JPEG', quality=84, optimize=True, progressive=True)

# ---- 2. Brand assets ----
bird = Image.open(os.path.join(BRAND, 'bluebird-hd.png')).convert('RGBA')
# make near-white background transparent
px = bird.load()
w, h = bird.size
for y in range(h):
    for x in range(w):
        r, g, b, a = px[x, y]
        m = min(r, g, b)
        if m > 243:
            px[x, y] = (r, g, b, 0)
        elif m > 224:
            px[x, y] = (r, g, b, int((243 - m) / 19 * 255))
# crop transparent border
bbox = bird.getbbox()
bird = bird.crop(bbox)

# 512 transparent
bird.resize((512, 512), Image.LANCZOS).save(os.path.join(BRAND, 'bluebird.png'))

# rounded-square icon
S = 512
icon = Image.new('RGBA', (S, S), (0, 0, 0, 0))
grad = Image.new('RGB', (S, S))
gp = grad.load()
c1 = (150, 212, 255); c2 = (28, 100, 214)
for y in range(S):
    for x in range(S):
        t = (x * 0.35 + y * 0.65) / S
        gp[x, y] = tuple(int(c1[i] * (1 - t) + c2[i] * t) for i in range(3))
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), radius=118, fill=255)
icon.paste(grad, (0, 0), mask)
# soft glow circle behind bird
glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse((70, 80, S - 70, S - 60), fill=(255, 255, 255, 46))
glow = glow.filter(ImageFilter.GaussianBlur(22))
icon = Image.alpha_composite(icon, Image.composite(glow, Image.new('RGBA', (S, S), (0, 0, 0, 0)), mask))

bw = 420
bh = int(bird.height * bw / bird.width)
b2 = bird.resize((bw, bh), Image.LANCZOS)
# fit if taller than 420
if bh > 420:
    bh2 = 420
    bw2 = int(bird.width * bh2 / bird.height)
    b2 = bird.resize((bw2, bh2), Image.LANCZOS)
    bw = bw2
bx = (S - bw) // 2
by = (S - b2.height) // 2 + 10
shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
ImageDraw.Draw(shadow).ellipse((S * 0.22, S * 0.82, S * 0.78, S * 0.95), fill=(10, 40, 90, 80))
shadow = shadow.filter(ImageFilter.GaussianBlur(14))
icon = Image.alpha_composite(icon, shadow)
icon.alpha_composite(b2, (bx, by))
# clip to rounded mask again
final = Image.new('RGBA', (S, S), (0, 0, 0, 0))
final.paste(icon, (0, 0), mask)
final.save(os.path.join(BRAND, 'app-icon.png'))
final.resize((256, 256), Image.LANCZOS).save(os.path.join(BRAND, 'app-icon-256.png'))
final.resize((64, 64), Image.LANCZOS).save(os.path.join(BRAND, 'app-icon-64.png'))
final.save(os.path.join(BRAND, 'app-icon.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

# login hero -> jpg
hero = Image.open(os.path.join(BRAND, 'login-hero.png')).convert('RGB')
hero.thumbnail((1000, 1400), Image.LANCZOS)
hero.save(os.path.join(BRAND, 'login-hero.jpg'), 'JPEG', quality=86, optimize=True, progressive=True)

# favicon 64
final.resize((64, 64), Image.LANCZOS).save(os.path.join(BRAND, 'favicon.png'))

# ---- 3. Legacy assets copied into app ----
legacy_src = r'C:\Users\wengu\DoubaoWork\chats\2026-12-25\new-chat-2\_legacy_assets'
emb = os.path.join(legacy_src, 'embedded')
copies = {
    'loginback-2013.png': os.path.join(legacy_src, 'LoginBack.png'),
    'default-final-2013.jpg': os.path.join(legacy_src, 'Default_Final.jpg'),
    'droplets-blue-2013.jpg': os.path.join(emb, 'FrmChat___this.BackgroundImage.png'),
    'droplets-amber-2013.jpg': os.path.join(emb, 'UpdateStatu___this.BackgroundImage.png'),
    'bluebird-2013-32.png': os.path.join(emb, 'FrmChat___this.Icon.ico.png'),
    'bluebird-2013.ico': os.path.join(emb, 'FrmChat___this.Icon.ico'),
    'avatar-silhouette-2013.png': os.path.join(emb, 'FrmChat__pitcUserPhoto.Image.png'),
    'refresh-2013.png': os.path.join(emb, 'FrmChat__labFresh.Image.png'),
    'topic-2013.png': os.path.join(emb, 'UpdateStatu__button3.Image.png'),
    'toolpanel-2013.png': os.path.join(emb, 'Properties.Resources__toolpanel.png'),
    'loginback-unused-2013.png': os.path.join(legacy_src, 'LoginBack.png'),
}
for dst_name, src in copies.items():
    im = Image.open(src)
    if dst_name.endswith('.ico'):
        im.save(os.path.join(LEGACY, dst_name))
    elif dst_name.endswith('.jpg'):
        im.convert('RGB').save(os.path.join(LEGACY, dst_name), 'JPEG', quality=88, optimize=True)
    else:
        im.save(os.path.join(LEGACY, dst_name))
# also keep 256 upscaled old icon as reference
Image.open(os.path.join(emb, 'FrmChat___this.Icon.ico.png')).resize((128, 128), Image.NEAREST).save(os.path.join(LEGACY, 'bluebird-2013-128.png'))

# report
for p in [os.path.join(BRAND, 'bluebird.png'), os.path.join(BRAND, 'app-icon.png'), os.path.join(BRAND, 'app-icon.ico'), os.path.join(BRAND, 'login-hero.jpg')]:
    print(os.path.basename(p), Image.open(p).size, os.path.getsize(p)//1024, 'KB')
total = sum(os.path.getsize(os.path.join(DEMO, f)) for f in os.listdir(DEMO))
print('demo total', round(total/1024/1024, 2), 'MB')