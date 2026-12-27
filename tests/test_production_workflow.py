"""Keep the production export/check/commit boundary explicit (uses PyYAML)."""

import re
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


class ProductionWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.workflow = yaml.safe_load((ROOT / ".github/workflows/content.yml").read_text())

    def test_discussion_cutover(self):
        staged = yaml.safe_load((ROOT / "docs/content-discussions.yml").read_text())
        events = staged[True]
        self.assertEqual(set(events), {"discussion", "workflow_dispatch", "schedule", "push"})
        self.assertEqual(set(events["discussion"]["types"]), {
            "created", "edited", "labeled", "unlabeled", "category_changed", "deleted", "transferred",
        })
        self.assertIn("giscus.json", events["push"]["paths"])
        self.assertEqual(staged["permissions"], {})
        self.assertEqual(staged["concurrency"], self.workflow["concurrency"])
        job = staged["jobs"]["build"]
        self.assertEqual(job["permissions"], {"contents": "write", "discussions": "read"})
        self.assertIn("github.event.discussion.author_association", job["if"])
        steps = {step["name"]: step for step in job["steps"]}
        self.assertFalse(steps["Checkout site repository"]["with"]["persist-credentials"])
        self.assertNotIn("Refresh the comment snapshot", steps)
        self.assertRegex(steps["Export the content"]["run"],
                         r"^test -s content-migrations/discussions\.json\nuvx --python 3\.14 escaping-site@\d+\.\d+\.\d+ export --config config.yaml --output content$")
        self.assertEqual(list(steps)[-5:], ["Test the Markdown and static site", "Check site and Worker types",
                                           "Build the site", "Check Cloudflare packages offline", "Commit the content"])
        commit = steps["Commit the content"]["run"]
        self.assertIn('if [ "$GITHUB_REF" != "refs/heads/main" ]; then', commit)
        self.assertIn("git add --all content\nif git diff --cached --quiet; then", commit)
        self.assertNotIn("--force", commit)
        if "discussion" in self.workflow[True]:
            self.assertEqual(staged, self.workflow)
            self.assertFalse((ROOT / ".github/workflows/sync-comments.yml").exists())

    def test_content_lifecycle_events_trigger_rebuilds(self):
        if "discussion" in self.workflow[True]:
            self.skipTest("Issue workflow retired")
        # PyYAML's YAML 1.1 loader reads the unquoted Actions `on` key as True.
        events = set(self.workflow[True]["issues"]["types"])
        self.assertTrue({
            "opened", "edited", "labeled", "unlabeled", "closed", "reopened",
            "deleted", "transferred",
        }.issubset(events), events)

    def test_checks_gate_the_content_commit_and_skipped_issues_are_reported(self):
        if "discussion" in self.workflow[True]:
            self.skipTest("Issue workflow retired")
        self.assertEqual(self.workflow["permissions"], {})
        jobs = self.workflow["jobs"]
        # Cloudflare publishes on the push; this workflow never deploys.
        self.assertEqual(set(jobs), {"build"})
        build = jobs["build"]
        # Branch builds remain available; Issue events build only for the repository's own members.
        self.assertEqual(build["if"], "github.event_name != 'issues' || contains(fromJSON('[\"OWNER\",\"MEMBER\",\"COLLABORATOR\"]'), github.event.issue.author_association)")
        self.assertEqual(build["permissions"], {"contents": "write", "issues": "read"})
        steps = build["steps"]
        for step in steps:
            self.assertNotIn("if", step)  # Default success(), never always().
            self.assertFalse(step.get("continue-on-error", False))
            if uses := step.get("uses", ""):
                self.assertRegex(uses, r"@[0-9a-f]{40}$")  # Full commit SHAs only.
        by_name = {step["name"]: step for step in steps}
        required = [
            "Test site migration tooling", "Export the content", "Refresh the comment snapshot", "Install site dependencies",
            "Test the Markdown and static site", "Check site and Worker types",
            "Build the site", "Check Cloudflare packages offline", "Commit the content",
            "Report skipped Issues",
        ]
        positions = [list(by_name).index(name) for name in required]
        self.assertEqual(positions, sorted(positions))
        content = by_name["Export the content"]
        self.assertEqual(content["id"], "content")
        # One exact escaping version; exit status 2 (some Issues skipped) still builds the rest.
        self.assertRegex(content["run"], r"uvx --python 3\.14 escaping-site@\d+\.\d+\.\d+ export --config config\.yaml --output content \|\| status=\$\?\n")
        self.assertIn('if [ "$status" -eq 2 ]; then exit 0; fi\nexit "$status"', content["run"])
        self.assertEqual(content["env"], {"GITHUB_TOKEN": "${{ github.token }}"})
        # The lockfile decides what is installed; the site reads the directory the export wrote.
        self.assertEqual(by_name["Install site dependencies"]["run"], "bun install --frozen-lockfile")
        site = by_name["Build the site"]
        self.assertEqual(site["run"], "bun run cloudflare:build")
        self.assertEqual(site["env"]["CONTENT_DIR"], "${{ steps.content.outputs.output }}")
        # Only main commits the content, only when it changed, and only the exported content and its comment snapshot.
        commit = by_name["Commit the content"]["run"]
        self.assertIn('if [ "$GITHUB_REF" != "refs/heads/main" ]; then', commit)
        self.assertIn("git add --all content data/issue-comments\nif git diff --cached --quiet; then", commit)
        self.assertNotIn("--force", commit)
        self.assertFalse(steps[0]["with"]["persist-credentials"])
        # Skipped Issues fail the run only after everything else was committed.
        report = by_name["Report skipped Issues"]
        self.assertEqual(report["env"], {"SKIPPED": "${{ steps.content.outputs.skipped-issues }}"})
        self.assertIn('if [ -z "$SKIPPED" ]; then exit 0; fi', report["run"])
        self.assertTrue(re.search(r"exit 1\s*$", report["run"]))
        self.assertNotRegex("\n".join(s.get("run", "") for s in steps), r"python3(?:\s|$)")


    def test_comment_events_refresh_only_public_blog_comments_and_share_the_write_queue(self):
        if "discussion" in self.workflow[True]:
            self.skipTest("Issue workflow retired")
        workflow = yaml.safe_load((ROOT / ".github/workflows/sync-comments.yml").read_text())
        self.assertEqual(set(workflow[True]["issue_comment"]["types"]), {"created", "edited", "deleted"})
        self.assertIn("schedule", workflow[True])
        self.assertIn("workflow_dispatch", workflow[True])
        self.assertEqual(workflow["permissions"], {})
        self.assertEqual(workflow["concurrency"], self.workflow["concurrency"])
        self.assertEqual(workflow["concurrency"]["queue"], "max")
        job = workflow["jobs"]["sync"]
        self.assertIn("github.event.issue.pull_request == null", job["if"])
        self.assertIn("refs/heads/main", job["if"])
        self.assertNotIn("author_association", job["if"])
        self.assertEqual(job["permissions"], {"contents": "write", "issues": "read"})
        steps = {step["name"]: step for step in job["steps"]}
        self.assertEqual(steps["Check out current main"]["with"]["ref"], "main")
        refresh = steps["Refresh the comment snapshot"]
        self.assertIn("git add --all data/issue-comments\n", refresh["run"])
        self.assertIn("git diff --cached --quiet", refresh["run"])
        validate = steps["Validate the snapshot and static site"]
        self.assertIn("bun run test", validate["run"])
        self.assertEqual(steps["Commit the comment snapshot"]["if"], validate["if"])


if __name__ == "__main__":
    unittest.main()
