"""Repository rules that used to live as prose in AGENTS.md and agent rule files.

Each test holds one rule and its failure message says how to comply. They read
files only, so CI runs them before installing dependencies.
"""
import fnmatch
import json
from pathlib import Path
import re
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[2]
SOURCE_SUFFIXES = {'.ts', '.tsx', '.js', '.mjs'}
# Directories Void turns into routes, jobs or entry points by file name.
VOID_ROUTED_DIRS = ('pages', 'routes', 'middleware', 'crons', 'queues', 'workflows', 'actions', 'emails', 'islands')


def tracked(*patterns):
    out = subprocess.run(
        ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', *patterns],
        cwd=ROOT, check=True, capture_output=True, text=True,
    ).stdout
    return [ROOT / p for p in out.split('\0') if p and (ROOT / p).is_file()]


def expand_braces(pattern):
    match = re.search(r'\{([^{}]*)\}', pattern)
    if not match:
        return [pattern]
    head, tail = pattern[:match.start()], pattern[match.end():]
    return [p for option in match.group(1).split(',') for p in expand_braces(head + option + tail)]


def glob_matches(pattern, path):
    """Match a fallow/gitignore-style glob, where `**/` spans zero or more directories."""
    for variant in expand_braces(pattern):
        regex = ''
        i = 0
        while i < len(variant):
            if variant.startswith('**/', i):
                regex += '(?:.*/)?'
                i += 3
            elif variant.startswith('**', i):
                regex += '.*'
                i += 2
            elif variant[i] == '*':
                regex += '[^/]*'
                i += 1
            else:
                regex += re.escape(variant[i])
                i += 1
        if re.fullmatch(regex, path):
            return True
    return False


class LintSuppressionTests(unittest.TestCase):
    def test_every_suppression_names_its_rules_and_reason(self):
        pattern = re.compile(r'(?://|/\*)\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?\b(.*)')
        bad = []
        for path in tracked('apps', 'packages', 'vite.config.ts'):
            if path.suffix not in SOURCE_SUFFIXES or 'node_modules' in path.parts:
                continue
            if path.is_relative_to(ROOT / 'packages/subgraphs'):
                continue
            for number, line in enumerate(path.read_text().splitlines(), 1):
                found = pattern.search(line)
                if not found:
                    continue
                rules, _, reason = found.group(1).partition(' -- ')
                if not rules.strip() or not reason.strip(' */'):
                    bad.append(f'{path.relative_to(ROOT)}:{number}')
        self.assertEqual(bad, [], 'Write `// oxlint-disable-next-line <rule> -- <why>` on the narrowest line.')


class FallowEntryTests(unittest.TestCase):
    def test_void_routed_files_are_fallow_entries(self):
        entries = json.loads((ROOT / '.fallowrc.json').read_text())['entry']
        roots = [p for p in (ROOT / 'apps').iterdir() if p.is_dir()]
        roots += [p for p in (ROOT / 'apps/api/targets').iterdir() if p.is_dir()]
        missing = []
        for root in roots:
            for name in VOID_ROUTED_DIRS:
                for path in tracked(str((root / name).relative_to(ROOT))):
                    rel = path.relative_to(ROOT).as_posix()
                    if path.suffix in {'.ts', '.tsx'} and not any(glob_matches(e, rel) for e in entries):
                        missing.append(rel)
        self.assertEqual(missing, [], 'Void loads these by file name. Add their directory to `entry` in .fallowrc.json.')


class VoidLockTests(unittest.TestCase):
    def test_lockfiles_hold_no_local_stack_values(self):
        dirty = [
            str(p.relative_to(ROOT))
            for p in tracked('apps/*/void.lock.json', 'apps/api/targets/*/void.lock.json')
            if re.search(r'127\.0\.0\.1|localhost', p.read_text())
        ]
        self.assertEqual(dirty, [], '`pnpm e2e` rewrote these with local values. Restore them with `git checkout -- <file>`.')


class VitePlusOverrideTests(unittest.TestCase):
    def test_overrides_match_the_installed_vite_plus(self):
        workspace = (ROOT / 'pnpm-workspace.yaml').read_text()
        overrides = dict(re.findall(r"^  ([^\s:]+):\s*'?([^'\n]+)'?$", workspace.split('\noverrides:\n', 1)[1].split('\n\n')[0].split('\nminimumReleaseAge')[0], re.M))
        lock = (ROOT / 'pnpm-lock.yaml').read_text()
        version = re.search(r'^  vite-plus@([\d.]+)\(', lock, re.M).group(1)
        block = lock.split(f'\n  vite-plus@{version}(', 1)[1].split('\n\n', 1)[0]
        pinned = {name: re.search(rf'^      {name}: ([\d.]+)', block, re.M).group(1) for name in ('oxlint', 'oxfmt')}
        message = 'Upgrade vite-plus together with its oxlint, oxfmt and vite-plus-core overrides in pnpm-workspace.yaml.'
        self.assertEqual(overrides.get('oxlint'), f'={pinned["oxlint"]}', message)
        self.assertEqual(overrides.get('oxfmt'), f'={pinned["oxfmt"]}', message)
        self.assertEqual(overrides.get('vite@*'), f'npm:@voidzero-dev/vite-plus-core@{version}', message)


class FrontendStyleTests(unittest.TestCase):
    def test_apps_load_tailwind_then_shared_base(self):
        for app in ('app', 'dash', 'gate'):
            imports = re.findall(r"^@import '([^']+)';", (ROOT / f'apps/{app}/src/styles.css').read_text(), re.M)
            self.assertEqual(imports[:2], ['tailwindcss', '@fuda/styles/base.css'], f'apps/{app}/src/styles.css')

    def test_apps_scan_shared_ui_for_classes(self):
        # Tailwind skips node_modules, so classes used only inside @fuda/ui are
        # never generated for an app that does not name the package as a source.
        missing = []
        for app in ('app', 'dash', 'gate'):
            deps = json.loads((ROOT / f'apps/{app}/package.json').read_text()).get('dependencies', {})
            css = (ROOT / f'apps/{app}/src/styles.css').read_text()
            if '@fuda/ui' in deps and "@source '../../../packages/ui/src';" not in css:
                missing.append(f'apps/{app}/src/styles.css')
        self.assertEqual(missing, [], "Add `@source '../../../packages/ui/src';` so Tailwind emits @fuda/ui's classes.")

    def test_shared_classes_are_defined_in_base_css(self):
        base = '\n'.join(p.read_text() for p in (ROOT / 'packages/styles').glob('*.css'))
        used = set()
        for path in tracked('packages/ui/src'):
            if path.suffix in {'.ts', '.tsx'} and not path.name.endswith(('.test.ts', '.test.tsx')):
                used |= set(re.findall(r'(?<![-\w])fuda-[a-z0-9]+(?:-[a-z0-9]+)*(?![-\w])', path.read_text()))
        undefined = sorted(c for c in used if not re.search(rf'\.{re.escape(c)}(?![-\w])', base))
        self.assertEqual(undefined, [], 'Classes packages/ui emits belong in packages/styles/*.css, not in an app.')


@unittest.skipUnless((ROOT / 'docs').is_dir(), 'no docs/ tree to link to')
class DocLinkTests(unittest.TestCase):
    """Prose that points at a path or anchor must keep pointing at something."""

    LINK = re.compile(r'\]\((?!https?:|mailto:|#)([^)\s]+)\)')

    @staticmethod
    def anchors(path):
        slugs = set()
        for heading in re.findall(r'^#{1,6}\s+(.+?)\s*$', path.read_text(), re.M):
            slug = re.sub(r'[^\w\- ]', '', heading.replace('`', '').lower()).replace(' ', '-')
            slugs.add(slug)
        slugs |= set(re.findall(r'<a (?:id|name)="([^"]+)"', path.read_text()))
        return slugs

    def test_relative_links_resolve(self):
        broken = []
        for doc in tracked('*.md', '.agents', 'docs', 'apps', 'packages', 'skills'):
            if doc.suffix != '.md' or 'node_modules' in doc.parts:
                continue
            for target in self.LINK.findall(doc.read_text()):
                file_part, _, anchor = target.partition('#')
                dest = (doc.parent / file_part).resolve() if file_part else doc
                if not dest.exists():
                    broken.append(f'{doc.relative_to(ROOT)} -> {target}')
                elif anchor and dest.suffix == '.md' and anchor not in self.anchors(dest):
                    broken.append(f'{doc.relative_to(ROOT)} -> {target}')
        self.assertEqual(broken, [])

    def test_code_comments_cite_existing_doc_anchors(self):
        cite = re.compile(r'(docs/[\w./-]+\.md)(?:#([\w-]+))?')
        broken = []
        for path in tracked('apps', 'packages'):
            if path.suffix not in SOURCE_SUFFIXES or 'node_modules' in path.parts:
                continue
            for doc, anchor in cite.findall(path.read_text()):
                dest = ROOT / doc
                if not dest.exists() or (anchor and anchor not in self.anchors(dest)):
                    broken.append(f'{path.relative_to(ROOT)} -> {doc}#{anchor}')
        self.assertEqual(sorted(set(broken)), [])

    def test_cited_migrations_exist(self):
        shipped = {p.name for p in (ROOT / 'apps/api/migrations').glob('*.sql')}
        cited = set()
        for doc in tracked('*.md', 'docs', 'apps', 'packages'):
            if doc.suffix == '.md' and 'node_modules' not in doc.parts:
                cited |= set(re.findall(r'\b(\d{4}_[a-z0-9_]+\.sql)\b', doc.read_text()))
        self.assertEqual(sorted(cited - shipped), [])


class AccountPassLinkTests(unittest.TestCase):
    """The account pass list must refuse requirement and address-identity passes,
    or an account becomes linkable to a licence address (docs/specs/card-requirements.md)."""

    WRITERS = {'apps/api/src/auth/member-passes.ts', 'apps/api/src/issue/issue-offchain.ts'}

    def test_member_passes_has_known_writers_only(self):
        pattern = re.compile(r'insert\(memberPasses\)|INTO member_passes|INTO \$\{memberPasses\}')
        writers = {
            str(p.relative_to(ROOT))
            for p in tracked('apps/api/src')
            if p.suffix == '.ts' and not p.name.endswith('.test.ts') and pattern.search(p.read_text())
        }
        self.assertEqual(
            writers - self.WRITERS,
            set(),
            'A new writer of member_passes must refuse passes of Cards with requirements or address identity '
            '(see linkPasses in apps/api/src/auth/member-passes.ts); then add it to WRITERS.',
        )


class GlobTests(unittest.TestCase):
    def test_glob_semantics(self):
        self.assertTrue(glob_matches('apps/*/pages/**/*.{ts,tsx}', 'apps/app/pages/index.tsx'))
        self.assertTrue(glob_matches('apps/*/pages/**/*.{ts,tsx}', 'apps/app/pages/a/b.ts'))
        self.assertFalse(glob_matches('apps/*/crons/**/*.ts', 'apps/api/queues/x.ts'))


if __name__ == '__main__':
    unittest.main()
