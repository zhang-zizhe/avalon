import unittest
from unittest.mock import MagicMock, patch

from iphone.launch import local_ip


class HotspotTests(unittest.TestCase):
    @patch("iphone.launch.socket.socket")
    def test_hotspot_before_cellular_route(self, socket):
        sock = socket.return_value.__enter__.return_value
        self.assertEqual(local_ip(), ["172.20.10.1"])
        sock.bind.assert_called_once_with(("172.20.10.1", 0))
        sock.connect.assert_not_called()

    @patch("iphone.launch.socket.socket")
    def test_wifi_without_hotspot(self, socket):
        probe, route = MagicMock(), MagicMock()
        socket.side_effect = [probe, route]
        probe.__enter__.return_value.bind.side_effect = OSError()
        route.__enter__.return_value.getsockname.return_value = ("192.168.2.33", 49152)
        self.assertEqual(local_ip(), ["192.168.2.33"])

    @patch("iphone.launch.socket.socket")
    def test_no_route_leaves_manual_selection(self, socket):
        sock = socket.return_value.__enter__.return_value
        sock.bind.side_effect = sock.connect.side_effect = OSError()
        self.assertEqual(local_ip(), [])
