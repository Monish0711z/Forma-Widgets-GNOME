"""Private-bus MPRIS fixture. Never runs on the user's normal session bus."""
import argparse
import json
import time
from pathlib import Path
from gi.repository import Gio, GLib

parser = argparse.ArgumentParser()
parser.add_argument('--name', default='org.mpris.MediaPlayer2.FormaTest')
parser.add_argument('--identity', default='Forma Test Player')
parser.add_argument('--status', default='Playing')
args = parser.parse_args()
base = Path(__file__).resolve().parent
path = '/org/mpris/MediaPlayer2'
player = 'org.mpris.MediaPlayer2.Player'
root = 'org.mpris.MediaPlayer2'
test = 'dev.forma.TestPlayer'
status, position, moment, index, capable, length = args.status, 68_000_000, time.monotonic(), 1, True, 245_000_000
counts = {'PlayPause': 0, 'Next': 0, 'Previous': 0, 'SetPosition': 0}
xml = '''<node>
<interface name="org.mpris.MediaPlayer2"><property name="Identity" type="s" access="read"/></interface>
<interface name="org.mpris.MediaPlayer2.Player">
<method name="PlayPause"/><method name="Next"/><method name="Previous"/>
<method name="SetPosition"><arg name="track" type="o" direction="in"/><arg name="position" type="x" direction="in"/></method>
<signal name="Seeked"><arg type="x"/></signal>
<property name="PlaybackStatus" type="s" access="read"/><property name="Metadata" type="a{sv}" access="read"/>
<property name="Position" type="x" access="read"/><property name="Rate" type="d" access="read"/>
<property name="CanControl" type="b" access="read"/><property name="CanPlay" type="b" access="read"/>
<property name="CanPause" type="b" access="read"/><property name="CanSeek" type="b" access="read"/>
<property name="CanGoNext" type="b" access="read"/><property name="CanGoPrevious" type="b" access="read"/>
</interface>
<interface name="dev.forma.TestPlayer"><method name="Capabilities"><arg type="b" direction="in"/></method>
<method name="Length"><arg type="x" direction="in"/></method>
<method name="Counts"><arg type="s" direction="out"/></method></interface>
</node>'''
loop = GLib.MainLoop()
bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)

def current_position():
    return min(length, position + int((time.monotonic() - moment) * 1_000_000) if status == 'Playing' else position) if length else position

def metadata():
    return {'mpris:trackid': GLib.Variant('o', f'/dev/forma/track{index}'),
            'mpris:length': GLib.Variant('x', length), 'xesam:title': GLib.Variant('s', 'Late Night Signals' if index == 1 else 'Morning Orbit'),
            'xesam:artist': GLib.Variant('as', ['Forma Test Artist']), 'xesam:album': GLib.Variant('s', 'After Hours'),
            'mpris:artUrl': GLib.Variant('s', (base / 'media-cover.png').as_uri())}

def get_property(_bus, _sender, _path, interface, name):
    if interface == root:
        return GLib.Variant('s', args.identity)
    if name == 'Metadata': return GLib.Variant('a{sv}', metadata())
    if name == 'PlaybackStatus': return GLib.Variant('s', status)
    if name == 'Position': return GLib.Variant('x', current_position())
    if name == 'Rate': return GLib.Variant('d', 1.0)
    return GLib.Variant('b', capable)

def changed(properties):
    bus.emit_signal(None, path, 'org.freedesktop.DBus.Properties', 'PropertiesChanged',
                    GLib.Variant('(sa{sv}as)', (player, properties, [])))

def method(_bus, _sender, _path, interface, name, parameters, invocation):
    global status, position, moment, index, capable, length
    values = parameters.unpack()
    if interface == test:
        if name == 'Counts': invocation.return_value(GLib.Variant('(s)', (json.dumps(counts),))); return
        if name == 'Capabilities':
            capable = values[0]
            changed({key: GLib.Variant('b', capable) for key in ['CanControl', 'CanPlay', 'CanPause', 'CanSeek', 'CanGoNext', 'CanGoPrevious']})
        if name == 'Length': length = values[0]; changed({'Metadata': GLib.Variant('a{sv}', metadata())})
        invocation.return_value(None); return
    counts[name] += 1
    position = current_position(); moment = time.monotonic()
    if name == 'PlayPause':
        status = 'Paused' if status == 'Playing' else 'Playing'
        changed({'PlaybackStatus': GLib.Variant('s', status)})
    elif name in ['Next', 'Previous']:
        index = 2 if name == 'Next' else 1; position = 0
        changed({'Metadata': GLib.Variant('a{sv}', metadata())})
    elif name == 'SetPosition' and values[0] == f'/dev/forma/track{index}':
        position = values[1]
        bus.emit_signal(None, path, player, 'Seeked', GLib.Variant('(x)', (position,)))
    invocation.return_value(None)

node = Gio.DBusNodeInfo.new_for_xml(xml)
objects = [bus.register_object(path, info, method, get_property, None) for info in node.interfaces]
owner = Gio.bus_own_name_on_connection(bus, args.name, Gio.BusNameOwnerFlags.NONE, None, None)
print('MPRIS_TEST_READY', flush=True)
loop.run()
