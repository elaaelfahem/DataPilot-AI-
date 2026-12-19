"""Run after installing requirements.txt: python -m unittest discover -s tests -p 'test_*.py'."""
import unittest
from pathlib import Path
from src.agent import analyze


class LangGraphAgentTests(unittest.TestCase):
    def test_demo(self):
        csv_text = (Path(__file__).resolve().parents[1] / 'data' / 'sales_demo.csv').read_text(encoding='utf-8')
        report = analyze(csv_text)
        self.assertEqual(report['engine'], 'python-langgraph')
        self.assertEqual(report['summary']['rows'], 32)
        self.assertEqual(report['summary']['missing'], 2)
        self.assertEqual(report['summary']['duplicates'], 1)
        self.assertEqual(report['summary']['quality'], 98.96)
        self.assertEqual(report['workflow'][-1], 'Rapport')
        self.assertGreater(len(report['correlations']), 0)

    def test_numeric_branch(self):
        r = analyze('x,y\n1,2\n2,4\n3,6')
        self.assertEqual(r['correlations'][0]['r'], 1.0)
        self.assertIn('Analyse numérique', r['workflow'])

    def test_categorical_branch(self):
        r = analyze('a,b\nfoo,bar\nfoo,baz')
        self.assertIn('Analyse catégorielle', r['workflow'])
        self.assertEqual(r['statistics'], [])
        self.assertEqual(r['correlations'], [])

    def test_invalid(self):
        with self.assertRaises(ValueError):
            analyze('a,b\n1')


if __name__ == '__main__':
    unittest.main()
