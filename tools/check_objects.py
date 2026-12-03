#!/usr/bin/env python3
"""
Static consistency checks for the IDL SDF project (IDWHT + VAT) (run before `suitecloud project:validate`):
  - every Object XML is well-formed and its file name equals its scriptid (<= 40 chars)
  - every <scriptfile> exists in the FileCabinet
  - every custom record / field / list / list value ID referenced in JavaScript exists as an object
  - every relative AMD dependency resolves to a file
"""
import os, re, sys
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src')
OBJ = os.path.join(SRC, 'Objects')
FC = os.path.join(SRC, 'FileCabinet')
errors = []

defined = set()
for f in sorted(os.listdir(OBJ)):
    if not f.endswith('.xml'):
        continue
    path = os.path.join(OBJ, f)
    try:
        root = ET.parse(path).getroot()
    except ET.ParseError as e:
        errors.append(f'{f}: not well-formed ({e})')
        continue
    sid = root.get('scriptid')
    if sid + '.xml' != f:
        errors.append(f'{f}: file name does not match scriptid {sid}')
    for el in root.iter():
        s = el.get('scriptid')
        if s:
            defined.add(s)
            if len(s) > 40:
                errors.append(f'{f}: scriptid {s} longer than 40 characters')
    for sf in root.iter('scriptfile'):
        p = sf.text.strip()
        if not (p.startswith('[') and p.endswith(']')):
            errors.append(f'{f}: scriptfile must use [bracket] notation')
        elif not os.path.isfile(os.path.join(FC, p[1:-1].lstrip('/'))):
            errors.append(f'{f}: scriptfile {p} not found')
    for st in root.iter('selectrecordtype'):
        m = re.match(r'\[scriptid=(\w+)\]', st.text or '')
        if m and not os.path.isfile(os.path.join(OBJ, m.group(1) + '.xml')):
            errors.append(f'{f}: selectrecordtype references missing {m.group(1)}')

ID_RE = re.compile(r"'((?:custbody|custcol|custentity|custitem|custrecord|customrecord|customlist|customscript|customdeploy|val)_(?:idwht|idl)_\w+)'")
DEP_RE = re.compile(r"define\(\[([^\]]*)\]")
js_files = []
for d, _, files in os.walk(FC):
    js_files += [os.path.join(d, x) for x in files if x.endswith('.js')]
for path in js_files:
    rel = os.path.relpath(path, FC)
    text = open(path, encoding='utf-8').read()
    for ident in sorted(set(ID_RE.findall(text))):
        if ident not in defined:
            errors.append(f'{rel}: references undefined object {ident}')
    m = DEP_RE.search(text)
    if m:
        for dep in re.findall(r"'([^']+)'", m.group(1)):
            if dep.startswith('./') or dep.startswith('../'):
                target = os.path.normpath(os.path.join(os.path.dirname(path), dep + '.js'))
                if not os.path.isfile(target):
                    errors.append(f'{rel}: dependency {dep} not found')

if errors:
    print('\n'.join(errors))
    sys.exit(1)
print(f'OK: {len(os.listdir(OBJ))} objects, {len(js_files)} scripts, {len(defined)} script IDs checked.')
