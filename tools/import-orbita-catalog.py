#!/usr/bin/env python3
"""Rebuild local Orbita data from the authors' numerical supplements (Python 3.10+, C++17).

Run from any directory: python3 tools/import-orbita-catalog.py --cache /tmp/orbita-sources
The cache holds the six downloaded tables. This tool is not part of the site's runtime.

Li, Li & Liao, doi:10.1007/s11433-020-1624-7: the S rows of the non-hierarchical family.
Liao, Li & Yang, doi:10.1016/j.newast.2022.101850: all case 1, flag 1 of case 2.
Li & Liao, arXiv:2008.13550 / doi:10.21203/rs.3.rs-55711/v1: the S rows of the
Broucke, Hénon and satellite supplements, with satellites grouped by their reported k.
Numbers are catalogue entries; overlapping mass grids do not imply distinct topologies.

Keep three pairwise unequal masses. Validate the inertial state after one full or
relative period with the companion RK4 program, including both rotation conventions.
Cutoff: max position return error / max barycentric radius and max velocity return
error / sqrt(total mass / max barycentric radius) must be below 5e-5.
This is a check on import and return, not an independent Floquet stability analysis.
Masses are exact thousandths, initial conditions, period and angle are binary64,
and measured barycentric extent and pairwise minimum distances are binary32.
"""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import json
from pathlib import Path
import re
import struct
import subprocess
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'www/orbita'
GITHUB = 'https://raw.githubusercontent.com/sjtu-liao/three-body/b96b0193579a9952299d710ed616f529bb7cf898/'
DEPOSIT = 'https://assets-eu.researchsquare.com/files/rs-55711/v1/'
SOURCES = {
    'li': (GITHUB + 'non-hierarchical-3b-supplementary_data.txt', '9c06eedc41b537b2ed926217cdf149d9f808a21866148ea3d89b9eb3c6069fd4'),
    'bhh1': (GITHUB + 'roadmap/Data/case1_periodic_orbit.dat', '0f0fb087ccf42ce8a25f13a558ff85c15518c5bfa80d4517255cc9e5d1695064'),
    'bhh2': (GITHUB + 'roadmap/Data/case2_periodic_orbit.dat', '804af871f27ddec9e10372dc6b5ea5e7db3a0897c9ddbcd079bfe192de27354a'),
    'broucke': (DEPOSIT + 'SupplementaryBroucke.txt', 'b03189b894b732c74a8a16bfd0f5310eab2b9e681e27a026747437378e5da168'),
    'henon': (DEPOSIT + 'SupplementaryHenon.txt', '3414d95da63b334f2da291cc706e6bb21a71fec21e6f9f9a5d5b6a1ee523687a'),
    'satellites': (DEPOSIT + 'SupplementarySatellites.txt', '4d9a5a12ba378956e122a170671dad551169f1160ca7efecbe3a1c958ff618d2'),
}
ROW = struct.Struct('<HH5d4f')
BLOCK = 4096


def measure(source, cache, executable):
    url, expected = SOURCES[source]
    path = cache / url.rsplit('/', 1)[1]
    if not path.exists():
        with urllib.request.urlopen(url, timeout=90) as response:
            path.write_bytes(response.read())
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(f'Checksum mismatch: {path}')
    selected = []
    with path.open() as lines:
        for line in lines:
            fields = line.split()
            if not fields or not fields[0][0].isdigit() or len(fields) < 7:
                continue
            if source != 'bhh1' and fields[-1] != ('1' if source == 'bhh2' else 'S'):
                continue
            m1, m2, m3, x, v1, v2, period = map(float, fields[:7])
            if len({m1, m2, m3}) != 3:
                continue
            assert m3 == 1
            theta = 0.0 if source == 'li' else float(fields[7])
            group = 'sat' + fields[8] if source == 'satellites' else source
            selected.append((group, (m1, m2, x, v1, v2, period, theta)))
    inputs = ''.join(' '.join(map(repr, values)) + '\n' for _, values in selected)
    run = subprocess.run([str(executable)], input=inputs, text=True, stdout=subprocess.PIPE, check=True)
    groups = {}
    worst = 0.0
    for (group, values), result in zip(selected, run.stdout.splitlines(), strict=True):
        extent, rotation, residual, *distances = map(float, result.split())
        if not (residual < .00005 and extent > 0 and min(distances) > 0):
            continue
        worst = max(worst, residual)
        m1, m2, x, v1, v2, period, _ = values
        row = ROW.pack(round(m1*1000), round(m2*1000), x, v1, v2, period, rotation, extent, *distances)
        groups.setdefault(group, []).append(row)
    count = sum(map(len, groups.values()))
    print(f'{source}: {count} / {len(selected)} accepted, largest normalized return error {worst:.5g}', flush=True)
    return groups


def write_catalog(groups):
    directory = WEB / 'catalog'
    directory.mkdir(exist_ok=True)
    index, examples, files, records = {}, {}, [], []
    for name, rows in groups.items():
        count = len(rows)
        index[name] = [len(records), count]
        samples = {int((count-1)*i/6) for i in range(7)}
        examples[name] = {i: base64.b64encode(rows[i]).decode('ascii') for i in sorted(samples)}
        records.extend(rows)
    for offset in range(0, len(records), BLOCK):
        chunk = records[offset:offset+BLOCK]
        flat = b''.join(chunk)
        columns = b''.join(flat[i::ROW.size] for i in range(ROW.size))
        compressed = gzip.compress(columns, compresslevel=9, mtime=0)
        digest = hashlib.sha256(compressed).hexdigest()[:16]
        filename = f'{offset // BLOCK:02d}-{digest}.bin.gz'
        (directory / filename).write_bytes(compressed)
        files.append([filename, len(chunk)])
    index_js = '\n'.join([
        '  const groups = ' + json.dumps(index) + ';',
        '  const files = ' + json.dumps(files, indent=2) + ';',
        '  const examples = ' + json.dumps(examples, indent=2) + ';',
    ])
    script = WEB / 'catalog.js'
    original = script.read_text()
    updated, changes = re.subn(r'(?<=// BEGIN GENERATED INDEX\n).*?(?=\n  // END GENERATED INDEX)',
                               lambda _: index_js, original, flags=re.DOTALL)
    assert changes == 1
    script.write_text(updated)
    # Only remove older generated blocks after the replacement index and blocks exist.
    active = {f for f, _ in files}
    for previous in directory.glob('*-*.bin.gz'):
        if re.fullmatch(r'\d+-[0-9a-f]{16}\.bin\.gz', previous.name) and previous.name not in active:
            previous.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as temp:
        executable = Path(temp) / 'measure'
        subprocess.run(['c++', '-O3', '-std=c++17', str(Path(__file__).with_name('orbita-catalog-geometry.cpp')),
                        '-o', str(executable)], check=True)
        groups = {}
        with ThreadPoolExecutor(max_workers=4) as pool:
            for result in pool.map(lambda source: measure(source, args.cache, executable), SOURCES):
                groups.update(result)
        write_catalog(groups)


if __name__ == '__main__':
    main()
