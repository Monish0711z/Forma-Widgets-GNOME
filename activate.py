"""Preserve the enabled extension list and activate Forma at the next login."""
import json
import hashlib
import shutil
from pathlib import Path
from gi.repository import Gio

uuid = 'forma-widgets@forma.desktop'
settings = Gio.Settings.new('org.gnome.shell')
enabled = settings.get_strv('enabled-extensions')
# Find earlier installations by their shared schema without depending on an
# old account-specific UUID. Retain the schema path so saved settings survive.
metadata = json.loads((Path(__file__).parent / 'metadata.json').read_text())
previous = set()
root = Path.home() / '.local/share/gnome-shell/extensions'
for directory in root.iterdir():
    if directory.name == uuid:
        continue
    try:
        old = json.loads((directory / 'metadata.json').read_text())
    except (OSError, ValueError):
        continue
    if old.get('settings-schema') == metadata['settings-schema']:
        previous.add(directory.name)
updated = [item for item in enabled if item not in previous]
if uuid not in updated:
    updated.append(uuid)
settings.set_strv('enabled-extensions', updated)
Gio.Settings.sync()
data_dir = Path.home() / '.local/share'
installed_metadata = data_dir / 'gnome-shell/extensions' / uuid / 'metadata.json'
marker = data_dir / 'forma/github-install.json'
marker.parent.mkdir(parents=True, exist_ok=True)
marker.write_text(json.dumps({'source': 'github', 'metadataSha256': hashlib.sha256(installed_metadata.read_bytes()).hexdigest()}))
icon = data_dir / 'icons/hicolor/512x512/apps/forma-studio.png'
icon.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(Path(__file__).parent / 'docs/branding/forma-studio.png', icon)
apps = data_dir / 'applications'
apps.mkdir(parents=True, exist_ok=True)
(apps / 'forma-studio.desktop').write_text('''[Desktop Entry]
Type=Application
Name=Forma Studio
Comment=Customize your Material-inspired desktop widgets
Exec=gnome-extensions prefs forma-widgets@forma.desktop
Icon=forma-studio
Terminal=false
Categories=Settings;DesktopSettings;
Keywords=widgets;material;desktop;clock;forma;
''')
print('Forma is installed and enabled for your next login. Log out and back in, then open Forma Studio.')
