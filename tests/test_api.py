import datetime
import json
import socket
import subprocess
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class ReplayApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        cls.base = f"http://127.0.0.1:{port}"
        cls.process = subprocess.Popen(
            ["dotnet", "run", "--project", str(ROOT / "backend"), "--no-launch-profile",
             "--urls", cls.base],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        for _ in range(100):
            try:
                cls.metadata = cls.get("/api/v1/metrics")
                return
            except (OSError, urllib.error.URLError):
                if cls.process.poll() is not None:
                    break
                time.sleep(0.1)
        cls.process.terminate()
        cls.process.wait()
        raise RuntimeError("API did not start")

    @classmethod
    def tearDownClass(cls):
        cls.process.terminate()
        cls.process.wait(timeout=10)

    @classmethod
    def get(cls, path, **params):
        query = "?" + urllib.parse.urlencode(params) if params else ""
        with urllib.request.urlopen(cls.base + path + query, timeout=5) as response:
            return json.load(response)

    def test_replay_matches_measurements_and_floors_time(self):
        start = datetime.datetime.fromisoformat(self.metadata["start"])
        frame = self.get("/api/v1/replay", metric="PM25",
                         at=(start + datetime.timedelta(minutes=14)).isoformat())
        self.assertEqual(datetime.datetime.fromisoformat(frame["timestamp"]), start)
        sensors = self.get("/api/v1/sensors")
        measurements = self.get("/api/v1/measurements", metric="pm25",
                                **{"from": start.isoformat(), "to": start.isoformat()})
        self.assertEqual(len(frame["points"]), len(sensors))
        self.assertEqual({point["id"]: point["value"] for point in frame["points"]},
                         {item["sensorId"]: item["value"] for item in measurements})

    def test_invalid_queries_are_rejected(self):
        cases = [
            ("/api/v1/replay", {"metric": "invalid", "at": self.metadata["start"]}),
            ("/api/v1/replay", {"metric": "pm25"}),
            ("/api/v1/replay", {"metric": "pm25", "at": "2000-01-01T00:00:00Z"}),
            ("/api/v1/measurements", {"metric": "noise", "from": self.metadata["end"],
                                       "to": self.metadata["start"]}),
        ]
        for path, params in cases:
            with self.subTest(path=path, params=params):
                with self.assertRaises(urllib.error.HTTPError) as error:
                    self.get(path, **params)
                self.assertEqual(error.exception.code, 400)


if __name__ == "__main__":
    unittest.main()
