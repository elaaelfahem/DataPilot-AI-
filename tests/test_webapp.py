import json
import threading
import unittest
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from app import create_server


class PythonWebAppTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = create_server(0)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.url = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def test_health_and_html(self):
        with urlopen(self.url + '/api/health', timeout=10) as response:
            self.assertEqual(json.load(response)['engine'], 'python')
        with urlopen(self.url + '/', timeout=10) as response:
            self.assertIn('DataPilot AI', response.read().decode('utf-8'))
        with urlopen(self.url + '/sample.csv', timeout=10) as response:
            self.assertIn('Region,Channel', response.read().decode('utf-8'))

    def test_real_langgraph_api(self):
        body = json.dumps({'filename': 'test.csv', 'csv': 'x,y\n1,2\n2,4\n3,6'}).encode('utf-8')
        with urlopen(Request(self.url + '/api/analyze', data=body, headers={'Content-Type':'application/json'}), timeout=15) as response:
            report = json.load(response)
        self.assertEqual(report['engine'], 'python-langgraph')
        self.assertEqual(report['correlations'][0]['r'], 1.0)
        self.assertEqual(report['summary']['rows'], 3)

    def test_invalid_requests(self):
        for body, code in [(b'not json', 400), (b'{"csv":"a,b"}', 422), (b'{"csv":null}', 422)]:
            with self.assertRaises(HTTPError) as exc:
                urlopen(Request(self.url + '/api/analyze', data=body), timeout=10)
            self.assertEqual(exc.exception.code, code)


if __name__ == '__main__':
    unittest.main()
