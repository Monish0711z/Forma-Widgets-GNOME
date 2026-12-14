"""Preserve the enabled extension list and activate Forma at the next login."""
from pathlib import Path
from gi.repository import Gio

uuid = 'material-widgets@flex'
settings = Gio.Settings.new('org.gnome.shell')
enabled = settings.get_strv('enabled-extensions')
if uuid not in enabled:
    settings.set_strv('enabled-extensions', [*enabled, uuid])
Gio.Settings.sync()
apps = Path.home() / '.local/share/applications'
apps.mkdir(parents=True, exist_ok=True)
(apps / 'forma-studio.desktop').write_text('''[Desktop Entry]
Type=Application
Name=Forma Studio
Comment=Customize your Material-inspired desktop widgets
Exec=gnome-extensions prefs material-widgets@flex
Icon=view-grid-symbolic
Terminal=false
Categories=Settings;DesktopSettings;
Keywords=widgets;material;desktop;clock;forma;
''')
print('Forma is installed and enabled for your next login. Log out and back in, then open Forma Studio.')
