# Gera icones/splash do Android a partir de icon-512.png (binarios nao versionados).
from PIL import Image
import pathlib
src = Image.open('icon-512.png').convert('RGBA')
for d, s in {'mdpi':48,'hdpi':72,'xhdpi':96,'xxhdpi':144,'xxxhdpi':192}.items():
    p = pathlib.Path(f'android/app/src/main/res/mipmap-{d}'); p.mkdir(parents=True, exist_ok=True)
    for name in ['ic_launcher.png','ic_launcher_round.png','ic_launcher_foreground.png']:
        src.resize((s,s)).save(p/name)
splash = pathlib.Path('android/app/src/main/res/drawable'); splash.mkdir(parents=True, exist_ok=True)
src.resize((512,512)).save(splash/'splash.png')
print('icones android gerados')
