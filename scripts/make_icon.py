"""SAB Monitor's app icon, in Nova 2's app icon family (Nova_Visuals' tools/app_icon.py, copied beside this file as
scripts/app_icon.py): on black, a weather radar drawn in one light grey line (two range rings), its sweep in clay,
and the light's small bright point on a rain cell it has just found.

Writes, from the repository root (needs numpy and Pillow):
  assets/android-icons/mipmap-*dpi/          the adaptive icon's layers (ic_launcher_{background,foreground}.webp) and
                                             the older launchers' icons (ic_launcher.webp, ic_launcher_round.webp)
  assets/android-icons/drawable/             the themed-icon silhouette (ic_launcher_monochrome.xml)
  public/icon.png, pwa-*.png, apple-touch-icon.png, favicon.ico   the web app's icons
scripts/android-setup.sh copies assets/android-icons into the Android project.

    python3 scripts/make_icon.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import app_icon as A  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS = os.path.join(ROOT, 'assets/android-icons')
PUBLIC = os.path.join(ROOT, 'public')


def main():
    A.write_res('sab', ICONS)
    A.render('sab', 512, A.LEGACY, shape=0.22).convert('RGBA').save(os.path.join(PUBLIC, 'icon.png'))
    A.render('sab', 192, A.LEGACY, shape=0.22).save(os.path.join(PUBLIC, 'pwa-192x192.png'))
    A.render('sab', 512, A.LEGACY, shape=0.22).save(os.path.join(PUBLIC, 'pwa-512x512.png'))
    A.render('sab', 512).convert('RGB').save(os.path.join(PUBLIC, 'pwa-maskable-512x512.png'))
    A.render('sab', 180, A.LEGACY).convert('RGB').save(os.path.join(PUBLIC, 'apple-touch-icon.png'))
    A.render('sab', 256, A.LEGACY, shape=0.22).save(os.path.join(PUBLIC, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (256, 256)])


if __name__ == '__main__':
    main()
