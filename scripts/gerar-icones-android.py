# Gera icones/splash do Android a partir de icon-512.png (binarios nao versionados).
# Foreground do icone adaptativo leva respiro (zona segura) para nao cortar as bordas.
from PIL import Image
import pathlib
src = Image.open('icon-512.png').convert('RGBA')
for d, s in {'mdpi':48,'hdpi':72,'xhdpi':96,'xxhdpi':144,'xxxhdpi':192}.items():
    p = pathlib.Path(f'android/app/src/main/res/mipmap-{d}'); p.mkdir(parents=True, exist_ok=True)
    src.resize((s,s)).save(p/'ic_launcher.png')
    src.resize((s,s)).save(p/'ic_launcher_round.png')
    fg = Image.new('RGBA',(s,s),(255,255,255,255))
    inner = int(s*0.72)
    fg.paste(src.resize((inner,inner)), ((s-inner)//2,(s-inner)//2))
    fg.save(p/'ic_launcher_foreground.png')
splash = pathlib.Path('android/app/src/main/res/drawable'); splash.mkdir(parents=True, exist_ok=True)
src.resize((512,512)).save(splash/'splash.png')
print('icones android gerados')
