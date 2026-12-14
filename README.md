# Mend

Mend fixes broken automations before anyone notices. When a workflow run fails because a vendor changed its API or a website changed its layout, Mend:
1. finds out why, reading the vendor's changelog with a browser agent;
2. matches the failure to past breaks in MongoDB Atlas, with Voyage AI embeddings and Vector Search;
3. writes the fix;
4. proves it by replaying recorded runs (red, then green);
5. asks a person to approve in Slack.

Built for Buildathon London by MongoDB & HYPE (15 Dec 2026). The build brief is in [docs/BRIEF.md](docs/BRIEF.md).
