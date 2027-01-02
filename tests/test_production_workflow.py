"""Keep the production export/check/commit boundary explicit (uses PyYAML)."""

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
        self.assertEqual(set(events), {"discussion", "discussion_comment", "workflow_dispatch", "schedule", "push"})
        self.assertEqual(set(events["discussion"]["types"]), {
            "created", "edited", "labeled", "unlabeled", "category_changed", "deleted", "transferred",
        })
        self.assertEqual(set(events["discussion_comment"]["types"]), {"created", "edited", "deleted"})
        self.assertIn("giscus.json", events["push"]["paths"])
        self.assertEqual(staged["permissions"], {})
        self.assertEqual(staged["concurrency"], self.workflow["concurrency"])
        job = staged["jobs"]["export-and-validate"]
        self.assertEqual(job["permissions"], {"contents": "read", "discussions": "read"})
        self.assertIn("github.event.discussion.author_association", job["if"])
        steps = {step["name"]: step for step in job["steps"]}
        self.assertFalse(steps["Checkout site repository"]["with"]["persist-credentials"])
        self.assertTrue(job["if"].startswith("github.event_name != 'discussion' ||"))
        self.assertNotIn("github.actor", job["if"])
        self.assertNotIn("github.event.comment", str(steps))
        comments = steps["Export public comments and replies"]
        self.assertEqual(comments["run"], "bun scripts/export-comments.ts")
        self.assertEqual(comments["env"], steps["Read Blog category labels"]["env"])
        self.assertRegex(steps["Export the content"]["run"],
                         r"^test -s content-migrations/discussions\.json\nuvx --python 3\.14 escaping-site@\d+\.\d+\.\d+ export --config config.yaml --output content$")
        self.assertEqual(list(steps)[-6:], ["Test the Markdown and static site", "Check site and Worker types",
                                           "Build the site", "Check Cloudflare packages offline",
                                           "Prepare validated content changes", "Upload validated content changes"])
        self.assertEqual(staged, self.workflow)
        self.assertFalse((ROOT / ".github/workflows/sync-comments.yml").exists())

    def test_checks_gate_the_content_commit(self):
        jobs = self.workflow["jobs"]
        self.assertEqual(set(jobs), {"export-and-validate", "commit-content"})
        for job in jobs.values():
            for step in job["steps"]:
                self.assertFalse(step.get("continue-on-error", False))
                if uses := step.get("uses", ""):
                    self.assertRegex(uses, r"@[0-9a-f]{40}$")
        steps = jobs["export-and-validate"]["steps"]
        for step in steps[:-2]:
            self.assertNotIn("if", step)
        by_name = {step["name"]: step for step in steps}
        self.assertEqual(by_name["Install site dependencies"]["run"], "bun install --frozen-lockfile")
        categories = by_name["Read Blog category labels"]
        self.assertEqual(categories["env"]["GITHUB_TOKEN"], "${{ github.token }}")
        self.assertEqual(categories["run"], "bun scripts/export-categories.ts")
        self.assertEqual(by_name["Build the site"]["run"], "bun run cloudflare:build")
        self.assertEqual(by_name["Export the content"]["env"], {"GITHUB_TOKEN": "${{ github.token }}"})
        for name in ("Build the site", "Test the Markdown and static site"):
            self.assertEqual(by_name[name]["env"]["CONTENT_DIR"], "${{ steps.content.outputs.output }}")
        self.assertEqual(self.workflow["concurrency"]["queue"], "max")

    def test_commit_uses_only_the_validated_content_patch(self):
        export = self.workflow["jobs"]["export-and-validate"]
        prepare, upload = export["steps"][-2:]
        self.assertEqual(prepare["if"], "github.ref == 'refs/heads/main'")
        self.assertIn("git diff --cached --quiet -- content/", prepare["run"])
        self.assertIn("git diff --cached --binary --full-index --no-renames -- content/", prepare["run"])
        self.assertEqual(upload["if"], "steps.changes.outputs.changed == 'true'")
        self.assertEqual(upload["with"]["path"], "${{ runner.temp }}/content.patch")
        self.assertEqual(export["outputs"], {
            "base": "${{ steps.checkout.outputs.commit }}",
            "artifact-id": "${{ steps.upload.outputs.artifact-id }}",
        })
        commit = self.workflow["jobs"]["commit-content"]
        self.assertEqual(commit["needs"], "export-and-validate")
        self.assertEqual(commit["permissions"], {"contents": "write"})
        self.assertEqual(commit["if"], "github.ref == 'refs/heads/main' && needs.export-and-validate.outputs.artifact-id != ''")
        checkout, download, write = commit["steps"]
        self.assertEqual(checkout["with"]["ref"], "${{ needs.export-and-validate.outputs.base }}")
        self.assertTrue(checkout["with"]["persist-credentials"])
        self.assertEqual(download["with"]["artifact-ids"], "${{ needs.export-and-validate.outputs.artifact-id }}")
        self.assertNotIn("run-id", download["with"])
        self.assertNotIn("github-token", download["with"])
        self.assertIn("git apply --index --whitespace=nowarn --include='content/**'", write["run"])
        self.assertIn("git diff --cached --quiet -- . ':(exclude)content/**'", write["run"])
        self.assertIn("git push origin HEAD:refs/heads/main", write["run"])
        self.assertNotIn("--force", write["run"])
        self.assertNotIn("env", write)

    def test_production_discussion_config(self):
        config = yaml.safe_load((ROOT / "config.yaml").read_text())
        self.assertEqual(config["github"]["source"], "discussions")
        self.assertEqual(config["github"]["categories"], ["Blog", "Pages"])
        self.assertEqual(config["comments"]["category"], "Blog")
        self.assertTrue(config["comments"]["category_id"].startswith("DIC_"))
        self.assertTrue(config["comments"]["repo_id"].startswith("R_"))
        self.assertGreater(config["about"]["discussion_number"], 0)
        self.assertNotIn("issue_number", config["about"])


if __name__ == "__main__":
    unittest.main()
