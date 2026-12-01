import unittest
from build_outreach import partition, profile_key


class OutreachTests(unittest.TestCase):
    def test_url_variants(self):
        self.assertEqual(profile_key('https://uk.linkedin.com/in/Jane-Doe/?trk=test'), profile_key('http://www.linkedin.com/in/jane-doe#about'))
        self.assertEqual(profile_key('https://linkedin.com/in/jos%C3%A9'), profile_key('https://linkedin.com/in/josé'))

    def test_overlap_and_ambiguous_names(self):
        database = [{'name': 'Jane Doe', 'linkedin_url': 'https://linkedin.com/in/jane'}, {'name': 'Alex Smith', 'linkedin_url': 'https://linkedin.com/in/alex-one'}, {'name': 'Database Only', 'linkedin_url': 'https://linkedin.com/in/only'}]
        connections = [{'name': 'Jane Newname', 'url': 'https://www.linkedin.com/in/jane/?trk=x'}, {'name': ' Alex  Smith ', 'url': 'https://linkedin.com/in/alex-two'}, {'name': 'New Person', 'url': 'https://linkedin.com/in/new'}]
        eligible, matched, review = partition(connections, database)
        self.assertEqual([r['name'] for r in eligible], ['New Person'])
        self.assertEqual(len(matched), 1)
        self.assertEqual(len(review), 1)
        self.assertEqual(len(eligible)+len(matched)+len(review), len(connections))

    def test_empty_identifiers_never_match(self):
        eligible, matched, review = partition([{'name': '', 'url': ''}], [{'name': '', 'linkedin_url': ''}])
        self.assertEqual(len(eligible), 1)
        self.assertFalse(matched or review)


if __name__ == '__main__':
    unittest.main()
