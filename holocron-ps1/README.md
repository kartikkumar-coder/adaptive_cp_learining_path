# HOLOCRON 2026 / PS1 • Adaptive CP trainer

Find a weak prerequisite, prescribe practice, then show what changed. One shared repo, three separate branches. This is a kickoff kit. It runs an offline JSON demo with a two-topic rule. Live import, a general graph and the visual app are the three work assignments.

## First five minutes

1. One person extracts this folder. In a terminal here, use Node 22 or newer. Run the two commands below. There are no dependencies to install for this demo.

```sh
node --test shared/check.test.mjs
node api/server.mjs
```

2. Open [baseline](http://127.0.0.1:8787/api/demo), [progress](http://127.0.0.1:8787/api/demo?scenario=progress) and [struggle](http://127.0.0.1:8787/api/demo?scenario=struggle). These return JSON. Leave the server running for UI work.
3. Create one empty private GitHub repo, invite teammates, then run the following in a second terminal in the extracted folder. Replace YOUR_ORG and REPO with the actual values. For an existing repo, copy the starter into a clean branch and use its normal workflow instead.

```sh
git init -b main
git add .
git commit -m "Start PS1 with shared demo and API contract"
git remote add origin https://github.com/YOUR_ORG/REPO.git
git push -u origin main
```

4. Everyone else clones that repo. Each agent needs a separate clone or Git worktree, even if two tools are on one laptop. Each teammate runs only their own branch command in their copy. Open the repo root in the assigned tool and paste the corresponding prompt file.

| Tool | Branch command | Prompt | Files to edit |
| --- | --- | --- | --- |
| Codex 1, integration lead | git switch -c feat/api | prompts/01-codex-api.md | api/ |
| Codex 2 | git switch -c feat/engine | prompts/02-codex-engine.md | engine/ |
| Antigravity with Gemini Pro | git switch -c feat/web | prompts/03-gemini.md | web/ |

5. Each developer reviews their own changes, commits and runs `git push -u origin HEAD`. Open a pull request into main. Keep shared/ unchanged unless all three agree on a revision. Use local preview only until you decide to deploy.

## Integration checkpoints

- By minute 20, everyone can run the tests. Gemini shows the first recommendation from the demo endpoint. Codex 1 has a real sample normalized to the shared input. Codex 2 can explain why each sample takes a different branch.
- By minute 60, merge the engine and API work, then web. Merge small working changes as they land. Test on one real handle. Fix the first broken boundary before adding features. If the network fails, keep the labeled replay usable.
- Next, make progression persist across refreshes. Verify the same history cannot count twice. Test an unknown handle, a new handle, an ongoing contest and an empty recommendation list. Test from a clean clone. Reserve the final quarter of your time to rehearse and fix bugs.

## The 60-second demo

1. A learner solved 0/4 shortest-path tasks and 1/5 independent graph tasks. Show the prerequisite graph, the sample counts and the uncertainty. Ask the learner to try three graph problems at 1200.
2. Replay three successful attempts. Show 1/5 vs 3/3 at the same difficulty, with the sample size and a tentative move to 1300 shortest paths. This is a checkpoint, not proof of long-term improvement.
3. Reset. Replay three unsuccessful attempts instead. Show the shift to 1000 graph practice. Then show a real handle separately once live import works.

Never claim the synthetic replay is measured impact. For real evaluation, save the plan date and assigned problems, compare fresh matched attempts before and after, and reserve unseen target-topic tasks to check transfer. Offer no live contest hints, solutions or code. The brief does not specify a technology stack or time limit. The checkpoints above are suggestions.
