"""Apply research results (a JSON list of {name, ...fields}) to data/best_fit_research.csv, matched by name."""
import csv
import json
import subprocess
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / 'data'
CSV = DATA / 'best_fit_research.csv'


def main(path, csv_path=CSV):
    global CSV
    CSV = Path(csv_path)
    updates = json.loads(Path(path).read_text())
    with CSV.open(newline='', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        fields, rows = reader.fieldnames, list(reader)
    by_name = {}
    for row in rows:
        by_name.setdefault(row['name'].strip().casefold(), []).append(row)
    missing = []
    for u in updates:
        matches = by_name.get(u['name'].strip().casefold(), [])
        if len(matches) != 1:
            missing.append(u['name'])
            continue
        for k, v in u.items():
            if k != 'name' and k in fields:
                matches[0][k] = str(v)
        matches[0]['status'] = u.get('status', 'done')
    with CSV.open('w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    done = sum(1 for r in rows if r['status'] != 'todo')
    print(f'updated {len(updates) - len(missing)}; not matched: {missing}; progress {done}/{len(rows)}')
    # Refresh the app data so new results show up right away.
    subprocess.run([sys.executable, str(Path(__file__).with_name('merge_people.py'))], cwd=Path(__file__).parent,
                   check=True, stdout=subprocess.DEVNULL)


if __name__ == '__main__':
    main(sys.argv[1], *(DATA / a for a in sys.argv[2:3]))
