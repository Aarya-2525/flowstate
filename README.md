# flowstate
FlowState is a local-first, context-aware AI assistant designed to eliminate information fragmentation and reduce cognitive load by proactively surfacing relevant knowledge during real-time user workflows.

## Contribution Rules

NO DIRECT PUSHES TO `main` OR `dev` BRANCH

All contributions must follow:

- Create a feature branch: feature/feature-name

- Work locally and commit properly: feat: add ambient hud base / fix: resolve suggestion latency

- Push your branch and create a Pull Request (PR)

- PR must include:
  Clear description, 
What was implemented, 
Screenshots / demo (if UI)

- Approval required before merge

## Main Branches
- `main` → stable demo / production-ready
- `dev` → integration branch (all features merge here first)
- other branches would be as per `feature/feature-name` later to be merged in dev once approved
### Examples:
- `feature/ambient-hud`
- `feature/context-capture`
- `feature/semantic-search`

## Development Workflow

1. Pick a feature
2. Create a branch from `dev`
3. Implement using AI-assisted workflow:
   - Create `skills.md`
   - Use structured prompt
4. Test locally
5. Raise PR → merge into `dev`
6. Periodically merge `dev` → `main`

## MVP Goals
- Floating ambient suggestion UI
- Context capture (text input)
- Basic suggestion engine
- Semantic search prototype
- Real-world messy input handling
