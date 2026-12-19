"""Check an unpacked module graph against the actual GNOME install archive."""
from pathlib import Path
import re
import sys
from zipfile import ZipFile

root = Path(__file__).resolve().parent.parent
expected = {'LICENSE', 'metadata.json', 'stylesheet.css',
            'schemas/org.gnome.shell.extensions.material-widgets.gschema.xml'}
pending = ['extension.js', 'prefs.js']
while pending:
    module = pending.pop()
    if module in expected:
        continue
    expected.add(module)
    pending.extend(re.findall(r"""from\s+['"]\./([\w.-]+\.js)['"]""", (root / module).read_text()))

with ZipFile(sys.argv[1]) as archive:
    files = [name for name in archive.namelist() if not name.endswith('/')]
    if sorted(files) != sorted(expected):
        raise SystemExit(f'Unexpected or missing files, or duplicates: {set(files) ^ expected}')
    for name in files:
        data = archive.read(name)
        if data != (root / name).read_bytes():
            raise SystemExit(f'Stale copy of {name}')
        if re.search(rb'/home/[^/\s]+/', data):
            raise SystemExit(f'Check for a personal home directory in {name}')
print(f'Bundle matches all {len(expected)} expected files.')
